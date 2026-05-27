import { createScene } from './Scene.js';
import { Flag } from './Flag.js';
import {
  initParticles, stepVerlet, satisfyConstraints,
  adaptSubsteps, getSubsteps, DT, setGrav,
} from './Cloth.js';
import { computeWindForces, windForces, setWind, setAngle } from './Wind.js';

const canvas = document.getElementById('c');
const { renderer, scene, camera } = createScene(canvas);
const flag = new Flag(scene);

let numRings = 3;
let stiffness = 15;
initParticles(numRings);

let time = 0;
let lastTimestamp = null;

function loop(timestamp) {
  requestAnimationFrame(loop);
  const deltaMs = lastTimestamp != null ? Math.min(timestamp - lastTimestamp, 100) : 16.7;
  lastTimestamp = timestamp;
  adaptSubsteps(deltaMs);

  const substeps = getSubsteps();
  const sdt = DT / substeps;
  for (let s = 0; s < substeps; s++) {
    computeWindForces(time + s * sdt);
    stepVerlet(sdt, windForces);
    satisfyConstraints(stiffness);
  }
  time += DT;

  flag.update();
  renderer.render(scene, camera);
}
requestAnimationFrame(loop);

function bind(rangeId, outId, cb, suffix = '') {
  const el = document.getElementById(rangeId);
  const out = document.getElementById(outId);
  el.addEventListener('input', () => { cb(+el.value); out.textContent = el.value + suffix; });
}

bind('rWind',  'oWind',  v => setWind(v));
bind('rAngle', 'oAngle', v => setAngle(v), '°');
bind('rGrav',  'oGrav',  v => setGrav(v));
bind('rStiff', 'oStiff', v => { stiffness = v; });

document.getElementById('sRings').addEventListener('change', e => {
  numRings = +e.target.value;
  flag.setNumRings(numRings);
  initParticles(numRings);
});

document.getElementById('flagFile').addEventListener('change', e => {
  const file = e.target.files[0];
  if (!file) return;
  const url = URL.createObjectURL(file);
  document.querySelectorAll('.fb').forEach(x => x.classList.remove('on'));
  flag.setTextureFromURL(url);
});

document.getElementById('flagBtns').addEventListener('click', e => {
  const b = e.target.closest('[data-f]');
  if (!b) return;
  document.querySelectorAll('.fb').forEach(x => x.classList.remove('on'));
  b.classList.add('on');
  document.getElementById('flagFile').value = '';
  flag.setTexture(b.dataset.f);
});
