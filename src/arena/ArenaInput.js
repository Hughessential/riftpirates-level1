import { isTextEntry, ROLL_DOUBLE_TAP_MS } from '../core/Input.js';

export const bindings = {
  forward: 'KeyW',
  reverse: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  ascend: 'Space',
  descend: 'ControlLeft',
  pitchUp: 'ArrowUp',
  pitchDown: 'ArrowDown',
  yawLeft: 'ArrowLeft',
  yawRight: 'ArrowRight',
  rollLeft: 'KeyQ',
  rollRight: 'KeyE',
  dodgeLeft: 'KeyZ',
  dodgeRight: 'KeyX',
  boost: 'ShiftLeft',
  brake: 'AltLeft',
  fire: 'Mouse0',
  alt: 'Mouse2',
  lock: 'Mouse1',
  cycle: 'Tab',
  rear: 'KeyC',
  recenter: 'KeyR',
};
export const pad = {
  brake: 0,
  alt: 1,
  lock: 2,
  cycle: 3,
  rollLeft: 4,
  rollRight: 5,
  boost: 6,
  fire: 7,
  rear: 8,
  menu: 9,
  navigate: 10,
  recenter: 11,
  ascend: 12,
  descend: 13,
  dodgeLeft: 14,
  dodgeRight: 15,
};
const clamp = (x) => Math.min(1, Math.max(-1, x));
const remappable =
  /^(Key[A-LN-Z]|Digit[0-9]|Arrow(Up|Down|Right|Left)|Mouse[012]|(Alt|Shift|Control)(Left|Right)|Space|Tab|Bracket(Left|Right))$/;

export function validateBindings(data) {
  const keys = Object.keys(bindings);
  if (
    !keys.every((k) => typeof data?.[k] === 'string' && remappable.test(data[k])) ||
    new Set(keys.map((k) => data[k])).size !== keys.length
  )
    return null;
  return Object.fromEntries(keys.map((k) => [k, data[k]]));
}

export class ArenaInput {
  constructor(arena) {
    this.arena = arena;
    this.canvas = arena.game.renderer.domElement;
    this.keys = new Set();
    this.map = { ...bindings };
    this.buttons = { ...pad };
    this.device = 'keyboard';
    this.reset();
    const on = (target, type, fn, capture = true) =>
      target.addEventListener(type, fn, { capture, signal: arena.abort.signal });
    on(window, 'keydown', (e) => this.key(e));
    on(window, 'keyup', (e) => this.keys.delete(e.code));
    // A control losing focus inside a floating window must not cancel flight.
    on(window, 'blur', () => this.reset(), false);
    on(document, 'focusin', (e) => {
      if (isTextEntry(e.target)) this.keys.clear();
    });
    on(document, 'visibilitychange', () => {
      this.reset();
      if (document.hidden && !arena.net && arena.running) arena.pause(true);
    });
    on(document, 'pointerlockchange', () => {
      // Chrome can deliver the release event after a quick F2 → M. Only a
      // browser-initiated unlock (e.g. Escape) should bring up the menu.
      const expected = this.releasing;
      this.releasing = false;
      if (this.locked) {
        this.capturing = false;
        if (arena.panelOpen || !arena.settings.mouse) this.releasePointer();
        return;
      }
      this.clearMouse();
      if (!expected && !this.capturing && !arena.panelOpen && arena.running && !this.drag) arena.showMenu();
    });
    on(document, 'pointerlockerror', () => this.fallback());
    on(this.canvas, 'contextmenu', (e) => e.preventDefault());
    on(this.canvas, 'mousedown', (e) => {
      if (this.rebind) return this.bind('Mouse' + e.button);
      if (!arena.running || !arena.settings.mouse) return;
      document.activeElement?.blur();
      if (!arena.panelOpen && !this.locked && !this.drag) this.capture();
      this.down('Mouse' + e.button);
      e.preventDefault();
    });
    on(window, 'mouseup', (e) => this.keys.delete('Mouse' + e.button));
    on(this.canvas, 'mousemove', (e) => {
      if ((!this.locked && !e.buttons) || !arena.settings.mouse || !arena.running) return;
      this.device = 'keyboard';
      this.dx += Math.max(-250, Math.min(250, e.movementX));
      this.dy += Math.max(-250, Math.min(250, e.movementY));
    });
    on(this.canvas, 'mouseleave', () => {
      if (!this.locked) this.clearMouse();
    });
  }
  get locked() {
    return document.pointerLockElement === this.canvas;
  }
  capture() {
    if (
      this.locked ||
      this.capturing ||
      this.arena.panelOpen ||
      !this.arena.settings.mouse ||
      !this.arena.settings.pointerLock
    )
      return;
    this.drag = false;
    try {
      if (!this.canvas.requestPointerLock) return this.fallback();
      this.capturing = true;
      this.canvas.requestPointerLock()?.then(
        () => {
          if (this.arena.abort.signal.aborted && !this.arena.game.arena && this.locked) document.exitPointerLock();
        },
        () => this.fallback(),
      );
    } catch {
      this.fallback();
    }
  }
  fallback() {
    this.capturing = false;
    if (this.arena.abort.signal.aborted) return;
    this.drag = true;
    this.arena.hud.message('MOUSE FREE   /   Drag to steer · M to capture');
  }
  clearMouse() {
    this.dx = this.dy = this.mx = this.my = 0;
    for (const i of [0, 1, 2]) this.keys.delete('Mouse' + i);
  }
  releasePointer() {
    if (this.locked) {
      // The lock is observable before its asynchronous change event.
      this.capturing = false;
      this.releasing = true;
      document.exitPointerLock();
    }
    this.clearMouse();
  }
  release() {
    this.releasePointer();
    this.reset();
  }
  reset() {
    this.keys.clear();
    this.dx = this.dy = this.mx = this.my = 0;
    this.pulse = {};
    this.lastTap = {};
    this.padKeys = new Set();
    this.waitNeutral = true;
  }
  bind(code) {
    if (remappable.test(code)) {
      const other = Object.keys(this.map).find((k) => this.map[k] === code);
      if (other) this.map[other] = this.map[this.rebind];
      this.map[this.rebind] = code;
    }
    this.rebind = '';
    this.arena.panel.sync();
  }
  key(e) {
    const a = this.arena,
      code = e.code;
    if (e.isComposing) return;
    const typing = isTextEntry(e.target);
    const stop = () => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    if (this.padBind && code === 'Escape') {
      stop();
      this.padBind = null;
      a.panel.sync();
      return;
    }
    if (this.rebind) {
      stop();
      if (!e.repeat) this.bind(code);
      return;
    }
    if (code === 'Escape' && typing) {
      stop();
      e.target.blur();
      return;
    }
    if (typing && !/^F\d+$/.test(code)) return;
    const cmd = e.metaKey || e.ctrlKey;
    if (cmd && code === 'KeyZ' && !this.keys.has('ControlLeft')) {
      stop();
      if (!e.repeat) a.panel.travel(e.shiftKey);
      return;
    }
    if (e.metaKey) return;
    if (code === 'Escape') {
      stop();
      if (!e.repeat) a.menu ? a.resume() : a.showMenu();
      return;
    }
    const shortcut = {
      Backquote: 'panel',
      F2: e.shiftKey ? 'mini' : 'panel',
      F3: e.shiftKey ? 'normal' : 'pause',
      F4: 'step',
      F6: 'inspect',
      F7: 'hitboxes',
      F8: 'hide',
      KeyM: 'mouse',
      KeyH: e.shiftKey ? 'clean' : null,
      Digit0: e.altKey && e.shiftKey ? 'layout' : null,
    }[code];
    if (shortcut) {
      stop();
      if (!e.repeat) a.panel.action(shortcut);
      return;
    }
    if (
      e.target.closest?.('.crDesktop') &&
      (code.startsWith('Arrow') || (code === 'Space' && e.target.type !== 'range'))
    )
      return;
    if (!a.running || !a.settings.keyboard || !Object.values(this.map).includes(code)) return;
    if (code === 'Tab' && e.altKey) return;
    stop();
    if (!e.repeat) this.down(code);
  }
  down(code) {
    this.device = 'keyboard';
    if (this.keys.has(code)) return;
    this.keys.add(code);
    const action = Object.keys(this.map).find((k) => this.map[k] === code);
    if (this.arena.settings.doubleTap && ['left', 'right'].includes(action)) {
      const now = performance.now();
      if (now - this.lastTap[code] < ROLL_DOUBLE_TAP_MS) {
        this.pulse.dodge = action === 'left' ? -1 : 1;
        delete this.lastTap[code];
      } else this.lastTap[code] = now;
    }
    this.edge(action);
  }
  edge(action) {
    if (action === 'dodgeLeft' || action === 'dodgeRight') this.pulse.dodge = action === 'dodgeLeft' ? -1 : 1;
    if (action === 'cycle' || action === 'lock') this.pulse[action] = true;
    if (action === 'recenter') this.arena.recenter();
    if (action === 'navigate') {
      this.navigation = true;
      this.arena.open();
      this.arena.panel.navigate('focus');
    }
    if (action === 'menu') this.arena.menu ? this.arena.resume() : this.arena.showMenu();
  }
  poll(dt) {
    const a = this.arena,
      v = a.settings;
    const p = v.controller && [...(navigator.getGamepads?.() || [])].find((p) => p?.connected);
    if (!p && this.pad && this.device === 'pad') {
      this.reset();
      this.navigation = false;
      if (!a.net) a.pause(true);
      a.hud.message('CONTROLLER DISCONNECTED');
    }
    this.pad = p;
    const axis = (n) => {
      const x = p?.axes[n] || 0;
      return (Math.sign(x) * Math.max(0, Math.abs(x) - v.deadZone)) / (1 - v.deadZone);
    };
    if (this.padBind && p && !this.waitNeutral) {
      const i = p.buttons.findIndex((b) => b.value > 0.5);
      if (i >= 0) {
        const other = Object.keys(pad).find((k) => this.buttons[k] === i);
        if (other) this.buttons[other] = this.buttons[this.padBind];
        this.buttons[this.padBind] = i;
        this.padBind = null;
        this.reset();
        a.panel.sync();
      }
    }
    const active = Object.keys(pad).filter((k) => p?.buttons[this.buttons[k]]?.value > 0.18);
    // Consume menu buttons until released, even when that press closes the panel.
    if (this.navigation || (!a.running && a.panelOpen)) this.menuButtons = new Set(active);
    else if (this.menuButtons) {
      for (const button of this.menuButtons) if (!active.includes(button)) this.menuButtons.delete(button);
    }
    const moving = axis(0) || axis(1) || axis(2) || axis(3);
    if (!(moving || active.length)) this.waitNeutral = false;
    else if (!this.waitNeutral) {
      this.device = 'pad';
      for (const k of active)
        if (!this.padKeys.has(k)) {
          if (this.navigation || (!a.running && a.panelOpen)) {
            this.navigation = true;
            a.panel.navigate(k);
          } else this.edge(k);
        }
    }
    this.padKeys = new Set(active);
    const read = (k) =>
      Number(
        (!this.navigation && !this.waitNeutral && this.padKeys.has(k) && !this.menuButtons?.has(k)) ||
          ((this.map[k].startsWith('Mouse') ? v.mouse : v.keyboard) && this.keys.has(this.map[k])),
      );
    const stick = (i) => (this.waitNeutral || this.navigation ? 0 : axis(i));
    const filter = v.smoothing ? 1 - Math.exp(-38 * dt) : 1;
    const factor = (v.sensitivity * 0.0013) / Math.max(0.001, dt);
    this.mx += (this.dx * factor - this.mx) * filter;
    this.my += (this.dy * factor - this.my) * filter;
    this.dx = this.dy = 0;
    this.rear = !!read('rear');
    return {
      forward: clamp(read('forward') - read('reverse') - stick(1)),
      strafe: clamp(read('right') - read('left') + stick(0)),
      lift: read('ascend') - read('descend'),
      roll: read('rollRight') - read('rollLeft'),
      pitch: clamp(read('pitchUp') - read('pitchDown') - (this.my + stick(3) * v.padGain) * (v.invertY ? -1 : 1)),
      yaw: clamp(read('yawRight') - read('yawLeft') + this.mx + stick(2) * v.padGain),
      brake: !!read('brake'),
      boost: !!read('boost'),
      fire: !!read('fire'),
      alt: !!read('alt'),
      ...this.pulse,
    };
  }
  rumble(strength) {
    if (!this.arena.settings.vibration || this.device !== 'pad') return;
    this.pad?.vibrationActuator
      ?.playEffect?.('dual-rumble', { duration: 95, strongMagnitude: strength, weakMagnitude: 0.4 })
      ?.catch(() => {});
  }
}
