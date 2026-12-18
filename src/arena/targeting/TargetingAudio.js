import { SightAudio } from '../../targeting/SightAudio.js';

export class TargetingAudio extends SightAudio {
  constructor(arena) {
    super();
    this.a = arena;
  }

  async preview(key) {
    const m = this.a.game.audio;
    if (!m.ready) await m.init();
    await m.resume();
    if (!this.a.abort.signal.aborted) this.play(key, 0.7, true);
  }

  play(key, progress = 0, preview = false) {
    const a = this.a,
      s = a.targeting.settings,
      mixer = a.audio,
      ctx = mixer.manager.ctx;
    if (
      !s.audio ||
      !s.volume ||
      !ctx ||
      ctx.state !== 'running' ||
      a.settings.mute ||
      document.hidden ||
      (!preview && (!mixer.active || !s.enabled || s.legacy))
    )
      return;
    if (!preview && !mixer.bus) mixer.setup();
    this.cue(key, s, ctx, preview ? mixer.manager.sfxGain : mixer.bus, progress, preview);
  }
}
