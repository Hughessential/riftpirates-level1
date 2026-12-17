import { UPGRADES, buildAugmentStats } from '../systems/UpgradeSystem.js';
import { BASE_STATS } from '../player/Player.js';
import { primaryWeaponOutput } from '../config/weapons.js';
import { clamp } from './Utils.js';

const KEY = 'riftpirates-test-builds-v1';
const finite = (value, lo, hi, fallback = 0) => Number.isFinite(value) ? clamp(value, lo, hi) : fallback;
const rankMap = ranks => Object.fromEntries(Object.keys(UPGRADES).filter(k => ranks?.[k] > 0)
  .map(k => [k, Math.floor(finite(ranks[k], 0, 50))]));
const num = value => Number(value.toFixed(3));

export class LabExperiments {
  constructor(lab) {
    this.lab = lab;
    this.reset();
    this.saved = new Map();
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (saved?.version === 1) for (const item of saved.items.slice(0, 50)) {
        if (typeof item?.name === 'string' && item.build && ['build','scenario'].includes(item.kind)) this.saved.set(item.name,item);
      }
    } catch { /* storage unavailable or incompatible */ }
  }
  reset() {
    this.undo = [];
    this.redo = [];
    this.previous = null;
    this.disabled = {};
    this.group = this.recorded = this.restoring = false;
  }
  build() { return { ranks:{ ...this.lab.game.upgrades.ranks }, disabled:{...this.disabled} }; }
  capture() {
    const t = this.lab;
    return { build:this.build(), tuning:{...t.tuning}, colors:{...t.colors}, settings:{...t.settings} };
  }

  begin() { this.group = true; this.recorded = false; }
  end() { this.group = this.recorded = false; }
  remember() {
    if (this.restoring || !this.lab.active || (this.group && this.recorded)) return;
    this.undo.push(this.capture());
    if (this.undo.length > 100) this.undo.shift();
    this.redo.length = 0;
    this.recorded = true;
  }
  travel(back = true) {
    const t = this.lab;
    if (!t.active) return false;
    this.end();
    const next = (back ? this.undo : this.redo).pop();
    if (!next) return false;
    (back ? this.redo : this.undo).push(this.capture());
    this.restoring = true;
    try {
      for (const [key,value] of Object.entries(next.settings)) if (value !== t.settings[key]) t.setSetting(key,value);
      t.colors = { ...next.colors };
      t._applyTuning(next.tuning);
      if (JSON.stringify(next.build) !== JSON.stringify(this.build())) this.apply(next.build);
      t.changed();
    } finally { this.restoring = false; }
    return true;
  }

  apply(build) {
    if (!this.lab.active || !build) return false;
    this.lab._rebuild(rankMap(build.ranks),rankMap(build.disabled));
    return true;
  }
  toggle(id) {
    const b = this.build();
    if (!Object.hasOwn(UPGRADES,id) || (!b.ranks[id] && !b.disabled[id])) return false;
    if (b.ranks[id]) { b.disabled[id] = b.ranks[id]; delete b.ranks[id]; }
    else { b.ranks[id] = b.disabled[id]; delete b.disabled[id]; }
    return this.apply(b);
  }
  random() {
    const ids = Object.keys(UPGRADES), ranks = {};
    for (let i = 0; i < 12; i++) {
      const id = ids[Math.floor(Math.random() * ids.length)];
      ranks[id] = (ranks[id] || 0) + 1;
    }
    return this.apply({ ranks });
  }
  save(name, scenario = false) {
    name = name.trim().slice(0,48);
    const t = this.lab, g = t.game, p = g.player;
    if (!t.active || !name || (!this.saved.has(name) && this.saved.size >= 50)) return false;
    const item = { name, kind:scenario ? 'scenario' : 'build', build:this.build() };
    if (scenario) Object.assign(item, {
      scene:t.sceneId, phase:g.encounter?.phase, level:g.xp.level, xp:g.xp.xp, ship:p.shipId,
      tuning:{...t.tuning}, colors:{...t.colors}, camera:t.inspector.snapshot(), advanced:t.settings.advanced, behavior:t.settings.behavior,
      player:{ health:p.health, shield:p.shield, boost:p.boost, x:p.x,y:p.y,vx:p.vx,vy:p.vy },
      dummies:t.dummies.length > 0,
      enemies:g.enemies.active.filter(e => e.alive && !e.escapeFlight).map(e => ({
        type:e.labType,x:e.x,y:e.y,z:e.z,hp:e.target.hp,fx:e.fx,fy:e.fy,fz:e.fz,
      })),
    });
    this.saved.set(name,item);
    try { localStorage.setItem(KEY,JSON.stringify({ version:1, items:[...this.saved.values()] })); }
    catch { return false; }
    return true;
  }
  load(name) {
    const item = this.saved.get(name), t = this.lab, g = t.game, p = g.player;
    if (!t.active || !item) return false;
    if (item.kind === 'build') return this.apply(item.build);
    if (!item.player || !item.tuning || !Array.isArray(item.enemies)) return false;
    // Scenario recall deliberately uses the normal encounter restart lifecycle.
    if (item.scene === 'boss') t.setBossPhase(finite(item.phase,0,3) + 1);
    else t.loadScene(item.scene);
    t.setShip(item.ship);
    t.setXPLevel(item.level);
    g.xp.xp = finite(item.xp,0,g.xp.next);
    t.setSetting('advanced', item.advanced);
    t.setSetting('behavior', item.behavior || '');
    t._applyTuning(item.tuning);
    t.setColors(item.colors);
    this.apply(item.build);
    if (item.dummies) t.spawnDummies();
    for (const e of item.enemies.slice(0,100)) {
      if (!Object.hasOwn(g.enemies.pools,e?.type)) continue;
      const n = k => finite(e[k],-150,150);
      const enemy = g.enemies.spawn(e.type,n('x'),n('y'),n('z'),{fx:n('fx'),fy:n('fy'),fz:n('fz')});
      if (enemy) enemy.target.hp = finite(e.hp,1,enemy.target.maxHp,enemy.target.maxHp);
    }
    const v = item.player;
    const area = t.flightArea;
    p.x = finite(v.x,area.minX,area.maxX); p.y = finite(v.y,area.minY,area.maxY);
    p.vx = finite(v.vx,-500,500); p.vy = finite(v.vy,-500,500);
    p.group.position.set(p.x,p.y,0);
    for (const k of ['health','shield','boost']) t.setResource(k,v[k]);
    t.inspector.restore(item.camera);
    t.changed();
    return true;
  }

  compare(name) {
    const saved = this.saved.get(name);
    if (!saved) return 'Choose a saved build.';
    const ranks = rankMap(saved.build.ranks), level = this.lab.game.xp.level;
    const a = buildAugmentStats(ranks,level), b = this.lab.game.player.stats;
    return Object.keys(BASE_STATS()).filter(k => a[k] !== b[k]).map(k => `${k}   ${num(a[k])} → ${num(b[k])}`)
      .concat(Object.keys(UPGRADES).filter(k => (ranks[k] || 0) !== this.lab.game.upgrades.rank(k))
        .map(k => `${UPGRADES[k].name}   ${ranks[k] || 0} → ${this.lab.game.upgrades.rank(k)}`)).join('\n') || 'Same active ranks.';
  }

  // Decompose the actual computed stat sheet without reapplying modifiers.
  stats() {
    const t = this.lab, g = t.game, p = g.player, s = p.stats, base = BASE_STATS();
    const absolute = p.cosmicEffects?.timers.overcharge > 0;
    const primary = primaryWeaponOutput(s, { fireRate:absolute ? Math.max(45,p.fireRate) : p.fireRate,
      critBuffT:p.critBuffT,heatMultiplier:g.heat.multiplier,shield:p.shield,treasureCharge:p.treasureCharge,
      weakPoint:p.reticleLock && g.targeting.current?.kind !== 'enemy' });
    const tune = k => t.getTuning(k);
    const damage = primary.damage * tune('playerDamage') * (p.cosmicEffects?.directDamageMultiplier() || 1)
      * (p.ultraUltimate?.active ? p.ultraUltimate.tuning().projectileMultiplier : 1);
    const mark = p.cosmicEffects?.critBonus(g.targeting.current) || { chance:0, multiplier:0 };
    const rows = [
      ['Hull','maxHealth',s.maxHealth*tune('maxHealth')],
      ['Shield','shieldMax',s.shieldMax*tune('shieldCapacity')],
      ['Shield/s','shieldRegen',s.shieldRegen*tune('shieldRegen')*(p.cosmicEffects?.shieldRegenMultiplier() || 1)],
      ['Hull/s','healthRegen',s.healthRegen*tune('healthRegen')],
      ['Damage','damage',damage,true],['Shots/s','fireRate',primary.fireRate,true],
      ['Crit odds','criticalChance',Math.min(1,s.criticalChance+mark.chance+tune('criticalChance'))],
      ['Crit ×','criticalMultiplier',(s.criticalMultiplier+mark.multiplier)*tune('criticalDamage')],
      ['Bolt m/s','projectileSpeed',s.projectileSpeed*tune('playerProjectileSpeed'),true],
      ['Fly m/s','moveSpeed',p.moveSpeed,true],
      ['Boost m/s','boostSpeed',s.boostSpeed*tune('boostSpeed')*(p.cosmicEffects?.moveMultiplier(true) || 1),true],
      ['Reserve','boostCapacity',s.boostCapacity*tune('boostCapacity')],
      ['Regen/s','boostRegen',s.boostRegen*tune('boostRegen')*(p.timeSinceHit>2 ? 1.35 : .7),true],
      ['Blocks','freeBlocks',s.freeBlocks],
    ];
    return rows.map(([name,k,value,relative]) => {
      const flat = relative ? 0 : s[k] - base[k];
      const pct = relative ? (s[k] / base[k] - 1) * 100 : 0;
      return [name,base[k],num(flat + (s[k] ? 0 : value)),num(pct)+'%',s[k] ? num(value/s[k]) : 1,num(value)];
    });
  }
}
