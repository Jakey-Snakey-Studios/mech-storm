// Scrap: glowing pickups dropped by aliens and fallen buildings. Walk near and they fly to you; scrap is XP.
// All drawn through one InstancedMesh.
import { THREE, S, rnd, ARENA, clamp } from './core.js';

const MAX = 500, list = [];
const geo = new THREE.OctahedronGeometry(0.75, 0);
const mat = new THREE.MeshStandardMaterial({ color: 0x24431a, emissive: 0x2fc814, emissiveIntensity: 0.75, roughness: 0.35, metalness: 0.4, flatShading: true });
/* a jagged lump of alien metal (the same real chunk as the rubble) instead of a plain diamond, which read as a flat card from above */
export function shapeScrap(g) { mesh.geometry = g.clone().scale(1.5, 1.1, 1.2); mesh.geometry.computeBoundingSphere() }
const mesh = new THREE.InstancedMesh(geo, mat, MAX); mesh.count = 0; mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); S.add(mesh);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
export const SCRAP = { magnet: 16 };

// v = how much XP it is worth; a burst of n pieces flies out of (x, z)
export function dropScrap(x, z, n = 1, v = 1) {
  for (let i = 0; i < n && list.length < MAX; i++) { const a = Math.random() * 6.283, s = n > 1 ? rnd(4, 11) : rnd(1, 3);
    list.push({ x, z, y: 1.5, vx: Math.sin(a) * s, vz: Math.cos(a) * s, vy: rnd(5, 9), v, t: rnd(0, 6), pull: false }) }
}
export function clearScrap() { list.length = 0; mesh.count = 0 }

// returns the XP collected this frame
export function stepScrap(dt, P) {
  let got = 0;
  for (let i = list.length - 1; i >= 0; i--) { const s = list[i]; s.t += dt;
    const dx = P.x - s.x, dz = P.z - s.z, d = Math.hypot(dx, dz);
    if (d < SCRAP.magnet || s.pull) { s.pull = true; const sp = 30 + s.t * 10; s.vx = dx / d * sp; s.vz = dz / d * sp; s.vy = (5 - s.y) * 4 }
    else { s.vy -= 24 * dt; s.vx *= Math.exp(-dt * 3); s.vz *= Math.exp(-dt * 3) }
    s.x = clamp(s.x + s.vx * dt, -ARENA, ARENA); s.z = clamp(s.z + s.vz * dt, -ARENA, ARENA); s.y += s.vy * dt;
    if (s.y < 0.9) { s.y = 0.9; s.vy = Math.abs(s.vy) * 0.35 }
    if (d < 4.5) { got += s.v; list.splice(i, 1) } }
  for (let i = 0; i < list.length; i++) { const s = list[i], k = 0.8 + Math.min(1.2, s.v * 0.15);
    _q.setFromEuler(_e.set(0.5, s.t * 3, 0.3)); _p.set(s.x, s.y + Math.sin(s.t * 4) * 0.25, s.z); _s.setScalar(k); _m.compose(_p, _q, _s); mesh.setMatrixAt(i, _m) }
  mesh.count = list.length; mesh.instanceMatrix.needsUpdate = true;
  return got;
}
