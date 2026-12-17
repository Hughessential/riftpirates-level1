import { Vector3 } from 'three';
import { BLACK_ARMOR_DEFAULTS } from '../src/config/abilities.js';
import { activeRadius, DT, RADIUS } from './Flight.js';
import { hostile, weaponStats } from './Weapons.js';

const tick = (value) => (value <= DT + 1e-8 ? 0 : value - DT);

// Only the solo controller supplies tuning and Ultra access. The room
// server accepts an armor press and uses the original fixed timing.
export function tickPowers(sim, s, input) {
  const armor = sim.powers?.armor ?? BLACK_ARMOR_DEFAULTS;
  const ultra = sim.powers?.ultra;
  s.armorCooldown = tick(s.armorCooldown);
  if (s.armorTime > 0) {
    s.armorTime = tick(s.armorTime);
    if (!s.armorTime) s.armorCooldown = s.armorRecovery;
  }
  if (input.armor && !s.armorTime && !s.armorCooldown) {
    s.armorTime = armor.duration;
    s.armorRecovery = armor.cooldown;
    sim.emit('armor', s.position, s.id);
  }
  if (!ultra) return;
  s.ultraCooldown = tick(s.ultraCooldown);
  if (!input.ultra || s.ultraCooldown) return;
  if (s.ultraActive) {
    s.ultraActive = false;
    s.blinkAxis = null;
    s.ultraCooldown = s.ultraRecovery;
    return;
  }
  const w = weaponStats(s, sim.config);
  s.baseDps = (w.damage * w.count * (1 + sim.config.criticalChance * 0.8)) / w.interval;
  s.ultraRecovery = ultra.cooldown;
  s.ultraActive = true;
  s.pulseClock = DT;
}

export function pulseField(sim, s) {
  const u = sim.powers.ultra;
  s.pulseClock -= DT;
  if (s.pulseClock > 1e-8) return;
  s.pulseClock += u.pulseInterval;
  const damage = (u.areaDps || s.baseDps * u.areaDpsMultiplier) * u.pulseInterval;
  for (const other of sim.ships) {
    if (
      !hostile(sim, s, other) ||
      other.rolling > 0 ||
      s.position.distanceToSquared(other.position) > u.fieldRadius ** 2 ||
      sim.world.blocked(s.position, other.position)
    )
      continue;
    if (sim.damage(other, s, damage, 'God Haki')) sim.emit('strike', other.position, s.id, other.id);
  }
}

const destination = new Vector3();

export function blink(sim, s, starting) {
  if (starting) sim.emit('blinkStart', s.position, s.id, null, { duration: s.rollTime });
  s.blinkDelay -= DT;
  if (s.blinkDelay > 1e-8) return;

  // Sweep the whole hull up to ten hull lengths. Move back along the
  // same axis if a ship or the curved arena boundary occupies the exit.
  const distance = sim.powers.hullLength * 10;
  destination.copy(s.position).addScaledVector(s.blinkAxis, distance);
  const wall = sim.world.sweep(s.position, destination, RADIUS);
  const limit = activeRadius(sim.config) - RADIUS;
  for (let d = wall ? wall.t * distance - 0.1 : distance; d > 0; d -= RADIUS / 2) {
    destination.copy(s.position).addScaledVector(s.blinkAxis, d);
    if (
      destination.lengthSq() > limit ** 2 ||
      sim.ships.some((o) => o !== s && !o.dead && o.position.distanceToSquared(destination) < (2 * RADIUS) ** 2)
    )
      continue;
    s.position.copy(destination);
    // The ship never occupied the intervening space for projectile sweeps.
    s.previous.copy(destination);
    break;
  }
  s.blinkAxis = null;
  sim.emit('blink', s.position, s.id);
}
