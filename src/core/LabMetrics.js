export const metrics = {
  combat: { dps:'DPS · 2s',average:'Average DPS',peak:'Peak DPS',damage:'Damage',shots:'Bolts fired',hits:'Impacts',
    accuracy:'Accuracy',crits:'Critical hits',received:'Damage taken',blocked:'Prevented',healing:'Healing',regen:'Shield regen',
    kills:'Kills',ttk:'Last kill · s',dummy:'Dummy damage' },
  flight: { position:'Position', velocity:'Velocity',speed:'Speed · m/s',accel:'Accel · m/s²',orientation:'Pitch / yaw / roll',
    boost:'Boost',distance:'Distance · m',target:'Lock distance',hull:'Hull',shield:'Shield' },
  performance: { fps:'FPS',frame:'Frame · ms',simulation:'Simulation · ms',draws:'Draw calls',triangles:'Triangles',
    bolts:'Projectiles',enemies:'Enemies',particles:'Particles',effects:'Flashes & arcs',geometry:'Geometries',textures:'Textures',programs:'Programs' },
  network: { ping:'Ping · ms',quality:'Connection',serverTick:'Server Hz',snapshots:'Snapshot Hz',error:'Prediction error',reconciliations:'Reconciliations' },
};
export const metricNames = Object.assign({}, ...Object.values(metrics));
const count = (pool, fn) => pool.reduce((n, v) => n + (fn(v) ? 1 : 0),0);
const fmt = n => Number.isFinite(n) ? (+n.toFixed(2)).toLocaleString('en-US') : '—';
const pair = (...items) => items.map(fmt).join(' / ');

export class LabMetrics {
  constructor(lab) { this.lab = lab; this.reset(); }
  reset() {
    this.samples = [];
    this.values = { damage:0,shots:0,hits:0,crits:0,received:0,blocked:0,healing:0,regen:0,kills:0,
      distance:0,accel:0,peak:0,dps:0 };
    this.hitBolts = 0;
    this.epoch = (this.epoch || 0) + 1;
    this.start = this.lab.elapsed || 0;
    this.firstHit = new WeakMap();
  }
  damage(target, amount) {
    if (!(amount > 0)) return;
    this.values.damage += amount;
    const time = this.lab.elapsed, last = this.samples.at(-1);
    if (!this.firstHit.has(target)) this.firstHit.set(target,time);
    if (last && time - last.time < .05) last.amount += amount;
    else this.samples.push({ time, amount });
  }
  shot(bolt) {
    bolt.labPeriod = this.epoch;
    bolt.labHit = false;
    this.values.shots++;
  }
  hit(bolt) {
    this.values.hits++;
    if (bolt.crit) this.values.crits++;
    if (!bolt.labHit && bolt.labPeriod === this.epoch) this.hitBolts++;
    bolt.labHit = true;
  }
  kill(target) {
    this.values.kills++;
    this.values.ttk = this.lab.elapsed - (this.firstHit.get(target) ?? this.lab.elapsed);
  }
  begin(p) { this.x = p.x; this.y = p.y; this.vx = p.vx; this.vy = p.vy; }
  finish(dt,p) {
    const s = this.values, now = this.lab.elapsed;
    s.distance += Math.hypot(p.x-this.x,p.y-this.y);
    s.accel = Math.hypot(p.vx-this.vx,p.vy-this.vy) / Math.max(.00001,dt);
    while (this.samples.length && now - this.samples[0].time >= 2) this.samples.shift();
    const period = Math.max(.1,now-this.start);
    s.dps = this.samples.reduce((sum,v) => sum + v.amount,0)/Math.min(2,period);
    s.peak = Math.max(s.peak,s.dps);
    s.average = s.damage / period;
  }

  read(performance = false) {
    const t = this.lab, g = t.game, p = g.player, s = this.values;
    const data = Object.fromEntries(Object.entries(s).map(([k,n]) => [k,fmt(n)]));
    const pos = g.targeting.current?.pos, r = p.group.rotation;
    Object.assign(data, {
      fps:Math.round(t.fps), frame:fmt(t.frameMs), simulation:fmt(t.held ? 0 : t.simMs), dummy:fmt(t.dummyDamage),
      accuracy:s.shots ? fmt(100*this.hitBolts/s.shots)+'%' : '—', ttk:fmt(s.ttk),
      position:pair(p.x,p.y),velocity:pair(p.vx,p.vy),speed:fmt(Math.hypot(p.vx,p.vy)),
      orientation:pair(...[r.x,r.y,r.z].map(n => n*180/Math.PI)),boost:fmt(p.boost),
      target:pos ? fmt(Math.hypot(pos.x-p.x,pos.y-p.y,pos.z)) : '—',
      hull:pair(p.health,p.stats.maxHealth*t.getTuning('maxHealth')), shield:pair(p.shield,p.stats.shieldMax*t.getTuning('shieldCapacity')),
    });
    if (performance) {
      const info = g.renderer.info, fx = g.fx;
      Object.assign(data,{
        draws:fmt(info.render.calls),triangles:fmt(info.render.triangles),geometry:fmt(info.memory.geometries),
        textures:fmt(info.memory.textures),programs:fmt(info.programs?.length),
        bolts:count(g.projectiles.player,b => b.active)+count(g.projectiles.enemy,b => b.active),
        enemies:g.enemies.countAlive(),particles:count(fx.chunks,c => c.on)+count(fx.sparkLife,x => x>0)+p.exhaust.activeCount,
        effects:count(fx.flashes,f => f.on)+fx.arcBursts.length,
      });
    }
    if (t.session) {
      const net = t.session.metrics() || {};
      for (const key of Object.keys(metrics.network)) data[key] = net[key] ?? '—';
    }
    return data;
  }
}
