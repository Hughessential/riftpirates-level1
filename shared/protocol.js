// The wire carries intent, never transforms, scores or hit reports.
export const VERSION = 3;
export const HZ = 60;
export const SNAPSHOT_HZ = 20;
export const MAX_BYTES = 8192;
export const PORT = 8787;
export const MODES = ['Duel', 'Free-for-all', 'Team Deathmatch'];
export const axes = ['forward', 'strafe', 'lift', 'pitch', 'yaw', 'roll', 'dodge'];
export const buttons = ['brake', 'boost', 'fire', 'alt', 'lock', 'cycle', 'release', 'armor'];
export const lockedKeys = [
  'mode',
  'maxPlayers',
  'teamOneSize',
  'equalLoadouts',
  'seed',
  'landmarkScale',
  'asteroidDensity',
  'density',
  'godMode',
  'infiniteBoost',
  'freezeAI',
  'botCheat',
];

export function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function only(object, keys) {
  return record(object) && Object.keys(object).every((key) => keys.includes(key));
}

const inputKeys = [...axes, ...buttons];
export function validInput(input) {
  return (
    only(input, inputKeys) &&
    axes.every((k) => !(k in input) || (Number.isFinite(input[k]) && Math.abs(input[k]) <= 1)) &&
    buttons.every((k) => !(k in input) || typeof input[k] === 'boolean')
  );
}

export function held(input) {
  const next = { ...input, cycle: false, lock: false, release: false, dodge: 0, armor: false };
  delete next.ultra;
  return next;
}

// Only local addresses are valid multiplayer endpoints.
export function localAddress(name, lan) {
  if (['127.0.0.1', 'localhost', '[::1]', '::1'].includes(name)) return true;
  if (!lan || !/^\d{1,3}(\.\d{1,3}){3}$/.test(name)) return false;
  const [a, b, c, d] = name.split('.').map(Number);
  return Math.max(b, c, d) <= 255 && (a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31));
}
