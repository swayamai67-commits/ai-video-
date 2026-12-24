import * as THREE from 'three';
import { FRAME, CAMERA, WALL, OFFSETS } from './layout.js';

export const F = FRAME.h / 2 / Math.tan(THREE.MathUtils.degToRad(CAMERA.vfov / 2));
export const PITCH = Math.atan(((0.5 - CAMERA.horizon) * FRAME.h) / F);
const cp = Math.cos(PITCH), sp = Math.sin(PITCH);

export function makeCamera() {
  const c = new THREE.PerspectiveCamera(CAMERA.vfov, FRAME.w / FRAME.h, 20, 40000);
  c.position.set(0, CAMERA.height, 0);
  c.rotation.set(-PITCH, 0, 0);
  c.updateMatrixWorld(true);
  return c;
}
// image px -> world point at height y
export function unproject(px, py, y = 0) {
  const cx = (px - FRAME.w / 2) / F, cy = (FRAME.h / 2 - py) / F;
  const t = (y - CAMERA.height) / (cy * cp - sp);
  return new THREE.Vector3(cx * t, y, -(cp + cy * sp) * t);
}
// world -> image px
export function project(x, y, z) {
  const dy = y - CAMERA.height, d = -z;
  const depth = d * cp - dy * sp, up = dy * cp + d * sp;
  return [FRAME.w / 2 + (F * x) / depth, FRAME.h / 2 - (F * up) / depth];
}

const STEP = 2;
function buildWall() {
  const pts = WALL.map(([x, y]) => { const p = unproject(x, y, 1); p.y = 0; return p; });
  const back = pts[0].clone().sub(pts[1]).normalize();
  pts.unshift(pts[0].clone().addScaledVector(back, 70));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  curve.arcLengthDivisions = 6000;
  const raw = curve.getSpacedPoints(Math.round(curve.getLength() / STEP));
  // Light smoothing in proportion to distance, so it stays under a pixel or two on screen.
  const n = raw.length;
  return raw.map((p, i) => {
    const sig = Math.min(Math.max(3, -p.z * 0.022), (Math.min(i, n - 1 - i) * STEP) / 2.5 + 0.01);
    const r = Math.min(Math.ceil((sig * 2.5) / STEP), i, n - 1 - i);
    let x = 0, z = 0, w = 0;
    for (let k = -r; k <= r; k++) {
      const g = Math.exp(-0.5 * ((k * STEP) / sig) ** 2);
      x += raw[i + k].x * g; z += raw[i + k].z * g; w += g;
    }
    return new THREE.Vector3(x / w, 0, z / w);
  });
}
const P = buildWall();
const cum = [0];
for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + P[i].distanceTo(P[i - 1]));
export const S_MIN = -70;
export const S_MAX = cum[cum.length - 1] + S_MIN;

// position + tangent + landward normal at distance s along the wall
export function at(s) {
  const q = THREE.MathUtils.clamp(s - S_MIN, 0, cum[cum.length - 1] - 1e-4);
  let a = 0, b = cum.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; cum[m] <= q ? (a = m) : (b = m); }
  const t = (q - cum[a]) / (cum[b] - cum[a]);
  const tan = (i) => {
    const u = P[Math.max(i - 1, 0)], v = P[Math.min(i + 1, P.length - 1)];
    return new THREE.Vector3().subVectors(v, u).normalize();
  };
  const T = tan(a).lerp(tan(b), t).normalize();
  return { p: new THREE.Vector3().lerpVectors(P[a], P[b], t), t: T, n: new THREE.Vector3(-T.z, 0, T.x) };
}
export function off(name, s) {
  const k = OFFSETS[name];
  if (s <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    if (s <= k[i][0]) {
      const u = (s - k[i - 1][0]) / (k[i][0] - k[i - 1][0]);
      return k[i - 1][1] + (k[i][1] - k[i - 1][1]) * u * u * (3 - 2 * u);
    }
  }
  return k[k.length - 1][1];
}
export function pointAt(s, d, y = 0) {
  const a = at(s);
  return a.p.addScaledVector(a.n, d).setY(y);
}
// signed landward distance of a ground point from the wall (negative = sea)
export function landward(x, z) {
  let best = 1e18, bi = 0;
  for (let i = 0; i < P.length; i++) {
    const d = (P[i].x - x) ** 2 + (P[i].z - z) ** 2;
    if (d < best) { best = d; bi = i; }
  }
  const { n } = at(cum[bi] + S_MIN);
  const side = (x - P[bi].x) * n.x + (z - P[bi].z) * n.z;
  return Math.sign(side) * Math.sqrt(best);
}
export function samples(s0, s1) {
  const out = [];
  for (let s = s0; s < s1; s += s < 250 ? 2.5 : s < 900 ? 5 : 9) out.push(s);
  out.push(s1);
  return out;
}
// Lane centrelines: carriageway 'L' (sea side, heading away) or 'R' (heading to camera)
export const MEDIAN_HALF = 1.1;
export function carriageway(side, s) {
  return side === 'L'
    ? [off('kerbL', s) + 0.25, off('median', s) - MEDIAN_HALF]
    : [off('median', s) + MEDIAN_HALF, off('kerbR', s) - 0.25];
}
export function lanePath(side, lane) {
  const pts = [], len = [0];
  for (let s = -20; s <= S_MAX - 30; s += 2) {
    const [a, b] = carriageway(side, s);
    pts.push(pointAt(s, a + ((b - a) * (lane + 0.5)) / 3));
    if (pts.length > 1) len.push(len[len.length - 1] + pts[pts.length - 1].distanceTo(pts[pts.length - 2]));
  }
  return {
    length: len[len.length - 1],
    at(q) {
      let a = 0, b = len.length - 1;
      while (b - a > 1) { const m = (a + b) >> 1; len[m] <= q ? (a = m) : (b = m); }
      const t = (q - len[a]) / (len[b] - len[a]);
      return { p: pts[a].clone().lerp(pts[b], t), t: pts[b].clone().sub(pts[a]).normalize() };
    },
  };
}
