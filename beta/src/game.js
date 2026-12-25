// Mech Storm: waves, input (keyboard + mouse, twin-stick touch), HUD, radar, menus, showcase bot, test hook.
import { THREE, $, S, cam, TOUCH, LITE, GPU, SHOWCASE, rnd, clamp, CLOCK, CAM, LOAD, ARENA, PITCH, draw, stepCam, stepLater, clearLater, later, shake, lowerRes } from './core.js';
import { initFX, stepFX, beginFX, clearFX, FX, explosion } from './fx.js';
import { initCity, stepCity, fadeOccluders, followSun, WARDS, B, CITY, wardOf, clearRubble, pushOut } from './city.js';
import { CHUNK } from './rubble.js';
import { makeAlien } from './swarm.js';
import { dropScrap, stepScrap, clearScrap, shapeScrap } from './scrap.js';
import { dropSmash } from './smash.js';
import * as UN from './units.js';
import { loadUnits, spawnPlayer, resetPlayer, stepUnits, spawnEnemy, clearUnits, damage, P, U, KIND, BASE, wname } from './units.js';
import { loadSfx, snd, unlock, music, pauseAudio, setMusicOn, setSfxVol, stepAmbience, AUDIO } from './audio.js';

const VERSION = '0.8.1';
const SWARM_FIX = +(new URLSearchParams(location.search).get('swarm') || 0);
const CHANGES = [['0.8.1', 'Shadow edges hold still while the camera moves.'], ['0.8.0', 'STORM-7 in painted steel under a real sunset sky. Aliens with their own skin that fall and melt into the ground. Real broken concrete. Contact shadows, worn paint and a sharper picture on PC.'], ['0.7.3', 'Touch: both thumb sticks are always visible, labelled Move and Aim And Fire'], ['0.7.2', 'Pointer stays visible on menus; hides only in play once a controller or light gun is used (Jacob, 21 Dec).'],['0.7.1', 'Speed pass: no more 60 fps limit. On a gaming PC the game now runs at your screen\'s refresh rate, well over 100 fps in a full swarm.'],['0.7.0', 'Rework in progress: alien swarm, scrap and level-ups. PC first: full graphics on a gaming GPU, mouse aim on touchscreen laptops.'],['0.6.4', 'Dropships fly nose first (they flew backwards).'],['0.6.3', 'Enemies only shoot at you once they are on screen, so you always see who is firing.'],['0.6.2', 'Threat arrows stay clear of the HUD; a wave no longer ends while its last enemies are landing; faster start, with the first enemies landing just off screen.'],['0.6.1', 'Mouse pointer hides once a controller or light gun is used; moving the mouse brings it back.'],
  ['0.6.0', 'Controller support for Xbox and PlayStation pads. Left stick steers the legs, right stick twists the torso, right trigger fires the guns, RB missiles, LB artillery, A or the left trigger fires the jump jets and Start pauses. The D-pad picks an upgrade card between waves, and every menu works with the D-pad, A and B.'], ['0.5.2', 'iPad touch controls fixed: an iPad that reports itself as a Mac now gets the thumb sticks, and any screen switches to touch controls the moment you touch it. Falling debris lands on the pavement or the road and bounces off the buildings next door instead of passing through them, rubble crumbles away instead of sinking through the street, and buildings no longer flicker where they meet the pavement.'], ['0.5.0', 'Buildings now break apart. Heavy hits knock chunks out of the walls where they land, and a building that falls topples away from the blast and comes down in pieces that tumble, pile up in the street and kick up dust.'], ['0.4.0', 'A new enemy force built for Mech Storm in black and blood red: the quick Raider with twin autocannons, the Striker with shoulder rocket boxes, the spiked Elite with its siege cannon, and the Warlord boss with a gatling, a plasma cannon and missile racks. They walk like STORM-7, feet planted and torsos turning to aim, their guns kick when they fire, and wrecks slump and burn.'], ['0.3.1', 'Updates now always load in full: the game no longer mixes a new page with older cached code.'], ['0.3.0', 'No more overheating. Weapons from Void Ace: fast glowing bolts aimed at the lead point, missile lock-on, and weapon crates from heavy enemies with four guns, three launchers and two shoulder turrets, each up to Mk III. Wider camera.'], ['0.2.0', 'A new STORM-7 built for Mech Storm, walking like a mech: the legs steer like a tank and plant every footfall, the torso is a turret that twists toward your aim. Shared heat with a shutdown, stomping, an upgrade between waves, and enemies reach you faster.'], ['0.1.1', 'Torso locked to the legs: the whole mech turns toward your aim at a heavy, steady rate. Missiles now wreck buildings. A perimeter wall with checkpoint gates rings the city. Most enemies now hunt you down, and red arrows on the screen edge point to enemies you cannot see.'], ['0.1.0', 'First playable: one city of four wards, your mech with twin lasers, missile salvos, artillery and jump jets; raiders, strikers, tanks, gunships, dropships, elites and a boss every fifth wave.']];
export const G = { state: 'load', wave: 0, queue: [], spawnT: 0, breakT: 0, edges: [0, 1], paused: false, bot: SHOWCASE, best: +(localStorage.msBest || 0), boss: null, lostMsg: {} };
const DE = document.documentElement;
DE.classList.toggle('showcase', SHOWCASE); if (SHOWCASE) DE.classList.add('sc-wait');
const cap = (t, s) => { if (SHOWCASE && parent !== window) parent.postMessage({ jssCap: { t, s } }, '*') };

// ================= input =================
const K = {}; const INP = { mx: 0, mz: 0, ax: 0, az: 0, firing: false, assist: false, missile: false, strike: false, jump: false, aimPt: null };
let mouse = null, mouseDown = false;
addEventListener('keydown', e => { K[e.code] = true; if (G.state !== 'play') return;
  if (e.code === 'KeyE' || e.code === 'KeyF') INP.missile = true; if (e.code === 'KeyQ' || e.code === 'KeyR') INP.strike = true; if (e.code === 'Space' || e.code === 'ShiftLeft') INP.jump = true;
  if (e.code === 'Escape' || e.code === 'KeyP') pause(!G.paused) });
addEventListener('keyup', e => K[e.code] = false);
const cv = $('c');
cv.addEventListener('mousemove', e => mouse = [e.clientX, e.clientY]);
cv.addEventListener('mousedown', e => { unlock(); if (e.button === 0) mouseDown = true; if (e.button === 2 && G.state === 'play') INP.missile = true });
addEventListener('mouseup', e => { if (e.button === 0) mouseDown = false });
cv.addEventListener('contextmenu', e => e.preventDefault());
const RC = new THREE.Raycaster(), PL = new THREE.Plane(new THREE.Vector3(0, 1, 0), -2), HIT = new THREE.Vector3();
function groundPoint(sx, sy) { RC.setFromCamera({ x: sx / innerWidth * 2 - 1, y: -(sy / innerHeight) * 2 + 1 }, cam); return RC.ray.intersectPlane(PL, HIT) ? [HIT.x, HIT.z] : null }
// twin sticks: left half moves, right half aims and fires; buttons for missiles, artillery, jump
const STK = { L: { id: -1, x: 0, y: 0, dx: 0, dy: 0 }, R: { id: -1, x: 0, y: 0, dx: 0, dy: 0 } };
function stickEl(s, el) { const k = el.querySelector('i'); return () => { const on = s.id >= 0; el.style.left = on ? (s.x - 60) + 'px' : ''; el.style.top = on ? (s.y - 60) + 'px' : ''; /* let go: back to its resting place */ el.classList.toggle('on', s.id >= 0); k.style.transform = `translate(${s.dx * 40}px,${s.dy * 40}px)` } }
const drawL = stickEl(STK.L, $('stL')), drawR = stickEl(STK.R, $('stR'));
$('touch').addEventListener('touchstart', e => { unlock(); for (const t of e.changedTouches) { const s = t.clientX < innerWidth / 2 ? STK.L : STK.R; if (s.id >= 0) continue; s.id = t.identifier; s.x = t.clientX; s.y = t.clientY; s.dx = s.dy = 0 } drawL(); drawR(); e.preventDefault() }, { passive: false });
$('touch').addEventListener('touchmove', e => { for (const t of e.changedTouches) for (const s of [STK.L, STK.R]) if (s.id === t.identifier) { let dx = (t.clientX - s.x) / 50, dy = (t.clientY - s.y) / 50; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l } s.dx = dx; s.dy = dy } drawL(); drawR(); e.preventDefault() }, { passive: false });
const tend = e => { for (const t of e.changedTouches) for (const s of [STK.L, STK.R]) if (s.id === t.identifier) { s.id = -1; s.dx = s.dy = 0 } drawL(); drawR() };
$('touch').addEventListener('touchend', tend); $('touch').addEventListener('touchcancel', tend);
for (const [id, f] of [['bMsl', 'missile'], ['bStr', 'strike'], ['bJmp', 'jump']]) $(id).addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); unlock(); INP[f] = true }, { passive: false });
$('bPause').addEventListener('click', () => pause(true));
// guns fire on their own whenever aim assist has a target in the torso's cone (holding fire still works)
function readInput() {
  if (window.__drive) { Object.assign(INP, window.__drive); return } // test hook
  if (G.bot) return botInput();
  INP.ax = INP.az = 0; INP.firing = false; INP.aimPt = null; readControls();
  // not aiming yourself: the torso swings onto the nearest enemy in gun range
  if (Math.hypot(INP.ax || 0, INP.az || 0) < 0.1 && !INP.aimPt) { let best = null, bd = 64;
    for (const e of U.list) { if (!e.alive || e.leave) continue; const d = Math.hypot(e.x - P.x, e.z - P.z); if (d < bd) { bd = d; best = e } }
    if (best) { INP.ax = (best.x - P.x) / bd; INP.az = (best.z - P.z) / bd } INP.assist = true }
  if (!INP.firing && P.lock && P.lock.alive) INP.firing = true;
}
function readControls() {
  let mx = 0, mz = 0; if (K.KeyW || K.ArrowUp) mz -= 1; if (K.KeyS || K.ArrowDown) mz += 1; if (K.KeyA || K.ArrowLeft) mx -= 1; if (K.KeyD || K.ArrowRight) mx += 1;
  if (STK.L.id >= 0) { mx = STK.L.dx; mz = STK.L.dy }
  INP.mx = mx; INP.mz = mz;
  if (STK.R.id >= 0) { const l = Math.hypot(STK.R.dx, STK.R.dy); INP.ax = STK.R.dx; INP.az = STK.R.dy; INP.firing = l > 0.25; INP.assist = true }
  else if (TOUCH) { INP.ax = INP.az = 0; INP.firing = false; INP.assist = true }
  INP.pad = false;
  if (padOn && padGp) { // controller: wins over the mouse while it was the last thing used
    const gp = padGp, st = i => { const x = gp.axes[i] || 0, y = gp.axes[i + 1] || 0, l = Math.hypot(x, y); if (l < 0.16) return [0, 0]; const k = Math.min(1, (l - 0.16) / 0.8) / l; return [x * k, y * k] }; /* round dead zone: aim no longer sticks to up, down, left and right */
    const [lx, ly] = st(0), [rx, ry] = st(2); if (lx || ly) { INP.mx = lx; INP.mz = ly }
    if (Math.hypot(rx, ry) > 0.2) { INP.ax = rx; INP.az = ry } else INP.ax = INP.az = 0; // stick at rest: the torso holds its aim
    const rt = gp.buttons[7] ? gp.buttons[7].value || (gp.buttons[7].pressed ? 1 : 0) : 0;
    INP.firing = rt > 0.25 || !!K.KeyJ; INP.assist = true; INP.aimPt = null; INP.pad = true; return;
  }
  if (!TOUCH && mouse) { const g = groundPoint(mouse[0], mouse[1]); if (g) { INP.aimPt = g; INP.ax = g[0] - P.x; INP.az = g[1] - P.z } INP.firing = mouseDown || !!K.KeyJ; INP.assist = true }
}
// ---- game controller (standard mapping): sticks, RT guns, RB missiles, LB artillery, A or LT jump jets, Start pause,
// D-pad left / up / right takes upgrade card 1 / 2 / 3. Menus are driven by the studio pad kit (jss-pad.js).
const PADP = []; let padOn = false, padGp = null, padGrace = 0;
const KBD = [...document.querySelectorAll('#wpn kbd')], KEYS = KBD.map(k => k.textContent);
const cardKey = i => padOn ? ['\u25c0', '\u25b2', '\u25b6'][i] : String(i + 1);
function padGlyphs() {
  const g = window.JSSPAD && JSSPAD.ps ? ['R2', 'R1', 'L1', '\u2715'] : ['RT', 'RB', 'LB', 'A'];
  KBD.forEach((k, i) => k.textContent = padOn ? g[i] : KEYS[i]);
  document.querySelectorAll('#upg .uc b').forEach((b, i) => b.textContent = cardKey(i));
}
function padTick() { // every frame, paused or not, so presses that a menu used never leak into play
  const J = window.JSSPAD, gp = !SHOWCASE && J ? J.pad() : null;
  const on = !!gp && (J.active || gp.buttons.some(x => x.pressed) || gp.axes.some(v => Math.abs(v) > 0.5)) && !G.bot; // a press counts even before the kit sees it
  padGp = gp;
  if (on !== padOn) { padOn = on; DE.classList.toggle('pad', on); padGlyphs(); if (!on) { INP.firing = false; INP.mx = INP.mz = INP.ax = INP.az = 0 } }
  if (!gp) { PADP.length = 0; return }
  const b = i => !!(gp.buttons[i] && gp.buttons[i].pressed), e = i => b(i) && !PADP[i];
  if (on && (G.state === 'play' || G.state === 'break') && !G.paused) {
    if (e(9)) { pause(true); padGrace = performance.now() + 300 }
    else {
      if (offer) { if (e(14)) takeUpgrade(0); else if (e(12) || e(13)) takeUpgrade(1); else if (e(15)) takeUpgrade(2) }
      if (e(5)) INP.missile = true; if (e(4)) INP.strike = true; if (e(0) || e(6)) INP.jump = true;
    }
  }
  for (let i = 0; i < gp.buttons.length; i++) PADP[i] = b(i);
}
window.JSS_PAD = {
  playing: () => SHOWCASE || ((G.state === 'play' || G.state === 'break') && !G.paused) || performance.now() < padGrace,
  start: () => { if (G.paused) pause(false); else if (G.state === 'title') $('bDeploy').click(); else if (G.state === 'over') $('bAgain').click() },
  back: () => { const c = $('chg'); if (c.classList.contains('on')) { c.classList.remove('on'); return true } return false }
};
// the showcase bot: keeps a fighting distance from the nearest threat, strafes, fires everything
let botSide = 1, botT = 0;
function botInput() {
  let tgt = null, bd = 1e9; for (const e of U.list) { if (!e.alive) continue; const d = Math.hypot(e.x - P.x, e.z - P.z); if (d < bd) { bd = d; tgt = e } }
  botT -= 1 / 60; if (botT <= 0) { botT = rnd(2, 4); botSide *= -1 }
  if (!tgt) { INP.mx = -P.x / 60; INP.mz = -P.z / 60; INP.firing = false; INP.ax = INP.az = 0; return }
  const dx = tgt.x - P.x, dz = tgt.z - P.z, l = bd || 1, want = bd > 38 ? 1 : bd < 22 ? -0.8 : 0;
  INP.mx = dx / l * want - dz / l * 0.6 * botSide; INP.mz = dz / l * want + dx / l * 0.6 * botSide;
  INP.ax = dx; INP.az = dz; INP.firing = bd < 70; INP.assist = true; INP.aimPt = [tgt.x, tgt.z];
  if (bd < 70 && P.mslCd <= 0) INP.missile = true;
  if (P.strCd <= 0) { let n = 0; for (const e of U.list) if (e.alive && Math.hypot(e.x - tgt.x, e.z - tgt.z) < 18) n++; if (n >= 3 || tgt.kind === 'boss') INP.strike = true }
  if (P.jmpCd <= 0 && (P.hp < P.max * 0.5 && bd < 18 || Math.random() < 0.003)) INP.jump = true;
}

// ================= waves =================
const COST = { raider: 1, tank: 2, striker: 3, dropship: 4, gunship: 4, heavy: 5, elite: 8 };
const UNLOCK = { raider: 1, tank: 1, striker: 2, dropship: 2, gunship: 3, heavy: 4, elite: 6 };
function buildWave(n) {
  let budget = 5 + n * 4 + Math.floor(n * n * 0.35); const q = []; const pool = Object.keys(COST).filter(k => UNLOCK[k] <= n);
  // each wave leans on one or two types so waves feel different
  const fav = pool[(n * 3) % pool.length];
  while (budget > 0) { const k = Math.random() < 0.35 ? fav : pool[(Math.random() * pool.length) | 0]; if (COST[k] > budget && budget < 2) { q.push('raider'); break } if (COST[k] > budget) continue; q.push(k); budget -= COST[k] }
  if (n % 5 === 0) q.splice(Math.floor(q.length / 3), 0, 'boss');
  return q;
}
const ROADS = [-2 * PITCH, -PITCH, 0, PITCH, 2 * PITCH];
function edgePoint(e, fly) { const r = ROADS[1 + ((Math.random() * 3) | 0)] + rnd(-4, 4), far = fly ? ARENA + 90 : ARENA - 4;
  return e === 0 ? [r, -far] : e === 1 ? [far, r] : e === 2 ? [r, far] : [-far, r] }
function nearEdge() { const d = [P.z + ARENA, ARENA - P.x, ARENA - P.z, P.x + ARENA]; return d.indexOf(Math.min(...d)) }
// a wave's first group lands just off screen (75 units out on your nearest road), not at the map edge, so contact comes fast
function nearPoint(e) { const r = ROADS.slice(1, 4).reduce((a, b) => Math.abs(b - (e & 1 ? P.z : P.x)) < Math.abs(a - (e & 1 ? P.z : P.x)) ? b : a) + rnd(-3, 3), far = ARENA - 4, D = 75;
  return e === 0 ? [r, Math.max(-far, P.z - D)] : e === 1 ? [Math.min(far, P.x + D), r] : e === 2 ? [r, Math.min(far, P.z + D)] : [Math.max(-far, P.x - D), r] }
function startWave() {
  G.sent = false; G.wave++; G.queue = buildWave(G.wave); G.spawnT = 0.8; G.state = 'play'; G.edges = [(Math.random() * 4) | 0]; G.edges.push((G.edges[0] + 1 + ((Math.random() * 3) | 0)) % 4);
  const dir = ['North', 'East', 'South', 'West'];
  msg('Wave ' + G.wave, G.wave % 5 === 0 ? 'Heavy Signature Inbound' : 'Contacts From The ' + dir[G.edges[0]] + ' And ' + dir[G.edges[1]]);
  snd('v_detected', { vol: 0.6, delay: 0.3 }); snd('dalert', { vol: 0.4 });
  music(G.wave % 5 === 0 ? 'boss' : 'fight'); cap('Wave ' + G.wave, 'Hold the wards');
}
function stepWave(dt) {
  if (G.state === 'break') { G.breakT -= dt; if (G.breakT <= 0 && offer) takeUpgrade(0); $('wv').textContent = G.wave ? 'Next Wave In ' + Math.ceil(G.breakT) : 'Deploying'; if (G.breakT <= 0) startWave(); return }
  if (G.state !== 'play') return;
  // alien infantry: keep a swarm topped up around you; packs land just off screen. ?swarm=N fixes the size (density tests)
  G.swT = (G.swT || 0) - dt; let sw = 0; for (const e of U.list) if (e.sw && e.alive && !e.leave) sw++;
  const swWant = SWARM_FIX || Math.min(LITE ? 120 : 320, 10 + G.wave * 5);
  if (G.swT <= 0 && sw < swWant) { G.swT = rnd(0.8, 1.5); const n = Math.min(swWant - sw, Math.ceil(swWant / 12) + ((Math.random() * 8) | 0)), a = Math.random() * Math.PI * 2; // bigger swarms land in bigger packs
    const cx = clamp(P.x + Math.sin(a) * 78, -ARENA + 4, ARENA - 4), cz = clamp(P.z + Math.cos(a) * 78, -ARENA + 4, ARENA - 4);
    for (let i = 0; i < n; i++) { const e = makeAlien(cx + rnd(-5, 5), cz + rnd(-5, 5)); pushOut(e, e.r); U.list.push(e) } }
  G.spawnT -= dt; const alive = U.list.filter(e => e.alive && !e.leave && !e.sw).length, capN = LITE ? 11 : 15;
  if (G.spawnT <= 0 && G.queue.length && alive < capN) {
    G.spawnT = rnd(3.5, 6.5) * (G.wave < 3 ? 1.2 : 1); const first = !G.sent; G.sent = true; const edge = first ? nearEdge() : G.edges[(Math.random() * G.edges.length) | 0], n = Math.min(G.queue.length, 1 + ((Math.random() * 3) | 0));
    for (let i = 0; i < n; i++) { const k = G.queue.shift(), fly = !!KIND[k].fly, [x, z] = first && !fly ? nearPoint(edge) : edgePoint(edge, fly);
      const e = spawnEnemy(k, x + rnd(-3, 3) * i, z + rnd(-3, 3) * i, { ward: wardOf(x + rnd(-2, 2) || 1, z + rnd(-2, 2) || 1), cargo: k === 'dropship' ? 3 : 0, hunt: k !== 'dropship' && Math.random() < 0.6, hpK: 1 + (G.wave - 1) * 0.06 });
      if (k === 'boss') { G.boss = e; msg('Warlord', 'Heavy Assault Frame'); snd('growl', { vol: 0.9 }); cap('Boss', 'Heavy assault frame') }
      if (k === 'gunship') snd('ship', { vol: 0.5, x: e.x, z: e.z }) } }
  // count again: a group that spawned this frame must hold the wave open
  if (!G.queue.length && !U.list.some(e => e.alive && !e.leave && !e.sw)) { for (const e of U.list) if (e.sw) e.leave = true; waveClear() }
}
// one upgrade between waves: three cards, tap one (or press 1, 2, 3, or D-pad left, up, right); auto-picks the first if time runs out
const UPG = [
  ['Autoloader', 'Missiles reload 20 % faster', () => P.reload *= 0.8],
  ['Missile Racks', '+4 missiles per salvo', () => P.extraMsl += 4],
  ['Armor Plating', '+250 armor, fully repaired', () => { P.max += 250; P.hp = P.max }],
  ['Actuators', 'Legs and torso turn 25 % faster', () => P.act *= 1.25],
  ['Focusing Lens', 'Guns hit 20 % harder', () => P.lzr *= 1.2],
  ['Jet Booster', 'Jump jets recharge 30 % faster', () => P.jmpMax *= 0.7]];
let offer = null;
function offerUpgrades(title) {
  const pool = UPG.slice().sort(() => Math.random() - 0.5); offer = pool.slice(0, 3);
  if (G.bot || SHOWCASE) { offer[0][2](); offer = null; return }
  $('upg').innerHTML = '<div class="uh">' + (title ? title + ' · ' : '') + 'Choose An Upgrade</div>' + offer.map((u, i) => `<button class="uc" data-i="${i}"><b>${cardKey(i)}</b><span>${u[0]}</span><i>${u[1]}</i></button>`).join('');
  $('upg').classList.add('on');
}
function takeUpgrade(i) { if (!offer || !offer[i]) return; offer[i][2](); msg(offer[i][0], offer[i][1]); offer = null; $('upg').classList.remove('on'); snd('poweron', { vol: 0.5 }); nextPick() }
$('upg').addEventListener('click', e => { const b = e.target.closest('.uc'); if (b) takeUpgrade(+b.dataset.i) });
addEventListener('keydown', e => { if (offer && /^Digit[1-3]$/.test(e.code)) takeUpgrade(+e.code.slice(5) - 1) });
U.onMsg = (t, s) => msg(t, s);
U.onLoadout = () => { $('lout').innerHTML = `<b>${wname(P.gun)}</b> · ${wname(P.lnc)}${P.tur ? ' · ' + wname(P.tur) : ''}`; $('bMsl').querySelector('span').textContent = { salvo: 'Missiles', swarm: 'Swarm', torp: 'Torpedo' }[P.lnc] };
function waveClear() {
  G.state = 'break'; G.breakT = 11; G.boss = null;
  const held = WARDS.reduce((s, w) => s + w.hp, 0) / 4, bonus = Math.round(held * 1500 * G.wave);
  U.score += bonus; P.hp = Math.min(P.max, P.hp + P.max * 0.35);
  msg('Wave ' + G.wave + ' Cleared', 'City Held ' + Math.round(held * 100) + ' %  ·  Bonus ' + bonus.toLocaleString() + '  ·  Armor Repaired');
  music('calm'); cap('Wave cleared', 'City held ' + Math.round(held * 100) + '%');
}

// ================= HUD =================
let msgT = 0;
function msg(t, s) { $('msgT').textContent = t; $('msgS').textContent = s || ''; const m = $('msg'); m.classList.remove('on'); void m.offsetWidth; m.classList.add('on') }
// scrap is XP: aliens drop one piece, machines a burst, fallen buildings a big burst
CITY.onFall = b => { if (G.state === 'play' || G.state === 'break') dropScrap(b.cx, b.cz, 10, 2) };
const need = n => 6 + n * 7; // level 1 to 2 takes 13 scrap, then 7 more each level
function gainXP(v) { G.xp += v; while (G.xp >= need(G.lv)) { G.xp -= need(G.lv); G.lv++; G.picks++; snd('poweron', { vol: 0.4 }) } if (!offer) nextPick() }
function nextPick() { if (G.picks > 0 && G.state === 'play') { G.picks--; offerUpgrades('Level ' + G.lv) } }
U.onKill = e => { if (e.sw) dropScrap(e.x, e.z, 1, 1); else dropScrap(e.x, e.z, e.k.big ? 8 : 4, 2);
  if (e.kind === 'boss') { msg('Warlord Down', '+' + e.k.score.toLocaleString()); cap('Boss down', '') } };
U.onHurt = () => { const h = $('hurt'); h.classList.remove('on'); void h.offsetWidth; h.classList.add('on') };
U.onDie = () => { if (G.bot) { later(1.5, () => { resetPlayer(); P.god = true }); return } gameOver('Mech Destroyed') };
let floatT = 0; function floatMsg(s) { const f = $('float'); f.textContent = s; f.classList.remove('on'); void f.offsetWidth; f.classList.add('on') }
const wardEls = WARDS.map((w, i) => { const d = document.createElement('div'); d.className = 'ward'; d.innerHTML = `<b>${w.name}</b><span><i></i></span>`; $('wards').appendChild(d); return d });
const rad = $('radar'), rg = rad.getContext('2d');
// off-screen threat arrows: one chevron on the screen edge per enemy you can't see, pointing at it
const THR = [], _v = new THREE.Vector3();
for (let i = 0; i < 10; i++) { const d = document.createElement('i'); d.className = 'thr'; $('thrs').appendChild(d); THR.push(d) }
// threat arrows stay in the clear band between the top plates and the weapon cards / touch buttons
let thrBand = null, thrBandT = -1e9;
function hudBand(H) {
  const now = performance.now(); if (thrBand && now - thrBandT < 500 && now >= thrBandT) return thrBand; thrBandT = now;
  let top = 0, bot = H;
  for (const id of ['mech', 'wards', 'wave', 'bPause']) { const r = $(id).getBoundingClientRect(); if (r.height) top = Math.max(top, r.bottom) }
  for (const id of ['wpn', 'tbtn']) { const r = $(id).getBoundingClientRect(); if (r.height) bot = Math.min(bot, r.top) }
  return thrBand = [Math.max(0.2, 1 - 2 * (top + 14) / H), Math.max(0.2, 1 - 2 * (H - bot + 14) / H)];
}
function threats() {
  let n = 0; const W = innerWidth, H = innerHeight, [yUp, yDn] = hudBand(H);
  if (G.state === 'play' || G.state === 'break') for (const e of U.list) { if (!e.alive || e.sw || n >= THR.length) continue;
    _v.set(e.x, (e.fly || 0) + e.hh * 0.5, e.z).project(cam); let x = _v.x, y = _v.y; const behind = _v.z > 1;
    if (!behind && Math.abs(x) < 0.98 && Math.abs(y) < 0.96) continue;
    if (behind) { x = -x; y = -y } const m = Math.max(Math.abs(x) / 0.9, y > 0 ? y / yUp : -y / yDn) || 1; x /= m; y /= m;
    const el = THR[n++], a = Math.atan2(-y * H, x * W), big = e.k.big || e.kind === 'boss';
    el.style.transform = `translate(${(x + 1) / 2 * W}px,${(1 - y) / 2 * H}px) rotate(${a}rad) scale(${big ? 1.35 : 1})`; el.style.display = 'block'; el.classList.toggle('air', !!e.fly) }
  for (let i = n; i < THR.length; i++) THR[i].style.display = 'none';
}
let hudT = 0;
function hud(dt) {
  hudT -= dt; if (hudT > 0) return; hudT = 0.1;
  $('hpI').style.width = (P.hp / P.max * 100) + '%'; $('hpw').classList.toggle('low', P.hp < P.max * 0.3); $('hpN').textContent = Math.ceil(P.hp);
  $('sc').textContent = Math.max(0, U.score).toLocaleString();
  if (G.lv) { $('xpI').style.width = Math.min(100, G.xp / need(G.lv) * 100) + '%'; $('lvN').textContent = 'Lv ' + G.lv }
  if (G.state === 'play') $('wv').textContent = 'Wave ' + G.wave;
  $('hs').textContent = U.list.filter(e => e.alive && !e.leave).length + G.queue.length;
  WARDS.forEach((w, i) => { const el = wardEls[i]; el.querySelector('i').style.width = (w.hp * 100) + '%'; el.classList.toggle('low', w.hp < 0.5); el.classList.toggle('lost', w.hp < 0.3);
    if (w.hp < 0.3 && !G.lostMsg[i] && G.state !== 'title') { G.lostMsg[i] = 1; msg(w.name + ' Has Fallen', 'Hold The Other Wards'); snd('v_detected', { vol: 0 }) } });
  for (const [id, cd, mx] of [['bMsl', P.mslCd, P.mslMax], ['bStr', P.strCd, P.strMax], ['bJmp', P.jmpCd, P.jmpMax]]) { const el = $(id); el.style.setProperty('--k', (1 - cd / mx).toFixed(3)); el.classList.toggle('rdy', cd <= 0); $(id + 'D').style.setProperty('--k', (1 - cd / mx).toFixed(3)); $(id + 'D').classList.toggle('rdy', cd <= 0) }
  $('cl').textContent = Math.round(CITY.collateral / 100).toLocaleString();
  const bb = $('boss'); if (G.boss && G.boss.alive) { bb.classList.add('on'); bb.querySelector('i').style.width = (G.boss.hp / G.boss.max * 100) + '%' } else bb.classList.remove('on');
  // radar: 1 px = 2 m around you
  const W = rad.width, k = W / 2 / 110; rg.clearRect(0, 0, W, W); rg.save(); rg.translate(W / 2, W / 2);
  rg.fillStyle = 'rgba(160,190,210,.16)'; for (const b of B) if (b.alive) rg.fillRect((b.x0 - P.x) * k, (b.z0 - P.z) * k, b.w * k, b.d * k);
  for (const e of U.list) { if (!e.alive) continue; rg.fillStyle = e.sw ? '#8dff6a' : e.fly ? '#ffb347' : e.k.big ? '#ff5050' : '#ff7a5a'; const s = e.sw ? 2 : e.k.big ? 4 : 3; rg.fillRect((e.x - P.x) * k - s / 2, (e.z - P.z) * k - s / 2, s, s) }
  rg.fillStyle = '#7fe0ff'; rg.beginPath(); rg.arc(0, 0, 3.5, 0, 7); rg.fill(); rg.restore();
}

// ================= flow =================
function setState(s) { G.state = s; for (const id of ['title', 'over', 'pause']) $(id).classList.remove('on'); $('hud').classList.toggle('on', s === 'play' || s === 'break') }
function start() {
  unlock(); clearUnits(); clearFX(); clearLater(); resetCity(); resetPlayer(); U.onLoadout(); G.wave = 0; G.lostMsg = {}; U.score = 0; G.lv = 1; G.xp = 0; G.picks = 0; clearScrap(); CITY.collateral = 0;
  CAM.title = false; setState('break'); G.breakT = 1.2; offer = null; $('upg').classList.remove('on'); P.god = G.bot;
  if (SHOWCASE) { later(1.2, () => DE.classList.remove('sc-wait')) }
}
let cityReset = null;
function resetCity() { if (cityReset) cityReset() }
function gameOver(why) {
  setState('over'); music(null); offer = null; $('upg').classList.remove('on');
  const best = Math.max(G.best, U.score); const nb = U.score > G.best; G.best = best; localStorage.msBest = best;
  $('ovT').textContent = why; $('ovS').innerHTML = `<div><b>${G.wave}</b>Wave</div><div><b>${Math.max(0, U.score).toLocaleString()}</b>Score</div><div><b>${U.kills}</b>Kills</div><div><b>${CITY.fallen}</b>Buildings Lost</div>`;
  $('ovB').textContent = nb ? 'New Best!' : 'Best ' + best.toLocaleString(); $('over').classList.add('on');
}
function checkCity() { if (G.state !== 'play' && G.state !== 'break') return; if (WARDS.filter(w => w.hp < 0.3).length >= 3) { if (G.bot) return; gameOver('The City Has Fallen') } }
function pause(on) { if (G.state !== 'play' && G.state !== 'break') return; G.paused = on; pauseAudio(on); $('pause').classList.toggle('on', on) }
window.closeGame = () => { location.href = '../../showcase/#mech-storm' };
$('bDeploy').addEventListener('click', () => { snd('ui', { vol: 0.5 }); start() });
$('bAgain').addEventListener('click', () => { snd('ui', { vol: 0.5 }); start() });
$('bQuit').addEventListener('click', () => closeGame()); $('bQuit2').addEventListener('click', () => closeGame());
$('bResume').addEventListener('click', () => pause(false));
$('bMenu').addEventListener('click', () => { pause(false); toTitle() });
$('tgMus').addEventListener('click', e => { const on = e.target.classList.toggle('off'); setMusicOn(!on); localStorage.msMus = on ? 0 : 1 });
$('tgSfx').addEventListener('click', e => { const on = e.target.classList.toggle('off'); setSfxVol(on ? 0 : 1); localStorage.msSfx = on ? 0 : 1 });
if (localStorage.msMus === '0') { $('tgMus').classList.add('off'); setMusicOn(false) } if (localStorage.msSfx === '0') { $('tgSfx').classList.add('off'); setSfxVol(0) }
$('ver').textContent = 'v' + VERSION; $('chg').innerHTML = CHANGES.map(([v, t]) => `<p><b>${v}</b> ${t}</p>`).join('');
function toTitle() { setState('title'); offer = null; $('upg').classList.remove('on'); $('title').classList.add('on'); CAM.title = true; music(null); $('best').textContent = G.best ? 'Best ' + G.best.toLocaleString() : '' }

// ================= loop =================
let last = performance.now(), slow = 0, fpsN = 0, fpsT = 0;
const STATS = { fps: 0 };
/* 21 Dec: pointer rule. The pointer hides only in live play (no pause, no upgrade cards) and only once a controller or light gun is used; jss-pad.js does the hiding. */
let curOn = null;
function curSync() { const on = (G.state === 'play' || G.state === 'break') && !G.paused && !offer; if (on !== curOn) { curOn = on; window.jssCursor && jssCursor.play(on) } }
function frame(now) {
  curSync();
  requestAnimationFrame(frame);
  /* no frame cap: the game runs at the screen's refresh rate (100+ fps on a PC; 0.7.0 held everything at 60) */
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  fpsN++; fpsT += dt; if (fpsT > 1) { STATS.fps = fpsN / fpsT; fpsN = 0; fpsT = 0; if (STATS.fps < 40 && G.state === 'play') { if (++slow > 3) { lowerRes(); slow = 0 } } else slow = 0 }
  if (G.state === 'load') return;
  padTick();
  if (G.paused || offer && G.state === 'play') { draw(); return } // level-up cards pause the fight
  if (CAM.stop > 0) { CAM.stop -= dt; dt *= 0.08 }
  CLOCK.t += dt; stepLater(); beginFX();
  if (G.state === 'play' || G.state === 'break') { readInput(); stepUnits(dt, INP); stepWave(dt); checkCity(); const xp = stepScrap(dt, P); if (xp) gainXP(xp) }
  else if (G.state === 'over') stepUnits(dt, { mx: 0, mz: 0, ax: 0, az: 0 });
  stepCity(dt); stepFX(dt);
  stepCam(dt, P.x, P.z, G.state === 'play' ? (P.dirX || 0) : 0, G.state === 'play' ? (P.dirZ || 0) : 0);
  followSun(CAM.x, CAM.z); if (!CAM.title) fadeOccluders(cam.position.x, cam.position.y, cam.position.z, P.x, P.z, dt); stepAmbience(dt, CITY.burning);
  // the aim reticle sits where your lasers are going
  if (!TOUCH && mouse && G.state === 'play') { const r = $('ret'); r.style.transform = `translate(${mouse[0]}px,${mouse[1]}px)`; r.classList.toggle('lock', !!P.lock) }
  hud(dt); threats(); draw();
}

// ================= boot =================
async function boot() {
  LOAD.onProg = k => { const l = $('ldI'); if (l) l.style.width = (k * 100).toFixed(0) + '%' };
  initFX();
  // keep a pristine copy of the city to rebuild between games
  await Promise.all([initCity(), loadUnits(), loadSfx()]);
  if (CHUNK.geo.length) { FX.chunks.shape(CHUNK.geo[0]); shapeScrap(CHUNK.geo[1] || CHUNK.geo[0]) }
  cityReset = makeCityReset();
  spawnPlayer(); resetPlayer();
  $('load').classList.add('done'); setTimeout(() => $('load').remove(), 700);
  requestAnimationFrame(frame);
  if (SHOWCASE) start(); else toTitle();
}
// rebuilding the city: restore every building's model, health and fires; clear rubble
function makeCityReset() {
  const snap = B.map(b => ({ b, hp: b.max }));
  return () => { for (const { b } of snap) { dropSmash(b); b.lastHit = null; b.rubbled = false; b.hp = b.max; b.alive = true; b.fall = -1; b.fires.length = 0; b.smoke = 0; b.g.position.y = 0.36; b.g.rotation.set(0, 0, 0); b.g.visible = true; if (!b.g.parent) S.add(b.g) }
    for (const w of WARDS) { w.cur = w.max; w.hp = 1 } CITY.fallen = 0; CITY.burning = 0; CITY.collateral = 0;
    clearRubble() };
}
boot();
// test hook for automated checks (Playwright): state, units and a few controls
window.MS = { UN, FX, INP, G, P, U, B, WARDS, CITY, STATS, AUDIO, start, startWave, spawnEnemy, explosion, bot(on) { G.bot = on; P.god = on }, kill() { for (const e of U.list) if (e.alive) damage(e, 1e6, e.x, 2, e.z) }, version: VERSION, gpu: GPU, lite: LITE };
