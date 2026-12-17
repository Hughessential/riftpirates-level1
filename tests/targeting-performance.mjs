import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { targetingSession, output, hardware } from './targeting-harness.mjs';

const env = process.env;
const viewport = {
  width: Number(env.ARENA_WIDTH || (hardware ? 1920 : 960)),
  height: Number(env.ARENA_HEIGHT || (hardware ? 1080 : 540)),
};
const options = {
  frames: Number(env.ARENA_FRAMES || (hardware ? 300 : 20)),
  warmup: Number(env.ARENA_WARMUP || (hardware ? 45 : 5)),
  quality: env.ARENA_QUALITY || (hardware ? 'High' : 'Low'),
};
for (const n of [...Object.values(viewport), options.frames, options.warmup]) assert.ok(Number.isInteger(n) && n > 0);
assert.ok(['Low', 'Medium', 'High', 'Ultra'].includes(options.quality));
await targetingSession(viewport, async ({ run, browser, renderer }) => {
  const report = { browser, renderer, viewport, options, scenes: [] };
  console.log(report);
  for (const scene of ['moving', 'multi', 'stress']) {
    const stats = await run(
      async ({ frames, warmup, quality }, scene) => {
        const many = scene === 'stress';
        const multi = scene === 'multi';
        a.configure({
          quality,
          adaptive: false,
          mode: 'Stress',
          scoreLimit: 100,
          hull: 2000,
          damage: 0.05,
          spawnProtection: 0,
          difficulty: 'Nightmare',
          spawnSeparation: many ? 900 : 2400,
          fireRate: many ? 4 : 1,
        });
        a.sim.setTargeting({ multiLock: multi, invulnerableTargets: !many });
        if (many) a.start(15);
        else a.targeting.scenario(scene);
        const intent = new Map([[a.id, { fire: true }]]);
        for (let i = 0; i < 70; i++) a.sim.step(intent);
        a.input.down('Mouse0');
        if (many || multi) a.input.down('Mouse2');
        const next = () => new Promise((resolve) => requestAnimationFrame(() => resolve(performance.now())));
        let last = await next();
        const samples = [];
        for (let i = -warmup; i < frames; i++) {
          const now = await next(),
            f = a.targeting.frame;
          if (i >= 0)
            samples.push({
              frameMs: now - last,
              updateMs: f.updateMs,
              renderMs: f.renderMs,
              presentationMs: f.updateMs + f.renderMs,
              simulationMs: a.simMs,
              projectiles: a.sim.projectiles.length,
              locks: f.lockCount,
              targets: Number(!!f.target),
            });
          last = now;
        }
        a.input.reset();
        const stats = { scene, ships: a.sim.ships.length };
        for (const key of Object.keys(samples[0])) {
          const data = samples.map((s) => s[key]).sort((l, r) => l - r);
          const mean = data.reduce((sum, n) => sum + n, 0) / data.length;
          stats[key] = { mean: +mean.toFixed(4), p95: +data[Math.ceil(0.95 * data.length) - 1].toFixed(4) };
        }
        stats.fps = +(1000 / stats.frameMs.mean).toFixed(2);
        return stats;
      },
      options,
      scene,
    );
    console.log(stats);
    assert.equal(stats.ships, scene === 'stress' ? 16 : scene === 'multi' ? 5 : 2);
    assert.ok(Number.isFinite(stats.fps) && stats.fps > 0);
    assert.ok(stats.presentationMs.mean > 0);
    if (scene === 'multi') assert.ok(stats.locks.mean >= 3.9);
    if (scene === 'moving') assert.equal(stats.targets.mean, 1);
    report.scenes.push(stats);
  }
  writeFileSync(output + 'performance.json', JSON.stringify(report, null, 2));
});
