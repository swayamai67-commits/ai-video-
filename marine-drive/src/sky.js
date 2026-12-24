import * as THREE from 'three';
import { use } from './cycle.js';

export const SKY_GLSL = `
uniform float uU, uSunI, uMoonI, uStars, uCover; uniform vec3 uSun, uMoon, uSunC, uZen, uMid, uHor, uHorS, uCLit, uCSh, uWater; uniform sampler2D uNoise;
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 sky(vec3 d, float disc){
  float h = max(d.y, 0.) / .38;
  float side = pow(max(dot(normalize(d.xz + 1e-5), normalize(uSun.xz + 1e-5)), 0.), 9.);
  vec3 hor = mix(uHor, uHorS, side);
  vec3 c = mix(hor, uMid, smoothstep(0., .42, h));
  c = mix(c, uZen, smoothstep(.22, 1.15, h));
  float sd = max(dot(d, uSun), 0.), up = smoothstep(-.05, .03, uSun.y);
  c += uSunC * up * (pow(sd, 24.) * .16 + pow(sd, 260.) * .55);
  float md = max(dot(d, uMoon), 0.), mv = smoothstep(.0, .6, uMoonI);
  c += vec3(.30, .38, .55) * mv * (pow(md, 90.) * .05 + pow(md, 900.) * .22);
  // stars, fixed in place, gentle twinkle
  if (uStars > .01 && d.z < -.2) {
    vec2 q = d.xy / -d.z * 62., id = floor(q), f = fract(q);
    float r = h21(id), k = floor(3. + 6. * h21(id + 7.));
    vec2 o = vec2(h21(id + 3.), h21(id + 11.)) * .7 + .15;
    float s = smoothstep(.055, .0, length(f - o)) * step(.62, r);
    c += vec3(.85, .9, 1.) * s * uStars * (.25 + 1.5 * pow(r - .62, 1.5) * 4.) * (.75 + .25 * sin(6.28318 * (k * uU + r * 9.))) * smoothstep(.04, .22, d.y);
  }
  float occ = 0.;
  // clouds: tiling noise that scrolls exactly one tile per loop
  if (d.y > .004) {
    vec2 p = vec2(d.x, d.z * .8) / (d.y + .13);
    vec2 a = p * .19 + vec2(uU, 0.), b = p * .43 + vec2(uU + .37, .21), e = p * 1.31 + vec2(uU * 2., .5);
    vec2 toSun = normalize(uSun.xz + 1e-4) * .022;
    #define CN(k) (texture2D(uNoise, a + (k)).r * .56 + texture2D(uNoise, b + (k) * 2.2).g * .30 + texture2D(uNoise, e + (k) * 5.).r * .14)
    float n = CN(0.), n2 = CN(toSun);
    float m = smoothstep(uCover, uCover + .17, n) * smoothstep(.01, .10, d.y);
    float lit = clamp(.45 + (n - n2) * 5.5 + .35 * side, 0., 1.);
    vec3 cc = mix(uCSh, uCLit, lit) + uSunC * uSunI * .06 * pow(sd, 20.);
    cc = mix(hor, cc, smoothstep(.0, .16, d.y));
    c = mix(c, cc, m * .82); occ = m;
  }
  if (disc > .5) {
    c += uSunC * vec3(7., 7., 6.) * up * smoothstep(.99982, .99990, sd) * (1. - occ * .75);
    float mm = smoothstep(.99986, .99990, md);
    if (mm > 0.) { vec2 q = (d.xy - uMoon.xy) * 28.; float cr = texture2D(uNoise, q * .22 + .3).r; c = mix(c, vec3(.62, .64, .68) * (.40 + 1.0 * cr), mm * mv * (1. - occ * .7)); }
  }
  return c;
}`;
const KEYS = ['uU', 'uSunI', 'uMoonI', 'uStars', 'uCover', 'uSun', 'uMoon', 'uSunC', 'uZen', 'uMid', 'uHor', 'uHorS', 'uCLit', 'uCSh', 'uWater', 'uNoise'];
export const skyUniforms = () => use(...KEYS);

export function skyMesh(radius, env) {
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: skyUniforms(),
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 vD; ${SKY_GLSL}
      void main(){ vec3 d = normalize(vD); vec3 c = sky(vec3(d.x, max(d.y, 0.), d.z), ${env ? '0.' : '1.'});
        ${env ? 'c = mix(c, uWater * 1.2 + uHor * .10, smoothstep(.01, -.05, d.y));' : ''}
        gl_FragColor = vec4(c, 1.); }`,
  }));
}
