import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const output = fileURLToPath(new URL('../shots/crucible/', import.meta.url));
mkdirSync(output, { recursive: true });
const url = new URL('?lab=1&arena=crucible', process.env.RIFT_TEST_URL || 'http://127.0.0.1:8000/');
const { CHROME_PATH, ARENA_WIDTH, ARENA_HEIGHT, ARENA_FRAMES, ARENA_WARMUP, ARENA_QUALITY, ARENA_GPU } = process.env;
const options = {
  width: Number(ARENA_WIDTH || 960),
  height: Number(ARENA_HEIGHT || 540),
  frames: Number(ARENA_FRAMES || 20),
  warmup: Number(ARENA_WARMUP || 5),
  quality: ARENA_QUALITY || 'Low',
  software: ARENA_GPU !== '1',
};
for (const number of [options.width, options.height, options.warmup, options.frames]) {
  assert(Number.isInteger(number) && number > 0);
}
assert(['Low', 'Medium', 'High', 'Ultra'].includes(options.quality));
const browser = await puppeteer.launch({
  executablePath: CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
  protocolTimeout: 300000,
  args: [
    '--no-sandbox',
    '--mute-audio',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    ...(options.software
      ? ['--use-gl=swiftshader', '--enable-unsafe-swiftshader']
      : process.platform === 'darwin'
        ? ['--enable-gpu', '--use-angle=metal']
        : ['--enable-gpu']),
  ],
});
const errors = [];
const report = { options, browser: await browser.version(), scenes: [] };
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => errors.push(e.stack));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.setViewport({ width: options.width, height: options.height });
  await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.RIFT?.arena?.panel, { timeout: 90000 });
  report.renderer = await page.evaluate(() => {
    const gl = RIFT.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL || gl.RENDERER);
  });
  console.log(report.renderer, options);
  const cases = [
    { name: 'Free flight' },
    { name: 'Shatterbelt', jump: 2 },
    { name: 'Black Anchor hangar', jump: 7 },
    { name: 'Rift Heart', jump: 0 },
    { name: 'Bot duel', bots: 1 },
    { name: 'Eight ships', bots: 7 },
    { name: 'Projectile stress', bots: 15, heavy: true },
    { name: 'Maximum effects', bots: 15, heavy: true, effects: true },
  ];
  for (const scenario of cases) {
    const stats = await page.evaluate(
      async ({ name, jump, bots = 0, heavy, effects }, options) => {
        const a = RIFT.arena,
          renderer = RIFT.renderer;
        a.configure({
          quality: options.quality,
          adaptive: false,
          pointerLock: false,
          mode: heavy ? 'Stress' : bots === 1 ? 'Duel' : bots ? 'Free-for-all' : 'Free Flight',
          scoreLimit: 100,
          difficulty: 'Nightmare',
          hull: 2000,
          fireRate: heavy ? 5 : 1,
          range: heavy ? 4 : 1,
          spread: heavy ? 4 : 1,
          damage: heavy ? 0.05 : 1,
        });
        if (effects) a.configure({ particles: 2, trails: 2, flash: 1 });
        a.start(bots);
        if (jump != null) a.jump(jump);
        if (a.sim.ships.length !== bots + 1) throw Error('Unexpected pilot count for ' + name);
        // Populate an active battle before measuring. All recorded frames run on
        // the ordinary animation loop, without overriding the renderer or clock.
        if (bots) {
          const intent = new Map([[a.id, { fire: true, alt: true }]]);
          for (let i = 0; i < 75; i++) a.sim.step(intent);
          a.input.down('Mouse0');
          a.input.down('Mouse2');
        }
        const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(performance.now())));
        const elapsed = [],
          calls = [],
          triangles = [],
          simMs = [],
          shots = [],
          particles = [];
        let last = await frame();
        for (let i = -options.warmup; i < options.frames; i++) {
          // Synthetic simultaneous detonations run through the real pooled effects.
          if (effects && i % 3 === 0) {
            for (let j = 0; j < 8; j++) {
              const position = a.me.position.clone();
              position.x += ((j % 4) - 1.5) * 115;
              position.y += j < 4 ? 60 : -60;
              position.z -= 380;
              a.effects.event({ type: 'kill', position, source: a.id }, a);
            }
          }
          const now = await frame();
          if (i >= 0) {
            elapsed.push(now - last);
            calls.push(renderer.info.render.calls);
            triangles.push(renderer.info.render.triangles);
            simMs.push(a.simMs);
            shots.push(a.sim.projectiles.length);
            particles.push(a.effects.active);
          }
          last = now;
        }
        a.input.reset();
        const mean = (data) => data.reduce((a, b) => a + b, 0) / data.length;
        const round = (v) => +v.toFixed(2);
        elapsed.sort((a, b) => a - b);
        const pct = (p) => round(elapsed[Math.ceil(elapsed.length * p) - 1]);
        return {
          name,
          backing: [renderer.domElement.width, renderer.domElement.height],
          fps: round(1000 / mean(elapsed)),
          meanMs: round(mean(elapsed)),
          p50Ms: pct(0.5),
          p95Ms: pct(0.95),
          p99Ms: pct(0.99),
          simulationMs: round(mean(simMs)),
          calls: Math.round(mean(calls)),
          triangles: Math.round(mean(triangles)),
          peakShots: Math.max(...shots),
          peakParticles: Math.max(...particles),
          framesMs: elapsed.map(round),
        };
      },
      scenario,
      options,
    );
    report.scenes.push(stats);
    const { framesMs, ...summary } = stats;
    console.log(summary);
    assert(stats.calls > 0 && stats.triangles > 0 && stats.fps > 0 && isFinite(stats.fps), 'No rendered frames');
    if (scenario.heavy) assert(stats.peakShots > 50, 'Expected projectile load');
    if (scenario.effects) assert(stats.peakParticles >= 1000, 'Expected particle load');
  }
  report.transitions = await page.evaluate(async (options) => {
    const transitions = [];
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    for (let i = 0; i < 4; i++) {
      const start = performance.now();
      RIFT.arena.dispose();
      await frame();
      if (RIFT.arena || document.querySelector('.crDesktop')) throw Error('Arena leaked after exit');
      const exited = performance.now(),
        memory = { ...RIFT.renderer.info.memory };
      await RIFT.testing.enterCrucible();
      RIFT.arena.configure({ mode: 'Free Flight', quality: options.quality, adaptive: false, pointerLock: false });
      RIFT.arena.start(0);
      await frame();
      await frame();
      if (document.querySelectorAll('.crDesktop').length !== 1) throw Error('Duplicate workspace');
      transitions.push({
        exitMs: Math.round(exited - start),
        entryMs: Math.round(performance.now() - exited),
        exited: memory,
        entered: { ...RIFT.renderer.info.memory },
      });
    }
    RIFT.arena.dispose();
    return transitions;
  }, options);
  console.log('Repeated scene transitions', report.transitions);
  assert.deepEqual(errors, []);
  writeFileSync(
    output + (options.software ? 'performance-software.json' : 'performance.json'),
    JSON.stringify(report, null, 2) + '\n',
  );
} finally {
  await browser.close();
}
