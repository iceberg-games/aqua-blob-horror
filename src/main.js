// Aqua Blob Horror client: menu, joining servers, the game loop, HUD.
import * as THREE from 'three';
import { GAME_TITLE, CONFIG as C, KILLERS, SURVIVORS } from '../shared/config.js';
import { cleanName, randomName } from '../shared/names.js';
import { LOBBY, HOOK_SPOTS, OBJECTIVE_SPOTS, EXIT_GATES } from '../shared/mapdata.js';
import { makeRenderer } from './render.js';
import { World } from './world.js';
import { loadCharacters, Character, makeBubble } from './characters.js';
import { Effects } from './effects.js';
import { Input, isTouch } from './input.js';
import { LocalPlayer, updateCamera } from './player.js';
import { Net } from './net.js';
import { unlockAudio, sfx, heartbeat, chaseMusic } from './audio.js';
import { clock } from './clock.js';
import { iconImg } from './icons.js';

const $ = id => document.getElementById(id);
const H = { healthy: 0, injured: 1, downed: 2, carried: 3, hooked: 4, dead: 5, escaped: 6, lobby: 7 };
const HNAME = ['Healthy', 'Hurt', 'Down', 'Carried', 'Hooked', 'Bubbled away', 'Escaped', 'Lobby'];
const F = { STUN: 1, BLIND: 2, BLOCK: 4, SLIDE: 8, LUNGE: 16, CARRYING: 32, BOOST: 64, SLOW: 128, WORK: 256, MOVING: 512, SPRINT: 1024, AIM: 2048, SHELL: 4096, HEALING: 8192, PUFF: 16384, WARPMARK: 32768, DIVE: 65536 };
const CHAR_COLORS = { redblob: 'radial-gradient(circle at 35% 30%, #ffd0d4, #ff2a3a 60%, #a00018)', blueblob: 'radial-gradient(circle at 35% 30%, #d6f2ff, #2aa8ff 60%, #0a5ab8)', aquabot: 'radial-gradient(circle at 35% 30%, #ffffff, #8fe6ff 50%, #2a9a6a)', alien: 'radial-gradient(circle at 35% 30%, #e9ffd0, #7ee03a 55%, #2a7a10)', shark: 'radial-gradient(circle at 35% 30%, #f2fbff, #8fb4d8 55%, #3a5a7a)', shelly: 'radial-gradient(circle at 35% 30%, #e6fff8, #3fe0c8 55%, #0a8a8a)', puff: 'radial-gradient(circle at 35% 30%, #fffbe0, #ffd23c 50%, #2ac8e0)' };
document.title = GAME_TITLE;
document.querySelectorAll('.game-title').forEach(e => e.textContent = GAME_TITLE);
if (isTouch) document.body.classList.add('touch');

// floating menu bubbles
for (let i = 0; i < 22; i++) { const b = document.createElement('i'); const s = 14 + Math.random() * 60; Object.assign(b.style, { width: s + 'px', height: s + 'px', left: Math.random() * 100 + '%', animationDuration: (8 + Math.random() * 12) + 's', animationDelay: (-Math.random() * 20) + 's' }); b.style.setProperty('--dx', (Math.random() * 80 - 40) + 'px'); $('bubbles').appendChild(b); }

// ---------- 3D setup ----------
const canvas = $('game');
const { renderer, scene, camera } = makeRenderer(canvas, { mobile: isTouch });
window.__camera = camera;
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
const world = new World(scene);
const fx = new Effects(scene);
const input = new Input(canvas, { joy: $('joy'), knob: $('knob'), touchArea: $('touchArea'), btnAttack: $('tAttack'), btnA1: $('tA1'), btnA2: $('tA2'), btnInteract: $('tInteract'), btnSprint: $('tSprint'), btnJump: $('tJump') });
let net = null, me = null, myId = 0, roster = new Map(), role = 'lobby', myChar = 'blueblob', phase = 'menu', latest = null;
const remotes = new Map(); // id -> {c: Character, char}
const showcase = [];
let charsReady = false;
let localChar = null, lp = null, shake = 0, lastIn = 0, hitFlash = 0;
const store = { get k() { return localStorage.getItem('abh_killer') || KILLERS[0].id; }, get s() { return localStorage.getItem('abh_surv') || SURVIVORS[0].id; } };

// ---------- loading ----------
(async () => {
  let a = 0, b = 0; const upd = () => $('loadfill').style.width = Math.round((a * 0.7 + b * 0.3) * 100) + '%';
  try {
    await Promise.all([world.load(p => { a = p; upd(); }), loadCharacters(p => { b = p; upd(); })]);
  } catch (e) { $('loading').querySelector('.hint').textContent = 'Could not load the game: ' + e.message; return; }
  lp = new LocalPlayer(world);
  setupShowcase(); showScreen('menu'); if (!clock.manual) requestAnimationFrame(loop); else frame(0.016);
})();

// ---------- menu ----------
function showScreen(id) { document.querySelectorAll('.screen').forEach(s => s.classList.toggle('show', s.id === id)); }
const nameIn = $('name'); nameIn.value = localStorage.getItem('abh_name') || randomName();
$('dice').onclick = () => { nameIn.value = randomName(); $('nameerr').textContent = ''; };
nameIn.addEventListener('input', () => { nameIn.value = nameIn.value.replace(/[^A-Za-z0-9]/g, '').slice(0, C.NAME_MAX); });
function getName() {
  const n = cleanName(nameIn.value, C.NAME_MAX);
  if (!n) { $('nameerr').textContent = 'Use 2-12 letters or numbers, and nice words only. Or press the dice button!'; return null; }
  $('nameerr').textContent = ''; localStorage.setItem('abh_name', n); return n;
}
function updatePicked() {
  const k = KILLERS.find(x => x.id === store.k), s = SURVIVORS.find(x => x.id === store.s);
  $('picked').innerHTML = `If you're the killer: <b style="color:#d81f3a">${k.name}</b> &nbsp;·&nbsp; If you survive: <b style="color:#1f5fe0">${s.name}</b>`;
  showcaseChars();
}
let selKind = 'killer';
function openSelect(kind) {
  selKind = kind; $('selTitle').textContent = kind === 'killer' ? 'Killer Select' : 'Survivor Select';
  const list = kind === 'killer' ? KILLERS : SURVIVORS, cur = kind === 'killer' ? store.k : store.s;
  $('selCards').innerHTML = '';
  for (const c of list) {
    const d = document.createElement('div'); d.className = 'card glass' + (c.id === cur ? ' sel' : '');
    d.innerHTML = `<div class="dot" style="background:${CHAR_COLORS[c.id] || '#8fe6ff'}"></div>${c.name}<div class="icons">${c.abilities.map(a => iconImg(a.key)).join('')}</div>`;
    d.onclick = () => { localStorage.setItem(kind === 'killer' ? 'abh_killer' : 'abh_surv', c.id); openSelect(kind); sfx.pop(); if (net) net.send({ t: 'chars', killer: store.k, survivor: store.s }); };
    $('selCards').appendChild(d);
  }
  const c = list.find(x => x.id === cur) || list[0];
  $('selName').textContent = c.name; $('selDesc').textContent = c.desc;
  const keyLbl = i => isTouch ? (i ? '2nd button' : '1st button') : (i ? 'F' : 'Q / right-click');
  const rows = kind === 'killer' ? [{ key: 'attack', name: 'Hit', desc: 'Swing at a survivor in front of you.', k: isTouch ? 'HIT button' : 'Click' }] : [];
  c.abilities.forEach((a, i) => rows.push({ ...a, k: keyLbl(i) }));
  $('selAbs').innerHTML = rows.map(a => `<div class="abrow">${iconImg(a.key)}<div><b>${a.name}<span class="k">${a.k}</span></b>${a.desc} <i>(${(a.cd || C.ATTACK_COOLDOWN)} s cooldown)</i></div></div>`).join('');
  showScreen('select'); showcaseChars(c.id);
}
$('btnKillerSel').onclick = () => { unlockAudio(); openSelect('killer'); };
$('btnSurvSel').onclick = () => { unlockAudio(); openSelect('survivor'); };
$('btnPrivate').onclick = () => { unlockAudio(); if (getName()) showScreen('private'); };
document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => { showScreen('menu'); updatePicked(); });
$('btnPlay').onclick = () => join({ mode: 'public' });
$('btnCreate').onclick = () => join({ mode: 'create' });
$('btnJoin').onclick = () => { const code = $('code').value.trim().toUpperCase(); if (code.length < 4) { $('privErr').textContent = 'Type the code your friend gave you.'; return; } join({ mode: 'join', code }); };
$('code').addEventListener('input', e => e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
$('btnCancel').onclick = () => { if (net) net.close(); showScreen('menu'); };
$('btnLeave').onclick = () => leaveGame();
updatePicked();

// ---------- showcase (menu background) ----------

function setupShowcase() { charsReady = true; showcaseChars(); }
function showcaseChars(focus) {
  for (const c of showcase) c.dispose(); showcase.length = 0;
  if (!charsReady || net) return;
  const ids = focus ? [focus] : [store.k, store.s];
  ids.forEach((id, i) => {
    const c = new Character(id); const x = ids.length === 1 ? 0 : (i ? 4.5 : -4.5);
    c.root.position.set(LOBBY.x + x, 1.6, LOBBY.z + 8); c.root.rotation.y = 0; scene.add(c.root); showcase.push(c);
  });
}

// ---------- joining ----------
async function join(opts) {
  unlockAudio();
  const name = getName(); if (!name) { showScreen('menu'); return; }
  $('privErr').textContent = ''; $('connMsg').textContent = opts.mode === 'create' ? 'Making your private server…' : opts.mode === 'join' ? 'Joining ' + opts.code + '…' : 'Joining the public server…';
  showScreen('connecting');
  net = new Net(); setupNet(net);
  try {
    const w = await net.connect({ name, killer: store.k, survivor: store.s, ...opts });
    myId = w.id; nameIn.value = w.name;
    $('server').innerHTML = w.kind === 'private' ? `Private server · code <b>${w.code}</b>` : w.kind === 'overflow' ? `Extra server ${w.code}` : 'Public server';
    enterGame();
  } catch (e) {
    net = null;
    if (opts.mode === 'join') { showScreen('private'); $('privErr').textContent = e.message; }
    else { showScreen('menu'); $('nameerr').textContent = e.message + '. Is the game server running?'; }
  }
}
function enterGame() {
  for (const c of showcase) c.dispose(); showcase.length = 0;
  showScreen('none'); document.body.classList.add('ingame');
  $('hud').classList.remove('hidden'); if (isTouch) $('touch').classList.remove('hidden');
  input.enabled = true; phase = 'lobby'; role = 'lobby';
  setLocalChar(store.s);
  $('hint').innerHTML = isTouch ? '' : 'Click to look around · WASD move · Shift run · E use · Q / right-click ability · F 2nd ability · Space jump';
  if (isTouch && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
}
function leaveGame() {
  if (net) { net.on('close', null); net.close(); } net = null;
  for (const r of remotes.values()) r.c.dispose(); remotes.clear();
  if (localChar) localChar.dispose(); localChar = null;
  input.enabled = false; document.exitPointerLock && document.exitPointerLock();
  $('hud').classList.add('hidden'); $('touch').classList.add('hidden'); document.body.classList.remove('ingame');
  $('results').style.display = 'none'; phase = 'menu'; me = null; showScreen('menu'); updatePicked();
}
function setLocalChar(id) {
  if (localChar && localChar.id === id) return;
  if (localChar) localChar.dispose();
  localChar = new Character(id); scene.add(localChar.root); myChar = id;
}

// ---------- network events ----------
function setupNet(n) {
  n.on('tp', m => { lp.teleport(m.p); });
  n.on('roster', m => { roster = new Map(m.list.map(r => [r[0], { id: r[0], name: r[1], role: r[2], char: r[3], h: r[4], hc: r[5], hs: r[6], mal: r[7] }])); renderRoster(); });
  n.on('phase', m => {
    phase = m.ph;
    if (m.ph === 'results' && m.result) showResults(m.result);
    if (m.ph === 'intermission') { $('results').style.display = 'none'; role = 'lobby'; lp.setRole('survivor'); setLocalChar(store.s); setAbilities(); }
  });
  n.on('role', m => {
    role = m.role; lp.setRole(role); setLocalChar(m.char); setAbilities();
    banner(role === 'killer' ? `YOU ARE THE KILLER<small>Catch them and put them on the bubble hooks!</small>` : `SURVIVE!<small>Fix ${C.PUMPS_NEEDED} filter pumps, then escape. Killer: ${m.killers.join(', ')}</small>`, role === 'killer');
    sfx.alarm();
  });
  n.on('ev', onEvent);
  n.on('close', () => { if (phase !== 'menu') { leaveGame(); $('nameerr').textContent = 'Lost connection to the server.'; } });
  setInterval(() => n.send({ t: 'ping', c: clock.now() }), 2000);
}
function posOf(id) {
  if (id === myId) return lp.pos.clone();
  const r = remotes.get(id); return r ? r.c.root.position.clone() : null;
}
function onEvent(m) {
  const nm = id => (roster.get(id) || {}).name || 'Someone';
  switch (m.e) {
    case 'hit': {
      const p = posOf(m.id); const down = m.h === 'downed';
      if (p) fx.gooSplat(p.clone().add(new THREE.Vector3(0, 3, 0)), p.y, null, down ? 1.4 : 1);
      sfx.squish();
      if (m.k === myId) shake = 0.5;
      if (m.id === myId) { shake = 0.35; hitFlash = 1; }
      if (down) feed(`${nm(m.id)} is down!`);
      break;
    }
    case 'hooked': {
      const hs = HOOK_SPOTS[nearestHookIdx(posOf(m.id))];
      if (hs) fx.gooSplat(new THREE.Vector3(hs.x, hs.y + 3.5, hs.z), hs.y, hs.face, 1.3);
      sfx.squish(); feed(`${m.name} was hooked! (${m.stage >= 3 ? 'last time' : 'stage ' + m.stage})`); break;
    }
    case 'stage2': feed(`${m.name} needs help fast!`); break;
    case 'unhooked': feed(`${m.by} saved ${m.name}!`); sfx.chime(); break;
    case 'sacrificed': fx.bubbleAway(new THREE.Vector3(m.pos[0], m.pos[1] + 3, m.pos[2])); feed(`${m.name} was bubbled away!`); sfx.whoosh(); break;
    case 'escaped': feed(`${m.name} escaped!`); sfx.chime(); break;
    case 'pumpDone': feed(m.left ? `Filter pump fixed! ${m.left} left` : 'All filter pumps fixed!'); sfx.chime(); break;
    case 'gatesPowered': feed('The exit gates have power! Open one!'); banner('EXITS POWERED!'); break;
    case 'gateOpen': feed('An exit gate is open! Run!'); sfx.chime(); break;
    case 'bubbleShot': { const r = remotes.get(m.id); if (r) r.c.shoot(); sfx.bubbleShot(); break; }
    case 'pop': fx.pop(new THREE.Vector3(...m.p)); sfx.pop(); break;
    case 'bubbled': sfx.boing(); fx.pop(posOf(m.k)?.add(new THREE.Vector3(0, 4, 0)) || new THREE.Vector3(), 0xbff4ff); if (m.k === myId) feed('A bubble got stuck on your face!'); break;
    case 'blocked': sfx.boing(); feed(`${nm(m.id)} BLOCKED the killer!`); if (m.k === myId) shake = 0.6; break;
    case 'slideStun': sfx.boing(); feed(`${nm(m.id)} slid into the killer!`); if (m.k === myId) shake = 0.6; break;
    case 'wiggleFree': sfx.boing(); feed(`${nm(m.id)} wiggled free!`); break;
    case 'lunge': sfx.lunge(); break;
    case 'swing': if (m.id !== myId) sfx.swing(); break;
    case 'slide': sfx.whoosh(); break;
    case 'healed': if (m.h === 'healthy' || m.h === 'injured') sfx.chime(); break;
    case 'pickup': feed(`${nm(m.id)} was picked up!`); break;
    // --- Alien ---
    case 'beam': {
      fx.beam(m.a, m.b); sfx.whoosh(); { const r = remotes.get(m.id); if (r) r.c.shoot(); }
      if (m.hit) { const p = posOf(m.hit); if (p) fx.floorRing(p.clone().add(new THREE.Vector3(0, 0.2, 0)), 0x7dff5a, 4); if (m.hit === myId) { shake = 0.3; feed('The tractor beam pulled you in!'); } }
      if (m.bounce) { sfx.boing(); feed(`${nm(m.bounce)}'s shell blocked the beam!`); }
      break;
    }
    case 'warpMark': {
      const old = warpMarks.get(m.id); if (old) old.removeFromParent();
      warpMarks.set(m.id, fx.warpMarker(new THREE.Vector3(...m.p))); sfx.chime();
      if (m.id === myId) feed('Warp marker placed! Press again within 20 s to warp back.');
      break;
    }
    case 'warp': case 'warpGone': {
      const old = warpMarks.get(m.id); if (old) { old.removeFromParent(); warpMarks.delete(m.id); }
      if (m.e === 'warp') { for (const q of [m.from, m.to]) { const v = new THREE.Vector3(...q); fx.floorRing(v.clone().add(new THREE.Vector3(0, 0.3, 0)), 0x7dff5a, 7, 0.8); for (let i = 0; i < 12; i++) fx.sparkle(v.clone().add(new THREE.Vector3(0, 1 + Math.random() * 5, 0)), 0x9dff6a); } sfx.whoosh(); }
      else if (m.id === myId) feed('Your warp marker faded.');
      break;
    }
    // --- Shelly ---
    case 'shell': sfx.boing(); break;
    case 'shellBounce': { sfx.boing(); const p = posOf(m.id); if (p) fx.pop(p.clone().add(new THREE.Vector3(0, 2, 0)), 0x8ff6e0); feed(`The hit bounced off ${nm(m.id)}'s shell!`); if (m.k === myId) shake = 0.5; break; }
    case 'healThrow': { const r = remotes.get(m.id); if (r) r.c.shoot(); sfx.bubbleShot(); break; }
    case 'healHit': { sfx.chime(); const p = posOf(m.id); if (p) { fx.pop(p.clone().add(new THREE.Vector3(0, 3, 0)), 0xffb8ec); fx.floorRing(p.clone().add(new THREE.Vector3(0, 0.2, 0)), 0xff9ae0, 4); } if (m.id === myId) feed('A heal bubble! You are healing faster.'); break; }
    case 'healSelf': { sfx.chime(); const p = posOf(m.id); if (p) fx.floorRing(p.clone().add(new THREE.Vector3(0, 0.2, 0)), 0xff9ae0, 4); break; }
    // --- Puff ---
    case 'puffUp': sfx.pop(); break;
    case 'puffKnock': { sfx.boing(); const p = posOf(m.id); if (p) fx.floorRing(p.clone().add(new THREE.Vector3(0, 0.3, 0)), 0xffe45c, 8); feed(`${nm(m.id)} puffed the killer away!`); if (m.k === myId) shake = 0.7; break; }
    case 'bounce': if (m.id !== myId) sfx.boing(); break;
    // --- Chomp ---
    case 'dive': { sfx.whoosh(); const p = posOf(m.id); if (p) fx.floorRing(p.clone().add(new THREE.Vector3(0, 0.2, 0)), 0xbff4ff, 5); break; }
    case 'diveUp': { sfx.pop(); const p = posOf(m.id); if (p) { fx.floorRing(p.clone().add(new THREE.Vector3(0, 0.2, 0)), 0xbff4ff, 6); fx.pop(p.clone().add(new THREE.Vector3(0, 2, 0))); } break; }
    case 'sonar': { sfx.chime(); fx.floorRing(new THREE.Vector3(m.p[0], m.p[1] + 1, m.p[2]), 0x5fd0ff, C.SONAR_RADIUS, 1.4); if (role === 'survivor') feed('Sonar ping! Chomp can see you through walls.'); break; }
    case 'join': feed(`${m.name} joined`); break;
    case 'leave': feed(`${m.name} left`); break;
  }
}
function nearestHookIdx(p) { if (!p) return -1; let bi = -1, bd = 1e9; HOOK_SPOTS.forEach((h, i) => { const d = Math.hypot(h.x - p.x, h.z - p.z, h.y - p.y); if (d < bd) { bd = d; bi = i; } }); return bi; }

// ---------- abilities ----------
// Forsaken-style bar: one slot per ability with its icon, key label, cooldown sweep and number.
// Ability lists come from shared/config.js (KILLERS / SURVIVORS). abilities[0] = Q / right-click, abilities[1] = F.
let localCd = {}, aimStart = 0, aimHeld = false, pendingFire = 0, localShellUntil = 0;
const charDef = () => (role === 'killer' ? KILLERS : SURVIVORS).find(c => c.id === myChar);
function abilityList() {
  if (role !== 'killer' && role !== 'survivor') return [];
  const def = charDef(); const abs = def ? def.abilities : [];
  const keys = ['Q', 'F'];
  const list = [];
  if (role === 'killer') list.push({ key: 'attack', name: 'Hit', k: 'Click', cd: C.ATTACK_COOLDOWN, touch: 'tAttack' });
  abs.forEach((a, i) => list.push({ key: a.key, name: a.name, k: keys[i], cd: a.cd, touch: i ? 'tA2' : 'tA1' }));
  if (role === 'survivor') list.push({ key: 'run', name: 'Run', k: 'Shift', touch: 'tSprint', passive: true });
  list.push({ key: 'use', name: 'Use', k: 'E', touch: 'tInteract', passive: true });
  return list;
}
function slotHtml(a) {
  return `<div class="ab${a.passive ? ' passive' : ''}" id="ab_${a.key}">${iconImg(a.key)}<div class="sweep"></div><div class="cdn"></div>`
    + `<div class="key">${a.k}</div><div class="nm">${a.name}</div></div>`;
}
function setAbilities() {
  const list = abilityList();
  $('abilities').innerHTML = isTouch ? '' : list.map(slotHtml).join('');
  for (const id of ['tAttack', 'tA1', 'tA2', 'tSprint', 'tInteract']) {
    const a = list.find(x => x.touch === id);
    const el = $(id); el.style.display = a ? '' : 'none';
    if (a) el.innerHTML = `${iconImg(a.key, 'ticon')}<div class="sweep"></div><div class="cdn"></div><span>${a.name}</span>`;
  }
  $('tJump').innerHTML = `${iconImg('jump', 'ticon')}<span>Jump</span>`;
  $('stamina').style.display = role === 'killer' ? 'none' : '';
}
function cdLeft(key) { const s = (me && me.cds && me.cds[key]) || 0; const l = Math.max(0, (localCd[key] || 0) - clock.now() / 1000); return Math.max(s, l); }
function canAct() { return net && role !== 'lobby' && phase === 'round' && me && !(me.f & F.STUN) && me.h <= H.downed; }
function aimDir() { const d = new THREE.Vector3(0, 0, -1).applyEuler(camera.rotation); return [d.x, d.y, d.z]; }
function flatFwd() { return new THREE.Vector3(-Math.sin(input.yaw), 0, -Math.cos(input.yaw)); }
function useAbility(key) {
  if (!canAct() || cdLeft(key) > 0) return false;
  if (role === 'survivor' && me.h > H.injured) return false;
  if (role === 'killer' && me.carry) return false;
  const a = abilityList().find(x => x.key === key); if (!a || a.passive) return false;
  let cd = a.cd;
  if (key === 'warp' && !(me.f & F.WARPMARK)) cd = 0.5; // first press only drops the marker
  localCd[key] = clock.now() / 1000 + cd;
  let dir = aimDir();
  if (key === 'attack') { dir = flatFwd().toArray(); sfx.swing(); shake = Math.max(shake, 0.12); }
  if (key === 'lunge') { dir = flatFwd().toArray(); lp.startDash(flatFwd(), C.LUNGE_SPEED, C.LUNGE_TIME); }
  if (key === 'slide') { dir = flatFwd().toArray(); lp.startDash(flatFwd(), C.SLIDE_SPEED, C.SLIDE_TIME); }
  if (key === 'bubble') { localChar && localChar.shoot(); sfx.bubbleShot(); }
  if (key === 'beam') { localChar && localChar.shoot(); }
  if (key === 'healb') { localChar && localChar.shoot(); sfx.bubbleShot(); }
  if (key === 'shell') { localShellUntil = clock.now() / 1000 + C.SHELL_TIME; sfx.boing(); }
  if (key === 'bounce') { lp.bounce(C.BOUNCE_VEL); if (input.move.y > 0.1 || input.move.x) lp.startDash(lp.vel.clone().setY(0).lengthSq() > 1 ? lp.vel.clone() : flatFwd(), C.SURVIVOR_SPRINT, 0.55); sfx.boing(); }
  if (key === 'puffup') sfx.pop();
  net.send({ t: 'act', a: key, dir });
  return true;
}
input.on('attack', down => { if (down && role === 'killer') useAbility('attack'); });
function onAbilitySlot(i, down) {
  const a = (charDef() || { abilities: [] }).abilities[i]; if (!a) return;
  if (a.key === 'bubble') { // hold to aim, release to shoot
    if (down) { if (cdLeft('bubble') <= 0 && canAct()) { aimHeld = true; aimStart = clock.now(); } }
    else if (aimHeld) { aimHeld = false; const wait = Math.max(0, 180 - (clock.now() - aimStart)); pendingFire = clock.now() + wait; }
    return;
  }
  if (down) useAbility(a.key);
}
input.on('ability1', down => onAbilitySlot(0, down));
input.on('ability2', down => onAbilitySlot(1, down));
input.on('interact', down => {
  if (!net) return;
  if (me && me.h === H.carried) { if (down) net.send({ t: 'wiggle' }); return; }
  if (down) net.send({ t: 'press' });
  net.send({ t: 'hold', on: !!down });
});
let jumpQueued = false;
input.on('jump', down => { if (!down) return; if (me && me.h === H.carried && net) { net.send({ t: 'wiggle' }); return; } jumpQueued = true; });

// ---------- HUD ----------
function feed(text) { const d = document.createElement('div'); d.textContent = text; $('feed').prepend(d); setTimeout(() => d.remove(), 5000); while ($('feed').children.length > 6) $('feed').lastChild.remove(); }
let bannerT = 0;
function banner(html, killer = false) { const b = $('banner'); b.innerHTML = html; b.className = 'show' + (killer ? ' killer' : ''); clearTimeout(bannerT); bannerT = setTimeout(() => b.className = '', 3500); }
function showResults(r) {
  const el = $('results');
  const title = r.winner === 'killers' ? 'Killers win!' : r.winner === 'survivors' ? 'Survivors win!' : 'It\'s a tie!';
  el.innerHTML = `<h2>${title}</h2><div>Escaped: <b>${r.escaped}</b> · Survived: <b>${r.survived}</b> · Bubbled away: <b>${r.sacrificed}</b></div><div style="margin-top:6px">Killer${r.killers.length > 1 ? 's' : ''}: ${r.killers.join(', ') || '-'}</div><div style="margin-top:10px;font-size:13px">Next round soon. Malice goes up for everyone who wasn't the killer.</div>`;
  el.style.display = 'block'; sfx.chime();
}
function renderRoster() {
  const list = [...roster.values()];
  let html = '';
  if (phase === 'round' || list.some(p => p.role === 'survivor' || p.role === 'killer')) {
    const ks = list.filter(p => p.role === 'killer'), ss = list.filter(p => p.role === 'survivor');
    ss.sort((a, b) => (b.h === H.hooked) - (a.h === H.hooked) || a.h - b.h);
    for (const k of ks.slice(0, 3)) html += `<div class="rrow killer"><span class="ic" style="background:${CHAR_COLORS[k.char]}"></span><span class="nm">${k.name}</span><span class="st" style="background:#ff4b5e">KILLER</span></div>`;
    for (const s of ss.slice(0, 8)) {
      const pips = [1, 2, 3].map(i => `<span class="pip ${s.hc >= i ? 'on' : ''}"></span>`).join('');
      const cls = s.h === H.dead ? 'dead' : s.h === H.escaped ? 'escaped' : '';
      html += `<div class="rrow ${cls}"><span class="ic" style="background:${CHAR_COLORS[s.char]}"></span><span class="nm">${s.name}${s.id === myId ? ' (you)' : ''}</span><span class="st">${HNAME[s.h]}</span><span class="pips">${pips}</span></div>`;
    }
    if (ss.length > 8) html += `<div class="rrow">+${ss.length - 8} more survivors</div>`;
  } else {
    list.sort((a, b) => b.mal - a.mal);
    html += `<div class="rrow"><b>Malice</b>&nbsp;(highest becomes killer)</div>`;
    for (const p of list.slice(0, 8)) html += `<div class="rrow"><span class="ic" style="background:${CHAR_COLORS[p.char]}"></span><span class="nm">${p.name}${p.id === myId ? ' (you)' : ''}</span><span class="st">${p.mal}</span></div>`;
    if (list.length > 8) html += `<div class="rrow">+${list.length - 8} more</div>`;
  }
  $('roster').innerHTML = html;
}
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function updateHud() {
  if (!latest) return;
  const n = latest.n;
  $('phase').textContent = phase === 'waiting' ? `Waiting for players ${n}/${C.MIN_PLAYERS}` : phase === 'intermission' ? `Next round in ${Math.ceil(latest.tl)}` : phase === 'round' ? `Time ${fmt(latest.tl)}` : phase === 'results' ? 'Round over!' : '';
  const done = latest.pumps.filter(v => v >= 1).length;
  $('pumps').style.display = phase === 'round' ? '' : 'none';
  $('pumps').textContent = done >= C.PUMPS_NEEDED ? (latest.gates.some(g => g >= 1) ? 'EXIT OPEN!' : 'Open an exit!') : `Pumps ${done}/${C.PUMPS_NEEDED}`;
  $('server').dataset.n = n;
  // abilities: cooldown sweep + number (desktop bar and touch buttons)
  for (const a of abilityList()) {
    if (a.passive) {
      const on = a.key === 'run' ? lp.sprinting : !!(me && me.w);
      for (const el of [$('ab_' + a.key), $(a.touch)]) if (el) el.classList.toggle('on', on);
      continue;
    }
    let l = cdLeft(a.key), total = a.cd || 1, label = l > 0 ? (l < 1 ? l.toFixed(1) : Math.ceil(l)) : '';
    let active = false;
    if (a.key === 'warp' && me && me.wm) { active = true; l = me.wm[3]; total = C.WARP_MARK_TIME; label = Math.ceil(l); }
    if (a.key === 'shell' && me && (me.f & F.SHELL)) active = true;
    if (a.key === 'puffup' && me && (me.f & F.PUFF)) active = true;
    for (const el of [$('ab_' + a.key), $(a.touch)]) {
      if (!el) continue; const sw = el.querySelector('.sweep'), n = el.querySelector('.cdn');
      const frac = l > 0 ? Math.min(1, l / total) : 0;
      sw.style.setProperty('--p', (frac * 360) + 'deg'); sw.style.display = frac > 0 && !active ? '' : 'none';
      n.textContent = label; el.classList.toggle('cooling', l > 0 && !active); el.classList.toggle('on', active);
    }
  }
  $('stamfill').style.width = (lp.stamina / C.STAMINA_MAX * 100) + '%';
  // prompt
  const p = computePrompt(); const pr = $('prompt');
  if (p) { pr.style.display = 'block'; $('promptText').textContent = p.text; $('pfill').parentElement.style.display = p.v != null ? '' : 'none'; $('pfill').style.width = ((p.v || 0) * 100) + '%'; }
  else pr.style.display = 'none';
  $('blind').style.opacity = me && (me.f & F.BLIND) ? 1 : 0;
  $('crosshair').style.display = (role === 'killer' || (myChar === 'blueblob' && role === 'survivor')) && phase === 'round' ? '' : 'none';
}
function computePrompt() {
  if (!me || phase !== 'round' || role === 'lobby') return null;
  const E = isTouch ? 'E button' : 'E';
  const pos = lp.pos, near = (p, r) => Math.hypot(p.x - pos.x, p.y - pos.y, p.z - pos.z) < r;
  if (me.h === H.hooked) return { text: me.hs >= 3 ? 'Bubbling away…' : `On the hook (stage ${me.hs}). Wait for a friend! ${Math.ceil(me.ht)}s`, v: me.ht / C.HOOK_STAGE_TIME };
  if (me.h === H.carried) return { text: `Mash ${isTouch ? 'E' : 'SPACE or E'} to wiggle free!`, v: me.wig };
  if (me.h === H.downed) return { text: 'You are down! Crawl and wait for a friend to help.', v: null };
  if (me.h >= H.dead) return null;
  if (me.w) { const label = { unhook: 'Unhooking…', heal: 'Helping…', pump: 'Fixing pump…', gate: 'Opening gate…' }[me.w[0]]; return { text: label, v: me.w[1] }; }
  if (role === 'killer') {
    if (me.carry) { const hi = HOOK_SPOTS.findIndex((h, i) => !latest.hooks[i] && near(h, C.HOOK_RANGE)); return { text: hi >= 0 ? `Press ${E} to hook!` : `Carry them to a glowing hook (${E} drops)`, v: null }; }
    for (const r of remotes.values()) if (r.h === H.downed && near(r.c.root.position, C.PICKUP_RANGE)) return { text: `Press ${E} to pick up`, v: null };
    return null;
  }
  for (const r of remotes.values()) {
    if (r.h === H.hooked && near(r.c.root.position, C.INTERACT_RANGE + 1.5)) return { text: `Hold ${E} to unhook`, v: null };
    if ((r.h === H.downed || r.h === H.injured) && r.role === 'survivor' && near(r.c.root.position, C.INTERACT_RANGE)) return { text: `Hold ${E} to help them`, v: null };
  }
  for (let i = 0; i < OBJECTIVE_SPOTS.length; i++) if (latest.pumps[i] < 1 && near(OBJECTIVE_SPOTS[i], C.INTERACT_RANGE + 1)) return { text: `Hold ${E} to fix the filter pump`, v: latest.pumps[i] };
  const powered = latest.pumps.filter(v => v >= 1).length >= C.PUMPS_NEEDED;
  for (let i = 0; i < EXIT_GATES.length; i++) if (near(EXIT_GATES[i], C.INTERACT_RANGE + 6)) {
    if (latest.gates[i] >= 1) return { text: 'Run through the exit!', v: null };
    return powered ? { text: `Hold ${E} on the lever to open`, v: latest.gates[i] } : { text: 'No power yet. Fix the pumps first!', v: null };
  }
  return null;
}

// ---------- main loop ----------
const rclock = new THREE.Clock();
const projMeshes = new Map();
const warpMarks = new Map();
let eyeH = 4.2;
// Sonar: glowing see-through ghosts of survivors (drawn on top of walls) for the killer while me.rv is sent
const ghosts = new Map();
const ghostMat = new THREE.MeshBasicMaterial({ color: 0x6fe0ff, transparent: true, opacity: 0.55, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
function updateSonar(dt) {
  const rv = (me && me.rv) || [], seen = new Set();
  for (const [id, x, y, z, ch] of rv) {
    seen.add(id); let g = ghosts.get(id);
    if (!g || g.ch !== ch) {
      if (g) g.c.dispose();
      const c = new Character(ch); c.root.traverse(o => { if (o.isMesh) { o.material = ghostMat; o.renderOrder = 10; } }); scene.add(c.root);
      g = { c, ch }; ghosts.set(id, g);
    }
    g.c.root.position.lerp(new THREE.Vector3(x, y, z), g.c.root.position.lengthSq() ? Math.min(1, dt * 10) : 1);
    g.c.update(dt, { moving: true, health: 0, flags: 0 });
  }
  for (const [id, g] of ghosts) if (!seen.has(id)) { g.c.dispose(); ghosts.delete(id); }
  ghostMat.opacity = 0.4 + Math.sin(tAll * 8) * 0.15;
}
let tAll = 0;
let doRender = true;
function loop() {
  if (clock.manual) return;
  requestAnimationFrame(loop);
  frame(Math.min(0.1, rclock.getDelta()));
}
// demo recorder hooks (?capture=1): step virtual time, and step CSS animations with it
const animStart = new WeakMap();
window.__advance = (ms, render = true) => {
  clock.t += ms; doRender = render;
  for (const a of document.getAnimations()) { if (!animStart.has(a)) { animStart.set(a, clock.t); a.pause(); } a.currentTime = clock.t - animStart.get(a); }
  frame(ms / 1000);
  return true;
};
function frame(dt) {
  tAll += dt;
  if (pendingFire && clock.now() >= pendingFire) { pendingFire = 0; useAbility('bubble'); }
  world.update(dt, tAll); fx.update(dt);
  if (!net || !me && phase === 'menu') {
    // menu camera: slow orbit around the showcase on the lobby island
    const a = Math.sin(tAll * 0.15) * 0.35;
    camera.position.set(LOBBY.x + Math.sin(a) * 18, 6.5, LOBBY.z + 8 + Math.cos(a) * 18);
    camera.lookAt(LOBBY.x, 3.6, LOBBY.z + 8);
    for (const c of showcase) { c.root.rotation.y += dt * 0.5; c.update(dt, { moving: false, health: 0, flags: 0 }); }
    if (doRender) renderer.render(scene, camera); return;
  }
  input.update();
  const S = net.sample(130); latest = S.latest || latest;
  if (latest) { me = latest.me; if (latest.ph !== phase) { phase = latest.ph; renderRoster(); } world.applyState(latest); }
  // local player
  if (me) {
    const locked = me.h === H.hooked || me.h === H.carried || (me.f & F.STUN) || (me.f & F.SHELL) || clock.now() / 1000 < localShellUntil || (me.h === H.dead && phase === 'round' && me.pos);
    if (me.pos) lp.pos.lerp(new THREE.Vector3(...me.pos), Math.min(1, dt * 12));
    const speedMul = (me.slow || 1) * (me.boost || 1) * ((me.f & F.DIVE) ? C.DIVE_SPEED_MULT : 1);
    lp.update(dt, { move: input.move, sprint: input.sprint, yaw: input.yaw, jump: jumpQueued }, { locked, crawl: me.h === H.downed, role: role === 'killer' ? 'killer' : 'survivor', carrying: !!me.carry, speedMul });
    jumpQueued = false;
    const now = clock.now();
    if (now - lastIn > 1000 / C.INPUT_HZ) { lastIn = now; net.send({ t: 'in', p: [lp.pos.x, lp.pos.y, lp.pos.z].map(v => Math.round(v * 100) / 100), ry: Math.round(lp.ry * 100) / 100, mv: lp.moving, sp: lp.sprinting, aim: aimHeld }); }
  }
  // local character
  const firstPerson = role === 'killer' && phase === 'round';
  if (localChar) {
    localChar.root.position.copy(lp.pos);
    localChar.root.rotation.y = (aimHeld || firstPerson) ? input.yaw + Math.PI : lp.ry;
    localChar.update(dt, { moving: lp.moving, sprint: lp.sprinting, health: me ? me.h : 0, flags: me ? me.f : 0, lunging: lp.dash && role === 'killer', sliding: lp.dash && myChar === 'aquabot', blocking: me && (me.f & F.BLOCK), aiming: aimHeld });
    localChar.setVisible(!firstPerson);
    localChar.root.visible = !(me && me.h === H.dead && phase === 'round' && me.pos);
  }
  // remote players
  const seen = new Set();
  for (const [id, s] of S.players) {
    seen.add(id);
    let r = remotes.get(id);
    if (!r || r.char !== s.char) { if (r) r.c.dispose(); r = { c: new Character(s.char), char: s.char }; scene.add(r.c.root); remotes.set(id, r); }
    r.h = s.h; r.role = (roster.get(id) || {}).role;
    r.c.root.position.set(s.x, s.y, s.z); r.c.root.rotation.y = s.ry;
    r.c.root.visible = s.h !== H.dead || !(phase === 'round');
    r.c.update(dt, { moving: !!(s.f & F.MOVING), sprint: !!(s.f & F.SPRINT), health: s.h, flags: s.f, lunging: !!(s.f & F.LUNGE), sliding: !!(s.f & F.SLIDE), blocking: !!(s.f & F.BLOCK), aiming: !!(s.f & F.AIM) });
  }
  for (const [id, r] of remotes) if (!seen.has(id)) { r.c.dispose(); remotes.delete(id); }
  // projectiles (extrapolated between snapshots)
  const prSeen = new Set();
  if (latest) {
    const age = Math.max(0, (net.serverNow() - latest.tm) / 1000);
    for (const p of latest.pr) {
      prSeen.add(p[0]); let m = projMeshes.get(p[0]);
      if (!m) { m = makeBubble(p[7] === 1 ? 0.9 : 1.1, p[7] === 1 ? 0xffb8ec : undefined); scene.add(m); projMeshes.set(p[0], m); }
      const sp = (p[7] === 1 ? C.HEALB_SPEED : C.BUBBLE_SPEED) * Math.min(age, 0.25);
      m.position.set(p[1] + p[4] * sp, p[2] + p[5] * sp, p[3] + p[6] * sp);
      m.rotation.y += dt * 3;
    }
  }
  for (const [id, m] of projMeshes) if (!prSeen.has(id)) { m.removeFromParent(); projMeshes.delete(id); }
  // heartbeat terror radius (survivors)
  let terror = 0;
  if (role === 'survivor' && phase === 'round' && me && me.h <= H.downed) {
    let d = 1e9; for (const [id, r] of remotes) if ((roster.get(id) || {}).role === 'killer') d = Math.min(d, r.c.root.position.distanceTo(lp.pos));
    terror = heartbeat(d, C.TERROR_RADIUS, tAll);
  }
  // Alien chase music (for everyone in the round, louder the closer the Alien is)
  let alienD = Infinity;
  if (phase === 'round' && me && me.h <= H.hooked) {
    if (role === 'killer' && myChar === 'alien') alienD = Infinity;
    else for (const [id, r] of remotes) if (r.char === 'alien' && (roster.get(id) || {}).role === 'killer') alienD = Math.min(alienD, r.c.root.position.distanceTo(lp.pos));
  }
  chaseMusic(alienD, C.TERROR_RADIUS + 10);
  for (const g of warpMarks.values()) { g.userData.ring.position.y = 1 + Math.sin(tAll * 3) * 0.6; g.userData.ring.rotation.z += dt; }
  $('vignette').style.boxShadow = `inset 0 0 160px ${40 + terror * 60}px rgba(60,0,120,${terror * 0.45})`;
  // camera
  shake = Math.max(0, shake - dt * 2); hitFlash = Math.max(0, hitFlash - dt * 2);
  eyeH += ((firstPerson ? (me && (me.f & F.DIVE) ? 1.6 : 5.4) : 4.2) - eyeH) * Math.min(1, dt * 8);
  updateCamera(camera, world, lp.pos, input.yaw, input.pitch, firstPerson ? 'first' : 'third', dt, shake, eyeH);
  updateSonar(dt);
  $('diveTint').style.opacity = me && (me.f & F.DIVE) && firstPerson ? 1 : 0;
  updateHud();
  if (doRender) renderer.render(scene, camera);
}
window.__game = { get me() { return me; }, get phase() { return phase; }, get role() { return role; }, get lp() { return lp; }, input, get net() { return net; }, get roster() { return roster; }, useAbility, get remotes() { return remotes; } };
