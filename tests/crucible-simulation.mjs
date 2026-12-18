import assert from 'node:assert/strict';
import { Vector3, Quaternion } from 'three';
import { Simulation } from '../shared/Simulation.js';
import { validateConfig, weapons, defaults } from '../shared/Config.js';
import { leadPoint } from '../shared/Weapons.js';

const near = (a, b, tolerance = 0.00001) => assert(Math.abs(a - b) < tolerance, a + ' differs from ' + b);
const single = (config) => {
  const sim = new Simulation({ spawnProtection: 0, ...config });
  sim.addPlayer('p');
  return sim;
};
function ticks(sim, count, intent = {}) {
  const input = new Map([['p', intent]]);
  for (let i = 0; i < count; i++) sim.step(input);
}
const nose = new Vector3(0, 0, -1),
  up = new Vector3(0, 1, 0);
assert.deepEqual(validateConfig(defaults), defaults);
assert.deepEqual(validateConfig({ assist: 'Tactical', seed: NaN, speed: Infinity, team: 1, godMode: 1 }), {});

for (const [key, axis, sign] of [
  ['strafe', 'x', 1],
  ['forward', 'z', -1],
  ['lift', 'y', 1],
]) {
  for (const dir of [-1, 1]) {
    const s = single();
    ticks(s, 30, { [key]: dir });
    assert(s.find('p').velocity[axis] * sign * dir > 120);
  }
}
{
  const s = single({ rotation: 180 }),
    p = s.find('p');
  ticks(s, 60, { pitch: 1 });
  near(up.clone().applyQuaternion(p.quaternion).y, -1);
  ticks(s, 120, { lift: 1 });
  assert(p.velocity.y < -100);
  ticks(s, 60, { pitch: 1 });
  near(p.quaternion.angleTo(new Quaternion()), 0);
  ticks(s, 60, { roll: 0.9 });
  near(up.clone().applyQuaternion(p.quaternion).y, -1);
  ticks(s, 10, { boost: true });
  assert(p.boost < 1 && p.boosting);
  ticks(s, 60, { boost: true });
  assert(p.velocity.length() > defaults.speed);
  ticks(s, 60, { brake: true });
  assert(p.velocity.length() < 1);
  const before = p.quaternion.clone();
  ticks(s, 1, { dodge: 1 });
  assert(p.rolling && p.velocity.x < 0);
  ticks(s, 30);
  near(before.angleTo(p.quaternion), 0);
}
{
  function run(fps) {
    const s = single({ assist: 'Inertial' });
    let remainder = 0;
    for (let i = 0; i < fps * 2; i++) {
      remainder += 60;
      ticks(s, Math.floor(remainder / fps), { yaw: 0.55, lift: 0.5, forward: 0.8, roll: 0.12 });
      remainder %= fps;
    }
    const p = s.find('p'),
      initial = p.velocity.clone();
    ticks(s, 60, { pitch: 1 });
    near(initial.distanceTo(p.velocity), 0);
    return s.snapshot().ships[0];
  }
  for (const fps of [24, 30, 60, 120, 144]) assert.deepEqual(run(fps), run(60));
}
{
  const s = single({ spread: 0, rotation: 180 }),
    p = s.find('p');
  ticks(s, 30, { pitch: 1 });
  ticks(s, 1, { fire: true });
  near(s.projectiles[0].velocity.clone().normalize().dot(nose.clone().applyQuaternion(p.quaternion)), 1);
  const image = JSON.parse(JSON.stringify(s.snapshot()));
  const replica = new Simulation();
  replica.applySnapshot(image);
  assert.equal(replica.projectiles[0].source, p.id);
  replica.predict('p', { forward: 1 });
  ticks(s, 1, { forward: 1 });
  near(replica.find('p').position.distanceTo(p.position), 0);
}
{
  const sim = single({ assist: 'Inertial' });
  const ship = sim.find('p');
  ticks(sim, 10, { forward: -0.6 });
  near(ship.reverseThrust, 0.6);
  const remote = new Simulation();
  remote.applySnapshot(JSON.parse(JSON.stringify(sim.snapshot())));
  near(remote.find('p').reverseThrust, 0.6);
  remote.predict('p', {});
  assert.equal(remote.find('p').reverseThrust, 0);
  ticks(sim, 1);
  assert(ship.velocity.z > 0 && !ship.reverseThrust, 'Backward drift is not reverse thrust');
  for (const override of ['brake', 'boost']) {
    ticks(sim, 1, { forward: -1, [override]: true });
    assert.equal(ship.reverseThrust, 0);
  }
}
for (const primary of weapons) {
  const s = single({ spawnSeparation: 320, criticalChance: 0, shield: 40, respawnDelay: 1 });
  const p = s.updatePlayer('p', { primary });
  const b = s.addPlayer('b');
  ticks(s, 60);
  assert.equal(p.lock, 1);
  const startHealth = b.health + b.shield;
  ticks(s, 40, { fire: true });
  assert(p.hits > 0 && b.health + b.shield < startHealth, primary + ' failed to hit');
  const remaining = b.shield;
  ticks(s, 380);
  assert(b.shield > remaining, primary + ' failed to recharge');

  s.restart();
  s.world.add(7, 'panel', new Vector3(0, 0, 70), new Quaternion(), new Vector3(250, 250, 0.2));
  ticks(s, 180, { fire: true });
  assert.equal(p.lock, 0);
  assert.equal(p.hits, 0, primary + ' breached cover');
  near(b.health + b.shield, startHealth);
}
{
  const s = single({
    spawnSeparation: 180,
    criticalChance: 0,
    damage: 10,
    scoreLimit: 2,
    respawnDelay: 0.5,
    spawnProtection: 0.1,
  });
  const p = s.updatePlayer('p', { primary: 'Railgun' }),
    b = s.addPlayer('b');
  ticks(s, 10);
  ticks(s, 1, { fire: true });
  assert(b.dead && p.kills === 1 && b.lastAttacker === 'p' && b.breakdown.Railgun > 0);
  ticks(s, 31);
  assert(!b.dead && b.protection > 0 && !s.world.blocked(b.position, b.position, 11));
  assert(b.position.distanceTo(p.position) > 90);
  s.setConfig({ scoreLimit: 1 });
  ticks(s, 1);
  assert.equal(s.winner, p.id);
  s.restart();
  assert.equal(s.winner, null);
  assert.equal(p.kills, 0);
  assert.equal(b.deaths, 0);
  b.velocity.x = 90;
  assert(leadPoint(p, b, 900).x > 0);
}
{
  const s = single({ mode: 'Team Deathmatch', damage: 10, scoreLimit: 1 });
  const p = s.find('p'),
    b = s.addPlayer('b', { team: 1 });
  const other = s.addPlayer('c', { team: 2 });
  s.damage(b, p, 1000, 'Ram');
  assert.equal(p.kills, 0);
  assert.equal(s.teamScores[1], 0);
  s.damage(other, p, 1000, 'Ram');
  ticks(s, 1);
  assert.equal(s.winner, 'Team 1');
  s.restart();
  b.position.set(0, 0, 1500);
  other.position.set(0, 0, 0);
  s.updatePlayer('p', { primary: 'Railgun' });
  ticks(s, 1, { fire: true });
  assert(!other.dead && !b.dead);
  s.setConfig({ friendlyFire: true });
  ticks(s, 90, { fire: true });
  assert(b.dead && !other.dead && p.kills === 0);
}
{
  const s = single({ assist: 'Inertial', spawnSeparation: 300 });
  const p = s.find('p');
  s.world.add(7, 'panel', new Vector3(0, 0, 250), new Quaternion(), new Vector3(250, 250, 0.1));
  p.velocity.z = -6800;
  ticks(s, 1);
  assert(p.position.z >= 261 && p.velocity.z > 0, 'swept hull');
  s.setConfig({ collision: 'Disabled', combatRadius: 600, infiniteBoost: true });
  ticks(s, 300, { boost: true });
  assert(p.position.length() < 670);
}
{
  const s = single({ assist: 'Inertial', spawnSeparation: 120 });
  const p = s.find('p'),
    b = s.addPlayer('b');
  p.velocity.z = -4800;
  b.velocity.z = 4800;
  ticks(s, 1);
  assert(p.position.z > b.position.z && b.velocity.z < 0, 'swept ram');
}
{
  const s = single({ mode: 'Stress' });
  for (let i = 0; i < 23; i++) s.addBot({ team: (i % 2) + 1 });
  s.restart();
  ticks(s, 600);
  const bots = s.ships.slice(1);
  assert(bots.some((b) => b.kills > 0));
  assert(bots.some((b) => Math.abs(b.velocity.y) > 30));
  assert(bots.every((b) => Number.isFinite(b.nav.length()) && !s.world.blocked(b.position, b.position)));
  assert(s.projectiles.length <= 512 && s.events.length <= 192);
  s.removeBot(bots[0].id);
  assert(!s.find(bots[0].id));
  s.setConfig({ freezeAI: true });
  const stationary = bots.find((b) => !b.dead && s.find(b.id));
  const position = stationary.position.clone();
  ticks(s, 1);
  assert(position.equals(stationary.position));
  s.setConfig({ combatRadius: 600, spawnSeparation: 120 });
  s.restart();
  assert(
    s.ships.every((a) => s.ships.every((b) => a === b || a.position.distanceTo(b.position) >= 22)),
    'crowded starts still separate ships',
  );
}
{
  const s = single({
    assist: 'Inertial',
    combatRadius: 600,
    infiniteBoost: true,
    speed: 750,
    acceleration: 3000,
    boostMultiplier: 5,
    inertia: 0.1,
    afterburner: 10,
    vectorThrusters: 10,
  });
  const p = s.updatePlayer('p', { classId: 'Racer', build: 'Custom' });
  ticks(s, 600, { boost: true, yaw: 0.5 });
  assert(p.position.length() < 1000, 'boundary remains effective at extreme thrust');
}
{
  const s = single({ mode: 'Training', spawnSeparation: 500 });
  const b = s.addBot();
  ticks(s, 60);
  near(b.velocity.length(), 0);
  s.setConfig({ targetSpeed: 80 });
  ticks(s, 120);
  assert(b.velocity.length() > 0 && !b.shots);
  s.updatePlayer('p', { build: 'Custom' });
  s.setConfig({ hullBoost: 3, hotshot: 2, Cruiser_speed: 1.15 });
  near(s.find('p').maxHealth, defaults.hull + 180);
  near(s.find('p').stats.damage, 1.25 ** 2);
  near(s.find('p').stats.speed, defaults.speed * 1.15);
  s.updatePlayer(b.id, { classId: 'Racer' });
  near(b.stats.speed, defaults.speed * 1.3);
}
{
  const s = single({ spawnSeparation: 800, criticalChance: 0 });
  const pilot = s.find('p'),
    b = s.addPlayer('b');
  ticks(s, 60);
  ticks(s, 1, { alt: true });
  assert.equal(s.projectiles[0].target, b.id);
  const dodge = new Map([[b.id, { dodge: 1 }]]);
  s.step(dodge);
  assert.equal(s.projectiles[0].target, null, 'a dodge breaks guidance');
  ticks(s, 90);
  assert.equal(b.shield, b.maxShield, 'dodge clears missile blast');
  s.restart();
  ticks(s, 60);
  ticks(s, 1, { alt: true });
  s.world.add(7, 'panel', new Vector3(0, 0, 400), new Quaternion(), new Vector3(200, 200, 12));
  ticks(s, 1);
  assert.equal(pilot.lock, 0, 'cover breaks lock');
  assert.equal(s.projectiles[0].target, null, 'cover breaks missile tracking');
  ticks(s, 50);
  assert.equal(b.shield, b.maxShield);
}
{
  const s = single({ mode: 'Free-for-all', timeLimit: 1 });
  const p = s.find('p'),
    b = s.addPlayer('b');
  ticks(s, 60);
  assert.equal(s.winner, 'Draw');
  s.setConfig({ timeLimit: 0, respawnDelay: 0.5, spawnProtection: 1 });
  s.restart();
  ticks(s, 61);
  s.damage(b, p, 400, 'Railgun');
  ticks(s, 31);
  assert(!b.dead && b.protection > 0);
  s.step(new Map([[b.id, { fire: true }]]));
  assert.equal(b.protection, 0, 'firing removes spawn shield');
}
console.log(
  'Crucible simulation passed • 6DOF, all weapons, sweeps, cover, scores, teams, bots, prediction and builds',
);
