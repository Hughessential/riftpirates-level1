import { presentationSchema } from '../arena/targeting/TargetingConfig.js';
import { presets, validField, adjustLimits } from '../arena/targeting/TargetingPresets.js';
import { field } from '../arena/targeting/TargetingPanels.js';
import { campaignDefaults } from './CampaignTargetingHUD.js';
import '../arena/targeting/targeting.css';

// Only cosmetic controls enter the campaign. Projectile tuning and input
// ownership remain with the existing Testing Grounds controls.
const groups = {
  General: ['enabled', 'secondary', 'scale', 'opacity', 'outline', 'thickness', 'centerDot', 'shipOcclusion'],
  Colors: ['white', 'lime', 'green', 'dotsColor', 'alignedColor', 'centerColor', 'connectorColor', 'hostileColor',
    'lockedColor', 'telemetryColor', 'outlineColor'],
  'Reticle movement': ['nearDistance', 'farDistance', 'separation', 'perspectiveX', 'perspectiveY',
    'responsiveness', 'convergenceSensitivity', 'alignThreshold', 'dots', 'debugAxis', 'debugPoints',
    'alignmentAnimation', 'motion', 'reducedMotion', 'reducedFlashing'],
  Prediction: ['prediction', 'leadConnector', 'predictionSmoothing', 'interceptInfo', 'diagnostics', 'debugRaw', 'debugSmooth'],
  'Target tracking': ['brackets', 'labels', 'distance', 'weakPoints', 'lockFeedback', 'bracketScale', 'offscreen'],
  'Combat feedback': ['hits', 'shieldFeedback', 'criticalFeedback', 'dynamicSpread', 'recoil', 'killFeedback', 'audio', 'volume'],
};
const slider = (key, label, min, max, step) => ({ label, min, max, step, default: campaignDefaults[key] });
const specs = {
  ...presentationSchema,
  enabled: { label: 'Advanced targeting', default: true },
  outline: { ...presentationSchema.outline, label: 'Outline thickness' },
  nearDistance: slider('nearDistance', 'Near sight distance · m', 12, 25, .5),
  farDistance: slider('farDistance', 'Far sight distance · m', 26, 44, .5),
  separation: slider('separation', 'Reticle separation', 0, 1.25, .05),
  perspectiveX: slider('perspectiveX', 'Horizontal perspective', 0, 1.5, .05),
  perspectiveY: slider('perspectiveY', 'Vertical perspective', 0, 1.5, .05),
  responsiveness: slider('responsiveness', 'Reticle responsiveness', 5, 40, 1),
  convergenceSensitivity: slider('convergenceSensitivity', 'Convergence sensitivity', .5, 3, .05),
  debugAxis: { label: 'Show aiming axis', default: false },
  debugPoints: { label: 'Show world points', default: false },
  prediction: { label: 'Independent lead marker', default: true },
  leadConnector: { label: 'Lead connector', default: true },
  diagnostics: { label: 'Interception diagnostics', default: false },
  debugRaw: { label: 'Raw lead · amber', default: false },
  debugSmooth: { label: 'Smoothed lead · blue', default: false },
  weakPoints: { label: 'Weak-point indicators', default: true },
  lockFeedback: { label: 'Lock feedback', default: true },
  bracketScale: { label: 'Bracket scale', min: .5, max: 2, step: .05, default: 1 },
};
const names = ['Standard', 'Competitive', 'Minimal', 'High Contrast', 'Custom'];

export class CampaignTargetingPanel {
  constructor(root, sight) {
    this.sight = sight;
    root.innerHTML = `<div class="tgDev">
      <div class="tgHead"><strong>Campaign targeting</strong><button type="button" data-sight-reset>Restore campaign defaults</button></div>
      <label class="tgChoice"><span>Preset</span><select aria-label="Campaign targeting preset">
        ${names.map(key => `<option value="${key}">${key === 'Standard' ? 'Approved Green Reference' : key}</option>`).join('')}
      </select></label>
      <p class="labHint">Live preview for this test run. Hold your usual aim control for assistance.</p>
      ${Object.entries(groups).map(([name, keys], i) => `<details ${i === 0 ? 'open' : ''}>
        <summary><span>${String.fromCharCode(65 + i)}</span>${name}</summary>
        ${keys.map(key => field(key, specs[key], 'sight')).join('')}
        ${name === 'Prediction' ? '<pre data-sight-metrics hidden></pre>' : ''}
      </details>`).join('')}
    </div>`;
    this.selector = root.querySelector('select');
    this.metrics = root.querySelector('pre');
    this.inputs = root.querySelectorAll('[data-sight]');
    this.selector.addEventListener('change', () => {
      const name = this.selector.value;
      if (name === 'Custom') sight.custom ??= { ...sight.settings };
      Object.assign(sight.settings, campaignDefaults, name === 'Custom' ? sight.custom : presets[name]);
      sight.preset = name;
      this.sync();
    });
    root.addEventListener('input', ({ target: el }) => {
      const key = el.dataset.sight;
      if (!key) return;
      const value = el.type === 'checkbox' ? el.checked : specs[key].color ? el.value : el.valueAsNumber;
      if (validField(specs[key], value)) this.edit(key, value, el);
      else el.setAttribute('aria-invalid', 'true');
    });
    root.addEventListener('focusout', ({ target }) => {
      if (target.dataset.sight) this.sync();
    });
    root.addEventListener('click', ({ target }) => {
      const key = target.dataset.tgDefault;
      if (key) this.edit(key, campaignDefaults[key]);
      if (target.hasAttribute('data-sight-reset')) {
        sight.resetSettings();
        this.sync();
      }
    });
    this.sync();
  }

  edit(key, value, input) {
    const { sight } = this;
    sight.settings[key] = value;
    adjustLimits(sight.settings, key);
    sight.custom = { ...sight.settings };
    sight.preset = 'Custom';
    this.sync(input);
  }

  sync(input) {
    const { preset, settings } = this.sight;
    this.selector.value = preset;
    for (const el of this.inputs) {
      const key = el.dataset.sight;
      el.removeAttribute('aria-invalid');
      el.parentNode.classList.toggle('tgEdited', settings[key] !== campaignDefaults[key]);
      if (el === input) continue;
      if (el.type === 'checkbox') el.checked = settings[key];
      else el.value = settings[key];
    }
    this.metrics.hidden = !settings.diagnostics;
    this.sample();
  }

  sample() {
    if (this.metrics.hidden) return;
    const f = this.sight.frame, w = f.stats;
    const xy = p => p.x.toFixed(1) + ', ' + p.y.toFixed(1);
    this.metrics.textContent = !f.ready ? 'Waiting for live flight' : [
      (f.target?.label || 'No target') + ' · ' + f.state,
      f.weapon + ' · ' + w.speed.toFixed(1) + ' m/s · ' + w.lifetime.toFixed(2) + ' s',
      'Depths ' + f.axisOrigin.distanceTo(f.nearPoint).toFixed(1) + ' / ' +
        f.axisOrigin.distanceTo(f.farPoint).toFixed(1) + ' m',
      f.valid ? 'Intercept in ' + f.solution.time.toFixed(3) + ' s' : f.reason,
      ...(f.valid ? ['Target velocity ' + f.velocity.toArray().map(n => n.toFixed(1)).join(', ') + ' m/s',
        'Raw ' + xy(f.raw) + ' px · Smoothed ' + xy(f.lead) + ' px'] : []),
      'Separation ' + f.separation.toFixed(1) + ' px · ' + (f.aligned ? 'aligned' : 'open'),
      'Update ' + f.updateMs.toFixed(2) + ' ms · Draw ' + f.renderMs.toFixed(2) + ' ms',
    ].join('\n');
  }
}
