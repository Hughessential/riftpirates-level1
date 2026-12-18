import { Vector3 } from 'three';
import { activeRadius, RADIUS } from './Flight.js';
import { hostile, forgetTarget, resetTracking } from './Targeting.js';

const nose = new Vector3(0, 0, -1);
function clear(sim, s, point) {
  return (
    !sim.world.blocked(point, point, RADIUS * 2) &&
    sim.ships.every((o) => o === s || !o.spawned || o.dead || o.position.distanceTo(point) > 76)
  );
}

function safePoint(sim, s, center) {
  // Tight duel spacing must not collapse all stress-test spawns onto the origin.
  const radius = Math.min(
    activeRadius(sim.config) * 0.78,
    Math.max(180 + sim.ships.length * 10, sim.config.spawnSeparation * 0.83),
  );
  const best = new Vector3(),
    point = new Vector3(),
    exit = new Vector3();
  let score = -Infinity;
  for (let i = 0; i < 36; i++) {
    const y = sim.random() * 2 - 1,
      angle = sim.random() * Math.PI * 2,
      r = Math.sqrt(1 - y ** 2);
    point.set(r * Math.cos(angle), y, r * Math.sin(angle)).multiplyScalar(radius * (0.6 + sim.random() * 0.4));
    if (!clear(sim, s, point)) continue;
    exit.copy(point).lerp(center, 0.25);
    let value = sim.world.blocked(point, exit, RADIUS) ? -5000 : 0;
    let nearest = Infinity;
    for (const other of sim.ships) {
      if (other === s || other.dead || !other.spawned) continue;
      const d = other.position.distanceTo(point);
      if (hostile(sim, s, other)) {
        nearest = Math.min(nearest, d);
        if (d < radius && !sim.world.blocked(point, other.position)) value -= radius;
      } else value += Math.max(0, radius - d) * 0.5;
    }
    for (const death of sim.deaths) value -= Math.max(0, 500 - death.distanceTo(point));
    value += Math.min(nearest, radius);
    if (value > score) {
      score = value;
      best.copy(point);
    }
  }
  return best;
}

export function spawn(sim, s, initial) {
  if (s.spawned) forgetTarget(sim, s.id);
  resetTracking(s);
  const c = sim.config,
    i = sim.ships.indexOf(s);
  const spacing = Math.min(c.spawnSeparation, activeRadius(c) * 0.8);
  const center = new Vector3(0, 0, spacing / 2);
  const point = new Vector3(0, 0, i ? 0 : spacing);
  if (c.mode === 'Team Deathmatch') {
    const index = sim.ships.slice(0, i).filter((o) => o.team === s.team).length;
    point.set((index % 2 ? -1 : 1) * Math.ceil(index / 2) * 130, Math.sin(index * 4) * 130, s.team === 1 ? spacing : 0);
  } else if (i > 1) {
    const angle = (i - 2) * 2.39996;
    point
      .set(Math.cos(angle), Math.sin(angle), Math.sin(angle * 3) * 0.3)
      .multiplyScalar(spacing * 0.5)
      .add(center);
  }
  if (!initial || !clear(sim, s, point)) point.copy(safePoint(sim, s, center));
  s.position.copy(point);
  s.previous.copy(point);
  s.velocity.setScalar(0);
  s.nav.copy(point);
  const nearest = sim.ships
    .filter((o) => o.spawned && hostile(sim, s, o))
    .sort((a, b) => point.distanceToSquared(a.position) - point.distanceToSquared(b.position))[0];
  const look = initial && (i < 2 || c.mode === 'Team Deathmatch') ? center : nearest?.position || center;
  s.quaternion.setFromUnitVectors(nose, look.clone().sub(point).normalize());
  Object.assign(s, {
    dead: false,
    spawned: true,
    health: s.maxHealth,
    shield: s.maxShield,
    boost: 1,
    armorTime: 0,
    armorCooldown: 0,
    armorRecovery: 0,
    ultraActive: false,
    ultraCooldown: 0,
    ultraRecovery: 0,
    baseDps: 0,
    pulseClock: 0,
    blinkDelay: 0,
    blinkAxis: null,
    rolling: 0,
    rollDelay: 0,
    refillDelay: 0,
    exhausted: false,
    boosting: false,
    reverseThrust: 0,
    respawn: 0,
    cooldown: 0,
    secondaryCooldown: 0,
    recharge: 0,
    lastAttacker: null,
    breakdown: {},
    protection: c.spawnProtection,
    tactic: '',
    brain: null,
  });
  if (!initial) sim.emit('spawn', s.position, null, s.id);
}
