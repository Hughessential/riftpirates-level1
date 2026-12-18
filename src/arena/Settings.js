import { TUNING_SCHEMA } from '../core/TuningRegistry.js';

export const powerSettings = TUNING_SCHEMA.filter((s) => s.category === 'ability' || s.category.startsWith('ultra'));

const range = (group, label, value, min, max, step = 1) => ({ group, label, default: value, min, max, step });
const choice = (group, label, value, ...options) => ({ group, label, default: value, options });
const flag = (group, label, value = true) => ({ group, label, default: value });
const presets = {
  Low: [0.7, 0, 0.25, 0.4, 9000],
  Medium: [0.9, 0, 0.6, 0.7, 13000],
  High: [1, 0.24, 1, 1, 20000],
  Ultra: [1.4, 0.32, 1.5, 1.4, 30000],
};
export function qualityPreset(name) {
  if (!Object.hasOwn(presets, name)) return {};
  const [resolution, bloom, particles, trails, drawDistance] = presets[name];
  return { resolution, bloom, particles, trails, drawDistance };
}
export const localSchema = {
  ...Object.fromEntries(powerSettings.map((item) => [item.key, { ...item, group: 'Powers' }])),
  quality: choice('Visuals', 'Quality', 'High', ...Object.keys(presets), 'Custom'),
  resolution: range('Visuals', 'Pixel ratio cap', 1, 0.5, 2, 0.05),
  adaptive: flag('Visuals', 'Adaptive resolution'),
  bloom: range('Visuals', 'Bloom', 0.24, 0, 1, 0.02),
  particles: range('Visuals', 'Particle density', 1, 0, 2, 0.1),
  trails: range('Visuals', 'Exhaust length', 1, 0, 2, 0.05),
  drawDistance: range('Visuals', 'Draw distance · m', 20000, 8000, 30000, 500),
  landmarks: flag('Visuals', 'Landmark detail'),
  flash: range('Visuals', 'Flash intensity', 0.7, 0, 1, 0.05),
  reducedMotion: flag('Visuals', 'Reduced motion', matchMedia('(prefers-reduced-motion: reduce)').matches),
  idleHover: flag('Propulsion', 'Idle hover enabled'),
  hoverIntensity: range('Propulsion', 'Hover intensity', 1, 0, 3, 0.05),
  hoverSpeed: range('Propulsion', 'Hover speed', 1, 0.1, 3, 0.05),
  hoverTilt: range('Propulsion', 'Pitch and roll intensity', 1, 0, 3, 0.05),
  reverseThrusters: flag('Propulsion', 'Reverse thrusters enabled'),
  reverseLength: range('Propulsion', 'Reverse exhaust length', 1, 0, 2, 0.05),
  reverseIntensity: range('Propulsion', 'Reverse exhaust intensity', 1, 0, 2, 0.05),
  reverseDensity: range('Propulsion', 'Reverse particle density', 1, 0, 2, 0.05),
  reverseColor: { group: 'Propulsion', label: 'Reverse exhaust color', default: '#00dcff', color: true },
  camera: choice('Camera', 'View', 'Chase', 'Chase', 'Close', 'Wide', 'First person', 'Spectator'),
  fov: range('Camera', 'Field of view', 66, 40, 115),
  distance: range('Camera', 'Chase distance', 52, 25, 130),
  shake: range('Camera', 'Shake', 0.5, 0, 1, 0.05),
  rollFollow: range('Camera', 'Roll follow', 0.85, 0, 1, 0.05),
  motion: range('Camera', 'Motion effects', 0.8, 0, 1, 0.05),
  radar: flag('HUD', 'Radar'),
  radarScale: range('HUD', 'Radar range · m', 4500, 300, 15000, 100),
  labels: flag('HUD', 'Landmark labels', false),
  prediction: flag('HUD', 'Predictive sight'),
  hints: flag('HUD', 'Control hints'),
  fps: flag('HUD', 'Show FPS', false),
  feed: flag('HUD', 'Kill feed'),
  mouse: flag('Controls', 'Mouse flight'),
  keyboard: flag('Controls', 'Keyboard flight'),
  controller: flag('Controls', 'Controller flight'),
  pointerLock: flag('Controls', 'Capture mouse'),
  sensitivity: range('Controls', 'Mouse sensitivity', 1, 0.1, 4, 0.05),
  padGain: range('Controls', 'Stick sensitivity', 1, 0.1, 2, 0.05),
  invertY: flag('Controls', 'Invert Y', false),
  deadZone: range('Controls', 'Stick dead zone', 0.16, 0, 0.5, 0.01),
  smoothing: flag('Controls', 'Mouse smoothing'),
  doubleTap: flag('Controls', 'Double-tap dodge'),
  vibration: flag('Controls', 'Vibration'),
  mute: flag('Controls', 'Mute lab audio', false),
  hitboxes: flag('Diagnostics', 'Collision volumes', false),
  ai: flag('Diagnostics', 'AI destinations', false),
};
export const localDefaults = Object.fromEntries(Object.entries(localSchema).map(([k, s]) => [k, s.default]));
export function validLocal(patch) {
  const out = {};
  for (const [k, s] of Object.entries(localSchema)) {
    const v = patch?.[k];
    if (s.color) {
      if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) out[k] = v;
      continue;
    }
    if (
      s.options
        ? s.options.includes(v)
        : typeof s.default === 'boolean'
          ? typeof v === 'boolean'
          : Number.isFinite(v) && v >= s.min && v <= s.max
    )
      out[k] = v;
  }
  return out;
}
