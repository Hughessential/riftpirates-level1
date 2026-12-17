import { Vector3, Quaternion, MathUtils } from 'three';
import { difficulties } from './Config.js';
import { activeRadius, RADIUS } from './Flight.js';
import { hostile, leadPoint, sensorRange, weaponStats } from './Weapons.js';

const inverse = new Quaternion();
const relative = new Vector3(),
  offset = new Vector3(),
  ray = new Vector3();
const escape = new Vector3(),
  side = new Vector3(),
  forward = new Vector3();
const up = new Vector3(0, 1, 0);
const clamp = (n) => MathUtils.clamp(n, -1, 1);

// Probe a fan around the preferred route for a free corridor. When on the
// defensive, prefer endpoints occluded from the last known enemy position.
function navigate(sim, s, target, cover) {
  const destination = s.nav;
  const range = Math.max(170, s.velocity.length() * 0.85);
  const origin = s.position;
  forward.subVectors(destination, origin).normalize();
  ray.copy(origin).addScaledVector(forward, range);
  if (!cover && !sim.world.blocked(origin, ray, RADIUS * 2)) return;
  side.crossVectors(forward, up);
  if (side.lengthSq() < 0.001) side.set(1, 0, 0);
  side.normalize();
  let best = -Infinity;
  for (let i = 0; i < 14; i++) {
    const angle = i * Math.PI * 0.77;
    ray
      .copy(side)
      .applyAxisAngle(forward, angle)
      .addScaledVector(forward, 1.4 - i * 0.2)
      .normalize()
      .multiplyScalar(range)
      .add(origin);
    if (sim.world.blocked(origin, ray, RADIUS * 1.5)) continue;
    let score = -ray.distanceTo(destination);
    if (cover && sim.world.blocked(ray, target)) score += range * 3;
    if (score > best) {
      escape.copy(ray);
      best = score;
    }
  }
  if (best > -Infinity) {
    destination.copy(escape);
    s.tactic = cover ? 'Cover' : 'Navigate';
  }
}

function observe(sim, s, brain, skill, personality) {
  const now = sim.time,
    range = sensorRange(sim, s) * (0.6 + 0.4 * skill);
  let best = Infinity,
    target;
  for (const o of sim.ships) {
    if (!hostile(sim, s, o)) continue;
    const distance = o.position.distanceTo(s.position);
    if (distance > range || sim.world.blocked(o.position, s.position)) continue;
    const priority = distance * (o.id === brain.target ? 0.68 : 1) * (0.75 + (o.health / o.maxHealth) * 0.25);
    if (priority < best) {
      best = priority;
      target = o;
    }
  }
  const missile = sim.projectiles.find(
    (p) => p.target === s.id && p.position.distanceTo(s.position) < 230 + skill * 430,
  );
  brain.dodge = missile && sim.random() < 0.3 + skill * 0.6 ? brain.sign : 0;
  brain.visible = !!target;
  brain.alt = false;
  if (!target) {
    if (now - brain.seenAt < 4) {
      s.nav.copy(brain.last);
      s.tactic = 'Search';
    } else if (s.tactic !== 'Patrol' || s.position.distanceTo(s.nav) < 260 || now > brain.nextPatrol) {
      s.nav
        .set(sim.random() - 0.5, sim.random() - 0.5, sim.random() - 0.5)
        .setLength(Math.min(activeRadius(sim.config) * 0.62, 1800));
      brain.nextPatrol = now + 6;
      s.tactic = 'Patrol';
    }
    navigate(sim, s, null, false);
    brain.aim.copy(s.nav);
    return;
  }
  const distance = s.position.distanceTo(target.position);
  const w = weaponStats(s, sim.config);
  brain.target = s.target = target.id;
  brain.seenAt = now;
  brain.last.copy(target.position);
  leadPoint(s, target, w.speed, brain.aim, w.inheritance).lerp(target.position, 0.53 - skill * 0.5);
  const error = (3 + distance * 0.016) * (1 - skill * 0.89);
  brain.aim.add(offset.set(sim.random() - 0.5, sim.random() - 0.5, sim.random() - 0.5).multiplyScalar(error * 2));
  brain.range = w.range;
  brain.alt = distance < 2900 && sim.random() < 0.33 + skill * 0.58;
  if (brain.nextManeuver < now) {
    brain.sign *= -1;
    brain.nextManeuver = now + (0.8 + sim.random() * 1.8) * (1.4 - skill * 0.7);
    brain.lift = sim.random() * 2 - 1;
  }
  const retreat =
    s.maxShield &&
    s.shield < s.maxShield * (personality === 'Defensive' ? 0.5 : 0.12) &&
    personality !== 'Aggressive' &&
    distance < 1050;
  const desired = Math.min(
    w.range * 0.46,
    (personality === 'Aggressive' ? 460 : personality === 'Defensive' ? 1150 : 780) - skill * 220,
  );
  s.nav.copy(brain.aim);
  if (missile || retreat) {
    s.tactic = missile ? 'Evade' : 'Recharge';
    s.nav.subVectors(s.position, target.position).setLength(500).add(s.position);
  } else if (personality === 'Patrol' && distance > 1250) {
    s.nav.set(0, 0, 0);
    s.tactic = 'Patrol';
  } else if (distance > desired * 1.35) {
    s.tactic = personality === 'Flanker' ? 'Flank' : distance > 1450 ? 'Pursuit' : 'Intercept';
  } else {
    s.tactic = distance < desired * 0.72 ? 'Withdraw' : 'Orbit';
    s.nav.subVectors(s.position, target.position).setLength(desired).add(target.position);
  }
  const amount = missile ? 750 : s.tactic === 'Flank' ? 550 : distance > 1300 ? 100 : 155 + skill * 120;
  side
    .subVectors(target.position, s.position)
    .cross(up)
    .setLength(amount * brain.sign);
  side.y = amount * brain.lift;
  s.nav.add(side);
  if (s.position.length() > activeRadius(sim.config) * 0.88) s.nav.setScalar(0);
  navigate(sim, s, brain.last, retreat);
}

export function pilot(sim, s) {
  const c = sim.config;
  if (c.mode === 'Training') {
    s.tactic = c.targetSpeed ? 'Drift' : 'Target';
    const phase = sim.time * 0.95 + sim.ships.indexOf(s);
    return {
      strafe: (c.targetSpeed / (s.stats.speed * c.strafe)) * Math.sin(phase),
      lift: (c.targetSpeed / s.stats.speed) * Math.cos(phase * 2) * 0.5,
    };
  }
  const skill = difficulties.indexOf(difficulties.includes(s.difficulty) ? s.difficulty : c.difficulty) / 4;
  const personality = !s.personality || s.personality === 'Inherit' ? c.personality : s.personality;
  const brain = (s.brain ??= {
    next: 0,
    seenAt: -10,
    nextManeuver: -1,
    aim: new Vector3(),
    last: new Vector3(),
    sign: sim.random() < 0.5 ? 1 : -1,
    control: {},
  });
  if (brain.next <= sim.time) {
    brain.next = sim.time + 0.32 - skill * 0.24;
    observe(sim, s, brain, skill, personality);
  }
  const input = brain.control;
  inverse.copy(s.quaternion).invert();
  relative.subVectors(brain.aim, s.position).applyQuaternion(inverse);
  const d = relative.length();
  const gain = (6 + skill * 10) / s.stats.turn;
  input.yaw = clamp(Math.atan2(relative.x, -relative.z) * gain);
  input.pitch = clamp(Math.atan2(relative.y, Math.hypot(relative.x, relative.z)) * gain);
  // Let novice pilots close the gap before opening fire. Shooting at a bot
  // cancels its opening approach, just as entering close range does.
  const engaged = s.lastAttacker || d < 480 || sim.time > (1 - skill) * 6;
  input.fire =
    !!engaged &&
    brain.visible &&
    d < brain.range &&
    relative.z < 0 &&
    Math.hypot(relative.x, relative.y) < 28 + d * 0.035;
  input.alt = !!engaged && brain.visible && brain.alt && (s.secondary === 'Missile' ? s.lock >= 1 : input.fire);
  input.dodge = brain.dodge;
  brain.dodge = 0;
  relative.subVectors(s.nav, s.position).applyQuaternion(inverse);
  input.boost = relative.z < -1200 && d > 1350 && brain.visible && s.boost > 0.15;
  relative.multiplyScalar(0.004).clampLength(0, 1);
  input.forward = -relative.z;
  input.lift = relative.y;
  input.strafe = relative.x;
  input.brake =
    s.velocity.length() > 140 &&
    sim.world.blocked(s.position, ray.copy(s.position).addScaledVector(s.velocity, 0.28), RADIUS * 1.25);
  return input;
}
