// Optional RIFT_BASELINE_URL points to the pre-integration production build.
// Same seed and 60 Hz game ticks for both. Include the whole rendered frame
// as well as the CPU work that submits targeting commands.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const url = process.env.RIFT_TEST_URL || 'http://127.0.0.1:8000/';
const baseline = process.env.RIFT_BASELINE_URL;
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true, protocolTimeout: 180000,
  args: ['--mute-audio', '--no-sandbox', '--enable-gpu', '--disable-backgrounding-occluded-windows',
    ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])],
});
const errors = [];
try {
  for (const endpoint of baseline ? [baseline, url, url, baseline] : [url]) {
    const page = await browser.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.setViewport({ width: 1440, height: 900 });
    await page.evaluateOnNewDocument(() => {
      localStorage.setItem('riftpirates-level1-v1', JSON.stringify({
        pilotName: 'FLIGHT TEST', pilotNameConfirmed: true, tutorialComplete: true, music: 0, sfx: 0,
      }));
    });
    await page.goto(new URL('?lab=1', endpoint).href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.RIFT?.testing?.active && RIFT.running, { timeout: 90000 });
    const result = await page.evaluate(async () => {
      const g = RIFT, lab = g.testing, update = g.update.bind(g);
      g.update = () => {};
      let seed = 283;
      Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
      g.testingPanel.close();
      lab.loadScene('sandbox');
      lab.applyPreset('arsenal');
      lab.setAugmentRank('rapidFire', 6);
      lab.setAugmentRank('blackwakeRounds', 2);
      lab.setAugmentRank('scatterNova', 4);
      lab.setAugmentRank('twinFangs', 4);
      lab.setTuning('enemyHealth', 100);
      lab.settings.autoFire = true;
      for (const type of ['gunship', 'elite', 'heavy', 'scout']) lab.spawnEnemy(type, 6);
      lab.spawnDummies();
      const gl = g.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
      const frameMs = [], cpuMs = [], targetingMs = [];
      let last, peakBolts = 0, leads = 0;
      for (let n = -45; n <= 180; n++) {
        await new Promise(requestAnimationFrame);
        const now = performance.now();
        if (n >= 0 && n < 180) {
          update(1 / 60);
          cpuMs.push(performance.now() - now);
          const f = g.hud.sight?.frame;
          if (f?.ready) {
            if (f.valid) leads++;
            targetingMs.push(f.updateMs + f.renderMs);
          }
          peakBolts = Math.max(peakBolts, g.projectiles.player.reduce((n, b) => n + Number(b.active), 0));
        } else if (n < 0) update(1 / 60);
        if (n > 0) frameMs.push(now - last);
        last = now;
      }
      const stats = a => {
        if (!a.length) return null;
        a.sort((a, b) => a - b);
        const round = n => Math.round(n * 1000) / 1000;
        return { mean: round(a.reduce((sum, x) => sum + x, 0) / a.length),
          median: round(a[a.length / 2]), p95: round(a[Math.floor(a.length * .95)]) };
      };
      return { renderer, frames: frameMs.length, enemies: g.enemies.countAlive(), peakBolts,
        shots: g.weapon.shots, leads, frameMs: stats(frameMs), cpuMs: stats(cpuMs), targetingMs: stats(targetingMs) };
    });
    console.log(JSON.stringify({ build: endpoint === url ? 'campaign' : 'baseline', ...result }));
    assert.ok(result.peakBolts > 40 && result.enemies >= 12);
    if (endpoint === url) assert.ok(result.leads > 90 && result.targetingMs);
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
