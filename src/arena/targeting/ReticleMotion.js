import { Vector3, Quaternion, MathUtils } from 'three';
import { predictAim, weaponStats } from '../../../shared/Weapons.js';
import { ReticleFrame } from '../../targeting/ReticleFrame.js';
export { Projection, alignment } from '../../targeting/ReticleFrame.js';

const { degToRad } = MathUtils;
const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0),
  Z = new Vector3(0, 0, 1);
const point = new Vector3(),
  travel = new Vector3(),
  turn = new Quaternion(),
  orientation = new Quaternion();

export class ReticleMotion extends ReticleFrame {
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
    this.followReference(s, dt, reset);
  }

  update(a, hud, s, target, dt) {
    const { me, sim, rig } = a;
    this.begin(rig.camera, hud, s, dt);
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
      this.followPrediction(s, dt, reset);
    }
    this.motion(a, s, dt, snap);
    const eligible = !obstruction &&
      (!target || (this.valid && sol.mode !== 'guided' && this.angularError <= sol.tolerance));
    this.confirmAlignment(s, changed, snap, eligible, a.input?.rear || a.rig.free);
  }

  motion(a, s, dt, snap) {
    const { me, controls } = a;
    const tilt =
      ((controls?.roll || 0) * s.rollInfluence * 0.1 +
        (controls?.yaw || 0) * s.bankInfluence * 0.06 +
        (me.rolling ? me.rollSign * 0.15 * s.rollInfluence : 0));
    this.animate(s, dt, snap, tilt, me.primary, me.cooldown);
  }
}
