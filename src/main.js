import { createScene } from './Scene.js';
import { Flag } from './Flag.js';
import {
  initParticles, stepVerlet, satisfyConstraints, satisfyTethers,
  adaptSubsteps, getSubsteps, DT, setGrav,
  MOUNT_RINGS, MOUNT_HALYARD,
} from './Cloth.js';
import { computeWindForces, windForces, setWind, setAngle } from './Wind.js';

const canvas = document.getElementById('c');
const { renderer, scene, camera } = createScene(canvas);
const flag = new Flag(scene);

let numRings = 3;
let stiffness = 15;
let mount = MOUNT_RINGS;
let tension = 0.12;
initParticles(numRings, mount, tension);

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
    satisfyTethers();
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

function remount() {
  flag.setMount(mount);
  flag.setNumRings(numRings);
  initParticles(numRings, mount, tension);
}

document.getElementById('sMount').addEventListener('change', e => {
  mount = e.target.value;
  document.getElementById('ringsRow').style.display = mount === MOUNT_HALYARD ? 'none' : '';
  document.getElementById('tensionRow').style.display = mount === MOUNT_HALYARD ? '' : 'none';
  remount();
});

document.getElementById('sRings').addEventListener('change', e => {
  numRings = +e.target.value;
  remount();
});

bind('rTension', 'oTension', v => { tension = v / 100; remount(); });

document.getElementById('flagUrlLoad').addEventListener('click', () => {
  const url = document.getElementById('flagUrl').value.trim();
  if (!url) return;
  document.querySelectorAll('.fb').forEach(x => x.classList.remove('on'));
  flag.setTextureFromURL(url);
});

document.getElementById('flagBtns').addEventListener('click', e => {
  const b = e.target.closest('[data-f]');
  if (!b) return;
  document.querySelectorAll('.fb').forEach(x => x.classList.remove('on'));
  b.classList.add('on');
  document.getElementById('flagUrl').value = '';
  flag.setTexture(b.dataset.f);
});
