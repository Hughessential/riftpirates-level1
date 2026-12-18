import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { launchRun } from './helpers/start-run.mjs';
import { campaignGallery } from './helpers/campaign-gallery.mjs';

const photos = process.argv.includes('--shots');
const dir = fileURLToPath(new URL('../shots/campaign-targeting/', import.meta.url));
if (photos) mkdirSync(dir, { recursive: true });
const frames = [];
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, protocolTimeout: 180000,
  args: ['--mute-audio', '--no-sandbox', ...(process.env.ARENA_GPU === '1' ?
    ['--enable-gpu', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])] :
    ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])],
});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => { errors.push(e.message); console.error(e.stack); });
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const run = (fn, ...args) => page.evaluate(fn, ...args);
  await page.setViewport({ width: 1672, height: 940 });
  await page.evaluateOnNewDocument(() => {
    localStorage.setItem('riftpirates-level1-v1', JSON.stringify({
      pilotName: 'FRANKY', pilotNameConfirmed: true, tutorialComplete: true, music: 0, sfx: 0,
    }));
    window.pads = [];
    Object.defineProperty(navigator, 'getGamepads', { value: () => pads });
  });
  await page.goto(new URL('?lab=unlock', process.env.RIFT_TEST_URL || 'http://127.0.0.1:8000/').href,
    { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.RIFT && !document.getElementById('launchBtn').disabled);
  assert.ok(await run(() => RIFT.hud.sight.canvas.hidden));
  await launchRun(page);
  await run(() => {
    window.g = RIFT;
    window.h = g.hud.sight;
    window.f = h.frame;
    window.lab = g.testing;
    window.pilot = g.player;
    // Drive real input polling, world ticks, camera, HUD and WebGL render
    // at fixed intervals so captures do not depend on screenshot latency.
    const update = g.update.bind(g);
    g.update = () => {};
    window.tick = (n = 1) => { for (let i = 0; i < n; i++) update(1 / 60); };
    window.load = id => { lab.loadScene(id); tick(3); };
    window.pixels = () => {
      const data = h.ctx.getImageData(0, 0, h.ctx.canvas.width, h.ctx.canvas.height).data;
      let green = 0, white = 0, red = 0, count = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (!data[i + 3]) continue;
        count++;
        if (data[i + 1] > 220 && data[i + 2] < 110) green++;
        if (data[i] > 210 && data[i + 1] > 210 && data[i + 2] > 210) white++;
        if (data[i] > 210 && data[i + 1] < 120) red++;
      }
      return { green, white, red, count };
    };
    window.sightHidden = () => h.canvas.hidden && getComputedStyle(h.canvas).display === 'none' &&
      !f.ready && !f.assisted && !f.target && !pixels().count;
    g.director.go('TRAVERSAL_1');
    pilot.frozen = false;
    tick(6);
  });
  const shot = async name => {
    const info = await run(() => ({
      state: g.director.state, target: f.target?.label, status: f.state, assisted: f.assisted,
      time: f.solution.time, valid: f.valid, aligned: f.aligned, separation: Math.round(f.separation),
      near: f.near.toArray(), far: f.far.toArray(), scale: f.scale, enemies: g.enemies.countAlive(),
      shots: g.projectiles.player.filter(b => b.active).length, pixels: pixels(),
    }));
    console.log(name, info.status, info.target, info.separation, info.valid, info.enemies, info.shots, info.pixels);
    frames.push({ name, ...info });
    if (photos) {
      await run(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      await page.screenshot({ path: dir + name + '.png' });
    }
    return info;
  };
  const first = await shot('01-campaign-flight');
  assert.equal(first.assisted, false);
  assert.ok(first.pixels.green > 150 && first.pixels.white > 300);
  assert.ok(await run(() => pilot.reticle === h && !pilot.reticleRing && f.ready && f.showFar &&
    !g.testRun && !g.targeting.current));
  await page.keyboard.down('a');
  await run(() => tick(20));
  const apart = await shot('02-separated');
  assert.ok(apart.separation > 10 && apart.separation < 68 && !apart.aligned);
  await page.keyboard.up('a');
  await run(() => tick(28));
  const aligned = await shot('03-alignment');
  assert.ok(aligned.aligned && aligned.separation < 6);
  assert.ok(await run(() => {
    const initial = g.director.state;
    for (const state of ['INTRO', 'UPGRADE_1', 'NEXUS_TRANSITION', 'BOSS_INTRO', 'VICTORY', 'DYING', 'RESULTS']) {
      g.director.state = state;
      g.renderFrame(0);
      if (!sightHidden()) return false;
    }
    g.director.state = initial;
    g.renderFrame(0);
    return f.ready && !h.canvas.hidden;
  }));

  await run(() => {
    const e = g.enemies.spawn('elite', pilot.x, pilot.y + 4, -59,
      { fx: 13, fy: pilot.y + 7, fz: -59, hpScale: 10 });
    e.phase = 0;
    e.strafeDir = 1;
    tick(5);
  });
  const moving = await shot('04-moving-intercept');
  assert.ok(moving.valid && !moving.assisted && moving.pixels.red > 80);
  assert.ok(await run(() => f.velocity.x > 0 && f.lead.x > f.enemy.x && f.lead.distanceTo(f.far) > 25 && f.separation < 6 && !g.targeting.current));
  await page.keyboard.down('f');
  await run(() => tick(3));
  const locked = await shot('05-assist');
  assert.ok(locked.assisted && locked.status === 'LOCKED' && locked.pixels.red > 100);
  await page.keyboard.up('f');
  const miss = await run(() => {
    const enemy = f.target.object3D, predicted = f.solution.aim.clone();
    const frames = f.solution.time * 60;
    tick(Math.floor(frames));
    const actual = enemy.position.clone();
    tick();
    return predicted.distanceTo(actual.lerp(enemy.position, frames % 1));
  });
  console.log('Strafing lead error in metres', miss);
  assert.ok(miss < .15);
  assert.ok(await run(() => !g.targeting.current && !f.assisted));
  await page.keyboard.press('p');
  await run(() => tick());
  assert.ok(await run(() => sightHidden()));
  await page.keyboard.press('p');
  await run(() => {
    tick(2);
    g.testingPanel.open();
    g.testingPanel.close();
    load('approach2');
    for (const type of ['scout', 'gunship', 'heavy', 'elite']) lab.spawnEnemy(type, 5);
    tick(13);
  });
  assert.ok((await shot('06-enemy-wave')).enemies >= 12);
  await run(() => { load('boss'); tick(18); });
  await page.keyboard.down('f');
  await run(() => tick(2));
  const boss = await shot('07-boss');
  assert.ok(boss.target && boss.assisted && await run(() => f.radius <= 75));
  await run(() => { g.encounter._openCore(); tick(10); });
  const core = await shot('08-nexus-core');
  assert.ok(core.target === 'NEXUS CORE' && core.assisted && core.valid);
  assert.ok(await run(() => {
    g.augmentEffects.damageTarget(f.target, 2, false, false);
    tick();
    return f.hit?.type === 'weakpoint';
  }));
  await page.keyboard.up('f');
  await run(() => { g.encounter._closeCore(); tick(); });
  assert.ok(await run(() => f.target !== g.encounter.coreTarget));

  await run(() => load('approach1'));
  await page.keyboard.down('w');
  const occlusion = await run(() => {
    for (let i = 0; i < 50; i++) {
      tick();
      if (pilot.y < 6) continue;
      const masked = pixels();
      const x = f.near.x, y = f.near.y;
      h.settings.shipOcclusion = false;
      g.renderFrame(0);
      const full = pixels();
      h.settings.shipOcclusion = true;
      g.renderFrame(0);
      if (masked.count < full.count - 200 && masked.green && masked.white && x === f.near.x && y === f.near.y)
        return { masked, full, y: pilot.y };
    }
    return null;
  });
  console.log('Hull occlusion', occlusion);
  assert.ok(occlusion);
  await shot('09-hull-occlusion');
  if (photos) {
    await run(() => { h.settings.shipOcclusion = false; g.renderFrame(0); });
    await page.screenshot({ path: dir + '09b-occlusion-disabled.png' });
    await run(() => { h.settings.shipOcclusion = true; g.renderFrame(0); });
  }
  await page.keyboard.up('w');
  const hulls = await run(() => {
    const initial = pilot.shipId;
    const results = {};
    for (const id of ['rift-talon', 'void-corsair', 'neon-wraith', 'black-manta', 'gold-revenant', 'star-vandal']) {
      lab.setShip(id);
      g.renderFrame(0);
      const masked = pixels().count;
      h.settings.shipOcclusion = false;
      g.renderFrame(0);
      results[id] = pixels().count - masked;
      h.settings.shipOcclusion = true;
    }
    lab.setShip(initial);
    return results;
  });
  console.log('Occluded pixels by ship', hulls);
  assert.ok(Object.values(hulls).every(value => value > 0));
  await run(() => {
    load('approach3');
    lab.applyPreset('arsenal');
    lab.setAugmentRank('rapidFire', 6);
    lab.setAugmentRank('blackwakeRounds', 2);
    lab.setAugmentRank('phantomBroadside', 2);
    lab.setAugmentRank('scatterNova', 4);
    lab.setAugmentRank('twinFangs', 4);
    for (const type of ['scout', 'elite', 'heavy']) lab.spawnEnemy(type, 4);
  });
  await page.keyboard.down('Space');
  await run(() => tick(32));
  const dense = await shot('10-stacked-arsenal');
  assert.ok(dense.shots >= 40 && await run(() => f.kick > 0 && document.querySelectorAll('#campaignSight').length === 1));
  await page.keyboard.up('Space');
  await run(() => {
    lab.applyPreset('empty');
    load('approach1');
    lab.spawnEnemy('gunship', 3);
    g.testingPanel.open();
    g.testingPanel.selectTab('targeting');
    tick(4);
  });
  await shot('11-targeting-controls');
  const panel = '#labPage-targeting ';
  const checkedControls = await run(() => {
    const page = document.getElementById('labPage-targeting');
    let count = 0;
    for (const row of page.querySelectorAll('.tgRow')) {
      const input = row.querySelector('[data-sight]');
      const key = input.dataset.sight;
      const before = h.settings[key];
      const value = input.type === 'color' ? '#55aa88' : input.type === 'checkbox' ? !before :
        Number(input.max) === before ? Number(input.min) : Number(input.max);
      if (input.type === 'checkbox') input.checked = value;
      else input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (h.settings[key] !== value) throw Error('Edit failed for ' + key);
      g.renderFrame(0);
      row.querySelector('button').click();
      if (h.settings[key] !== before) throw Error('Reset failed for ' + key);
      count++;
    }
    page.querySelector('[data-sight-reset]').click();
    return count;
  });
  console.log('Live campaign settings edited and reset', checkedControls);
  assert.ok(checkedControls > 40);
  await page.select(panel + 'select', 'Minimal');
  await run(() => tick());
  assert.ok(await run(() => !h.settings.secondaryTargets && !h.settings.labels && !h.settings.dots));
  await page.select(panel + 'select', 'High Contrast');
  await run(() => tick());
  assert.ok(await run(() => h.settings.highContrast && h.settings.thickness > 1));
  await page.select(panel + 'select', 'Competitive');
  await run(() => tick());
  assert.equal(await run(() => f.scale), .89);
  await page.click(panel + '[data-sight=secondary]');
  await run(() => tick());
  assert.ok(await run(() => !h.settings.secondary && !f.showFar && h.preset === 'Custom'));
  await page.select(panel + 'select', 'Standard');
  await page.select(panel + 'select', 'Custom');
  assert.ok(await run(() => !h.settings.secondary));
  await page.click(panel + '[data-sight-reset]');
  await page.click(panel + '[data-sight=enabled]');
  await run(() => tick());
  assert.ok(await run(() => sightHidden()));
  await page.click(panel + '[data-sight-reset]');
  await run(() => {
    g.testingPanel.close();
    load('sandbox');
  });
  await page.mouse.move(630, 335);
  await page.mouse.down();
  await run(() => tick(3));
  assert.ok(await run(() => !f.assisted && Math.hypot(f.near.x - 630, f.near.y - 335) < 1 && g.weapon.shots > 0),
    'Testing Grounds pointer fire projects on the cursor');
  await page.mouse.move(718, 385, { steps: 8 });
  await run(() => tick(12));
  assert.ok(await run(() => pilot.x > 1 && pilot.y < 1 && f.showFar &&
    Math.hypot(f.near.x - 718, f.near.y - 385) < 1 && f.separation < f.scale * h.settings.width * .5));
  await page.mouse.up();
  await run(() => {
    load('sandbox');
    lab.spawnDummies();
    lab.setAugmentRank('predatorsGaze', 1);
  });
  await page.keyboard.down('f');
  await run(() => tick(12));
  assert.ok(await run(() => f.assisted && f.state === 'ACQUIRING' && Math.abs(f.lock - .5) < .01));
  await shot('12-predators-gaze');
  await run(() => tick(14));
  assert.ok(await run(() => f.locked && f.lock === 1));
  await page.keyboard.up('f');
  const beforePad = await run(() => g.weapon.shots);
  await run(() => {
    tick();
    const pad = { id: 'Campaign QA', connected: true, mapping: 'standard', index: 0,
      axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, () => ({ value: 0, pressed: false })) };
    pads.push(pad);
    tick(3);
    pad.buttons[2] = pad.buttons[7] = { value: 1, pressed: true };
    tick(3);
  });
  assert.ok(await run(n => f.assisted && pilot.reticleLock && g.weapon.shots > n, beforePad));
  await run(() => { pads.length = 0; tick(2); });
  assert.ok(await run(() => g.paused && h.canvas.hidden), 'Disconnect pauses the campaign');
  await page.keyboard.press('p');
  await run(() => tick());
  await page.keyboard.press('1');
  await run(() => tick());
  assert.ok(await run(() => pilot.blackArmorActive && f.ready));
  await page.keyboard.press('q');
  await run(() => tick(6));
  assert.ok(await run(() => pilot.rollT > 0 && f.ready));
  await shot('13-black-armor-roll');
  await run(() => { tick(40); lab.loadScene('sandbox'); tick(3); });
  await page.keyboard.press('2');
  await page.keyboard.down('f');
  await run(() => tick(6));
  assert.ok(await run(() => g.ultraUltimate.active && f.special));
  await page.keyboard.press('e');
  await run(() => tick(18));
  assert.ok(await run(() => Math.abs(pilot.x) > 5 && f.ready && f.near.visible));
  await shot('14-ultra-teleport');
  await page.keyboard.up('f');
  await run(() => { load('escape'); tick(6); });
  assert.ok(await run(() => f.ready && g.director.state === 'ESCAPE'));
  await shot('15-escape');
  await page.setViewport({ width: 1000, height: 600, deviceScaleFactor: 2 });
  await run(() => { load('sandbox'); tick(4); });
  await page.waitForFunction(() => h.canvas.width === g.viewport.width * 2);
  assert.ok(await run(() => h.ctx.canvas.width === g.viewport.width * 2 && f.ready && pixels().white > 500));
  await page.keyboard.down('Shift');
  await run(() => tick(14));
  assert.ok(await run(() => pilot.boosting && f.ready));
  await page.keyboard.up('Shift');
  await page.keyboard.down('c');
  await run(() => tick(18));
  assert.ok(await run(() => pilot.braking && f.ready));
  await page.keyboard.up('c');
  await page.setViewport({ width: 1672, height: 940, deviceScaleFactor: 1 });
  await run(() => tick(3));
  await page.setViewport({ width: 960, height: 900 });
  await run(() => { load('approach1'); tick(3); });
  const motion = await run(() => {
    const pad = { id: 'Flight QA', connected: true, mapping: 'standard', index: 0,
      axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, () => ({ value: 0, pressed: false })) };
    pads.push(pad);
    tick(4);
    const results = {};
    for (const [name, x, y, frames] of [
      ['left', -1, 0, 80], ['right', 1, 0, 155], ['down', 0, 1, 45], ['up', 0, -1, 88],
      ['diagonal', -1, 1, 62], ['reverse', 1, -1, 12], ['circle', 0, 0, 90], ['neutral', 0, 0, 22],
    ]) {
      let peak = 0;
      const start = [f.near.x, f.far.x, f.near.y, f.far.y];
      for (let i = 0; i < frames; i++) {
        pad.axes[0] = name === 'circle' ? Math.cos(2 * Math.PI * i / frames) : x;
        pad.axes[1] = name === 'circle' ? Math.sin(2 * Math.PI * i / frames) : y;
        tick();
        if (!f.ready || !f.showFar || f.assisted) throw Error('Lost passive sight during ' + name);
        const gap = f.separation / (h.settings.width * f.scale);
        if (!(gap < .5)) throw Error('Excessive gap during ' + name + ': ' + gap);
        peak = Math.max(peak, gap);
      }
      if (name !== 'reverse' && (x * (f.near.x - start[0]) < 0 || x * (f.far.x - start[1]) < 0 ||
          y * (f.near.y - start[2]) < 0 || y * (f.far.y - start[3]) < 0))
        throw Error('Sight moved opposite the ship during ' + name);
      results[name] = { x: pilot.x, y: pilot.y, peak };
    }
    if (!f.nested || f.separation > .05 * h.settings.width * f.scale) throw Error('Failed to settle');
    return results;
  });
  console.log('Narrow viewport, peak gap in bracket widths', motion);
  assert.ok(motion.left.x <= -21 && motion.right.x >= 21 && motion.down.y <= -8 && motion.up.y >= 12);
  await page.setViewport({ width: 1672, height: 940, deviceScaleFactor: 1 });
  await run(async () => { await lab.enterCrucible(); });
  assert.ok(await run(() => sightHidden() && !!g.arena));
  await run(() => { g.arena.targeting.scenario('reference'); g.arena.render(0); });
  assert.ok(await run(() => g.arena.targeting.frame.valid && h.renderer instanceof g.arena.targeting.renderer.constructor &&
    !("nearDistance" in g.arena.targeting.settings)));
  if (photos) {
    await page.screenshot({ path: dir + '16-crucible-reference.png' });
    writeFileSync(dir + 'frames.json', JSON.stringify(frames, null, 2));
    await campaignGallery(browser, dir, frames, await run(() => g.arena.targeting.frame.near.toArray()));
  }
  assert.deepEqual(errors, []);
  console.log('PASS campaign, staged encounters, live controls, keyboard, gamepad, powers and Crucible');
} finally {
  await browser.close();
}
