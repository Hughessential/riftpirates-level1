import { clamp } from '../core/Utils.js';
import { TUNING_BY_KEY } from '../core/TuningRegistry.js';

const KEY = 'riftpirates-workspaces-v1';
const edges = ['left', 'right', 'top', 'bottom'];
const finite = (v, min, max, fallback) => Number.isFinite(v) ? clamp(v, min, max) : fallback;
const unique = (items, valid) => Array.isArray(items) ? [...new Set(items.filter(valid))] : [];
export const quickActions = ['pause','step','speed','godMode','infiniteBoost','restore','restart','fps'];
export const favoriteActions = ['godMode','infiniteBoost','autoFire','freezeEnemies','spawn','speed','restore','dummies','bullets','fx'];
export const layouts = {
  'Default': ['pilot'],
  'Flight testing': ['flight','camera','movement'],
  'Weapon lab': ['weapons','combat','projectiles'],
  'Augment lab': ['augments','stats','arena'],
  'VFX studio': ['effects','visual','camera'],
  'PvP testing': ['pilot','arena','combat','network'],
  'Performance': ['performance','debug','arena'],
  'Cinematic': ['camera'],
  'Custom': ['quick'],
};
const windowState = (i = 0) => {
  const w = i ? 348 : 444, h = i ? 320 : Math.min(714, innerHeight - 112);
  return { x: i % 3 ? 16 : innerWidth - w - 16, y: i === 2 ? innerHeight - h - 20 : 90,
    w, h, dock: '', mini: false, max: false, pin: false, opacity: 1 };
};
const defaults = () => ({
  name: 'Default', tab: 'pilot', visible: true, windows: { main: windowState() },
  snap: true, offscreen: false, reserved: false, fade: false, tiny: false,
  background: .96, blur: 0, scale: 1, font: 12, accent: 1, density: 'comfortable',
  quick: [...quickActions], favorites: ['playerDamage','playerFireRate','playerProjectileSize','projectileCount','boostSpeed','godMode','spawn','speed'],
  pins: [], collapsed: [],
});

// One record per actual section. Never accept DOM markup, arbitrary CSS,
// extra controls or program text from imported JSON.
export function parseLayout(record, tabs, metrics) {
  const data = record?.layout;
  if (record?.kind !== 'rift-workspace' || record.version !== 1 || !data?.windows?.main ||
      !tabs.includes(data.tab) || typeof data.windows.main !== 'object') return null;
  const out = defaults();
  for (const key of ['visible','snap','offscreen','reserved','fade','tiny']) {
    if (typeof data[key] === 'boolean') out[key] = data[key];
  }
  if (typeof data.name === 'string') out.name = data.name.slice(0, 40);
  if (['compact','comfortable','expanded'].includes(data.density)) out.density = data.density;
  for (const [key, lo, hi] of [['background',.4,1],['blur',0,12],['scale',.8,1.4],['font',10,18],['accent',.35,1.5]]) {
    out[key] = finite(data[key], lo, hi, out[key]);
  }
  out.tab = data.tab;
  out.pins = unique(data.pins, x => metrics.includes(x));
  out.quick = unique(data.quick, x => quickActions.includes(x));
  out.favorites = unique(data.favorites, x => typeof x === 'string' && (favoriteActions.includes(x) || Object.hasOwn(TUNING_BY_KEY, x)));
  out.collapsed = unique(data.collapsed, x => typeof x === 'string' && /^[a-zA-Z]{1,32}$/.test(x)).slice(0, 24);
  for (const id of ['main', ...tabs]) {
    const item = data.windows[id];
    if (!item || typeof item !== 'object') continue;
    const win = windowState();
    for (const k of ['x','y','w','h']) win[k] = finite(item[k], k === 'x' || k === 'y' ? -16384 : 1, 16384, win[k]);
    win.opacity = finite(item.opacity, .35, 1, 1);
    for (const k of ['mini','max','pin']) win[k] = item[k] === true;
    if (edges.includes(item.dock)) win.dock = item.dock;
    out.windows[id] = win;
  }
  delete out.windows[out.tab];
  return out;
}

const icons = {
  pin:'M7 3h10l-1 3v5l3 4H5l3-4V6zM12 15v7', dock:'M3 4h18v16H3zM14 4v16',
  collapse:'M5 16h14', maximize:'M5 5h14v14H5z', restore:'M5 8h11v11H5zM9 5h10v10',
  close:'M6 6l12 12M6 18L18 6', return:'M10 5l-6 7 6 7M4 12h15V5',
  detach:'M10 5H4v15h15v-6M13 4h7v7M20 4l-9 9',
};
export const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
const handle = name => `<i class="labHandle" data-edge="${name}"></i>`;
const windowButton = (name, title, main) => `<button type="button" data-window="${name}" title="${title}" aria-label="${title}"
  ${main ? 'id="lab' + name[0].toUpperCase() + name.slice(1) + '"' : ''}>${icon(name)}</button>`;

export function header(title, main = false) {
  return `<header class="labHeader">
    <span class="labGrip" aria-hidden="true"></span><strong ${main ? 'id="labTitle"' : ''}>${title}</strong>
    <span class="labMode"></span>
    <div class="labWindowActions">
    ${main ? '' : windowButton('return','Return to workspace',false)}
    ${windowButton('pin','Keep above other panels',main)}${windowButton('dock','Dock, opacity and position',main)}
    ${windowButton('collapse','Minimize or expand',main)}${windowButton('maximize','Maximize or restore',main)}
    ${windowButton('close',main ? 'Hide workspace' : 'Close panel',main)}</div>
  </header>
  <div class="labDockMenu" hidden>
    <b>Window</b><div class="labActionGrid">${edges.map(k => `<button data-dock="${k}">${k}</button>`).join('')}
    <button data-dock="">Undock</button><button data-window="reset">Reset position</button>
    <button data-window="previous">Previous position</button>${main ? '<button data-window="default">Reset layout</button>' : ''}</div>
    <label>Panel opacity <input data-opacity type="range" min=".35" max="1" step=".01" aria-label="Panel opacity"></label>
    <label><input type="checkbox" data-pref="reserved"> Reserve game space when docked</label>
  </div>${['n','ne','e','se','s','sw','w','nw'].map(handle).join('')}`;
}

export class WorkspaceWindows {
  constructor(panel, metricKeys, { storageKey = KEY, home = 'pilot' } = {}) {
    this.storageKey = storageKey;
    this.home = home;
    this.events = new AbortController();
    this.panel = panel;
    this.root = panel.root;
    this.lab = panel.testing;
    this.metrics = metricKeys;
    this.nodes = new Map([['main', panel.dialog]]);
    this.previous = new Map();
    this.order = 1;
    this.state = { ...defaults(), tab:home };
    this.saved = new Map();
    this.bind();
    try {
      const stored = JSON.parse(localStorage.getItem(this.storageKey));
      for (const record of stored?.saved || []) {
        const layout = this.parse(record);
        if (layout && this.saved.size < 30) this.saved.set(layout.name, layout);
      }
      this.state = this.parse(stored?.current) || this.state;
    } catch { /* private or damaged storage */ }
  }

  get tabs() { return [...this.panel.dialog.querySelectorAll('[data-tab]')].map(n => n.dataset.tab); }
  parse(record) { return parseLayout(record, this.tabs, this.metrics); }
  record(layout = this.state) { return { kind:'rift-workspace', version:1, layout }; }
  persist() {
    clearTimeout(this.saveTimer);
    try {
      localStorage.setItem(this.storageKey, JSON.stringify({ current:this.record(), saved:[...this.saved.values()].map(v => this.record(v)) }));
      return true;
    } catch { return false; }
  }
  saveSoon() {
    if (!this.lab.developer) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.persist(), 350);
  }
  save(name) {
    name = name.trim().slice(0,40);
    if (!name || Object.hasOwn(layouts, name) || (this.saved.size >= 30 && !this.saved.has(name))) return false;
    this.state.name = name;
    this.saved.set(name, structuredClone(this.state));
    return this.persist();
  }
  load(name) {
    if (this.saved.has(name)) return this.apply(structuredClone(this.saved.get(name)));
    if (!Object.hasOwn(layouts, name)) return false;
    const [tab, ...extra] = layouts[name];
    const state = defaults();
    state.name = name;
    state.tab = name === 'Default' ? this.home : tab;
    if (name !== 'Default') {
      state.favorites = [...this.state.favorites];
      state.pins = [...this.state.pins];
    }
    if (name === 'Cinematic') Object.assign(state.windows.main, { w:342,h:390,y:18 });
    for (const id of extra) {
      if (id === 'network' && !this.lab.session) continue;
      state.windows[id] = windowState(Object.keys(state.windows).length);
    }
    return this.apply(state);
  }

  apply(state) {
    if (!state) return false;
    this.end();
    this.clickThrough = this.lab.clean = false;
    for (const id of [...this.nodes.keys()]) if (id !== 'main') this.reattach(id);
    this.previous.clear();
    if (!this.lab.session) {
      delete state.windows.network;
      if (state.tab === 'network') {
        state.tab = this.tabs.find(id => id !== 'network' && !state.windows[id]) || 'pilot';
        delete state.windows[state.tab];
      }
    }
    this.state = state;
    for (const id of Object.keys(state.windows)) if (id !== 'main') this.detach(id, true);
    this.panel.selectTab(state.tab);
    this.root.querySelectorAll('[data-tuning-category]').forEach(d => { d.open = !state.collapsed.includes(d.dataset.tuningCategory); });
    this.panel.refreshLayout();
    this.lab.setPanelOpen(state.visible);
    this.saveSoon();
    return true;
  }

  detach(id, restoring = false) {
    if (!this.tabs.includes(id) || this.nodes.has(id)) return;
    if (id === 'network' && !this.lab.session) return;
    const page = document.getElementById('labPage-' + id);
    const tab = document.getElementById('labTab-' + id);
    const node = document.createElement('section');
    node.className = 'labConsole labSatellite';
    node.dataset.panel = id;
    node.setAttribute('aria-label', tab.querySelector('strong').textContent);
    node.innerHTML = header(tab.querySelector('strong').textContent) + '<div class="labPages"></div>';
    node.querySelector('.labPages').append(page);
    page.hidden = false;
    tab.hidden = true;
    this.root.append(node);
    this.nodes.set(id, node);
    const win = this.state.windows[id] ||= windowState(this.nodes.size - 1);
    if (!restoring) {
      if (this.panel.activeTab === id) {
        this.panel.selectTab(this.tabs.find(t => !this.nodes.has(t) && !document.getElementById('labTab-'+t).hidden));
      }
      this.panel.tools?.tabs();
      win.x += Math.floor((this.nodes.size - 2) / 3) * 34;
      this.front(node);
      this.sync();
      this.saveSoon();
    }
  }

  reattach(id, select = false) {
    if (id === 'main' || !this.nodes.has(id)) return;
    const node = this.nodes.get(id), page = node.querySelector('.labPage');
    document.getElementById('labTab-' + id).hidden = false;
    page.hidden = true;
    this.panel.dialog.querySelector('.labPages').append(page);
    node.remove();
    this.nodes.delete(id);
    delete this.state.windows[id];
    if (select) this.panel.selectTab(id);
    this.panel.tools?.tabs();
  }

  // Geometry is stored in unzoomed CSS pixels. Fit a copy on display changes
  // so returning to a larger monitor recovers the original layout.
  fit(id) {
    const item = this.state.windows[id], { mini, max, dock } = item;
    const W = innerWidth, H = innerHeight, main = id === 'main';
    const free = this.state.offscreen && !mini;
    const vertical = dock === 'left' || dock === 'right';
    let w = Math.min(W, Math.max(296, item.w)), h = Math.min(H, Math.max(main ? 232 : 130, item.h));
    if (mini) {
      w = Math.min(W, main ? this.state.tiny ? 262 : 530 : 298);
      h = 40;
    } else if (max) return { x:0, y:0, w:W, h:H };
    else if (dock) {
      const opposite = {left:'right',right:'left',top:'bottom',bottom:'top'}[dock];
      const both = this.state.reserved && Object.values(this.state.windows).some(v => v.dock === opposite && !v.mini && !v.max);
      if (vertical) { h = H; w = Math.min(w,Math.round(W * (both ? .35 : .58))); }
      else { w = W; h = Math.min(h,Math.round(H * (both ? .35 : .55))); }
      return { x: dock === 'right' ? W - w : 0, y: dock === 'bottom' ? H - h : 0, w, h };
    }
    const reach = Math.min(214, w);
    return { x:clamp(item.x, free ? reach - w : 0, free ? W - reach : W - w),
      y:clamp(item.y, 0, free ? Math.max(0, H - 44) : H - h), w, h };
  }

  viewport() {
    const { state, lab } = this;
    const inset = { left:0, right:0, top:0, bottom:0 };
    if (lab.developer && lab.panelOpen && state.reserved && !lab.clean && !this.hidden) {
      for (const [id, win] of Object.entries(state.windows)) {
        if (win.mini || win.max || !win.dock) continue;
        const { w, h } = this.fit(id);
        inset[win.dock] = Math.max(inset[win.dock], ['left','right'].includes(win.dock) ? w : h);
      }
    }
    const { left:x, top:y, right, bottom } = inset;
    return { x, y, width:Math.max(1, innerWidth - x - right), height:Math.max(1, innerHeight - y - bottom) };
  }

  resizeGame() {
    const g = this.lab.game, next = this.viewport(), last = g.viewport;
    if (!last || Object.keys(next).some(k => next[k] !== last[k])) g._resize();
  }

  front(node) {
    node.style.zIndex = ++this.order + (this.state.windows[node.dataset.panel]?.pin ? 100000 : 0);
  }

  draw(id) {
    const node = this.nodes.get(id), { x,y,w,h } = this.fit(id);
    node.style.transform = `translate3d(${Math.round(x)}px,${Math.round(y)}px,0)`;
    node.style.width = Math.round(w) + 'px';
    node.style.height = Math.round(h) + 'px';
  }

  sync() {
    const s = this.state, t = this.lab;
    t.minimized = s.windows.main.mini;
    document.body.classList.toggle('labRunning', t.developer);
    document.body.classList.toggle('labClean', t.developer && t.clean);
    this.root.hidden = !t.developer || !!this.hidden;
    this.root.classList.toggle('labThrough', !!this.clickThrough);
    this.root.classList.toggle('labFade', s.fade);
    this.root.classList.toggle('labTiny', s.tiny);
    this.root.dataset.density = s.density;
    for (const k of ['background','blur','scale','font','accent']) this.root.style.setProperty('--lab-' + k, s[k]);
    const open = t.developer && t.panelOpen && !this.hidden;
    const view = this.viewport(), pins = this.root.querySelector('#labPins,.crPins');
    pins.style.left = view.x + view.width / 2 + 'px';
    pins.style.bottom = innerHeight - view.y - view.height + 14 + 'px';
    pins.style.maxWidth = Math.max(1,view.width - 16) + 'px';
    this.panel.dialog.open = open;
    this.panel.badge.hidden = !t.developer || open;
    this.root.querySelector('#labRecover,.crRecover').hidden = !open || !this.clickThrough;
    for (const [id, node] of this.nodes) {
      const win = s.windows[id];
      node.hidden = !open;
      node.classList.toggle('labCollapsed', win.mini);
      node.classList.toggle('labDocked', !!win.dock && !win.mini);
      node.style.opacity = win.opacity;
      node.querySelector('[data-opacity]').value = win.opacity;
      node.querySelector('[data-window=pin]').setAttribute('aria-pressed', win.pin);
      const button = node.querySelector('[data-window=collapse]');
      button.innerHTML = icon(win.mini ? 'restore' : 'collapse');
      button.title = win.mini ? 'Expand panel' : 'Minimize';
      node.querySelector('[data-window=maximize]').innerHTML = icon(win.max ? 'restore' : 'maximize');
      if (win.pin !== (Number(node.style.zIndex) >= 100000)) this.front(node);
      this.draw(id);
    }
    this.root.querySelectorAll('[data-pref]').forEach(el => {
      if (el.type === 'checkbox') el.checked = s[el.dataset.pref];
      else el.value = s[el.dataset.pref];
    });
    this.resizeGame();
  }

  command(node, action, dock) {
    const id = node.dataset.panel, win = this.state.windows[id];
    const menu = node.querySelector('.labDockMenu');
    if (action === 'dock') { menu.hidden = !menu.hidden; return; }
    menu.hidden = true;
    if (dock !== undefined) {
      win.dock = dock;
      win.mini = win.max = false;
    }
    if (action === 'default') return this.load('Default');
    if (action === 'pin') { win.pin = !win.pin; this.front(node); }
    if (action === 'collapse') win.mini = !win.mini;
    if (action === 'maximize') { win.max = !win.max; win.mini = false; }
    if (action === 'close' && id === 'main') return this.panel.close();
    if (action === 'return' || action === 'close') this.reattach(id, action === 'return');
    if (action === 'previous' || action === 'reset') {
      const old = this.previous.get(id);
      this.previous.set(id, { ...win });
      Object.assign(win, action === 'previous' && old ? old : windowState(id === 'main' ? 0 : 1));
      this.front(node);
    }
    this.sync();
    this.saveSoon();
  }

  bind() {
    this.root.addEventListener('click', e => {
      const button = e.target.closest('[data-window],[data-dock]');
      if (button) this.command(button.closest('[data-panel]'), button.dataset.window, button.dataset.dock);
    });
    this.root.addEventListener('input', e => {
      const el = e.target, key = el.dataset.pref;
      if (el.matches('[data-opacity]')) {
        const node = el.closest('[data-panel]');
        node.style.opacity = this.state.windows[node.dataset.panel].opacity = Number(el.value);
      } else if (key) {
        this.state[key] = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : el.value;
        this.sync();
      } else return;
      this.saveSoon();
    });
    this.root.addEventListener('toggle', e => {
      if (!e.target.dataset.tuningCategory || !this.lab.developer) return;
      this.state.collapsed = [...this.root.querySelectorAll('[data-tuning-category]:not([open])')].map(n => n.dataset.tuningCategory);
      this.saveSoon();
    }, true);
    this.root.addEventListener('dblclick', e => {
      if (e.target.closest('.labHeader') && !e.target.closest('button,input,select')) this.command(e.target.closest('[data-panel]'), 'maximize');
      if (e.target.type === 'number') e.target.select();
    });
    const { signal } = this.events;
    document.addEventListener('pointerdown', e => {
      if (!this.lab.developer) return;
      for (const menu of this.root.querySelectorAll('.labDockMenu:not([hidden]),.labMore:not([hidden])')) {
        if (!menu.contains(e.target) && !e.target.closest('[data-window=dock],#labMore')) menu.hidden = true;
      }
    }, { capture:true, signal });
    this.root.addEventListener('pointerdown', e => {
      const node = e.target.closest('[data-panel]');
      if (!node || e.button || this.gesture) return;
      this.front(node);
      const handle = e.target.closest('[data-edge],.labHeader');
      if (!handle || e.target.closest('button,input,select,label')) return;
      const id = node.dataset.panel, win = this.state.windows[id];
      if (win.max && !win.mini) return;
      this.gesture = { id, handle, pointer:e.pointerId, edge:handle.dataset.edge || '', start:this.fit(id),
        before:{ ...win }, x:e.clientX, y:e.clientY, dx:0, dy:0 };
      handle.setPointerCapture(e.pointerId);
      node.classList.add('labDragging');
    });
    this.root.addEventListener('pointermove', e => {
      const d = this.gesture;
      if (!d || d.pointer !== e.pointerId) return;
      d.dx = e.clientX - d.x;
      d.dy = e.clientY - d.y;
      if (!this.raf) this.raf = requestAnimationFrame(() => this.move());
    });
    for (const name of ['pointerup','lostpointercapture','pointercancel']) this.root.addEventListener(name, e => {
      if (this.gesture?.pointer === e.pointerId) this.end();
    });
    window.addEventListener('blur', () => this.end(), {signal});
    const fit = () => {
      if (!this.lab.developer) return;
      this.end();
      this.sync();
    };
    window.addEventListener('resize', fit, {signal});
    document.addEventListener('fullscreenchange', fit, {signal});
    window.visualViewport?.addEventListener('resize', fit, {signal});
    window.addEventListener('pagehide', () => { if (this.lab.developer) this.persist(); }, {signal});
  }

  dispose() {
    this.end();
    this.events.abort();
    clearTimeout(this.saveTimer);
  }

  move() {
    this.raf = null;
    const d = this.gesture;
    if (!d || (!d.moved && Math.abs(d.dx) + Math.abs(d.dy) < 2)) return;
    d.moved = true;
    const { id, dx, dy, edge, start:{x,y,w,h} } = d;
    const s = this.state, win = s.windows[id];
    if (!edge) {
      if (!win.mini) win.dock = '';
      win.x = x + dx;
      win.y = y + dy;
      if (s.snap) {
        const snap = (v,max) => Math.abs(v) < 12 ? 0 : Math.abs(max-v) < 12 ? max : v;
        win.x = snap(win.x,innerWidth - w);
        win.y = snap(win.y,innerHeight - h);
      }
    } else {
      const dw = edge.includes('w') ? -dx : edge.includes('e') ? dx : 0;
      const dh = edge.includes('n') ? -dy : edge.includes('s') ? dy : 0;
      if (dw || /[ew]/.test(edge)) win.w = clamp(w + dw,296,s.offscreen ? innerWidth : edge.includes('w') ? x+w : innerWidth-x);
      if (dh || /[ns]/.test(edge)) win.h = clamp(h + dh,id === 'main' ? 232 : 130,edge.includes('n') ? y+h : innerHeight-y);
      if (edge.includes('w')) win.x = x + w - win.w;
      if (edge.includes('n')) win.y = y + h - win.h;
    }
    this.draw(id);
    if (d.before.dock && s.reserved) this.resizeGame();
  }
  end() {
    const d = this.gesture;
    if (!d) return;
    if (this.raf) { cancelAnimationFrame(this.raf); this.move(); }
    this.gesture = null;
    if (d.handle.hasPointerCapture(d.pointer)) d.handle.releasePointerCapture(d.pointer);
    this.nodes.get(d.id)?.classList.remove('labDragging');
    if (d.moved) {
      this.previous.set(d.id, d.before);
      this.sync();
      this.saveSoon();
    }
  }
}
