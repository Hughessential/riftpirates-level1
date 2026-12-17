import assert from 'node:assert/strict';
import { targetingSchema as rules } from '../shared/TargetingConfig.js';
import {
  presentationSchema,
  sections,
  targetingDefaults,
  scenarioFields,
} from '../src/arena/targeting/TargetingConfig.js';
import { developerPage, playerPage } from '../src/arena/targeting/TargetingPanels.js';
import {
  adjustLimits,
  cosmetics,
  exportPreset,
  importPreset,
  palettes,
  playerGroups,
  presets,
  TargetingPresets,
  validField,
} from '../src/arena/targeting/TargetingPresets.js';

// Every displayed field must have a live spec, a valid default and an individual
// reset. Keep room authority, solo mechanics and debug overrides out of F1.
const developer = developerPage(),
  player = playerPage();
for (const [source, schema] of [
  ['tg', presentationSchema],
  ['tg-rule', rules],
  ['scenario-field', scenarioFields],
]) {
  for (const [key, spec] of Object.entries(schema)) {
    assert.ok(validField(spec, spec.default), key);
    assert.ok(developer.includes(`data-${source}="${key}"`), key);
    assert.ok(developer.includes(`data-tg-default="${key}" data-source="${source}"`), key);
  }
}
assert.doesNotMatch(player, /data-(?:tg-rule|scenario|tg-preview|config|tg-sound|tg-name)/);
assert.equal((developer.match(/data-tg-group=/g) || []).length, 14);
const safe = cosmetics(targetingDefaults);
for (const key of ['legacy', 'forceProfile', ...Object.keys(sections.diagnostics), ...Object.keys(rules)]) {
  assert.ok(!Object.hasOwn(safe, key), key);
  assert.ok(!player.includes(`data-tg="${key}"`), key);
}
for (const key of Object.values(playerGroups).flat()) {
  assert.ok(Object.hasOwn(safe, key), key);
  assert.ok(player.includes(`data-tg="${key}"`), key);
}

const library = new TargetingPresets();
const original = library.settings;
assert.equal(library.active, 'Standard');
assert.deepEqual(original, targetingDefaults);
for (const id of Object.keys(presets)) {
  assert.ok(library.load(id));
  assert.equal(original, library.settings);
  assert.deepEqual(importPreset(exportPreset(original)), cosmetics(original));
}
for (const palette of Object.values(palettes)) {
  const settings = { ...targetingDefaults, ...palette };
  assert.deepEqual(importPreset(exportPreset(settings)), cosmetics(settings));
}
assert.equal(library.load('missing'), false);
library.load('Standard');
library.remember();
library.settings.scale = 1.17;
library.settings.diagnostics = true;
library.settings.legacy = true;
library.edited();
library.compare();
assert.equal(original.scale, 1);
library.compare();
assert.equal(original.scale, 1.17);
assert.equal(library.active, 'Custom');
assert.equal(library.save('Sweep'), '');
assert.equal(library.save('Copy', 'duplicate'), '');
assert.equal(library.save('Vivid', 'rename'), '');
assert.equal(library.custom.has('Copy'), false);
assert.ok(library.save('Sweep', 'rename'));
assert.ok(library.save('Sweep', 'duplicate'));
assert.ok(library.save('   '));
assert.ok(library.save('X'.repeat(41)));
assert.ok(library.save('A\nB'));
assert.ok(library.load('custom:Sweep'));
assert.equal(original.legacy, false);
assert.equal(original.diagnostics, false);
original.scale = 1.2;
library.edited();
assert.equal(library.save('Sweep'), '');
assert.equal(library.custom.get('Sweep').scale, 1.2);
const saved = JSON.parse(JSON.stringify(library.record()));
const restored = new TargetingPresets();
restored.restore(saved, false);
assert.equal(restored.active, 'custom:Sweep');
assert.deepEqual(restored.settings, original);
assert.ok(restored.delete());
assert.equal(restored.active, 'Custom');
assert.equal(restored.load('custom:Sweep'), false);
restored.load('Minimal');
restored.load('Custom');
assert.equal(restored.settings.scale, 1.2);
assert.ok(restored.load('custom:Vivid'));
assert.equal(restored.settings.scale, 1.17);
assert.equal(restored.custom.size, 1);

// Legacy Camera & HUD toggle migrates only without a new valid settings version.
restored.restore(undefined, false);
assert.equal(restored.settings.prediction, false);
assert.equal(restored.active, 'Custom');
restored.restore(undefined);
assert.deepEqual(restored.settings, targetingDefaults);
const v1 = { kind: 'crucible-targeting', version: 1, settings: { scale: 1.5, prediction: false } };
assert.deepEqual(importPreset(JSON.stringify(v1)), { ...safe, ...v1.settings });
restored.restore(v1);
assert.equal(restored.settings.scale, 1.5);
assert.equal(restored.settings.prediction, false);
restored.restore({ ...saved, version: 9 });
assert.deepEqual(restored.settings, targetingDefaults);
restored.restore({ ...saved, settings: { lime: 'invalid' } });
assert.deepEqual(restored.settings, targetingDefaults);
restored.restore({ ...saved, active: { toString: null }, custom: [null, ['Invalid', { scale: 0 }]] });
assert.equal(restored.active, 'Custom');
assert.equal(restored.custom.size, 0);
assert.equal(restored.settings.scale, 1.2);

for (const data of [
  '{',
  '[]',
  '0'.repeat(32769),
  JSON.stringify({ ...v1, version: 3 }),
  JSON.stringify({ ...v1, room: {} }),
  ...[
    null,
    [],
    {},
    { enabled: 1 },
    { lime: '#0f0' },
    { profile: 'Unknown' },
    { snap: null },
    { scale: 0 },
    { scale: 1.001 },
    { scale: '1.2' },
    { minDots: 8, maxDots: 3 },
    { alignThreshold: 10, releaseThreshold: 10 },
    { legacy: true },
    { diagnostics: true },
    { tracking: false },
    { multiLock: true },
    { speedOverride: 300 },
    { lockTime: 0 },
    { constructor: 0 },
    { ['__proto__']: false },
  ].map((settings) => JSON.stringify({ ...v1, settings })),
]) {
  assert.equal(importPreset(data), null, data.slice(0, 90));
}
for (const [key, value, other, expected] of [
  ['maxDots', 1, 'minDots', 1],
  ['minDots', 10, 'maxDots', 10],
  ['minSeparation', 80, 'maxSeparation', 80],
  ['alignThreshold', 16, 'releaseThreshold', 16.5],
  ['releaseThreshold', 2, 'alignThreshold', 1.5],
  ['bracketMin', 250, 'bracketMax', 250],
  ['diamondMax', 24, 'diamondMin', 24],
]) {
  const state = { ...targetingDefaults, [key]: value };
  if (key === 'minSeparation') state.maxSeparation = 32;
  if (key === 'diamondMax') state.diamondMin = 100;
  assert.equal(adjustLimits(state, key), other);
  assert.equal(state[other], expected);
  assert.deepEqual(importPreset(exportPreset(state)), cosmetics(state));
}
console.log('PASS targeting preferences, UI coverage, presets, migration, range checks and isolation');

if (process.argv.includes('--browser')) {
  const { targetingSession } = await import('./targeting-harness.mjs');
  await targetingSession({ width: 1450, height: 920 }, async ({ page, run, wait }) => {
    const f = '#labPage-crTargeting ';
    await page.select('.crDesktop [data-section]', 'crTargeting');
    const click = (q) => page.click(f + q),
      val = (q) => page.$eval(f + q, (el) => el.value);
    const show = (key) => run((key) => a.panel.targetTools.jump(key), key);
    const input = async (q, v) =>
      page.$eval(
        f + q,
        (el, v) => {
          el.value = v;
          for (const event of ['input', 'change']) el.dispatchEvent(new Event(event, { bubbles: true }));
        },
        v,
      );
    const setname = (value) => input('[data-tg-name]', value);
    const settings = () => run(() => JSON.parse(localStorage.getItem('riftpirates-crucible-settings-v1'))?.targeting);
    const action = (key) => click('[data-tg-action="' + key + '"]');
    await run(() => {
      a.panel.edit({ pointerLock: false, mode: 'Free Flight' });
      a.start(0);
      a.open();
      a.panel.select('Targeting');
      a.panel.sync();
    });
    await wait(() => a.running && a.sim.tick > 3);
    await show('general');
    await page.keyboard.down('w');
    await click('[data-tg=connector]');
    assert.ok(await run(() => a.input.keys.has('KeyW')));
    await page.keyboard.up('w');
    assert.equal((await settings()).settings.connector, false);
    assert.equal(await run(() => a.me.shots), 0);
    await page.focus(f + 'input[type=number][data-tg=scale]');
    await page.keyboard.press('w');
    await page.keyboard.press('1');
    assert.ok(await run(() => !a.input.keys.has('KeyW') && !a.input.keys.has('Digit1') && !a.me.armorTime));
    await page.keyboard.press('Escape');
    await click('[data-tg-default=scale]');
    await input('input[type=number][data-tg=scale]', '1.28');
    assert.equal((await settings()).settings.scale, 1.28);
    await show('tracking');
    await click('[data-tg-rule=multiLock]');
    assert.ok(await run(() => a.sim.targeting.multiLock));
    await show('feedback');
    await page.select(f + '[data-tg=profile]', 'Plasma');
    assert.ok(await run(() => a.targeting.settings.forceProfile));
    await show('diagnostics');
    await click('[data-tg=diagnostics]');
    await click('[data-tg=debugRay]');
    await wait(() => a.panel.targetTools.metrics.textContent.length > 10 && a.targeting.settings.layers);

    assert.equal((await settings()).settings.forceProfile, undefined);
    assert.equal((await settings()).settings.multiLock, undefined);
    assert.equal((await settings()).settings.layers, undefined);
    console.log('PASS live changes, hold thrust, typed keys, solo overrides, diagnostics and no shot');
    await show('presets');
    await setname('Dusk');
    await action('save');
    assert.equal((await settings()).active, 'custom:Dusk');
    await action('duplicate');
    assert.equal((await settings()).active, 'custom:Dusk copy 1');
    await setname('Dawn');
    await action('rename');
    assert.equal((await settings()).active, 'custom:Dawn');
    await action('delete');
    assert.equal((await settings()).custom.length, 1);
    await page.select(f + '[data-tg-preset]', 'custom:Dusk');
    await action('copy');
    assert.equal(JSON.parse(await val('[data-tg-json]')).settings.scale, 1.28);
    await input(
      '[data-tg-json]',
      JSON.stringify({ kind: 'crucible-targeting', version: 1, settings: { multiLock: true } }),
    );
    await action('import');
    assert.equal((await settings()).active, 'custom:Dusk');
    await input(
      '[data-tg-json]',
      JSON.stringify({ kind: 'crucible-targeting', version: 1, settings: { scale: 1.18 } }),
    );
    await action('import');
    assert.equal((await settings()).settings.scale, 1.18);
    await action('compare');
    assert.equal((await settings()).settings.scale, 1.28);
    await show('colors');
    await input('[data-tg=green][type=text]', '#ABCDEF');
    assert.equal((await settings()).settings.green, '#ABCDEF');
    await show('presets');
    await action('save');
    assert.equal((await settings()).active, 'custom:Dusk');
    assert.equal((await settings()).custom[0][1].green, '#ABCDEF');
    console.log('PASS saved names, overwrite, rename, duplicate, delete, copy, malformed import, A/B and colors');
    await click('[data-scenario=reference]');
    await wait(() => a.paused && a.targeting.scenarios.reference);
    assert.equal(await run(() => a.targeting.settings.scale), 1);
    assert.equal((await settings()).settings.scale, 1.28);
    await page.keyboard.press('F1');
    await page.click('.crSettings [data-page="0"]');
    await page.click('.crSettings [data-pref=mute]');
    assert.equal((await settings()).settings.scale, 1.28);
    await page.keyboard.press('F1');
    await page.keyboard.press('F3');
    await wait(() => !a.targeting.scenarios.reference && a.targeting.settings.scale === 1.28);
    console.log('PASS reference does not overwrite custom settings including unrelated F1 saves');
    await run(() => {
      a.input.rebind = 'lock';
      a.input.bind('KeyL');
    });
    await page.keyboard.down('l');
    await wait(() => !a.me.target && a.me.aimControl.released);
    await page.keyboard.up('l');
    await page.keyboard.press('l');
    await wait(() => a.me.target && !a.me.aimControl.released);
    console.log('PASS remapped keyboard tap to select and hold to release');
    await page.keyboard.press('F1');
    await page.click('.crSettings [data-page="4"]');
    assert.equal(await page.$eval('.crSettings [data-tg-preset]', (el) => el.value), 'custom:Dusk');
    await page.click('.crSettings [data-tg=centerDot]');
    assert.equal((await settings()).settings.centerDot, false);
    await page.click('.crSettings [data-page="3"]');
    await page.click('.crSettings [data-pref=prediction]');
    assert.equal((await settings()).settings.prediction, false);
    await page.keyboard.press('F1');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await wait(() => window.RIFT?.arena?.environment);
    assert.ok(
      await run(() => {
        window.a = RIFT.arena;
        return (
          a.targeting.settings.scale === 1.28 &&
          !a.targeting.settings.prediction &&
          !a.settings.prediction &&
          !a.targeting.settings.centerDot &&
          !a.solo.targeting.multiLock &&
          !a.targeting.settings.forceProfile
        );
      }),
    );
    console.log('PASS F1 legacy sync and reload isolation');

    const count = await run(() => {
      const tools = a.panel.targetTools;
      for (const field of tools.fieldMap.values()) {
        const { spec, key, source, elements } = field;
        const element = elements[0];
        const value = spec.color
          ? '#EA08A0'
          : typeof spec.default === 'boolean'
            ? !spec.default
            : spec.options
              ? spec.options[1]
              : spec.min === spec.default
                ? spec.max
                : spec.min;
        if (element.type === 'checkbox') element.checked = value;
        else element.value = value;
        for (const event of ['input', 'change']) element.dispatchEvent(new Event(event, { bubbles: true }));
        if (tools.read(source)[key] !== value) throw Error('Disconnected input ' + key);
        element.closest('.tgRow').querySelector('[data-tg-default]').click();
        if (tools.read(source)[key] !== spec.default) throw Error('Failed reset ' + key);
      }
      return tools.fieldMap.size;
    });
    assert.equal(
      count,
      Object.keys(presentationSchema).length + Object.keys(rules).length + Object.keys(scenarioFields).length,
    );
    console.log('PASS individual live edits and resets across all', count, 'targeting controls');
  });
}
