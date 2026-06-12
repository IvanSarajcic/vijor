// player.js — standalone player for baked flag-wave loops (produced by bake.js).
// No dependencies, no THREE.js — this file ships alone (~10KB) plus one wave.bin
// shared by every flag on the site.
//
// Usage:
//   import { createFlagWave, loadWaveData } from './player.js';
//   const player = await createFlagWave(canvas, { flag: svgUrlOrStringOrImage, data: '/wave.bin' });
//   player.pause(); player.play(); await player.setFlag(other); player.destroy();
//
// `data` may be a URL, an ArrayBuffer, or an already-parsed object from
// loadWaveData() — parse once and share it across players on the same page.

export async function loadWaveData(src) {
  const buf = src instanceof ArrayBuffer ? src : await (await fetch(src)).arrayBuffer();
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'VJRW') throw new Error('not a vijor wave file');
  const cols = dv.getUint8(5), rows = dv.getUint8(6), fps = dv.getUint8(7);
  const frames = dv.getUint16(8, true), vCount = dv.getUint16(10, true);
  const rings = dv.getUint8(12);
  const fw = dv.getFloat32(16, true), fh = dv.getFloat32(20, true);
  const min = [0, 1, 2].map(a => dv.getFloat32(24 + a * 4, true));
  const range = [0, 1, 2].map(a => dv.getFloat32(36 + a * 4, true));
  const q = new Uint16Array(buf.slice(48));
  const pos = new Float32Array(q.length);
  for (let i = 0; i < q.length; i++) { const a = i % 3; pos[i] = min[a] + (q[i] / 65535) * range[a]; }
  return { cols, rows, fps, frames, vCount, rings, fw, fh, pos };
}

// Rasterize an SVG (url or inline string) or raster image to a canvas texture.
async function rasterize(src, targetW) {
  let img = src;
  if (typeof src === 'string') {
    let text = null;
    if (/^\s*<svg[\s>]/i.test(src)) text = src;
    else if (/\.svg(\?|#|$)/i.test(src)) text = await (await fetch(src)).text();
    if (text !== null) {
      // explicit pixel size so all browsers rasterize it to canvas at full quality
      if (!/<svg[^>]*\swidth\s*=/i.test(text)) {
        const vb = /viewBox\s*=\s*"\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
        const w = vb ? +vb[1] : 900, h = vb ? +vb[2] : 600;
        text = text.replace(/<svg/i, `<svg width="${w}" height="${h}"`);
      }
      const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }));
      img = new Image();
      img.src = url;
      await img.decode();
      URL.revokeObjectURL(url);
    } else {
      img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = src;
      await img.decode();
    }
  }
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  const w = Math.min(Math.max(64, targetW), 1024);
  const h = Math.max(1, Math.round(w * ih / iw));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(img, 0, 0, w, h);
  return c;
}

const norm3 = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const shadeColor = b => `rgba(15,20,40,${Math.min(Math.max(1 - b, 0), 0.6).toFixed(3)})`;

const DEFAULTS = {
  data: '/wave.bin',
  camera: { eye: [1.55, -0.5, 5.4], target: [1.0, -0.18, 0], fov: 30 },
  light: [0.4, 0.55, 0.72],
  shading: 0.42,     // fold shading strength, 0 = flat
  pole: true,
  background: null,  // css color, or null = transparent
  speed: 1,
};

export async function createFlagWave(canvas, opts = {}) {
  const o = { ...DEFAULTS, ...opts, camera: { ...DEFAULTS.camera, ...(opts.camera || {}) } };
  const wave = o.data && o.data.pos ? o.data : await loadWaveData(o.data);
  const { cols, rows, fps, frames, vCount, fw, fh, pos } = wave;
  const L = norm3(o.light);

  const vtx = (c, r) => r * (cols + 1) + c;
  const uvU = new Float32Array(vCount), uvV = new Float32Array(vCount);
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    uvU[vtx(c, r)] = c / cols;
    uvV[vtx(c, r)] = r / rows;
  }

  // small canvases get a coarser triangle grid (step 2 → 4× fewer draws)
  let tris = [], nT = 0, depth, order, gridStep = 0;
  function rebuildTris(g) {
    gridStep = g;
    tris = [];
    for (let r = 0; r < rows; r += g) {
      const r2 = Math.min(r + g, rows);
      for (let c = 0; c < cols; c += g) {
        const c2 = Math.min(c + g, cols);
        const a = vtx(c, r), b = vtx(c2, r), d = vtx(c, r2), e = vtx(c2, r2);
        tris.push([a, b, e], [a, e, d]);
      }
    }
    nT = tris.length;
    depth = new Float32Array(nT);
    order = Array.from({ length: nT }, (_, i) => i);
  }

  const ctx = canvas.getContext('2d');
  const wx = new Float32Array(vCount), wy = new Float32Array(vCount), wz = new Float32Array(vCount);
  const sx = new Float32Array(vCount), sy = new Float32Array(vCount), sd = new Float32Array(vCount);
  const bright = new Float32Array(vCount);

  let tex = null, yScale = 1, flagSrc = null;
  let cw = 0, ch = 0, dpr = 1, fl = 1, E, R, U, F;

  function computeCamera() {
    const { eye, target, fov } = o.camera;
    E = eye;
    F = norm3([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]]);
    R = norm3(cross3(F, [0, 1, 0]));
    U = cross3(R, F);
    fl = (ch / 2) / Math.tan((fov / 2) * Math.PI / 180);
  }

  function resize() {
    cw = canvas.clientWidth || canvas.width;
    ch = canvas.clientHeight || canvas.height;
    dpr = devicePixelRatio || 1;
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    computeCamera();
    const g = cw * dpr < 320 ? 2 : 1;
    if (g !== gridStep) rebuildTris(g);
    // re-rasterize if the texture is now visibly undersized
    if (flagSrc && typeof flagSrc === 'string' && tex && cw * dpr > tex.width * 1.4) setFlag(flagSrc);
  }

  async function setFlag(src) {
    flagSrc = src;
    tex = await rasterize(src, Math.ceil((canvas.clientWidth || 320) * (devicePixelRatio || 1)));
    yScale = (tex.height / tex.width) / (fh / fw);   // adapt baked grid to this flag's aspect ratio
    if (!playing) renderStill();
  }

  function projPoint(x, y, z) {
    const dx = x - E[0], dy = y - E[1], dz = z - E[2];
    const cz = dx * F[0] + dy * F[1] + dz * F[2];
    const s = fl / cz;
    return [
      cw / 2 + (dx * R[0] + dy * R[1] + dz * R[2]) * s,
      ch / 2 - (dx * U[0] + dy * U[1] + dz * U[2]) * s,
      cz,
    ];
  }

  function setPose(t) {
    const f = ((t * fps * o.speed) % frames + frames) % frames;
    const i0 = Math.floor(f), i1 = (i0 + 1) % frames, w = f - i0;
    const a = i0 * vCount * 3, b = i1 * vCount * 3;
    for (let i = 0; i < vCount; i++) {
      wx[i] = pos[a + i * 3] * (1 - w) + pos[b + i * 3] * w;
      wy[i] = (pos[a + i * 3 + 1] * (1 - w) + pos[b + i * 3 + 1] * w) * yScale;
      wz[i] = pos[a + i * 3 + 2] * (1 - w) + pos[b + i * 3 + 2] * w;
    }
    for (let i = 0; i < vCount; i++) {
      const dx = wx[i] - E[0], dy = wy[i] - E[1], dz = wz[i] - E[2];
      const cz = dx * F[0] + dy * F[1] + dz * F[2];
      const s = fl / cz;
      sx[i] = cw / 2 + (dx * R[0] + dy * R[1] + dz * R[2]) * s;
      sy[i] = ch / 2 - (dx * U[0] + dy * U[1] + dz * U[2]) * s;
      sd[i] = cz;
    }
    // per-vertex normals from grid neighbors → smooth (Gouraud) shading
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const i = vtx(c, r);
        const cm = vtx(Math.max(c - 1, 0), r), cp = vtx(Math.min(c + 1, cols), r);
        const rm = vtx(c, Math.max(r - 1, 0)), rp = vtx(c, Math.min(r + 1, rows));
        const tx = wx[cp] - wx[cm], ty = wy[cp] - wy[cm], tz = wz[cp] - wz[cm];
        const bx = wx[rp] - wx[rm], by = wy[rp] - wy[rm], bz = wz[rp] - wz[rm];
        const nx = ty * bz - tz * by, ny = tz * bx - tx * bz, nz = tx * by - ty * bx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        const d = Math.abs((nx * L[0] + ny * L[1] + nz * L[2]) / nl);
        bright[i] = 1 - o.shading * (1 - d);   // facing light = full texture color
      }
    }
    for (let t2 = 0; t2 < nT; t2++) {
      const tri = tris[t2];
      depth[t2] = sd[tri[0]] + sd[tri[1]] + sd[tri[2]];
    }
    order.sort((p, q) => depth[q] - depth[p]); // painter's algorithm: far first
  }

  function drawPole() {
    const top = projPoint(-0.05, (fh / 2) * yScale + 0.22, 0);
    const bot = projPoint(-0.05, -fh * 2.5, 0);
    const w = Math.max(2.5, ch * 0.018);
    const g = ctx.createLinearGradient(top[0] - w, 0, top[0] + w, 0);
    g.addColorStop(0, '#8d949c'); g.addColorStop(0.45, '#dde2e7'); g.addColorStop(1, '#666c73');
    ctx.beginPath();
    ctx.moveTo(top[0], top[1]); ctx.lineTo(bot[0], bot[1]);
    ctx.lineWidth = w; ctx.strokeStyle = g; ctx.lineCap = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(top[0], top[1] - w * 1.1, w * 0.85, 0, Math.PI * 2);
    ctx.fillStyle = '#d4af37'; ctx.fill();
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (o.background) { ctx.fillStyle = o.background; ctx.fillRect(0, 0, cw, ch); }
    else ctx.clearRect(0, 0, cw, ch);
    if (o.pole) drawPole();
    const tw = tex.width, th = tex.height;
    for (const t of order) {
      const [i0, i1, i2] = tris[t];
      const x0 = sx[i0], y0 = sy[i0], x1 = sx[i1], y1 = sy[i1], x2 = sx[i2], y2 = sy[i2];
      // clip path inflated ~5% around centroid to hide hairline seams between triangles
      const gx = (x0 + x1 + x2) / 3, gy = (y0 + y1 + y2) / 3, k = 1.05;
      const p = new Path2D();
      p.moveTo(gx + (x0 - gx) * k, gy + (y0 - gy) * k);
      p.lineTo(gx + (x1 - gx) * k, gy + (y1 - gy) * k);
      p.lineTo(gx + (x2 - gx) * k, gy + (y2 - gy) * k);
      p.closePath();
      // affine map from texture px (uninflated) to screen — overlap shows correct neighbor texels
      const u0 = uvU[i0] * tw, v0 = uvV[i0] * th;
      const u1 = uvU[i1] * tw, v1 = uvV[i1] * th;
      const u2 = uvU[i2] * tw, v2 = uvV[i2] * th;
      const den = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
      if (!den) continue;
      const m11 = ((x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0)) / den;
      const m12 = ((y1 - y0) * (v2 - v0) - (y2 - y0) * (v1 - v0)) / den;
      const m21 = ((x2 - x0) * (u1 - u0) - (x1 - x0) * (u2 - u0)) / den;
      const m22 = ((y2 - y0) * (u1 - u0) - (y1 - y0) * (u2 - u0)) / den;
      ctx.save();
      ctx.clip(p);
      ctx.transform(m11, m12, m21, m22, x0 - m11 * u0 - m21 * v0, y0 - m12 * u0 - m22 * v0);
      ctx.drawImage(tex, 0, 0);
      ctx.restore();
      const b0 = bright[i0], b1 = bright[i1], b2 = bright[i2];
      const bMin = Math.min(b0, b1, b2);
      if (bMin < 0.995) {
        const bMax = Math.max(b0, b1, b2);
        const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
        if (bMax - bMin < 0.015 || !det) {
          ctx.fillStyle = shadeColor((b0 + b1 + b2) / 3);
        } else {
          // brightness is linear over the triangle, so a linear gradient renders
          // exact Gouraud shading: gradient axis = steepest-brightness direction
          const gA = ((b1 - b0) * (y2 - y0) - (b2 - b0) * (y1 - y0)) / det;
          const gB = ((b2 - b0) * (x1 - x0) - (b1 - b0) * (x2 - x0)) / det;
          const g2 = gA * gA + gB * gB;
          const tb = gA * (x1 - x0) + gB * (y1 - y0);
          const tc = gA * (x2 - x0) + gB * (y2 - y0);
          const tMin = Math.min(0, tb, tc), tMax = Math.max(0, tb, tc);
          const grad = ctx.createLinearGradient(
            x0 + gA * tMin / g2, y0 + gB * tMin / g2,
            x0 + gA * tMax / g2, y0 + gB * tMax / g2);
          grad.addColorStop(0, shadeColor(b0 + tMin));
          grad.addColorStop(1, shadeColor(b0 + tMax));
          ctx.fillStyle = grad;
        }
        ctx.fill(p);
      }
    }
  }

  // ── playback ──────────────────────────────────────────────────────────
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let raf = 0, playing = false, userPaused = false, visible = true, tAcc = 0, last = 0;

  function renderStill() { if (tex) { setPose(tAcc); draw(); } }

  function tick(now) {
    raf = requestAnimationFrame(tick);
    tAcc += Math.min((now - last) / 1000, 0.1);
    last = now;
    renderStill();
  }
  function update() {
    const should = visible && !userPaused && !reduced;
    if (should && !playing) { playing = true; last = performance.now(); raf = requestAnimationFrame(tick); }
    else if (!should && playing) { playing = false; cancelAnimationFrame(raf); }
  }

  const ro = new ResizeObserver(() => { resize(); if (!playing) renderStill(); });
  ro.observe(canvas);
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; update(); });
  io.observe(canvas);

  resize();
  await setFlag(o.flag);
  renderStill();
  update();

  return {
    play() { userPaused = false; update(); },
    pause() { userPaused = true; update(); renderStill(); },
    setFlag,
    destroy() { userPaused = true; update(); ro.disconnect(); io.disconnect(); },
  };
}
