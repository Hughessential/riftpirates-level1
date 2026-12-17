import { DT } from './Flight.js';

const BASE = {
  Ballistic: { speed: 1550, range: 2900, interval: 0.105, damage: 12, radius: 3.5, spread: 0.002 },
  Plasma: { speed: 850, range: 2400, interval: 0.53, damage: 69, radius: 10, blast: 90 },
  Beam: { speed: 0, range: 1250, interval: 0.05, damage: 7.5, radius: 3 },
  Scatter: { speed: 1150, range: 800, interval: 0.59, damage: 20, radius: 4, spread: 0.074, count: 9 },
  Railgun: { speed: 0, range: 6500, interval: 1.32, damage: 106, radius: 1.5 },
  Missile: { speed: 730, range: 4100, interval: 2.45, damage: 96, radius: 7, blast: 125 },
};

export function weaponStats(ship, c, weapon = ship.primary, out = {}) {
  const w = BASE[weapon],
    s = ship.stats;
  const rules = s.targeting;
  const speed = w.speed ? rules?.speedOverride || w.speed * s.velocity : 0;
  const lifetime = speed ? rules?.lifetimeOverride || c.lifetime : 0;
  const inheritance = speed && weapon !== 'Missile' ? rules?.inheritance || 0 : 0;
  const maxRange = Math.min(10000, w.range * c.range);
  const range = speed ? Math.min(maxRange, speed * lifetime) : maxRange;
  const interval = w.interval / s.cadence;
  // Fold throughput above one discharge per tick into the damage packet.
  out.speed = speed;
  out.range = range;
  out.maxRange = maxRange;
  out.lifetime = lifetime;
  out.inheritance = inheritance;
  out.radius = w.radius;
  out.interval = Math.max(DT, interval);
  out.count = w.count || 1;
  out.damage =
    w.damage *
    s.damage *
    (weapon === 'Missile' ? s.missile : w.range < 1500 ? s.close : 1) *
    Math.max(1, DT / interval);
  out.spread = (w.spread || 0) * c.spread;
  out.blast = (w.blast || 0) * c.blast;
  return out;
}
