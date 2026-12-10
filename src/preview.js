// Offline preview renderer for turntable clips and stills (tools/capture.mjs drives it).
// ?mode=hook&hook=HookSpot_01  -> turntable around a hook with a hooked survivor
// ?mode=still&x=..&y=..&z=..&tx=..&ty=..&tz=..  -> camera still
import * as THREE from 'three';
import { makeRenderer } from './render.js';
import { World } from './world.js';
import { loadCharacters, Character } from './characters.js';
import { HOOK_SPOTS, LOBBY } from '../shared/mapdata.js';
import { Effects } from './effects.js';
const q = new URLSearchParams(location.search);
const canvas = document.getElementById('c');
const W = +q.get('w') || 1280, Hh = +q.get('h') || 720;
canvas.width = W; canvas.height = Hh;
const { renderer, scene, camera } = makeRenderer(canvas);
renderer.setPixelRatio(1); renderer.setSize(W, Hh, false); camera.aspect = W / Hh; camera.updateProjectionMatrix();
const world = new World(scene);
await world.load(); await loadCharacters();
const chars = [];
const fx = new Effects(scene); window.__camera = camera;
let events = [];
let setup = () => {};
const mode = q.get('mode') || 'hook';
if (mode === 'hook') {
  const hs = HOOK_SPOTS.find(h => h.name === (q.get('hook') || 'HookSpot_01')) || HOOK_SPOTS[0];
  const hi = HOOK_SPOTS.indexOf(hs);
  world.applyState({ hooks: HOOK_SPOTS.map((_, i) => i === hi && q.get('occ') !== '0' ? 1 : 0) });
  if (q.get('occ') !== '0') {
    const c = new Character(q.get('char') || 'blueblob'); c.root.position.set(hs.x, hs.y + 1.3, hs.z); c.root.rotation.y = hs.face; scene.add(c.root); chars.push(c);
  }
  const R = +q.get('r') || 13;
  if (q.get('goo') !== '0') events.push({ t: 0.5, fn: () => fx.gooSplat(new THREE.Vector3(hs.x, hs.y + 3.5, hs.z), hs.y, hs.face) });
  if (q.get('goo2')) events.push({ t: +q.get('goo2'), fn: () => fx.gooSplat(new THREE.Vector3(hs.x, hs.y + 3.5, hs.z), hs.y, hs.face) });
  // turntable: the hook (and the survivor on it) spins; the camera stays in front, in the open room
  const hk = world.hooks[hi];
  const camA = hs.face + (+q.get('cam') || 0);
  setup = (t) => {
    const spin = t * (Math.PI * 2 / 6) * (+q.get('spin') || 1);
    hk.g.rotation.y = hs.face + spin;
    for (const c of chars) c.root.rotation.y = hs.face + spin;
    // keep the camera inside the room
    const o = new THREE.Vector3(hs.x, hs.y + 6, hs.z), dir = new THREE.Vector3(Math.sin(camA), 0, Math.cos(camA));
    const hit = world.bvh.raycastFirst(new THREE.Ray(o, dir), THREE.DoubleSide, 0, R);
    const rr = hit ? Math.max(6, hit.distance - 1) : R;
    camera.position.copy(o).addScaledVector(dir, rr);
    camera.lookAt(hs.x, hs.y + 4.4, hs.z);
  };
} else if (mode === 'lineup') {
  // ?mode=lineup&chars=alien,shelly,puff&flags=0,4096,16384&move=0,1,0 -> characters side by side on the lobby island
  const ids = (q.get('chars') || 'redblob,alien,blueblob,aquabot,shelly,puff').split(',');
  const fl = (q.get('flags') || '').split(',').map(Number), mv = (q.get('move') || '').split(',').map(Number);
  const gap = +q.get('gap') || 7;
  ids.forEach((id, i) => { const c = new Character(id); c.root.position.set(LOBBY.x + (i - (ids.length - 1) / 2) * gap, LOBBY.y + 0.6, LOBBY.z + 8); c.root.rotation.y = +q.get('ry') || 0; c.pf = fl[i] || 0; c.pm = !!mv[i]; scene.add(c.root); chars.push(c); });
  const dist = +q.get('dist') || ids.length * gap * 0.9 + 6;
  setup = (t) => { camera.position.set(LOBBY.x, LOBBY.y + 6, LOBBY.z + 8 + dist); camera.lookAt(LOBBY.x, LOBBY.y + 3, LOBBY.z + 8); if (q.get('spin')) for (const c of chars) c.root.rotation.y = t * 1.2; };
} else {
  setup = () => { camera.position.set(+q.get('x'), +q.get('y'), +q.get('z')); camera.lookAt(+q.get('tx'), +q.get('ty'), +q.get('tz')); };
}
window.renderFrame = (t) => {
  world.update(1 / 30, t);
  events = events.filter(e => { if (t >= e.t) { e.fn(); return false; } return true; });
  fx.update(1 / 30);
  for (const c of chars) c.update(1 / 30, mode === 'lineup' ? { moving: c.pm, health: 0, flags: c.pf } : { moving: false, health: 4, flags: 0 });
  setup(t); renderer.render(scene, camera);
  return true;
};
window.renderFrame(0);
window.READY = true;
