import { Vector3, Quaternion, MathUtils } from 'three';

export const DT = 1 / 60;
export const RADIUS = 11;
export const activeRadius = (c) => Math.min(c.arenaRadius, c.combatRadius);
const X = new Vector3(1, 0, 0),
  Y = new Vector3(0, 1, 0),
  Z = new Vector3(0, 0, 1);
const turn = new Quaternion(),
  desired = new Vector3(),
  delta = new Vector3();
const next = new Vector3(),
  radial = new Vector3();

function rotate(s, input, c, unlimited) {
  if (input.dodge && s.rollDelay <= 0 && (unlimited || s.boost >= 0.22)) {
    s.rollSign = Math.sign(input.dodge);
    s.rolling = s.rollTime = c.rollDuration;
    s.rollDelay = c.rollCooldown + c.rollDuration;
    if (!unlimited) s.boost -= 0.22;
    if (s.ultraActive) {
      // Capture the ship's right axis before the first frame of spin.
      s.blinkAxis = X.clone().applyQuaternion(s.quaternion).multiplyScalar(s.rollSign);
      s.blinkDelay = Math.min(0.15, s.rollTime * 0.36);
    } else s.velocity.addScaledVector(delta.copy(X).applyQuaternion(s.quaternion), s.rollSign * s.stats.speed);
  }
  let spin = (input.roll || 0) * MathUtils.degToRad(c.rollSpeed) * DT;
  if (s.rolling > 0) {
    spin = (Math.PI * 2 * s.rollSign * Math.min(s.rolling, DT)) / s.rollTime;
    s.rolling = Math.max(0, s.rolling - DT);
  }
  s.rollDelay = Math.max(0, s.rollDelay - DT);
  const rate = s.stats.turn * DT;
  s.quaternion
    .multiply(turn.setFromAxisAngle(Y, -(input.yaw || 0) * rate))
    .multiply(turn.setFromAxisAngle(X, (input.pitch || 0) * rate))
    .multiply(turn.setFromAxisAngle(Z, -spin))
    .normalize();
}

function thrust(s, input, c, unlimited) {
  const { speed, thrust, tank, boost } = s.stats;
  if (s.boost >= 0.2) s.exhausted = false;
  s.boosting = !!input.boost && !input.brake && (unlimited || (!s.exhausted && s.boost > 0));
  if (unlimited) s.boost = 1;
  else if (s.boosting) {
    s.boost = Math.max(0, s.boost - DT / tank);
    s.refillDelay = 0.6;
    if (s.boost === 0) s.exhausted = true;
  } else if ((s.refillDelay -= DT) <= 0) s.boost = Math.min(1, s.boost + DT / 5);

  const forward = s.boosting ? 1 : input.forward || 0;
  desired.set(input.strafe || 0, input.lift || 0, -forward).clampLength(0, 1);
  // Cosmetic telemetry for local prediction and remote ship snapshots.
  s.reverseThrust = input.brake ? 0 : Math.max(0, desired.z);
  desired.x *= c.strafe;
  desired.y *= c.strafe;
  desired.z *= forward < 0 ? c.reverse : 1;
  desired.applyQuaternion(s.quaternion);
  // With assistance off, a thrust vector adds momentum independently of the nose.
  // Releasing boost while coasting should not erase momentum.
  const assist = c.assist === 'Arcade' ? 1 : c.assist === 'Hybrid' ? 0.33 : 0;
  const top = speed * (s.boosting ? boost : 1);
  const acceleration = thrust * (s.boosting ? Math.sqrt(boost) : 1);
  const response = s.rolling ? 0.13 : 1 / c.inertia;
  if (input.brake) {
    s.velocity.multiplyScalar(Math.exp(-9 * DT));
  } else if (desired.lengthSq() === 0) {
    s.velocity.setLength(Math.max(0, s.velocity.length() - c.deceleration * DT * assist * response));
  } else if (assist === 0) {
    const max = Math.max(top, s.velocity.length());
    s.velocity.addScaledVector(desired, acceleration * DT * response).clampLength(0, max);
  } else {
    delta.copy(desired).multiplyScalar(top).sub(s.velocity);
    const opposition = delta.dot(s.velocity) < 0;
    delta.clampLength(0, acceleration * DT * response * (opposition ? assist : Math.sqrt(assist)));
    s.velocity.add(delta);
  }
}

function boundary(s, c, world) {
  const limit = activeRadius(c);
  const distance = s.position.length();
  if (distance > limit * 0.9) {
    radial.copy(s.position).normalize();
    const outward = radial.dot(s.velocity);
    const force = Math.min(1, (distance / limit - 0.9) * 10);
    if (outward > 0) s.velocity.addScaledVector(radial, -outward * force * 0.12 * c.boundaryStrength);
    if (distance > limit) {
      // Even a customized racer at extreme thrust must progressively return.
      // Account for tangential travel across the curved shell, and retain a
      // pilot's own inward velocity when it would recover faster.
      const recovery = Math.min(s.stats.speed, (s.stats.speed * 0.1 + (distance - limit) * 3) * c.boundaryStrength);
      next.copy(s.position).addScaledVector(s.velocity, DT);
      const target = distance - recovery * DT;
      if (next.lengthSq() > target ** 2) {
        s.velocity
          .copy(next.setLength(target))
          .sub(s.position)
          .multiplyScalar(1 / DT);
      }
    }
  }
  if (c.gravity) {
    radial.subVectors(world.landmarks[0].position, s.position);
    s.velocity.addScaledVector(radial, (DT * 115) / (100 + radial.lengthSq() / 1250));
  }
}

// Shared by server, offline simulation and local prediction. Authority applies
// any resulting impact damage separately so prediction never changes scores.
export function fly(s, input, c, world) {
  const unlimited = s.bot ? c.mode === 'Stress' && c.botCheat : c.infiniteBoost;
  rotate(s, input, c, unlimited);
  thrust(s, input, c, unlimited);
  boundary(s, c, world);
  let impact = 0,
    remaining = DT;
  for (let pass = 0; pass < 3 && remaining > 0; pass++) {
    next.copy(s.position).addScaledVector(s.velocity, remaining);
    const hit = c.collision === 'Disabled' ? null : world.sweep(s.position, next, RADIUS);
    if (!hit) {
      s.position.copy(next);
      break;
    }
    s.position.copy(hit.point).addScaledVector(hit.normal, 0.06);
    const inward = s.velocity.dot(hit.normal);
    if (inward < 0) {
      s.velocity.addScaledVector(hit.normal, -(c.collision === 'Full' ? 1.45 : 1.05) * inward);
      impact = Math.max(impact, -inward);
    }
    remaining *= 1 - hit.t;
  }
  return impact;
}

// Resolve a pair at first contact. The short distance lost on the impact tick
// is deliberate so the separation impulse cannot shove either hull through cover.
const start = new Vector3(),
  relativeStep = new Vector3(),
  normal = new Vector3();
export function contact(a, b, mode) {
  start.subVectors(a.previous, b.previous);
  relativeStep.subVectors(a.position, b.position).sub(start);
  const slope = start.dot(relativeStep);
  if (slope >= 0) return 0;
  const c = start.lengthSq() - 4 * RADIUS * RADIUS;
  const discriminant = slope * slope - relativeStep.lengthSq() * c;
  if (discriminant < 0) return 0;
  const t = Math.max(0, c / (-slope + Math.sqrt(discriminant)));
  if (t > 1) return 0;
  normal.copy(start).addScaledVector(relativeStep, t).normalize();
  const closing = b.velocity.dot(normal) - a.velocity.dot(normal);
  if (closing <= 0) return 0;
  a.position.lerp(a.previous, 1 - t);
  b.position.lerp(b.previous, 1 - t);
  const impulse = closing * (mode === 'Full' ? 0.83 : 0.51);
  a.velocity.addScaledVector(normal, impulse);
  b.velocity.addScaledVector(normal, -impulse);
  return closing;
}
