import { Vector3, Quaternion } from 'three';
import { Simulation } from '../../shared/Simulation.js';
import {
  VERSION,
  HZ,
  SNAPSHOT_HZ,
  PORT,
  held,
  axes,
  buttons,
  localAddress,
  lockedKeys,
} from '../../shared/protocol.js';
import { validateConfig } from '../../shared/Config.js';

export const serverURL = () => 'ws://' + (globalThis.location?.hostname || '127.0.0.1') + ':' + PORT;

function pilot(player) {
  const { name, ship, classId, build, primary, secondary } = player;
  return { name, ship, classId, build, primary, secondary };
}

export class Network {
  constructor() {
    this.status = 'offline';
    this.sim = null;
    this.id = this.error = this.room = '';
    this.players = [];
    this.host = false;
    this.ping = this.countdown = this.snapshots = this.corrections = this.distance = this.retries = 0;
    this.pending = [];
    this.tickRate = null;
    this.frameId = this.lastEvent = 0;
    this.poses = new Map();
    this.shots = new Map();
    this.lastPosition = new Vector3();
    this.pulses = {};
    this.patch = {};
    this.elapsed = this.configTime = this.pingTime = this.frames = 0;
    this.windowStart = performance.now();
  }

  get canManage() {
    return this.host && ['lobby', 'countdown', 'playing', 'finished'].includes(this.status);
  }

  connect({ url, host, room, player = {}, config = {}, bots = 0 }) {
    this.disconnect();
    Object.assign(this, new Network());
    this.url = url?.trim() || serverURL();
    this.status = 'connecting';
    try {
      const target = new URL(this.url);
      if (
        target.protocol !== 'ws:' ||
        !localAddress(target.hostname, true) ||
        target.username ||
        target.password ||
        target.pathname !== '/' ||
        target.search ||
        target.hash
      )
        throw new Error();
    } catch {
      return this.fail('Use ws://127.0.0.1:8787 or a private LAN address');
    }
    const profile = pilot(player);
    this.open(
      host
        ? { type: 'host', config: validateConfig(config), player: profile, bots }
        : { type: 'join', room: room?.trim().toUpperCase(), player: profile },
    );
  }

  open(message) {
    let ws;
    try {
      ws = this.socket = new WebSocket(this.url);
    } catch {
      return this.fail('Cannot open local WebSocket');
    }
    ws.onopen = () => {
      if (ws === this.socket) this.send({ ...message, version: VERSION });
    };
    ws.onmessage = (event) => {
      if (ws !== this.socket) return;
      try {
        this.receive(JSON.parse(event.data));
      } catch (e) {
        console.error(e);
        this.fail('Incompatible arena data');
      }
    };
    ws.onerror = () => {}; // close owns recovery
    ws.onclose = (event) => {
      if (ws !== this.socket) return;
      if (!this.token || event.code === 1008 || this.retries >= 6)
        return this.fail('Server unavailable or seat expired');
      this.status = 'reconnecting';
      const pilot = this.sim?.find(this.id);
      if (pilot) Object.assign(pilot, { target: null, lock: 0, lockState: 'TRACK LOST', tracks: [] });
      this.pulses = {};
      this.patch = {};
      this.retry = setTimeout(
        () => this.open({ type: 'resume', id: this.id, room: this.room, token: this.token }),
        350 * ++this.retries,
      );
    };
  }

  receive(data) {
    if (data.type === 'error') {
      if (data.fatal) this.fail(data.message);
      else this.error = data.message;
    } else if (data.type === 'welcome') {
      this.retries = 0;
      this.id = data.id;
      this.room = data.room;
      this.token = data.token;
      this.seq = data.seq;
      this.pending.length = 0;
      this.poses.clear();
      if (this.sim) this.sim.events.length = 0;
      this.send({ type: 'ping', t: performance.now() });
    } else if (data.type === 'room') {
      this.players = data.players;
      this.bots = data.bots;
      this.host = !!this.players.find((p) => p.id === this.id)?.host;
      this.config = data.config;
      if (!this.sim) this.sim = new Simulation(data.config, { network: true });
      else this.sim.setConfig(data.config);
      this.status = data.status;
      if (this.status !== 'playing') {
        this.poses.clear();
        this.pending.length = 0;
        this.pulses = {};
        this.elapsed = 0;
      }
    } else if (data.type === 'frame') this.frame(data);
    else if (data.type === 'pong') this.ping = Math.round(performance.now() - data.t);
  }

  frame({ frameId, ack, state, tracking, countdown, tickRate }) {
    if (frameId <= this.frameId) return;
    this.frameId = frameId;
    this.countdown = countdown;
    this.tickRate = tickRate;
    const now = performance.now();
    this.frames++;
    if (now - this.windowStart >= 1000) {
      this.snapshots = Math.round((this.frames * 1000) / (now - this.windowStart));
      this.frames = 0;
      this.windowStart = now;
    }
    const self = this.sim.ships.find((s) => s.id === this.id);
    if (self) this.lastPosition.copy(self.position);
    // The server sends only new events. Keep hydrated vectors from recent
    // frames separate from the arrays in the incoming wire format.
    const previous = this.sim.events;
    this.shots.clear();
    for (const shot of this.sim.projectiles) this.shots.set(shot.id, shot);
    this.sim.applySnapshot(state);
    const me = this.sim.find(this.id);
    if (me) {
      const { target, lock, lockState } = tracking;
      Object.assign(me, tracking, { tracks: target ? [{ id: target, lock, state: lockState }] : [] });
    }
    // Events and frame numbers are monotonic across reconnects and rematches.
    this.sim.events = this.sim.events.filter((e) => {
      if (e.id <= this.lastEvent) return false;
      this.lastEvent = e.id;
      return true;
    });
    if (this.status === 'playing' || this.status === 'finished') {
      this.sim.events = previous
        .filter((e) => e.time >= state.time - 0.24)
        .concat(this.sim.events)
        .slice(-192);
    }
    if (this.status !== 'playing') return;
    while (this.pending.length && this.pending[0].seq <= ack) this.pending.shift();
    for (const intent of this.pending) this.sim.predict(this.id, intent.input);
    for (const ship of this.sim.ships) {
      if (ship.id === this.id) {
        this.distance = this.lastPosition.distanceTo(ship.position);
        if (this.distance > 0.05) this.corrections++;
        continue;
      }
      // Interpolate only remote transforms. Hits and resources always come
      // directly from the authoritative frame. Snap across respawns.
      let pose = this.poses.get(ship.id);
      if (!pose) {
        pose = { position: new Vector3(), rotation: new Quaternion(), to: new Vector3(), end: new Quaternion() };
        this.poses.set(ship.id, pose);
      }
      if (pose.dead !== ship.dead || pose.to.distanceTo(ship.position) > 250) {
        pose.to.copy(ship.position);
        pose.end.copy(ship.quaternion);
      }
      pose.dead = ship.dead;
      pose.position.copy(pose.to);
      pose.rotation.copy(pose.end);
      pose.to.copy(ship.position);
      pose.end.copy(ship.quaternion);
    }
    // Reuse the rendered vector and interpolate between confirmed positions.
    // Do not extrapolate a missile past cover before receiving its impact.
    for (const shot of this.sim.projectiles) {
      const prior = this.shots.get(shot.id);
      if (!prior) continue;
      shot.from = prior.to || prior.position.clone();
      shot.to = shot.position;
      shot.position = prior.position;
    }
    this.frameAt = now;
    this.interpolate(now);
  }

  interpolate(now) {
    const t = Math.min(1, ((now - this.frameAt) * SNAPSHOT_HZ) / 1000);
    for (const ship of this.sim.ships) {
      const pose = this.poses.get(ship.id);
      if (!pose) continue;
      ship.position.lerpVectors(pose.position, pose.to, t);
      ship.quaternion.slerpQuaternions(pose.rotation, pose.end, t);
    }
    for (const shot of this.sim.projectiles) {
      if (shot.from) shot.position.lerpVectors(shot.from, shot.to, t);
    }
  }

  update(dt, input = {}) {
    if (!this.sim || this.status === 'reconnecting') return;
    const now = performance.now();
    if (now - this.pingTime >= 1000) {
      this.pingTime = now;
      this.send({ type: 'ping', t: now });
    }
    if (this.canManage && now - this.configTime >= 100 && Object.keys(this.patch).length) {
      this.send({ type: 'configure', patch: this.patch });
      this.patch = {};
      this.configTime = now;
    }
    if (this.status !== 'playing') return;
    this.interpolate(now);
    for (const key of ['lock', 'cycle', 'release', 'dodge', 'armor']) if (input[key]) this.pulses[key] = input[key];
    this.elapsed += Math.min(0.1, dt);
    if (this.elapsed < 1 / HZ) return;
    let next = {};
    for (const key of axes) next[key] = Math.max(-1, Math.min(1, input[key] || 0));
    for (const key of buttons) next[key] = !!input[key];
    Object.assign(next, this.pulses);
    this.pulses = {};
    while (this.elapsed >= 1 / HZ) {
      this.elapsed -= 1 / HZ;
      if (this.pending.length >= HZ || !this.socket || this.socket.bufferedAmount > 32768) {
        this.elapsed = 0;
        break;
      }
      const intent = { type: 'input', seq: ++this.seq, input: next };
      this.send(intent);
      this.pending.push(intent);
      this.sim.predict(this.id, intent.input);
      next = held(next);
    }
  }

  send(message) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  setConfig(patch) {
    if (!this.canManage) return;
    Object.assign(this.patch, validateConfig(patch));
    for (const key of lockedKeys) delete this.patch[key];
  }

  ready(ready = true) {
    if (this.status === 'lobby') this.send({ type: 'ready', ready });
  }
  restart() {
    if (this.canManage) this.send({ type: 'restart' });
  }

  metrics() {
    return {
      ping: this.ping,
      quality: this.status,
      snapshots: this.snapshots,
      serverTick: this.tickRate ?? '—',
      error: +this.distance.toFixed(2),
      reconciliations: this.corrections,
    };
  }

  fail(message) {
    this.disconnect();
    this.status = 'error';
    this.error = message;
  }

  disconnect() {
    clearTimeout(this.retry);
    if (this.token) this.send({ type: 'leave' });
    this.socket?.close();
    this.socket = this.token = this.sim = null;
    this.id = this.room = '';
    this.host = false;
    this.config = null;
    this.patch = {};
    this.ping = this.countdown = this.bots = 0;
    this.pending.length = this.players.length = 0;
    this.poses.clear();
    this.shots.clear();
    this.status = 'offline';
  }
}
