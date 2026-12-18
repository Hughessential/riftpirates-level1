import { Vector2, Vector3 } from 'three';
import { interceptTime, finite } from '../../shared/Ballistics.js';
import { Projection, ReticleFrame } from '../targeting/ReticleFrame.js';
import { Input } from '../core/Input.js';
import { formations } from '../enemies/Formation.js';
import { projectileRadius, WEAPON_STYLES } from '../config/weapons.js';
import { BOLT_LIFE, MUZZLE_X, MUZZLE_Y, MUZZLE_Z, outsidePlayerRange, primaryAim } from './PrimaryTrajectory.js';
import { detectTarget } from './TargetingSystem.js';
import { blockedBetween } from './AugmentEffects.js';

const relative = new Vector3();
const point = new Vector3();
const neutral = new Vector3();
const course = new Vector3();
const average = new Vector3();
const previous = new Vector3();

export const weakPoint = target => target.kind === 'weakpoint' || target.kind === 'core';

// A ship braking into formation can be closing faster than the gun. Its
// instantaneous velocity would put the lead well behind the actual contact.
// Find the first crossing on that course, then solve with its mean velocity.
// Only the selected ship is sampled, up to 96 steps even with lab overrides.
function courseVelocity(game, ship, position, velocity, stats, origin) {
  if (!ship?.type || ship.escapeFlight) return velocity;
  const lab = game.testing.active && game.testing;
  const step = formations[lab?.settings?.behavior || ship.type.behavior];
  if (!step || ship.labFrozen || lab?.settings?.freezeEnemies) return velocity;
  course.copy(position);
  course.type = ship.type;
  course.phase = ship.phase;
  course.fx = ship.fx;
  course.fy = ship.fy;
  course.fz = ship.fz;
  course.strafeDir = ship.strafeDir;
  const rate = ship.actionScale * (ship.labSpeed ?? 1) * game.testing.getTuning('enemySpeed');
  const dt = Math.max(1 / 60, Math.min(stats.lifetime, 180 / stats.speed) / 96);
  let gap = course.distanceTo(origin);
  for (let i = 1; i <= 96; i++) {
    const t = i * dt;
    if (step === formations.hold && t * rate >= ship.repositionT) return velocity;
    previous.copy(course);
    course.phase += dt * rate;
    step(course, game.player, dt * rate);
    const next = course.distanceTo(origin) - stats.speed * t;
    if (next <= 0) {
      const fraction = gap / (gap - next);
      return average.lerpVectors(previous, course, fraction).sub(position).divideScalar((i - 1 + fraction) * dt);
    }
    if (t >= stats.lifetime) return average.subVectors(course, position).divideScalar(t);
    gap = next;
  }
  return velocity;
}

// Solve in the same player-relative world as ProjectilePool.update. Measured
// target motion already includes scrolling. Player shots inherit no velocity.
export function solveCampaign(game, position, velocity, stats, out, target) {
  const { origin, aim, direction } = out;
  out.time = out.tolerance = 0;
  out.valid = false;
  if (stats.homing > 0) return 'GUIDED';
  if (!finite(position) || !finite(origin) || !finite(velocity)) return 'INVALID';
  velocity = courseVelocity(game, target?.owner, position, velocity, stats, origin);
  const time = interceptTime(relative.subVectors(position, origin), velocity, stats.speed);
  if (!time || time >= stats.lifetime) return 'OUT OF RANGE';
  aim.copy(position).addScaledVector(velocity, time);
  if (!finite(aim) || outsidePlayerRange(aim) || aim.z > origin.z - .5) return 'OUT OF RANGE';
  const distance = stats.speed * time;
  // Check up to first contact, as in the swept collision path. A shield
  // behind a nearer sphere must not invalidate that sphere's solution.
  if (blockedBetween(game, origin, aim, Math.max(0, 1 - stats.aperture / distance))) return 'OBSTRUCTED';
  out.impact.copy(aim);
  direction.subVectors(aim, origin).normalize();
  out.time = time;
  out.tolerance = Math.atan2(stats.aperture, distance);
  out.valid = true;
  return '';
}

export class CampaignSight extends ReticleFrame {
  constructor() {
    super();
    this.position = new Vector3();
    this.velocity = new Vector3();
    this.bore = new Vector3();
    this.axisOrigin = new Vector3();
    this.axis = new Vector3();
    this.nearPoint = new Vector3();
    this.farPoint = new Vector3();
    this.far = new Projection();
    this.lead = new Vector2();
    this.impact = new Projection();
    this.cursor = { current: null };
  }

  reset() {
    super.reset();
    this.assisted = this.sampled = false;
    this.shots = this.opening = 0;
    this.destroyed = null;
    this.solution.time = 0;
  }

  // Sample the rendered position without calling syncPos on a gameplay
  // target. Enemy movement happens *after* the gun and assist update.
  observe(target, now, changed) {
    const dt = now - this.sampleTime;
    if (target.object3D) {
      target.object3D.getWorldPosition(this.position);
      if (target.offset) this.position.add(target.offset);
    } else this.position.copy(target.pos);
    if (changed || dt > .25 || dt < 0) {
      this.velocity.setScalar(0);
      this.sampled = false;
    } else if (dt > 0) {
      this.velocity.subVectors(this.position, this.lastTarget).multiplyScalar(1 / dt);
      this.sampled = this.velocity.lengthSq() < 300 ** 2;
    }
    this.sampleTime = now;
    this.lastTarget.copy(this.position);
    this.enemy.project(this.position, this, this.indicator * 12);
    this.distance = this.position.distanceTo(this.lastPosition);
  }

  launch(game, assisted, cursor) {
    const { player: p, weapon, testing } = game;
    const w = this.stats;
    const aim = primaryAim(p, assisted, cursor, neutral);
    const charged = p.stats.kineticCapacitor && weapon.charge >= 1;
    this.weapon = charged ? 'capacitor' : 'pulse';
    const rank = charged ? p.stats.kineticCapacitor : 1 + weapon.signature.stacks;
    w.interval = 1 / p.fireRate;
    w.speed = p.stats.projectileSpeed * testing.getTuning('playerProjectileSpeed');
    w.lifetime = BOLT_LIFE * testing.getTuning('playerProjectileLife');
    w.homing = testing.getTuning('homing', 0);
    w.radius = projectileRadius(WEAPON_STYLES[this.weapon], Math.log2(rank)) * testing.getTuning('playerProjectileSize');
    w.aperture = w.radius + (this.target?.radius || 0);
    const count = testing.getTuning('projectileCount');
    const spacing = testing.getTuning('spread') * Math.abs(aim.z) / 30;
    w.spread = (count - 1) * .5 * spacing / Math.max(.5, MUZZLE_Z - aim.z);
    // The gun flips sides just before it emits. A single common point
    // represents the volley. Even fans have no projectile on the centerline.
    const origin = this.solution.origin.set(p.x - weapon.muzzle * MUZZLE_X, p.y + MUZZLE_Y, MUZZLE_Z);
    this.bore.set(aim.x, aim.y, Math.min(aim.z, origin.z - .5));
    this.forward.subVectors(this.bore, origin).normalize();
    this.halfGap = count % 2 === 0 ? spacing * .5 : 0;
  }

  prediction(game, s, reset, dt) {
    const sol = this.solution;
    sol.valid = this.valid = false;
    sol.time = 0;
    if (!this.target) return 'NO TARGET';
    if (!s.prediction) return 'MANUAL';
    if (!this.sampled) return 'SAMPLING';
    const problem = solveCampaign(game, this.position, this.velocity, this.stats, sol, this.target);
    if (problem) return problem;
    this.raw.project(sol.aim, this);
    if (!this.raw.visible || !this.enemy.visible) return 'TURN';
    // Project the actual bore and intercept at equal travel time. Assist
    // aims at the current contact, never at the HUD's computed lead.
    const distance = this.stats.speed * sol.time;
    this.impact.project(point.copy(sol.origin).addScaledVector(this.forward, distance), this);
    if (!this.impact.visible) return 'TURN';
    this.angularError = this.forward.angleTo(sol.direction);
    if (this.halfGap) {
      const side = sol.aim.x < point.x ? -1 : 1;
      point.copy(this.bore);
      point.x += side * this.halfGap;
      this.angularError = point.sub(sol.origin).angleTo(sol.direction);
    }
    // Filter only the enemy-relative lead. A new contact never inherits
    // the previous lead, and camera motion applies in the current frame.
    const alpha = reset || !s.predictionSmoothing ? 1 : -Math.expm1(-dt / s.predictionSmoothing);
    this.delta.x += (this.raw.x - this.enemy.x - this.delta.x) * alpha;
    this.delta.y += (this.raw.y - this.enemy.y - this.delta.y) * alpha;
    this.lead.copy(this.enemy).add(this.delta);
    this.valid = true;
    return '';
  }

  reference(p, s, dt, snap, directed, travel) {
    // The mounts fire alternately through a common aim point. At any
    // given Z the midpoint of those two trajectories is the volley axis.
    // Keep the exact next barrel in solution.origin/forward for hit tests.
    this.axisOrigin.copy(this.solution.origin);
    this.axisOrigin.x = p.x;
    this.axis.subVectors(this.bore, this.axisOrigin);
    const range = this.axis.length();
    this.axis.divideScalar(range);

    // Steering opens the depth interval only. No transverse translation,
    // prediction or filtering is applied to either projected center.
    const input = Input.read();
    const steer = p.frozen ? 0 : Math.min(1, Math.hypot(input.x * s.perspectiveX, input.y * s.perspectiveY));
    // From a standstill the ship accelerates over several frames. Opening
    // faster than it travels would make one sight briefly move backwards.
    // Travel is scalar, never extrapolated or added to either position.
    const center = (s.nearDistance + s.farDistance) * .5;
    const response = s.responsiveness * (steer < this.opening ? s.convergenceSensitivity : 1);
    const change = (steer - this.opening) * -Math.expm1(-response * dt);
    if (snap) this.opening = 0;
    else this.opening += Math.min(change, travel * s.responsiveness / (5 * center));

    // The chase camera is above the guns and follows only partway out
    // to the edges. Ease the depth span at oblique views and on narrow
    // viewports, where the same world interval subtends a larger angle.
    const offset = point.subVectors(this.camera.position, this.axisOrigin).cross(this.axis).length();
    const aspect = Math.min(1, this.baseScale * 940 / this.h);
    const perspective = aspect / Math.hypot(1, offset / s.nearDistance);
    const strength = this.opening * (this.reduced ? s.motionMultiplier : 1);
    const span = (s.farDistance - s.nearDistance) * s.separation * perspective * (.035 + .965 * strength);
    // Explicit assist and lab cursor shots have a known convergence point.
    // Keep the primary exactly there even on a very close contact.
    const near = directed ? range : center - span * .5;
    const far = near + span * (directed ? Math.min(1, range / center) : 1);
    this.nearPoint.copy(this.axisOrigin).addScaledVector(this.axis, near);
    this.farPoint.copy(this.axisOrigin).addScaledVector(this.axis, far);
    this.near.project(this.nearPoint, this);
    this.far.project(this.farPoint, this);
    this.showFar = this.near.visible && this.far.visible;
    this.error = this.separation = this.near.distanceTo(this.far);
    this.tolerance = s.alignThreshold;
  }

  update(game, hud, s, dt) {
    const { player: p, weapon, targeting, testing, camera } = game;
    this.begin(camera, hud, s, dt);
    const elapsed = game.time - this.lastTime;
    const dx = p.x - this.lastPosition.x, dy = p.y - this.lastPosition.y;
    const snap = !this.ready || this.ship !== p.shipId || elapsed < 0 ||
      this.lastW !== this.w || this.lastH !== this.h || Math.hypot(dx, dy) > 5 + 80 * elapsed;
    this.lastW = this.w;
    this.lastH = this.h;
    this.lastTime = game.time;
    this.lastPosition.set(p.x, p.y, 0);
    this.ship = p.shipId;
    this.special = !!p.ultraUltimate?.active;
    this.reduced = s.reducedMotion;
    const cursor = Input.mouseFire && Input.aimPoint && testing.active ? testing.aimPoint(this.cursor) : null;
    const current = targeting.current;
    const assisted = !cursor && p.reticleLock && current?.alive && current.targetable &&
      current.pos.z < -2 && game.targets.includes(current) ? current : null;
    const target = assisted || (cursor ? this.cursor.current : detectTarget(p, game.targets));
    this.cursor.current = null;
    const changed = snap || this.target !== target;
    if (changed) this.pulseStart = -Infinity;
    this.target = target;
    this.targetId = target?.id ?? null;
    this.assisted = !!assisted;
    this.enemy.visible = false;
    if (target) this.observe(target, game.time, changed);
    this.launch(game, assisted, cursor);
    this.reference(p, s, dt, snap, cursor || assisted, Math.hypot(dx, dy));
    const wasValid = this.valid;
    this.reason = this.prediction(game, s, changed || !wasValid, dt);
    if (!this.valid) this.solution.valid = false;

    // Ordinary assistance is immediate. Only Predator's Gaze owns an
    // acquisition clock, and it has no effect on firing eligibility.
    const mark = assisted ? p.cosmicEffects?.markProgress(target) : null;
    this.lock = s.lockFeedback && assisted ? mark ?? 1 : 0;
    this.locked = this.lock === 1;
    this.lockCount = Number(this.locked);
    this.trackCount = Number(!!target);
    this.state = assisted ? (this.locked ? 'LOCKED' : this.lock ? 'ACQUIRING' : 'ASSIST') :
      !target ? 'IDLE' : cursor ? 'SELECTED' : changed ? 'DETECTED' : 'TRACKING';
    const bank = -Math.sin(p.group.rotation.z) * s.bankInfluence * .06 +
      (p.rollT > 0 ? p.rollDir * .15 * s.rollInfluence : 0);
    if (this.ready && weapon.shots > this.shots) this.fire('Ballistic');
    this.shots = weapon.shots;
    this.animate(s, dt, snap, bank, 'Ballistic', 0);
    this.confirmAlignment(s, changed, snap,
      !target || (this.valid && this.angularError <= this.solution.tolerance), !s.secondary);
  }
}
