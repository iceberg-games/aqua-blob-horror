// Scripted test for the new characters' abilities (server started with FAST_RULES=1).
// Suite 1: Alien (Tractor Beam, Warp + marker timeout) vs Shelly (Shell Up, Heal Bubble friend + self) and Puff (Puff Up, Bounce).
// Suite 2: Chomp the Shark (Fin Dive, Sonar).
import { Bot, sleep, waitFor } from './bot.mjs';
import { CONFIG as C } from '../shared/config.js';
import { KILLER_SPAWNS } from '../shared/mapdata.js';
import { loadCollision, rayDist, lineClear } from '../server/collision.js';
await loadCollision();
const URL = process.argv[2] || 'ws://localhost:8796/ws';
const results = [];
const check = (name, ok, info = '') => { results.push([name, !!ok]); console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? '  [' + info + ']' : '')); };
const d2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const F = { STUN: 1, SLOW: 128, SHELL: 4096, HEALING: 8192, PUFF: 16384, WARPMARK: 32768, DIVE: 65536 };
const me = b => (b.snap && b.snap.me) || {};

// an open spot: a killer spawn, plus a direction with at least 30 studs of clear floor at chest height
function openSpot() {
  for (const k of KILLER_SPAWNS) {
    const c = [k.x, k.y + 1, k.z];
    for (let a = 0; a < 16; a++) {
      const dir = [Math.sin(a / 16 * Math.PI * 2), 0, Math.cos(a / 16 * Math.PI * 2)];
      const eye = [c[0], c[1] + 2.5, c[2]];
      if (rayDist(eye, dir, 34) < 34) continue;
      const side = [dir[2], 0, -dir[0]];
      if (rayDist(eye, side, 10) < 10 || rayDist(eye, side.map(v => -v), 10) < 10) continue;
      return { c, dir, side };
    }
  }
  throw new Error('no open spot');
}
const spot = openSpot();
const at = (along, sideOff = 0) => [spot.c[0] + spot.dir[0] * along + spot.side[0] * sideOff, spot.c[1], spot.c[2] + spot.dir[2] * along + spot.side[2] * sideOff];
console.log('open spot', spot.c.map(v => v.toFixed(1)).join(','), 'dir', spot.dir.map(v => v.toFixed(2)).join(','));

async function makeServer(killer, survivors) {
  const bots = [];
  const A = new Bot(URL, 'Tester' + killer + '1', { mode: 'create', killer, survivor: survivors[0] }); await A.connect(); bots.push(A);
  for (let i = 1; i < survivors.length; i++) { const b = new Bot(URL, 'Tester' + killer + (i + 1), { mode: 'join', code: A.code, killer, survivor: survivors[i] }); await b.connect(); bots.push(b); }
  await waitFor(() => bots.every(b => b.role !== 'lobby'), 40000);
  await waitFor(() => bots.every(b => b.snap && b.snap.ph === 'round'), 10000);
  return bots;
}
const place = async (b, p) => { await b.walkTo(p, b.role === 'killer' ? C.KILLER_SPEED * 1.2 : C.SURVIVOR_SPRINT * 1.2, 0.2, 30000); await sleep(150); };

// ================= Suite 1: Alien vs Shelly + Puff =================
{
  // 4 players -> 1 killer + 3 survivors. Survivor picks guarantee at least one Shelly and one Puff among the three.
  const bots = await makeServer('alien', ['shelly', 'puff', 'shelly', 'puff']);
  const K = bots.find(b => b.role === 'killer'), S = bots.filter(b => b.role === 'survivor');
  check('alien server: killer is the Alien', me(K).char === 'alien', me(K).char);
  const sh = S.find(b => me(b).char === 'shelly'), pf = S.find(b => me(b).char === 'puff'), x = S.find(b => b !== sh && b !== pf);
  check('survivor chars: Shelly + Puff present', sh && pf, S.map(b => me(b).char).join(','));
  await Promise.all([place(K, at(0)), place(sh, at(16)), place(pf, at(8, 7)), place(x, at(4, -7))]);
  // --- Tractor Beam ---
  const before = sh.pos.slice(), distBefore = d2(K.pos, sh.pos);
  K.send({ t: 'act', a: 'beam', dir: K.dirTo([sh.pos[0], K.pos[1] + (sh.pos[1] - K.pos[1]) - 1, sh.pos[2]]) });
  await sleep(500);
  const bev = K.events.find(e => e.e === 'beam');
  check('Tractor Beam hits Shelly', bev && bev.hit === sh.id, bev && JSON.stringify({ hit: bev.hit, pull: bev.pull }));
  const pulled = distBefore - d2(K.pos, sh.pos);
  check(`Tractor Beam pulls ~${C.BEAM_PULL} studs closer`, pulled > C.BEAM_PULL - 1 && pulled < C.BEAM_PULL + 0.6, pulled.toFixed(2) + ' studs');
  check(`Tractor Beam slows (x${C.BEAM_SLOW})`, Math.abs((me(sh).slow || 1) - C.BEAM_SLOW) < 0.05, 'slow ' + me(sh).slow);
  check(`Tractor Beam cooldown ${C.BEAM_COOLDOWN}s`, Math.abs((me(K).cds.beam || 0) - C.BEAM_COOLDOWN) < 1, 'cd ' + me(K).cds.beam);
  K.events.length = 0; K.send({ t: 'act', a: 'beam', dir: K.dirTo(sh.pos) }); await sleep(300);
  check('Tractor Beam blocked while on cooldown', !K.has('beam'));
  await sleep(C.BEAM_SLOW_TIME * 1000);
  check('beam slow wears off', (me(sh).slow || 1) === 1, 'slow ' + me(sh).slow);

  // --- Shell Up: hits bounce off, she can't move ---
  await place(sh, at(3));
  sh.send({ t: 'act', a: 'shell' }); await sleep(250);
  check('Shell Up active (flag)', me(sh).f & F.SHELL);
  const shellPos = sh.pos.slice(); sh.pos = [sh.pos[0] + 3, sh.pos[1], sh.pos[2]]; sh.sendPos(true); await sleep(300);
  check("Shell Up: can't move (server puts her back)", d2(sh.pos, shellPos) < 0.6, d2(sh.pos, shellPos).toFixed(2));
  K.send({ t: 'act', a: 'attack', dir: K.dirTo(sh.pos) }); await sleep(300);
  check('Shell Up: killer hit bounces off (still healthy)', K.has('shellBounce', e => e.id === sh.id) && me(sh).h === 0, 'h=' + me(sh).h);
  check('Shell Up: bounced killer is slowed', (me(K).slow || 1) < 1, 'slow ' + me(K).slow);
  await sleep(C.SHELL_TIME * 1000);
  check('Shell Up ends after 2.5 s', !(me(sh).f & F.SHELL));

  // --- Puff Up: killer close by gets knocked back + stunned; Puff is slow ---
  await sleep(Math.max(0, C.HIT_RECOVERY_TIME * 1000 - 1500));
  await Promise.all([place(K, at(12)), place(pf, at(20))]);
  pf.send({ t: 'act', a: 'puffup' }); await sleep(200);
  check('Puff Up active (flag) and Puff is slowed', (me(pf).f & F.PUFF) && Math.abs(me(pf).slow - C.PUFF_SELF_SLOW) < 0.05, 'slow ' + me(pf).slow);
  const kBefore = K.pos.slice();
  await place(pf, at(14)); await sleep(300);
  check('Puff Up: touching killer knocks him back', K.events.some(e => e.e === 'puffKnock' && e.id === pf.id) && d2(K.pos, kBefore) > 2, 'moved ' + d2(K.pos, kBefore).toFixed(1));
  check(`Puff Up: killer stunned (${C.PUFF_STUN}s)`, me(K).f & F.STUN);
  check(`Puff Up cooldown ${C.PUFF_COOLDOWN}s`, Math.abs((me(pf).cds.puffup || 0) - C.PUFF_COOLDOWN) < 1.2, 'cd ' + me(pf).cds.puffup);
  await sleep(C.PUFF_TIME * 1000 + 200);
  check('Puff Up ends', !(me(pf).f & F.PUFF));

  // --- Bounce ---
  pf.events.length = 0; pf.send({ t: 'act', a: 'bounce' }); await sleep(300);
  check('Bounce: accepted (bounceGo sent to Puff)', pf.has('bounceGo'));
  // simulate the high jump the client does: ~5.6 studs up; the server must accept it
  const ground = pf.pos[1]; const vy0 = C.BOUNCE_VEL; let peak = 0; pf.lastTpCount = 0;
  let tps = 0; const onTp = d => { const m = JSON.parse(d); if (m.t === 'tp') tps++; }; pf.ws.on('message', onTp);
  for (let t = 0; t <= 2 * vy0 / C.GRAVITY + 0.01; t += 1 / 15) { const y = ground + vy0 * t - 0.5 * C.GRAVITY * t * t; peak = Math.max(peak, y - ground); pf.pos = [pf.pos[0], Math.max(ground, y), pf.pos[2]]; pf.sendPos(true); await sleep(1000 / 15); }
  pf.ws.off('message', onTp);
  check(`Bounce: ${peak.toFixed(1)}-stud high jump accepted by the server (normal jump ${(C.JUMP_VELOCITY ** 2 / 2 / C.GRAVITY).toFixed(1)})`, tps === 0 && peak > 5, 'corrections ' + tps);
  check(`Bounce cooldown ${C.BOUNCE_COOLDOWN}s`, Math.abs((me(pf).cds.bounce || 0) - (C.BOUNCE_COOLDOWN - 1.4)) < 1.2, 'cd ' + me(pf).cds.bounce);

  // --- Heal Bubble on a hurt friend ---
  await sleep(Math.max(0, C.PUFF_STUN * 1000));
  await Promise.all([place(K, at(0)), place(x, at(3)), place(sh, at(14))]);
  await sleep(C.HIT_RECOVERY_TIME * 1000);
  K.send({ t: 'act', a: 'attack', dir: K.dirTo(x.pos) }); await sleep(400);
  check('killer hurts the friend', me(x).h === 1, 'h=' + me(x).h + ' K' + K.pos.map(v => v.toFixed(1)) + ' x' + x.pos.map(v => v.toFixed(1)) + ' ev ' + K.events.slice(-4).map(e => e.e).join(',') + ' kf ' + me(K).f + ' xf ' + me(x).f);
  await place(K, at(-10));
  sh.send({ t: 'act', a: 'healb', dir: sh.dirTo([x.pos[0], sh.pos[1], x.pos[2]]) });
  const tHeal = Date.now();
  await waitFor(() => sh.has('healHit', e => e.id === x.id) || x.has('healHit'), 4000).catch(() => {});
  check('Heal Bubble flies to the hurt friend', bots.some(b => b.has('healHit', e => e.id === x.id)));
  await waitFor(() => me(x).h === 0, 8000).catch(() => {});
  const healSecs = (Date.now() - tHeal) / 1000;
  check(`friend healed in ~${C.HEALB_FRIEND_TIME}s (normal help is ${C.HEAL_TIME}s)`, me(x).h === 0 && healSecs < C.HEALB_FRIEND_TIME + 1.5, healSecs.toFixed(1) + ' s');

  // --- Heal Bubble on herself (no hurt friend to aim at) ---
  await place(K, at(10)); await sleep(C.HIT_RECOVERY_TIME * 1000);
  K.send({ t: 'act', a: 'attack', dir: K.dirTo(sh.pos) }); await sleep(400);
  check('killer hurts Shelly', me(sh).h === 1, 'h=' + me(sh).h);
  await place(K, at(-12));
  const cdLeft = me(sh).cds.healb || 0; await sleep(cdLeft * 1000 + 300);
  sh.events.length = 0; sh.send({ t: 'act', a: 'healb', dir: [-spot.dir[0], 0, -spot.dir[2]] }); await sleep(300);
  check('Heal Bubble self-heal starts', sh.has('healSelf') && (me(sh).f & F.HEALING));
  const tSelf = Date.now();
  await waitFor(() => me(sh).h === 0, C.HEALB_SELF_TIME * 1000 + 3000).catch(() => {});
  const selfSecs = (Date.now() - tSelf) / 1000;
  check(`Shelly heals herself in ~${C.HEALB_SELF_TIME}s (slower than a friend)`, me(sh).h === 0 && selfSecs > C.HEALB_SELF_TIME - 1.5 && selfSecs < C.HEALB_SELF_TIME + 2, selfSecs.toFixed(1) + ' s');

  // --- Warp: marker, then teleport back ---
  await place(K, at(0)); const mark = K.pos.slice();
  K.events.length = 0; K.send({ t: 'act', a: 'warp' }); await sleep(300);
  check('Warp: marker placed', K.has('warpMark') && (me(K).f & F.WARPMARK) && me(K).wm, me(K).wm && me(K).wm.join(','));
  await place(K, at(25)); await sleep(700);
  K.send({ t: 'act', a: 'warp' }); await sleep(400);
  check('Warp: teleports back to the marker', K.has('warp') && d2(K.pos, mark) < 0.5, 'dist ' + d2(K.pos, mark).toFixed(2));
  check(`Warp cooldown ${C.WARP_COOLDOWN}s`, Math.abs((me(K).cds.warp || 0) - C.WARP_COOLDOWN) < 1, 'cd ' + me(K).cds.warp);
  check('Warp: marker gone after use', !(me(K).f & F.WARPMARK));
  for (const b of bots) b.close();
}

// ================= Suite 2: Chomp the Shark =================
{
  const bots = await makeServer('shark', ['blueblob', 'aquabot', 'blueblob']);
  const K = bots.find(b => b.role === 'killer'), S = bots.filter(b => b.role === 'survivor');
  check('shark server: killer is Chomp', me(K).char === 'shark', me(K).char);
  const [s1, s2] = S;
  await Promise.all([place(K, at(0)), place(s1, at(3)), place(s2, at(12, 6))]);
  // --- Fin Dive ---
  K.events.length = 0; K.send({ t: 'act', a: 'dive' }); await sleep(300);
  check('Fin Dive active (flag)', me(K).f & F.DIVE);
  K.send({ t: 'act', a: 'attack', dir: K.dirTo(s1.pos) }); await sleep(300);
  check("Fin Dive: can't hit while diving", me(s1).h === 0 && !K.has('hit'));
  // faster: move at 1.4x killer speed for 1 s; server should accept without correction
  let tps = 0; const onTp = d => { const m = JSON.parse(d); if (m.t === 'tp') tps++; }; K.ws.on('message', onTp);
  await K.walkTo(at(20), C.KILLER_SPEED * C.DIVE_SPEED_MULT * 0.97, 0.3, 1500);
  K.ws.off('message', onTp);
  check(`Fin Dive: moves ${C.DIVE_SPEED_MULT}x faster (accepted by server)`, tps === 0, 'corrections ' + tps);
  await waitFor(() => K.has('diveUp'), 5000).catch(() => {});
  check(`Fin Dive pops up after ${C.DIVE_TIME}s`, K.has('diveUp') && !(me(K).f & F.DIVE));
  check(`Fin Dive cooldown ${C.DIVE_COOLDOWN}s`, (me(K).cds.dive || 0) > C.DIVE_COOLDOWN - C.DIVE_TIME - 2, 'cd ' + me(K).cds.dive);
  // --- Sonar: survivors behind walls show up in the killer's snapshot ---
  // put s2 far away behind a wall, out of normal interest range for drawing but inside sonar radius
  await place(K, at(0));
  const behind = [spot.c[0] - spot.dir[0] * 30, spot.c[1], spot.c[2] - spot.dir[2] * 30];
  await place(s2, behind);
  const walled = !lineClear([K.pos[0], K.pos[1] + 2.5, K.pos[2]], [s2.pos[0], s2.pos[1] + 2.5, s2.pos[2]]);
  K.send({ t: 'act', a: 'sonar' }); await sleep(400);
  const rv = me(K).rv || [];
  check('Sonar: shows survivors within ' + C.SONAR_RADIUS + ' studs' + (walled ? ' (incl. one behind a wall)' : ''), rv.some(r => r[0] === s2.id) && rv.some(r => r[0] === s1.id), 'rv ' + rv.map(r => r[0] + ':' + r[4]).join(' '));
  check('Sonar ping event sent (ring)', K.has('sonar'));
  await sleep(C.SONAR_TIME * 1000);
  check(`Sonar lasts ${C.SONAR_TIME}s`, !(me(K).rv));
  check(`Sonar cooldown ${C.SONAR_COOLDOWN}s`, Math.abs((me(K).cds.sonar || 0) - (C.SONAR_COOLDOWN - C.SONAR_TIME - 0.4)) < 1.2, 'cd ' + me(K).cds.sonar);
  for (const b of bots) b.close();
}

// ================= Suite 3: Alien warp marker timeout =================
{
  const bots = await makeServer('alien', ['puff', 'shelly']);
  const K = bots.find(b => b.role === 'killer');
  await place(K, at(0));
  K.send({ t: 'act', a: 'warp' }); await sleep(300);
  check('Warp marker placed (timeout test)', me(K).f & F.WARPMARK);
  await waitFor(() => K.has('warpGone'), (C.WARP_MARK_TIME + 3) * 1000).catch(() => {}); await sleep(300);
  check(`Warp marker fades after ${C.WARP_MARK_TIME}s unused -> ${C.WARP_EXPIRED_COOLDOWN}s cooldown`, K.has('warpGone') && Math.abs((me(K).cds.warp || 0) - C.WARP_EXPIRED_COOLDOWN) < 1, 'cd ' + me(K).cds.warp);
  for (const b of bots) b.close();
}
const failed = results.filter(r => !r[1]);
console.log(`\nABILITIES TEST: ${failed.length ? failed.length + ' FAILED' : 'ALL PASSED'} (${results.length - failed.length}/${results.length})`);
process.exit(failed.length ? 1 : 0);
