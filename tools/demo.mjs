// Records demo.mp4 from REAL game clients in lockstep (server MANUAL_CLOCK=1, clients ?capture=1).
// Start server first:
//  MANUAL_CLOCK=1 FAST=1 FAST_INTERMISSION=4 FORCE_KILLER=RedBoss DEMO_KILLER_SPAWN=14,1,-14 DEMO_SURVIVOR_SPAWN=28,1,4 \
//  STATIC_DIR=dist-local PORT=8795 node server/index.js
import { chromium } from 'playwright';
import fs from 'fs'; import { execSync } from 'child_process';
const BASE = 'http://localhost:8795/', FPS = 24, W = 960, H = 540, DT = 1000 / FPS;
const dir = '/tmp/demo_frames'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
async function client(name, surv) {
  const p = await browser.newPage({ viewport: { width: W, height: H } });
  await p.addInitScript(([n, s]) => { localStorage.setItem('abh_name', n); localStorage.setItem('abh_surv', s); }, [name, surv]);
  p.on('pageerror', e => console.log(`[${name}]`, e.message));
  await p.goto(BASE + '?capture=1'); await p.waitForSelector('#menu.show', { timeout: 180000 });
  return p;
}
const A = await client('Bubbles', 'blueblob'), B = await client('RedBoss', 'blueblob'), Cc = await client('Finn', 'aquabot');
const pages = [A, B, Cc];
let frame = 0; const caps = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function step(rec, perFrame) {
  await fetch(BASE + '__advance?ms=' + DT); await sleep(25);
  if (perFrame) await perFrame();
  await Promise.all(pages.map(p => p.evaluate(([ms, r]) => window.__advance(ms, r), [DT, p === rec])));
  await rec.screenshot({ path: `${dir}/f_${String(frame++).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 88 });
  if (frame % 48 === 0) console.log('frame', frame);
}
async function run(rec, secs, caption, perFrame, until) {
  const start = frame;
  for (let i = 0; i < secs * FPS; i++) { await step(rec, perFrame); if (until && i > 5 && await until()) break; }
  if (caption) caps.push([start / FPS, frame / FPS, caption]);
}
const G = (p, fn, arg) => p.evaluate(fn, arg);
const st = p => G(p, () => { const g = window.__game; const ks = [...g.remotes.entries()].map(([id, r]) => ({ id, x: r.c.root.position.x, z: r.c.root.position.z, h: r.h, role: (g.roster.get(id) || {}).role })); return { phase: g.phase, role: g.role, h: g.me && g.me.h, f: g.me && g.me.f, x: g.lp.pos.x, z: g.lp.pos.z, others: ks, id: [...g.roster.values()].find(r => r.name === localStorage.getItem('abh_name'))?.id }; });
const face = (p, x, z) => G(p, ([x, z]) => { const g = window.__game; g.input.yaw = Math.atan2(-(x - g.lp.pos.x), -(z - g.lp.pos.z)); g.input.pitch = -0.12; }, [x, z]);
const key = (p, k, on) => G(p, ([k, on]) => { const g = window.__game; on ? g.input.keys.add(k) : g.input.keys.delete(k); }, [k, on]);
const emit = (p, n, d) => G(p, ([n, d]) => window.__game.input.emit(n, d), [n, d]);
const ab = (p, k) => G(p, k => window.__game.useAbility(k), k);
const findRole = (s, role) => s.others.find(o => o.role === role);

// 1. menu
await run(A, 1.8, 'Glossy main menu');
await A.click('#btnKillerSel'); await run(A, 1.6, 'Killer Select: Red Blob');
await A.click('#select [data-back]'); await A.click('#btnSurvSel'); await run(A, 1.6, 'Survivor Select: Blue Blob or AquaBot');
await A.click('#select [data-back]'); await run(A, 0.4);
// 2. everyone presses PLAY (real players join the public server)
for (const p of pages) await p.click('#btnPlay');
for (const p of pages) await p.waitForFunction(() => window.__game.net && window.__game.phase !== 'menu', null, { timeout: 30000 });
await run(A, 9, 'Lobby: real players, round countdown', () => G(A, () => { window.__game.input.yaw += 0.012; }), async () => (await st(A)).phase === 'round');
await run(A, 1.6, 'Round start: killer picked by Malice');
// 3. bubble gun
let sA = await st(A), sB = await st(B);
let fired = false, t0 = frame;
await run(A, 2.4, 'Blue Blob: bubble gun (no max range)', async () => {
  sA = await st(A); sB = await st(B);
  await face(B, sA.x, sA.z); await key(B, 'KeyW', true);
  const k = findRole(sA, 'killer'); if (k) await face(A, k.x, k.z);
  if (frame - t0 === 6) await emit(A, 'ability1', true);
  if (frame - t0 === 10) await emit(A, 'ability1', false);
});
await run(B, 1.5, 'Bubble on the killer\'s face: slowed + can\'t see', async () => { const s = await st(B); const c = s.others.find(o => o.role === 'survivor' && o.id !== sA.id); });
// 4. AquaBot block
let blocked = false;
await run(Cc, 3, 'AquaBot: BLOCK stuns the killer + 2.5x speed', async () => {
  const sc = await st(Cc), sb = await st(B); const k = findRole(sc, 'killer');
  await face(B, sc.x, sc.z); await key(B, 'KeyW', true);
  if (k) { await face(Cc, k.x, k.z); const d = Math.hypot(k.x - sc.x, k.z - sc.z); if (d < 6 && !blocked) { blocked = true; await G(Cc, () => window.__game.input.emit('ability2', true)); await ab(B, 'attack'); } }
});
await key(B, 'KeyW', false);
await run(Cc, 0.8, null);
// 5. killer chases Bubbles: lunge + hits -> blue goo -> down
let lunged = false;
await run(B, 7, 'Red Blob: lunge + hits (blue jelly goo!)', async () => {
  const sb = await st(B); const t = sb.others.find(o => o.id === sA.id) || sb.others.find(o => o.role === 'survivor');
  if (!t) return; await face(B, t.x, t.z); await key(B, 'KeyW', true);
  const d = Math.hypot(t.x - sb.x, t.z - sb.z);
  if (d < 22 && d > 9 && !lunged) { lunged = await ab(B, 'lunge'); }
  if (d < 6) await ab(B, 'attack');
}, async () => (await st(A)).h === 2);
await key(B, 'KeyW', false);
await run(A, 1, 'Down!');
// 6. pick up + carry to the bubble hook
const HOOK = [18, -25];
let picked = false, hooked = false;
await run(A, 9, 'Carried to a glossy bubble hook', async () => {
  const sb = await st(B), sa = await st(A);
  if (!picked) { await face(B, sa.x, sa.z); const d = Math.hypot(sa.x - sb.x, sa.z - sb.z); await key(B, 'KeyW', d > 3); if (d < 4) { await emit(B, 'interact', true); await emit(B, 'interact', false); } if (sa.h === 3) picked = true; }
  else { await face(B, HOOK[0], HOOK[1]); const d = Math.hypot(HOOK[0] - sb.x, HOOK[1] - sb.z); await key(B, 'KeyW', d > 3); if (d < 4.5 && !hooked) { await emit(B, 'interact', true); await emit(B, 'interact', false); } }
}, async () => (await st(A)).h === 4);
await key(B, 'KeyW', false);
await run(A, 2.5, 'Hooked! (stage 1)', async () => { await G(A, () => { window.__game.input.yaw += 0.02; }); await face(B, 0, 20); await key(B, 'KeyW', true); });
await key(B, 'KeyW', false);
// 7. Finn unhooks
const FRONT = [18, -21.5];
await run(Cc, 8, 'Friends can unhook you', async () => {
  const sc = await st(Cc); const d = Math.hypot(FRONT[0] - sc.x, FRONT[1] - sc.z);
  if (d > 1.5) { await face(Cc, FRONT[0], FRONT[1]); await key(Cc, 'KeyW', true); }
  else { await key(Cc, 'KeyW', false); await face(Cc, HOOK[0], HOOK[1]); await emit(Cc, 'interact', true); }
}, async () => (await st(A)).h === 1);
await emit(Cc, 'interact', false); await key(Cc, 'KeyW', false);
await run(Cc, 1.2, null);
// 8. AquaBot slide into the killer
let slid = false;
await run(Cc, 3, 'AquaBot: SLIDE into the killer = stun', async () => {
  const sc = await st(Cc), sb = await st(B); const k = findRole(sc, 'killer'); if (!k) return;
  await face(Cc, k.x, k.z); await face(B, sc.x, sc.z); await key(B, 'KeyW', true);
  if (Math.hypot(k.x - sc.x, k.z - sc.z) < 14 && !slid) slid = await ab(Cc, 'slide');
});
await key(B, 'KeyW', false);
await run(Cc, 1, null);
await browser.close();
// captions + encode
const esc = s => s.replace(/:/g, '\\:').replace(/'/g, '\u2019');
const vf = caps.map(([a, b, c]) => `drawtext=text='${esc(c)}':x=(w-tw)/2:y=h-58:fontsize=30:fontcolor=white:borderw=3:bordercolor=0x0b6fc2:enable='between(t,${a.toFixed(2)},${b.toFixed(2)})'`).join(',');
execSync(`ffmpeg -y -loglevel error -framerate ${FPS} -i ${dir}/f_%05d.jpg -vf "${vf || 'null'}" -c:v libx264 -pix_fmt yuv420p -crf 21 -movflags +faststart demo.mp4`);
console.log('wrote demo.mp4', frame, 'frames', (frame / FPS).toFixed(1), 's', JSON.stringify(caps));
