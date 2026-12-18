import { CampaignSight, weakPoint } from '../combat/CampaignSight.js';
import { targetingDefaults } from '../arena/targeting/TargetingConfig.js';
import { Projection } from '../targeting/ReticleFrame.js';
import { ReticleRenderer, stroke } from '../targeting/ReticleRenderer.js';
import { TrackingRenderer, brackets, label } from '../targeting/TrackingRenderer.js';
import { TargetingFeedback } from '../targeting/TargetingFeedback.js';
import { SightAudio } from '../targeting/SightAudio.js';
import { beginSight, HullMask } from '../targeting/SightSurface.js';

export const campaignDefaults = Object.freeze({
  ...targetingDefaults,
  nearDistance: 19,
  farDistance: 31,
  separation: 1,
  perspectiveX: 1,
  perspectiveY: 1,
  responsiveness: 13,
  convergenceSensitivity: 1.35,
  debugAxis: false,
  debugPoints: false,
  connector: false,
  leadConnector: true,
  lockFeedback: true,
  weakPoints: true,
  bracketScale: 1,
  invalidBehavior: 'Hide',
  soundCooldown: .35,
});

// The arena dot train starts outside the wings. Campaign gaps usually
// fit inside the brackets, so taper the same marks between the centers.
class CampaignRenderer extends ReticleRenderer {
  dots(c, f, s, paths) {
    const distance = f.separation / f.scale;
    const start = s.tickGap + s.tickLength + 4;
    const end = distance - s.plusSize / 2 - 4;
    if (end <= start) return;
    const dx = (f.far.x - f.near.x) / f.separation;
    const dy = (f.far.y - f.near.y) / f.separation;
    const edge = distance - paths.radius / (Math.abs(dx) + Math.abs(dy) / s.diamondAspect);
    c.save();
    this.at(c, f.near, f, s);
    c.fillStyle = s.dotsColor;
    c.globalAlpha *= s.dotsOpacity * Math.min(1, (end - start) / s.dotFade);
    const count = Math.min(s.maxDots, 1 + Math.floor((end - start) / 8));
    for (let i = 0; i < count; i++) {
      const t = (i + .5) / count;
      const d = start + t * (end - start);
      if (Math.abs(d - edge) < 5) continue;
      c.beginPath();
      c.arc(dx * d, dy * d, (1 - t) * 3 + t * s.dotEnd, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }
}

class CampaignAudio extends SightAudio {
  constructor(hud) {
    super();
    this.hud = hud;
  }

  play(key) {
    // Collisions, criticals, shields and deaths already have authored SFX.
    // Passive detection during a wave should also stay silent.
    const { game, settings } = this.hud;
    if (key !== 'lock' && key !== 'aligned' && !(key === 'lost' && this.assisted)) return;
    const mixer = game.audio;
    if (!settings.lockFeedback || game.testing.audioPaused || !mixer.mix.sfx || !mixer.ctx) return;
    const now = mixer.ctx.currentTime;
    if (now < this.until) return;
    this.cue(key, settings, mixer.ctx, mixer.sfxGain);
    this.until = now + settings.soundCooldown;
  }
}

export class CampaignTargetingHUD {
  constructor(game) {
    this.game = game;
    this.visible = true;
    this.settings = { ...campaignDefaults };
    this.frame = new CampaignSight();
    this.tracking = new TrackingRenderer();
    this.renderer = new CampaignRenderer();
    this.pin = new Projection();
    this.leadBounds = {};
    this.audio = new CampaignAudio(this);
    this.feedback = new TargetingFeedback(null, this.audio);
    this.mask = new HullMask();
    const canvas = this.canvas = document.createElement('canvas');
    canvas.id = 'campaignSight';
    canvas.hidden = true;
    canvas.setAttribute('aria-hidden', 'true');
    document.body.append(canvas);
    // DOM-backed canvas text can force layout after every damage number
    // update. A transferred canvas keeps the same pixels and CSS placement
    // without synchronously measuring unrelated DOM on the draw path.
    const surface = canvas.transferControlToOffscreen?.() ?? canvas;
    this.ctx = surface.getContext('2d');
    this.resetSettings();
  }

  resetSettings() {
    Object.assign(this.settings, campaignDefaults);
    this.preset = 'Standard';
    this.custom = null;
  }

  hide() {
    if (this.canvas.hidden) return;
    this.canvas.hidden = true;
    this.ctx.clearRect(0, 0, this.w, this.h);
    this.frame.reset();
    this.tracking.focus = null;
    this.audio.reset();
    this.audio.until = 0;
    this.audio.assisted = false;
    this.feedback.reset();
  }

  shieldHit(broken = false) {
    if (this.frame.ready && this.settings.shieldFeedback)
      this.feedback.impact(broken ? 'break' : 'shield', null, this.frame, this.settings);
  }

  impact(target, dealt, critical, secondary) {
    const { frame: f, settings: s } = this;
    if (!f.ready) return;
    const killed = !target.alive || target.damageGroup?.bossHp === 0;
    if (secondary && target !== f.target && !killed) return;
    const shield = dealt <= 0 || target.owner?.shielded ||
      (target.kind === 'core' && target.damageScale < 1);
    const type = killed && s.killFeedback ? 'kill' : shield ? 'shield' :
      s.weakPoints && weakPoint(target) ? 'weakpoint' : 'hull';
    this.feedback.impact(type, target.pos, f, s, critical && dealt > 0);
  }

  // Restrict secondary brackets to exposed components and edge cues to
  // enemies actually attacking. Never mark decorative or disabled objects.
  contacts(c, f, s) {
    const t = this.tracking;
    let components = 0, threats = 0;
    for (const other of this.game.targets) {
      if (other === f.target || !other.alive || !other.targetable) continue;
      if (s.brackets && s.weakPoints && components < 2 && weakPoint(other)) {
        const pin = t.pin.project(other.pos, f, 12);
        if (!pin.visible) continue;
        const r = Math.min(36 * f.indicator, Math.max(12 * f.indicator, f.focal * other.radius / pin.depth));
        if (f.target && f.enemy.visible && pin.distanceTo(f.enemy) < r + f.radius * f.indicator) continue;
        if (!t.fits(f, pin.x - r, pin.y - r, 2 * r, 2 * r)) continue;
        brackets(c, pin.x, pin.y, r, s.secondaryColor, 1.8 * f.indicator, s);
        components++;
      } else if (s.offscreen && threats < 2 &&
          (other.owner?.burstLeft > 0 || other.owner?.special?.phase === 'windup')) {
        const pin = t.pin.project(other.pos, f);
        if (pin.visible) continue;
        t.edge(c, f, s, pin, s.edgeColor, 'detected');
        threats++;
      }
    }
  }

  draw(dt) {
    const { game, settings: s, frame: f, tracking: t, ctx: c } = this;
    if (!this.visible || !s.enabled) return this.hide();
    const start = performance.now();
    if (this.canvas.hidden) this.canvas.hidden = false;
    beginSight(this, game.viewport);
    c.clearRect(0, 0, this.w, this.h);
    game.camera.updateMatrixWorld();
    f.update(game, this, s, dt);
    this.feedback.update(s, f);
    this.audio.assisted = f.assisted;
    if (f.target) t.resizeBracket(f, s, dt, f.target.radius * s.bracketScale);
    const computed = performance.now();
    f.updateMs = computed - start;
    t.used.length = 0;
    c.save();
    c.globalAlpha = s.opacity;
    if (f.target) {
      let status = '';
      if (f.assisted && s.lockFeedback) status = f.locked ? 'LOCKED' : 'MARKING';
      else if (s.weakPoints && weakPoint(f.target)) status = 'WEAK POINT';
      if (f.valid) this.drawLead(c, f, s);
      t.selected(c, f, s, status);
    } else if (s.lockFeedback && f.lost) {
      label(c, 'TRACK LOST', f.near.x, f.near.y - 86 * f.scale, 13 * f.indicator, '#B8C9D6', s, 'center');
    }
    if (s.secondaryTargets) this.contacts(c, f, s);
    t.destruction(c, f, s);
    c.restore();
    if (f.near.visible) this.renderer.draw(c, f, s);
    if (game.testing.active) this.debug(c, f, s);
    if (s.shipOcclusion) this.mask.apply(this, game.renderer, game.camera, game.player.hull);
    f.renderMs = performance.now() - computed;
  }

  drawLead(c, f, s) {
    const { lead, enemy, indicator: k } = f;
    const length = lead.distanceTo(enemy);
    if (length < 10 * k || lead.distanceTo(f.near) < 14 * f.scale ||
        (f.showFar && lead.distanceTo(f.far) < 16 * f.scale)) return;
    c.save();
    const box = this.leadBounds;
    box.x = lead.x - 13 * k;
    box.y = lead.y - 13 * k;
    box.w = box.h = 26 * k;
    this.tracking.used.push(box);
    c.translate(lead.x, lead.y);
    c.scale(k, k);
    const gap = length / k - f.radius;
    if (s.leadConnector && gap > 16) {
      const dx = (enemy.x - lead.x) / length, dy = (enemy.y - lead.y) / length;
      const line = new Path2D();
      line.moveTo(dx * 11, dy * 11);
      line.lineTo(dx * Math.min(44, gap), dy * Math.min(44, gap));
      c.globalAlpha *= .75;
      stroke(c, line, s.connectorColor, 1.5, s);
      c.globalAlpha = s.opacity;
    }
    const ring = new Path2D();
    ring.arc(0, 0, 7, 0, Math.PI * 2);
    stroke(c, ring, s.amber, 2, s);
    c.restore();
  }

  debug(c, f, s) {
    if (!s.debugAxis && !s.debugPoints && !s.debugRaw && !s.debugSmooth) return;
    c.save();
    c.lineWidth = 1.5;
    if (s.debugAxis) {
      const pin = this.pin.project(f.axisOrigin, f);
      c.beginPath();
      c.moveTo(pin.x, pin.y);
      this.pin.project(f.bore, f);
      c.lineTo(pin.x, pin.y);
      c.strokeStyle = s.shieldColor;
      c.stroke();
    }
    if (s.debugPoints) {
      for (const [point, pos, name, color, sign] of [[f.nearPoint, f.near, 'N', s.white, 1],
        [f.farPoint, f.far, 'F', s.green, -1]]) {
        this.ring(pos, 5, color);
        label(c, name + ' ' + point.toArray().map(v => v.toFixed(1)).join(' '),
          pos.x, pos.y + sign * 104 * f.scale, 13 * f.indicator, color, s, 'center');
      }
    }
    if (f.valid && s.debugRaw) this.ring(f.raw, 6, s.amber);
    if (f.valid && s.debugSmooth) this.ring(f.lead, 9, s.shieldColor);
    c.restore();
  }

  ring(point, radius, color) {
    const c = this.ctx;
    c.strokeStyle = color;
    c.beginPath();
    c.arc(point.x, point.y, radius, 0, Math.PI * 2);
    c.stroke();
  }
}
