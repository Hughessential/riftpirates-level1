import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3, Scene, Group } from 'three';
import { Target, PRIORITY } from '../src/combat/Target.js';
import { TargetingSystem, detectTarget } from '../src/combat/TargetingSystem.js';
import { CampaignSight, solveCampaign } from '../src/combat/CampaignSight.js';
import { CampaignTargetingHUD, campaignDefaults } from '../src/ui/CampaignTargetingHUD.js';
import { TargetingFeedback } from '../src/targeting/TargetingFeedback.js';
import { ProjectilePool } from '../src/combat/ProjectilePool.js';
import { PlayerWeapon } from '../src/player/PlayerWeapon.js';
import { Input } from '../src/core/Input.js';
import { Audio2 } from '../src/core/AudioManager.js';
import { ARENA } from '../src/player/Player.js';

const contact = (kind, priority, x, z) => {
  const object3D = new Group();
  object3D.position.set(x, 1, z);
  return new Target({ object3D, hp: 20, priority, kind });
};
const camera = new PerspectiveCamera(60, 1672 / 940, .1, 500);
camera.position.set(0, 4.6, 11);
camera.lookAt(0, 1, -24);
camera.updateMatrixWorld();
const hud = { w: 1672, h: 940, deviceScale: 1 };
const settings = { ...campaignDefaults };
const tuning = {};
const testing = { active: true, settings: {}, flightArea: ARENA, getTuning: (key, fallback = 1) => tuning[key] ?? fallback };
const player = {
  group: new Group(), stats: { damage: 18, fireRate: 6.5, projectileSpeed: 105, criticalChance: 0, criticalMultiplier: 2.5 },
  alive: true, x: 0, y: 1, vx: 16, vy: -5, shield: 0, fireRate: 6.5, critBuffT: 0,
  get pos() { return this; },
};
const targeting = new TargetingSystem();
const pool = new ProjectilePool(new Scene());
pool.testing = testing;
const weapon = new PlayerWeapon(player, pool, targeting);
const game = { player, camera, targeting, weapon, testing, time: 0, targets: [], heat: { multiplier: 1 } };
const f = new CampaignSight();
const frame = (dt = 1 / 60) => {
  game.time += dt;
  f.update(game, hud, settings, dt);
};
const core = contact('core', PRIORITY.WEAK_POINT, 0, -63);
const body = contact('body', PRIORITY.BODY, 0, -40);
const foe = contact('enemy', PRIORITY.ENEMY, 3, -55);
const close = contact('enemy', PRIORITY.ENEMY, 0, -16);
const offAxis = contact('enemy', PRIORITY.THREAT, 7, -20);
const behind = contact('enemy', PRIORITY.THREAT, 0, 5);
game.targets = [body, core, offAxis, behind, foe, close];
assert.equal(detectTarget(player, game.targets), close);
close.alive = false;
assert.equal(detectTarget(player, game.targets), foe);
foe.targetable = false;
assert.equal(detectTarget(player, game.targets), core);
frame();
frame();
assert.equal(f.target, core);
assert.equal(f.state, 'TRACKING');
assert.equal(targeting.current, null);
assert.equal(targeting.t, 0);
assert.ok(f.valid && !f.locked);
assert.equal(core.hp, 20);

const savedAudio = Audio2.playWeapon;
Audio2.playWeapon = () => {};
Input.enabled = true;
try {
  // Compare the HUD's next muzzle, radius, velocity and bore against
  // unmodified live shots, including the armed capacitor and lab scalars.
  Object.assign(tuning, { playerProjectileSpeed: 1.5, playerProjectileSize: 1.25, playerProjectileLife: .85 });
  Input._keys.KeyF = true;
  weapon.update(1 / 60, game);
  frame();
  assert.ok(f.assisted && f.locked && f.lock === 1 && f.aligned);
  for (const capacitor of [0, 3]) {
    player.stats.kineticCapacitor = capacitor;
    weapon.charge = capacitor ? 1 : 0;
    weapon.cooldown = 0;
    frame();
    Input._keys.Space = true;
    weapon.update(1 / 60, game);
    const b = pool.player.find(bolt => bolt.active);
    assert.equal(b.weapon, f.weapon);
    assert.equal(b.radius, f.stats.radius);
    assert.equal(b.speed, f.stats.speed);
    assert.equal(b.life, f.stats.lifetime);
    assert.ok(f.solution.origin.distanceTo(b) < 1e-9);
    const v = new Vector3(b.vx, b.vy, b.vz).normalize();
    assert.ok(f.forward.distanceTo(v) < 1e-9);
    pool.update(f.solution.time, 73, game);
    assert.ok(core.pos.distanceTo(b) < 1e-8, 'No inherited scroll or player velocity');
    pool.reset();
  }
  Input._keys.Space = Input._keys.KeyF = false;
  weapon.update(1 / 60, game);
  frame();
  assert.ok(!f.assisted && !f.lock && !targeting.current);
} finally {
  Audio2.playWeapon = savedAudio;
  Input.reset();
}

// A moving target's measured velocity includes its Z motion only once.
// Reading its post-update mesh must never move its gameplay collision sphere.
const v = new Vector3(7, 2, 15);
const before = core.pos.clone();
core.object3D.position.addScaledVector(v, 1 / 60);
frame();
assert.ok(f.velocity.distanceTo(v) < 1e-8 && core.pos.equals(before));
assert.ok(f.valid);
const { origin, aim, time } = f.solution;
const moving = pool.firePlayer({ ...origin, tx: aim.x, ty: aim.y, tz: aim.z, speed: player.stats.projectileSpeed });
pool.update(time, 73, game);
assert.ok(core.object3D.position.clone().addScaledVector(v, time).distanceTo(moving) < 1e-8);
assert.ok(!f.aligned);
game.projectileBlockers = [{ blocks: (x, y, z) => z < -20 }];
frame();
assert.equal(f.reason, 'OBSTRUCTED');
assert.ok(!f.aligned && !f.valid && f.showFar);
game.projectileBlockers.length = 0;
tuning.homing = 3;
frame();
assert.equal(f.reason, 'GUIDED');
assert.ok(!f.aligned && !f.valid && f.showFar);
tuning.homing = 0;
tuning.playerProjectileLife = .1;
frame();
assert.equal(f.reason, 'OUT OF RANGE');
assert.ok(!f.solution.valid && !f.aligned && f.showFar);
tuning.playerProjectileLife = 1;
tuning.projectileCount = 4;
tuning.spread = 4;
frame();
assert.ok(f.spread > 0 && f.halfGap > 0 && !f.aligned);
assert.equal(solveCampaign(game, core.pos, new Vector3(NaN, 0, 0), f.stats, f.solution), 'INVALID');
assert.equal(solveCampaign(game, core.pos, new Vector3(0, 0, -300), f.stats, f.solution), 'OUT OF RANGE');
core.targetable = body.targetable = false;
frame();
assert.ok(!f.target && !f.valid && !f.assisted && f.showFar);

const feedback = new TargetingFeedback(null, { play() {} });
const sight = { frame: f, settings, feedback };
for (const [target, amount, crit, expected] of [[foe, 5, false, 'hull'], [foe, 0, false, 'shield'],
  [foe, 5, true, 'critical'], [core, 5, false, 'weakpoint']]) {
  f.time += .5;
  CampaignTargetingHUD.prototype.impact.call(sight, target, amount, crit, false);
  feedback.update(settings, f);
  assert.equal(f.hit.type, expected);
}
f.time += .5;
CampaignTargetingHUD.prototype.shieldHit.call(sight, true);
CampaignTargetingHUD.prototype.impact.call(sight, close, 20, false, false);
feedback.update(settings, f);
assert.ok(f.hit.type === 'break' && f.destroyed.equals(close.pos));
f.time += .5;
CampaignTargetingHUD.prototype.impact.call(sight, close, 20, false, false);
feedback.update(settings, f);
assert.equal(f.hit.type, 'kill');
f.reset();
assert.ok(!f.ready && !f.target && !f.hit && !f.destroyed && !f.solution.valid);
frame();
frame();
assert.equal(f.kick, 0, 'Reopening the HUD cannot replay a previous shot');
console.log('PASS campaign priorities, passive tracking, assisted shots, muzzle alternation, capacitor, motion, invalid leads and impact cues.');

// Check both centers against the actual pair of alternating gun paths.
// The projection oracle uses Three's complete view and projection matrices.
game.targets.length = 0;
tuning.projectileCount = 1;
player.x = 9;
player.y = -3;
camera.position.set(3, 6, 16);
camera.lookAt(5, -1, -16);
camera.updateMatrixWorld();
frame();
const pair = [];
for (const muzzle of [1, -1]) {
  weapon.muzzle = muzzle;
  frame();
  const { origin } = f.solution;
  pair.push(pool.firePlayer({ ...origin, tx: f.bore.x, ty: f.bore.y, tz: f.bore.z }));
}
for (const [world, screen] of [[f.nearPoint, f.near], [f.farPoint, f.far]]) {
  const positions = pair.map(b => new Vector3(b.x, b.y, b.z)
    .addScaledVector(new Vector3(b.vx, b.vy, b.vz), (world.z - b.z) / b.vz));
  assert.ok(positions[0].lerp(positions[1], .5).distanceTo(world) < 1e-8);
  const ndc = world.clone().project(camera);
  assert.ok(Math.hypot((1 + ndc.x) * hud.w / 2 - screen.x, (1 - ndc.y) * hud.h / 2 - screen.y) < 1e-8);
}
const centers = () => [...f.near.toArray(), ...f.far.toArray()];
const idle = centers();
player.group.rotation.z = Math.PI / 2;
player.rollT = .25;
player.rollDir = -1;
player.vx = -200;
player.vy = 150;
weapon.muzzle *= -1;
frame();
assert.deepEqual(centers(), idle, 'Roll, speed and barrel selection cannot steer the sights');
game.targets.push(contact('enemy', PRIORITY.ENEMY, 8, -60));
frame();
game.targets[0].object3D.position.x += .2;
frame();
assert.ok(f.valid && f.lead.distanceTo(f.far) > 30 && !f.assisted);
assert.deepEqual(centers(), idle, 'Passive lead cannot redirect either sight');
settings.prediction = false;
frame();
assert.ok(!f.valid && f.showFar);
assert.deepEqual(centers(), idle);

Input.enabled = true;
game.targets.length = 0;
try {
  for (const hz of [30, 60, 120, 240]) {
    f.reset();
    player.x = 0;
    frame(1 / hz);
    Input._keys.KeyD = true;
    for (let i = 0; i < hz; i++) {
      player.x += 19 / hz;
      frame(1 / hz);
      assert.ok(f.farPoint.z < f.nearPoint.z && f.separation < settings.width * f.scale * .5);
    }
    assert.ok(f.opening > .99);
    const start = f.opening;
    Input._keys.KeyD = false;
    for (let i = 0; i < hz / 5; i++) {
      const previous = f.separation;
      frame(1 / hz);
      assert.ok(f.separation < previous);
    }
    assert.ok(Math.abs(f.opening - start * Math.exp(-settings.responsiveness * settings.convergenceSensitivity / 5)) < 1e-9);
    assert.ok(f.nested && f.aligned);
  }
} finally {
  Input.reset();
}
console.log('PASS paired launch paths, both world projections, independent lead and monotonic return at 30–240 Hz.');
