#!/usr/bin/env node
// bake.js — runs the cloth simulation headless and records one seamless loop
// of vertex positions into a compact binary file for src/player.js.
//
// Usage:
//   node bake.js [--wind 40] [--angle 0] [--grav 22] [--stiff 15] [--rings 3]
//                [--frames 48] [--skip 2] [--out public/wave.bin]
//
//   --frames  target loop length in baked frames (actual length is searched ±50%)
//   --skip    sim frames per baked frame. 2 → 30fps playback. Use 1 for wind > 60
//             (the travelling wave gets too fast to sample at 30fps).

import { writeFileSync } from 'node:fs';
import {
  initParticles, stepVerlet, satisfyConstraints, DT,
  setGrav, COLS, ROWS, FW, FH, vCount, px, py, pz,
} from './src/Cloth.js';
import { computeWindForces, windForces, setWind, setAngle } from './src/Wind.js';

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const num = (k, d) => (args[k] !== undefined ? +args[k] : d);

const WIND  = num('wind', 40);
const ANGLE = num('angle', 0);
// the live app default (11) reads weightless once baked — 22 matches real flag heft
const GRAV  = num('grav', 22);
const STIFF = num('stiff', 15);
const RINGS = num('rings', 3);
const SKIP  = num('skip', 2);
const TARGET = num('frames', Math.round(96 / SKIP));
const OUT = args.out || 'public/wave.bin';

// playback fps that reproduces the live app's motion speed (DT physics per 60fps frame)
const FPS = Math.round(60 / SKIP);
const SUBSTEPS = 8;
const SETTLE = 600;            // sim frames before recording (flag reaches steady waving)
const POOL = Math.max(220, TARGET * 3 + 40);  // baked frames recorded to search for the best loop
const BLEND = Math.max(8, Math.round(TARGET / 4)); // crossfade window

setWind(WIND); setAngle(ANGLE); setGrav(GRAV);
initParticles(RINGS);

let time = 0;
function simFrame() {
  const sdt = DT / SUBSTEPS;
  for (let s = 0; s < SUBSTEPS; s++) {
    computeWindForces(time + s * sdt);
    stepVerlet(sdt, windForces);
    satisfyConstraints(STIFF);
  }
  time += DT;
}

for (let i = 0; i < SETTLE; i++) simFrame();

const stride = vCount * 3;
const pool = new Float32Array(POOL * stride);
for (let f = 0; f < POOL; f++) {
  for (let s = 0; s < SKIP; s++) simFrame();
  const base = f * stride;
  for (let i = 0; i < vCount; i++) {
    pool[base + i * 3]     = px[i];
    pool[base + i * 3 + 1] = py[i];
    pool[base + i * 3 + 2] = pz[i];
  }
}
if (!pool.every(Number.isFinite)) {
  console.error('simulation produced non-finite values — try lower wind or higher stiffness');
  process.exit(1);
}

// Find (start S, length M): the M-frame window whose following BLEND frames
// best match its own first BLEND frames — i.e. the most loopable segment.
function frameDist(a, b) {
  let d = 0;
  const pa = a * stride, pb = b * stride;
  for (let i = 0; i < stride; i++) { const e = pool[pa + i] - pool[pb + i]; d += e * e; }
  return d;
}
const Mmin = Math.max(16, Math.round(TARGET * 0.85));
const Mmax = Math.round(TARGET * 1.2);
let best = { cost: Infinity, S: 0, M: TARGET };
for (let M = Mmin; M <= Mmax; M++) {
  for (let S = 0; S + M + BLEND < POOL; S++) {
    let cost = 0;
    for (let j = 0; j < BLEND && cost < best.cost; j++) cost += frameDist(S + j, S + M + j);
    if (cost < best.cost) best = { cost, S, M };
  }
}
const { S, M } = best;

// Assemble the loop. First BLEND frames crossfade from the segment's tail
// continuation (S+M..) back into its head (S..), so frame M-1 → frame 0 is seamless.
const out = new Float32Array(M * stride);
for (let i = 0; i < M; i++) {
  const dst = i * stride, srcA = (S + i) * stride;
  if (i < BLEND) {
    const srcB = (S + M + i) * stride, w = i / BLEND;
    for (let k = 0; k < stride; k++) out[dst + k] = pool[srcB + k] * (1 - w) + pool[srcA + k] * w;
  } else {
    out.set(pool.subarray(srcA, srcA + stride), dst);
  }
}

// Quantize to uint16 with per-axis min/range.
const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < out.length; i++) {
  const a = i % 3;
  if (out[i] < min[a]) min[a] = out[i];
  if (out[i] > max[a]) max[a] = out[i];
}
const range = max.map((v, a) => Math.max(v - min[a], 1e-6));
const q = new Uint16Array(out.length);
for (let i = 0; i < out.length; i++) q[i] = Math.round((out[i] - min[i % 3]) / range[i % 3] * 65535);

const header = new ArrayBuffer(48);
const dv = new DataView(header);
[0x56, 0x4a, 0x52, 0x57].forEach((b, i) => dv.setUint8(i, b)); // 'VJRW'
dv.setUint8(4, 1);                 // version
dv.setUint8(5, COLS);
dv.setUint8(6, ROWS);
dv.setUint8(7, FPS);
dv.setUint16(8, M, true);
dv.setUint16(10, vCount, true);
dv.setUint8(12, RINGS);
dv.setUint8(13, Math.min(255, WIND));
dv.setUint16(14, 0, true);         // reserved
dv.setFloat32(16, FW, true);
dv.setFloat32(20, FH, true);
for (let a = 0; a < 3; a++) {
  dv.setFloat32(24 + a * 4, min[a], true);
  dv.setFloat32(36 + a * 4, range[a], true);
}
writeFileSync(OUT, Buffer.concat([Buffer.from(header), Buffer.from(q.buffer, q.byteOffset, q.byteLength)]));

console.log(`wind=${WIND} angle=${ANGLE} grav=${GRAV} stiff=${STIFF} rings=${RINGS}`);
console.log(`loop: ${M} frames at ${FPS}fps (${(M / FPS).toFixed(2)}s), start=${S}, blend=${BLEND}, seam cost=${best.cost.toExponential(2)}`);
console.log(`bounds: x[${min[0].toFixed(2)}..${max[0].toFixed(2)}] y[${min[1].toFixed(2)}..${max[1].toFixed(2)}] z[${min[2].toFixed(2)}..${max[2].toFixed(2)}]`);
console.log(`${OUT}: ${((48 + q.byteLength) / 1024).toFixed(1)} KB`);
