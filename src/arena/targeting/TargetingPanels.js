import { targetingSchema as rules } from '../../../shared/TargetingConfig.js';
import { sections, presentationSchema, patterns, scenarioFields } from './TargetingConfig.js';
import { palettes, playerGroups, presets } from './TargetingPresets.js';

const titles = {
  general: 'General presentation',
  near: 'Primary geometry',
  far: 'Diamond geometry',
  colors: 'Colors',
  motion: 'Reticle motion',
  dots: 'Alignment dots',
  prediction: 'Predictive aiming',
  tracking: 'Lock & tracking',
  feedback: 'Weapon feedback',
  audio: 'Targeting audio',
  scenarios: 'Test scenarios',
  previews: 'Visual previews',
  diagnostics: 'Diagnostics',
  presets: 'Preset manager',
};
const previews = {
  idle: 'Idle',
  turn: 'Turning',
  max: 'Max separation',
  aligned: 'Aligned',
  tracking: 'Prediction',
  lock25: 'Lock 25%',
  lock50: 'Lock 50%',
  lock82: 'Lock 82%',
  lock100: 'Locked',
  lost: 'Lock lost',
  range: 'Out of range',
  blocked: 'Obstructed',
  multi: 'Multi-lock',
  fire: 'Firing',
  spread: 'Max spread',
  hit: 'Hit',
  shield: 'Shield hit',
  break: 'Shield break',
  critical: 'Critical',
  kill: 'Elimination',
  incoming: 'Incoming missile',
  edge: 'Off-screen enemy',
  special: 'Special weapon',
  clear: 'End preview',
};
const sounds = {
  select: 'Select',
  cycle: 'Cycle',
  acquire: 'Acquire',
  progress: 'Progress',
  lock: 'Locked',
  lost: 'Lost',
  aligned: 'Aligned',
  hit: 'Hit',
  shield: 'Shield',
  break: 'Shield break',
  critical: 'Critical',
  kill: 'Elimination',
  incoming: 'Missile',
  multi: 'Multi-lock',
};
const guidance = {
  motion: 'The center follows the real firing direction. Inertia and response tune the frame around it.',
  dots: 'Set a fixed count to override spacing. Auto count fits the number of dots to the gap.',
  prediction: 'Prediction is a visual guide. For a real change in projectile behavior use the solo overrides below.',
  feedback:
    'Choose a profile for a visual preview. Auto returns to the equipped weapon. Spread and cooldown follow the weapon.',
  audio: 'All cues follow the sound effects mixer. Preview a sound during live flight.',
  diagnostics:
    'Selecting a vector enables render layers. Turn layers off to hide all vectors. Diagnostics stay out of saved presets.',
};
const options = (list) => list.map((v) => `<option value="${v}">${patterns[v] || v}</option>`).join('');
const actions = (attr, map) =>
  `<div class="tgGrid">${Object.entries(map)
    .map(([k, text]) => `<button type="button" data-${attr}="${k}">${text}</button>`)
    .join('')}</div>`;
const choices = (attr, label, options) =>
  `<label class="tgChoice"><span>${label}</span><select aria-label="${label}" data-tg-${attr}>${options}</select></label>`;
const hint = (text) => `<p class="labHint">${text}</p>`;
const palette = choices('palette', 'Palette', options(Object.keys(palettes)) + '<option disabled>Custom</option>');

export function field(k, s, attr = 'tg', player = false) {
  const label = player && k === 'lime' ? 'Reticle color' : s.label;
  const data = `data-${attr}="${k}" aria-label="${label}"`;
  const size = `min="${s.min}" max="${s.max}" step="${s.step}"`;
  const field = s.options
    ? `<select ${data}>${options(s.options)}</select>`
    : s.color
      ? `<input type="color" ${data}>` +
        (player ? '' : `<input type="text" maxlength="7" spellcheck="false" ${data} placeholder="#RRGGBB">`)
      : typeof s.default === 'boolean'
        ? `<input type="checkbox" role="switch" ${data}>`
        : `<input type="range" ${data} ${size}>` +
          (player ? '<output></output>' : `<input type="number" ${data} ${size}>`);
  const text = `<span>${label}</span>${field}`;
  if (player) return `<label class="tgPlayerRow" title="${s.description || label}">${text}</label>`;
  return `<div class="tgRow" title="${s.description || label}">${text}
   <button type="button" data-tg-default="${k}" data-source="${attr}" title="Reset ${label}" aria-label="Reset ${label}">↶</button></div>`;
}

function soloRules(section) {
  const controls = Object.entries(rules).filter(([, s]) => s.group.toLowerCase() === section);
  if (!controls.length) return '';
  return `<fieldset class="tgSolo" data-tg-solo><legend>Solo mechanics · Session only</legend>
    ${section === 'tracking' ? hint('Multi-lock splits a single launcher damage budget over confirmed locks. Each launch uses the regular cooldown.') : ''}
    ${controls.map(([k, s]) => field(k, s, 'tg-rule')).join('')}
    <button type="button" data-tg-rules-reset="${section}">Reset overrides</button>
 </fieldset>`;
}

function scenarios(drillControls) {
  return `<fieldset class="tgSolo" data-tg-solo><legend>Solo flight · Fresh drill</legend>
   ${hint('Starting a drill replaces the current solo match. The reference uses a stock Cruiser, pauses at 82% and hides the workspace. Press F3 to fly. Multi-lock equips a missile launcher.')}
   ${Object.entries(scenarioFields)
     .map(([k, s]) => field(k, s, 'scenario-field'))
     .join('')}
   ${actions('scenario', { spawn: 'Launch pattern', group: 'Target group', multi: 'Multi-lock group', incoming: 'Incoming missile', ...patterns })}
   ${hint('Freeze stops target paths only. Use the controls below to pause or step the entire simulation. Ammunition is unlimited.')}
   ${actions('scenario', { freeze: 'Freeze targets', resume: 'Resume targets', reset: 'Reset targets', clear: 'Clear targets' })}
   ${drillControls}
   <button data-tg-reset="scenarios">Reset drill options</button>
 </fieldset>${soloRules('scenarios')}`;
}

function body(section, drillControls) {
  if (section === 'scenarios') return scenarios(drillControls);
  if (section === 'presets')
    return `${hint('Saved presets contain visual and audio preferences only. Enter a unique name to duplicate or rename a preset.')}
   <p class="tgStatus" data-tg-feedback></p>
   <input maxlength="40" data-tg-name aria-label="Targeting preset name" placeholder="Preset name">
   ${actions('tg-action', { save: 'Save', duplicate: 'Duplicate', rename: 'Rename', delete: 'Delete', export: 'Export JSON', copy: 'Copy', import: 'Import JSON' })}
   <textarea rows="4" data-tg-json aria-label="Targeting preset JSON" placeholder="Paste targeting JSON" maxlength="32768" spellcheck="false"></textarea>
   <button data-tg-action="reset" class="labDanger">Reset all targeting controls</button>`;
  if (section === 'previews')
    return `${hint('Preview only. These overlays change no projectiles, scores, targets or lock values.')}${actions('tg-preview', previews)}`;
  return `${guidance[section] ? hint(guidance[section]) : ''}
  ${section === 'colors' ? palette : ''}
  ${section === 'tracking' ? '<p data-tg-bindings class="labHint"></p>' : ''}
  ${Object.entries(sections[section])
    .map(([k, s]) => field(k, s) + (k === 'diagnostics' ? '<pre data-tg-metrics hidden></pre>' : ''))
    .join('')}
  <button data-tg-reset="${section}">${section === 'colors' ? 'Restore approved palette' : 'Reset section'}</button>
  ${section === 'audio' ? '<h4>Preview sounds</h4>' + actions('tg-sound', sounds) : ''}
  ${soloRules(section)}`;
}

export function developerPage(drillControls = '') {
  return `<div class="tgDev">
   <div class="tgHead"><strong>Targeting</strong><button data-tg-action="compare" title="Swap with the previous setup">A / B</button>
      <button data-tg-action="approved">Restore green</button></div>
   ${choices('preset', 'Preset', '')}
   <div class="tgLaunch"><button data-scenario="reference" class="labPrimary" title="Replace the solo match with a paused reference flight">Reference flight · 82%</button>
     <button data-tg-jump="scenarios">Drills</button>
     <button data-tg-jump="presets">Save & load</button></div>
   <p class="tgStatus" aria-live="polite" data-tg-status>Hold select to release a target. Reference flight starts a new solo match.</p>
   <div class="tgIndex"><select data-tg-index aria-label="Jump to targeting section"><option value="">Jump to section…</option>
   ${Object.entries(titles)
     .map(([k, title]) => `<option value="${k}">${title}</option>`)
     .join('')}</select>
   <button data-tg-action="collapse">Collapse all</button></div>
   ${Object.entries(titles)
     .map(
       ([k, title], i) =>
         `<details data-tg-group="${k}"><summary><span>${String.fromCharCode(65 + i)}</span>${title}</summary>${body(k, drillControls)}</details>`,
     )
     .join('')}
 </div>`;
}

export function playerPage() {
  return `<div class="tgPlayer">${choices('preset', 'Reticle preset', options([...Object.keys(presets).slice(0, 4), 'Custom']))}
   ${Object.entries(playerGroups)
     .map(
       ([title, keys], index) => `<details ${index ? '' : 'open'}><summary>${title}</summary>
   ${title === 'Accessibility' ? palette : ''}
   ${keys.map((k) => field(k, presentationSchema[k], 'tg', true)).join('')}
   <button data-tg-reset="${title}">Reset section</button></details>`,
     )
     .join('')}
 </div>`;
}
