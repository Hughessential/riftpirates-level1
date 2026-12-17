import { Vector3 } from 'three';

// Use the existing decoded sound bank. Pitch, duration, gain and retrigger
// spacing are independent for each weapon family.
const guns = {
  Ballistic: ['weapon_pulse', 1.06, 0.24, 0.095, 0.21],
  Plasma: ['weapon_mortar', 0.83, 0.44, 0.18, 0.68],
  Beam: ['weapon_prism', 1.24, 0.24, 0.16, 0.26],
  Scatter: ['weapon_scatter', 0.89, 0.44, 0.18, 0.42],
  Railgun: ['weapon_capacitor', 0.76, 0.53, 0.27, 0.64],
  Missile: ['weapon_seeker', 1.05, 0.41, 0.2, 0.5],
};
const sounds = {
  shield: ['hit', 1.62, 0.19, 0.065, 0.2],
  break: ['shield_break', 1, 0.52, 0.1, 0.88],
  hull: ['player_hurt', 0.88, 0.31, 0.09, 0.38],
  crit: ['crit', 1.06, 0.39, 0.095, 0.4],
  impact: ['hit', 0.68, 0.12, 0.14, 0.22],
  destroy: ['weakpoint_death', 0.84, 0.32, 0.14, 0.68],
  kill: ['enemy_death', 0.78, 0.64, 0.11, 1.45],
  boost: ['boost', 1.03, 0.29, 0.34, 0.76],
  roll: ['weapon_wake', 1.1, 0.24, 0.2, 0.32],
  dodge: ['perfect_dodge', 1, 0.34, 0.14, 0.75],
  pulse: ['overload', 0.62, 0.4, 0.78, 1.3],
  spark: ['weapon_tesla', 0.62, 0.13, 1.5, 0.39],
};
const delta = new Vector3(),
  right = new Vector3(),
  relative = new Vector3();
const limit = (n) => Math.max(-1, Math.min(1, n));

/** Own one submix and every source connected to it. The game owns context,
 * decoded samples, SFX volume, compression, music and the master volume. */
export class ArenaAudio {
  constructor(arena) {
    this.arena = arena;
    this.manager = arena.game.audio;
    this.voices = new Set();
    this.next = new Map();
    this.beds = [];
    this.onVisibility = () => this.update(0);
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  get active() {
    const a = this.arena;
    return (
      !this.closed &&
      (a.running || (a.sim.winner && this.voices.size)) &&
      !a.paused &&
      !document.hidden &&
      !a.settings.mute &&
      this.manager?.ready &&
      this.manager.ctx?.state === 'running' &&
      !!this.manager.sfxGain
    );
  }

  setup() {
    const ctx = (this.ctx = this.manager.ctx);
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.connect(this.manager.sfxGain);

    // A low engine fundamental and filtered engine wash. Two separate
    // spatial resonances and a moving flyby voice make distance audible.
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    this.motor = this.bed('triangle');
    this.wash = this.bed(noise);
    this.rift = this.bed('sine');
    this.station = this.bed('triangle');
    this.flyby = this.bed(noise);
  }

  bed(wave) {
    const ctx = this.ctx;
    const synthetic = typeof wave === 'string';
    const source = synthetic ? ctx.createOscillator() : ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const level = ctx.createGain();
    const pan = ctx.createStereoPanner();
    if (synthetic) {
      source.type = wave;
      filter.frequency.value = 440;
    } else {
      source.buffer = wave;
      source.loop = true;
      filter.type = 'bandpass';
      filter.Q.value = 0.8;
    }
    level.gain.value = 0;
    source.connect(filter).connect(level).connect(pan).connect(this.bus);
    source.start();
    const bed = { source, filter, level, pan, pitch: synthetic ? source.frequency : filter.frequency };
    this.beds.push(bed);
    return bed;
  }

  pan(position) {
    const camera = this.arena.rig.camera;
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    return 0.9 * limit(delta.subVectors(position, camera.position).normalize().dot(right));
  }

  tune(bed, frequency, volume, position) {
    const now = this.ctx.currentTime;
    bed.pitch.setTargetAtTime(frequency, now, 0.065);
    bed.level.gain.setTargetAtTime(volume, now, 0.04);
    if (position) bed.pan.pan.setTargetAtTime(this.pan(position), now, 0.04);
  }

  update(dt) {
    const active = !!this.active;
    if (active && !this.bus) this.setup();
    if (!this.bus) return;
    if (this.audible !== active) {
      this.audible = active;
      this.bus.gain.setTargetAtTime(active ? 1 : 0, this.ctx.currentTime, 0.009);
    }
    if (!active) return;
    const { sim, me, rig } = this.arena;
    if (!this.arena.running) {
      // Let the last detonation finish as the score screen opens.
      for (const bed of this.beds) bed.level.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
      return;
    }
    const listener = rig.camera.position;
    const speed = me && !me.dead ? Math.min(2, me.velocity.length() / me.stats.speed) : 0;
    const heat = me?.boosting ? 1 : 0;
    const rumble = me && !me.dead && !rig.free ? 1 : 0;
    this.tune(this.motor, 46 + 19 * speed + 11 * heat, rumble * (0.028 + 0.013 * speed));
    this.tune(this.wash, 145 + 260 * speed + 480 * heat, rumble * (0.025 + 0.07 * speed + 0.12 * heat));
    const heart = sim.world.landmarks[0].position,
      anchor = sim.world.landmarks[3].position;
    const rift = Math.max(0, 1 - listener.distanceTo(heart) / 3400);
    const station = Math.max(0, 1 - listener.distanceTo(anchor) / 1800);
    this.tune(this.rift, 67 + 4 * Math.sin(sim.time * 1.65), rift * 0.045, heart);
    this.tune(this.station, 91 + 0.8 * Math.sin(sim.time * 5), station * 0.037, anchor);
    if ((rift > 0.65 || station > 0.48) && Math.random() < dt * 0.53) {
      this.play(sounds.spark, station > 0.48 ? anchor : heart);
    }

    let pass,
      distance = 630;
    for (const s of sim.ships) {
      if (s === me || s.dead) continue;
      const d = listener.distanceTo(s.position);
      if (d < distance) {
        distance = d;
        pass = s;
      }
    }
    if (pass && me) {
      relative.subVectors(pass.velocity, me.velocity);
      const approach = -relative.dot(delta.subVectors(pass.position, listener).normalize());
      const gain = Math.min(1, relative.length() / 440) * (1 - distance / 630) ** 2;
      this.tune(this.flyby, 440 + 230 * limit(approach / 460), 0.38 * gain, pass.position);
    } else this.tune(this.flyby, 230, 0);
  }

  armor(volume) {
    if (!this.active) return;
    if (!this.bus) this.setup();
    this.stopArmor();
    this.armorCue = this.manager.play('black_armor', volume, 1, 0, this.bus);
  }

  stopArmor() {
    this.armorCue?.stop();
    this.armorCue = null;
  }

  event(e) {
    if (!this.active) return;
    if (!this.bus) this.setup();
    const cue =
      e.type === 'fire'
        ? guns[e.weapon]
        : e.critical && (e.type === 'shield' || e.type === 'hull')
          ? sounds.crit
          : sounds[e.type];
    if (cue) this.play(cue, e.position, e.source === this.arena.id || e.target === this.arena.id);
  }

  play([key, rate, volume, gap, duration], position, priority = false) {
    const now = this.ctx.currentTime,
      tag = priority ? key + ':pilot' : key;
    if (now < this.next.get(tag) || this.voices.size >= (priority ? 16 : 11)) return;
    const buffer = this.manager.buffers[key];
    if (!buffer) return;
    const distance = this.arena.rig.camera.position.distanceTo(position);
    const gain = 1 / (1 + (distance / 700) ** 1.5);
    if (!Number.isFinite(gain) || (!priority && gain < 0.045)) return;
    this.next.set(tag, now + gap);
    const source = this.ctx.createBufferSource();
    const filter = this.ctx.createBiquadFilter();
    const level = this.ctx.createGain();
    const pan = this.ctx.createStereoPanner();
    const pitch = rate * (0.975 + Math.random() * 0.05);
    source.buffer = buffer;
    source.playbackRate.value = pitch;
    filter.frequency.value = Math.min(17000, 1400 + 15600 * gain);
    pan.pan.value = this.pan(position);
    const length = Math.min(duration, buffer.duration / pitch);
    const strength = Math.max(priority ? 0.33 : 0, gain) * volume;
    level.gain.setValueAtTime(strength, now);
    level.gain.setValueAtTime(strength, now + length * 0.77);
    level.gain.linearRampToValueAtTime(0, now + length);
    source.connect(filter).connect(level).connect(pan).connect(this.bus);
    const voice = { source, filter, level, pan };
    this.voices.add(voice);
    source.onended = () => this.release(voice);
    source.start(now);
    source.stop(now + length);
  }

  release(voice) {
    this.voices.delete(voice);
    voice.source.onended = null;
    for (const node of [voice.source, voice.filter, voice.level, voice.pan]) node.disconnect();
  }

  dispose() {
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.stopArmor();
    this.closed = true;
    for (const voice of [...this.voices, ...this.beds]) {
      voice.source.stop();
      this.release(voice);
    }
    this.beds.length = 0;
    this.next.clear();
    this.bus?.disconnect();
    this.bus = null;
  }
}
