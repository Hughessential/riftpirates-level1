// Optional compatibility check. Use an existing Playwright installation with
// WebKit, or point PLAYWRIGHT_MODULE at its index.mjs, without a runtime dependency.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { url, output } from './targeting-harness.mjs';

const { webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await webkit.launch({ headless: true });
try {
  mkdirSync(output, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1672, height: 940 } });
  const errors = [];
  page.on('pageerror', (error) => {
    console.error(error);
    errors.push(error.message);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text());
      console.error(m.text());
    }
  });
  await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.RIFT?.arena?.environment, null, { timeout: 60000 });
  await page.selectOption('.crDesktop [data-section]', 'crTargeting');
  await page.click('#labPage-crTargeting [data-scenario=reference]');
  await page.waitForFunction(() => RIFT.arena.paused && RIFT.arena.targeting.frame.valid);
  const sample = await page.evaluate(() => {
    const a = RIFT.arena,
      f = a.targeting.frame;
    return {
      state: f.state,
      lock: Math.round(100 * f.lock),
      range: Math.round(f.distance),
      name: f.target?.name,
      separation: Math.round(f.separation),
      width: a.hud.canvas.width,
    };
  });
  console.log('WebKit', browser.version(), sample);
  assert.equal(sample.name, 'KESTREL');
  assert.equal(sample.lock, 82);
  assert.equal(sample.range, 759);
  assert.ok(sample.separation > 180);
  await page.screenshot({ path: output + 'webkit.png' });
  await page.keyboard.press('F3');
  await page.waitForFunction(() => !RIFT.arena.paused && RIFT.arena.sim.tick > 37);
  await page.keyboard.press('F1');
  await page.click('.crSettings [data-page="4"]');
  await page.click('.crSettings [data-tg=centerDot]');
  assert.equal(await page.evaluate(() => RIFT.arena.targeting.settings.centerDot), false);
  await page.click('.crSettings .crDone');
  await page.keyboard.press('F2');
  await page.click('#labPage-crTargeting [data-tg-jump=scenarios]');
  await page.click('#labPage-crTargeting [data-scenario=multi]');
  await page.waitForFunction(() => RIFT.arena.targeting.frame.lockCount === 4);
  assert.deepEqual(errors, []);
  console.log('PASS WebKit reference, gameplay resume, settings and multi-lock');
} finally {
  await browser.close();
}
