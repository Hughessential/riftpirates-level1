import { Vector2, Vector3, MathUtils } from 'three';
import { createSolution } from '../../shared/Ballistics.js';

const { clamp } = MathUtils;
const point = new Vector3();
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

export class ReticleFrame {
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

  begin(camera, hud, s, dt) {
    this.camera = camera;
    this.w = hud.w;
    this.h = hud.h;
    this.deviceScale = hud.deviceScale;
    this.focal = this.h * 0.5 * this.camera.projectionMatrix.elements[5];
    this.baseScale = clamp(Math.min(this.w / 1672, this.h / 940), 0.65, 2.5);
    this.scale = this.baseScale * s.scale;
    this.indicator = this.baseScale * s.hudScale * s.indicatorScale;
    this.clock += dt;
    this.time += dt;
  }

  followReference(s, dt, reset) {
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

  followPrediction(s, dt, reset) {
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

  confirmAlignment(s, changed, snap, eligible, hidden = false) {
    const prior = this.aligned && !changed;
    const canAlign = this.showFar && this.near.visible && eligible;
    const threshold = this.tolerance;
    const release = threshold + Math.max(0, s.releaseThreshold - s.alignThreshold);
    this.aligned = alignment(prior, this.error / this.scale, threshold, release, canAlign);
    if (hidden) this.aligned = this.showFar = false;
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

  animate(s, dt, snap, tilt, profile, cooldown) {
    const amount = s.motion * (this.reduced ? s.motionMultiplier : 1);
    const bank = amount * tilt;
    this.bank += (bank - this.bank) * (snap ? 1 : damping(s.nearResponse, dt, s.smoothing));
    this.profile = s.forceProfile && s.profile !== 'Auto' ? s.profile : profile;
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
    this.cooldown = clamp(cooldown / this.stats.interval, 0, 1);
  }
}
