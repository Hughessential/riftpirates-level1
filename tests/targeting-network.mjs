// Deterministic packet delay, replay and per-recipient inspection. The separate
// crucible-network suite runs the same Room/Network classes over real WebSockets.
import assert from 'node:assert/strict';
import { Room } from '../server/Room.js';
import { Network } from '../src/arena/Network.js';
import { HZ } from '../shared/protocol.js';

const options = {
  mode: 'Free-for-all',
  maxPlayers: 3,
  spawnSeparation: 800,
  spawnProtection: 0,
  respawnDelay: 0.5,
  lockTime: 0.1,
  criticalChance: 0,
  damage: 5,
};
assert.throws(() => new Room('LIME', { ...options, multiLock: true }), /Invalid setting/);
const room = new Room('LIME', options);
const tick = (count) => {
  for (let i = 0; i < count; i++) room.tick(performance.now(), HZ);
};
function connect(name, client = new Network()) {
  const frames = [];
  const peer = {
    send(message) {
      this.write(JSON.stringify(message));
    },
    write(raw) {
      const data = JSON.parse(raw);
      if (data.type === 'frame') frames.push(data);
      client.receive(data);
    },
    client,
    frames,
  };
  client.send = (data) => {
    if (data.type !== 'ping') room.message(peer.seat, JSON.parse(JSON.stringify(data)));
  };
  room.join(
    peer,
    client.token ? { type: 'resume', id: client.id, token: client.token } : { type: 'join', player: { name } },
  );
  return peer;
}
const host = connect('Host');
const victim = connect('Target');
const spectator = connect('Third');
const latest = (peer) => peer.frames.at(-1);
const self = (peer) => peer.client.sim.find(peer.seat.id);
const authority = (peer) => room.sim.find(peer.seat.id);
const intent = (peer, input) => room.message(peer.seat, { type: 'input', seq: peer.seat.seq + 1, input });
for (const peer of [host, victim, spectator]) peer.client.ready();
tick(3 * HZ);
assert.equal(room.status, 'playing');
authority(spectator).position.set(300, 0, 100);
authority(spectator).quaternion.identity();
const p1 = host.seat.id,
  p2 = victim.seat.id,
  p3 = spectator.seat.id;

for (const patch of [
  { multiLock: true },
  { maxTracked: 8 },
  { inheritance: 1 },
  { lockCone: 89 },
  { noCooldowns: true },
  { speedOverride: 10000 },
]) {
  assert.throws(() => room.message(host.seat, { type: 'configure', patch }), /Invalid setting/);
  assert.throws(() => intent(host, patch), /Invalid intent/);
}
for (const input of [
  { lock: 1 },
  { release: 1 },
  { target: p2 },
  { tracks: [p2, p3] },
  { damage: 1 },
  { hit: true },
  { critical: true },
]) {
  assert.throws(() => intent(host, input), /Invalid intent/);
}
assert.throws(() => room.message(victim.seat, { type: 'configure', patch: { lockTime: 0.05 } }), /Only the host/);
assert.equal(room.sim.setTargeting({ multiLock: true }), false);
assert.equal(host.client.sim.setTargeting({ multiLock: true }), false);
assert.equal(room.sim.targeting.multiLock, false);
assert.ok(Object.isFrozen(room.sim.targeting));

// A forged local lock cannot guide, and holding fire cannot bypass cooldowns.
Object.assign(self(spectator), { target: p1, lock: 1, lockState: 'LOCKED', tracks: [{ id: p1, lock: 1 }] });
intent(spectator, { alt: true, release: true });
tick(3);
assert.equal(authority(spectator).lock, 0);
assert.equal(self(spectator).target, null);
assert.equal(room.sim.projectiles.filter((p) => p.source === p3).length, 1);
assert.equal(room.sim.projectiles.find((p) => p.source === p3).target, null);
assert.equal(self(host).lock, 0.5);
assert.equal(self(host).lockState, 'ACQUIRING');
const partial = latest(host);
tick(3);
assert.equal(self(host).lock, 1);
assert.equal(self(host).target, p2);
assert.equal(self(host).lockState, 'LOCKED');
assert.deepEqual(self(host).tracks, [{ id: p2, lock: 1, state: 'LOCKED' }]);
const acquired = latest(host);
for (const peer of [host, victim, spectator]) {
  const packet = latest(peer);
  assert.equal(packet.tracking.target, authority(peer).target);
  for (const ship of packet.state.ships) {
    for (const field of ['target', 'lock', 'lockState', 'tracks', 'aimControl', 'brain', 'nav']) {
      assert.equal(field in ship, false, field + ' should be private');
    }
  }
}
host.client.receive(partial);
assert.equal(self(host).lock, 1);

// Capture a release held for only a fraction of a network tick.
host.client.socket = { bufferedAmount: 0 };
host.client.update(0.005, { release: true });
host.client.update(0.013, {});
tick(3);
assert.equal(self(host).target, null);
assert.equal(authority(host).target, null);
host.client.receive(acquired);
assert.equal(self(host).target, null);
tick(6);
assert.equal(self(host).lock, 0);
intent(host, { cycle: true });
tick(6);
assert.equal(self(host).lock, 1);
intent(host, { cycle: true });
tick(3);
assert.equal(self(host).target, p3);
assert.ok(self(host).lock < 1);
intent(host, { lock: true });
tick(6);
assert.equal(self(host).target, p2);
assert.equal(self(host).lock, 1);

intent(host, { alt: true });
tick(3);
assert.equal(authority(host).shots, 1);
const missile = room.sim.projectiles.find((p) => p.source === p1);
assert.equal(missile.target, p2);
for (const peer of [host, victim, spectator]) {
  const visible = peer === spectator ? null : p2;
  const state = latest(peer).state;
  assert.equal(state.projectiles.find((p) => p.source === p1).target, visible);
  assert.equal(state.events.find((e) => e.type === 'fire' && e.source === p1).target, visible);
  assert.equal(peer.client.sim.projectiles.find((p) => p.source === p1).target, visible);
}

for (let i = 0; i < 30 && !self(victim).dead; i++) tick(3);
assert.equal(self(victim).dead, true);
assert.equal(self(host).kills, 1);
assert.notEqual(self(host).target, p2);
assert.equal(
  self(host).tracks.some((t) => t.id === p2),
  false,
);
const lethal = latest(host);
assert.equal(lethal.state.events.filter((e) => e.type === 'kill').length, 1);
const confirmed = host.client.sim.events.map((e) => e.id);
host.client.receive(lethal);
assert.deepEqual(
  host.client.sim.events.map((e) => e.id),
  confirmed,
);
tick(3);
const replay = {
  ...latest(host),
  frameId: latest(host).frameId + 1,
  state: { ...latest(host).state, events: lethal.state.events },
};
host.client.receive(replay);
assert.deepEqual(
  host.client.sim.events.map((e) => e.id),
  confirmed,
);
host.client.receive(acquired);
assert.equal(host.client.sim.find(p2).dead, true);
tick(30);
assert.equal(self(victim).dead, false);
assert.equal(
  room.sim.projectiles.some((p) => p.target === p2),
  false,
);
assert.equal(
  host.client.sim.events.some((e) => e.type === 'kill'),
  false,
);

const token = host.client.token;
room.drop(host.seat, false);
tick(3);
assert.equal(authority(host).target, null);
assert.equal(authority(host).lock, 0);
const rejoined = connect('Host', host.client);
assert.notEqual(rejoined.client.token, token);
assert.equal(self(rejoined).target, null);
assert.equal(self(rejoined).lock, 0);
rejoined.client.receive(acquired);
assert.equal(self(rejoined).target, null);
rejoined.client.restart();
assert.equal(room.status, 'lobby');
assert.equal(self(rejoined).lock, 0);
assert.deepEqual(self(rejoined).tracks, []);
assert.equal(rejoined.client.sim.events.length, 0);
console.log('Authoritative assignments, privacy, cooldowns, release, replay, destruction, respawn and recovery passed');
