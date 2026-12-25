// Mech Storm core: renderer, scene, camera, device tier, loaders, timers, small helpers.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { makeFinish } from './finish.js';
export { THREE };

export const $ = id => document.getElementById(id);
const Q = new URLSearchParams(location.search), TIER = Q.get('tier');
// an iPad says it is a Mac (and reports a fine pointer with a keyboard or trackpad attached), so count touch points too
const IPAD = navigator.maxTouchPoints > 1 && /Mac/.test(navigator.platform || navigator.userAgent);
// the primary pointer decides, not touch support: a Windows laptop with a touchscreen reports 'ontouchstart' but is a mouse-and-keyboard PC
export let TOUCH = TIER ? TIER !== 'desktop' : matchMedia('(pointer:coarse)').matches || IPAD;
export const PHONE = TIER ? TIER === 'phone' : TOUCH && Math.min(screen.width, screen.height) <= 500;
export const SHOWCASE = /showcase/.test(location.hash);
document.documentElement.classList.toggle('touch', TOUCH);
// a finger on the screen switches to the touch controls; moving a mouse switches back (touchscreen laptops, iPad with a trackpad)
if (!TIER) { addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !TOUCH) { TOUCH = true; document.documentElement.classList.add('touch') } }, { capture: true });
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && TOUCH && (e.movementX || e.movementY)) { TOUCH = false; document.documentElement.classList.remove('touch') } }, { capture: true }) }
export const rnd = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
// the city: 4 x 4 blocks of 44 m, 20 m streets between them; the playfield ends at the ring road
export const BLOCK = 44, ROAD = 20, PITCH = BLOCK + ROAD, ARENA = 2 * PITCH + 6;

// ---------- graphics tier ----------
// PC first. The browser is asked for the fast GPU (powerPreference); on a laptop Windows decides which chip the browser
// runs on. An NVIDIA, AMD or Apple GPU gets FULL quality; Intel integrated graphics, software renderers and touch devices
// get LITE (fewer aliens, smaller shadows, fewer particles). ?tier=full or ?tier=lite forces one.
export const GPU = (() => { try { const c = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }) || document.createElement('canvas').getContext('webgl'),
  e = c.getExtension('WEBGL_debug_renderer_info'); return String(c.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : c.RENDERER)) } catch { return '' } })();
const WEAK = /Intel|Iris|UHD|HD Graphics|SwiftShader|llvmpipe|Basic Render|Mali|Adreno|PowerVR/i;
export const LITE = TIER === 'full' ? false : TIER === 'lite' ? true : TOUCH || WEAK.test(GPU) || !GPU;
document.documentElement.classList.toggle('lite', LITE);

// ---------- renderer ----------
/* with the shared look (finish.js) the picture is smoothed in its own buffer, so smoothing the canvas too would only cost time */
export const R = new THREE.WebGLRenderer({ canvas: $('c'), antialias: !LITE && Q.get('look') === '0', powerPreference: 'high-performance' });
export let PR = +Q.get('pr') || Math.min(devicePixelRatio, TOUCH ? 1.5 : LITE ? 1 : 1.25);
R.setPixelRatio(PR); R.setSize(innerWidth, innerHeight);
R.toneMapping = THREE.AgXToneMapping; R.toneMappingExposure = 1.05;
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
export const S = new THREE.Scene();
export const FOG = 0x2a3442;
S.background = new THREE.Color(FOG); S.fog = new THREE.FogExp2(FOG, 0.0031);
export const cam = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 4, 900);
/* sun shadow redrawn every other frame (Steel Badge's trick): static shadows stay exact, moving ones lag one frame */
R.shadowMap.autoUpdate = false; let shF = 0;
/* the finishing pass (finish.js), Full tier only; null draws straight to the screen */
export const PIC = LITE ? null : makeFinish(R, S, cam);
export const draw = () => { R.shadowMap.needsUpdate = !(shF++ & 1); if (PIC && PIC.on) PIC.render(S); else R.render(S, cam) };
export const VIEW = { h: 62, back: 44 };
export function fitView() {
  R.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight;
  // portrait sees the same width of street by pulling the camera back
  const a = cam.aspect, k = a < 1 ? clamp(1.25 / a, 1, 2.1) : a < 1.5 ? 1.12 : 1;
  VIEW.h = 74 * k; VIEW.back = 50 * k; // wide view: about 1.5x the street of 0.2
  cam.updateProjectionMatrix(); if (PIC) PIC.fit();
}
addEventListener('resize', fitView); fitView();
// PC screens above 1080p scale the HUD up (index.html applies --ui when not on touch)
function uiScale() { document.documentElement.style.setProperty('--ui', Math.min(2, Math.max(1, Math.min(innerHeight / 1080, innerWidth / 1920))).toFixed(3)) }
addEventListener('resize', uiScale); uiScale();
const PR_MIN = TOUCH ? 0.9 : LITE ? 0.75 : 1;
export function lowerRes() { if (PR > PR_MIN) { PR = Math.max(PR_MIN, PR - 0.15); R.setPixelRatio(PR); if (PIC) PIC.fit() } }

// ---------- game clock timers (never setTimeout for gameplay) ----------
export const CLOCK = { t: 0 };
const LATER = [];
export const later = (dt, fn) => LATER.push({ at: CLOCK.t + dt, fn });
export function stepLater() { for (let i = LATER.length - 1; i >= 0; i--) if (LATER[i].at <= CLOCK.t) { const f = LATER[i].fn; LATER.splice(i, 1); f() } }
export const clearLater = () => LATER.length = 0;

// ---------- loading (retries: Pages returns 503s while it publishes) ----------
// 0.3.2: the city buildings and STORM-7 ship Draco-compressed (decoder bundled in lib/draco, no CDN)
const GL = new GLTFLoader(); GL.setMeshoptDecoder(MeshoptDecoder); GL.setDRACOLoader(new DRACOLoader().setDecoderPath('lib/draco/').setDecoderConfig({ type: 'wasm' }));
const TL = new THREE.TextureLoader();
export const LOAD = { req: 0, done: 0, onProg: null };
const prog = () => LOAD.onProg && LOAD.onProg(LOAD.done / Math.max(1, LOAD.req));
const retry = (f, p) => f(p).catch(() => new Promise(r => setTimeout(r, 900)).then(() => f(p))).catch(() => new Promise(r => setTimeout(r, 2500)).then(() => f(p + '?r=' + Date.now())));
const FLOATIFY = ['position', 'normal', 'uv'];
// city kit pieces each carry their own copy of the same T_* textures (94 copies of 26 images): share one of each
const TEXC = new Map(), SLOTS = ['map', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'];
function shareTex(m) { for (const s of SLOTS) { const t = m[s]; if (!t || !/^T_/.test(t.name || '')) continue;
  const k = t.name + '|' + (t.image ? t.image.width + 'x' + t.image.height : ''), c = TEXC.get(k); if (c && c !== t) { m[s] = c; t.dispose() } else TEXC.set(k, t) } }
function prep(g, keepN) { g.scene.traverse(o => {
  if (o.material) for (const m of [].concat(o.material)) { if (m.normalMap && !(keepN && !LITE)) { m.normalMap.dispose(); m.normalMap = null; m.needsUpdate = true } shareTex(m); if (m.map) m.map.anisotropy = LITE ? 2 : 8 }
  if (!o.geometry) return; for (const n of FLOATIFY) { const a = o.geometry.attributes[n]; if (!a || a.array instanceof Float32Array) continue;
    const f = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) f[i * a.itemSize + k] = a.getComponent(i, k);
    o.geometry.setAttribute(n, new THREE.BufferAttribute(f, a.itemSize)) } }); return g }
/* keepN: keep the surface-detail (normal) maps on the Full tier; everything else drops them to save memory */
export function load(p, keepN) { LOAD.req++; prog(); return retry(q => GL.loadAsync(q), p).then(g => { LOAD.done++; prog(); return prep(g, keepN) }, e => { LOAD.done++; prog(); throw e }) }
export const opt = p => load(p).catch(e => { console.warn('optional asset skipped', p, e); return null });
export function tex(n, rep = [1, 1]) {
  LOAD.req++;
  const t = TL.load('assets/tex/' + n + '.webp', () => { LOAD.done++; prog() }, undefined, () => { LOAD.done++; prog() });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); t.anisotropy = LITE ? 4 : 8; t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function fxTex(p) { const t = TL.load(p); t.colorSpace = THREE.SRGBColorSpace; return t }
export const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.3, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c) })();

// wrap a loaded model so its feet sit on y = 0, centred, scaled to a height (or a length), facing +Z
export function fit(obj, { h, len, yaw = 0 } = {}) {
  const wrap = new THREE.Group(), inner = new THREE.Group(); inner.add(obj); wrap.add(inner);
  obj.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(obj), sz = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
  const s = h ? h / sz.y : len / Math.max(sz.x, sz.z);
  obj.position.sub(new THREE.Vector3(c.x, b.min.y, c.z));
  inner.scale.setScalar(s); inner.rotation.y = yaw;
  wrap.userData.size = sz.multiplyScalar(s);
  return wrap;
}

// ---------- shared scratch ----------
export const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

// ---------- camera: high three-quarter view that leads your aim, trauma shake, hit-stop ----------
export const CAM = { x: 0, z: 0, trauma: 0, stop: 0, motion: 1, orbit: 0, title: false };
export const shake = k => CAM.trauma = Math.min(1, CAM.trauma + k * CAM.motion);
export const hitStop = s => CAM.stop = Math.max(CAM.stop, s);
export function stepCam(dt, px, pz, ax, az) {
  if (CAM.title) { // slow drift over the city for the title screen
    CAM.orbit += dt * 0.05; const r = 150; cam.position.set(Math.sin(CAM.orbit) * r, 95, Math.cos(CAM.orbit) * r); cam.lookAt(0, 0, 0); CAM.x = 0; CAM.z = 0; return }
  const tx = px + ax * 7, tz = pz + az * 4, k = 1 - Math.exp(-dt * 5);
  CAM.x += (tx - CAM.x) * k; CAM.z += (tz - CAM.z) * k;
  CAM.trauma = Math.max(0, CAM.trauma - dt * 1.4);
  const s = CAM.trauma * CAM.trauma, t = CLOCK.t * 29;
  const sx = s * 2.2 * (Math.sin(t * 1.3) + Math.sin(t * 2.9) * 0.5), sz = s * 2.2 * (Math.cos(t * 1.7) + Math.sin(t * 3.7) * 0.5);
  const x = clamp(CAM.x, -ARENA + 2, ARENA - 2) + sx, z = clamp(CAM.z, -ARENA - 6, ARENA - 4) + sz;
  cam.position.set(x, VIEW.h, z + VIEW.back); cam.lookAt(x, 0, z - 2);
  cam.rotation.z += s * 0.018 * Math.sin(t * 2.3);
}
