import { Euler, Quaternion, Vector3 } from 'three';
import { defaults } from '../../../shared/Config.js';
import { DT, RADIUS } from '../../../shared/Flight.js';
import { visibleHostile } from '../../../shared/Targeting.js';
import { targetingDefaults } from '../../../shared/TargetingConfig.js';
import { weaponStats } from '../../../shared/Weapons.js';
import { patterns, scenarioDefaults } from './TargetingConfig.js';

// The training pilot supplies motion only, at the regular fixed simulation tick.
// Selection, acquisition, firing, sweeps, guidance, and damage all use live rules.
const nose = new Vector3(0, 0, -1);
const offset = new Vector3();
const spin = new Quaternion();
const noInput = Object.freeze({});
const launch = Object.freeze({ alt: true });
const drills = new Set([...Object.keys(patterns), 'group', 'multi', 'incoming', 'reference']);
const drillView = new Quaternion().setFromEuler(new Euler(-0.132, 0.112, 0));

export class TargetScenarios {
  constructor(arena) {
    this.arena = arena;
    this.options = { ...scenarioDefaults };
    this.paths = new Map();
    this.pilot = (ship) => this.move(ship);
  }

  stop() {
    const sim = this.arena.solo;
    if (this.reference) this.arena.panel?.targetTools?.endReference();
    if (sim.scenarioPilot === this.pilot) delete sim.scenarioPilot;
    this.paths.clear();
    this.frozen = this.reference = false;
    this.last = null;
  }

  run(key) {
    const a = this.arena,
      sim = a.solo;
    if (a.net || a.sim !== sim || !a.developer) return;
    if (key === 'clear') {
      for (const id of this.paths.keys()) sim.removeBot(id);
      this.stop();
      a.targeting.reset();
      a.panel.roster();
      a.panel.sync();
      return;
    }
    if (key === 'freeze' || key === 'resume') {
      this.frozen = key === 'freeze';
      a.panel.status(this.frozen ? 'Test pilots held' : 'Test pilots moving');
      return;
    }
    if (key === 'reset') key = this.last || 'spawn';
    if (key === 'spawn') key = this.options.pattern;
    if (!drills.has(key)) return;

    const panelOpen = a.panelOpen,
      reference = key === 'reference';
    this.stop();
    // Use the regular arena and roster. Never enter a room, change campaign
    // progress, persist gameplay overrides or send any of these inputs.
    for (const s of [...sim.ships]) if (s.bot) sim.removeBot(s.id);
    if (reference) {
      sim.setTargeting(targetingDefaults);
      const fields = [
        'seed',
        'asteroidDensity',
        'density',
        'assist',
        'hull',
        'shield',
        'Cruiser_hull',
        'Cruiser_shield',
        'range',
        'sensorRange',
        'lifetime',
        'lockTime',
        'projectileSpeed',
        'missileTracking',
        'Cruiser_velocity',
        'spawnSeparation',
        'gravity',
        'pulse',
        'combatRadius',
        'arenaRadius',
        'spread',
        'timeLimit',
        'scoreLimit',
      ];
      sim.setConfig({ ...Object.fromEntries(fields.map((k) => [k, defaults[k]])), landmarkScale: 0.8 });
      Object.assign(a.player, {
        ship: 'rift-talon',
        classId: 'Cruiser',
        build: 'Stock',
        primary: 'Ballistic',
        secondary: 'Missile',
      });
    }
    if (key === 'multi') {
      a.player.secondary = 'Missile';
      sim.setTargeting({ multiLock: true, tracking: true, autoAcquire: true });
    }
    a.configure({ mode: reference ? 'Duel' : 'Training', freezeAI: false, camera: 'Chase' });
    sim.updatePlayer(a.id, a.player);
    sim.restart();
    a.begin();
    this.last = key;
    sim.scenarioPilot = this.pilot;
    a.me.protection = 0;

    if (reference) this.stageReference();
    else {
      const count = key === 'multi' || key === 'group' ? this.options.count : 1;
      for (let i = 0; i < count; i++) this.place(key, i, count);
      if (panelOpen) a.open();
    }
    a.panel.roster();
    a.panel.sync();
  }

  add(position, key, name, classId = this.options.classId) {
    const s = this.arena.solo.addBot({ name, classId, team: 2, secondary: 'Missile' });
    s.protection = 0;
    s.position.copy(position);
    s.previous.copy(position);
    s.nav.copy(position);
    s.quaternion.setFromUnitVectors(nose, offset.subVectors(this.arena.me.position, position).normalize());
    const angle = (this.options.angle * Math.PI) / 180;
    const axis = new Vector3(Math.cos(angle), Math.sin(angle), 0).applyQuaternion(this.arena.me.quaternion);
    const forward = nose.clone().applyQuaternion(this.arena.me.quaternion);
    this.paths.set(s.id, {
      key,
      base: position.clone(),
      forward,
      axis,
      up: axis.clone().cross(forward),
      time: 0,
      distance: position.distanceTo(this.arena.me.position),
      speed: this.options.speed,
      attitude: s.quaternion.clone(),
      deaths: 0,
    });
    return s;
  }

  place(key, i, count) {
    const { me, solo: sim } = this.arena;
    const d = this.options.distance;
    // A staggered ring keeps all four standard multi-lock stations in cone.
    const angle = (i / count) * Math.PI * 2;
    const p = new Vector3(0, 0, key === 'behind' ? 1 : -1);
    if (count > 1) p.set(0.25 * Math.cos(angle), 0.22 * Math.sin(angle), -1);
    if (key === 'incoming') p.set(0.28, 0.13, 1);
    p.applyQuaternion(me.quaternion).setLength(d).add(me.position);
    if (key === 'obstructed') {
      // Use actual cover in the active world, including user-edited densities.
      const cover = sim.world.objects
        .filter((o) => !sim.world.destroyed.has(o.id) && o.position.z < me.position.z)
        .sort((l, r) => l.position.distanceToSquared(me.position) - r.position.distanceToSquared(me.position))
        .find((o) => {
          const span = o.radius || o.half.length();
          p.copy(o.position).addScaledVector(offset.subVectors(o.position, me.position).normalize(), span + 50);
          return !sim.world.blocked(p, p, RADIUS) && sim.world.blocked(me.position, p);
        });
      if (!cover) return;
      me.quaternion.setFromUnitVectors(nose, offset.subVectors(cover.position, me.position).normalize());
      this.arena.rig.snap = true;
    }
    const s = this.add(p, key, i === 0 ? 'KESTREL' : 'Wing ' + (i + 1));
    if (key === 'incoming') s.tactic = 'Missile drill';
  }

  move(s) {
    const path = this.paths.get(s.id);
    if (!path) return false;
    if (path.deaths !== s.deaths) {
      path.deaths = s.deaths;
      path.time = 0;
      path.started = false;
      s.previous.copy(path.base);
      s.position.copy(path.base);
    }
    const { base, forward, axis, up, key, speed, distance } = path;
    s.input = noInput;
    if (this.frozen) {
      s.velocity.setScalar(0);
      return true;
    }
    path.time += DT;
    const span = Math.max(22, Math.min(600, distance * 0.31));
    const phase = (path.time * speed) / span;
    const next = offset.copy(base);
    switch (key) {
      case 'reference':
      case 'moving':
      case 'lateral':
        next.addScaledVector(axis, span * Math.sin(phase * (key === 'lateral' ? 1.8 : 1)));
        break;
      case 'toward':
      case 'away': {
        const excursion = Math.max(1, distance - 80);
        next.addScaledVector(
          forward,
          (key === 'toward' ? -1 : 1) * excursion * Math.sin((path.time * speed) / excursion),
        );
        break;
      }
      case 'orbit':
        next.addScaledVector(axis, span * Math.cos(phase)).addScaledVector(up, span * Math.sin(phase));
        break;
      case 'evasive':
        next.addScaledVector(axis, span * Math.sin(phase)).addScaledVector(up, 0.42 * span * Math.sin(phase * 3));
        break;
      case 'accelerate':
        next.addScaledVector(axis, span * Math.sin(phase) ** 3);
        break;
      case 'rotate':
        s.quaternion.copy(path.attitude).multiply(spin.setFromAxisAngle(nose, phase));
        break;
      case 'incoming':
        s.quaternion.setFromUnitVectors(nose, s.nav.subVectors(this.arena.me.position, s.position).normalize());
        s.target = visibleHostile(this.arena.solo, s, this.arena.me) ? this.arena.id : null;
        if (s.lock >= 1 && !s.shots) s.input = launch;
        break;
    }
    if (!path.started) {
      // Initial placement and respawns don't sweep the gap from a spawn pad.
      if (key === 'orbit') s.previous.copy(base).addScaledVector(axis, span);
      path.started = true;
    }
    s.velocity.subVectors(next, s.previous).multiplyScalar(1 / DT);
    s.position.copy(next);
    s.nav.copy(next);
    s.tactic = 'Test · ' + key;
    return true;
  }

  stageReference() {
    const a = this.arena,
      me = a.me,
      sim = a.solo;
    // A calibrated chase-camera pose, in meters. The physical target and
    // muzzle ray reproduce the approved composition at a 56° vertical FOV.
    // No HUD coordinates, lock percentages or synthetic hits are injected.
    me.position.set(-0.379, -126.275, 2396.792);
    me.previous.copy(me.position);
    me.quaternion.setFromUnitVectors(nose, new Vector3(-0.280183, -0.151676, -0.947888).normalize());
    me.quaternion.multiply(spin.setFromAxisAngle(nose, 0.08));
    const s = this.add(new Vector3(90.567, -131.751, 1643.28), 'reference', 'KESTREL', 'Cruiser');
    sim.updatePlayer(s.id, { ship: 'gold-revenant' });
    const path = this.paths.get(s.id);
    const impact = new Vector3(-38.423, -150.098, 1663.443);
    path.axis.subVectors(impact, s.position).normalize();
    path.speed = (impact.distanceTo(s.position) * weaponStats(me, sim.config).speed) / impact.distanceTo(me.position);
    s.position.addScaledVector(path.axis, -path.speed * DT);
    path.time = -DT;
    this.frozen = true;
    const duration = Math.round((me.stats.lock * 0.82) / DT);
    for (let i = 1; i < duration; i++) sim.step();
    this.frozen = false;
    sim.step();
    s.quaternion.setFromUnitVectors(nose, path.axis);
    s.quaternion.multiply(spin.setFromAxisAngle(nose, -0.82));
    a.animationTime = sim.time;
    a.events();
    a.pause(true);
    this.reference = true;
    a.panel.targetTools.beginReference();
  }

  camera() {
    if (!this.reference) return;
    const a = this.arena;
    if (!a.paused || !a.running || a.inspect || a.settings.camera !== 'Chase') {
      this.reference = false;
      a.panel.targetTools.endReference();
      a.rig.snap = true;
      return;
    }
    const camera = a.rig.camera;
    camera.position.set(6.315, -103.755, 2453.473);
    camera.quaternion.copy(drillView);
    camera.fov = 56;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
