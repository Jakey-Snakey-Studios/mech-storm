// PC-first check: touchscreen-laptop detection, HUD layout at desktop sizes, Full-tier frame rate. Muted, headless, RTX only, always closes.
// usage: node pccheck.mjs <outDir> [W H] [secondsOfFight]
import { chromium } from 'playwright-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const ROOT = process.env.MS_ROOT || path.resolve(import.meta.dirname, '..');
const [out = 'pc', W = 1920, H = 1080, SEC = 20] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.json': 'application/json' };
const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0].split('#')[0])); fs.readFile(p.endsWith(path.sep) ? p + 'index.html' : p, (e, d) => { if (e) { r.writeHead(404); r.end(); return } r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(d) }) }).listen(0);
const port = srv.address().port;
const browser = await chromium.launch({ executablePath: process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe', headless: true,
  args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const kill = setTimeout(() => { console.log('TIME CAP'); browser.close(); srv.close(); process.exit(2) }, 120000);
try {
  // a Windows laptop with a touchscreen: touch events exist, but the main pointer is a mouse (Playwright's hasTouch would also fake a coarse pointer)
  const page = await browser.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: 1 });
  await page.addInitScript(() => { window.ontouchstart = null });
  const errs = []; page.on('console', m => { if (m.type() === 'error') errs.push(m.text()) }); page.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  await page.goto(`http://localhost:${port}/index.html?swarm=320`);
  await page.waitForFunction(() => window.MS && MS.G.state !== 'load', null, { timeout: 60000 });
  const info = await page.evaluate(() => ({ gpu: MS.gpu, lite: MS.lite, touchClass: document.documentElement.classList.contains('touch'), ontouch: 'ontouchstart' in window }));
  console.log('INFO', JSON.stringify(info)); if (!/NVIDIA|RTX/i.test(info.gpu || '')) throw new Error('NOT ON RTX: ' + info.gpu);
  await page.screenshot({ path: out + '/0-title.jpg', quality: 70 });
  await page.evaluate(() => { MS.start(); MS.P.god = true });
  await page.mouse.move(W / 2 + 200, H / 2 - 100);
  await page.waitForTimeout(6000);
  // level-up cards
  await page.evaluate(() => { MS.G.picks = (MS.G.picks || 0) + 1 }); 
  const hud = () => page.evaluate(() => { const vis = [...document.querySelectorAll('#hud *, #wpn, #upg.on .uc, #radar, #wave, #ret')].filter(e => { const s = getComputedStyle(e), b = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && +s.opacity > 0 && b.width > 4 && b.height > 4 && e.id });
    const R = vis.map(e => { const b = e.getBoundingClientRect(); return { id: e.id, x: b.left | 0, y: b.top | 0, w: b.width | 0, h: b.height | 0 } });
    const off = R.filter(r => r.x < 0 || r.y < 0 || r.x + r.w > innerWidth + 1 || r.y + r.h > innerHeight + 1).map(r => r.id);
    const lap = []; for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) { if (vis[i].contains(vis[j]) || vis[j].contains(vis[i])) continue; const a = R[i], b = R[j]; if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) lap.push(a.id + '/' + b.id) }
    return { ids: R.map(r => r.id).join(','), off, lap, ret: getComputedStyle(document.getElementById('ret')).display, wpn: getComputedStyle(document.getElementById('wpn')).display, touchUI: getComputedStyle(document.getElementById('touch')).display } });
  console.log('HUD', JSON.stringify(await hud()));
  await page.screenshot({ path: out + '/1-play.jpg', quality: 70 });
  // level-up cards at this size (sample cards, then hidden again)
  console.log('CARDS', JSON.stringify(await page.evaluate(() => { const u = document.getElementById('upg'); u.innerHTML = '<div class="uh">Level 2 · Choose An Upgrade</div>' + [1, 2, 3].map(i => `<button class="uc"><b>${i}</b><span>Sample Card ${i}</span><i>What it does, in one line</i></button>`).join(''); u.classList.add('on');
    const r = [...u.querySelectorAll('.uc')].map(e => { const b = e.getBoundingClientRect(); return [b.left | 0, b.top | 0, b.width | 0, b.height | 0] }); return { ui: getComputedStyle(document.documentElement).getPropertyValue('--ui'), cards: r } })));
  await page.screenshot({ path: out + '/1-cards.jpg', quality: 70 });
  await page.evaluate(() => { const u = document.getElementById('upg'); u.classList.remove('on'); u.innerHTML = '' });
  // fight with the bot at a full swarm, measure frame rate
  await page.evaluate(() => { MS.bot(true) });
  const t0 = Date.now(), samples = [];
  while (Date.now() - t0 < SEC * 1000) { await page.waitForTimeout(2000); samples.push(await page.evaluate(() => ({ fps: Math.round(MS.STATS.fps || 0), n: MS.U.list.filter(e => e.alive).length, cards: !!document.querySelector('#upg.on') }))) }
  console.log('FPS', JSON.stringify(samples));
  await page.screenshot({ path: out + '/2-fight.jpg', quality: 70 });
  // level-up cards at this size: show one offer and read its layout and key hints
  await page.evaluate(() => { MS.bot(false) });
  console.log('ERRS', errs.slice(0, 5).join(' | ') || 'none');
} catch (e) { console.log('FAIL', e.message) } finally { clearTimeout(kill); await browser.close(); srv.close() }
