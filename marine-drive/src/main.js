import * as THREE from 'three';
import { FRAME, LAND_BEHIND_TIP } from './layout.js';
import { makeCamera, unproject, project, pointAt, at, off, samples, carriageway, MEDIAN_HALF, S_MAX } from './path.js';
import { Buf, concreteMaps, plasterMaps, asphaltMaps, tileMaps, waterNormal } from './util.js';
import { buildBuildings, measure } from './buildings.js';
import * as P from './props.js';

const SEA_Y = -3.6;
const SUN = new THREE.Vector3(-0.62, 0.60, 0.56).normalize();

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;

const scene = new THREE.Scene();
const camera = makeCamera();

// ---------- sky and image-based light ----------
const skyMat = (glow) => new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, toneMapped: false,
  uniforms: { sun: { value: SUN }, glow: { value: glow } },
  vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
  fragmentShader: `varying vec3 d; uniform vec3 sun; uniform float glow;
    void main(){ vec3 n = normalize(d); float h = clamp(n.y, 0., 1.);
      vec3 c = mix(vec3(.93,.52,.29), vec3(.88,.46,.26), smoothstep(0., .35, h));
      if (glow > 0.) {
        c = mix(vec3(1.05,.80,.62), vec3(.50,.64,.86), smoothstep(.03, .45, h));
        c *= 1. + .55 * sin(n.x * 9. + n.y * 14.) * smoothstep(.02, .2, h) * (1. - h);   // soft cloud bands for reflections
        c += vec3(1.3,.85,.5) * pow(max(dot(normalize(vec3(n.x, n.y * 1.6, n.z)), normalize(vec3(sun.x, .12, sun.z))), 0.), 5.);
        c = mix(c, vec3(.20,.21,.22), smoothstep(.01, -.05, n.y));
        c += glow * vec3(1.,.78,.5) * pow(max(dot(n, sun), 0.), 90.);
      }
      gl_FragColor = vec4(c, 1.);
      #include <colorspace_fragment>
    }`,
});
{
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 24), skyMat(9)));
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(env, 0.01).texture;
  scene.environmentIntensity = 0.7;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(30000, 32, 24), skyMat(0));
  dome.position.copy(camera.position); dome.renderOrder = -1; scene.add(dome);
}
scene.fog = new THREE.FogExp2(0xe9b18a, 0.00011);

const sun = new THREE.DirectionalLight('#ffe9cf', 2.7);
{
  const c = new THREE.Vector3(38, 0, -300);
  sun.position.copy(c).addScaledVector(SUN, 700); sun.target.position.copy(c);
  sun.castShadow = true;
  const s = sun.shadow; s.mapSize.set(4096, 4096); s.bias = -0.0004; s.normalBias = 0.12; s.radius = 2;
  Object.assign(s.camera, { left: -300, right: 300, top: 190, bottom: -190, near: 100, far: 1400 });
}
scene.add(sun, sun.target);

// ---------- PBR materials ----------
const std = (o) => new THREE.MeshStandardMaterial(o);
const phys = (o) => new THREE.MeshPhysicalMaterial(o);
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
  glass: phys({ vertexColors: true, metalness: 0.85, roughness: 0.07, envMapIntensity: 1.7 }),
  roofMetal: std({ vertexColors: true, metalness: 0.25, roughness: 0.5 }),
  haze: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
  paint: phys({ metalness: 0.45, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.5 }),
  carGlass: phys({ color: '#0d1316', metalness: 0.3, roughness: 0.06, envMapIntensity: 1.2 }),
  rubber: std({ color: '#141415', roughness: 0.85 }),
  tail: std({ color: '#c01010', emissive: '#ff1a10', emissiveIntensity: 0.8, roughness: 0.3 }),
  head: std({ color: '#ffffff', emissive: '#fff1d6', emissiveIntensity: 0.7, roughness: 0.2 }),
  steel: std({ color: '#55585a', metalness: 0.75, roughness: 0.42 }),
  lamp: std({ color: '#fff7e8', emissive: '#fff0d2', emissiveIntensity: 0.55, roughness: 0.35 }),
  bark: std({ color: '#6b503a', roughness: 1 }), palmBark: std({ color: '#a0866a', roughness: 1 }),
  leaf: std({ roughness: 0.85, envMapIntensity: 0.55, side: THREE.DoubleSide }),
  cloth: std({ roughness: 0.92 }),
  wood: std({ color: '#5c3a26', roughness: 0.8 }), cabin: std({ color: '#d8c6a0', roughness: 0.8 }),
};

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
ribbon(0, 0, -5, 1, -60, E, M.wall); ribbon(0, TW, 1, 1, -60, E, M.wall).castShadow = true; ribbon(TW, TW, 1, 0.1, -60, E, M.wall);
ribbon(-13, 0, -6.5, -0.6, -60, E, std({ color: '#4a433c', roughness: 1 })); // rubble bed under the tetrapods
// promenade, kerb, two carriageways, planted divider, kerb, footpath, verge
ribbon(TW, K('kerbL', -0.2), 0.15, 0.15, -60, E, M.tiles);
ribbon(K('kerbL', -0.2), K('kerbL', 0.2), 0.2, 0.2, -60, E, M.kerb); ribbon(K('kerbL', 0.2), K('kerbL', 0.2), 0.2, 0, -60, E, M.kerb);
const patch = (s) => { const k = 0.93 + 0.07 * Math.sin(s * 0.043) * Math.sin(s * 0.011 + 2); return new THREE.Color(k, k, k); };
for (const side of ['L', 'R']) ribbon((s) => carriageway(side, s)[0] - 0.1, (s) => carriageway(side, s)[1] + 0.1, 0, 0, -60, E - 20, M.asphalt, { unitU: true, v: 1 / 24, tint: patch });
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
{ // sea
  const nm = waterNormal(); nm.repeat.set(1200, 1200);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2).translate(0, SEA_Y, 0),
    phys({ color: '#1c6d97', roughness: 0.42, normalMap: nm, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 0.22, specularIntensity: 0.45 }));
  m.receiveShadow = true; scene.add(m);
}

// ---------- contents ----------
const { group, solved } = buildBuildings(M); scene.add(group);
const tet = P.tetrapods(M), veg = P.vegetation(M), lights = P.streetlights(M), crowd = P.people(M), traffic = P.planTraffic();
const cars = P.vehicles(M, traffic);
scene.add(tet, veg, lights, crowd, cars, P.boats(M));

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

// ---------- fixed 9:16 frame ----------
function draw(w, h, dpr) {
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
  renderer.shadowMap.needsUpdate = true;
  renderer.render(scene, camera);
}
const frame = document.getElementById('frame');
function fit() {
  const h = Math.min(innerHeight, (innerWidth * 16) / 9), w = (h * 9) / 16;
  frame.style.width = w + 'px'; frame.style.height = h + 'px';
  draw(w, h, Math.max(1, Math.min(window.devicePixelRatio, 2)));
}
addEventListener('resize', fit); fit();

// Compare: lay a photo over the render
const img = document.getElementById('photo'), op = document.getElementById('op');
document.getElementById('file').onchange = (e) => {
  const f = e.target.files[0]; if (!f) return;
  img.src = URL.createObjectURL(f); img.hidden = op.hidden = false; img.style.opacity = op.value;
};
op.oninput = () => { img.style.opacity = op.value; };

window.__scene = {
  buildings: measure(solved), FRAME,
  instancing: { vehicles: audit(cars), people: audit(crowd), trees: audit(veg), tetrapods: audit(tet), streetlights: audit(lights) },
  traffic: traffic.map(({ type, side, lane, q, len, gap, p, t }) => ({ type, side, lane, q, len, gap, z: p.z, hx: t.x, hz: t.z })),
  crowd: crowd.userData, tetrapods: tet.userData.count, palms: veg.userData.palms, lights: lights.userData.count,
  wall: Array.from({ length: 9001 }, (_, i) => { const p = at(-20 + ((S_MAX + 20) * i) / 9000).p; return project(p.x, 1, p.z); }),
  triangles: renderer.info.render.triangles,
};
window.__ready = true;
