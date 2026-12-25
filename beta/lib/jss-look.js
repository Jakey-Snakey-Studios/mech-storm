/* JSS Look: the shared look engine for every Jakey Snakey Studios 3D game (three.js r170).
   Master copy: jakey-snakey-studios.github.io/studio/jss-look.js. Each game ships a copy in lib/. Edit the master, then copy it out.

   The studio spec lives here (contact shadows, surface wear, glow, sharpening, grain, quality tiers).
   A game only passes its mood: tone curve, exposure, glow and grade.

     import { createLook } from '../lib/jss-look.js';
     const LOOK = createLook({ R, S, cam, lite, mood: { tone: THREE.NeutralToneMapping, scale: 3 } });
     LOOK.comp.render(dt);

   A game that already has its colours right passes display: true. Every material then keeps its own tone curve, sky and glow
   exactly as before, and only the shadows, wear, sharpening and grain are added. Such a game draws with
     LOOK.render(scene, () => { draw the hand-held gun here }) and calls LOOK.fit() when the window changes size.
   Jointed (skinned) models are left clean so people and animals don't get scuffed. Give a jointed machine wear with
   material.defines.JSS_WEAR = '1.0' (its patch size: '0.1' for a small part right by the camera), or keep any other material clean with material.defines.JSS_RAW = ''.
   Soil, snow, timber and stone take material.defines.JSS_SOFT = '': uneven tone and shine, but no dust or chips down to metal.
   Very matte surfaces that aren't metal (cloth, paper, rubber, soil) lose their chips by themselves.
   Call createLook before the first render, so every material compiles with the wear.
   URL switches for checking: ?look=0 plain picture, ?look=ao contact shadows only, ?look=nowear, ?look=noao. */
import * as THREE from 'three';
import { EffectComposer } from './jsm/postprocessing/EffectComposer.js';
import { RenderPass } from './jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from './jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from './jsm/postprocessing/OutputPass.js';
import { Pass, FullScreenQuad } from './jsm/postprocessing/Pass.js';

export const LOOK_VERSION = '0.7.2';
export const SPEC = {
  tone: THREE.AgXToneMapping, exposure: 1,
  bloom: [0.35, 0.5, 1.0],                       /* strength, radius, threshold: only real highlights glow */
  scale: 1,                                      /* size of the world: 1 for a person's view, about 3 for giant machines */
  ao: { radius: 0.9, power: 1.5, strength: 0.85, far: 140 },   /* metres, multiplied by scale */
  wear: { rough: 0.3, dirt: 0.3, size: 1.1, scuff: 0.3, dent: 0.0022 },   /* shine variation, grime, patch size in metres (times scale), close-up scuffs, dent depth in metres (times scale). photos: true = surfaces with a colour photo keep their own chips and take only uneven tone and shine */
  sharpen: 0.22, grain: 0.022, vignette: 0.16, contrast: 1.05, saturation: 1.0
};
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/* ---------- surface wear: added to every opaque standard material, in the object's own space so it never swims ---------- */
/* three.js resets a material's defines when it is cloned or copied, which silently lost the JSS_ marks: carry them over */
for (const K of [THREE.MeshStandardMaterial, THREE.MeshPhysicalMaterial]) { const P = K.prototype, copy = P.copy;
  P.copy = function (src) { copy.call(this, src); for (const k in src.defines) if (k.startsWith('JSS_')) this.defines[k] = src.defines[k]; return this } }
let worn = false;
function installWear(w, scale) {
  if (worn) return; worn = true;
  const f = v => Number(v).toFixed(4);
  const vert = `
#if defined(USE_SKINNING) && !defined(JSS_WEAR)
  vJss = vec3(0.0);
#else
  mat3 jssM = mat3(modelMatrix);
  #ifdef USE_SKINNING
    jssM = jssM * mat3(bindMatrixInverse) * mat3(boneMatX) * mat3(bindMatrix);
  #endif
  #ifdef USE_INSTANCING
    jssM = jssM * mat3(instanceMatrix);
  #endif
  vJss = position * vec3(length(jssM[0]), length(jssM[1]), length(jssM[2]));
#endif
`;
  const pars = `
varying vec3 vJss;
float jssH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float jssN(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(jssH(i), jssH(i + vec3(1,0,0)), f.x), mix(jssH(i + vec3(0,1,0)), jssH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(jssH(i + vec3(0,0,1)), jssH(i + vec3(1,0,1)), f.x), mix(jssH(i + vec3(0,1,1)), jssH(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;
  const frag = `
float jssD = 0.0, jssDust = 0.0;
${w.photos ? `#if defined(USE_MAP) && !defined(JSS_WEAR) && !defined(JSS_SOFT)
  #define JSS_SOFT
#endif` : ''}
#if defined(OPAQUE) && !defined(JSS_RAW) && (!defined(USE_SKINNING) || defined(JSS_WEAR))
#ifndef JSS_WEAR
  #define JSS_WEAR 1.0
#endif
{ vec3 jp = mat3(0.8, 0.36, -0.48, 0.0, 0.8, 0.6, 0.6, -0.48, 0.64) * vJss / (${f(w.size * scale)} * JSS_WEAR);   /* turned, so patches never line up with the edges of a box */
  float px = length(fwidth(jp));
  float big = px < 1.4 ? jssN(jp) : 0.5, fine = px < 0.3 ? mix(jssN(jp * 5.3 + 7.0), 0.5, smoothstep(0.08, 0.3, px)) : 0.5;   /* noise that has faded out is not worked out */
  float patchy = mix(big * 0.65 + fine * 0.35, 0.5, smoothstep(0.4, 1.4, px));
  float matte = smoothstep(0.74, 0.86, roughnessFactor) * (1.0 - step(0.3, metalness));
  roughnessFactor = clamp(roughnessFactor + (patchy - 0.32) * 2.0 * ${f(w.rough)}, 0.06, 1.0);
  jssDust = ${f(w.dirt)} * smoothstep(0.35, 0.8, patchy) * (1.0 - matte * 0.65);   /* dust: lifts dark paint, dulls pale paint */
#ifdef JSS_SOFT
  diffuseColor.rgb *= 1.0 - jssDust * 0.55; jssDust = 0.0;
#else
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.15, 0.13, 0.11) + diffuseColor.rgb * 0.45, jssDust);
#endif
  float near1 = (1.0 - smoothstep(0.008, 0.024, px)) * (1.0 - matte);   /* the close-up layer: gone before a scuff gets finer than a pixel */
#ifndef JSS_SOFT
  if (near1 > 0.0) {
    float a = jssN(jp * 31.0 + 3.0), b = jssN(jp * vec3(19.0, 27.0, 23.0) + (fine - 0.5) * 6.0 + 11.0), scuff = smoothstep(0.66, 0.92, a * 0.5 + b * 0.5 + (fine - 0.5) * 0.4);
    roughnessFactor = clamp(roughnessFactor + (a - 0.3) * 0.25 * near1 + scuff * ${f(w.scuff)} * near1, 0.06, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, max(diffuseColor.rgb * 1.4, vec3(0.21, 0.2, 0.19)), scuff * ${f(w.scuff * 2)} * near1);   /* chips down to bare metal */
    jssDust *= 0.55 + 0.9 * a * near1;
    jssD = (a * 0.6 + fine * 1.6) * near1; }
#endif
}
#endif
`;
  const dent = `
#if defined(OPAQUE) && !defined(JSS_RAW) && !defined(JSS_SOFT) && (!defined(USE_SKINNING) || defined(JSS_WEAR))
{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1);
  vec3 gd = sign(det) * (dFdx(jssD) * r1 + dFdy(jssD) * r2) * ${f(w.dent * scale)} * JSS_WEAR;
  if (abs(det) > 1e-12) normal = normalize(abs(det) * normal - clamp(gd, -abs(det) * 0.35, abs(det) * 0.35)); }
#endif
`;
  for (const k of ['physical', 'standard']) {
    const s = THREE.ShaderLib[k];
    s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vJss;\nvoid main() {').replace('#include <begin_vertex>', '#include <begin_vertex>' + vert);
    s.fragmentShader = s.fragmentShader.replace('void main() {', pars + 'void main() {').replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>' + frag).replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor *= 1.0 - min(jssDust * 1.6, 0.8);').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + dent)
      /* 0.7.2: a sun glint on a shiny patch could be brighter than the picture can hold, or not a number at all, and the glow then spread it into black squares */
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  if (any(isnan(gl_FragColor.rgb))) gl_FragColor.rgb = vec3(0.0);\n  gl_FragColor.rgb = min(max(gl_FragColor.rgb, vec3(0.0)), vec3(60.0));');
  }
}

/* ---------- contact shadows: half-size, from the depth the scene already drew, and laid on in the finish draw: no second scene draw, no extra full-size pass ---------- */
class ContactPass extends Pass {
  constructor(cam, ao, scale) {
    super(); this.cam = cam; this.needsSwap = false; this.out = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
    this.rt = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const common = `uniform sampler2D tDepth; uniform float near, far; varying vec2 vUv;
      float dist(vec2 u) { float z = textureLod(tDepth, u, 0.0).r; return near * far / (far - z * (far - near)); }`;
    this.ao = new THREE.ShaderMaterial({
      uniforms: { tDepth: { value: null }, near: { value: 1 }, far: { value: 1 }, px: { value: new THREE.Vector2() }, proj: { value: new THREE.Vector2() } },
      vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: `${common} uniform vec2 px, proj;
        vec3 at(vec2 u) { float d = dist(u); return vec3((u * 2.0 - 1.0) / proj * d, -d); }
        const float RAD = ${(ao.radius * scale).toFixed(4)}, FAR = ${(ao.far * scale).toFixed(2)};
        void main() {
          vec3 p = at(vUv); float d = -p.z; if (d > FAR) { gl_FragColor = vec4(1.0); return; }
          vec3 r = at(vUv + vec2(px.x, 0.0)) - p, l = p - at(vUv - vec2(px.x, 0.0)), t = at(vUv + vec2(0.0, px.y)) - p, b = p - at(vUv - vec2(0.0, px.y));
          vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
          float reach = min(RAD * proj.y / d * 0.5, 0.12);
          vec2 cell = mod(floor(gl_FragCoord.xy), 4.0); float turn = (cell.x + cell.y * 4.0) / 16.0 * 6.2832, occ = 0.0;
          for (int i = 0; i < 9; i++) {
            float k = (float(i) + 0.5) / 9.0, a = turn + float(i) * 2.39996;
            vec3 v = at(vUv + vec2(cos(a) * proj.x / proj.y, sin(a)) * reach * k) - p;
            float q = dot(v, v), c = dot(v, n) / sqrt(q + 1e-6);
            occ += max(c - 0.08 - d * 0.0004, 0.0) * smoothstep(RAD * RAD * 2.0, RAD * RAD * 0.25, q);
          }
          gl_FragColor = vec4(vec3(mix(pow(clamp(1.0 - occ / 9.0 * 2.0, 0.0, 1.0), ${ao.power.toFixed(3)}), 1.0, smoothstep(FAR * 0.6, FAR, d))), 1.0);
        }` });
    this.blur = new THREE.ShaderMaterial({
      uniforms: { tAO: { value: this.rt.texture }, tDepth: { value: null }, near: { value: 1 }, far: { value: 1 }, px: { value: new THREE.Vector2() } },
      vertexShader: VERT, depthTest: false, depthWrite: false,
      fragmentShader: `${common} uniform sampler2D tAO; uniform vec2 px;
        void main() {
          float d = dist(vUv), s = 0.0, w = 0.0;
          for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
            vec2 u = vUv + (vec2(float(x), float(y)) - 1.5) * px; float k = max(1.0 - abs(dist(u) - d) / (0.02 * d + 0.05), 0.001);
            s += textureLod(tAO, u, 0.0).r * k; w += k; }
          gl_FragColor = vec4(vec3(mix(1.0, s / w, ${ao.strength.toFixed(3)})), 1.0);
        }` });
    this.q = new FullScreenQuad(this.ao);
  }
  setSize(w, h) { const a = Math.max(1, Math.round(w / 2)), b = Math.max(1, Math.round(h / 2)); this.rt.setSize(a, b); this.out.setSize(a, b); this.ao.uniforms.px.value.set(1 / a, 1 / b); this.blur.uniforms.px.value.set(1 / a, 1 / b) }
  render(R, write, read) {
    const e = this.cam.projectionMatrix.elements, A = this.ao.uniforms, B = this.blur.uniforms;
    A.tDepth.value = B.tDepth.value = read.depthTexture; A.near.value = B.near.value = this.cam.near; A.far.value = B.far.value = this.cam.far; A.proj.value.set(e[0], e[5]);
    this.q.material = this.ao; R.setRenderTarget(this.rt); this.q.render(R);
    this.q.material = this.blur; R.setRenderTarget(this.out); this.q.render(R);
  }
  dispose() { this.rt.dispose(); this.out.dispose(); this.ao.dispose(); this.blur.dispose(); this.q.dispose() }
}

/* the sharpen and the film finish as shader text, shared by the finish pass below and by games with a finishing pass of their own (createParts) */
const num = v => Number(v).toFixed(4);
const sharpenText = (m, tex, uv, c) => `
      vec3 up = texture2D(${tex}, ${uv} + vec2(0.0, jssPx.y)).rgb, dn = texture2D(${tex}, ${uv} - vec2(0.0, jssPx.y)).rgb, lf = texture2D(${tex}, ${uv} - vec2(jssPx.x, 0.0)).rgb, rt = texture2D(${tex}, ${uv} + vec2(jssPx.x, 0.0)).rgb;
      vec3 lo = min(${c}.rgb, min(min(up, dn), min(lf, rt))), hi = max(${c}.rgb, max(max(up, dn), max(lf, rt)));
      ${c}.rgb = clamp(${c}.rgb + (${c}.rgb * 4.0 - up - dn - lf - rt) * ${num(m.sharpen)}, lo, hi);`;
const filmText = m => `
      vec2 q = vUv - 0.5; g *= 1.0 - ${num(m.vignette)} * smoothstep(0.15, 0.55, dot(q, q));
      vec2 gp = floor(gl_FragCoord.xy) + jssT * vec2(37.0, 17.0);
      float gr = fract(52.9829189 * fract(dot(gp, vec2(0.06711056, 0.00583715)))) - 0.5;
      gl_FragColor = vec4(clamp(g + gr * ${num(m.grain)} * (1.0 - 0.6 * y), 0.0, 1.0), 1.0);`;

/* ---------- finish: contact shadows, sharpen, tone curve, grade, vignette and grain in one draw ---------- */
class FinishPass extends OutputPass {
  constructor(m, ao, only) {
    super(); this.display = !!m.display; const f = v => Number(v).toFixed(4), M = this.material;
    this.uniforms.jssPx = { value: new THREE.Vector2(1, 1) }; this.uniforms.jssT = { value: 0 }; if (ao) this.uniforms.tAO = { value: ao.out.texture }; M.uniforms = this.uniforms;
    const s = M.fragmentShader, end = s.lastIndexOf('}');
    M.fragmentShader = (s.slice(0, end) + `
      vec3 g = gl_FragColor.rgb; float y = dot(g, vec3(0.2126, 0.7152, 0.0722));
      g = mix(vec3(y), g, ${f(m.saturation)}); g = (g - 0.42) * ${f(m.contrast)} + 0.42;
` + filmText(m) + `
    }`).replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse; uniform vec2 jssPx; uniform float jssT;' + (ao ? ' uniform sampler2D tAO;' : ''))
      .replace('gl_FragColor = texture2D( tDiffuse, vUv );', 'gl_FragColor = texture2D( tDiffuse, vUv );' + sharpenText(m, 'tDiffuse', 'vUv', 'gl_FragColor') + (ao ? `
      float jssA = mix(${m.display ? 'pow(texture2D(tAO, vUv).r, 0.4545)' : 'texture2D(tAO, vUv).r'}, 1.0, smoothstep(${m.display ? '0.93, 1.0' : '0.8, 2.0'}, max(gl_FragColor.r, max(gl_FragColor.g, gl_FragColor.b))));   /* fire, lasers and the sun are never darkened */
      gl_FragColor.rgb = ${only ? 'vec3(jssA)' : 'gl_FragColor.rgb * jssA'};` : ''));
  }
  setSize(w, h) { this.uniforms.jssPx.value.set(1 / w, 1 / h) }
  render(R, write, read, ...a) {
    this.uniforms.jssT.value = (this.uniforms.jssT.value + 1) % 64; if (!this.display) return super.render(R, write, read, ...a);
    this.uniforms.tDiffuse.value = read.texture; R.setRenderTarget(this.renderToScreen ? null : write); this.fsQuad.render(R);
  }
}

/* whatever the game draws on top of the world (the gun in your hands), after the contact shadows so it never shades the world */
class OverPass extends Pass {
  constructor() { super(); this.needsSwap = false; this.fn = null }
  render(R, write, read) { if (this.fn) { R.setRenderTarget(read); this.fn() } }
}

/* For a game that already has its own finishing pass (Steel Badge): the same wear, contact shadows, sharpen and film grain to put into it.
   Call before any material is compiled. contact.render(R, null, targetWithDepthTexture), then read contact.out.texture.r. sharpen(texture, uv, colour) and film are
   shader text: they need uniforms jssPx (1 / size) and jssT (frame number), and film works on a display-space vec3 g and its brightness float y. */
export function createParts({ cam, lite = false, plain = false, mood = {} }) {
  const m = { ...SPEC, ...mood, ao: { ...SPEC.ao, ...mood.ao }, wear: { ...SPEC.wear, ...mood.wear } };
  const sw = (location.search.match(/[?&]look=(\w+)/) || [])[1], on = !plain && !lite && sw !== '0';
  if (on && sw !== 'nowear') installWear(m.wear, m.scale);
  return { version: LOOK_VERSION, on, mood: m, contact: on && sw !== 'noao' ? new ContactPass(cam, m.ao, m.scale) : null, sharpen: (tex, uv, c) => sharpenText(m, tex, uv, c), film: filmText(m) };
}

export function createLook({ R, S = null, cam, lite = false, plain = false, mood = {} }) {
  const m = { ...SPEC, ...mood, ao: { ...SPEC.ao, ...mood.ao }, wear: { ...SPEC.wear, ...mood.wear } };
  const sw = (location.search.match(/[?&]look=(\w+)/) || [])[1], off = plain || sw === '0';
  R.toneMapping = m.tone; R.toneMappingExposure = m.exposure;
  if (off && m.display) return { version: LOOK_VERSION, on: false, mood: m, fit() {}, render(scene, over) { R.render(scene, cam); if (over) over() } };
  if (!off && sw !== 'nowear') installWear(m.wear, m.scale);
  const contact = !off && !lite && sw !== 'noao';
  const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: m.display ? THREE.UnsignedByteType : THREE.HalfFloatType, samples: lite ? 0 : 4 });   /* keep-colours mode holds finished screen colours: 8 bits, as the screen itself, and half the memory traffic */
  if (contact) rt.depthTexture = new THREE.DepthTexture(innerWidth, innerHeight, THREE.UnsignedIntType);
  if (m.display) { rt.texture.colorSpace = THREE.SRGBColorSpace; rt.texture.internalFormat = 'RGBA8' }   /* named outright: three would pick two different formats for the smoothed copy and the plain one, and the picture stays black */
  const comp = new EffectComposer(R, rt), scene = new RenderPass(S, cam), top = new OverPass(); comp.addPass(scene);
  if (m.display) comp.renderTarget1.isXRRenderTarget = comp.renderTarget2.isXRRenderTarget = true;   /* three then gives materials the same tone curve and colours as drawing straight to the screen */
  let ao = null; if (contact) comp.addPass(ao = new ContactPass(cam, m.ao, m.scale));
  comp.addPass(top);
  let bloom = null; if (m.bloom[0] > 0) comp.addPass(bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), ...m.bloom));
  comp.addPass(off ? new OutputPass() : new FinishPass(m, ao, sw === 'ao'));
  const fit = () => { comp.setPixelRatio(R.getPixelRatio()); comp.setSize(innerWidth, innerHeight) }; fit();
  return { version: LOOK_VERSION, comp, bloom, ao, mood: m, on: !off, fit, render(sc, over = null, dt = 0.016) { if (sc) scene.scene = sc; top.fn = over; comp.render(dt) } };
}
