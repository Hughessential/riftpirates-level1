import * as THREE from 'three';
import { STATE } from './GameState.js';
import { Input } from './Input.js';
import { Audio2, WEAPON_AUDIO } from './AudioManager.js';
import { UPGRADES, buildAugmentStats } from '../systems/UpgradeSystem.js';
import { PLAYER_SHIPS, isPlayerShipId } from '../render/PlayerFleet.js';
import { ENEMY_TYPES } from '../enemies/EnemyTypes.js';
import { Target } from '../combat/Target.js';
import { $, clamp } from './Utils.js';
import { TUNING_SCHEMA, TUNING_VERSION, TUNING_BY_KEY, normalizeTuning, tuningValue, tuningChanges, tuningDefaults } from './TuningRegistry.js';
import { LabMetrics } from './LabMetrics.js';
import { TestingInspector } from './TestingInspector.js';
import { LabExperiments } from './LabExperiments.js';
import { TestingGizmos } from './TestingGizmos.js';

const defaults = () => ({ godMode: true, infiniteBoost: true, unlimitedRolls: false,
  autoFire: false, keyboard: true, controller: true, mouse: true, audioPaused: false,
  refill: false, advanced: false, pick: false, damageLabels: true, timeScale: 1, freezeEnemies: false, behavior: '', trail: true, bloom: null,
  hitboxes: false, projectiles: false, targeting: false, ranges: false,
  spawns: false, bounds: false, ai: false, vectors: false, weaponRange: false, locks: false, paths: false });
const PRESET_KEY = 'riftpirates-testing-tuning-v1';
const SCENES = {
  sandbox: [STATE.TESTING],
  approach1: [STATE.TRAVERSAL_1], approach2: [STATE.TRAVERSAL_2],
  approach3: [STATE.TRAVERSAL_3], approach4: [STATE.INHIBITOR_APPROACH],
  tower1: [STATE.TOWER_1_INTRO, STATE.TOWER_1_COMBAT],
  tower2: [STATE.TOWER_2_INTRO, STATE.TOWER_2_COMBAT],
  tower3: [STATE.TOWER_3_INTRO, STATE.TOWER_3_COMBAT],
  inhibitor: [STATE.INHIBITOR_INTRO, STATE.INHIBITOR_COMBAT],
  boss: [STATE.BOSS_INTRO, STATE.BOSS_COMBAT],
  escape: [STATE.ESCAPE],
};
const GUNS = ['rapidFire', 'twinFangs', 'broadsides', 'helixVolley', 'prismLance',
  'scatterNova', 'seekerSwarm', 'voidMortar', 'orbitals', 'echoBarrage', 'shrapnelWake', 'kineticCapacitor'];

/** Explicit, session-only developer sandbox. It never edits the player's save. */
export class TestingGrounds {
  constructor(game) {
    this.game = game;
    this.experiments = new LabExperiments(this);
    this.inspector = new TestingInspector(this);
    this.metrics = new LabMetrics(this);
    this.ray = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();
    this.mouseTarget = new THREE.Vector3();
    this.colors = {};
    this.active = false;
    this.mode = 'LIVE';
    this.resumeMode = 'LIVE';
    this.panelOpen = false;
    this.minimized = false;
    this.padMenu = false;
    this.clean = false;
    this.session = null;
    this.settings = defaults();
    this.tuning = tuningDefaults();
    this.bounds = {};
    this.sceneId = 'sandbox';
    this.dummies = [];
    this.dummyDamage = 0;
    this.damageSamples = [];
    this.elapsed = this.tick = 0;
    this.fps = 60;
    this.gizmos = new TestingGizmos(game.scene);
    // Runtime systems consult this object only while `active` is true.
    for (const system of [game.player, game.player.exhaust, game.projectiles, game.fx, game.camera3]) system.testing = this;
  }

  changed(key) { this.onChange?.(key); }

  // A network adapter can attach local presentation tools to an existing match.
  // It cannot start a test run, edit combat state or acquire a local clock.
  get developer() { return this.active || !!this.session; }
  attachSession(adapter = null) {
    if (this.active || (adapter && typeof adapter.metrics !== 'function')) return false;
    if (adapter) this.game.testingPanel?.prepare();
    this.inspector.reset();
    this.session = adapter;
    this.panelOpen = !!adapter;
    this.mode = this.resumeMode = 'LIVE';
    this.clean = this.padMenu = false;
    this.settings = defaults();
    this.settings.godMode = this.settings.infiniteBoost = false;
    this.tuning = tuningDefaults();
    this.elapsed = this.tick = this.dummyDamage = 0;
    this.metrics.reset();
    Input.reset();
    Input.blockMenuCarryover();
    Input.lab = adapter ? this : null;
    this.gizmos.hide();
    this._environment();
    this.game._resize();
    this.game.syncMusicPause();
    this.changed();
    return true;
  }

  get simulationPaused() { return this.active && this.mode === 'PAUSED'; }
  get held() { return this.simulationPaused || this.game.paused; }
  get audioPaused() { return this.developer && (this.simulationPaused || this.settings.audioPaused); }
  get cameraActive() { return !!this.inspector?.cameraActive; }
  get flightArea() {
    const {arenaWidth:w,arenaHeight:h} = this.tuning, area = this.bounds;
    area.minX = -w/2; area.maxX = w/2;
    area.minY = 2-h/2; area.maxY = 2+h/2;
    return area;
  }
  get canStep() {
    const g = this.game;
    return this.simulationPaused && g.running && !g.paused && !document.hidden &&
      !g.death.active && !g._terminalOutcome && !g.director.inUpgrade && !g.upgradeScreen.open && !g.upgradeScreen.closing;
  }

  setMode(mode) {
    if (!this.developer || !['LIVE', 'INSPECT', 'PAUSED'].includes(mode) || (this.session && mode === 'PAUSED')) return false;
    if (mode === this.mode) return true;
    const pauseChanged = this.simulationPaused !== (mode === 'PAUSED');
    this.mode = mode;
    if (mode !== 'PAUSED') this.resumeMode = mode;
    if (pauseChanged) {
      Input.reset();
      Input.blockMenuCarryover();
    } else Input.releaseDesktop();
    this.game.syncMusicPause();
    this.changed('mode');
    return true;
  }

  togglePause() { return this.setMode(this.simulationPaused ? this.resumeMode : 'PAUSED'); }

  step(count = 1) {
    if (![1, 5, 10].includes(count) || !this.canStep) return false;
    this.stepping = true;
    try {
      for (let i = 0; i < count && this.canStep; i++) this.game.advanceSimulation(1 / 60);
    } finally { this.stepping = false; }
    this.game.syncMusicPause();
    this.changed('step');
    return true;
  }

  setPadMenu(enabled) {
    if (!this.developer) return;
    this.padMenu = !!enabled && this.panelOpen;
    if (!this.padMenu && document.activeElement?.closest?.('#labDesktop')) document.activeElement.blur();
    Input.blockMenuCarryover();
    this.changed('input');
  }

  enter({ tutorial = false } = {}) {
    this.game.testingPanel?.prepare();
    if (this.session) return this.setPanelOpen(true);
    if (this.active && this.game.running && this.game.player.alive && !tutorial) {
      this.setPanelOpen(true);
      return;
    }
    this.settings = defaults();
    this.tuning = tuningDefaults();
    this.mode = this.resumeMode = 'LIVE';
    this.clean = this.padMenu = false;
    this.colors = {};
    this.inspector.reset();
    this.experiments.reset();
    this.active = true;
    Input.lab = this;
    this._disposeEncounter();
    this.game.hangar?.close();
    Audio2.init(); Audio2.resume();
    this.game.startRun({ testing: true, tutorial });
    for (const id of ['titleScreen', 'resultsScreen', 'pauseScreen']) $(id).classList.add('hidden');
    // `?tutorial=1&lab=1` and explicit QA calls get the real opening route;
    // ordinary Testing Grounds entry remains the existing free-flight sandbox.
    this.loadScene(this.game.tutorial.active ? 'approach1' : 'sandbox');
    this.spawnDummies();
    this.setPanelOpen(this.game.testingPanel?.windows?.state.visible ?? true);
  }

  async enterCrucible() {
    const g = this.game;
    if (!this.active || this.session || !g.testingPanel?.unlocked || g.arena || this.loadingArena) return;
    this.loadingArena = true;
    try {
      const { ArenaController } = await import('../arena/ArenaController.js');
      if (!this.active || this.session || g.arena) return;
      g.arena = new ArenaController(g);
      g.arena.enter();
    } catch (error) {
      g.arena?.dispose();
      g.testingPanel.status('Arena unavailable · ' + error.message);
      console.error(error);
    } finally { this.loadingArena = false; }
  }

  deactivate() {
    this.game.arena?.dispose();
    this.inspector.reset();
    this.game.player.labFrozen = false;
    this.game.hud.sight.resetSettings();
    Input.lab = null;
    this.session = null;
    this.clean = this.padMenu = this.minimized = false;
    this.mode = this.resumeMode = 'LIVE';
    this.game.ultraUltimate?.reset();
    this.game.escape.dispose();
    this._disposeDummies();
    this._disposeEncounter();
    this.active = false;
    this.panelOpen = false;
    this.settings = defaults();
    this.tuning = tuningDefaults();
    this.gizmos.hide();
    this.colors = {};
    this.experiments.reset();
    this._environment();
    this._applyRenderScale();
    this.damageSamples.length = 0;
    Input.reset();
    this.changed();
    this.game.syncMusicPause();
  }

  exit() {
    if (this.session) return this.attachSession(null);
    if (!this.active) return;
    if (this.onExit) this.onExit();
    else this.game.prepareTitle();
  }

  setPanelOpen(open, { remember = true } = {}) {
    if (!this.developer) return;
    this.panelOpen = Boolean(open);
    if (!open && this.padMenu) this.setPadMenu(false);
    this.changed(remember ? 'visibility' : '');
  }

  setSetting(key, value) {
    if (!this.developer || !Object.hasOwn(this.settings, key)) return false;
    if (this.session && !['keyboard','controller','mouse','pick','audioPaused','damageLabels','hitboxes',
      'projectiles','targeting','ranges','spawns','bounds','ai','vectors','weaponRange','locks','paths'].includes(key)) return false;
    if (key === 'timeScale' && !Number.isFinite(Number(value))) return false;
    if (key === 'behavior' && !['','hold','strafe','dive','intercept','guard'].includes(value)) return false;
    if (this.settings[key] === value) return true;
    if (key === 'bloom') return this.setBloom(value);
    this.experiments.remember();
    if (key === 'timeScale') this.settings[key] = clamp(Number(value), .05, 5);
    else if (key === 'behavior') this.settings.behavior = value;
    else this.settings[key] = Boolean(value);
    if (key === 'advanced' && !value) this._applyTuning(this.tuning);
    if (key === 'keyboard') Input.releaseKeyboard();
    if (key === 'controller') Input.blockMenuCarryover();
    if (key === 'mouse' || key === 'pick') Input.releasePointer();
    if (key === 'trail' && !this.settings.trail) this.game.player.exhaust.reset();
    this.game.syncMusicPause();
    if (key === 'refill' && value && this.game.player.shield > 0) this.game.player.shieldBroken = false;
    this.changed('setting:' + key);
    return true;
  }

  getTuning(key, fallback = 1) {
    return (this.active || (this.session && TUNING_BY_KEY[key]?.category === 'visual')) && Object.hasOwn(this.tuning, key) ? this.tuning[key] : fallback;
  }

  setTuning(key, value, fine = false) {
    const item = TUNING_BY_KEY[key];
    if (!this.developer || !Object.hasOwn(TUNING_BY_KEY,key) || !Number.isFinite(Number(value))) return false;
    if (this.session && (item.category !== 'visual' || key === 'asteroids')) return false;
    const effective = tuningValue(item, value, this.settings.advanced, fine);
    if (effective !== this.tuning[key]) {
      this.experiments.remember();
      if (['maxHealth','shieldCapacity','boostCapacity'].includes(key)) this._applyTuning({ ...this.tuning, [key]:effective });
      else {
        this.tuning[key] = effective;
        if (key === 'renderScale') this._applyRenderScale();
        if (['fog','stars','exposure'].includes(key)) this._environment();
      }
    }
    this.changed('tuning:' + key);
    return true;
  }

  setColors(colors) {
    if (!this.active) return;
    this.experiments.remember();
    for (const key of ['projectile','trail']) this.colors[key] = /^#[0-9a-f]{6}$/i.test(colors?.[key]) ? colors[key] : null;
    this.changed('colors');
  }

  setResource(key, value) {
    const p = this.game.player;
    if (!this.active || !p.alive || !Number.isFinite(Number(value))) return false;
    const max = { health:p.stats.maxHealth*this.tuning.maxHealth, shield:p.stats.shieldMax*this.tuning.shieldCapacity,
      boost:p.stats.boostCapacity*this.tuning.boostCapacity };
    if (key === 'xp') this.game.xp.xp = clamp(Number(value),0,this.game.xp.next - 1);
    else if (Object.hasOwn(max,key)) {
      p[key] = clamp(Number(value), key === 'health' ? 1 : 0, max[key]);
      if (key === 'shield') { p.shieldBroken = p.shield === 0; p.timeSinceHit = 0; }
    } else return false;
    this.changed('resource');
    return true;
  }

  _environment() {
    const g = this.game;
    g.scene.fog.density = .0075 * this.tuning.fog;
    g.renderer.toneMappingExposure = 1.18 * this.tuning.exposure;
    for (const field of [g.env.starA,g.env.starB]) {
      field.geometry.setDrawRange(0, Math.round(field.geometry.attributes.position.count * this.tuning.stars));
    }
  }

  rayAt(x,y) {
    const g = this.game, view = g.viewport || { x:0,y:0,...g.display };
    this.ndc.set((x - view.x) * 2 / view.width - 1, 1 - (y - view.y) * 2 / view.height);
    g.camera.updateMatrixWorld();
    this.ray.setFromCamera(this.ndc,g.camera);
    return this.ray.ray;
  }

  aimPoint(contact) {
    if (contact) contact.current = null;
    const { x,y } = Input.aimPoint;
    const ray = this.rayAt(x,y);
    if (ray.direction.z >= -.05) return null;
    let z = -30, closest = Infinity;
    for (const target of this.game.targets) {
      if (!target.alive || !target.targetable) continue;
      const d = ray.distanceSqToPoint(target.pos);
      if (d < target.radius ** 2 && d < closest) { z = target.pos.z; closest = d; if (contact) contact.current = target; }
    }
    return ray.at((z-ray.origin.z)/ray.direction.z,this.mouseTarget);
  }

  resetSettings() {
    if (!this.active) return false;
    this.experiments.remember();
    this.settings = defaults();
    this.colors = {};
    this.game.hud.sight.resetSettings();
    this._applyTuning(tuningDefaults());
    Input.releaseDesktop();
    Input.blockMenuCarryover();
    this.game.syncMusicPause();
    this.changed();
    return true;
  }

  resetTuning(category = null) {
    if (!this.active) return;
    this.experiments.remember();
    const defaultsMap = tuningDefaults();
    const next = { ...this.tuning };
    for (const item of TUNING_SCHEMA) if (!category || item.category === category) next[item.key] = defaultsMap[item.key];
    this._applyTuning(next);
    this.changed();
  }

  _applyTuning(values) {
    const previous = this.tuning;
    const next = normalizeTuning(values,this.settings.advanced,true);
    const p = this.game.player;
    // Capacity edits preserve the live percentage without mutating authored stats.
    for (const [key, stat, field] of [
      ['maxHealth', 'maxHealth', 'health'],
      ['shieldCapacity', 'shieldMax', 'shield'],
      ['boostCapacity', 'boostCapacity', 'boost'],
    ]) {
      const oldMax = p.stats[stat] * previous[key];
      const newMax = p.stats[stat] * next[key];
      if (oldMax === newMax) continue;
      p[field] = this.settings.refill ? newMax : oldMax > 0 ? Math.min(newMax, p[field] / oldMax * newMax) : Math.min(p[field], newMax);
    }
    if (p.shield > 0) p.shieldBroken = false;
    this.tuning = next;
    this._environment();
    if (next.renderScale !== previous.renderScale) this._applyRenderScale();
  }

  _applyRenderScale() {
    const g = this.game;
    if (!g.renderer || !g.display) return;
    g._syncRenderResolution?.(true);
  }

  _readPresets() {
    try {
      const parsed = JSON.parse(localStorage.getItem(PRESET_KEY) || '{}');
      if (!parsed || typeof parsed !== 'object' || !parsed.presets || typeof parsed.presets !== 'object') return {};
      return Object.fromEntries(Object.entries(parsed.presets)
        .filter(([name, preset]) => !['__proto__', 'prototype', 'constructor'].includes(name) && preset && typeof preset === 'object'));
    } catch { return {}; }
  }

  _writePresets(presets) {
    try {
      localStorage.setItem(PRESET_KEY, JSON.stringify({ version: TUNING_VERSION, presets }));
      return true;
    } catch { return false; }
  }

  listTuningPresets() { return Object.keys(this._readPresets()).sort(); }

  saveTuningPreset(name) {
    name = String(name || '').trim().slice(0, 48);
    if (!this.active || !name || ['__proto__', 'prototype', 'constructor'].includes(name)) return false;
    const presets = this._readPresets();
    if (!Object.hasOwn(presets, name) && Object.keys(presets).length >= 50) return false;
    presets[name] = { version: TUNING_VERSION, tuning: normalizeTuning(this.tuning,true,true), colors:{...this.colors}, savedAt: new Date().toISOString() };
    if (!this._writePresets(presets)) return false;
    this.changed();
    return true;
  }

  loadTuningPreset(name) {
    if (!this.active) return false;
    const preset = this._readPresets()[name];
    if (!preset?.tuning || preset.version > TUNING_VERSION) return false;
    this.setColors(preset.colors);
    this._applyTuning(preset.tuning);
    this.changed(); return true;
  }

  deleteTuningPreset(name) {
    const presets = this._readPresets();
    if (!Object.hasOwn(presets, name)) return false;
    delete presets[name];
    if (!this._writePresets(presets)) return false;
    this.changed(); return true;
  }

  exportTuning() {
    return JSON.stringify({ kind: 'rift-pirates-testing-tuning', version: TUNING_VERSION,
      tuning: normalizeTuning(this.tuning,true,true), colors:{...this.colors}, changes: tuningChanges(this.tuning) }, null, 2);
  }

  importTuning(text) {
    if (!this.active) return false;
    try {
      const parsed = typeof text === 'string' ? JSON.parse(text) : text;
      if (parsed?.kind !== 'rift-pirates-testing-tuning' || !Number.isInteger(parsed.version)
        || parsed.version < 1 || parsed.version > TUNING_VERSION || !parsed.tuning || Array.isArray(parsed.tuning)
        || typeof parsed.tuning !== 'object') return false;
      this.setColors(parsed.colors);
      this._applyTuning(parsed.tuning);
      this.changed(); return true;
    } catch { return false; }
  }

  productionReview() {
    const changes = tuningChanges(this.tuning);
    const owners = {
      player: 'src/player/Player.js', combat: 'src/config/weapons.js + src/player/PlayerWeapon.js',
      enemy: 'src/enemies/EnemyTypes.js', visual: 'src/effects + src/core/Game.js',
      gameplay: 'src/systems',
    };
    const review = Object.fromEntries(Object.entries(changes).map(([key, value]) => {
      const item = TUNING_BY_KEY[key];
      return [key, { value, authoredDefault: item.default, operation: item.unit === '+' ? 'add' : 'multiply',
        owner: owners[item.category], description: item.description }];
    }));
    return JSON.stringify({
      notice: 'REVIEW ARTIFACT ONLY — normal game defaults were not changed.',
      generatedAt: new Date().toISOString(),
      changes: review,
      suggestedConfigModule: `// Generated for review; do not commit without translating values into their owning configs.\nexport const APPROVED_TUNING = Object.freeze(${JSON.stringify(changes, null, 2)});`,
      guidance: 'Translate approved operations into the listed owning authored configs, run normal and lab suites, review the diff, then commit normally.',
    }, null, 2);
  }

  setShip(id) {
    if (!this.active || !isPlayerShipId(id)) return;
    this.game.player.setShip(id);
    this.changed();
  }

  setAugmentRank(id, rank) {
    if (!this.active || !Object.hasOwn(UPGRADES, id) || !Number.isFinite(Number(rank))) return;
    const ranks = { ...this.game.upgrades.ranks, [id]: clamp(Math.floor(Number(rank)), 0, 50) };
    const disabled = { ...this.experiments.disabled };
    delete disabled[id];
    return this._rebuild(ranks,disabled);
  }

  applyPreset(id) {
    if (!this.active) return;
    const presets = { all: Object.keys(UPGRADES), arsenal: GUNS, empty: [],
      lightning: ['prismLance', 'teslaFork', 'fragmentation', 'rapidFire'],
      salvage: ['scrapMagnet', 'scrapYield', 'treasureMunitions', 'bulletSiphon'],
      mobility: ['dodgeDrive', 'timeDilation', 'shrapnelWake', 'kineticCapacitor'] };
    if (!Object.hasOwn(presets, id)) return;
    this._rebuild(Object.fromEntries(presets[id].map(key => [key, 1])));
  }

  _rebuild(ranks, disabled = {}) {
    const g = this.game, p = g.player;
    if (g.upgradeScreen.open || g.upgradeScreen.closing || g.director.inUpgrade) return false;
    this.experiments.remember();
    this.experiments.previous = this.experiments.build();
    this.experiments.disabled = disabled;
    g.upgrades.ranks = {};
    g.upgrades.taken.length = 0;
    for (const id of Object.keys(UPGRADES)) {
      const rank = clamp(Math.floor(ranks[id] || 0), 0, 50);
      if (!rank) continue;
      g.upgrades.ranks[id] = rank;
      for (let r = 0; r < rank; r++) g.upgrades.taken.push(id);
    }
    const s = buildAugmentStats(g.upgrades.ranks, g.xp.level);
    g.upgrades.stats = s;
    const prev = p.stats;
    p.stats = s;
    p.blocksLeft = clamp(p.blocksLeft + s.freeBlocks - prev.freeBlocks, 0, s.freeBlocks);
    p.blockCapacity = s.freeBlocks;
    for (const [field,stat,key] of [['health','maxHealth','maxHealth'],['shield','shieldMax','shieldCapacity'],
      ['boost','boostCapacity','boostCapacity']]) {
      const max = s[stat] * this.tuning[key];
      p[field] = this.settings.refill && prev[stat] !== s[stat] ? max : Math.min(p[field],max);
    }
    // Active shots, temporary effects, spent rescues and ship pose survive edits.
    this.changed('build');
    return true;
  }

  restart() {
    if (!this.active) return false;
    const phase = this.game.encounter?.phase, dummies = this.dummies.length;
    if (this.sceneId === 'boss' && phase != null) this.setBossPhase(phase + 1);
    else this.loadScene(this.sceneId);
    if (dummies) this.spawnDummies();
  }

  clearEffects() {
    if (!this.active) return false;
    this.game.fx.reset();
    this.game.damageNumbers.reset();
    this.game.player.exhaust.reset();
  }

  _disposeObject(root) {
    if (!root) return;
    const geometries = new Set(), materials = new Set();
    root.traverse(o => {
      if (o.geometry) geometries.add(o.geometry);
      for (const mat of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) materials.add(mat);
    });
    root.removeFromParent();
    geometries.forEach(g => g.dispose());
    materials.forEach(m => m.dispose()); // textures belong to the shared renderer
  }

  _disposeEncounter() {
    const enc = this.game.encounter;
    // Normal play's encounter lifecycle remains owned by LevelDirector.
    if (!this.active || !enc) return;
    for (const portal of enc.portals || []) this._disposeObject(portal.mesh);
    if (enc.portals) enc.portals.length = 0;
    enc.dispose();
    this._disposeObject(enc.group);
    this.game.encounter = null;
  }

  _disposeDummies() {
    for (const dummy of this.dummies) {
      dummy.target.alive = dummy.target.targetable = false;
      this._disposeObject(dummy.group);
    }
    this.dummies.length = 0;
  }

  loadScene(id, { introOnly = false } = {}) {
    if (!this.active || !Object.hasOwn(SCENES, id)) return;
    const g = this.game, p = g.player;
    this.inspector.selected = null;
    p.labFrozen = false;
    g.director.clearPresentation();
    g.escape.dispose();
    g._resultsFinalized = false;
    g._terminalOutcome = null;
    g.escapeMargin = null;
    g.runId = globalThis.crypto?.randomUUID?.() || `lab-${Date.now()}-${Math.random()}`;
    g._escapeCleared = false;
    g.killedBy = '';
    this._disposeDummies(); this._disposeEncounter();
    g.scheduler.clear(); g.upgradeScreen.hide(); g.resultsScreen.hide();
    // Scene replays are a new isolated experiment. Preserve the build, but
    // re-open its checkpoints without reviving stale purchase tokens.
    g.upgrades.offerCache.clear();
    g.upgrades.cancelOffer();
    clearTimeout(g.director._tcT);
    g.enemies.clear(); g.clearHazards(); g.projectiles.reset();
    g.targets.length = 0; g.projectileBlockers.length = 0;
    g.weapon.reset(); g.augmentEffects.reset(); g.targeting.reset();
    g.scrap.reset(); g.fx.reset(); g.damageNumbers.reset(); g.closeNexusRift();
    g.env.reset(); g.death.end();
    g.running = true; g.titleMode = false; g.paused = false; g._syncPauseControl();
    g.testRun = true;
    $('pauseScreen').classList.add('hidden');
    $('skipHint').classList.add('hidden'); $('nexusFade').style.opacity = '0';
    p.alive = true; p.frozen = false; p.x = 0; p.y = 1; p.vx = p.vy = p.kx = p.ky = 0;
    p.group.position.set(0, 1, 0); p.group.rotation.set(0, 0, 0); p.group.visible = p.hull.visible = true;
    p.rollT = p.rollCd = p.invuln = p.dodgeT = p.buffT = p.critBuffT = 0;
    g.ultraUltimate.reset();
    p.resetBlackArmor();
    p.boosting = false; p.exhaust.reset();
    g.camera3.reset(); g.hud.reset(); g.hud.show();
    $('boostBtn').classList.remove('hidden'); $('fireBtn').classList.remove('hidden');
    this.scoutClock = this.rockClock = 0;
    this.sceneId = id; this.dummyDamage = 0; this.damageSamples.length = 0; this.elapsed = this.tick = 0;
    this.metrics.reset();
    for (const state of introOnly ? SCENES[id].slice(0, 1) : SCENES[id]) g.director.go(state);
    if (id === 'sandbox') {
      g.env.setSpeed(5); g.env.setNexusPresence(.35);
      g.setWorldMood(0x6d44ff, 1, .78);
      g.camera3.setMode('tower');
      g.hud.clearObjective(); g.hud.el.objective.textContent = 'TESTING GROUNDS / FREE FLIGHT';
      Audio2.playGameplay(.5);
    }
    if (id === 'boss' && !introOnly) for (const eye of g.encounter.parts.eyes) eye.material.opacity = 1;
    clearTimeout(g.director._tcT);
    $('titleCard').classList.add('hidden');
    $('banner').textContent = '';
    this.restorePlayer();
    Input.reset(); Input.enabled = !g.director.intro.active;
    g.syncMusicPause();
    this.changed();
  }

  setBossPhase(phase) {
    if (!this.active || !Number.isFinite(Number(phase))) return;
    phase = clamp(Math.floor(Number(phase)), 1, 4);
    this.loadScene('boss');
    const enc = this.game.encounter;
    enc.phase = phase - 1;
    enc.bossHp = enc.maxBossHp * (1 - .25 * (phase - 1));
    enc._closeCore(); enc.ventPending = false;
    enc.attackT = 2.2; enc.artilleryT = 1.8;
    this.game.hud.setBossPhase(phase, enc.config.phaseNames[phase - 1]);
    this.changed();
  }

  clearArena() { this.loadScene('sandbox'); }

  clearProjectiles() { if (!this.active) return; this.game.projectiles.reset(); this.changed(); }

  destroyEnemies() {
    if (!this.active) return;
    for (const enemy of [...this.game.enemies.active]) if (enemy.alive) enemy.die();
    this.changed();
  }

  forceEnemyAttack() {
    if (!this.active) return;
    for (const enemy of this.game.enemies.active) if (enemy.alive) {
      enemy.fireT = 0; enemy.burstT = 0; if (enemy.special) enemy.special.t = 0;
    }
    this.changed();
  }

  /** Explicit lab-only ending preview: never a real clear or paid reward. */
  previewEnding(victory = true) {
    if (!this.active || !this.game.testRun) return false;
    const g = this.game;
    if (g._terminalOutcome) this.loadScene('sandbox');
    this.setMode('LIVE');
    this.setPanelOpen(false, { remember:false });
    g.death.end();
    g.director.clearPresentation();
    if (victory) {
      g._terminalOutcome = 'victory';
      g._escapeCleared = true;
      g.escapeMargin = null; // A preview has no measured escape margin.
      g.player.frozen = true;
      g.director.go(STATE.VICTORY);
      g.showResults({ victory: true });
    } else {
      g.player.health = 0;
      g.player.alive = false;
      g._onPlayerDeath('TEST PREVIEW');
    }
    this.changed();
    return true;
  }

  spawnEnemy(type, count = 1) {
    if (!this.active || !Object.hasOwn(ENEMY_TYPES, type)) return [];
    count = clamp(Math.floor(Number(count) || 1), 1, 10);
    const spawned = [];
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * Math.min(7, 30 / count);
      const enemy = this.game.enemies.spawn(type, x, 2 + i % 2 * 4, -40 - i % 2 * 5,
        { fx: x, fy: 2 + i % 2 * 4, fz: -32 - i % 2 * 5 });
      if (enemy) spawned.push(enemy);
    }
    this.changed(); return spawned;
  }

  spawnDummies() {
    if (!this.active) return;
    this._disposeDummies();
    this.game.targets = this.game.targets.filter(t => t.alive);
    this.dummyDamage = 0; this.damageSamples.length = 0;
    for (let i = 0; i < 3; i++) {
      const group = new THREE.Group();
      const color = [0x36ffe6, 0xc47dff, 0xffc83a][i];
      const frame = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 1.2),
        new THREE.MeshBasicMaterial({ color, wireframe: true }));
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(1.5),
        new THREE.MeshStandardMaterial({ color: 0x101425, emissive: color, emissiveIntensity: .7, metalness: .6, roughness: .25 }));
      group.add(frame, crystal); group.position.set((i - 1) * 9, 1, -30 - Math.abs(i - 1) * 4);
      this.game.scene.add(group);
      const target = new Target({ object3D: group, hp: 1e15, radius: 2.5, kind: 'enemy', label: 'IMMORTAL DAMAGE TARGET',
        onDamage: (damage, _crit, t) => {
          t.hp = t.maxHp;
          this.dummyDamage += damage;
          const sample = this.damageSamples.at(-1);
          if (sample && this.elapsed - sample.time < .1) sample.damage += damage;
          else this.damageSamples.push({ time: this.elapsed, damage });
        } });
      this.game.targets.push(target); this.dummies.push({ group, crystal, target });
    }
    this.changed();
  }

  spawnBulletPattern() {
    if (!this.active) return;
    const p = this.game.player;
    for (let i = 0; i < 19; i++) {
      if (i === 9) continue; // one deliberate safe lane
      const x = p.x + (i - 9) * 1.4;
      this.game.projectiles.fireEnemy({ x, y: p.y + Math.sin(i * .7) * 2, z: -34,
        tx: x, ty: p.y, tz: 3, speed: 18, damage: 8, radius: .55, color: '#ff8844', label: 'TEST BARRAGE' });
    }
    this.changed();
  }

  creditTestScrap(amount = 5000) {
    if (!this.active || !this.game.testRun) return false;
    this.game.scrap.wallet.credit(amount);
    this.changed();
    return true;
  }

  spawnScrap() {
    if (!this.active) return;
    const p = this.game.player;
    this.game.scrap.burst(p.x, p.y, -8, 100, 3);
    this.changed();
  }

  restorePlayer() {
    if (!this.active) return;
    const p = this.game.player;
    if (!p.alive) {
      const phase = this.game.encounter?.phase;
      if (this.sceneId === 'boss' && phase !== undefined) this.setBossPhase(phase + 1);
      else this.loadScene(this.sceneId);
      return;
    }
    p.health = p.stats.maxHealth * this.getTuning('maxHealth');
    p.shield = p.stats.shieldMax * this.getTuning('shieldCapacity');
    p.boost = p.stats.boostCapacity * this.getTuning('boostCapacity');
    p.shieldBroken = false; p.timeSinceHit = 99; p.invuln = 0;
    p.blocksLeft = p.stats.freeBlocks; p.secondWindUsed = 0;
    this.changed();
  }

  damagePlayer(amount = 25) {
    if (!this.active || !this.game.player.alive) return;
    this.bypassGod = true;
    this.game.player.invuln = 0;
    try { this.game.player.takeDamage(clamp(Number(amount) || 25, 1, 1e6), 'TEST DAMAGE'); }
    finally { this.bypassGod = false; }
    this.changed();
  }

  breakShield() {
    if (!this.active) return;
    const p = this.game.player;
    const hadShield = p.shield > 0;
    p.shield = 0; p.shieldBroken = true; p.timeSinceHit = 0; p.invuln = 0;
    if (hadShield) p.onShieldBreak?.();
    this.changed();
  }

  triggerDodge() {
    if (!this.active) return;
    this.game.player.awardDodge();
    this.game.augmentEffects.onPerfectDodge();
    this.game.heat.onPerfectDodge();
    this.game.hud.flashDodge();
    this.changed();
  }

  activateBlackArmor() {
    if (!this.active || !this.game.player.alive) return false;
    return this.game.player.activateBlackArmor();
  }

  resetBlackArmor() {
    if (!this.active) return false;
    this.game.player.resetBlackArmor();
    this.changed();
    return true;
  }

  setHeat(multiplier) {
    if (!this.active) return;
    this.game.heat.heat = (clamp(Number(multiplier) || 1, 1, 12) - 1) / 11;
    this.game.heat.idleT = 0;
    this.changed();
  }

  setXPLevel(level) {
    if (!this.active) return;
    this.game.xp.level = clamp(Math.floor(Number(level) || 1), 1, 18);
    this.game.xp.xp = 0;
    this.game.xp.next = Math.round(120 * 1.35 ** (this.game.xp.level - 1));
    this._rebuild({ ...this.game.upgrades.ranks }, this.experiments.disabled);
  }

  setBloom(value) {
    if (!this.active) return;
    this.experiments.remember();
    this.settings.bloom = value === null ? null : clamp(Number(value) || 0, 0, 1.5);
    this.changed('bloom');
    return true;
  }

  burstFX() {
    if (!this.active) return;
    const p = this.game.player;
    this.game.fx.explode(p.x, p.y + 2, -16, { count: 70, colors: ['#34ffe4', '#ba55ff', '#ff4bd1'],
      power: 16, gravity: 0, arcColor: '#34ffe4', flashColor: 0xba55ff, flashScale: 1.5 });
  }

  playWeaponSound(kind) {
    if (!this.active || !Object.hasOwn(WEAPON_AUDIO, kind)) return;
    Audio2.init(); Audio2.resume(); Audio2.playWeapon(kind);
  }

  beforeWorld(dt, rendering = false) {
    if (!this.active) return;
    const p = this.game.player;
    if (this.settings.infiniteBoost) p.boost = p.stats.boostCapacity * this.getTuning('boostCapacity');
    if (this.settings.unlimitedRolls) { p.rollCd = 0; p.boost = Math.max(p.boost, 24); }
    this.elapsed += dt;
    this.tick++;
    this.metrics.begin(p);
    if (this.sceneId === 'sandbox') {
      this.scoutClock += dt * this.tuning.spawnRate;
      this.rockClock += dt * this.tuning.asteroids;
      if (this.scoutClock >= 1) { this.scoutClock %= 1; this.game.enemies.spawnOffscreen('scout'); }
      if (this.rockClock >= 1) { this.rockClock %= 1; this.game.env.spawnAsteroid(); }
    }
    while (this.damageSamples.length && this.elapsed - this.damageSamples[0].time > 2) this.damageSamples.shift();
    for (const dummy of this.dummies) {
      if (dummy.labFrozen) continue;
      dummy.crystal.rotation.y += dt * .6;
      dummy.crystal.rotation.z += dt * .25;
    }
    if (!rendering) this.gizmos.update(this.game, this.settings);
  }

  snapshot() {
    const g = this.game, p = g.player;
    return { active: this.active, mode: this.mode, elapsed: this.elapsed, tick: this.tick, panelOpen: this.panelOpen, settings: { ...this.settings },
      tuning: { ...this.tuning }, presets: this.listTuningPresets(),
      sceneId: this.sceneId, shipId: p.shipId || PLAYER_SHIPS[0].id, ranks: { ...g.upgrades.ranks },
      phase: g.encounter?.phase === undefined ? 0 : g.encounter.phase + 1,
      hp: p.health, maxHp: p.stats.maxHealth * this.getTuning('maxHealth'),
      shield: p.shield, maxShield: p.stats.shieldMax * this.getTuning('shieldCapacity'),
      level: g.xp.level, heat: g.heat.multiplier,
      projectiles: g.projectiles.player.filter(b => b.active).length + g.projectiles.enemy.filter(b => b.active).length,
      enemies: g.enemies.countAlive(), targets: g.targets.filter(t => t.alive).length,
      fps: this.fps, dummyDamage: this.dummyDamage,
      wallet: { ...g.scrap.wallet }, economy: { ...g.upgrades.transactions },
      escape: g.escape.snapshot(),
      dps: this.damageSamples.reduce((sum, sample) => sum + sample.damage, 0) / Math.min(2, Math.max(.1, this.elapsed)),
    };
  }
}
