// Renderer, lights, glossy environment reflections and fog shared by the game, menu and preview pages.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
export function makeRenderer(canvas, { mobile = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.82;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.55;
  scene.background = new THREE.Color(0xbfefff);
  scene.fog = new THREE.Fog(0xcff3ff, 90, 420);
  scene.add(new THREE.HemisphereLight(0xeaf8ff, 0x5fb8e0, 0.9));
  const sun = new THREE.DirectionalLight(0xffffff, 0.9); sun.position.set(60, 120, 40); scene.add(sun);
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 2000);
  camera.rotation.order = 'YXZ';
  return { renderer, scene, camera };
}
