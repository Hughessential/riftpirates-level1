import { Euler, Quaternion, Vector3 } from 'three';

export function seedRandom(seed) {
  let state = seed | 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const V = (x, y, z) => new Vector3(x, y, z);
const Q = (x = 0, y = 0, z = 0) => new Quaternion().setFromEuler(new Euler(x, y, z));
const TAU = 2 * Math.PI;
const landmarks = [
  // Center, local rotation, flight test viewpoint in local coordinates.
  ['Rift Heart', [0, 450, -450], [0.19, -0.24, 0.09], [535, -210, 1830]],
  ['Graveyard', [-2730, -470, 440], [-0.1, 0.65, -0.38], [-475, 270, 1570]],
  ['Shatterbelt', [2880, 680, 840], [0.18, -0.35, 0.42], [205, 65, 1570]],
  ['Black Anchor', [2040, -850, -3420], [0.13, -0.5, -0.08], [-380, 330, 2620]],
  ['Ghost Veil', [-3000, 1300, -3500], [-0.3, 0.82, 0.5], [100, -220, 1370]],
  ['Crown', [550, 5040, -600], [-0.4, 0.5, 0.2], [200, 125, 2190]],
  ['Abyss', [-1270, -5200, -110], [-0.5, -0.6, -0.3], [650, 400, 2180]],
];

const cell = 384;
const cellId = (x, y, z) => x + 512 * (y + z * 512);
const axes = ['x', 'y', 'z'];

/** Shared spatial hash for ship sweeps, projectiles, camera, navigation and sightlines.
 * No meshes, browser objects or GPU queries participate in the simulation. */
export class World {
  constructor({ seed = 773, density = 1, asteroidDensity = 1, landmarkScale = 1, destructible = true } = {}) {
    this.objects = [];
    this.cells = new Map();
    this.serial = 0;
    this.destroyed = new Set();
    this.health = new Map();
    this.scale = landmarkScale;
    this.destructible = destructible;
    this.landmarks = landmarks.map(([name, xyz, angles, eye]) => {
      const position = V(...xyz);
      const quaternion = Q(...angles);
      const view = V(...eye)
        .multiplyScalar(this.scale)
        .applyQuaternion(quaternion)
        .add(position);
      return { name, position, quaternion, view };
    });
    this.structures();
    this.field(seed, density, asteroidDensity);
  }

  add(zone, kind, position, quaternion, size, radius = 0, destructible = false) {
    const id = this.objects.length;
    const half = size.clone().multiplyScalar(0.5);
    const object = {
      id,
      zone,
      kind,
      position,
      quaternion,
      size,
      half,
      radius,
      destructible,
      inverse: quaternion.clone().invert(),
      stamp: -1,
    };
    this.objects.push(object);
    const r = radius || half.length();
    for (let x = Math.floor((position.x - r) / cell); x <= Math.floor((position.x + r) / cell); x++)
      for (let y = Math.floor((position.y - r) / cell); y <= Math.floor((position.y + r) / cell); y++)
        for (let z = Math.floor((position.z - r) / cell); z <= Math.floor((position.z + r) / cell); z++) {
          const key = cellId(x, y, z);
          if (!this.cells.has(key)) this.cells.set(key, []);
          this.cells.get(key).push(object);
        }
  }

  box(zone, kind, x, y, z, w, h, d, q = Q()) {
    const region = this.landmarks[zone];
    const p = V(x, y, z).multiplyScalar(this.scale).applyQuaternion(region.quaternion).add(region.position);
    this.add(zone, kind, p, region.quaternion.clone().multiply(q), V(w, h, d).multiplyScalar(this.scale));
  }

  structures() {
    // Broken coaxial gates, a natural stone arch and two orbits at the Crown.
    const ring = (zone, kind, count, radius, w, d, gaps, axis = Q(), height = 0) => {
      for (let i = 0; i < count; i++) {
        if (gaps.includes(i)) continue;
        const q = axis.clone().multiply(Q(0, 0, (i * TAU) / count));
        const p = V(0, radius, 0).applyQuaternion(q);
        this.box(zone, kind, p.x, p.y + height, p.z, ((radius * TAU) / count) * 0.948, w, d, q);
      }
    };
    ring(0, 'gate', 30, 773, 90, 170, [2, 3, 10, 12, 13, 14, 16, 17, 18, 24, 27]);
    ring(0, 'groove', 18, 612, 39, 73, [0, 1, 5, 8, 9, 10, 13, 14], Q(0.41, 0.32, 0.3));
    ring(5, 'groove', 32, 1020, 54, 90, [2, 3, 4, 5, 16, 19, 20, 22, 27], Q(1.35, 0.22));
    ring(5, 'gate', 20, 648, 85, 170, [1, 2, 3, 4, 5, 6, 7, 11, 15, 17, 18], Q(1.69, -0.4), 440);

    for (const s of [-1, 1]) {
      // Ruptured double hull. The two intact bays share a clear 260 x 240 m center.
      for (let i = 0; i < 7; i++) {
        const z = i * 260 - 820;
        if (i !== (s < 0 ? 4 : 2)) this.box(1, 'plate', 0, s * 188, z, 462, 66, 254);
        if (i !== (s < 0 ? 5 : 3)) this.box(1, 'rib', s * 207, 0, z, 80, 323, 239);
        if (i % 3 === 0) this.box(1, 'girder', s * 160, 0, z + 85, 42, 354, 52);
      }
      for (let j = -1; j <= 1; j++) this.box(1, 'engine', s * 343, 122 * j, 785, 138, 116, 383);
      this.box(1, 'plate', s * 500, -80, -490, 503, 78, 430, Q(0.17, 0.31 * s, 0.14 * s));
      this.box(1, 'gun', s * 540, 384 * s, 185, 140, 110, 233, Q(-0.3, 0.5 * s, -0.18));
      this.box(1, 'rib', s * 809, 33, -313, 189, 345, 750, Q(-0.65, 0.55 * s, 0.22));
      this.box(1, 'engine', s * 713, 291, -82, 178, 186, 252, Q(-0.58, 0.65 * s, 0.15));

      // Black Anchor. Open landing decks, lift shafts and anchor flukes.
      for (const j of [-1, 1]) {
        this.box(3, 'runway', s * 185, j * 224, 0, 209, 56, 1100);
        this.box(3, 'girder', s * 322, j * 205, 0, 66, 133, 1120);
        for (let i = -2; i <= 2; i++) {
          this.box(3, 'brace', s * 310, j * 115, i * 261, 72, 238, 58);
          this.box(3, 'brace', s * 265, j * 155, i * 261, 109, 38, 53, Q(0, 0, -s * j * 0.86));
        }
        this.box(3, 'cargo', s * 264, -117, 146 * j, 72, 86, 104);
        this.box(3, 'tower', s * 149, j * 410, 0, 138, 360, 240);
      }
      this.box(3, 'insignia', s * 190, 322, 371, 211, 198, 93);
      this.box(3, 'girder', s * 525, 0, 0, 463, 193, 177);
      this.box(3, 'reactor', s * 755, 0, 0, 207, 378, 268);
      this.box(3, 'tower', s * 756, 386, 0, 60, 496, 80);
      this.box(3, 'mast', s * 755, 707, 0, 15, 200, 19);
      this.box(3, 'girder', s * 437, -610, 0, 763, 182, 221, Q(0, 0, 0.36 * s));
      this.box(3, 'tower', s * 819, -428, 0, 155, 425, 198, Q(0, 0, -0.44 * s));
      this.box(3, 'mast', s * 163, 746, 0, 42, 365, 47);
      for (let i = 0; i < 4; i++) this.box(3, 'cargo', s * 501, -168 - i * 47, -55, 128, 46, 59);
      // Additional Ghost Veil wreckage with an open passage.
      this.box(4, 'rib', s * 349, 129 * s, 0, 118, 470, 703, Q(-0.1, 0.24 * s, -0.3));
      this.box(4, 'engine', s * 493, -67 * s, 224, 147, 141, 273, Q(0.51, 0.32, 0.45));
    }
    ring(3, 'groove', 36, 954, 89, 147, [2, 3, 9, 10, 15, 16, 24, 25, 26], Q(1.33));
    this.box(3, 'reactor', 0, -716, 0, 326, 290, 320);
    this.box(3, 'insignia', 0, 546, 89, 365, 337, 128);
    for (let i = 0; i < 12; i++) {
      const a = (TAU * i) / 12;
      this.box(
        5,
        'crystal',
        730 * Math.cos(a),
        140 * Math.sin(3 * a),
        730 * Math.sin(a),
        145,
        760 + 365 * Math.cos(2 * a),
        156,
        Q(0.28 * Math.sin(a), a, 0.16),
      );
      this.box(
        6,
        'tomb',
        960 * Math.cos(a),
        650 * Math.sin(5 * a),
        960 * Math.sin(a),
        250,
        980 + 346 * Math.sin(a),
        210,
        Q(a, 0.6, 1.25),
      );
      for (let j = 0; j < 3; j++) {
        const q = Q(0, 0, a + 0.13 * j);
        const p = V(0, 405 + 49 * Math.sin(4 * a + j), 0).applyQuaternion(q);
        this.box(2, 'basalt', p.x, p.y, 245 * j - 245, 243, 320 + 110 * Math.sin(a), 290, q);
      }
    }
    this.box(5, 'crystal', 0, 148, 0, 274, 1850, 244, Q(0.04, 0.37, 0.06));
  }

  field(seed, density, asteroidDensity) {
    const random = seedRandom(seed);
    const n = () => random() * 2 - 1;
    // A few asteroids in the central approach frame the duel, others sweep
    // diagonally through Shatterbelt, extending into the outer pursuit volume.
    const addRock = (zone, p, r) => {
      if (Math.hypot(p.x, p.y) < r + 250 || this.landmarks.some((l) => l.view.distanceTo(p) < r + 220)) return;
      if (this.blocked(p, p, r + 32)) return;
      this.add(zone, 'rock', p, Q(n() * 3, n() * 3, n() * 3), V(2 * r, 2 * r, 2 * r), r, r < 64);
    };
    if (asteroidDensity > 0) {
      for (const [x, y, z, r] of [
        [-998, -156, 1320, 128],
        [1020, 376, 1260, 82],
        [807, -420, 1290, 165],
        [-672, 545, 1607, 51],
        [-441, -331, 1721, 52],
        [492, 180, 1853, 25],
        [-1671, 601, -360, 208],
        [1322, 120, -929, 169],
      ])
        addRock(0, V(x, y, z), r);
    }
    for (let i = 0; i < 216 * asteroidDensity; i++) {
      const p = V(n() * 1940, n() * 1280, n() * 1620);
      if (Math.hypot(p.x, p.y) < 480 * this.scale) continue;
      addRock(
        2,
        p.applyQuaternion(this.landmarks[2].quaternion).add(this.landmarks[2].position),
        24 + random() ** 3 * 203,
      );
    }
    for (let i = 0; i < 185 * density; i++) {
      const a = TAU * random(),
        distance = 2370 + random() * 6090;
      const p = V(distance * Math.sin(a), n() * 1300 + 1840 * Math.sin(2 * a), distance * Math.cos(a));
      if (this.landmarks.some((l) => l.position.distanceTo(p) < 1360 * this.scale || l.view.distanceTo(p) < 400))
        continue;
      if (i % 3 === 0 && asteroidDensity > 0) addRock(7, p, 42 + random() * 169);
      else if (Math.hypot(p.x, p.y) > 500 && !this.blocked(p, p, 157)) {
        this.add(7, i % 2 ? 'plate' : 'cargo', p, Q(n() * 3, n() * 3, n() * 3), V(108 + random() * 158, 42, 123));
      }
    }
  }

  damage(id, amount) {
    if (!this.destructible || !this.objects[id]?.destructible || this.destroyed.has(id)) return false;
    const hp = (this.health.get(id) ?? 72) - amount;
    if (hp > 0) {
      this.health.set(id, hp);
      return false;
    }
    this.destroyed.add(id);
    this.health.delete(id);
    return true;
  }

  blocked(start, end, radius = 0) {
    return !!this.sweep(start, end, radius, true);
  }

  sweep(start, end, radius = 0, any = false) {
    const serial = ++this.serial;
    const delta = segment.subVectors(end, start);
    let nearest = null;
    // Traverse one segment at a time, bounding the number of cells on long diagonal rays.
    const steps = Math.max(1, Math.ceil(delta.length() / cell));
    let x0 = start.x,
      y0 = start.y,
      z0 = start.z;
    for (let i = 1; i <= steps; i++) {
      const x1 = start.x + (delta.x * i) / steps,
        y1 = start.y + (delta.y * i) / steps,
        z1 = start.z + (delta.z * i) / steps;
      const maxX = Math.floor((Math.max(x0, x1) + radius) / cell);
      const maxY = Math.floor((Math.max(y0, y1) + radius) / cell);
      const maxZ = Math.floor((Math.max(z0, z1) + radius) / cell);
      for (let x = Math.floor((Math.min(x0, x1) - radius) / cell); x <= maxX; x++)
        for (let y = Math.floor((Math.min(y0, y1) - radius) / cell); y <= maxY; y++)
          for (let z = Math.floor((Math.min(z0, z1) - radius) / cell); z <= maxZ; z++) {
            const objects = this.cells.get(cellId(x, y, z));
            if (!objects) continue;
            for (const object of objects) {
              if (object.stamp === serial || this.destroyed.has(object.id)) continue;
              object.stamp = serial;
              const hit = intersect(start, delta, object, radius);
              if (!hit) continue;
              if (any) return hit;
              if (!nearest || hit.t < nearest.t) nearest = hit;
            }
          }
      if (nearest && nearest.t <= i / steps) return nearest;
      x0 = x1;
      y0 = y1;
      z0 = z1;
    }
    return nearest;
  }
}

// Scratch values never escape. Hits own their position and normal.
const segment = V(),
  local = V(),
  dir = V();
function intersect(start, delta, object, radius) {
  local.subVectors(start, object.position);
  if (object.radius) {
    const r = object.radius + radius;
    const c = local.lengthSq() - r * r,
      a = delta.lengthSq(),
      b = local.dot(delta);
    if (c > 0 && (!a || b >= 0 || b * b < a * c)) return null;
    const t = c <= 0 ? 0 : (-b - Math.sqrt(b * b - a * c)) / a;
    if (t > 1) return null;
    const normal = local.clone().addScaledVector(delta, t).normalize();
    if (normal.lengthSq() === 0) normal.x = 1;
    return { object, t, normal, point: object.position.clone().addScaledVector(normal, r) };
  }
  // Local slab test against the expanded oriented box. Ship hulls get
  // conservative square corners, projectile rays use the exact faces.
  local.applyQuaternion(object.inverse);
  dir.copy(delta).applyQuaternion(object.inverse);
  let lo = 0,
    hi = 1,
    axis = 'x',
    sign = 1,
    depth = Infinity;
  for (const a of axes) {
    const limit = object.half[a] + radius,
      v = dir[a],
      x = local[a];
    if (Math.abs(x) > limit && v * x >= 0) return null;
    if (lo === 0 && limit - Math.abs(x) < depth) {
      depth = limit - Math.abs(x);
      axis = a;
      sign = x >= 0 ? 1 : -1;
    }
    if (v === 0) continue;
    const t1 = (-limit - x) / v,
      t2 = (limit - x) / v;
    if (Math.min(t1, t2) > lo) {
      lo = Math.min(t1, t2);
      axis = a;
      sign = v > 0 ? -1 : 1;
    }
    hi = Math.min(hi, Math.max(t1, t2));
    if (lo > hi) return null;
  }
  const normal = V();
  normal[axis] = sign;
  normal.applyQuaternion(object.quaternion);
  const point = start.clone().addScaledVector(delta, lo);
  if (lo === 0) point.addScaledVector(normal, depth);
  return { object, t: lo, point, normal };
}
