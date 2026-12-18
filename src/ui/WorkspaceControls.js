import { CampaignTargetingPanel } from './CampaignTargetingPanel.js';
import { TUNING_BY_KEY, TUNING_SCHEMA, tuningMax, timing } from '../core/TuningRegistry.js';
import { Input, isTextEntry } from '../core/Input.js';
import { cameras } from '../core/TestingInspector.js';
import { metrics, metricNames } from '../core/LabMetrics.js';
import { WorkspaceWindows, icon, layouts, favoriteActions, quickActions } from './WorkspaceWindows.js';

const speeds = [.05,.1,.25,.5,.75,1,1.5,2,3,5];
const speedSelect = (id = '') => `<select ${id} data-speed title="Simulation speed" aria-label="Simulation speed">${speeds.map(v => `<option value="${v}">${v}×</option>`).join('')}<option hidden value="custom"></option></select>`;
const btn = (key,text,title = text) => `<button data-tool="${key}" title="${title}" aria-label="${title}">${text}</button>`;
const check = (k,label,attr = 'setting') => `<label class="labCheck"><input type="checkbox" data-${attr}="${k}">${label}</label>`;
const head = (text,aside = '') => `<div class="labSectionHead"><h3>${text}</h3>${aside}</div>`;
const hint = text => `<p class="labHint">${text}</p>`;
const group = html => `<div class="labControlRow">${html}</div>`;
const sections = { quick:'Quick tuning',weapons:'Weapons',targeting:'Targeting',projectiles:'Projectiles',movement:'Movement',enemy:'Enemies',
  visual:'Graphics',combat:'Combat',flight:'Flight',performance:'Performance',stats:'Ship stats',camera:'Camera',
  inspector:'Inspector',network:'Network',workspace:'Workspace',keys:'Shortcuts' };
const actionNames = { pause:'Play / pause',step:'One tick',speed:'Speed',godMode:'God mode',infiniteBoost:'Infinite boost',
  restore:'Restore ship',restart:'Restart encounter',fps:'FPS',autoFire:'Auto fire',freezeEnemies:'Freeze ships',spawn:'Spawn scout',
  dummies:'Spawn targets',bullets:'Bullet fan',fx:'Explosion' };
const mini = { pause:'Ⅱ',step:'▸|',godMode:'♢',infiniteBoost:'∞',restore:'✚',restart:'↻' };
const shortcuts = {
  panel:['Workspace','F2'], pause:['Play / pause','F3'], step:['One tick','F4'], camera:['Free camera','F6'],
  debug:['Gizmos','F7'], hide:['Hide developer UI','F8'], mini:['Minimize','Shift+F2'], normal:['1× speed','Shift+F3'],
  mouse:['Mouse / cursor','KeyM'], clean:['Clean view','Shift+KeyH'], pass:['Click through','Shift+KeyX'],
  reset:['Recover layout','Alt+Shift+Digit0'], search:['Search tuning','Mod+KeyK'],undo:['Undo','Mod+KeyZ'],redo:['Redo','Mod+Shift+KeyZ'],
};
const keyStorage = 'riftpirates-lab-shortcuts-v1';
const chord = e => [e.ctrlKey || e.metaKey ? 'Mod' : '', e.altKey ? 'Alt' : '', e.shiftKey ? 'Shift' : '',e.code].filter(Boolean).join('+');
const pretty = key => key.replace('Mod','⌘ / Ctrl').replace('Key','').replace('Digit','');
const speedFine = `<label class="labLine">Speed<input type="range" data-precise min=".05" max="5" step=".01"><input type="number" min=".05" max="5" step=".01" data-precise aria-label="Custom simulation speed">×</label>`;
const toolbar = () => `<div class="labTransport">
  ${btn('pause','Ⅱ','Play or pause simulation')}${btn('step','▸|','Advance one tick while paused')}
  <button data-mode="INSPECT" title="Inspect without keyboard flight">Inspect</button>
  ${speedSelect('id="labTimeScale"')}
  <output id="labClock">0.00 s</output><output data-metric="fps"></output>
  <button id="labMore" data-tool="more" title="Simulation controls" aria-label="Simulation controls">•••</button>
</div>
<div class="labMore" hidden>
  ${head('Simulation') + group(['LIVE','PAUSED','INSPECT'].map(m => `<button data-mode="${m}">${m}</button>`).join(''))}
  ${speedFine}
  ${group(btn('step','+1 tick')+btn('five','+5 ticks')+btn('ten','+10 ticks'))}
  <div class="labActionGrid">${btn('restart','Restart encounter')+btn('restore','Restore player')+btn('clearBolts','Clear shots')+btn('clearEnemies','Clear enemies')+btn('clearFX','Clear effects')+btn('clean','Clean view')}</div>
  ${check('audioPaused','Pause music & mute FX')}${check('mouse','Gameplay mouse')}
</div>`;
const strip = () => `<div class="labStrip">${quickActions.map(k => `<span data-quick="${k}">${k === 'fps' ? '<output data-metric="fps"></output>' : k === 'speed' ? speedSelect() : btn(k,mini[k],actionNames[k])}</span>`).join('')}</div>`;
const entry = item => {
  const { key, label, min, step, max, unit } = item;
  return `<div class="labTuningCopy"><button data-favorite="${key}" title="Add to Quick tuning" aria-label="Favorite ${label}">☆</button>
      <strong>${label}</strong><small>${timing(item)}</small></div>
    <div class="labNumber">
      <input type="range" min="${min}" max="${max}" step="${step}" value="${item.default}" data-tuning-range="${key}" aria-label="${label}">
      <button data-adjust="-1" aria-label="Decrease ${label}">−</button>
      <input type="number" min="${min}" max="${max}" step="${step}" value="${item.default}" data-tuning-number="${key}" aria-label="${label} numeric value">
      <button data-adjust="1" aria-label="Increase ${label}">+</button>
      <span>${unit}</span><button data-reset-tuning="${key}" aria-label="Reset ${label}" title="Reset to ${item.default}">↺</button>
    </div><div class="labOrigin">Base ${item.default} <output></output></div>`;
};
export function tuningRow(item, canonical = false) {
  const row = document.createElement('div');
  row.className = 'labTuningRow';
  row.dataset.param = item.key;
  if (canonical) row.dataset.tuningRow = item.key;
  row.title = item.description + ' • ' + timing(item);
  row.innerHTML = entry(item);
  return row;
}
const number = (k,min,max,step=1) => `<input type="number" min="${min}" max="${max}" step="${step}" data-field="${k}" aria-label="${k}">`;
const prefs = () => [
  ['background','Background',.4,1,.01],['scale','UI scale',.8,1.4,.05],['font','Font size',10,18,1],
  ['blur','Blur',0,12,1],['accent','Accent',.35,1.5,.05],
].map(([k,text,min,max,step])=>`<label class="labLine">${text}<input type="range" min="${min}" max="${max}" step="${step}" data-pref="${k}"><output data-pref-out="${k}"></output></label>`).join('');
const cameraControls = () => [['distance',.5,180,.5],['fov',20,120,1],['speed',1,100,1]].map(([key,min,max,step]) =>
  `<label class="labLine">${key}<input type="range" data-camera="${key}" min="${min}" max="${max}" step="${step}">${number(key,min,max,step)}</label>`).join('');

const update = (el, text) => { if (el && el.textContent !== String(text)) el.textContent = text; };
const setValue = (input,value) => {
  if (document.activeElement !== input || input.type === 'range') {
    if (input.value !== String(value)) input.value = value;
  }
};
const list = (el,names,empty) => {
  const value = el.value;
  el.replaceChildren(new Option(empty,''), ...names.map(n => new Option(n,n)));
  if (names.includes(value)) el.value = value;
};
const visible = node => !!node && !node.closest('[hidden],.labCollapsed');
const colorDefault = { projectile:'#34ffe4',trail:'#43eaff' };
const colorControls = () => Object.keys(colorDefault).map(key => `<div class="labColor" data-color="${key}">
  <strong>${key}</strong><input type="color" aria-label="${key} color">
  <input type="text" maxlength="7" aria-label="${key} hex" placeholder="#HEX">
  <input type="text" aria-label="${key} RGB" placeholder="R,G,B"><button data-clear-color title="Restore authored colors">↺</button>
</div>`).join('');

export class WorkspaceControls {
  constructor(panel) {
    this.panel = panel;
    this.t = panel.testing;
    this.root = panel.root;
    this.$ = id => document.getElementById('lab'+id);
    const $ = this.$;
    panel.dialog.querySelector('.labHeader .labMode').insertAdjacentHTML('afterend',strip());
    panel.dialog.querySelector('.labWorkspace').insertAdjacentHTML('beforebegin',toolbar());
    panel.dialog.querySelector('.labNav').insertAdjacentHTML('afterend',`<div class="labSelector">
      <select id="labSection" aria-label="Choose developer section"></select>
      ${btn('detach',icon('detach'),'Detach current section')+btn('quick','☆','Quick tuning')+btn('workspace',icon('dock'),'Workspaces')+btn('keys','?','Shortcut reference')}
    </div>`);
    const nav = panel.dialog.querySelector('.labNav');
    for (const [id,name] of Object.entries(sections)) {
      nav.insertAdjacentHTML('beforeend',`<button type="button" role="tab" id="labTab-${id}" class="labTab" data-tab="${id}" aria-controls="labPage-${id}"><strong>${name}</strong></button>`);
      panel.dialog.querySelector('.labPages').insertAdjacentHTML('beforeend',
        `<section class="labPage" id="labPage-${id}" role="tabpanel" aria-labelledby="labTab-${id}" hidden></section>`);
    }
    this.root.insertAdjacentHTML('beforeend',`<button id="labRecover" data-tool="pass" hidden>Enable clicks · ⇧ X</button><div id="labPins"></div>`);
    this.windows = panel.windows = new WorkspaceWindows(panel,Object.keys(metricNames));
    this.graphs = {};
    this.fillSections();
    this.bind();
    this.bindKeys();
    const state = this.windows.state;
    this.windows.apply(structuredClone(state));
    this.refreshSaves();
    this.sync();
  }

  monitor(active) {
    if (active && !this.timer) this.timer = setInterval(() => this.sample(),250);
    if (!active && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      this.graphs = {};
    }
  }

  fillSections() {
    const $ = this.$;
    const page = id => $('Page-'+id);
    page('pilot').querySelector('.labControlRow').insertAdjacentHTML('afterend',group(['health','shield','boost','xp'].map(k =>
      `<label>${k}${number(k,k === 'health' ? 1 : 0,1e9)}</label>`).join(''))+check('refill','Refill when maximum changes'));
    page('augments').querySelector('.labPresets').insertAdjacentHTML('afterend',
      group(btn('previous','Previous build')+btn('random','Randomize')+btn('stats','View stats'))+
      `<details><summary>Build presets & solo scenarios</summary>
        ${group('<input type="text" id="labBuildName" maxlength="48" placeholder="Name">'+btn('saveBuild','Save build')+btn('saveScenario','Save scenario'))}
        ${group('<select id="labSavedBuild" aria-label="Saved builds"></select>'+btn('loadBuild','Load')+btn('compareBuild','Compare'))}
        ${hint('Builds store ranks. Scenarios restart the encounter with recorded ship, enemies, camera and tuning. Timers and randomness restart.')}
        <pre id="labBuildDiff"></pre></details>`);
    page('tuning').querySelector('.labPresetManager').insertAdjacentHTML('afterend',group(btn('compareTuning','Compare snapshot')+
      check('advanced','Experimental limits'))+'<pre id="labTuningDiff"></pre>');
    page('effects').insertAdjacentHTML('afterbegin',head('Color overrides')+colorControls()+hint('Reset restores authored colors. Void Beams retain their spectrum.')+'<div class="labTuningGrid" id="labIntensity"></div>'+check('audioPaused','Pause music & mute effects'));
    for (const k of ['boltGlow','thrusters']) $('Intensity').append(tuningRow(TUNING_BY_KEY[k]));
    page('debug').querySelector('.labToggleGrid').insertAdjacentHTML('beforeend',[
      ['weaponRange','Primary weapon range'],['locks','Target lock'],['vectors','Motion vectors'],
      ['paths','Enemy aim lines'],['damageLabels','Damage numbers'],
    ].map(([k,label]) => check(k,label)).join(''));
    page('arena').querySelector('[data-action=scrap]').parentNode.insertAdjacentHTML('beforeend',btn('asteroid','Spawn asteroid'));
    page('quick').innerHTML = head('Quick tuning')+group('<select id="labFavorite" aria-label="Add favorite"></select>'+btn('add','Add'))+'<div class="labTuningGrid" id="labFavorites"></div>';
    const categories = { weapons:'combat',projectiles:'combat',movement:'player',enemy:'enemy',visual:'visual' };
    for (const [id,cat] of Object.entries(categories)) {
      const isBolt = k => k.includes('Projectile') || ['spread','pierce','homing','splash'].includes(k);
      page(id).innerHTML = head(sections[id],btn('tuning','All tuning'))+
        (id === 'enemy' ? group(btn('spawn','Spawn scout')+btn('clearEnemies','Clear enemies'))+
          group('<label>AI movement · live<select id="labBehavior"><option value="">Authored by ship</option><option>hold</option><option>strafe</option><option>dive</option><option>intercept</option><option>guard</option></select></label>')+
          hint('Escape formations keep their flight plans.') : '')+
        '<div class="labTuningGrid"></div>';
      for (const item of TUNING_SCHEMA.filter(i => i.category === cat && (cat !== 'combat' || isBolt(i.key) === (id === 'projectiles')))) {
        page(id).lastElementChild.append(tuningRow(item));
      }
    }
    this.targeting = new CampaignTargetingPanel(page('targeting'), this.t.game.hud.sight);
    page('camera').innerHTML = head('Developer camera',btn('game','Return to pilot'))+
      group(`<select id="labCamera" aria-label="Camera mode">${Object.entries(cameras).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select>`+btn('clean','Clean view'))+
      hint('Free flight uses WASD, Q / E for height and drag to look. Drag to orbit. Scroll to move or zoom. Shift H restores the UI.')+
      `<div id="labCameraOptions">${cameraControls()}</div><div id="labRig" class="labTuningGrid"></div>`+group(btn('inspector','Inspect object')+btn('capture','Capture PNG'));
    for (const key of ['cameraDistance','cameraFov']) $('Rig').append(tuningRow(TUNING_BY_KEY[key]));
    page('inspector').innerHTML = head('World inspector',check('pick','Click to select'))+
      group('<select id="labKind" aria-label="Object type">'+['player','enemy','bolt','dummy','target','loot','environment','spawn'].map(k=>`<option>${k}</option>`).join('')+'</select>'+btn('cycle','Next object'))+
      hint('Use Next object or select on the canvas. Right drag orbits with selection enabled. Scripted targets are read-only.')+
      '<output id="labObject"></output><div id="labObjectControls"></div>';
    page('stats').innerHTML = head('Effective ship stats')+
      hint('Build bonuses appear as flat or percentage changes. The multiplier includes active modifiers, tuning and caps. Primary damage excludes random critical hits.')+
      '<div class="labTable"><table><thead><tr><th>Stat</th><th>Base</th><th>Flat</th><th>Bonus</th><th>×</th><th>Final</th></tr></thead><tbody></tbody></table></div>';
    for (const [id,items] of Object.entries(metrics)) {
      const graph = id === 'combat' ? 'dps' : id === 'performance' ? 'frame' : id === 'flight' ? 'speed' : '';
      page(id).innerHTML = head(sections[id],btn('metrics','Reset period'))+
        (graph ? `<div class="labGraph"><span>${items[graph]} · 15 s</span><svg viewBox="0 0 240 36" preserveAspectRatio="none"><polyline data-graph="${graph}"/></svg></div>` : '')+
        `<dl class="labMetrics">${Object.entries(items).map(([k,name])=>`<div><dt><button data-pin="${k}" title="Pin ${name} to HUD">◇</button>${name}</dt><dd data-metric="${k}">—</dd></div>`).join('')}</dl>`+
        (id === 'combat' ? hint('Accuracy counts each fired bolt once. Piercing can produce extra impacts. Kills use time since first registered damage.') : '');
    }
    page('workspace').innerHTML = head('Workspaces')+
      group('<select id="labLayouts" aria-label="Workspace layout"></select>'+btn('loadLayout','Load')+btn('reset','Reset layout'))+
      group('<input type="text" id="labLayoutName" maxlength="40" placeholder="Custom name">'+btn('saveLayout','Save layout')+btn('closeAll','Close all panels'))+
      head('Input ownership')+
      `<output id="labOwnership"></output><div class="labActionGrid">${check('mouse','Mouse flight')+check('keyboard','Keyboard flight')+check('controller','Controller flight')+btn('pad','Pad navigation')}</div>`+
      hint('B switches the controller between flight and menu navigation. M releases or restores mouse flight.')+
      head('Window behavior')+
      `<div class="labActionGrid">${[['reserved','Reserve dock space'],['snap','Edge snapping'],['offscreen','Allow offscreen'],['fade','Fade when idle'],['tiny','Tiny toolbar']].map(([k,l])=>check(k,l,'pref')).join('')+btn('pass','Click through')}</div>`+
      head('Appearance')+group('<select data-pref="density" aria-label="Control density"><option>compact</option><option>comfortable</option><option>expanded</option></select>')+prefs()+
      head('Minimized controls')+`<div class="labActionGrid">${quickActions.map(k=>check(k,actionNames[k],'strip')).join('')}</div>`+
      head('Layout JSON')+'<textarea id="labLayoutJSON" aria-label="Workspace JSON"></textarea>'+group(btn('exportLayout','Export JSON')+btn('importLayout','Import JSON'));
    page('keys').innerHTML = head('Shortcuts',btn('defaultKeys','Reset keys'))+
      '<input type="search" id="labKeyQuery" placeholder="Find shortcut…">'+hint('Choose a binding, then press a free key or chord. Escape cancels. Backtick always toggles. Alt Shift 0 recovers the layout.')+
      '<div id="labBindings"></div>';
  }

  sessionControls() {
    const online = !!this.t.session;
    if (online && this.panel.activeTab === 'pilot') this.panel.selectTab('flight');
    if (!online) {
      this.windows.reattach('network');
      if (this.panel.activeTab === 'network') {
        this.windows.reattach('pilot');
        this.panel.selectTab('pilot');
      }
      this.tabs();
      this.windows.sync();
    }
    const blocked = ['pilot','arena','augments','ultra','weapons','projectiles','movement','enemy'];
    for (const id of blocked) {
      const page = this.$('Page-'+id);
      if (page) page.inert = online;
    }
    for (const el of this.root.querySelectorAll('[data-param]')) {
      const item = TUNING_BY_KEY[el.dataset.param];
      el.inert = online && (item.category !== 'visual' || item.key === 'asteroids');
    }
    for (const el of this.root.querySelectorAll('[data-action],[data-reset-category],[data-preset],[data-tool],[data-sound],.labColor,#labBloom,[data-setting=advanced]')) {
      if (!el.dataset.tool || ['godMode','autoFire','freezeEnemies','infiniteBoost','restart','restore','clearBolts',
          'clearEnemies','clearFX','spawn','dummies','bullets','asteroid','fx','duplicate','deleteObject'].includes(el.dataset.tool)) {
        el.inert = online;
      }
    }
  }

  refreshLayout() {
    const $ = this.$, s = this.windows.state;
    const names = [...Object.keys(layouts),...this.windows.saved.keys()];
    $('Layouts').replaceChildren(...names.map(n => new Option(n,n)));
    $('Layouts').value = s.name;
    this.root.querySelectorAll('[data-strip]').forEach(el => el.checked = s.quick.includes(el.dataset.strip));
    this.root.querySelectorAll('[data-quick]').forEach(el => el.hidden = !s.quick.includes(el.dataset.quick));
    this.tabs();
    this.favorites();
    this.pins();
  }
  tabs() {
    const el = this.$('Section');
    this.$('Tab-network').hidden = !this.t.session || this.windows.nodes.has('network');
    const tabs = [...this.panel.dialog.querySelectorAll('[data-tab]')].filter(n => !n.hidden && (n.dataset.tab !== 'network' || this.t.session));
    el.replaceChildren(...tabs.map(n => new Option(n.querySelector('strong').textContent,n.dataset.tab)));
    el.value = this.panel.activeTab;
    this.root.querySelector('[data-tool=detach]').disabled = tabs.length < 2;
  }
  refreshSaves() {
    const saved = this.t.experiments.saved, el = this.$('SavedBuild');
    list(el,[...saved.keys()],'Builds & scenarios');
    for (const opt of [...el.options].slice(1)) opt.textContent = saved.get(opt.value).kind + ' / ' + opt.value;
  }
  pins() {
    const s = this.windows.state;
    this.$('Pins').innerHTML = s.pins.map(k=>`<span>${metricNames[k]} <b data-metric="${k}"></b></span>`).join('');
    for (const button of this.root.querySelectorAll('[data-pin]')) button.setAttribute('aria-pressed',s.pins.includes(button.dataset.pin));
    this.sample();
  }
  favorites() {
    const s = this.windows.state, $ = this.$;
    const valid = TUNING_SCHEMA.filter(i => this.panel.tuningRows.has(i.key)).map(i=>i.key);
    const keys = [...favoriteActions,...valid];
    s.favorites = s.favorites.filter(k => keys.includes(k));
    $('Favorite').replaceChildren(...keys.filter(k => !s.favorites.includes(k)).map(k=>new Option(actionNames[k] || TUNING_BY_KEY[k].label,k)));
    const list = $('Favorites');
    list.replaceChildren();
    for (const [i,k] of s.favorites.entries()) {
      const row = document.createElement('div');
      row.className = 'labFavorite';
      row.dataset.index = i;
      if (TUNING_BY_KEY[k]) row.append(tuningRow(TUNING_BY_KEY[k]));
      else row.innerHTML = k === 'speed' ? speedFine : btn(k,actionNames[k]);
      row.insertAdjacentHTML('beforeend',`<div>${btn('up','↑','Move up')+btn('down','↓','Move down')+btn('remove','×','Remove favorite')}</div>`);
      list.append(row);
    }
    this.rows = new Map();
    this.root.querySelectorAll('[data-param]').forEach(row => {
      const k = row.dataset.param;
      if (!this.rows.has(k)) this.rows.set(k,[]);
      this.rows.get(k).push(row);
    });
    for (const k of this.rows.keys()) this.renderValue(k);
    if (this.t.session) this.sessionControls();
    this.sync();
  }

  renderValue(key) {
    const t = this.t, item = TUNING_BY_KEY[key], current = t.tuning[key];
    for (const row of this.rows?.get(key) || []) {
      const isFav = this.windows.state.favorites.includes(key), button = row.querySelector('[data-favorite]');
      button.setAttribute('aria-pressed',isFav);
      update(button,isFav ? '★' : '☆');
      for (const el of row.querySelectorAll('input')) {
        const max = tuningMax(item,t.settings.advanced);
        if (Number(el.max) !== max) el.max = max;
        setValue(el,current);
      }
      row.classList.toggle('labTuningChanged',current !== item.default);
      row.classList.toggle('labExperimental',current > item.max);
      update(row.querySelector('output'),current !== item.default ? '→ '+current : '');
    }
  }

  bind() {
    const $ = this.$, root = this.root, t = this.t, w = this.windows;
    $('Section').addEventListener('change', e => this.panel.selectTab(e.target.value));
    $('Camera').addEventListener('change',e => this.tool('cameraMode',e.target));
    $('Behavior').addEventListener('change',e => t.setSetting('behavior',e.target.value));
    $('KeyQuery').addEventListener('input', () => this.paintKeys());
    const toggle = (a,k) => a.includes(k) ? a.splice(a.indexOf(k),1) : a.push(k);
    root.addEventListener('mousedown',e => {
      if (e.target.closest('button') && !e.button) {
        // A pointer click should leave Space and WASD available for flight.
        e.preventDefault();
        document.activeElement?.blur();
      }
    });
    root.addEventListener('click',e => {
      const b = e.target.closest('button');
      if (!b) return;
      const { tool, favorite, mode, pin, adjust, binding } = b.dataset;
      if (binding) { this.rebinding = binding; update(b,'Press a key…'); return; }
      if (tool) this.tool(tool,b);
      if (mode) t.setMode(mode === 'INSPECT' && t.mode === 'INSPECT' ? 'LIVE' : mode);
      if (favorite || pin) {
        toggle(pin ? w.state.pins : w.state.favorites, pin || favorite);
        if (pin) this.pins(); else this.favorites();
        w.saveSoon();
      }
      if (adjust) this.adjust(b,Number(adjust),e);
      if (b.hasAttribute('data-clear-color')) t.setColors({...t.colors,[b.parentNode.dataset.color]:null});
    });
    root.addEventListener('keydown',e => {
      if (e.target.closest('[data-param]') && e.target.matches('input') && e.code.startsWith('Arrow')) {
        e.preventDefault(); e.stopPropagation();
        this.adjust(e.target,['ArrowRight','ArrowUp'].includes(e.code) ? 1 : -1,e);
      }
    });
    root.addEventListener('pointerdown', e => {
      const input = e.target;
      if (input.type !== 'range' && input.type !== 'color') return;
      this.rangeActive = true;
      t.experiments.begin();
      if (e.altKey && input.dataset.tuningRange) {
        e.preventDefault();
        input.setPointerCapture(e.pointerId);
        this.fine = { input, x:e.clientX, v:t.tuning[input.dataset.tuningRange] };
      }
    });
    root.addEventListener('pointermove', e => {
      if (!this.fine) return;
      const {input,x,v} = this.fine;
      t.setTuning(input.dataset.tuningRange,v+(e.clientX-x)*Number(input.step)*.1,true);
    });
    const finish = () => { this.rangeActive = false; this.fine = null; t.experiments.end(); };
    window.addEventListener('blur',finish);
    window.addEventListener('pointercancel',finish,true);
    window.addEventListener('pointerup',() => { if (this.rangeActive) finish(); },true);
    root.addEventListener('focusin',e => {
      if (e.target.dataset.tuningNumber) t.experiments.begin();
    });
    root.addEventListener('focusout',e => {
      const key = e.target.dataset.tuningNumber;
      if (key) { e.target.value = t.tuning[key]; if (!this.rangeActive) finish(); }
    });
    root.addEventListener('input',e => {
      const el = e.target,d = el.dataset;
      const key = d.tuningRange || d.tuningNumber;
      if (key && el.value !== '') t.setTuning(key,Number(el.value),!!d.tuningNumber);
      if (el.hasAttribute('data-precise') && el.value) t.setSetting('timeScale',Number(el.value));
      if (d.camera) { t.inspector[d.camera] = Number(el.value); this.camera(); }
      if (d.pref) this.preferences();
      if (el.type === 'color' && el.parentNode.dataset.color) this.color(el);
    });
    root.addEventListener('change',e => {
      const el = e.target, d = el.dataset;
      if (el.matches('select') && !t.padMenu && document.activeElement === el) el.blur();
      if (d.setting) t.setSetting(d.setting,el.checked);
      if (d.strip) { toggle(w.state.quick,d.strip); this.refreshLayout(); w.saveSoon(); }
      if (el.hasAttribute('data-speed')) t.setSetting('timeScale',Number(el.value));
      if (el.hasAttribute('data-precise')) el.value = t.settings.timeScale;
      if (d.tuningNumber) el.value = t.tuning[d.tuningNumber];
      if (el.parentNode?.dataset.color) this.color(el);
      if (d.field) {
        if (el.closest('#labObjectControls')) t.inspector.edit(d.field,el.type === 'checkbox' ? +el.checked : Number(el.value));
        else if (el.closest('#labCameraOptions')) {
          t.inspector[d.field] = Math.max(+el.min, Math.min(+el.max,+el.value));
          el.value = t.inspector[d.field];
          this.camera();
        } else {
          t.setResource(d.field,el.value);
          el.value = d.field === 'xp' ? t.game.xp.xp : t.game.player[d.field];
        }
        this.sample();
      }
    });
  }
  color(el) {
    const key = el.parentNode.dataset.color;
    let hex = el.value;
    if (el === el.parentNode.lastElementChild.previousElementSibling) {
      const rgb = hex.split(',').map(Number);
      if (rgb.length === 3 && rgb.every(n => Number.isInteger(n) && n >= 0 && n <= 255)) hex = '#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join('');
    }
    if (/^#[a-f0-9]{6}$/i.test(hex)) this.t.setColors({...this.t.colors,[key]:hex});
    this.colors();
  }
  colors() {
    for (const row of this.root.querySelectorAll('[data-color]')) {
      const k = row.dataset.color, hex = this.t.colors[k] || colorDefault[k];
      const inputs = row.querySelectorAll('input');
      inputs[0].value = inputs[1].value = hex;
      inputs[2].value = hex.slice(1).match(/../g).map(x => parseInt(x,16)).join(',');
      row.classList.toggle('labTuningChanged',!!this.t.colors[k]);
    }
  }
  adjust(el,dir,event) {
    const k = el.closest('[data-param]').dataset.param;
    const inc = TUNING_BY_KEY[k].step * (event.shiftKey ? 10 : event.altKey && TUNING_BY_KEY[k].step < 1 ? .1 : 1);
    this.t.setTuning(k,this.t.tuning[k] + inc,true);
    if (el.type === 'number') el.value = this.t.tuning[k];
  }

  tool(key,el) {
    const p = this.panel, t = this.t, g = t.game, w = this.windows, s = w.state, $ = this.$, exp = t.experiments;
    const name = () => $('BuildName').value, chosen = () => $('SavedBuild').value;
    if (['quick','tuning','stats','keys','inspector','workspace'].includes(key)) {
      if (w.nodes.has(key)) w.reattach(key);
      p.selectTab(key);
      return;
    }
    const act = {
      panel:() => { if (w.hidden || t.clean || !t.panelOpen) p.open(); else p.close(); },
      pause:() => t.togglePause(), step:() => t.step(), five:() => t.step(5), ten:() => t.step(10),
      godMode:() => t.setSetting('godMode',!t.settings.godMode),
      autoFire:() => t.setSetting('autoFire',!t.settings.autoFire),
      freezeEnemies:() => t.setSetting('freezeEnemies',!t.settings.freezeEnemies),
      infiniteBoost:() => t.setSetting('infiniteBoost',!t.settings.infiniteBoost),
      restart:() => t.restart(), restore:() => t.restorePlayer(), clearBolts:() => t.clearProjectiles(),
      clearEnemies:() => t.active && g.enemies.clear(), clearFX:() => t.clearEffects(),
      spawn:() => t.spawnEnemy('scout').length > 0, dummies:() => t.spawnDummies(), bullets:() => t.spawnBulletPattern(),
      asteroid:() => t.active && g.env.spawnAsteroid(false,{x:0,y:2,z:-35}), fx:() => t.burstFX(),
      more:() => { const menu = this.root.querySelector('.labMore'); menu.hidden = !menu.hidden; },
      detach:() => { w.detach(p.activeTab); this.tabs(); },
      mini:() => { if (!t.panelOpen || w.hidden || t.clean) p.open(); w.command(p.dialog,'collapse'); },
      closeAll:() => { for (const id of [...w.nodes.keys()]) w.reattach(id); this.tabs(); p.close(); },
      reset:() => { w.hidden = false; w.load('Default'); },
      pass:() => { w.clickThrough = !w.clickThrough; this.releaseFocus(); w.sync(); },
      hide:() => { w.hidden = !w.hidden; this.releaseFocus(); w.sync(); },
      clean:() => { t.clean = !t.clean; this.releaseFocus(); w.sync(); },
      capture:() => this.capture(),
      camera:() => this.setCamera(t.cameraActive ? 'game' : 'free'),game:() => this.setCamera('game'),
      cameraMode:() => this.setCamera(el.value),cycle:() => t.inspector.cycle($('Kind').value),
      follow:() => this.setCamera('selected'),duplicate:() => t.inspector.edit('duplicate',1),
      deleteObject:() => t.inspector.edit('remove',1),
      mouse:() => t.setSetting('mouse',!t.settings.mouse),
      pad:() => t.setPadMenu(!t.padMenu),normal:() => t.setSetting('timeScale',1),
      debug:() => t.setSetting('hitboxes',!t.settings.hitboxes),
      previous:() => exp.apply(exp.previous),random:() => exp.random(),
      saveBuild:() => exp.save(name()),saveScenario:() => exp.save(name(),true),
      loadBuild:() => exp.load(chosen()),compareBuild:() => update($('BuildDiff'),exp.compare(chosen())),
      compareTuning:() => {
        const saved = t._readPresets()[$('TuningPreset').value];
        if (!saved) return false;
        update($('TuningDiff'),TUNING_SCHEMA.filter(i=>saved.tuning[i.key] !== t.tuning[i.key])
          .map(i=>`${i.label}   ${saved.tuning[i.key] ?? i.default} → ${t.tuning[i.key]}`).join('\n') || 'Same values.');
      },
      metrics:() => { t.metrics.reset(); t.dummyDamage = 0; t.damageSamples.length = 0; this.graphs = {}; this.sample(); },
      undo:() => exp.travel(),redo:() => exp.travel(false),
      add:() => { if ($('Favorite').value) s.favorites.push($('Favorite').value); },
      loadLayout:() => w.load($('Layouts').value),saveLayout:() => w.save($('LayoutName').value),
      importLayout:() => w.apply(w.parse(JSON.parse($('LayoutJSON').value))),
      exportLayout:() => { const text = JSON.stringify(w.record(),null,2); $('LayoutJSON').value = text; p._downloadText(text,'rift-workspace.json'); },
      defaultKeys:() => { this.bindings = {}; this.paintKeys(true); },
      search:() => { p.open(); if (t.minimized) w.command(p.dialog,'collapse'); this.tool('tuning'); $('TuningSearch').focus(); },
    };
    if (['up','down','remove'].includes(key)) {
      const index = Number(el.closest('[data-index]').dataset.index);
      const item = s.favorites.splice(index,1)[0];
      if (key !== 'remove') s.favorites.splice(Math.max(0,index+(key==='up' ? -1 : 1)),0,item);
    }
    try {
      const ok = act[key]?.();
      if (ok === false) p.status('Unavailable. Check selection, name or mode.');
      else if (key.startsWith('save')) p.status('Saved on this device.');
      if (['up','down','remove','add'].includes(key)) { this.favorites(); w.saveSoon(); }
      if (['saveBuild','saveScenario'].includes(key)) { this.refreshSaves(); $('SavedBuild').value = name().trim(); }
      if (key === 'saveLayout') this.refreshLayout();
      if (['deleteObject','duplicate','cycle','game','camera','cameraMode'].includes(key)) this.sample();
    } catch (error) { p.status('Could not apply · '+error.message); }
  }
  releaseFocus() {
    if (this.root.contains(document.activeElement)) document.activeElement.blur();
    if (this.t.padMenu) this.t.setPadMenu(false);
    this.windows.end();
    this.root.querySelector('.labMore').hidden = true;
  }
  setCamera(mode) {
    const result = this.t.inspector.setCamera(mode);
    if (mode === 'game' && this.t.settings.pick) this.t.setSetting('pick',false);
    this.camera();
    return result;
  }
  camera() {
    const ins = this.t.inspector;
    this.$('Camera').value = ins.mode;
    this.$('Rig').hidden = ins.cameraActive;
    this.$('CameraOptions').hidden = !ins.cameraActive;
    for (const el of this.$('CameraOptions').querySelectorAll('input')) {
      const k = el.dataset.camera || el.dataset.field;
      el.parentNode.hidden = (k === 'distance' && ['free','fixed'].includes(ins.mode)) || (k === 'speed' && ins.mode !== 'free');
      setValue(el,ins[k]);
    }
  }
  capture() {
    const g = this.t.game, clean = this.t.clean;
    this.t.clean = true;
    try {
      g.renderFrame(0);
      const a = document.createElement('a');
      a.href = g.renderer.domElement.toDataURL('image/png');
      a.download = 'rift-'+this.t.tick+'.png';
      a.click();
    } finally { this.t.clean = clean; }
  }

  bindKeys() {
    this.bindings = {};
    try {
      const saved = JSON.parse(localStorage.getItem(keyStorage));
      for (const k of Object.keys(shortcuts)) if (this.validBinding(saved?.[k])) this.bindings[k] = saved[k];
    } catch { /* use defaults */ }
    this.paintKeys();
  }
  validBinding(key) {
    return typeof key === 'string' && /^(Alt\+)?(Shift\+)?(Key[A-Z]|Digit[0-9]|F[2-9]|BracketLeft|BracketRight)$/.test(key)
      && !/^(Key[WASDQECPF]|Digit[12])$/.test(key);
  }
  paintKeys(save = false) {
    const query = this.$('KeyQuery').value.toLowerCase();
    this.$('Bindings').innerHTML = Object.entries(shortcuts).map(([k,[label,def]]) => {
      const text = pretty(this.bindings[k] || def);
      return (label+' '+text).toLowerCase().includes(query) ? `<label class="labLine">${label}<button data-binding="${k}">${text}</button></label>` : '';
    }).join('');
    if (save) try { localStorage.setItem(keyStorage,JSON.stringify(this.bindings)); } catch { /* session only */ }
  }
  shortcut(event) {
    if (!this.panel.unlocked || event.isComposing) return;
    const key = chord(event), t = this.t;
    if (this.rebinding && (isTextEntry(event.target) || this.panel.activeTab !== 'keys' && !this.windows.nodes.has('keys'))) {
      this.rebinding = null;
      this.paintKeys();
    }
    if (this.rebinding && t.developer) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (/^(Control|Meta|Alt|Shift)/.test(event.code)) return;
      if (this.validBinding(key) && !Object.entries(shortcuts).some(([k,[,d]]) => k !== this.rebinding && key === (this.bindings[k] || d))) {
        this.bindings[this.rebinding] = key;
      } else if (key !== 'Escape') this.panel.status('Reserved or in use. Try another key.');
      this.rebinding = null;
      this.paintKeys(true);
      return;
    }
    if (isTextEntry(event.target) && !/^F\d+$/.test(event.code) && key !== 'Alt+Shift+Digit0') return;
    let action = Object.keys(shortcuts).find(k => (this.bindings[k] || shortcuts[k][1]) === key);
    if (key === 'Backquote') action = 'panel';
    if (key === 'Alt+Shift+Digit0') action = 'reset';
    if (key === 'Escape' && this.panel.dialog.open && !t.game.paused && !t.game.upgradeScreen.open) action = 'panel';
    if (!action || (!t.developer && action !== 'panel')) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (!event.repeat) this.tool(action);
  }

  preferences() {
    for (const output of this.root.querySelectorAll('[data-pref-out]')) update(output,this.windows.state[output.dataset.prefOut]);
  }
  sync() {
    const t = this.t, s = t.settings, root = this.root;
    if (this.targeting.selector.value !== t.game.hud.sight.preset) this.targeting.sync();
    this.preferences();
    this.$('Behavior').value = s.behavior;
    for (const el of root.querySelectorAll('[data-setting]')) el.checked = s[el.dataset.setting];
    for (const el of root.querySelectorAll('[data-tool]')) {
      const k = el.dataset.tool;
      if (k === 'pause') { update(el,t.simulationPaused ? '▶' : 'Ⅱ'); el.disabled = !!t.session; }
      if (['step','five','ten'].includes(k)) el.disabled = !t.canStep;
      if (['undo','redo'].includes(k)) el.disabled = !t.experiments[k].length;
      if (Object.hasOwn(s,k)) el.setAttribute('aria-pressed',!!s[k]);
      if (k === 'pad') el.setAttribute('aria-pressed',t.padMenu);
    }
    for (const el of root.querySelectorAll('[data-mode]')) {
      el.setAttribute('aria-pressed',t.mode === el.dataset.mode);
      el.disabled = !!t.session && el.dataset.mode === 'PAUSED';
    }
    this.speed();
    document.getElementById('dmgLayer').style.visibility = t.developer && !s.damageLabels ? 'hidden' : '';
    this.colors();
    this.camera();
    this.mode();
  }
  speed() {
    const t = this.t, s = t.settings, root = this.root;
    for (const k of ['undo','redo']) root.querySelector('[data-tool='+k+']').disabled = !t.experiments[k].length;
    for (const el of root.querySelectorAll('[data-speed]')) {
      const custom = !speeds.includes(s.timeScale);
      if (custom) update(el.lastElementChild,s.timeScale+'×');
      el.value = custom ? 'custom' : s.timeScale;
      el.disabled = !!t.session;
    }
    for (const el of root.querySelectorAll('[data-precise]')) { setValue(el,s.timeScale); el.disabled = !!t.session; }
  }
  mode() {
    const t = this.t, g = t.game;
    const mode = g.paused ? 'MENU PAUSE' : g.director.inUpgrade ? 'SHOP' : t.mode;
    if (this.root.dataset.mode !== mode) this.root.dataset.mode = mode;
    for (const el of this.root.querySelectorAll('.labMode')) update(el,mode);
    update(this.$('Ownership'),`Keys · ${Input.keyboardOwner}   Mouse · ${Input.mouseOwner}   Pad · ${t.padMenu ? 'menu' : Input.padFlight ? 'flight' : 'off'}`);
  }
  sample() {
    const t = this.t, g = t.game, $ = this.$, w = this.windows;
    if (!t.developer || w.hidden || t.clean || document.hidden || !g.running) return;
    if (!t.panelOpen && !w.state.pins.length) return;
    this.mode();
    update($('Clock'),t.session ? 'LOCAL' : `${t.elapsed.toFixed(2)} s  #${t.tick}`);
    for (const el of this.root.querySelectorAll('.labTransport [data-metric=fps],.labStrip [data-metric=fps]')) update(el,Math.round(t.fps)+' FPS');
    const visiblePage = id => visible($('Page-'+id));
    if (visiblePage('pilot')) for (const el of $('Page-pilot').querySelectorAll('[data-field]')) {
      const k = el.dataset.field;
      setValue(el,+(k === 'xp' ? g.xp.xp : g.player[k]).toFixed(1));
    }
    if (visiblePage('targeting')) this.targeting.sample();
    if (visiblePage('stats')) {
      const rows = t.experiments.stats(), body = $('Page-stats').querySelector('tbody');
      if (!body.children.length) for (const row of rows) {
        const tr = body.insertRow();
        for (const v of row) tr.insertCell().textContent = v;
      }
      rows.forEach((row,i) => row.forEach((v,j) => update(body.rows[i].cells[j],v)));
    }
    if (visiblePage('inspector')) this.inspect();
    if (visiblePage('ultra')) this.panel.ultra();
    const pages = Object.keys(metrics).filter(visiblePage);
    if (!w.state.pins.length && !pages.length) return;
    const data = t.metrics.read(pages.includes('performance') || w.state.pins.some(k => Object.hasOwn(metrics.performance,k)));
    for (const node of [$('Pins'),...pages.map(k=>$('Page-'+k))]) {
      for (const el of node.querySelectorAll('[data-metric]')) update(el,data[el.dataset.metric] ?? '—');
      const graph = node.querySelector('[data-graph]');
      if (!graph) continue;
      const k = graph.dataset.graph, history = this.graphs[k] ||= [];
      history.push(Number(String(data[k]).replaceAll(',','')) || 0);
      if (history.length>60) history.shift();
      const max = Math.max(1,...history);
      graph.setAttribute('points',history.map((v,i) => `${(60-history.length+i)*4},${35-33*v/max}`).join(' '));
    }
  }
  inspect() {
    const inspector = this.t.inspector, item = inspector.selection(), box = this.$('ObjectControls');
    if (!item) { box.replaceChildren(); this.lastObject = null; update(this.$('Object'),'No selection'); return; }
    const {type,o,pos,label} = item;
    const values = { x:pos.x,y:pos.y,z:pos.z,freeze:!!o.labFrozen };
    if (type === 'player') { values.hp = o.health; delete values.z; }
    if (type === 'spawn') delete values.freeze;
    if (type === 'enemy') { values.hp = o.target.hp; values.speed = o.labSpeed; }
    if (type === 'bolt') values.speed = Math.hypot(o.vx,o.vy,o.vz);
    if (['enemy','player','dummy','environment'].includes(type)) values.rotation = (o.group || o.mesh || o.g).rotation.z*180/Math.PI;
    const info = type === 'target' ? ' · HP '+o.hp : type === 'loot' ? ' · '+o.value+' scrap' : type === 'bolt' ? ' · '+o.damage.toFixed(1)+' dmg' : '';
    update(this.$('Object'),label+info+' · '+[pos.x,pos.y,pos.z].map(n=>n.toFixed(2)).join(' / '));
    if (this.lastObject !== item) {
      this.lastObject = item;
      box.innerHTML = (this.t.session || type === 'target' ? '' :
        group(Object.keys(values).map(k=>k==='freeze' ? check('freeze','Freeze','field') :
          `<label>${k}${k==='rotation'?' °':k==='speed' && type==='enemy'?' ×':''}${number(k,-360,1e9,.1)}</label>`).join('')))+
        group(btn('follow','Follow')+(type === 'enemy' ? btn('duplicate','Duplicate') : '')+
        (['enemy','bolt','environment','dummy'].includes(type) ? btn('deleteObject','Remove') : ''));
    }
    for (const el of box.querySelectorAll('input')) {
      if (el.type === 'checkbox') el.checked = values.freeze;
      else setValue(el,+values[el.dataset.field].toFixed(2));
    }
  }
}
