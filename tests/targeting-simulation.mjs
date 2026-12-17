import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { Simulation } from '../shared/Simulation.js';
import { DT } from '../shared/Flight.js';
import { interceptTime, predictAim, createSolution } from '../shared/Interception.js';
import { aim, weaponStats, shoot, projectiles } from '../shared/Weapons.js';
import { lockEligible, missileTargets, visibleHostile } from '../shared/Targeting.js';
import { validateTargeting, targetingDefaults } from '../shared/TargetingConfig.js';
import { held, validInput } from '../shared/protocol.js';

const vec = (...args) => new Vector3(...args);
const close = (a, b, epsilon = 1e-8) => assert.ok(Math.abs(a - b) < epsilon, a + ' differs from ' + b);
const direction = vec(0, 0, -1);

function arena(count = 1, config = {}) {
  const sim = new Simulation({
    mode: 'Free Flight',
    assist: 'Inertial',
    criticalChance: 0,
    spread: 0,
    spawnProtection: 0,
    ...config,
  });
  const pilot = sim.addPlayer('pilot');
  pilot.position.set(0, 0, 2400);
  pilot.quaternion.identity();
  const targets = Array.from({ length: count }, (_, i) => {
    const target = sim.addPlayer('target' + i);
    target.position.set((i % 2 ? -1 : 1) * Math.ceil(i / 2) * 55, 0, 1700);
    target.previous.copy(target.position);
    assert.equal(sim.world.blocked(pilot.position, target.position), false);
    return target;
  });
  const step = (ticks = 1, input = {}) => {
    const inputs = new Map([[pilot.id, input]]);
    for (let i = 0; i < ticks; i++) sim.step(inputs);
  };
  return { sim, pilot, targets, step };
}

function obstacle(sim) {
  sim.world.add(7, 'panel', vec(0, 0, 2000), new Quaternion(), vec(250, 250, 0.2));
}

{
  const r = vec(100, 0, 0);
  close(interceptTime(r, vec(), 10), 10);
  close(interceptTime(r, vec(0, 6, 0), 10), 12.5);
  close(interceptTime(r, vec(5, 0, 0), 10), 20);
  close(interceptTime(r, vec(-5, 0, 0), 10), 100 / 15);
  close(interceptTime(r, vec(-10, 0, 0), 10), 5);
  close(interceptTime(r, vec(-10 - 1e-12, 0, 0), 10), 5);
  close(interceptTime(r, vec(-20, 0, 0), 10), 100 / 30); // earlier positive root
  close(interceptTime(r, vec(-20, 10, 0), 10), 5); // tangent
  close(interceptTime(vec(1e-8, 0, 0), vec(), 10), 1e-9, 1e-12);
  assert.equal(interceptTime(vec(), vec(), 10), 0);
  for (const velocity of [vec(10, 0, 0), vec(20, 0, 0), vec(0, 12, 0), vec(0, NaN, 0)]) {
    assert.equal(interceptTime(r, velocity, 10), null);
  }
  for (const speed of [0, -1, NaN, Infinity]) assert.equal(interceptTime(r, vec(), speed), null);
  assert.equal(interceptTime(vec(Infinity, 0, 0), vec(), 10), null);
}
{
  const {
    sim,
    pilot,
    targets: [target],
  } = arena();
  const out = createSolution();
  const solve = (options) => predictAim(sim, pilot, target, pilot.primary, out, options);
  assert.ok(solve().valid);
  close(out.time, 700 / 1550);
  assert.deepEqual(out.aim, target.position);
  pilot.velocity.set(400, 0, 0);
  close(solve().aim.distanceTo(target.position), 0); // stock rounds inherit no velocity
  target.velocity.set(-80, 20, 20);
  sim.setTargeting({ inheritance: 0.5, speedOverride: 1200, lifetimeOverride: 2 });
  assert.equal(solve().valid, true);
  const impact = target.position.clone().addScaledVector(target.velocity, out.time);
  close(out.impact.distanceTo(impact), 0);
  close(out.impact.x - out.aim.x, 200 * out.time);
  assert.ok(out.tolerance > 0 && out.confidence > 0 && out.confidence <= 1);
  pilot.quaternion.setFromUnitVectors(direction, out.direction);
  shoot(sim, pilot, { fire: true });
  const [shot] = sim.projectiles;
  assert.deepEqual(shot.position, out.origin);
  close(
    shot.velocity
      .clone()
      .sub(vec(200, 0, 0))
      .length(),
    1200,
  );
  close(shot.position.clone().addScaledVector(shot.velocity, out.time).distanceTo(impact), 0);
  // Verify actual swept contact at the predicted location, with no steering.
  for (let i = 0; i < 120 && sim.projectiles.length; i++) {
    target.previous.copy(target.position);
    target.position.addScaledVector(target.velocity, DT);
    projectiles(sim);
  }
  assert.equal(pilot.hits, 1);
  assert.ok(target.shield < target.maxShield);
  assert.equal(solve({ horizon: 0.01 }).reason, 'BEYOND HORIZON');
  assert.equal(out.valid, false);
  assert.equal(out.direction.length(), 0);
  sim.setTargeting({ lifetimeOverride: 0.1 });
  assert.equal(solve().reason, 'OUT OF RANGE');
  sim.setTargeting(targetingDefaults);
  assert.ok(solve({ acceleration: vec(0.01, 2, 3), latency: 0.08 }).valid);
  close(out.impact.x, target.position.x + target.velocity.x * (out.time + 0.08) + 0.005 * (out.time + 0.08) ** 2);
  assert.equal(solve({ latency: NaN }).reason, 'INVALID');
  assert.equal(solve({ acceleration: vec(Infinity, 0, 0) }).valid, false);
  target.velocity.set(2000, 0, 0);
  assert.equal(solve().reason, 'NO INTERCEPT');
  const beam = predictAim(sim, pilot, target, 'Beam');
  assert.equal(beam.mode, 'hitscan');
  assert.equal(beam.time, 0);
  assert.deepEqual(beam.aim, target.position);
  target.velocity.setScalar(0);
  target.position.copy(pilot.position);
  assert.equal(solve().reason, 'TOO CLOSE');
  target.position.z += 700;
  assert.ok(solve().valid && out.direction.z > 0); // valid world aim even behind camera
  target.position.z += 2500;
  assert.equal(solve().reason, 'OUT OF RANGE');
  target.position.x = NaN;
  assert.equal(solve().reason, 'INVALID');
}
{
  const {
    sim,
    pilot,
    targets: [target],
  } = arena(1, { spread: 1 });
  sim.updatePlayer(pilot.id, { classId: 'Gunner' });
  close(predictAim(sim, pilot, target).time, 700 / (1550 * 1.15));
  const scatter = predictAim(sim, pilot, target, 'Scatter');
  assert.ok(scatter.valid && scatter.spreadRadius > 40 && scatter.confidence < 0.5);
  assert.ok(scatter.tolerance > 0.01, 'the central pellet stays on the launch axis');
  assert.equal(predictAim(sim, pilot, target, 'Missile').reason, 'UNGUIDED');
  shoot(sim, pilot, { alt: true });
  assert.equal(sim.projectiles[0].target, null); // manual fire remains available
  assert.ok(pilot.secondaryCooldown > 2);
}
{
  const {
    sim,
    pilot,
    targets: [target],
    step,
  } = arena();
  step(15);
  assert.equal(pilot.target, target.id);
  assert.equal(pilot.lockState, 'ACQUIRING');
  close(pilot.lock, 1 / 3);
  step(29);
  assert.ok(pilot.lock < 1);
  step();
  assert.equal(pilot.lockState, 'LOCKED');
  assert.equal(pilot.lock, 1);
  assert.ok(lockEligible(sim, pilot, target));
  assert.equal(predictAim(sim, pilot, target, 'Missile').valid, true);
  assert.equal(pilot.tracks.length, 1);
  step(1, { alt: true });
  const [shot] = sim.projectiles;
  assert.equal(shot.target, target.id);
  obstacle(sim);
  step();
  assert.equal(shot.target, null);
  assert.equal(visibleHostile(sim, pilot, target), false);
  assert.equal(predictAim(sim, pilot, target).valid, false);
  assert.equal(pilot.lockState, 'OBSTRUCTED');
  assert.equal(pilot.lock, 0);
  sim.setTargeting({ obstruction: 'Release' });
  step();
  assert.equal(pilot.target, null);
  step(60, { lock: true });
  assert.equal(pilot.target, null);
}
{
  const {
    sim,
    pilot,
    targets: [target],
    step,
  } = arena();
  sim.setTargeting({ autoAcquire: false });
  step(50);
  assert.equal(pilot.target, null);
  step(1, { lock: true });
  step(45);
  assert.equal(pilot.lock, 1);
  sim.setTargeting({ autoAcquire: true, lockGrace: 0.1, lockDecay: 0.5 });
  target.position.z = 2600;
  step(4);
  assert.equal(pilot.lock, 0);
  assert.equal(pilot.tracks[0].memory, 1);
  assert.equal(lockEligible(sim, pilot, target), false);
  target.position.z = 1700;
  step();
  assert.equal(pilot.lock, 1);
  sim.step(new Map([[target.id, { dodge: 1 }]]));
  assert.equal(pilot.lockState, 'TRACK LOST');
  assert.equal(pilot.lock, 0);
  target.rolling = 0;
  target.velocity.setScalar(0);
  step();
  close(pilot.lock, 1 / 45);
  sim.setTargeting({ lockRange: 500 });
  step();
  assert.equal(pilot.lockState, 'OUT OF RANGE');
  sim.setTargeting({ sensorRange: 400, reacquire: false });
  step();
  assert.equal(pilot.target, null);
  sim.setTargeting({ sensorRange: 0, lockRange: 0 });
  step(10);
  assert.equal(pilot.target, null);
  step(1, { cycle: true });
  assert.equal(pilot.target, target.id);
  step(1, { release: true });
  step(60);
  assert.equal(pilot.target, null);
  step(1, { lock: true });
  assert.equal(pilot.target, target.id);
  sim.updatePlayer(pilot.id, { secondary: 'Beam' });
  step();
  assert.equal(pilot.lock, 0);
  assert.equal(pilot.lockState, 'SELECTED');
  sim.setTargeting({ tracking: false });
  assert.equal(pilot.target, null);
}
{
  const {
    sim,
    pilot,
    targets: [a, b],
    step,
  } = arena(2);
  step();
  assert.equal(pilot.target, a.id);
  a.position.x = 90;
  b.position.x = 0;
  step(20);
  assert.equal(pilot.target, a.id); // angular jitter within the switching margin
  a.position.x = 1200;
  step(10);
  assert.equal(pilot.target, b.id);
  step(1, { cycle: true });
  assert.equal(pilot.target, a.id);
  step(30);
  assert.equal(pilot.target, a.id); // stable manual choice
  assert.equal(pilot.lock, 0);
  step(1, { cycle: true });
  assert.equal(pilot.target, b.id);
  step(45);
  assert.equal(pilot.lock, 1);
  assert.equal(sim.damage(b, pilot, 10000, 'Ballistic'), true);
  assert.equal(pilot.lockState, 'DESTROYED');
  assert.equal(pilot.target, null);
  assert.equal(pilot.lock, 0);
  step();
  assert.equal(pilot.target, a.id);
  sim.recover(pilot.id);
  assert.equal(pilot.lock, 0);
  assert.deepEqual(pilot.tracks, []);
}
{
  const {
    sim,
    pilot,
    targets: [a, b, c],
    step,
  } = arena(3);
  sim.setTargeting({ multiLock: true });
  b.position.z = 2600;
  step(30);
  b.position.z = 1700;
  step(15);
  const track = (s) => pilot.tracks.find((t) => t.id === s.id);
  assert.equal(track(a).lock, 1);
  assert.equal(track(c).lock, 1);
  close(track(b).lock, 1 / 3);
  step(30);
  assert.deepEqual(new Set(missileTargets(sim, pilot)), new Set([a.id, b.id, c.id]));
  b.rolling = 0.1;
  assert.equal(missileTargets(sim, pilot).includes(b.id), false); // recheck immediately at discharge
  b.rolling = 0;
  step(1, { alt: true });
  assert.equal(sim.projectiles.length, 3);
  assert.equal(new Set(sim.projectiles.map((p) => p.target)).size, 3);
  close(
    sim.projectiles.reduce((sum, p) => sum + p.damage, 0),
    weaponStats(pilot, sim.config, 'Missile').damage,
  );
  step(1, { alt: true });
  assert.equal(sim.projectiles.length, 3);
  sim.damage(a, pilot, 9999, 'Beam');
  assert.equal(pilot.tracks.length, 2);
  assert.equal(pilot.lock, 1);
  assert.equal(track(b).lock, 1);
  assert.equal(track(c).lock, 1);
  assert.equal(sim.projectiles.filter((p) => p.target).length, 2);
  sim.removePlayer(c.id);
  assert.equal(pilot.tracks.length, 1);
  assert.equal(sim.projectiles.filter((p) => p.target).length, 1);
  sim.recover(b.id);
  assert.equal(pilot.target, null);
  assert.equal(
    sim.projectiles.some((p) => p.target),
    false,
  );
}
{
  const { sim, pilot, targets, step } = arena(9);
  sim.setTargeting({ multiLock: true, maxTracked: 8, maxLocks: 8, lockTime: 0.1 });
  step(6);
  assert.equal(pilot.tracks.length, 8);
  assert.equal(missileTargets(sim, pilot).length, 8);
  step(1, { alt: true });
  assert.equal(sim.projectiles.length, 8);
  sim.setTargeting({ maxLocks: 2, assignment: 'Nearest' });
  step();
  assert.equal(missileTargets(sim, pilot).length, 2);
  assert.notEqual(pilot.target, targets[8].id);
  const locked = pilot.tracks.find((t) => t.lock === 1);
  pilot.tracks = [locked, locked, { ...locked, id: 'gone' }];
  assert.deepEqual(missileTargets(sim, pilot), [locked.id]);
  sim.setConfig({ mode: 'Team Deathmatch' });
  sim.find(locked.id).team = pilot.team;
  assert.deepEqual(missileTargets(sim, pilot), []);
  sim.setTargeting({ multiLock: false });
  aim(sim, pilot);
  assert.ok(pilot.tracks.length <= 1);
}
{
  const { sim, pilot, step } = arena(0);
  const bot = sim.addBot();
  bot.position.set(0, 0, 1700);
  sim.scenarioPilot = (s) => {
    s.input = { fire: true };
    return true;
  };
  sim.setTargeting({ noCooldowns: true, disableBotFire: true, invulnerableTargets: true });
  step(3, { fire: true });
  assert.equal(bot.shots, 0);
  assert.equal(pilot.shots, 3);
  assert.equal(sim.damage(bot, pilot, 1000, 'Railgun'), false);
  sim.setTargeting(targetingDefaults);
  step();
  assert.equal(bot.shots, 1);
  assert.equal(sim.damage(bot, pilot, 1000, 'Railgun'), true);
}
assert.deepEqual(validateTargeting(targetingDefaults), targetingDefaults);
assert.deepEqual(
  validateTargeting({
    lockTime: -1,
    maxTracked: 9,
    tracking: 1,
    speedOverride: Infinity,
    priority: 'fake',
    bogus: true,
  }),
  {},
);
assert.equal(validInput({ release: true }), true);
assert.equal(validInput({ release: 1 }), false);
assert.equal(held({ release: true }).release, false);
console.log('Interception, launch physics, selection, release, independent locks, salvos and solo overrides passed');
