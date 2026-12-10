// Tiny synthesized sounds (no files): heartbeat terror radius, squish, pop, bubble shot, boing, chimes.
let ctx = null, master = null;
export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = 0.7; master.connect(ctx.destination); } catch { ctx = null; }
}
function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
function tone(type, f0, f1, dur, vol = 0.3, delay = 0) {
  if (!ctx) return; const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  env(g, t, 0.01, vol, dur); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, vol, freq, q = 1, delay = 0) {
  if (!ctx) return; const t = ctx.currentTime + delay;
  const b = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(); s.buffer = b; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); env(g, t, 0.005, vol, dur); s.connect(f); f.connect(g); g.connect(master); s.start(t);
}
export const sfx = {
  heartbeat(vol) { tone('sine', 70, 40, 0.18, 0.6 * vol); tone('sine', 60, 35, 0.2, 0.45 * vol, 0.22); },
  squish() { tone('sine', 420, 90, 0.22, 0.35); noise(0.18, 0.25, 900, 2); tone('triangle', 180, 60, 0.3, 0.2, 0.05); },
  pop() { tone('sine', 900, 1800, 0.06, 0.25); noise(0.05, 0.15, 3000, 3); },
  bubbleShot() { tone('sine', 300, 1200, 0.18, 0.25); tone('sine', 600, 1600, 0.12, 0.12, 0.05); },
  boing() { tone('square', 200, 520, 0.25, 0.12); tone('sine', 520, 300, 0.3, 0.2, 0.1); },
  swing() { noise(0.15, 0.2, 600, 0.8); },
  chime() { [660, 880, 1320].forEach((f, i) => tone('sine', f, f, 0.35, 0.15, i * 0.09)); },
  alarm() { [520, 390, 520, 390].forEach((f, i) => tone('triangle', f, f, 0.18, 0.15, i * 0.2)); },
  lunge() { tone('sawtooth', 120, 60, 0.4, 0.15); noise(0.35, 0.2, 300, 0.7); },
  whoosh() { noise(0.4, 0.2, 1200, 0.6); },
};
// call every frame with distance to the nearest killer (survivors only)
let nextBeat = 0;
export function heartbeat(dist, radius, now) {
  if (!ctx || dist > radius) return 0;
  const k = 1 - dist / radius; // 0 far -> 1 close
  if (now >= nextBeat) { sfx.heartbeat(0.25 + k * 0.75); nextBeat = now + (1.15 - k * 0.7); }
  return k;
}

// ---------- Alien chase music: 4 layers that play in sync and fade by distance ----------
// files: public/assets/music/alien-chase-{layer1,layer2,layer3,chase}.ogg (mp3 fallback). Same length, so they stay in sync.
const LAYERS = ['layer1', 'layer2', 'layer3', 'chase'];
const chase = { bufs: null, loading: false, gains: null, srcs: null, level: 0 };
async function loadChase() {
  if (chase.loading || !ctx) return; chase.loading = true;
  const get = async n => {
    for (const ext of ['ogg', 'mp3']) {
      try { const r = await fetch(`./assets/music/alien-chase-${n}.${ext}`); if (!r.ok) continue; return await ctx.decodeAudioData(await r.arrayBuffer()); } catch {}
    }
    return null;
  };
  chase.bufs = await Promise.all(LAYERS.map(get));
}
function startChase() {
  if (!ctx || !chase.bufs || chase.bufs.some(b => !b) || chase.srcs) return;
  const t = ctx.currentTime + 0.05;
  chase.gains = LAYERS.map(() => { const g = ctx.createGain(); g.gain.value = 0; g.connect(master); return g; });
  chase.srcs = chase.bufs.map((b, i) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.connect(chase.gains[i]); s.start(t); return s; });
}
// dist: distance to the nearest Alien (Infinity = none). radius: where layer 1 starts.
export function chaseMusic(dist, radius) {
  if (!ctx) return 0;
  if (!chase.bufs) { loadChase(); return 0; }
  if (dist === Infinity && !chase.srcs) return 0;
  startChase(); if (!chase.gains) return 0;
  const x = dist === Infinity ? 0 : Math.max(0, Math.min(1, 1 - dist / radius)); // 0 far .. 1 touching
  chase.level += (x - chase.level) * 0.08;
  const L = chase.level;
  // layer windows: 1 from the edge, 2 from 30%, 3 from 55%, chase from 78%
  const vols = [L > 0.01 ? Math.min(1, L / 0.15) : 0, Math.max(0, Math.min(1, (L - 0.3) / 0.15)), Math.max(0, Math.min(1, (L - 0.55) / 0.12)), Math.max(0, Math.min(1, (L - 0.78) / 0.1))];
  const t = ctx.currentTime;
  chase.gains.forEach((g, i) => g.gain.setTargetAtTime(vols[i] * 0.55, t, 0.15));
  return L;
}
