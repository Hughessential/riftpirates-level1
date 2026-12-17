import * as THREE from 'three';
import { Input, isTextEntry } from './Input.js';
import { clamp } from './Utils.js';

export const cameras = { game:'Gameplay', free:'Free flight', orbit:'Orbit', selected:'Follow selected',
  projectile:'Follow projectile', enemy:'Follow enemy', player:'Follow player', fixed:'Fixed position', cinematic:'Cinematic orbit' };
const valid = (v, min, max, fallback) => Number.isFinite(v) ? clamp(v,min,max) : fallback;
const vec = new THREE.Vector3();

export class TestingInspector {
  constructor(lab) {
    this.lab = lab;
    this.game = lab.game;
    this.keys = new Set();
    this.position = new THREE.Vector3();
    this.center = new THREE.Vector3();
    this.euler = new THREE.Euler(0,0,0,'YXZ');
    this.rig = this.game.camera.clone();
    this.mode = 'game';
    this.reset();
    this.bind();
  }

  get cameraActive() { return this.mode !== 'game' && this.lab.developer; }
  get allowed() {
    const g = this.game;
    return this.lab.developer && !g.arena && g.running && !g.paused && !g._terminalOutcome && !g.upgradeScreen.open && !g.director.inUpgrade;
  }
  reset() {
    this.setCamera('game');
    this.selected = this.follow = null;
    this.fov = 62;
    this.distance = 14;
    this.speed = 20;
    this.keys.clear();
    this.release();
  }
  release() {
    const id = this.drag?.id;
    this.drag = null;
    if (id != null && this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
  }
  bind() {
    const c = this.canvas = this.game.renderer.domElement;
    c.addEventListener('pointerdown', e => {
      if (!this.allowed || this.drag || !['pick','camera'].includes(Input.mouseOwner)) return;
      e.preventDefault();
      document.activeElement?.blur();
      if (this.lab.settings.pick && !e.button) { this.pick(e.clientX,e.clientY); return; }
      if (!this.cameraActive || this.mode === 'fixed') return;
      this.drag = { x:e.clientX,y:e.clientY,id:e.pointerId };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', e => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      this.yaw -= (e.clientX-d.x)*.005;
      this.pitch = clamp(this.pitch + (e.clientY-d.y)*(this.mode === 'free' ? -.005 : .005),-1.54,1.54);
      d.x = e.clientX; d.y = e.clientY;
    });
    for (const name of ['pointerup','lostpointercapture','pointercancel']) c.addEventListener(name, () => this.release());
    c.addEventListener('wheel', e => {
      if (!this.allowed || !this.cameraActive || e.ctrlKey) return;
      e.preventDefault();
      if (this.mode === 'free') this.position.addScaledVector(this.game.camera.getWorldDirection(vec),-Math.sign(e.deltaY)*2);
      else if (this.mode !== 'fixed') this.distance = clamp(this.distance * Math.exp(Math.sign(e.deltaY)*.1),.5,180);
      this.lab.changed('camera');
    }, { passive:false });
    window.addEventListener('keydown', e => {
      if (!this.cameraActive || !this.allowed || isTextEntry(e.target) || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (/^Key[WASDQE]$/.test(e.code)) this.keys.add(e.code);
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code),true);
    window.addEventListener('blur', () => this.release());
  }

  snapshot() {
    return { mode:this.mode, distance:this.distance,fov:this.fov,speed:this.speed,yaw:this.yaw,pitch:this.pitch,
      position:this.position.toArray(), center:this.center.toArray() };
  }
  restore(data) {
    if (!data || !Object.hasOwn(cameras,data.mode)) return;
    this.setCamera(data.mode);
    this.fov = valid(data.fov,20,120,62);
    this.distance = valid(data.distance,.5,180,14);
    this.speed = valid(data.speed,1,100,20);
    this.yaw = valid(data.yaw,-1e6,1e6,0);
    this.pitch = valid(data.pitch,-1.54,1.54,0);
    for (const k of ['position','center']) if (Array.isArray(data[k]) && data[k].length === 3) {
      this[k].fromArray(data[k].map(x => valid(x,-2000,2000,0)));
    }
  }

  setCamera(mode) {
    if (!Object.hasOwn(cameras,mode) || (mode !== 'game' && !this.allowed)) return false;
    const g = this.game, cam = g.camera;
    if (mode !== this.mode) {
      Input.releaseDesktop();
      this.keys.clear();
      this.release();
    }
    if (mode === 'game') {
      if (this.mode !== 'game') {
        g.camera3.camera = cam;
        cam.position.copy(this.rig.position);
        cam.quaternion.copy(this.rig.quaternion);
        cam.fov = this.rig.fov;
        cam.updateProjectionMatrix();
        cam.updateMatrixWorld();
      }
    } else {
      if (this.mode === 'game') { this.rig.copy(cam); g.camera3.camera = this.rig; }
      this.position.copy(cam.position);
      this.euler.setFromQuaternion(cam.quaternion,'YXZ');
      this.yaw = mode === 'free' || mode === 'fixed' ? this.euler.y : 0;
      this.pitch = mode === 'free' || mode === 'fixed' ? this.euler.x : .32;
      this.center.copy(this.selection()?.pos || g.player.group.position);
      this.follow = null;
    }
    this.mode = mode;
    return true;
  }

  update(dt) {
    if (!this.cameraActive) return;
    const g = this.game, c = g.camera;
    if (g.paused || !g.running || g._terminalOutcome || g.director.inUpgrade) return;
    if (this.mode === 'free' || this.mode === 'fixed') {
      c.rotation.set(this.pitch,this.yaw,0,'YXZ');
      if (this.mode === 'free') {
        const axis = (a,b) => Number(this.keys.has('Key'+a))-Number(this.keys.has('Key'+b));
        vec.set(axis('D','A'),axis('E','Q'),axis('S','W')).normalize().applyQuaternion(c.quaternion);
        this.position.addScaledVector(vec,dt*this.speed).clampScalar(-2000,2000);
      }
      c.position.copy(this.position);
    } else {
      if (this.mode === 'cinematic') this.yaw += dt*.28;
      if (this.mode === 'selected' && this.selection()) this.center.copy(this.selected.pos);
      if (this.mode === 'player' || this.mode === 'cinematic') this.center.copy(g.player.group.position);
      if (this.mode === 'enemy' || this.mode === 'projectile') {
        const pool = this.mode === 'enemy' ? g.enemies.active : g.projectiles.player;
        if (!this.follow?.active || this.follow.alive === false) {
          this.follow = pool.find(o => o.active && o.alive !== false) ||
            (this.mode === 'projectile' && g.projectiles.enemy.find(o => o.active));
        }
        if (this.follow) this.center.copy(this.follow);
      }
      c.position.setFromSphericalCoords(this.distance,Math.PI/2-this.pitch,this.yaw).add(this.center);
      c.lookAt(this.center);
    }
    c.fov = this.fov;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }

  *objects() {
    const g = this.game;
    const item = (type,o,pos,label,radius = 1,token = o.labGeneration) => ({ type,o,pos,label,radius,token });
    yield item('player',g.player,g.player.group.position,'Player ship',g.player.radius);
    for (const e of g.enemies.active) if (e.alive) {
      yield item('enemy',e,e,e.typeName,e.radius,e.target);
      yield item('spawn',e,{x:e.fx,y:e.fy,z:e.fz},e.typeName+' destination',.65,e.target);
    }
    for (const d of this.lab.dummies) yield item('dummy',d,d.group.position,'Damage target',2.5);
    for (const pool of [g.projectiles.player,g.projectiles.enemy]) for (const b of pool) if (b.active) {
      yield item('bolt',b,b,b.weapon || b.label || b.team,Math.max(.5,b.radius));
    }
    for (const o of g.scrap.pool) if (o.active) yield item('loot',o,o,'Scrap',.8,o.reward);
    for (const pool of [g.env.asteroids,g.env.debris,g.env.crates,g.env.wrecks]) {
      for (const o of pool) if (o.active) yield item('environment',o,o.g.position,o.target?.label || 'Scenery',o.radius,o.target);
    }
    for (const t of g.targets) if (t.alive && t.kind !== 'enemy' && !t.owner) yield item('target',t,t.pos,t.label,t.radius);
  }

  selection() {
    const s = this.selected;
    if (!s) return null;
    const {type,o,token} = s;
    if (o.active === false || o.alive === false || (type==='bolt' && o.labGeneration !== token) ||
        (['enemy','spawn','environment'].includes(type) && token !== o.target) ||
        (type === 'loot' && token !== o.reward) || (type === 'dummy' && !this.lab.dummies.includes(o))) this.selected = null;
    return this.selected;
  }
  pick(x,y) {
    const ray = this.lab.rayAt(x,y);
    let closest = Infinity;
    this.selected = null;
    for (const item of this.objects()) {
      if (item.type === 'spawn' && !this.lab.settings.spawns) continue;
      const d = ray.distanceSqToPoint(vec.copy(item.pos)) / Math.max(.15,item.radius**2);
      if (d < 1 && d < closest) { this.selected = item; closest = d; }
    }
    this.lab.changed('selection');
  }
  cycle(type) {
    const list = [...this.objects()].filter(s => s.type === type);
    this.selected = list[(list.findIndex(s => s.o === this.selected?.o) + 1) % list.length];
    this.lab.changed('selection');
    return !!this.selected;
  }

  edit(key,value) {
    const t = this.lab, s = this.selection(), g = this.game;
    if (!s || !t.active || !this.allowed || !Number.isFinite(value)) return false;
    const {type,o,pos} = s;
    if (type === 'target') return false; // scripted health/phase ownership
    if (key === 'freeze' && ['player','enemy','bolt','environment','loot','dummy'].includes(type)) o.labFrozen = !!value;
    if (key === 'hp') {
      if (type === 'player') return t.setResource('health',value);
      if (type === 'enemy') o.target.hp = clamp(value,1,o.target.maxHp);
    }
    if (key === 'speed') {
      if (type === 'enemy') o.labSpeed = clamp(value,0,5);
      if (type === 'bolt') {
        const speed = clamp(value,.1,1200), factor = speed / Math.max(.01,Math.hypot(o.vx,o.vy,o.vz));
        o.vx *= factor; o.vy *= factor; o.vz *= factor; o.speed = speed;
      }
    }
    if (key === 'rotation' && ['enemy','dummy','environment','player'].includes(type)) {
      (o.group || o.mesh || o.g).rotation.z = clamp(value,-360,360)*Math.PI/180;
    }
    if (['x','y','z'].includes(key)) {
      if (type === 'player' && key === 'z') return false;
      const area = t.flightArea;
      const range = type === 'player' ? (key === 'x' ? [area.minX,area.maxX] : [area.minY,area.maxY]) : [-150,150];
      pos[key] = clamp(value,...range);
      if (type === 'player') o[key] = pos[key];
      if (type === 'spawn') o['f'+key] = pos[key];
      if (type === 'enemy' || type === 'loot') (o.mesh || o.sp).position.copy(pos);
      if (type === 'bolt') o['p'+key] = pos[key];
      o.target?.syncPos();
    }
    if (type === 'bolt') g.projectiles._write(o);
    if (key === 'remove') {
      if (type === 'enemy') o.despawn();
      if (type === 'environment') g.env._release(o);
      if (type === 'bolt') o.team === 'player' ? g.projectiles.killPlayerBolt(o,'reset') : g.projectiles.killEnemyBolt(o);
      if (type === 'dummy') {
        o.target.alive = o.target.targetable = false;
        t._disposeObject(o.group);
        t.dummies.splice(t.dummies.indexOf(o),1);
      }
      this.selected = null;
    }
    if (key === 'duplicate' && type === 'enemy') {
      return !!g.enemies.spawn(o.labType,o.x+3,o.y,o.z,{fx:o.fx+3,fy:o.fy,fz:o.fz});
    }
    return true;
  }
}
