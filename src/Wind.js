import { COLS, ROWS, px, py, pz, pinned, vtx } from './Cloth.js';

const vCount = (COLS + 1) * (ROWS + 1);
export const windForces = new Float32Array(vCount * 3);

const TRAVEL_DELAY = 0.45;
const GUST_PERIOD = 4.0;
const GUST_AMP = 0.3;

const PUSH_SCALE = 0.0022;
const AERO_SCALE = 0.0016;
const TURB_SCALE = 0.00014;

let windPow = 40;
let windAngle = 0;

export function setWind(v) { windPow = v; }
export function setAngle(v) { windAngle = v; }

function spatialNoise(x, y, z, t) {
  // two octaves: slow billow + fast micro-flutter
  const slow = Math.sin(x * 3.2 + t) * Math.cos(y * 2.1 + t * 0.75)
             + Math.sin(x * 6.1 + t * 1.5 + z * 2.0) * 0.45;
  const fast = Math.sin(x * 14.0 + t * 3.2) * Math.cos(y * 9.0 + t * 2.6) * 0.5
             + Math.sin(z * 11.0 + t * 4.1) * 0.3;
  return slow + fast;
}

export function computeWindForces(time) {
  windForces.fill(0);

  const wRad = windAngle * Math.PI / 180;
  const wDirX = Math.cos(wRad);
  const wDirZ = Math.sin(wRad);

  const gustFreq = (Math.PI * 2) / GUST_PERIOD;
  const gust = 1 + GUST_AMP * Math.sin(time * gustFreq);

  // force scales as windPow^3.0 — ~16× stronger at 100 vs 40
  const windCurve = Math.pow(windPow / 40, 3.0) * 40;
  const steady = windCurve * PUSH_SCALE * gust;

  // wave travels faster in strong wind: period shrinks from 0.7s→0.28s across 0–100
  const wavePeriod = 0.7 * 40 / Math.max(windPow, 1);
  const waveFreq = (Math.PI * 2) / wavePeriod;

  // turbulence stays linear (not power-curved) so it doesn't drown the texture at max wind
  const t = time * (2.8 + windPow * 0.03);

  // Step 3 — per-vertex travelling-wave push (always non-negative envelope)
  for (let r = 0; r <= ROWS; r++) {
    for (let c = 0; c <= COLS; c++) {
      const i = vtx(c, r);
      if (pinned[i]) continue;
      const colFrac = c / COLS;
      const phase = time * waveFreq - colFrac * TRAVEL_DELAY * Math.PI * 2;
      // 0.5..1.0 envelope: never goes to zero, never pulls
      const envelope = 0.5 + 0.5 * Math.sin(phase);
      const turb = spatialNoise(px[i], py[i], pz[i], t) * windPow * TURB_SCALE;

      const force = steady * envelope * colFrac;
      // turbulence shakes X and Z independently (perpendicular ripple)
      windForces[i*3]   += force * wDirX + turb * colFrac;
      windForces[i*3+2] += force * wDirZ + turb * 0.6 * colFrac;
    }
  }

  // Step 2 — per-quad aerodynamic drag (face normal · wind), additive
  const aeroMag = windCurve * AERO_SCALE;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const i00 = vtx(c, r), i10 = vtx(c+1, r);
      const i01 = vtx(c, r+1), i11 = vtx(c+1, r+1);

      const ax = px[i10]-px[i00], ay = py[i10]-py[i00], az = pz[i10]-pz[i00];
      const bx = px[i11]-px[i00], by = py[i11]-py[i00], bz = pz[i11]-pz[i00];
      let nx = ay*bz - az*by;
      let ny = az*bx - ax*bz;
      let nz = ax*by - ay*bx;
      const nlen = Math.sqrt(nx*nx + ny*ny + nz*nz) + 1e-9;
      nx /= nlen; ny /= nlen; nz /= nlen;

      // |dot| — billows both faces; sign of normal depends on flag orientation
      const dot = Math.abs(nx * wDirX + nz * wDirZ);
      const colFrac = (c + 0.5) / COLS;

      const fx = wDirX * dot * aeroMag * colFrac * 0.25;
      const fz = wDirZ * dot * aeroMag * colFrac * 0.25;

      for (const vi of [i00, i10, i01, i11]) {
        if (pinned[vi]) continue;
        windForces[vi*3]   += fx;
        windForces[vi*3+2] += fz;
      }
    }
  }
}
