import { clock } from './clock.js';
// Local player movement (client-side prediction) with capsule-vs-BVH collision (three-mesh-bvh pattern),
// plus the camera: third-person for survivors, first-person for the killer (like DBD).
import * as THREE from 'three';
import { CONFIG as C } from '../shared/config.js';

const _box = new THREE.Box3(), _seg = new THREE.Line3(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _tri = new THREE.Vector3(), _cap = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class LocalPlayer {
  constructor(world) {
    this.world = world; this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.onGround = false;
    this.radius = 1.3; this.height = 4.4; // capsule: segment from radius to height-radius
    this.ry = 0; this.stamina = C.STAMINA_MAX; this.moving = false; this.sprinting = false;
    this.dash = null; // {dir, speed, until}
    this.camDist = 10;
  }
  setRole(role) { this.radius = role === 'killer' ? 1.7 : 1.3; this.height = role === 'killer' ? 6 : 4.4; }
  teleport(p) { this.pos.set(p[0], p[1], p[2]); this.vel.set(0, 0, 0); this.dash = null; }
  bounce(v) { this.vel.y = v; this.onGround = false; }
  startDash(dir, speed, time) { this.dash = { dir: dir.clone().setY(0).normalize(), speed, until: clock.now() / 1000 + time }; }
  // input: {move:{x,y}, sprint, yaw}; mods: {speedMul, locked, crawl, role}
  update(dt, input, mods) {
    const t = clock.now() / 1000;
    if (mods.locked) { this.vel.set(0, 0, 0); this.moving = false; return; }
    const fwd = _v.set(-Math.sin(input.yaw), 0, -Math.cos(input.yaw));
    const right = _v2.set(Math.cos(input.yaw), 0, -Math.sin(input.yaw));
    const wish = new THREE.Vector3().addScaledVector(fwd, input.move.y).addScaledVector(right, input.move.x);
    let mag = Math.min(1, wish.length()); if (mag > 0.01) wish.normalize();
    let speed;
    if (mods.role === 'killer') speed = mods.carrying ? C.CARRY_SPEED : C.KILLER_SPEED;
    else if (mods.crawl) speed = C.CRAWL_SPEED;
    else {
      const wantSprint = input.sprint && mag > 0.1 && this.stamina > 1;
      this.sprinting = wantSprint;
      speed = wantSprint ? C.SURVIVOR_SPRINT : C.SURVIVOR_WALK;
      this.stamina = Math.max(0, Math.min(C.STAMINA_MAX, this.stamina + (wantSprint ? -C.STAMINA_DRAIN : C.STAMINA_REGEN) * dt));
    }
    speed *= mods.speedMul;
    let hv;
    if (this.dash && t < this.dash.until) { hv = this.dash.dir.clone().multiplyScalar(this.dash.speed); mag = 1; }
    else { this.dash = null; hv = wish.multiplyScalar(speed * mag); }
    // smooth acceleration
    const k = Math.min(1, dt * (this.dash ? 30 : 12));
    this.vel.x += (hv.x - this.vel.x) * k; this.vel.z += (hv.z - this.vel.z) * k;
    if (this.onGround && input.jump && !mods.crawl) { this.vel.y = C.JUMP_VELOCITY; this.onGround = false; }
    this.vel.y -= C.GRAVITY * dt; if (this.onGround && this.vel.y < 0) this.vel.y = Math.max(this.vel.y, -5);
    this.moving = mag > 0.1;
    if (this.moving || this.dash) this.ry = Math.atan2(hv.x, hv.z);
    // integrate in substeps for stability
    const steps = Math.ceil(Math.max(1, this.vel.length() * dt / (this.radius * 0.6)));
    const sdt = dt / Math.min(steps, 8);
    for (let i = 0; i < Math.min(steps, 8); i++) this.step(sdt);
  }
  step(dt) {
    const bvh = this.world.bvh, r = this.radius;
    this.pos.addScaledVector(this.vel, dt);
    _seg.start.set(this.pos.x, this.pos.y + r, this.pos.z); _seg.end.set(this.pos.x, this.pos.y + this.height - r, this.pos.z);
    const before = _seg.start.clone();
    _box.makeEmpty(); _box.expandByPoint(_seg.start); _box.expandByPoint(_seg.end); _box.min.addScalar(-r); _box.max.addScalar(r);
    bvh.shapecast({
      intersectsBounds: b => b.intersectsBox(_box),
      intersectsTriangle: tri => {
        const d = tri.closestPointToSegment(_seg, _tri, _cap);
        if (d < r) {
          const depth = r - d, dir = _cap.sub(_tri).normalize();
          _seg.start.addScaledVector(dir, depth); _seg.end.addScaledVector(dir, depth);
        }
      },
    });
    const delta = _seg.start.clone().sub(before);
    this.onGround = delta.y > Math.abs(dt * this.vel.y * 0.25);
    const off = Math.max(0, delta.length() - 1e-5);
    delta.normalize().multiplyScalar(off);
    this.pos.add(delta);
    if (this.onGround) this.vel.y = 0; else if (delta.lengthSq() > 0) { delta.normalize(); this.vel.addScaledVector(delta, -delta.dot(this.vel)); }
  }
}

// camera rig
const _ray = new THREE.Ray();
export function updateCamera(camera, world, target, yaw, pitch, mode, dt, shake = 0, heightOff = 4) {
  camera.rotation.set(pitch, yaw, 0);
  if (mode === 'first') {
    camera.position.set(target.x, target.y + heightOff, target.z);
  } else {
    const pivot = new THREE.Vector3(target.x, target.y + heightOff, target.z);
    const back = new THREE.Vector3(0, 0, 1).applyEuler(camera.rotation);
    let dist = 10;
    // pull the camera in front of walls
    _ray.origin.copy(pivot); _ray.direction.copy(back);
    const hit = world.bvh.raycastFirst(_ray, THREE.DoubleSide, 0, dist + 0.6);
    if (hit) dist = Math.max(1.2, hit.distance - 0.6);
    const right = new THREE.Vector3(1, 0, 0).applyEuler(camera.rotation);
    camera.position.copy(pivot).addScaledVector(back, dist).addScaledVector(right, 1.2 * Math.min(1, dist / 6));
  }
  if (shake > 0) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; camera.rotation.z += (Math.random() - 0.5) * shake * 0.05; }
}
