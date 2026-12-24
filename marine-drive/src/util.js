import * as THREE from 'three';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- procedural, tileable textures ----------
function noise(w, h, cx, cy, seed) {
  const r = rng(seed), g = Float32Array.from({ length: cx * cy }, r), o = new Float32Array(w * h);
  const sm = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < h; y++) {
    const v = (y / h) * cy, y0 = Math.floor(v), fy = sm(v - y0), y1 = (y0 + 1) % cy;
    for (let x = 0; x < w; x++) {
      const u = (x / w) * cx, x0 = Math.floor(u), fx = sm(u - x0), x1 = (x0 + 1) % cx;
      const a = g[y0 * cx + x0], b = g[y0 * cx + x1], c = g[y1 * cx + x0], d = g[y1 * cx + x1];
      o[y * w + x] = (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
    }
  }
  return o;
}
function fbm(w, h, cx, cy, oct, seed) {
  const o = new Float32Array(w * h); let amp = 1, tot = 0;
  for (let i = 0; i < oct; i++) {
    const n = noise(w, h, cx << i, cy << i, seed + i * 17);
    for (let k = 0; k < o.length; k++) o[k] += n[k] * amp;
    tot += amp; amp *= 0.55;
  }
  return o.map((v) => v / tot);
}
function tex(w, h, fn, srgb) {
  const d = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const c = fn(i, i % w, Math.floor(i / w));
    for (let k = 0; k < 3; k++) d[i * 4 + k] = Math.max(0, Math.min(255, c[k] * 255));
    d[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, w, h);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 16;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
function normalTex(H, w, h, k) {
  return tex(w, h, (i, x, y) => {
    const dx = (H[y * w + ((x + 1) % w)] - H[y * w + ((x - 1 + w) % w)]) * k;
    const dy = (H[((y + 1) % h) * w + x] - H[((y - 1 + h) % h) * w + x]) * k;
    const l = Math.hypot(dx, dy, 1);
    return [0.5 - dx / l / 2, 0.5 - dy / l / 2, 0.5 + 0.5 / l];
  });
}
const rep = (o, u, v) => { for (const t of Object.values(o)) t.repeat.set(u, v); return o; };

// 1 repeat = 4 m
export function concreteMaps() {
  const n = 512, a = fbm(n, n, 4, 4, 6, 3), f = fbm(n, n, 48, 48, 3, 9), pit = noise(n, n, 90, 90, 21);
  const H = a.map((v, i) => v * 0.8 + f[i] * 0.5 - (pit[i] > 0.86 ? 0.35 : 0));
  return rep({
    map: tex(n, n, (i) => { const v = 0.62 + a[i] * 0.42 + (f[i] - 0.5) * 0.22 - (pit[i] > 0.86 ? 0.16 : 0); return [v, v * 0.985, v * 0.955]; }, true),
    normalMap: normalTex(H, n, n, 4),
    roughnessMap: tex(n, n, (i) => [1, 0.82 + f[i] * 0.18, 0]),
  }, 0.25, 0.25);
}
// painted plaster, 1 repeat = 8 m
export function plasterMaps() {
  const n = 256, a = fbm(n, n, 3, 3, 5, 31), st = fbm(n, n, 32, 2, 3, 37);
  return rep({ map: tex(n, n, (i) => { const v = 0.84 + a[i] * 0.16 - Math.max(0, st[i] - 0.55) * 0.35; return [v, v * 0.99, v * 0.975]; }, true) }, 0.125, 0.125);
}
// One carriageway across (u 0..1, ~12 m), 24 m along (v 0..1). Markings are painted in and worn.
export function asphaltMaps() {
  const w = 1024, h = 2048;
  const big = fbm(w, h, 4, 8, 4, 41), grit = fbm(w, h, 256, 512, 2, 43), wear = fbm(w, h, 48, 96, 3, 47);
  const crack = fbm(w, h, 7, 14, 5, 53);
  const paint = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const m = (x / w) * 12, q = ((y / h) * 24) % 8;
    let on = 0;
    if (Math.abs(m - 0.35) < 0.09 || Math.abs(m - 11.65) < 0.09) on = 1;
    if ((Math.abs(m - 4) < 0.09 || Math.abs(m - 8) < 0.09) && q < 3.2) on = 1;
    paint[y * w + x] = on * Math.max(0, Math.min(1, (0.80 - wear[y * w + x]) * 5));
  }
  const col = (i, x) => {
    const m = ((x / w) * 12) % 4;                       // wheel tracks polished darker
    const track = Math.exp(-(((m - 1.15) / 0.38) ** 2)) + Math.exp(-(((m - 2.85) / 0.38) ** 2));
    const oil = Math.exp(-(((m - 2) / 0.3) ** 2)) * big[i];
    const ck = Math.abs(crack[i] - 0.5) < 0.0035 ? 0.09 : 0;
    return { v: 0.43 + (big[i] - 0.5) * 0.15 + (grit[i] - 0.5) * 0.20 - track * 0.028 - oil * 0.05 - ck, track, ck };
  };
  const H = grit.map((g, i) => g * 0.5 + paint[i] * 0.25 - (Math.abs(crack[i] - 0.5) < 0.0035 ? 0.5 : 0));
  return {
    map: tex(w, h, (i, x) => { const { v } = col(i, x), p = paint[i] * 0.9; return [v * (1 - p) + 0.86 * p, v * (1 - p) + 0.85 * p, v * 1.02 * (1 - p) + 0.80 * p]; }, true),
    normalMap: normalTex(H, w, h, 2.2),
    roughnessMap: tex(w, h, (i, x) => [1, 0.93 - col(i, x).track * 0.13 - paint[i] * 0.25, 0]),
  };
}
// 1 repeat = 4.8 m: 8 x 8 tiles of 0.6 m
export function tileMaps() {
  const n = 1024, N = 8, r = rng(61), tone = Array.from({ length: N * N }, r), a = fbm(n, n, 5, 5, 5, 67), f = fbm(n, n, 128, 128, 2, 71);
  const cell = n / N;
  const info = (x, y) => {
    const u = x % cell, v = y % cell, e = Math.min(u, v, cell - u, cell - v);
    return { g: Math.min(1, e / 4.5), id: Math.floor(y / cell) * N + Math.floor(x / cell) };
  };
  const H = new Float32Array(n * n);
  for (let i = 0; i < H.length; i++) { const q = info(i % n, Math.floor(i / n)); H[i] = q.g * 1.2 + f[i] * 0.25 + tone[q.id] * 0.1; }
  return rep({
    map: tex(n, n, (i, x, y) => {
      const { g, id } = info(x, y), cx = id % N, cy = Math.floor(id / N);
      const dark = (cx % 4 === 0 || cy % 4 === 0) ? 0.87 : 1;
      const v = (0.80 + tone[id] * 0.14 + (a[i] - 0.5) * 0.22 + (f[i] - 0.5) * 0.08) * dark * (0.55 + 0.45 * g);
      return [v, v * 0.86, v * 0.70];
    }, true),
    normalMap: normalTex(H, n, n, 1.6),
    roughnessMap: tex(n, n, (i, x, y) => [1, 0.62 + f[i] * 0.2 + (1 - info(x, y).g) * 0.2, 0]),
  }, 1 / 4.8, 1 / 4.8);
}
export function waterNormal() {
  const n = 512, a = fbm(n, n, 7, 13, 5, 81), t = normalTex(a, n, n, 7);
  t.colorSpace = THREE.NoColorSpace; return t;
}
// four different tiling noises in one texture: clouds use r and g, sparkle and foam use b and a
export function noisePack() {
  const n = 512, k = [fbm(n, n, 4, 5, 6, 201), fbm(n, n, 6, 6, 5, 211), fbm(n, n, 60, 60, 2, 221), fbm(n, n, 71, 67, 2, 231)];
  const span = k.map((a) => { let lo = 9, hi = -9; for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v); } return [lo, hi - lo]; });
  const d = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) for (let j = 0; j < 4; j++) d[i * 4 + j] = Math.round(((k[j][i] - span[j][0]) / span[j][1]) * 255);
  const t = new THREE.DataTexture(d, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

// ---------- geometry buffers ----------
export class Buf {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  quad(a, b, c, d, n, uv, col) {
    // keep winding in step with the normal (diagonals also cover degenerate quads)
    const e = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let g = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = (e[1] * g[2] - e[2] * g[1]) * n[0] + (e[2] * g[0] - e[0] * g[2]) * n[1] + (e[0] * g[1] - e[1] * g[0]) * n[2];
    if (v > 0) { [b, d] = [d, b]; uv = [uv[0], uv[1], uv[6], uv[7], uv[4], uv[5], uv[2], uv[3]]; }
    const k = this.p.length / 3;
    this.p.push(...a, ...b, ...c, ...d);
    for (let j = 0; j < 4; j++) { this.n.push(n[0], n[1], n[2]); this.c.push(col.r, col.g, col.b); }
    this.u.push(...uv);
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    return g;
  }
}
export function mergeGeos(list) { // plain merge of position/normal/uv, non-indexed
  const P = [], N = [], U = [];
  for (let g of list) {
    if (g.index) g = g.toNonIndexed();
    for (const v of g.attributes.position.array) P.push(v);
    for (const v of g.attributes.normal.array) N.push(v);
    if (g.attributes.uv) for (const v of g.attributes.uv.array) U.push(v);
    else for (let i = 0; i < g.attributes.position.count * 2; i++) U.push(0);
  }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  o.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  o.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  return o;
}
export function instanced(geo, mat, mats, colors, shadow = true) {
  const m = new THREE.InstancedMesh(geo, mat, mats.length);
  mats.forEach((x, i) => { m.setMatrixAt(i, x); if (colors) m.setColorAt(i, colors[i]); });
  m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false;
  return m;
}
// flip triangles whose winding disagrees with their stored normal
export function orient(g) {
  const p = g.attributes.position.array, n = g.attributes.normal.array;
  for (let i = 0; i < p.length; i += 9) {
    const a = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]], b = [p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]];
    if ((a[1] * b[2] - a[2] * b[1]) * n[i] + (a[2] * b[0] - a[0] * b[2]) * n[i + 1] + (a[0] * b[1] - a[1] * b[0]) * n[i + 2] < 0)
      for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; }
  }
  return g;
}
