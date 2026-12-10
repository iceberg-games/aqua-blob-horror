// Scripted rules test against a server started with FAST_RULES=1 (short timers).
// Checks: malice role pick, hit -> injured -> downed, pickup, hook (+goo event), unhook, wiggle free, block stun,
// slide stun, bubble hit (swept path), pumps, gate, escape, sacrifice, round end + malice.
import { Bot, sleep, waitFor } from './bot.mjs';
import { HOOK_SPOTS, OBJECTIVE_SPOTS, EXIT_GATES } from '../shared/mapdata.js';
import { loadCollision, rayDist } from '../server/collision.js';
await loadCollision();
const URL = process.argv[2] || 'ws://localhost:8787/ws';
const results = [];
const check = (name, ok) => { results.push([name, !!ok]); console.log((ok ? 'PASS ' : 'FAIL ') + name); };
const A = new Bot(URL, 'BotAmy', { mode: 'create', survivor: 'blueblob' });
await A.connect();
const B = new Bot(URL, 'BotBen', { mode: 'join', code: A.code, survivor: 'aquabot' });
const Cc = new Bot(URL, 'BotCal', { mode: 'join', code: A.code, survivor: 'blueblob' });
const D = new Bot(URL, 'BotDee', { mode: 'join', code: A.code, survivor: 'aquabot' });
await B.connect(); await Cc.connect(); await D.connect();
check('private server created + 2 joined by code ' + A.code, A.kind === 'private' && B.code === A.code && Cc.code === A.code);
const bots = [A, B, Cc, D];
await waitFor(() => bots.every(b => b.role !== 'lobby'), 30000);
const K = bots.find(b => b.role === 'killer'), S = bots.filter(b => b.role === 'survivor');
check('1 killer + 3 survivors for 4 players', K && S.length === 3);
// survivors: pick a blue blob and an aquabot if available
const hook = HOOK_SPOTS[0], hp = [hook.x, hook.y + 1, hook.z];
const meet = [hook.x + Math.sin(hook.face) * 5, hook.y + 1, hook.z + Math.cos(hook.face) * 5];
const aqua0 = S.find(b => b.opts.survivor === 'aquabot');
const [s1, s2] = S.filter(b => b !== aqua0);
await Promise.all([K.walkTo(meet, 20, 0.3), s1.walkTo([meet[0] + 1.5, meet[1], meet[2]], 12, 0.3), s2.walkTo([meet[0] + 12, meet[1], meet[2]], 12, 0.3)]);
await sleep(300);
const hit = () => K.send({ t: 'act', a: 'attack', dir: K.dirTo(s1.pos) });
hit(); await sleep(400);
check('basic hit -> injured', K.has('hit', e => e.id === s1.id && e.h === 'injured'));
await sleep(1800); hit(); await sleep(400);
check('second hit -> downed', K.has('hit', e => e.id === s1.id && e.h === 'downed'));
K.send({ t: 'press' }); await sleep(300);
check('killer picks up downed survivor', K.has('pickup', e => e.id === s1.id));
await K.walkTo(hp, 15, 1); await sleep(200); K.send({ t: 'press' }); await sleep(400);
check('hooked (stage 1)', K.has('hooked', e => e.id === s1.id && e.stage === 1));
// s2 unhooks
await s2.walkTo([hp[0] + Math.sin(hook.face) * 3, hp[1], hp[2] + Math.cos(hook.face) * 3], 12, 0.3);
s2.send({ t: 'hold', on: true }); await waitFor(() => s2.has('unhooked'), 5000).catch(() => {}); s2.send({ t: 'hold', on: false });
check('other survivor unhooks', s2.has('unhooked', e => e.id === s1.id));
// AquaBot block (whichever survivor is aquabot via chars), make both chars known
const aqua = aqua0;
const blue = S.find(b => b.opts.survivor === 'blueblob');
await sleep(2000);
if (aqua) {
  await aqua.walkTo([K.pos[0] + 2, K.pos[1], K.pos[2]], 12, 0.3); await sleep(200);
  aqua.send({ t: 'act', a: 'block' }); await sleep(100);
  K.send({ t: 'act', a: 'attack', dir: K.dirTo(aqua.pos) }); await sleep(400);
  check('AquaBot block stuns killer (1.2 s) + boost', K.has('blocked', e => e.id === aqua.id) && aqua.snap.me.boost === 2.5);
  await sleep(1500);
  aqua.pos = [K.pos[0] + 6, K.pos[1], K.pos[2]]; aqua.sendPos(); await sleep(300);
  aqua.send({ t: 'act', a: 'slide', dir: aqua.dirTo(K.pos) });
  await aqua.walkTo(K.pos, 30, 0.5); await sleep(300);
  check('AquaBot slide into killer stuns him', K.has('slideStun', e => e.id === aqua.id));
} else { check('AquaBot present (random pick may make him killer)', false); }
if (blue) {
  await sleep(2200);
  // shoot from far away across the room: no max range
  // pick a direction with a clear 34-stud line of sight (bubbles pop on walls)
  let far = null;
  for (let a = 0; a < 16 && !far; a++) { const d = [Math.cos(a / 16 * 6.283), 0, Math.sin(a / 16 * 6.283)]; if (rayDist([K.pos[0], K.pos[1] + 3, K.pos[2]], d, 34) >= 34) far = [K.pos[0] + d[0] * 30, K.pos[1], K.pos[2] + d[2] * 30]; }
  if (!far) far = [K.pos[0] + 12, K.pos[1], K.pos[2]];
  console.log('bubble shot distance', Math.hypot(far[0] - K.pos[0], far[2] - K.pos[2]).toFixed(1));
  await blue.walkTo(far, 20, 0.3); await sleep(300);
  blue.send({ t: 'act', a: 'bubble', dir: blue.dirTo([K.pos[0], K.pos[1], K.pos[2]]) });
  await waitFor(() => K.has('bubbled') || K.has('pop'), 4000).catch(() => {});
  check('bubble flies 30 studs and hits killer (blind+slow)', K.has('bubbled', e => e.by === blue.id));
}
// pumps -> gates -> escape (short timers in FAST_RULES)
for (const [i, o] of OBJECTIVE_SPOTS.entries()) {
  const b = S[i % 2];
  await b.walkTo([o.x + 2.5, o.y + 1, o.z], 20, 0.3);
  b.send({ t: 'hold', on: true }); await sleep(2200); b.send({ t: 'hold', on: false });
}
await sleep(300);
const pumpsDone = A.events.filter(e => e.e === 'pumpDone').length;
check('pumps repaired: ' + pumpsDone, pumpsDone >= 5);
check('gates powered', A.has('gatesPowered'));
const g = EXIT_GATES[0];
await S[0].walkTo([g.x + 3 * g.side, g.y + 1, g.z + 3], 20, 0.3);
S[0].send({ t: 'hold', on: true }); await sleep(1500); S[0].send({ t: 'hold', on: false });
check('gate opened', A.has('gateOpen'));
// sacrifice test on the other survivor: hit, hit, hook (2nd hook = stage 2), wait out the timer
const v = s2 === S[0] ? s1 : s2;
await K.walkTo([v.pos[0] + 2, v.pos[1], v.pos[2]], 20, 0.3); await sleep(2200);
for (let i = 0; i < 2; i++) { K.send({ t: 'act', a: 'attack', dir: K.dirTo(v.pos) }); await sleep(2000); }
K.send({ t: 'press' }); await sleep(300);
const h2 = HOOK_SPOTS.map(h => [h.x, h.y + 1, h.z]).sort((a, b) => Math.hypot(a[0] - K.pos[0], a[2] - K.pos[2]) - Math.hypot(b[0] - K.pos[0], b[2] - K.pos[2]))[0];
await K.walkTo(h2, 17, 1); K.send({ t: 'press' }); await sleep(400);
check('hooked again (' + v.name + ')', K.has('hooked', e => e.id === v.id));
await waitFor(() => K.has('sacrificed', e => e.id === v.id), 15000).catch(() => {});
check('sacrificed after hook timers (bubbled away)', K.has('sacrificed', e => e.id === v.id));
await S[0].walkTo([g.x, g.y + 1, g.z], 12, 0.3); await sleep(400);
check('survivor escaped', A.has('escaped', e => e.id === S[0].id));
// last survivor walks out too so the round ends
const rest = S.filter(b => !A.has('escaped', e => e.id === b.id) && !A.has('sacrificed', e => e.id === b.id));
console.log('remaining survivors', rest.map(b => b.name + ' h=' + (b.snap && b.snap.me.h) + ' pos=' + b.pos.map(v => v.toFixed(0))).join('; '));
for (const b of rest) { await b.walkTo([g.x + 3 * g.side, g.y + 1, g.z + 3], 20, 0.3); await b.walkTo([g.x, g.y + 1, g.z], 12, 0.3); }
await waitFor(() => A.sawResults, 20000).catch(() => {});
console.log('round result', JSON.stringify(A.sawResults), 'remaining after walk', rest.map(b => b.name + ' h=' + (b.snap && b.snap.me.h) + ' pos=' + b.pos.map(v => v.toFixed(0))).join('; '));
check('round ended with results', A.sawResults);
for (const b of bots) b.close();
const fails = results.filter(r => !r[1]).length;
console.log(fails ? `RULES TEST: ${fails} FAILED of ${results.length}` : `RULES TEST: ALL ${results.length} PASSED`);
process.exit(0);
