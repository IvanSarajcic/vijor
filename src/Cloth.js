export const COLS = 18;
export const ROWS = 12;
export const FW = 2.2;
export const FH = FW * (ROWS / COLS);

const BASE_SUBSTEPS = 8;
export const CITERS = 3;
// physics-time per real frame — higher = livelier motion (was 1/60)
export const DT = 1 / 20;

export const vCount = (COLS + 1) * (ROWS + 1);

export const px = new Float32Array(vCount);
export const py = new Float32Array(vCount);
export const pz = new Float32Array(vCount);
const ox = new Float32Array(vCount);
const oy = new Float32Array(vCount);
const oz = new Float32Array(vCount);
export const pinned = new Uint8Array(vCount);

export function vtx(c, r) { return r * (COLS + 1) + c; }

export const MOUNT_RINGS = 'rings';
export const MOUNT_HALYARD = 'halyard';

// soft positional tethers: each solver pass, pull a vertex back toward a fixed
// anchor by a per-axis factor (0 = free, 1 = rigid). { i, ax, ay, az, kx, ky, kz }
export const tethers = [];

export function getPinnedRows(n) {
  return Array.from({ length: n }, (_, i) => Math.round(i / (n - 1) * ROWS));
}

export function initParticles(numRings, mount = MOUNT_RINGS, tension = 0.12) {
  tethers.length = 0;
  // halyard: only the top hoist corner is clipped tight; the rest hangs on the rope
  const ps = mount === MOUNT_HALYARD ? new Set([0]) : new Set(getPinnedRows(numRings));
  for (let r = 0; r <= ROWS; r++) for (let c = 0; c <= COLS; c++) {
    const i = vtx(c, r);
    px[i] = ox[i] = (c / COLS) * FW;
    py[i] = oy[i] = -(r / ROWS) * FH + FH / 2;
    pz[i] = oz[i] = 0;
    pinned[i] = (c === 0 && ps.has(r)) ? 1 : 0;
  }
  if (mount === MOUNT_HALYARD) {
    // bottom carabiner: tied by the halyard to the cleat at the pole base.
    // tight along the pole line (x,y) so it can't drift or drop; looser
    // out-of-plane (z) so the lower hoist can still lift and billow in wind.
    const bi = vtx(0, ROWS);
    tethers.push({ i: bi, ax: px[bi], ay: py[bi], az: pz[bi],
                   kx: tension, ky: tension, kz: tension * 0.35 });
  }
}

// pull tethered vertices toward their anchors — call once per solver pass
export function satisfyTethers() {
  for (let t = 0; t < tethers.length; t++) {
    const th = tethers[t], i = th.i;
    px[i] += (th.ax - px[i]) * th.kx;
    py[i] += (th.ay - py[i]) * th.ky;
    pz[i] += (th.az - pz[i]) * th.kz;
  }
}

const restH = FW / COLS;
const restV = FH / ROWS;
const restD = Math.sqrt(restH * restH + restV * restV);
// per-constraint stiffness multiplier: structural=1.0, shear=0.9, bending=0.12
// low bending stiffness is what separates cloth from plastic sheet
export const cA = [], cB = [], cR = [], cK = [];
for (let r = 0; r <= ROWS; r++) for (let c = 0; c <= COLS; c++) {
  if (c < COLS)             { cA.push(vtx(c,r));   cB.push(vtx(c+1,r));   cR.push(restH); cK.push(1.0); }
  if (r < ROWS)             { cA.push(vtx(c,r));   cB.push(vtx(c,r+1));   cR.push(restV); cK.push(1.0); }
  if (c < COLS && r < ROWS) {
    cA.push(vtx(c,r));   cB.push(vtx(c+1,r+1)); cR.push(restD); cK.push(0.55);
    cA.push(vtx(c+1,r)); cB.push(vtx(c,r+1));   cR.push(restD); cK.push(0.55);
  }
  if (c + 2 <= COLS) { cA.push(vtx(c,r)); cB.push(vtx(c+2,r)); cR.push(restH*2); cK.push(0.04); }
  if (r + 2 <= ROWS) { cA.push(vtx(c,r)); cB.push(vtx(c,r+2)); cR.push(restV*2); cK.push(0.04); }
}
const nC = cA.length;

const AIR_RESISTANCE = 0.004;
const MAX_VEL = 0.2;

let _gravPow = 11;
export function setGrav(v) { _gravPow = v; }

let _substeps = BASE_SUBSTEPS;
export function getSubsteps() { return _substeps; }
export function adaptSubsteps(deltaMs) {
  const TARGET_MS = 16.7;
  _substeps = Math.max(3, Math.min(12, Math.round(TARGET_MS / deltaMs * BASE_SUBSTEPS)));
}

export function stepVerlet(dt, windForces) {
  const grav = _gravPow * 0.011 * dt * dt;
  const dt2 = dt * dt;
  for (let i = 0; i < vCount; i++) {
    if (pinned[i]) continue;
    const vx = px[i] - ox[i];
    const vy = py[i] - oy[i];
    const vz = pz[i] - oz[i];
    const speed = Math.sqrt(vx*vx + vy*vy + vz*vz);
    const drag = AIR_RESISTANCE * speed;
    const scale = speed > 1e-9 ? Math.min(speed, MAX_VEL) / speed : 1;
    ox[i] = px[i]; oy[i] = py[i]; oz[i] = pz[i];
    const fx = windForces[i*3], fz = windForces[i*3+2];
    px[i] += (vx - vx*drag) * scale + fx * dt2;
    py[i] += (vy - vy*drag) * scale - grav;
    pz[i] += (vz - vz*drag) * scale + fz * dt2;
  }
}

export function satisfyConstraints(stiffness) {
  const kBase = stiffness / 15;
  for (let iter = 0; iter < CITERS; iter++) {
    for (let i = 0; i < nC; i++) {
      const ia = cA[i], ib = cB[i], rest = cR[i];
      const dx = px[ib]-px[ia], dy = py[ib]-py[ia], dz = pz[ib]-pz[ia];
      const len = Math.sqrt(dx*dx + dy*dy + dz*dz);
      const diff = (len - rest) / (len + 1e-9) * 0.5 * kBase * cK[i];
      const ex = diff*dx, ey = diff*dy, ez = diff*dz;
      if (!pinned[ia]) { px[ia]+=ex; py[ia]+=ey; pz[ia]+=ez; }
      if (!pinned[ib]) { px[ib]-=ex; py[ib]-=ey; pz[ib]-=ez; }
    }
  }
}
