import { Vector3, Quaternion } from 'three';
import { DT, RADIUS } from './Flight.js';

const BASE = {
  Ballistic: { speed: 1550, range: 2900, interval: 0.105, damage: 12, radius: 3.5, spread: 0.002 },
  Plasma: { speed: 850, range: 2400, interval: 0.53, damage: 69, radius: 10, blast: 90 },
  Beam: { speed: 0, range: 1250, interval: 0.05, damage: 7.5, radius: 3 },
  Scatter: { speed: 1150, range: 800, interval: 0.59, damage: 20, radius: 4, spread: 0.074, count: 9 },
  Railgun: { speed: 0, range: 6500, interval: 1.32, damage: 106, radius: 1.5 },
  Missile: { speed: 730, range: 4100, interval: 2.45, damage: 96, radius: 7, blast: 125 },
};

export function weaponStats(ship, c, weapon = ship.primary) {
  const w = BASE[weapon],
    s = ship.stats;
  const speed = w.speed * s.velocity;
  const range = Math.min(10000, w.range * c.range, speed ? speed * c.lifetime : Infinity);
  const interval = w.interval / s.cadence;
  // Fold throughput above one discharge per tick into the damage packet.
  return {
    speed,
    range,
    radius: w.radius,
    interval: Math.max(DT, interval),
    count: w.count || 1,
    damage:
      w.damage *
      s.damage *
      (weapon === 'Missile' ? s.missile : w.range < 1500 ? s.close : 1) *
      Math.max(1, DT / interval),
    spread: (w.spread || 0) * c.spread,
    blast: (w.blast || 0) * c.blast,
  };
}

const forward = new Vector3(),
  offset = new Vector3(),
  motion = new Vector3(),
  dir = new Vector3();
const end = new Vector3(),
  step = new Vector3(),
  turn = new Quaternion(),
  arc = new Quaternion();
// Positive root of |relative position + target velocity * t| = projectile speed * t.
export function leadPoint(shooter, target, speed, result = new Vector3()) {
  result.copy(target.position);
  if (speed === 0) return result;
  const d = offset.subVectors(target.position, shooter.position);
  const a = speed ** 2 - target.velocity.lengthSq(),
    b = d.dot(target.velocity),
    c = d.lengthSq();
  const discriminant = b * b + a * c;
  const denominator = Math.sqrt(discriminant) - b;
  return denominator > 0 ? result.addScaledVector(target.velocity, Math.min(c / denominator, 6)) : result;
}

export function hostile(sim, s, other) {
  return s !== other && !other.dead && (sim.config.mode !== 'Team Deathmatch' || other.team !== s.team);
}

export function sensorRange(sim, s) {
  const veil = sim.world.landmarks[4].position;
  return sim.config.sensorRange * (sim.config.interference && s.position.distanceTo(veil) < 1200 ? 0.35 : 1);
}

export function aim(sim, s, input) {
  forward.set(0, 0, -1).applyQuaternion(s.quaternion);
  const range = sensorRange(sim, s);
  const visible = (o) => hostile(sim, s, o) && o.position.distanceToSquared(s.position) < range ** 2;
  let target = sim.find(s.target);
  if (target && !visible(target)) target = null;
  if (input.cycle) {
    const list = sim.ships.filter(visible);
    target = list[(list.indexOf(target) + 1) % list.length];
  } else if (!target || input.lock) {
    let best = -Infinity;
    for (const other of sim.ships) {
      if (!visible(other)) continue;
      const score = offset.subVectors(other.position, s.position).normalize().dot(forward);
      if (score > best) {
        target = other;
        best = score;
      }
    }
  }
  if (s.target !== target?.id) s.lock = 0;
  s.target = target?.id ?? null;
  const track =
    target &&
    forward.dot(offset.subVectors(target.position, s.position).normalize()) > 0.9 &&
    !sim.world.blocked(s.position, target.position);
  s.lock = track ? Math.min(1, s.lock + DT / s.stats.lock) : 0;
}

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
  if (!victim || victim.dead || victim.rolling > 0 || sim.world.blocked(p.position, victim.position)) {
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
  if (s[cooldown] > 0) return;
  const w = weaponStats(s, sim.config, weapon);
  const missile = weapon === 'Missile';
  const target = missile && s.lock >= 1 ? s.target : null;
  s[cooldown] += w.interval;
  s.protection = 0;
  for (let i = 0; i < w.count; i++) {
    if (sim.projectiles.length >= 512) break;
    const p = sim.pool.pop() || { position: new Vector3(), velocity: new Vector3() };
    const angle = sim.random() * Math.PI * 2;
    const jitter = w.count > 1 && !i ? 0 : Math.sqrt(sim.random()) * w.spread;
    p.velocity
      .set(jitter * Math.cos(angle), jitter * Math.sin(angle), -1)
      .applyQuaternion(s.quaternion)
      .setLength(w.speed || 1);
    p.position.copy(s.position);
    const critical = sim.random() < sim.config.criticalChance;
    Object.assign(p, {
      id: ++sim.serial,
      source: s.id,
      weapon,
      target,
      critical,
      damage: w.damage * (critical ? 1.8 : 1),
      radius: w.radius,
      remaining: w.range,
      blast: w.blast,
      tracking: s.stats.tracking,
    });
    s.shots++;
    if (w.speed) {
      sim.projectiles.push(p);
      if (!i) sim.emit('fire', s.position, s.id, target, { weapon });
    } else {
      advance(sim, p, true);
      sim.emit('fire', s.position, s.id, target, { weapon, end: p.position.clone() });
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
