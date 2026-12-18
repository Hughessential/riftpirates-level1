import * as T from 'three';
import { ARENA_SHIP_SIZE } from './ArenaPowers.js';
import { createPlayerShip } from '../render/PlayerFleet.js';

const prism = new T.Color(),
  twist = new T.Quaternion();
const spectrum = [0x9055ff, 0x32ceff, 0x49ffe2, 0xffeb64, 0xff537f, 0xdd47ff];
const colors = {
  Ballistic: 0xffba47,
  Plasma: 0xaf65ff,
  Scatter: 0xff4876,
  Beam: 0x35ffd2,
  Railgun: 0x57bfff,
  Missile: 0xff5926,
};
const pos = new T.Vector3(),
  v = new T.Vector3(),
  z = new T.Vector3(0, 0, 1);
const q = new T.Quaternion(),
  inverse = new T.Quaternion(),
  tint = new T.Color();
const part = new T.Object3D();
const rand = Math.random;

// Paired leading-edge mounts in arena metres, mirrored across the hull.
const reverseMounts = {
  'rift-talon': [6, 0, 1.4],
  'void-corsair': [8.6, -1.8, 0.4],
  'neon-wraith': [4.5, -0.9, 0.2],
  'black-manta': [4.6, -0.1, -3.1],
  'gold-revenant': [8, -2, 1.7],
  'star-vandal': [6, -0.55, -1.5],
};
const exhaust = new T.Color(), tail = new T.Color();
const up = new T.Vector3(0, 1, 0), nozzle = new T.Vector3();

function hover(model, motion, speed, s, dt) {
  // Integrate phase so live speed changes never jump to a different pose.
  motion.phase += dt * s.hoverSpeed;
  const idle = 1 - T.MathUtils.smoothstep(speed, 0, 18);
  motion.hover = T.MathUtils.damp(motion.hover, idle, idle < motion.hover ? 10 : 3, dt);
  const amount = motion.hover * s.hoverIntensity;
  if (!s.idleHover || s.reducedMotion || amount < 0.001) return;
  const t = motion.phase, tilt = amount * s.hoverTilt;
  model.translateY(amount * (0.31 * Math.sin(t * 1.57) + 0.09 * Math.sin(t * 2.39)));
  model.rotateX(tilt * (0.014 * Math.sin(t * 1.19) + 0.004 * Math.sin(t * 3.61)));
  model.rotateZ(tilt * (0.021 * Math.cos(t * 1.33) + 0.005 * Math.sin(t * 2.83)));
}

class Batch {
  constructor(root, geometry, count, alpha = 1, wireframe = false) {
    const additive = alpha < 1;
    this.mesh = new T.InstancedMesh(
      geometry,
      new T.MeshBasicMaterial({
        transparent: additive,
        opacity: alpha,
        wireframe,
        depthWrite: !additive,
        blending: additive ? T.AdditiveBlending : T.NormalBlending,
      }),
      count,
    );
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    root.add(this.mesh);
  }
  put(p, orientation, x, y, d, color, gain = 1) {
    const mesh = this.mesh;
    if (mesh.count >= mesh.instanceMatrix.count) return;
    part.position.copy(p);
    part.quaternion.copy(orientation);
    part.scale.set(x, y, d);
    part.updateMatrix();
    mesh.setMatrixAt(mesh.count, part.matrix);
    mesh.setColorAt(mesh.count++, tint.set(color).multiplyScalar(gain));
  }
  finish() {
    const m = this.mesh;
    m.visible = m.count > 0;
    if (!m.visible) return;
    m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
  }
  dispose() {
    const m = this.mesh;
    m.dispose();
    m.geometry.dispose();
    m.material.dispose();
  }
}

export class ArenaEffects {
  constructor(scene) {
    this.root = new T.Group();
    scene.add(this.root);
    this.ships = new Map();
    this.solid = new Batch(this.root, new T.BoxGeometry(), 5500);
    this.glow = new Batch(this.root, new T.BoxGeometry(), 2100, 0.24);
    this.rings = new Batch(this.root, new T.TorusGeometry(1, 0.025, 4, 32), 128, 0.75);
    this.spheres = new Batch(this.root, new T.IcosahedronGeometry(1, 1), 110, 0.17, true);
    this.batches = [this.solid, this.glow, this.rings, this.spheres];
    this.bits = Array.from({ length: 2200 }, () => ({
      p: new T.Vector3(),
      velocity: new T.Vector3(),
      q: new T.Quaternion(),
      life: 0,
    }));
    this.cursor = this.active = 0;
    this.flares = [];
    this.start = new T.Vector3();
  }
  reset() {
    this.bits.forEach((b) => (b.life = 0));
    this.flares.length = 0;
    for (const model of this.ships.values()) model.userData.motion.reverse = 0;
  }
  emit(p, velocity, life, size, color, gain = 1) {
    const b = this.bits[this.cursor++ % this.bits.length];
    b.p.copy(p);
    b.velocity.copy(velocity);
    b.q.random();
    b.life = b.duration = life;
    b.size = size;
    b.color = color;
    b.gain = gain;
  }
  event(e, a) {
    if (e.position.distanceToSquared(a.me.position) > 9000 ** 2) return;
    if (e.type === 'voidImpact') {
      const strength = a.powers.ultra?.impactEffects || 0;
      const count = strength * a.settings.particles * (a.powers.visual?.reducedFlashing ? 6 : 18);
      for (let i = 0; i < count; i++) {
        v.randomDirection().multiplyScalar(35 + 75 * rand());
        this.emit(e.position, v, 0.15 + rand() * 0.18, 1.7, spectrum[i % spectrum.length], 4);
      }
      return;
    }
    const big = e.type === 'kill' || e.type === 'destroy',
      shot = e.type === 'fire';
    const color = e.critical
      ? 0xffed55
      : e.type === 'shield' || e.type === 'break'
        ? 0x5fe6ff
        : big
          ? 0xff6327
          : colors[e.weapon] || 0xff9243;
    const life = big ? 1.05 : e.type === 'fire' ? (e.end ? 0.14 : 0.08) : e.type === 'pulse' ? 1.8 : 0.36;
    if (this.flares.length < 160 || big) this.flares.push({ e, age: 0, life, color, big });
    if (shot || e.type === 'pulse' || e.type === 'spawn') return;
    const density = a.settings.particles * (e.position.distanceToSquared(a.me.position) > 1000 ** 2 ? 0.38 : 1);
    for (let i = 0; i < (big ? 130 : 14) * density; i++) {
      const metal = big && i % 4 === 0;
      v.randomDirection().multiplyScalar((big ? 155 : 67) * (0.16 + rand()));
      this.emit(
        e.position,
        v,
        (big ? 0.5 : 0.08) + rand() * (big ? 0.95 : 0.24),
        (big ? 5 : 1.6) * (0.25 + rand()),
        metal ? 0x443358 : i % 3 ? color : 0xfff2c1,
        metal ? 1 : 3,
      );
    }
  }
  segment(start, end, width, color) {
    v.subVectors(end, start);
    const len = v.length();
    if (!len) return;
    q.setFromUnitVectors(z, v.normalize());
    pos.lerpVectors(start, end, 0.5);
    this.solid.put(pos, q, width, width, len, 0xfffffc, 3);
    this.glow.put(pos, q, width * 3, width * 3, len, color, 4);
    this.glow.put(pos, q, width * 6, width * 6, len, color, 1.3);
  }
  voidShot(head, direction, width, length, trail, age, id, reduced, beam = false) {
    // Match the original Void Beam's hue cycle and traveling cross-shaped glints.
    const hue = (age * (reduced ? 0.16 : 0.8) + id * 0.137) % 1;
    q.setFromUnitVectors(z, direction);
    pos.copy(head).addScaledVector(direction, -length * 0.5);
    this.solid.put(pos, q, width, width, length, prism.setHSL(hue, 0.95, 0.58), 2.4);
    this.glow.put(pos, q, width * 2.1, width * 2.1, length, prism, 2.8);
    if (!beam) {
      const glint = (((age * 2.1 + id * 0.31) % 1) - 0.5) * length * 0.7;
      pos.addScaledVector(direction, glint);
      twist.setFromAxisAngle(z, age * 0.5).premultiply(q);
      this.solid.put(pos, twist, width * 3, width * 0.13, length * 0.07, prism.setHSL(hue + 0.72, 0.55, 0.8), 2.4);
      this.solid.put(pos, twist, width * 0.13, width * 2.4, length * 0.07, prism.setHSL(hue + 0.37, 1, 0.55), 2.4);
    }
    if (!trail) return;
    const step = trail / spectrum.length;
    for (let i = 0; i < spectrum.length; i++) {
      pos.copy(head).addScaledVector(direction, -(i + 0.5) * step);
      const size = width * (beam ? 1.65 : 1.8 - 0.24 * i);
      this.glow.put(pos, q, size, size, step * 1.05, spectrum[i], reduced ? 2 : 5);
    }
  }
  reverseJets(ship, model, power, s, time, dt, far) {
    const [x, y, mount] = reverseMounts[ship.ship];
    const r = model.quaternion;
    exhaust.set(s.reverseColor);
    tail.copy(exhaust).offsetHSL(0.1, 0, 0);
    const gain = power * s.reverseIntensity;
    const width = 0.85 * Math.sqrt(gain);
    const length = 13 * power * s.reverseLength * (0.96 + 0.04 * Math.sin(time * 53));
    const steps = far ? 2 : 5;
    const depth = length / steps;
    const cyan = exhaust.getHex(), blue = tail.getHex();
    for (const side of [-1, 1]) {
      // A slight outward cant keeps the paired jets clear of the nose.
      nozzle.set(side * x, y, mount).applyQuaternion(r).add(model.position);
      q.setFromAxisAngle(up, -side * 0.18).premultiply(r);
      for (let i = 0; i < steps; i++) {
        const f = i / steps, w = width * (1 - 0.85 * f);
        const color = f < 0.45 ? exhaust : tail;
        pos.set(0, 0, -(i + 0.5) * depth).applyQuaternion(q).add(nozzle);
        this.solid.put(pos, q, w, w, depth * 1.03, i ? color : 0xffffff, 2 * gain);
        this.glow.put(pos, q, w * 1.9, w * 1.9, depth * 1.1, color, 1.6 * gain);
        this.glow.put(pos, q, w * 3, w * 3, depth * 1.15, tail, 0.65 * gain);
      }
      if (far || !dt) continue;
      const count = Math.floor(rand() + dt * 100 * power * s.particles * s.reverseDensity);
      for (let i = 0; i < count; i++) {
        v.set((rand() - 0.5) * 26, (rand() - 0.5) * 26, -length * (5 + rand() * 4))
          .applyQuaternion(q)
          .add(ship.velocity);
        this.emit(nozzle, v, 0.16 + rand() * 0.08, width * (0.5 + rand() * 0.65), rand() < 0.5 ? cyan : blue, 2 * gain);
      }
    }
  }
  update(a, dt) {
    const { sim, settings: s, rig } = a;
    this.batches.forEach((b) => (b.mesh.count = 0));
    for (const [id, model] of this.ships) {
      if (model.userData.shipId !== sim.find(id)?.ship) {
        model.removeFromParent();
        this.ships.delete(id);
      }
    }
    for (const ship of sim.ships) {
      const p = ship.position,
        r = ship.quaternion;
      let model = this.ships.get(ship.id);
      if (!model) {
        model = createPlayerShip(ship.ship, { size: ARENA_SHIP_SIZE, castShadow: false, receiveShadow: false });
        if (!model) continue;
        model.userData.motion = { phase: rand() * 100, hover: 0, reverse: 0 };
        this.ships.set(ship.id, model);
        this.root.add(model);
      }
      model.position.copy(p);
      model.quaternion.copy(r);
      model.visible = !ship.dead && (rig.free || a.subject !== ship || !rig.hideHull);
      const motion = model.userData.motion;
      if (ship.dead) {
        motion.reverse = 0;
        continue;
      }
      if (s.hitboxes || (ship.protection > 0 && ship !== a.me))
        this.spheres.put(p, r, 11, 11, 11, s.hitboxes ? 0xaaff22 : 0x62ecff, 3);
      if (s.ai && ship.bot) this.segment(p, ship.nav, 0.6, 0xffe749);
      const speed = ship.velocity.length();
      hover(model, motion, speed, s, dt);
      const target = sim.winner ? 0 : ship.reverseThrust || 0;
      const rising = target > motion.reverse;
      motion.reverse = T.MathUtils.damp(motion.reverse, target, rising ? 22 : 12, dt);
      if (!model.visible) continue;
      const boost = ship.boosting, orientation = model.quaternion;
      const far = p.distanceToSquared(rig.camera.position) > 1800 ** 2;
      const reverse = s.reverseThrusters && s.reverseIntensity && s.reverseLength ? motion.reverse : 0;
      if (reverse > 0.01 && model.children[0].visible) {
        const ignition = rising ? (target - reverse) * reverse * s.flash : 0;
        this.reverseJets(ship, model, reverse + ignition, s, a.animationTime, dt, far);
      }
      const rear = boost ? 1 : 1 - 0.9 * reverse;
      const heat = boost ? 1 : Math.min(1, speed / 240);
      const color = boost ? 0xff4811 : ship.rolling ? 0xd837ff : 0x36efff;
      const length = (boost ? 25 : 1.6 + heat * 4.4) * s.trails * rear;
      const flicker = 0.93 + 0.07 * Math.sin(a.animationTime * 76);
      if (length > 0)
        for (const side of [-1, 1]) {
          // Step down the cross-section of the hot core along the exhaust axis.
          const count = boost && !far ? 6 : 2;
          for (let i = 0; i < count; i++) {
            const f = i / count,
              width = (1 - f * 0.88) * flicker * Math.sqrt(rear);
            const depth = (length * flicker) / count;
            pos
              .set(side * 2.8, 0, 6 + (i + 0.5) * depth)
              .applyQuaternion(orientation)
              .add(model.position);
            this.solid.put(pos, orientation, width, width, depth * 1.04, boost ? (f < 0.5 ? 0xffcf70 : 0xff460d) : 0x9dffff, 1.7);
            this.glow.put(pos, orientation, 2.2 * width, 2.2 * width, depth * 1.18, color, 2.5);
            this.glow.put(pos, orientation, 3.3 * width, 3.3 * width, depth * 1.26, color, 1.1);
          }
          if (!far && heat * rear > 0.1 && dt > 0) {
            pos
              .set(side * 2.8, 0, 7)
              .applyQuaternion(orientation)
              .add(model.position);
            for (let i = 0; i < Math.floor(rand() + dt * (boost ? 145 : 42) * s.particles * rear); i++) {
              v.set((rand() - 0.5) * 5, (rand() - 0.5) * 5, 24 + rand() * 30).applyQuaternion(orientation);
              this.emit(
                pos,
                v,
                s.trails * (boost ? 0.38 : 0.14) * (0.65 + rand() * 0.5),
                0.65 + rand() * 0.76,
                color,
                2,
              );
            }
          }
        }
      if (!far) {
        v.copy(ship.velocity).applyQuaternion(inverse.copy(r).invert());
        if (Math.abs(v.x) + Math.abs(v.y) > 55) {
          v.z = 0;
          v.normalize().multiplyScalar(-1);
          pos.copy(v).multiplyScalar(8).applyQuaternion(r).add(p);
          q.setFromUnitVectors(z, v.applyQuaternion(r));
          this.glow.put(pos, q, 1.6, 1.6, 7, 0xff9d26, 5);
        }
      }
    }
    for (const p of sim.projectiles) {
      const missile = p.weapon === 'Missile',
        plasma = p.weapon === 'Plasma';
      // Near-camera streaks may cross the chase camera. Cap their angular
      // width and length so one passing round cannot wash out the whole HUD.
      const depth = rig.camera.position.distanceTo(p.position);
      const color = colors[p.weapon],
        width = Math.min(depth * 0.012, plasma ? 10 : missile ? 3.5 : p.weapon === 'Scatter' ? 2.7 : 2);
      const len = Math.min(depth * 0.24, plasma ? 14 : missile ? 19 : p.weapon === 'Scatter' ? 10 : 23);
      if (p.ultra) {
        const trail = Math.min(depth * 0.8, len * 3 * s.ultraProjectileTrails);
        this.voidShot(
          p.position,
          v.copy(p.velocity).normalize(),
          width * 1.3,
          len,
          trail,
          sim.time - p.launched,
          p.id,
          a.powers.visual.reducedFlashing,
        );
        if (s.hitboxes) this.spheres.put(p.position, q, p.radius, p.radius, p.radius, 0xffb331, 3);
        continue;
      }
      q.setFromUnitVectors(z, v.copy(p.velocity).normalize());
      this.solid.put(p.position, q, width, width, len, missile ? 0xff4218 : 0xfffbee, 3);
      this.glow.put(p.position, q, width * 2, width * 2, len * 1.25, color, 4.3);
      pos.copy(p.position).addScaledVector(v, -len * 1.05);
      this.glow.put(pos, q, width, width, len * 2.8, color, 2);
      if (plasma) this.rings.put(p.position, q, width, width, width, color, 3);
      if (missile) {
        this.solid.put(p.position, q, width * 2.2, width * 0.32, len * 0.52, 0xff8326);
        this.solid.put(p.position, q, width * 0.32, width * 2.2, len * 0.52, 0xff8326);
      }
      if (s.hitboxes) this.spheres.put(p.position, q, p.radius, p.radius, p.radius, 0xffb331, 3);
      if (missile && dt && rand() < s.particles) this.emit(pos, v.multiplyScalar(-48), 0.37, width * 0.76, color, 2);
    }
    let keep = 0;
    for (const f of this.flares) {
      if (f.age > f.life) continue;
      const { e, big, color } = f,
        t = f.age / f.life,
        power = (1 - t) * s.flash;
      const ship = sim.find(e.source);
      if (e.type === 'fire') {
        const cockpit = e.source === a.id && rig.hideHull && !rig.free;
        if (e.end) {
          this.start.copy(e.position);
          if (cockpit && ship) this.start.add(pos.set(1, -1.4, -5).applyQuaternion(ship.quaternion));
          const width = (e.weapon === 'Beam' ? 0.55 : 1.25) * (1 - t) * (cockpit ? 0.25 : 1);
          if (e.ultra)
            this.voidShot(
              e.end,
              v.subVectors(e.end, this.start).normalize(),
              width,
              this.start.distanceTo(e.end),
              s.ultraProjectileTrails && this.start.distanceTo(e.end),
              f.age,
              e.id,
              a.powers.visual.reducedFlashing,
              true,
            );
          else this.segment(this.start, e.end, width, color);
        }
        if (ship && !cockpit) {
          pos.set(0, 0, -12).applyQuaternion(ship.quaternion).add(e.position);
          this.glow.put(pos, ship.quaternion, 2.5, 2.5, 4, color, power * 3);
        }
      } else {
        const size = e.type === 'pulse' ? t * 1200 : big ? 9 + Math.sqrt(t) * 115 : 12 + 23 * t;
        const rotation = ship?.quaternion || rig.camera.quaternion;
        const local = e.target === a.id && !big;
        this.rings.put(e.position, rotation, size, size, size, color, power * (local ? 0.65 : 3));
        if (big || e.type === 'shield' || e.type === 'break') {
          const r = big ? size * 0.59 : e.type === 'break' ? size : 13;
          this.spheres.put(e.position, rotation, r, r, r, color, power * (local ? 2 : 5));
        }
        if (big) {
          this.glow.put(e.position, rotation, size * 1.8, size * 0.6, size * 0.6, color, power * 2);
          this.glow.put(e.position, rotation, size * 0.4, size * 0.4, size * 0.4, 0xffdf81, power * 4);
        }
      }
      f.age += dt;
      this.flares[keep++] = f;
    }
    this.flares.length = keep;
    this.active = 0;
    for (const b of this.bits) {
      if (b.life <= 0) continue;
      this.active++;
      b.p.addScaledVector(b.velocity, dt);
      const size = Math.min((b.size * b.life) / b.duration, rig.camera.position.distanceTo(b.p) * 0.017);
      this.solid.put(b.p, b.q, size, size, size, b.color, b.gain);
      b.life -= dt;
    }
    for (const batch of this.batches) batch.finish();
  }
  dispose() {
    for (const b of this.batches) b.dispose();
    this.ships.clear();
    this.root.removeFromParent();
    this.root.clear();
    this.reset();
  }
}
