// Recorded sounds only (Sonniss GDC bundles and Pole Position's Warfare library from Jacob's Game Assets; see CREDITS.md).
// Every file is mono and loudness-normalised. Groups play round-robin with small pitch and level changes.
import { CAM } from './core.js';
// no Web Audio (some test browsers): a silent stand-in whose every node and param is a no-op, so the game still runs
function silentAC() { const any = () => new Proxy(function () {}, { get: (t, k) => k === 'value' ? 0 : k === 'connect' ? (() => any()) : any(), apply: () => any() });
  return { state: 'closed', currentTime: 0, destination: any(), resume() {}, suspend() {}, decodeAudioData: (b, ok, no) => no && no(new Error('no audio')),
    createGain: any, createDynamicsCompressor: any, createBufferSource: any, createStereoPanner: null } }
const ACtor = window.AudioContext || window.webkitAudioContext;
let AC; try { AC = ACtor ? new ACtor() : silentAC() } catch { AC = silentAC() }
const master = AC.createGain(); master.gain.value = 0.9;
const comp = AC.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 6; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
master.connect(comp).connect(AC.destination);
const sfxBus = AC.createGain(); sfxBus.gain.value = 0.55; sfxBus.connect(master);
const ambBus = AC.createGain(); ambBus.gain.value = 1; ambBus.connect(master);
const BUF = {}, BED = {};
const G = { boom: 3, hitmetal: 3, hitstone: 2, rico: 2 };
const ONE = ['laser', 'laser2', 'cannon', 'whoosh', 'rpg', 'nuke', 'farboom', 'carboom', 'artillery', 'collapse', 'glass', 'steps', 'servo', 'plasma', 'ship',
  'poweron', 'growl', 'lock', 'droidgun', 'ui', 'charge', 'v_detected', 'v_target', 'sub', 'crumble', 'jet', 'dalert', 'click', 'ambcity', 'ambfire', 'ambwind'];
const NAMES = [...ONE, ...Object.entries(G).flatMap(([k, n]) => Array.from({ length: n }, (_, i) => k + (i + 1)))];
export const loadSfx = () => Promise.all(NAMES.map(n => fetch('sfx/' + n + '.mp3').then(r => r.arrayBuffer()).then(b => new Promise((ok, no) => AC.decodeAudioData(b, ok, no))).then(d => BUF[n] = d).catch(() => {})));
const last = {}, recent = {}, live = {};
function pick(n) { const k = G[n]; if (!k) return n; let i; do { i = 1 + (Math.random() * k | 0) } while (k > 1 && i === last[n]); last[n] = i; return n + i }
// n: a file or group. x,z: world position (falloff from the camera's focus, stereo pan by screen side).
export function snd(n, { vol = 1, rate = 1, det = 0.08, x = null, z = null, gap = 0.03, delay = 0, max = 0, bus = sfxBus, off = 0, dur = 0 } = {}) {
  if (AC.state !== 'running') return null;
  const now = AC.currentTime; if (recent[n] && now - recent[n] < gap) return null;
  if (max && (live[n] || 0) >= max) return null;
  const f = pick(n), b = BUF[f]; if (!b) return null; recent[n] = now;
  const s = AC.createBufferSource(); s.buffer = b; s.playbackRate.value = rate * (1 + (Math.random() - .5) * det);
  const g = AC.createGain(); let v = vol * (1 + (Math.random() - .5) * 0.18), out = g;
  if (x !== null) { const dx = x - CAM.x, dz = z - CAM.z, d = Math.hypot(dx, dz);
    v *= 1 / (1 + Math.max(0, d - 25) * 0.025);
    if (AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = Math.max(-0.75, Math.min(0.75, dx / 60)); g.connect(p); out = p } }
  s.connect(g); out.connect(bus); g.gain.value = v;
  if (dur) { g.gain.setValueAtTime(v, now + delay + dur * 0.7); g.gain.linearRampToValueAtTime(0, now + delay + dur) }
  live[n] = (live[n] || 0) + 1; s.onended = () => { live[n]--; try { out.disconnect() } catch (e) {} };
  s.start(now + delay, off, dur || undefined); return s;
}
export function blastSound(x, z, big = 1) {
  snd('boom', { vol: 0.85 * big, x, z, gap: 0.06, det: 0.12, max: 5 }); if (big > 0.9) snd('sub', { vol: 0.6 * big, x, z, gap: 0.12, delay: 0.04 });
  duck(0.4, 1.1);
}
let duckT = 0;
export function duck(to = 0.4, hold = 1.1) { const t = AC.currentTime; ambBus.gain.cancelScheduledValues(t); ambBus.gain.setValueAtTime(ambBus.gain.value, t);
  ambBus.gain.linearRampToValueAtTime(to, t + 0.03); ambBus.gain.setTargetAtTime(1, t + hold * 0.4, hold * 0.35); duckT = performance.now() + hold * 400 }
function loopOn(n, vol) { if (BED[n] || !BUF[n]) return; const s = AC.createBufferSource(); s.buffer = BUF[n]; s.loop = true; const g = AC.createGain(); g.gain.value = vol;
  s.connect(g).connect(ambBus); s.start(); BED[n] = { s, g } }
let gustT = 6;
export function stepAmbience(dt, fire) {
  if (AC.state !== 'running') return;
  loopOn('ambcity', 0.4); loopOn('ambfire', 0);
  if (BED.ambfire) BED.ambfire.g.gain.setTargetAtTime(Math.min(0.5, fire * 0.12), AC.currentTime, 0.5);
  gustT -= dt; if (gustT <= 0) { gustT = 8 + Math.random() * 9; snd('ambwind', { vol: 0.3, bus: ambBus, det: 0.2 }) }
}
// ---------- music (Pixabay licence, see CREDITS.md) ----------
const TR = { fight: new Audio('music/battle.mp3'), calm: new Audio('music/fight.mp3'), boss: new Audio('music/boss.mp3') };
for (const a of Object.values(TR)) { a.loop = true; a.volume = 0; a.preload = 'auto' }
let cur = null, want = 0.22, musicOn = true, paused = false, fading = null;
export function music(name) { if (cur === TR[name]) return; const old = cur; cur = name ? TR[name] : null; if (cur) { cur.currentTime = 0; if (musicOn) cur.play().catch(() => {}) } fade(old, cur) }
function fade(old, nu) { let t = 0; clearInterval(fading); fading = setInterval(() => { t += 0.05; if (old) old.volume = Math.max(0, want * (1 - t)); if (nu) nu.volume = Math.min(want, want * t); if (t >= 1) { clearInterval(fading); fading = null; if (old) old.pause() } }, 50) }
setInterval(() => { if (!cur || fading) return; const k = performance.now() < duckT ? 0.5 : 1; cur.volume += (want * k - cur.volume) * 0.35 }, 50);
export function unlock() { if (AC.state !== 'running') AC.resume(); if (cur && cur.paused && musicOn && !paused) cur.play().catch(() => {}) }
export function pauseAudio(on) { paused = on; if (on) { if (AC.state === 'running') AC.suspend(); if (cur) cur.pause() } else { AC.resume(); if (cur && musicOn) cur.play().catch(() => {}) } }
export function setSfxVol(v) { master.gain.value = 0.9 * v }
export function setMusicOn(on) { musicOn = on; want = on ? 0.22 : 0; if (cur) { cur.volume = want; if (!on) cur.pause(); else if (!paused) cur.play().catch(() => {}) } }
export const AUDIO = { AC, BUF, NAMES, live, bed: BED };
