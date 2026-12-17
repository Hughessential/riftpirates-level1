import { buttonLabel, keyLabel, targetReleaseMs } from '../ArenaInput.js';
import { targetingSchema as rules, targetingDefaults as ruleDefaults } from '../../../shared/TargetingConfig.js';
import {
  presentationSchema,
  sections,
  targetingDefaults,
  scenarioFields,
  scenarioDefaults,
} from './TargetingConfig.js';
import {
  TargetingPresets,
  adjustLimits,
  cosmeticKeys,
  exportPreset,
  importPreset,
  palettes,
  playerGroups,
  presets,
  validField,
} from './TargetingPresets.js';
import './targeting.css';

const persistent = new Set(cosmeticKeys);
const sources = { tg: presentationSchema, tgRule: rules, scenarioField: scenarioFields };
const names = { Standard: 'Approved Green Reference' };
const title = (id) => names[id] || id;
const controls = '[data-tg],[data-tg-rule],[data-scenario-field]';
const fieldId = (source, key) => source + '-' + key;
const defaults = (schema) => Object.fromEntries(Object.entries(schema).map(([k, s]) => [k, s.default]));

// One mutable presentation object serves F1, F2 and the renderer. The solo
// controls have separate input and validation paths and never enter a preset.
export class TargetingTools {
  constructor(panel) {
    this.panel = panel;
    this.arena = panel.testing;
    this.root = panel.$('.tgDev');
    this.settings = this.arena.targeting.settings;
    this.library = new TargetingPresets(this.settings);
    this.fieldMap = new Map();
    this.name = this.$('[data-tg-name]');
    this.json = this.$('[data-tg-json]');
    this.status = this.$('[data-tg-status]');
    this.metrics = this.$('[data-tg-metrics]');
    this.attach(this.root);
  }
  $(selector) {
    return this.root.querySelector(selector);
  }
  get solo() {
    return this.arena.developer && !this.arena.net && this.arena.sim === this.arena.solo;
  }
  get options() {
    return this.arena.targeting.scenarios.options;
  }
  attach(root) {
    if (root !== this.root) this.player = root;
    for (const el of root.querySelectorAll(controls)) {
      const source = Object.keys(sources).find((k) => k in el.dataset);
      const key = el.dataset[source];
      const id = fieldId(source, key);
      if (!this.fieldMap.has(id)) this.fieldMap.set(id, { source, key, spec: sources[source][key], elements: [] });
      this.fieldMap.get(id).elements.push(el);
    }
    root.addEventListener('input', (e) => {
      const el = e.target;
      if (el.matches(controls)) this.edit(el);
    });
    root.addEventListener('change', (e) => {
      const el = e.target,
        d = el.dataset;
      if (el.matches(controls)) {
        this.syncField(this.lookup(el));
        if (persistent.has(d.tg) && this.editing === el) this.persist();
      } else if ('tgPreset' in d) this.applyPreset(el.value);
      else if ('tgPalette' in d && Object.hasOwn(palettes, el.value)) this.palette(el.value);
      else if ('tgIndex' in d) {
        this.jump(el.value);
        el.value = '';
      } else return;
      e.stopPropagation();
      this.editing = null;
      if (el.matches('select') && !this.arena.input.navigation && root === this.root) el.blur();
    });
    root.addEventListener('focusout', (e) => {
      if (e.target.matches(controls)) {
        this.syncField(this.lookup(e.target));
        this.editing = null;
      }
    });
    root.addEventListener('click', (e) => {
      const button = e.target.closest('button');
      if (button && !button.disabled) this.click(button.dataset);
    });
  }

  lookup(el) {
    const source = Object.keys(sources).find((k) => k in el.dataset);
    return this.fieldMap.get(fieldId(source, el.dataset[source]));
  }
  read(source) {
    if (source === 'tgRule') return this.arena.solo.targeting;
    if (source === 'scenarioField') return this.options;
    return this.settings;
  }
  syncField({ elements, source, key, spec }, active) {
    const value = this.read(source)[key];
    for (const el of elements) {
      if (el !== active) {
        if (el.type === 'checkbox') el.checked = value;
        else if (el.value !== String(value)) el.value = value;
        el.removeAttribute('aria-invalid');
      }
      const out = el.nextElementSibling;
      if (out?.tagName === 'OUTPUT') out.value = value;
      el.closest('.tgRow')?.classList.toggle('tgEdited', value !== spec.default);
    }
  }
  sync() {
    for (const field of this.fieldMap.values()) this.syncField(field);
    this.syncMode();
    this.indicators();
    this.sample();
  }
  syncMode() {
    const { map, buttons } = this.arena.input;
    const select = keyLabel(map.lock) + ' or ' + buttonLabel(buttons.lock);
    const cycle = keyLabel(map.cycle) + ' or ' + buttonLabel(buttons.cycle);
    const bindings =
      select + ' selects a target. Hold for ' + targetReleaseMs / 1000 + ' s to release. ' + cycle + ' cycles targets.';
    if (this.bindings !== bindings) this.$('[data-tg-bindings]').textContent = this.bindings = bindings;
    if (this.wasSolo === this.solo) return;
    this.wasSolo = this.solo;
    for (const el of this.root.querySelectorAll(
      '[data-tg-solo],[data-scenario],[data-tg-preview],[data-tg-rule],[data-scenario-field]',
    ))
      el.disabled = !this.solo;
    this.root.classList.toggle('tgOnline', !this.solo);
    this.note(
      this.solo
        ? 'Reference flight starts a new solo match. See Lock & tracking for controls.'
        : 'Online · Solo rules, drills and visual previews are locked.',
    );
  }

  indicators() {
    const { active, previous, name } = this.library;
    const palette =
      Object.keys(palettes).find((id) => Object.entries(palettes[id]).every(([k, v]) => this.settings[k] === v)) ||
      'Custom';
    for (const panel of [this.root, this.player]) {
      if (!panel) continue;
      const menu = panel.querySelector('[data-tg-preset]');
      menu.value = active;
      if (!menu.value) menu.value = 'Custom';
      panel.querySelector('[data-tg-palette]').value = palette;
    }
    this.$('[data-tg-action=compare]').disabled = !previous;
    for (const el of this.root.querySelectorAll('[data-tg-action=rename],[data-tg-action=delete]')) el.disabled = !name;
    this.panel.$('[data-config=prediction]').checked = this.settings.prediction;
    const old = this.arena.options?.dialog.querySelector('[data-pref=prediction]');
    if (old) old.checked = this.settings.prediction;
    this.metrics.hidden = !this.settings.diagnostics;
  }
  restore(record, prediction) {
    this.library.restore(record, prediction);
    this.arena.settings.prediction = this.settings.prediction;
    this.menu();
    this.sync();
  }
  menu() {
    const menu = this.$('[data-tg-preset]');
    menu.replaceChildren(
      ...Object.keys(presets).map((k) => new Option(title(k), k)),
      new Option('Custom', 'Custom'),
      ...[...this.library.custom.keys()].map((name) => new Option('Saved · ' + name, 'custom:' + name)),
    );
    const player = this.player.querySelector('[data-tg-preset]');
    for (const option of player.querySelectorAll('[value^="custom:"]')) option.remove();
    for (const name of this.library.custom.keys()) player.add(new Option('Saved · ' + name, 'custom:' + name));
    this.name.value = this.library.source;
  }
  // A reference flight temporarily shows the approved appearance. Keep the
  // previous pilot preferences even if F1 saves unrelated audio or controls.
  beginReference() {
    if (this.reference) return;
    const lib = this.library;
    this.reference = { record: lib.record(), settings: { ...this.settings }, previous: lib.previous };
    lib.load('Standard');
    this.name.value = '';
    this.arena.settings.prediction = this.settings.prediction;
    this.note('Reference flight · F3 restores your preset. Editing the sight keeps your changes.');
    this.sync();
  }
  endReference() {
    if (!this.reference) return;
    const { record, settings, previous } = this.reference;
    this.reference = null;
    this.library.restore(record);
    this.library.previous = previous;
    Object.assign(this.settings, settings);
    this.name.value = this.library.source;
    this.arena.settings.prediction = this.settings.prediction;
    this.note('Reference ended · Restored your targeting preset.');
    this.sync();
  }
  record() {
    return this.reference?.record || this.library.record();
  }
  persist() {
    this.reference = null;
    this.arena.options?.save();
  }
  setPrediction(value) {
    if (value === this.settings.prediction) return;
    this.library.remember();
    this.settings.prediction = value;
    this.library.edited();
    this.syncField(this.fieldMap.get('tg-prediction'));
    this.indicators();
    this.persist();
  }
  sample() {
    if (!this.metrics.hidden && !this.root.closest('.labPage').hidden) {
      const value = this.arena.targeting.diagnostics();
      if (this.metrics.textContent !== value) this.metrics.textContent = value;
    }
  }
  jump(key) {
    if (!key) return;
    const section = this.$('[data-tg-group="' + key + '"]');
    if (!section) return;
    section.open = true;
    section.scrollIntoView({ block: 'start' });
    section.querySelector('summary').focus({ preventScroll: true });
  }
  note(text) {
    this.status.textContent = text;
    this.$('[data-tg-feedback]').textContent = text;
  }
  edit(el) {
    const { source, key, spec } = this.lookup(el);
    const value =
      el.type === 'checkbox'
        ? el.checked
        : spec.color
          ? el.value.toUpperCase()
          : spec.min !== undefined
            ? el.valueAsNumber
            : el.value;
    if (!validField(spec, value)) {
      el.setAttribute('aria-invalid', 'true');
      return;
    }
    el.removeAttribute('aria-invalid');
    const keys = [key];
    if (source === 'tg') {
      if (this.editing !== el) {
        this.library.remember();
        this.editing = el;
      }
      this.settings[key] = value;
      if (key === 'prediction') this.arena.settings.prediction = value;
      if (key === 'lime' && this.player.contains(el)) {
        this.settings.green = this.settings.dotsColor = value;
        keys.push('green', 'dotsColor');
      }
      if (key === 'profile') {
        this.settings.forceProfile = value !== 'Auto';
        keys.push('forceProfile');
      }
      if (key.startsWith('debug') && value) {
        this.settings.layers = true;
        keys.push('layers');
      }
      if (['dotCount', 'dotSpacing', 'minDots', 'maxDots'].includes(key)) {
        this.settings.autoDots = key !== 'dotCount';
        keys.push('autoDots');
      }
      const paired = adjustLimits(this.settings, key);
      if (paired) keys.push(paired);
      if (persistent.has(key)) this.library.edited();
      this.indicators();
    } else if (!this.solo) return;
    else if (source === 'tgRule') this.arena.solo.setTargeting({ [key]: value });
    else this.options[key] = value;
    for (const k of keys) this.syncField(this.fieldMap.get(fieldId(source, k)), el);
  }
  applyPreset(id) {
    if (!this.library.load(id)) return;
    this.name.value = this.library.name;
    this.note((this.library.name || title(id)) + ' · Loaded');
    this.commit();
  }
  palette(name) {
    this.library.remember();
    Object.assign(this.settings, palettes['Electric lime'], palettes[name]);
    this.commit(true);
  }
  commit(custom = false) {
    if (custom) this.library.edited();
    this.arena.settings.prediction = this.settings.prediction;
    this.sync();
    this.persist();
  }
  resetSection(id) {
    if (id === 'scenarios') {
      if (this.solo) Object.assign(this.options, scenarioDefaults);
      return this.sync();
    }
    const keys = playerGroups[id] || Object.keys(sections[id]);
    this.library.remember();
    for (const k of keys) this.settings[k] = targetingDefaults[k];
    if (id === 'General') for (const key of ['green', 'dotsColor']) this.settings[key] = targetingDefaults[key];
    if (id === 'Accessibility') Object.assign(this.settings, palettes['Electric lime']);
    if (id === 'diagnostics') return this.sync();
    this.commit(true);
  }
  click(data) {
    const a = this.arena;
    if (data.tgAction) return this.action(data.tgAction);
    if (data.tgJump) return this.jump(data.tgJump);
    if (data.tgSound) return a.targeting.previewSound(data.tgSound);
    if (data.tgPreview && this.solo) return a.targeting.preview(data.tgPreview);
    if (data.scenario && this.solo) {
      a.targeting.scenario(data.scenario);
      this.sync();
      return;
    }
    if (data.tgRulesReset && this.solo) {
      const group = Object.entries(rules).filter(([, s]) => s.group.toLowerCase() === data.tgRulesReset);
      a.solo.setTargeting(defaults(Object.fromEntries(group)));
      return this.sync();
    }
    if (data.tgReset) return this.resetSection(data.tgReset);
    if (data.tgDefault) {
      const source = data.source === 'tg-rule' ? 'tgRule' : data.source === 'scenario-field' ? 'scenarioField' : 'tg';
      const key = data.tgDefault;
      const value = sources[source][key].default;
      if (source === 'tg') {
        this.library.remember();
        this.settings[key] = value;
        adjustLimits(this.settings, key);
        if (!persistent.has(key)) return this.sync();
        return this.commit(true);
      }
      if (!this.solo) return;
      if (source === 'tgRule') a.solo.setTargeting({ [key]: value });
      else this.options[key] = value;
      this.sync();
    }
  }
  action(key) {
    const lib = this.library;
    if (key === 'approved') return this.applyPreset('Standard');
    if (key === 'collapse') {
      for (const d of this.root.querySelectorAll('details')) d.open = false;
      return;
    }
    if (key === 'reset') {
      if (this.solo) {
        this.arena.solo.setTargeting(ruleDefaults);
        Object.assign(this.options, scenarioDefaults);
        this.arena.targeting.preview('clear');
      }
      return this.applyPreset('Standard');
    }
    if (key === 'compare') {
      lib.compare();
      this.name.value = lib.source;
      return this.commit();
    }
    if (key === 'import') {
      const parsed = importPreset(this.json.value);
      if (!parsed) return this.note('Import rejected. Check the targeting schema, ranges and colors.');
      lib.remember();
      lib.source = this.name.value = '';
      Object.assign(this.settings, targetingDefaults, parsed);
      this.note('Imported · Custom');
      return this.commit(true);
    }
    if (key === 'export' || key === 'copy') {
      const text = (this.json.value = exportPreset(this.settings));
      if (key === 'export') return this.arena.game.testingPanel._downloadText(text, 'crucible-targeting.json');
      const fallback = () => {
        this.json.select();
        this.note('Copy the selected JSON with Ctrl/Cmd+C.');
      };
      if (!navigator.clipboard?.writeText) return fallback();
      navigator.clipboard.writeText(text).then(() => this.note('Copied targeting configuration.'), fallback);
      return;
    }
    if (key === 'delete') {
      if (!lib.delete()) return;
      this.note('Removed preset. Current values retained.');
    } else if (['save', 'duplicate', 'rename'].includes(key)) {
      let name = this.name.value.trim();
      if (key === 'duplicate' && (!name || lib.custom.has(name))) {
        const base = (name || title(lib.active)).slice(0, 30);
        let n = 1;
        do name = base + ' copy ' + n++;
        while (lib.custom.has(name));
      }
      const error = lib.save(name, key);
      if (error) return this.note(error);
      this.note(name + ' · Saved');
    } else return;
    this.menu();
    this.commit();
  }
}
