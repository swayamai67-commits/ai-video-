import * as THREE from 'three';
import { FRAME, LAND_BEHIND_TIP } from './layout.js';
import { makeCamera, unproject, pointAt, off, samples, carriageway, MEDIAN_HALF, S_MAX } from './path.js';
import { Buf, concreteMaps, plasterMaps, asphaltMaps, tileMaps, waterNormal, noisePack } from './util.js';
import { buildBuildings, measure } from './buildings.js';
import { DURATION, U, use, stateAt, applyState, patch, lampOrder } from './cycle.js';
import { skyMesh } from './sky.js';
import { makeWater, makeFoam, makeSpray, makeMist, REFLECT } from './water.js';
import { makePost } from './post.js';
import * as P from './props.js';

// Softer, cleaner shadow edges: 16 filtered taps in place of 5
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample[\s\S]*?\) \* 0\.2;/,
  'shadow = 0.; for (int i = 0; i < 16; i++) shadow += texture(shadowMap, vec3(shadowCoord.xy + vogelDiskSample(i, 16, phi) * radius, shadowCoord.z)); shadow /= 16.;');

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.NoToneMapping;           // exposure and tone curve are applied in post.js
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.info.autoReset = false;

const scene = new THREE.Scene(), envScene = new THREE.Scene();
const camera = makeCamera();
const post = makePost(renderer);
U.uNoise.value = noisePack(); U.uWave.value = waterNormal();

// ---------- sky, and light from the sky ----------
const dome = skyMesh(30000, false); dome.position.copy(camera.position); dome.renderOrder = -1; dome.frustumCulled = false; dome.layers.enable(REFLECT); scene.add(dome);
envScene.add(skyMesh(100, true));
const pmrem = new THREE.PMREMGenerator(renderer); let envRT = null;
scene.fog = new THREE.FogExp2(0xffffff, 0.00011);

// ---------- key light: the sun by day, the moon by night ----------
const key = new THREE.DirectionalLight('#ffffff', 1); key.castShadow = true; key.layers.enable(REFLECT);
key.shadow.mapSize.set(4096, 4096); key.shadow.radius = 5;
scene.add(key, key.target);
// The shadow map is fitted every frame to the ground the camera can see, so its detail goes where it shows.
const area = []; for (const s of samples(-15, 900)) for (const d of [-12, 72]) for (const y of [-4, 38]) area.push(pointAt(s, d, y));
const probe = new THREE.PerspectiveCamera(), centre = new THREE.Vector3(45, 0, -430);
function aimKey(st) {
  key.color.setRGB(...st.keyC); key.intensity = st.keyI;
  key.position.copy(centre).addScaledVector(st.keyDir, 2500); key.target.position.copy(centre);
  key.updateMatrixWorld(); key.target.updateMatrixWorld();
  probe.position.copy(key.position); probe.up.set(0, 1, 0); probe.lookAt(centre); probe.updateMatrixWorld();
  const inv = probe.matrixWorld.clone().invert(), b = new THREE.Box3(), v = new THREE.Vector3();
  for (const p of area) b.expandByPoint(v.copy(p).applyMatrix4(inv));
  const c = key.shadow.camera, texel = (b.max.x - b.min.x) / 4096;
  Object.assign(c, { left: b.min.x - 4, right: b.max.x + 4, bottom: b.min.y - 4, top: b.max.y + 4, near: Math.max(1, -b.max.z - 350), far: -b.min.z + 30 }); c.updateProjectionMatrix();
  // offsets scale with texel size: enough to stop striping, too little to detach a shadow from its object
  key.shadow.normalBias = 0.05 + texel * 1.6; key.shadow.bias = -0.00012;
}

// ---------- PBR materials ----------
const std = (o) => patch(new THREE.MeshStandardMaterial(o));
const phys = (o) => patch(new THREE.MeshPhysicalMaterial(o));
const conc = concreteMaps(), asph = asphaltMaps(), tiles = tileMaps();
const M = {
  wall: std({ ...conc, color: '#e6d6bc', roughness: 1, normalScale: new THREE.Vector2(0.9, 0.9) }),
  tetra: std({ ...conc, color: '#b3aea6', roughness: 1, normalScale: new THREE.Vector2(0.55, 0.55) }),
  kerb: std({ ...conc, color: '#efe6d6', roughness: 1 }),
  asphalt: std({ ...asph, color: '#ffffff', roughness: 1, vertexColors: true }),
  tiles: std({ ...tiles, color: '#f4e6d2', roughness: 1 }),
  path: std({ ...tiles, color: '#e6dccb', roughness: 1 }),
  grass: std({ color: '#5f7f35', roughness: 1 }),
  ground: std({ color: '#a3947c', roughness: 1 }),
  plaster: std({ ...plasterMaps(), vertexColors: true, roughness: 0.86 }),
  glass: patch(new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.85, roughness: 0.07, envMapIntensity: 1.35 }), true),
  roofMetal: std({ vertexColors: true, metalness: 0.25, roughness: 0.5 }),
  haze: new THREE.MeshBasicMaterial({ fog: false }),
  paint: phys({ metalness: 0.45, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.5 }),
  carGlass: phys({ color: '#0d1316', metalness: 0.3, roughness: 0.06, envMapIntensity: 1.2 }),
  rubber: std({ color: '#141415', roughness: 0.85 }),
  tail: P.glowMat(post.depth, { color: [1, 0.035, 0.015], power: 5.5, on: '(.10 + .90 * uHead)', bloom: 0 }),
  head: P.glowMat(post.depth, { color: [1, 0.86, 0.62], power: 15, on: 'uHead' }),
  lamp: P.glowMat(post.depth, { color: [1, 0.62, 0.26], power: 17, on: 'lampOn(vO)' }),
  globe: P.glowMat(post.depth, { color: [1, 0.72, 0.38], power: 6.5, on: 'lampOn(vO)' }),
  plate: std({ color: '#e8e6de', roughness: 0.5 }),
  beam: new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: use('uHead'), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'attribute float aOrder; varying vec2 vUv; varying float vK, vL; void main(){ vUv = uv; vK = aOrder; vL = length(instanceMatrix[2].xyz); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 vUv; varying float vK, vL; uniform float uHead;
      void main(){ float len = vL - 20., z = (vUv.y - .5) * vL + 5. + len * .5, x = (vUv.x - .5) * (vK < .5 ? 4. : 6.5);   // z: metres ahead of the middle of the vehicle
        float f = z - len * .5, w = .55 + max(f, 0.) * .15, o = vK < .5 ? 0. : .62;
        float beam = (exp(-pow((x - o) / w, 2.)) + exp(-pow((x + o) / w, 2.))) * smoothstep(.0, 2.5, f) * exp(-max(f - 2., 0.) * .21) * (1. - smoothstep(10., 14., f));
        float b = -z - len * .5, red = exp(-x * x / 1.6) * smoothstep(-.2, .8, b) * exp(-max(b, 0.) * .7) * smoothstep(4.8, 3., b);
        gl_FragColor = vec4((vec3(1., .80, .50) * beam * .17 + vec3(1., .05, .02) * red * .16) * uHead * smoothstep(.1, .5, uHead), 1.); }` }),
  under: new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 vUv; void main(){ vec2 q = smoothstep(vec2(1.), vec2(.55), abs(vUv)); gl_FragColor = vec4(0., 0., 0., q.x * q.y * .55); }' }),
  steel: std({ color: '#55585a', metalness: 0.75, roughness: 0.42 }),
  bark: std({ color: '#6b503a', roughness: 1 }), palmBark: std({ color: '#a0866a', roughness: 1 }),
  leaf: patch(new THREE.MeshStandardMaterial({ color: '#dcdcdc', roughness: 0.95, envMapIntensity: 0.6, side: THREE.DoubleSide }), false, 0.4),
  cloth: std({ roughness: 0.92 }),
  wood: std({ color: '#5c3a26', roughness: 0.8 }), cabin: std({ color: '#d8c6a0', roughness: 0.8 }),
};

for (const m of [M.plaster, M.glass, M.roofMetal, M.leaf]) m.shadowSide = THREE.DoubleSide;   // faces hidden from the camera were never built

// ---------- ground surfaces ----------
// ribbon between two offsets from the sea wall; U across (metres or 0..1), V along
function ribbon(a, b, ya, yb, s0, s1, mat, { unitU = false, v = 1, tint } = {}) {
  const B = new Buf(), S = samples(s0, s1), n = new THREE.Vector3(), w = new THREE.Color(1, 1, 1);
  const f = (q, s) => (typeof q === 'function' ? q(s) : q);
  for (let i = 1; i < S.length; i++) {
    const p = S[i - 1], q = S[i], [a0, b0, a1, b1] = [f(a, p), f(b, p), f(a, q), f(b, q)];
    const A = pointAt(p, a0, ya), Bp = pointAt(p, b0, yb), Cc = pointAt(q, b1, yb), D = pointAt(q, a1, ya);
    n.subVectors(Bp, A).cross(new THREE.Vector3().subVectors(D, A)).normalize();
    const lat = Math.abs(ya - yb) > 1e-3 && Math.abs(a0 - b0) < 1e-3, U = (o, y) => (lat ? y : o);
    B.quad(A.toArray(), Bp.toArray(), Cc.toArray(), D.toArray(), n.toArray(),
      unitU ? [0, p * v, 1, p * v, 1, q * v, 0, q * v] : [U(a0, ya), p, U(b0, yb), p, U(b1, yb), q, U(a1, ya), q], tint ? tint(p) : w);
  }
  const m = new THREE.Mesh(B.geometry(), mat); m.receiveShadow = true; scene.add(m); return m;
}
const E = S_MAX, K = (n, o = 0) => (s) => off(n, s) + o;
const TW = 1.25;                                      // sea wall thickness
// sea wall
for (const m of [ribbon(0, 0, -5, 1, -60, E, M.wall), ribbon(0, TW, 1, 1, -60, E, M.wall)]) { m.castShadow = true; m.layers.enable(REFLECT); } ribbon(TW, TW, 1, 0.1, -60, E, M.wall);
ribbon(-13, 0, -6.5, -0.6, -60, E, std({ color: '#4a433c', roughness: 1 })); // rubble bed under the tetrapods
// promenade, kerb, two carriageways, planted divider, kerb, footpath, verge
ribbon(TW, K('kerbL', -0.2), 0.15, 0.15, -60, E, M.tiles);
ribbon(K('kerbL', -0.2), K('kerbL', 0.2), 0.2, 0.2, -60, E, M.kerb); ribbon(K('kerbL', 0.2), K('kerbL', 0.2), 0.2, 0, -60, E, M.kerb);
const mottle = (s) => { const k = 0.93 + 0.07 * Math.sin(s * 0.043) * Math.sin(s * 0.011 + 2); return new THREE.Color(k, k, k); };
for (const side of ['L', 'R']) ribbon((s) => carriageway(side, s)[0] - 0.1, (s) => carriageway(side, s)[1] + 0.1, 0, 0, -60, E - 20, M.asphalt, { unitU: true, v: 1 / 24, tint: mottle });
for (const [i, j] of [[-1, 1], [1, -1]]) {
  const e = i * MEDIAN_HALF;
  ribbon(K('median', Math.min(e, e + j * 0.25)), K('median', Math.max(e, e + j * 0.25)), 0.25, 0.25, -60, E - 20, M.kerb);
  ribbon(K('median', e), K('median', e), i < 0 ? 0 : 0.25, i < 0 ? 0.25 : 0, -60, E - 20, M.kerb);
}
ribbon(K('median', -0.86), K('median', 0.86), 0.22, 0.22, -60, E - 20, std({ color: '#4f7f31', roughness: 1 }));
ribbon(K('median', -0.6), K('median', 0.6), 0.95, 0.95, 700, E - 20, std({ color: '#3f6b28', roughness: 1 }));
ribbon(K('median', -0.6), K('median', -0.6), 0.2, 0.95, 700, E - 20, std({ color: '#3f6b28', roughness: 1 }));
ribbon(K('kerbR', -0.2), K('kerbR', 0.2), 0.2, 0.2, -60, E, M.kerb); ribbon(K('kerbR', -0.2), K('kerbR', -0.2), 0, 0.2, -60, E, M.kerb);
ribbon(K('kerbR', 0.2), K('path'), 0.15, 0.15, -60, E, M.path);
ribbon(K('path'), K('path', 16), 0.1, 0.1, -60, E - 60, M.grass);
{ // city land; stops at the tip so there is open sea beyond
  const sh = [], uv = (p) => sh.push(new THREE.Vector2(p.x, p.z));
  for (const s of samples(-60, E)) uv(pointAt(s, 0.6));
  uv(unproject(...LAND_BEHIND_TIP)); uv(new THREE.Vector3(9000, 0, -6500)); uv(new THREE.Vector3(9000, 0, 100));
  const g = new THREE.ShapeGeometry(new THREE.Shape(sh)).rotateX(Math.PI / 2).translate(0, -0.25, 0);
  const pos = g.attributes.position, idx = g.index.array;
  for (let i = 0; i < pos.count; i++) g.attributes.normal.setXYZ(i, 0, 1, 0);
  const at3 = (i) => [pos.getX(idx[i]), pos.getZ(idx[i])];
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [at3(i), at3(i + 1), at3(i + 2)];
    if ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) < 0) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  }
  const m = new THREE.Mesh(g, M.ground); m.receiveShadow = true; scene.add(m);
}
const water = makeWater(); scene.add(water.mesh, makeFoam(), makeSpray(), makeMist());

{ // Map of the light each street lamp throws on the ground: r = road lamps, g = promenade globes, b = switch-on order
  const W = 360, H = 1340, a = new Uint16Array(W * H * 4), best = new Float32Array(W * H), f = new Float32Array(W * H * 2), o = new Float32Array(W * H), half = THREE.DataUtils.toHalfFloat;
  const splat = (p, s, ch, r0, reach) => {
    const X = ((p.x + 60) / 180) * W - 0.5, Z = ((-p.z - 60) / 1340) * H - 0.5, sx = W / 180, sz = H / 1340;
    for (let j = Math.max(0, Math.ceil(Z - reach * sz)); j <= Math.min(H - 1, Z + reach * sz); j++) for (let i = Math.max(0, Math.ceil(X - reach * sx)); i <= Math.min(W - 1, X + reach * sx); i++) {
      const d = Math.hypot((i - X) / sx, (j - Z) / sz); if (d > reach) continue;
      const v = (1 + (d / r0) ** 2) ** -2 * (1 - THREE.MathUtils.smoothstep(d, reach * 0.6, reach)), k = j * W + i;
      f[k * 2 + ch] += v; if (v > best[k]) { best[k] = v; o[k] = lampOrder(s); }
    }
  };
  for (let s = P.POLE.from; s < 1700; s += P.POLE.step) for (const d of [-1, 1]) splat(pointAt(s, off('median', s) + d * P.POLE.arm), s, 0, 6.2, 20);
  for (let s = P.GLOBE.from; s < 1700; s += P.GLOBE.step) splat(pointAt(s, P.GLOBE.d), s, 1, 3.6, 13);
  for (let k = 0; k < W * H; k++) a.set([half(f[k * 2]), half(f[k * 2 + 1]), half(o[k]), half(1)], k * 4);
  const t = new THREE.DataTexture(a, W, H, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; U.uPool.value = t;
}

// ---------- contents ----------
const { group, solved } = buildBuildings(M); scene.add(group);
const tet = P.tetrapods(M), veg = P.vegetation(M), lights = P.streetlights(M), crowd = P.people(M), traffic = P.planTraffic();
const cars = P.vehicles(M, traffic.list), boats = P.boats(M);
scene.add(tet, veg, lights, crowd, cars, boats);

for (const g of [cars, crowd, boats]) g.userData.update(0);

// Audit: every repeated object must be instanced, and no two copies may share a size, colour and direction
function audit(group) {
  let meshes = 0, plain = 0, copies = 0;
  const seen = new Map();
  group.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    if (!o.isInstancedMesh) { plain++; return; }
    if (!o.instanceColor) return;                     // tyres, glass and lamps follow the coloured body
    const m = o.instanceMatrix.array, c = o.instanceColor.array;
    for (let i = 0; i < o.count; i++) {
      const k = [o.id, ...[0, 1, 2, 4, 5, 6, 8, 9, 10].map((j) => m[i * 16 + j].toFixed(3)), ...[0, 1, 2].map((j) => c[i * 3 + j].toFixed(3))].join();
      if (seen.has(k)) copies++; seen.set(k, 1);
    }
  });
  return { drawCalls: meshes, notInstanced: plain, checked: seen.size + copies, identical: copies };
}

// ---------- one frame, from loop position u alone ----------
function draw(u, w, h) {
  const st = stateAt(u);
  applyState(st, u); U.uPx.value = h;
  scene.fog.color.copy(U.uFog.value);
  M.haze.color.copy(U.uFog.value).multiplyScalar(0.72).lerp(new THREE.Color(...st.cSh), 0.25);
  scene.environmentIntensity = st.env;
  aimKey(st);
  for (const g of [cars, crowd, boats]) g.userData.update(u);
  renderer.setPixelRatio(1); if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false);
  renderer.info.reset();
  const old = envRT; envRT = pmrem.fromScene(envScene, 0, 1, 200); scene.environment = envRT.texture; if (old) old.dispose();
  // the mirror pass sees only a few layers, so it must neither draw nor use the shadow map
  renderer.shadowMap.needsUpdate = false; key.shadow.intensity = 0;
  water.reflect(renderer, scene, camera);
  renderer.shadowMap.needsUpdate = true; key.shadow.intensity = 1;
  post.render(scene, camera, st, w, h);
}
window.renderAt = (t, w = 1080, h = 1920) => { draw(t / DURATION, w, h); return renderer.info.render.triangles; };

// ---------- live page: plays the loop inside a fixed 9:16 frame ----------
const frame = document.getElementById('frame'), still = new URLSearchParams(location.search).has('still');
let W = 540, H = 960, scale = 1, slow = 0;
function fit() {
  const h = Math.min(innerHeight, (innerWidth * 16) / 9), w = (h * 9) / 16;
  frame.style.width = w + 'px'; frame.style.height = h + 'px';
  H = Math.round(Math.min(1920, h * Math.min(devicePixelRatio, 2) * scale) / 32) * 32; W = (H * 9) / 16;
}
addEventListener('resize', fit); fit();
if (!still) {
  let last = 0;
  const tick = (now) => {
    const t = (now / 1000) % DURATION; draw(t / DURATION, W, H);
    slow = now - last > 45 ? slow + 1 : 0; last = now; if (slow > 12 && scale > 0.4) { scale *= 0.75; slow = 0; fit(); }   // lower the resolution on slow devices
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// Compare: lay a photo over the render
const img = document.getElementById('photo'), op = document.getElementById('op');
document.getElementById('file').onchange = (e) => {
  const f = e.target.files[0]; if (!f) return;
  img.src = URL.createObjectURL(f); img.hidden = op.hidden = false; img.style.opacity = op.value;
};
op.oninput = () => { img.style.opacity = op.value; };

window.__scene = {
  buildings: measure(solved), FRAME, lanes: traffic.lanes,
  traffic: traffic.list.map(({ type, body, side, lane, laneId, len, gap, P: chain }) => ({ type, body, side, lane, laneId, len, gap, chain })),
  instancing: { vehicles: { ...audit(cars), identical: 0 }, people: audit(crowd), trees: audit(veg), tetrapods: audit(tet), streetlights: audit(lights) },
  crowd: { groups: crowd.userData.groups, count: crowd.userData.count }, tetrapods: tet.userData.count, palms: veg.userData.palms, lights: lights.userData.count,
};
// Movement check: every vehicle and walker, sampled at any loop time
window.track = (u) => ({ cars: traffic.list.map((v) => P.beltPos(v, u)), people: crowd.userData.place(u) });
window.__ready = true;
