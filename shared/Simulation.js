import { Vector3, Quaternion } from 'three';
import { defaults, validateConfig, statsFor } from './Config.js';
import { World, seedRandom } from './World.js';
import { fly, contact, DT } from './Flight.js';
import { aim, shoot, projectiles } from './Weapons.js';
import { spawn } from './Spawns.js';
import { tickPowers, pulseField, blink } from './Powers.js';
import { targetingDefaults, validateTargeting } from './TargetingConfig.js';
import { forgetTarget, resetTracking } from './Targeting.js';
import { pilot } from './Bots.js';

const worldKeys = ['seed', 'density', 'asteroidDensity', 'landmarkScale', 'destructible'];
const options = ['name', 'ship', 'classId', 'build', 'primary', 'secondary', 'team', 'difficulty', 'personality'];
const botNames = ['Kestrel', 'Brine', 'Wick', 'Vesper', 'Copper', 'Flint', 'Keel', 'Shale'];
const idle = Object.freeze({});
const toVector = (a) => new Vector3().fromArray(a);
const pack = (v) => v.toArray().map((n) => +n.toFixed(5));

function configure(s, c, rules, values) {
  for (const key of options) if (values?.[key] !== undefined) s[key] = values[key];
  s.stats = statsFor(s, c);
  s.stats.targeting = rules;
  s.health = s.maxHealth ? (s.health * s.stats.hull) / s.maxHealth : s.stats.hull;
  s.shield = s.maxShield ? (s.shield * s.stats.shield) / s.maxShield : s.stats.shield;
  s.maxHealth = s.stats.hull;
  s.maxShield = s.stats.shield;
}

function resetScore(s) {
  Object.assign(s, { kills: 0, deaths: 0, hits: 0, shots: 0, damage: 0, dps: 0, samples: [], spawned: false });
}

export class Simulation {
  constructor(config = {}, { network = false } = {}) {
    this.network = network;
    this.targeting = network ? targetingDefaults : { ...targetingDefaults };
    this.config = { ...defaults, ...validateConfig(config) };
    this.world = new World(this.config);
    this.ships = [];
    this.projectiles = [];
    this.events = [];
    this.pool = [];
    this.serial = this.botCount = 0;
    this.restart();
  }

  setTargeting(patch) {
    if (this.network) return false;
    Object.assign(this.targeting, validateTargeting(patch));
    for (const ship of this.ships) {
      if (!this.targeting.tracking) resetTracking(ship);
      else ship.aimControl.next = 0;
    }
    return true;
  }

  setConfig(patch) {
    const c = { ...this.config, ...validateConfig(patch) };
    if (worldKeys.some((k) => this.config[k] !== c[k])) this.world = new World(c);
    this.config = c;
    for (const s of this.ships) configure(s, c, this.targeting);
  }

  find(id) {
    return this.ships.find((s) => s.id === id);
  }

  addPlayer(id, profile = {}) {
    if (this.find(id) || this.ships.length >= 24) return null;
    const s = {
      id,
      name: 'Pilot',
      ship: 'rift-talon',
      classId: 'Cruiser',
      build: 'Stock',
      primary: 'Ballistic',
      secondary: 'Missile',
      team: (this.ships.length % 2) + 1,
      bot: false,
      position: new Vector3(),
      velocity: new Vector3(),
      previous: new Vector3(),
      nav: new Vector3(),
      quaternion: new Quaternion(),
    };
    configure(s, this.config, this.targeting, profile);
    this.ships.push(s);
    resetScore(s);
    spawn(this, s, true);
    return s;
  }

  updatePlayer(id, patch) {
    const s = this.find(id);
    if (s) configure(s, this.config, this.targeting, patch);
    return s;
  }

  removePlayer(id) {
    forgetTarget(this, id);
    this.ships = this.ships.filter((s) => s.id !== id);
    this.projectiles = this.projectiles.filter((p) => p.source !== id);
  }

  addBot(profile = {}) {
    const n = ++this.botCount;
    const name = botNames[(n - 1) % botNames.length] + (n > botNames.length ? ' ' + n : '');
    const s = this.addPlayer('bot' + n, { name, ship: 'void-corsair', ...profile });
    if (s) s.bot = true;
    return s;
  }

  removeBot(id) {
    const bot = id ? this.find(id) : this.ships.findLast((s) => s.bot);
    if (bot?.bot) this.removePlayer(bot.id);
  }

  resetBots() {
    for (const s of this.ships) if (s.bot) spawn(this, s, true);
  }
  recover(id) {
    const s = this.find(id);
    if (s) spawn(this, s, false);
  }
  repair(id) {
    const s = this.find(id);
    if (!s) return;
    if (s.dead) return this.recover(id);
    s.health = s.maxHealth;
    s.shield = s.maxShield;
    s.boost = 1;
  }

  restart() {
    this.random = seedRandom(this.config.seed ^ 0x3d79);
    this.time = this.tick = 0;
    this.winner = null;
    this.teamScores = { 1: 0, 2: 0 };
    this.world.destroyed.clear();
    this.world.health.clear();
    this.projectiles.length = this.events.length = 0;
    this.deaths = [];
    for (const s of this.ships) resetScore(s);
    for (const s of this.ships) spawn(this, s, true);
  }

  emit(type, position, source, target, details) {
    this.events.push({
      id: ++this.serial,
      time: this.time,
      type,
      position: position.clone(),
      source,
      target,
      ...details,
    });
  }

  damage(s, owner, amount, weapon, critical = false) {
    const c = this.config;
    if (s.dead || s.protection > 0 || s.armorTime > 0 || s.ultraActive || (!s.bot && c.godMode) || this.winner)
      return false;
    if (s.bot && this.targeting.invulnerableTargets) return false;
    if (s.bot && c.mode === 'Training') amount *= c.targetDamage;
    const shield = Math.min(s.shield, amount);
    const hull = Math.min(s.health, (amount - shield) * s.stats.vulnerability);
    const damage = shield + hull;
    if (damage <= 0) return false;
    s.shield -= shield;
    s.health -= hull;
    s.lastAttacker = owner?.id ?? null;
    s.breakdown[weapon] = (s.breakdown[weapon] || 0) + damage;
    s.recharge = c.shieldDelay;
    if (owner) {
      owner.damage += damage;
      owner.samples.push({ time: this.time, damage });
    }
    const effect = shield ? (s.shield ? 'shield' : 'break') : 'hull';
    this.emit(effect, s.position, s.lastAttacker, s.id, { weapon, damage, critical });
    if (s.health === 0) {
      s.dead = true;
      forgetTarget(this, s.id, 'DESTROYED');
      s.boosting = false;
      s.deaths++;
      s.respawn = c.respawnDelay;
      this.deaths.push(s.position.clone());
      if (this.deaths.length > 8) this.deaths.shift();
      if (owner && hostileTeam(c, owner, s)) {
        owner.kills++;
        this.teamScores[owner.team]++;
      }
      this.emit('kill', s.position, s.lastAttacker, s.id, { weapon, damage, critical });
    }
    return true;
  }

  checkWinner() {
    const c = this.config;
    if (!['Team Deathmatch', 'Duel', 'Free-for-all'].includes(c.mode)) return;
    const teams = c.mode === 'Team Deathmatch';
    const expired = c.timeLimit > 0 && this.time >= c.timeLimit;
    if (
      !expired &&
      !(teams
        ? Math.max(...Object.values(this.teamScores)) >= c.scoreLimit
        : this.ships.some((s) => s.kills >= c.scoreLimit))
    )
      return;
    const leaders = teams
      ? Object.entries(this.teamScores).map(([n, score]) => ['Team ' + n, score])
      : this.ships.map((s) => [s.id, s.kills]);
    leaders.sort((a, b) => b[1] - a[1]);
    this.winner = !leaders.length || leaders[0][1] === leaders[1]?.[1] ? 'Draw' : leaders[0][0];
  }

  predict(id, input) {
    const s = this.find(id);
    if (s && !s.dead && !this.winner) fly(s, input, this.config, this.world);
  }

  contacts() {
    const c = this.config;
    if (c.collision === 'Disabled') return;
    for (let i = 0; i < this.ships.length; i++) {
      const a = this.ships[i];
      if (a.dead || a.protection) continue;
      for (let j = 0; j < i && !a.dead; j++) {
        const b = this.ships[j];
        if (b.dead || b.protection) continue;
        const speed = contact(a, b, c.collision);
        if (speed <= 90 || c.collision === 'Deflect') continue;
        if (!c.friendlyFire && !hostileTeam(c, a, b)) continue;
        const damage = (speed - 90) * 0.1 * c.collisionDamage;
        this.damage(a, b, damage, 'Ram');
        this.damage(b, a, damage, 'Ram');
      }
    }
  }

  step(inputs) {
    if (this.winner) return;
    const c = this.config;
    this.time = ++this.tick * DT;
    while (this.events.length && this.events[0].time < this.time - 0.24) this.events.shift();
    // Apply protection simultaneously, before hazards and shots resolve.
    for (const s of this.ships) {
      if (!s.bot && !s.dead) tickPowers(this, s, inputs?.get(s.id) || idle);
    }
    const pulse = c.pulse && this.tick % 720 === 0;
    if (pulse) this.emit('pulse', this.world.landmarks[0].position, null, null);
    for (const s of this.ships) {
      s.previous.copy(s.position);
      s.input = idle;
      while (s.samples.length && s.samples[0].time <= this.time - 2) s.samples.shift();
      s.dps = s.samples.reduce((sum, row) => sum + row.damage, 0) / 2;
      if (s.dead) {
        if ((s.respawn -= DT) <= 0) spawn(this, s, false);
        continue;
      }
      s.protection = Math.max(0, s.protection - DT);
      if ((s.recharge -= DT) <= 0) s.shield = Math.min(s.maxShield, s.shield + s.stats.regen * DT);
      if (pulse && s.position.distanceTo(this.world.landmarks[0].position) < 1200) this.damage(s, null, 80, 'Rift');
      if (s.dead || (s.bot && c.freezeAI)) continue;
      if (s.bot && !this.network && this.scenarioPilot?.(s)) continue;
      s.input = s.bot ? pilot(this, s) : inputs?.get(s.id) || idle;
      const rolling = s.rolling,
        boosting = s.boosting;
      const speed = fly(s, s.input, c, this.world);
      if (speed > 70 && (c.collision === 'Full' || c.collision === 'Damage')) {
        this.damage(s, null, (speed - 70) * 0.24 * c.collisionDamage, 'Impact');
      }
      if (s.blinkAxis) blink(this, s, !rolling);
      if (!rolling && s.rolling) this.emit('roll', s.position, s.id, null);
      if (!boosting && s.boosting) this.emit('boost', s.position, s.id, null);
    }
    this.contacts();
    for (const s of this.ships) if (s.ultraActive) pulseField(this, s);
    for (const s of this.ships) {
      if (s.dead || (s.bot && c.freezeAI)) continue;
      aim(this, s, s.input);
      shoot(this, s, s.bot && this.targeting.disableBotFire ? idle : s.input);
    }
    projectiles(this);
    if (this.events.length > 192) this.events.splice(0, this.events.length - 192);
    this.checkWinner();
  }

  snapshot(withConfig = true) {
    return {
      ...(withConfig && { config: this.config }),
      time: this.time,
      tick: this.tick,
      winner: this.winner,
      teamScores: { ...this.teamScores },
      destroyed: [...this.world.destroyed],
      ships: this.ships.map(
        ({ stats, previous, samples, input, brain, nav, aimControl, lock, target, tracks, lockState, ...s }) => ({
          ...s,
          ...(!this.network && { lock, target, lockState, tracks: tracks.map((t) => ({ ...t })) }),
          position: pack(s.position),
          quaternion: pack(s.quaternion),
          velocity: pack(s.velocity),
          ...(!this.network && { nav: pack(nav) }),
          breakdown: { ...s.breakdown },
        }),
      ),
      projectiles: this.projectiles.map((p) => ({
        id: p.id,
        weapon: p.weapon,
        source: p.source,
        target: p.target,
        ...(p.ultra && { ultra: true, launched: p.launched }),
        radius: p.radius,
        position: pack(p.position),
        velocity: pack(p.velocity),
      })),
      events: this.events.map((e) => ({ ...e, position: pack(e.position), end: e.end && pack(e.end) })),
    };
  }

  applySnapshot(data) {
    if (data.config) this.setConfig(data.config);
    this.time = data.time;
    this.tick = data.tick;
    this.winner = data.winner;
    this.teamScores = { ...data.teamScores };
    this.world.destroyed = new Set(data.destroyed);
    this.ships = data.ships.map((s) => ({
      ...s,
      blinkAxis: s.blinkAxis && new Vector3().copy(s.blinkAxis),
      position: toVector(s.position),
      previous: toVector(s.position),
      quaternion: new Quaternion().fromArray(s.quaternion).normalize(),
      velocity: toVector(s.velocity),
      nav: toVector(s.nav ?? s.position),
      stats: { ...statsFor(s, this.config), targeting: this.targeting },
      aimControl: { next: 0, manual: false, released: false, notice: 0 },
      samples: [],
    }));
    this.projectiles = data.projectiles.map((p) => ({
      ...p,
      position: toVector(p.position),
      velocity: toVector(p.velocity),
    }));
    this.events = data.events.map((e) => ({ ...e, position: toVector(e.position), end: e.end && toVector(e.end) }));
  }
}

function hostileTeam(c, owner, victim) {
  return c.mode !== 'Team Deathmatch' || owner.team !== victim.team;
}
