// HDR render -> bloom from lamp and headlight lenses only -> exposure, tone curve and colour grade
import * as THREE from 'three';
export const GLOW = 3;                                 // layer holding the lenses that may bloom

export function makePost(renderer) {
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false;
  const qs = new THREE.Scene(); qs.add(quad); const qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const vs = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const pass = (fs, u) => new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: 'varying vec2 vUv;' + fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false });
  const rt = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
  const blur = pass(`uniform sampler2D t; uniform vec2 d; void main(){ vec4 c = texture2D(t, vUv) * .1964825;
    c += (texture2D(t, vUv + d * 1.4117647) + texture2D(t, vUv - d * 1.4117647)) * .2969069; c += (texture2D(t, vUv + d * 3.2941176) + texture2D(t, vUv - d * 3.2941176)) * .0944703; gl_FragColor = c; }`,
  { t: { value: null }, d: { value: new THREE.Vector2() } });
  const out = pass(`uniform sampler2D t, b0, b1, b2, b3; uniform float exposure, sat, punch; uniform vec3 lift;
    vec3 aces(vec3 x){ return clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.); }
    float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
    void main(){
      vec3 c = texture2D(t, vUv).rgb;
      vec3 b = texture2D(b0, vUv).rgb * .55 + texture2D(b1, vUv).rgb * .5 + texture2D(b2, vUv).rgb * .45 + texture2D(b3, vUv).rgb * .35;
      c += b * vec3(1., .80, .50);
      c = aces(c * exposure * .92);
      float l = dot(c, vec3(.2126, .7152, .0722));
      c = mix(vec3(l), c, sat);
      c = max(c, 0.) + lift * pow(1. - l, 6.);                       // deep blue shadows
      c *= mix(vec3(1.), vec3(1.05, 1., .93), smoothstep(.25, .9, l) * punch);   // golden highlights
      vec3 s = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c));
      s = clamp(s, 0., 1.); s = mix(s, s * s * (3. - 2. * s), .30 * punch);   // contrast
      gl_FragColor = vec4(s + (ign(gl_FragCoord.xy) - .5) / 255., 1.); }`,
  { t: { value: null }, b0: { value: null }, b1: { value: null }, b2: { value: null }, b3: { value: null }, exposure: { value: 1 }, sat: { value: 1 }, punch: { value: 1 }, lift: { value: new THREE.Vector3() } });
  let main, glow, mips = [], size = '';
  const depth = { value: null }, black = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); black.needsUpdate = true;
  function resize(w, h) {
    if (size === w + 'x' + h) return; size = w + 'x' + h;
    [main, glow, ...mips.flat()].forEach((r) => r && r.dispose());
    main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    glow = rt(w >> 1, h >> 1); mips = [1, 2, 3, 4].map((k) => { const s = 2 ** k * (h / 1920); return [rt(Math.round(1080 / 2 ** k * h / 1920) || 1, Math.round(h / 2 ** k)), rt(Math.round(1080 / 2 ** k * h / 1920) || 1, Math.round(h / 2 ** k)), s]; });
  }
  const draw = (m, target) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(qs, qc); };
  function render(scene, camera, s, w, h) {
    resize(w, h);
    depth.value = black; camera.layers.set(0); camera.layers.enable(GLOW);
    renderer.setRenderTarget(main); renderer.setClearColor(0, 1); renderer.clear(); renderer.render(scene, camera);
    // lenses again, on black, hidden where the finished picture has something in front of them
    depth.value = main.depthTexture; camera.layers.set(GLOW);
    renderer.setRenderTarget(glow); renderer.clear(); const auto = renderer.shadowMap.needsUpdate; renderer.shadowMap.needsUpdate = false; renderer.render(scene, camera); renderer.shadowMap.needsUpdate = auto;
    depth.value = black;
    let src = glow.texture;
    for (const [a, b] of mips) {
      for (let i = 0; i < 2; i++) {
        blur.uniforms.t.value = src; blur.uniforms.d.value.set((i + 1) / a.width, 0); draw(blur, a);
        blur.uniforms.t.value = a.texture; blur.uniforms.d.value.set(0, (i + 1) / a.height); draw(blur, b); src = b.texture;
      }
    }
    const o = out.uniforms; o.t.value = main.texture; mips.forEach((m, i) => { o['b' + i].value = m[1].texture; });
    o.exposure.value = s.exp; o.sat.value = s.sat; o.punch.value = s.punch; o.lift.value.set(...s.lift);
    draw(out, null);
  }
  return { render, depth };
}
