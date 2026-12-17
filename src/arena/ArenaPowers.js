import { Group, Vector3 } from 'three';
import {
  BLACK_ARMOR_TUNING,
  ULTRA_TUNING_KEYS,
  ULTRA_ULTIMATE_DEFAULTS,
  hasUltraUltimateAccess,
} from '../config/abilities.js';
import { BlackArmorEffect } from '../effects/BlackArmorEffect.js';
import { UltraUltimateEffect } from '../effects/UltraUltimateEffect.js';
import { getPlayerFleetStats } from '../render/PlayerFleet.js';
import { powerSettings } from './Settings.js';

export const ARENA_SHIP_SIZE = 22;
const scale = ARENA_SHIP_SIZE / 5.8;
const read = (settings, keys) => Object.fromEntries(Object.entries(keys).map(([k, field]) => [k, settings[field]]));
const position = new Vector3(),
  velocity = new Vector3();

// Attach only the effect roots to a scaled socket. Fleet meshes, materials,
// and the suspended mission's player, effects and audio clock stay independent.
class PowerView {
  constructor(arena, model) {
    this.arena = arena;
    this.model = model;
    this.hull = model.children[0];
    this.group = new Group();
    this.effectScale = scale;
    this.group.scale.setScalar(scale);
    model.add(this.group);
    this.scene = new Group();
    arena.scene.add(this.scene);
    this.flightQuaternion = model.quaternion;
    this.ownedMaterials = new Set();
  }

  jet(x, y, z, direction, count, colors) {
    const p = this.model.position;
    position
      .set(x - p.x, y - p.y, z)
      .multiplyScalar(scale)
      .applyQuaternion(this.flightQuaternion)
      .add(p);
    this.sparks(count, colors, 0.32, direction);
  }

  explode(x, y, z, { count, sparkColors, life }) {
    position.copy(this.model.position);
    this.sparks(count, sparkColors, life);
  }

  sparks(count, colors, life, direction) {
    for (let i = 0; i < count * this.arena.settings.particles; i++) {
      velocity.randomDirection();
      if (direction) velocity.add(direction);
      velocity.multiplyScalar(18 + Math.random() * 32).applyQuaternion(this.flightQuaternion);
      this.arena.effects.emit(position, velocity, life, 0.65 + Math.random(), colors[i % colors.length], 3);
    }
  }

  update(ship, powers, dt, real) {
    this.velocity = ship.velocity;
    this.boosting = ship.boosting;
    const { armor, visual, elapsed } = powers;
    if (ship.armorTime && !this.black?.active) {
      this.black ||= new BlackArmorEffect(this, this);
      this.ultra?.restoreHull();
      this.black.activate(armor);
      if (this.ultra?.active) {
        this.black.restoreHull();
        this.ultra.coatHull();
      }
    } else if (!ship.armorTime && this.black?.active) this.black.expire();

    if (ship.ultraActive && !this.ultra?.active) {
      this.ultra ||= new UltraUltimateEffect(this, null, this.arena.rig.camera);
      this.black?.restoreHull();
      this.ultra.activate(visual);
    } else if (!ship.ultraActive && this.ultra?.active) {
      this.ultra.expire();
      if (this.black?.active) this.black.coatHull();
    }
    if (this.black?.fade) this.black.update(dt, this.arena.animationTime, armor);
    if (this.ultra?.fade) {
      for (const e of powers.events) {
        if (e.type === 'strike') this.ultra.strike(e.position, visual);
        if (e.type === 'blinkStart') this.ultra.beginTeleport(e.position, e.duration);
        if (e.type === 'blink') this.ultra.onTeleport(e.position);
      }
      this.ultra.update(real, elapsed, visual);
      this.hull.visible = !this.ultra.teleportHidden;
    }
    for (const effect of [this.black, this.ultra]) {
      if (!effect?.fade) continue;
      effect.light.distance = 18 * scale;
      effect.light.intensity *= scale ** 2;
    }
  }

  dispose() {
    this.ultra?.cancel();
    this.black?.cancel();
    this.hull.visible = true;
    const resources = this.ownedMaterials;
    for (const effect of [this.black, this.ultra]) if (effect) resources.add(effect.armorMaterial);
    if (this.black) {
      resources.add(this.black.redMaterial);
      resources.add(this.black.blueMaterial);
    }
    for (const root of [this.group, this.scene]) {
      root.removeFromParent();
      root.traverse((o) => {
        if (o.isInstancedMesh) o.dispose();
        // Three shares sprite geometry and the glow atlas.
        if (o.geometry && !o.isSprite) resources.add(o.geometry);
        if (o.material) resources.add(o.material);
      });
    }
    for (const resource of resources) resource.dispose();
  }
}

export class ArenaPowers {
  constructor(arena) {
    this.arena = arena;
    this.views = new Map();
    this.events = [];
    this.elapsed = 0;
    for (const { key, default: fallback } of powerSettings)
      arena.settings[key] = arena.game.testing.getTuning(key, fallback);
    this.configure();
  }

  get authorized() {
    return hasUltraUltimateAccess();
  }

  get flying() {
    const a = this.arena;
    return (
      a.running &&
      !a.paused &&
      !a.menu &&
      !a.options?.open &&
      !a.inspect &&
      a.settings.camera !== 'Spectator' &&
      !a.me.dead
    );
  }

  configure() {
    const { solo, settings } = this.arena;
    const ship = solo.find('local').ship;
    const dimensions = getPlayerFleetStats().find((s) => s.id === ship)?.dimensions;
    const hullLength = dimensions ? (ARENA_SHIP_SIZE * dimensions[2]) / Math.max(...dimensions) : ARENA_SHIP_SIZE;
    this.armor = read(settings, BLACK_ARMOR_TUNING);
    this.ultra = this.authorized ? read(settings, ULTRA_TUNING_KEYS) : null;
    if (this.ultra) {
      this.ultra.fieldRadius ||= hullLength * ULTRA_ULTIMATE_DEFAULTS.hullLengths;
      this.visual = {
        ...this.ultra,
        fieldRadius: this.ultra.fieldRadius / scale,
        reducedFlashing: this.ultra.reducedFlashing || settings.reducedMotion || !settings.flash,
      };
    }
    solo.powers = { armor: this.armor, ultra: this.ultra, hullLength };
  }

  request(key) {
    const a = this.arena;
    if (!this.flying) return;
    if (key === 'ultra') {
      if (!this.authorized || a.game.testingPanel.secretArmed) return;
      if (a.net) return a.hud.message('ULTRA   /   SOLO ONLY');
    }
    const remaining = key === 'armor' ? a.me.armorTime || a.me.armorCooldown : a.me.ultraCooldown;
    if (remaining)
      return a.hud.message((key === 'armor' ? 'BLACK ARMOR' : 'ULTRA') + '   /   ' + remaining.toFixed(1) + ' S');
    a.input.pulse[key] = true;
  }

  event(e) {
    const a = this.arena;
    if (e.type === 'armor') {
      if (e.source === a.id) a.audio.armor(this.armor.soundVolume);
      return true;
    }
    if (e.type === 'roll' && e.source === a.id && a.me.ultraActive) return true;
    if (!['strike', 'blinkStart', 'blink'].includes(e.type)) return false;
    if (e.source === a.id) {
      this.events.push(e);
      if (e.type === 'blink') a.rig.snap = true;
    }
    return true;
  }

  syncAudio() {
    const a = this.arena;
    this.audio?.sync(this.elapsed, document.hidden || a.paused || a.settings.mute, this.ultra?.soundVolume);
  }

  update(dt, real) {
    const a = this.arena;
    if (!a.running) return this.reset();
    this.bloom = 0;
    this.blackPass = false;
    if (a.paused) real = 0;
    if (a.me.ultraActive) {
      this.audio ||= a.game.audio.createUltraTransport();
      if (!this.audio.active) {
        this.elapsed = 0;
        this.audio.start(this.ultra.soundVolume);
      } else this.elapsed += real;
      this.syncAudio();
      if (this.events.some((e) => e.type === 'blinkStart')) this.audio.teleport(this.ultra.soundVolume);
      // A close chase camera can sit inside the campaign's full aura.
      // Fit the decorative radius to the view, never the damage field.
      const { camera, free } = a.rig;
      const extent = camera.position.distanceTo(a.me.position) * Math.tan((camera.fov * Math.PI) / 360);
      const framing = free ? 1 : Math.min(1, Math.max(0.45, extent / (scale * 17)));
      this.visual.auraSize = this.ultra.auraSize * framing;
      this.visual.lightningReach = this.ultra.lightningReach * framing;
      this.visual.effectQuality = Math.max(0.65, Math.min(1, a.adaptive.scale));
    } else if (this.audio?.active) this.audio.stop();

    for (const [id, view] of this.views) {
      if (view.model !== a.effects.ships.get(id) || a.sim.find(id)?.dead) {
        view.dispose();
        this.views.delete(id);
      }
    }
    for (const ship of a.sim.ships) {
      const model = a.effects.ships.get(ship.id);
      if (!model || ship.dead) continue;
      let view = this.views.get(ship.id);
      if (!view && (ship.armorTime || ship.ultraActive)) {
        view = new PowerView(a, model);
        this.views.set(ship.id, view);
      }
      if (!view) continue;
      view.update(ship, this, dt, real);
      if (ship === a.me) {
        this.bloom = (view.black?.fade || 0) * this.armor.bloom + (view.ultra?.fade || 0) * (this.visual?.bloom || 0);
        this.blackPass = !!view.ultra?.fade;
      }
    }
    this.events.length = 0;
  }

  reset() {
    this.arena.audio.stopArmor();
    if (this.audio?.active) this.audio.stop(true);
    this.events.length = this.elapsed = this.bloom = 0;
    this.blackPass = false;
    for (const view of this.views.values()) view.dispose();
    this.views.clear();
  }
}
