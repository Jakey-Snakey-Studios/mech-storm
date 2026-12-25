// Your mech, the enemy force and every projectile. Lasers are hitscan beams; missiles and rockets are real
// objects with smoke trails; artillery shells fall from the sky after a telegraph ring.
import { THREE, S, cam, TOUCH, PHONE, rnd, clamp, lerp, angDiff, load, fit, ARENA, PITCH, CLOCK, shake, hitStop, later } from './core.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { FX, beam, beamHit, muzzle, muzzleLight, tracer, trail, explosion, sparks, dust, ring, flash } from './fx.js';
import { rayCity, inBuilding, pushOut, hurtBuilding, splashCity, nearestBuilding, edgeDist, wardOf, WARDS, B } from './city.js';
import { snd } from './audio.js';
import { buildRig, stepWalker, kickTorso, resetWalker } from './walker.js';
import { bakeSwarm, stepAlien, makeGrid, drawSwarm, dropCorpse, stepCorpses, clearCorpses } from './swarm.js';
const GRID = makeGrid();

const MOD = {};
const KIND = {
  raider: { f: 'raider', walk: true, h: 6.2, hp: 70, sp: 10, r: 2.2, wpn: 'bolt', dmg: 9, cd: 1.0, range: 46, score: 100, boom: 0.8 },
  striker: { f: 'striker', walk: true, h: 8.5, hp: 170, sp: 7, r: 2.8, wpn: 'rockets', dmg: 22, cd: 4.2, range: 62, score: 250, boom: 1.1 },
  tank: { f: 'tank-light', len: 9, hp: 130, sp: 12, r: 3.6, wpn: 'shell', dmg: 26, cd: 2.2, range: 56, score: 200, boom: 1.1 },
  heavy: { f: 'tank-heavy', len: 13, hp: 340, sp: 5.5, r: 5.2, wpn: 'shell', dmg: 55, cd: 3.0, range: 62, score: 450, boom: 1.6, big: true },
  gunship: { f: 'gunship', len: 17, hp: 200, sp: 17, r: 6, wpn: 'gun', dmg: 5, cd: 2.6, range: 52, score: 400, fly: 24, boom: 1.4 },
  dropship: { f: 'dropship', len: 22, turn: Math.PI /* model's nose points -Z */, hp: 380, sp: 20, r: 8, wpn: null, score: 500, fly: 30, boom: 1.8 },
  elite: { f: 'elite', walk: true, h: 11.5, hp: 650, sp: 5.5, r: 3.6, wpn: 'beam', dmg: 34, cd: 5, range: 58, score: 900, boom: 1.6, big: true },
  boss: { f: 'warlord', walk: true, h: 19, hp: 4200, sp: 4.2, r: 7, wpn: 'boss', dmg: 40, cd: 3, range: 70, score: 6000, boom: 3, big: true },
};
export const U = { list: [], shots: [], missiles: [], strikes: [], bolts: [], crates: [], kills: 0, score: 0 };
const WRECK = new THREE.MeshStandardMaterial({ color: 0x141210, roughness: 1 });

export async function loadUnits() {
  const names = ['storm7', 'raider', 'striker', 'tank-light', 'tank-heavy', 'gunship', 'dropship', 'elite', 'warlord'];
  await Promise.all([...names.map(n => load('assets/m/' + n + '.glb', true).then(g => { MOD[n] = g; g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false;
      /* STORM-7's file has no metal map, so it loaded as solid rough metal and drew almost black: painted steel instead */
      if (n === 'storm7') { o.material.metalness = 0.35; o.material.roughness = 0.5 } } }) })),
    load('assets/m/alien.glb', true).then(bakeSwarm)]);
}
// our own mechs (raider, striker, elite, warlord): rigid parts on walker.js, like STORM-7; arms kick back when they fire
function makeWalker(f, h) {
  const W = buildRig(MOD[f].scene), g = fit(W.rig, { h }); S.add(g); W.scale = g.children[0].scale.x;
  W.arms = ['armL', 'armR'].map(n => W.torso.getObjectByName(n)).filter(Boolean).map(a => ({ a, z: a.position.z }));
  return { g, mixer: null, acts: {}, torso: null, cur: null, W };
}
function makeModel(f, o) {
  const src = MOD[f]; const rigged = src.animations.length > 0;
  const m = rigged ? skClone(src.scene) : src.scene.clone(true);
  const g = fit(m, o); S.add(g);
  let mixer = null, acts = {};
  if (rigged) { mixer = new THREE.AnimationMixer(m); for (const c of src.animations) acts[c.name] = mixer.clipAction(c) }
  let torso = null; m.traverse(n => { if (n.isBone && n.name === 'Torso') torso = n });
  return { g, mixer, acts, torso, cur: null };
}
function play(u, name, fade = 0.2, speed = 1) {
  const a = u.m.acts[name]; if (!a || u.m.cur === name) { if (a) a.timeScale = speed; return }
  const old = u.m.acts[u.m.cur]; a.reset().setEffectiveWeight(1).fadeIn(fade).play(); a.timeScale = speed; if (old) old.fadeOut(fade); u.m.cur = name;
}
function playOnce(u, name, speed = 1) { const a = u.m.acts[name]; if (!a) return; a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; play(u, name, 0.12, speed) }
// twist the torso bone about world up (mech torso twist), after the mixer has posed it
const _q = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);
function twist(bone, a) { if (!bone) return; bone.parent.getWorldQuaternion(_pq); _q.setFromAxisAngle(_up, a); bone.quaternion.premultiply(_pq.clone().invert().multiply(_q).multiply(_pq)) }

// ================= the player =================
export const P = { x: 0, z: 0, vx: 0, vz: 0, yaw: Math.PI, aim: Math.PI, hp: 1400, max: 1400, r: 4.2, alive: true,
  firing: false, aimX: 0, aimZ: -20, lock: null, laserT: 0, arm: 0, heat: 0, over: false,
  mslCd: 0, mslMax: 6.5, strCd: 0, strMax: 20, jmpCd: 0, jmpMax: 5.5, jump: null, hurtT: 0, stepT: 0, god: false,
  act: 1, extraMsl: 0, lzr: 1, reload: 1, gun: 'pulse', lnc: 'salvo', tur: null, own: {}, lockT: 0, lockE: null, lockGr: 0 };
export const BASE = { max: 1400, jmpMax: 5.5 };
export function spawnPlayer() {
  P.W = buildRig(MOD.storm7.scene); P.g = fit(P.W.rig, { h: 13 }); S.add(P.g); P.m = { g: P.g, mixer: null, acts: {}, cur: null };
  P.W.scale = P.g.children[0].scale.x; P.spd = 0; P.deadT = 0;
}
export function resetPlayer() {
  Object.assign(P, { max: BASE.max, jmpMax: BASE.jmpMax, act: 1, extraMsl: 0, lzr: 1, reload: 1, gun: 'pulse', lnc: 'salvo', tur: null, own: { pulse: 1, salvo: 1 }, lockT: 0, lockE: null, lockGr: 0 }); clearCrates(); U.bolts.length = 0; Object.assign(P, { x: 0, z: 18, vx: 0, vz: 0, yaw: Math.PI, aim: Math.PI, hp: P.max, alive: true, mslCd: 0, strCd: 0, jmpCd: 0, jump: null, heat: 0, over: false, lock: null });
  P.g.visible = true; P.g.position.set(0, 0, 18); P.g.rotation.y = P.yaw; P.spd = 0; P.deadT = 0; resetWalker(P.W); P.W.hips.position.copy(P.W.hip0); P.W.torso.rotation.set(0, 0, 0);
}
const LASER_RANGE = 72;
// weapon mount points in world space: arms (lasers), shoulders (missile pods)
function mount(side, up, fwd, lat, yaw = P.aim) { const s = Math.sin(yaw), c = Math.cos(yaw); return [P.x + s * fwd + c * lat * side, up + P.lift, P.z + c * fwd - s * lat * side] }
// pick the enemy nearest the aim line (aim assist): touch is more generous
export function aimAssist(x, z, dirX, dirZ, cone, range) {
  let best = null, bs = 1e9;
  for (const e of U.list) { if (!e.alive || e.kind === 'dropship' && e.fly > 26) continue; const dx = e.x - x, dz = e.z - z, d = Math.hypot(dx, dz); if (d > range || d < 1) continue;
    const a = Math.acos(clamp((dx * dirX + dz * dirZ) / d, -1, 1)); if (a > cone) continue; const s = a * 40 + d * 0.25; if (s < bs) { bs = s; best = e } }
  return best;
}
// legs are a tank chassis (turn slowly, walk only the way they face, throttle up and coast down);
// the torso is a turret on the pelvis that twists toward the aim within its arc and drags the legs past it
const MAXF = 10.5, MAXB = 5.5, LEG_TURN = TOUCH ? 1.75 : 1.5, TWIST = 2.6, ARC = 1.92;
function footfall(side, x, z) {
  if (!P.alive) return; snd('steps', { vol: 0.42, x, z, gap: 0.15, off: rnd(0, 6), dur: 0.5, det: 0.08, rate: 0.85 }); shake(0.07); dust(x, z, 0.7);
  if (Math.abs(P.spd) > 7) snd('hitstone', { vol: 0.12, x, z, gap: 0.2 });
  for (const e of U.list) if (e.alive && !e.fly && !e.k.big && Math.hypot(e.x - x, e.z - z) < e.r + 2.2) damage(e, 400, e.x, 1, e.z, true); // stomp
}
export function stepPlayer(dt, inp) {
  P.lift = 0;
  if (!P.alive) { P.deadT += dt; const W = P.W; W.hips.position.y = W.hip0.y - Math.min(0.22, P.deadT * 0.18); W.torso.rotation.x = Math.min(0.55, P.deadT * 0.5); W.hips.rotation.z = Math.min(0.2, P.deadT * 0.15); return }
  // ---- legs ----
  let mx = inp.mx, mz = inp.mz; const ml = Math.min(1, Math.hypot(mx, mz)); let thr = 0, prev = P.spd;
  if (P.jump) { const j = P.jump; j.t += dt / j.d; const k = Math.min(1, j.t);
    P.x = lerp(j.x0, j.x1, k); P.z = lerp(j.z0, j.z1, k); P.lift = Math.sin(k * Math.PI) * 13;
    for (const s of [-1, 1]) { const [fx, fy, fz] = mount(s, 1.2, -0.6, 1.4, P.yaw); FX.fire.add({ x: fx, y: fy, z: fz, vx: rnd(-1, 1), vy: -14, vz: rnd(-1, 1), life: 0.25, s0: 1.6, s1: 0.6, c: [1, 0.7, 0.4], a0: 1, a1: 0 }); if (Math.random() < 0.4) trail(fx, fy - 1, fz, 1.2) }
    if (k >= 1) land(); }
  else {
    if (ml > 0.2) { const want = Math.atan2(mx, mz); let d = angDiff(P.yaw, want); const back = Math.abs(d) > 2.05 && P.spd < 2;
      if (back) d = angDiff(P.yaw, want + Math.PI);
      P.yaw += clamp(d, -LEG_TURN * P.act * dt, LEG_TURN * P.act * dt);
      const al = Math.max(0, Math.cos(d)); thr = (back ? -MAXB : MAXF) * ml * al * al }
    P.spd += clamp(thr - P.spd, -dt * (thr === 0 ? 11 : 9), dt * 9);
    const pulse = Math.abs(P.spd) > 1 ? 0.8 + 0.4 * (P.W.pulse || 0) : 1, v = P.spd * pulse;
    const x0 = P.x, z0 = P.z; P.vx = Math.sin(P.yaw) * v; P.vz = Math.cos(P.yaw) * v; P.x += P.vx * dt; P.z += P.vz * dt; pushOut(P, P.r);
    const moved = Math.hypot(P.x - x0, P.z - z0); if (Math.abs(v) * dt > 0.05 && moved < Math.abs(v) * dt * 0.4) P.spd *= 0.6; // blocked: stall
  }
  const spd = Math.abs(P.spd);
  // ---- torso ----
  let dirX = inp.ax, dirZ = inp.az; const al = Math.hypot(dirX, dirZ);
  if (al > 0.1) { dirX /= al; dirZ /= al } else { dirX = Math.sin(P.aim); dirZ = Math.cos(P.aim) }
  const lock = (inp.firing || inp.assist) ? aimAssist(P.x, P.z, dirX, dirZ, TOUCH || inp.pad ? 0.42 : 0.2, LASER_RANGE + 5) : null; P.lock = lock;
  if (lock && (TOUCH || inp.pad)) { const dx = lock.x - P.x, dz = lock.z - P.z, d = Math.hypot(dx, dz); dirX = dx / d; dirZ = dz / d }
  const aiming = al > 0.1 || inp.firing || !!lock;
  const tw = aiming ? Math.atan2(dirX, dirZ) : P.yaw;
  P.aim += clamp(angDiff(P.aim, tw), -TWIST * P.act * dt * (aiming ? 1 : 0.5), TWIST * P.act * dt * (aiming ? 1 : 0.5));
  let twist = angDiff(P.yaw, P.aim);
  if (Math.abs(twist) > ARC) { if (spd < 2 && !P.jump) P.yaw += clamp(twist - Math.sign(twist) * ARC, -LEG_TURN * dt, LEG_TURN * dt); twist = clamp(angDiff(P.yaw, P.aim), -ARC, ARC); P.aim = P.yaw + twist }
  P.g.position.set(P.x, P.lift, P.z); P.g.rotation.y = P.yaw; P.g.updateMatrixWorld(true);
  stepWalker(P.W, dt, { speed: P.spd, scale: P.W.scale, stepLen: 6.2, airborne: !!P.jump, accel: (P.spd - prev) / Math.max(dt, 1e-3), onStep: footfall }, twist);
  // aim point on the ground, for missiles and artillery
  P.dirX = dirX; P.dirZ = dirZ;
  if (inp.aimPt && !TOUCH) { P.aimX = inp.aimPt[0]; P.aimZ = inp.aimPt[1] } else { P.aimX = P.x + dirX * 40; P.aimZ = P.z + dirZ * 40 }
  if (lock) { P.aimX = lock.x; P.aimZ = lock.z }
  // ---- lasers: twin pulse beams, alternating arms; heat builds and vents ----
  // ---- main guns (Void Ace bolts): alternating arm cannons, aimed at the target's lead point ----
  P.laserT -= dt; const gw = GUNS[P.gun];
  if (inp.firing && P.laserT <= 0) { P.laserT = gw.rof; P.arm ^= 1; fireGun(P.arm ? 1 : -1, inp) }
  // ---- missile lock: keep a target under the reticle to lock it ----
  if (P.lock && P.lock === P.lockE) { const was = P.lockT; P.lockT = Math.min(1.5, P.lockT + dt * 2.4); if (was < 1 && P.lockT >= 1) snd('lock', { vol: 0.45, gap: 0.2, dur: 0.5 }) }
  else if ((P.lockGr -= dt) <= 0 || !P.lockE || !P.lockE.alive) { P.lockT = 0; P.lockE = P.lock }
  if (P.lock) P.lockGr = 0.6;
  if (P.lockE && P.lockE.alive && P.lockT > 0) ring(P.lockE.x, P.lockE.z, P.lockE.r + 3 + (P.lockT < 1 ? (1 - P.lockT) * 6 : 0), 1, LOCKC[P.lockT >= 1 ? 1 : 0]);
  stepTurret(dt); stepCrates(dt);
  P.mslCd = Math.max(0, P.mslCd - dt); P.strCd = Math.max(0, P.strCd - dt); P.jmpCd = Math.max(0, P.jmpCd - dt); P.hurtT = Math.max(0, P.hurtT - dt);
  if (inp.missile) fireMissiles(); if (inp.strike) callStrike(); if (inp.jump) jumpJets(mx, mz);
  inp.missile = inp.strike = inp.jump = false;
}
export function addHeat() {}
// ================= weapons, after Void Ace =================
// Guns fire fast glowing bolts from alternating arm cannons. With a target under the reticle they go to its
// lead point, and about one in five streaks just past it at range, the way a real firefight looks.
// Each weapon has Mk I, II and III; crates dropped by heavy enemies bring new weapons or the next Mk.
export const GUNS = {
  pulse: { n: 'Pulse Laser', d: 'Balanced twin lasers', rof: 0.11, dmg: 12, v: 230, col: [1.6, 0.75, 0.3], w: 0.9, len: 7, snd: 'laser', rate: 1.1, vol: 0.3 },
  rapid: { n: 'Rapid Blaster', d: 'A stream of fast green bolts', rof: 0.055, dmg: 6.5, v: 260, col: [0.5, 1.6, 0.6], w: 0.6, len: 5, snd: 'laser2', rate: 1.4, vol: 0.22 },
  ion: { n: 'Ion Cannon', d: 'Jams machines: hits stall them', rof: 0.16, dmg: 13, v: 220, col: [0.5, 0.7, 1.9], w: 1.1, len: 7, snd: 'plasma', rate: 1.2, vol: 0.3, ion: 1 },
  mass: { n: 'Mass Driver', d: 'Heavy slugs that knock targets back', rof: 0.42, dmg: 62, v: 190, col: [1.7, 1.15, 0.5], w: 1.9, len: 9, snd: 'cannon', rate: 1.05, vol: 0.4, knock: 1 } };
export const LAUNCH = {
  salvo: { n: 'Missile Rack', d: '14 rockets, home on your lock', cd: 6.5 },
  swarm: { n: 'Swarm Pod', d: '24 mini rockets fan out and chase', cd: 7.5 },
  torp: { n: 'Torpedo', d: 'One huge rocket, levels a block', cd: 9 } };
export const TURRETS = {
  auto: { n: 'Auto-Turret', d: 'Shoulder gun fires at the nearest enemy' },
  pd: { n: 'Point Defense', d: 'Shoots down rockets and shells' } };
const MK = ['Mk I', 'Mk II', 'Mk III'], MK_MUL = [1, 1.3, 1.65];
export const wmk = k => MK_MUL[(P.own[k] || 1) - 1];
export const wname = k => (GUNS[k] || LAUNCH[k] || TURRETS[k]).n + ' ' + MK[(P.own[k] || 1) - 1];
const LOCKC = [new THREE.Color(0.35, 0.8, 1), new THREE.Color(1, 0.3, 0.2)];
function lead(t, x, y, z, v) { const d = Math.hypot(t.x - x, t.z - z), tof = d / v; return [t.x + t.vx * tof, (t.fly || 0) + t.hh * 0.55, t.z + t.vz * tof, d] }
function fireGun(side, inp) {
  const g = GUNS[P.gun], [ox, oy, oz] = mount(side, 7.4, 4.2, 5.4); kickTorso(P.W, g.knock ? 0.03 : 0.008);
  let t = P.lock; if (t && Math.abs(angDiff(P.aim, Math.atan2(t.x - P.x, t.z - P.z))) > 0.5) t = null;
  let tx, ty, tz;
  if (t) { let d; [tx, ty, tz, d] = lead(t, ox, oy, oz, g.v);
    if (!t.k.big && Math.random() < 0.2 * clamp(d / 60, 0.3, 1)) { const sd = Math.random() < 0.5 ? -1 : 1; tx += Math.cos(P.aim) * sd * (t.r * 2 + 2); tz -= Math.sin(P.aim) * sd * (t.r * 2 + 2) } }
  else if (inp.aimPt && !TOUCH && Math.abs(angDiff(P.aim, Math.atan2(inp.aimPt[0] - P.x, inp.aimPt[1] - P.z))) < 0.5) { tx = inp.aimPt[0]; ty = 1.5; tz = inp.aimPt[1] }
  else { tx = ox + Math.sin(P.aim) * 80; ty = 3; tz = oz + Math.cos(P.aim) * 80 }
  let dx = tx - ox, dy = ty - oy, dz = tz - oz; const L = Math.hypot(dx, dy, dz) || 1; dx /= L; dy /= L; dz /= L;
  U.bolts.push({ x: ox, y: oy, z: oz, dx, dy, dz, v: g.v, life: 88 / g.v, dmg: g.dmg * wmk(P.gun) * P.lzr, g });
  muzzle(ox, oy, oz, g.col.map(c => Math.min(1, c * 0.7)), g.knock ? 1.4 : 0.9); muzzleLight(ox, oy - 1.6, oz);
  snd(g.snd, { vol: g.vol, rate: g.rate, det: 0.08, gap: 0.035, x: P.x, z: P.z }); if (g.knock) shake(0.08);
}
function stepBolts(dt) {
  const A = U.bolts;
  for (let i = A.length - 1; i >= 0; i--) { const b = A[i]; b.life -= dt; const st = b.v * dt, g = b.g;
    let end = st, hitE = null, hitB = null, ground = false;
    if (b.dy < 0 && b.y + b.dy * st < 0) { end = -b.y / b.dy; ground = true }
    for (const e of U.list) { if (!e.alive) continue; const ex = e.x - b.x, ez = e.z - b.z, tt = ex * b.dx + ez * b.dz; if (tt < -e.r || tt > end + e.r) continue;
      const cx = b.x + b.dx * tt, cz = b.z + b.dz * tt, cy = b.y + b.dy * tt, base = e.fly || 0;
      if (Math.hypot(e.x - cx, e.z - cz) < e.r + 0.8 && cy > base - 1.5 && cy < base + e.hh + 1.5) { end = Math.max(0, tt); hitE = e; ground = false } }
    const rc = rayCity(b.x, b.y, b.z, b.dx, b.dy, b.dz, end); if (rc) { end = rc.t; hitB = rc.b; hitE = null; ground = false }
    const nx = b.x + b.dx * end, ny = b.y + b.dy * end, nz = b.z + b.dz * end, tl = Math.min(g.len, (b.life + dt) * b.v > 0 ? g.len : 0);
    FX.lines.add({ A: [nx - b.dx * tl, ny - b.dy * tl, nz - b.dz * tl], B: [nx, ny, nz], life: 0.03, w: g.w, c: g.col });
    FX.glow.add({ x: nx, y: ny, z: nz, life: 0.03, s0: g.w * 2.2, s1: g.w * 2, c: g.col.map(c => Math.min(1, c * 0.6)), a0: 0.8, a1: 0 });
    if (hitE || hitB || ground) { A[i] = A[A.length - 1]; A.pop();
      beamHit(nx, ny, nz, g.col.map(c => Math.min(1, c * 0.65)), hitB ? 1 : 0);
      if (hitE) { damage(hitE, b.dmg * (g.ion && hitE.k.big ? 1.5 : 1), nx, ny, nz);
        if (g.ion) { hitE.stun = Math.max(hitE.stun || 0, 0.6); sparks(nx, ny, nz, 6, [0.5, 0.7, 1], 10, 0.5) }
        if (g.knock && hitE.alive && !hitE.fly) { const k = hitE.k.big ? 1.5 : 5; hitE.kx += b.dx * k * 2.5; hitE.kz += b.dz * k * 2.5 } }
      else if (hitB) hurtBuilding(hitB, g.knock ? 26 : 3, true, nx, ny, nz);
      else if (Math.random() < (g.knock ? 0.8 : 0.12)) FX.scorch.add(nx, nz, g.knock ? 2.4 : rnd(1, 1.8));
      if (g.knock) { explosion(nx, ny, nz, 0.35, { loud: false, debris: false, quiet: true }); blast(nx, ny, nz, 0, 3, b.dmg * 0.3, true, 0) }
      continue }
    b.x = nx; b.y = ny; b.z = nz; if (b.life <= 0) { A[i] = A[A.length - 1]; A.pop() } }
}
// ---- turret slot: a shoulder gun with a mind of its own ----
let turT = 0;
function stepTurret(dt) {
  if (!P.tur || !P.alive || (turT -= dt) > 0) return;
  const [x, y, z] = mount(-1, 12.6, -1.2, 2.2);
  if (P.tur === 'auto') { let best = null, bd = 62; for (const e of U.list) { if (!e.alive) continue; const d = Math.hypot(e.x - P.x, e.z - P.z); if (d < bd) { bd = d; best = e } }
    if (!best) { turT = 0.25; return } turT = 0.38 / (1 + (P.own.auto - 1) * 0.25);
    const [tx, ty, tz] = lead(best, x, y, z, 240); let dx = tx - x, dy = ty - y, dz = tz - z; const L = Math.hypot(dx, dy, dz); dx /= L; dy /= L; dz /= L;
    U.bolts.push({ x, y, z, dx, dy, dz, v: 240, life: 70 / 240, dmg: 7 * wmk('auto'), g: TURG }); muzzle(x, y, z, [1, 0.8, 0.4], 0.6); snd('laser', { vol: 0.16, rate: 1.5, gap: 0.05, x, z }) }
  else if (P.tur === 'pd') { turT = 0.2; const r = 34 + 8 * P.own.pd;
    const k = U.missiles.find(m => !m.mine && Math.hypot(m.x - P.x, m.z - P.z) < r) || U.shots.find(s => s.type !== 'bolt' && Math.hypot(s.x - P.x, s.z - P.z) < r * 0.8);
    if (k) { turT = 0.55 / (1 + (P.own.pd - 1) * 0.25); FX.lines.add({ A: [x, y, z], B: [k.x, k.y, k.z], life: 0.06, w: 0.5, c: [1.2, 1, 0.5] }); explosion(k.x, k.y, k.z, 0.45, { loud: false, debris: false, quiet: true }); snd('laser', { vol: 0.2, rate: 1.7, gap: 0.05, x, z });
      if (U.missiles.includes(k)) U.missiles.splice(U.missiles.indexOf(k), 1); else U.shots.splice(U.shots.indexOf(k), 1) } }
}
const TURG = { col: [1.5, 1.1, 0.5], w: 0.55, len: 4 };
// ---- weapon crates: dropped by heavies, gunships, elites and the boss; walk over one to take it ----
const crateGeo = new THREE.BoxGeometry(2.6, 2.6, 2.6), crateMat = new THREE.MeshStandardMaterial({ color: 0x2a3138, emissive: 0xff8a1f, emissiveIntensity: 0.9, metalness: 0.5, roughness: 0.5 });
function rollWeapon() {
  const all = [...Object.keys(GUNS), ...Object.keys(LAUNCH), ...Object.keys(TURRETS)];
  const up = all.filter(k => P.own[k] && P.own[k] < 3), fresh = all.filter(k => !P.own[k]);
  if (up.length && (Math.random() < 0.4 || !fresh.length)) return { k: up[(Math.random() * up.length) | 0], up: true };
  return fresh.length ? { k: fresh[(Math.random() * fresh.length) | 0] } : null;
}
export function dropCrate(x, z) { const m = new THREE.Mesh(crateGeo, crateMat); m.position.set(x, 2, z); m.castShadow = true; S.add(m); U.crates.push({ m, x, z, life: 30 }); snd('click', { vol: 0.4, x, z }) }
function stepCrates(dt) {
  for (let i = U.crates.length - 1; i >= 0; i--) { const c = U.crates[i]; c.life -= dt; c.m.rotation.y += dt * 1.6; c.m.position.y = 2 + Math.sin(c.life * 3) * 0.5;
    if (c.life < 5) c.m.visible = (c.life * 6 | 0) % 2 === 0;
    ring(c.x, c.z, 4.5, 1, CRATEC);
    if (P.alive && Math.hypot(P.x - c.x, P.z - c.z) < P.r + 3.5) { take(); S.remove(c.m); U.crates.splice(i, 1) }
    else if (c.life <= 0) { S.remove(c.m); U.crates.splice(i, 1) } }
}
const CRATEC = new THREE.Color(1, 0.55, 0.12);
function take() {
  const r = rollWeapon(); if (!r) { U.score += 2500; if (U.onMsg) U.onMsg('+2,500', 'Spare Parts Sold'); return }
  P.own[r.k] = (P.own[r.k] || 0) + 1; const slot = GUNS[r.k] ? 'gun' : LAUNCH[r.k] ? 'lnc' : 'tur';
  if (!r.up) P[slot] = r.k; // a new weapon is fitted at once
  snd('poweron', { vol: 0.55 }); snd('v_target', { vol: 0.4, delay: 0.3 });
  if (U.onMsg) U.onMsg(wname(r.k), r.up ? 'Weapon Upgraded' : 'New Weapon Fitted · ' + (GUNS[r.k] || LAUNCH[r.k] || TURRETS[r.k]).d);
  if (U.onLoadout) U.onLoadout();
}
export function clearCrates() { for (const c of U.crates) S.remove(c.m); U.crates.length = 0 }
// ---- missile salvo: 14 rockets ripple out of the shoulder pods, climb, then home on up to six locks ----
function fireMissiles() {
  if (P.mslCd > 0 || !P.alive) return; const L = LAUNCH[P.lnc]; P.mslCd = P.mslMax = L.cd * P.reload;
  const locked = P.lockE && P.lockE.alive && P.lockT >= 1 ? P.lockE : null, mk = wmk(P.lnc);
  const near = (n, r) => U.list.filter(e => e.alive).map(e => ({ e, d: Math.hypot(e.x - P.aimX, e.z - P.aimZ) })).filter(o => o.d < r && Math.hypot(o.e.x - P.x, o.e.z - P.z) < 120).sort((a, b) => a.d - b.d).slice(0, n).map(o => o.e);
  snd('lock', { vol: 0.5, gap: 0.2, dur: 0.6 }); shake(0.12);
  if (P.lnc === 'torp') {
    const [x, y, z] = mount(1, 12.4, -0.4, 3.4); kickTorso(P.W, 0.06);
    U.missiles.push({ x, y, z, vx: Math.sin(P.aim) * 6, vy: 14, vz: Math.cos(P.aim) * 6, t: locked, gx: P.aimX, gz: P.aimZ, age: 0, sp: 14, top: 34, mine: true, torp: true, dmg: 520 * mk });
    muzzle(x, y, z, [1, 0.7, 0.35], 1.6); snd('rpg', { vol: 0.6, rate: 0.7, x, z }); snd('whoosh', { vol: 0.5, rate: 0.6, x, z, dur: 1.4 }); P.lockT = 0; return }
  const swarm = P.lnc === 'swarm', n = (swarm ? 24 : 14) + P.extraMsl, tg = locked ? [locked, ...near(swarm ? 7 : 5, 40).filter(e => e !== locked)] : near(swarm ? 8 : 6, 45);
  for (let i = 0; i < n; i++) later(i * (swarm ? 0.03 : 0.045), () => {
    if (!P.alive) return; const side = i & 1 ? 1 : -1; const [x, y, z] = mount(side, 12.4, -0.4, 3.4); kickTorso(P.W, 0.01);
    const t = tg.length ? (locked && i % 3 !== 2 ? locked : tg[i % tg.length]) : null, a = P.aim + rnd(swarm ? -1.6 : -0.9, swarm ? 1.6 : 0.9);
    U.missiles.push({ x, y, z, vx: Math.sin(a) * (swarm ? 14 : 8), vy: rnd(14, 24), vz: Math.cos(a) * (swarm ? 14 : 8), t, gx: P.aimX + rnd(-7, 7), gz: P.aimZ + rnd(-7, 7), age: 0, sp: swarm ? 30 : 26, mine: true, mini: swarm, dmg: (swarm ? 30 : 58) * mk });
    muzzle(x, y, z, [1, 0.7, 0.35], swarm ? 0.5 : 0.8);
    if (i % 2 === 0) snd(i % 4 ? 'whoosh' : 'rpg', { vol: i % 4 ? 0.3 : 0.38, rate: rnd(1.1, 1.4) * (swarm ? 1.15 : 1), gap: 0.03, x, z, dur: i % 4 ? 0.9 : 0.35 });
  });
  P.lockT = 0;
}
function stepMissiles(dt) {
  const M = U.missiles;
  for (let i = M.length - 1; i >= 0; i--) { const m = M[i]; m.age += dt;
    let tx, ty, tz; if (m.t && m.t.alive) { tx = m.t.x; ty = (m.t.fly || 0) + m.t.hh * 0.5; tz = m.t.z } else { tx = m.gx; ty = 0; tz = m.gz }
    const steer = m.age < (m.torp ? 0.6 : 0.35) ? 0 : Math.min(1, (m.age - (m.torp ? 0.6 : 0.35)) * (m.torp ? 1.2 : 2.2)); m.sp = Math.min(m.top || (m.mine ? 78 : 52), m.sp + dt * (m.torp ? 25 : 60));
    let dx = tx - m.x, dy = ty - m.y, dz = tz - m.z; const d = Math.hypot(dx, dy, dz) || 1; dx /= d; dy /= d; dz /= d;
    const k = 1 - Math.exp(-dt * 7 * steer);
    m.vx += (dx * m.sp - m.vx) * k; m.vy += (dy * m.sp - m.vy) * k - (steer < 1 ? dt * 6 : 0); m.vz += (dz * m.sp - m.vz) * k;
    m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
    trail(m.x, m.y, m.z, m.torp ? 2.2 : m.mini ? 0.5 : m.mine ? 0.8 : 1, m.mine ? [1, 0.7, 0.35] : [1, 0.35, 0.25]);
    let boom = m.y < 0.4 || m.age > (m.torp ? 8 : 4.5) || d < (m.torp ? 3 : 1.8);
    const bh = inBuilding(m.x, m.y, m.z); if (bh) boom = true;
    if (!m.mine && Math.hypot(m.x - P.x, m.z - P.z) < P.r + 1 && m.y < 14 + P.lift) boom = true;
    if (m.mine) for (const e of U.list) if (e.alive && Math.hypot(e.x - m.x, e.z - m.z) < e.r + 1 && Math.abs(m.y - ((e.fly || 0) + e.hh * 0.5)) < e.hh * 0.6 + 1.5) boom = true;
    if (boom) { M[i] = M[M.length - 1]; M.pop(); if (m.torp) { blast(m.x, Math.max(0, m.y), m.z, 2.6, 17, m.dmg, true, 520); shake(0.6); hitStop(0.06); snd('nuke', { vol: 0.5, x: m.x, z: m.z, dur: 2.5 }); FX.scorch.add(m.x, m.z, 14) }
      else blast(m.x, Math.max(0, m.y), m.z, m.mini ? 0.55 : m.mine ? 0.85 : 0.9, m.mini ? 5 : m.mine ? 7 : 6, m.dmg, m.mine, m.mine ? (bh ? (m.mini ? 40 : 95) : (m.mini ? 12 : 30)) : (bh ? 32 : 10)) }
  }
}
// an explosion that hurts: enemies, you, and the city around it
export function blast(x, y, z, size, r, dmg, mine, cityDmg = 0) {
  if (size) explosion(x, y, z, size);
  if (mine) { for (const e of U.list) { if (!e.alive) continue; const d = Math.hypot(e.x - x, e.z - z, ((e.fly || 0) + e.hh * 0.5 - y) * 0.6); if (d < r + e.r) damage(e, dmg * (1 - 0.5 * d / (r + e.r)), x, y, z, true) } }
  else { const d = Math.hypot(P.x - x, P.z - z, (P.lift + 5 - y) * 0.5); if (d < r + P.r) hurtPlayer(dmg * (1 - 0.5 * d / (r + P.r)), x, z) }
  if (cityDmg) splashCity(x, y, z, r * 0.8, cityDmg, mine);
}
// ---- artillery: a ring marks the spot, then ten heavy shells walk across it ----
function callStrike() {
  if (P.strCd > 0 || !P.alive) return; P.strCd = P.strMax;
  const x = P.aimX, z = P.aimZ, s = { x, z, t: 0, n: 0 }; U.strikes.push(s);
  snd('artillery', { vol: 0.55, rate: 0.9 }); snd('v_target', { vol: 0.55, delay: 0.2 });
}
function stepStrikes(dt) {
  for (let i = U.strikes.length - 1; i >= 0; i--) { const s = U.strikes[i]; s.t += dt;
    const k = Math.min(1, s.t / 1.8); ring(s.x, s.z, 16, k, new THREE.Color().setRGB(1, 0.5 + 0.3 * Math.sin(s.t * 20), 0.15));
    while (s.n < 12 && s.t > 1.8 + s.n * 0.13) { s.n++; const a = rnd(0, 6.28), r = Math.sqrt(Math.random()) * 15, x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r;
      FX.lines.add({ A: [x + 4, 60, z - 6], B: [x, 0, z], life: 0.12, w: 0.6, c: [1, 0.8, 0.5], slide: true });
      blast(x, 0, z, 1.7, 10, 230, true, 140); if (s.n === 1) snd('nuke', { vol: 0.6, x: s.x, z: s.z, dur: 3 }) }
    if (s.n >= 12) U.strikes.splice(i, 1);
  }
}
// ---- jump jets: a leap of up to 30 m and a shockwave on landing ----
function jumpJets(mx, mz) {
  if (P.jmpCd > 0 || P.jump || !P.alive) return; P.jmpCd = P.jmpMax;
  let dx = mx, dz = mz; if (Math.hypot(dx, dz) < 0.2) { dx = Math.sin(P.aim); dz = Math.cos(P.aim) } const l = Math.hypot(dx, dz); dx /= l; dz /= l;
  // find a landing spot outside buildings, shortening the leap until one is clear
  let x1 = P.x, z1 = P.z; for (let d = 30; d >= 6; d -= 3) { const x = clamp(P.x + dx * d, -ARENA, ARENA), z = clamp(P.z + dz * d, -ARENA, ARENA); const q = { x, z }; pushOut(q, P.r); if (Math.hypot(q.x - x, q.z - z) < 0.1) { x1 = x; z1 = z; break } }
  P.jump = { t: 0, d: 0.95, x0: P.x, z0: P.z, x1, z1 }; P.vx = P.vz = 0;
  playOnce(P, 'Jump', 0.9); snd('jet', { vol: 0.6, x: P.x, z: P.z, dur: 1.1 }); dust(P.x, P.z, 1.5);
}
function land() {
  P.jump = null; P.lift = 0; P.m.cur = null; play(P, 'Idle', 0.15);
  shake(0.45); hitStop(0.05); dust(P.x, P.z, 3); FX.scorch.add(P.x, P.z, 9);
  snd('boom', { vol: 0.6, x: P.x, z: P.z, rate: 0.7 }); snd('sub', { vol: 0.7 });
  for (const e of U.list) { if (!e.alive || e.fly) continue; const d = Math.hypot(e.x - P.x, e.z - P.z); if (d < 14) { damage(e, 140 * (1 - d / 20), e.x, 2, e.z, true); const k = 8 / Math.max(2, d); e.kx = (e.x - P.x) * k; e.kz = (e.z - P.z) * k } }
  sparks(P.x, 1, P.z, 18, [1, 0.8, 0.5], 22, 1);
}
export function hurtPlayer(d, x, z) {
  if (!P.alive || P.god) return; P.hp -= d * (P.jump ? 0.5 : 1); P.hurtT = 0.25; shake(Math.min(0.35, d / 90));
  if (U.onHurt) U.onHurt(d, x, z);
  snd('hitmetal', { vol: 0.5, x: P.x, z: P.z, gap: 0.08 });
  if (P.hp <= 0) { P.hp = 0; P.alive = false; playOnce(P, 'Death', 0.7);
    for (let i = 0; i < 6; i++) later(i * 0.35, () => explosion(P.x + rnd(-4, 4), rnd(1, 8), P.z + rnd(-4, 4), rnd(1, 1.8)));
    later(2.4, () => { explosion(P.x, 3, P.z, 3.2); P.g.visible = false; if (U.onDie) U.onDie() }) }
}

// ================= enemies =================
// enemies only shoot at you once they are on screen (a small margin in), so you always see who is firing
const _os = new THREE.Vector3();
function onScreen(e) { _os.set(e.x, (e.fly || 0) + e.hh * 0.5, e.z).project(cam); return _os.z < 1 && Math.abs(_os.x) < 0.97 && Math.abs(_os.y) < 0.94 }
export function spawnEnemy(kind, x, z, o = {}) {
  const k = KIND[kind], m = k.walk ? makeWalker(k.f, k.h) : makeModel(k.f, k.h ? { h: k.h, yaw: k.turn } : { len: k.len, yaw: k.turn });
  const e = { kind, k, m, g: m.g, x, z, vx: 0, vz: 0, yaw: Math.atan2(-x, -z), hp: k.hp * (o.hpK || 1), max: k.hp * (o.hpK || 1), r: k.r, alive: true,
    hh: k.h || m.g.userData.size.y, fly: k.fly ? k.fly + 30 : 0, cd: rnd(1, k.cd || 2), side: Math.random() < 0.5 ? -1 : 1, aggro: 0, ward: o.ward ?? wardOf(-x, -z),
    tb: null, kx: 0, kz: 0, bob: rnd(0, 6), deadT: 0, recoil: 0, spd0: 0, cargo: o.cargo || 0, leave: false, hunt: !!o.hunt, beamT: 0, burst: 0, phase: 0, orbit: rnd(0, 6) };
  e.g.position.set(x, e.fly, z); e.g.rotation.y = e.yaw;
  if (k.rig) play(e, 'Walk', 0, 1.2);
  U.list.push(e); return e;
}
export function damage(e, d, x, y, z, splash) {
  if (!e.alive) return; e.hp -= d; e.aggro = 6;
  if (!splash && Math.random() < 0.3) snd('hitmetal', { vol: 0.28, x, z, gap: 0.06, max: 3 });
  if (e.hp <= 0) kill(e);
}
function kill(e) {
  e.alive = false; e.deadT = 0; U.kills++; U.score += e.k.score;
  if (U.onKill) U.onKill(e);
  if (e.sw) { sparks(e.x, 1.6, e.z, 7, [0.55, 1, 0.35], 10, 0.45); if (Math.random() < 0.3) dust(e.x, e.z, 0.5, [0.35, 0.5, 0.25]); dropCorpse(e); return }
  if (['heavy', 'elite', 'boss', 'gunship', 'dropship'].includes(e.kind) ? Math.random() < (e.kind === 'boss' ? 1 : 0.55) : Math.random() < 0.05) later(0.6, () => dropCrate(clamp(e.x, -ARENA + 6, ARENA - 6), clamp(e.z, -ARENA + 6, ARENA - 6)));
  const y = (e.fly || 0) + e.hh * 0.4;
  explosion(e.x, y, e.z, e.k.boom, { debris: true }); if (e.k.big) { later(0.25, () => explosion(e.x + rnd(-3, 3), y + 2, e.z + rnd(-3, 3), e.k.boom * 0.8)); snd('carboom', { vol: 0.8, x: e.x, z: e.z }) }
  if (e.k.boom >= 1.4) hitStop(0.06);
  e.g.traverse(n => { if (n.isMesh) n.material = WRECK });
  if (e.m.mixer) e.m.mixer.stopAllAction();
  if (e.fly) { e.vy = -4; e.spin = rnd(-2, 2) }
  // cargo dies with the dropship
}
const _o = { x: 0, z: 0 };
function steer(e, tx, tz, dt, stop) {
  let dx = tx - e.x, dz = tz - e.z; const d = Math.hypot(dx, dz); if (d < stop) { e.vx *= 0.85; e.vz *= 0.85; return d } dx /= d; dz /= d;
  if (!e.fly) { // feel ahead for buildings and slide round them
    const probe = Math.min(14, d); let ok = !rayCity(e.x, 2, e.z, dx, 0, dz, probe);
    if (!ok) for (const a of [0.6, 1.2, 1.7]) { for (const s of [e.side, -e.side]) { const c = Math.cos(a * s), sn = Math.sin(a * s), nx = dx * c - dz * sn, nz = dx * sn + dz * c;
      if (!rayCity(e.x, 2, e.z, nx, 0, nz, 12)) { dx = nx; dz = nz; ok = true; e.side = s; break } } if (ok) break }
  }
  const far = Math.hypot(P.x - e.x, P.z - e.z), sp = e.k.sp * (e.hunt && far > 70 ? 1.7 : 1); const k = 1 - Math.exp(-dt * 3);
  e.vx += (dx * sp - e.vx) * k; e.vz += (dz * sp - e.vz) * k; return d;
}
function hasLOS(e, tx, ty, tz) { const ey = (e.fly || 0) + e.hh * 0.6; let dx = tx - e.x, dy = ty - ey, dz = tz - e.z; const L = Math.hypot(dx, dy, dz); const h = rayCity(e.x, ey, e.z, dx / L, dy / L, dz / L, L - 2); return !h }
export function stepEnemies(dt) {
  GRID.build(U.list);
  for (let i = U.list.length - 1; i >= 0; i--) { const e = U.list[i];
    if (e.sw) { // alien infantry: cheap run-and-claw, drawn by swarm.js
      if (!e.alive) { U.list.splice(i, 1); continue }
      const d = stepAlien(e, dt, P, pushOut, GRID);
      if (e.leave) { if (Math.abs(e.x) > ARENA + 25 || Math.abs(e.z) > ARENA + 25) { e.alive = false; U.list.splice(i, 1) } continue }
      // plasma rifle: fires from its ring around you, only once on screen (like every other enemy)
      e.cd -= dt; if (P.alive && d < e.ring + 3 && e.cd <= 0 && onScreen(e)) { e.cd = rnd(1.2, 1.8);
        tracer(e.x + Math.sin(e.yaw) * 0.8, 2.6, e.z + Math.cos(e.yaw) * 0.8, P.x + rnd(-2, 2), P.lift + rnd(4, 8), P.z + rnd(-2, 2), [0.5, 1, 0.3], 0.25); hurtPlayer(e.k.dmg, e.x, e.z) }
      continue }
    if (!e.alive) { e.deadT += dt;
      if (e.fly) { e.vy -= 20 * dt; e.fly = Math.max(0, e.fly + e.vy * dt); e.g.rotation.z += e.spin * dt; e.g.position.y = e.fly; trail(e.x, e.fly + 2, e.z, 1.6, [1, 0.5, 0.2]);
        if (e.fly <= 0 && !e.crashed) { e.crashed = true; explosion(e.x, 1, e.z, e.k.boom * 1.2); splashCity(e.x, 2, e.z, 12, 200, false) } }
      else e.g.position.y = -Math.max(0, e.deadT - 2) * Math.max(1.5, e.hh / 3.4); /* all the way under before it is removed at 5.5 s, however tall */
      if (e.m.W) { const W = e.m.W; W.hips.position.y = W.hip0.y - Math.min(0.22, e.deadT * 0.3); W.torso.rotation.x = Math.min(0.55, e.deadT * 0.8); W.hips.rotation.z = Math.min(0.2, e.deadT * 0.25) * e.side }
      if (e.deadT < 4 && Math.random() < dt * 8) FX.fire.add({ x: e.x + rnd(-1, 1), y: (e.fly || 0) + e.hh * 0.4, z: e.z + rnd(-1, 1), vy: 3, life: 0.6, s0: 2, s1: 3, c: [1, 0.6, 0.3], a0: 0.9, a1: 0 });
      if (e.deadT > 5.5) { S.remove(e.g); U.list.splice(i, 1) } continue }
    if (e.stun > 0) { e.stun -= dt; e.vx *= 0.8; e.vz *= 0.8; if (Math.random() < dt * 10) sparks(e.x + rnd(-2, 2), (e.fly || 0) + e.hh * rnd(0.3, 0.9), e.z + rnd(-2, 2), 3, [0.5, 0.7, 1], 8, 0.4); e.g.position.set(e.x, e.fly, e.z); continue }
    e.cd -= dt; e.aggro -= dt;
    const pd = Math.hypot(P.x - e.x, P.z - e.z);
    // target: you when close or after you hit it, otherwise a building in its ward
    let tx, ty, tz, tb = null, toPlayer = P.alive && (pd < 60 || e.hunt || e.aggro > 0 || e.kind === 'boss' || e.kind === 'elite' && pd < 70);
    if (!toPlayer) { if (!e.tb || !e.tb.alive) e.tb = nearestBuilding(e.x, e.z, WARDS[e.ward].hp > 0.05 ? e.ward : -1) || null; tb = e.tb; if (!tb) toPlayer = P.alive }
    if (toPlayer) { tx = P.x; ty = P.lift + 5; tz = P.z } else if (tb) { tx = tb.cx; ty = Math.min(tb.h * 0.4, 14); tz = tb.cz } else { tx = 0; ty = 0; tz = 0 }
    if (e.kind === 'dropship') stepDropship(e, dt);
    else if (e.fly) { // gunship: strafing orbit around the target
      e.orbit += dt * 0.45; const rr = 34, ox = tx + Math.cos(e.orbit) * rr, oz = tz + Math.sin(e.orbit) * rr; steer(e, ox, oz, dt, 2); e.fly += ((e.k.fly) - e.fly) * (1 - Math.exp(-dt * 1.2)) }
    else { const range = e.k.range * (toPlayer ? 0.75 : 1), dist = tb && !toPlayer ? edgeDist(tb, e.x, e.z) : pd; const los = dist < e.k.range && hasLOS(e, tx, ty, tz);
      if (dist > range * 0.7 || !los) steer(e, tx, tz, dt, 0); else { e.vx *= Math.exp(-dt * 4); e.vz *= Math.exp(-dt * 4) } }
    e.vx += e.kx; e.vz += e.kz; e.kx *= 0.5; e.kz *= 0.5;
    e.x += e.vx * dt; e.z += e.vz * dt;
    if (!e.fly) { _o.x = e.x; _o.z = e.z; pushOut(_o, e.r); e.x = _o.x; e.z = _o.z;
      const pd2 = Math.hypot(P.x - e.x, P.z - e.z); if (pd2 < P.r + e.r && !P.jump) { const k = (P.r + e.r - pd2) / pd2; e.x -= (P.x - e.x) * k; e.z -= (P.z - e.z) * k } }
    // face movement, or the target while firing
    const spd = Math.hypot(e.vx, e.vz), want = spd > 2 && !(e.cd < 0.4 && !e.fly) ? Math.atan2(e.vx, e.vz) : Math.atan2(tx - e.x, tz - e.z);
    e.yaw += angDiff(e.yaw, want) * (1 - Math.exp(-dt * (e.k.big ? 2 : 5)));
    e.g.position.set(e.x, e.fly, e.z); e.g.rotation.y = e.yaw;
    if (e.fly) { e.g.rotation.z = clamp(-angDiff(e.yaw, want) * 0.8, -0.4, 0.4); e.g.position.y += Math.sin(CLOCK.t * 1.7 + e.bob) * 0.6 }
    else if (e.m.W) { // our mechs: legs follow the movement, the torso turns toward the target
      const W = e.m.W, legLen = e.k.h * 0.5, stepLen = Math.min(legLen * 1.5, Math.max(e.k.h * 0.48, e.k.sp * 0.55)), aimTw = clamp(angDiff(e.yaw, Math.atan2(tx - e.x, tz - e.z)), -1.1, 1.1);
      stepWalker(W, dt, { speed: spd, scale: W.scale, stepLen, airborne: false, accel: (spd - e.spd0) / Math.max(dt, 1e-3), onStep: (s, x, z) => efootfall(e, x, z) }, aimTw); e.spd0 = spd;
      e.recoil *= Math.exp(-dt * 9); for (const r of W.arms) r.a.position.z = r.z - e.recoil * 0.06 }
    else if (!e.k.rig) { // static walkers and tanks: bob and rock with the stride
      e.bob += dt * spd * (e.k.h ? 0.9 : 0.6); if (e.k.h) { e.g.position.y = Math.abs(Math.sin(e.bob)) * 0.5; e.g.rotation.z = Math.sin(e.bob) * 0.035;
        if (spd > 1 && Math.sin(e.bob) * Math.sin(e.bob - dt * spd * 0.9) < 0) { shake(e.kind === 'boss' ? 0.12 : 0.03); dust(e.x, e.z, e.kind === 'boss' ? 1.6 : 0.8); if (e.kind === 'boss') snd('sub', { vol: 0.4, x: e.x, z: e.z, gap: 0.3 }) } }
      else { e.g.rotation.x = Math.sin(CLOCK.t * 9 + e.bob) * 0.006 * spd / 6; if (spd > 3 && Math.random() < dt * 6) dust(e.x - e.vx * 0.3, e.z - e.vz * 0.3, 0.5) } }
    else { if (spd > 1.5) play(e, e.k.sp > 9 ? 'Run' : 'Walk', 0.25, e.k.sp > 9 ? 0.8 : 1.1); else play(e, 'Idle', 0.25); e.m.mixer.update(dt) }
    // ---- weapons ----
    if (e.k.wpn && e.cd <= 0) { const range = e.k.range, dist = Math.hypot(tx - e.x, tz - e.z);
      if (dist < range && (!toPlayer || onScreen(e)) && (e.fly || hasLOS(e, tx, ty, tz))) enemyFire(e, tx, ty, tz, tb, toPlayer); else e.cd = 0.4 }
    if (e.beamT > 0) stepBeam(e, dt);
    if (e.burst > 0) stepBurst(e, dt, tx, ty, tz, tb);
  }
}
function efootfall(e, x, z) {
  const d = Math.hypot(P.x - x, P.z - z); if (d > 90) return;
  dust(x, z, e.k.h / 13 * 0.8);
  if (e.k.big) { shake((e.kind === 'boss' ? 0.14 : 0.05) * Math.max(0, 1 - d / 90)); snd(e.kind === 'boss' ? 'sub' : 'steps', { vol: e.kind === 'boss' ? 0.45 : 0.25, x, z, gap: 0.2, rate: 0.7 }) }
}
// fire kick: arm recoil and a small torso jolt for our mechs
function kick(e, k = 1) { if (e.m.W) { e.recoil = Math.min(1.4, e.recoil + k); kickTorso(e.m.W, 0.03 * k) } }
function muzzleAt(e, up = 0.6, fwd = 0.5) { const s = Math.sin(e.yaw), c = Math.cos(e.yaw), f = e.r * fwd; return [e.x + s * f, (e.fly || 0) + e.hh * up, e.z + c * f] }
function enemyFire(e, tx, ty, tz, tb, toPlayer) {
  const k = e.k; e.cd = k.cd * rnd(0.85, 1.2) * (toPlayer ? 1 : 1.4); kick(e, k.wpn === 'boss' ? 1.2 : 1);
  const lead = toPlayer ? 0.25 : 0; tx += P.vx * lead * (toPlayer ? 1 : 0); tz += P.vz * lead * (toPlayer ? 1 : 0);
  if (k.wpn === 'bolt') { const [x, y, z] = muzzleAt(e, 0.7, 0.6); shot('bolt', x, y, z, tx + rnd(-2, 2), ty, tz + rnd(-2, 2), 120, k.dmg); later(0.16, () => e.alive && shot('bolt', ...muzzleAt(e, 0.7, 0.6), tx + rnd(-2, 2), ty, tz + rnd(-2, 2), 120, k.dmg));
    muzzle(x, y, z, [1, 0.3, 0.2], 0.7); snd('droidgun', { vol: 0.3, x, z, gap: 0.08, max: 3 }) }
  else if (k.wpn === 'shell') { const [x, y, z] = muzzleAt(e, 0.55, 0.9); shot('shell', x, y, z, tx + rnd(-1.5, 1.5), ty, tz + rnd(-1.5, 1.5), 150, k.dmg, k.big ? 6 : 4);
    muzzle(x, y, z, [1, 0.7, 0.4], k.big ? 1.6 : 1.1); snd('cannon', { vol: k.big ? 0.6 : 0.45, rate: k.big ? 0.8 : 1, x, z, gap: 0.1 }); e.kx -= Math.sin(e.yaw) * 2; e.kz -= Math.cos(e.yaw) * 2 }
  else if (k.wpn === 'rockets') { e.burst = 4; e.burstT = 0; e.burstK = 'rocket'; if (e.k.rig) playOnce(e, 'Shoot') }
  else if (k.wpn === 'gun') { e.burst = 16; e.burstT = 0; e.burstK = 'gun' }
  else if (k.wpn === 'beam') { e.beamT = 1.6; e.beamTell = 0.7; snd('charge', { vol: 0.5, x: e.x, z: e.z, dur: 1.4 }) }
  else if (k.wpn === 'boss') { e.phase = (e.phase + 1) % 3;
    if (e.phase === 0) { e.burst = 16; e.burstT = 0; e.burstK = 'rocket'; snd('growl', { vol: 0.7, x: e.x, z: e.z }) }
    else if (e.phase === 1) { e.beamT = 2.6; e.beamTell = 0.9; snd('charge', { vol: 0.7, x: e.x, z: e.z }) }
    else { e.burst = 30; e.burstT = 0; e.burstK = 'gun' } e.cd = 3.2 }
}
function stepBurst(e, dt, tx, ty, tz, tb) {
  e.burstT -= dt; if (e.burstT > 0) return;
  if (e.burstK === 'rocket') { e.burstT = e.kind === 'boss' ? 0.09 : 0.18; const side = e.burst & 1 ? 1 : -1, s = Math.sin(e.yaw), c = Math.cos(e.yaw);
    const x = e.x + c * side * e.r * 0.6, y = (e.fly || 0) + e.hh * 0.85, z = e.z - s * side * e.r * 0.6;
    U.missiles.push({ x, y, z, vx: s * 10 + rnd(-4, 4), vy: rnd(10, 16), vz: c * 10 + rnd(-4, 4), t: null, gx: tx + rnd(-5, 5), gz: tz + rnd(-5, 5), age: 0, sp: 22, mine: false, dmg: e.kind === 'boss' ? 45 : e.k.dmg });
    kick(e, 0.3); muzzle(x, y, z, [1, 0.4, 0.25], 0.8); snd('whoosh', { vol: 0.3, rate: 1.4, x, z, gap: 0.05, dur: 0.8 }) }
  else { e.burstT = 0.07; const [x, y, z] = muzzleAt(e, e.fly ? 0.2 : 0.65, 0.8); shot('gun', x, y, z, tx + rnd(-3, 3), ty, tz + rnd(-3, 3), 160, e.kind === 'boss' ? 9 : e.k.dmg);
    kick(e, 0.25); muzzle(x, y, z, [1, 0.6, 0.3], 0.6); if (e.burst % 3 === 0) snd('droidgun', { vol: 0.25, rate: 1.4, x, z, gap: 0.05, max: 3 }) }
  e.burst--;
}
// red heavy laser: a thin aiming line while it charges, then a wide beam that drags toward you
function stepBeam(e, dt) {
  e.beamT -= dt; const [ox, oy, oz] = muzzleAt(e, 0.72, 0.6);
  e.bx = e.bx === undefined ? P.x : e.bx; e.bz = e.bz === undefined ? P.z : e.bz;
  const k = 1 - Math.exp(-dt * (e.beamTell > 0 ? 6 : 1.6)); e.bx += (P.x - e.bx) * k; e.bz += (P.z - e.bz) * k;
  let dx = e.bx - ox, dy = (P.lift + 4) - oy, dz = e.bz - oz; const L = Math.hypot(dx, dy, dz); dx /= L; dy /= L; dz /= L;
  let end = Math.min(80, L + 10); if (dy < 0) end = Math.min(end, -oy / dy); const rc = rayCity(ox, oy, oz, dx, dy, dz, end); if (rc) end = rc.t;
  const bx = ox + dx * end, by = oy + dy * end, bz = oz + dz * end;
  if (e.beamTell > 0) { e.beamTell -= dt; FX.beams.add({ A: [ox, oy, oz], B: [bx, by, bz], life: 0.03, w: 0.25, c: [1, 0.15, 0.1], a: 0.6 }); return }
  const w = e.kind === 'boss' ? 2.2 : 1.4; beam(ox, oy, oz, bx, by, bz, [1, 0.18, 0.1], w); beamHit(bx, by, bz, [1, 0.3, 0.15], 1);
  snd('plasma', { vol: 0.3, x: ox, z: oz, gap: 0.2, rate: 0.7 });
  if (rc) hurtBuilding(rc.b, 60 * dt, false, bx, by, bz);
  // the beam sweeps the line; you take damage if it passes near you
  const px = P.x - ox, pz = P.z - oz, t = px * dx + pz * dz, cx = ox + dx * t, cz = oz + dz * t;
  if (t > 0 && t < end + 1 && Math.hypot(P.x - cx, P.z - cz) < P.r + w) hurtPlayer(e.k.dmg * dt * (e.kind === 'boss' ? 2.4 : 2), ox, oz);
  if (Math.random() < 0.4) FX.scorch.add(bx, bz, rnd(1.5, 3));
  if (e.beamT <= 0) { e.bx = e.bz = undefined }
}
// ---- enemy projectiles: bolts, shells, gun rounds (fast; drawn as streaks) ----
function shot(type, x, y, z, tx, ty, tz, sp, dmg, r = 0) {
  let dx = tx - x, dy = ty - y, dz = tz - z; const L = Math.hypot(dx, dy, dz);
  U.shots.push({ type, x, y, z, vx: dx / L * sp, vy: dy / L * sp, vz: dz / L * sp, life: 1.4, dmg, r });
}
const COL = { bolt: [1, 0.22, 0.15], shell: [1, 0.75, 0.45], gun: [1, 0.6, 0.3] };
function stepShots(dt) {
  const A = U.shots;
  for (let i = A.length - 1; i >= 0; i--) { const s = A[i]; s.life -= dt;
    const ox = s.x, oy = s.y, oz = s.z; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    FX.lines.add({ A: [ox, oy, oz], B: [s.x, s.y, s.z], life: 0.04, w: s.type === 'bolt' ? 0.7 : s.type === 'shell' ? 0.55 : 0.3, c: COL[s.type] });
    if (s.type === 'bolt') FX.glow.add({ x: s.x, y: s.y, z: s.z, life: 0.03, s0: 1.6, s1: 1.4, c: [1, 0.25, 0.15], a0: 0.8, a1: 0 });
    let hit = 0; const bh = inBuilding(s.x, s.y, s.z);
    if (bh) hit = 2; else if (s.y < 0.2) hit = 3; else if (P.alive && Math.hypot(s.x - P.x, s.z - P.z) < P.r + 0.5 && s.y < P.lift + 14 && s.y > P.lift) hit = 1;
    if (hit || s.life <= 0) { A[i] = A[A.length - 1]; A.pop(); if (!hit) continue;
      if (s.r) { blast(s.x, s.y, s.z, s.r > 4 ? 0.9 : 0.6, s.r, s.dmg, false, hit === 2 ? 50 : 0); if (hit === 2) hurtBuilding(bh, s.dmg, false, s.x, s.y, s.z) }
      else { sparks(s.x, s.y, s.z, 3, COL[s.type], 10, 0.5); FX.glow.add({ x: s.x, y: s.y, z: s.z, life: 0.08, s0: 2, s1: 1, c: COL[s.type], a0: 0.8, a1: 0 });
        if (hit === 1) hurtPlayer(s.dmg, s.x, s.z); else if (hit === 2) hurtBuilding(bh, s.dmg * 1.2, false, s.x, s.y, s.z); else if (Math.random() < 0.3) FX.scorch.add(s.x, s.z, 1.2) } }
  }
}
// ---- dropship: flies in high, drops to hover over a street, lowers three raiders, then leaves ----
function stepDropship(e, dt) {
  if (!e.lz) { const roads = [-PITCH, 0, PITCH]; e.lz = [roads[(Math.random() * 3) | 0] + rnd(-6, 6), roads[(Math.random() * 3) | 0] + rnd(-6, 6)]; snd('ship', { vol: 0.6, x: e.x, z: e.z }) }
  const [lx, lz] = e.leave ? [e.x + Math.sin(e.yaw) * 400, e.z + Math.cos(e.yaw) * 400] : e.lz;
  const d = steer(e, lx, lz, dt, 3);
  const want = e.leave ? 50 : d < 30 ? 14 : 34; e.fly += (want - e.fly) * (1 - Math.exp(-dt * 1.1));
  if (!e.leave && d < 6 && e.fly < 17) { e.dropT = (e.dropT || 0) + dt;
    if (e.cargo > 0 && e.dropT > 0.6) { e.dropT = 0; e.cargo--; const r = spawnEnemy('raider', e.x + rnd(-4, 4), e.z + rnd(-4, 4), { ward: wardOf(e.x, e.z) }); r.aggro = 2; dust(r.x, r.z, 1.2); snd('servo', { vol: 0.4, x: e.x, z: e.z }) }
    if (e.cargo <= 0) e.leave = true }
  if (e.leave && (Math.abs(e.x) > ARENA + 60 || Math.abs(e.z) > ARENA + 60)) { e.alive = false; e.deadT = 99 }
  for (const s of [-1, 1]) { const c = Math.cos(e.yaw), sn = Math.sin(e.yaw); if (Math.random() < 0.6) FX.glow.add({ x: e.x + c * s * 6, y: e.fly - 1, z: e.z - sn * s * 6, life: 0.06, s0: 3, s1: 2, c: [0.6, 0.8, 1], a0: 0.7, a1: 0 }) }
}
export function stepUnits(dt, inp) { stepPlayer(dt, inp); stepEnemies(dt); drawSwarm(U.list); stepCorpses(dt); stepMissiles(dt); stepBolts(dt); stepShots(dt); stepStrikes(dt) }
export function clearUnits() { for (const e of U.list) S.remove(e.g); U.list.length = 0; drawSwarm(U.list); clearCorpses(); U.shots.length = 0; U.missiles.length = 0; U.strikes.length = 0; U.bolts.length = 0; clearCrates(); U.kills = 0; U.score = 0 }
export { KIND };
