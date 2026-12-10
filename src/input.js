// Controls for computer (WASD + mouse look with pointer lock) and phones/tablets (joystick + drag-look + big buttons).
export const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches;
export class Input {
  constructor(canvas, ui) {
    this.canvas = canvas; this.keys = new Set(); this.yaw = 0; this.pitch = -0.15;
    this.move = { x: 0, y: 0 }; this.sprint = false; this.jump = false; this.aiming = false;
    this.handlers = {}; this.enabled = false; this.sens = 0.0024;
    this.touchSprint = false;
    addEventListener('keydown', e => {
      if (!this.enabled || e.repeat) { if (this.enabled && e.code === 'Space') e.preventDefault(); return; }
      this.keys.add(e.code);
      const map = { KeyE: 'interact', KeyQ: 'ability1', KeyF: 'ability2', Space: 'jump' };
      if (map[e.code]) { e.preventDefault(); this.emit(map[e.code], true); }
    });
    addEventListener('keyup', e => {
      this.keys.delete(e.code);
      if (e.code === 'KeyE') this.emit('interact', false);
      if (e.code === 'KeyQ') this.emit('ability1', false);
    });
    addEventListener('blur', () => { this.keys.clear(); this.emit('interact', false); });
    canvas.addEventListener('mousedown', e => {
      if (!this.enabled || isTouch) return;
      if (document.pointerLockElement !== canvas) { canvas.requestPointerLock && canvas.requestPointerLock(); return; }
      if (e.button === 0) this.emit('attack', true);
      if (e.button === 2) this.emit('ability1', true);
    });
    canvas.addEventListener('mouseup', e => { if (e.button === 2) this.emit('ability1', false); });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousemove', e => {
      if (!this.enabled || document.pointerLockElement !== canvas) return;
      this.yaw -= e.movementX * this.sens; this.pitch -= e.movementY * this.sens; this.clampPitch();
    });
    if (isTouch) this.setupTouch(ui);
  }
  clampPitch() { this.pitch = Math.max(-1.35, Math.min(1.1, this.pitch)); }
  on(name, fn) { this.handlers[name] = fn; }
  emit(name, down) { const h = this.handlers[name]; if (h) h(down); }
  update() {
    if (!isTouch) {
      const k = this.keys;
      this.move.x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
      this.move.y = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      this.sprint = k.has('ShiftLeft') || k.has('ShiftRight');
    } else this.sprint = this.touchSprint;
    if (!this.enabled) { this.move.x = this.move.y = 0; }
  }
  setupTouch(ui) {
    const joy = ui.joy, knob = ui.knob; let joyId = null, lookId = null, jx = 0, jy = 0, lx = 0, ly = 0;
    const area = ui.touchArea;
    area.addEventListener('touchstart', e => {
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        if (t.clientX < innerWidth * 0.42 && joyId === null) {
          joyId = t.identifier; jx = t.clientX; jy = t.clientY;
          joy.style.left = (jx - 60) + 'px'; joy.style.top = (jy - 60) + 'px'; joy.classList.add('on'); knob.style.transform = 'translate(0px,0px)';
        } else if (lookId === null) { lookId = t.identifier; lx = t.clientX; ly = t.clientY; }
      }
      e.preventDefault();
    }, { passive: false });
    area.addEventListener('touchmove', e => {
      for (const t of e.changedTouches) {
        if (t.identifier === joyId) {
          let dx = t.clientX - jx, dy = t.clientY - jy; const d = Math.hypot(dx, dy), m = 55;
          if (d > m) { dx *= m / d; dy *= m / d; }
          knob.style.transform = `translate(${dx}px,${dy}px)`;
          this.move.x = dx / m; this.move.y = -dy / m;
          if (d > m * 1.25 && ui.autoSprint) this.touchSprint = true;
        } else if (t.identifier === lookId) {
          this.yaw -= (t.clientX - lx) * 0.0055; this.pitch -= (t.clientY - ly) * 0.0045; this.clampPitch(); lx = t.clientX; ly = t.clientY;
        }
      }
      e.preventDefault();
    }, { passive: false });
    const end = e => {
      for (const t of e.changedTouches) {
        if (t.identifier === joyId) { joyId = null; this.move.x = this.move.y = 0; joy.classList.remove('on'); }
        if (t.identifier === lookId) lookId = null;
      }
    };
    area.addEventListener('touchend', end); area.addEventListener('touchcancel', end);
    // big glossy buttons
    const bind = (el, name, hold) => {
      if (!el) return;
      el.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); el.classList.add('down'); if (name === 'sprint') { this.touchSprint = !this.touchSprint; el.classList.toggle('active', this.touchSprint); } else this.emit(name, true); }, { passive: false });
      el.addEventListener('touchend', e => { e.preventDefault(); el.classList.remove('down'); if (hold) this.emit(name, false); }, { passive: false });
    };
    bind(ui.btnAttack, 'attack'); bind(ui.btnA1, 'ability1', true); bind(ui.btnA2, 'ability2'); bind(ui.btnInteract, 'interact', true); bind(ui.btnSprint, 'sprint'); bind(ui.btnJump, 'jump');
  }
}
