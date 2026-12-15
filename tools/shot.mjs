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
