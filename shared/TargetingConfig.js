// Solo laboratory rules. None of these settings belongs to the room or a player
// profile. The normal shared match controls (e.g. damage, lockTime) still live
// in Config.js and are subject to the room's host permission checks.
const entry = (label, value, description, extra = {}) => ({ label, default: value, description, ...extra });
const range = (label, value, min, max, step, description) => entry(label, value, description, { min, max, step });
const choice = (label, options, description) => entry(label, options[0], description, { options });
const group = (name, fields) =>
  Object.fromEntries(Object.entries(fields).map(([key, spec]) => [key, Object.freeze({ group: name, ...spec })]));

export const targetingSchema = Object.freeze({
  ...group('Prediction', {
    speedOverride: range(
      'Projectile speed · m/s',
      0,
      0,
      10000,
      5,
      'Changes actual projectile speed. Zero uses the equipped weapon and build.',
    ),
    lifetimeOverride: range(
      'Projectile lifetime · s',
      0,
      0,
      30,
      0.05,
      'Flight time cap before the round expires. Zero uses Combat settings.',
    ),
    inheritance: range(
      'Velocity inheritance',
      0,
      0,
      1,
      0.01,
      'Fraction of shooter velocity added to unguided projectiles. Beam, railgun and missile propulsion stay independent.',
    ),
  }),
  ...group('Tracking', {
    tracking: entry('Target tracking', true, 'Enable selection and missile guidance acquisition.'),
    autoAcquire: entry(
      'Automatic selection',
      true,
      'Pick visible opponents automatically. Release suspends selection until the next lock or cycle press.',
    ),
    manualSelection: choice(
      'Manual selection',
      ['Sticky', 'Toggle', 'Assist'],
      'Sticky retains manual choices. Toggle releases on a second selection. Assist allows automatic switching.',
    ),
    selectionHz: range(
      'Target search · Hz',
      12,
      1,
      60,
      1,
      'Rate of automatic candidate ranking. Current targets and launches are checked every tick.',
    ),
    switchMargin: range(
      'Switch hysteresis',
      0.18,
      0,
      2,
      0.01,
      'Minimum priority gain required to switch an automatic selection.',
    ),
    selectionAngle: range(
      'Selection cone · °',
      180,
      1,
      180,
      1,
      'Maximum selection angle from the ship nose. Manual cycling still covers the full sphere.',
    ),
    lockCone: range(
      'Lock cone · °',
      25.84,
      1,
      89,
      0.01,
      'Half-angle from the nose. The original threshold is a forward cosine of 0.9.',
    ),
    lockTime: range(
      'Lock time override · s',
      0,
      0,
      10,
      0.05,
      'Seconds to guide a missile. Zero uses Combat timing and build modifiers.',
    ),
    lockRange: range(
      'Lock range · m',
      0,
      0,
      10000,
      10,
      'Zero uses launcher range. Locking cannot extend missile reach.',
    ),
    sensorRange: range(
      'Sensor override · m',
      0,
      0,
      30000,
      10,
      'Zero uses arena sensor range. Ghost Veil interference still applies.',
    ),
    lockDecay: range(
      'Lock decay · s',
      0,
      0,
      5,
      0.05,
      'Time to drain a full interrupted acquisition after grace. Zero resets it immediately.',
    ),
    lockGrace: range(
      'Grace period · s',
      0,
      0,
      3,
      0.05,
      'Retain acquisition memory after leaving the cone. Guidance always stops when ineligible.',
    ),
    obstruction: choice(
      'Obstruction',
      ['Interrupt', 'Release', 'Remember'],
      'Interrupt resets lock. Release drops the selection. Remember applies grace and decay while hidden. Cover always prevents guidance.',
    ),
    breakOnRoll: entry('Dodge breaks lock', true, 'Target rolls interrupt acquisition and detach pursuing missiles.'),
    reacquire: entry(
      'Reacquire after loss',
      true,
      'Resume automatic searches after the current contact becomes invalid.',
    ),
    maxTracked: range(
      'Tracked targets',
      4,
      1,
      8,
      1,
      'Maximum concurrent tracks in multi-lock testing, including the primary.',
    ),
    maxLocks: range(
      'Simultaneous locks',
      4,
      1,
      8,
      1,
      'Maximum targets that can acquire guidance and receive missiles per discharge.',
    ),
    multiLock: entry(
      'Multi-lock testing',
      false,
      'Split a single launcher damage budget across distinct confirmed locks on one normal cooldown.',
    ),
    assignment: choice(
      'Missile assignment',
      ['Primary first', 'Nearest', 'Boresight'],
      'Choose which tracked targets get guidance slots when capacity is limited.',
    ),
    priority: choice(
      'Target priority',
      ['Balanced', 'Nearest', 'Boresight'],
      'Rank visible targets by angular error and range, distance alone or nose alignment.',
    ),
  }),
  ...group('Scenarios', {
    noCooldowns: entry(
      'Disable weapon cooldowns',
      false,
      'Allow a solo pilot to discharge on each tick while held. Projectiles remain pool limited.',
    ),
    disableBotFire: entry('Disable bot fire', false, 'Allow bots to fly and track without firing either weapon.'),
    invulnerableTargets: entry('Invulnerable targets', false, 'Prevent damage to training targets and AI ships.'),
  }),
});
export const targetingDefaults = Object.freeze(
  Object.fromEntries(Object.entries(targetingSchema).map(([key, spec]) => [key, spec.default])),
);

export function validateTargeting(patch) {
  const valid = {};
  for (const [key, value] of Object.entries(patch || {})) {
    if (!Object.hasOwn(targetingSchema, key)) continue;
    const spec = targetingSchema[key];
    if (spec.options ? spec.options.includes(value) : typeof spec.default === 'boolean' && typeof value === 'boolean')
      valid[key] = value;
    else if (Number.isFinite(value) && value >= spec.min && value <= spec.max)
      valid[key] = +(Math.round(value / spec.step) * spec.step).toFixed(5);
  }
  return valid;
}
