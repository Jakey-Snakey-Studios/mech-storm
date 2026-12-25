// Effects, all batched: billboard sprite sheets, tracers and sparks, ground decals, blob shadows, debris.
// Each batch is one draw call however many are alive.
import { THREE, S, cam, TOUCH, LITE, rnd, fxTex, glowTex, shake, hitStop, CLOCK } from './core.js';
import { blastSound } from './audio.js';

// ---------- billboard sprite sheets ----------
// flipbooks blend between neighbouring frames (0.14.0: smoother explosions); random-frame sheets don't (blend = 0)
const SPRITE_VS = `attribute vec3 iPos;attribute vec4 iCol;attribute vec3 iSRF;varying vec2 vUv;varying vec2 vUv2;varying float vMix;varying vec4 vCol;uniform vec2 grid;uniform float blend;
vec2 cellOf(float f){return vec2(mod(f,grid.x),grid.y-1.0-floor(f/grid.x));}
void main(){vec4 c=viewMatrix*vec4(iPos,1.0);float s=iSRF.x,r=iSRF.y,f=floor(iSRF.z),last=grid.x*grid.y-1.0;vec2 p=position.xy*s;float cr=cos(r),sr=sin(r);c.xy+=vec2(p.x*cr-p.y*sr,p.x*sr+p.y*cr);
gl_Position=projectionMatrix*c;vUv=(cellOf(f)+uv)/grid;vUv2=(cellOf(min(f+1.0,last))+uv)/grid;vMix=blend*fract(iSRF.z);vCol=iCol;}`;
const SPRITE_FS = `uniform sampler2D map;varying vec2 vUv;varying vec2 vUv2;varying float vMix;varying vec4 vCol;void main(){vec4 t=mix(texture2D(map,vUv),texture2D(map,vUv2),vMix);gl_FragColor=vec4(t.rgb*vCol.rgb,t.a*vCol.a);if(gl_FragColor.a<0.004)discard;}`;
class Sheet {
  constructor(map, cols, rows, additive, cap) {
    this.cap = cap; this.P = [];
    const g = new THREE.InstancedBufferGeometry(); g.copy(new THREE.PlaneGeometry(1, 1)); g.instanceCount = 0;
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.srf = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.pos); g.setAttribute('iCol', this.col); g.setAttribute('iSRF', this.srf);
    const m = new THREE.ShaderMaterial({ uniforms: { map: { value: map }, grid: { value: new THREE.Vector2(cols, rows) }, blend: { value: 0 } }, vertexShader: SPRITE_VS, fragmentShader: SPRITE_FS,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 3 : 2; S.add(this.mesh); this.g = g; this.frames = cols * rows;
  }
  // o: x,y,z, vx,vy,vz, life, s0,s1, r,vr, c (color), a0,a1, f0,f1 (frame range), grav, drag, rise
  add(o) { if (this.P.length >= this.cap) this.P.shift(); o.t = 0; o.vx ??= 0; o.vy ??= 0; o.vz ??= 0; o.r ??= rnd(0, 6.28); o.vr ??= 0; o.a0 ??= 1; o.a1 ??= 0; o.grav ??= 0; o.drag ??= 0;
    if (o.f0 === undefined) { o.f0 = o.f1 = Math.floor(Math.random() * this.frames) } o.f1 ??= o.f0; o.c ??= [1, 1, 1]; o.s1 ??= o.s0; this.P.push(o); return o }
  step(dt) {
    const P = this.P; let n = 0;
    for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; p.t += dt; if (p.t >= p.life) { P[i] = P[P.length - 1]; P.pop() } }
    for (const p of P) {
      const k = p.t / p.life, d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vz *= d; p.vy = p.vy * d - p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.r += p.vr * dt;
      if (p.y < 0.05 && p.grav > 0) { p.y = 0.05; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6 }
      const a = p.fade ? (k < p.fade ? p.a0 * k / p.fade : p.a0 + (p.a1 - p.a0) * (k - p.fade) / (1 - p.fade)) : p.a0 + (p.a1 - p.a0) * k;
      this.pos.array.set([p.x, p.y, p.z], n * 3);
      this.col.array.set([p.c[0], p.c[1], p.c[2], Math.max(0, a)], n * 4);
      this.srf.array.set([p.s0 + (p.s1 - p.s0) * Math.sqrt(k), p.r, p.f0 + (p.f1 - p.f0 + 0.999) * k], n * 3);
      n++;
    }
    this.g.instanceCount = n; this.pos.needsUpdate = this.col.needsUpdate = this.srf.needsUpdate = true;
  }
  clear() { this.P.length = 0; this.g.instanceCount = 0 }
}

// ---------- tracers, sparks and laser lines: quads stretched between two points ----------
const LINE_VS = `attribute vec3 iA;attribute vec3 iB;attribute vec4 iCol;attribute float iW;varying vec2 vUv;varying vec4 vCol;
void main(){vec3 p=mix(iA,iB,uv.x);vec3 d=normalize(iB-iA+vec3(1e-5));vec3 v=normalize(cameraPosition-p);vec3 s=normalize(cross(d,v));p+=s*(uv.y-0.5)*iW;
gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0);vUv=uv;vCol=iCol;}`;
const LINE_FS = `varying vec2 vUv;varying vec4 vCol;void main(){float e=1.0-abs(vUv.y-0.5)*2.0;float a=vCol.a*smoothstep(0.0,0.6,e)*mix(0.25,1.0,vUv.x);gl_FragColor=vec4(vCol.rgb*(0.6+0.8*e*e),a);}`;
class Lines {
  constructor(cap, additive = true) {
    this.cap = cap; this.L = [];
    const g = new THREE.InstancedBufferGeometry(); g.copy(new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0)); g.instanceCount = 0;
    const A = n => new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n).setUsage(THREE.DynamicDrawUsage);
    this.a = A(3); this.b = A(3); this.c = A(4); this.w = A(1);
    g.setAttribute('iA', this.a); g.setAttribute('iB', this.b); g.setAttribute('iCol', this.c); g.setAttribute('iW', this.w);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: LINE_VS, fragmentShader: LINE_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; S.add(this.mesh); this.g = g;
  }
  // a tracer from a to b; or a spark with velocity (len = streak length)
  add(o) { if (this.L.length >= this.cap) this.L.shift(); o.t = 0; o.grav ??= 0; this.L.push(o); return o }
  step(dt) {
    const L = this.L; let n = 0;
    for (let i = L.length - 1; i >= 0; i--) { const l = L[i]; l.t += dt; if (l.t >= l.life && !l.hold) { L[i] = L[L.length - 1]; L.pop() } }
    for (const l of L) {
      const k = Math.min(1, l.t / l.life);
      let ax, ay, az, bx, by, bz;
      if (l.v) { l.v[1] -= l.grav * dt; l.p[0] += l.v[0] * dt; l.p[1] += l.v[1] * dt; l.p[2] += l.v[2] * dt; if (l.p[1] < 0.03) { l.p[1] = 0.03; l.v[1] *= -0.35; l.v[0] *= 0.5; l.v[2] *= 0.5 }
        const sp = Math.hypot(...l.v) + 1e-4, q = l.len / sp; bx = l.p[0]; by = l.p[1]; bz = l.p[2]; ax = bx - l.v[0] * q; ay = by - l.v[1] * q; az = bz - l.v[2] * q }
      else { [ax, ay, az] = l.A; [bx, by, bz] = l.B; if (l.slide) { const s = Math.min(1, k * 1.6); ax += (bx - ax) * s } }
      this.a.array.set([ax, ay, az], n * 3); this.b.array.set([bx, by, bz], n * 3);
      this.c.array.set([l.c[0], l.c[1], l.c[2], (l.a ?? 1) * (l.hold ? 1 : 1 - k)], n * 4); this.w.array[n] = l.w; n++;
    }
    this.g.instanceCount = n; this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = this.w.needsUpdate = true;
  }
  clear() { this.L.length = 0; this.g.instanceCount = 0 }
}

// ---------- flat ground decals (scorch, blood, ichor) as instanced quads, a ring buffer each ----------
class Decals {
  constructor(map, cap, color, opacity, additive = false, y = 0.03) {
    const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.im = new THREE.InstancedMesh(g, m, cap); this.im.count = 0; this.im.frustumCulled = false; this.im.renderOrder = 1; this.im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cap = cap; this.i = 0; this.y = y; S.add(this.im); this.o = new THREE.Object3D();
  }
  add(x, z, s, r = rnd(0, 6.28), sx = 1, color = null) {
    const o = this.o; o.position.set(x, this.y + (this.i % 7) * 0.0006, z); o.rotation.set(0, r, 0); o.scale.set(s * sx, 1, s); o.updateMatrix();
    const k = this.i % this.cap; this.im.setMatrixAt(k, o.matrix); if (color) { this.im.setColorAt(k, color); this.im.instanceColor.needsUpdate = true }
    this.im.count = Math.min(this.cap, this.i + 1); this.i++; this.im.instanceMatrix.needsUpdate = true;
  }
  clear() { this.i = 0; this.im.count = 0 }
}

// ---------- debris, gibs and brass: small lit boxes with simple bouncing physics ----------
class Chunks {
  constructor(cap) {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.1 });
    this.im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), m, cap); this.im.count = 0; this.im.frustumCulled = false; this.im.castShadow = false;
    this.im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.im.setColorAt(0, new THREE.Color());
    this.cap = cap; this.C = []; this.o = new THREE.Object3D(); S.add(this.im);
  }
  add(o) { if (this.C.length >= this.cap) this.C.shift(); o.t = 0; o.rx = rnd(0, 6); o.ry = rnd(0, 6); o.wx ??= rnd(-12, 12); o.wy ??= rnd(-12, 12); this.C.push(o); return o }
  step(dt) {
    const C = this.C, o = this.o; let n = 0;
    for (let i = C.length - 1; i >= 0; i--) { if (C[i].t > C[i].life) { C[i] = C[C.length - 1]; C.pop() } }
    for (const c of C) {
      c.t += dt;
      if (!c.rest) { c.vy -= 22 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.rx += c.wx * dt; c.ry += c.wy * dt;
        const floor = c.s[1] * 0.5; if (c.y < floor) { c.y = floor; c.vy *= -0.32; c.vx *= 0.55; c.vz *= 0.55; c.wx *= 0.5; c.wy *= 0.5; if (Math.abs(c.vy) < 0.8) { c.vy = 0; if (Math.hypot(c.vx, c.vz) < 0.3) c.rest = true }
          } }
      const shrink = c.t > c.life - 0.6 ? Math.max(0.001, (c.life - c.t) / 0.6) : 1;
      o.position.set(c.x, c.y, c.z); o.rotation.set(c.rx, c.ry, 0); o.scale.set(c.s[0] * shrink, c.s[1] * shrink, c.s[2] * shrink); o.updateMatrix();
      this.im.setMatrixAt(n, o.matrix); this.im.setColorAt(n, c.col); n++;
    }
    this.im.count = n; this.im.instanceMatrix.needsUpdate = true; if (this.im.instanceColor) this.im.instanceColor.needsUpdate = true;
  }
  /* swap the plain box for a real broken-concrete chunk once it has loaded */
  shape(g) { this.im.geometry.dispose(); this.im.geometry = g.clone() }
  clear() { this.C.length = 0; this.im.count = 0 }
}

// ---------- blob shadows under every character (one draw) ----------
class Blobs {
  constructor(cap) {
    const m = new THREE.MeshBasicMaterial({ map: glowTex, color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5 });
    this.im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), m, cap); this.im.frustumCulled = false; this.im.count = 0; this.im.renderOrder = 1;
    this.im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.o = new THREE.Object3D(); this.n = 0; S.add(this.im);
  }
  begin() { this.n = 0 }
  put(x, z, s) { const o = this.o; o.position.set(x, 0.04, z); o.scale.set(s, 1, s); o.updateMatrix(); this.im.setMatrixAt(this.n++, o.matrix) }
  end() { this.im.count = this.n; this.im.instanceMatrix.needsUpdate = true }
}

// ---------- a few real lights for flashes (muzzle, blasts), the rest is sprites ----------
// The light count never changes (no shader recompiles): a small pool for explosions only, plus one dedicated
// muzzle light that follows the player's gun with a smoothed envelope while firing (never re-pooled per shot,
// so sustained fire can't strobe or stack into a white disc). Enemy shots are sprites only.
const LIGHTS = [];
for (let i = 0; i < (LITE ? 1 : 2); i++) { const l = new THREE.PointLight(0xffb070, 0, 40, 2); l.userData = { t: 0, d: 1, i0: 0 }; S.add(l); LIGHTS.push(l) }
export function flash(x, y, z, i, d, color = 0xffb070, range = 14) {
  let l = LIGHTS[0]; for (const L of LIGHTS) if (L.intensity < l.intensity) l = L;
  i = Math.min(i, LITE ? 7 : 9); if (l.intensity > i) return;
  l.position.set(x, Math.max(y, 3), z); l.color.set(color); l.distance = range; l.userData.i0 = i; l.userData.t = 0; l.userData.d = d; l.intensity = i;
}
const MZ = new THREE.PointLight(0xffb070, 0, 6, 2); MZ.userData = { lvl: 0, hot: 0 }; S.add(MZ);
const MZ_CAP = 1.3;
export function muzzleLight(x, y, z) { MZ.position.set(x, y + 1.6, z); MZ.userData.hot = 0.09 }

export const FX = {};
export function initFX() {
  const sheet = (p, c, r, add, cap) => new Sheet(fxTex(p), c, r, add, cap);
  FX.boom = sheet(LITE ? 'assets/fx/explflip_s.webp' : 'assets/fx/explflip.webp', 6, 6, false, LITE ? 22 : 36); FX.boom.mesh.material.uniforms.blend.value = 1;
  FX.fire = sheet('assets/fx/fire.png', 3, 3, true, LITE ? 260 : 480);
  FX.smoke = sheet('assets/fx/smoke.png', 3, 3, false, LITE ? 300 : 520);
  FX.puff = sheet('assets/fx/puff.png', 3, 3, false, LITE ? 420 : 700);
  FX.flashS = sheet('assets/fx/flash.png', 3, 3, true, 80);
  FX.glow = new Sheet(glowTex, 1, 1, true, 400);
  FX.lines = new Lines(LITE ? 260 : 420);
  FX.beams = new Lines(64);
  FX.scorch = new Decals(fxTex('assets/fx/scorch_01.webp'), 90, 0x1a1714, 0.55);
  FX.rings = new Decals(glowTex, 24, 0xff3020, 0.9, true, 0.25);
  FX.chunks = new Chunks(LITE ? 160 : 300);
  FX.blobs = new Blobs(80);
}
export function stepFX(dt) {
  for (const k of ['boom', 'fire', 'smoke', 'puff', 'flashS', 'glow']) FX[k].step(dt);
  FX.lines.step(dt); FX.beams.step(dt); FX.chunks.step(dt);
  for (const l of LIGHTS) { const u = l.userData; if (l.intensity > 0) { u.t += dt; const k = Math.max(0, 1 - u.t / u.d); l.intensity = u.i0 * k * k; if (k <= 0) l.intensity = 0 } }
  { const u = MZ.userData; u.hot -= dt; u.lvl = u.hot > 0 ? Math.min(1, u.lvl + dt * 40) : Math.max(0, u.lvl - dt / 0.08); MZ.intensity = u.lvl * MZ_CAP * 6 * (0.88 + Math.random() * 0.12) }
}
export const beginFX = () => FX.rings.clear();
export function clearFX() { for (const k of ['boom', 'fire', 'smoke', 'puff', 'flashS', 'glow', 'lines', 'beams', 'chunks', 'scorch']) FX[k].clear() }
MZ.distance = 18; MZ.color.set(0x7fdcff);

// ---------- recipes (world is in metres; a mech is ~10 m, a tower 30-70 m) ----------
const CONC = new THREE.Color(0x6d6a66), DARK = new THREE.Color(0x2a2826), STEEL = new THREE.Color(0x3a3f44);
export function sparks(x, y, z, n, col = [1, 0.75, 0.4], sp = 14, len = 0.7) {
  for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), u = rnd(0.2, 1); FX.lines.add({ p: [x, y, z], v: [Math.cos(a) * sp * u, rnd(2, 12), Math.sin(a) * sp * u], len, grav: 26, life: rnd(0.25, 0.6), w: 0.16, c: col }) }
}
// a player laser: a hot white core inside a cyan sheath, held for one frame each, plus impact glow
export function beam(ax, ay, az, bx, by, bz, col = [0.35, 0.85, 1], w = 1) {
  FX.beams.add({ A: [ax, ay, az], B: [bx, by, bz], life: 0.1, w: 1.6 * w, c: col, a: 0.9 });
  FX.beams.add({ A: [ax, ay, az], B: [bx, by, bz], life: 0.08, w: 0.5 * w, c: [1, 1, 1], a: 1 });
}
export function beamHit(x, y, z, col = [0.4, 0.85, 1], surf = 0) {
  FX.glow.add({ x, y, z, life: 0.09, s0: 3.2, s1: 1.8, c: col, a0: 0.9, a1: 0 });
  if (Math.random() < 0.5) sparks(x, y, z, 2, surf ? [1, 0.7, 0.4] : [0.7, 0.95, 1], 10, 0.5);
  if (Math.random() < 0.25) FX.puff.add({ x, y, z, vx: rnd(-1, 1), vy: rnd(1, 3), vz: rnd(-1, 1), life: 0.8, s0: 1, s1: 3, c: [0.45, 0.43, 0.42], a0: 0.5, a1: 0, drag: 2 });
}
export function muzzle(x, y, z, col = [0.6, 0.9, 1], s = 1) {
  FX.flashS.add({ x, y, z, life: 0.06, s0: 2.2 * s, s1: 3 * s, c: col, a0: 1, a1: 0.2 });
  FX.glow.add({ x, y, z, life: 0.07, s0: 4 * s, s1: 2.5 * s, c: col, a0: 0.5, a1: 0 });
  muzzleLight(x, y - 1.6, z);
}
export function tracer(ax, ay, az, bx, by, bz, col = [1, 0.35, 0.22], w = 0.4) { FX.lines.add({ A: [ax, ay, az], B: [bx, by, bz], life: 0.09, w, c: col, slide: true }) }
// missile exhaust: a flame dot at the head and a smoke puff left behind every frame
export function trail(x, y, z, big = 1, col = [1, 0.7, 0.35]) {
  FX.glow.add({ x, y, z, life: 0.05, s0: 2.2 * big, s1: 1.4 * big, c: col, a0: 0.9, a1: 0 });
  FX.smoke.add({ x: x + rnd(-.2, .2), y, z: z + rnd(-.2, .2), vx: rnd(-.4, .4), vy: rnd(0.2, 0.8), vz: rnd(-.4, .4), life: rnd(1.2, 2.0), s0: 0.9 * big, s1: 3.6 * big, c: [1.35, 1.3, 1.25], a0: 0.36, a1: 0, drag: 1.2, vr: rnd(-.5, .5), fade: 0.08 });
}
export function dust(x, z, s = 1, col = [0.6, 0.57, 0.52]) {
  for (let i = 0; i < (LITE ? 3 : 5); i++) { const a = rnd(0, 6.28); FX.puff.add({ x: x + Math.cos(a) * s, y: 0.6, z: z + Math.sin(a) * s, vx: Math.cos(a) * 4 * s, vy: rnd(0.5, 1.5), vz: Math.sin(a) * 4 * s, life: rnd(0.8, 1.3), s0: 1.5 * s, s1: 4.5 * s, c: col, a0: 0.55, a1: 0, drag: 2.5 }) }
}
// the big one: flipbook fireball, flame burst, sparks, lingering smoke column, debris, scorch, light, shake
export function explosion(x, y, z, size = 1, { loud = true, debris = true, quiet = false } = {}) {
  const s = size * 2.6;
  FX.boom.add({ x, y: y + 1.6 * s, z, life: 1.3 + size * 0.2, s0: 5.5 * s, s1: 7 * s, r: rnd(-0.3, 0.3), f0: 0, f1: 35, a0: 1, a1: 1, fade: 0.75 });
  for (let i = 0; i < (LITE ? 10 : 18) * Math.min(2, size); i++) { const a = rnd(0, 6.28), u = rnd(0.3, 1);
    FX.fire.add({ x: x + Math.cos(a) * 0.6, y: y + 0.8, z: z + Math.sin(a) * 0.6, vx: Math.cos(a) * 7 * u * s, vy: rnd(2, 8) * s * 0.6, vz: Math.sin(a) * 7 * u * s, life: rnd(0.35, 0.75), s0: rnd(1, 1.8) * s, s1: rnd(2, 3) * s, c: [1, rnd(0.6, 0.9), 0.5], a0: 1, a1: 0, drag: 4, vr: rnd(-2, 2) }) }
  for (let i = 0; i < (LITE ? 4 : 7); i++) FX.smoke.add({ x: x + rnd(-1, 1) * s, y: y + rnd(0.8, 2) * s, z: z + rnd(-1, 1) * s, vx: rnd(-1, 1), vy: rnd(1, 2.6), vz: rnd(-1, 1), life: rnd(3, 5), s0: 2 * s, s1: 6 * s, c: [0.64, 0.62, 0.6], a0: 0.32, a1: 0, drag: 0.7, vr: rnd(-.25, .25), fade: 0.2 });
  FX.glow.add({ x, y: y + 1.2 * s, z, life: 0.45, s0: 8 * s, s1: 5 * s, c: [1, 0.5, 0.18], a0: 0.65, a1: 0 });
  sparks(x, y + 1, z, LITE ? 10 : 20, [1, 0.7, 0.3], 16 * Math.sqrt(size), 1.1);
  if (debris) for (let i = 0; i < (LITE ? 3 : 6); i++) { const a = rnd(0, 6.28), sp = rnd(5, 14) * Math.sqrt(size);
    FX.chunks.add({ x, y: y + 1, z, vx: Math.cos(a) * sp, vy: rnd(6, 16), vz: Math.sin(a) * sp, s: [rnd(0.3, 0.8), rnd(0.25, 0.6), rnd(0.3, 0.7)].map(v => v * Math.sqrt(size)), col: i & 1 ? STEEL : CONC, life: rnd(3, 5) }) }
  if (y < 2) FX.scorch.add(x, z, 2.2 * s);
  flash(x, y + 4, z, 14 * size, 0.4, 0xff8a3a, 30 * Math.sqrt(size));
  shake(Math.min(1, 0.22 * size)); if (size > 1.2) hitStop(0.05);
  if (loud && !quiet) blastSound(x, z, Math.min(1.3, 0.6 + size * 0.35));
}
// a building coming down: rolling dust wall, debris from the top, sparks and fire bursts up the face
export function collapseFX(b, k) {
  const { cx, cz, w, d, h } = b, r = Math.max(w, d) * 0.5;
  for (let i = 0; i < (TOUCH ? 3 : 6); i++) { const a = rnd(0, 6.28), e = r * rnd(0.6, 1.1);
    FX.puff.add({ x: cx + Math.cos(a) * e, y: rnd(1, 4), z: cz + Math.sin(a) * e, vx: Math.cos(a) * rnd(6, 14), vy: rnd(0.5, 3), vz: Math.sin(a) * rnd(6, 14), life: rnd(2, 3.5), s0: 5, s1: 14, c: [0.62, 0.59, 0.54], a0: 0.6, a1: 0, drag: 1.4, vr: rnd(-.3, .3) }) }
  if (Math.random() < 0.5) FX.chunks.add({ x: cx + rnd(-w, w) * 0.5, y: h * (1 - k) + rnd(0, 4), z: cz + rnd(-d, d) * 0.5, vx: rnd(-6, 6), vy: rnd(2, 8), vz: rnd(-6, 6), s: [rnd(0.8, 2), rnd(0.6, 1.5), rnd(0.8, 2)], col: Math.random() < 0.6 ? CONC : DARK, life: rnd(4, 6) });
  if (Math.random() < 0.12) explosion(cx + rnd(-w, w) * 0.4, rnd(2, h * (1 - k) + 2), cz + rnd(-d, d) * 0.4, rnd(0.6, 1.1), { debris: false, loud: false });
}
// a burning building: flames and a smoke column from a point on its face
export function burn(x, y, z, s = 1) {
  FX.fire.add({ x: x + rnd(-1, 1), y, z: z + rnd(-1, 1), vx: rnd(-.5, .5), vy: rnd(2, 4), vz: rnd(-.5, .5), life: rnd(0.5, 0.9), s0: 2 * s, s1: 3.5 * s, c: [1, rnd(0.5, 0.8), 0.35], a0: 0.9, a1: 0, drag: 1, vr: rnd(-1, 1) });
  if (Math.random() < 0.5) FX.smoke.add({ x, y: y + 2, z, vx: rnd(-.5, .5) + 1.2, vy: rnd(3, 5), vz: rnd(-.5, .5), life: rnd(4, 6), s0: 3 * s, s1: 11 * s, c: [0.16, 0.15, 0.15], a0: 0.5, a1: 0, drag: 0.3, vr: rnd(-.2, .2), fade: 0.15 });
}
export function ring(x, z, r, k, col) { const c = col || new THREE.Color().setRGB(1, 0.18 + 0.3 * k, 0.1); FX.rings.add(x, z, r * 2, 0, 1, c) }
export const FXTIME = () => CLOCK.t;
