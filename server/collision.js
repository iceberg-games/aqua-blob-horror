// Loads the map collision mesh into a BVH so the server can check line of sight
// (no hitting or bubbling through walls).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const here = path.dirname(fileURLToPath(import.meta.url));
let bvh = null;
export async function loadCollision() {
  const candidates = [path.join(here, 'map_collision.glb'), path.join(here, '../public/assets/map_collision.glb')];
  const file = candidates.find(f => fs.existsSync(f));
  if (!file) { console.warn('[collision] no map_collision.glb found; line-of-sight checks disabled'); return; }
  const buf = fs.readFileSync(file);
  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', res, rej));
  gltf.scene.updateMatrixWorld(true);
  let geo = null;
  gltf.scene.traverse(o => { if (o.isMesh && !geo) { geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld); } });
  bvh = new MeshBVH(geo);
  console.log('[collision] loaded', file, geo.index ? geo.index.count / 3 : 0, 'tris');
}
const _ray = new THREE.Ray(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
// true if the straight line between a and b (arrays) is not blocked by walls
export function lineClear(a, b) {
  if (!bvh) return true;
  _a.set(a[0], a[1], a[2]); _b.set(b[0], b[1], b[2]);
  const d = _a.distanceTo(_b); if (d < 0.01) return true;
  _ray.origin.copy(_a); _ray.direction.copy(_b).sub(_a).normalize();
  const hit = bvh.raycastFirst(_ray, THREE.DoubleSide, 0, d);
  return !hit || hit.distance >= d - 0.05;
}
// distance a projectile can travel from a along dir before hitting a wall
export function rayDist(a, dir, max) {
  if (!bvh) return max;
  _ray.origin.set(a[0], a[1], a[2]); _ray.direction.set(dir[0], dir[1], dir[2]).normalize();
  const hit = bvh.raycastFirst(_ray, THREE.DoubleSide, 0, max);
  return hit ? hit.distance : max;
}
