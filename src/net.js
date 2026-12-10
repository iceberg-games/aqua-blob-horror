import { clock } from './clock.js';
// WebSocket client: talks to the authoritative game server, buffers snapshots for interpolation.
// Server address: ?server=wss://host/ws, else SERVER_URL below, else same host /ws (works with the
// Vite dev proxy and when the Node server also serves the built game).
export const SERVER_URL = ''; // e.g. 'wss://aqua-blob-horror.example.com/ws' once a host is approved
export function serverUrl() {
  const q = new URLSearchParams(location.search).get('server');
  if (q) return q;
  if (SERVER_URL) return SERVER_URL;
  return (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
}
export class Net {
  constructor() { this.ws = null; this.handlers = {}; this.snaps = []; this.offset = null; this.ping = 0; this.open = false; }
  on(t, fn) { this.handlers[t] = fn; }
  connect(hello) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(serverUrl()); this.ws = ws;
      const to = setTimeout(() => { reject(new Error('Could not reach the game server')); try { ws.close(); } catch {} }, 8000);
      ws.onopen = () => { this.open = true; ws.send(JSON.stringify({ t: 'hello', ...hello })); };
      ws.onmessage = ev => {
        let m; try { m = JSON.parse(ev.data); } catch { return; }
        if (m.t === 'welcome') { clearTimeout(to); resolve(m); }
        if (m.t === 'err') { clearTimeout(to); reject(new Error(m.msg)); }
        if (m.t === 's') this.onSnap(m);
        if (m.t === 'pong') this.ping = clock.now() - m.c;
        const h = this.handlers[m.t]; if (h) h(m);
      };
      ws.onclose = () => { this.open = false; clearTimeout(to); const h = this.handlers.close; if (h) h(); reject(new Error('Disconnected')); };
      ws.onerror = () => {};
    });
  }
  send(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }
  close() { try { this.ws && this.ws.close(); } catch {} }
  onSnap(m) {
    const now = clock.now();
    const off = m.tm - now;
    // keep the most recent "fastest" offset estimate, drifting slowly
    this.offset = this.offset === null ? off : Math.max(off, this.offset - 2);
    this.snaps.push(m); if (this.snaps.length > 30) this.snaps.shift();
  }
  serverNow() { return clock.now() + (this.offset || 0); }
  // interpolated remote players at renderTime = server time - delay
  sample(delay = 130) {
    const rt = this.serverNow() - delay, S = this.snaps;
    if (!S.length) return { players: new Map(), latest: null };
    let a = S[0], b = S[S.length - 1];
    for (let i = S.length - 1; i > 0; i--) if (S[i - 1].tm <= rt) { a = S[i - 1]; b = S[i]; break; }
    const k = b.tm === a.tm ? 1 : Math.max(0, Math.min(1.2, (rt - a.tm) / (b.tm - a.tm)));
    const am = new Map(a.pl.map(r => [r[0], r])), out = new Map();
    for (const rb of b.pl) {
      const ra = am.get(rb[0]) || rb;
      let dy = rb[4] - ra[4]; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      out.set(rb[0], { id: rb[0], x: ra[1] + (rb[1] - ra[1]) * k, y: ra[2] + (rb[2] - ra[2]) * k, z: ra[3] + (rb[3] - ra[3]) * k, ry: ra[4] + dy * k, f: rb[5], h: rb[6], char: rb[7], cb: rb[8] });
    }
    return { players: out, latest: S[S.length - 1] };
  }
}
