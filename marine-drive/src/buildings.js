import * as THREE from 'three';
import { BUILDINGS, SKYLINE, SKYLINE_BASE } from './layout.js';
import { F, project, unproject, landward } from './path.js';
import { Buf, rng } from './util.js';
import { REFLECT } from './water.js';

const CAM = [0, 60, 0];
const C = (h) => new THREE.Color(h);
const mul = (c, k) => c.clone().multiplyScalar(k);
const GLASS = ['#5d7480', '#4b626f', '#6c8590', '#3d525e', '#7d919a', '#566c74'].map(C);
const CURTAIN = ['#c8b99e', '#a99c88'].map(C);
const DARK = C('#3a3633');

// ---- local frame: x right, z toward camera, origin at footprint centre ----
class Frame {
  constructor(cx, cz, yaw) { this.cx = cx; this.cz = cz; this.c = Math.cos(yaw); this.s = Math.sin(yaw); }
  pt(x, y, z) { return [this.cx + x * this.c + z * this.s, y, this.cz - x * this.s + z * this.c]; }
  dir(x, y, z) { return [x * this.c + z * this.s, y, -x * this.s + z * this.c]; }
  sees(p, n) { return (CAM[0] - p[0]) * n[0] + (CAM[1] - p[1]) * n[1] + (CAM[2] - p[2]) * n[2] > 0; }
  // axis-aligned box; faces that can never be seen from the locked camera are dropped
  box(b, x0, x1, y0, y1, z0, z1, col) {
    const f = (n, p, uv) => {
      const N = this.dir(...n), Q = p.map((q) => this.pt(...q));
      if (this.sees(Q[0], N)) b.quad(...Q, N, uv, col);
    };
    f([0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [x0, y0, x1, y0, x1, y1, x0, y1]);
    f([0, 0, -1], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [x1, y0, x0, y0, x0, y1, x1, y1]);
    f([1, 0, 0], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [z1, y0, z0, y0, z0, y1, z1, y1]);
    f([-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [z0, y0, z1, y0, z1, y1, z0, y1]);
    f([0, 1, 0], [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [x0, z1, x1, z1, x1, z0, x0, z0]);
    f([0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [x0, z0, x1, z0, x1, z1, x0, z1]);
  }
  // vertical wall through a closed outline [x, z, nx, nz]; side = 1 out, -1 in
  wall(b, poly, y0, y1, col, side = 1, pick) {
    let u = 0;
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const N = this.dir(((p[2] + q[2]) / 2) * side, 0, ((p[3] + q[3]) / 2) * side);
      const A = this.pt(p[0], y0, p[1]);
      if (this.sees(A, N)) {
        const Q = [A, this.pt(q[0], y0, q[1]), this.pt(q[0], y1, q[1]), this.pt(p[0], y1, p[1])];
        if (side < 0) { [Q[0], Q[1]] = [Q[1], Q[0]]; [Q[2], Q[3]] = [Q[3], Q[2]]; }
        b.quad(...Q, N, [u, y0, u + l, y0, u + l, y1, u, y1], pick ? pick(i) : col);
      }
      u += l;
    }
  }
  cap(b, poly, y, col) {
    if (y > CAM[1]) return;
    const o = this.pt(0, y, 0);
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const A = this.pt(p[0], y, p[1]), B = this.pt(q[0], y, q[1]);
      b.quad(o, A, B, o, [0, 1, 0], [0, 0, p[0], p[1], q[0], q[1], 0, 0], col);
    }
  }
  rim(b, a, c, y, col) {
    if (y > CAM[1]) return;
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length, k = i % c.length, m = j % c.length;
      b.quad(this.pt(a[i][0], y, a[i][1]), this.pt(a[j][0], y, a[j][1]), this.pt(c[m][0], y, c[m][1]), this.pt(c[k][0], y, c[k][1]),
        [0, 1, 0], [a[i][0], a[i][1], a[j][0], a[j][1], c[m][0], c[m][1], c[k][0], c[k][1]], col);
    }
  }
  cyl(b, x, z, r, y0, y1, col, n = 14) {
    const poly = Array.from({ length: n }, (_, i) => { const a = (-i / n) * Math.PI * 2; return [x + r * Math.cos(a), z + r * Math.sin(a), Math.cos(a), Math.sin(a)]; }).reverse();
    this.wall(b, poly, y0, y1, col);
    if (y1 < CAM[1]) for (let i = 1; i < n - 1; i++) {
      const p = [poly[0], poly[i], poly[i + 1]].map((q) => this.pt(q[0], y1, q[1]));
      b.quad(p[0], p[1], p[2], p[0], [0, 1, 0], [0, 0, 1, 0, 1, 1, 0, 0], col);
    }
  }
}
// Rounded rectangle, same vertex count for any inset. Wound so that walls face outward.
function rrect(w, d, r, inset = 0, straight = 8) {
  const W = w / 2 - inset, H = d / 2 - inset, R = Math.max(r - inset, 0.25), K = 8, out = [];
  const corners = [[-W + R, H - R, Math.PI], [W - R, H - R, Math.PI / 2], [W - R, -H + R, 0], [-W + R, -H + R, -Math.PI / 2]];
  corners.forEach(([x, z, a0], c) => {
    for (let i = 0; i <= K; i++) {
      const a = a0 - (i / K) * (Math.PI / 2), nx = Math.cos(a), nz = Math.sin(a);
      out.push([x + R * nx, z + R * nz, nx, nz]);
    }
    const nx = corners[(c + 1) % 4], a = a0 - Math.PI / 2, n = [Math.cos(a), Math.sin(a)], p = out[out.length - 1];
    const q = [nx[0] + R * n[0], nx[1] + R * n[1]];
    for (let i = 1; i < straight; i++) out.push([p[0] + ((q[0] - p[0]) * i) / straight, p[1] + ((q[1] - p[1]) * i) / straight, n[0], n[1]]);
  });
  return out;
}

const SHOULDER = 0.955;                               // body height / full height for crowned towers
const pedH = (h) => Math.min(3.4, h * 0.14);
const decoR = (w, d) => Math.min(4.5, w * 0.2, d * 0.3);

// Points that define the silhouette: edges (for left/right) and tops
function envelope(b, w, d, h) {
  const box = (x0, x1, z0, z1, y) => [[x0, y, z0], [x1, y, z0], [x0, y, z1], [x1, y, z1]];
  if (b.kind === 'deco') {
    const H = h - pedH(h), edge = rrect(w, d, decoR(w, d)).map((p) => [p[0], H, p[1]]);
    return { edge, top: [...edge, ...box(-w * 0.06, w * 0.06, d / 2 - 2.5, d / 2 - 0.3, h), ...box(-w / 2 + 0.3, -w / 2 + 2.5, -d * 0.06, d * 0.06, h)] };
  }
  const hs = b.kind === 'tower' ? h * SHOULDER : h;
  const edge = box(-w / 2, w / 2, -d / 2, d / 2, hs);
  const k = 0.42;
  return { edge, top: b.kind === 'tower' ? box(-w * k, w * k, -d * k, d * k, h) : edge };
}

export function solve(b, i) {
  const yaw = b.kind === 'deco' ? 0.05 : ((i * 7) % 5 - 2) * 0.045;
  let D = -unproject(540, b.b).z, r;
  for (let tries = 0; tries < 60; tries++) {
    let x = (((b.l + b.r) / 2 - 540) / F) * D, w = ((b.r - b.l) / F) * D * 0.8, h = 60 + ((730 - b.t) / F) * D;
    const d0 = b.kind === 'deco' ? 18 : 24;
    let fr, d;
    for (let k = 0; k < 80; k++) {
      d = Math.min(d0, Math.max(8, w * 0.8));
      fr = new Frame(x - (d / 2) * Math.sin(yaw), -D - (d / 2) * Math.cos(yaw), yaw);
      const e = envelope(b, w, d, h);
      const X = e.edge.map((p) => project(...fr.pt(...p))[0]), Y = e.top.map((p) => project(...fr.pt(...p))[1]);
      const l = Math.min(...X), rr = Math.max(...X), t = Math.min(...Y);
      x += (((b.l + b.r) / 2 - (l + rr) / 2) * D) / F;
      w = Math.max(3, w + ((b.r - b.l - (rr - l)) * D) / F * 0.8);
      h += ((t - b.t) * D) / F * 0.9;
    }
    r = { ...b, w, d, h, yaw, frame: fr, D };
    const foot = [[-w / 2, d / 2], [w / 2, d / 2], [-w / 2, -d / 2], [w / 2, -d / 2]].map(([u, v]) => fr.pt(u, 0, v));
    r.clear = Math.min(...foot.map((p) => landward(p[0], p[2])));
    if (r.clear > 54) break;                          // stand clear of road and footpath
    D *= 1.012;                                       // step back; silhouette is re-solved, so the picture is unchanged
  }
  return r;
}

function tower(b, B, R) {
  const { frame: f, w, d, h, style, D } = b, col = C(b.color), light = col.clone().lerp(C('#fff6e6'), 0.38), shade = mul(col, 0.8);
  const crown = b.kind === 'tower', hs = crown ? h * SHOULDER : h, I = Math.min(style === 2 ? 1.5 : 1.0, w * 0.07);
  f.box(B.wall, -w / 2 + I, w / 2 - I, 0, hs - 0.05, -d / 2 + I, d / 2 - I, mul(col, 0.55));
  const nf = Math.max(3, Math.round(hs / 3.5)), fh = hs / nf;
  const faces = [
    [w, (u0, u1, y0, y1, e0, e1, c, k = B.wall) => f.box(k, u0, u1, y0, y1, d / 2 + e0, d / 2 + e1, c), [0, 0, 1], (u, y, e) => [u, y, d / 2 + e]],
    [d, (u0, u1, y0, y1, e0, e1, c, k = B.wall) => f.box(k, -w / 2 - e1, -w / 2 - e0, y0, y1, u0, u1, c), [-1, 0, 0], (u, y, e) => [-w / 2 - e, y, u]],
    [d, (u0, u1, y0, y1, e0, e1, c, k = B.wall) => f.box(k, w / 2 + e0, w / 2 + e1, y0, y1, u0, u1, c), [1, 0, 0], (u, y, e) => [w / 2 + e, y, -u]],
  ];
  for (const [fw, bx, n, at] of faces) {
    const N = f.dir(...n);
    if (!f.sees(f.pt(...at(0, 30, 0)), N)) continue;
    const cw = Math.min(1.2, fw * 0.08), inner = fw - 2 * cw;
    let bays = Math.max(2, Math.round(inner / (style === 1 ? 3.1 : 3.9)));
    if (style === 2 && bays % 2 === 0) bays++;
    const bw = inner / bays, u0 = -inner / 2;
    for (const s of [-1, 1]) bx(Math.min(s * fw / 2, s * (fw / 2 - cw)), Math.max(s * fw / 2, s * (fw / 2 - cw)), 0, hs, -I, 0, col);
    for (let k = 0; k <= bays; k++) {                 // vertical fins / piers
      const u = u0 + k * bw, half = style === 1 ? 0.34 : style === 2 ? 0.5 : 0.36;
      bx(u - half, u + half, 0, hs, -I, style === 1 ? 0 : -I * 0.2, style === 1 ? light : col);
    }
    for (let y = 0; y < nf; y++) {
      const Y = y * fh, mech = y > 0 && y % 16 === 0;
      bx(-inner / 2, inner / 2, Y - 0.3, Y + (mech ? fh - 0.3 : 0.85), -I, -I * (style === 1 ? 0.8 : 0.42), mech ? shade : style === 1 ? mul(col, 0.72) : col); // spandrel
      bx(-inner / 2, inner / 2, Y - 0.14, Y + 0.12, -I, -I * (style === 1 ? 0.55 : 0.1), style === 1 ? col : light);                                    // floor line
      if (mech) continue;
      for (let k = 0; k < bays; k++) {
        const a = u0 + k * bw + 0.2, c = a + bw - 0.4, q = R();
        const g = q > 0.93 ? CURTAIN[(q * 100) & 1] : GLASS[Math.floor(R() * GLASS.length)];
        const tilt = (R() - 0.5) * 0.05, NN = f.dir(n[0] + (n[2] ? tilt : 0), (R() - 0.5) * 0.03, n[2] + (n[0] ? tilt : 0));
        const top = Y + fh - 0.3, bot = Y + (style === 1 ? 0.5 : 0.85), e = -I + 0.04;
        B.glass.quad(f.pt(...at(n[0] < 0 ? a : a, bot, e)), f.pt(...at(c, bot, e)), f.pt(...at(c, top, e)), f.pt(...at(a, top, e)), NN, [0, 0, 1, 0, 1, 1, 0, 1], g);
        if (D < 1100) bx((a + c) / 2 - 0.05, (a + c) / 2 + 0.05, bot, top, -I, -I + 0.12, DARK);   // mullion
        if (style === 2 && k % 2 === 1 && y > 0) {    // stacked balconies
          bx(a - 0.1, c + 0.1, Y + 0.95, Y + fh - 0.3, -I, -I + 0.02, DARK);
          bx(a - 0.1, c + 0.1, Y - 0.16, Y + 0.05, -I, 0, light);
          bx(a - 0.1, c + 0.1, Y + 0.05, Y + 0.95, -0.14, 0, light);
          bx(a - 0.1, c + 0.1, Y + 1.05, Y + 1.12, -0.1, -0.03, DARK);
        }
      }
    }
    bx(-fw / 2, fw / 2, hs - 1.1, hs, -I, 0, light);  // parapet band
  }
  if (hs < 62) f.box(B.wall, -w / 2 + 0.3, w / 2 - 0.3, hs - 0.6, hs - 0.5, -d / 2 + 0.3, d / 2 - 0.3, mul(col, 0.9));
  let top = hs, rw = w * 0.4, rd = d * 0.4;
  if (crown) {
    const kx = w * 0.42, kz = d * 0.42;
    f.box(B.wall, -kx + 0.4, kx - 0.4, hs, h, -kz + 0.4, kz - 0.4, shade);
    const nl = Math.max(4, Math.round(kx * 2 / 2.2));
    for (let i = 0; i <= nl; i++) { const x = -kx + (i / nl) * 2 * kx; f.box(B.wall, Math.max(-kx, x - 0.3), Math.min(kx, x + 0.3), hs, h, -kz, kz, col); }
    f.box(B.wall, -kx, kx, h - 0.9, h, -kz, kz, light);
    f.box(B.wall, -kx, kx, hs, hs + 0.7, -kz, kz, light);
    top = h; rw = kx; rd = kz;
  }
  roofKit(b, B, R, top, rw, rd);
}

// Water tanks, lift room and antenna. These stand above the traced roofline.
function roofKit(b, B, R, y, rw, rd) {
  const { frame: f, D } = b, conc = C('#a99d8c'), px = D / F;
  const tr = Math.min(1.25, rw * 0.16), th = 2.3;
  const x0 = -rw * 0.72, z = rd * 0.45;
  f.box(B.wall, x0 - tr * 1.2, x0 + tr * 3.6, y, y + 0.5, z - tr * 1.2, z + tr * 1.2, conc);
  for (let i = 0; i < 2; i++) f.cyl(B.metal, x0 + i * tr * 2.35, z, tr, y + 0.5, y + 0.5 + th, i ? C('#d9d5cb') : C('#26272a'));
  const lw = Math.min(4, rw * 0.4);                   // raised concrete tank on legs
  for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) f.box(B.wall, rw * 0.15 + u * lw * 0.4 - 0.15, rw * 0.15 + u * lw * 0.4 + 0.15, y, y + 1.4, v * lw * 0.3 - 0.15, v * lw * 0.3 + 0.15, conc);
  f.box(B.wall, rw * 0.15 - lw / 2, rw * 0.15 + lw / 2, y + 1.4, y + 3.4, -lw * 0.4, lw * 0.4, conc);
  const ah = Math.max(6, 15 * px) * (0.8 + R() * 0.4), t = Math.max(0.09, 0.42 * px), ax = rw * 0.62;
  f.box(B.metal, ax - t, ax + t, y, y + ah, -t, t, DARK);
  for (const k of [0.55, 0.72, 0.86]) f.box(B.metal, ax - t * 5 * (1.3 - k), ax + t * 5 * (1.3 - k), y + ah * k, y + ah * k + t, -t / 2, t / 2, DARK);
}

function deco(b, B, R) {
  const { frame: f, w, d, h } = b, col = C(b.color), acc = C(b.accent), light = mul(col, 1.08), floorC = mul(col, 0.72);
  const ph = pedH(h), H = h - ph, r = decoR(w, d), nf = Math.max(3, Math.round(H / 3.6)), fh = H / nf;
  const st = Math.max(6, Math.round(w / 2.2)), P = (i) => rrect(w, d, r, i, st);
  const outer = P(0), inn = P(0.2), slab = P(0.08), glass = P(1.6), pier = P(1.25), line = P(-0.015), brow = P(0.45);
  f.wall(B.wall, P(1.64), 0, H, floorC);
  for (let y = 0; y < nf; y++) {
    const Y = y * fh;
    f.wall(B.glass, glass, Y + 0.25, Y + fh - 0.75, null, 1, () => { const q = R(); return q > 0.9 ? CURTAIN[(q * 100) & 1] : GLASS[Math.floor(R() * GLASS.length)]; });
    f.wall(B.wall, pier, Y + fh - 0.8, Y + fh, col);                                       // lintel band
    pier.forEach((p, i) => { if (i % 2 === 0) f.box(B.wall, p[0] - 0.22, p[0] + 0.22, Y, Y + fh - 0.7, p[1] - 0.22, p[1] + 0.22, light); });
    f.wall(B.wall, brow, Y + fh - 0.62, Y + fh - 0.5, light); f.cap(B.wall, brow, Y + fh - 0.5, light); // eyebrow sunshade
    if (y === 0) continue;
    f.wall(B.wall, slab, Y - 0.22, Y, light); f.cap(B.wall, slab, Y, floorC);
    f.wall(B.wall, outer, Y, Y + 1.05, col); f.wall(B.wall, inn, Y, Y + 1.05, col, -1); f.rim(B.wall, outer, inn, Y + 1.05, light);
    for (const k of [0.28, 0.52, 0.76]) f.wall(B.wall, line, Y + k, Y + k + 0.1, acc);    // Deco "speed lines"
  }
  f.wall(B.wall, outer, H - 1.0, H, col); f.wall(B.wall, inn, H - 0.9, H, col, -1); f.rim(B.wall, outer, inn, H, light);
  f.wall(B.wall, line, H - 0.42, H - 0.2, acc);
  f.cap(B.wall, inn, H - 0.9, mul(col, 0.86));
  // Central stair tower with fins, tall window slots and a stepped pediment, on the two visible fronts
  const fronts = [
    [w, (u0, u1, y0, y1, e0, e1, c, k = B.wall) => f.box(k, u0, u1, y0, y1, d / 2 + e0, d / 2 + e1, c)],
    [d, (u0, u1, y0, y1, e0, e1, c, k = B.wall) => f.box(k, -w / 2 - e1, -w / 2 - e0, y0, y1, u0, u1, c)],
  ];
  for (const [fw, bx] of fronts) {
    const a = fw * 0.15;
    bx(-a, a, 0, H + ph * 0.38, -2.5, -0.3, light);
    bx(-a * 0.7, a * 0.7, H, H + ph * 0.72, -2.4, -0.3, light);
    bx(-a * 0.4, a * 0.4, H, h, -2.3, -0.3, light);
    bx(-a, a, H + ph * 0.38 - 0.22, H + ph * 0.38, -0.3, -0.22, col);
    bx(-a * 0.7, a * 0.7, H + ph * 0.72 - 0.22, H + ph * 0.72, -0.3, -0.22, col);
    for (const u of [-0.24, 0, 0.24]) bx(u * a - 0.16, u * a + 0.16, 2.8, h - 0.35, -0.3, 0, acc);
    for (const s of [-1, 1]) for (let y = 0; y < nf; y++) {
      const c0 = s * a * 0.62, hw = Math.min(0.75, a * 0.2);
      bx(c0 - hw, c0 + hw, y * fh + 1.0, y * fh + fh - 0.75, -0.3, -0.27, GLASS[Math.floor(R() * 6)], B.glass);
      bx(c0 - hw - 0.2, c0 + hw + 0.2, y * fh + fh - 0.65, y * fh + fh - 0.5, -0.3, 0, light);
      bx(c0 - 0.04, c0 + 0.04, y * fh + 1.0, y * fh + fh - 0.75, -0.3, -0.22, DARK);
    }
    bx(-a * 0.9, a * 0.9, 2.5, 2.75, -0.3, 0, acc);   // entrance canopy
  }
  roofKit(b, B, R, H - 0.9, w * 0.36, d * 0.3);
}

export function buildBuildings(M) {
  const B = { wall: new Buf(), glass: new Buf(), metal: new Buf() }, solved = [];
  BUILDINGS.forEach((b, i) => {
    const s = solve(b, i);
    solved.push(s);
    (b.kind === 'deco' ? deco : tower)(s, B, rng(1000 + i));
  });
  const g = new THREE.Group();
  for (const [k, m] of [['wall', M.plaster], ['glass', M.glass], ['metal', M.roofMetal]]) {
    const mesh = new THREE.Mesh(B[k].geometry(), m);
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'buildings-' + k;
    mesh.layers.enable(REFLECT);
    if (k === 'glass') {                              // about half the windows are used, each with its own hours and shade
      const q = mesh.geometry.attributes.position.count / 4, a = new Float32Array(q * 16), R = rng(4242);
      for (let i = 0; i < q; i++) {
        const r = R(), late = r > 0.90, on = late ? 0.40 + R() * 0.06 : 0.94 + R() * 0.20, off = late ? on + 0.05 + R() * 0.06 : 1.20 + Math.pow(R(), 0.7) * 0.30;
        const lit = r < 0.33 || late, w = [on, lit ? off - on : 0, R(), 0.35 + R() * 0.85];
        for (let v = 0; v < 4; v++) a.set(w, i * 16 + v * 4);
      }
      mesh.geometry.setAttribute('aWin', new THREE.Float32BufferAttribute(a, 4));
    }
    g.add(mesh);
  }
  // faint skyline across the open sea
  const S = new Buf(), D = -unproject(540, SKYLINE_BASE).z;
  SKYLINE.forEach(([l, r, t], i) => {
    const dd = D + (i > 8 ? 0 : 250), f = new Frame(0, 0, 0), k = dd / F;
    f.box(S, (l - 540) * k, (r - 540) * k, -4, 60 + (730 - t) * k, -dd - 100, -dd, C(i % 2 ? '#c4967a' : '#c89c80'));
  });
  const far = new THREE.Mesh(S.geometry(), M.haze); far.layers.enable(REFLECT); g.add(far);
  return { group: g, solved };
}

// Silhouette error of every building against the traced edges, px
export function measure(solved) {
  return solved.map((b) => {
    const e = envelope(b, b.w, b.d, b.h);
    const X = e.edge.map((p) => project(...b.frame.pt(...p))[0]), Y = e.top.map((p) => project(...b.frame.pt(...p))[1]);
    return { id: b.id, kind: b.kind, dl: Math.min(...X) - b.l, dr: Math.max(...X) - b.r, dt: Math.min(...Y) - b.t, w: b.w, h: b.h, D: b.D, clear: b.clear };
  });
}
