// The browser, tests and headless match server share a single allowlist of controls.
export const modes = ['Duel', 'Free Flight', 'Training', 'Free-for-all', 'Team Deathmatch', 'Stress'];
export const classes = ['Cruiser', 'Racer', 'Tank', 'Gunner'];
export const builds = [
  'Stock',
  'Glass Cannon',
  'Juggernaut',
  'Speed Demon',
  'Shield Specialist',
  'Missile Specialist',
  'Custom',
];
export const weapons = ['Ballistic', 'Plasma', 'Beam', 'Scatter', 'Railgun', 'Missile'];
export const difficulties = ['Rookie', 'Pilot', 'Veteran', 'Ace', 'Nightmare'];
export const personalities = ['Adaptive', 'Aggressive', 'Defensive', 'Flanker', 'Patrol'];
const value = (group, label, initial, min, max, step = 1) => ({ group, label, default: initial, min, max, step });
const choice = (group, label, options, initial = options[0]) => ({ group, label, default: initial, options });
const toggle = (group, label, initial = false) => ({ group, label, default: initial });

export const schema = {
  mode: choice('Match', 'Mode', modes),
  maxPlayers: value('Match', 'Player slots', 8, 2, 8),
  teamOneSize: value('Match', 'Team 1 size · 0 auto', 0, 0, 7),
  scoreLimit: value('Match', 'Kills to win', 5, 1, 100),
  timeLimit: value('Match', 'Time limit · s (0 = none)', 300, 0, 3600),
  respawnDelay: value('Match', 'Respawn · s', 3, 0.5, 15, 0.1),
  spawnProtection: value('Match', 'Spawn shield · s', 2, 0, 10, 0.1),
  friendlyFire: toggle('Match', 'Friendly fire'),
  equalLoadouts: toggle('Match', 'Equal loadouts', true),
  seed: value('Arena', 'Map seed', 773, 0, 99999),
  arenaRadius: value('Arena', 'Arena radius · m', 10000, 2000, 20000, 100),
  combatRadius: value('Arena', 'Active radius · m', 10000, 600, 20000, 100),
  spawnSeparation: value('Arena', 'Spawn spacing · m', 2400, 120, 7000, 10),
  density: value('Arena', 'Structure density', 1, 0, 2, 0.1),
  asteroidDensity: value('Arena', 'Asteroid density', 1, 0, 3, 0.1),
  landmarkScale: value('Arena', 'Landmark scale', 1, 0.5, 1.5, 0.05),
  destructible: toggle('Arena', 'Breakable rocks', true),
  gravity: toggle('Arena', 'Rift gravity'),
  pulse: toggle('Arena', 'Rift pulse damage'),
  interference: toggle('Arena', 'Veil sensor interference'),
  sensorRange: value('Arena', 'Sensor range · m', 7500, 300, 30000, 100),
  boundaryStrength: value('Arena', 'Boundary force', 1, 0.2, 4, 0.1),
  collision: choice('Arena', 'Collision', ['Disabled', 'Deflect', 'Damage', 'Full'], 'Full'),
  assist: choice('Flight', 'Flight assist', ['Arcade', 'Hybrid', 'Inertial']),
  speed: value('Flight', 'Speed · m/s', 240, 40, 750, 5),
  acceleration: value('Flight', 'Thrust · m/s²', 840, 60, 3000, 10),
  deceleration: value('Flight', 'Stabilizers · m/s²', 640, 60, 3000, 10),
  reverse: value('Flight', 'Reverse ×', 0.65, 0.1, 1, 0.05),
  strafe: value('Flight', 'Strafe ×', 0.8, 0.1, 1.5, 0.05),
  rotation: value('Flight', 'Turn · °/s', 140, 20, 450),
  inertia: value('Flight', 'Momentum ×', 1, 0.1, 4, 0.05),
  boostMultiplier: value('Flight', 'Boost speed ×', 2.7, 1, 5, 0.1),
  boostDuration: value('Flight', 'Boost tank · s', 3.5, 0.5, 12, 0.1),
  rollSpeed: value('Flight', 'Roll · °/s', 200, 30, 500),
  rollDuration: value('Flight', 'Dodge · s', 0.42, 0.2, 1, 0.01),
  rollCooldown: value('Flight', 'Dodge recovery · s', 0.8, 0.2, 4, 0.05),
  infiniteBoost: toggle('Flight', 'Infinite boost'),
  godMode: toggle('Combat', 'Invulnerability'),
  hull: value('Combat', 'Hull', 240, 10, 2000, 5),
  shield: value('Combat', 'Shield', 120, 0, 2000, 5),
  shieldRegen: value('Combat', 'Shield recovery / s', 24, 0, 300),
  shieldDelay: value('Combat', 'Recharge delay · s', 4, 0, 15, 0.1),
  armor: value('Combat', 'Armor', 0.05, 0, 0.9, 0.01),
  damage: value('Combat', 'Weapon power ×', 1, 0.05, 10, 0.05),
  fireRate: value('Combat', 'Fire rate ×', 1, 0.1, 5, 0.05),
  projectileSpeed: value('Combat', 'Projectile speed ×', 1, 0.1, 4, 0.05),
  range: value('Combat', 'Range ×', 1, 0.1, 4, 0.05),
  lifetime: value('Combat', 'Max flight · s', 6, 0.1, 15, 0.1),
  spread: value('Combat', 'Dispersion ×', 1, 0, 4, 0.05),
  blast: value('Combat', 'Blast radius ×', 1, 0, 4, 0.05),
  missileTracking: value('Combat', 'Missile tracking · °/s', 115, 0, 400),
  lockTime: value('Combat', 'Acquire lock · s', 0.75, 0.05, 5, 0.05),
  criticalChance: value('Combat', 'Critical chance', 0.04, 0, 1, 0.01),
  collisionDamage: value('Combat', 'Impact damage ×', 1, 0, 5, 0.05),
  freezeAI: toggle('Opponents', 'Freeze bots'),
  difficulty: choice('Opponents', 'Difficulty', difficulties, 'Pilot'),
  personality: choice('Opponents', 'Personality', personalities),
  targetSpeed: value('Opponents', 'Training drift · m/s', 0, 0, 180),
  targetDamage: value('Opponents', 'Training damage ×', 1, 0, 10, 0.1),
  botCheat: toggle('Opponents', 'Stress only · infinite AI boost'),
  rapidFire: value('Custom', 'Hypertrigger', 0, 0, 10),
  hullBoost: value('Custom', 'Dreadnought hull', 0, 0, 10),
  shieldRecharge: value('Custom', 'Bulwark capacitor', 0, 0, 10),
  railAccelerator: value('Custom', 'Rail accelerator', 0, 0, 10),
  hotshot: value('Custom', 'Hotshot reactor', 0, 0, 10),
  vectorThrusters: value('Custom', 'Vector thrusters', 0, 0, 10),
  afterburner: value('Custom', 'Afterburner', 0, 0, 10),
};
export function validateConfig(patch) {
  const result = {};
  for (const [key, val] of Object.entries(patch || {})) {
    if (!Object.hasOwn(schema, key)) continue;
    const { options, min, max, step, default: initial } = schema[key];
    if (options ? options.includes(val) : typeof initial === 'boolean' && typeof val === 'boolean') result[key] = val;
    else if (Number.isFinite(val) && val >= min && val <= max)
      result[key] = +(Math.round(val / step) * step).toFixed(5);
  }
  return result;
}

// Multipliers compose independently of cosmetic hull. A future card adapter can
// supply the same named stat multipliers without importing campaign state.
const CLASS = {
  Cruiser: {},
  Racer: { speed: 1.3, thrust: 1.4, turn: 1.2, hull: 0.7, shield: 0.8 },
  Tank: { speed: 0.73, thrust: 0.68, turn: 0.8, hull: 1.4, shield: 1.25, vulnerability: 0.78, close: 1.25 },
  Gunner: { speed: 0.94, turn: 0.95, hull: 0.9, damage: 1.18, cadence: 1.18, velocity: 1.15 },
};
const classControls = {
  speed: 'speed',
  thrust: 'acceleration',
  turn: 'turn rate',
  hull: 'hull',
  shield: 'shield',
  vulnerability: 'damage taken',
  damage: 'weapon power',
  close: 'beam & scatter',
  cadence: 'fire rate',
  velocity: 'projectile speed',
};
for (const id of classes) {
  for (const [key, label] of Object.entries(classControls)) {
    schema[id + '_' + key] = value('Classes', id + ' · ' + label + ' ×', CLASS[id][key] ?? 1, 0.25, 2, 0.01);
  }
}
export const defaults = Object.freeze(
  Object.fromEntries(Object.entries(schema).map(([key, spec]) => [key, spec.default])),
);

// Seat the first pair on opposite sides even in a partially filled room.
// Further seats fill the requested side, or alternate for balanced teams.
export function teamForSeat(config, index) {
  if (config.mode !== 'Team Deathmatch' || !config.teamOneSize || index < 2) return (index % 2) + 1;
  return index <= config.teamOneSize ? 1 : 2;
}

const BUILD = {
  Stock: {},
  'Glass Cannon': { damage: 1.65, hull: 0.6, shield: 0.5 },
  Juggernaut: { hull: 1.5, vulnerability: 0.85, speed: 0.8 },
  'Speed Demon': { speed: 1.25, thrust: 1.3, boost: 1.2, shield: 0.65 },
  'Shield Specialist': { shield: 1.8, regen: 1.7, hull: 0.8 },
  'Missile Specialist': { missile: 1.4, tracking: 1.4, lock: 0.65, cadence: 0.85 },
};

export function statsFor(ship, c) {
  const stat = {
    speed: c.speed,
    thrust: c.acceleration,
    turn: (c.rotation * Math.PI) / 180,
    hull: c.hull,
    shield: c.shield,
    regen: c.shieldRegen,
    vulnerability: 1 - c.armor,
    damage: c.damage,
    velocity: c.projectileSpeed,
    cadence: c.fireRate,
    close: 1,
    missile: 1,
    tracking: (c.missileTracking * Math.PI) / 180,
    lock: c.lockTime,
    boost: c.boostMultiplier,
    tank: c.boostDuration,
  };
  for (const key in classControls) stat[key] *= c[ship.classId + '_' + key] ?? 1;
  for (const [key, amount] of Object.entries(BUILD[ship.build] || {})) stat[key] *= amount;
  if (ship.build === 'Custom') {
    stat.cadence *= 1 + 0.35 * c.rapidFire;
    stat.hull += 60 * c.hullBoost;
    stat.shield += 20 * c.shieldRecharge + 12 * c.vectorThrusters;
    stat.regen += c.shieldRecharge;
    stat.velocity *= 1 + 0.15 * c.railAccelerator;
    stat.damage *= 1.25 ** c.hotshot * 1.15 ** c.railAccelerator;
    stat.speed *= 1 + 0.1 * c.vectorThrusters;
    stat.boost *= 1 + 0.15 * c.afterburner;
    stat.tank *= 1 + 0.25 * c.afterburner;
  }
  return stat;
}
