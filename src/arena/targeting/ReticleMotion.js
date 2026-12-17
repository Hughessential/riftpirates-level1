import { Vector2, Vector3, Quaternion, MathUtils } from 'three';
import { predictAim, createSolution, weaponStats } from '../../../shared/Weapons.js';

const { clamp, degToRad } = MathUtils;
const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0),
  Z = new Vector3(0, 0, 1);
const point = new Vector3(),
  travel = new Vector3(),
  turn = new Quaternion(),
  orientation = new Quaternion();
const damping = (hz, dt, smoothing) => (smoothing === 0 ? 1 : -Math.expm1((-hz * dt * 0.65) / smoothing));
const profiles = {
  Ballistic: [1, 1],
  Scatter: [1.08, 1.6],
  Railgun: [0.8, 1.15],
  Plasma: [1, 1.35],
  Beam: [0.87, 0.32],
  Missile: [1, 0.85],
};

// The HUD coordinate system is top-left, Y down. Preserve view-space bearing
// even for negative depth, where dividing by clip W would mirror a warning.
export class Projection extends Vector2 {
  project(p, f, margin = 0) {
    point.copy(p).applyMatrix4(f.camera.matrixWorldInverse);
    this.depth = -point.z;
    this.dx = point.x;
    this.dy = -point.y;
    this.front = this.depth > f.camera.near;
    const k = f.focal / Math.max(0.001, Math.abs(this.depth));
    this.set(f.w / 2 + this.dx * k, f.h / 2 + this.dy * k);
    if (!Number.isFinite(this.x + this.y)) {
      this.set(f.w / 2, f.h / 2);
      this.front = false;
      this.dx = this.dy = 0;
    }
    this.visible =
      this.front &&
      this.depth < f.camera.far &&
      this.x > margin &&
      this.y > margin &&
      this.x < f.w - margin &&
      this.y < f.h - margin;
    return this;
  }
}

export function alignment(previous, error, entry, release, valid) {
  return !!valid && error <= (previous ? Math.max(entry, release) : entry);
}

export class ReticleMotion {
  constructor() {
    this.near = new Projection();
    this.enemy = new Projection();
    this.raw = new Projection();
    this.far = new Vector2();
    this.forward = new Vector3();
    this.lastPosition = new Vector3();
    this.lastTarget = new Vector3();
    this.lastVelocity = new Vector3();
    this.accel = new Vector3();
    this.delta = new Vector2();
    this.solution = createSolution();
    this.stats = {};
    this.options = {};
    this.reset();
  }

  reset() {
    this.ready = this.aligned = this.valid = this.showFar = this.nested = this.confirmed = this.locked = false;
    this.lock = this.lockCount = this.trackCount = 0;
    this.state = 'IDLE';
    this.target = this.targetId = this.hit = this.threat = null;
    this.lastSolve = this.lastPulse = this.pulseStart = -Infinity;
    this.clock = this.time = this.bank = this.kick = this.sustain = this.confirm = this.separation = 0;
    this.shotTime = -Infinity;
    this.expansion = this.size = 1;
    this.delta.set(0, 0);
    this.accel.setScalar(0);
    this.solution.valid = false;
    this.updateMs = this.renderMs = 0;
  }

  fire(name) {
    this.shotTime = this.time;
    this.sustain = Math.min(1, this.sustain + 0.36);
    this.impulse = profiles[name]?.[1] || 1;
  }

  predict(a, s, target, changed, dt) {
    const { me, sim } = a,
      out = this.solution;
    const elapsed = this.clock - this.lastSolve;
    const latency = a.net ? Math.min(0.24, 0.05 + (a.net.ping || 0) * 0.001) : 0;
    if (!target || !s.prediction || !s.showIntercept) {
      out.valid = false;
      out.reason = target ? 'MANUAL' : 'NO TARGET';
      this.lastSolve = -Infinity;
      return;
    }
    if (changed || !Number.isFinite(elapsed)) this.accel.setScalar(0);
    else if (dt && elapsed > 0 && elapsed < 0.25) {
      travel
        .subVectors(target.velocity, this.lastVelocity)
        .multiplyScalar(1 / dt)
        .clampLength(0, 1200);
      this.accel.lerp(travel, -Math.expm1(-dt * 12));
    }
    this.lastVelocity.copy(target.velocity);
    if (changed || a.paused || elapsed + 1e-6 >= 1 / s.predictionHz || out.mode === 'guided') {
      this.options.horizon = s.horizon;
      this.options.latency = latency;
      this.options.acceleration = s.acceleration ? this.accel : undefined;
      predictAim(sim, me, target, me.primary, out, this.options);
      this.lastSolve = this.clock;
    }
    if (out.valid && out.confidence < s.confidence) {
      out.valid = false;
      out.reason = 'LOW CONFIDENCE';
    }
  }

  // Forecast the nose under the current ship-local flight commands. The
  // velocity term moves the future muzzle, without steering the actual shot.
  freeSight(a, s, dt, reset, dist) {
    const { me, controls } = a;
    const look = 0.105 * s.motion * s.separation * (this.reduced ? s.motionMultiplier : 1);
    const yaw = controls?.yaw || 0,
      pitch = controls?.pitch || 0;
    const angle = me.stats.turn * look * s.angularInfluence;
    const roll = me.rolling
      ? (me.rollSign * Math.PI * 2) / me.rollTime
      : (controls?.roll || 0) * degToRad(a.config.rollSpeed);
    orientation
      .copy(me.quaternion)
      .multiply(turn.setFromAxisAngle(Z, -roll * look * 0.5))
      .multiply(turn.setFromAxisAngle(Y, -yaw * angle))
      .multiply(turn.setFromAxisAngle(X, pitch * angle));
    travel
      .set(0, 0, -dist)
      .applyQuaternion(orientation)
      .add(me.position)
      .addScaledVector(me.velocity, look * (me.boosting ? s.boostInfluence : 1));
    this.raw.project(travel, this);
    const dx = (this.raw.x - this.near.x) * s.inertiaX,
      dy = (this.raw.y - this.near.y) * s.inertiaY;
    const d = Math.hypot(dx, dy) / this.scale;
    // The minimum is a dead band, never a synthetic offset from the ray.
    const gain = d <= s.minSeparation || !this.raw.front ? 0 : Math.min(1, s.maxSeparation / d);
    const w = reset ? 1 : damping(d < 1 ? s.returnSpeed : s.farResponse, dt, s.smoothing);
    this.delta.x += (dx * gain - this.delta.x) * w;
    this.delta.y += (dy * gain - this.delta.y) * w;
    this.far.copy(this.near).add(this.delta);
    this.showFar =
      this.near.visible &&
      this.raw.front &&
      this.far.x > 0 &&
      this.far.y > 0 &&
      this.far.x < this.w &&
      this.far.y < this.h;
    this.error = this.separation = this.delta.length();
  }

  update(a, hud, s, target, dt) {
    const { me, sim, rig } = a;
    this.camera = rig.camera;
    this.w = hud.w;
    this.h = hud.h;
    this.deviceScale = hud.deviceScale;
    this.focal = this.h * 0.5 * this.camera.projectionMatrix.elements[5];
    this.baseScale = clamp(Math.min(this.w / 1672, this.h / 940), 0.65, 2.5);
    this.scale = this.baseScale * s.scale;
    this.indicator = this.baseScale * s.hudScale * s.indicatorScale;
    this.clock += dt;
    this.time += dt;
    const snap =
      !this.ready ||
      this.view !== a.settings.camera ||
      this.ship !== me.ship ||
      this.lastPosition.distanceToSquared(me.position) > (60 + 2 * me.velocity.length() * dt) ** 2;
    const changed =
      snap ||
      this.targetId !== (target?.id ?? null) ||
      this.weapon !== me.primary ||
      (target && this.lastTarget.distanceToSquared(target.position) > (60 + target.velocity.length() * dt * 2) ** 2);
    const reset = changed || a.paused || this.lastW !== hud.w || this.lastH !== hud.h;
    this.lastW = hud.w;
    this.lastH = hud.h;
    if (snap) this.lastPulse = -Infinity;
    if (changed) this.pulseStart = -Infinity;
    this.reduced = s.reducedMotion || a.settings.reducedMotion;
    this.special = me.ultraActive;
    this.target = target;
    this.targetId = target?.id ?? null;
    this.view = a.settings.camera;
    this.ship = me.ship;
    this.weapon = me.primary;
    weaponStats(me, sim.config, me.primary, this.stats);
    this.forward.set(0, 0, -1).applyQuaternion(me.quaternion);
    this.distance = target ? me.position.distanceTo(target.position) : 0;
    if (target) this.lastTarget.copy(target.position);
    this.lastPosition.copy(me.position);
    if (target) this.enemy.project(target.position, this, 12 * this.indicator);
    else this.enemy.visible = false;
    this.predict(a, s, target, changed, dt);
    const sol = this.solution;
    const direct = !!target && s.prediction && s.showIntercept && s.algorithm === 'Direct' && sol.mode === 'ballistic';
    this.valid = !!target && sol.valid && !direct;
    this.reason = direct ? 'DIRECT' : sol.reason;
    const aim = sol.valid && !direct ? sol.aim : target?.position;
    // Use equal depths for the two rays so that zero angular error projects
    // to coincident points in a chase camera as well as in the cockpit.
    const depth = aim && sol.valid ? me.position.distanceTo(aim) : target ? s.fallbackDistance : s.convergence;
    const d = Math.min(this.stats.range, depth || s.fallbackDistance);
    point.copy(me.position).addScaledVector(this.forward, d);
    const obstruction = sim.world.sweep(me.position, point, this.stats.radius);
    this.near.project(obstruction ? obstruction.point : point, this);
    this.showFar = false;
    this.separation = this.error = this.angularError = 0;
    this.tolerance = s.alignThreshold;
    this.far.copy(this.near);
    if (!target) {
      this.freeSight(a, s, dt, reset, obstruction ? me.position.distanceTo(obstruction.point) : d);
      if (me.target || me.lockState === 'OBSTRUCTED' || me.lockState === 'OUT OF RANGE') this.showFar = false;
    } else if (this.valid || (direct && sol.valid)) {
      this.raw.project(direct ? target.position : sol.aim, this);
      this.angularError = this.forward.angleTo(sol.direction);
      this.error = this.near.distanceTo(this.raw);
      this.tolerance = Math.min(s.alignThreshold, (this.focal * Math.tan(sol.tolerance)) / this.scale);
      this.showFar = this.raw.visible && this.enemy.visible && this.error <= s.maxSeparation * this.scale;
      if (!this.showFar) {
        this.valid = false;
        this.reason = 'TURN';
      }
      const alpha =
        reset || !s.predictionSmoothing || !s.smoothing ? 1 : -Math.expm1(-dt / (s.predictionSmoothing * s.smoothing));
      const dx = this.raw.x - this.near.x,
        dy = this.raw.y - this.near.y;
      this.delta.x += (dx - this.delta.x) * alpha;
      this.delta.y += (dy - this.delta.y) * alpha;
      // Limit filtering error to a few design pixels. Alignment always uses
      // the unfiltered solution, including for small and distant targets.
      const lag = Math.hypot(this.delta.x - dx, this.delta.y - dy);
      if (lag > 0) {
        const k = Math.min(1, Math.min(3 * this.scale, this.error * 0.18) / lag);
        this.delta.set(dx + (this.delta.x - dx) * k, dy + (this.delta.y - dy) * k);
      }
      this.far.copy(this.near).add(this.delta);
      this.separation = this.near.distanceTo(this.far);
    }
    this.motion(a, s, dt, snap);
    const prior = this.aligned && !changed;
    const canAlign =
      this.showFar &&
      this.near.visible &&
      !obstruction &&
      (!target || (this.valid && sol.mode !== 'guided' && this.angularError <= sol.tolerance));
    const threshold = this.tolerance;
    const release = threshold + Math.max(0, s.releaseThreshold - s.alignThreshold);
    this.aligned = alignment(prior, this.error / this.scale, threshold, release, canAlign);
    if (a.input?.rear || a.rig.free) this.aligned = this.showFar = false;
    this.nested = this.showFar && this.separation < 11 * this.scale;
    this.confirmed = this.aligned && !prior && this.ready && !snap && this.time - this.lastPulse >= s.confirmCooldown;
    if (this.confirmed) this.lastPulse = this.pulseStart = this.time;
    if (!this.aligned) this.confirm = 0;
    else
      this.confirm =
        s.alignmentAnimation && s.alignmentConfirmation && !s.reducedFlashing
          ? s.flashIntensity * Math.max(0, 1 - (this.time - this.pulseStart) / s.confirmDuration)
          : 0;
    this.ready = true;
  }

  motion(a, s, dt, snap) {
    const { me, controls } = a;
    const amount = s.motion * (this.reduced ? s.motionMultiplier : 1);
    const bank =
      amount *
      ((controls?.roll || 0) * s.rollInfluence * 0.1 +
        (controls?.yaw || 0) * s.bankInfluence * 0.06 +
        (me.rolling ? me.rollSign * 0.15 * s.rollInfluence : 0));
    this.bank += (bank - this.bank) * (snap ? 1 : damping(s.nearResponse, dt, s.smoothing));
    this.profile = s.forceProfile && s.profile !== 'Auto' ? s.profile : me.primary;
    const size = profiles[this.profile]?.[0] || 1;
    this.size += (size - this.size) * (snap || !s.switchDuration ? 1 : -Math.expm1((-dt * 4) / s.switchDuration));
    this.sustain *= Math.exp(-dt * 6);
    const age = this.time - this.shotTime;
    this.kick =
      (this.impulse || 0) *
      s.recoil *
      amount *
      Math.min(1, age / s.recoilResponse) *
      Math.exp((-Math.max(0, age - s.recoilResponse) * 3) / s.recoilRecovery);
    this.spread = s.dynamicSpread
      ? Math.min(s.maxSpread, (this.stats.spread * this.focal * s.spreadMultiplier) / this.scale)
      : 0;
    this.expansion =
      this.size +
      (this.spread * 0.22 +
        Math.max(0, this.spread * 0.78 - s.width * 0.18) +
        this.kick * 4 +
        this.sustain * 3 * amount * s.recoil) /
        Math.max(1, s.width / 2);
    this.cooldown = clamp(me.cooldown / this.stats.interval, 0, 1);
  }
}
