// Kid-safe cartoony effects: blue jelly goo splat (hooking), bubble pops, sacrifice bubble-away.
import * as THREE from 'three';
function splatTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const blob = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
  g.fillStyle = '#2a8cff';
  blob(128, 128, 62);
  for (let i = 0; i < 11; i++) { const a = i / 11 * Math.PI * 2 + Math.random() * 0.4, d = 60 + Math.random() * 40; blob(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 12 + Math.random() * 16); g.lineWidth = 16; g.strokeStyle = '#2a8cff'; g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); g.stroke(); }
  g.globalCompositeOperation = 'source-atop';
  const gr = g.createRadialGradient(100, 96, 4, 128, 128, 120); gr.addColorStop(0, '#d8f6ff'); gr.addColorStop(0.25, '#5ec8ff'); gr.addColorStop(1, '#1060e0');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  g.fillStyle = 'rgba(255,255,255,0.85)'; g.beginPath(); g.ellipse(104, 100, 18, 9, -0.6, 0, Math.PI * 2); g.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let SPLAT_TEX = null;
const MAX_SPLATS = 24, MAX_DROPS = 160;
const gooMat = () => new THREE.MeshPhysicalMaterial({ color: 0x2f9dff, emissive: 0x0b4ac0, emissiveIntensity: 0.35, roughness: 0.05, clearcoat: 1, transparent: true, opacity: 0.85, depthWrite: false });

export class Effects {
  constructor(scene) { this.scene = scene; this.items = []; }
  // Blue jelly burst + floor splat that fades (survivor gets hooked)
  // Used for ALL hit feedback: basic hit, lunge impact, going down, hooked. size scales the burst.
  gooSplat(pos, floorY, face = null, size = 1) {
    SPLAT_TEX = SPLAT_TEX || splatTexture();
    const mat = gooMat();
    // performance caps: at most MAX_DROPS droplets and MAX_SPLATS decals alive; oldest fade out first
    const drops = this.items.filter(i => i.drop).length;
    const n = Math.max(0, Math.min(Math.round(22 * size), MAX_DROPS - drops));
    const splats = this.items.filter(i => i.splat);
    if (splats.length >= MAX_SPLATS) splats.slice(0, splats.length - MAX_SPLATS + 2).forEach(i => { i.age = Math.max(i.age, i.life * 0.9); });
    for (let i = 0; i < n; i++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.18 + Math.random() * 0.28, 12, 10), mat);
      d.position.copy(pos);
      const a = Math.random() * Math.PI * 2, up = 6 + Math.random() * 9, out = 4 + Math.random() * 7;
      this.add({ obj: d, life: 2.2, v: new THREE.Vector3(Math.cos(a) * out, up, Math.sin(a) * out), floorY, drop: true });
    }
    const s = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshPhysicalMaterial({ map: SPLAT_TEX, transparent: true, roughness: 0.05, clearcoat: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, emissive: 0x0a3a90, emissiveIntensity: 0.25 }));
    s.rotation.x = -Math.PI / 2; s.rotation.z = Math.random() * 6.28; s.position.set(pos.x, floorY + 0.06, pos.z);
    this.add({ obj: s, life: 5, splat: true, size: 5.5 * Math.sqrt(size) });
    if (face === null) return;
    // a smaller splat on the hook post (behind the hang spot)
    const s2 = s.clone(); s2.material = s.material.clone(); s2.rotation.set(0, face, Math.random() * 6.28);
    s2.position.set(pos.x - Math.sin(face) * 1.45, floorY + 3.2, pos.z - Math.cos(face) * 1.45);
    this.add({ obj: s2, life: 5, splat: true, size: 1.6 });
  }
  pop(pos, color = 0xdff8ff) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.12, 8, 24), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }));
    ring.position.copy(pos); this.add({ obj: ring, life: 0.45, ring: true, face: true });
    for (let i = 0; i < 8; i++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 }));
      d.position.copy(pos); const v = new THREE.Vector3().randomDirection().multiplyScalar(7);
      this.add({ obj: d, life: 0.5, v, fade: true });
    }
  }
  bubbleAway(pos) { // sacrificed: a big shiny bubble floats up (no gore)
    const b = new THREE.Mesh(new THREE.SphereGeometry(3, 28, 20), new THREE.MeshPhysicalMaterial({ color: 0xc6f6ff, transparent: true, opacity: 0.45, roughness: 0, iridescence: 1, clearcoat: 1, depthWrite: false }));
    b.position.copy(pos); this.add({ obj: b, life: 4, v: new THREE.Vector3(0, 6, 0), float: true });
  }
  // Alien tractor beam: a glowing green tube from a to b that fades
  beam(a, b) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B) || 0.1;
    const g = new THREE.Group(); g.position.copy(A).lerp(B, 0.5); g.lookAt(B);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, len, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xd8ffb0, transparent: true, opacity: 0.95, depthWrite: false }));
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.4, len, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0x5dff4a, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    core.rotation.x = glow.rotation.x = Math.PI / 2; g.add(core, glow);
    this.add({ obj: g, life: 0.6, beam: true, mats: [core.material, glow.material] });
    for (let i = 0; i < 10; i++) { const p = A.clone().lerp(B, Math.random()); this.sparkle(p, 0x9dff6a); }
  }
  sparkle(pos, color) {
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    d.position.copy(pos); this.add({ obj: d, life: 0.7, v: new THREE.Vector3().randomDirection().multiplyScalar(2.5), fade: true });
  }
  // flat ring that spreads out over the floor (warp, puff knock, heal)
  floorRing(pos, color, radius = 6, life = 0.6) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(1, 0.12, 8, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
    r.rotation.x = Math.PI / 2; r.position.copy(pos); this.add({ obj: r, life, fring: true, radius });
  }
  // Alien warp marker: a glowing green pad + floating ring that stays until removed
  warpMarker(pos) {
    const g = new THREE.Group(); g.position.copy(pos);
    const pad = new THREE.Mesh(new THREE.CircleGeometry(1.6, 32), new THREE.MeshBasicMaterial({ color: 0x6dff5a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
    pad.rotation.x = -Math.PI / 2; pad.position.y = 0.08;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.1, 8, 32), new THREE.MeshBasicMaterial({ color: 0xbaff8a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 1;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.4, 6, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x5dff4a, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    col.position.y = 3; g.add(pad, ring, col); g.userData.ring = ring;
    this.scene.add(g); g.userData.t = 0; return g;
  }
  add(it) { it.age = 0; this.scene.add(it.obj); this.items.push(it); }
  update(dt) {
    this.items = this.items.filter(it => {
      it.age += dt; const k = it.age / it.life, o = it.obj;
      if (it.drop) {
        it.v.y -= 30 * dt; o.position.addScaledVector(it.v, dt);
        if (o.position.y < it.floorY + 0.1) { o.position.y = it.floorY + 0.1; it.v.multiplyScalar(0.3); it.v.y = Math.abs(it.v.y) * 0.3; o.scale.y = 0.4; o.scale.x = o.scale.z = 1.5; }
        if (k > 0.6) o.material.opacity = 0.85 * (1 - (k - 0.6) / 0.4);
      } else if (it.splat) {
        const grow = Math.min(1, it.age / 0.18); o.scale.set(it.size * grow, it.size * grow, 1);
        o.material.opacity = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      } else if (it.ring) { o.scale.setScalar(1 + k * 3); o.material.opacity = 0.9 * (1 - k); }
      else if (it.float) { o.position.addScaledVector(it.v, dt); o.material.opacity = 0.45 * (1 - k); o.scale.setScalar(1 + k * 0.5); }
      else if (it.v) { o.position.addScaledVector(it.v, dt); if (it.fade) o.material.opacity = 0.8 * (1 - k); }
      if (it.face && window.__camera) o.lookAt(window.__camera.position);
      if (k >= 1) { o.removeFromParent(); return false; }
      return true;
    });
  }
}
