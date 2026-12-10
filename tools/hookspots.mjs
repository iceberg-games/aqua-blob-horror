// Picks + validates preset HookSpot_XX positions against the collision mesh.
// Output: shared/hookspots.json (three.js coords: x=bx, y=bz, z=-by). Re-run after map changes.
import fs from 'fs';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const L = JSON.parse(fs.readFileSync('assets-src/mansion/layout.json'));
const buf = fs.readFileSync('public/assets/map_collision.glb');
const gltf = await new Promise((res, rej) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej));
// validate against the collision mesh AND the visual map (pipes, cables, plants aren't in the collision mesh)
const vbuf = fs.readFileSync('public/assets/map.glb');
const vis = await new Promise((res, rej) => new GLTFLoader().parse(vbuf.buffer.slice(vbuf.byteOffset, vbuf.byteOffset + vbuf.byteLength), '', res, rej));
const geos = [];
for (const sc of [gltf.scene, vis.scene]) { sc.updateMatrixWorld(true); sc.traverse(o => { if (o.isMesh && !/OUTSIDE|FISH_|caustic/i.test(o.name + (o.material && o.material.name))) { const g = new THREE.BufferGeometry(); g.setAttribute('position', o.geometry.getAttribute('position')); if (o.geometry.index) g.setIndex(o.geometry.index); const n = g.index ? g.toNonIndexed() : g; n.applyMatrix4(o.matrixWorld); geos.push(n); } }); }
const { mergeGeometries } = await import('three/examples/jsm/utils/BufferGeometryUtils.js');
const geo = mergeGeometries(geos);
const bvh = new MeshBVH(geo);
const ray = new THREE.Raycaster();
const tgt = {};
function clearance(x, y, z) { // horizontal clearance: rays in 24 dirs at several heights
  let m = 1e9, cp = null; const open = new THREE.Vector3();
  for (const h of [0.8, 3, 6, 8.5, 10.2]) for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2, dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    ray.set(new THREE.Vector3(x, y + h, z), dir); ray.far = 30;
    const hit = bvh.raycastFirst(ray.ray, THREE.DoubleSide);
    if (hit && hit.distance < m) m = hit.distance;
    if (hit && h === 3 && (!cp || hit.distance < cp.d)) { cp = hit.point.clone(); cp.d = hit.distance; }
    if (h === 3) open.addScaledVector(dir, Math.min(15, hit ? hit.distance : 15));
  }
  return { d: m, cp, open };
}
function floorAt(x, z, top) {
  ray.set(new THREE.Vector3(x, top, z), new THREE.Vector3(0, -1, 0));
  const hit = bvh.raycastFirst(ray.ray, THREE.DoubleSide);
  return hit && hit.face.normal.y > 0.95 ? hit.point.y : null;
}
const avoid = [];
for (const m of L.markers) if (m.kind !== 'hide') avoid.push([m.x, -m.y, 12]);
for (const d of L.doors) avoid.push([d.x, -d.y, 9]);
const MINC = { Bed1: 2.8, Bed2: 2.8, Bed3: 2.8, Bed4: 2.8 };
const extraRooms = [{ name: 'LobbyBalcony', x0: -45, x1: 45, y0: -40, y1: 40, fz: 23 }];
const want = { LobbyBalcony: 1, Bed1: 1, Lobby: 1, Kelp: 2, Filtration: 1, SouthHall: 2, Kitchen: 1, Lounge: 1, StairHall: 1, Gallery: 1, NorthHall: 2, BedHall: 1, Bed2: 1, Bed3: 1 };
const spots = [];
for (const r of [...L.rooms, ...extraRooms]) {
  const n = want[r.name]; if (!n) continue;
  const cands = []; const stat = [];
  for (let bx = r.x0 + 3; bx <= r.x1 - 3; bx += 1) for (let by = r.y0 + 3; by <= r.y1 - 3; by += 1) {
    const x = bx, z = -by;
    const fy = floorAt(x, z, r.fz + 6); if (fy === null || Math.abs(fy - r.fz) > 0.3) continue;
    if (avoid.some(([ax, az, rad]) => Math.hypot(ax - x, az - z) < rad)) continue;
    // hooks are ~10.5 tall: need open space overhead (no pipes/ceilings)
    ray.set(new THREE.Vector3(x, fy + 0.5, z), new THREE.Vector3(0, 1, 0)); ray.far = 11.5;
    if (bvh.raycastFirst(ray.ray, THREE.DoubleSide, 0, 11.5)) continue;
    ray.far = Infinity;
    const c = clearance(x, fy, z);
    stat.push(c.d); if (c.d < (MINC[r.name] || 3.6) || c.d > 5.5) continue;
    // floor must be flat all around radius 3
    let flat = true;
    for (let a = 0; a < 8 && flat; a++) { const f = floorAt(x + 3 * Math.cos(a), z + 3 * Math.sin(a), fy + 3); if (f === null || Math.abs(f - fy) > 0.2) flat = false; }
    if (!flat) continue;
    cands.push({ x, y: fy, z, d: c.d, face: Math.atan2(x - c.cp.x, z - c.cp.z) });  // face away from the nearest wall
  }
  console.log(r.name, stat.length, Math.min(...stat).toFixed(2), Math.max(...stat).toFixed(2), cands.length); cands.sort((a, b) => a.d - b.d);
  const picked = [];
  for (const c of cands) {
    if (picked.length >= n) break;
    if (picked.every(p => Math.hypot(p.x - c.x, p.z - c.z) > 30) && spots.every(p => Math.hypot(p.x - c.x, p.z - c.z, p.y - c.y) > 20)) picked.push(c);
  }
  if (picked.length < n) console.log('WARN room', r.name, 'only', picked.length, 'of', n, 'cands', cands.length);
  for (const p of picked) spots.push({ ...p, room: r.name });
}
const out = spots.map((s, i) => ({ name: 'HookSpot_' + String(i + 1).padStart(2, '0'), room: s.room, x: +s.x.toFixed(2), y: +s.y.toFixed(2), z: +s.z.toFixed(2), face: +s.face.toFixed(3), clearance: +s.d.toFixed(2) }));
fs.writeFileSync('shared/hookspots.json', JSON.stringify(out, null, 1));
console.log(out.length, 'hooks'); console.table(out);
