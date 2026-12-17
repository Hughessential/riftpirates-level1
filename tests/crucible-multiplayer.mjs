import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { startServer } from '../server/index.js';

const output = fileURLToPath(new URL('../shots/crucible/', import.meta.url));
mkdirSync(output, { recursive: true });
const url = new URL('?lab=1&arena=crucible', process.env.RIFT_TEST_URL || 'http://127.0.0.1:8000/');
const gpu = process.env.ARENA_GPU === '1';
const suffix = gpu ? '-gpu' : '';
const width = Number(process.env.ARENA_WIDTH || 700);
const height = Number(process.env.ARENA_HEIGHT || 460);
const quality = process.env.ARENA_QUALITY || 'Low';
assert([width, height].every((n) => Number.isInteger(n) && n > 0));
assert(['Low', 'Medium', 'High', 'Ultra'].includes(quality));
const graphics = gpu
  ? process.platform === 'darwin'
    ? ['--enable-gpu', '--use-angle=metal']
    : ['--enable-gpu']
  : ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'];
const server = await startServer({ port: 0 });
const browsers = [],
  pages = [],
  errors = [];
const both = (fn) => Promise.all(pages.map(fn));
const wait = (page, fn, ...args) => page.waitForFunction(fn, { timeout: 30000, polling: 50 }, ...args);
const action = (page, key) =>
  page.$eval('.crDesktop [data-cr="' + key + '"]', (b) => {
    if (b.disabled || !b.getClientRects().length) {
      throw Error(
        'Unavailable control ' +
          b.dataset.cr +
          ' ' +
          JSON.stringify({
            disabled: b.disabled,
            hidden: b.closest('[hidden]')?.outerHTML.slice(0, 90),
            status: RIFT.arena.net?.status,
            panel: RIFT.arena.panelOpen,
            player: RIFT.arena.player.name,
          }),
      );
    }
    b.click();
  });

async function openPilot(name, hull) {
  // Two separate processes give both clients independent focus, render loops,
  // profile stores and network stacks. Neither owns the match clock.
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    protocolTimeout: 180000,
    args: [
      ...graphics,
      '--no-sandbox',
      '--mute-audio',
      '--window-size=' + width + ',' + height,
      '--disable-background-timer-throttling',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
    ],
  });
  browsers.push(browser);
  const page = await browser.newPage();
  pages.push(page);
  page.on('pageerror', (e) => {
    errors.push(name + ': ' + e.message);
    console.error(e.stack);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(name + ': ' + m.text());
  });
  await page.setViewport({ width, height });
  await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.RIFT?.arena?.panel, { timeout: 90000 });
  await page.evaluate(
    (name, hull, port, quality) => {
      const a = RIFT.arena;
      window.campaignBefore = JSON.stringify(RIFT.save.data);
      a.panel.edit({
        quality,
        adaptive: false,
        pointerLock: false,
        mode: 'Duel',
        spawnSeparation: 600,
        scoreLimit: 2,
        respawnDelay: 2,
        spawnProtection: 0,
        damage: 2,
        criticalChance: 0,
      });
      const set = (key, value) => {
        const node = document.querySelector('.crDesktop [data-profile=' + key + ']');
        node.value = value;
        node.dispatchEvent(new Event('change', { bubbles: true }));
      };
      set('name', name);
      set('ship', hull);
      if (name === 'Tide') set('classId', 'Tank');
      document.querySelector('.crDesktop [data-url]').value = 'ws://127.0.0.1:' + port;
    },
    name,
    hull,
    server.port,
    quality,
  );
  await action(page, 'lan');
  return page;
}

async function round() {
  await both((p) =>
    wait(
      p,
      () =>
        RIFT.arena.net?.status === 'lobby' &&
        RIFT.arena.net.players.length === 2 &&
        RIFT.arena.panelOpen &&
        !document.querySelector('.crDesktop [data-cr=ready]').disabled,
    ),
  );
  for (const page of pages) {
    const lobby = await page.evaluate(() => {
      const a = RIFT.arena;
      return [
        a.panel.$('[data-profile=classId]').value,
        a.panel.$('[data-count]').value,
        a.panel.$('[data-lobby] [data-cr=restart]').disabled,
      ];
    });
    assert.deepEqual(lobby, ['Cruiser', '0', page !== pages[0]]);
  }
  await both((p) => action(p, 'ready'));
  await both((p) => wait(p, () => RIFT.arena.net?.status === 'countdown' && RIFT.arena.net.countdown > 0));
  await both((p) =>
    wait(
      p,
      () =>
        RIFT.arena.net?.status === 'playing' &&
        RIFT.arena.running &&
        !RIFT.arena.panelOpen &&
        RIFT.arena.sim.ships.length === 2,
    ),
  );
}

async function profileDuel(page) {
  return page.evaluate(async (gpu) => {
    // Each browser renders the same stationary, connected opening position.
    // Sample real frames before any PNG capture or input assertions.
    const next = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const ms = [];
    let calls = 0,
      triangles = 0;
    const start = await next();
    let previous = start;
    while (previous - start < 2000) {
      const now = await next();
      ms.push(now - previous);
      previous = now;
      const info = RIFT.renderer.info.render;
      calls += info.calls;
      triangles += info.triangles;
    }
    ms.sort((a, b) => a - b);
    const percentile = (p) => +ms[Math.ceil(ms.length * p) - 1].toFixed(2);
    const canvas = RIFT.renderer.domElement;
    const gl = RIFT.renderer.getContext();
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL || gl.RENDERER);
    return {
      scene: 'Two-client duel opening',
      quality: RIFT.arena.settings.quality,
      environment: 'Headless Chrome',
      gpuRequested: gpu,
      renderer,
      viewport: [innerWidth, innerHeight],
      buffer: [canvas.width, canvas.height],
      frames: ms.length,
      fps: +((ms.length * 1000) / (previous - start)).toFixed(2),
      p50ms: percentile(0.5),
      p95ms: percentile(0.95),
      p99ms: percentile(0.99),
      calls: Math.round(calls / ms.length),
      triangles: Math.round(triangles / ms.length),
    };
  }, gpu);
}

async function fire(page) {
  const [x, y] = await page.evaluate(() => {
    const bounds = RIFT.renderer.domElement.getBoundingClientRect();
    return [bounds.left + bounds.width / 2, bounds.top + bounds.height / 2];
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  await wait(page, () => RIFT.arena.me.shots > 0);
}

async function expectWinner(id) {
  await both((p) =>
    wait(p, () => RIFT.arena.net?.status === 'finished' && RIFT.arena.panelOpen && RIFT.arena.sim.winner),
  );
  for (const p of pages) {
    const result = await p.evaluate((id) => {
      const s = RIFT.arena.sim;
      return [s.winner, s.find(id).kills, JSON.stringify(RIFT.save.data) === window.campaignBefore];
    }, id);
    assert.deepEqual(result, [id, 1, true]);
  }
}

try {
  const host = await openPilot('Gale', 'black-manta');
  console.log('Host entered The Crucible');
  const guest = await openPilot('Tide', 'star-vandal');
  console.log('Guest entered The Crucible');
  await action(host, 'host');
  await wait(host, () => RIFT.arena.net?.room && RIFT.arena.net.status === 'lobby');
  const code = await host.evaluate(() => RIFT.arena.net.room);
  assert.match(code, /^[A-F0-9]{8}$/);
  await guest.$eval('.crDesktop [data-room]', (el, code) => (el.value = code), code);
  await action(guest, 'join');
  await round();
  const [id, rival] = await both((p) => p.evaluate(() => RIFT.arena.id));
  assert.ok(id && rival && id !== rival);
  for (const page of pages) {
    const roster = await page.evaluate(() => RIFT.arena.sim.ships.map((s) => [s.id, s.name, s.ship]));
    assert.deepEqual(roster, [
      [id, 'Gale', 'black-manta'],
      [rival, 'Tide', 'star-vandal'],
    ]);
  }
  const performance = await both(profileDuel);
  writeFileSync(output + 'duel-performance' + suffix + '.json', JSON.stringify(performance, null, 2));
  console.log('Duel opening profiles', performance);
  const tick = await guest.evaluate(() => RIFT.arena.sim.tick);
  await guest.keyboard.press('F1');
  await guest.click('.crSettings [data-pref=music]');
  await guest.keyboard.down('w');
  await wait(guest, (tick) => RIFT.arena.sim.tick > tick + 10, tick);
  assert.deepEqual(
    await guest.evaluate(() => {
      const a = RIFT.arena;
      return [a.options.open, a.paused, a.input.keys.size, a.me.velocity.length(), RIFT.audio.musicGain.gain.value];
    }),
    [true, false, 0, 0, 0],
  );
  assert.ok(await host.evaluate(() => !RIFT.arena.options.open && RIFT.audio.musicGain.gain.value > 0));
  await guest.keyboard.up('w');
  await guest.keyboard.press('Escape');
  await wait(guest, () => !RIFT.arena.options.open && RIFT.arena.running);
  console.log('PASS: guest settings keep the server running with neutral flight and a private audio mix.');

  await guest.keyboard.press('2');
  await guest.keyboard.press('1');
  await both((p) =>
    wait(
      p,
      (id) => {
        const a = RIFT.arena;
        return a.sim.find(id)?.armorTime > 0 && a.powers.views.get(id)?.black?.active;
      },
      rival,
    ),
  );
  assert.ok(
    await guest.evaluate(() => {
      const a = RIFT.arena;
      a.panel.sample();
      return (
        !a.me.ultraActive &&
        a.panel.$('[data-config=godMode]').disabled &&
        a.panel.$('[data-cr=armorReady]').disabled &&
        a.panel.$('[data-cr=ultra]').disabled
      );
    }),
  );
  console.log('PASS: Black Armor replicated to both pilots, solo powers and cooldown resets locked.');

  // Try a guest-side mutation and verify the server replaces it without
  // replicating the fabricated score or sending a damage instruction.
  await guest.evaluate(() => {
    RIFT.arena.me.kills = 99;
  });
  await wait(guest, () => RIFT.arena.me.kills === 0);
  assert.equal(await host.evaluate((id) => RIFT.arena.sim.find(id).kills, rival), 0);
  await fire(host);
  await both((p) => wait(p, (id) => RIFT.arena.sim.find(id).shots > 0, id));
  const screenshot = host.screenshot({ path: output + 'multiplayer' + suffix + '.png' });
  await both((p) => wait(p, (id) => RIFT.arena.sim.find(id).shield === 0, rival));
  await both((p) => wait(p, (id) => RIFT.arena.sim.find(id).dead, rival));
  await host.mouse.up();
  for (const page of pages) {
    assert.deepEqual(
      await page.evaluate(
        (id, victim) => {
          const s = RIFT.arena.sim;
          return [s.find(id).kills, s.find(victim).lastAttacker, s.find(victim).health];
        },
        id,
        rival,
      ),
      [1, id, 0],
    );
  }
  await screenshot;
  await both((p) =>
    wait(
      p,
      (id) => {
        const ship = RIFT.arena.sim.find(id);
        return !ship.dead && ship.deaths === 1 && ship.health === ship.maxHealth;
      },
      rival,
    ),
  );

  const before = await host.evaluate((id) => {
    const s = RIFT.arena.sim.find(id);
    return [s.position.toArray(), s.quaternion.toArray()];
  }, rival);
  await guest.keyboard.down('w');
  await guest.keyboard.down('ArrowRight');
  await wait(
    host,
    (id, [position, quaternion]) => {
      const s = RIFT.arena.sim.find(id);
      return (
        s.position.toArray().some((n, i) => Math.abs(n - position[i]) > 8) &&
        s.quaternion.toArray().some((n, i) => Math.abs(n - quaternion[i]) > 0.03)
      );
    },
    rival,
    before,
  );
  await guest.keyboard.up('ArrowRight');
  await guest.keyboard.up('w');

  // End the first round with a live host rule change. Both clients must
  // receive the new limit and the authoritative winner. Swap roles to prove
  // that either pilot can deal damage and finish a complete rematch.
  await host.evaluate(() => RIFT.arena.panel.edit({ scoreLimit: 1 }));
  await expectWinner(id);
  assert.equal(await guest.evaluate(() => RIFT.arena.net.config.scoreLimit), 1);
  await host.evaluate(() => RIFT.arena.panel.action('restart'));
  await round();
  await fire(guest);
  await expectWinner(rival);
  await guest.mouse.up();
  console.log('Two browser duel and rematch passed', await both((p) => p.evaluate(() => RIFT.arena.net.metrics())));
  await action(guest, 'leave');
  assert.deepEqual(
    await guest.evaluate(() => [
      RIFT.arena.panel.$('[data-profile=classId]').value,
      RIFT.arena.panel.$('[data-count]').value,
    ]),
    ['Tank', '1'],
  );
  await wait(host, () => RIFT.arena.net.status === 'lobby' && RIFT.arena.net.players.length === 1);
  assert.equal(await host.evaluate(() => RIFT.arena.net.sim.ships.length), 1);
  assert.deepEqual(errors, []);
} catch (err) {
  console.error(errors);
  for (const page of pages) {
    console.error(
      await page
        .evaluate(() => {
          const a = window.RIFT?.arena;
          return {
            status: a?.net?.status,
            error: a?.net?.error,
            panel: a?.panel?.activeTab,
            running: a?.running,
            player: a?.id,
            time: a?.sim?.time,
            players: a?.net?.players,
            ships: a?.sim?.ships.map(({ id, health, shield, kills, deaths, shots }) => ({
              id,
              health,
              shield,
              kills,
              deaths,
              shots,
            })),
          };
        })
        .catch(() => 'Browser closed'),
    );
  }
  throw err;
} finally {
  await Promise.all(browsers.map((browser) => browser.close()));
  await server.close();
}
