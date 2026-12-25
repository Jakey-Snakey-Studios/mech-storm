// Alien infantry swarm: hundreds of cheap enemies. Each alien is a light entry in U.list (so every weapon already hits it),
// drawn through a few shared InstancedMeshes, one per baked frame of the trooper's run, so 200 aliens cost a handful of draw calls.
import { THREE, S, rnd, ARENA, LITE } from './core.js';

const FR = 10, MAX = 260, H = 4.2;           // baked frames, most aliens drawn at once, standing height in world units
const DFR = 8, DMAX = 160, DKEEP = 90;      /* the fall: baked frames, most bodies drawn, bodies kept before the oldest start to melt */
const mats = [], frames = [], dframes = [];                 // frames[f] = [InstancedMesh per primitive]
let ready = false;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _up = new THREE.Vector3(0, 1, 0), _v = new THREE.Vector3(), _c = new THREE.Color(1, 1, 1);
/* no two alike: skin runs from pale to dark, some greyer, some browner */
const TINTS = Array.from({ length: 24 }, () => { const l = rnd(0.5, 1.15); return new THREE.Color(l * rnd(0.85, 1.1), l, l * rnd(0.7, 0.95)) });

// bake: pose the skinned trooper at FR moments of its run cycle and freeze each pose as plain geometry
export function bakeSwarm(gltf) {
  const root = gltf.scene, clip = gltf.animations.find(a => a.name === 'Run') || gltf.animations[0];
  const skinned = []; root.traverse(o => { if (o.isSkinnedMesh) skinned.push(o) });
  const mixer = new THREE.AnimationMixer(root); mixer.clipAction(clip).play();
  root.updateMatrixWorld(true);
  const raw = [];                                 // raw[f][i] = positions of primitive i in frame f
  for (let f = 0; f < FR; f++) {
    mixer.setTime(clip.duration * f / FR); root.updateMatrixWorld(true);
    raw.push(skinned.map(sm => { sm.skeleton.update(); const pos = sm.geometry.attributes.position, out = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) { _v.fromBufferAttribute(pos, i); sm.applyBoneTransform(i, _v); _v.applyMatrix4(sm.matrixWorld); out[i * 3] = _v.x; out[i * 3 + 1] = _v.y; out[i * 3 + 2] = _v.z }
      return out }));
  }
  // fit: frame 0 stands on y=0, centred, H tall
  let y0 = 1e9, y1 = -1e9, cx = 0, cz = 0, n = 0;
  for (const a of raw[0]) for (let i = 0; i < a.length; i += 3) { y0 = Math.min(y0, a[i + 1]); y1 = Math.max(y1, a[i + 1]); cx += a[i]; cz += a[i + 2]; n++ }
  cx /= n; cz /= n; const k = H / (y1 - y0);
  /* their own skin and surface detail, with a green light round the edges only: it keeps the swarm readable against grey streets without painting them flat */
  skinned.forEach(sm => { const m = sm.material.clone(); if (m.defines) m.defines.JSS_RAW = ''; /* no surface wear (jss-look): each walking pose is its own mesh, so it would jump about */ rim(m); mats.push(m) });
  const geoOf = (a, sm) => { const g = new THREE.BufferGeometry();
    for (let i = 0; i < a.length; i += 3) { a[i] = (a[i] - cx) * k; a[i + 1] = (a[i + 1] - y0) * k; a[i + 2] = (a[i + 2] - cz) * k }
    g.setAttribute('position', new THREE.BufferAttribute(a, 3));
    for (const nm of ['uv', 'normal']) if (sm.geometry.attributes[nm]) g.setAttribute(nm, sm.geometry.attributes[nm].clone());
    if (sm.geometry.index) g.setIndex(sm.geometry.index.clone());
    g.computeVertexNormals(); g.computeBoundingSphere(); g.boundingSphere.radius = 1e5; /* instances spread over the city */ return g };
  for (let f = 0; f < FR; f++) frames.push(skinned.map((sm, j) => {
    const im = new THREE.InstancedMesh(geoOf(raw[f][j], sm), mats[j], MAX); im.setColorAt(0, _c); im.count = 0; im.castShadow = !LITE; /* LITE (Intel, touch) skips the swarm's shadow pass */ im.frustumCulled = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); S.add(im); return im }));
  /* the fall, baked the same way: shot aliens drop, lie there, then melt into the ground */
  const fall = gltf.animations.find(a => /fall/i.test(a.name));
  if (fall) { mixer.stopAllAction(); const act = mixer.clipAction(fall); act.setLoop(THREE.LoopOnce, 1); act.clampWhenFinished = true; act.play();
    const dm = mats.map(m => melt(m.clone()));
    for (let f = 0; f < DFR; f++) { mixer.setTime(fall.duration * 0.999 * f / (DFR - 1)); root.updateMatrixWorld(true);
      dframes.push(skinned.map((sm, j) => { sm.skeleton.update(); const pos = sm.geometry.attributes.position, out = new Float32Array(pos.count * 3);
        for (let i = 0; i < pos.count; i++) { _v.fromBufferAttribute(pos, i); sm.applyBoneTransform(i, _v); _v.applyMatrix4(sm.matrixWorld); out[i * 3] = _v.x; out[i * 3 + 1] = _v.y; out[i * 3 + 2] = _v.z }
        const g = geoOf(out, sm); g.setAttribute('aMelt', new THREE.InstancedBufferAttribute(new Float32Array(DMAX), 1).setUsage(THREE.DynamicDrawUsage));
        const im = new THREE.InstancedMesh(g, dm[j], DMAX); im.setColorAt(0, _c); im.count = 0; im.castShadow = false; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); S.add(im); return im })) } }
  mixer.stopAllAction(); ready = true;
}

/* green light round the edges, added in the alien's own shader */
const RIM = '#include <emissivemap_fragment>\n  { float rm = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.6); totalEmissiveRadiance += vec3(0.22, 0.95, 0.12) * rm * 0.6; }';
function rim(m) { if (m.emissive) m.emissive.setRGB(0, 0, 0); m.metalness = Math.min(m.metalness, 0.3);
  m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', RIM) }; m.customProgramCacheKey = () => 'alien-rim'; return m }
/* bodies: the same skin, breaking up grain by grain as aMelt goes from 0 to 1 while the body sinks */
function melt(m) {
  m.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float aMelt; varying float vMelt;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vMelt = aMelt;');
    sh.fragmentShader = 'varying float vMelt;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n  if (vMelt > 0.0 && fract(sin(dot(floor(gl_FragCoord.xy * 0.5), vec2(12.9898, 78.233))) * 43758.5453) < vMelt) discard;\n  diffuseColor.rgb *= 1.0 - 0.6 * vMelt;');
  }; m.customProgramCacheKey = () => 'alien-melt'; return m }

const bodies = [], LIE = 2.6, SINK = 1.6;
export function dropCorpse(e) { if (!dframes.length) return; if (bodies.length >= DMAX) bodies.shift();
  bodies.push({ x: e.x, z: e.z, yaw: e.yaw, t: 0, c: e.tint }); const old = bodies.length - DKEEP; if (old > 0) for (let i = 0; i < old; i++) bodies[i].t = Math.max(bodies[i].t, LIE) }
export function clearCorpses() { bodies.length = 0; for (const f of dframes) for (const im of f) im.count = 0 }
const dc = new Int32Array(DFR);
export function stepCorpses(dt) {
  if (!dframes.length) return; dc.fill(0);
  for (let i = bodies.length - 1; i >= 0; i--) if ((bodies[i].t += dt) > LIE + SINK) bodies.splice(i, 1);
  for (const b of bodies) { const f = Math.min(DFR - 1, Math.floor(b.t / 0.85 * DFR)), k = Math.max(0, (b.t - LIE) / SINK), n = dc[f]++;
    _q.setFromAxisAngle(_up, b.yaw); _p.set(b.x, -1.3 * k * k, b.z); _m.compose(_p, _q, _s);
    for (const im of dframes[f]) { im.setMatrixAt(n, _m); im.setColorAt(n, b.c); im.geometry.attributes.aMelt.array[n] = k } }
  for (let f = 0; f < DFR; f++) for (const im of dframes[f]) { const had = im.count; im.count = dc[f]; if (!dc[f] && !had) continue;
    im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.geometry.attributes.aMelt.needsUpdate = true }
}

// alien stats: one or two gun hits, quick; holds a ring 10-14 units out and shoots plasma
export const ALIEN = { f: 'alien', hp: 22, sp: 9, r: 1.1, h: H, score: 10, dmg: 5, boom: 0.3 };
export function makeAlien(x, z) {
  return { kind: 'alien', sw: true, k: ALIEN, x, z, vx: 0, vz: 0, yaw: 0, hp: ALIEN.hp, max: ALIEN.hp, r: ALIEN.r, alive: true, hh: H, fly: 0,
    ring: rnd(10, 14), phase: Math.random(), rate: rnd(0.9, 1.15), kx: 0, kz: 0, aggro: 0, hitT: 0, leave: false, deadT: 0, cd: 0, tint: TINTS[(Math.random() * TINTS.length) | 0], side: Math.random() < 0.5 ? -1 : 1 };
}

// move one alien: run at the mech, keep apart from neighbours, slide round buildings
export function stepAlien(e, dt, P, pushOut, grid) {
  let tx = P.x, tz = P.z; if (e.leave) { tx = e.x * 4; tz = e.z * 4 }
  let dx = tx - e.x, dz = tz - e.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
  // separation from nearby aliens (grid cell lookup)
  let sx = 0, sz = 0; const c = grid.near(e.x, e.z);
  for (const o of c) { if (o === e) continue; const ox = e.x - o.x, oz = e.z - o.z, dd = ox * ox + oz * oz; if (dd < 6.25 && dd > 1e-4) { const w = (2.5 - Math.sqrt(dd)) / 2.5; sx += ox * w; sz += oz * w } }
  const sp = e.k.sp * (e.leave ? 1.6 : 1), want = d < e.ring && !e.leave ? 0 : sp, kk = 1 - Math.exp(-dt * 6);
  e.vx += ((dx * want + sx * 3) - e.vx) * kk; e.vz += ((dz * want + sz * 3) - e.vz) * kk;
  e.x += (e.vx + e.kx) * dt; e.z += (e.vz + e.kz) * dt; e.kx *= Math.exp(-dt * 6); e.kz *= Math.exp(-dt * 6);
  if (!e.leave) pushOut(e, e.r);
  const v = Math.hypot(e.vx, e.vz); if (v > 0.5) e.yaw = Math.atan2(e.vx, e.vz);
  e.phase = (e.phase + dt * e.rate * (0.35 + v / 9)) % 1;
  return d;
}

// spatial grid so separation stays cheap with hundreds of aliens
export function makeGrid(cell = 6) {
  const m = new Map(), key = (x, z) => ((Math.floor(x / cell) + 512) << 10) | (Math.floor(z / cell) + 512), out = [];
  return {
    build(list) { m.clear(); for (const e of list) { if (!e.sw || !e.alive) continue; const k = key(e.x, e.z); let a = m.get(k); if (!a) m.set(k, a = []); a.push(e) } },
    near(x, z) { out.length = 0; const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const a = m.get(((cx + i + 512) << 10) | (cz + j + 512)); if (a) for (const e of a) out.push(e) } return out }
  };
}

// draw: sort living aliens into their run frame's InstancedMesh
const cnt = new Int32Array(FR);
export function drawSwarm(list) {
  if (!ready) return; cnt.fill(0);
  for (const e of list) { if (!e.sw || !e.alive) continue; const f = Math.floor(e.phase * FR) % FR; if (cnt[f] >= MAX) continue;
    _q.setFromAxisAngle(_up, e.yaw); _p.set(e.x, 0, e.z); _m.compose(_p, _q, _s);
    for (const im of frames[f]) { im.setMatrixAt(cnt[f], _m); im.setColorAt(cnt[f], e.tint) } cnt[f]++ }
  for (let f = 0; f < FR; f++) for (const im of frames[f]) { im.count = cnt[f]; im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true }
}
export function swarmCount(list) { let n = 0; for (const e of list) if (e.sw && e.alive) n++; return n }
export { ARENA };
