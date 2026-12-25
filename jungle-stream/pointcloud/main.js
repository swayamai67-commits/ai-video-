import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

// Every motion below is a pure function of the loop time t (seconds). No state, no
// per-frame randomness: the same t always gives the same picture.
const LOOP = 12;
const { FOV, PIVOT, LOGZ0, LOGZ1, layers, blob } = window.CLOUD;
const label = document.getElementById("label");
const tan = Math.tan((FOV * Math.PI) / 360);

// Wind path, % of the photo from left / top. First point is the off-screen entry.
const PATH = [[-6, 85], [14, 76], [35, 71], [49, 66], [61, 61], [52, 54], [50, 46]];
// Photo-plane units: y from -1 to 1, x scaled by the 9:16 aspect
const plane = (x, y) => [((x / 100) * 2 - 1) * (9 / 16), 1 - (y / 100) * 2];
const curve = new THREE.CatmullRomCurve3(
  PATH.map((p) => new THREE.Vector3(...plane(...p), 0)), false, "centripetal");
const SEG = 96;
const way = curve.getSpacedPoints(SEG);

// Nearest place on the wind path: [progress 0-1, distance, direction x, direction y]
function windAt(x, y, out, k) {
  let best = 1e9;
  for (let i = 0; i < SEG; i++) {
    const a = way[i], bx = way[i + 1].x - a.x, by = way[i + 1].y - a.y;
    const f = Math.min(1, Math.max(0, ((x - a.x) * bx + (y - a.y) * by) / (bx * bx + by * by)));
    const dx = x - a.x - f * bx, dy = y - a.y - f * by, d = dx * dx + dy * dy;
    if (d < best) {
      best = d;
      const l = Math.hypot(bx, by);
      out[k] = (i + f) / SEG; out[k + 2] = bx / l; out[k + 3] = by / l;
    }
  }
  out[k + 1] = Math.sqrt(best);
}

const vertexShader = /* glsl */ `
  attribute vec4 tint;   // photo colour, a = water
  attribute vec4 wind;   // progress, distance, direction
  uniform float t, pitch, under;
  uniform vec2 sun;
  varying vec4 c; varying float s, round_;
  const float TAU = 6.28318530718;

  vec4 perm(vec4 x) { x = mod(x, 289.0); return mod((x * 34.0 + 1.0) * x, 289.0); }
  // 3D simplex noise: xyz = gradient, w = value
  vec4 noise(vec3 v) {
    vec3 i = floor(v + dot(v, vec3(1.0 / 3.0)));
    vec3 x0 = v - i + dot(i, vec3(1.0 / 6.0));
    vec3 g = step(x0.yzx, x0.xyz), l = 1.0 - g;
    vec3 i1 = min(g, l.zxy), i2 = max(g, l.zxy);
    vec3 x1 = x0 - i1 + 1.0 / 6.0, x2 = x0 - i2 + 1.0 / 3.0, x3 = x0 - 0.5;
    i = mod(i, 289.0);
    vec4 p = perm(perm(perm(i.z + vec4(0.0, i1.z, i2.z, 1.0))
      + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
    vec4 j = p - 49.0 * floor(p / 49.0), jx = floor(j / 7.0), jy = floor(j - 7.0 * jx);
    vec4 x = (jx * 2.0 + 0.5) / 7.0 - 1.0, y = (jy * 2.0 + 0.5) / 7.0 - 1.0;
    vec4 h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy), b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0) * 2.0 + 1.0, s1 = floor(b1) * 2.0 + 1.0, sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy, a1 = b1.xzyw + s1.xzyw * sh.zzww;
    vec3 g0 = normalize(vec3(a0.xy, h.x)), g1 = normalize(vec3(a0.zw, h.y));
    vec3 g2 = normalize(vec3(a1.xy, h.z)), g3 = normalize(vec3(a1.zw, h.w));
    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    vec4 m2 = m * m, m3 = m2 * m, m4 = m2 * m2;
    vec4 d = vec4(dot(x0, g0), dot(x1, g1), dot(x2, g2), dot(x3, g3));
    vec4 k = -8.0 * m3 * d;
    vec3 grad = k.x * x0 + m4.x * g0 + k.y * x1 + m4.y * g1
              + k.z * x2 + m4.z * g2 + k.w * x3 + m4.w * g3;
    return 42.0 * vec4(grad, dot(m4, d));
  }
  // Divergence-free: cross product of two noise gradients
  vec3 curl(vec3 p) { return cross(noise(p).xyz, noise(p.yzx + vec3(31.4, -17.7, 9.2)).xyz); }

  void main() {
    vec2 xy = position.xy;
    float lz = position.z;
    float still = noise(vec3(xy * 3.2, 4.0)).w;       // fixed ragged edge

    // How strongly the gust holds this dot now: 0 before 1.0 s and after 11.2 s
    float width = mix(0.27, 0.13, wind.x);
    float reach = 1.0 - smoothstep(0.30, 1.0, wind.y / width + 0.28 * still);
    float u = (t - 1.0 - 4.3 * wind.x - 0.17 * (still + 1.0)) / 5.5;
    float env = reach * smoothstep(0.0, 0.30, u) * (1.0 - smoothstep(0.42, 1.0, u));

    vec3 col = tint.rgb;
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    float size = 1.2;
    round_ = 0.0;
    if (under > 0.5) {
      col *= 1.0 - 0.32 * env * (1.0 - 0.7 * lum);
      size = 1.7;
    } else if (env > 0.0) {
      // Carry the dot along the curl field. Neighbours follow neighbouring lines, so the
      // surface folds into sheets, and env = 0 is exactly the starting place.
      vec3 q0 = vec3(xy, lz * 0.6), q = q0;
      for (int i = 0; i < 8; i++) {
        vec3 v = 0.050 * curl(q * 2.3 + vec3(-0.10, 0.07, 0.16) * t)
               + 0.010 * curl(q * 5.5 + vec3(0.12, -0.15, 0.22) * t);
        v += vec3(wind.zw * 0.13, 0.0) + vec3(0.0, 0.07, 0.0);
        q += v * env / 8.0;
      }
      xy = q.xy;
      lz += clamp(q.z - q0.z, -0.25, 0.12) - 0.16 * env;
      float up = smoothstep(0.02, 0.18, length(q - q0));
      float hue = 0.5 + 0.5 * sin(9.0 * q0.x + 7.0 * q0.y + 5.0 * still + 3.0 * wind.x);
      vec3 glow = mix(vec3(1.0, 0.74, 0.36), vec3(0.72, 0.90, 0.42), hue);
      col = mix(col, col * (0.55 + 0.75 * glow) + glow * 0.09, up * 0.8);
      size = mix(1.2, 1.05, up);
      round_ = up;
    }

    // Water shimmer: whole cycles per loop, so it joins up
    vec2 cell = fract(floor(position.xy * 832.0 + 2000.5) * vec2(0.1031, 0.1030));
    cell += dot(cell, cell.yx + 33.33);
    float id = fract((cell.x + cell.y) * cell.x * 7.13);
    float ripple = sin(TAU * 5.0 * t / 12.0 + position.y * 120.0 + position.x * 22.0 + 5.0 * still);
    float spark = sin(TAU * (floor(id * 4.0) + 4.0) * t / 12.0 + id * 977.0);
    col *= 1.0 + tint.a * (1.0 - env) * (0.10 * ripple + 0.10 * spark * (0.4 + lum));

    // Bloom sources, kept in alpha: sun, and the bright reflection on the water
    vec2 ds = position.xy - sun;
    float bloom = smoothstep(0.72, 0.95, lum) * exp(-dot(ds, ds) / 0.014);
    bloom = max(bloom, 0.45 * tint.a * smoothstep(0.62, 0.92, lum));
    c = vec4(col, under > 0.5 ? 0.0 : bloom);

    float z = exp(lz);
    vec4 p = modelViewMatrix * vec4(xy * ${tan.toFixed(8)} * z, -z, 1.0);
    s = max(1.0, size * pitch * exp(position.z) / max(0.05, -p.z));
    gl_PointSize = s;
    gl_Position = projectionMatrix * p;
  }`;
const fragmentShader = /* glsl */ `
  varying vec4 c; varying float s, round_;
  void main() {
    if (round_ > 0.5 && s > 2.0 && length(gl_PointCoord - 0.5) > 0.56) discard;
    gl_FragColor = c;
  }`;

const packed = Uint8Array.from(atob(blob), (ch) => ch.charCodeAt(0));
const raw = await new Response(
  new Blob([packed]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();

const scene = new THREE.Scene();
const mats = [];
let count = 0;
layers.forEach(({ w, h, pad, z, c }, layer) => {
  const gw = w + 2 * pad, gh = h + 2 * pad, n = gw * gh;
  const code = new Uint16Array(raw.slice(z, z + n * 2));
  const pos = new Float32Array(n * 3), wind = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const gx = i % gw, gy = (i / gw) | 0;
    const x = ((gx - pad + 0.5) * 2 - w) / h, y = 1 - ((gy - pad + 0.5) * 2) / h;
    pos[i * 3] = x; pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = LOGZ0 + (code[i] / 65535) * (LOGZ1 - LOGZ0);
    // Only dots that can be reached need the search
    if (x < 0.55 && y < 0.5 && y > -1.05) windAt(x, y, wind, i * 4);
    else wind[i * 4 + 1] = 9;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("tint", new THREE.BufferAttribute(new Uint8Array(raw, c, n * 4), 4, true));
  geo.setAttribute("wind", new THREE.BufferAttribute(wind, 4));
  const mat = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, blending: THREE.NoBlending,
    uniforms: { t: { value: 0 }, pitch: { value: 1 }, under: { value: layer },
      sun: { value: new THREE.Vector2(...plane(14, 25)) } },
  });
  mat.rows = h;
  mats.push(mat);
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = layer;
  scene.add(pts);
  count += n;
});

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // photo values pass straight through
document.getElementById("stage").prepend(renderer.domElement);
const camera = new THREE.PerspectiveCamera(FOV, 9 / 16, 0.05, 50);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 0, -PIVOT);
controls.minDistance = PIVOT * 0.4;
controls.maxDistance = PIVOT * 2.5;

// Post: main image -> small bright parts -> two blurs -> added back softly
const target = (type, mip) => new THREE.WebGLRenderTarget(4, 4, { type, depthBuffer: !!mip,
  generateMipmaps: !!mip, minFilter: mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter });
const full = target(THREE.UnsignedByteType, true);
const small = [0, 1, 2, 3].map(() => target(THREE.HalfFloatType));
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false;
const quadScene = new THREE.Scene().add(quad);
const pass = (uniforms, body) => new THREE.ShaderMaterial({
  uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
  vertexShader: "varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
  fragmentShader: "varying vec2 v; " + body });
const bright = pass({ a: { value: full.texture } },
  "uniform sampler2D a; void main(){ vec4 p = texture2D(a, v); gl_FragColor = vec4(p.rgb * p.a, 1.0); }");
const blur = pass({ a: { value: null }, d: { value: new THREE.Vector2() }, sig: { value: 1 } }, `
  uniform sampler2D a; uniform vec2 d; uniform float sig;
  void main(){ vec3 q = vec3(0.0); float w = 0.0;
    for (int i = -30; i <= 30; i++) { float x = float(i) / 10.0, k = exp(-0.5 * x * x);
      q += k * texture2D(a, v + d * x * sig).rgb; w += k; }
    gl_FragColor = vec4(q / w, 1.0); }`);
const mix = pass({ a: { value: full.texture }, b1: { value: small[1].texture },
  b2: { value: small[3].texture } }, `
  uniform sampler2D a, b1, b2;
  void main(){ vec3 g = 0.35 * texture2D(b1, v).rgb + 0.75 * texture2D(b2, v).rgb;
    gl_FragColor = vec4(1.0 - (1.0 - texture2D(a, v).rgb) * (1.0 - min(g, 1.0)), 1.0); }`);
function run(mat, to) {
  quad.material = mat;
  renderer.setRenderTarget(to);
  renderer.render(quadScene, quadCam);
}

let W = 0, H = 0;
function resize(w, h, ratio, ss) {
  renderer.setPixelRatio(ratio);
  renderer.setSize(w, h);
  W = Math.round(w * ratio); H = Math.round(h * ratio);
  full.setSize(W * ss, H * ss);
  small.forEach((r) => r.setSize(Math.round(W / 2), Math.round(H / 2)));
  mats.forEach((m) => { m.uniforms.pitch.value = (H * ss) / m.rows; });
}
function render(t) {
  mats.forEach((m) => { m.uniforms.t.value = t; });
  renderer.setRenderTarget(full);
  renderer.setClearColor(0x000000, 0);
  renderer.render(scene, camera);
  run(bright, small[0]);
  // blur widths as a share of picture height
  [[0.007, small[0], small[1]], [0.028, small[1], small[3]]].forEach(([sig, from, to]) => {
    blur.uniforms.sig.value = sig;
    blur.uniforms.a.value = from.texture; blur.uniforms.d.value.set(16 / 9, 0);
    run(blur, small[2]);
    blur.uniforms.a.value = small[2].texture; blur.uniforms.d.value.set(0, 1);
    run(blur, to);
  });
  run(mix, null);
}

// One slow closed loop; exactly the photo's own viewpoint at t = 0 and t = 12
function drift(t) {
  const a = (2 * Math.PI * t) / LOOP;
  camera.position.set(0.030 * Math.sin(a), 0.008 * (1 - Math.cos(a)), 0);
  camera.lookAt(controls.target);
}
function orbit(yaw, pitch) {
  const a = (yaw * Math.PI) / 180, b = (pitch * Math.PI) / 180;
  camera.position.set(Math.sin(a) * Math.cos(b) * PIVOT, Math.sin(b) * PIVOT,
    -PIVOT + Math.cos(a) * Math.cos(b) * PIVOT);
  camera.lookAt(controls.target);
}

let live = true, free = false, last = 0, time = 0;
let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
const play = document.getElementById("play");
const name = () => { play.textContent = playing ? "Pause" : "Play"; };
name();
play.onclick = () => { playing = !playing; name(); };
document.getElementById("front").onclick = () => { free = false; };
document.getElementById("side").onclick = () => { free = true; orbit(14, 3); };
controls.addEventListener("start", () => { free = true; });
function fit() {
  const h = Math.min(innerHeight, (innerWidth * 16) / 9);
  resize((h * 9) / 16, h, Math.min(devicePixelRatio, 2), 1);
}
addEventListener("resize", () => live && fit());
fit();
label.textContent = `${count.toLocaleString("en-IN")} dots`;
requestAnimationFrame(function tick(now) {
  if (!live) return;
  if (playing) time = (time + Math.min(0.1, (now - last) / 1000)) % LOOP;
  last = now;
  if (!free) drift(time);
  render(time);
  requestAnimationFrame(tick);
});

// Used by export.js: exact frames at 2x supersampling, independent of the clock
window.cloud = {
  count,
  frame(t, view) {
    if (live) { live = false; controls.enabled = false; resize(1080, 1920, 1, 2); }
    if (view) orbit(...view); else drift(t);
    render(t);
    return renderer.domElement.toDataURL("image/png");
  },
  // Red where no dot at all covers the frame
  gaps(t) {
    drift(t);
    mats.forEach((m) => { m.uniforms.t.value = t; });
    renderer.setRenderTarget(full);
    renderer.setClearColor(0xff00ff, 1);
    renderer.render(scene, camera);
    const px = new Uint8Array(full.width * full.height * 4);
    renderer.readRenderTargetPixels(full, 0, 0, full.width, full.height, px);
    let n = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i] === 255 && px[i + 1] === 0 && px[i + 2] === 255) n++;
    return n;
  },
};
