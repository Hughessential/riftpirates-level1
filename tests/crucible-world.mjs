import assert from 'node:assert/strict';
import { Box3, PerspectiveCamera, Ray, Scene, Sphere, Vector3 } from 'three';
import { World, seedRandom } from '../shared/World.js';
import { Environment } from '../src/arena/environment/Environment.js';

const point = (x, y, z) => new Vector3(x, y, z);
const layout = (w) =>
  w.objects.map((o) => [o.id, o.kind, o.position.toArray(), o.quaternion.toArray(), o.size.toArray()]);
const world = new World();
assert.deepEqual(layout(world), layout(new World()));
const alternate = new World({ seed: 1234 });
assert.deepEqual(world.landmarks, alternate.landmarks);
assert.notDeepEqual(layout(world), layout(alternate));

for (const seed of [0, 773, 99999])
  for (const landmarkScale of [0.5, 1, 1.5]) {
    const map = new World({ seed, landmarkScale, density: 2, asteroidDensity: 3 });
    assert.equal(map.blocked(point(0, 0, 7000), point(0, 0, 0), 25), false, 'duel sight line');
    for (const [index, l] of map.landmarks.entries()) {
      const local = (x, y, z) =>
        point(x, y, z).multiplyScalar(landmarkScale).applyQuaternion(l.quaternion).add(l.position);
      assert.equal(map.blocked(l.view, l.view, 28), false, l.name + ' viewing spawn');
      if (index !== 5)
        assert.equal(map.blocked(local(0, 0, 1050), local(0, 0, -1050), 14), false, l.name + ' fly-through');
      if (index === 3) {
        assert.equal(map.blocked(local(0, -410, 0), local(0, 300, 0), 14), false, 'hangar vertical exit');
        const wall = map.sweep(l.position, local(2100, 0, 0), 11);
        assert.ok(wall.t > 0 && wall.t < 0.16 && wall.normal.length() > 0.999, 'swept hull hits station');
        assert.ok(map.blocked(l.position, local(2100, 0, 0)), 'station blocks weapons');
      }
    }
  }

// Check the spatial traversal against independent THREE.Ray tests without the index,
// including long angled shots that cross several cells and many overlapping volumes.
const random = seedRandom(76);
const randomPoint = () => point(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(14000);
const ray = new Ray(),
  box = new Box3(),
  sphere = new Sphere(),
  hit = point(),
  extent = point();
for (let i = 0; i < 190; i++) {
  const a = randomPoint();
  const b = i % 2 === 0 ? world.objects[Math.floor(random() * world.objects.length)].position : randomPoint();
  const radius = (i % 3) * 5;
  const direction = b.clone().sub(a).normalize();
  let nearest = Infinity;
  for (const o of world.objects) {
    ray.origin.subVectors(a, o.position).applyQuaternion(o.inverse);
    ray.direction.copy(direction).applyQuaternion(o.inverse);
    const shape = o.radius
      ? sphere.set(point(), o.radius + radius)
      : box.setFromCenterAndSize(point(), extent.copy(o.size).addScalar(radius * 2));
    if (shape.containsPoint(ray.origin)) {
      nearest = 0;
      break;
    }
    if (o.radius ? ray.intersectSphere(shape, hit) : ray.intersectBox(shape, hit))
      nearest = Math.min(nearest, ray.origin.distanceTo(hit));
  }
  const actual = world.sweep(a, b, radius);
  assert.equal(!!actual, nearest <= a.distanceTo(b));
  if (actual) assert.ok(Math.abs(actual.t * a.distanceTo(b) - nearest) < 1e-6, 'nearest indexed collision');
}

const rock = world.objects.find((o) => o.destructible);
assert.equal(world.sweep(rock.position, rock.position).t, 0);
assert.equal(world.damage(rock.id, 12), false);
assert.equal(world.damage(rock.id, 60), true);
assert.equal(world.blocked(rock.position, rock.position), false);
assert.equal(world.damage(rock.id, 72), false);
assert.equal(world.damage(0, 5000), false);
const fixed = new World({ destructible: false });
assert.equal(fixed.damage(rock.id, 500), false);

const scene = new Scene(),
  camera = new PerspectiveCamera(66, 16 / 9, 0.6, 40000);
const environment = new Environment(scene, world);
const resources = new Set([environment.uniforms.grain.value]);
const disposed = new Set();
let debugCount = 0;
environment.update(camera, 10, { hitboxes: true });
scene.traverse((node) => {
  if (node.material?.wireframe && node.visible) debugCount += node.count;
  if (node.material) resources.add(node.material);
  if (node.geometry) resources.add(node.geometry);
  if (node.isInstancedMesh) resources.add(node);
});
assert.equal(debugCount, world.objects.length);
for (const resource of resources) resource.addEventListener('dispose', () => disposed.add(resource));
world.destroyed.clear();
for (const l of world.landmarks) {
  camera.position.copy(l.view);
  camera.lookAt(l.position);
  environment.update(camera, 100, { quality: 'Low', landmarks: false, reducedMotion: true });
}
environment.dispose();
assert.equal(scene.children.length, 0);
assert.equal(disposed.size, resources.size, 'all environmental GPU resources released');
console.log('Crucible spatial queries, flight corridors, destruction and environment teardown passed.');
