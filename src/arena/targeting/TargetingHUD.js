import { targetingDefaults } from './TargetingConfig.js';
import { TargetScenarios } from './TargetScenarios.js';
import { TargetTracking } from './TargetTracking.js';
import { ReticleRenderer } from '../../targeting/ReticleRenderer.js';
import { ReticleMotion } from './ReticleMotion.js';
import { TargetingAudio } from './TargetingAudio.js';
import { TargetingFeedback } from '../../targeting/TargetingFeedback.js';
import { debugDraw, diagnostics, preview } from './TargetingStudy.js';

// The only bridge from arena events and simulation snapshots to presentation.
// Never write flight controls, authority state, or commands from the draw path.
export class TargetingHUD {
  constructor(a) {
    this.a = a;
    this.settings = { ...targetingDefaults };
    this.scenarios = new TargetScenarios(a);
    this.tracking = new TargetTracking(a);
    this.frame = new ReticleMotion();
    this.renderer = new ReticleRenderer();
    this.audio = new TargetingAudio(a);
    this.feedback = new TargetingFeedback(a, this.audio);
    this.reset();
  }
  reset() {
    this.audio.reset();
    this.feedback.reset();
    this.tracking.reset();
    this.frame.reset();
    this.sample = null;
  }
  endSession() {
    this.scenarios.stop();
    this.reset();
  }
  event(e) {
    const id = this.a.id;
    if ((e.target === id && (e.type === 'spawn' || e.type === 'kill')) || (e.type === 'blink' && e.source === id)) {
      this.reset();
      return;
    }
    if (this.settings.enabled && !this.settings.legacy && !this.a.me.dead)
      this.feedback.event(e, this.frame, this.settings);
  }
  scenario(key) {
    this.scenarios.run(key);
  }
  previewSound(key) {
    return this.audio.preview(key);
  }
  preview(key) {
    if (!this.a.net && this.a.developer) this.sample = key === 'clear' ? null : { key, start: performance.now() };
  }
  diagnostics() {
    return diagnostics(this.a, this.frame);
  }

  draw(hud, dt) {
    const start = performance.now(),
      { a, frame: f, settings: s, tracking: t } = this,
      me = a.me;
    if (this.sample && (a.net || start - this.sample.start >= 3000)) this.sample = null;
    const target = t.scan(me);
    const legacy = s.legacy && !this.sample,
      disabled = !s.enabled && !this.sample;
    if (disabled || legacy) {
      if (f.ready) {
        this.frame.reset();
        this.feedback.reset();
        this.audio.reset();
      }
      if (legacy) hud.legacySight(me, t.contacts);
      else if (a.settings.radar) hud.radar(me, t.contacts);
      return;
    }
    f.update(a, hud, s, target, dt);
    t.update(f, s, dt);
    this.feedback.update(s, f);
    const computed = performance.now();
    f.updateMs = computed - start;
    const display = this.sample ? preview(f, this.sample, (computed - this.sample.start) / 1000, s, a) : f;
    t.draw(hud, display, s);
    if (display.preview || (!a.rig.free && !a.input.rear && f.near.visible)) this.renderer.draw(hud.ctx, display, s);
    hud.occludeTargeting();
    t.warnings(hud, display, s);
    if (display.preview)
      hud.text('PREVIEW  /  ' + this.sample.key.toUpperCase(), hud.w / 2, hud.h * 0.29, 14, s.amber, 'center', true);
    if (s.layers && a.developer) debugDraw(hud, f, s, a);
    f.renderMs = performance.now() - computed;
    if (a.running && a.settings.radar) hud.radar(me, t.contacts);
  }
}
