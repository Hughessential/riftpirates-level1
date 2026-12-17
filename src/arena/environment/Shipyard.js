import * as T from 'three';
import { seedRandom } from '../../../shared/World.js';

const ink = 0x19192f,
  beam = 0x383962,
  armor = 0x596391,
  enamel = 0x8a99bb,
  yellow = 0xffae29,
  gold = 0xc9883a,
  purple = 0x7c54c9,
  blue = 0x56f7fb,
  ember = 0xff6b28,
  white = 0xfff2bd;

// Panel coordinates are proportions of a collider in its own orientation.
// Each component contributes to a regional material batch, never its own draw.
function plates(o, add, random) {
  const { kind, zone } = o;
  const accent = zone === 1 ? ember : zone === 5 ? yellow : zone === 6 ? purple : blue;
  const wash = zone === 1 ? 0x86413d : zone === 3 ? gold : zone === 5 ? 0x66c5de : purple;
  const body =
    kind === 'crystal'
      ? 0x5b54a9
      : kind === 'tomb'
        ? 0x201537
        : kind === 'cargo'
          ? 0x8a533a
          : kind === 'girder'
            ? beam
            : ink;
  add(body, 0, 0, 0, 1, kind === 'crystal' ? 0.89 : 1, 1);
  for (const s of [-1, 1]) {
    if (kind === 'crystal' || kind === 'tomb') {
      const c = kind === 'crystal';
      add(c ? 0x6eceec : 0x332051, s * 0.363, 0, 0, 0.296, c ? 0.87 : 0.923, 1.035);
      add(c ? 0x4776bc : 0x301941, 0, 0, s * 0.49, 0.84, c ? 0.86 : 0.96, 0.086);
      if (c) {
        for (let i = 0; i < 5; i++)
          add(i % 2 ? 0x60cbe1 : 0x66abde, 0, s * (0.453 + i * 0.013), 0, 0.9 - i * 0.18, 0.014, 0.9 - i * 0.18);
        for (let i = -3; i <= 3; i++) {
          const h = random() * 0.41;
          add(i % 2 ? 0x837de2 : 0x8ccfea, i * 0.106, h * 0.5 - 0.25, s * 0.542, 0.079, h, 0.03);
          add(0xc7ffff, i * 0.106, h - 0.25, s * 0.544, 0.052, 0.009, 0.04, 1);
        }
      }
      for (const j of [-1, 1]) {
        add(c ? 0x686db3 : ink, s * 0.47, j * 0.033, s * 0.41, 0.16, 0.91, 0.22);
        add(c ? gold : beam, 0, s * 0.362, 0, 1.19, 0.027, 1.18);
        add(c ? 0x977dee : 0x232144, s * 0.405, 0, j * 0.527, 0.096, 0.77, 0.024);
      }
      add(c ? 0x5df2ff : purple, 0, 0, s * 0.562, 0.041, 0.724, 0.019, 1);
      add(c ? 0xc8ffff : purple, 0, s * 0.31, 0, 1.15, 0.006, 1.15, 1);
      continue;
    }
    if (kind === 'gate' || kind === 'groove') {
      add(beam, s * 0.414, 0, 0, 0.135, 1.08, 1.04);
      add(wash, s * 0.393, 0, 0, 0.038, 1.12, 1.093);
      add(armor, 0, s * 0.475, 0, 0.67, 0.16, 0.61);
      add(wash, 0, s * 0.47, s * 0.39, 0.54, 0.18, 0.12);
      add(zone === 0 ? 0x33ffdb : accent, 0, s * 0.568, 0, 0.62, 0.028, 0.07, 1);
      add(accent, 0, 0, s * 0.506, 0.97, 0.084, 0.02, 1);
      add(wash, 0, 0, s * 0.53, 0.284, 0.69, 0.048);
      add(ink, 0, 0, s * 0.564, 0.195, 0.43, 0.03);
      add(white, 0, 0, s * 0.594, 0.081, 0.22, 0.038, 1);
      for (let j = -1; j <= 1; j++) add(armor, 0.26 * j, s * 0.345, -s * 0.486, 0.2, 0.18, 0.069);
      continue;
    }
    if (kind === 'insignia') {
      add(gold, s * 0.449, 0, 0, 0.07, 1.02, 1.04);
      continue;
    }
    if (kind === 'runway') {
      add(beam, 0, s * 0.46, 0, 0.97, 0.11, 0.99);
      for (let i = -7; i <= 7; i++) {
        add(i % 2 ? armor : beam, 0, s * 0.517, i * 0.063, 0.62, 0.04, 0.059);
        add(yellow, 0.38, s * 0.532, i * 0.063, 0.029, 0.08, 0.044, 1);
        add(blue, -0.38, s * 0.532, i * 0.063, 0.02, 0.08, 0.034, 1);
      }
      add(gold, 0, 0, s * 0.505, 0.89, 0.79, 0.022);
      add(white, 0, 0, s * 0.52, 0.78, 0.13, 0.016, 1);
      continue;
    }
    const high = ['tower', 'mast', 'reactor', 'brace', 'rib'].includes(kind);
    if (high) {
      add(beam, s * 0.48, 0, 0, 0.13, 0.94, 0.75);
      add(kind === 'reactor' ? gold : armor, 0, s * 0.355, 0, 1.12, 0.109, 1.106);
      add(accent, 0, s * 0.283, 0, 1.13, 0.013, 1.13, 1);
      for (let i = -1; i <= 1; i++) {
        add(i === 0 ? beam : armor, 0.267 * i, 0, s * 0.49, 0.231, 0.51, 0.065);
        add(accent, 0.267 * i, 0, s * 0.531, 0.054, kind === 'reactor' ? 0.45 : 0.162, 0.019, 1);
      }
      if (kind === 'rib') {
        for (let i = 0; i < 11; i++) {
          add(i % 3 ? beam : armor, s * 0.55, (i - 5) * 0.071, 0.09, 0.068, 0.041, 0.34 + random() * 0.28);
          if (random() > 0.44) add(i % 2 ? white : accent, s * 0.59, (i - 5) * 0.071, 0.136, 0.018, 0.019, 0.12, 1);
        }
        add(ink, s * 0.55, 0.16, -0.31, 0.18, 0.41, 0.17);
        add(gold, s * 0.58, -0.17, -0.31, 0.13, 0.26, 0.09);
      }
      continue;
    }
    add(kind === 'cargo' ? gold : beam, s * 0.39, 0, 0, 0.107, 1.1, 1.073);
    add(armor, 0, s * 0.448, 0, 0.91, 0.18, 0.957);
    add(wash, 0, s * 0.471, s * 0.38, 0.83, 0.17, 0.056);
    add(beam, 0, s * 0.296, s * 0.492, 0.85, 0.234, 0.059);
    add(accent, 0, s * 0.301, s * 0.541, 0.46, 0.046, 0.047, 1);
    if (kind === 'engine') {
      add(gold, 0, 0, s * 0.483, 1.02, 1.02, 0.076);
      add(ink, 0, 0, s * 0.515, 0.88, 0.88, 0.094);
      add(s === 1 ? ember : purple, 0, 0, s * 0.569, 0.602, 0.602, 0.022, 1);
      add(ink, 0, 0, s * 0.591, 0.448, 0.448, 0.024);
    }
    if (kind === 'gun') for (const j of [-1, 1]) add(armor, j * 0.24, 0, 0.52, 0.19, 0.22, 0.32);
  }
  if (kind === 'insignia') {
    const skull = [
      '10011111001',
      '01111111110',
      '00111111100',
      '00100100100',
      '00100100100',
      '00111011100',
      '00011111000',
      '00101010100',
      '01000000010',
      '10000000001',
    ];
    for (const [y, row] of skull.entries())
      for (let x = 0; x < row.length; x++)
        if (row[x] === '1') add(white, (x - 5) * 0.066, (4 - y) * 0.066, 0.51, 0.067, 0.067, 0.052, 1);
  } else if (kind === 'plate' || kind === 'rib' || kind === 'girder') {
    for (let i = 0; i < 9; i++)
      add(
        random() > 0.5 ? beam : enamel,
        random() * 0.72 - 0.36,
        0.53,
        random() * 0.72 - 0.36,
        0.04 + random() * 0.135,
        0.035 + random() * 0.092,
        0.04 + random() * 0.13,
        2,
      );
  }
}

function rock(o, add, random) {
  const basalt = o.kind === 'basalt';
  const warm = random() > 0.61;
  const palette = warm ? [0x442d3b, 0x63414c, 0x83565a, 0x986c69] : [0x232037, 0x3e3b59, 0x595575, 0x787395];
  const ore = basalt ? 0x21ffcb : o.destructible ? 0xff9431 : 0x8e69ea;
  if (basalt) add(palette[1], 0, 0, 0, 1, 1, 1);
  else if (o.radius > 90 || o.zone === 0) {
    // Fracture columns rather than a pile of cubes. Surface height, shearing
    // and the axis of a mineral lode are different on each large boulder.
    const steps = o.zone === 0 ? 11 : 7;
    const shear = random() * 0.16 - 0.08;
    const vein = random() * 0.8 - 0.4;
    for (let ix = 0; ix < steps; ix++)
      for (let iz = 0; iz < steps; iz++) {
        const x = (ix + 0.5) / steps - 0.5,
          z = (iz + 0.5) / steps - 0.5;
        const r = 0.5 + (random() - 0.5) * 0.061;
        const height = Math.sqrt(r * r - x * x - z * z);
        if (!height) continue;
        const h = Math.max(0.2, Math.round(height * steps * 2) / steps);
        const y = (random() - 0.5) * 0.062 + x * shear;
        const color = palette[Math.floor(random() * 3)];
        add(color, x, y, z, 1.001 / steps, h, 1.001 / steps);
        if (Math.abs(x - z * 0.47 - vein) < 0.094 && random() > 0.23) {
          add(random() > 0.67 ? ore : palette[3], x, y + h * 0.5, z, 0.81 / steps, 0.069, 0.81 / steps, 2);
          if (random() > 0.47) add(ore, x, y + h * 0.5 + 0.054, z, 0.23 / steps, 0.065, 0.34 / steps, 1);
        }
      }
    return;
  } else {
    for (let i = -1; i <= 1; i++) {
      const size = 0.72 - Math.abs(i) * 0.18 + random() * 0.045;
      add(palette[1], 0, i * 0.268, 0, size, 0.353, size);
      add(palette[2], 0, 0, i * 0.273, size * 0.84, size * 0.92, 0.353);
    }
    add(palette[0], 0, 0, 0, 0.908, 0.47, 0.524);
  }
  // Mineral seams follow a shallow fault instead of random confetti.
  const count = basalt ? 18 : o.radius > 92 ? 23 : 8;
  for (let i = 0; i < count; i++) {
    const a = random() * 6.283;
    const z = random() * 2 - 1;
    const r = Math.sqrt(1 - z * z);
    const d = basalt ? 0.57 : 0.399;
    const x = d * r * Math.cos(a),
      y = d * r * Math.sin(a);
    const size = basalt ? 0.22 + random() * 0.2 : 0.133 + random() * 0.122;
    add(palette[Math.floor(random() * 4)], x, y, d * z, size, size * (0.78 + random() * 0.64), size, 2);
  }
  if (basalt) {
    for (let j = 0; j < 9; j++) {
      const x = random() * 0.82 - 0.41,
        y = random() * 0.86 - 0.43;
      add(palette[Math.floor(random() * 4)], x, y, 0.5, 0.14 + random() * 0.27, 0.21, 0.12 + random() * 0.19, 2);
    }
    if (random() > 0.33) return;
    for (let i = -2; i <= 2; i++) {
      const l = random() * 0.29;
      add(0x19978a, 0.128 * i, 0.07 * i, 0.58, 0.11, 0.182, l + 0.16);
      add(ore, 0.128 * i, 0.07 * i, 0.67 + l * 0.5, 0.071, 0.148, 0.053, 1);
    }
    return;
  }
  if (o.destructible || random() > 0.63)
    for (let i = -2; i <= 2; i++) {
      add(ore, i * 0.108, 0.406 - Math.abs(i) * 0.032, i * 0.044, 0.135, 0.06 + random() * 0.12, 0.055, 1);
    }
}

export function yard(world, root) {
  const box = new T.BoxGeometry(),
    sphere = new T.SphereGeometry(0.5, 10, 6);
  const solid = new T.MeshLambertMaterial(),
    light = new T.MeshBasicMaterial();
  const wire = new T.MeshBasicMaterial({
    color: 0x74ff48,
    wireframe: true,
    depthTest: false,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const sets = new Map();
  const size = new T.Vector3(),
    point = new T.Vector3();
  const random = seedRandom(484);
  for (const o of world.objects) {
    const add = (color, x, y, z, w, h, d, layer = 0) => {
      const key = layer === 3 || layer === 4 ? layer * 10 : o.zone + layer * 10;
      if (!sets.has(key)) sets.set(key, { layer, zone: o.zone, list: [] });
      point.set(x, y, z).multiply(o.size).applyQuaternion(o.quaternion).add(o.position);
      size.set(w, h, d).multiply(o.size);
      const matrix = new T.Matrix4().compose(point, o.quaternion, size);
      sets.get(key).list.push({ id: o.id, matrix, color: new T.Color(color) });
    };
    if (o.radius || o.kind === 'basalt') rock(o, add, random);
    else plates(o, add, random);
    // At long range keep collidable shapes and signal lights. Swap decorative
    // hull cladding and deep rock tessellation for this smaller silhouette.
    if (o.radius) {
      add(0x413955, 0, 0, 0, 0.795, 0.775, 0.78, 5);
      add(0x514568, 0, 0, 0, 0.51, 0.96, 0.53, 5);
      add(0x3d3859, 0, 0, 0, 0.95, 0.536, 0.53, 5);
      add(0x44395c, 0, 0, 0, 0.49, 0.515, 0.96, 5);
    } else {
      const hull = o.kind === 'crystal' ? 0x66c5de : o.kind === 'tomb' || o.kind === 'basalt' ? ink : beam;
      add(hull, 0, 0, 0, 1, 1, 1, 5);
    }
    add(0xffffff, 0, 0, 0, 1, 1, 1, o.radius ? 4 : 3);
  }

  const batches = [];
  const hidden = new T.Matrix4().makeScale(0, 0, 0);
  for (const { layer, zone, list } of sets.values()) {
    const material = layer === 3 || layer === 4 ? wire : layer === 1 ? light : solid;
    const mesh = new T.InstancedMesh(layer === 4 ? sphere : box, material, list.length);
    const dynamic = [];
    list.forEach(({ id, matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
      if (world.objects[id].destructible) dynamic.push({ id, matrix, i, disabled: false });
    });
    mesh.computeBoundingSphere();
    if (material === wire) {
      mesh.visible = false;
      mesh.renderOrder = 990;
    }
    root.add(mesh);
    batches.push({ mesh, layer, zone, dynamic });
  }
  return (camera, settings) => {
    const quality = settings.quality;
    const reach = settings.drawDistance || 20000;
    const radius = reach * (quality === 'Low' ? 0.21 : quality === 'Medium' ? 0.26 : 0.32);
    for (const { mesh, layer, zone, dynamic } of batches) {
      const distance = world.landmarks[zone]?.position.distanceTo(camera.position);
      const far = distance === undefined ? quality === 'Low' : distance > radius + 1250 * world.scale;
      if (layer === 0) mesh.visible = !far;
      if (layer === 5) mesh.visible = far;
      if (layer === 3 || layer === 4) mesh.visible = !!settings.hitboxes;
      if (layer === 2)
        mesh.visible = settings.landmarks !== false && !far && (distance === undefined || distance < radius);
      for (const ref of dynamic) {
        const removed = world.destroyed.has(ref.id);
        if (ref.disabled === removed) continue;
        ref.disabled = removed;
        mesh.setMatrixAt(ref.i, removed ? hidden : ref.matrix);
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  };
}
