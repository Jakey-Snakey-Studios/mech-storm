// STORM-7's walk: a rigid-part mech driven by code, no keyframes.
// The model comes as eight parts, each with its origin on its joint (pelvis, torso ring, hips, knees, ankles).
// Legs steer like a tank chassis; the torso is a turret on the pelvis; each foot plants on the ground and
// stays put while the body passes over it, then lifts and steps to a new spot (two-joint leg solve).
import * as THREE from 'three';

const V = () => new THREE.Vector3(), _a = V(), _b = V(), _c = V(), _d = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const FWD = new THREE.Vector3(0, 0, 1);

// scene: the loaded GLB scene with nodes pelvis, torso, thighL/R, shinL/R, footL/R
export function buildRig(scene) {
  const P = {}; for (const n of ['pelvis', 'torso', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR']) P[n] = scene.getObjectByName(n).clone(true);
  const rig = new THREE.Group(), POS = {}; for (const n in P) POS[n] = P[n].position.clone(); const at = n => POS[n].clone();
  // a pivot per joint, parented in a chain; each part's mesh sits at the pivot's origin
  const piv = (n, parent, parentPos) => { const o = new THREE.Group(); o.position.copy(at(n)).sub(parentPos); const m = P[n]; m.position.set(0, 0, 0); o.add(m); parent.add(o); return o };
  const hips = new THREE.Group(); hips.position.copy(at('pelvis')); rig.add(hips);
  const pel = P.pelvis; pel.position.set(0, 0, 0); hips.add(pel);
  const torso = piv('torso', hips, at('pelvis'));
  const legs = {};
  for (const s of ['L', 'R']) {
    const th = piv('thigh' + s, hips, at('pelvis')), sh = piv('shin' + s, th, at('thigh' + s)), ft = piv('foot' + s, sh, at('shin' + s));
    legs[s] = { th, sh, ft, l1: at('thigh' + s).distanceTo(at('shin' + s)), l2: at('shin' + s).distanceTo(at('foot' + s)),
      r1: at('shin' + s).sub(at('thigh' + s)).normalize(), r2: at('foot' + s).sub(at('shin' + s)).normalize(),
      hip: at('thigh' + s), ank: at('foot' + s), side: s === 'L' ? 1 : -1,
      plant: V(), from: V(), to: V(), t: 1, moving: false };
  }
  rig.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false } });
  return { rig, hips, torso, legs, hip0: hips.position.clone(), ready: false, phase: 0, lean: 0, kick: 0, sway: 0 };
}

// two-joint solve in hips space: point the thigh and shin so the ankle reaches target, knee bending forward
function solve(L, target) {
  const hip = L.hipH;
  _a.copy(target).sub(hip); let d = _a.length(); const max = (L.l1 + L.l2) * 0.999; if (d > max) { _a.multiplyScalar(max / d); d = max }
  const dir = _b.copy(_a).normalize();
  const a = (L.l1 * L.l1 - L.l2 * L.l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, L.l1 * L.l1 - a * a));
  const bend = _c.copy(FWD).addScaledVector(dir, -FWD.dot(dir)).normalize();
  const knee = _d.copy(hip).addScaledVector(dir, a).addScaledVector(bend, h);
  // thigh: rest direction r1 -> (knee - hip)
  const k1 = knee.clone().sub(hip).normalize();
  L.th.quaternion.setFromUnitVectors(L.r1, k1);
  // shin: in thigh space, rest r2 -> (ankle - knee)
  const ank = hip.clone().add(_a);
  const k2 = ank.sub(knee).normalize().applyQuaternion(_q.copy(L.th.quaternion).invert());
  L.sh.quaternion.setFromUnitVectors(L.r2, k2);
  // foot: stays level (undo the leg chain's rotation)
  L.ft.quaternion.copy(L.th.quaternion).multiply(L.sh.quaternion).invert();
}

// W: rig state; o: { speed (m/s, signed), moving, airborne, scale (model units -> metres), stepLen, onStep(side, x, z) }
// world positions of the planted feet are kept in metres in the game world, converted to hips space every frame
export function stepWalker(W, dt, o, torsoTwist) {
  const { rig, hips, torso, legs } = W;
  for (const s of ['L', 'R']) { const L = legs[s]; L.hipH = L.hip.clone().sub(W.hip0) }
  W.torso.rotation.y = torsoTwist;
  const sp = Math.abs(o.speed), dir = Math.sign(o.speed) || 1;
  // rest (home) spot for each foot in world space, led ahead along the walk
  const home = (L, lead) => { _a.copy(L.ank); _a.y = 0; _a.z += lead; return rig.localToWorld(_a.clone()) };
  const lead = (o.stepLen / o.scale) * 0.58 * dir * Math.min(1, sp / 5);
  if (!W.ready || o.airborne) { for (const s of ['L', 'R']) { const L = legs[s]; L.plant.copy(home(L, 0)); L.t = 1; L.moving = false } W.ready = !o.airborne }
  // pick a foot to move: the one furthest from its home, only when the other is planted
  const stepDur = Math.max(0.36, Math.min(0.66, o.stepLen * 0.55 / Math.max(sp, 1)));
  for (const s of ['L', 'R']) { const L = legs[s], other = legs[s === 'L' ? 'R' : 'L'];
    if (L.moving) { L.t += dt / stepDur; if (L.t >= 1) { L.t = 1; L.moving = false; L.plant.copy(L.to); if (o.onStep) o.onStep(s, L.plant.x, L.plant.z) } continue }
    if (other.moving || o.airborne) continue;
    const hm = home(L, lead), off = Math.hypot(hm.x - L.plant.x, hm.z - L.plant.z);
    const need = sp > 0.5 ? o.stepLen * 0.42 : o.stepLen * 0.18;
    if (off > need && (!W.lastSide || W.lastSide !== s || off > o.stepLen * 0.9)) { L.from.copy(L.plant); L.to.copy(home(L, lead * 1.15)); L.to.y = 0; L.t = 0; L.moving = true; W.lastSide = s }
  }
  // feet into hips space; lift arc while stepping
  let lift = 0;
  for (const s of ['L', 'R']) { const L = legs[s];
    const k = L.t, e = k * k * (3 - 2 * k);
    _a.lerpVectors(L.from, L.to, L.moving ? e : 1); if (!L.moving) _a.copy(L.plant);
    const up = L.moving ? Math.sin(k * Math.PI) * Math.min(2.2, 0.9 + sp * 0.12) : 0; lift = Math.max(lift, L.moving ? Math.sin(k * Math.PI) : 0);
    _a.y = up + 0.0;
    const loc = rig.worldToLocal(_a.clone()); loc.y += L.ank.y; // ankle height above the sole
    loc.sub(W.hip0).sub(_b.set(0, hips.position.y - W.hip0.y, 0));
    // keep feet from crossing under the body
    if (o.airborne) loc.set(L.ank.x - W.hip0.x, L.ank.y - W.hip0.y + 0.06, L.ank.z - W.hip0.z - 0.04);
    L.target = loc }
  W.pulse = lift;
  // body: drops at mid-stride, sways toward the planted foot, leans into acceleration
  const spread = Math.abs(legs.L.target.z - legs.R.target.z);
  const drop = Math.min(0.06, spread * 0.12) + (o.airborne ? 0 : 0.015 * lift);
  hips.position.y = W.hip0.y - drop;
  const plantedSide = legs.L.moving ? -1 : legs.R.moving ? 1 : 0;
  W.sway += (plantedSide * 0.035 * Math.min(1, sp / 3) - W.sway) * (1 - Math.exp(-dt * 6));
  hips.rotation.z = W.sway;
  W.lean += ((o.accel || 0) * 0.012 - W.lean) * (1 - Math.exp(-dt * 4)); W.kick *= Math.exp(-dt * 7);
  torso.rotation.x = W.lean - W.kick; torso.rotation.z = -W.sway * 0.6;
  for (const s of ['L', 'R']) solve(legs[s], legs[s].target);
}
export function kickTorso(W, k) { W.kick = Math.min(0.12, W.kick + k) }
export function resetWalker(W) { W.ready = false; W.lean = W.kick = W.sway = 0; for (const s of ['L', 'R']) { W.legs[s].moving = false; W.legs[s].t = 1 } }
