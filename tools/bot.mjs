// Headless test client (for automated tests and load tests ONLY; real games are players only).
import WebSocket from 'ws';
export class Bot {
  constructor(url, name, opts = {}) { this.url = url; this.name = name; this.opts = opts; this.pos = [0, 0, 0]; this.events = []; this.snap = null; this.role = 'lobby'; this.bytes = 0; this.msgs = 0; this.ry = 0; }
  connect() {
    return new Promise((res, rej) => {
      const ws = this.ws = new WebSocket(this.url);
      ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', name: this.name, mode: this.opts.mode || 'public', code: this.opts.code, killer: this.opts.killer || 'redblob', survivor: this.opts.survivor || 'blueblob' })));
      ws.on('message', d => {
        this.bytes += d.length; this.msgs++;
        const m = JSON.parse(d);
        if (m.t === 'welcome') { this.id = m.id; this.code = m.code; this.kind = m.kind; res(this); }
        else if (m.t === 'err') rej(new Error(m.msg));
        else if (m.t === 'tp') this.pos = m.p.slice();
        else if (m.t === 's') { this.snap = m; if (m.me.pos) this.pos = m.me.pos.slice(); }
        else if (m.t === 'role') this.role = m.role;
        else if (m.t === 'phase') { this.phase = m.ph; if (m.ph === 'results') this.sawResults = m.result; if (m.ph !== 'round') this.role = 'lobby'; this.lastResult = m.result; }
        else if (m.t === 'ev') this.events.push(m);
      });
      ws.on('error', rej);
    });
  }
  send(m) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  sendPos(moving = true) { this.send({ t: 'in', p: this.pos, ry: this.ry, mv: moving, sp: false }); }
  // walk straight toward target at speed (studs/s), sending inputs at 15 Hz
  async walkTo(target, speed = 12, stopDist = 0.5, maxMs = 40000) {
    const t0 = Date.now();
    while (Date.now() - t0 < maxMs) {
      const dx = target[0] - this.pos[0], dz = target[2] - this.pos[2], d = Math.hypot(dx, dz);
      if (d <= stopDist) break;
      const step = Math.min(d - stopDist * 0.9, speed / 15);
      const dy = target[1] - this.pos[1];
      this.pos = [this.pos[0] + dx / d * step, this.pos[1] + Math.sign(dy) * Math.min(Math.abs(dy), 1.4), this.pos[2] + dz / d * step];
      this.ry = Math.atan2(dx, dz);
      this.sendPos(true);
      await sleep(1000 / 15);
    }
    this.sendPos(false);
  }
  dirTo(p) { const d = [p[0] - this.pos[0], (p[1] || 0) - this.pos[1], p[2] - this.pos[2]]; const l = Math.hypot(...d) || 1; return d.map(v => v / l); }
  has(e, pred = () => true) { return this.events.some(x => x.e === e && pred(x)); }
  close() { this.ws.close(); }
}
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function waitFor(fn, ms = 30000, step = 100) { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await sleep(step); } throw new Error('timeout waiting'); }
