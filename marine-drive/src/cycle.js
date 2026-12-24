// The day-night cycle. Everything is a function of u = t / 16 s, 0..1, and is periodic in u.
import * as THREE from 'three';

export const DURATION = 16;
export const TAU = Math.PI * 2;

// periodic monotone cubic through [u, value] keys. `turn` = amount gained per loop (azimuth wraps by 360)
function periodic(keys, turn = 0) {
  const n = keys.length, x = [], y = [];
  for (let k = -2; k < n + 3; k++) { const j = ((k % n) + n) % n, w = Math.floor(k / n); x.push(keys[j][0] + w); y.push(keys[j][1] + w * turn); }
  const d = x.slice(1).map((v, i) => (y[i + 1] - y[i]) / (v - x[i]));
  const m = x.map((_, i) => {
    if (i === 0 || i === x.length - 1) return 0;
    const a = d[i - 1], b = d[i]; if (a * b <= 0) return 0;
    const h0 = x[i] - x[i - 1], h1 = x[i + 1] - x[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
    return (w1 + w2) / (w1 / a + w2 / b);
  });
  return (u) => {
    let i = 1; while (i < x.length - 2 && u > x[i + 1]) i++;
    const h = x[i + 1] - x[i], t = (u - x[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}
const num = (o, turn) => periodic(o, turn);
const col = (o) => { const c = [0, 1, 2].map((k) => periodic(o.map(([u, v]) => [u, v[k]]))); return (u) => c.map((f) => Math.max(0, f(u))); };
// one table, one column per moment
const AT = [0, 0.045, 0.09, 0.15, 0.40, 0.445, 0.49, 0.55, 0.64, 0.84, 0.93];
const row = (...v) => { const k = AT.map((u, i) => [u, v[i]]); return Array.isArray(v[0]) ? col(k) : num(k); };
//            sunset            sun gone          dusk              night                             first light       sunrise           morning           day                                 golden hour
const LOOK = {
  zen:   row([.085,.055,.240], [.050,.040,.175], [.022,.026,.095], [.005,.010,.034], [.005,.010,.034], [.028,.038,.130], [.110,.130,.340], [.130,.280,.620], [.070,.240,.660], [.070,.240,.660], [.150,.190,.440]),
  mid:   row([.400,.120,.290], [.290,.100,.280], [.085,.055,.180], [.011,.019,.054], [.011,.019,.054], [.210,.110,.250], [.440,.220,.330], [.400,.540,.740], [.240,.490,.830], [.240,.490,.830], [.600,.420,.420]),
  hor:   row([.700,.190,.170], [.520,.150,.180], [.180,.080,.160], [.020,.030,.072], [.020,.030,.072], [.480,.200,.210], [.780,.330,.250], [.760,.770,.780], [.580,.740,.900], [.580,.740,.900], [.930,.620,.400]),
  horS:  row([1.60,.430,.085], [1.25,.350,.090], [.420,.150,.120], [.020,.030,.072], [.020,.030,.072], [.950,.360,.170], [1.60,.560,.170], [1.00,.880,.720], [.700,.810,.920], [.700,.810,.920], [1.50,.880,.420]),
  cLit:  row([1.15,.330,.140], [1.10,.330,.200], [.240,.110,.170], [.040,.052,.095], [.040,.052,.095], [.800,.330,.270], [1.30,.520,.260], [1.35,1.22,1.10], [1.30,1.32,1.35], [1.30,1.32,1.35], [1.70,1.10,.640]),
  cSh:   row([.230,.085,.230], [.150,.070,.190], [.050,.040,.100], [.010,.015,.034], [.010,.015,.034], [.110,.070,.150], [.300,.170,.290], [.560,.580,.660], [.600,.680,.800], [.600,.680,.800], [.500,.380,.440]),
  water: row([.016,.030,.085], [.010,.020,.065], [.006,.015,.046], [.002,.007,.022], [.002,.007,.022], [.009,.020,.055], [.022,.055,.110], [.012,.095,.190], [.006,.115,.260], [.006,.115,.260], [.014,.070,.150]),
  sunC:  row([1.0,.470,.150], [1.0,.360,.100], [1.0,.360,.100], [1.0,.360,.100], [1.0,.400,.150], [1.0,.420,.160], [1.0,.560,.240], [1.0,.820,.620], [1.0,.950,.870], [1.0,.950,.870], [1.0,.680,.340]),
  lift:  row([.012,.014,.060], [.010,.014,.060], [.006,.012,.048], [.003,.009,.034], [.003,.009,.034], [.008,.012,.046], [.012,.014,.046], [.006,.010,.022], [.003,.007,.015], [.003,.007,.015], [.010,.012,.036]),
};
const V = {
  sunI:  row(7.5, .6, 0, 0, 0, 0, 5.5, 5.2, 4.3, 4.3, 6.0),
  moonI: row(0, 0, 0, .75, .75, 0, 0, 0, 0, 0, 0),
  env:   row(1.15, 1.3, 1.6, 2.1, 2.1, 1.5, 1.1, .95, .9, .9, 1.05),
  exp:   row(.92, 1.02, 1.2, 1.45, 1.45, 1.15, .86, .80, .78, .78, .84),
  head:  row(.42, .85, 1, 1, 1, .95, .55, .16, .12, .12, .2),
  stars: row(0, .04, .4, 1, 1, .22, 0, 0, 0, 0, 0),
  cover: row(.52, .52, .53, .55, .55, .53, .52, .49, .50, .50, .48),
  sat:   row(1.14, 1.12, 1.05, 1.0, 1.0, 1.08, 1.12, 1.06, 1.06, 1.06, 1.12),
  punch: row(1.0, .95, .85, .75, .75, .85, .9, .7, .65, .65, .9),
};
// azimuth: 0 = straight ahead, negative = left over the sea, positive = right behind the buildings
const sunAz = num([[0, -15], [0.05, -13], [0.15, -8], [0.40, 8], [0.47, 12.2], [0.50, 13.3], [0.55, 26], [0.61, 75], [0.68, 140], [0.75, 205], [0.82, 262], [0.90, 318], [0.95, 337]], 360);
const sunEl = num([[0, 4.6], [0.05, -1.2], [0.15, -13], [0.28, -20], [0.40, -12], [0.47, -1], [0.50, 5.2], [0.55, 17], [0.61, 36], [0.72, 60], [0.82, 45], [0.90, 23], [0.95, 12]]);
const moonAz = num([[0.05, 6], [0.15, -0.5], [0.28, -5], [0.42, -10.5], [0.5, -13], [0.8, -2]]);
const moonEl = num([[0.05, 4], [0.15, 11.5], [0.28, 16], [0.42, 11], [0.5, 6], [0.8, 0]]);
const dir = (az, el) => { const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el); return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); };

export function stateAt(u) {
  const s = {};
  for (const k in LOOK) s[k] = LOOK[k](u);
  for (const k in V) s[k] = Math.max(0, V[k](u));
  const el = sunEl(u), az = sunAz(u);
  s.sunEl = el; s.sunDir = dir(az, el);
  s.moonDir = dir(moonAz(u), moonEl(u));
  s.sunI *= THREE.MathUtils.smoothstep(el, -1.0, 2.5);
  s.day = s.sunI > 0;
  // key light. Kept 6 degrees or more above the horizon so that long shadows stay finite.
  const low = (e, m) => m + Math.log(1 + Math.exp((e - m) * 1.2)) / 1.2;
  s.keyDir = s.day ? dir(az, low(el, 6)) : dir(moonAz(u) - 25, 32);
  s.keyI = s.day ? s.sunI : s.moonI;
  s.keyC = s.day ? s.sunC : [0.52, 0.66, 1.0];
  return s;
}

// Lamps come on one after another, nearest first, and go off the same way in the morning.
export const lampOrder = (s) => Math.sqrt(Math.min(1, Math.max(0, s) / 2900));
export const LAMP_GLSL = `
float lampOn(float o){ float a = .045 + o * .12, b = .475 + o * .08;
  return smoothstep(a, a + .006, uU) * (1. - smoothstep(b, b + .006, uU)); }`;

// Uniforms shared by every shader in the scene
export const U = {
  uU: { value: 0 }, uPool: { value: null }, uHead: { value: 0 }, uAmb: { value: new THREE.Color() },
  uSun: { value: new THREE.Vector3() }, uMoon: { value: new THREE.Vector3() }, uSunC: { value: new THREE.Color() },
  uSunI: { value: 0 }, uMoonI: { value: 0 }, uStars: { value: 0 }, uCover: { value: 0.5 },
  uZen: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uHorS: { value: new THREE.Color() },
  uCLit: { value: new THREE.Color() }, uCSh: { value: new THREE.Color() }, uWater: { value: new THREE.Color() }, uFog: { value: new THREE.Color() },
  uNoise: { value: null }, uWave: { value: null }, uPx: { value: 1920 },
};
export const use = (...k) => Object.fromEntries(k.map((n) => [n, U[n]]));

export function applyState(s, u) {
  U.uU.value = u; U.uHead.value = s.head;
  U.uSun.value.copy(s.sunDir); U.uMoon.value.copy(s.moonDir); U.uSunC.value.setRGB(...s.sunC);
  U.uSunI.value = s.sunI; U.uMoonI.value = s.moonI; U.uStars.value = s.stars; U.uCover.value = s.cover;
  for (const [n, k] of [['uZen', 'zen'], ['uMid', 'mid'], ['uHor', 'hor'], ['uHorS', 'horS'], ['uCLit', 'cLit'], ['uCSh', 'cSh'], ['uWater', 'water']]) U[n].value.setRGB(...s[k]);
  U.uFog.value.setRGB(...s.hor.map((v, i) => v * 0.8 + s.horS[i] * 0.12));
  // flat light level for foam, spray, mist and unlit lamp lenses
  const k = s.keyI * 0.10;
  U.uAmb.value.setRGB(...[0, 1, 2].map((i) => (s.mid[i] * 0.55 + s.zen[i] * 0.45) * s.env * 0.75 + s.keyC[i] * k));
}

// Adds street-lamp light (and lit windows) to a standard material.
export function patch(mat, windows = false, k = 1) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, use('uU', 'uPool'));
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWp;${windows ? '\nattribute vec4 aWin; varying vec4 vWin;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 q = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          q = instanceMatrix * q;
        #endif
        vWp = (modelMatrix * q).xyz; ${windows ? 'vWin = aWin;' : ''} }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWp; uniform float uU; uniform sampler2D uPool; ${windows ? 'varying vec4 vWin;' : ''}
        ${LAMP_GLSL}
        vec3 streetLight(vec3 w){
          vec2 q = vec2((w.x + 60.) / 180., (-w.z - 60.) / 1340.);
          if (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) return vec3(0.);
          vec3 p = texture2D(uPool, q).rgb;
          float fade = 1. - smoothstep(4., 11., w.y);
          return (vec3(1., .60, .24) * p.r * 2.3 + vec3(1., .72, .40) * p.g * 1.7) * lampOn(p.b) * fade * (1. - smoothstep(.85, 1., q.y));
        }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * streetLight(vWp) * ${k.toFixed(2)};
        ${windows ? `{ float p = fract(uU - vWin.x);
          float lit = smoothstep(0., .006, p) * (1. - smoothstep(vWin.y - .006, vWin.y, p)) * step(.001, vWin.y);
          vec3 warm = vWin.z < .5 ? mix(vec3(1., .36, .085), vec3(1., .50, .17), vWin.z * 2.) : mix(vec3(1., .50, .17), vec3(1., .66, .34), vWin.z * 2. - 1.);
          totalEmissiveRadiance += warm * vWin.w * lit; }` : ''}`);
  };
  mat.customProgramCacheKey = () => (windows ? 'street+windows' : 'street' + k);
  return mat;
}
