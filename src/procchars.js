// Procedural (Three.js-built) characters in the glossy Frutiger Aero style: Shelly the turtle and Puff the pufferfish.
// Parts are named so Character.update can animate them after cloning.
import * as THREE from 'three';

const gloss = (color, extra = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04, sheen: 0.3, envMapIntensity: 1.4, ...extra });

function eye(r) {
  const g = new THREE.Group();
  const white = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), gloss(0xffffff));
  const pupil = new THREE.Mesh(new THREE.SphereGeometry(r * 0.58, 16, 12), gloss(0x101a2a));
  pupil.position.z = r * 0.55;
  const shine = new THREE.Mesh(new THREE.SphereGeometry(r * 0.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
  shine.position.set(r * 0.22, r * 0.25, r * 1.0);
  g.add(white, pupil, shine); return g;
}
function shellTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 512); gr.addColorStop(0, '#9ff8e8'); gr.addColorStop(1, '#109a9a');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = 'rgba(230,255,250,0.85)'; g.lineWidth = 10;
  const hex = (x, y, r) => { g.beginPath(); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 6; g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); g.stroke(); };
  for (let row = 0; row < 6; row++) for (let col = 0; col < 7; col++) hex(col * 80 + (row % 2) * 40, row * 70 + 40, 40);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

// Shelly: about 4.4 tall, facing +z.
export function buildShelly() {
  const root = new THREE.Group();
  const skin = gloss(0x5fe8c8, { emissive: 0x0a6a5a, emissiveIntensity: 0.15 });
  const body = new THREE.Group(); body.name = 'body'; root.add(body);
  const shell = new THREE.Mesh(new THREE.SphereGeometry(2.3, 36, 24, 0, Math.PI * 2, 0, Math.PI / 2), gloss(0xffffff, { map: shellTexture(), clearcoat: 1, iridescence: 0.35 }));
  shell.scale.set(1, 0.95, 1.12); shell.position.y = 1.2; shell.name = 'shell'; body.add(shell);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.22, 12, 40), gloss(0xe8fff6)); rim.rotation.x = Math.PI / 2; rim.scale.set(1, 1.12, 1); rim.position.y = 1.2; body.add(rim);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(2.15, 30, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), gloss(0xfff3c8)); belly.scale.set(1, 0.35, 1.08); belly.position.y = 1.2; body.add(belly);
  // head on a neck group so it can pull in
  const head = new THREE.Group(); head.name = 'head'; head.position.set(0, 2.0, 2.4); body.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(1.05, 28, 20), skin); skull.scale.set(1, 0.92, 1.05); head.add(skull);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 1.2, 16), skin); neck.rotation.x = Math.PI / 2.6; neck.position.set(0, -0.45, -0.7); head.add(neck);
  for (const sx of [-1, 1]) { const e = eye(0.32); e.position.set(sx * 0.45, 0.25, 0.82); e.rotation.y = sx * 0.25; head.add(e); }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.06, 8, 20, Math.PI), gloss(0x0a5a4a)); smile.rotation.z = Math.PI; smile.position.set(0, -0.2, 0.98); head.add(smile);
  for (const sx of [-1, 1]) { const ch = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff9ac0, transparent: true, opacity: 0.7 })); ch.position.set(sx * 0.68, -0.08, 0.8); head.add(ch); }
  // flippers
  const fl = (name, x, z, big) => {
    const g = new THREE.Group(); g.name = name; g.position.set(x, 1.0, z);
    const f = new THREE.Mesh(new THREE.SphereGeometry(big ? 0.95 : 0.6, 18, 12), skin); f.scale.set(1, 0.28, 0.55); f.position.x = Math.sign(x) * (big ? 0.7 : 0.4); g.add(f);
    body.add(g); return g;
  };
  fl('flFL', 1.8, 1.3, true); fl('flFR', -1.8, 1.3, true); fl('flBL', 1.6, -1.5, false); fl('flBR', -1.6, -1.5, false);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.8, 12), skin); tail.rotation.x = -Math.PI / 2; tail.position.set(0, 1.0, -2.6); tail.name = 'tail'; body.add(tail);
  return root;
}

function puffBodyTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#fff6a8'); gr.addColorStop(0.45, '#ffd23c'); gr.addColorStop(0.62, '#7ff0ff'); gr.addColorStop(1, '#2ac0e8');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 256);
  g.fillStyle = 'rgba(255,160,40,0.55)'; for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(8 + i * 9, 40 + (i % 2) * 22, 5, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// Puff: about 4 tall, round, facing +z.
export function buildPuff() {
  const root = new THREE.Group();
  const body = new THREE.Group(); body.name = 'body'; body.position.y = 2.1; root.add(body);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(1.6, 40, 28), gloss(0xffffff, { map: puffBodyTexture(), iridescence: 0.3 })); ball.name = 'ball'; body.add(ball);
  // spikes: soft rounded little cones (cartoony, not sharp-looking), they grow when he puffs
  const spikes = new THREE.Group(); spikes.name = 'spikes'; body.add(spikes);
  const spMat = gloss(0xfff0b0);
  const N = 46;
  for (let i = 0; i < N; i++) {
    const y = 1 - (i + 0.5) / N * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996;
    const dir = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    if (dir.z > 0.55 && Math.abs(dir.y) < 0.55) continue; // keep the face clear
    const s = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.36, 10), spMat);
    s.position.copy(dir.clone().multiplyScalar(1.55)); s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), spMat); tip.position.y = 0.18; s.add(tip);
    spikes.add(s);
  }
  for (const sx of [-1, 1]) { const e = eye(0.42); e.position.set(sx * 0.62, 0.42, 1.28); e.rotation.y = sx * 0.3; body.add(e); }
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.08, 10, 20), gloss(0xff7aa8)); mouth.position.set(0, -0.25, 1.58); mouth.name = 'mouth'; body.add(mouth);
  for (const sx of [-1, 1]) { const ch = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff9a7a, transparent: true, opacity: 0.6 })); ch.position.set(sx * 0.95, -0.05, 1.18); body.add(ch); }
  const finMat = gloss(0x4fd8ff, { transparent: true, opacity: 0.85, emissive: 0x1aa0e0, emissiveIntensity: 0.3 });
  for (const sx of [-1, 1]) {
    const g = new THREE.Group(); g.name = sx > 0 ? 'finL' : 'finR'; g.position.set(sx * 1.5, -0.1, 0.2);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 10), finMat); f.scale.set(0.25, 0.7, 0.9); f.position.x = sx * 0.3; g.add(f); body.add(g);
  }
  const tail = new THREE.Group(); tail.name = 'tail'; tail.position.set(0, 0, -1.6); body.add(tail);
  for (const sy of [-1, 1]) { const t = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 10), finMat); t.scale.set(0.2, 0.85, 0.6); t.position.set(0, sy * 0.35, -0.45); t.rotation.x = sy * 0.5; tail.add(t); }
  const topFin = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 10), finMat); topFin.scale.set(0.15, 0.6, 0.9); topFin.position.set(0, 1.55, -0.3); body.add(topFin);
  return root;
}

// Chomp the Shark: a cartoony upright glossy blue-grey shark that hovers on a glowing fin-ring. About 6.4 tall, facing +z.
// 'body' holds the whole shark; 'divefin' is the little fin that slides along the floor during Fin Dive.
export function buildShark() {
  const root = new THREE.Group();
  const skin = gloss(0x7d9fc0, { iridescence: 0.2 }), belly = gloss(0xf4fbff), finMat = gloss(0x6a8eb2);
  const body = new THREE.Group(); body.name = 'body'; root.add(body);
  const torso = new THREE.Mesh(new THREE.SphereGeometry(1.7, 40, 28), skin); torso.scale.set(1, 1.65, 0.95); torso.position.y = 3.5; body.add(torso);
  const tum = new THREE.Mesh(new THREE.SphereGeometry(1.45, 32, 24), belly); tum.scale.set(0.85, 1.45, 0.6); tum.position.set(0, 3.1, 0.75); body.add(tum);
  // face
  for (const sx of [-1, 1]) { const e = eye(0.42); e.position.set(sx * 0.72, 5.0, 1.25); e.rotation.y = sx * 0.35; body.add(e);
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.45, 4, 8), finMat); brow.rotation.z = Math.PI / 2 + sx * 0.25; brow.position.set(sx * 0.72, 5.55, 1.45); body.add(brow); }
  const mouth = new THREE.Group(); mouth.name = 'mouth'; mouth.position.set(0, 4.2, 1.66); mouth.rotation.x = -0.15; body.add(mouth);
  const inside = new THREE.Mesh(new THREE.CircleGeometry(0.8, 32, Math.PI, Math.PI), gloss(0x24405e)); inside.scale.set(1, 0.6, 1); mouth.add(inside);
  const tongue = new THREE.Mesh(new THREE.CircleGeometry(0.35, 20, Math.PI, Math.PI), gloss(0xff8fb0)); tongue.position.set(0, -0.3, 0.01); tongue.scale.set(1, 0.5, 1); mouth.add(tongue);
  const toothMat = gloss(0xffffff);
  for (let i = 0; i < 6; i++) { const tt = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 8), toothMat); tt.rotation.z = Math.PI; tt.position.set(-0.6 + i * 0.24, -0.09, 0.03); tt.scale.z = 0.4; mouth.add(tt); }
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) { const g = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.35, 4, 6), finMat); g.position.set(sx * (1.45 + i * 0.07), 4.3 - i * 0.28, 0.55 - i * 0.1); body.add(g); } // gills
  // fins
  const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.75, 1.7, 4, 1), finMat); dorsal.scale.set(0.3, 1, 1); dorsal.rotation.x = -0.45; dorsal.position.set(0, 6.2, -0.8); body.add(dorsal);
  for (const sx of [-1, 1]) { const g = new THREE.Group(); g.name = sx > 0 ? 'armL' : 'armR'; g.position.set(sx * 1.55, 3.7, 0.2);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.75, 18, 12), finMat); f.scale.set(0.28, 1, 0.55); f.position.set(sx * 0.35, -0.55, 0); f.rotation.z = sx * 0.5; g.add(f); body.add(g); }
  const tail = new THREE.Group(); tail.name = 'tail'; tail.position.set(0, 1.4, -1.2); body.add(tail);
  for (const sy of [-1, 1]) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.8, 16, 10), finMat); f.scale.set(0.22, 1, 0.5); f.position.set(0, sy * 0.55, -0.6); f.rotation.x = sy * 0.8; tail.add(f); }
  // hover ring (no legs)
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.18, 10, 32), new THREE.MeshPhysicalMaterial({ color: 0x9fe8ff, emissive: 0x3fc8ff, emissiveIntensity: 0.8, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.8 }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.6; ring.name = 'hover'; body.add(ring);
  // dive fin (hidden unless diving)
  const df = new THREE.Group(); df.name = 'divefin'; df.visible = false; root.add(df);
  const fin = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.0, 4, 1), finMat); fin.scale.set(0.3, 1, 1); fin.rotation.x = -0.35; fin.position.y = 0.8; df.add(fin);
  const rip = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.1, 8, 32), new THREE.MeshBasicMaterial({ color: 0xcff6ff, transparent: true, opacity: 0.7, depthWrite: false })); rip.rotation.x = Math.PI / 2; rip.position.y = 0.1; rip.name = 'ripple'; df.add(rip);
  return root;
}
