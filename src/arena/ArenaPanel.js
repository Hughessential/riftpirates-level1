import { WorkspaceWindows, header, icon } from '../ui/WorkspaceWindows.js';
import { PLAYER_SHIPS } from '../render/PlayerFleet.js';
import {
  schema,
  defaults,
  classes,
  builds,
  weapons,
  difficulties,
  personalities,
  validateConfig,
} from '../../shared/Config.js';
import { lockedKeys } from '../../shared/protocol.js';
import { hasUltraUltimateAccess, BLACK_ARMOR_DEFAULTS } from '../config/abilities.js';
import { powerSettings, localSchema, localDefaults, validLocal } from './Settings.js';
import { bindings, pad, validateBindings, validateButtons, adjustControl } from './ArenaInput.js';
import { TargetingTools } from './targeting/TargetingTools.js';
import { developerPage } from './targeting/TargetingPanels.js';
import { serverURL } from './Network.js';

const all = { ...schema, ...localSchema };
const pins = ['Frame', 'Combat', 'Network', 'World'];
const groups = [
  'Launch',
  'Powers',
  'Targeting',
  'Match',
  'Arena',
  'Flight',
  'Combat',
  'Opponents',
  'Classes',
  'Custom',
  'Camera',
  'Visuals',
  'HUD',
  'Controls',
  'Diagnostics',
  'Workspace',
];
const storage = 'riftpirates-crucible-presets-v1';
const options = (list) =>
  list
    .map((item) =>
      typeof item === 'string' ? `<option>${item}</option>` : `<option value="${item.id}">${item.name}</option>`,
    )
    .join('');
const button = (act, text, style = '') => `<button data-cr="${act}" class="${style}">${text}</button>`;
const pairs = (obj, fn) =>
  Object.entries(obj)
    .map(([k, v]) => fn(k, v))
    .join('');
const choice = (key, name, list, attr = 'profile') =>
  `<label>${name}<select data-${attr}="${key}">${options(list)}</select></label>`;
const controls = (bot = false) => {
  const id = bot ? 'bot' : 'profile';
  return `<div class="crFields">
    <label>${bot ? 'Callsign' : 'Pilot name'}<input maxlength="20" data-${id}="name" autocomplete="off"></label>
    ${choice('ship', 'Hull', PLAYER_SHIPS, id)}${choice('classId', 'Class', classes, id)}${choice('build', 'Build', builds, id)}
    ${choice('primary', 'Primary', weapons, id)}${choice('secondary', 'Secondary', weapons, id)}
    ${
      bot
        ? choice('difficulty', 'Difficulty', ['Inherit', ...difficulties], id) +
          choice('personality', 'Style', ['Inherit', ...personalities], id) +
          choice('team', 'Team', ['1', '2'], id)
        : ''
    }</div>`;
};
function row(k, s) {
  const attr = `data-config="${k}" aria-label="${s.label}"`;
  if (s.color)
    return `<div class="labLine crLine"><span>${s.label}</span><input type="color" ${attr}></div>`;
  const spec = ` min="${s.min}" max="${s.max}" step="${s.step}"`;
  const field = s.options
    ? `<select ${attr}>${options(s.options)}</select>`
    : typeof s.default === 'boolean' || s.unit === 'on'
      ? `<input type="checkbox" ${attr}>`
      : `<input type="range" ${attr} ${spec}><input type="number" ${attr} ${spec}>`;
  return `<div class="labLine crLine"><span>${s.label}</span>${field}</div>`;
}
const transport = `${button('pause', 'Ⅱ')}${button('step', '+1')}
  <select data-clock aria-label="Simulation speed">${[0.1, 0.25, 0.5, 1, 1.5, 2, 3, 5].map((n) => `<option value="${n}">${n}×</option>`).join('')}</select>`;
const launch = `<div class="crBrief"><small>TESTING GROUNDS　/　07</small><h3>THE CRUCIBLE</h3><span>OPEN SPACE COMBAT ARENA</span></div>
  <div class="crLine labLine">${choice('mode', 'Match type ', schema.mode.options, 'config')}
  <label> Bots <input data-count type="number" min="0" max="23" value="1"></label></div>
  ${controls()}
  <p class="labHint" data-summary></p>
  <div class="labActionGrid">${button('launch', 'Launch solo', 'labPrimary')}${button('lan', 'Local / LAN duel')}</div>
  <div data-lan hidden>
    <div class="crFields"><label>Server<input data-url aria-label="WebSocket server" autocomplete="off"></label>
    <label>Room code<input data-room placeholder="Join code" maxlength="8"></label></div>
    <label class="labLine" data-lan-seats>Reserve slots for bots<input data-lan-count type="number" min="0" max="6" value="0"></label>
    <div class="labActionGrid">${button('host', 'Host private room', 'labPrimary')}${button('join', 'Join room')}</div>
    <p class="labHint">Host Duel, Free-for-all or Team Deathmatch. Start npm run arena:server for local play. On a trusted LAN use npm run arena:lan. Hosting a duel reserves both seats for humans.</p>
  </div>
  <div data-lobby hidden><pre></pre>
    <div class="labActionGrid">${button('ready', 'Ready', 'labPrimary')}${button('restart', 'Rematch')}${button('leave', 'Leave room', 'labDanger')}</div>
  </div>
  <div class="labActionGrid">${button('rules', 'Match settings')}${button('pilots', 'Configure bots')}</div>`;
const extras = {
  Visuals: `<details class="crPowerTuning"><summary>Idle hover &amp; reverse thrusters</summary>
    ${pairs(localSchema, (k, s) => (s.group === 'Propulsion' ? row(k, s) : ''))}
    ${button('reset-Propulsion', 'Reset ship effects')}</details>`,
  Match: `<div class="labActionGrid">${button('restart', 'Restart match')}${button('repair', 'Repair ship')}${button('recover', 'Recover ship')}${button('clear', 'Clear shots & FX')}</div><pre data-scores></pre>`,
  Arena: `<h3>Jump to a landmark</h3><p class="labHint">Solo flight only. Use the full active radius to explore outer regions.</p><div class="labActionGrid" data-jumps></div>`,
  Opponents: `<h3>Individual pilot</h3><p class="labHint">Add during a solo test, or select a bot to edit it.</p>
    <select aria-label="Bot roster" data-roster></select>${controls(true)}
    <div class="labActionGrid">${button('add', 'Add bot', 'labPrimary')}${button('remove', 'Remove selected')}${button('resetBots', 'Reset AI')}</div><pre data-ai></pre>`,
  Custom:
    '<p class="labHint">These automatic, stackable modifiers apply to ships with the Custom build. The campaign inventory is separate.</p>',
  Diagnostics:
    '<pre data-diag></pre><h3>Pin to flight HUD</h3><div class="labActionGrid">' +
    pins.map((k) => button('pin-' + k, k)).join('') +
    '</div><div class="labActionGrid">' +
    button('capture', 'Capture PNG') +
    button('metrics', 'Reset sample') +
    '</div>',
  Controls: `<p class="labHint">Left stick click switches between flight and panel navigation. Use D-pad to move and adjust, A to select, B to return. LB / RB roll · LT boost · RT fire · A brake · B secondary · X select (hold to release) · Y cycle · D-pad up / down thrust, left / right dodge · View rear · Start menu</p>
    <details><summary>Controller buttons</summary>
    ${pairs(pad, (k) => `<label class="labLine">${k}${button('pad-' + k, '')}</label>`)}</details>
    ${pairs(bindings, (k) => `<label class="labLine">${k.replace(/[A-Z]/g, (c) => ' ' + c)}${button('bind-' + k, '')}</label>`)}${button('defaultKeys', 'Reset bindings')}`,
  Workspace: `<div class="labActionGrid">${button('layout', 'Reset layout')}${button('pass', 'Click through')}${button('clean', 'Clean view · ⇧H')}${button('defaults', 'Restore all defaults', 'labDanger')}</div>
    ${['reserved', 'snap', 'fade'].map((k) => `<label class="labLine">${k === 'reserved' ? 'Reserve dock space' : k}<input type="checkbox" data-pref="${k}"></label>`).join('')}
    <label class="labLine">Window scale<input data-pref="scale" type="range" min=".8" max="1.4" step=".05"></label>
    <h3>Experimental presets</h3><div class="crFields"><input data-name maxlength="40" aria-label="Name" placeholder="Preset name"><select data-saved aria-label="Saved presets"></select></div>
    <div class="labActionGrid">${button('save', 'Save')}${button('load', 'Load')}${button('export', 'Export JSON')}${button('import', 'Import JSON')}</div>
    <textarea aria-label="Preset JSON" data-json spellcheck="false" maxlength="32768"></textarea>`,
};
function powerPage() {
  const tuning = (category, title) =>
    `<details class="crPowerTuning"><summary>${title}</summary>${powerSettings
      .filter((s) => s.category === category)
      .map((s) => row(s.key, s))
      .join('')}</details>`;
  const ultra = hasUltraUltimateAccess();
  return `<div class="labSectionHead"><h3>Powers</h3>${button('reset-Powers', 'Reset tuning')}</div>
    <p class="labHint" data-power-note></p>
    <div class="crPower crGod">${row('godMode', schema.godMode)}
      <p>Block damage to your shields and hull until switched off.</p>
    </div>
    <div class="crPower crArmor">
      <div><kbd>1</kbd><strong>Black Armor</strong><output data-armor-state></output></div>
      <p data-armor-info></p>
      <div class="labActionGrid">${button('armor', 'Activate', 'labPrimary')}${button('armorReady', 'Reset cooldown')}</div>
    </div>
    ${
      ultra
        ? `<div class="crPower crUltra">
      <div><kbd>2</kbd><strong>Ultra-Ultimate</strong><output data-ultra-state></output></div>
      <p>Black Armor + God Haki. Dodge to teleport. Press 2 again to end the transformation.</p>
      <p data-ultra-info></p>
      <div class="labActionGrid">${button('ultra', 'Activate', 'labPrimary')}${button('ultraReady', 'Reset cooldown')}</div>
    </div>`
        : ''
    }
    <div data-power-tuning>
      ${tuning('ability', 'Black Armor · Timing, finish & sound')}
      ${
        ultra
          ? tuning('ultraGameplay', 'Ultra · Combat & field radius') +
            tuning('ultraAura', 'Ultra · Aura & ribbons') +
            tuning('ultraLightning', 'Ultra · Black lightning') +
            tuning('ultraPresentation', 'Ultra · Armor, effects & sound')
          : ''
      }
    </div>`;
}

function page(group) {
  if (group === 'Powers') return powerPage();
  if (group === 'Targeting')
    return developerPage(
      `${row('godMode', { ...schema.godMode, label: 'Player invulnerability' })}<div class="tgGrid">${transport}</div>`,
    );
  if (group === 'Launch') return launch;
  const fields = pairs(all, (k, s) => (s.group === group ? row(k, s) : ''));
  return `<div class="labSectionHead"><h3>${group === 'Custom' ? 'Custom build' : group}</h3>${fields ? button('reset-' + group, 'Reset category') : ''}</div>${fields}${extras[group] || ''}`;
}

export class ArenaPanel {
  constructor(arena) {
    this.testing = arena;
    this.undo = [];
    this.redo = [];
    this.root = document.createElement('div');
    this.root.className = 'crDesktop';
    this.root.innerHTML = `<dialog class="labConsole" data-panel="main" aria-label="Crucible workspace">
      ${header('Crucible', true).replaceAll('id="lab', 'id="cr')}
      <div class="labTransport">${transport}${button('inspect', 'Inspect')}<output data-clocktext></output>${button('restart', '↻')}</div>
      <div class="labWorkspace">
      <nav class="labNav">${groups.map((name) => `<button class="labTab" id="labTab-cr${name}" data-tab="cr${name}"><strong>${name}</strong></button>`).join('')}</nav>
      <div class="labSelector"><select data-section aria-label="Crucible sections"></select>
      ${button('detach', icon('detach'))}${button('diagnostics', 'Metrics')}${button('controls', 'Keys')}${button('setup', icon('dock'))}</div>
      <div class="labPages">${groups.map((name) => `<section class="labPage" id="labPage-cr${name}" hidden>${page(name)}</section>`).join('')}</div></div>
      <footer class="labFooter">${button('undo', '↶')}${button('redo', '↷')}<p role="status"></p>${button('settings', 'Settings', 'crSettingsButton')}${button('exit', 'Exit arena', 'labDanger')}${button('hidePanel', 'Hide')}</footer></dialog>
      <div class="crQuick"><button data-cr="settings" class="labBadge"><strong>SETTINGS</strong><kbd>F1</kbd></button>
      <button data-cr="panel" class="labBadge"><strong>CRUCIBLE</strong><kbd>F2</kbd></button></div>
      <button class="crRecover" data-cr="pass">Enable clicks</button><div class="crPins"></div>`;
    this.$ = (selector) => this.root.querySelector(selector);
    this.dialog = this.$('dialog');
    this.targetTools = new TargetingTools(this);
    this.$('.labMode').insertAdjacentHTML(
      'afterend',
      `<div class="labStrip">${transport}${button('repair', '✚')}${button('restart', '↻')}</div>`,
    );
    this.badge = this.$('.crQuick');
    document.body.append(this.root);
    this.tools = this;
    arena.windows = this.windows = new WorkspaceWindows(this, pins, {
      storageKey: 'riftpirates-crucible-layout-v1',
      home: 'crLaunch',
    });
    this.$('[data-url]').value = serverURL();
    this.$('[data-jumps]').innerHTML =
      arena.sim.world.landmarks.map((m, i) => button('jump-' + i, m.name)).join('') +
      button('jump-7', 'Anchor interior');
    this.bot = {
      name: 'Raider',
      ship: 'void-corsair',
      classId: 'Cruiser',
      primary: 'Ballistic',
      secondary: 'Missile',
      team: 2,
      build: 'Stock',
      difficulty: 'Inherit',
      personality: 'Inherit',
    };
    this.roster();
    this.presets();
    this.bind();
    const state = structuredClone(this.windows.state);
    delete state.windows.crLaunch;
    state.tab = 'crLaunch';
    state.windows.main.mini = false;
    this.windows.apply(state);
    this.status('Isolated · No progress saved');
  }
  setPanelOpen(open) {
    this.testing.setPanelOpen(open);
  }
  refreshLayout() {
    this.tabs();
  }
  close() {
    if (!this.testing.running) return this.select('Launch');
    this.testing.resume();
  }
  status(text) {
    this.$('[role=status]').textContent = text;
  }
  tabs() {
    const list = [...this.dialog.querySelectorAll('[data-tab]:not([hidden])')];
    const el = this.$('[data-section]');
    el.replaceChildren(...list.map((n) => new Option(n.textContent, n.dataset.tab)));
    el.value = this.activeTab;
    this.$('[data-cr=detach]').disabled = list.length < 2;
  }
  select(group) {
    const id = 'cr' + group;
    if (this.windows.nodes.has(id)) this.windows.reattach(id);
    this.selectTab(id);
  }
  revealLobby() {
    this.$('[data-lobby] .labActionGrid').scrollIntoView({ block: 'nearest' });
  }
  selectTab(id) {
    this.activeTab = this.windows.state.tab = id;
    for (const n of this.dialog.querySelectorAll('[data-tab]')) {
      n.setAttribute('aria-selected', n.dataset.tab === id);
      if (n.dataset.tab === id) n.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    for (const n of this.dialog.querySelectorAll('.labPage')) n.hidden = n.id !== 'labPage-' + id;
    this.dialog.querySelector('.labPages').scrollTop = 0;
    if (id === 'crLaunch' && this.testing.net) this.revealLobby();
    this.tabs();
    this.windows.saveSoon();
  }
  navigate(action) {
    const a = this.testing;
    if (action === 'cycle') return a.options.show();
    const menu = this.$('[data-section]');
    const controls = [
      menu,
      ...this.root.querySelectorAll('.labPage:not([hidden]) :is(button,select,input,summary),.labFooter button'),
    ].filter((el) => el.getClientRects().length && !el.matches(':disabled'));
    if (!controls.length) return;
    let at = controls.indexOf(document.activeElement);
    const next = (list, i) => list[(i + list.length) % list.length];
    if (action === 'rollLeft' || action === 'rollRight') {
      const item = next(menu.options, menu.selectedIndex + (action === 'rollLeft' ? -1 : 1));
      this.selectTab(item.value);
      menu.focus();
    } else if (action === 'alt' || action === 'navigate' || action === 'menu') {
      a.input.navigation = false;
      this.close();
    } else if (at < 0 || action === 'ascend' || action === 'descend') {
      const target = at < 0 ? menu : next(controls, at + (action === 'ascend' ? -1 : 1));
      target.focus();
      target.scrollIntoView({ block: 'nearest' });
    } else adjustControl(controls[at], action);
  }
  bind() {
    const a = this.testing,
      root = this.root;
    root.addEventListener('mousedown', (e) => {
      if (e.target.closest('button')) {
        e.preventDefault();
        document.activeElement.blur();
      }
      if (a.input.rebind && !e.target.closest('[data-cr^=bind-]')) a.input.bind('Mouse' + e.button);
    });
    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b?.dataset.tab) this.selectTab(b.dataset.tab);
      if (b?.dataset.cr) this.action(b.dataset.cr);
    });
    root.addEventListener('pointerdown', (e) => {
      if (e.target.type === 'range') this.sliding = false;
    });
    window.addEventListener(
      'pointerup',
      () => {
        this.sliding = null;
      },
      { signal: a.abort.signal },
    );
    root.addEventListener('input', (e) => {
      const el = e.target,
        k = el.dataset.config;
      if (k && el.value !== '') {
        const val =
          el.type === 'checkbox'
            ? all[k].unit === 'on'
              ? Number(el.checked)
              : el.checked
            : el.matches('select') || el.type === 'color'
              ? el.value
              : +el.value;
        if (k === 'mode')
          this.$('[data-count]').value =
            { Duel: 1, Training: 3, 'Free Flight': 0, Stress: 15 }[val] ?? Math.min(7, a.config.maxPlayers - 1);
        this.edit({ [k]: val }, el);
      }
    });
    root.addEventListener('change', (e) => {
      const el = e.target,
        d = el.dataset;
      if (d.section !== undefined) this.selectTab(el.value);
      if (d.clock !== undefined && !a.net) a.speed = +el.value;
      if (d.roster !== undefined) this.syncBot();
      if (d.profile) {
        a.player[d.profile] = el.value.trim() || 'Pilot';
        if (!a.net) a.sim.updatePlayer(a.id, a.player);
        if (d.profile === 'ship') a.powers.configure();
      }
      if (d.bot) {
        const patch = { [d.bot]: d.bot === 'team' ? +el.value : el.value };
        const selected = this.$('[data-roster]').value;
        if (selected) a.sim.updatePlayer(selected, patch);
        else Object.assign(this.bot, patch);
      }
      if (el.matches('select') && !a.input.navigation) el.blur();
      this.sync();
    });
  }
  edit(patch, active = null, record = true) {
    const a = this.testing;
    if (record && !this.sliding && !a.net) {
      this.undo.push({ ...a.config, ...a.settings });
      if (this.undo.length > 100) this.undo.shift();
      this.redo.length = 0;
      if (active?.type === 'range') this.sliding = true;
    }
    a.configure(patch);
    this.sync(active);
  }
  travel(redo) {
    if (this.testing.net) return;
    const from = redo ? this.redo : this.undo;
    if (!from.length) return;
    (redo ? this.undo : this.redo).push({ ...this.testing.config, ...this.testing.settings });
    this.edit(from.pop(), null, false);
  }
  roster() {
    const list = this.$('[data-roster]'),
      prev = list.value;
    const bots = this.testing.sim.ships.filter((s) => s.bot);
    list.replaceChildren(new Option('New bot', ''), ...bots.map((s) => new Option(s.name, s.id)));
    if (bots.some((s) => s.id === prev)) list.value = prev;
    this.syncBot();
  }
  syncBot() {
    const ship = this.testing.sim.find(this.$('[data-roster]').value) || this.bot;
    for (const el of this.root.querySelectorAll('[data-bot]')) {
      el.value = ship[el.dataset.bot] || 'Inherit';
      el.disabled = !!this.testing.net;
    }
  }
  presets() {
    try {
      this.saved = new Map(JSON.parse(localStorage.getItem(storage) || '[]'));
    } catch {
      this.saved = new Map();
    }
    this.$('[data-saved]').replaceChildren(...[...this.saved.keys()].map((k) => new Option(k, k)));
  }
  transfer(act) {
    const a = this.testing;
    const record = {
      kind: 'crucible',
      version: 1,
      settings: { ...a.config, ...a.settings },
      bindings: a.input.map,
      buttons: a.input.buttons,
      loadout: a.player,
    };
    const text = this.$('[data-json]');
    try {
      if (act === 'export') {
        text.value = JSON.stringify(record, null, 2);
        a.game.testingPanel._downloadText(text.value, 'crucible.json');
        return;
      }
      if (act === 'save') {
        const name = this.$('[data-name]').value.trim();
        if (!name || (!this.saved.has(name) && this.saved.size >= 32)) throw Error();
        this.saved.set(name, record);
        localStorage.setItem(storage, JSON.stringify([...this.saved]));
        this.presets();
        this.$('[data-saved]').value = name;
      } else {
        const v = act === 'load' ? this.saved.get(this.$('[data-saved]').value) : JSON.parse(text.value);
        if (v.kind !== 'crucible' || v.version !== 1 || !v.settings) throw Error();
        const patch = { ...validateConfig(v.settings), ...validLocal(v.settings) };
        const map = validateBindings(v.bindings);
        if (!map || Object.keys(patch).length !== Object.keys(v.settings).length) throw Error();
        const loadout = {};
        for (const el of this.root.querySelectorAll('[data-profile]')) {
          const key = el.dataset.profile,
            val = v.loadout?.[key];
          if (
            typeof val !== 'string' ||
            val.length > 20 ||
            (el.options && ![...el.options].some((o) => o.value === val))
          )
            throw Error();
          loadout[key] = val;
        }
        const buttons = validateButtons(v.buttons);
        if (!buttons) throw Error();
        a.input.buttons = buttons;
        a.input.map = map;
        Object.assign(a.player, loadout);
        a.sim.updatePlayer(a.id, a.player);
        this.edit(patch);
      }
      this.status(act === 'save' ? 'Preset saved' : 'Preset loaded');
    } catch {
      this.status('Check preset, name or storage');
    }
  }
  action(key) {
    const a = this.testing,
      w = this.windows,
      sim = a.sim,
      el = (k) => this.$('[data-' + k + ']');
    const roster = el('roster');
    const count = Math.min(23, Math.max(0, Math.floor(+el('count').value)));
    const commands = {
      armor: () => a.powers.request('armor'),
      ultra: () => a.powers.request('ultra'),
      armorReady: () => {
        if (!a.net) a.me.armorCooldown = 0;
      },
      ultraReady: () => {
        if (!a.net && a.powers.authorized) a.me.ultraCooldown = 0;
      },
      settings: () => a.options.show(),
      panel: () => {
        if (a.panelOpen && !w.hidden && !a.clean) this.close();
        else a.open();
      },
      hidePanel: () => this.close(),
      launch: () => a.start(count, this.bot),
      lan: () => {
        el('lan').hidden = !el('lan').hidden;
        el('lan').scrollIntoView({ block: 'nearest' });
      },
      ready: () => a.net?.ready(!a.net.players.find((p) => p.id === a.net.id)?.ready),
      leave: () => a.leave(),
      exit: () => a.dispose(),
      restart: () => a.restart(),
      pause: () => a.pause(!a.paused),
      step: () => a.step(),
      normal: () => {
        a.speed = 1;
        this.sync();
      },
      inspect: () => {
        a.inspect = !a.inspect;
        a.input.reset();
        this.sync();
      },
      hitboxes: () => this.edit({ hitboxes: !a.settings.hitboxes }),
      mouse: () => {
        if (a.input.locked) {
          a.input.drag = true;
          a.input.releasePointer();
        } else {
          this.close();
          a.input.capture();
        }
      },
      hide: () => {
        w.hidden = !w.hidden;
        w.sync();
      },
      clean: () => {
        a.clean = !a.clean;
        w.sync();
      },
      pass: () => {
        w.clickThrough = !w.clickThrough;
        w.sync();
      },
      layout: () => {
        w.hidden = false;
        w.load('Default');
        a.open();
      },
      defaults: () => {
        this.edit({ ...defaults, ...localDefaults });
        this.targetTools.action('reset');
        a.input.map = { ...bindings };
        a.input.buttons = { ...pad };
        a.speed = 1;
        this.sync();
      },
      mini: () => {
        a.open();
        w.command(this.dialog, 'collapse');
      },
      detach: () => w.detach(this.activeTab),
      repair: () => sim.repair(a.id),
      recover: () => sim.recover(a.id),
      clear: () => {
        sim.projectiles.length = 0;
        a.effects.reset();
      },
      resetBots: () => sim.resetBots(),
      add: () => {
        const s = sim.addBot(this.bot);
        this.roster();
        if (s) {
          roster.value = s.id;
          this.syncBot();
        }
      },
      remove: () => {
        if (roster.value) sim.removeBot(roster.value);
        this.roster();
      },
      undo: () => this.travel(false),
      redo: () => this.travel(true),
      defaultKeys: () => {
        a.input.map = { ...bindings };
        a.input.buttons = { ...pad };
        this.sync();
      },
      metrics: () => (a.frames.length = 0),
      capture: () => {
        a.render(0);
        const link = document.createElement('a');
        link.href = a.game.renderer.domElement.toDataURL('image/png');
        link.download = 'crucible.png';
        link.click();
      },
    };
    const tab = {
      setup: 'Workspace',
      diagnostics: 'Diagnostics',
      controls: 'Controls',
      rules: 'Match',
      pilots: 'Opponents',
    };
    if (tab[key]) return this.select(tab[key]);
    if (key === 'host' || key === 'join')
      return a.connect(
        el('url').value,
        el('room').value,
        key === 'host',
        Math.min(6, Math.max(0, Math.floor(+el('lan-count').value))),
      );
    if (key.startsWith('jump-')) return a.jump(+key.slice(5));
    if (key.startsWith('pin-')) {
      const name = key.slice(4),
        current = w.state.pins;
      w.state.pins = current.includes(name) ? current.filter((k) => k !== name) : [...current, name];
      this.sync();
      w.saveSoon();
    }
    if (key.startsWith('pad-')) {
      a.input.padBind = key.slice(4);
      a.input.reset();
      this.$('[data-cr="' + key + '"]').textContent = 'Press button…';
    }
    if (key.startsWith('bind-')) {
      a.input.rebind = key.slice(5);
      this.$('[data-cr="' + key + '"]').textContent = 'Press key…';
    }
    if (key.startsWith('reset-'))
      this.edit(
        Object.fromEntries(
          Object.entries(all)
            .filter(([, s]) => s.group === key.slice(6))
            .map(([k, s]) => [k, s.default]),
        ),
      );
    if (['save', 'export', 'load', 'import'].includes(key)) this.transfer(key);
    commands[key]?.();
  }
  sync(active) {
    const a = this.testing,
      n = a.net,
      config = { ...a.config, ...a.settings };
    const each = (selector, fn) => this.root.querySelectorAll(selector).forEach(fn);
    const values = (selector, fn) =>
      each(selector, (el) => {
        if (el === active) return;
        const value = fn(el);
        if (el.type === 'checkbox') el.checked = !!value;
        else if (el.value !== String(value)) el.value = value;
      });
    values('[data-config]', (el) => config[el.dataset.config]);
    // The server can apply the host's loadout. Keep the pilot's original
    // solo choices intact while showing their effective class and weapons.
    const profile = n?.players.find((p) => p.id === n.id) || a.player;
    values('[data-profile]', (el) => profile[el.dataset.profile]);
    values('[data-clock]', () => a.speed);
    each('[data-config]', (el) => {
      const key = el.dataset.config;
      el.disabled = !!n && Object.hasOwn(schema, key) && (!n.canManage || lockedKeys.includes(key));
      el.closest('.crLine').classList.toggle('crEdited', config[key] !== all[key].default);
    });
    each('[data-clock],[data-count],[data-profile],[data-bot],[data-roster]', (el) => (el.disabled = !!n));
    each('[data-cr]', (el) => {
      const k = el.dataset.cr;
      if (k.startsWith('pin-')) el.setAttribute('aria-pressed', this.windows.state.pins.includes(k.slice(4)));
      if (k === 'pause') el.textContent = a.paused ? '▶' : 'Ⅱ';
      if (k === 'reset-Powers') el.disabled = !!n;
      if (k === 'step') el.disabled = !a.paused || !!n;
      if (k === 'inspect') el.setAttribute('aria-pressed', a.inspect);
      if (k.startsWith('pad-')) el.textContent = 'Button ' + a.input.buttons[k.slice(4)];
      if (k.startsWith('bind-')) el.textContent = a.input.map[k.slice(5)].replace('Key', '');
      if (k === 'undo' || k === 'redo') el.disabled = !!n || !this[k].length;
      if (k === 'restart') el.disabled = n ? !n.canManage : !a.running && !a.sim.winner;
      if (k === 'pause') el.disabled = !!n || !a.running;
      if (
        k.startsWith('jump-') ||
        ['add', 'remove', 'repair', 'recover', 'clear', 'resetBots', 'load', 'import', 'defaults'].includes(k)
      )
        el.disabled = !!n;
      if (['lan', 'launch', 'pilots'].includes(k)) el.hidden = !!n;
      if (k === 'launch') el.textContent = a.running ? 'New solo match' : 'Launch solo';
      if (k === 'hidePanel') el.textContent = a.menu ? 'Resume' : 'Hide';
    });
    this.targetTools.syncMode();
    this.root.dataset.mode = a.mode;
    each('.labMode', (el) => (el.textContent = a.mode));
    this.$('[data-lobby]').hidden = !n;
    if (n) this.$('[data-lan]').hidden = true;
    const mode = a.config.mode;
    this.$('[data-config=teamOneSize]').closest('.crLine').hidden = mode !== 'Team Deathmatch';
    const bots = this.$('[data-count]');
    this.$('[data-lan-seats]').hidden = mode === 'Duel';
    this.$('[data-lan-count]').max = a.config.maxPlayers - 2;
    this.$('[data-cr=lan]').textContent = mode === 'Duel' ? 'Local / LAN duel' : 'Local / LAN match';
    this.$('[data-cr=host]').disabled = !['Duel', 'Free-for-all', 'Team Deathmatch'].includes(mode);
    bots.disabled = !!n || mode === 'Duel';
    bots.max = mode === 'Stress' ? 23 : mode === 'Duel' ? 1 : a.config.maxPlayers - 1;
    if (n) {
      this.soloCount ??= bots.value;
      bots.value = n.bots;
    } else {
      const count = this.soloCount ?? bots.value;
      this.soloCount = null;
      bots.value = mode === 'Duel' ? 1 : Math.min(+bots.max, Math.max(0, Math.floor(+count)));
    }
    this.$('[data-summary]').textContent = n
      ? n.status === 'error'
        ? 'Leave room to return to setup and try again.'
        : 'Only the host can edit shared rules.'
      : mode === 'Duel'
        ? '1v1 · One bot in solo, two human pilots on LAN.'
        : mode === 'Training'
          ? 'Target practice · Set drift and damage in Opponents.'
          : mode === 'Free Flight'
            ? 'Open exploration · Use Arena to jump to a landmark.'
            : 'Bots occupy player slots. LAN always leaves two human seats.';
    this.sample();
  }
  sample() {
    this.targetTools.sample();
    const a = this.testing,
      n = a.net,
      sim = a.sim,
      me = a.me;
    const write = (selector, text) => {
      const el = this.$(selector);
      if (el.textContent !== text) el.textContent = text;
    };
    const { powers } = a;
    const cd = (s) => (s > 0 ? s.toFixed(1) + ' s cooldown' : 'Ready');
    const enabled = (key, value) => {
      this.$('[data-cr="' + key + '"]').disabled = !value;
    };
    this.$('[data-power-tuning]').hidden = !!n;
    write(
      '[data-power-note]',
      n
        ? 'Server timing applies. Only Black Armor is available in shared matches.'
        : !a.running
          ? 'Launch solo, then press F2 in flight to use these controls.'
          : !powers.flying
            ? 'Resume flight to activate powers. F2 keeps combat live.'
            : 'Solo flight · Changes here stay in The Crucible.',
    );
    const armor = n ? BLACK_ARMOR_DEFAULTS : powers.armor;
    write('[data-armor-state]', me.armorTime ? me.armorTime.toFixed(1) + ' s active' : cd(me.armorCooldown));
    write(
      '[data-armor-info]',
      armor.duration + ' s of invulnerability followed by a ' + armor.cooldown + ' s cooldown.',
    );
    enabled('armor', powers.flying && !me.armorTime && !me.armorCooldown);
    enabled('armorReady', !n && me.armorCooldown > 0);
    if (powers.ultra) {
      const u = powers.ultra;
      write('[data-ultra-state]', n ? 'Solo only' : me.ultraActive ? 'Active' : cd(me.ultraCooldown));
      write(
        '[data-ultra-info]',
        Math.round(u.fieldRadius) +
          ' m radius · ' +
          u.projectileMultiplier +
          '× weapons · ' +
          u.cooldown +
          ' s cooldown',
      );
      write('[data-cr=ultra]', me.ultraActive ? 'Deactivate' : 'Activate');
      enabled('ultra', powers.flying && !n && !me.ultraCooldown);
      enabled('ultraReady', !n && me.ultraCooldown > 0);
    }
    write('[data-clocktext]', sim.time.toFixed(1) + ' s · ' + Math.round(a.fps) + ' fps');
    if (n) {
      const seats = n.players.map(
        (p) =>
          (p.host ? '★ ' : '  ') +
          p.name +
          ' · ' +
          p.classId +
          (a.config.mode === 'Team Deathmatch' ? ' · T' + p.team : '') +
          ' · ' +
          (!p.connected ? 'offline' : p.ready ? 'ready' : 'waiting'),
      );
      if (n.bots) seats.push('AI seats · ' + n.bots);
      write(
        '[data-lobby] pre',
        [n.status.toUpperCase() + '  ' + n.room + '  ' + n.ping + ' ms', ...seats, n.error || ''].join('\n'),
      );
      const ready = this.$('[data-cr=ready]');
      ready.disabled = n.status !== 'lobby';
      ready.textContent = n.players.find((p) => p.id === n.id)?.ready ? 'Unready' : 'Ready';
      if (n.status === 'countdown') ready.textContent = 'Launch in ' + Math.ceil(n.countdown);
    }
    write(
      '[data-scores]',
      sim.ships
        .slice()
        .sort((x, y) => y.kills - x.kills)
        .map(
          (s) =>
            (a.config.mode === 'Team Deathmatch' ? 'T' + s.team + ' · ' : '') +
            s.name +
            '   ' +
            s.kills +
            ' K / ' +
            s.deaths +
            ' D',
        )
        .join('\n'),
    );
    write(
      '[data-ai]',
      sim.ships
        .filter((s) => s.bot)
        .map((s) => s.name + ' · ' + (s.tactic || 'Idle'))
        .join('\n'),
    );
    const d = a.game.renderer.info.render,
      m = n?.metrics();
    const history = a.frames.slice().sort((a, b) => a - b);
    const percentile = (p) => (history[Math.floor((history.length - 1) * p)] || 0).toFixed(1);
    const readouts = {
      Frame: Math.round(a.fps) + ' FPS · P95 ' + percentile(0.95) + ' ms',
      World: sim.ships.length + ' ships · ' + sim.projectiles.length + ' shots · ' + a.effects.active + ' particles',
      Combat: Math.round(me.dps) + ' DPS · ' + Math.round((me.hits * 100) / Math.max(1, me.shots)) + '% hits',
      Network: m ? m.ping + ' ms · ' + m.snapshots + ' Hz' : 'Solo · 60 Hz',
    };
    write('.crPins', this.windows.state.pins.map((k) => readouts[k]).join('   /   '));
    write(
      '[data-diag]',
      [
        'FPS ' + Math.round(a.fps) + '   frame ' + a.frameMs.toFixed(1) + ' ms   sim ' + a.simMs.toFixed(2) + ' ms',
        'P50 ' + percentile(0.5) + ' ms   P95 ' + percentile(0.95) + ' ms',
        d.calls + ' calls   ' + d.triangles.toLocaleString() + ' triangles',
        sim.ships.length + ' ships   ' + sim.projectiles.length + ' shots   ' + a.effects.active + ' particles',
        sim.world.objects.length + ' colliders   ' + sim.world.destroyed.size + ' destroyed',
        'DPS ' + Math.round(me.dps) + '    accuracy ' + Math.round((me.hits * 100) / Math.max(1, me.shots)) + '%',
        'Speed ' + Math.round(me.velocity.length()) + ' m/s   ' + me.position.toArray().map(Math.round).join(' / '),
        m
          ? m.ping +
            ' ms   ' +
            m.snapshots +
            ' snapshots/s   ' +
            m.serverTick +
            ' Hz\n' +
            m.reconciliations +
            ' corrections   Δ ' +
            m.error +
            ' m'
          : 'Offline · fixed 60 Hz',
      ].join('\n'),
    );
  }
  dispose() {
    this.windows.persist();
    this.windows.dispose();
    this.root.remove();
  }
}
