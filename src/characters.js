// Character models: Red Blob + Alien (killers); Blue Blob, AquaBot, Shelly, Puff (survivors).
// To add a character: add it to shared/config.js and to DEFS here.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { buildShelly, buildPuff, buildShark } from './procchars.js';

const BASE = import.meta.env.BASE_URL + 'assets/';
export const DEFS = {
  redblob: { file: 'red_blob.glb', scale: 1.45, blob: true, tint: 0xff2a3a, glow: 0xff5a8a, height: 6.6 },
  blueblob: { file: 'blue_blob.glb', scale: 1.0, blob: true, tint: 0x2aa8ff, glow: 0x5af0ff, height: 4.6 },
  aquabot: { file: 'aquabot.glb', scale: 0.9, blob: false, height: 5.2 },
  alien: { file: 'alien.glb', emission: 'alien_emission.png', scale: 1.0, blob: false, glow: 0x6dff5a, height: 6.5, fitHeight: 6.6 },
  shark: { proc: buildShark, scale: 1.0, blob: false, glow: 0x7fc8ff, height: 6.4 },
  shelly: { proc: buildShelly, scale: 1.0, blob: false, glow: 0x5fe8c8, height: 4.4 },
  puff: { proc: buildPuff, scale: 1.0, blob: false, glow: 0xffd23c, height: 4.2 },
};
const cache = {};
const loader = new GLTFLoader();

function blobMaterial(src, def) {
  // translucent glossy candy-glass with an emissive bottom glow (the glow is painted in the emission map)
  const m = new THREE.MeshPhysicalMaterial({
    map: src.map || null, color: src.map ? 0xffffff : def.tint,
    emissiveMap: src.emissiveMap || null, emissive: src.emissiveMap ? 0xffffff : def.glow, emissiveIntensity: src.emissiveMap ? 1.4 : 0.25,
    roughness: 0.08, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.04,
    transparent: true, opacity: 0.72, depthWrite: false, side: THREE.FrontSide,
    sheen: 0.4, sheenColor: new THREE.Color(def.glow), iridescence: 0.25, envMapIntensity: 1.6,
  });
  if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
  return m;
}

export async function loadCharacters(onProgress) {
  const ids = Object.keys(DEFS);
  let done = 0;
  await Promise.all(ids.map(async id => {
    const def = DEFS[id];
    const gltf = def.proc ? { scene: def.proc(), animations: [] } : await loader.loadAsync(BASE + def.file);
    let emis = null;
    if (def.emission) { emis = await new THREE.TextureLoader().loadAsync(BASE + def.emission); emis.flipY = false; emis.colorSpace = THREE.SRGBColorSpace; }
    gltf.scene.traverse(o => {
      if (o.isMesh) {
        o.castShadow = false; o.frustumCulled = false;
        if (def.blob) { o.material = blobMaterial(o.material, def); o.renderOrder = 2; }
        else if (!def.proc) {
          o.material.roughness = Math.min(o.material.roughness, 0.35); o.material.envMapIntensity = 1.2;
          if (emis) { o.material.emissiveMap = emis; o.material.emissive = new THREE.Color(0xffffff); o.material.emissiveIntensity = 1.2; }
        }
      }
    });
    // pick clean animation names (blender exported Idle, Idle.001 etc.)
    const clips = {};
    for (const c of gltf.animations) { const n = c.name.split('.')[0]; if (!clips[n]) clips[n] = c; }
    // recenter: feet at y=0, centered on x/z (the blend files place models off-origin)
    gltf.scene.updateMatrixWorld(true);
    let box = new THREE.Box3().setFromObject(gltf.scene, true);
    if (def.fitHeight) { const h = box.max.y - box.min.y; if (h > 0.01) gltf.scene.scale.multiplyScalar(def.fitHeight / h); gltf.scene.updateMatrixWorld(true); box = new THREE.Box3().setFromObject(gltf.scene, true); }
    const ctr = box.getCenter(new THREE.Vector3());
    const holder = new THREE.Group(); holder.add(gltf.scene); gltf.scene.position.set(-ctr.x, -box.min.y, -ctr.z);
    console.log('[char]', id, 'size', box.getSize(new THREE.Vector3()).toArray().map(v => v.toFixed(2)).join(','));
    cache[id] = { scene: holder, clips, def };
    onProgress && onProgress(++done / ids.length);
  }));
}

// A live character in the world, with animation + state effects.
export class Character {
  constructor(id) {
    const c = cache[id] || cache.blueblob;
    this.id = id; this.def = c.def;
    this.root = new THREE.Group();
    this.model = skeletonClone(c.scene);
    this.model.scale.setScalar(c.def.scale);
    // clone materials so per-player effects don't leak
    this.model.traverse(o => { if (o.isMesh) o.material = o.material.clone(); });
    this.root.add(this.model);
    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    for (const [n, clip] of Object.entries(c.clips)) this.actions[n] = this.mixer.clipAction(clip);
    this.current = null; this.play('Idle');
    this.t = Math.random() * 10;
    // ground glow ring
    const ring = new THREE.Mesh(new THREE.CircleGeometry(1.8 * c.def.scale, 24), new THREE.MeshBasicMaterial({ color: c.def.glow || 0x7fe8ff, transparent: true, opacity: 0.25, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; this.root.add(ring); this.ring = ring;
    this.effects = new THREE.Group(); this.root.add(this.effects);
    this.bubbleFace = null; this.stunStars = null; this.shield = null;
    this.aim = 0; this.recoil = 9;
    if (id === 'blueblob') { this.gun = makeBubbleGun(); this.root.add(this.gun); }
    if (c.def.proc) { this.parts = {}; this.model.traverse(o => { if (o.name) this.parts[o.name] = o; }); }
    this.puff = 0; this.shellK = 0; this.healAura = null;
  }
  shoot() { this.recoil = 0; this.aim = 1; }
  play(name, fade = 0.2) {
    const a = this.actions[name] || this.actions.Idle; if (!a || a === this.current) return;
    a.reset().fadeIn(fade).play(); if (this.current) this.current.fadeOut(fade); this.current = a;
  }
  // state: {moving, sprint, health, flags, lunging, sliding, blocking}
  update(dt, s) {
    this.t += dt;
    const m = this.model; m.rotation.set(0, 0, 0); m.position.set(0, 0, 0);
    const sp = s.moving ? (s.sprint ? 1.5 : 1) : 1;
    this.mixer.timeScale = sp;
    if (this.id === 'blueblob') {
      // Blue Blob's own procedural moves: squash-and-stretch hop walk, aim pose, shoot recoil
      this.play('Idle');
      this.recoil += dt;
      this.aim += ((s.aiming || this.recoil < 0.5) ? 1 : -1) * dt * 7; this.aim = Math.min(1, Math.max(0, this.aim));
      const sc = this.def.scale;
      if (s.moving) {
        const f = s.sprint ? 12 : 9, ph = this.t * f;
        const hop = Math.abs(Math.sin(ph));
        m.position.y = 0.3 + hop * (s.sprint ? 1.2 : 0.8);
        const squash = 1 - (1 - hop) * 0.22;           // squash on landing, stretch in the air
        m.scale.set(sc / Math.sqrt(squash), sc * squash, sc / Math.sqrt(squash));
        m.rotation.x = 0.18 + (s.sprint ? 0.1 : 0); m.rotation.z = Math.sin(ph) * 0.08;
      } else {
        m.position.y = 0.6 + Math.sin(this.t * 2.6) * 0.25;
        const b = 1 + Math.sin(this.t * 2.6) * 0.03; m.scale.set(sc / Math.sqrt(b), sc * b, sc / Math.sqrt(b));
      }
      const kick = this.recoil < 0.3 ? Math.sin(this.recoil / 0.3 * Math.PI) : 0;
      m.rotation.x -= this.aim * 0.12 + kick * 0.15;                           // lean back to aim, rock on recoil
      if (kick) m.scale.y *= 1 - kick * 0.1;
      const g = this.gun, a = this.aim;
      g.position.set(1.9 - a * 0.7, m.position.y + 1.4 + a * 1.5, 0.6 + a * 1.2 - kick * 0.7);
      g.rotation.set(0.9 * (1 - a) - kick * 0.6, -a * 0.12, 0);
      g.visible = s.health <= 1;
    } else if (this.id === 'alien') {
      this.recoil += dt;
      if (this.recoil < 0.7) this.play('Lunge', 0.08);
      else this.play(s.moving ? 'Run' : 'Idle');
    } else if (this.id === 'shark') {
      const P = this.parts, diving = !!(s.flags & 65536);
      P.body.visible = !diving; P.divefin.visible = diving; this.ring.visible = !diving;
      const ph = this.t * (s.moving ? 9 : 2.5);
      P.body.position.y = 0.35 + Math.sin(this.t * 2.4) * 0.18;
      P.tail.rotation.y = Math.sin(ph) * 0.5; P.armL.rotation.x = Math.sin(ph) * 0.5; P.armR.rotation.x = -Math.sin(ph) * 0.5;
      P.hover.rotation.z += dt * 3; P.body.rotation.x = s.moving ? 0.12 : 0;
      this.recoil += dt; P.mouth.scale.y = this.recoil < 0.3 ? 1.4 : 1;
      if (diving) { P.divefin.rotation.z = Math.sin(this.t * 10) * 0.12; P.ripple.scale.setScalar(1 + (this.t * 2 % 1) * 0.6); P.ripple.material.opacity = 0.7 * (1 - this.t * 2 % 1); }
    } else if (this.id === 'shelly') {
      this.updateShelly(dt, s);
    } else if (this.id === 'puff') {
      this.updatePuff(dt, s);
    } else if (this.def.blob) {
      // no legs: hover + bob, hop animation when moving
      m.position.y = 0.6 + Math.sin(this.t * 2.6) * 0.25;
      this.play(s.moving ? 'Hop' : 'Idle');
      if (s.lunging) { this.play('Idle'); m.rotation.x = this.t * 18; m.scale.setScalar(this.def.scale * 0.8); m.position.y = 1.4; }
      else m.scale.setScalar(this.def.scale);
    } else {
      this.play(s.blocking ? 'Block' : s.moving ? 'Run' : 'Idle');
      if (s.sliding) { this.play('Run'); m.rotation.x = -Math.PI / 2.3; m.position.y = 1.2; }
    }
    if (s.health === 2) { m.rotation.x = -Math.PI / 2.2; m.position.y = 0.8; }       // downed: lying/crawling
    if (s.health === 4) { m.position.y = 1.5 + Math.sin(this.t * 3) * 0.2; }       // hooked: floating in the bubble ring
    if (s.health === 3) { m.rotation.z = Math.PI / 2; m.position.y = 0; }            // carried
    this.mixer.update(dt);
    // effects
    const stunned = s.flags & 1, blind = s.flags & 2, blocking = s.flags & 4;
    if (stunned && !this.stunStars) { this.stunStars = makeStars(); this.effects.add(this.stunStars); }
    if (!stunned && this.stunStars) { this.effects.remove(this.stunStars); this.stunStars = null; }
    if (this.stunStars) { this.stunStars.position.y = this.def.height * this.def.scale * 0.9 + 1; this.stunStars.rotation.y += dt * 5; }
    if (blind && !this.bubbleFace) { this.bubbleFace = makeBubble(1.6 * this.def.scale); this.effects.add(this.bubbleFace); }
    if (!blind && this.bubbleFace) { this.effects.remove(this.bubbleFace); this.bubbleFace = null; }
    if (this.bubbleFace) { this.bubbleFace.position.set(0, this.def.height * 0.6 * this.def.scale, 0.8); this.bubbleFace.scale.setScalar(1 + Math.sin(this.t * 8) * 0.05); }
    if (blocking && !this.shield) { this.shield = makeShield(); this.effects.add(this.shield); }
    if (!blocking && this.shield) { this.effects.remove(this.shield); this.shield = null; }
    if (this.shield) this.shield.material.opacity = 0.35 + Math.sin(this.t * 20) * 0.1;
    const healing = s.flags & 8192;
    if (healing && !this.healAura) { this.healAura = makeBubble(this.def.height * 0.62, 0xffb8ec); this.healAura.material.opacity = 0.22; this.effects.add(this.healAura); }
    if (!healing && this.healAura) { this.effects.remove(this.healAura); this.healAura = null; }
    if (this.healAura) { this.healAura.position.y = this.def.height * 0.5; this.healAura.scale.setScalar(1 + Math.sin(this.t * 5) * 0.04); }
    this.ring.visible = s.health !== 3 && s.health !== 4 && !(s.flags & 65536);
  }
  // Shelly: paddling walk, Shell Up pulls head and flippers in, throw = head nod
  updateShelly(dt, s) {
    const P = this.parts, m = this.model;
    const shellUp = !!(s.flags & 4096);
    this.shellK += ((shellUp ? 1 : 0) - this.shellK) * Math.min(1, dt * 14);
    const k = 1 - this.shellK;
    const ph = this.t * (s.moving ? (s.sprint ? 13 : 9) : 2);
    const paddle = s.moving ? Math.sin(ph) * 0.6 : Math.sin(ph) * 0.08;
    P.flFL.rotation.y = paddle; P.flFR.rotation.y = -paddle; P.flBL.rotation.y = -paddle * 0.7; P.flBR.rotation.y = paddle * 0.7;
    P.flFL.rotation.z = Math.cos(ph) * 0.2; P.flFR.rotation.z = -Math.cos(ph) * 0.2;
    for (const n of ['flFL', 'flFR', 'flBL', 'flBR', 'tail']) P[n].scale.setScalar(Math.max(0.01, k));
    this.recoil += dt; const nod = this.recoil < 0.4 ? Math.sin(this.recoil / 0.4 * Math.PI) : 0;
    P.head.scale.setScalar(Math.max(0.01, k)); P.head.position.set(0, 2.0 - this.shellK * 0.6, 2.4 - this.shellK * 1.6);
    P.head.rotation.x = -nod * 0.5 + (s.moving ? Math.sin(ph * 2) * 0.05 : 0);
    m.position.y = (s.moving ? Math.abs(Math.sin(ph)) * 0.25 : 0) * k - this.shellK * 0.9;
    m.rotation.z = s.moving ? Math.sin(ph) * 0.05 * k : 0;
    if (shellUp) m.rotation.y = Math.sin(this.t * 30) * 0.03; // little wobble while hiding
  }
  // Puff: swimming bob, fin flaps, Puff Up inflates him and his spikes
  updatePuff(dt, s) {
    const P = this.parts, m = this.model;
    const puffed = !!(s.flags & 16384);
    this.puff += ((puffed ? 1 : 0) - this.puff) * Math.min(1, dt * (puffed ? 16 : 5));
    const ph = this.t * (s.moving ? (s.sprint ? 14 : 10) : 3);
    P.finL.rotation.y = Math.sin(ph) * 0.7; P.finR.rotation.y = -Math.sin(ph) * 0.7;
    P.tail.rotation.y = Math.sin(ph * 0.8) * (s.moving ? 0.6 : 0.2);
    const b = 1 + this.puff * 0.55; P.body.scale.setScalar(b);
    P.spikes.children.forEach(sp => sp.scale.set(1, 1 + this.puff * 1.6, 1));
    P.mouth.scale.setScalar(1 - this.puff * 0.6);
    P.body.position.y = 2.1 + this.puff * 0.9 + Math.sin(this.t * 2.4) * 0.2;
    m.rotation.x = s.moving ? 0.15 : 0;
    m.position.y = s.moving ? Math.abs(Math.sin(ph * 0.5)) * 0.3 : 0;
  }
  setVisible(v) { this.model.visible = v; }
  dispose() { this.root.removeFromParent(); }
}
function makeStars() {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.35), new THREE.MeshBasicMaterial({ color: 0xfff27a }));
    const a = i / 5 * Math.PI * 2; s.position.set(Math.cos(a) * 1.6, 0, Math.sin(a) * 1.6); g.add(s);
  }
  return g;
}
export function makeBubble(r, color = 0xbff4ff) {
  const heal = color !== 0xbff4ff;
  return new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), new THREE.MeshPhysicalMaterial({ color, roughness: 0, transparent: true, opacity: heal ? 0.55 : 0.35, iridescence: 1, clearcoat: 1, depthWrite: false, emissive: heal ? 0xff5ac8 : 0x000000, emissiveIntensity: heal ? 0.5 : 0 }));
}
function makeShield() {
  const m = new THREE.Mesh(new THREE.SphereGeometry(3.3, 24, 16, 0, Math.PI * 2, 0, Math.PI / 1.6), new THREE.MeshBasicMaterial({ color: 0x7fe8ff, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
  m.position.y = 1.5; return m;
}

// Glossy toy bubble gun (Frutiger Aero): white rounded body, aqua glass bubble tank, ring nozzle, handle.
export function makeBubbleGun() {
  const g = new THREE.Group();
  const white = new THREE.MeshPhysicalMaterial({ color: 0xf8fbff, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03 });
  const aqua = new THREE.MeshPhysicalMaterial({ color: 0x3fd0ff, roughness: 0.1, clearcoat: 1, emissive: 0x1aa0e0, emissiveIntensity: 0.35 });
  const lime = new THREE.MeshPhysicalMaterial({ color: 0x8cf05a, roughness: 0.15, clearcoat: 1, emissive: 0x3a8a10, emissiveIntensity: 0.3 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xc6f6ff, roughness: 0, transparent: true, opacity: 0.35, iridescence: 1, clearcoat: 1, depthWrite: false });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.4, 8, 16), white); body.rotation.x = Math.PI / 2; g.add(body);
  const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.07, 8, 24), aqua); stripe.position.z = 0.2; g.add(stripe);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.3, 0.7, 16), aqua); barrel.rotation.x = Math.PI / 2; barrel.position.z = 1.2; g.add(barrel);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.1, 10, 28), lime); ring.position.z = 1.6; g.add(ring);
  const film = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20), glass); film.position.z = 1.6; g.add(film);
  const tank = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), glass); tank.position.set(0, 0.62, -0.15); g.add(tank);
  const juice = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 10, 0, Math.PI * 2, Math.PI / 2.4, Math.PI / 1.7), aqua); juice.position.set(0, 0.6, -0.15); g.add(juice);
  const handle = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.6, 6, 10), white); handle.position.set(0, -0.55, -0.35); handle.rotation.x = -0.35; g.add(handle);
  const trig = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.05, 6, 14, Math.PI), aqua); trig.position.set(0, -0.35, 0); trig.rotation.set(0, Math.PI / 2, Math.PI); g.add(trig);
  g.scale.setScalar(1.05);
  return g;
}
