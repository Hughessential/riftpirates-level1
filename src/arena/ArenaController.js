import { PointLight, Scene, Vector3 } from 'three';
import { Input } from '../core/Input.js';
import { AdaptiveResolution } from '../render/AdaptiveResolution.js';
import { Simulation } from '../../shared/Simulation.js';
import { DT } from '../../shared/Flight.js';
import { validateConfig, teamForSeat } from '../../shared/Config.js';
import { held } from '../../shared/protocol.js';
import { ArenaInput } from './ArenaInput.js';
import { ArenaCamera } from './ArenaCamera.js';
import { ArenaPowers } from './ArenaPowers.js';
import { BLACK_SURFACE_LAYER } from '../render/BlackSurfacePass.js';
import { ArenaEffects } from './ArenaEffects.js';
import { ArenaAudio } from './ArenaAudio.js';
import { ArenaHUD } from './ArenaHUD.js';
import { TargetingHUD } from './targeting/TargetingHUD.js';
import { ArenaPanel } from './ArenaPanel.js';
import { ArenaSettingsMenu } from './ArenaSettingsMenu.js';
import { Environment } from './environment/Environment.js';
import { Network } from './Network.js';
import { localDefaults, qualityPreset, validLocal } from './Settings.js';
import './arena.css';

export class ArenaController {
  constructor(game) {
    this.game = game;
    this.abort = new AbortController();
    this.scene = new Scene();
    this.fill = new PointLight(0xa0e9ff, 1550, 80);
    this.scene.add(this.fill);
    this.settings = { ...localDefaults };
    this.player = {
      name: (game.runPilotName || 'Pilot').slice(0, 20),
      ship: game.save.data.selectedShip,
      classId: 'Cruiser',
      build: 'Stock',
      primary: 'Ballistic',
      secondary: 'Missile',
      team: 1,
    };
    this.solo = this.sim = new Simulation();
    this.id = 'local';
    this.sim.addPlayer(this.id, this.player);
    this.developer = this.panelOpen = true;
    this.running = this.paused = this.inspect = this.menu = this.clean = false;
    this.rig = new ArenaCamera();
    this.adaptive = new AdaptiveResolution();
    this.frames = [];
    this.inputs = new Map();
    this.speed = 1;
    this.frameMs = this.simMs = this.fps = this.accumulator = this.animationTime = this.lastEvent = 0;
  }
  get me() {
    return this.sim.find(this.id) || this.solo.find('local');
  }
  get config() {
    return this.sim.config;
  }
  get mode() {
    if (this.net && ['connecting', 'reconnecting', 'error', 'offline'].includes(this.net.status))
      return this.net.status.toUpperCase();
    return this.paused ? 'PAUSED' : this.inspect ? 'INSPECT' : this.net ? 'ONLINE' : this.running ? 'LIVE' : 'SETUP';
  }
  get pixelRatio() {
    return Math.min(this.game.display.pixelRatio, this.settings.resolution) * this.adaptive.scale;
  }
  enter() {
    const g = this.game;
    g.hud.sight.hide();
    this.previousInput = Input._enabled;
    Input.enabled = false;
    Input.reset();
    g.testing.inspector.release();
    if (g.ultraUltimate.active) g.audio.syncUltra(g.ultraUltimate.presentationTime, true);
    g.testingPanel.tools.monitor(false);
    g.testingPanel.root.inert = true;
    document.body.classList.add('inCrucible');
    this.effects = new ArenaEffects(this.scene);
    this.hud = new ArenaHUD(this);
    this.input = new ArenaInput(this);
    this.audio = new ArenaAudio(this);
    this.powers = new ArenaPowers(this);
    this.targeting = new TargetingHUD(this);
    this.panel = new ArenaPanel(this);
    this.options = new ArenaSettingsMenu(this);
    this.panel.sync();
    g._resize();
    this.syncMusic();
    // The suspended encounter may have its own pause or frame-study setting.
    // Game.syncMusicPause restores both reasons when the player goes back.
    g.audio.setMusicPaused('lab', false);
    g.audio.setMusicPaused('escape-study', false);
    window.addEventListener('pagehide', () => this.net?.disconnect(), { signal: this.abort.signal });
  }
  syncMusic() {
    this.game.audio.setMusicPaused(
      'crucible',
      this.settings.mute || (!this.options?.open && (this.paused || !this.running)),
    );
    this.game.audio.setLabMute(this.settings.mute);
    this.powers.syncAudio();
  }
  configure(patch) {
    const data = validateConfig(patch),
      local = validLocal(patch);
    const oldRatio = this.pixelRatio;
    const wasMouse = this.settings.mouse;
    if (Object.keys(data).length) {
      if (this.net) this.net.setConfig(data);
      else this.sim.setConfig(data);
    }
    if (local.quality) Object.assign(this.settings, qualityPreset(local.quality));
    else if (Object.keys(qualityPreset('High')).some((k) => k in local)) this.settings.quality = 'Custom';
    Object.assign(this.settings, local);
    if ('prediction' in local) this.panel?.targetTools?.setPrediction(local.prediction);
    this.powers.configure();
    if (!this.settings.adaptive) this.adaptive.restore();
    if (this.pixelRatio !== oldRatio) this.game._syncRenderResolution();
    if (wasMouse && !this.settings.mouse) this.input.releasePointer();
    if (local.camera) this.rig.snap = true;
    if ('mute' in local) this.syncMusic();
  }
  setPanelOpen(open) {
    this.panelOpen = open;
    if (open) this.input.releasePointer();
    else {
      this.input.navigation = false;
      document.activeElement?.blur();
    }
    this.windows.sync();
  }
  open() {
    this.clean = this.windows.hidden = false;
    this.setPanelOpen(true);
  }
  showMenu() {
    this.open();
    if (!this.running) return;
    this.menu = true;
    if (this.input.device === 'pad') this.input.navigation = true;
    if (!this.net) this.pause(true);
    this.windows.state.windows.main.mini = false;
    this.windows.sync();
    this.panel.select('Launch');
    this.panel.sync();
  }
  resume() {
    if (!this.running) return this.open();
    if (this.menu) this.pause(false);
    this.menu = false;
    this.setPanelOpen(false);
    this.panel.sync();
  }
  pause(value) {
    if (this.net || !this.running) return;
    this.paused = value;
    this.input.reset();
    this.syncMusic();
    this.panel.sync();
  }
  step() {
    if (!this.paused || this.net) return;
    this.sim.step();
    this.animationTime += DT;
    this.events();
    this.render(DT);
    this.panel.sample();
  }
  recenter() {
    this.settings.camera = 'Chase';
    this.rig.snap = true;
    this.inspect = false;
    this.panel.sync();
  }
  jump(i) {
    if (this.net) return;
    if (!this.running) {
      this.configure({ mode: 'Free Flight' });
      this.start(0);
    }
    const landmark = this.sim.world.landmarks[i === 7 ? 3 : i],
      ship = this.me;
    if (!landmark) return;
    this.targeting.endSession();
    if (ship.dead) this.sim.repair(ship.id);
    ship.position.copy(i === 7 ? landmark.position : landmark.view);
    ship.previous.copy(ship.position);
    ship.velocity.setScalar(0);
    const look = new Vector3().subVectors(i === 7 ? landmark.view : landmark.position, ship.position).normalize();
    ship.quaternion.setFromUnitVectors(new Vector3(0, 0, -1), look);
    this.rig.snap = true;
    this.effects.reset();
    this.hud.message(landmark.name.toUpperCase());
  }
  start(count = 1, template = {}) {
    if (this.net) return;
    const s = this.sim,
      c = s.config;
    for (const b of s.ships.filter((o) => o.bot)) s.removeBot(b.id);
    const total = c.mode === 'Duel' ? 1 : Math.min(count, c.mode === 'Stress' ? 23 : c.maxPlayers - 1);
    for (let i = 0; i < total; i++) {
      const options = { ...template };
      if (i || !options.name || options.name === 'Raider') delete options.name;
      options.team = teamForSeat(c, i + 1);
      if (c.equalLoadouts && c.mode === 'Duel') {
        for (const key of ['classId', 'build', 'primary', 'secondary']) options[key] = this.player[key];
      }
      s.addBot(options);
    }
    s.restart();
    this.begin();
    if (navigator.userActivation?.isActive) this.input.capture();
  }
  begin() {
    this.targeting?.endSession();
    this.powers.reset();
    this.powers.configure();
    this.game.audio.init();
    this.game.audio.resume();
    this.paused = this.menu = this.inspect = this.clean = false;
    this.running = true;
    this.accumulator = this.lastEvent = this.animationTime = 0;
    this.rig.snap = true;
    this.effects.reset();
    this.hud.reset();
    this.input.reset();
    this.setPanelOpen(false);
    this.panel.roster();
    this.panel.sync();
    this.syncMusic();
  }
  restart() {
    if (this.net) return this.net.restart();
    this.sim.restart();
    this.begin();
  }
  connect(url, room, host, count) {
    if (this.net) return;
    this.targeting?.endSession();
    this.running = this.menu = this.inspect = this.paused = false;
    this.speed = 1;
    this.input.release();
    this.powers.reset();
    this.net = new Network();
    const bots = this.config.mode === 'Duel' ? 0 : Math.min(count, this.config.maxPlayers - 2);
    this.net.connect({ url, room, host, player: this.player, config: this.config, bots });
    this.panel.sync();
    this.syncMusic();
  }
  leave() {
    this.targeting?.endSession();
    this.powers.reset();
    this.net?.disconnect();
    this.net = null;
    this.status = null;
    this.lastConfig = null;
    this.id = 'local';
    this.sim = this.solo;
    this.sim.restart();
    this.running = this.paused = this.menu = this.inspect = false;
    this.effects.reset();
    this.hud.reset();
    this.rig.snap = true;
    this.open();
    this.panel.roster();
    this.panel.sync();
    this.syncMusic();
  }
  network(dt, input) {
    const n = this.net;
    n.update(dt, input);
    if (n.sim?.find(n.id)) {
      this.sim = n.sim;
      this.id = n.id;
    }
    if (this.status !== n.status) {
      this.options.close(false);
      this.status = n.status;
      if (n.status !== 'playing') this.targeting.reset();
      if (n.status === 'playing') this.begin();
      else if (n.status !== 'finished') {
        this.running = this.menu = false;
        this.windows.state.windows.main.mini = false;
        this.open();
        this.panel.select('Launch');
        this.syncMusic();
      }
      this.panel.roster();
      this.panel.sync();
      if (n.status !== 'playing') this.panel.revealLobby();
    }
    if (this.lastConfig !== n.config) {
      this.lastConfig = n.config;
      this.panel.sync();
    }
  }
  events() {
    for (const e of this.sim.events) {
      if (e.id <= this.lastEvent) continue;
      this.lastEvent = e.id;
      this.targeting.event(e);
      if (this.powers.event(e)) continue;
      this.effects.event(e, this);
      this.hud.event(e);
      this.audio.event(e);
      if (e.target === this.id && ['shield', 'break', 'hull'].includes(e.type)) {
        this.rig.impact = e.type === 'break' ? 1.5 : 0.72;
        this.input.rumble(e.type === 'shield' ? 0.2 : 0.6);
      }
    }
  }
  update(dt, real) {
    if (document.hidden) {
      this.powers.syncAudio();
      this.audio.update(0);
      return;
    }
    this.game.audio.update(dt);
    const t0 = performance.now();
    this.frameMs = real * 1000;
    this.fps += (1 / Math.max(real, 0.001) - this.fps) * (this.frames.length ? 0.1 : 1);
    if (this.frames.length >= 360) this.frames.shift();
    this.frames.push(this.frameMs);
    if (this.adaptive.update(real, this.settings.adaptive && this.running && !this.paused))
      this.game._syncRenderResolution();
    const controls = (this.controls = this.input.poll(dt));
    const free = this.inspect || this.settings.camera === 'Spectator';
    let input = !this.running || this.menu || this.options.open || free || this.paused ? {} : controls;
    const before = this.sim.time;
    if (this.net) this.network(Math.min(0.25, real), input);
    else if (this.running && !this.paused) {
      this.accumulator += Math.min(0.25, real) * this.speed;
      while (this.accumulator >= DT) {
        this.inputs.set(this.id, input);
        this.sim.step(this.inputs);
        this.accumulator -= DT;
        input = held(input);
        this.input.pulse = {};
      }
    }
    if (this.net || !this.running || this.paused || free) this.input.pulse = {};
    this.simMs = performance.now() - t0;
    this.events();
    if (this.running && this.sim.winner) {
      this.targeting.endSession();
      this.running = this.menu = false;
      this.windows.state.windows.main.mini = false;
      this.open();
      this.panel.select('Launch');
      this.panel.sync();
      if (this.net) this.panel.revealLobby();
      this.syncMusic();
    }
    this.audio.update(dt);
    const elapsed = this.sim.winner || this.net ? dt : this.running ? Math.max(0, this.sim.time - before) : dt;
    this.animationTime += elapsed;
    this.render(elapsed, dt, Math.min(real, 0.25));
    if (t0 > (this.nextSample || 0) && (this.panelOpen || this.windows.state.pins.length)) {
      this.nextSample = t0 + 200;
      this.panel.sample();
    }
  }
  render(dt, real = dt, presentationDt = real) {
    const g = this.game,
      sim = this.sim,
      v = this.settings;
    if (this.environment?.world !== sim.world) {
      this.environment?.dispose();
      this.environment = new Environment(this.scene, sim.world);
      this.scene.traverse((o) => {
        if (o.isLight) o.layers.enable(BLACK_SURFACE_LAYER);
      });
    }
    const me = this.me;
    this.subject =
      me.dead && me.respawn < this.config.respawnDelay - 0.8 && !sim.winner ? sim.find(me.lastAttacker) || me : me;
    this.rig.update(this, this.subject, real, this.controls || {});
    this.targeting.scenarios.camera();
    const camera = this.rig.camera;
    this.fill.position.set(-16, 23, 14).applyQuaternion(this.subject.quaternion).add(this.subject.position);
    this.environment.update(camera, this.animationTime, {
      ...v,
      arenaRadius: this.config.arenaRadius,
      combatRadius: this.config.combatRadius,
    });
    this.effects.update(this, dt);
    this.powers.update(dt, presentationDt);
    const { renderer, presentation: p } = g,
      { info } = renderer;
    const auto = info.autoReset;
    info.autoReset = false;
    info.reset();
    try {
      // The HUD can borrow the clear backbuffer for a hull silhouette before the world pass.
      this.hud.draw(dt);
      if (v.bloom > 0) {
        // Borrow the already allocated HDR targets, then restore the campaign passes.
        const pass = p.renderPass,
          scene = pass.scene,
          view = pass.camera,
          black = p.blackSurfacePass,
          previousBlack = { enabled: black.enabled, scene: black.scene, camera: black.camera },
          bloom = p.bloomPass.strength;
        pass.scene = this.scene;
        pass.camera = camera;
        black.enabled = this.powers.blackPass;
        black.scene = this.scene;
        black.camera = camera;
        p.setBloom(v.bloom + this.powers.bloom);
        try {
          p.render(dt);
        } finally {
          pass.scene = scene;
          pass.camera = view;
          Object.assign(black, previousBlack);
          p.setBloom(bloom);
        }
      } else renderer.render(this.scene, camera);
    } finally {
      info.autoReset = auto;
    }
  }
  dispose() {
    this.targeting?.endSession();
    this.abort.abort();
    this.input?.release();
    this.net?.disconnect();
    this.options?.dispose();
    this.panel?.dispose();
    this.hud?.dispose();
    this.powers?.reset();
    this.audio?.dispose();
    this.effects?.dispose();
    this.environment?.dispose();
    this.scene.clear();
    const g = this.game;
    g.arena = null;
    g.audio.setMusicPaused('crucible', false);
    document.body.classList.remove('inCrucible');
    g.testingPanel.root.inert = false;
    g.testingPanel.tools.monitor(true);
    g.testingPanel.windows.sync();
    Input.reset();
    Input.enabled = this.previousInput;
    Input.blockMenuCarryover();
    g._resize();
    g.syncMusicPause();
  }
}
