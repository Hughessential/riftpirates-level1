import { Vector3, Quaternion } from 'three';
import { DT, RADIUS } from './Flight.js';

import { weaponStats } from './WeaponStats.js';
import { hostile, missileTargets } from './Targeting.js';
import { leadPoint } from './Interception.js';
export { weaponStats, leadPoint };
export { aim, hostile, sensorRange } from './Targeting.js';
export { predictAim, createSolution } from './Interception.js';

const offset = new Vector3(),
  motion = new Vector3(),
  dir = new Vector3();
const end = new Vector3(),
  step = new Vector3(),
  turn = new Quaternion(),
  arc = new Quaternion();

// Closest approach over the same time interval for both bodies. This catches
// a boosting ship crossing a bullet even if neither endpoint overlaps.
function contact(p, victim, hitscan) {
  offset.subVectors(p.position, hitscan ? victim.position : victim.previous);
  motion.copy(step);
  if (!hitscan) motion.add(victim.previous).sub(victim.position);
  const c = offset.lengthSq() - (RADIUS + p.radius) ** 2;
  if (c <= 0) return 0;
  const b = offset.dot(motion);
  if (b >= 0) return Infinity;
  const disc = b * b - motion.lengthSq() * c;
  return disc < 0 ? Infinity : c / (-b + Math.sqrt(disc));
}

function guide(sim, p) {
  const victim = sim.find(p.target);
  const owner = sim.find(p.source);
  if (
    !owner ||
    !hostile(sim, owner, victim) ||
    (sim.targeting.breakOnRoll && victim.rolling > 0) ||
    sim.world.blocked(p.position, victim.position)
  ) {
    if (victim?.rolling) sim.emit('dodge', victim.position, p.source, victim.id, { weapon: p.weapon });
    p.target = null;
    return;
  }
  dir.copy(p.velocity).normalize();
  leadPoint(p, victim, p.velocity.length(), motion).sub(p.position).normalize();
  turn.setFromUnitVectors(dir, motion);
  arc.identity().rotateTowards(turn, p.tracking * DT);
  p.velocity.applyQuaternion(arc);
}

function advance(sim, p, hitscan) {
  if (p.target) guide(sim, p);
  const distance = hitscan ? p.remaining : Math.min(p.remaining, p.velocity.length() * DT);
  step.copy(p.velocity).setLength(distance);
  end.copy(p.position).add(step);
  const wall = sim.world.sweep(p.position, end, p.radius);
  let nearest = wall?.t ?? 1,
    victim;
  const owner = sim.find(p.source);
  for (const other of sim.ships) {
    if (other.dead || other === owner) continue;
    const t = contact(p, other, hitscan);
    if (t < nearest) {
      nearest = t;
      victim = other;
    }
  }
  p.position.addScaledVector(step, nearest);
  p.remaining -= distance;
  if (!victim && !wall) return p.remaining > 0;
  if (p.ultra) sim.emit('voidImpact', p.position, p.source, victim?.id, { weapon: p.weapon });
  let hit = false;
  function strike(other, amount) {
    if (other.rolling > 0) {
      sim.emit('dodge', other.position, owner.id, other.id, { weapon: p.weapon });
      return;
    }
    if (!sim.config.friendlyFire && !hostile(sim, owner, other)) return;
    if (sim.damage(other, owner, amount, p.weapon, p.critical)) {
      hit = true;
      other.velocity.addScaledVector(dir.copy(p.velocity).normalize(), Math.min(22, amount * 0.2));
    }
  }
  if (victim) strike(victim, p.damage);
  else {
    const broken = sim.world.damage(wall.object.id, p.damage);
    sim.emit(broken ? 'destroy' : 'impact', p.position, p.source, null, { weapon: p.weapon });
  }
  if (p.blast) {
    for (const other of sim.ships) {
      if (other === victim || other === owner || other.dead) continue;
      const distance = p.position.distanceTo(other.position);
      if (distance < p.blast && !sim.world.blocked(p.position, other.position))
        strike(other, p.damage * (1 - distance / p.blast));
    }
  }
  if (hit) owner.hits++;
  return false;
}

function fire(sim, s, weapon, cooldown) {
  const freeFire = !s.bot && sim.targeting.noCooldowns;
  if (s[cooldown] > 0 && !freeFire) return;
  const w = weaponStats(s, sim.config, weapon);
  const missile = weapon === 'Missile';
  const assignments = missile ? missileTargets(sim, s) : null;
  // The arena has no ammunition inventory. A solo salvo shares the cost
  // AND damage budget of one normal shot, divided only among real launches.
  const count = Math.min(assignments?.length || w.count, 512 - sim.projectiles.length);
  if (count <= 0) return;
  s[cooldown] = freeFire ? 0 : s[cooldown] + w.interval;
  s.protection = 0;
  for (let i = 0; i < count; i++) {
    const target = assignments?.[i] ?? null;
    const p = sim.pool.pop() || { position: new Vector3(), velocity: new Vector3() };
    const angle = sim.random() * Math.PI * 2;
    const jitter = w.count > 1 && !i ? 0 : Math.sqrt(sim.random()) * w.spread;
    p.velocity
      .set(jitter * Math.cos(angle), jitter * Math.sin(angle), -1)
      .applyQuaternion(s.quaternion)
      .setLength(w.speed || 1);
    if (w.inheritance) p.velocity.addScaledVector(s.velocity, w.inheritance);
    p.position.copy(s.position);
    const critical = sim.random() < sim.config.criticalChance;
    Object.assign(p, {
      id: ++sim.serial,
      source: s.id,
      weapon,
      target,
      critical,
      ultra: s.ultraActive,
      launched: sim.time,
      damage:
        (w.damage / (missile ? count : 1)) *
        (critical ? 1.8 : 1) *
        (s.ultraActive ? sim.powers.ultra.projectileMultiplier : 1),
      radius: w.radius,
      remaining: w.inheritance ? Math.min(w.maxRange, p.velocity.length() * w.lifetime) : w.range,
      blast: w.blast,
      tracking: s.stats.tracking,
    });
    s.shots++;
    if (w.speed) {
      sim.projectiles.push(p);
      if (!i) sim.emit('fire', s.position, s.id, target, { weapon, count });
    } else {
      advance(sim, p, true);
      sim.emit('fire', s.position, s.id, target, { weapon, ultra: p.ultra, end: p.position.clone() });
      sim.pool.push(p);
    }
  }
}

export function shoot(sim, ship, input) {
  ship.cooldown = Math.max(0, ship.cooldown) - DT;
  ship.secondaryCooldown = Math.max(0, ship.secondaryCooldown) - DT;
  if (input.fire) fire(sim, ship, ship.primary, 'cooldown');
  if (input.alt) fire(sim, ship, ship.secondary, 'secondaryCooldown');
}

export function projectiles(sim) {
  let kept = 0;
  for (const p of sim.projectiles) {
    if (advance(sim, p, false)) sim.projectiles[kept++] = p;
    else sim.pool.push(p);
  }
  sim.projectiles.length = kept;
}
