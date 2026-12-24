import * as THREE from 'three';
import { at, off, pointAt, lanePath, unproject, S_MAX } from './path.js';
import { rng, mergeGeos, instanced, orient } from './util.js';

const C = (h) => new THREE.Color(h);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const mtx = (p, yaw = 0, s = 1) => new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromAxisAngle(UP, yaw), typeof s === 'number' ? V(s, s, s) : s);
const yawOf = (t) => Math.atan2(-t.x, -t.z);          // models face -z
const bx = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cy = (r0, r1, h, x, y, z, n = 8) => new THREE.CylinderGeometry(r0, r1, h, n).translate(x, y, z);

// ---------- tetrapods ----------
function tetrapodGeo(n) {
  const dirs = [V(0, 1, 0), V(0.943, -0.333, 0), V(-0.471, -0.333, 0.816), V(-0.471, -0.333, -0.816)];
  return mergeGeos([...dirs.map((d) => {
    const g = new THREE.CylinderGeometry(0.30, 0.50, 1.75, n, 1).translate(0, 0.86, 0);
    return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d));
  }), new THREE.IcosahedronGeometry(0.58, 0)]);
}
export function tetrapods(M) {
  const R = rng(5), near = [], far = [], cn = [], cf = [];
  for (let s = -12; s < S_MAX - 4;) {
    const step = s < 350 ? 1.95 : s < 900 ? 2.6 : 5, big = step / 1.75, scale = s < 350 ? 1.15 : s < 900 ? 1.45 : 2.3;
    const wide = 8.5 + 2.5 * Math.sin(s * 0.021) + 1.2 * Math.sin(s * 0.13);
    for (let d = 1.9 * Math.sqrt(big); d < wide; d += 1.75 * big) {
      const o = d + (R() - 0.5) * 1.3 * big, p = pointAt(s + (R() - 0.5) * step, -o);
      p.y = Math.max(-0.75 - o * 0.36 + (R() - 0.3) * 0.8, -4.0);
      const m = new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 6.3, R() * 6.3, R() * 6.3)), V(1, 1, 1).multiplyScalar(scale * (0.9 + R() * 0.22)));
      const wet = o > wide - 2.4 ? 0.62 : 1, k = (0.72 + R() * 0.28) * wet, c = new THREE.Color(k, k * 0.97, k * 0.92);
      (s < 350 ? near : far).push(m); (s < 350 ? cn : cf).push(c);
    }
    s += step;
  }
  const g = new THREE.Group();
  g.add(instanced(tetrapodGeo(9), M.tetra, near, cn), instanced(tetrapodGeo(5), M.tetra, far, cf));
  g.userData.count = near.length + far.length;
  return g;
}

// ---------- vegetation ----------
function crownGeo(seed, leaves, rx, ry, size) {
  const R = rng(seed), P = [], N = [], lobes = Array.from({ length: 9 }, (_, i) => { const a = i * 2.4, q = rx * (0.25 + 0.42 * R()); return V(Math.cos(a) * q, (R() - 0.35) * ry * 0.75, Math.sin(a) * q); });
  for (let i = 0; i < leaves; i++) {
    const l = lobes[i % 9], u = R() * 2 - 1, a = R() * 6.28, q = Math.sqrt(1 - u * u), n = V(q * Math.cos(a), u, q * Math.sin(a));
    const c = l.clone().add(n.clone().multiply(V(rx * 0.46, ry * 0.5, rx * 0.46)).multiplyScalar(0.75 + R() * 0.3));
    const t = V(R() - 0.5, R() - 0.5, R() - 0.5).cross(n).normalize(), b = n.clone().cross(t).addScaledVector(n, (R() - 0.5) * 1.2).normalize();
    const s = size * (0.7 + R() * 0.6), nn = n.clone().add(V(0, 0.35, 0)).normalize();
    for (const [x, y] of [[-1, 0], [0, -0.6], [1, 0], [-1, 0], [1, 0], [0, 0.9]]) {
      const v = c.clone().addScaledVector(t, x * s).addScaledVector(b, y * s);
      P.push(v.x, v.y, v.z); N.push(nn.x, nn.y, nn.z);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  return orient(g);
}
function palmGeo(seed) {
  const R = rng(seed), H = 8.5, lean = 0.7, P = [], N = [], rings = [];
  const axis = (t) => V(lean * t * t, H * t, 0);
  for (let i = 0; i < 10; i++) {
    const t0 = i / 10, t1 = (i + 1) / 10, a = axis(t0), b = axis(t1), l = a.distanceTo(b);
    const g = new THREE.CylinderGeometry(0.26 - t1 * 0.11, 0.30 - t0 * 0.11, l * 1.02, 7);
    rings.push(g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, 0));
  }
  const head = axis(1), nF = 17;
  for (let f = 0; f < nF; f++) {
    const a = (f / nF) * 6.283 * 2.4 + R() * 0.3, L = 3.5 + R() * 0.9, rise = 1.3 - (f / nF) * 1.9, droop = 2.3 + R();
    const o = V(Math.cos(a), 0, Math.sin(a)), side = V(-o.z, 0, o.x);
    const sp = (t) => head.clone().addScaledVector(o, L * t * (1 - 0.13 * t)).add(V(0, rise * t - droop * t * t, 0));
    const tri = (p, q, r) => { P.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z); for (let k = 0; k < 3; k++) N.push(o.x * 0.25, 0.95, o.z * 0.25); };
    for (let i = 1; i <= 15; i++) {
      const t = i / 15, p = sp(t), q = sp(Math.min(1, t + 0.075)), len = 1.15 * Math.sin(Math.min(1, t * 1.05 + 0.08) * Math.PI * 0.86) + 0.18;
      tri(sp(t - 1 / 15).addScaledVector(side, 0.035), p.clone().addScaledVector(side, -0.035), q);
      for (const s of [-1, 1]) tri(p, q, p.clone().addScaledVector(side, s * len).addScaledVector(o, len * 0.55).add(V(0, -0.42 * len, 0)));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  return { trunk: mergeGeos(rings), leaf: orient(g) };
}
export function vegetation(M) {
  const g = new THREE.Group(), R = rng(11), green = () => new THREE.Color().setHSL(0.255 + R() * 0.035, 0.44 + R() * 0.12, 0.105 + R() * 0.05);
  // broadleaf: small trees at the promenade kerb, bigger ones behind the footpath
  const trunks = [], crowns = [[], []], cc = [[], []];
  const tree = (p, s) => { const y = R() * 6.28, k = R() > 0.5 ? 1 : 0; trunks.push(mtx(p, y, s)); crowns[k].push(mtx(p.clone().add(V(0, 4.1 * s, 0)), y, s)); cc[k].push(green()); };
  for (let s = 9; s < 1700; s += s < 500 ? 17 : 26) tree(pointAt(s, off('kerbL', s) - 1.7), 0.92 + R() * 0.25);
  for (let s = 60; s < 2500; s += s < 700 ? 11 : 20) tree(pointAt(s, off('path', s) + 7 + R() * 5), 1.35 + R() * 0.45);
  g.add(instanced(cy(0.13, 0.2, 3.4, 0, 1.7, 0, 7), M.bark, trunks));
  crowns.forEach((c, k) => g.add(instanced(crownGeo(20 + k, 720, 2.3, 1.9, 0.36), M.leaf, c, cc[k])));
  // palms along the city-side footpath
  const PV = [palmGeo(31), palmGeo(32), palmGeo(33)], pm = [[], [], []], pc = [[], [], []];
  let i = 0;
  for (let s = 4; s < 2300; s += s < 600 ? 10.5 : 18) {
    const k = i++ % 3, sc = 0.92 + R() * 0.3;
    pm[k].push(mtx(pointAt(s, off('path', s) - 2.4 + R() * 1.0), R() * 6.28, sc)); pc[k].push(green().offsetHSL(0.005, -0.05, 0.035));
  }
  PV.forEach((p, k) => g.add(instanced(p.trunk, M.palmBark, pm[k]), instanced(p.leaf, M.leaf, pm[k], pc[k])));
  g.userData.palms = i;
  // hedge on the divider
  const hm = [], hc = [];
  for (let s = -8; s < 1500; s += s < 400 ? 0.85 : 2) {
    const k = s < 400 ? 1 : 1.7;
    hm.push(mtx(pointAt(s, off('median', s) + (R() - 0.5) * 0.5, 0.7), R() * 6.28, V(k, 0.95 + R() * 0.25, k))); hc.push(green().offsetHSL(0, 0.02, 0.03));
  }
  g.add(instanced(crownGeo(40, 60, 0.85, 0.62, 0.24), M.leaf, hm, hc));
  return g;
}

// ---------- streetlights ----------
export function streetlights(M) {
  const g = new THREE.Group(), pole = [], globe = [];
  const arm = (s) => cy(0.045, 0.06, 2.9, 0, 0, 0, 6).rotateZ(s * (Math.PI / 2 - 0.2)).translate(-s * 1.4, 9.6, 0);
  const poleG = mergeGeos([cy(0.09, 0.15, 9.4, 0, 4.7, 0), cy(0.22, 0.26, 0.7, 0, 0.35, 0), arm(1), arm(-1), bx(0.95, 0.13, 0.32, -3.1, 9.93, 0), bx(0.95, 0.13, 0.32, 3.1, 9.93, 0)]);
  const lensG = mergeGeos([bx(0.8, 0.05, 0.25, -3.1, 9.84, 0), bx(0.8, 0.05, 0.25, 3.1, 9.84, 0)]);
  for (let s = 12; s < S_MAX - 40; s += 32) { const a = at(s); pole.push(mtx(pointAt(s, off('median', s), 0.2), yawOf(a.t))); }
  for (let s = 18; s < S_MAX - 40; s += 27) globe.push(mtx(pointAt(s, 2.1, 0.15)));
  g.add(instanced(poleG, M.steel, pole), instanced(lensG, M.lamp, pole, null, false));
  g.add(instanced(mergeGeos([cy(0.06, 0.09, 3.9, 0, 1.95, 0), cy(0.16, 0.2, 0.5, 0, 0.25, 0), cy(0.17, 0.1, 0.15, 0, 3.9, 0)]), M.steel, globe));
  g.add(instanced(new THREE.SphereGeometry(0.27, 14, 10).translate(0, 4.2, 0), M.lamp, globe, null, false));
  g.userData.count = pole.length + globe.length;
  return g;
}

// ---------- vehicles (models face -z, rear lights at +z) ----------
function profile(pts, width, bevel) {              // side profile [z, y] extruded across x
  const sh = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: width - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, steps: 1, curveSegments: 6 });
  return g.translate(0, 0, -(width - 2 * bevel) / 2).rotateY(-Math.PI / 2);
}
function cabin(zb0, zb1, zt0, zt1, wb, wt, y0, y1) { // tapered greenhouse
  const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) > 0, f = p.getZ(i) < 0, w = t ? wt : wb;
    p.setXYZ(i, Math.sign(p.getX(i)) * w / 2, t ? y1 : y0, t ? (f ? zt0 : zt1) : (f ? zb0 : zb1));
  }
  g.computeVertexNormals(); return g;
}
const wheels = (r, w, x, zs) => mergeGeos(zs.flatMap((z) => [-x, x].map((X) => new THREE.CylinderGeometry(r, r, w, 14).rotateZ(Math.PI / 2).translate(X, r, z))));
function carParts() {
  return {
    paint: profile([[-1.95, 0.36], [-1.98, 0.62], [-1.8, 0.8], [-0.95, 0.93], [1.55, 0.98], [1.9, 0.9], [1.96, 0.5], [1.9, 0.34]], 1.72, 0.08),
    roof: profile([[-0.42, 1.43], [-0.3, 1.5], [0.95, 1.5], [1.12, 1.42]], 1.3, 0.05),
    glass: cabin(-1.1, 1.62, -0.36, 1.08, 1.56, 1.24, 0.9, 1.45),
    dark: mergeGeos([wheels(0.31, 0.2, 0.78, [-1.25, 1.22]), bx(1.6, 0.16, 0.06, 0, 0.42, 1.99), bx(1.3, 0.16, 0.06, 0, 0.5, -2.0)]),
    red: mergeGeos([bx(0.34, 0.15, 0.05, -0.62, 0.74, 1.98), bx(0.34, 0.15, 0.05, 0.62, 0.74, 1.98)]),
    white: mergeGeos([bx(0.36, 0.14, 0.06, -0.6, 0.68, -1.99), bx(0.36, 0.14, 0.06, 0.6, 0.68, -1.99), bx(0.45, 0.11, 0.05, 0, 0.6, 2.02)]),
  };
}
function busParts() {
  return {
    paint: mergeGeos([profile([[-5.4, 0.45], [-5.45, 1.4], [5.45, 1.4], [5.4, 0.45]], 2.5, 0.08), profile([[-5.35, 2.45], [-5.2, 3.05], [5.3, 3.05], [5.4, 2.45]], 2.46, 0.1)]),
    roof: mergeGeos([bx(2.1, 0.12, 9.6, 0, 3.17, 0), bx(1.5, 0.28, 2.2, 0, 3.3, 1.5), bx(2.53, 0.12, 10.8, 0, 1.22, 0)]),
    glass: bx(2.36, 1.05, 10.75, 0, 1.92, 0),
    dark: mergeGeos([wheels(0.48, 0.3, 1.08, [-3.4, 3.2]), ...[-3.6, -1.8, 0, 1.8, 3.6].flatMap((z) => [bx(0.05, 1.05, 0.14, -1.2, 1.92, z), bx(0.05, 1.05, 0.14, 1.2, 1.92, z)])]),
    red: mergeGeos([bx(0.3, 0.35, 0.06, -1.0, 0.85, 5.52), bx(0.3, 0.35, 0.06, 1.0, 0.85, 5.52)]),
    white: mergeGeos([bx(0.35, 0.25, 0.06, -0.95, 0.8, -5.52), bx(0.35, 0.25, 0.06, 0.95, 0.8, -5.52)]),
  };
}
function bikeParts() {
  const wh = (z) => new THREE.TorusGeometry(0.26, 0.055, 6, 14).rotateY(Math.PI / 2).translate(0, 0.31, z);
  return {
    paint: mergeGeos([bx(0.3, 0.26, 0.62, 0, 0.78, -0.22), bx(0.26, 0.1, 0.4, 0, 0.72, 0.62)]),
    roof: mergeGeos([new THREE.CapsuleGeometry(0.2, 0.42, 3, 8).rotateX(-0.18).translate(0, 1.22, 0.1), ...[-1, 1].map((s) => cy(0.055, 0.06, 0.62, 0, 0, 0, 6).rotateX(-1.05).translate(s * 0.25, 1.22, -0.2))]),
    dark: mergeGeos([wh(-0.66), wh(0.66), bx(0.2, 0.28, 0.5, 0, 0.45, 0), bx(0.26, 0.1, 0.72, 0, 0.86, 0.32), bx(0.72, 0.05, 0.05, 0, 1.04, -0.5), new THREE.SphereGeometry(0.17, 10, 8).translate(0, 1.72, 0.02),
      ...[-1, 1].map((s) => bx(0.13, 0.13, 0.5, s * 0.17, 0.83, -0.02)), ...[-1, 1].map((s) => bx(0.12, 0.48, 0.13, s * 0.19, 0.58, -0.2))]),
    red: bx(0.14, 0.08, 0.05, 0, 0.74, 0.84), white: bx(0.17, 0.15, 0.08, 0, 0.92, -0.62),
  };
}
const LEN = { car: 4.0, taxi: 4.0, bus: 11.1, bike: 2.0 };
const PAINT = ['#f1efe9', '#f1efe9', '#c3c6c8', '#8a8f94', '#a01c1c', '#1f4a86', '#22252a', '#d9d2c2', '#5c2230'];
const SHIRT = ['#e9e4d8', '#3f6d9c', '#b8433b', '#2f6b4a', '#d59a34', '#6d4f86'];

export function planTraffic() {
  const R = rng(77), list = [];
  for (const side of ['L', 'R']) for (let lane = 0; lane < 3; lane++) {
    const L = lanePath(side, lane), kerbLane = side === 'L' ? lane === 0 : lane === 2;
    let q = 14 + R() * 24, front = null, n = 0;
    while (q < L.length - 20) {
      const r = R();
      let type = r < 0.27 ? 'taxi' : r < 0.45 ? 'bike' : 'car';
      if (kerbLane && [4, 21, 47].includes(n)) type = 'bus';
      const len = LEN[type], centre = front === null ? q : front + 20 + R() * 20 + len / 2;
      if (centre > L.length - 20) break;
      const { p, t } = L.at(centre);
      list.push({ type, side, lane, q: centre, len, gap: front === null ? null : centre - len / 2 - front, p, t: side === 'L' ? t : t.clone().negate(), c: Math.floor(R() * 1e6) });
      front = centre + len / 2; q = front; n++;
    }
  }
  return list;
}
export function vehicles(M, list) {
  const g = new THREE.Group();
  const kinds = { car: carParts(), bus: busParts(), bike: bikeParts() };
  const mat = { paint: M.paint, roof: M.paint, glass: M.carGlass, dark: M.rubber, red: M.tail, white: M.head };
  for (const [kind, parts] of Object.entries(kinds)) {
    const v = list.filter((x) => (x.type === 'taxi' ? 'car' : x.type) === kind);
    const m = v.map((x) => mtx(x.p.clone().setY(0.03), yawOf(x.t)));
    const col = v.map((x) => C(x.type === 'taxi' ? '#101012' : kind === 'bus' ? '#b3120f' : PAINT[x.c % PAINT.length]));
    const roof = v.map((x, i) => (x.type === 'taxi' ? C('#f2b705') : kind === 'bus' ? C('#efe6d2') : kind === 'bike' ? C(SHIRT[x.c % 6]) : col[i]));
    for (const [k, geo] of Object.entries(parts)) {
      const mt = kind === 'bike' && k === 'roof' ? M.cloth : mat[k];
      g.add(instanced(geo, mt, m, k === 'paint' ? col : k === 'roof' ? roof : null, k !== 'red' && k !== 'white'));
    }
  }
  return g;
}

// ---------- people: groups of 1 to 3 ----------
export function people(M) {
  const R = rng(91), m = [], shirts = [], legs = [], skin = [], groups = [];
  const LEG = ['#2b2f3a', '#4a3b30', '#23252b', '#5b5f66'], SK = ['#8a5a3c', '#a06c48', '#6e452e'];
  for (let s = 5; s < 1500; s += (s < 500 ? 13 : 28) * (0.7 + R() * 0.7)) {
    const n = 1 + Math.floor(R() * 3), d = 3.4 + R() * 4.6, dir = R() > 0.5 ? 0 : Math.PI;
    groups.push(n);
    for (let i = 0; i < n; i++) {
      const a = at(s), p = pointAt(s + (R() - 0.5) * 0.5, d + i * 0.75, 0.15);
      m.push(mtx(p, yawOf(a.t) + dir + (R() - 0.5) * 0.4, 0.93 + R() * 0.12));
      shirts.push(C(SHIRT[Math.floor(R() * 6)])); legs.push(C(LEG[Math.floor(R() * 4)])); skin.push(C(SK[Math.floor(R() * 3)]));
    }
  }
  const g = new THREE.Group();
  g.add(instanced(mergeGeos([new THREE.CapsuleGeometry(0.19, 0.4, 3, 8).scale(1.1, 1, 0.75).translate(0, 1.16, 0), ...[-1, 1].map((s) => cy(0.05, 0.05, 0.55, 0, 0, 0, 6).rotateZ(s * 0.12).translate(s * 0.27, 1.12, 0))]), M.cloth, m, shirts));
  g.add(instanced(mergeGeos([-1, 1].map((s) => cy(0.09, 0.07, 0.86, 0, 0, 0, 7).rotateX(s * 0.2).translate(s * 0.1, 0.43, 0))), M.cloth, m, legs));
  g.add(instanced(new THREE.SphereGeometry(0.125, 10, 8).scale(1, 1.15, 1).translate(0, 1.63, 0), M.cloth, m, skin));
  g.userData = { groups, count: m.length };
  return g;
}

// ---------- boats, at the positions in the style reference ----------
export function boats(M) {
  const g = new THREE.Group();
  for (const [x, y, k] of [[80, 1190, 1], [313, 1161, 0.95], [34, 1044, 1.15], [51, 886, 1.3], [95, 917, 1.1], [154, 924, 1], [233, 841, 1.5]]) {
    const p = unproject(x, y, -3.6), b = new THREE.Group(); b.position.copy(p); b.scale.setScalar(k); b.rotation.y = 0.08 * (x % 5 - 2);
    const hull = profile([[-4.4, 1.15], [-3.4, 0.0], [3.6, 0.0], [4.2, 1.0], [3.4, 0.85], [-3.2, 0.85]], 2.1, 0.12).rotateY(Math.PI / 2);
    b.add(new THREE.Mesh(hull, M.wood), new THREE.Mesh(bx(2, 1.2, 1.5, -1.9, 1.5, 0), M.cabin), new THREE.Mesh(cy(0.05, 0.08, 4.6, 0.5, 3.1, 0), M.steel));
    b.traverse((o) => { o.castShadow = o.receiveShadow = true; }); g.add(b);
  }
  return g;
}
