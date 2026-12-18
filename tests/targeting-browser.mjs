import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { targetingSession, output, hardware } from './targeting-harness.mjs';

const gallery = process.argv.includes('--shots');
const design = { width: 1672, height: 940 };
const panel = '#labPage-crTargeting ';
const detached = '[data-panel=crTargeting] ';
const shots = [];

function writeGallery() {
  shots.sort((a, b) => a.name.localeCompare(b.name));
  writeFileSync(output + 'frames.json', JSON.stringify(shots, null, 2));
  writeFileSync(
    output + 'index.html',
    `<!doctype html><html lang=en><meta charset=utf-8>
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>Crucible targeting checks</title>
    <style>body{font:16px system-ui;background:#040b19;color:#ecffff;margin:4vw}
    main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(600px,100%),1fr));gap:2vw}
    img{display:block;width:100%;height:auto}a{color:#a8ff38;text-decoration:none}
    h1{font-size:26px}h2{font-size:16px}p{color:#7edbff}</style>
    <h1>The Crucible · targeting checks</h1><p>Open a frame to inspect the original PNG.</p><main>
    ${shots.map(({ name }) => `<a href="${name}.png"><h2>${name.replaceAll('-', ' ')}</h2><img loading=lazy alt="${name}" src="${name}.png"></a>`).join('')}
    </main></html>`,
  );
}

// Record the actual canvas, including pixel colors at all three projected points.
// Logical HUD units can differ from CSS pixels, especially on small displays.
function sampleFrame() {
  const f = a.targeting.frame,
    c = a.hud.canvas;
  const sx = c.width / a.hud.w,
    sy = c.height / a.hud.h;
  const point = (p) => [Math.round(p.x * sx), Math.round(p.y * sy)];
  const pixels = (p, r) => {
    const [x, y] = point(p);
    const radius = Math.round(r * f.scale * sx);
    const data = a.hud.ctx.getImageData(x - radius, y - radius, radius * 2, radius * 2).data;
    let green = 0,
      white = 0,
      red = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 140) continue;
      if (data[i + 1] > 200 && data[i + 2] < 80 && data[i] < 200) green++;
      if (data[i] > 215 && data[i + 1] > 215 && data[i + 2] > 215) white++;
      if (data[i] > 200 && data[i + 1] < 130 && data[i + 2] < 130) red++;
    }
    return { green, white, red };
  };
  return {
    canvas: [c.width, c.height],
    near: point(f.near),
    far: point(f.far),
    enemy: f.enemy.visible ? point(f.enemy) : null,
    target: f.target?.name,
    aligned: f.aligned,
    separation: f.separation,
    valid: f.valid,
    scale: f.scale * sx,
    lock: f.lock,
    state: f.state,
    lockCount: f.lockCount,
    range: f.distance,
    hit: f.hit?.type,
    incoming: !!f.threat,
    profile: f.profile,
    colors: { near: pixels(f.near, 113), far: pixels(f.far, 34), enemy: f.enemy.visible ? pixels(f.enemy, 50) : null },
  };
}

function checkReference(f) {
  assert.equal(f.target, 'KESTREL');
  assert.equal(Math.round(f.range), 759);
  assert.equal(Math.round(100 * f.lock), 82);
  assert.equal(f.state, 'ACQUIRING');
  assert.ok(f.valid && !f.aligned);
  const expected = { near: [694, 508], far: [885, 405], enemy: [1030, 382] };
  for (const [k, [x, y]] of Object.entries(expected)) {
    assert.ok(Math.abs(f[k][0] - x) < 6 && Math.abs(f[k][1] - y) < 6, JSON.stringify(f));
  }
  assert.ok(
    f.colors.near.green > 180 && f.colors.near.white > 300 && f.colors.far.green > 130 && f.colors.enemy.red > 150,
    JSON.stringify(f.colors),
  );
}

function withinFrame(f) {
  for (const [k, radius] of [
    ['near', 114],
    ['far', 32],
    ['enemy', 55],
  ]) {
    const [x, y] = f[k],
      [w, h] = f.canvas,
      r = radius * f.scale;
    assert.ok(x - r > 0 && x + r < w && y - r > 0 && y + r < h, `${k} clipped: ${JSON.stringify(f)}`);
  }
}

await targetingSession(design, async ({ page, run, wait, renderer, browser }) => {
  console.log(browser, renderer);
  const press = (k) => page.keyboard.press(k);
  const click = (k) => page.click(panel + k);
  async function shot(name) {
    const frame = await run(sampleFrame);
    assert.ok([...frame.near, ...frame.far, frame.scale].every(Number.isFinite), name);
    if (gallery) {
      await page.screenshot({ path: output + name + '.png' });
      shots.push({ ...frame, name });
      console.log('Captured', name);
    }
    return frame;
  }
  async function drag(selector, dx, dy) {
    const box = await page.$eval(selector, (el) => el.getBoundingClientRect().toJSON());
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 4 });
    await page.mouse.up();
  }

  await run(() => {
    window.saveBefore = JSON.stringify(g.save.data);
    if (!a.developer || !a.panelOpen || a.net) throw Error('Expected the local developer workspace');
  });
  await page.select('.crDesktop [data-section]', 'crTargeting');
  await page.select(panel + '[data-tg-preset]', 'Minimal');
  assert.equal(await run(() => a.targeting.settings.dots), false);
  await click('[data-scenario=reference]');
  await wait(() => a.paused && a.targeting.frame.target && !a.panelOpen);
  const reference = await shot('05-reference');
  console.log('Reference', reference);
  checkReference(reference);
  // The paused drill mutes gameplay tones but explicit previews can be
  // auditioned. Check actual Web Audio scheduling and voice release.
  const voices = await run(async () => {
    const audio = a.targeting.audio;
    const keys = Array.from(document.querySelectorAll('[data-tg-sound]'), (el) => el.dataset.tgSound);
    audio.play('lock');
    if (audio.voices.size) throw Error('Unexpected lock cue while paused');
    for (const key of keys) {
      await a.targeting.previewSound(key);
      const voice = [...audio.voices][0];
      if (!voice || !(voice.osc instanceof OscillatorNode)) throw Error('Missing voice for ' + key);
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Stalled voice for ' + key)), 2000);
        voice.osc.addEventListener(
          'ended',
          () => {
            clearTimeout(timer);
            resolve();
          },
          { once: true },
        );
      });
      if (audio.voices.size) throw Error('Leaked voice for ' + key);
    }
    a.targeting.settings.audio = false;
    await a.targeting.previewSound('incoming');
    if (audio.voices.size) throw Error('Targeting audio mute bypassed');
    a.targeting.settings.audio = true;
    return keys.length;
  });
  assert.equal(voices, 14);
  console.log('PASS 14 Web Audio cues, pause and mute gates and node cleanup');
  await press('F3');
  await wait(() => !a.paused && !a.targeting.scenarios.reference && a.sim.tick > 37);
  assert.equal(await run(() => a.targeting.settings.dots), false);
  await press('F2');
  await click('[data-tg-action=approved]');
  await click('[data-tg-jump=scenarios]');
  await click('[data-scenario=multi]');
  await wait(() => a.running && a.panelOpen && !a.paused && a.me.tracks.length === 4);
  const tick = await run(() => a.sim.tick);
  await click('[data-tg-group=general] summary');
  const slider = panel + 'input[type=range][data-tg=scale]';
  await page.focus(slider);
  await press('ArrowRight');
  await wait(() => a.sim.tick > 0 && a.targeting.settings.scale > 1);
  assert.ok((await run(() => a.sim.tick)) > tick);
  await click('[data-tg-default=scale]');
  assert.equal(await run(() => a.targeting.settings.scale), 1);
  await run(() => document.querySelector('#labPage-crTargeting .tgHead').scrollIntoView({ block: 'start' }));
  await shot('17-developer-tools');
  await page.click('.crDesktop [data-cr=detach]');
  const rect = () => page.$eval(detached, (el) => el.getBoundingClientRect().toJSON());
  const start = await rect();
  await drag(detached + '.labHeader strong', 48, 37);
  const moved = await rect();
  assert.ok(Math.abs(moved.x - start.x) > 20, 'Detached panel did not drag');
  await drag(detached + '[data-edge=se]', 52, -46);
  const resized = await rect();
  assert.ok(resized.width > moved.width + 20 && resized.height < moved.height - 20, 'Detached panel did not resize');
  await click('[data-tg=connector]');
  await wait(() => !a.targeting.settings.connector);
  await click('[data-tg=connector]');
  await shot('18-detached-panel');
  await page.click(detached + '[data-window=return]');
  await press('F2');
  await wait(() => !a.panelOpen);
  await press('F1');
  await page.click('.crSettings [data-page="4"]');
  await page.click('.crSettings [data-tg=centerDot]');
  assert.equal(await run(() => a.targeting.settings.centerDot), false);
  await page.click('.crSettings [data-tg=centerDot]');
  await page.click('.crSettings .crDone');
  await wait(() => !a.options.open && !a.paused);
  console.log('PASS live F1 and F2 edits, drag, resize, detachment and F3 resume');

  // Pointer and standard gamepad targeting use the normal polling loop.
  const initial = await run(() => a.me.target);
  await press('Tab');
  await wait((id) => a.me.target && a.me.target !== id, initial);
  await page.mouse.move(650, 430);
  await page.mouse.down({ button: 'middle' });
  await wait(() => !a.me.target && a.me.lock === 0);
  await page.mouse.up({ button: 'middle' });
  await run(() => {
    window.pad = {
      id: 'Targeting QA',
      connected: true,
      mapping: 'standard',
      index: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
    };
    pads.push(pad);
  });
  await wait(() => a.input.pad && !a.input.waitNeutral);
  async function button(i, held) {
    await run((i, held) => Object.assign(pad.buttons[i], { value: +held, pressed: held }), i, held);
    await wait((active) => a.input.padKeys.size > 0 === active, held);
  }
  await button(2, true);
  await button(2, false);
  await wait(() => a.me.lock === 1 && a.targeting.frame.lockCount === 4);
  await button(1, true);
  // A controller poll can fall between simulation ticks. Hold for one launch.
  await wait(() => a.me.shots > 0);
  await button(1, false);
  assert.equal(await run(() => a.me.shots), 4);
  await run(() => {
    pads.length = 0;
    a.configure({ pointerLock: true });
  });
  await page.mouse.click(650, 430);
  await wait(() => a.input.locked || a.input.drag);
  const captured = await run(() => a.input.locked);
  await press('F2');
  await wait(() => a.panelOpen && !a.input.locked && !a.paused);
  await run(() => {
    a.configure({ pointerLock: false });
    a.resume();
  });
  console.log(
    'PASS keyboard cycle, manual release, pad acquire and salvo,',
    captured ? 'pointer lock' : 'pointer drag fallback',
  );

  // Deterministic fixed steps stop CI frame rates from deciding when a short
  // impact, turn or missile warning is sampled. All movement and events flow
  // through the actual simulation, camera, effects, renderer and canvas.
  await run((software) => {
    g.update = () => {};
    if (software) a.configure({ quality: 'Low' });
    window.advance = (count, controls = {}, each = false) => {
      const input = new Map([[a.id, controls]]);
      a.controls = controls;
      for (let i = 0; i < count; i++) {
        a.sim.step(input);
        a.animationTime += 1 / 60;
        a.events();
        if (each) a.render(1 / 60);
      }
      if (!each) a.render(1 / 60);
    };
    window.drill = (key, count = 1) => {
      a.targeting.scenario(key);
      a.resume();
      advance(count);
    };
    a.configure({ mode: 'Free Flight' });
    a.start(0);
    advance(1);
  }, !hardware && !gallery);
  const idle = await shot('01-idle');
  assert.ok(idle.aligned && idle.separation < 1 && idle.colors.near.green > 180);
  await run(() => advance(9, { yaw: 0.94, pitch: 0.32 }, true));
  const turn = await shot('02-turn');
  assert.ok(!turn.aligned && turn.separation > 35 && turn.colors.far.green > 100, JSON.stringify(turn));
  await run(() => drill('stationary', 10));
  const aligned = await shot('03-aligned');
  assert.ok(aligned.aligned && aligned.valid && aligned.separation < 1);
  await run(() => drill('lateral', 14));
  const lead = await shot('04-prediction');
  assert.ok(lead.valid && !lead.aligned && lead.far[0] - lead.enemy[0] > 50);
  await run(() => drill('stationary', 52));
  const lock = await shot('06-locked');
  assert.ok(lock.lock === 1 && lock.state === 'LOCKED');
  // Over the Talon's right fin and center hull, only part of the diamond
  // should disappear. The projection, lock, and uncovered bore stay fixed.
  assert.ok(await run(() => a.targeting.settings.shipOcclusion));
  for (const offset of [[42, -35, -170.5], [-46, -300, -1109]]) {
    await run((offset) => {
      const target = a.sim.find(a.me.target);
      target.position.fromArray(offset).add(a.me.position);
      a.targeting.reset();
      a.render(0);
    }, offset);
    const masked = await run(sampleFrame);
    await run(() => {
      a.targeting.settings.shipOcclusion = false;
      a.render(0);
    });
    const full = await run(sampleFrame);
    assert.deepEqual(masked.far, full.far);
    assert.deepEqual(masked.near, full.near);
    assert.equal(masked.lock, full.lock);
    assert.ok(masked.valid && masked.colors.far.green > 0 && masked.colors.far.green < full.colors.far.green);
    await run(() => {
      a.targeting.settings.shipOcclusion = true;
    });
  }
  await run(() => drill('multi', 52));
  const multi = await shot('07-multi-lock');
  assert.equal(multi.lockCount, 4);
  assert.equal(
    await run(() => {
      advance(1, { alt: true });
      const missiles = a.sim.projectiles.filter((p) => p.source === a.id && p.target && p.weapon === 'Missile');
      return new Set(missiles.map((p) => p.target)).size;
    }),
    4,
  );
  await run(() => {
    a.configure({ fireRate: 4 });
    drill('stationary');
    advance(14, { fire: true }, true);
  });
  const rapid = await shot('08-rapid-fire');
  assert.ok(rapid.profile === 'Ballistic' && (await run(() => a.me.shots > 6 && a.targeting.frame.sustain > 0)));
  await run(() => {
    a.configure({ fireRate: 1, criticalChance: 0 });
    a.player.primary = 'Railgun';
    drill('stationary');
    advance(1, { fire: true });
  });
  const precision = await shot('09-precision');
  assert.equal(precision.profile, 'Railgun');
  assert.equal(precision.hit, 'shield');
  await run(() => {
    a.configure({ spread: 0, shield: 10 });
    a.player.primary = 'Ballistic';
    drill('stationary');
    advance(1, { fire: true });
    advance(29);
  });
  assert.equal((await shot('10-shield-break')).hit, 'break');
  await run(() => {
    a.configure({ shield: 120, criticalChance: 1 });
    drill('stationary');
    advance(1, { fire: true });
    advance(29);
  });
  assert.equal((await shot('11-critical')).hit, 'critical');
  await run(() => drill('incoming', 54));
  assert.ok((await shot('12-incoming')).incoming);
  await run(() => {
    drill('behind');
    advance(1, { cycle: true });
  });
  const edge = await shot('13-offscreen');
  assert.ok(edge.target === 'KESTREL' && !edge.enemy && !edge.valid);
  await run(() => {
    a.configure({ mode: 'Free Flight', criticalChance: 0.04, spread: 1, spawnProtection: 0 });
    a.start(0);
    // Clear the Shatterbelt so the background behind the sight itself is
    // the bright planetary limb, then reverse outwards into deep space.
    a.me.position.set(0, 3400, 5400);
    a.me.previous.copy(a.me.position);
    window.face = (x, y, z) => {
      const unit = (x, y, z) => a.me.velocity.clone().set(x, y, z).normalize();
      a.me.quaternion.setFromUnitVectors(unit(0, 0, -1), unit(x, y, z));
      a.rig.snap = true;
      advance(1);
    };
    face(0.64, 0.57, -0.98);
  });
  await shot('14-planet');
  await run(() => {
    a.me.position.set(0, -3400, 5400);
    a.me.previous.copy(a.me.position);
    face(0, -1, 0.1);
  });
  await shot('15-dark-space');
  await run(() => {
    a.configure({
      mode: 'Stress',
      spawnSeparation: 880,
      hull: 2000,
      fireRate: 4,
      damage: 0.05,
      difficulty: 'Nightmare',
      spawnProtection: 0,
    });
    a.start(15);
    advance(105, { fire: true, alt: true });
  });
  await shot('16-dense-combat');
  assert.ok(await run(() => a.sim.ships.length === 16 && a.sim.projectiles.length > 10));
  console.log('PASS independent movement, alignment, target geometry, lock, multi-lock, weapon feedback and warnings');

  // Verify the local-only controls on every path, including actual obstruction.
  await run(() => {
    for (const key of [
      'stationary',
      'moving',
      'lateral',
      'rotate',
      'toward',
      'away',
      'accelerate',
      'orbit',
      'evasive',
      'obstructed',
    ]) {
      drill(key, 3);
      const ship = a.sim.ships[1];
      if (!ship?.position.toArray().every(Number.isFinite)) throw Error(key);
      if (key === 'obstructed' && (!a.sim.world.blocked(a.me.position, ship.position) || a.me.target))
        throw Error('Cover bypass');
    }
    drill('moving', 5);
    a.targeting.scenario('freeze');
    const ship = a.sim.ships[1],
      position = ship.position.clone();
    advance(5);
    if (ship.velocity.length() || !ship.position.equals(position)) throw Error('Freeze');
    a.targeting.scenario('resume');
    advance(5);
    if (ship.position.equals(position)) throw Error('Resume');
    a.targeting.scenario('reset');
    advance(5);
    if (!a.sim.ships[1].position.equals(position)) throw Error('Reset');
    a.targeting.scenario('clear');
    if (a.sim.ships.length !== 1 || a.sim.scenarioPilot || a.me.target) throw Error('Clear');
    a.targeting.scenario('reference');
    if (a.me.maxHealth !== 240 || a.me.maxShield !== 120) throw Error('Reference inherited stress tuning');
    const before = JSON.stringify([a.me.target, a.me.tracks, a.sim.tick, a.sim.projectiles]);
    for (const el of document.querySelectorAll('[data-tg-preview]')) {
      a.targeting.preview(el.dataset.tgPreview);
      a.render(1 / 60);
    }
    const after = JSON.stringify([a.me.target, a.me.tracks, a.sim.tick, a.sim.projectiles]);
    if (before !== after) throw Error('Preview changed gameplay');
    if (saveBefore !== JSON.stringify(g.save.data)) throw Error('Campaign data mutated');
  });
  for (const [name, viewport] of [
    ['19-small', { width: 680, height: 396 }],
    ['20-retina', { width: 1920, height: 1080, deviceScaleFactor: 2 }],
    ['21-ultrawide', { width: 2560, height: 1080 }],
  ]) {
    await page.setViewport(viewport);
    await run(async () => {
      await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
      a.render(0);
    });
    const frame = await shot(name);
    withinFrame(frame);
    assert.ok(
      frame.valid && frame.colors.near.green > 35 && frame.colors.far.green > 25 && frame.colors.enemy.red > 25,
    );
    assert.equal(frame.canvas[0], viewport.width * (viewport.deviceScaleFactor || 1));
  }
  await run(() => a.dispose());
  console.log('PASS local drill controls, visual preview isolation, small display, high DPI and ultrawide');
  if (gallery) {
    assert.equal(shots.length, 21);
    writeGallery();
    console.log(output + 'index.html');
  }
});
