import * as THREE from 'three';
import { FH } from './Cloth.js';

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  renderer.setClearColor(0x7aafc8);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x9ac2d8, 0.042);

  const camera = new THREE.PerspectiveCamera(42, canvas.clientWidth / canvas.clientHeight, 0.1, 80);
  camera.position.set(2.6, 0.3, 4.4);
  camera.lookAt(1.2, 0.2, 0);

  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const sun = new THREE.DirectionalLight(0xfff5e0, 1.1);
  sun.position.set(6, 10, 5);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xc0d8f0, 0.35);
  fill.position.set(-5, 2, -3);
  scene.add(fill);

  const poleH = 5.6;
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.028, poleH, 8),
    new THREE.MeshStandardMaterial({ color: 0x999999, roughness: 0.3, metalness: 0.8 })
  );
  pole.position.set(0, poleH/2 - 2.1, 0);
  scene.add(pole);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.MeshStandardMaterial({ color: 0x3d7535, roughness: 0.95 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -2.1, 0);
  scene.add(ground);

  new ResizeObserver(() => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }).observe(canvas);

  return { renderer, scene, camera };
}
