// The mansion map, its glossy materials, fish, caustics, hooks, filter pumps, exit gates,
// the intermission lobby island, and the collision BVH used by the player controller.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
import { HOOK_SPOTS, OBJECTIVE_SPOTS, EXIT_GATES, LOBBY } from '../shared/mapdata.js';

const BASE = import.meta.env.BASE_URL + 'assets/';
// Colin's outside view: replace public/assets/outside_view.png (any size, landscape) and it shows in every window.
export const OUTSIDE_VIEW_TEXTURE = BASE + 'outside_view.png';

const tl = new THREE.TextureLoader();
function physical(o) { return new THREE.MeshPhysicalMaterial(Object.assign({ roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.1 }, o)); }

export class World {
  constructor(scene) { this.scene = scene; this.fish = []; this.anim = []; this.hooks = []; this.pumps = []; this.gates = []; }
  async load(onProgress) {
    const loader = new GLTFLoader();
    const [map, col] = await Promise.all([
      loader.loadAsync(BASE + 'map.glb', e => onProgress && e.total && onProgress(e.loaded / e.total * 0.9)),
      loader.loadAsync(BASE + 'map_collision.glb'),
    ]);
    this.caustic = tl.load(BASE + 'caustics.png'); this.caustic.wrapS = this.caustic.wrapT = THREE.RepeatWrapping;
    const outside = tl.load(OUTSIDE_VIEW_TEXTURE); outside.colorSpace = THREE.SRGBColorSpace;
    const M = {
      white: physical({ color: 0xf4f8fc }), floor: physical({ color: 0xe6eff8, roughness: 0.08 }), ceiling: physical({ color: 0xf6f9fc, clearcoat: 0.3 }),
      trimblue: physical({ color: 0x46a0eb }), chrome: new THREE.MeshStandardMaterial({ color: 0xdde6ee, metalness: 1, roughness: 0.12 }),
      base: physical({ color: 0x96c8e1 }), dark: physical({ color: 0x374b62 }), sheet: physical({ color: 0x78dee8, clearcoat: 0.2, roughness: 0.6 }),
      cushion: physical({ color: 0x96d4f5, clearcoat: 0.2, roughness: 0.6 }),
      glass: physical({ color: 0xcdeeff, transparent: true, opacity: 0.18, roughness: 0, depthWrite: false, side: THREE.DoubleSide }),
      window: physical({ color: 0xdcf0ff, transparent: true, opacity: 0.12, roughness: 0, depthWrite: false }),
      water: new THREE.MeshPhongMaterial({ color: 0x28cdeb, emissive: 0x0a6a8a, transparent: true, opacity: 0.42, shininess: 120, depthWrite: false, side: THREE.DoubleSide, map: this.caustic }),
      waterdeep: new THREE.MeshPhongMaterial({ color: 0x4678e6, emissive: 0x10306a, transparent: true, opacity: 0.45, shininess: 120, depthWrite: false, side: THREE.DoubleSide, map: this.caustic }),
      watertunnel: new THREE.MeshPhongMaterial({ color: 0x19a0e1, emissive: 0x0a4a7a, transparent: true, opacity: 0.4, shininess: 120, depthWrite: false, side: THREE.DoubleSide, map: this.caustic }),
      bubble: physical({ color: 0xd7f5ff, transparent: true, opacity: 0.35, iridescence: 1, depthWrite: false }),
      sand: new THREE.MeshStandardMaterial({ color: 0xeee0ba, roughness: 0.9 }), kelp: new THREE.MeshStandardMaterial({ color: 0x34b95a, roughness: 0.5, emissive: 0x0a3a1a }),
      leaf: physical({ color: 0x228c46, roughness: 0.3 }),
      neon_white: new THREE.MeshBasicMaterial({ color: 0xf0fbff }), neon_cyan: new THREE.MeshBasicMaterial({ color: 0x6ee1ff }),
      neon_pink: new THREE.MeshBasicMaterial({ color: 0xff8ce1 }), neon_amber: new THREE.MeshBasicMaterial({ color: 0xffbe5a }),
      jelly: new THREE.MeshBasicMaterial({ color: 0xff96e6, transparent: true, opacity: 0.7 }),
      caustic: new THREE.MeshBasicMaterial({ map: this.caustic, color: 0xbfffff, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }),
      sky: new THREE.MeshBasicMaterial({ map: outside }),
    };
    for (const c of ['orange:ff8c1e', 'yellow:ffdc28', 'blue:2878ff', 'pink:ff6eaa', 'purple:a05aff', 'white:fafafa']) {
      const [n, hex] = c.split(':'); M['fish_' + n] = physical({ color: parseInt(hex, 16), emissive: parseInt(hex, 16), emissiveIntensity: 0.25 });
    }
    this.materials = M;
    map.scene.traverse(o => {
      if (!o.isMesh) return;
      const key = (o.material && o.material.name || '').replace(/^M_/, '');
      if (M[key]) o.material = M[key];
      if (['glass', 'window', 'water', 'waterdeep', 'watertunnel', 'bubble', 'caustic', 'jelly'].includes(key)) o.renderOrder = 1;
      o.matrixAutoUpdate = false; o.updateMatrix();
    });
    // fish: each FISH_ node swims in a little loop around where it was placed
    map.scene.updateMatrixWorld(true);
    map.scene.traverse(o => {
      if (o.name.startsWith('FISH_')) {
        o.matrixAutoUpdate = true;
        this.fish.push({ o, base: o.position.clone(), rot: o.rotation.y, ph: Math.random() * 6.28, sp: 0.4 + Math.random() * 0.5, r: 0.6 + Math.random() * 1.2, jelly: /jelly/i.test(o.name) });
      }
    });
    this.map = map.scene; this.scene.add(map.scene);
    this.buildHooks(); this.buildPumps(); this.buildGates(); this.buildLobby(); this.buildSky();
    // collision: mansion + lobby island
    const geos = [];
    col.scene.updateMatrixWorld(true);
    col.scene.traverse(o => { if (o.isMesh) { const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); geos.push(onlyPos(g)); } });
    for (const g of this.lobbyCollision) geos.push(onlyPos(g));
    const merged = mergeGeometries(geos);
    merged.boundsTree = new MeshBVH(merged);
    this.collider = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ wireframe: true, color: 0xff00ff }));
    this.collider.visible = false;
    this.bvh = merged.boundsTree;
    onProgress && onProgress(1);
  }

  buildSky() {
    const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#2f8fe0'); gr.addColorStop(0.5, '#9ee6ff'); gr.addColorStop(1, '#e8fbff');
    g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false }));
    this.scene.add(sky);
  }

  buildHooks() {
    // Glossy white curved post + glass bubble ring with a soft cyan glow. Frutiger Aero aquarium style.
    const white = physical({ color: 0xf6faff });
    const aqua = physical({ color: 0x55d8ff, emissive: 0x23b8ff, emissiveIntensity: 0.6 });
    const glass = physical({ color: 0xbdf2ff, transparent: true, opacity: 0.22, roughness: 0, iridescence: 0.8, depthWrite: false, side: THREE.DoubleSide });
    const glowTex = radialTexture('rgba(120,230,255,0.9)', 'rgba(120,230,255,0)');
    for (const s of HOOK_SPOTS) {
      const g = new THREE.Group(); g.name = s.name;
      g.position.set(s.x, s.y, s.z); g.rotation.y = s.face;
      // base pad
      const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.7, 0.5, 32), white); pad.position.set(0, 0.25, -1.9); g.add(pad);
      const padRing = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.12, 8, 32), aqua); padRing.rotation.x = Math.PI / 2; padRing.position.set(0, 0.5, -1.9); g.add(padRing);
      // curved post from behind arching over the hang spot
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.4, -1.9), new THREE.Vector3(0, 5, -2.1), new THREE.Vector3(0, 8.6, -1.4), new THREE.Vector3(0, 9.6, 0), new THREE.Vector3(0, 9.1, 0.4)]);
      const post = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.38, 14), white); g.add(post);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 14), aqua); cap.position.set(0, 9.1, 0.4); g.add(cap);
      // glass halo ring + hanging bubble cage
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.22, 12, 40), glass); ring.rotation.x = Math.PI / 2; ring.position.set(0, 8.3, 0); g.add(ring);
      const ringGlow = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.09, 8, 40), aqua); ringGlow.rotation.x = Math.PI / 2; ringGlow.position.set(0, 8.3, 0); g.add(ringGlow);
      const cage = new THREE.Mesh(new THREE.SphereGeometry(2.7, 28, 20), glass.clone()); cage.position.set(0, 4.3, 0); cage.visible = false; g.add(cage);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.4 }));
      glow.scale.set(4, 4, 1); glow.position.set(0, 8.3, 0); g.add(glow);
      const floorGlow = new THREE.Mesh(new THREE.CircleGeometry(2.6, 32), new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending }));
      floorGlow.rotation.x = -Math.PI / 2; floorGlow.position.y = 0.05; g.add(floorGlow);
      this.scene.add(g);
      this.hooks.push({ g, cage, glow, ringGlow, spot: s });
    }
  }
  buildPumps() {
    const white = physical({ color: 0xf6faff });
    for (const s of OBJECTIVE_SPOTS) {
      const g = new THREE.Group(); g.position.set(s.x, s.y, s.z); g.name = s.name;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.1, 1, 32), white); base.position.y = 0.5; g.add(base);
      const top = new THREE.Mesh(new THREE.SphereGeometry(1.8, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), white); top.position.y = 5; g.add(top);
      const glass = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 4, 32, 1, true), physical({ color: 0xc8f4ff, transparent: true, opacity: 0.25, roughness: 0, depthWrite: false, side: THREE.DoubleSide }));
      glass.position.y = 3; g.add(glass);
      const water = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 1, 24), new THREE.MeshPhongMaterial({ color: 0x3ad6ff, emissive: 0x0b6f9a, transparent: true, opacity: 0.6, shininess: 100 }));
      water.position.y = 1; g.add(water);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2, 0.16, 8, 40), new THREE.MeshBasicMaterial({ color: 0xff9a3a })); ring.rotation.x = Math.PI / 2; ring.position.y = 1.1; g.add(ring);
      const bubbles = new THREE.Group(); g.add(bubbles);
      for (let i = 0; i < 8; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.18 + Math.random() * 0.15, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 })); b.userData = { ph: Math.random(), x: (Math.random() - 0.5) * 1.8, z: (Math.random() - 0.5) * 1.8 }; bubbles.add(b); }
      const label = textSprite('FILTER PUMP', '#1690d8'); label.position.y = 7.6; g.add(label);
      this.scene.add(g);
      this.pumps.push({ g, water, ring, bubbles, label, prog: 0 });
    }
  }
  buildGates() {
    const white = physical({ color: 0xf6faff });
    for (const s of EXIT_GATES) {
      const g = new THREE.Group(); g.position.set(s.x, s.y, s.z); g.name = s.name;
      const arch = new THREE.Mesh(new THREE.TorusGeometry(5.5, 0.7, 16, 48, Math.PI), white); arch.position.y = 5; arch.rotation.y = Math.PI / 2; g.add(arch);
      for (const z of [-5.5, 5.5]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 5, 20), white); leg.position.set(0, 2.5, z); g.add(leg); }
      const doorMat = physical({ color: 0x9fe8ff, transparent: true, opacity: 0.45, roughness: 0, emissive: 0x1a8fd0, emissiveIntensity: 0.3, depthWrite: false, side: THREE.DoubleSide });
      const doors = [];
      for (const side of [-1, 1]) { const d = new THREE.Mesh(new THREE.BoxGeometry(0.3, 9.5, 5.2), doorMat); d.position.set(0, 4.75, side * 2.6); d.userData.side = side; g.add(d); doors.push(d); }
      const portal = new THREE.Mesh(new THREE.CircleGeometry(5, 40), new THREE.MeshBasicMaterial({ color: 0xbaffd8, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      portal.rotation.y = Math.PI / 2; portal.position.y = 5; g.add(portal);
      const sign = textSprite('EXIT', '#13a35a'); sign.position.y = 12.3; g.add(sign);
      const lever = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 3.2, 16), physical({ color: 0xff6b6b, emissive: 0x802020, emissiveIntensity: 0.4 }));
      lever.position.set(3 * s.side, 1.6, 4.5); g.add(lever);
      this.scene.add(g);
      this.gates.push({ g, doors, portal, lever, sign, prog: 0 });
    }
  }
  buildLobby() {
    // Floating glossy island for intermission (outside the mansion)
    const g = new THREE.Group(); g.position.set(LOBBY.x, LOBBY.y, LOBBY.z);
    const R = LOBBY.radius;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(R, R * 0.7, 6, 64), physical({ color: 0xf2f9ff })); top.position.y = -3; g.add(top);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.8, 12, 96), physical({ color: 0x46c8ff, emissive: 0x168fd6, emissiveIntensity: 0.4 })); rim.rotation.x = Math.PI / 2; rim.position.y = 0.4; g.add(rim);
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 4, 64, 1, true), physical({ color: 0xc8f2ff, transparent: true, opacity: 0.18, roughness: 0, depthWrite: false, side: THREE.DoubleSide })); wall.position.y = 2; g.add(wall);
    const fountain = new THREE.Mesh(new THREE.CylinderGeometry(5, 6, 1.6, 40), physical({ color: 0xffffff })); fountain.position.y = 0.8; g.add(fountain);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 0.4, 40), new THREE.MeshPhongMaterial({ color: 0x3ad6ff, emissive: 0x0b6f9a, transparent: true, opacity: 0.7, map: this.caustic })); water.position.y = 1.5; g.add(water);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(2.4, 32, 20), physical({ color: 0x9ff0ff, transparent: true, opacity: 0.5, iridescence: 1, roughness: 0, depthWrite: false })); orb.position.y = 6; g.add(orb); this.lobbyOrb = orb;
    // checker tiles for that 2000s look
    const tiles = new THREE.Mesh(new THREE.RingGeometry(8, R - 1.5, 64, 1), new THREE.MeshBasicMaterial({ color: 0xd6f4ff, transparent: true, opacity: 0.5, depthWrite: false })); tiles.rotation.x = -Math.PI / 2; tiles.position.y = 0.02; g.add(tiles);
    this.scene.add(g); this.lobbyGroup = g;
    // floating bubbles all around
    const bm = physical({ color: 0xdff8ff, transparent: true, opacity: 0.3, iridescence: 1, roughness: 0, depthWrite: false });
    for (let i = 0; i < 40; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.5 + Math.random() * 2, 16, 12), bm); b.position.set(LOBBY.x + (Math.random() - 0.5) * 140, 5 + Math.random() * 40, LOBBY.z + (Math.random() - 0.5) * 140); b.userData.ph = Math.random() * 6; this.scene.add(b); this.anim.push(b); }
    // collision geometry (world space)
    const floor = new THREE.CylinderGeometry(R, R, 2, 48); floor.translate(LOBBY.x, -1, LOBBY.z);
    const w = new THREE.CylinderGeometry(R, R, 8, 48, 1, true); w.translate(LOBBY.x, 4, LOBBY.z);
    const f2 = new THREE.CylinderGeometry(5, 6, 1.6, 24); f2.translate(LOBBY.x, 0.8, LOBBY.z);
    this.lobbyCollision = [floor, w, f2];
  }

  // state from server snapshot
  applyState(snap) {
    (snap.pumps || []).forEach((v, i) => { const p = this.pumps[i]; if (p) p.prog = v; });
    (snap.gates || []).forEach((v, i) => { const g = this.gates[i]; if (g) g.prog = v; });
    (snap.hooks || []).forEach((occ, i) => { const h = this.hooks[i]; if (h) h.occ = occ; });
    this.powered = (snap.pumps || []).filter(v => v >= 1).length >= Math.min(5, (snap.pumps || []).length);
  }
  update(dt, t) {
    for (const f of this.fish) {
      const a = t * f.sp + f.ph;
      if (f.jelly) { f.o.position.y = f.base.y + Math.sin(a * 2) * 0.6; continue; }
      f.o.position.set(f.base.x + Math.cos(a) * f.r, f.base.y + Math.sin(a * 2.3) * 0.25, f.base.z + Math.sin(a) * f.r);
      f.o.rotation.y = f.rot - a + Math.sin(t * 9 + f.ph) * 0.15;
    }
    if (this.caustic) { this.caustic.offset.set(Math.sin(t * 0.13) * 0.3, t * 0.04); this.caustic.rotation = Math.sin(t * 0.07) * 0.2; }
    for (const b of this.anim) { b.position.y += Math.sin(t + b.userData.ph) * 0.01 + 0.02; if (b.position.y > 50) b.position.y = 2; }
    if (this.lobbyOrb) { this.lobbyOrb.position.y = 6 + Math.sin(t * 1.4); this.lobbyOrb.rotation.y = t; }
    for (const h of this.hooks) {
      h.cage.visible = !!h.occ; h.glow.material.opacity = h.occ ? 0.6 + Math.sin(t * 6) * 0.1 : 0.3 + Math.sin(t * 2) * 0.06;
      h.ringGlow.material.emissiveIntensity = h.occ ? 1.6 : 0.6;
    }
    for (const p of this.pumps) {
      const pr = p.prog;
      p.water.scale.y = 0.6 + pr * 3.2; p.water.position.y = 1 + pr * 1.6;
      p.ring.material.color.setHex(pr >= 1 ? 0x3cff8f : 0xff9a3a); p.ring.rotation.z = t * (pr >= 1 ? 0.5 : 0.1 + pr * 3);
      p.bubbles.children.forEach(b => { const y = ((t * (0.3 + pr) + b.userData.ph) % 1); b.position.set(b.userData.x * 0.7, 1 + y * 3.8, b.userData.z * 0.7); b.visible = pr > 0.02; });
    }
    for (const g of this.gates) {
      g.doors.forEach(d => { d.position.z = d.userData.side * (2.6 + g.prog * 4.2); });
      g.portal.material.opacity = g.prog >= 1 ? 0.35 + Math.sin(t * 4) * 0.1 : 0;
      g.lever.material.color.setHex(g.prog >= 1 ? 0x3cff8f : this.powered ? 0xffd23c : 0xff6b6b);
      g.lever.rotation.z = -g.prog * 1.2;
    }
  }
}
function onlyPos(g) { const n = new THREE.BufferGeometry(); n.setAttribute('position', g.getAttribute('position')); if (g.index) n.setIndex(g.index); return n.index ? n.toNonIndexed() : n; }
export function radialTexture(inner, outer) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c);
}
export function textSprite(text, color = '#1690d8', scale = 1) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d');
  g.font = 'bold 64px "Trebuchet MS", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = g.measureText(text).width + 60;
  const x = 256 - w / 2; g.fillStyle = 'rgba(255,255,255,0.88)'; roundRect(g, x, 20, w, 88, 44); g.fill();
  g.lineWidth = 5; g.strokeStyle = color; g.stroke();
  g.fillStyle = color; g.fillText(text, 256, 66);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  s.scale.set(8 * scale, 2 * scale, 1); return s;
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
