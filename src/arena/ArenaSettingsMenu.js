import { playerPage } from './targeting/TargetingPanels.js';
import { hasUltraUltimateAccess } from '../config/abilities.js';
import {
  bindings,
  pad,
  validateBindings,
  validateButtons,
  adjustControl,
  buttonLabel,
  keyLabel,
} from './ArenaInput.js';
import { localDefaults, localSchema, qualityPreset, validLocal } from './Settings.js';
import './arena-settings.css';

const storage = 'riftpirates-crucible-settings-v1';
const sections = ['Audio', 'Graphics', 'Controls', 'Camera & HUD', 'Targeting'];
// Keep existing page IDs stable for bindings and put combat next to controls.
const pageOrder = [0, 1, 2, 4, 3];
const groups = { Visuals: 1, Controls: 2, Camera: 3, HUD: 3 };
const levels = { masterVolume: 'Master volume', musicVolume: 'Music volume', sfxVolume: 'Effects volume' };
const audioKeys = [...Object.keys(levels), 'music', 'sfx'];
const labels = {
  fire: 'Primary fire',
  alt: 'Secondary fire',
  lock: 'Select target · hold to release',
  cycle: 'Cycle target',
  rear: 'Rear view',
  navigate: 'Panel navigation',
};
const keysFor = (index) =>
  Object.keys(localSchema).filter((k) => (k === 'mute' ? 0 : groups[localSchema[k].group]) === index);

function row(key, spec) {
  const label = spec.label;
  const field = spec.options
    ? `<select data-pref="${key}">${spec.options.map((item) => `<option>${item}</option>`).join('')}</select>`
    : typeof spec.default === 'boolean'
      ? `<input data-pref="${key}" type="checkbox" role="switch">`
      : `<input data-pref="${key}" type="range" min="${spec.min}" max="${spec.max}" step="${spec.step}"><output></output>`;
  return `<label><span>${label}</span>${field}</label>`;
}

function mapping(list, type, title) {
  return `<details><summary>${title}</summary>${Object.keys(list)
    .map((key) => {
      const label = labels[key] || key.replace(/[A-Z]/g, (c) => ' ' + c.toLowerCase());
      return `<div><span>${label}</span><button aria-label="Remap ${label}" data-${type}="${key}"></button></div>`;
    })
    .join('')}</details>`;
}

function content(index) {
  if (index === 4) return playerPage();
  if (!index)
    return (
      Object.entries(levels)
        .map(([key, label]) => {
          const channel = key.replace('Volume', '');
          const toggle = channel === 'master' ? 'mute' : channel;
          const title = { mute: 'Mute all', music: 'Music', sfx: 'Sound effects' }[toggle];
          return `<div class="crChannel">${row(toggle, { label: title, default: true })}${row(key, { label, min: 0, max: 100, step: 1 })}</div>`;
        })
        .join('') + '<button data-test-sound>Test sound</button>'
    );
  const rows = keysFor(index)
    .map((key) => row(key, localSchema[key]))
    .join('');
  return index === 2
    ? rows +
        `<p>F2 → Powers · 1 Black Armor${hasUltraUltimateAccess() ? ' · 2 Ultra-Ultimate' : ''}</p>` +
        mapping(bindings, 'key', 'Keyboard & mouse bindings') +
        mapping(pad, 'button', 'Controller bindings')
    : rows;
}

export class ArenaSettingsMenu {
  constructor(arena) {
    this.arena = arena;
    this.index = 0;
    const d = (this.dialog = document.createElement('dialog'));
    d.className = 'crSettings';
    d.setAttribute('aria-labelledby', 'crSettingsTitle');
    d.innerHTML = `<header><div><small>THE CRUCIBLE</small><h2 id="crSettingsTitle">Settings</h2></div>
      <span data-state></span><button data-close aria-label="Close settings">×</button></header>
      <nav aria-label="Settings categories">${pageOrder.map((i) => `<button data-page="${i}">${sections[i]}</button>`).join('')}</nav>
      ${sections.map((title, i) => `<section aria-label="${title}" hidden>${content(i)}</section>`).join('')}
      <footer><button data-reset>Reset category</button><span role="status">Saved on this device for The Crucible</span>
      <button data-close class="crDone">Done</button></footer>`;
    document.body.append(d);
    this.fields = d.querySelectorAll('[data-pref]');
    this.tabs = sections.map((_, i) => d.querySelector('[data-page="' + i + '"]'));
    this.targetTools = arena.panel.targetTools;
    this.targetTools.attach(d.querySelector('.tgPlayer'));
    d.addEventListener('cancel', (e) => {
      e.preventDefault();
      this.close();
    });
    d.addEventListener('keydown', (e) => e.stopPropagation());
    d.addEventListener('input', (e) => this.edit(e.target));
    d.addEventListener('click', (e) => this.click(e.target.closest('button')));
    d.addEventListener('contextmenu', (e) => e.preventDefault());
    d.addEventListener('mousedown', (e) => {
      if (!arena.input.rebind || e.target.closest('button')) return;
      e.preventDefault();
      arena.input.bind('Mouse' + e.button);
    });
    this.restore();
  }

  get open() {
    return this.dialog.open;
  }

  restore() {
    const a = this.arena,
      save = a.game.save.data;
    this.defaults = Object.fromEntries(audioKeys.map((key) => [key, key in levels ? save[key] : !!save[key]]));
    let record;
    try {
      record = JSON.parse(localStorage.getItem(storage));
    } catch {
      /* Session defaults */
    }
    this.preferences = validLocal(record?.preferences);
    delete this.preferences.ai;
    delete this.preferences.hitboxes;
    this.mix = { ...this.defaults };
    for (const key of audioKeys) {
      const v = record?.mix?.[key];
      if (key in levels ? Number.isFinite(v) && v >= 0 && v <= 1 : typeof v === 'boolean') this.mix[key] = v;
    }
    this.keys = validateBindings(record?.keys);
    this.buttons = validateButtons(record?.buttons);
    if (this.keys) a.input.map = { ...this.keys };
    if (this.buttons) a.input.buttons = { ...this.buttons };
    const prediction = this.preferences.prediction;
    delete this.preferences.prediction;
    this.targetTools.restore(record?.targeting, prediction);
    a.configure(this.preferences);
    a.game.audio.setMixOverride(this.mix);
  }

  save() {
    const { preferences, keys, buttons } = this;
    // Leave untouched channels linked to the player's usual levels.
    const mix = Object.fromEntries(Object.entries(this.mix).filter(([k, v]) => v !== this.defaults[k]));
    try {
      localStorage.setItem(
        storage,
        JSON.stringify({ preferences, mix, keys, buttons, targeting: this.targetTools.record() }),
      );
    } catch {
      this.dialog.querySelector('[role=status]').textContent = 'Storage unavailable · Session only';
    }
  }

  saveBindings() {
    if (!this.open) return;
    this.keys = { ...this.arena.input.map };
    this.buttons = { ...this.arena.input.buttons };
    this.save();
  }

  show() {
    if (this.open) return;
    const a = this.arena;
    this.recapture = a.input.locked;
    this.resumeSolo = a.running && !a.paused && !a.net;
    a.input.release();
    a.input.rear = false;
    this.dialog.querySelector('[data-state]').textContent =
      a.net && a.running ? 'Online · Match continues' : a.running ? 'Solo paused' : 'Pilot preferences';
    this.dialog.showModal();
    this.targetTools.sync();
    if (this.resumeSolo) a.pause(true);
    a.syncMusic();
    this.select(this.index);
  }

  close(recapture = true) {
    if (!this.open) return;
    const a = this.arena;
    this.cancelBinding();
    this.dialog.close();
    a.input.reset();
    if (this.resumeSolo && !document.hidden) a.pause(false);
    a.syncMusic();
    a.panel.sync();
    if (recapture && this.recapture && a.running && !a.panelOpen) a.input.capture();
  }

  cancelBinding() {
    this.arena.input.padBind = this.arena.input.rebind = null;
  }

  select(index) {
    this.cancelBinding();
    this.index = index;
    this.tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', i === index));
    this.dialog.querySelectorAll('section').forEach((s, i) => {
      s.hidden = i !== index;
      s.scrollTop = 0;
    });
    this.tabs[index].focus({ preventScroll: true });
    this.sync();
  }

  edit(el) {
    const key = el.dataset.pref;
    if (!key) return;
    const a = this.arena;
    const value = el.type === 'checkbox' ? el.checked : el.type === 'range' ? el.valueAsNumber : el.value;
    if (audioKeys.includes(key)) {
      this.mix[key] = key in levels ? value / 100 : value;
      a.game.audio.setMixOverride(this.mix);
    } else {
      a.configure({ [key]: value });
      if (key !== 'prediction') this.preferences[key] = a.settings[key];
      if (key === 'quality' || key in qualityPreset('High')) {
        for (const field of ['quality', ...Object.keys(qualityPreset('High'))])
          this.preferences[field] = a.settings[field];
      }
    }
    this.sync();
    this.save();
  }

  reset() {
    if (this.index === 4) return this.targetTools.applyPreset('Standard');
    const a = this.arena;
    const patch = {};
    for (const key of keysFor(this.index)) {
      patch[key] = localDefaults[key];
      delete this.preferences[key];
    }
    a.configure(patch);
    if (!this.index) {
      this.mix = { ...this.defaults };
      a.game.audio.setMixOverride(this.mix);
    }
    if (this.index === 2) {
      this.keys = this.buttons = null;
      a.input.map = { ...bindings };
      a.input.buttons = { ...pad };
    }
    this.save();
  }

  click(b) {
    if (!b) return;
    const a = this.arena,
      data = b.dataset;
    this.cancelBinding();
    if ('close' in data) return this.close();
    if ('page' in data) return this.select(+data.page);
    if ('reset' in data) this.reset();
    if ('testSound' in data) a.game.audio.play('ui_select', 0.7, 1);
    if (data.key) a.input.rebind = data.key;
    if (data.button) {
      a.input.padBind = data.button;
      a.input.reset();
    }
    this.sync();
  }

  sync() {
    if (!this.open) return;
    const { input, settings } = this.arena;
    for (const el of this.fields) {
      const key = el.dataset.pref;
      const value = audioKeys.includes(key) ? this.mix[key] : settings[key];
      if (el.type === 'checkbox') el.checked = value;
      else if (el.type === 'range') {
        const volume = key in levels;
        el.value = volume ? Math.round(value * 100) : value;
        el.nextElementSibling.value = el.value + (volume ? '%' : '');
      } else el.value = value;
    }
    this.dialog.querySelector('[data-test-sound]').disabled =
      settings.mute || !this.mix.sfx || !this.mix.masterVolume || !this.mix.sfxVolume;
    for (const b of this.dialog.querySelectorAll('[data-key],[data-button]')) {
      const { key, button } = b.dataset;
      const pending = key ? input.rebind === key : input.padBind === button;
      const id = input.buttons[button];
      b.textContent = pending
        ? 'Press ' + (key ? 'key…' : 'button…')
        : key
          ? keyLabel(input.map[key])
          : buttonLabel(id);
      b.setAttribute('aria-pressed', pending);
    }
  }

  navigate(action) {
    if (action === 'alt' || action === 'menu') return this.close(false);
    if (action === 'rollLeft' || action === 'rollRight')
      return this.select(
        pageOrder[
          (pageOrder.indexOf(this.index) + (action === 'rollLeft' ? -1 : 1) + sections.length) % sections.length
        ],
      );
    const fields = [
      ...this.dialog.querySelectorAll('section:not([hidden]) :is(input,select,summary,button),footer button'),
    ].filter((el) => !el.disabled && el.getClientRects().length);
    const target = document.activeElement;
    const i = fields.indexOf(target);
    if (action === 'ascend' || action === 'descend') {
      const next = i < 0 ? 0 : (i + (action === 'ascend' ? -1 : 1) + fields.length) % fields.length;
      fields[next].focus();
      fields[next].scrollIntoView({ block: 'nearest' });
    } else if (this.dialog.contains(target)) adjustControl(target, action);
  }

  dispose() {
    this.dialog.remove();
    this.arena.game.audio.setMixOverride(null);
  }
}
