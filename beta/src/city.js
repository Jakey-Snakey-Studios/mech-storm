// The city: streets, block pads, destructible buildings grouped into four wards, a skyline beyond the ring road.
// Buildings take damage, catch fire below 60 %, lose chunks to heavy hits (smash.js), and below 0 break apart,
// topple away from the last hit and leave rubble.
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { THREE, R, S, TOUCH, LITE, PHONE, rnd, clamp, load, opt, tex, fit, glowTex, BLOCK, ROAD, PITCH, ARENA, shake } from './core.js';
import { FX, collapseFX, burn, explosion, dust } from './fx.js';
import { snd } from './audio.js';
import { CHUNK, loadRubble } from './rubble.js';
import { createLight } from '../lib/jss-light.js';
import { smashHit, smashCollapse, stepSmash, dropSmash, prewarm, SMASH } from './smash.js';

export const WARDS = [
  { name: 'Old Quarter', hp: 1, max: 0, cur: 0, lost: false },
  { name: 'Midtown', hp: 1, max: 0, cur: 0, lost: false },
  { name: 'Riverside', hp: 1, max: 0, cur: 0, lost: false },
  { name: 'Foundry', hp: 1, max: 0, cur: 0, lost: false },
];
export const wardOf = (x, z) => (x > 0 ? 1 : 0) + (z > 0 ? 2 : 0);
export const B = [];          // every destructible building
export const CITY = { collateral: 0, fallen: 0, burning: 0 };

// building catalogue: lot = 1 (20 m square) or 2 (44 x 20 m), h = target height (the model is scaled to fit its lot too)
const CAT = {
  kitL: { f: 'kit/building_large_2.glb', lot: 1, h: 30 },
  kitM: { f: 'kit/building_medium_2_001.glb', lot: 1, h: 27 },
  kitS: { f: 'kit/building_small_1.glb', lot: 1, h: 19 },
  oldapt: { f: 'city/oldapt.glb', lot: 1, h: 22 },
  tower: { f: 'city/atlanta.glb', lot: 1, h: 64 },
  chicago: { f: 'city/chicago.glb', lot: 2, h: 26 },
  modapt: { f: 'city/modapt.glb', lot: 2, h: 15 },
  soviet: { f: 'city/soviet.glb', lot: 2, h: 30, skip: PHONE },
};
const M = {};

export async function loadCity() {
  await Promise.all(Object.entries(CAT).filter(([, c]) => !c.skip).map(([k, c]) => opt('assets/' + c.f).then(g => { if (g) M[k] = g.scene })));
  const [sky, planter, bollard, barrier] = await Promise.all([opt('assets/city/nightsky.glb'), opt('assets/kit/prop_planter_single.glb'), opt('assets/kit/prop_bollard.glb'), opt('assets/kit/barrier.glb')]);
  M.barrier = barrier && barrier.scene; M.sky = sky && sky.scene; M.planter = planter && planter.scene; M.bollard = bollard && bollard.scene;
}

// ---------- ground ----------
function ground() {
  const asph = new THREE.MeshStandardMaterial({ map: tex('asphalt', [70, 70]), roughness: 0.95, color: 0x8a8a8a });
  const g = new THREE.Mesh(new THREE.PlaneGeometry(840, 840).rotateX(-Math.PI / 2), asph); g.receiveShadow = true; S.add(g);
  // raised block pads (pavement), one instanced draw
  const pave = new THREE.MeshStandardMaterial({ map: tex('pavement', [7, 7]), roughness: 0.9, color: 0xb0aca4 });
  const pads = [];
  for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) pads.push([(i + 0.5) * PITCH, (j + 0.5) * PITCH]);
  const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(BLOCK, 0.35, BLOCK).translate(0, 0.175, 0), pave, pads.length);
  const o = new THREE.Object3D(); pads.forEach(([x, z], i) => { o.position.set(x, 0, z); o.updateMatrix(); pm.setMatrixAt(i, o.matrix) }); pm.receiveShadow = true; S.add(pm);
  // lane dashes and stop lines
  const dash = [], line = new THREE.MeshBasicMaterial({ color: 0xd9d2bd, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  for (let r = -5; r <= 5; r++) { const c = r * PITCH;
    for (let s = -5 * PITCH; s < 5 * PITCH; s += 8) { const m = ((s % PITCH) + PITCH) % PITCH; if (m < ROAD / 2 + 2 || m > PITCH - ROAD / 2 - 2) continue; dash.push([c, s, 0], [s, c, 1]) } }
  const dm = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.35, 3.6).rotateX(-Math.PI / 2), line, dash.length);
  dash.forEach(([x, z, r], i) => { o.position.set(x, 0.04, z); o.rotation.set(0, r ? Math.PI / 2 : 0, 0); o.updateMatrix(); dm.setMatrixAt(i, o.matrix) }); dm.renderOrder = 1; S.add(dm);
  // street furniture along the kerbs: planters and bollards (instanced)
  const put = (src, list) => { if (!src) return; src.updateMatrixWorld(true); src.traverse(n => { if (!n.isMesh) return;
    const im = new THREE.InstancedMesh(n.geometry, n.material, list.length); list.forEach(([x, z, s], i) => { o.position.set(x, 0.36, z); o.rotation.set(0, 0, 0); o.scale.setScalar(s); o.updateMatrix(); im.setMatrixAt(i, o.matrix.clone().multiply(n.matrixWorld)) });
    im.castShadow = !TOUCH; S.add(im) }) };
  const pl = [], bo = [];
  for (let i = -2; i < 2; i++) for (let j = -2; j < 2; j++) { const cx = (i + 0.5) * PITCH, cz = (j + 0.5) * PITCH, e = BLOCK / 2 - 1.4;
    for (let k = -1; k <= 1; k += 2) { pl.push([cx + k * 8, cz + e, 1.6], [cx + k * 8, cz - e, 1.6], [cx + e, cz + k * 8, 1.6], [cx - e, cz + k * 8, 1.6]);
      for (let t = -18; t <= 18; t += 6) bo.push([cx + t, cz + e * k, 1.8]) } }
  put(M.planter, pl); put(M.bollard, bo);
}

// ---------- lights: low warm sun through haze, cold sky fill ----------
export const SUN = new THREE.DirectionalLight(0xffc48a, 2.6);
/* a real sunset sky (Poly Haven, CC0) for metal and glass to reflect. Without it the mechs' metal has only the sun to show and goes black. Full tier only */
async function sky() {
  if (LITE) return;
  try { const h = await new RGBELoader().loadAsync('assets/tex/sunset.hdr'); h.mapping = THREE.EquirectangularReflectionMapping;
    const pm = new THREE.PMREMGenerator(R); S.environment = pm.fromEquirectangular(h).texture; S.environmentIntensity = 0.55; S.environmentRotation.y = 0.9; HEMI.intensity = 0.8; h.dispose(); pm.dispose();
  } catch (e) { console.warn('no sky, plain fill light kept', e) }
}
const HEMI = new THREE.HemisphereLight(0x8fb0d8, 0x2a2420, 1.25);
function lights() {
  S.add(HEMI);
  SUN.position.set(-60, 70, 40); SUN.castShadow = true; const sz = LITE ? 90 : 120;
  Object.assign(SUN.shadow.camera, { left: -sz, right: sz, top: sz, bottom: -sz, near: 1, far: 320 }); SUN.shadow.camera.updateProjectionMatrix();
  SUN.shadow.mapSize.set(LITE ? 1024 : 4096, LITE ? 1024 : 4096); SUN.shadow.bias = -0.0008; SUN.shadow.normalBias = 0.6;
  S.add(SUN); S.add(SUN.target);
}
/* the shadow box follows the camera in whole shadow-pixels, so shadow edges hold still while it moves (?light=0 = the old free slide) */
const LT = createLight({ S, base: 'assets/light/', lite: LITE, use: [], flashes: 0 });
SUN.userData.jssOff = new THREE.Vector3(-60, 90, 45);
export function followSun(x, z) { LT.snap(SUN, x, 0, z); }

// ---------- buildings ----------
function place(kind, x, z, yaw, lotW, lotD, ward, solid = true) {
  const src = M[kind]; if (!src) return null;
  const c = CAT[kind] || { h: 40 };
  const m = src.clone(true);
  const g = fit(m, { h: c.h, yaw });
  // shrink to fit the lot
  const sz = g.userData.size, fw = Math.abs(Math.cos(yaw)) > 0.5 ? sz.x : sz.z, fd = Math.abs(Math.cos(yaw)) > 0.5 ? sz.z : sz.x;
  const k = Math.min(1, lotW / fw, lotD / fd); g.scale.setScalar(k);
  g.position.set(x, 0.36, z); S.add(g); // 1 cm above the pavement: a model's own base plate would flicker against it (z-fighting, worst on iPad)
  const mats = [];
  g.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = !LITE; if (solid) { n.material = n.material.clone(); mats.push(n.material) } } });
  g.updateMatrixWorld(true);
  const bx = new THREE.Box3().setFromObject(g);
  if (!solid) return g;
  const h = bx.max.y, max = 500 + h * 38 + (bx.max.x - bx.min.x) * (bx.max.z - bx.min.z) * 0.6;
  const b = { g, kind, x0: bx.min.x, x1: bx.max.x, z0: bx.min.z, z1: bx.max.z, cx: (bx.min.x + bx.max.x) / 2, cz: (bx.min.z + bx.max.z) / 2, w: bx.max.x - bx.min.x, d: bx.max.z - bx.min.z, h,
    hp: max, max, ward, mats, op: 1, alive: true, fall: -1, fires: [], tilt: [rnd(-1, 1), rnd(-1, 1)], hitT: 0, src, hW: c.h * k, lastHit: null };
  B.push(b); WARDS[ward].max += max; return b;
}
function buildCity() {
  // a fixed pattern per block so every game is the same city (16 blocks, each with a mix)
  const SINGLE = ['kitL', 'kitM', 'kitS', 'oldapt', 'kitM', 'kitL', 'oldapt', 'kitS'];
  const DOUBLE = ['chicago', 'modapt', 'soviet', 'chicago'];
  let n = 0;
  for (let i = -2; i < 2; i++) for (let j = -2; j < 2; j++) {
    const cx = (i + 0.5) * PITCH, cz = (j + 0.5) * PITCH, ward = wardOf(cx, cz), seed = (i + 2) * 4 + (j + 2);
    const tower = seed === 0 || seed === 7 || seed === 9 || seed === 14; // one landmark tower per ward
    for (const side of [-1, 1]) {
      const oz = side * 11, useDouble = !tower && (seed + side + 2) % 3 === 0 && M[DOUBLE[(seed + n) % 4]];
      if (useDouble) { place(DOUBLE[(seed + n) % 4], cx, cz + oz, side > 0 ? 0 : Math.PI, 40, 18, ward); n++; continue }
      for (const sx of [-1, 1]) { let k = SINGLE[(seed * 3 + n++) % SINGLE.length]; if (tower && side < 0 && sx < 0) k = 'tower';
        place(k, cx + sx * 11, cz + oz, side > 0 ? 0 : Math.PI, 18, 18, ward) }
    }
  }
  for (const w of WARDS) w.cur = w.max;
  // skyline beyond the ring road: never destructible, fogged
  for (let i = -5; i < 5; i++) for (let j = -5; j < 5; j++) {
    const cx = (i + 0.5) * PITCH, cz = (j + 0.5) * PITCH; if (Math.max(Math.abs(cx), Math.abs(cz)) < 2.5 * PITCH || Math.max(Math.abs(cx), Math.abs(cz)) > 4.5 * PITCH) continue;
    if (TOUCH && ((i + j) & 1)) continue;
    const k = (i * 7 + j * 3 + 50) % 4;
    if (k === 0 && M.sky) { const g = fit(M.sky.clone(true), { len: 46 }); g.scale.y = 1.4 + ((i + j + 10) % 3) * 0.3; g.position.set(cx, 0, cz); S.add(g) }
    else place(k === 1 ? 'tower' : k === 2 ? 'kitL' : 'kitM', cx, cz, ((i + j) & 1) * Math.PI, 40, 40, 0, false);
  }
}
// ---------- the perimeter: a ring of giant concrete barriers past the ring road, with checkpoint gates on the
// three roads into each side (where the enemy comes in), hazard beacons on the gate posts ----------
const BEACONS = [];
function perimeter() {
  if (!M.barrier) return; let src = null; M.barrier.updateMatrixWorld(true); M.barrier.traverse(o => { if (o.isMesh && !src) src = o });
  const geo = src.geometry.clone().applyMatrix4(src.matrixWorld), mat = src.material.clone(); mat.color = new THREE.Color(0xa9a49a);
  const W = ARENA + 8, gates = [-PITCH, 0, PITCH], pieces = [];
  for (let side = 0; side < 4; side++) {
    const put = (s, n, sx, sy, sz, rot = 0) => { // s along the side, n outward from the wall line
      const ax = side & 1 ? 0 : 1, sg = side < 2 ? -1 : 1; let x, z, ry;
      if (ax) { x = s; z = sg * (W + n); ry = Math.PI / 2 } else { x = sg * (W + n); z = s; ry = 0 }
      pieces.push([x, z, ry + rot, sx, sy, sz]) };
    for (let s = -W; s <= W; s += 14) { if (gates.some(g => Math.abs(s - g) < 15)) continue; put(s, 0, 5, 10, 5) }
    for (const g of gates) { put(g - 16, 0, 6, 14, 2.4); put(g + 16, 0, 6, 14, 2.4); // tall gate posts
      for (const o of [-8, 0, 8]) put(g + o + (o ? 0 : 2), -3, 2.6, 2.6, 2.6, 0); for (const o of [-4, 4]) put(g + o, 4, 2.6, 2.6, 2.6, 0); // staggered checkpoint blocks
      for (const o of [-16, 16]) { const b = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff3818, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); b.scale.setScalar(5);
        const ax = side & 1 ? 0 : 1, sg = side < 2 ? -1 : 1; if (ax) b.position.set(g + o, 14.2, sg * W); else b.position.set(sg * W, 14.2, g + o); S.add(b); BEACONS.push(b) } }
  }
  const im = new THREE.InstancedMesh(geo, mat, pieces.length), o = new THREE.Object3D();
  pieces.forEach(([x, z, ry, sx, sy, sz], i) => { o.position.set(x, 0, z); o.rotation.set(0, ry, 0); o.scale.set(sx, sy, sz); o.updateMatrix(); im.setMatrixAt(i, o.matrix) });
  im.castShadow = !TOUCH; im.receiveShadow = true; S.add(im);
}
export async function initCity() { await Promise.all([loadCity(), loadRubble(), sky()]); ground(); lights(); buildCity(); perimeter();
  SMASH.blockers = B; const seen = new Set(); prewarm(B.filter(b => !seen.has(b.kind) && seen.add(b.kind)).map(b => [b.kind, b.src, b.hW])) }

// ---------- queries ----------
// ray (o + d t) against standing buildings' boxes; returns nearest {t, b} within maxT
export function rayCity(ox, oy, oz, dx, dy, dz, maxT) {
  let best = maxT, hit = null;
  for (const b of B) { if (!b.alive) continue;
    let t0 = 0, t1 = best;
    for (const [o, d, lo, hi] of [[ox, dx, b.x0, b.x1], [oy, dy, 0, b.h], [oz, dz, b.z0, b.z1]]) {
      if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) { t0 = 2; t1 = 1; break } continue }
      let a = (lo - o) / d, c = (hi - o) / d; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) break }
    if (t0 <= t1 && t0 < best) { best = t0; hit = b } }
  return hit ? { t: best, b: hit } : null;
}
export function inBuilding(x, y, z) { for (const b of B) if (b.alive && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && y < b.h) return b; return null }
// keep a body of radius r out of standing buildings and inside the playfield
export function pushOut(p, r) {
  for (const b of B) { if (!b.alive) continue;
    if (p.x < b.x0 - r || p.x > b.x1 + r || p.z < b.z0 - r || p.z > b.z1 + r) continue;
    const l = p.x - (b.x0 - r), rr = b.x1 + r - p.x, t = p.z - (b.z0 - r), bt = b.z1 + r - p.z, m = Math.min(l, rr, t, bt);
    if (m === l) p.x = b.x0 - r; else if (m === rr) p.x = b.x1 + r; else if (m === t) p.z = b.z0 - r; else p.z = b.z1 + r }
  p.x = clamp(p.x, -ARENA, ARENA); p.z = clamp(p.z, -ARENA, ARENA);
}
export function nearestBuilding(x, z, ward = -1) { let best = null, bd = 1e9;
  for (const b of B) { if (!b.alive || (ward >= 0 && b.ward !== ward)) continue; const d = Math.hypot(b.cx - x, b.cz - z); if (d < bd) { bd = d; best = b } } return best }
export const edgeDist = (b, x, z) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));

// ---------- damage and collapse ----------
export function hurtBuilding(b, dmg, byPlayer, x, y, z) {
  if (!b.alive || b.fall >= 0) return;
  if (byPlayer) { CITY.collateral += dmg; }
  b.hp -= dmg; b.hitT = 0.12; if (x !== undefined) b.lastHit = [x, z];
  if (x !== undefined && dmg >= 10 && b.hp > 0) smashHit(b, dmg, x, y, z); // heavy hits knock chunks out
  WARDS[b.ward].cur = Math.max(0, WARDS[b.ward].cur - Math.min(dmg, b.hp + dmg));
  // fires start where it was hit once it's badly hurt
  if (b.hp < b.max * 0.6 && b.fires.length < (LITE ? 2 : 3) && x !== undefined) { b.fires.push([x, clamp(y, 3, b.h - 2), z]); CITY.burning++ }
  if (b.hp <= 0) startCollapse(b, byPlayer);
}
export function splashCity(x, y, z, r, dmg, byPlayer) {
  for (const b of B) { if (!b.alive) continue; const d = Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1)); if (d > r || y > b.h + r) continue;
    hurtBuilding(b, dmg * (1 - d / r * 0.6), byPlayer, clamp(x, b.x0, b.x1), y, clamp(z, b.z0, b.z1)) }
}
function startCollapse(b, byPlayer) {
  b.fall = 0; b.alive = false; CITY.fallen++; CITY.burning -= b.fires.length; b.fires.length = 0;
  snd('collapse', { vol: 1, x: b.cx, z: b.cz, gap: 0.2 }); snd('glass', { vol: 0.5, x: b.cx, z: b.cz, delay: 0.4, gap: 0.2 }); snd('crumble', { vol: 0.6, x: b.cx, z: b.cz, delay: 1.2, gap: 0.2 });
  explosion(b.cx, b.h * 0.5, b.cz, 1.6, { debris: true }); b.pieces = smashCollapse(b);
  shake(0.5);
  if (CITY.onFall) CITY.onFall(b, byPlayer);
}
// rubble: real broken concrete, one instanced draw per chunk shape
let RUB, rubN = 0; const RCAP = 900; const ro = new THREE.Object3D(), rc = new THREE.Color();
function rubble(b) {
  if (!RUB) { const geo = CHUNK.geo.length ? CHUNK.geo : [new THREE.BoxGeometry(1, 1, 1)], m = new THREE.MeshStandardMaterial({ map: tex('concrete', [1, 1]), roughness: 1, flatShading: true });
    RUB = geo.map(g => { const im = new THREE.InstancedMesh(g, m, Math.ceil(RCAP / geo.length)); im.setColorAt(0, rc); im.count = 0; im.frustumCulled = false; im.castShadow = im.receiveShadow = true; S.add(im); return im }) }
  const n = LITE ? 18 : 44; /* big slabs low in the heap, smaller lumps scattered round it */
  for (let i = 0; i < n && rubN < RCAP; i++) { const im = RUB[rubN % RUB.length], big = i % 3 === 0, u = rnd(-0.5, 0.5), v = rnd(-0.5, 0.5), mid = 1 - Math.max(Math.abs(u), Math.abs(v)) * 1.4;
    ro.position.set(b.cx + u * b.w, rnd(0.2, 1.2) + mid * Math.min(6, b.h * 0.15), b.cz + v * b.d); ro.rotation.set(rnd(-.6, .6), rnd(0, 6), rnd(-.6, .6));
    if (big) ro.scale.set(rnd(2.5, 5), rnd(0.8, 2), rnd(2, 4)); else { const s = rnd(0.9, 2.6); ro.scale.set(s * rnd(0.8, 1.4), s * rnd(0.6, 1), s) }
    ro.updateMatrix(); const g = rnd(0.2, 0.4), w = rnd(0, 0.04); im.setMatrixAt(im.count, ro.matrix); im.setColorAt(im.count++, rc.setRGB(g + w, g, g - w)); rubN++ }
  for (const im of RUB) { im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true }
  FX.scorch.add(b.cx, b.cz, Math.max(b.w, b.d) * 1.2);
  b.smoke = 18;
}
export function clearRubble() { if (RUB) { for (const im of RUB) im.count = 0; rubN = 0 } FX.scorch.clear() }
let fireBudget = 0;
let bT = 0;
export function stepCity(dt) {
  bT += dt; const on = Math.sin(bT * 4.5) > 0.2; for (const b of BEACONS) b.material.opacity = on ? 1 : 0.12;
  fireBudget += dt * (LITE ? 40 : 70);
  for (const b of B) {
    if (b.hitT > 0) b.hitT -= dt;
    if (b.fall >= 0 && b.fall < 1) {
      b.fall = Math.min(1, b.fall + dt / 3.2); const k = b.fall * b.fall;
      if (b.pieces) { if (b.fall < 0.7) collapseFX(b, k); if (b.fall < 0.5 && Math.random() < 0.08) shake(0.12); // in pieces: smash.js moves them
        const done = stepSmash(b, dt);
        if (b.ch && b.ch.sink > 0 && !b.rubbled) { b.rubbled = true; rubble(b); dust(b.cx, b.cz, 3) } // the pile rises as the pieces crumble into it
        if (done) { b.fall = 1; dropSmash(b); b.g.visible = false; S.remove(b.g); if (!b.rubbled) { rubble(b); dust(b.cx, b.cz, 3) } } else b.fall = Math.min(b.fall, 0.99) }
      else { b.g.position.y = 0.36 - b.h * 1.02 * k; b.g.rotation.x = b.tilt[0] * 0.08 * k; b.g.rotation.z = b.tilt[1] * 0.08 * k;
        collapseFX(b, k); if (Math.random() < 0.08) shake(0.12);
        if (b.fall >= 1) { b.g.visible = false; S.remove(b.g); rubble(b); dust(b.cx, b.cz, 3) } }
    }
    else if (b.ch && b.alive) stepSmash(b, dt);
    if (b.smoke > 0) { b.smoke -= dt; if (Math.random() < dt * 4) FX.smoke.add({ x: b.cx + rnd(-b.w, b.w) * 0.3, y: 3, z: b.cz + rnd(-b.d, b.d) * 0.3, vx: 1.5, vy: rnd(3, 5), vz: rnd(-.5, .5), life: 5, s0: 5, s1: 14, c: [0.22, 0.21, 0.2], a0: 0.45, a1: 0, drag: 0.3, vr: rnd(-.2, .2), fade: 0.15 }) }
    for (const f of b.fires) if (fireBudget >= 1) { fireBudget -= 1; burn(f[0], f[1], f[2], 1.3) }
  }
  fireBudget = Math.min(fireBudget, 4);
  for (const w of WARDS) w.hp = w.max ? w.cur / w.max : 1;
}
// buildings standing between the camera and your mech fade to a ghost so you never lose sight of the fight
export function fadeOccluders(cx, cy, cz, px, pz, dt) {
  const py = 6, dx = px - cx, dy = py - cy, dz = pz - cz, L = Math.hypot(dx, dy, dz), ux = dx / L, uy = dy / L, uz = dz / L;
  for (const b of B) { if (!b.alive) continue;
    let t0 = 0, t1 = L - 4, hit = true;
    for (const [o, d, lo, hi] of [[cx, ux, b.x0 - 3, b.x1 + 3], [cy, uy, 0, b.h], [cz, uz, b.z0 - 3, b.z1 + 3]]) {
      if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) { hit = false; break } continue }
      let a = (lo - o) / d, c = (hi - o) / d; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) { hit = false; break } }
    const want = hit ? 0.22 : 1; if (Math.abs(b.op - want) < 0.01) continue;
    b.op += (want - b.op) * (1 - Math.exp(-dt * 8)); if (Math.abs(b.op - want) < 0.02) b.op = want;
    const tr = b.op < 0.99; for (const m of b.mats) { if (m.transparent !== tr) { m.transparent = tr; m.needsUpdate = true } m.opacity = b.op; m.depthWrite = b.op > 0.6 }
  }
}
export function resetWardsCheck() { for (const w of WARDS) w.lost = w.hp < 0.3 }
