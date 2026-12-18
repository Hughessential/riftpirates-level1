import { Vector3 } from 'three';

const priorities = { hit: 0, hull: 1, weakpoint: 2, shield: 2, break: 3, critical: 4, kill: 5 };
const impacts = new Set(['hull', 'shield', 'break', 'kill']);

export class TargetingFeedback {
  constructor(a, audio) {
    this.a = a;
    this.audio = audio;
    this.destroyedAt = new Vector3();
    this.reset();
  }
  reset() {
    this.previous = null;
    this.acquiring = false;
    this.lockLostAt = -Infinity;
    this.lastId = 0;
    this.locked = this.threat = false;
    this.multi = this.bands = 0;
    this.marker = null;
    this.lockAt = this.lostAt = this.killAt = this.hitAt = this.hurtAt = -Infinity;
    this.attacker = null;
  }

  event(e, f, s) {
    if (e.id <= this.lastId) return;
    this.lastId = e.id;
    if (e.target === this.a.id && impacts.has(e.type)) {
      this.hurtAt = f.time;
      this.attacker = e.source;
      this.hurtColor = e.type === 'hull' ? s.hostileColor : s.shieldColor;
    }
    if (e.source !== this.a.id) return;
    if (e.type === 'fire') {
      f.fire(e.weapon);
      return;
    }
    if (!impacts.has(e.type) || !(e.damage > 0) || !e.target || e.target === this.a.id) return;
    this.impact(e.type, e.position, f, s, e.critical, e.weapon === 'Missile');
  }

  impact(type, position, f, s, critical = false, missile = false) {
    if (type === 'kill') {
      if (!s.killFeedback) return;
      this.killAt = f.time;
      this.destroyedAt.copy(position);
    } else if (critical && s.criticalFeedback) type = 'critical';
    else if ((type === 'shield' || type === 'break') && !s.shieldFeedback) type = 'hit';
    // A campaign generator's destruction may also drop its barrier.
    // Keep the break marker and the collapsing destruction bracket.
    if (!this.a && this.marker?.type === 'break' && type === 'kill' && this.hitAt === f.time) return;
    if (this.marker && f.time - this.hitAt < s.aggregation && priorities[type] <= priorities[this.marker.type]) return;
    this.marker = { type, missile, age: 0 };
    this.hitAt = f.time;
    this.audio.play(type === 'hull' ? 'hit' : type);
  }

  update(s, f) {
    const id = f.targetId,
      switched = id !== this.previous,
      band = Math.floor(f.lock * 4);
    if (this.locked && !f.locked && !switched) this.lockLostAt = f.time;
    if (switched) this.lockLostAt = -Infinity;
    f.lockLost = f.time - this.lockLostAt < 0.3;
    if (switched || (!f.locked && this.locked)) {
      if (this.previous && (!id || this.locked)) {
        this.lostAt = f.time;
        if (f.time - this.killAt > 0.2) this.audio.play('lost');
      }
      if (switched && id && !f.locked) this.audio.play(this.previous ? 'cycle' : 'select');
      this.lockAt = -Infinity;
      this.bands = 0;
    }
    if (f.locked && (!this.locked || switched)) {
      this.lockAt = f.time;
      if (f.lockCount < 2) this.audio.play('lock');
    }
    if (f.lockCount > 1 && f.lockCount > this.multi) this.audio.play('multi');
    if (f.state === 'ACQUIRING') {
      if (switched || !this.acquiring) this.audio.play('acquire');
      else if (band > this.bands && band < 4) this.audio.play('progress', f.lock);
    }
    if (f.confirmed && s.alignmentConfirmation && f.valid) this.audio.play('aligned');
    if (f.threat) this.audio.play('incoming');
    this.previous = id;
    this.acquiring = f.state === 'ACQUIRING';
    this.locked = f.locked;
    this.bands = band;
    this.multi = f.lockCount;
    f.hit = null;
    if (this.marker && f.time - this.hitAt < s.hitDuration) {
      this.marker.age = f.time - this.hitAt;
      f.hit = this.marker;
    }
    f.lockFlash = s.reducedFlashing || f.reduced ? 0 : Math.max(0, 1 - (f.time - this.lockAt) / s.lockDuration);
    f.lost = !id && f.time - this.lostAt < 0.25 && f.time - this.killAt > 0.28;
    f.destroyed = s.killFeedback && f.time - this.killAt < 0.28 ? this.destroyedAt : null;
    f.killProgress = (f.time - this.killAt) / 0.28;
    f.attacker = f.time - this.hurtAt < 0.46 ? this.attacker : null;
    f.hurtColor = this.hurtColor;
  }
}
