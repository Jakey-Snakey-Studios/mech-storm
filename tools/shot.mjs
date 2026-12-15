// Headless test on the RTX: serves the game, runs the showcase bot through a fight, saves screenshots.
// usage: node shot.mjs <outDir> [width height] [scenario]   (muted, capped at ~45 s, always closes)
import { chromium } from 'playwright-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..');
const [out = 'shots', W = 844, H = 390, scen = 'fight', tier = ''] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.json': 'application/json' };
const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0].split('#')[0])); fs.readFile(p.endsWith(path.sep) ? p + 'index.html' : p, (e, d) => { if (e) { r.writeHead(404); r.end(); return } r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(d) }) }).listen(0);
const port = srv.address().port;
const browser = await chromium.launch({ executablePath: process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader=false', '--autoplay-policy=no-user-gesture-required'] });
const kill = setTimeout(() => { console.log('TIMEOUT'); browser.close(); srv.close(); process.exit(2) }, 60000);
try {
  const page = await browser.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1, hasTouch: !!tier, isMobile: false });
  const errs = []; page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text()) }); page.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await page.goto(`http://localhost:${port}/index.html${tier ? '?tier=' + tier : ''}`);
  const gpu = await page.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'); const x = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(x.UNMASKED_RENDERER_WEBGL) });
  console.log('GPU', gpu); if (!/NVIDIA|RTX/i.test(gpu)) { console.log('NOT ON RTX, stopping'); throw new Error('wrong gpu') }
  await page.waitForFunction(() => window.MS && MS.G.state !== 'load', null, { timeout: 40000 });
  await page.screenshot({ path: out + '/0-title.jpg', quality: 80 });
  if (scen === 'title') throw 0;
  if (scen === 'weapons') {
    await page.evaluate(() => { MS.start(); MS.P.god = true; MS.G.breakT = 0.5 });
    await page.waitForTimeout(4000);
    // walk onto a crate
    await page.evaluate(() => { MS.UN.dropCrate(MS.P.x + 14, MS.P.z) }); await page.waitForTimeout(400);
    await page.screenshot({ path: out + '/w-crate.jpg', quality: 80 });
    await page.evaluate(() => { MS.UN.dropCrate(MS.P.x + 3, MS.P.z) }); await page.waitForTimeout(1500); await page.screenshot({ path: out + '/w-took.jpg', quality: 80 });
    console.log('crate', JSON.stringify(await page.evaluate(() => ({ own: MS.P.own, gun: MS.P.gun, lnc: MS.P.lnc, tur: MS.P.tur, crates: MS.U.crates.length, ld: document.getElementById('lout').textContent }))));
    console.log('hud', await page.evaluate(() => { const r = id => { const e = document.querySelector(id); if (!e) return 'none'; const b = e.getBoundingClientRect(); return [b.top | 0, b.height | 0, e.parentNode.id] }; const l = document.getElementById('lout').getBoundingClientRect(); const top = document.elementFromPoint(l.left + 20, l.top + l.height / 2); return JSON.stringify({ lout: r('#lout'), row: r('#mech .row'), mech: r('#mech'), top: top && (top.id || top.className || top.tagName) }) }));
    const runs = [['pulse', 'salvo', null], ['rapid', 'swarm', 'auto'], ['ion', 'torp', 'pd'], ['mass', 'salvo', 'auto']];
    for (const [g, l, t] of runs) {
      await page.evaluate(([g, l, t]) => { Object.assign(MS.P, { gun: g, lnc: l, tur: t, mslCd: 0 }); MS.U.onLoadout(); MS.P.own[g] = 3 }, [g, l, t]);
      // face the nearest enemy and fire everything
      const k0 = await page.evaluate(() => MS.U.kills);
      for (let i = 0; i < 12; i++) { await page.evaluate(i => { const e = MS.U.list.filter(e => e.alive).sort((a, b) => Math.hypot(a.x - MS.P.x, a.z - MS.P.z) - Math.hypot(b.x - MS.P.x, b.z - MS.P.z))[0]; const dx = e ? e.x - MS.P.x : 0, dz = e ? e.z - MS.P.z : -1, L = Math.hypot(dx, dz) || 1;
          window.__drive = { mx: e && L > 30 ? dx / L : 0, mz: e && L > 30 ? dz / L : 0, ax: dx / L, az: dz / L, firing: true, assist: true, missile: i === 6 } }, i); await page.waitForTimeout(250);
        if (i === 9) await page.screenshot({ path: out + '/w-' + g + '.jpg', quality: 80 }) }
      console.log(g, l, t, JSON.stringify(await page.evaluate(k0 => ({ kills: MS.U.kills - k0, bolts: MS.U.bolts.length, lockT: +MS.P.lockT.toFixed(2), fps: Math.round(MS.STATS.fps || 0) }), k0)));
    }
    console.log('errors', errs.length ? errs.slice(0, 5).join(' | ') : 'none'); throw 0 }
  if (scen === 'flow') {
    await page.evaluate(() => { MS.start(); MS.P.god = true });
    const t0 = Date.now(); let contact = null;
    for (let i = 0; i < 40 && contact === null; i++) { await page.waitForTimeout(500); if (await page.evaluate(() => MS.U.list.some(e => e.alive && Math.hypot(e.x - MS.P.x, e.z - MS.P.z) < 60))) contact = (Date.now() - t0) / 1000 }
    console.log('first contact after', contact, 's (includes the 2.5 s deploy countdown)');
    // clear the wave and take an upgrade
    await page.evaluate(() => { MS.G.queue.length = 0; MS.kill() });
    await page.waitForTimeout(4200); await page.screenshot({ path: out + '/f-upgrade.jpg', quality: 80 });
    const before = await page.evaluate(() => ({ max: MS.P.max, msl: MS.P.extraMsl, reload: MS.P.reload, act: MS.P.act }));
    await page.click('#upg .uc[data-i="1"]'); await page.waitForTimeout(300);
    console.log('upgrade', JSON.stringify(before), '->', JSON.stringify(await page.evaluate(() => ({ max: MS.P.max, msl: MS.P.extraMsl, reload: MS.P.reload, act: MS.P.act, open: document.getElementById('upg').classList.contains('on') }))));
    console.log('errors', errs.length ? errs.slice(0, 5).join(' | ') : 'none'); throw 0 }
  if (scen === 'walk') {
    await page.evaluate(() => { MS.start(); MS.P.god = true; MS.G.queue = []; MS.G.breakT = 999 });
    await page.waitForTimeout(1500);
    // drive: walk north 2.5 s, turn east while aiming north-west, then stop and twist
    const plan = [[0, -1, -0.7, -0.7, 50], [1, 0, -0.7, -0.7, 40], [0, 0, 1, 0.2, 30], [-1, 1, 0, -1, 40]];
    let f = 0;
    for (const [mx, mz, ax, az, n] of plan) for (let i = 0; i < n; i++) {
      await page.evaluate(([mx, mz, ax, az]) => { window.__drive = { mx, mz, ax, az, firing: false, assist: false } }, [mx, mz, ax, az]);
      await page.waitForTimeout(66); if (i % 2 === 0) await page.screenshot({ path: `${out}/w${String(f++).padStart(3, '0')}.jpg`, quality: 70 });
    }
    console.log(JSON.stringify(await page.evaluate(() => ({ x: MS.P.x | 0, z: MS.P.z | 0, yaw: +MS.P.yaw.toFixed(2), aim: +MS.P.aim.toFixed(2), spd: +MS.P.spd.toFixed(1), fps: Math.round(MS.STATS.fps) }))));
    console.log('errors', errs.length ? errs.slice(0, 5).join(' | ') : 'none'); throw 0 }
  if (scen === 'fix') {
    await page.evaluate(() => { MS.start(); MS.P.god = true });
    for (let i = 0; i < 10; i++) { await page.waitForTimeout(2500);
      console.log(JSON.stringify(await page.evaluate(() => ({ t: Math.round(MS.G.wave), alive: MS.U.list.filter(e => e.alive).length, hunters: MS.U.list.filter(e => e.alive && e.hunt).length,
        near: MS.U.list.filter(e => e.alive && Math.hypot(e.x - MS.P.x, e.z - MS.P.z) < 60).length, arrows: [...document.querySelectorAll('.thr')].filter(d => d.style.display === 'block').length, fps: Math.round(MS.STATS.fps) })))) }
    await page.screenshot({ path: out + '/a-fight.jpg', quality: 80 });
    // torso: hold aim on a target circling the mech, walk backwards; yaw must change smoothly
    const yaws = await page.evaluate(async () => { const r = []; for (let i = 0; i < 40; i++) { MS.INP.ax = Math.sin(i * 0.4); MS.INP.az = Math.cos(i * 0.4); MS.INP.mz = 1; await new Promise(f => setTimeout(f, 50)); r.push(+MS.P.yaw.toFixed(2)) } MS.INP.mz = 0; return r });
    let mx = 0; for (let i = 1; i < yaws.length; i++) mx = Math.max(mx, Math.abs(yaws[i] - yaws[i - 1])); console.log('max yaw step per 50ms', mx.toFixed(2));
    // missiles on a building, no enemies about
    const r = await page.evaluate(async () => { for (const e of MS.U.list) e.alive = false; MS.G.queue.length = 0; const b = MS.B.filter(b => b.alive).sort((a, c) => Math.hypot(a.cx - MS.P.x, a.cz - MS.P.z) - Math.hypot(c.cx - MS.P.x, c.cz - MS.P.z))[0];
      const h0 = b.hp; MS.mouseAim = [b.cx, b.cz]; MS.P.mslCd = 0; MS.INP.aimPt = [b.cx, b.cz]; MS.INP.missile = true; await new Promise(f => setTimeout(f, 4000)); return { max: Math.round(b.max), before: Math.round(h0), after: Math.round(b.hp), alive: b.alive } });
    console.log('missiles vs building', JSON.stringify(r));
    // the edge
    await page.evaluate(() => { MS.P.x = 0; MS.P.z = -128; MS.P.yaw = Math.PI });
    await page.waitForTimeout(2500); await page.screenshot({ path: out + '/b-edge.jpg', quality: 80 });
    await page.evaluate(() => { MS.P.x = -90; MS.P.z = -130 }); await page.waitForTimeout(2000); await page.screenshot({ path: out + '/c-edge.jpg', quality: 80 });
    console.log('errors', errs.length ? errs.slice(0, 5).join(' | ') : 'none'); throw 0 }
  await page.evaluate(() => { MS.start(); MS.bot(true) });
  if (scen === 'art') { await page.addStyleTag({ content: '#hud,#ret,#tbtn,#touch,#jssBack{display:none!important}' }); await page.waitForTimeout(3000); await page.evaluate(() => { const S = MS.spawnEnemy; for (let i = 0; i < 4; i++) S('raider', MS.P.x + 20 - i * 12, MS.P.z - 45); S('heavy', MS.P.x - 15, MS.P.z - 60); S('striker', MS.P.x + 25, MS.P.z - 55) }); for (let i = 0; i < 8; i++) { await page.waitForTimeout(700); await page.screenshot({ path: `${out}/art${i}.jpg`, quality: 92 }) } throw 0 }
  await page.waitForTimeout(3500);
  await page.evaluate(() => { const S = MS.spawnEnemy; S('raider', 25, -25); S('raider', 30, -20); S('tank', -25, -35); S('striker', 10, -45); S('gunship', 40, -70); S('heavy', -10, -60) });
  for (let i = 1; i <= 6; i++) { await page.waitForTimeout(2500); await page.screenshot({ path: `${out}/${i}-fight.jpg`, quality: 80 }) }
  const st = await page.evaluate(() => ({ fps: MS.STATS.fps, wave: MS.G.wave, state: MS.G.state, hp: Math.round(MS.P.hp), kills: MS.U.kills, alive: MS.U.list.filter(e => e.alive).map(e => e.kind), fallen: MS.CITY.fallen, wards: MS.WARDS.map(w => w.hp.toFixed(2)), P: [MS.P.x | 0, MS.P.z | 0] }));
  console.log(JSON.stringify(st));
  // a building collapse up close
  await page.evaluate(() => { const b = MS.B.find(b => b.alive && Math.hypot(b.cx - MS.P.x, b.cz - MS.P.z) < 60); if (b) { b.hp = 1; MS.WARDS; } window.__b = b });
  await page.evaluate(() => { const b = window.__b; if (b) { import('./src/city.js').then(m => m.hurtBuilding(b, 10, false, b.cx, 5, b.cz)) } });
  await page.waitForTimeout(1200); await page.screenshot({ path: out + '/7-collapse.jpg', quality: 80 });
  await page.waitForTimeout(2600); await page.screenshot({ path: out + '/8-rubble.jpg', quality: 80 });
  console.log('ERRORS', errs.slice(0, 15).join('\n'));
} catch (e) { if (e) console.log('FAIL', e.message || e) }
finally { clearTimeout(kill); await browser.close(); srv.close() }
