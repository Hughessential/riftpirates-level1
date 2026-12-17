// Real loopback sockets, the same client used by the renderer and no browser or Vite required.
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { startServer } from '../server/index.js';
import { Network } from '../src/arena/Network.js';
import { localAddress, validInput } from '../shared/protocol.js';

assert(!validInput({ yaw: NaN }));
assert(!validInput({ forward: 12 }));
assert(!validInput({ boost: 1 }));
assert(!validInput({ health: 200 }));
assert(validInput({ pitch: -1, yaw: 1, roll: 0.1, boost: true }));
assert(!localAddress('192.168.1.7', false));
assert(localAddress('192.168.1.7', true));
assert(!localAddress('198.51.100.1', true));

const server = await startServer({ port: 0 });
const url = 'ws://127.0.0.1:' + server.port;
const clients = [];
async function until(condition, label, timeout = 7000) {
  const until = performance.now() + timeout;
  while (!condition()) {
    if (performance.now() > until) {
      throw new Error(label + ' timed out, states: ' + clients.map((n) => n.status + '/' + n.error));
    }
    await sleep(10);
  }
}

async function connect(options, expect = 'lobby') {
  const client = new Network();
  clients.push(client);
  client.connect({ url, ...options });
  await until(() => client.status === expect, 'open socket');
  return client;
}
const join = (room, name) => connect({ room, player: { name, ship: 'neon-wraith', classId: 'Racer' } });
const timers = [];
function start(client, intent, lag = 0) {
  const original = client.send.bind(client);
  if (lag)
    client.send = (m) => {
      if (m.type === 'input') setTimeout(() => original(m), lag);
      else original(m);
    };
  timers.push(setInterval(() => client.update(1 / 60, intent), 1000 / 60));
}

async function duel() {
  const config = {
    scoreLimit: 2,
    spawnSeparation: 500,
    spawnProtection: 0,
    respawnDelay: 0.5,
    damage: 5,
    godMode: true,
    infiniteBoost: true,
  };
  const a = await connect({ host: true, player: { name: 'Anchor' }, config });
  const b = await join(a.room, 'Bilge');
  await until(() => a.sim.ships.length === 2 && b.sim.ships.length === 2, 'two ships');
  assert.notEqual(a.id, b.id);
  assert.equal(a.sim.find(b.id).classId, 'Cruiser');
  assert.equal(a.sim.find(b.id).ship, 'neon-wraith');
  assert.equal(a.config.godMode, false);
  assert.equal(a.config.infiniteBoost, false);
  assert.equal(a.config.maxPlayers, 2);
  const c = await connect({ room: a.room }, 'error');
  assert.match(c.error, /full/);
  b.send({ type: 'restart' });
  await until(() => b.error.includes('host'), 'reject unauthorized control');
  b.error = '';
  b.send({ type: 'input', seq: 1, input: { yaw: 2, kills: 100 } });
  await until(() => b.error.includes('intent'), 'reject bad input');
  b.error = '';
  a.send({ type: 'configure', patch: { godMode: true } });
  await until(() => a.error.includes('locked'), 'reject cheats');
  a.error = '';
  a.ready();
  b.ready();
  await until(() => a.status === 'countdown' && b.countdown > 0, 'countdown');
  await until(() => a.status === 'playing' && b.status === 'playing', 'start duel');
  const input = { fire: true };
  start(a, input);
  start(b, {});
  await until(() => a.sim.find(b.id).shield === 0 && b.sim.find(b.id).shield === 0, 'shields down');
  await until(() => a.sim.find(b.id).dead && b.sim.find(b.id).dead, 'destruction');
  input.fire = false;
  for (const client of [a, b]) {
    assert(client.sim.events.some((e) => e.type === 'kill' && e.source === a.id && e.target === b.id));
    assert(client.sim.events.every((e) => Number.isFinite(e.position.lengthSq())));
  }
  assert.equal(a.sim.find(a.id).kills, 1);
  assert.equal(b.sim.find(a.id).kills, 1);
  await until(() => !b.sim.find(b.id).dead, 'respawn');
  const id = b.id;
  b.socket.close();
  await until(() => !a.players.find((p) => p.id === id)?.connected, 'disconnect noticed');
  await until(() => b.status === 'playing' && a.players.find((p) => p.id === id)?.connected, 'recover');
  assert.equal(b.id, id);
  assert.equal(b.sim.find(a.id).kills, 1);
  a.setConfig({ scoreLimit: 1 });
  await until(() => b.config.scoreLimit === 1, 'host config change');
  a.restart();
  await until(() => a.status === 'lobby' && b.status === 'lobby', 'rematch');
  assert.equal(b.sim.find(a.id).kills, 0);
  input.fire = true;
  a.ready();
  b.ready();
  await until(() => a.status === 'finished' && b.status === 'finished', 'match end');
  assert.equal(a.sim.winner, a.id);
  assert.equal(b.sim.winner, a.id);
  console.log('Duel authority, respawn, interruption, recovery and rematch passed', a.metrics());
  a.disconnect();
  await until(() => b.host && b.status === 'lobby' && b.players.length === 1, 'host migration');
  b.disconnect();
}

async function fleet(mode, bots, teamOneSize = 0) {
  const host = await connect({ host: true, config: { mode, equalLoadouts: false, teamOneSize }, bots });
  const pilots = [host];
  for (let i = 1; i < 8 - bots; i++) pilots.push(await join(host.room, 'Crew ' + i));
  for (const p of pilots) p.ready();
  await until(() => pilots.every((p) => p.status === 'playing' && p.sim.ships.length === 8), mode + ' start');
  assert.equal(new Set(pilots.map((p) => p.id)).size, pilots.length);
  assert.equal(host.sim.ships.filter((s) => s.bot).length, bots);
  assert.equal(host.sim.find(pilots[1].id).classId, 'Racer');
  if (mode === 'Team Deathmatch') {
    for (const client of pilots) {
      assert.equal(client.sim.ships.filter((s) => s.team === 1).length, teamOneSize || 4);
      assert.notEqual(client.sim.find(host.id).team, client.sim.find(pilots[1].id).team);
    }
    console.log('Team 1 seats verified', teamOneSize || 4);
  }
  const initial = pilots[1].sim.find(host.id);
  const position = initial.position.clone(),
    rotation = initial.quaternion.clone();
  start(host, { yaw: 0.4, forward: 1, fire: true }, 65);
  await until(
    () =>
      pilots.every((p) => {
        const s = p.sim.find(host.id);
        return s.position.distanceTo(position) > 20 && s.quaternion.angleTo(rotation) > 0.1 && s.shots > 0;
      }),
    mode + ' delayed movement',
  );
  assert(host.pending.length > 0);
  assert(host.pending.length < 20);
  assert(host.sim.find(host.id).quaternion.length() > 0.9999);
  console.log(mode, pilots.length, 'network pilots +', bots, 'bots with 65ms input delay passed');
  for (const p of pilots) p.disconnect();
}

async function lastOpponentLeaves() {
  const host = await connect({ host: true, config: { mode: 'Team Deathmatch', timeLimit: 0 } });
  const opponent = await join(host.room, 'Opponent');
  const ally = await join(host.room, 'Ally');
  const pilots = [host, opponent, ally];
  for (const p of pilots) p.ready();
  await until(() => pilots.every((p) => p.status === 'playing'), 'three-player team match');
  assert.deepEqual(
    host.sim.ships.map((s) => s.team),
    [1, 2, 1],
  );
  opponent.disconnect();
  const remaining = [host, ally];
  await until(() => remaining.every((p) => p.status === 'lobby' && p.sim.ships.length === 2), 'empty team ends match');
  for (const p of remaining) {
    assert.deepEqual(
      p.players.map((s) => [s.team, s.ready]),
      [
        [1, false],
        [2, false],
      ],
    );
    assert.deepEqual(
      p.sim.ships.map((s) => s.team),
      [1, 2],
    );
    p.ready();
  }
  await until(() => remaining.every((p) => p.status === 'playing'), 'balanced rematch');
  for (const p of remaining) {
    assert.deepEqual(
      p.sim.ships.map((s) => s.team),
      [1, 2],
    );
    p.disconnect();
  }
  console.log('Team Deathmatch recovered from last opponent leaving and rebalanced rematch');
}

async function lobbyChanges() {
  const host = await connect({ host: true, config: { mode: 'Free-for-all' }, bots: 1 });
  const guest = await join(host.room, 'Gannet');
  const id = host.id;
  host.ready();
  await until(() => guest.players.find((p) => p.id === id)?.ready, 'host ready');
  host.socket.close();
  await until(() => host.status === 'reconnecting' && !guest.players.find((p) => p.id === id)?.connected, 'lobby drop');
  assert.equal(host.canManage, false);
  guest.ready();
  await until(() => guest.players.every((p) => p.ready), 'waiting for reconnect');
  await until(() => host.status === 'countdown' && guest.status === 'countdown', 'reconnect starts countdown');
  assert.equal(host.canManage, true);
  assert.equal(host.id, id);
  assert.equal(host.sim.ships.length, 3);
  host.restart();
  await until(() => host.status === 'lobby' && guest.status === 'lobby', 'back to lobby');
  const third = await join(host.room, 'Kite');
  host.ready();
  guest.ready();
  await until(() => third.players.filter((p) => p.ready).length === 2, 'two of three ready');
  third.disconnect();
  await until(() => host.status === 'countdown' && guest.status === 'countdown', 'last unready seat left');
  assert.equal(host.sim.ships.length, 3);
  host.disconnect();
  assert.equal(host.canManage, false);
  assert.equal(host.host, false);
  assert.equal(host.id, '');
  assert.equal(host.room, '');
  guest.disconnect();
  console.log('Lobby readiness updated after reconnect and unready player departure');
}

try {
  await Promise.all([
    duel(),
    fleet('Free-for-all', 0),
    fleet('Team Deathmatch', 6),
    fleet('Team Deathmatch', 6, 2),
    lastOpponentLeaves(),
    lobbyChanges(),
  ]);
} finally {
  for (const timer of timers) clearInterval(timer);
  for (const client of clients) client.disconnect();
  await server.close();
}
