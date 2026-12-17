import assert from 'node:assert/strict';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { Simulation } from '../shared/Simulation.js';
import { alignment, Projection } from '../src/arena/targeting/ReticleMotion.js';
import { TargetingHUD } from '../src/arena/targeting/TargetingHUD.js';
import { TargetingAudio } from '../src/arena/targeting/TargetingAudio.js';
import { preview } from '../src/arena/targeting/TargetingStudy.js';

function setup() {
  const sim = new Simulation({ mode: 'Free Flight', spawnProtection: 0 });
  const me = sim.addPlayer('pilot'),
    other = sim.addPlayer('other');
  me.position.set(0, 0, 2400);
  me.quaternion.identity();
  other.position.set(0, 0, 1700);
  const camera = new PerspectiveCamera(56, 1672 / 940, 0.1, 30000);
  camera.position.copy(me.position).add(new Vector3(0, 16, 40));
  camera.updateMatrixWorld();
  const a = {
    id: me.id,
    me,
    sim,
    solo: sim,
    config: sim.config,
    rig: { camera },
    settings: { camera: 'Chase' },
    controls: {},
    developer: true,
  };
  const t = (a.targeting = new TargetingHUD(a)),
    f = t.frame,
    s = t.settings;
  const hud = { w: 1672, h: 940, deviceScale: 1 };
  const tick = (dt = 1 / 60) => {
    f.update(a, hud, s, t.tracking.scan(me), dt);
    t.tracking.update(f, s, dt);
    for (const n of [
      f.near.x,
      f.near.y,
      f.far.x,
      f.far.y,
      f.bank,
      f.expansion,
      f.confirm,
      f.angularError,
      f.separation,
    ])
      assert.ok(Number.isFinite(n));
  };
  return { sim, a, me, other, t, f, s, tick, camera, hud };
}
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, a + ' expected ' + b);
assert.ok(alignment(false, 8, 8, 14, true));
assert.ok(!alignment(false, 9, 8, 14, true));
assert.ok(alignment(true, 12, 8, 14, true));
assert.ok(!alignment(true, 15, 8, 14, true));
assert.ok(!alignment(true, 0, 8, 14, false));

function turn(hz) {
  const { a, t, f, tick } = setup();
  tick();
  assert.ok(f.aligned && !f.confirmed);
  const point = f.near.clone();
  a.controls = { yaw: 0.7, pitch: 0.3, roll: 0.2 };
  for (let i = 0; i < hz / 2; i++) tick(1 / hz);
  const gap = f.separation;
  assert.ok(gap > 30 && !f.aligned && f.bank > 0 && f.near.equals(point));
  tick(0);
  close(f.separation, gap);
  a.controls = {};
  let pulses = 0;
  for (let i = 0; i < hz; i++) {
    tick(1 / hz);
    if (f.confirmed) pulses++;
  }
  assert.equal(pulses, 1);
  assert.ok(f.aligned && f.separation < 0.01);
  t.reset();
  assert.ok(!f.ready && !f.aligned);
  return gap;
}
const gap = turn(60);
for (const hz of [30, 120, 144, 240]) close(turn(hz), gap);

{
  const { me, sim, a, s, t, tick, f, camera, other } = setup();
  me.target = other.id;
  me.lockState = 'LOCKED';
  me.lock = 1;
  tick();
  assert.ok(f.valid && f.aligned && f.locked);
  const initial = f.near.clone();
  other.velocity.x = 300;
  tick();
  assert.ok(f.showFar && f.far.x > initial.x + 100 && !f.aligned);
  me.quaternion.setFromUnitVectors(new Vector3(0, 0, -1), f.solution.direction);
  tick();
  assert.ok(f.aligned && f.confirmed && f.separation < 0.01);
  const shot = f.near.clone();
  t.event({ id: 1, source: me.id, weapon: 'Ballistic', type: 'fire' });
  tick();
  assert.ok(f.expansion > 1 && f.near.equals(shot));
  other.position.x = 200;
  tick();
  close(f.far.distanceTo(f.raw), 0);
  assert.ok(!f.aligned && f.confirm === 0);
  s.switchDuration = 0;
  me.primary = 'Railgun';
  tick(0);
  assert.ok(f.valid && f.solution.time === 0 && f.profile === 'Railgun');
  s.prediction = false;
  tick();
  assert.ok(!f.valid && !f.showFar && !f.aligned);
  t.event({ id: 2, type: 'blink', source: a.id });
  assert.ok(!f.ready && !f.target && !f.hit && !f.lock);
  s.prediction = true;
  me.quaternion.identity();
  other.position.x = 0;
  camera.position.x = 50;
  camera.updateMatrixWorld();
  tick();
  assert.ok(f.aligned && !f.confirmed);
  t.event({ id: 3, type: 'spawn', target: me.id });
  assert.ok(!f.ready && !f.showFar && !f.target && !f.lock);
  tick();
  sim.world.add(7, 'panel', new Vector3(0, 0, 2000), new Quaternion(), new Vector3(200, 200, 0.2));
  tick();
  assert.ok(!f.valid && !f.aligned && !f.showFar && !f.target && !f.locked);
  assert.ok(!t.diagnostics().includes(other.id));
}

{
  const { other, me, tick, f, camera } = setup();
  me.target = other.id;
  other.position.copy(camera.position).add(new Vector3(130, 90, 230));
  tick();
  assert.ok(!f.enemy.front && !f.enemy.visible && !f.showFar && !f.aligned);
  assert.ok(f.enemy.dx > 0 && f.enemy.dy < 0);
  const pin = new Projection().project(new Vector3(NaN, Infinity, 0), f);
  assert.ok(!pin.visible && Number.isFinite(pin.x + pin.y));
  me.target = null;
  tick();
  assert.ok(f.showFar && !f.target);
}

{
  const { me, other, t, f, s, a, tick } = setup(),
    heard = [];
  t.audio.play = (k) => heard.push(k);
  tick();
  const e = { type: 'shield', source: me.id, target: other.id, id: 1, damage: 18, position: other.position };
  t.event({ ...e, damage: 0 });
  t.event({ ...e, id: 2, target: me.id });
  t.event({ ...e, id: 3 });
  t.event({ ...e, id: 3 });
  t.event({ ...e, id: 4 });
  t.feedback.update(s, f);
  assert.deepEqual(heard, ['shield']);
  assert.equal(f.hit.type, 'shield');
  t.event({ ...e, id: 5, type: 'break', weapon: 'Missile' });
  t.feedback.update(s, f);
  assert.ok(f.hit.missile && f.hit.type === 'break');
  t.event({ ...e, id: 6, type: 'kill' });
  t.feedback.update(s, f);
  assert.ok(f.hit.type === 'kill' && f.destroyed);
  tick(0.5);
  t.feedback.update(s, f);
  assert.ok(!f.hit && !f.destroyed);
  me.target = other.id;
  me.lockState = 'ACQUIRING';
  me.lock = 0.82;
  tick();
  t.feedback.update(s, f);
  const sample = preview(f, { key: 'lock100' }, 0.2, s, a);
  assert.ok(sample.locked && !f.locked && sample.enemy !== f.enemy && me.lock === 0.82 && f.lock === 0.82);
  assert.ok(t.diagnostics().includes('82.0%'));
  me.lockState = 'LOCKED';
  me.lock = 1;
  for (let i = 0; i < 6; i++) {
    tick();
    t.feedback.update(s, f);
  }
  assert.equal(heard.filter((k) => k === 'lock').length, 1);
  me.lockState = 'TRACK LOST';
  me.target = null;
  me.lock = 0;
  tick();
  t.feedback.update(s, f);
  assert.equal(heard.filter((k) => k === 'lost').length, 1);
}

// Use a deterministic audio clock to verify cooldowns, gain gates and teardown.
{
  const { a } = setup();
  globalThis.document = { hidden: false };
  const param = { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} };
  const node = () => ({
    frequency: param,
    gain: param,
    connect(n) {
      return n;
    },
    disconnect() {},
    start() {},
    stop() {},
  });
  const ctx = { state: 'running', currentTime: 1, createOscillator: node, createGain: node };
  a.audio = { active: true, bus: node(), manager: { ctx } };
  const mixer = new TargetingAudio(a);
  mixer.play('incoming');
  mixer.play('incoming');
  assert.equal(mixer.voices.size, 1);
  ctx.currentTime += 2;
  mixer.play('incoming');
  assert.equal(mixer.voices.size, 2);
  a.settings.mute = true;
  mixer.play('lock');
  assert.equal(mixer.voices.size, 2);
  mixer.reset();
  assert.equal(mixer.voices.size, 0);
  delete globalThis.document;
}
console.log(
  'PASS targeting motion at 30–240 Hz, cover, rear bearing, alignment, reset, confirmed hits, preview isolation, audio and teardown',
);
