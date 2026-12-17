// Pitch in Hz, intervals in seconds. Each pattern is one short gated voice.
// The arena submix remains downstream of mute, pause and SFX preferences.
const cues = {
  select: ['selectionVolume', 480, 640, 0.078],
  cycle: ['selectionVolume', 620, 810, 0.062],
  acquire: ['acquisitionVolume', 420, 540, 0.086, 'acquisitionTone'],
  progress: ['acquisitionVolume', 540, 580, 0.042, 'acquisitionTone'],
  lock: ['lockVolume', 760, 1140, 0.135, 'lockSound'],
  lost: ['lossVolume', 510, 270, 0.12, 'lockSound'],
  aligned: ['alignmentVolume', 880, 990, 0.06, 'alignmentSound'],
  hit: ['hitVolume', 510, 350, 0.036, 'hitSound'],
  shield: ['hitVolume', 1050, 740, 0.056, 'hitSound'],
  break: ['hitVolume', 940, 235, 0.125, 'hitSound'],
  critical: ['criticalVolume', 630, 1260, 0.084, 'hitSound'],
  kill: ['hitVolume', 780, 390, 0.16, 'hitSound'],
  incoming: ['threatVolume', 380, 690, 0.175, 'threatSound'],
  multi: ['lockVolume', 870, 1450, 0.155, 'lockSound'],
};

export class TargetingAudio {
  constructor(arena) {
    this.a = arena;
    this.next = new Map();
    this.voices = new Set();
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
      !cues[key] ||
      !s.audio ||
      !s.volume ||
      !ctx ||
      ctx.state !== 'running' ||
      a.settings.mute ||
      document.hidden ||
      (!preview && (!mixer.active || !s.enabled || s.legacy))
    )
      return;
    const [channel, low, high, duration, toggle] = cues[key];
    if (!s[channel] || (toggle && !s[toggle] && !preview)) return;
    const now = ctx.currentTime;
    const category = key === 'shield' || key === 'hit' ? 'impact' : key;
    if (this.voices.size >= 5 || (!preview && now < this.next.get(category))) return;
    this.next.set(
      category,
      now + Math.max(s.soundCooldown, key === 'incoming' ? 1.15 : key === 'progress' ? 0.13 : duration),
    );
    const acq = key === 'progress' || key === 'acquire';
    const base = acq ? s.acquisitionFrequency * (1 + progress * s.progression) : low;
    const osc = ctx.createOscillator(),
      gain = ctx.createGain();
    const level = s.volume * s[channel] * (key === 'progress' ? 0.033 : key === 'incoming' ? 0.115 : 0.087);
    osc.type = key === 'incoming' || key === 'kill' || key === 'break' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(Math.min(2800, (base * high) / low), now + duration * 0.76);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(level, now + 0.006);
    if (key === 'lock' || key === 'multi' || key === 'incoming') {
      gain.gain.linearRampToValueAtTime(0.0001, now + duration * 0.38);
      gain.gain.linearRampToValueAtTime(level, now + duration * 0.49);
    }
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    if (!preview && !mixer.bus) mixer.setup();
    osc.connect(gain).connect(preview ? mixer.manager.sfxGain : mixer.bus);
    const voice = { osc, gain };
    this.voices.add(voice);
    osc.onended = () => this.release(voice);
    osc.start(now);
    osc.stop(now + duration + 0.002);
  }

  release(v) {
    this.voices.delete(v);
    v.osc.onended = null;
    v.osc.disconnect();
    v.gain.disconnect();
  }

  reset() {
    this.next.clear();
    for (const v of this.voices) {
      v.osc.stop();
      this.release(v);
    }
  }
}
