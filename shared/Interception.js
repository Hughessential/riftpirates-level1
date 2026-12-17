import { Vector3 } from 'three';
import { RADIUS } from './Flight.js';
import { weaponStats } from './WeaponStats.js';
import { missileTargets, visibleHostile } from './Targeting.js';

const weaponInfo = {},
  assignments = [];
const relative = new Vector3(),
  velocity = new Vector3(),
  launch = new Vector3(),
  base = new Vector3();
const finite = (v) => Number.isFinite(v?.x) && Number.isFinite(v.y) && Number.isFinite(v.z);

// r and v are relative position (metres) and velocity (m/s) in the frame of
// the inherited launch velocity. Solve a*t² + 2*b*t + c = 0 in seconds.
// q avoids subtracting nearly equal roots. Faster approaching targets can
// produce two positive roots, of which only the first is wanted.
export function interceptTime(r, v, speed) {
  if (!finite(r) || !finite(v) || !Number.isFinite(speed) || speed <= 0) return null;
  const c = r.x * r.x + r.y * r.y + r.z * r.z;
  if (c === 0) return 0;
  const a = v.x * v.x + v.y * v.y + v.z * v.z - speed * speed;
  const b = r.x * v.x + r.y * v.y + r.z * v.z;
  if (a === 0) {
    const t = -c / (2 * b);
    return b < 0 && Number.isFinite(t) ? t : null;
  }
  const d = b * b - a * c;
  if (d < 0 || !Number.isFinite(d)) return null;
  const q = -b - (b < 0 ? -1 : 1) * Math.sqrt(d);
  if (!q) return null;
  const first = q / a,
    second = c / q;
  const t = Math.min(first > 0 ? first : Infinity, second > 0 ? second : Infinity);
  return Number.isFinite(t) ? t : null;
}

// Bots and in-flight guidance need a steering fallback even if no intercept
// exists. A HUD must use predictAim so this fallback never confirms a shot.
export function leadPoint(shooter, target, speed, result = new Vector3(), inheritance = 0) {
  relative.subVectors(target.position, shooter.position);
  velocity.copy(target.velocity);
  if (inheritance) velocity.addScaledVector(shooter.velocity, -inheritance);
  const t = interceptTime(relative, velocity, speed);
  result.copy(target.position);
  if (t !== null) result.addScaledVector(velocity, t);
  return result;
}

export function createSolution() {
  return {
    valid: false,
    reason: 'NO TARGET',
    mode: 'ballistic',
    time: 0,
    confidence: 0,
    spreadRadius: 0,
    tolerance: 0,
    origin: new Vector3(),
    direction: new Vector3(),
    impact: new Vector3(),
    aim: new Vector3(),
  };
}
const noOptions = Object.freeze({});
function invalid(out, reason) {
  out.valid = false;
  out.reason = reason;
  out.time = out.confidence = out.spreadRadius = out.tolerance = 0;
  out.aim.setScalar(0);
  out.impact.setScalar(0);
  out.direction.setScalar(0);
  return out;
}

// The arena launches at the ship centre, along ship-local -Z. All output
// points are world-space. Aim is the point on the pilot's required bore ray.
// Impact is where the projectile actually arrives after velocity inheritance.
export function predictAim(sim, s, target, weapon = s.primary, out = createSolution(), options = noOptions) {
  const w = weaponStats(s, sim.config, weapon, weaponInfo);
  out.mode = weapon === 'Missile' ? 'guided' : w.speed ? 'ballistic' : 'hitscan';
  if (!finite(s.position) || !finite(s.velocity)) {
    out.origin.setScalar(0);
    return invalid(out, 'INVALID');
  }
  out.origin.copy(s.position);
  if (!target || target.dead) return invalid(out, 'NO TARGET');
  const { horizon = Infinity, latency = 0, acceleration } = options;
  if (
    !finite(target.position) ||
    !finite(target.velocity) ||
    !Number.isFinite(w.speed) ||
    w.speed < 0 ||
    !Number.isFinite(w.maxRange) ||
    !Number.isFinite(latency) ||
    latency < 0 ||
    !(horizon >= 0) ||
    (acceleration && !finite(acceleration))
  )
    return invalid(out, 'INVALID');
  if (!visibleHostile(sim, s, target)) return invalid(out, 'NO TRACK');
  const delay = Math.min(0.25, latency);
  base.copy(target.position).addScaledVector(target.velocity, delay);
  if (acceleration) base.addScaledVector(acceleration, 0.5 * delay ** 2);
  relative.subVectors(base, out.origin);
  const distance = relative.length();
  if (!distance || !Number.isFinite(distance)) return invalid(out, 'TOO CLOSE');
  let t = 0,
    residual = 0;
  if (out.mode === 'guided') {
    // The launcher needs a confirmed acquisition. A turn-limited homing path
    // has no analytic impact point. Report a line-of-sight reference only.
    if (distance > w.range) return invalid(out, 'OUT OF RANGE');
    if (!missileTargets(sim, s, assignments).includes(target.id)) return invalid(out, 'UNGUIDED');
    t = distance / w.speed;
    out.impact.copy(base);
    out.aim.copy(base);
  } else if (!w.speed) {
    out.aim.copy(base);
    out.impact.copy(base);
  } else {
    launch.copy(s.velocity).multiplyScalar(w.inheritance);
    velocity.subVectors(target.velocity, launch);
    if (acceleration) velocity.addScaledVector(acceleration, delay);
    t = interceptTime(relative, velocity, w.speed);
    if (t === null) return invalid(out, 'NO INTERCEPT');
    if (acceleration) {
      // Bounded fixed-point correction for short, reliable acceleration samples.
      for (let n = 0; n < 4; n++) {
        if (t > w.lifetime * 2) break;
        const next = interceptTime(
          out.aim.copy(relative).addScaledVector(acceleration, 0.5 * t * t),
          velocity,
          w.speed,
        );
        if (next === null) return invalid(out, 'NO INTERCEPT');
        residual = Math.abs(next - t) * w.speed;
        t = next;
        if (residual < 0.01) break;
      }
      if (residual > RADIUS + w.radius) return invalid(out, 'UNSTABLE');
    }
    if (t > w.lifetime) return invalid(out, 'OUT OF RANGE');
    out.impact.copy(base).addScaledVector(target.velocity, t);
    if (acceleration) out.impact.addScaledVector(acceleration, t * (delay + 0.5 * t));
    out.aim.copy(out.impact).addScaledVector(launch, -t);
  }
  if (t > horizon) return invalid(out, 'BEYOND HORIZON');
  if (!finite(out.aim) || !finite(out.impact)) return invalid(out, 'INVALID');
  if (out.impact.distanceToSquared(out.origin) > w.maxRange ** 2) return invalid(out, 'OUT OF RANGE');
  if (sim.world.blocked(out.origin, out.impact, w.radius)) return invalid(out, 'OBSTRUCTED');
  out.direction.subVectors(out.aim, out.origin);
  const travel = out.direction.length();
  if (!travel) return invalid(out, 'TOO CLOSE');
  out.direction.multiplyScalar(1 / travel);
  out.time = t;
  out.valid = true;
  out.reason = '';
  out.spreadRadius = w.spread * travel;
  const aperture = RADIUS + w.radius;
  // Scatter always places its first pellet on the bore ray. Dispersion affects
  // the rest of the pattern and reduces confidence in the complete burst.
  const jitter = w.count > 1 ? 0 : out.spreadRadius;
  out.tolerance = Math.atan2(Math.max(0.01, aperture - jitter), travel);
  out.confidence =
    Math.min(1, aperture / Math.max(0.01, out.spreadRadius)) / (1 + 0.09 * t + residual / aperture + delay * 0.8);
  return out;
}
