import * as THREE from 'three';
import { use, TAU } from './cycle.js';
import { pointAt, S_MAX, samples } from './path.js';
import { rng } from './util.js';

export const SEA_Y = -3.6;
export const REFLECT = 2;                             // layer drawn in the reflection
// seaward edge of the tetrapods, shared by the tetrapods, foam and spray
export const armourWidth = (s) => 8.5 + 2.5 * Math.sin(s * 0.021) + 1.2 * Math.sin(s * 0.13);

export function makeWater() {
  const target = new THREE.WebGLRenderTarget(540, 960, { type: THREE.HalfFloatType, samples: 0 });
  const cam = new THREE.PerspectiveCamera(), mat4 = new THREE.Matrix4(), plane = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -SEA_Y)];
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...use('uU', 'uWave', 'uNoise', 'uWater', 'uSun', 'uMoon', 'uSunC', 'uSunI', 'uMoonI', 'uFog', 'uAmb', 'uHor'), uRefl: { value: target.texture }, uMat: { value: mat4 } },
    vertexShader: 'uniform mat4 uMat; varying vec3 vW; varying vec4 vR; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vR = uMat * w; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      varying vec3 vW; varying vec4 vR; uniform float uU, uSunI, uMoonI; uniform sampler2D uWave, uRefl, uNoise; uniform vec3 uWater, uSun, uMoon, uSunC, uFog, uAmb, uHor;
      vec2 slope(vec2 uv){ return texture2D(uWave, uv).xy * 2. - 1.; }
      // glitter path under a light. Sampled in view angle and log distance, so sparkles stay pixel-sized everywhere.
      float glitter(vec3 L, float az, float dist, float el){
        float d = az - atan(L.x, -L.z), w = .022 + .10 * el + .05 * max(L.y, 0.);
        float path = exp(-d * d / (w * w)) * smoothstep(-.02, .03, L.y) * smoothstep(.55, .0, L.y);
        if (path < .002 || L.z > 0.) return 0.;
        float l = log(dist);
        float a = texture2D(uNoise, vec2(az * 6.0, l * 4.0 + uU)).b, b = texture2D(uNoise, vec2(az * 7.4 + uU, l * 5.0 - uU)).a;
        return path * (smoothstep(.64, .84, a * .55 + b * .55) + .04);
      }
      void main(){
        vec3 v = vec3(0., 60., 0.) - vW; float dist = length(v); v /= dist;
        vec2 p = vW.xz;
        // three wave trains; each scrolls a whole number of tiles per loop
        vec2 s = slope(vec2(p.x * .8 + p.y * .6, p.y * .8 - p.x * .6) / 23. + vec2(uU, uU)) * .5
               + slope(vec2(p.x * .6 - p.y * .8, p.y * .6 + p.x * .8) / 9.7 + vec2(-uU * 2., uU)) * .32
               + slope(p / 71. + vec2(uU, -uU)) * .55;
        s *= .34;
        float ce = clamp(v.y, 0., 1.);
        float F = .03 + .62 * pow(1. - clamp(ce - s.y * .55, 0., 1.), 4.);
        vec2 uv = vR.xy / vR.w;
        vec2 o = vec2(s.x * .075, abs(s.y) * .10);
        float spread = .010 + .018 * smoothstep(150., 1500., dist);
        vec3 r = vec3(0.); float tw = 0.;
        for (int i = 0; i < 15; i++) { float k = float(i) * .43 - 1.5, w = exp(-k * k * .12);
          vec2 q = uv + o + vec2(s.x * .035 * k, -k * spread * .55); r += min(texture2D(uRefl, clamp(q, .002, .998)).rgb, vec3(3.)) * w; tw += w; }
        r /= tw;
        vec3 deep = uWater * (1. + s.y * 1.6 + s.x * .8);
        vec3 c = mix(deep, r * vec3(.80, .90, 1.), clamp(F, 0., .62));
        float az = atan(vW.x, -vW.z);
        c += uSunC * uSunI * .85 * glitter(uSun, az, dist, ce) + vec3(.6, .72, 1.) * uMoonI * .55 * glitter(uMoon, az, dist, ce);
        c = mix(c, uFog, (1. - exp(-dist * dist * 1.2e-8)) * .75);
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(60000, 60000).rotateX(-Math.PI / 2).translate(0, SEA_Y, 0), mat);
  function reflect(renderer, scene, camera) {         // mirror the locked camera in the sea surface
    cam.position.set(camera.position.x, 2 * SEA_Y - camera.position.y, camera.position.z);
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    f.y *= -1; up.y *= -1; cam.up.copy(up); cam.lookAt(cam.position.clone().add(f)); cam.updateMatrixWorld();
    cam.projectionMatrix.copy(camera.projectionMatrix); cam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    cam.layers.set(REFLECT);
    mat4.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse);
    renderer.clippingPlanes = plane; renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, cam); renderer.clippingPlanes = [];
  }
  return { mesh, reflect };
}

// White water along the outer edge of the tetrapods
export function makeFoam() {
  const P = [], A = [], I = [], S = samples(-20, S_MAX - 4);
  S.forEach((s, i) => {
    const w = armourWidth(s);
    [w - 2.2, w + 5.5].forEach((d, k) => { const p = pointAt(s, -d, SEA_Y + 0.12); P.push(p.x, p.y, p.z); A.push(s, k ? 5.5 : -2.2); });
    if (i) { const a = 2 * i - 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aS', new THREE.Float32BufferAttribute(A, 2)); g.setIndex(I);
  return new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: use('uU', 'uNoise', 'uAmb'),
    vertexShader: 'attribute vec2 aS; varying vec2 vS; void main(){ vS = aS; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 vS; uniform float uU; uniform sampler2D uNoise; uniform vec3 uAmb;
      void main(){ float T = 6.28318;
        float swell = .55 * sin(T * 4. * uU + vS.x * .31) + .35 * sin(T * 6. * uU - vS.x * .83 + 1.);
        float o = vS.y - .3 - swell;
        float n = texture2D(uNoise, vec2(vS.x / 13., vS.y / 13. + uU)).g * .6 + texture2D(uNoise, vec2(vS.x / 4.3 + uU, vS.y / 4.3)).b * .5;
        float edge = exp(-o * o / .55) * smoothstep(.30, .62, n);
        float lace = smoothstep(.62, .78, n) * exp(-max(o, 0.) * .65) * step(0., o + .8);
        gl_FragColor = vec4(uAmb * mix(vec3(1.05), vec3(1.05, 1.2, 1.05), .5), clamp(edge * .85 + lace * .45, 0., .85)); }`,
  }));
}

const SOFT = 'float r = length(q); if (r > 1.) discard; float a = pow(1. - r, 1.6);';
export function makeSpray() {                          // small bursts where waves meet the tetrapods
  const R = rng(301), P = [], A = [], B = [];
  for (let s = 6; s < 620; s += 5 + R() * 9) {
    const k = 2 + Math.floor(R() * 3), ph = R(), w = armourWidth(s) + 0.2, n = 12;
    for (let i = 0; i < n; i++) {
      const p = pointAt(s + (R() - 0.5) * 1.8, -w + (R() - 0.5) * 0.9, SEA_Y + 0.1);
      P.push(p.x, p.y, p.z); A.push(k, (ph + R() * 0.02) % 1, 1.0 + R() * 2.2, 0.32 + R() * 0.45);
      B.push((R() - 0.5) * 1.6, (R() - 0.5) * 1.6);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aA', new THREE.Float32BufferAttribute(A, 4)); g.setAttribute('aB', new THREE.Float32BufferAttribute(B, 2));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: use('uU', 'uAmb', 'uPx'),
    vertexShader: `attribute vec4 aA; attribute vec2 aB; uniform float uU, uPx; varying float vA;
      void main(){ float c = fract(uU * aA.x + aA.y) / .30, a = clamp(c, 0., 1.);
        vec3 p = position + vec3(aB.x * a, aA.z * 4. * a * (1. - a * .92), aB.y * a);
        vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v;
        gl_PointSize = (aA.w + a * .9) * uPx * .94 / -v.z; vA = c < 1. ? sin(3.14159 * a) : 0.; if (vA < .004) gl_Position = vec4(2., 2., 2., 1.); }`,
    fragmentShader: `uniform vec3 uAmb; varying float vA; void main(){ vec2 q = gl_PointCoord * 2. - 1.; ${SOFT} gl_FragColor = vec4(uAmb * 1.45, a * vA * .62); }`,
  }));
  m.frustumCulled = false; return m;
}
export function makeMist() {                           // low, thin banks that drift, fading in and out
  const R = rng(302), P = [], A = [], D = [];
  for (let i = 0; i < 260; i++) {
    const s = 20 + 1900 * Math.pow(R(), 1.5), size = 10 + s * 0.022 + R() * 8, d = armourWidth(s) + size * 0.75 + 26 + R() * (60 + s * 0.16);
    const p = pointAt(s, -d, SEA_Y + 1.2 + R() * 1.6); P.push(p.x, p.y, p.z); A.push(R(), size, 0.45 + R() * 0.55, 0); D.push(16 + R() * 14, (R() - 0.5) * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aA', new THREE.Float32BufferAttribute(A, 4)); g.setAttribute('aB', new THREE.Float32BufferAttribute(D, 2));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, uniforms: use('uU', 'uAmb', 'uPx', 'uHor'),
    vertexShader: `attribute vec4 aA; attribute vec2 aB; uniform float uU, uPx; varying float vA;
      void main(){ float c = fract(uU + aA.x); vec3 p = position + vec3(aB.x, 0., aB.y) * (c - .5);
        vec4 v = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; gl_PointSize = min(aA.y * uPx * .94 / -v.z, 700.);
        vA = pow(sin(3.14159 * c), 2.) * aA.z; }`,
    fragmentShader: `uniform vec3 uAmb, uHor; varying float vA; void main(){ vec2 q = (gl_PointCoord * 2. - 1.) * vec2(1., 4.2); ${SOFT} gl_FragColor = vec4(uAmb * .75 + uHor * .35, a * vA * .15); }`,
  }));
  m.frustumCulled = false; m.renderOrder = 5; return m;
}
export { TAU };
