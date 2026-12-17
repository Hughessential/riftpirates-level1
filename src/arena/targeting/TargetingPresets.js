import { presentationSchema, sections, targetingDefaults } from './TargetingConfig.js';

const version = 2;
const kind = 'crucible-targeting';
export const presets = {
  Standard: {},
  Minimal: {
    scale: 0.78,
    dots: false,
    connector: false,
    labels: false,
    secondaryTargets: false,
    wingLength: 0,
    arcWidth: 1,
    motion: 0.35,
  },
  Competitive: {
    scale: 0.89,
    outline: 1.3,
    motion: 0.5,
    reducedFlashing: true,
    hitDuration: 0.11,
    predictionSmoothing: 0.012,
    lockWidth: 5,
  },
  'High Contrast': {
    highContrast: true,
    outline: 1.8,
    thickness: 1.25,
    indicatorScale: 1.15,
    white: '#FFFFFF',
    lime: '#CAFF00',
    green: '#B6FF00',
  },
  Cinematic: {
    opacity: 0.82,
    glow: true,
    glowIntensity: 0.49,
    labels: false,
    secondaryTargets: false,
    scale: 0.95,
    telemetry: false,
  },
  Precision: {
    scale: 0.87,
    wingLength: 46,
    diamondSize: 46,
    dotRadius: 2.75,
    alignThreshold: 4,
    releaseThreshold: 8,
    interceptInfo: true,
  },
};

export const palettes = {
  'Electric lime': Object.fromEntries(Object.entries(sections.colors).map(([k, s]) => [k, s.default])),
  'Blue / orange': {
    lime: '#70EEFF',
    green: '#5AD4FF',
    dotsColor: '#58D6FF',
    alignedColor: '#FFFFFF',
    hostileColor: '#FF933B',
    secondaryColor: '#FFB76C',
    lockedColor: '#FF6100',
    amber: '#FFD450',
    centerColor: '#CBFFFF',
    missileColor: '#FF6200',
    edgeColor: '#FF933B',
  },
  'Yellow / violet': {
    lime: '#FFF459',
    green: '#FFEC00',
    dotsColor: '#FFE14A',
    alignedColor: '#FFFFFF',
    hostileColor: '#D699FF',
    secondaryColor: '#C3A6FF',
    lockedColor: '#F17CFF',
    amber: '#FFCB66',
    centerColor: '#FFFCB3',
    missileColor: '#FF74E8',
    edgeColor: '#E89EFF',
  },
};

export const playerGroups = {
  General: ['enabled', 'scale', 'opacity', 'outline', 'thickness', 'centerDot', 'lime', 'highContrast'],
  'Dual reticle': ['secondary', 'dots', 'alignmentAnimation', 'alignmentConfirmation', 'motion', 'reducedMotion'],
  Prediction: ['prediction', 'connector', 'interceptInfo'],
  Tracking: ['brackets', 'labels', 'distance', 'percentage', 'secondaryTargets', 'offscreen', 'incoming'],
  'Weapon feedback': ['dynamicSpread', 'recoil', 'hits', 'shieldFeedback', 'criticalFeedback', 'killFeedback'],
  Audio: ['audio', 'volume', 'acquisitionTone', 'lockSound', 'alignmentSound', 'hitSound', 'threatSound'],
  Accessibility: ['reducedFlashing', 'indicatorScale'],
};

// Temporary previews, geometry diagnostics and solo rules must never become
// profile preferences, including when JSON comes from an untrusted source.
const temporary = new Set(['legacy', 'forceProfile', ...Object.keys(sections.diagnostics)]);
export const cosmeticKeys = Object.keys(presentationSchema).filter((k) => !temporary.has(k));
export const cosmetics = (settings) => Object.fromEntries(cosmeticKeys.map((k) => [k, settings[k]]));
const pairs = [
  ['minDots', 'maxDots'],
  ['diamondMin', 'diamondMax'],
  ['bracketMin', 'bracketMax'],
  ['minSeparation', 'maxSeparation'],
  ['alignThreshold', 'releaseThreshold'],
];
const record = (o) => o && typeof o === 'object' && !Array.isArray(o);
export function validField(spec, value) {
  if (!spec) return false;
  if (spec.options) return spec.options.includes(value);
  if (spec.color) return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  if (typeof spec.default === 'boolean') return typeof value === 'boolean';
  return (
    Number.isFinite(value) &&
    value >= spec.min &&
    value <= spec.max &&
    Math.abs((value - spec.min) / spec.step - Math.round((value - spec.min) / spec.step)) < 1e-6
  );
}

export function adjustLimits(settings, key) {
  for (const [lo, hi] of pairs) {
    const gap = lo === 'alignThreshold' ? 0.5 : 0;
    if (settings[lo] + gap <= settings[hi]) continue;
    if (key === lo) settings[hi] = settings[lo] + gap;
    else settings[lo] = settings[hi] - gap;
    return key === lo ? hi : lo;
  }
}

function validate(values) {
  if (!record(values)) return null;
  const result = cosmetics(targetingDefaults);
  for (const [k, v] of Object.entries(values)) {
    if (!Object.hasOwn(result, k) || !validField(presentationSchema[k], v)) return null;
    result[k] = v;
  }
  return adjustLimits(result) ? null : result;
}

export function exportPreset(settings) {
  return JSON.stringify({ kind, version, settings: cosmetics(settings) }, null, 2);
}
export function importPreset(text) {
  if (typeof text !== 'string' || text.length > 32768) return null;
  try {
    const doc = JSON.parse(text);
    if (
      !record(doc) ||
      doc.kind !== kind ||
      ![1, version].includes(doc.version) ||
      Object.keys(doc).some((k) => !['kind', 'version', 'settings'].includes(k)) ||
      !record(doc.settings) ||
      !Object.keys(doc.settings).length
    )
      return null;
    return validate(doc.settings);
  } catch {
    return null;
  }
}

const validName = (name) =>
  typeof name === 'string' &&
  name.length >= 1 &&
  name.length <= 40 &&
  name.trim() === name &&
  !/[\x00-\x1f\x7f]/.test(name);
const customName = (id) => (typeof id === 'string' && id.startsWith('custom:') ? id.slice(7) : '');
const limit = 32;

export class TargetingPresets {
  constructor(settings = { ...targetingDefaults }) {
    this.settings = settings;
    this.active = 'Standard';
    this.source = '';
    this.custom = new Map();
    this.scratch = cosmetics(targetingDefaults);
    this.previous = null;
  }
  restore(data, oldPrediction) {
    this.source = '';
    this.custom.clear();
    this.previous = null;
    this.active = 'Standard';
    this.scratch = cosmetics(targetingDefaults);
    Object.assign(this.settings, targetingDefaults);
    if (!record(data) || ![1, version].includes(data.version)) {
      if (typeof oldPrediction === 'boolean') {
        this.settings.prediction = oldPrediction;
        if (!oldPrediction) this.edited();
      }
      return;
    }
    if (Array.isArray(data.custom))
      for (const pair of data.custom.slice(0, limit)) {
        if (!Array.isArray(pair) || pair.length !== 2 || !validName(pair[0])) continue;
        const settings = validate(pair[1]);
        if (settings) this.custom.set(pair[0], settings);
      }
    const saved = validate(data.settings);
    if (!saved) return;
    Object.assign(this.settings, saved);
    this.active =
      typeof data.active === 'string' &&
      (Object.hasOwn(presets, data.active) || this.custom.has(customName(data.active)))
        ? data.active
        : 'Custom';
    this.source = this.name || (this.active === 'Custom' && this.custom.has(data.source) ? data.source : '');
    this.scratch = validate(data.scratch) || saved;
  }
  record() {
    return {
      version,
      active: this.active,
      source: this.source,
      settings: cosmetics(this.settings),
      scratch: this.scratch,
      custom: [...this.custom],
    };
  }
  remember() {
    this.previous = { settings: { ...this.settings }, active: this.active, source: this.source };
  }
  compare() {
    if (!this.previous) return;
    const prior = this.previous;
    this.remember();
    Object.assign(this.settings, prior.settings);
    this.active = customName(prior.active) && !this.custom.has(prior.source) ? 'Custom' : prior.active;
    this.source = this.custom.has(prior.source) ? prior.source : '';
    if (this.active === 'Custom') this.scratch = cosmetics(this.settings);
  }
  edited() {
    this.active = 'Custom';
    this.scratch = cosmetics(this.settings);
  }
  load(id) {
    const values = Object.hasOwn(presets, id)
      ? { ...targetingDefaults, ...presets[id] }
      : id === 'Custom'
        ? this.scratch
        : this.custom.get(customName(id));
    if (!values) return false;
    this.remember();
    Object.assign(this.settings, targetingDefaults, values);
    this.active = id;
    this.source = this.name;
    return true;
  }
  save(name, operation = 'save') {
    if (!validName(name)) return 'Enter a preset name of 1–40 characters.';
    const from = operation === 'save' ? this.source : this.name;
    if (this.custom.has(name) && (operation !== 'save' || name !== from)) return 'Choose a different name.';
    if (!this.custom.has(name) && operation !== 'rename' && this.custom.size >= limit)
      return 'Delete a preset to free a slot.';
    if (operation === 'rename') {
      if (!this.custom.has(from)) return 'Load a saved preset first.';
      this.custom.delete(from);
    }
    this.custom.set(name, cosmetics(this.settings));
    this.active = 'custom:' + name;
    this.source = name;
    return '';
  }
  delete() {
    if (!this.custom.delete(this.name)) return false;
    this.source = '';
    this.edited();
    return true;
  }
  get name() {
    return customName(this.active);
  }
}
