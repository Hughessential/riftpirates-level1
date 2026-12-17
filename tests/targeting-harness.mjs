import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

export const output = fileURLToPath(new URL('../shots/targeting/', import.meta.url));
export const url = new URL('?lab=1&arena=crucible', process.env.RIFT_TEST_URL || 'http://127.0.0.1:8000/');
export const hardware = process.env.ARENA_GPU === '1';

export async function targetingSession(viewport, test) {
  mkdirSync(output, { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    protocolTimeout: 300000,
    args: [
      '--mute-audio',
      '--no-sandbox',
      '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding',
      ...(hardware
        ? ['--enable-gpu', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])]
        : ['--use-gl=swiftshader', '--enable-unsafe-swiftshader']),
    ],
  });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => {
      errors.push(e.stack);
      console.error(e.stack);
    });
    page.on('console', (m) => {
      if (m.type() === 'error') {
        errors.push(m.text());
        console.error(m.text());
      }
    });
    await page.setViewport(viewport);
    await page.evaluateOnNewDocument(() => {
      window.pads = [];
      Object.defineProperty(navigator, 'getGamepads', { value: () => pads });
    });
    await page.goto(url.href, { waitUntil: 'domcontentloaded', timeout: 120000 });
    const wait = (fn, ...args) => page.waitForFunction(fn, { timeout: 65000 }, ...args);
    const run = (fn, ...args) => page.evaluate(fn, ...args);
    await wait(() => window.RIFT?.arena?.environment);
    const renderer = await run(() => {
      window.g = RIFT;
      window.a = g.arena;
      a.configure({ adaptive: false, pointerLock: false });
      const gl = g.renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL || gl.RENDERER);
    });
    await test({ page, run, wait, renderer, browser: await browser.version() });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
