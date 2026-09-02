import * as THREE from 'three';

export const GROUND_Y = -2.4;
// raised by ~1/4 flag height so the finial clears the top of the flag
export const POLE_TOP_Y = 2.27;
// how far the flag's top hangs below the pole top — the single knob for
// finial-vs-flag spacing (larger = flag lower / more gap under the finial)
export const FLAG_DROP = 0.7;

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
  renderer.setClearColor(0x7aafc8);

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x9ac2d8, 0.042);

  // camera pulled back slightly and looking up so finial is visible
  const camera = new THREE.PerspectiveCamera(42, canvas.clientWidth / canvas.clientHeight, 0.1, 80);
  camera.position.set(2.8, 0.1, 5.2);
  camera.lookAt(0.8, 0.7, 0);

  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const sun = new THREE.DirectionalLight(0xfff5e0, 1.1);
  sun.position.set(6, 10, 5);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xc0d8f0, 0.35);
  fill.position.set(-5, 2, -3);
  scene.add(fill);

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x999999, roughness: 0.3, metalness: 0.8 });

  // pole: from ground to POLE_TOP_Y
  const poleH = POLE_TOP_Y - GROUND_Y; // 4.0
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.032, poleH, 10), poleMat);
  pole.position.set(0, GROUND_Y + poleH / 2, 0);
  scene.add(pole);

  // finial: small sphere + short neck cylinder
  const finialMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.2, metalness: 0.95 });
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.12, 8), finialMat);
  neck.position.set(0, POLE_TOP_Y + 0.06, 0);
  scene.add(neck);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), finialMat);
  ball.position.set(0, POLE_TOP_Y + 0.19, 0);
  scene.add(ball);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.MeshStandardMaterial({ color: 0x3d7535, roughness: 0.95 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, GROUND_Y, 0);
  scene.add(ground);

  new ResizeObserver(() => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }).observe(canvas);

  return { renderer, scene, camera };
}
