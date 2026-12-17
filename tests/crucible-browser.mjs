import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const output = fileURLToPath(new URL('../shots/crucible/', import.meta.url));
mkdirSync(output, { recursive: true });
const url = new URL('?lab=1&arena=crucible', process.env.RIFT_TEST_URL || 'http://127.0.0.1:8000/');
const gallery = process.argv.includes('--shots');
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  protocolTimeout: 180000,
  args: [
    '--mute-audio',
    '--no-sandbox',
    ...(process.env.ARENA_GPU === '1'
      ? ['--enable-gpu', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])]
      : ['--use-gl=swiftshader', '--enable-unsafe-swiftshader']),
  ],
});
const images = [];
try {
  const p = await browser.newPage();
  const errors = [];
  p.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.stack);
  });
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await p.setViewport({ width: gallery ? 1440 : 1100, height: gallery ? 900 : 720 });
  await p.evaluateOnNewDocument(() => {
    window.pads = [];
    Object.defineProperty(navigator, 'getGamepads', { value: () => pads });
  });
  const run = (fn, ...args) => p.evaluate(fn, ...args);
  const wait = (fn) => p.waitForFunction(fn, { timeout: 65000 });
  const key = (code) => p.keyboard.press(code);
  const click = (act) => p.click('.crDesktop [data-cr="' + act + '"]');
  const select = (group) => p.select('.crDesktop [data-section]', 'cr' + group);
  async function shot(name) {
    if (!gallery) return;
    await run(() => {
      a.render(0);
      a.panel.sample();
    });
    await p.screenshot({ path: output + name + '.png' });
    images.push(name);
    console.log('Captured', name);
  }
  await p.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await wait(() => window.RIFT?.arena?.environment);
  await run(() => {
    window.g = RIFT;
    window.a = g.arena;
    window.saveBefore = JSON.stringify(g.save.data);
    window.storageBefore = localStorage.getItem('riftpirates-level1-v1');
    a.panel.edit({ pointerLock: false });
  });
  assert.deepEqual(
    await run(() => [g.testing.active, a.panelOpen, a.running, a.config.godMode, a.config.infiniteBoost]),
    [true, true, false, false, false],
  );
  await shot('01-entry');
  await p.select('.crDesktop [data-profile=ship]', 'gold-revenant');
  await p.select('.crDesktop [data-profile=classId]', 'Racer');
  await p.select('.crDesktop [data-config=mode]', 'Free Flight');
  await click('launch');
  await wait(() => a.running && a.sim.tick > 1);
  assert.deepEqual(await run(() => [a.me.ship, a.me.classId, a.sim.ships.length, a.panelOpen]), [
    'gold-revenant',
    'Racer',
    1,
    false,
  ]);
  await p.keyboard.down('w');
  await wait(() => a.me.velocity.length() > 70);
  await key('F2');
  await select('Flight');
  assert.ok(await run(() => a.input.keys.has('KeyW')));
  const slider = '.crDesktop input[type=range][data-config=speed]';
  const box = await p.$eval(slider, (n) => n.getBoundingClientRect().toJSON());
  await p.mouse.click(box.x + box.width * 0.78, box.y + box.height / 2);
  assert.ok(await run(() => a.config.speed > 440 && a.input.keys.has('KeyW')));
  await p.keyboard.up('w');
  await click('detach');
  assert.ok(await run(() => a.windows.nodes.has('crFlight')));
  await key('F3');
  const paused = await run(() => a.sim.tick);
  await key('F4');
  assert.equal(await run(() => a.sim.tick), paused + 1);
  await key('F3');
  await select('Combat');
  await run(() => {
    window.pad = {
      id: 'Arena QA',
      connected: true,
      mapping: 'standard',
      index: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
    };
    pads.push(pad);
  });
  await wait(() => a.input.pad && !a.input.waitNeutral);
  await run(() => {
    pad.buttons[10].value = 1;
  });
  await wait(() => a.input.navigation);
  await run(() => {
    pad.buttons[10].value = 0;
    pad.buttons[1].value = 1;
  });
  await wait(() => !a.input.navigation && !a.panelOpen);
  assert.equal(await run(() => a.controls.alt), false, 'Return from the menu must not launch a missile');
  await run(() => {
    pad.buttons[1].value = 0;
    pad.axes[1] = -1;
    pad.buttons[7].value = 1;
  });
  await wait(() => a.me.shots > 0);
  const shots = await run(() => a.me.shots);
  await key('F2');
  await p.focus('.crDesktop [data-config=damage][type=number]');
  await run(() => {
    const el = document.activeElement;
    el.value = '2.5';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await wait(() => a.config.damage === 2.5);
  await p.waitForFunction((n) => a.me.shots > n && a.controls.forward === 1, {}, shots);
  await shot('02-live-tuning');
  await run(() => {
    document.activeElement.blur();
    pads.length = 0;
  });
  await wait(() => a.paused);
  await run(() => {
    a.windows.command(a.windows.nodes.get('crFlight'), '', 'left');
    a.windows.state.reserved = true;
    a.windows.sync();
  });
  assert.ok(await run(() => g.viewport.x > 0 && a.rig.camera.aspect > 0));
  await run(() => {
    a.windows.state.reserved = false;
    a.windows.reattach('crFlight');
    a.windows.sync();
    a.panel.action('pin-Combat');
    a.panel.$('[data-name]').value = 'QA';
    a.panel.action('save');
    a.panel.edit({ damage: 1 });
    a.panel.action('load');
    a.panel.$('[data-json]').value = JSON.stringify({
      kind: 'crucible',
      version: 1,
      settings: { damage: 9, invalid: true },
    });
    a.panel.action('import');
  });
  assert.equal(await run(() => a.config.damage), 2.5);
  assert.ok(await run(() => a.panel.$('.crPins').textContent.includes('DPS')));
  await run(() => a.panel.action('pin-Combat'));
  await select('Match');
  const teamSize = '.crDesktop input[data-config=teamOneSize][type=number]';
  assert.ok(await p.$eval(teamSize, (el) => !el.getClientRects().length));
  await p.select('#labPage-crMatch [data-config=mode]', 'Team Deathmatch');
  await p.$eval(teamSize, (el) => {
    if (!el.getClientRects().length) throw Error('Team size control missing');
    el.value = '2';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await select('Launch');
  await click('launch');
  assert.deepEqual(await run(() => [1, 2].map((team) => a.sim.ships.filter((s) => s.team === team).length)), [2, 6]);
  await key('F2');
  console.log('PASS: custom solo Team Deathmatch sizes.');
  console.log(
    'PASS: launch, cosmetic hull, class, real keyboard+mouse slider, virtual pad while typing, disconnect, docking, step and isolated presets.',
  );
  await run(() => {
    // Stage capture positions deterministically. Use actual simulation shots,
    // contact events and rendering. No images or composited overlays are substituted.
    window.liveUpdate = g.update;
    g.update = () => {};
    a.panel.action('defaults');
    a.configure({ pointerLock: false, adaptive: false, mode: 'Free Flight', spawnProtection: 0 });
    Object.assign(a.player, { ship: 'rift-talon', classId: 'Cruiser' });
    a.sim.updatePlayer(a.id, a.player);
    window.advance = (count, input = {}, opponent = {}) => {
      const actions = new Map([
        [a.id, input],
        [a.sim.ships[1]?.id, opponent],
      ]);
      for (let i = 0; i < count; i++) {
        a.sim.step(actions);
        a.animationTime += 1 / 60;
        a.events();
        a.rig.update(a, a.me, 1 / 60, input);
        a.effects.update(a, 1 / 60);
      }
    };
    a.input.device = 'keyboard';
    a.start(0);
    advance(2);
  });
  if (gallery) {
    await shot('03-open-flight');
    for (const [i, name] of [
      'rift-heart',
      'graveyard',
      'shatterbelt',
      'black-anchor',
      'ghost-veil',
      'crown',
      'abyss',
      'anchor-interior',
    ].entries()) {
      await run((i) => {
        a.configure({ camera: i === 5 ? 'Wide' : i === 7 ? 'Close' : 'Chase' });
        a.jump(i);
        advance(2);
        a.hud.until = 0;
      }, i);
      await shot(String(i + 4).padStart(2, '0') + '-' + name);
    }
    await run(() => {
      a.configure({ camera: 'Chase' });
      a.start(0);
      advance(54, { roll: 1 });
      advance(8);
    });
    await shot('12-inverted');
    await run(() => {
      a.start(0);
      advance(66, { boost: true });
    });
    await shot('13-boost');
    await run(() => {
      a.configure({ mode: 'Training', spawnSeparation: 1600 });
      a.start(1);
      advance(65, { fire: true });
    });
    await shot('14-long-range');
    await run(() => {
      a.configure({ spawnSeparation: 190, lockTime: 0.1 });
      a.start(1);
      advance(8);
      advance(6, { alt: true });
    });
    assert.ok(await run(() => a.sim.projectiles.some((p) => p.target)));
    await shot('15-missile');
    await run(() => advance(5, { fire: true }));
    await shot('16-close-range');
    await run(() => advance(8, { fire: true }));
    assert.ok(await run(() => a.sim.events.some((e) => e.type === 'shield')));
    await shot('17-shield-impact');
    await run(() => {
      a.configure({ damage: 10 });
      advance(28, { fire: true });
    });
    assert.ok(await run(() => a.sim.ships[1].dead));
    await shot('18-destruction');
    await run(() => {
      a.configure({
        mode: 'Team Deathmatch',
        spawnSeparation: 780,
        damage: 1,
        hull: 1000,
        difficulty: 'Ace',
        maxPlayers: 8,
      });
      a.start(7);
      advance(135, { fire: true, alt: true });
    });
    await shot('19-eight-ships');
    await run(() => {
      a.open();
      a.panel.select('Diagnostics');
      a.windows.detach('crDiagnostics');
      a.panel.select('Arena');
    });
    await shot('20-diagnostics');
    await run(() => {
      a.windows.reattach('crDiagnostics');
      a.panel.select('Launch');
    });
  }
  await run(() => {
    a.configure({ mode: 'Duel' });
    a.start(1);
    advance(90, { pitch: 1, yaw: -0.45 });
    if (!a.sim.ships[1].bot || !a.sim.ships[1].tactic) throw Error('No dogfighter');
    g.update = liveUpdate;
    a.open();
    a.panel.action('exit');
  });
  assert.deepEqual(
    await run(() => [
      g.arena,
      g.testing.active,
      !!document.querySelector('#crHud,.crDesktop'),
      g.testingPanel.root.inert,
      JSON.stringify(g.save.data) === saveBefore,
      localStorage.getItem('riftpirates-level1-v1') === storageBefore,
    ]),
    [null, true, false, false, true, true],
  );
  await run(() => {
    g.testing.setTuning('playerDamage', 2);
    g.testing.inspector.setCamera('free');
    g.testingPanel.selectTab('pilot');
    g.testing.setPanelOpen(true);
  });
  await p.click('#labPage-pilot .crEntrance');
  await wait(() => g.arena?.panel);
  await run(() => {
    window.a = g.arena;
    a.configure({ mode: 'Free Flight', pointerLock: false });
    a.start(0);
  });
  await p.mouse.move(330, 290);
  await p.mouse.down();
  await wait(() => a.me.shots > 0);
  await p.mouse.up();
  await key('Escape');
  assert.deepEqual(await run(() => [a.panelOpen, a.paused, a.menu]), [true, true, true]);
  await key('Escape');
  await key('F6');
  assert.ok(await run(() => a.inspect));
  await key('r');
  assert.ok(await run(() => !a.inspect));
  await run(() => a.configure({ pointerLock: true }));
  await p.mouse.click(320, 300);
  await wait(() => a.input.locked || a.input.drag);
  const captured = await run(() => a.input.locked);
  if (captured) {
    for (let i = 0; i < 5; i++) {
      await key('F2');
      await wait(() => a.panelOpen && !a.input.locked);
      assert.equal(await run(() => a.paused), false);
      await key('m');
      await p
        .waitForFunction(() => a.input.locked || a.input.drag || a.menu, { timeout: 5000 })
        .catch(async (error) => {
          console.error(
            'Recapture attempt',
            i + 1,
            await run(() => ({
              pending: a.input.capturing,
              releasing: a.input.releasing,
              open: a.panelOpen,
              focus: document.activeElement.tagName,
              visible: !document.hidden,
            })),
          );
          throw error;
        });
      assert.deepEqual(await run(() => [a.input.locked, a.panelOpen, a.menu]), [true, false, false]);
    }
    await key('m');
    await wait(() => !a.input.locked && a.input.drag);
    assert.equal(await run(() => a.menu), false);
    console.log('PASS: browser pointer capture, live edit, recapture and manual release.');
  } else console.log('Pointer lock unavailable in this browser. Drag fallback active.');
  await run(() => a.dispose());
  assert.deepEqual(
    await run(() => [g.testing.getTuning('playerDamage'), g.testing.inspector.mode, g.testing.panelOpen]),
    [2, 'free', true],
  );
  await run(() => g.testing.exit());
  assert.ok(await run(() => g.titleMode && !g.testRun && !document.body.classList.contains('inCrucible')));
  await p.goto(new URL('?arena=crucible', url).href, { waitUntil: 'domcontentloaded' });
  await wait(() => window.RIFT?.testingPanel);
  assert.ok(await run(() => !RIFT.arena && !RIFT.testing.active && !RIFT.testingPanel.unlocked));
  assert.deepEqual(errors, []);
  console.log(
    'PASS: real solo bot combat, exit/re-entry through Testing Grounds, camera and tuning restoration, save isolation and title.',
  );
  if (gallery) {
    if (existsSync(output + 'multiplayer-gpu.png')) images.push('multiplayer-gpu');
    else if (existsSync(output + 'multiplayer.png')) images.push('multiplayer');
    writeFileSync(
      output + 'index.html',
      `<!doctype html><meta charset="utf-8"><title>The Crucible · playtest gallery</title>
      <style>body{background:#060a18;color:white;font:15px system-ui;margin:4vw}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(400px,1fr));gap:20px}figure{margin:0}img{width:100%}figcaption{margin:9px 0;color:#78eadf;text-transform:uppercase;letter-spacing:.12em}</style>
      <h1>Rift Pirates · The Crucible</h1><p>Rendered playtest captures · Click a frame for full resolution</p><main>${images.map((k) => `<figure><a href="${k}.png"><img src="${k}.png" alt="${k}"></a><figcaption>${k.replaceAll('-', ' ')}</figcaption></figure>`).join('')}</main>`,
    );
  }
} finally {
  await browser.close();
}
