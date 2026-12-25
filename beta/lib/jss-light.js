/* JSS Light: the shared lighting engine for every Jakey Snakey Studios 3D game (three.js r170). Sibling of jss-look.js and jss-fx.js.
   Master copy: jakey-snakey-studios.github.io/studio/jss-light.js, pictures in studio/light/. Each game ships a copy in lib/ and assets/light/. Edit the master, then copy it out.
   Pictures: Kenney Light Masks 1.0 (CC0, kenney.nl); noise.png is a blue-noise tile by Christoph Peters (CC0, momentsingraphics.de). Only the pictures a game uses are loaded.

     import { createLight } from '../lib/jss-light.js';
     const LT = createLight({ S, base: 'assets/light/', lite, use: ['torch', 'lamp'] });
     await LT.ready;

   What it replaces, and why:
     LT.flash(x, y, z, { color, power, range, life })     a blast or muzzle flash lights the world. A fixed set of lights is shared out,
                                                          so the count never changes (no stutter) and two blasts never fight over one light.
     LT.cookie(spot, 'torch')                             gives a spotlight an uneven, real-looking face instead of a perfect disc. Almost free.
     const p = LT.pool(x, y, z, { mask, size, color, power })   light lying on flat ground (under a lamp, a fire, a window). It brightens the ground's own
                                                          colours rather than painting a white disc on top. p.power = .5; p.remove();
     const b = LT.beam({ length, r0, r1, color, power })  a searchlight or headlight beam with soft sides, dust in it and a fade at the ground.
                                                          It points along +Z: add it to the lamp and b.lookAt(target). Replaces hard see-through cones.
     const g = LT.glint(x, y, z, { mask, size, color, power })  a lamp's own sparkle (star shapes), in place of the round glow disc.
     LT.fitShadow(sun, { span, size })  then every frame  LT.snap(sun, x, y, z)
                                                          the sun's shadow follows the player in whole shadow-pixels, so shadow edges stop crawling.
     LT.step(dt, cam);  LT.clear();
   Sizes are metres. Works with or without jss-look. URL switch for checking: ?light=0 turns flashes, pools, beams and glints off and leaves the sun unsnapped. */
import * as THREE from 'three';
export const LIGHT_VERSION = '0.1.0';
export const MASKS = ['torch', 'lamp', 'head', 'glint', 'star', 'window', 'panes', 'leaves'];

const NOISE = `
float jlH(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float jlN(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(jlH(i), jlH(i + vec3(1,0,0)), f.x), mix(jlH(i + vec3(0,1,0)), jlH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(jlH(i + vec3(0,0,1)), jlH(i + vec3(1,0,1)), f.x), mix(jlH(i + vec3(0,1,1)), jlH(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;
const BEAM_V = `varying vec3 vW, vN; varying float vT;
void main() { vT = 1.0 - uv.y; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }`;
/* sides fade where the surface turns edge-on, so there is no outline; the middle is brightest because the eye looks through more lit air there */
const BEAM_F = `uniform vec3 color; uniform float power, time, groundY, soft, dust, fall, edge, grain; uniform sampler2D tNoise; varying vec3 vW, vN; varying float vT;
${NOISE}
void main() {
  vec3 V = cameraPosition - vW; float dist = length(V);
  float side = pow(abs(dot(normalize(vN), V / dist)), edge);
  float along = pow(clamp(1.0 - vT, 0.0, 1.0), fall) * smoothstep(0.0, 0.03, vT);
  float air = mix(1.0 - dust, 1.0, jlN(vW * grain + vec3(time * 0.11, -time * 0.07, time * 0.05)));
  float a = side * along * air * smoothstep(0.3, 2.5, dist) * smoothstep(0.0, soft, vW.y - groundY) * power;
  a *= 1.0 + (texture2D(tNoise, gl_FragCoord.xy / 64.0).r - 0.5) * 0.08;
  gl_FragColor = vec4(color * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createLight({ S, base = 'assets/light/', lite = false, use = MASKS, flashes = lite ? 2 : 4 }) {
  const off = /[?&]light=0/.test(location.search);
  const T = {}, load = new THREE.TextureLoader(), jobs = [];
  const want = n => new Promise(ok => { T[n] = load.load(base + n + (n === 'noise' ? '.png' : '.webp'), ok, undefined, () => { console.warn('jss-light: missing picture', n); ok() }) });
  for (const n of use) { jobs.push(want(n)); T[n].anisotropy = 4 }
  jobs.push(want('noise')); T.noise.wrapS = T.noise.wrapT = THREE.RepeatWrapping; T.noise.minFilter = T.noise.magFilter = THREE.NearestFilter; T.noise.generateMipmaps = false;
  if (T.leaves) T.leaves.wrapS = T.leaves.wrapT = THREE.RepeatWrapping;
  const tex = n => T[n] || (console.warn('jss-light: picture not in use list', n), null);


  /* ---------- flashes: a fixed set of point lights, always in the scene, handed to whichever flash is brightest ---------- */
  const slots = [];
  for (let i = 0; i < (off ? 0 : flashes); i++) { const L = new THREE.PointLight(0xffffff, 0, 30, 2); L.userData.jss = { t: 1, life: 1, power: 0, seed: i * 7.3 }; S.add(L); slots.push(L) }
  function flash(x, y, z, { color = 0xffb46a, power = 40, range = 30, life = 0.35 } = {}) {
    if (!slots.length) return null;
    let L = slots[0]; for (const s of slots) if (s.intensity < L.intensity) L = s;
    if (L.intensity > power) return null;
    const u = L.userData.jss; u.t = 0; u.life = life; u.power = power; L.color.set(color); L.distance = range; L.position.set(x, y, z); L.intensity = power; return L;
  }

  /* ---------- pools: light lying on flat ground. 'lit' multiplies what is there (white paint lights up, black tar barely does); 'add' is plain glow for wet or misty ground ---------- */
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), pools = new Set();
  function pool(x, y, z, { mask = 'lamp', size = 8, color = 0xffd9a0, power = 1, turn = Math.random() * 6.2832, mode = 'lit', stretch = 1 } = {}) {
    const m = new THREE.MeshBasicMaterial({ map: tex(mask), transparent: true, depthWrite: false, fog: false, toneMapped: mode !== 'lit', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    if (mode === 'lit') { m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.DstColorFactor; m.blendDst = THREE.OneFactor } else m.blending = THREE.AdditiveBlending;
    const o = new THREE.Mesh(flat, m); o.position.set(x, y + 0.02, z); o.rotation.y = turn; o.scale.set(size * stretch, 1, size); o.renderOrder = 2; o.visible = !off; S.add(o);
    const h = { mesh: o, color: new THREE.Color(color), remove() { S.remove(o); m.dispose(); pools.delete(h) } }; let p = power;
    Object.defineProperty(h, 'power', { get: () => p, set(v) { p = v; m.color.copy(h.color).multiplyScalar(v) } }); h.power = power; pools.add(h); return h;
  }

  /* ---------- beams ---------- */
  const beams = new Set();
  function beam({ length = 30, r0 = 0.15, r1 = 3, color = 0xdde8ff, power = 0.32, dust = 0.45, fall = 1.4, edge = 2.4, groundY = -1e4, soft = 1.5, grain = 0.35 } = {}) {
    const g = new THREE.CylinderGeometry(r0, r1, length, lite ? 20 : 36, 1, true).translate(0, -length / 2, 0).rotateX(-Math.PI / 2);
    const m = new THREE.ShaderMaterial({ vertexShader: BEAM_V, fragmentShader: BEAM_F, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { color: { value: new THREE.Color(color) }, power: { value: power }, time: { value: 0 }, groundY: { value: groundY }, soft: { value: soft }, dust: { value: dust }, fall: { value: fall }, edge: { value: edge }, grain: { value: grain }, tNoise: { value: T.noise } } });
    const o = new THREE.Mesh(g, m); o.frustumCulled = true; o.renderOrder = 3; o.visible = !off; o.userData.jssBeam = m.uniforms;
    o.userData.remove = () => { o.removeFromParent(); g.dispose(); m.dispose(); beams.delete(o) }; beams.add(o); return o;
  }

  /* ---------- glints: the sparkle on the lamp itself ---------- */
  const glints = new Set();
  function glint(x, y, z, { mask = 'glint', size = 2, color = 0xffffff, power = 1, parent = S } = {}) {
    const m = new THREE.SpriteMaterial({ map: tex(mask), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }); m.color.set(color).multiplyScalar(power);
    const o = new THREE.Sprite(m); o.position.set(x, y, z); o.scale.setScalar(size); o.renderOrder = 4; o.visible = !off; parent.add(o);
    o.userData.remove = () => { o.removeFromParent(); m.dispose(); glints.delete(o) }; glints.add(o); return o;
  }

  /* ---------- spotlight faces ---------- */
  function cookie(spot, mask = 'torch') { if (!off) spot.map = tex(mask); return spot }

  /* ---------- sun shadow: a box of the given width around the player, moved in whole shadow-pixels ---------- */
  const M = new THREE.Matrix4(), MI = new THREE.Matrix4(), v = new THREE.Vector3(), ZERO = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  function fitShadow(L, { span = 120, size = 2048, near = 1, far = 400, soft = 1.5 } = {}) {
    const c = L.shadow.camera; c.left = c.bottom = -span / 2; c.right = c.top = span / 2; c.near = near; c.far = far; c.updateProjectionMatrix();
    L.shadow.mapSize.set(size, size); L.shadow.bias = -0.0002; L.shadow.normalBias = span / size * 1.5; L.shadow.radius = soft;
    if (L.shadow.map) { L.shadow.map.dispose(); L.shadow.map = null }
    return L;
  }
  function snap(L, x, y, z) {
    const u = L.userData, c = L.shadow.camera;
    if (!u.jssOff) u.jssOff = L.position.clone().sub(L.target.position);
    if (off) { L.target.position.set(x, y, z); L.position.set(x, y, z).add(u.jssOff); L.target.updateMatrixWorld(); return }
    M.lookAt(u.jssOff, ZERO, UP); MI.copy(M).invert();
    const tx = (c.right - c.left) / L.shadow.mapSize.x, ty = (c.top - c.bottom) / L.shadow.mapSize.y;
    v.set(x, y, z).applyMatrix4(MI); v.x = Math.round(v.x / tx) * tx; v.y = Math.round(v.y / ty) * ty; v.applyMatrix4(M);
    L.target.position.copy(v); L.position.copy(v).add(u.jssOff); L.target.updateMatrixWorld();
  }

  let time = 0;
  function step(dt) {
    time += dt;
    for (const L of slots) { const u = L.userData.jss; if (u.t >= 1) continue;
      u.t = Math.min(1, u.t + dt / u.life); const k = 1 - u.t;
      /* quick fall with a little flicker, the way fire light behaves */
      L.intensity = u.power * k * k * (0.85 + 0.15 * Math.sin(time * 61 + u.seed) * Math.sin(time * 37 + u.seed * 2)) }
    for (const b of beams) b.userData.jssBeam.time.value = time;
  }
  function clear() { for (const L of slots) { L.intensity = 0; L.userData.jss.t = 1 } for (const p of [...pools]) p.remove(); for (const b of [...beams]) b.userData.remove(); for (const g of [...glints]) g.userData.remove() }

  return { version: LIGHT_VERSION, on: !off, ready: Promise.all(jobs), tex, flash, pool, beam, glint, cookie, fitShadow, snap, step, clear, slots };
}
