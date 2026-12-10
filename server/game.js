// One server instance (the public server, an overflow server, or a private server).
// The server owns: rounds, malice, roles, health/hooks, objectives, abilities and hit checks.
// Movement: each client simulates its own movement against the map (prediction) and reports it;
// the server checks speed and state, and corrects (teleports) the client when something is off.
import { CONFIG as C, KILLERS, SURVIVORS, killerCount } from '../shared/config.js';
import { HOOK_SPOTS, OBJECTIVE_SPOTS, SURVIVOR_SPAWNS, KILLER_SPAWNS, EXIT_GATES, LOBBY, MAP_BOUNDS } from '../shared/mapdata.js';
import { lineClear, rayDist } from './collision.js';

import { nowMs } from './clock.js';
const now = () => nowMs() / 1000;
const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const r1 = v => Math.round(v * 10) / 10;
const r2 = v => Math.round(v * 100) / 100;
function segPointDist(a, b, c) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const L = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2; const u = L ? Math.max(0, Math.min(1, (ac[0] * ab[0] + ac[1] * ab[1] + ac[2] * ab[2]) / L)) : 0;
  return Math.hypot(ac[0] - ab[0] * u, ac[1] - ab[1] * u, ac[2] - ab[2] * u);
}
// flags bitmask sent for every player
export const F = { STUN: 1, BLIND: 2, BLOCK: 4, SLIDE: 8, LUNGE: 16, CARRYING: 32, BOOST: 64, SLOW: 128, WORK: 256, MOVING: 512, SPRINT: 1024, AIM: 2048, SHELL: 4096, HEALING: 8192, PUFF: 16384, WARPMARK: 32768, DIVE: 65536 };
const HEALTH = ['healthy', 'injured', 'downed', 'carried', 'hooked', 'dead', 'escaped', 'lobby'];
const H = Object.fromEntries(HEALTH.map((h, i) => [h, i]));

function lobbySpot(i) {
  const a = i * 2.39996, r = 6 + (i % 7) * 3.5;
  return [LOBBY.x + Math.cos(a) * r, LOBBY.y + 1, LOBBY.z + Math.sin(a) * r];
}

export class Instance {
  constructor(code, kind, onEmpty) {
    this.code = code; this.kind = kind; this.onEmpty = onEmpty;
    this.players = new Map();
    this.phase = 'waiting'; this.phaseEnd = 0; this.round = 0;
    this.t0 = now(); this.emptySince = now();
    this.projectiles = []; this.nextProj = 1;
    this.result = null;
    this.resetMap();
  }
  get count() { return this.players.size; }
  resetMap() {
    this.pumps = OBJECTIVE_SPOTS.map(s => ({ pos: [s.x, s.y, s.z], prog: 0 }));
    this.hooks = HOOK_SPOTS.map(s => ({ pos: [s.x, s.y, s.z], occ: 0 }));
    this.gates = EXIT_GATES.map(g => ({ pos: [g.x, g.y, g.z], prog: 0 }));
    this.projectiles = [];
  }
  pumpsDone() { return this.pumps.filter(p => p.prog >= 1).length; }
  gatesPowered() { return this.pumpsDone() >= Math.min(C.PUMPS_NEEDED, this.pumps.length); }

  // ---------- players ----------
  add(p) {
    p.inst = this;
    Object.assign(p, {
      role: 'lobby', health: H.lobby, malice: p.malice || 0, pos: lobbySpot(this.players.size), ry: 0, lastIn: now(),
      cds: {}, stunUntil: 0, blindUntil: 0, slowUntil: 0, slowMul: 1, boostUntil: 0, boostMul: 1, blockUntil: 0,
      slideUntil: 0, slideHit: false, lungeUntil: 0, lungeHit: false, recoverUntil: 0, hold: false, work: null,
      hookCount: 0, hookStage: 0, hookTimer: 0, hookIdx: -1, carrying: 0, carriedBy: 0, wiggle: 0,
      heal: 0, shellUntil: 0, puffUntil: 0, healOver: null, warpMark: null, diveUntil: 0, sonarUntil: 0, played: false, moving: false, sprint: false, lastTp: 0, inRound: false,
    });
    this.players.set(p.id, p);
    this.sendTo(p, { t: 'welcome', id: p.id, code: this.code, kind: this.kind, name: p.name, max: C.MAX_PLAYERS });
    this.teleport(p, p.pos);
    this.broadcast({ t: 'ev', e: 'join', name: p.name });
    this.sendRoster();
  }
  remove(p) {
    if (!this.players.has(p.id)) return;
    if (p.carrying) this.dropCarried(p, false);
    if (p.carriedBy) { const k = this.players.get(p.carriedBy); if (k) k.carrying = 0; }
    if (p.hookIdx >= 0) this.hooks[p.hookIdx].occ = 0;
    this.players.delete(p.id);
    this.broadcast({ t: 'ev', e: 'leave', name: p.name });
    if (this.players.size === 0) this.emptySince = now();
    this.sendRoster();
  }
  sendTo(p, msg) { try { if (p.ws.readyState === 1) p.ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); } catch {} }
  broadcast(msg) { const s = JSON.stringify(msg); for (const p of this.players.values()) this.sendTo(p, s); }
  teleport(p, pos) { p.pos = pos.slice(); p.lastTp = now(); this.sendTo(p, { t: 'tp', p: pos.map(r2) }); }
  charOf(p) { return p.role === 'killer' ? (KILLERS.find(k => k.id === p.killerChar) || KILLERS[0]).id : (SURVIVORS.find(s => s.id === p.survivorChar) || SURVIVORS[0]).id; }

  // ---------- messages ----------
  onMsg(p, m) {
    const t = now();
    switch (m.t) {
      case 'in': return this.onInput(p, m, t);
      case 'act': return this.onAbility(p, m, t);
      case 'hold': p.hold = !!m.on; if (!p.hold) p.work = null; return;
      case 'press': return this.onPress(p, t);
      case 'wiggle': if (p.health === H.carried && t - (p.lastWiggle || 0) > 0.07) { p.lastWiggle = t; p.wiggle += C.WIGGLE_PER_PRESS; } return;
      case 'chars':
        if (KILLERS.some(k => k.id === m.killer)) p.killerChar = m.killer;
        if (SURVIVORS.some(s => s.id === m.survivor)) p.survivorChar = m.survivor;
        if (this.phase !== 'round') p.char = null;
        return this.sendRoster();
      case 'ping': return this.sendTo(p, { t: 'pong', c: m.c });
    }
  }
  maxSpeed(p, t) {
    if (p.health === H.downed) return C.CRAWL_SPEED;
    let s = p.role === 'killer' ? (p.carrying ? C.CARRY_SPEED : C.KILLER_SPEED) : C.SURVIVOR_SPRINT;
    if (t < p.lungeUntil + 0.3) s = Math.max(s, C.LUNGE_SPEED);
    if (t < p.slideUntil + 0.3) s = Math.max(s, C.SLIDE_SPEED);
    if (t < p.boostUntil + 0.5) s *= Math.max(p.boostMul, 1);
    if (t < p.diveUntil + 0.3) s *= C.DIVE_SPEED_MULT;
    if (p.lastPull && t - p.lastPull < 0.6) s += C.BEAM_PULL * 4;
    return s;
  }
  onInput(p, m, t) {
    if (!Array.isArray(m.p) || m.p.length !== 3 || !m.p.every(Number.isFinite)) return;
    p.ry = Number.isFinite(m.ry) ? m.ry : p.ry; p.moving = !!m.mv; p.sprint = !!m.sp; p.aiming = !!m.aim;
    // server-controlled positions
    const locked = p.health === H.hooked || p.health === H.carried || p.health === H.dead || t < p.stunUntil || t < p.shellUntil;
    if (t - p.lastTp < 0.35) return; // ignore inputs that were sent before the client saw the teleport
    if (locked) { if (dist3(m.p, p.pos) > 1.5 && !(p.health === H.carried)) this.teleport(p, p.pos); return; }
    const dt = Math.min(Math.max(t - p.lastIn, 0.03), 0.6); p.lastIn = t;
    const allowed = this.maxSpeed(p, t) * dt * 1.5 + 1.5;
    const d = dist2(m.p, p.pos), dy = Math.abs(m.p[1] - p.pos[1]);
    const inLobby = Math.hypot(m.p[0] - LOBBY.x, m.p[2] - LOBBY.z) < LOBBY.radius + 20;
    const inMap = m.p[0] > MAP_BOUNDS.minX && m.p[0] < MAP_BOUNDS.maxX && m.p[2] > MAP_BOUNDS.minZ && m.p[2] < MAP_BOUNDS.maxZ && m.p[1] > MAP_BOUNDS.minY && m.p[1] < MAP_BOUNDS.maxY;
    const shouldBeInMap = p.inRound && (p.health <= H.downed);
    if (d > allowed || dy > 30 * dt + 3 || (shouldBeInMap ? !inMap : !inLobby)) {
      p.flagged = (p.flagged || 0) + 1;
      if (m.p[1] < -40 || (shouldBeInMap ? !inMap : !inLobby)) { // fell out of the world: put back safe
        this.teleport(p, shouldBeInMap ? this.spawnFor(p, 0) : lobbySpot(p.id % 50));
      } else this.teleport(p, p.pos);
      return;
    }
    p.pos = m.p.slice();
  }
  ready(p, key, t) { return !(p.cds[key] > t); }
  onAbility(p, m, t) {
    if (this.phase !== 'round' || !p.inRound || t < p.stunUntil) return;
    const dir = Array.isArray(m.dir) && m.dir.length === 3 && m.dir.every(Number.isFinite) ? m.dir : [Math.sin(p.ry), 0, Math.cos(p.ry)];
    const dl = Math.hypot(...dir) || 1; const d = dir.map(v => v / dl);
    const char = this.charOf(p);
    if (p.role === 'killer') {
      if (p.carrying) return;
      if (t < p.diveUntil) return; // a diving fin can't hit or use abilities
      if (m.a === 'attack' && this.ready(p, 'attack', t) && t > p.recoverUntil) {
        p.cds.attack = t + C.ATTACK_COOLDOWN;
        this.broadcastNear(p.pos, { t: 'ev', e: 'swing', id: p.id });
        const target = this.findTarget(p, d, C.ATTACK_RANGE + 1.5);
        if (target) this.hitSurvivor(p, target, t);
      } else if (m.a === 'lunge' && char === 'redblob' && this.ready(p, 'lunge', t)) {
        p.cds.lunge = t + C.LUNGE_COOLDOWN; p.lungeUntil = t + C.LUNGE_TIME; p.lungeHit = false; p.lungeDir = d;
        this.broadcastNear(p.pos, { t: 'ev', e: 'lunge', id: p.id });
      } else if (m.a === 'dive' && char === 'shark' && this.ready(p, 'dive', t)) {
        p.cds.dive = t + C.DIVE_COOLDOWN; p.diveUntil = t + C.DIVE_TIME;
        this.broadcastNear(p.pos, { t: 'ev', e: 'dive', id: p.id });
      } else if (m.a === 'sonar' && char === 'shark' && this.ready(p, 'sonar', t)) {
        p.cds.sonar = t + C.SONAR_COOLDOWN; p.sonarUntil = t + C.SONAR_TIME;
        this.broadcastNear(p.pos, { t: 'ev', e: 'sonar', id: p.id, p: p.pos.map(r1) });
      } else if (m.a === 'beam' && char === 'alien' && this.ready(p, 'beam', t)) {
        p.cds.beam = t + C.BEAM_COOLDOWN; this.tractorBeam(p, d, t);
      } else if (m.a === 'warp' && char === 'alien' && this.ready(p, 'warp', t)) {
        if (p.warpMark && t < p.warpMark.until) {
          const from = p.pos.slice(); this.teleport(p, p.warpMark.pos); p.warpMark = null; p.cds.warp = t + C.WARP_COOLDOWN;
          this.broadcastNear(from, { t: 'ev', e: 'warp', id: p.id, from: from.map(r1), to: p.pos.map(r1) });
          this.broadcastNear(p.pos, { t: 'ev', e: 'warp', id: p.id, from: from.map(r1), to: p.pos.map(r1) });
        } else {
          p.warpMark = { pos: p.pos.slice(), until: t + C.WARP_MARK_TIME }; p.cds.warp = t + 0.5;
          this.broadcastNear(p.pos, { t: 'ev', e: 'warpMark', id: p.id, p: p.pos.map(r1) });
        }
      }
      return;
    }
    if (p.health > H.injured) return; // downed/hooked etc. can't use abilities
    if (m.a === 'bubble' && char === 'blueblob' && this.ready(p, 'bubble', t)) {
      p.cds.bubble = t + C.BUBBLE_COOLDOWN;
      const o = [p.pos[0] + d[0] * 1.5, p.pos[1] + 3, p.pos[2] + d[2] * 1.5];
      this.projectiles.push({ id: this.nextProj++, owner: p.id, o, d, pos: o.slice(), born: t });
      this.broadcastNear(p.pos, { t: 'ev', e: 'bubbleShot', id: p.id });
    } else if (m.a === 'slide' && char === 'aquabot' && this.ready(p, 'slide', t)) {
      p.cds.slide = t + C.SLIDE_COOLDOWN; p.slideUntil = t + C.SLIDE_TIME; p.slideHit = false;
      this.broadcastNear(p.pos, { t: 'ev', e: 'slide', id: p.id });
    } else if (m.a === 'block' && char === 'aquabot' && this.ready(p, 'block', t)) {
      p.cds.block = t + C.BLOCK_COOLDOWN; p.blockUntil = t + C.BLOCK_TIME;
      this.broadcastNear(p.pos, { t: 'ev', e: 'block', id: p.id });
    } else if (m.a === 'shell' && char === 'shelly' && this.ready(p, 'shell', t)) {
      p.cds.shell = t + C.SHELL_COOLDOWN; p.shellUntil = t + C.SHELL_TIME; p.work = null;
      this.broadcastNear(p.pos, { t: 'ev', e: 'shell', id: p.id });
    } else if (m.a === 'healb' && char === 'shelly' && this.ready(p, 'healb', t)) {
      p.cds.healb = t + C.HEALB_COOLDOWN;
      const friend = this.findFriend(p, d);
      if (friend || p.health === H.healthy) {
        const o = [p.pos[0] + d[0] * 1.5, p.pos[1] + 3, p.pos[2] + d[2] * 1.5];
        this.projectiles.push({ id: this.nextProj++, kind: 1, owner: p.id, o, d, pos: o.slice(), born: t });
        this.broadcastNear(p.pos, { t: 'ev', e: 'healThrow', id: p.id });
      } else { // nobody hurt to aim at: Shelly heals herself, more slowly
        p.healOver = { until: t + C.HEALB_SELF_TIME + 0.2, rate: 1 / C.HEALB_SELF_TIME }; p.heal = 0;
        this.broadcastNear(p.pos, { t: 'ev', e: 'healSelf', id: p.id });
      }
    } else if (m.a === 'puffup' && char === 'puff' && this.ready(p, 'puffup', t)) {
      p.cds.puffup = t + C.PUFF_COOLDOWN; p.puffUntil = t + C.PUFF_TIME; p.puffHit = {};
      this.broadcastNear(p.pos, { t: 'ev', e: 'puffUp', id: p.id });
    } else if (m.a === 'bounce' && char === 'puff' && this.ready(p, 'bounce', t)) {
      p.cds.bounce = t + C.BOUNCE_COOLDOWN; p.lastTp = 0;
      this.sendTo(p, { t: 'ev', e: 'bounceGo', id: p.id });
      this.broadcastNear(p.pos, { t: 'ev', e: 'bounce', id: p.id });
    }
  }
  // Alien's Tractor Beam: a straight green beam; the first survivor in it (with clear line of sight) is pulled toward him.
  tractorBeam(k, d, t) {
    const eye = [k.pos[0], k.pos[1] + 3.5, k.pos[2]];
    const wall = rayDist(eye, d, C.BEAM_RANGE);
    let best = null, bd = 1e9;
    for (const s of this.players.values()) {
      if (s.role !== 'survivor' || !s.inRound || s.health > H.injured) continue;
      const c = [s.pos[0], s.pos[1] + 2.5, s.pos[2]];
      const along = (c[0] - eye[0]) * d[0] + (c[1] - eye[1]) * d[1] + (c[2] - eye[2]) * d[2];
      if (along < 0 || along > wall) continue;
      const end = eye.map((v, i) => v + d[i] * Math.min(wall, C.BEAM_RANGE));
      if (segPointDist(eye, end, c) > C.BEAM_WIDTH) continue;
      if (along < bd) { bd = along; best = s; }
    }
    const end = best ? [best.pos[0], best.pos[1] + 2.5, best.pos[2]] : eye.map((v, i) => v + d[i] * wall);
    if (best && t < best.shellUntil) {
      this.broadcastNear(k.pos, { t: 'ev', e: 'beam', id: k.id, a: eye.map(r1), b: end.map(r1), hit: 0, bounce: best.id });
      return;
    }
    if (best) {
      const dx = k.pos[0] - best.pos[0], dz = k.pos[2] - best.pos[2], dd = Math.hypot(dx, dz) || 1;
      let pull = Math.min(C.BEAM_PULL, Math.max(0, dd - 3)); // never pull closer than 3 studs
      const dir = [dx / dd, 0, dz / dd];
      const from = [best.pos[0], best.pos[1] + 1.5, best.pos[2]];
      pull = Math.min(pull, Math.max(0, rayDist(from, dir, pull + 1.5) - 1.5)); // stop short of walls
      const to = [best.pos[0] + dir[0] * pull, best.pos[1], best.pos[2] + dir[2] * pull];
      best.slowUntil = t + C.BEAM_SLOW_TIME; best.slowMul = C.BEAM_SLOW; best.work = null;
      if (pull > 0.3) { best.lastPull = t; this.teleport(best, to); }
      this.broadcastNear(k.pos, { t: 'ev', e: 'beam', id: k.id, a: eye.map(r1), b: end.map(r1), hit: best.id, pull: r1(pull) });
    } else this.broadcastNear(k.pos, { t: 'ev', e: 'beam', id: k.id, a: eye.map(r1), b: end.map(r1), hit: 0 });
  }
  // Shelly's heal bubble target: a hurt friend roughly in front of her, in sight.
  findFriend(p, d) {
    let best = null, bd = 1e9;
    for (const s of this.players.values()) {
      if (s === p || s.role !== 'survivor' || !s.inRound || (s.health !== H.injured && s.health !== H.downed)) continue;
      const dx = s.pos[0] - p.pos[0], dz = s.pos[2] - p.pos[2], dd = Math.hypot(dx, dz);
      if (dd > C.HEALB_SPEED * C.HEALB_MAX_LIFE || (dd > 2 && (dx * d[0] + dz * d[2]) / dd < 0.6)) continue;
      if (!lineClear([p.pos[0], p.pos[1] + 2.5, p.pos[2]], [s.pos[0], s.pos[1] + 2.5, s.pos[2]])) continue;
      if (dd < bd) { bd = dd; best = s; }
    }
    return best;
  }
  findTarget(k, d, range) {
    let best = null, bd = 1e9;
    for (const s of this.players.values()) {
      if (s.role !== 'survivor' || !s.inRound || s.health > H.injured) continue;
      const dx = s.pos[0] - k.pos[0], dz = s.pos[2] - k.pos[2], dd = Math.hypot(dx, dz);
      if (dd > range || Math.abs(s.pos[1] - k.pos[1]) > 5) continue;
      const dot = dd < 1.5 ? 1 : (dx * d[0] + dz * d[2]) / dd;
      if (dot < C.ATTACK_ANGLE_DOT) continue;
      if (!lineClear([k.pos[0], k.pos[1] + 2.5, k.pos[2]], [s.pos[0], s.pos[1] + 2.5, s.pos[2]])) continue;
      if (dd < bd) { bd = dd; best = s; }
    }
    return best;
  }
  hitSurvivor(k, s, t) {
    if (t < s.blockUntil) { // AquaBot block!
      s.blockUntil = 0;
      k.stunUntil = t + C.BLOCK_STUN_TIME; k.lungeUntil = 0;
      s.boostUntil = t + C.BLOCK_SPEED_TIME; s.boostMul = C.BLOCK_SPEED_MULT;
      this.broadcastNear(s.pos, { t: 'ev', e: 'blocked', id: s.id, k: k.id });
      return;
    }
    if (t < s.shellUntil) { // Shelly's shell: the hit bounces off and the killer wobbles (slowed)
      k.lungeUntil = 0; k.recoverUntil = t + C.SHELL_BOUNCE_SLOW_TIME;
      this.broadcastNear(s.pos, { t: 'ev', e: 'shellBounce', id: s.id, k: k.id });
      return;
    }
    if (t < s.puffUntil) { this.puffKnock(s, k, t); return; } // poking a puffed-up pufferfish
    s.healOver = null;
    s.health = s.health === H.healthy ? H.injured : H.downed; s.heal = 0;
    if (s.health === H.downed) { s.shellUntil = 0; s.puffUntil = 0; }
    if (s.health === H.injured) { s.boostUntil = t + C.HIT_BOOST_TIME; s.boostMul = C.HIT_SPEED_BOOST; }
    else { s.boostUntil = 0; s.blockUntil = 0; s.slideUntil = 0; }
    k.recoverUntil = t + C.HIT_RECOVERY_TIME; k.lungeUntil = 0;
    this.broadcastNear(s.pos, { t: 'ev', e: 'hit', id: s.id, k: k.id, h: HEALTH[s.health] });
  }
  puffKnock(s, k, t) {
    s.puffHit[k.id] = 1;
    const dx = k.pos[0] - s.pos[0], dz = k.pos[2] - s.pos[2], dd = Math.hypot(dx, dz) || 1;
    const dir = [dx / dd, 0, dz / dd], from = [k.pos[0], k.pos[1] + 2, k.pos[2]];
    const push = Math.max(0, Math.min(C.PUFF_KNOCK, rayDist(from, dir, C.PUFF_KNOCK + 2) - 2));
    k.stunUntil = t + C.PUFF_STUN; k.lungeUntil = 0;
    if (k.carrying) this.dropCarried(k, true);
    this.teleport(k, [k.pos[0] + dir[0] * push, k.pos[1], k.pos[2] + dir[2] * push]);
    this.broadcastNear(s.pos, { t: 'ev', e: 'puffKnock', id: s.id, k: k.id });
  }
  onPress(p, t) {
    if (this.phase !== 'round' || !p.inRound || t < p.stunUntil || t < p.diveUntil) return;
    if (p.role === 'killer') {
      if (p.carrying) {
        const hi = this.nearestHook(p.pos, C.HOOK_RANGE);
        if (hi >= 0) this.hookSurvivor(p, hi, t); else this.dropCarried(p, false);
      } else {
        let best = null, bd = C.PICKUP_RANGE;
        for (const s of this.players.values()) if (s.role === 'survivor' && s.health === H.downed && dist3(s.pos, p.pos) < bd) { bd = dist3(s.pos, p.pos); best = s; }
        if (best) {
          best.health = H.carried; best.carriedBy = p.id; best.wiggle = 0; best.heal = 0; p.carrying = best.id;
          this.broadcastNear(p.pos, { t: 'ev', e: 'pickup', id: best.id, k: p.id });
        }
      }
    } else if (p.health === H.carried) {
      if (t - (p.lastWiggle || 0) > 0.07) { p.lastWiggle = t; p.wiggle += C.WIGGLE_PER_PRESS; }
    }
  }
  nearestHook(pos, range) {
    let bi = -1, bd = range;
    this.hooks.forEach((h, i) => { const d = dist3(h.pos, pos); if (!h.occ && d < bd) { bd = d; bi = i; } });
    return bi;
  }
  hookSurvivor(k, hi, t) {
    const s = this.players.get(k.carrying); k.carrying = 0; if (!s) return;
    s.carriedBy = 0; s.hookCount++; s.hookIdx = hi; this.hooks[hi].occ = s.id;
    const hp = this.hooks[hi].pos;
    s.pos = [hp[0], hp[1] + 0.5, hp[2]];
    if (s.hookCount >= 3) { s.health = H.hooked; s.hookStage = 3; s.hookTimer = t + 2.5; }
    else { s.health = H.hooked; s.hookStage = s.hookCount; s.hookTimer = t + C.HOOK_STAGE_TIME; }
    this.teleport(s, s.pos);
    this.broadcast({ t: 'ev', e: 'hooked', id: s.id, name: s.name, stage: s.hookStage });
  }
  dropCarried(k, wiggledFree) {
    const s = this.players.get(k.carrying); k.carrying = 0; if (!s) return;
    s.carriedBy = 0;
    const back = [k.pos[0] - Math.sin(k.ry) * 1.5, k.pos[1], k.pos[2] - Math.cos(k.ry) * 1.5];
    s.health = wiggledFree ? H.injured : H.downed; s.wiggle = 0;
    this.teleport(s, back);
    if (wiggledFree) { k.stunUntil = now() + C.WIGGLE_FREE_STUN; s.boostUntil = now() + C.HIT_BOOST_TIME; s.boostMul = C.HIT_SPEED_BOOST; }
    this.broadcastNear(k.pos, { t: 'ev', e: wiggledFree ? 'wiggleFree' : 'drop', id: s.id, k: k.id });
  }
  unhook(s, by) {
    const h = this.hooks[s.hookIdx]; if (h) h.occ = 0;
    const face = (HOOK_SPOTS[s.hookIdx] || {}).face || 0;
    s.hookIdx = -1; s.hookStage = 0; s.health = H.injured;
    const pos = [h.pos[0] + Math.sin(face) * 2.5, h.pos[1] + 0.5, h.pos[2] + Math.cos(face) * 2.5];
    this.teleport(s, pos);
    s.boostUntil = now() + C.HIT_BOOST_TIME; s.boostMul = C.HIT_SPEED_BOOST;
    this.broadcast({ t: 'ev', e: 'unhooked', id: s.id, name: s.name, by: by.name });
  }
  sacrifice(s) {
    if (s.hookIdx >= 0) this.hooks[s.hookIdx].occ = 0;
    s.hookIdx = -1; s.health = H.dead; s.hookStage = 0;
    this.broadcast({ t: 'ev', e: 'sacrificed', id: s.id, name: s.name, pos: s.pos.map(r1) });
    const round = this.round;
    s.toLobbyAt = now() + 3.5; s.toLobbyRound = round;
  }

  // ---------- round flow ----------
  setPhase(ph, dur) { this.phase = ph; this.phaseEnd = now() + dur; this.broadcast({ t: 'phase', ph, tl: dur, round: this.round, result: this.result }); }
  spawnFor(p, i) {
    const ov = process.env[p.role === 'killer' ? 'DEMO_KILLER_SPAWN' : 'DEMO_SURVIVOR_SPAWN']; // demo recording only
    if (ov) { const [x, y, z] = ov.split(',').map(Number); return [x + i * 4, y, z]; }
    if (p.role === 'killer') {
      const s = KILLER_SPAWNS[i % KILLER_SPAWNS.length], a = i * 2.1, r = i ? 5 : 0;
      return [s.x + Math.cos(a) * r, s.y + 1, s.z + Math.sin(a) * r];
    }
    const s = SURVIVOR_SPAWNS[i % SURVIVOR_SPAWNS.length], k = Math.floor(i / SURVIVOR_SPAWNS.length);
    const a = k * 2.39996, r = k ? 2 + (k % 6) * 1.3 : 0;
    return [s.x + Math.cos(a) * r, s.y + 1, s.z + Math.sin(a) * r];
  }
  startRound() {
    this.round++; this.resetMap(); this.result = null;
    const list = [...this.players.values()];
    const nk = killerCount(list.length);
    list.sort((a, b) => (b.malice - a.malice) || (Math.random() - 0.5));
    if (process.env.FORCE_KILLER) list.sort((a, b) => (b.name === process.env.FORCE_KILLER) - (a.name === process.env.FORCE_KILLER)); // demo recording only
    list.forEach((p, i) => {
      p.role = i < nk ? 'killer' : 'survivor'; p.inRound = true; p.played = true;
      p.health = H.healthy; p.hookCount = 0; p.hookStage = 0; p.hookIdx = -1; p.carrying = 0; p.carriedBy = 0; p.wiggle = 0; p.heal = 0;
      p.shellUntil = p.puffUntil = p.diveUntil = p.sonarUntil = 0; p.healOver = null; p.warpMark = null; p.lastPull = 0;
      p.cds = {}; p.stunUntil = p.blindUntil = p.slowUntil = p.boostUntil = p.blockUntil = p.slideUntil = p.lungeUntil = p.recoverUntil = 0;
      p.char = this.charOf(p);
    });
    let ki = 0, si = 0;
    for (const p of list) this.teleport(p, this.spawnFor(p, p.role === 'killer' ? ki++ : si++));
    this.setPhase('round', C.ROUND_TIME);
    for (const p of list) this.sendTo(p, { t: 'role', role: p.role, char: p.char, killers: list.filter(x => x.role === 'killer').map(x => x.name) });
    this.sendRoster();
  }
  endRound(reason) {
    const parts = [...this.players.values()].filter(p => p.inRound);
    const surv = parts.filter(p => p.role === 'survivor');
    const escaped = surv.filter(p => p.health === H.escaped).length;
    const dead = surv.filter(p => p.health === H.dead).length;
    const alive = surv.filter(p => p.health <= H.hooked && p.health !== H.dead).length;
    const saved = escaped + (reason === 'time' ? alive : 0);
    const winner = surv.length === 0 ? 'survivors' : (dead > saved ? 'killers' : saved > dead ? 'survivors' : 'draw');
    for (const p of parts) {
      if (p.role === 'killer') p.malice = 0;
      else p.malice += C.MALICE_PER_ROUND + ((p.health === H.escaped || (reason === 'time' && p.health <= H.hooked)) ? C.MALICE_SURVIVE_BONUS : 0);
    }
    this.result = { winner, reason, escaped, sacrificed: dead, survived: reason === 'time' ? alive : 0, killers: parts.filter(p => p.role === 'killer').map(p => p.name) };
    for (const p of this.players.values()) {
      if (p.carrying) p.carrying = 0;
      p.inRound = false; p.role = 'lobby'; p.health = H.lobby; p.hookIdx = -1; p.carriedBy = 0;
    }
    let i = 0; for (const p of this.players.values()) this.teleport(p, lobbySpot(i++));
    this.projectiles = [];
    this.setPhase('results', C.RESULTS_TIME);
    this.sendRoster();
  }

  tick(dt) {
    const t = now();
    if (this.players.size === 0) return;
    const n = this.players.size;
    if (this.phase === 'waiting') { if (n >= C.MIN_PLAYERS) this.setPhase('intermission', C.INTERMISSION); }
    else if (this.phase === 'intermission') {
      if (n < C.MIN_PLAYERS) this.setPhase('waiting', 0);
      else if (t >= this.phaseEnd) this.startRound();
    } else if (this.phase === 'results') {
      if (t >= this.phaseEnd) this.setPhase(n >= C.MIN_PLAYERS ? 'intermission' : 'waiting', n >= C.MIN_PLAYERS ? C.INTERMISSION : 0);
    } else if (this.phase === 'round') this.tickRound(t, dt);
  }
  tickRound(t, dt) {
    const all = [...this.players.values()].filter(p => p.inRound);
    const killers = all.filter(p => p.role === 'killer');
    const surv = all.filter(p => p.role === 'survivor');
    const inPlay = surv.filter(s => s.health !== H.dead && s.health !== H.escaped);
    if (killers.length === 0) return this.endRound('killers-left');
    if (inPlay.length === 0) return this.endRound('done');
    if (t >= this.phaseEnd) return this.endRound('time');

    for (const s of surv) if (s.toLobbyAt && t >= s.toLobbyAt) { s.toLobbyAt = 0; if (s.health === H.dead) this.teleport(s, lobbySpot(s.id % 40)); }
    // killer: lunge contact, carried positions, wiggle
    for (const k of killers) {
      if (t < k.lungeUntil && !k.lungeHit) {
        for (const s of surv) if (s.health <= H.injured && dist2(s.pos, k.pos) < C.LUNGE_HIT_RADIUS && Math.abs(s.pos[1] - k.pos[1]) < 5) { k.lungeHit = true; this.hitSurvivor(k, s, t); break; }
      }
      if (k.carrying) {
        const s = this.players.get(k.carrying);
        if (!s) { k.carrying = 0; continue; }
        s.pos = [k.pos[0], k.pos[1] + 4.2, k.pos[2]];
        s.wiggle = Math.max(0, s.wiggle + 4 * dt);  // slow automatic progress so nobody is carried forever
        if (s.wiggle >= C.WIGGLE_NEEDED) this.dropCarried(k, true);
      }
      if (k.diveUntil && t >= k.diveUntil) { k.diveUntil = 0; this.broadcastNear(k.pos, { t: 'ev', e: 'diveUp', id: k.id }); }
      if (k.warpMark && t >= k.warpMark.until) { // marker ran out unused
        k.warpMark = null; k.cds.warp = t + C.WARP_EXPIRED_COOLDOWN;
        this.sendTo(k, { t: 'ev', e: 'warpGone', id: k.id });
      }
    }
    // Puff: a killer who comes close while he's puffed up gets knocked back (once per puff)
    for (const s of surv) if (t < s.puffUntil) for (const k of killers)
      if (!s.puffHit[k.id] && dist2(s.pos, k.pos) < C.PUFF_RADIUS && Math.abs(s.pos[1] - k.pos[1]) < 5) this.puffKnock(s, k, t);
    // heal-over-time from Shelly's bubble
    for (const s of surv) if (s.healOver) {
      if (t > s.healOver.until || (s.health !== H.injured && s.health !== H.downed)) { s.healOver = null; continue; }
      s.heal += dt * s.healOver.rate;
      if (s.heal >= 1) { s.heal = 0; s.health--; s.healOver = null; this.broadcastNear(s.pos, { t: 'ev', e: 'healed', id: s.id, h: HEALTH[s.health] }); }
    }
    // AquaBot slide contact
    for (const s of surv) {
      if (s.slideUntil && t < s.slideUntil && !s.slideHit) {
        for (const k of killers) if (!(t < k.diveUntil) && dist2(s.pos, k.pos) < C.SLIDE_HIT_RADIUS && Math.abs(s.pos[1] - k.pos[1]) < 5) {
          s.slideHit = true; k.stunUntil = t + C.SLIDE_STUN_TIME; k.lungeUntil = 0;
          if (k.carrying) this.dropCarried(k, true);
          this.broadcastNear(s.pos, { t: 'ev', e: 'slideStun', id: s.id, k: k.id });
          break;
        }
      } else if (s.slideUntil && t >= s.slideUntil) {
        if (!s.slideHit) { s.slowUntil = t + C.SLIDE_MISS_SLOW_TIME; s.slowMul = C.SLIDE_MISS_SLOW; }
        s.slideUntil = 0;
      }
    }
    // projectiles: fly straight at a steady speed with no max range; each tick the path segment is swept
    // against the map collision (pop on walls) and against killers (hit = bubble on the face).
    this.projectiles = this.projectiles.filter(pr => {
      const age = t - pr.born, prev = pr.pos;
      const next = pr.o.map((v, i) => v + pr.d[i] * (pr.kind === 1 ? C.HEALB_SPEED : C.BUBBLE_SPEED) * age);
      const segLen = Math.hypot(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]);
      const wall = segLen > 0 ? rayDist(prev, pr.d, segLen) : segLen;
      const end = wall < segLen ? prev.map((v, i) => v + pr.d[i] * wall) : next;
      if (pr.kind === 1) {
        for (const o of surv) {
          if (o.id === pr.owner || (o.health !== H.injured && o.health !== H.downed)) continue;
          if (segPointDist(prev, end, [o.pos[0], o.pos[1] + 2.5, o.pos[2]]) < C.HEALB_RADIUS) {
            o.healOver = { until: t + C.HEALB_FRIEND_TIME + 0.2, rate: 1 / C.HEALB_FRIEND_TIME };
            this.broadcastNear(o.pos, { t: 'ev', e: 'healHit', id: o.id, by: pr.owner });
            return false;
          }
        }
        pr.pos = end;
        if (wall < segLen || age > C.HEALB_MAX_LIFE) { this.broadcastNear(end, { t: 'ev', e: 'pop', p: end.map(r1), heal: 1 }); return false; }
        return true;
      }
      for (const k of killers) {
        if (t < k.diveUntil) continue; // bubbles fly over a diving fin
        const c = [k.pos[0], k.pos[1] + 3, k.pos[2]];
        if (segPointDist(prev, end, c) < C.BUBBLE_RADIUS + 1) {
          k.blindUntil = t + C.BUBBLE_BLIND_TIME; k.slowUntil = t + C.BUBBLE_BLIND_TIME; k.slowMul = C.BUBBLE_SLOW;
          this.broadcastNear(k.pos, { t: 'ev', e: 'bubbled', k: k.id, by: pr.owner });
          return false;
        }
      }
      pr.pos = end;
      if (wall < segLen || age > C.BUBBLE_MAX_LIFE) { this.broadcastNear(end, { t: 'ev', e: 'pop', p: end.map(r1) }); return false; }
      return true;
    });
    // hooks
    for (const s of surv) if (s.health === H.hooked && t >= s.hookTimer) {
      if (s.hookStage === 1) { s.hookStage = 2; s.hookTimer = t + C.HOOK_STAGE_TIME; this.broadcast({ t: 'ev', e: 'stage2', id: s.id, name: s.name }); }
      else this.sacrifice(s);
    }
    // survivor hold-interactions: unhook > heal > pump > gate
    const pumpScale = Math.max(1, Math.sqrt(surv.length / 4));
    const helpers = this.pumps.map(() => 0);
    for (const s of surv) {
      s.work = null;
      if (!s.hold || s.health > H.injured || t < s.slideUntil || t < s.shellUntil || t < s.puffUntil) continue;
      let target = null;
      for (const o of surv) if (o !== s && o.health === H.hooked && o.hookStage < 3 && dist3(o.pos, s.pos) < C.INTERACT_RANGE + 1.5) { target = o; break; }
      if (target) {
        s.unhookProg = (s.unhookTarget === target.id ? s.unhookProg : 0) + dt / C.UNHOOK_TIME; s.unhookTarget = target.id;
        s.work = { k: 'unhook', v: Math.min(1, s.unhookProg) };
        if (s.unhookProg >= 1) { s.unhookProg = 0; this.unhook(target, s); }
        continue;
      }
      s.unhookProg = 0;
      for (const o of surv) if (o !== s && (o.health === H.downed || o.health === H.injured) && dist3(o.pos, s.pos) < C.INTERACT_RANGE) { target = o; break; }
      if (target) {
        target.heal += dt / C.HEAL_TIME; s.work = { k: 'heal', v: Math.min(1, target.heal) };
        if (target.heal >= 1) { target.heal = 0; target.health--; this.broadcastNear(target.pos, { t: 'ev', e: 'healed', id: target.id, h: HEALTH[target.health] }); }
        continue;
      }
      let pi = -1, bd = C.INTERACT_RANGE + 1;
      this.pumps.forEach((pp, i) => { const d = dist3(pp.pos, s.pos); if (pp.prog < 1 && d < bd) { bd = d; pi = i; } });
      if (pi >= 0 && helpers[pi] < C.PUMP_MAX_HELPERS) { helpers[pi]++; s.work = { k: 'pump', i: pi }; continue; }
      if (this.gatesPowered()) {
        this.gates.forEach((g, i) => {
          if (!s.work && g.prog < 1 && dist3(g.pos, s.pos) < C.INTERACT_RANGE + 2) {
            g.prog = Math.min(1, g.prog + dt / C.GATE_OPEN_TIME); s.work = { k: 'gate', v: g.prog };
            if (g.prog >= 1) this.broadcast({ t: 'ev', e: 'gateOpen', i });
          }
        });
      }
    }
    this.pumps.forEach((pp, i) => {
      if (!helpers[i] || pp.prog >= 1) return;
      pp.prog = Math.min(1, pp.prog + dt * Math.pow(helpers[i], 0.8) / (C.PUMP_TIME * pumpScale));
      if (pp.prog >= 1) { this.broadcast({ t: 'ev', e: 'pumpDone', i, left: Math.max(0, C.PUMPS_NEEDED - this.pumpsDone()) }); if (this.gatesPowered()) this.broadcast({ t: 'ev', e: 'gatesPowered' }); }
    });
    for (const s of surv) if (s.work && s.work.k === 'pump') s.work.v = this.pumps[s.work.i].prog;
    // escapes
    for (const s of surv) if (s.health <= H.injured) for (const g of this.gates) if (g.prog >= 1 && dist2(g.pos, s.pos) < C.ESCAPE_RADIUS && Math.abs(g.pos[1] - s.pos[1]) < 5) {
      s.health = H.escaped; this.broadcast({ t: 'ev', e: 'escaped', id: s.id, name: s.name });
      this.teleport(s, lobbySpot(s.id % 40)); break;
    }
  }

  // ---------- snapshots ----------
  flagsOf(p, t) {
    let f = 0;
    if (t < p.stunUntil) f |= F.STUN; if (t < p.blindUntil) f |= F.BLIND; if (t < p.blockUntil) f |= F.BLOCK;
    if (t < p.slideUntil) f |= F.SLIDE; if (t < p.lungeUntil) f |= F.LUNGE; if (p.carrying) f |= F.CARRYING;
    if (t < p.boostUntil) f |= F.BOOST; if (t < p.slowUntil || t < p.recoverUntil) f |= F.SLOW; if (p.work) f |= F.WORK;
    if (p.moving) f |= F.MOVING; if (p.sprint) f |= F.SPRINT; if (p.aiming) f |= F.AIM;
    if (t < p.shellUntil) f |= F.SHELL; if (p.healOver) f |= F.HEALING; if (t < p.puffUntil) f |= F.PUFF; if (p.warpMark) f |= F.WARPMARK; if (t < p.diveUntil) f |= F.DIVE;
    return f;
  }
  broadcastNear(pos, msg) {
    const s = JSON.stringify(msg);
    for (const p of this.players.values()) if (dist3(p.pos, pos) < C.INTEREST_RADIUS) this.sendTo(p, s);
  }
  sendSnapshots() {
    if (!this.players.size) return;
    const t = now(), tm = Math.round((t - this.t0) * 1000);
    const list = [...this.players.values()];
    const rows = new Map(list.map(p => [p.id, [p.id, r2(p.pos[0]), r2(p.pos[1]), r2(p.pos[2]), r2(p.ry), this.flagsOf(p, t), p.health, p.char || this.charOf(p), p.carriedBy || 0]]));
    const common = {
      t: 's', tm, ph: this.phase, tl: Math.max(0, Math.round((this.phaseEnd - t) * 10) / 10), n: list.length,
      pumps: this.pumps.map(p => r2(p.prog)), gates: this.gates.map(g => r2(g.prog)), hooks: this.hooks.map(h => h.occ),
      pr: this.projectiles.map(pr => [pr.id, r1(pr.pos[0]), r1(pr.pos[1]), r1(pr.pos[2]), r2(pr.d[0]), r2(pr.d[1]), r2(pr.d[2]), pr.kind || 0]),
    };
    for (const p of list) {
      const near = [];
      for (const o of list) {
        if (o === p) continue;
        if (dist3(o.pos, p.pos) < C.INTEREST_RADIUS || o.id === p.carrying || o.id === p.carriedBy) near.push(rows.get(o.id));
      }
      if (near.length > 60) { near.sort((a, b) => Math.hypot(a[1] - p.pos[0], a[3] - p.pos[2]) - Math.hypot(b[1] - p.pos[0], b[3] - p.pos[2])); near.length = 60; }
      let rv;
      if (p.role === 'killer' && t < p.sonarUntil) {
        rv = [];
        for (const o of list) if (o.role === 'survivor' && o.inRound && o.health <= H.hooked && dist3(o.pos, p.pos) < C.SONAR_RADIUS) rv.push([o.id, r1(o.pos[0]), r1(o.pos[1]), r1(o.pos[2]), o.char || this.charOf(o)]);
      }
      const cds = {}; for (const k in p.cds) if (p.cds[k] > t) cds[k] = r1(p.cds[k] - t);
      const me = {
        role: p.role, char: p.char || this.charOf(p), h: p.health, f: this.flagsOf(p, t), cds,
        hs: p.hookStage, ht: p.health === H.hooked ? r1(Math.max(0, p.hookTimer - t)) : 0, hc: p.hookCount,
        w: p.work ? [p.work.k, r2(p.work.v || 0)] : null, wig: p.health === H.carried ? r2(p.wiggle / C.WIGGLE_NEEDED) : 0,
        boost: t < p.boostUntil ? p.boostMul : 1, slow: (t < p.slowUntil ? p.slowMul : 1) * (t < p.recoverUntil ? C.HIT_RECOVERY_SLOW : 1) * (t < p.puffUntil ? C.PUFF_SELF_SLOW : 1),
        rv, wm: p.warpMark ? [...p.warpMark.pos.map(r1), r1(p.warpMark.until - t)] : null, hp: p.healOver ? r2(p.heal) : 0,
        carry: p.carrying, cb: p.carriedBy, mal: p.malice, pos: (p.health === H.carried || p.health === H.hooked) ? p.pos.map(r2) : null,
      };
      this.sendTo(p, JSON.stringify({ ...common, me, pl: near }));
    }
  }
  sendRoster() {
    if (!this.players.size) return;
    const list = [...this.players.values()].map(p => [p.id, p.name, p.role, p.char || this.charOf(p), p.health, p.hookCount, p.hookStage, p.malice]);
    this.broadcast({ t: 'roster', list, code: this.code, kind: this.kind, ph: this.phase });
  }
}
export { HEALTH, H };
