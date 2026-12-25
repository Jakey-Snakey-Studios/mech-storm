// Building destruction. Each building kind is sliced once into a grid of chunks (columns x floors) and rigged like a
// skinned model, one bone per chunk, so a broken building is still one draw per material and keeps its shadows.
// A building swaps to its chunked copy the first time a heavy hit lands: hits knock out the chunks around the impact,
// anything left hanging drops, and when the building gives way it comes down in pieces that topple away from the
// last hit, tumble and bounce, then settle into the rubble pile.
import { THREE, TOUCH, LITE, rnd, clamp, shake, BLOCK, PITCH } from './core.js';
import { FX, dust } from './fx.js';
import { snd } from './audio.js';

const KITS = new Map(), _m = new THREE.Matrix4(), _n = new THREE.Matrix3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const CELL = LITE ? 7 : 5.6; // target chunk size in metres
export const SMASH = { chunked: 0, prep: {}, blockers: [] }; // blockers: the city's buildings (city.js fills it), so debris never passes through a neighbour
const PAD = 0.35; // block pads (pavement) stand this high above the road
const onPad = (x, z) => { const a = ((x % PITCH) + PITCH) % PITCH - PITCH / 2, c = ((z % PITCH) + PITCH) % PITCH - PITCH / 2; return Math.abs(a) < BLOCK / 2 && Math.abs(c) < BLOCK / 2 };

// ---------- slicing (once per building kind) ----------
function clipAxis(poly, ax, v, keepBelow, S) {
  const out = []; const n = poly.length; if (!n) return out;
  for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n], da = keepBelow ? v - a[ax] : a[ax] - v, db = keepBelow ? v - b[ax] : b[ax] - v;
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) { const t = da / (da - db), p = new Float32Array(S); for (let k = 0; k < S; k++) p[k] = a[k] + (b[k] - a[k]) * t; out.push(p) } }
  return out;
}
function kit(kind, src, hWorld) {
  let K = KITS.get(kind); if (K) return K; const t0 = performance.now();
  src.updateMatrixWorld(true);
  const inv = src.matrixWorld.clone().invert(), meshes = [], box = new THREE.Box3();
  src.traverse(o => { if (o.isMesh) meshes.push(o) });
  for (const o of meshes) { const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); box.union(g.boundingBox.clone().applyMatrix4(_m.multiplyMatrices(inv, o.matrixWorld))) }
  const size = box.getSize(new THREE.Vector3()), sc = hWorld / size.y;
  const nx = clamp(Math.round(size.x * sc / CELL), 2, 4), nz = clamp(Math.round(size.z * sc / CELL), 2, 4), ny = clamp(Math.round(hWorld / CELL), 3, LITE ? 9 : 12);
  const N = nx * ny * nz, dx = size.x / nx, dy = size.y / ny, dz = size.z / nz, lo = box.min;
  const cIdx = (ix, iy, iz) => ix + nx * (iz + nz * iy);
  const cbox = Array.from({ length: N }, () => new THREE.Box3());
  const parts = [];
  meshes.forEach((o, mi) => {
    const g = o.geometry, names = Object.keys(g.attributes).filter(k => !/^skin/.test(k)), lay = []; let S = 0;
    for (const k of ['position', ...names.filter(k => k !== 'position')]) { lay.push({ k, n: g.attributes[k].itemSize, o: S }); S += g.attributes[k].itemSize }
    const M4 = _m.multiplyMatrices(inv, o.matrixWorld).clone(), N3 = new THREE.Matrix3().getNormalMatrix(M4);
    const cnt = g.attributes.position.count, V = new Float32Array(cnt * S);
    for (const L of lay) { const a = g.attributes[L.k]; for (let i = 0; i < cnt; i++) for (let c = 0; c < L.n; c++) V[i * S + L.o + c] = a.getComponent(i, c) }
    for (let i = 0; i < cnt; i++) { const b = i * S; _v.set(V[b], V[b + 1], V[b + 2]).applyMatrix4(M4); V[b] = _v.x; V[b + 1] = _v.y; V[b + 2] = _v.z;
      for (const L of lay) if (L.k === 'normal' || L.k === 'tangent') { const q = b + L.o; _v.set(V[q], V[q + 1], V[q + 2]).applyMatrix3(N3).normalize(); V[q] = _v.x; V[q + 1] = _v.y; V[q + 2] = _v.z } }
    const out = Array.from({ length: N }, () => []); const idx = g.index ? g.index.array : null, tn = (idx ? idx.length : cnt) / 3;
    const cell = (p, ax, d, n) => clamp(Math.floor((p - lo.getComponent(ax)) / d), 0, n - 1);
    for (let t = 0; t < tn; t++) {
      const tri = [0, 1, 2].map(j => { const vi = idx ? idx[t * 3 + j] : t * 3 + j; return V.subarray(vi * S, vi * S + S) });
      const r = [[0, dx, nx], [1, dy, ny], [2, dz, nz]].map(([ax, d, n]) => { const c = tri.map(p => cell(p[ax], ax, d, n)); return [Math.min(...c), Math.max(...c)] });
      for (let iy = r[1][0]; iy <= r[1][1]; iy++) for (let iz = r[2][0]; iz <= r[2][1]; iz++) for (let ix = r[0][0]; ix <= r[0][1]; ix++) {
        let poly = tri;
        if (r[0][0] !== r[0][1] || r[1][0] !== r[1][1] || r[2][0] !== r[2][1]) {
          for (const [ax, i, d, n] of [[0, ix, dx, nx], [1, iy, dy, ny], [2, iz, dz, nz]]) { const a = lo.getComponent(ax) + i * d;
            if (i > 0) poly = clipAxis(poly, ax, a, false, S); if (i < n - 1) poly = clipAxis(poly, ax, a + d, true, S); if (poly.length < 3) break }
          if (poly.length < 3) continue }
        const c = cIdx(ix, iy, iz), o2 = out[c];
        for (let k = 1; k < poly.length - 1; k++) for (const p of [poly[0], poly[k], poly[k + 1]]) { o2.push(p); cbox[c].expandByPoint(_v.set(p[0], p[1], p[2])) }
      }
    }
    let nv = 0; for (const a of out) nv += a.length; if (!nv) return;
    const geo = new THREE.BufferGeometry(), arrs = lay.map(L => new Float32Array(nv * L.n)), si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4);
    let w = 0; out.forEach((a, c) => { for (const p of a) { lay.forEach((L, li) => { for (let k = 0; k < L.n; k++) arrs[li][w * L.n + k] = p[L.o + k] }); si[w * 4] = c; sw[w * 4] = 1; w++ } });
    lay.forEach((L, li) => { geo.setAttribute(L.k, new THREE.BufferAttribute(arrs[li], L.n)) });
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    parts.push({ mi, geo });
  });
  const cells = cbox.map((b, c) => { const iy = Math.floor(c / (nx * nz)), r = c - iy * nx * nz, iz = Math.floor(r / nx), ix = r - iz * nx;
    return { ix, iy, iz, has: !b.isEmpty(), c: b.isEmpty() ? new THREE.Vector3() : b.getCenter(new THREE.Vector3()), hh: b.isEmpty() ? 0 : (b.max.y - b.min.y) / 2, hw: b.isEmpty() ? 0 : Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2 } });
  K = { nx, ny, nz, N, cells, parts, ground: box.min.y, ctr: box.getCenter(new THREE.Vector3()), cIdx };
  KITS.set(kind, K); SMASH.prep[kind] = { ms: Math.round(performance.now() - t0), chunks: cells.filter(c => c.has).length, tris: parts.reduce((a, p) => a + p.geo.attributes.position.count / 3, 0) }; return K;
}
// slice every kind while the game boots (one kind per tick), so the first hit never stalls a fight
export function prewarm(list) { let i = 0; const next = () => { if (i >= list.length) return; const [k, src, h] = list[i++]; kit(k, src, h); setTimeout(next, 30) }; setTimeout(next, 0) }

// broken faces show the dark inside of the building
function patch(mat) {
  if (mat.userData.smash) return; mat.userData.smash = 1; mat.side = THREE.DoubleSide;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (s, r) => { if (prev) prev.call(mat, s, r); s.fragmentShader = s.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragDepth = gl_FragCoord.z + (gl_FrontFacing ? 0.0 : 0.00005);   /* inside faces sit a hand behind outside ones: where a model has both on the same spot they flickered as black streaks */\n  if (!gl_FrontFacing) gl_FragColor.rgb *= 0.2;') };
  mat.customProgramCacheKey = () => 'smash'; mat.needsUpdate = true;
}

// ---------- a building's chunked copy ----------
export function chunkify(b) {
  if (b.ch) return b.ch; if (!b.src) return null;
  const K = kit(b.kind, b.src, b.hW), m = b.g.children[0].children[0];
  const orig = []; m.traverse(o => { if (o.isMesh) orig.push(o) });
  const bones = K.cells.map(c => { const bn = new THREE.Bone(); bn.position.copy(c.c); m.add(bn); return bn });
  m.updateMatrixWorld(true); const sk = new THREE.Skeleton(bones), meshes = [];
  for (const p of K.parts) { const om = orig[p.mi]; if (!om) continue; const mat = om.material; patch(mat);
    const sm = new THREE.SkinnedMesh(p.geo, mat); sm.castShadow = om.castShadow; sm.receiveShadow = om.receiveShadow; sm.frustumCulled = false;
    m.add(sm); sm.updateMatrixWorld(true); sm.bind(sk); om.visible = false; meshes.push(sm) }
  const sc = m.matrixWorld.getMaxScaleOnAxis(), N = K.N, gy = _v.set(0, K.ground, 0).applyMatrix4(m.matrixWorld).y;
  const near = SMASH.blockers.filter(o => o !== b && o.x1 > b.x0 - 40 && o.x0 < b.x1 + 40 && o.z1 > b.z0 - 40 && o.z0 < b.z1 + 40);
  const st = new Uint8Array(N); K.cells.forEach((c, i) => { if (!c.has) st[i] = 4 }); // 0 standing, 1 flying, 2 resting, 3 gone, 4 never there
  const ch = b.ch = { K, m, bones, sk, meshes, orig, sc, st, dmg: new Float32Array(N), v: K.cells.map(() => new THREE.Vector3()), w: K.cells.map(() => new THREE.Vector3()),
    delay: new Float32Array(N), still: new Float32Array(N), age: new Float32Array(N), gy, near, _p: new THREE.Vector3(), thr: b.max / Math.max(8, K.cells.filter(c => c.has).length) * 2.6, active: 0, puffT: 0, done: false, t: 0 };
  SMASH.chunked++; return ch;
}
const local = (ch, x, y, z) => ch.m.worldToLocal(_v.set(x, y, z));
const world = (ch, p) => _v.copy(p).applyMatrix4(ch.m.matrixWorld);
function launch(ch, i, vx, vy, vz, spin) {
  if (ch.st[i] !== 0) return; ch.st[i] = 1; ch.v[i].set(vx, vy, vz).divideScalar(ch.sc); ch.w[i].set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(spin); ch.still[i] = 0; ch.age[i] = 0; ch.active++; ch.calm = 0;
}
// chunks with nothing under them and little holding them sideways drop
function settle(ch) {
  const { K, st } = ch; let moved = true, n = 0;
  while (moved && n++ < 12) { moved = false;
    for (let i = 0; i < K.N; i++) { const c = K.cells[i]; if (st[i] !== 0 || c.iy === 0) continue;
      const below = st[K.cIdx(c.ix, c.iy - 1, c.iz)]; if (below === 0 || below === 4) continue;
      let side = 0; for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = c.ix + ax, z = c.iz + az; if (x < 0 || z < 0 || x >= K.nx || z >= K.nz) continue; if (st[K.cIdx(x, c.iy, z)] === 0) side++ }
      if (side < 2) { launch(ch, i, rnd(-1.5, 1.5), rnd(-1, 0.5), rnd(-1.5, 1.5), 1.2); moved = true } } }
}
// a heavy hit at a point on the building: knock out the chunks around it
export function smashHit(b, dmg, x, y, z) {
  const ch = chunkify(b); if (!ch) return;
  const p = local(ch, x, y, z).clone(), r = clamp(1.4 + dmg * 0.02, 1.4, 5) / ch.sc, { K } = ch; let broke = 0;
  for (let i = 0; i < K.N; i++) { if (ch.st[i] !== 0) continue; const c = K.cells[i], d = c.c.distanceTo(p); if (d > r + c.hw) continue;
    ch.dmg[i] += dmg * clamp(1 - (d - c.hw) / r, 0.25, 1);
    if (ch.dmg[i] > ch.thr) { const o = _v.subVectors(c.c, K.ctr).setY(0).normalize(), q = c.c.clone().sub(p).setY(0).normalize();
      launch(ch, i, (o.x + q.x) * rnd(2.5, 6), rnd(1, 4), (o.z + q.z) * rnd(2.5, 6), 2.5); broke++ } }
  if (broke) { settle(ch); const wp = world(ch, p); dust(wp.x, wp.z, 0.8); if (Math.random() < 0.5) snd('crumble', { vol: 0.35, x: wp.x, z: wp.z, gap: 0.25 }) }
}
// the building gives way: the base fails first, the upper floors topple away from the last hit
export function smashCollapse(b) {
  const ch = chunkify(b); if (!ch) return false; const { K } = ch;
  let dx = b.cx - (b.lastHit ? b.lastHit[0] : b.cx + rnd(-1, 1)), dz = b.cz - (b.lastHit ? b.lastHit[1] : b.cz + rnd(-1, 1)); const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
  // world direction into the model's space (the model only turns about y)
  const o = ch.m.localToWorld(K.ctr.clone()), t = ch.m.worldToLocal(o.clone().add(_v.set(dx, 0, dz))).sub(K.ctr).setY(0).normalize();
  const tip = K.cells.reduce((a, c) => Math.max(a, c.iy), 0) || 1;
  for (let i = 0; i < K.N; i++) { if (ch.st[i] !== 0) continue; const c = K.cells[i], f = c.iy / tip;
    ch.delay[i] = f * 0.55 + rnd(0, 0.12);
    launch(ch, i, 0, 0, 0, 0); const sp = Math.pow(f, 1.4) * rnd(5, 10) / ch.sc;
    ch.v[i].set(t.x * sp + rnd(-1, 1) / ch.sc, -rnd(0, 2) / ch.sc, t.z * sp + rnd(-1, 1) / ch.sc);
    // spin about the axis across the fall, like a toppling slab
    ch.w[i].set(t.z, 0, -t.x).multiplyScalar(f * rnd(0.6, 1.6)).add(_v.set(rnd(-.4, .4), rnd(-.4, .4), rnd(-.4, .4))) }
  ch.collapse = true; ch.t = 0; return true;
}
// physics for flying chunks; returns true once a collapsed building has settled and sunk into its rubble
export function stepSmash(b, dt) {
  const ch = b.ch; if (!ch) return false; if (!ch.collapse && !ch.active) { ch.calm = (ch.calm || 0) + dt; if (ch.calm > 12) return false } const { K, st, bones, sc } = ch, G = 30 / sc, ground = K.ground;
  ch.t += dt; ch.puffT -= dt; let flying = 0;
  for (let i = 0; i < K.N; i++) { const s = st[i]; if (s !== 1 && s !== 2) continue; const bn = bones[i], c = K.cells[i];
    ch.age[i] += dt;
    if (s === 1) { if (ch.delay[i] > 0) { ch.delay[i] -= dt; flying++; continue }
      const v = ch.v[i], w = ch.w[i]; v.y -= G * dt; ch._p.copy(bn.position); bn.position.addScaledVector(v, dt);
      const pp = world(ch, ch._p), px = pp.x, pz = pp.z, wp = world(ch, bn.position), wx = wp.x, wy = wp.y, wz = wp.z;
      // a standing neighbour stops it (only when it arrives from outside): step back and bounce off the wall
      for (const o of ch.near) if (o.alive && wy < o.h && wx > o.x0 && wx < o.x1 && wz > o.z0 && wz < o.z1 && !(px > o.x0 && px < o.x1 && pz > o.z0 && pz < o.z1)) { bn.position.copy(ch._p); v.x *= -0.2; v.z *= -0.2; w.multiplyScalar(0.5); break }
      const a = w.length(); if (a > 1e-4) { _q.setFromAxisAngle(_v.copy(w).divideScalar(a), a * dt); bn.quaternion.premultiply(_q) }
      const floor = ground + ((onPad(wx, wz) ? PAD : 0) - ch.gy) / sc + c.hh * 0.55; // rests on the pavement or down on the road
      if (bn.position.y < floor) { bn.position.y = floor;
        if (v.y < -4 / sc) { const wp = world(ch, bn.position); if (ch.puffT <= 0) { ch.puffT = 0.08; dust(wp.x, wp.z, clamp(c.hh * sc / 3, 0.6, 1.8)); if (ch.collapse && Math.random() < 0.3) shake(0.04) }
          v.y *= -0.18; v.x *= 0.45; v.z *= 0.45; w.multiplyScalar(0.4) }
        else { v.y = 0; v.x *= Math.exp(-dt * 6); v.z *= Math.exp(-dt * 6); w.multiplyScalar(Math.exp(-dt * 6)) }
        if (v.lengthSq() < (0.6 / sc) ** 2) { ch.still[i] += dt; if (ch.still[i] > 0.4) { st[i] = 2; ch.active-- } } }
      if (ch.age[i] > 9) { st[i] = 2; ch.active-- }
      flying++ }
    else if (!ch.collapse && ch.age[i] > 8) { const k = Math.max(1e-4, 1 - (ch.age[i] - 8) / 1.5); bn.scale.setScalar(k); if (k <= 1e-4) st[i] = 3 } // loose debris crumbles away after a while (shrinks in place: sinking would cut through the pavement)
  }
  if (ch.collapse) { const settled = flying === 0 || ch.t > 7;
    if (settled) { ch.sink = (ch.sink || 0) + dt; const k = Math.max(1e-4, 1 - ch.sink / 1.6) ** 0.7;
      for (let i = 0; i < K.N; i++) if (st[i] === 1 || st[i] === 2) bones[i].scale.setScalar(k); // the pieces crumble into the rubble pile in place
      if (ch.sink > 1.6) return true } }
  return false;
}
// back to the whole model (after the rubble takes over, or when the city is rebuilt)
export function dropSmash(b) { const ch = b.ch; if (!ch) return; ch.sk.dispose(); for (const m of ch.meshes) m.removeFromParent(); for (const bn of ch.bones) bn.removeFromParent(); for (const o of ch.orig) o.visible = true; b.ch = null; b.pieces = false; SMASH.chunked-- }
