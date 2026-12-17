import * as T from 'three';
import { seedRandom } from '../../../shared/World.js';
import { apparition, backdrop, clouds, stars } from './CosmicSky.js';
import { yard } from './Shipyard.js';

const clamp = T.MathUtils.clamp;
const TAU = Math.PI * 2;
const normal = new T.Vector3(0, 0, 1),
  cameraDirection = new T.Vector3();

// Animated tracer segments ride above static structural cover. The illuminated
// ring and individual flux fragments are energy, never solid moving colliders.
function tracers(count, radius, thickness, color, random) {
  const mesh = new T.InstancedMesh(
    new T.BoxGeometry(),
    new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.78, depthWrite: false }),
    count,
  );
  const part = new T.Object3D();
  for (let i = 0; i < count; i++) {
    const angle = (TAU * i) / count;
    part.position.set(-radius * Math.sin(angle), radius * Math.cos(angle), 0);
    part.rotation.z = angle;
    part.scale.set(((0.11 + 0.86 * random()) * TAU * radius) / count, thickness, thickness);
    part.updateMatrix();
    mesh.setMatrixAt(i, part.matrix);
  }
  return mesh;
}

function arcs(region, radius, color, random) {
  const points = [];
  for (let i = 0; i < 5; i++) {
    const angle = i * 1.33;
    let prev = new T.Vector3(radius * Math.sin(angle), radius * Math.cos(angle), 0);
    for (let j = 1; j <= 17; j++) {
      const r = radius * (1 - j * 0.039 + random() * 0.066);
      const a = angle + j * 0.023 + random() * 0.063;
      const next = new T.Vector3(r * Math.sin(a), r * Math.cos(a), random() * 38);
      points.push(prev, next);
      prev = next;
    }
  }
  const mesh = new T.LineSegments(
    new T.BufferGeometry().setFromPoints(points),
    new T.LineBasicMaterial({ color, transparent: true, blending: T.AdditiveBlending, depthWrite: false }),
  );
  region.add(mesh);
  return mesh;
}

export class Environment {
  constructor(scene, world) {
    this.world = world;
    const root = (this.root = new T.Group());
    root.name = 'The Crucible • Kestrel Reach';
    scene.add(root);
    const random = seedRandom(196);
    const regions = (this.regions = world.landmarks.map((l) => {
      const group = new T.Group();
      group.name = l.name;
      group.position.copy(l.position);
      group.quaternion.copy(l.quaternion);
      group.scale.setScalar(world.scale);
      root.add(group);
      return group;
    }));
    const key = new T.DirectionalLight(0xffe4bf, 2.45);
    key.position.set(-8, 13, 5);
    const rim = new T.DirectionalLight(0x47eaff, 1.78);
    rim.position.set(9, 1, -8);
    const fill = new T.DirectionalLight(0x9e5eff, 1.17);
    fill.position.set(2, -9, 6);
    root.add(key, rim, fill, new T.HemisphereLight(0xb4bff7, 0x443371, 0.84));
    this.yard = yard(world, root);

    const uniforms = (this.uniforms = {
      grain: { value: clouds() },
      time: { value: 0 },
      parallax: { value: new T.Vector3() },
      fog: { value: 0 },
      darkness: { value: 0 },
      edge: { value: 0 },
    });
    this.sky = backdrop(uniforms);
    this.starfield = stars(10900, 28000, uniforms);
    this.dust = stars(930, 9600, uniforms, true);
    root.add(this.sky, this.starfield, this.dust);
    this.veil = [];
    for (let i = 0; i < 6; i++) {
      const wisp = apparition(uniforms, 'veil');
      wisp.position.set(560 * Math.sin(i * 1.7), 460 * Math.cos(i * 1.7), i * 334 - 835);
      wisp.scale.setScalar(2400);
      regions[4].add(wisp);
      this.veil.push(wisp);
    }
    regions[4].add(stars(850, 1350, uniforms, true));
    this.disks = [0, 6].map((index) => {
      const disk = apparition(uniforms, index === 0 ? 'heart' : 'abyss');
      disk.position.copy(world.landmarks[index].position);
      disk.scale.setScalar((index === 0 ? 1370 : 2540) * world.scale);
      root.add(disk);
      return disk;
    });

    this.rings = [];
    const ring = (zone, radius, thickness, color, tilt, spin) => {
      const mesh = tracers(96, radius, thickness, color, random);
      mesh.rotation.x = tilt;
      regions[zone].add(mesh);
      this.rings.push({ mesh, spin });
      return mesh;
    };
    ring(0, 310, 6, 0x65fff2, 0.19, 0.25);
    ring(0, 426, 4, 0xbb6aff, 0.31, -0.46);
    ring(0, 505, 8, 0x26e2cd, -0.61, 0.078);
    this.wave = ring(0, 310, 9, 0x79fff1, 0, 0.04);
    ring(3, 877, 9, 0xffb340, 1.33, 0.083);
    ring(3, 847, 6, 0x34fff5, 1.33, -0.14);
    ring(6, 782, 7, 0x8b51ff, 1.28, 0.02);
    this.bolts = [
      arcs(regions[0], 740, 0xadfff8, random),
      arcs(regions[4], 1230, 0x8be5ff, random),
      arcs(regions[1], 470, 0xffc070, random),
    ];
    this.fragments = [0, 1, 2, 6].map((zone) => {
      const count = zone === 0 ? 342 : 194;
      const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), count);
      const part = new T.Object3D();
      for (let i = 0; i < count; i++) {
        const a = TAU * random();
        const r = zone === 0 ? 398 + random() * 603 : 315 + random() * 982;
        part.position.set(r * Math.sin(a), r * Math.cos(a), (random() - 0.5) * (zone === 0 ? 500 : 1840));
        part.rotation.set(random(), random(), a);
        const w = 4 + random() ** 2 * 22;
        part.scale.set(w, w * (0.3 + random()), w * 0.73);
        part.updateMatrix();
        mesh.setMatrixAt(i, part.matrix);
        mesh.setColorAt(
          i,
          new T.Color(zone === 0 && random() > 0.63 ? 0x52eedd : random() > 0.5 ? 0x564c73 : 0x313049),
        );
      }
      regions[zone].add(mesh);
      return mesh;
    });
    // Faint distant fleet wakes and a meteor firing across the far horizon.
    const geom = new T.BoxGeometry();
    this.wakes = Array.from({ length: 5 }, (_, i) => {
      const mesh = new T.Mesh(
        geom,
        new T.MeshBasicMaterial({ color: i ? 0x7be6ff : 0xffdeab, transparent: true, depthWrite: false }),
      );
      mesh.scale.set(i ? 126 : 890, i ? 7 : 23, 6);
      mesh.rotation.z = i ? 0.13 : -0.44;
      root.add(mesh);
      return mesh;
    });
    this.localEye = new T.Vector3();
  }

  update(camera, time, settings = {}) {
    const t = settings.reducedMotion ? 0 : time;
    const u = this.uniforms;
    const pos = camera.position;
    const localDistance = (i) => pos.distanceTo(this.regions[i].position) / this.world.scale;
    u.time.value = t;
    u.fog.value = clamp((1600 - localDistance(4)) / 1120, 0, 1);
    u.darkness.value = clamp((2400 - localDistance(6)) / 1580, 0, 1);
    const radius = Math.min(settings.combatRadius || 10000, settings.arenaRadius || 10000);
    u.edge.value = clamp((pos.length() / radius - 0.83) * 6, 0, 1);
    u.parallax.value.copy(pos).multiplyScalar(-0.000002);
    this.starfield.position.copy(pos).multiplyScalar(0.998);
    this.starfield.geometry.setDrawRange(0, settings.quality === 'Low' ? 5700 : 10900);
    this.dust.position.copy(pos).multiplyScalar(0.925);
    this.yard(camera, settings);
    // Billboards follow sightlines, never the pilot's roll. Fade the core out
    // during a direct crossing so it cannot cover the entire view.
    for (const disk of this.disks) {
      cameraDirection.subVectors(pos, disk.position);
      const distance = cameraDirection.length() / disk.scale.x;
      disk.quaternion.setFromUnitVectors(normal, cameraDirection.normalize());
      disk.visible = distance > 0.035;
      disk.material.uniforms.haze.value = clamp((distance - 0.035) / 0.22, 0, 1);
    }
    this.regions[4].worldToLocal(this.localEye.copy(pos));
    for (const wisp of this.veil) {
      wisp.quaternion.setFromUnitVectors(normal, cameraDirection.subVectors(this.localEye, wisp.position).normalize());
    }
    const range = settings.drawDistance || 20000;
    for (const { mesh, spin } of this.rings) {
      mesh.rotation.z = spin * t;
      mesh.visible = mesh.parent.position.distanceToSquared(pos) < range * range;
    }
    const pulse = (t % 8) / 8;
    this.wave.scale.setScalar(1 + pulse * 4.2);
    this.wave.material.opacity = (1 - pulse) ** 3 * 0.52;
    for (let i = 0; i < this.bolts.length; i++) {
      const bolt = this.bolts[i];
      const flash = Math.max(0, Math.sin(t * 3.47 + i * 2)) ** 15;
      bolt.material.opacity = flash * (settings.flash ?? 0.7);
      bolt.visible =
        bolt.material.opacity > 0.01 &&
        settings.landmarks !== false &&
        bolt.parent.position.distanceToSquared(pos) < range * range;
      if (i !== 2) bolt.rotation.z = Math.floor(t * 1.11) * 1.64;
    }
    const detail = range * (settings.quality === 'Low' ? 0.34 : 0.4);
    for (const mesh of this.fragments) {
      mesh.rotation.z = t * (mesh === this.fragments[0] ? 0.038 : 0.004);
      mesh.visible = settings.landmarks !== false && mesh.parent.position.distanceTo(pos) < detail;
    }
    for (let i = 0; i < this.wakes.length; i++) {
      const mesh = this.wakes[i],
        a = (t % (i ? 60 : 24)) / (i ? 60 : 2);
      mesh.visible = a < 1 && !settings.reducedMotion;
      if (!mesh.visible) continue;
      const x = (a - 0.5) * 23000;
      mesh.position.set(x - 677 * i, (i ? -5530 : 8010) + (i ? 0.13 : -0.47) * x + (i % 2) * 311, -25000).add(pos);
      mesh.material.opacity = (i ? 0.71 : 0.96) * Math.sin(a * Math.PI);
    }
  }

  dispose() {
    this.root.removeFromParent();
    const resources = new Set([this.uniforms.grain.value]);
    this.root.traverse((node) => {
      if (node.isInstancedMesh) node.dispose();
      if (node.material) resources.add(node.material);
      if (node.geometry) resources.add(node.geometry);
    });
    for (const resource of resources) resource.dispose();
    this.root.clear();
  }
}
