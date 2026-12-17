import { randomBytes } from 'node:crypto';
import { resetTracking } from '../shared/Targeting.js';
import { Simulation } from '../shared/Simulation.js';
import { defaults, validateConfig, classes, builds, weapons, teamForSeat } from '../shared/Config.js';
import { HZ, SNAPSHOT_HZ, MODES, held, lockedKeys, only, record, validInput } from '../shared/protocol.js';
import { isPlayerShipId } from '../src/render/PlayerFleet.js';

const COUNTDOWN = 3 * HZ;
const GRACE_MS = 8000;
const loadout = ['classId', 'build', 'primary', 'secondary'];

export function check(condition, message = 'Invalid message') {
  if (!condition) throw new Error(message);
}

function settings(raw) {
  check(record(raw), 'Invalid settings');
  const config = validateConfig(raw);
  for (const [key, value] of Object.entries(raw)) {
    check(Object.hasOwn(config, key) && config[key] === value, 'Invalid setting');
  }
  return config;
}

function profile(player) {
  check(only(player, ['name', 'ship', 'team', ...loadout]), 'Invalid player');
  const {
    name = 'Pilot',
    ship = 'rift-talon',
    classId = 'Cruiser',
    build = 'Stock',
    primary = 'Ballistic',
    secondary = 'Missile',
  } = player;
  check(typeof name === 'string' && name.length <= 32 && isPlayerShipId(ship), 'Invalid pilot or ship');
  check(
    classes.includes(classId) && builds.includes(build) && weapons.includes(primary) && weapons.includes(secondary),
    'Unknown class, build or weapon',
  );
  return {
    name:
      name
        .replace(/[^\p{L}\p{N} ._-]/gu, '')
        .trim()
        .slice(0, 20) || 'Pilot',
    ship,
    classId,
    build,
    primary,
    secondary,
  };
}

function clearInput(p) {
  p.queue = [];
  p.input = {};
  p.idle = 0;
  p.ack = p.seq;
}

export class Room {
  constructor(code, config, bots = 0) {
    const options = {
      ...defaults,
      ...settings(config),
      godMode: false,
      infiniteBoost: false,
      freezeAI: false,
      botCheat: false,
    };
    check(MODES.includes(options.mode), 'Choose Duel, Free-for-all or Team Deathmatch');
    this.cap = options.mode === 'Duel' ? 2 : Math.max(2, Math.min(8, options.maxPlayers));
    check(Number.isInteger(bots) && bots >= 0 && bots <= this.cap - 2, 'Leave two human seats open');
    options.maxPlayers = this.cap;
    this.bots = bots;
    this.code = code;
    this.sim = new Simulation(options, { network: true });
    this.frameId = 0;
    this.status = 'lobby';
    this.countdown = 0;
    this.seats = new Map();
    this.inputs = new Map();
    this.next = this.ticks = this.lastEvent = 0;
  }

  join(peer, data) {
    let p;
    if (data.type === 'resume') {
      p = this.seats.get(data.id);
      check(p && p.token === data.token && (p.peer || performance.now() < p.expiry), 'Seat expired');
      // A partition can leave the old TCP connection half-open on the server.
      // Retire that peer before rotating the seat token.
      if (p.peer) p.peer.retire();
    } else {
      check(this.status === 'lobby', 'Match underway');
      check(this.seats.size < this.cap - this.bots, 'Room is full');
      const player = profile(data.player);
      const host = this.seats.size === 0;
      if (host) this.rules = player;
      if (this.sim.config.equalLoadouts) for (const key of loadout) player[key] = this.rules[key];
      const id = 'p' + ++this.next;
      const team = this.nextTeam();
      p = { id, player: { ...player, team }, host, ready: false, seq: 0 };
      this.seats.set(id, p);
      this.sim.addPlayer(id, p.player);
    }
    clearInput(p);
    this.sim.find(p.id).offline = false;
    p.token = randomBytes(24).toString('hex');
    p.peer = peer;
    peer.seat = p;
    peer.room = this;
    peer.send({ type: 'welcome', id: p.id, seq: p.seq, token: p.token, room: this.code });
    this.maybeStart();
    this.announce();
    this.frame();
  }

  nextTeam() {
    return teamForSeat(this.sim.config, this.sim.ships.length);
  }

  drop(p, permanent) {
    p.peer = null;
    clearInput(p);
    if (permanent) {
      this.seats.delete(p.id);
      this.sim.removePlayer(p.id);
      if (p.host && this.seats.size) {
        const seats = [...this.seats.values()];
        (seats.find((s) => s.peer) || seats[0]).host = true;
      }
    } else {
      p.expiry = performance.now() + GRACE_MS;
      const ship = this.sim.find(p.id);
      ship.offline = true;
      resetTracking(ship);
    }
    // A one-sided team match with no timer would otherwise never end. Only
    // rebalance in the lobby, after the departing pilot's grace period.
    const teams = this.sim.config.mode === 'Team Deathmatch';
    const oneSide = teams && !this.sim.ships.some((s) => s.team !== this.sim.ships[0].team);
    if (
      this.status === 'countdown' ||
      (permanent &&
        (this.seats.size < 2 || (teams && this.status === 'lobby') || (oneSide && this.status === 'playing')))
    )
      return this.restart();
    this.maybeStart();
    this.announce();
    this.frame();
  }

  restart() {
    for (const s of [...this.sim.ships]) if (s.bot) this.sim.removePlayer(s.id);
    this.status = 'lobby';
    this.countdown = 0;
    let index = 0;
    for (const s of this.seats.values()) {
      if (this.sim.config.mode === 'Team Deathmatch') {
        s.player.team = teamForSeat(this.sim.config, index++);
        this.sim.find(s.id).team = s.player.team;
      }
      s.ready = false;
      clearInput(s);
    }
    this.sim.restart();
    this.lastEvent = 0;
    this.announce();
    this.frame();
  }

  // Resuming a seat or a non-ready pilot leaving can satisfy the same
  // condition as pressing Ready. Keep countdown transitions in one place.
  maybeStart() {
    if (this.status !== 'lobby' || this.seats.size < 2) return;
    for (const seat of this.seats.values()) if (!seat.peer || !seat.ready) return;
    for (let i = 0; i < this.bots; i++) {
      const bot = { team: this.nextTeam() };
      if (this.sim.config.equalLoadouts) for (const key of loadout) bot[key] = this.rules[key];
      this.sim.addBot(bot);
    }
    this.sim.restart();
    this.lastEvent = 0;
    this.countdown = COUNTDOWN;
    this.status = 'countdown';
  }

  message(p, data) {
    if (data.type === 'input') {
      check(
        only(data, ['type', 'seq', 'input']) &&
          Number.isSafeInteger(data.seq) &&
          data.seq > p.seq &&
          data.seq <= p.seq + HZ &&
          validInput(data.input),
        'Invalid intent',
      );
      p.seq = data.seq;
      if (this.status !== 'playing') return; // final packets can cross a match end
      p.queue.push(data);
      if (p.queue.length > 6) p.queue.shift();
      return;
    }
    if (data.type === 'ready') {
      check(
        this.status === 'lobby' && typeof data.ready === 'boolean' && only(data, ['type', 'ready']),
        'Not in lobby',
      );
      p.ready = data.ready;
      this.maybeStart();
      this.announce();
      this.frame();
      return;
    }
    check(p.host, 'Only the host can change a match');
    if (data.type === 'restart' && only(data, ['type'])) return this.restart();
    check(data.type === 'configure' && only(data, ['type', 'patch']));
    const patch = settings(data.patch);
    check(!Object.keys(patch).some((k) => lockedKeys.includes(k)), 'Setting locked in multiplayer');
    this.sim.setConfig(patch);
    this.announce();
    this.frame();
  }

  tick(now, tickRate) {
    this.tickRate = tickRate;
    for (const s of this.seats.values()) if (!s.peer && now >= s.expiry) this.drop(s, true);
    if (this.status === 'countdown') {
      if (--this.countdown === 0) {
        this.status = 'playing';
        this.announce();
      }
    } else if (this.status === 'playing') {
      this.inputs.clear();
      for (const p of this.seats.values()) {
        const next = p.queue.shift();
        if (next) {
          p.input = next.input;
          p.ack = next.seq;
          p.idle = 0;
        } else if (++p.idle > 12) p.input = {};
        else if (p.idle === 1) p.input = held(p.input);
        this.inputs.set(p.id, p.input);
      }
      this.sim.step(this.inputs);
      if (this.sim.winner) {
        this.status = 'finished';
        this.announce();
        this.frame();
        return;
      }
    } else return;
    if (++this.ticks % (HZ / SNAPSHOT_HZ) === 0) this.frame();
  }

  announce() {
    const players = [...this.seats.values()].map((p) => ({
      ...p.player,
      id: p.id,
      host: p.host,
      connected: !!p.peer,
      ready: p.ready,
    }));
    this.broadcast({ type: 'room', players, status: this.status, config: this.sim.config, bots: this.bots });
  }

  frame() {
    const state = this.sim.snapshot(false);
    state.events = state.events.filter((e) => e.id > this.lastEvent);
    if (state.events.length) this.lastEvent = state.events.at(-1).id;
    // A lock belongs to its pilot. Only a missile's shooter and intended victim
    // need its guidance assignment. No opponent sees pending acquisitions.
    const frameId = ++this.frameId;
    for (const p of this.seats.values()) {
      if (!p.peer) continue;
      const { target, lock, lockState } = this.sim.find(p.id);
      const redact = (shot) =>
        shot.target && shot.target !== p.id && shot.source !== p.id ? { ...shot, target: null } : shot;
      const personal = {
        ...state,
        projectiles: state.projectiles.map(redact),
        events: state.events.map((e) => (e.type === 'fire' ? redact(e) : e)),
      };
      p.peer.send({
        type: 'frame',
        frameId,
        ack: p.ack,
        state: personal,
        tracking: { target, lock, lockState },
        tickRate: this.tickRate,
        countdown: this.countdown / HZ,
      });
    }
  }

  broadcast(data) {
    const raw = JSON.stringify(data);
    for (const p of this.seats.values()) p.peer?.write(raw);
  }
}
