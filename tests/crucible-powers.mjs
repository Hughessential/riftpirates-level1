import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { Simulation } from '../shared/Simulation.js';
import { weaponStats } from '../shared/Weapons.js';
import { weapons } from '../shared/Config.js';
import { held, validInput } from '../shared/protocol.js';
import { ULTRA_ULTIMATE_DEFAULTS, BLACK_ARMOR_DEFAULTS } from '../src/config/abilities.js';

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b);
function setup(config = {}) {
  const sim = new Simulation({
    mode: 'Free Flight',
    spawnProtection: 0,
    criticalChance: 0,
    spread: 0,
    gravity: false,
    ...config,
  });
  const me = sim.addPlayer('p', { team: 1 });
  me.position.set(0, 0, 2400);
  me.quaternion.identity();
  const ultra = { ...ULTRA_ULTIMATE_DEFAULTS, fieldRadius: 330 };
  sim.powers = { armor: { ...BLACK_ARMOR_DEFAULTS }, ultra, hullLength: 22 };
  const step = (input = {}) => sim.step(new Map([['p', input]]));
  const wait = (n) => {
    for (let i = 0; i < n; i++) step();
  };
  return { sim, me, ultra, step, wait };
}

assert(validInput({ armor: true }));
for (const key of ['godMode', 'armorTime', 'ultra', 'ultraActive', 'armorCooldown', 'blinkAxis'])
  assert(!validInput({ [key]: true }));
assert(!validInput({ armor: 1 }));
assert(!held({ armor: true, ultra: true }).armor && !held({ ultra: true }).ultra);

{
  const { sim, me, step, wait } = setup();
  delete sim.powers;
  step({ armor: true, ultra: true });
  assert(!me.ultraActive);
  assert.equal(me.armorTime, 5);
  const health = [me.health, me.shield];
  for (const type of ['Rift', 'Ram', 'Impact', ...weapons]) assert(!sim.damage(me, null, 9999, type));
  assert.deepEqual([me.health, me.shield], health);
  wait(299);
  near(me.armorTime, 1 / 60);
  step({ armor: true });
  assert.equal(me.armorTime, 0);
  assert.equal(me.armorCooldown, 20);
  assert(sim.damage(me, null, 10, 'Impact'));
  sim.setConfig({ godMode: true });
  assert(!sim.damage(me, null, 10, 'Impact'));
  wait(1198);
  step({ armor: true });
  assert(!me.armorTime);
  step({ armor: true });
  assert.equal(me.armorTime, 5);
  sim.setConfig({ godMode: false });
  assert(!sim.damage(me, null, 10, 'Impact'));
  sim.restart();
  assert(!me.armorTime && !me.armorCooldown);
}

{
  const { sim, me, ultra, step, wait } = setup({ mode: 'Team Deathmatch', friendlyFire: true });
  const add = (id, x, y, z, team = 2) => {
    const o = sim.addPlayer(id, { team });
    o.position.copy(me.position).add(new Vector3(x, y, z));
    return o;
  };
  const target = add('target', 30, 40, 100);
  const friend = add('friend', 0, 100, 0, 1);
  const out = add('far', 0, 0, 331);
  const covered = add('covered', -100, 0, 0);
  const protectedShip = add('protected', 120, 0, 0);
  protectedShip.protection = 1;
  const evading = add('rolling', 0, -150, 0);
  evading.rolling = evading.rollTime = 0.42;
  evading.rollSign = 1;
  sim.world.blocked = (start, end) => end === covered.position;
  ultra.areaDps = 100;
  step({ ultra: true });
  near(me.baseDps, weaponStats(me, sim.config).damage / weaponStats(me, sim.config).interval);
  near(target.maxShield - target.shield, 20);
  assert(sim.events.some((e) => e.type === 'strike' && e.target === target.id));
  wait(11);
  near(target.maxShield - target.shield, 20);
  step();
  near(target.maxShield - target.shield, 40);
  for (const o of [friend, out, covered, protectedShip, evading]) assert.equal(o.shield, o.maxShield);
  assert(!sim.damage(me, target, 1000, 'Plasma'));
  ultra.areaDps = 0;
  wait(12);
  assert.equal(target.lastAttacker, me.id);
  assert.equal(me.kills, 1);
  assert.equal(sim.teamScores[1], 1);
  step({ armor: true, ultra: true });
  assert(!me.ultraActive && me.armorTime === 5);
  assert.equal(me.ultraCooldown, 60);
  assert(!sim.damage(me, null, 50, 'Rift'));
  step({ ultra: true });
  assert(!me.ultraActive);
  sim.restart();
  assert(!me.ultraCooldown && !me.armorTime);
}

for (const primary of weapons) {
  const { sim, me, step } = setup();
  sim.updatePlayer(me.id, { primary });
  const original = weaponStats(me, sim.config);
  const target = sim.addPlayer('other');
  target.position.copy(me.position).add(new Vector3(0, 0, -450));
  step({ ultra: true, fire: true });
  assert.deepEqual(weaponStats(me, sim.config), original);
  near(me.cooldown, original.interval - 1 / 60);
  if (original.speed) {
    assert.equal(sim.projectiles.length, original.count);
    for (const p of sim.projectiles) {
      assert(p.ultra);
      near(p.damage, original.damage * 100);
    }
    step({ ultra: true });
    assert(!me.ultraActive);
    near(sim.projectiles[0].damage, original.damage * 100);
    sim.pool.push(...sim.projectiles.splice(0));
    me.cooldown = 0;
    step({ fire: true });
    assert(!sim.projectiles[0].ultra);
    near(sim.projectiles[0].damage, original.damage);
  } else {
    assert(target.dead);
    assert(sim.events.some((e) => e.type === 'fire' && e.ultra && e.end));
    assert(sim.events.some((e) => e.type === 'voidImpact'));
  }
}

{
  const { sim, me, step, wait } = setup();
  me.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2);
  const start = me.position.clone();
  step({ ultra: true, dodge: 1 });
  assert(me.blinkAxis && me.rolling && me.boost < 1);
  wait(7);
  assert(me.position.equals(start));
  wait(1);
  near(me.position.y - start.y, 220);
  near(me.position.x, start.x);
  assert(me.previous.equals(me.position));
  assert.equal(sim.events.filter((e) => e.type === 'blink').length, 1);
  assert(!me.blinkAxis);
  sim.restart();
  assert(!me.ultraActive && !me.blinkAxis);
}
{
  const { sim, me, step, wait } = setup();
  sim.world.sweep = (a, b) => (a.distanceTo(b) > 80 ? { t: 0.25 } : null);
  step({ ultra: true, dodge: -1 });
  wait(9);
  near(me.position.x, -54.9);
  sim.restart();
  const start = me.position.clone();
  step({ ultra: true, dodge: 1 });
  step({ ultra: true });
  wait(12);
  assert(!me.blinkAxis);
  assert(me.position.equals(start));
}
console.log(
  'Crucible powers passed · timers, access, protection, fields, six weapon families, rolled and obstructed teleports',
);
