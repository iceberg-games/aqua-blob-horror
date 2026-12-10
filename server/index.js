// Aqua Blob Horror game server: one public server, automatic overflow servers, private servers by code.
// Run: node server/index.js   (PORT env, default 8787). Serves the built game from ../dist-local or ../dist
// if present, and the WebSocket on the same port at /ws, so it can go on one free Node host later.
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';
import { CONFIG as C } from '../shared/config.js';
import { cleanName, randomName } from '../shared/names.js';
import { Instance } from './game.js';
import { loadCollision } from './collision.js';
import { manual, nowMs, advanceMs } from './clock.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// testing only: FAST=1 shortens the waits
if (process.env.FAST) Object.assign(C, { INTERMISSION: +process.env.FAST_INTERMISSION || 6, RESULTS_TIME: 4 });
if (process.env.FAST_RULES) Object.assign(C, { PUMP_TIME: 1.5, GATE_OPEN_TIME: 1, HOOK_STAGE_TIME: 4, INTERMISSION: 3, ROUND_TIME: 900 });
const PORT = +process.env.PORT || 8787;
const STATIC = [process.env.STATIC_DIR, path.join(here, '../dist-local'), path.join(here, '../dist')].find(d => d && fs.existsSync(path.join(d, 'index.html')));
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const instances = new Map();
let nextId = 1;

function newCode(len = 5) { let c; do { c = Array.from({ length: len }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join(''); } while (instances.has(c)); return c; }
function getInstance(code, kind) { let i = instances.get(code); if (!i) { i = new Instance(code, kind); instances.set(code, i); console.log('[server] new', kind, 'instance', code); } return i; }
getInstance('PUBLIC', 'public');
function publicWithRoom() {
  for (const i of instances.values()) if ((i.kind === 'public' || i.kind === 'overflow') && i.count < C.MAX_PLAYERS) return i;
  return getInstance('OVF' + newCode(3), 'overflow');  // public is full: overflow server
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ktx2': 'image/ktx2', '.json': 'application/json', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.wasm': 'application/wasm' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  if (manual && url === '/__advance') { // demo recording only (MANUAL_CLOCK=1)
    const ms = +(new URL(req.url, 'http://x').searchParams.get('ms')) || 33;
    stepManual(ms); res.writeHead(200); return res.end('ok');
  }
  if (url === '/health') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: true, instances: [...instances.values()].map(i => ({ code: i.kind === 'private' ? 'private' : i.code, kind: i.kind, players: i.count, phase: i.phase })) })); }
  if (!STATIC) { res.writeHead(200); return res.end('Aqua Blob Horror server running. (No built client found; run npm run build:local.)'); }
  let f = path.normalize(path.join(STATIC, url === '/' ? 'index.html' : url));
  if (!f.startsWith(STATIC)) { res.writeHead(403); return res.end(); }
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(STATIC, 'index.html');
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': f.includes('/assets/') ? 'public, max-age=3600' : 'no-cache' });
  fs.createReadStream(f).pipe(res);
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2048, perMessageDeflate: false });
wss.on('connection', (ws) => {
  const p = { id: nextId++, ws, name: null, inst: null, msgCount: 0, msgWindow: Date.now() };
  if (nextId > 1e6) nextId = 1;
  ws.on('message', (data) => {
    const t = Date.now();
    if (t - p.msgWindow > 1000) { p.msgWindow = t; p.msgCount = 0; }
    if (++p.msgCount > 80) return; // flood protection
    let m; try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    if (!p.inst) {
      if (m.t !== 'hello') return;
      p.name = cleanName(m.name, C.NAME_MAX) || randomName();
      p.killerChar = m.killer; p.survivorChar = m.survivor;
      let inst;
      if (m.mode === 'create') inst = getInstance(newCode(), 'private');
      else if (m.mode === 'join') {
        const code = String(m.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
        inst = instances.get(code);
        if (!inst) return ws.send(JSON.stringify({ t: 'err', msg: 'No server with code ' + code }));
        if (inst.count >= C.MAX_PLAYERS) return ws.send(JSON.stringify({ t: 'err', msg: 'That server is full (' + C.MAX_PLAYERS + ' players).' }));
      } else inst = publicWithRoom();
      inst.add(p);
      return;
    }
    p.inst.onMsg(p, m);
  });
  ws.on('close', () => { if (p.inst) p.inst.remove(p); });
  ws.on('error', () => {});
});

// main loops
let last = nowMs(), tickMs = 0, ticks = 0;
function doTick() {
  const t = nowMs(), dt = Math.min(0.1, (t - last) / 1000); last = t;
  const t0 = performance.now();
  for (const i of instances.values()) i.tick(dt);
  tickMs += performance.now() - t0; ticks++;
}
const doSnap = () => { for (const i of instances.values()) i.sendSnapshots(); };
const doRoster = () => {
  for (const i of instances.values()) i.sendRoster();
  // remove empty overflow/private servers after 60 s
  for (const [code, i] of instances) if (i.kind !== 'public' && i.count === 0 && nowMs() / 1000 - i.emptySince > 60) instances.delete(code);
};
let acc = { tick: 0, snap: 0, roster: 0 };
function stepManual(ms) {
  const T = 1000 / C.TICK_HZ;
  for (let left = ms; left > 0; left -= T) {
    const d = Math.min(T, left); advanceMs(d); acc.tick += d; acc.snap += d; acc.roster += d;
    if (acc.tick >= T - 0.01) { acc.tick = 0; doTick(); }
    if (acc.snap >= 1000 / C.SNAPSHOT_HZ - 0.01) { acc.snap = 0; doSnap(); }
    if (acc.roster >= 1000 / C.ROSTER_HZ) { acc.roster = 0; doRoster(); }
  }
}
if (!manual) {
  setInterval(doTick, 1000 / C.TICK_HZ);
  setInterval(doSnap, 1000 / C.SNAPSHOT_HZ);
  setInterval(doRoster, 1000 / C.ROSTER_HZ);
}
setInterval(() => {
  const total = [...instances.values()].reduce((a, i) => a + i.count, 0);
  if (total) console.log(`[server] players ${total} in ${instances.size} instances, avg tick ${(tickMs / Math.max(1, ticks)).toFixed(2)} ms`);
  tickMs = 0; ticks = 0;
}, 10000);

await loadCollision();
server.listen(PORT, () => console.log(`[server] Aqua Blob Horror on http://localhost:${PORT} (ws at /ws) static=${STATIC || 'none'}`));
