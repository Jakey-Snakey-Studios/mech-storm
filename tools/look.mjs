// The shared look against the old picture on the very same frozen frame: play to a moment, stop, then draw it both ways in turn. Saves pictures and prints ms a frame for drawing only.
// node tools/look.mjs <out dir>   Waits for a free card and an empty chair by itself (card.mjs).
// "Old" is the finishing pass off and every material marked JSS_RAW (no wear). For timing it draws into the same 4x smoothed 8-bit buffer, which costs what a smoothed canvas does.
import { chromium } from './card.mjs'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..'), OUT = path.resolve(process.argv[2] || 'shots'); fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; fs.readFile(path.join(ROOT, p), (e, d) => { if (e) { r.writeHead(404); r.end(); return } r.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream' }); r.end(d) }) }).listen(0);
const br = await chromium.launch({ channel: 'msedge', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] }), errs = [];
/* 60 frames a second at most while a game plays itself in here: uncapped, the card passes 85 C (Jacob's rule) */
const CAP60 = () => { const raf = window.requestAnimationFrame.bind(window); let q = new Map(), on = false, last = 0, id = 0;
  const pump = t => { if (t - last < 15.5) return raf(pump); last = t; on = false; const l = q; q = new Map(); for (const f of l.values()) { try { f(t) } catch (e) { setTimeout(() => { throw e }) } } };
  window.requestAnimationFrame = f => { q.set(++id, f); if (!on) { on = true; raf(pump) } return id }; window.cancelAnimationFrame = i => q.delete(i) };
const mid = l => { const s = [...l].sort((a, b) => a - b); return +s[s.length >> 1].toFixed(2) };
try {
  const pg = await br.newPage({ viewport: { width: 1920, height: 1080 } });
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => /error|warning/.test(m.type()) && !/404/.test(m.text()) && errs.push(m.text().slice(0, 400)));
  await pg.addInitScript(CAP60);
  await pg.goto(`http://localhost:${srv.address().port}/index.html?swarm=320&tier=desktop`); await pg.waitForFunction(() => window.MS && MS.G.state !== 'load', null, { timeout: 90000 });
  console.log('card', await pg.evaluate(() => MS.gpu + ' lite ' + MS.lite));
  await pg.evaluate(async () => { const { PIC, S, R, draw } = await import('./src/core.js'); window.__draw = draw; window.__R = R; window.__info = () => [R.info.render.calls, PIC.version];
    window.__look = mode => { const on = mode !== 'old'; PIC.on = mode === 'new'; const seen = new Set();
      S.traverse(o => { for (const m of [].concat(o.material || [])) { if (!m.defines || seen.has(m) || !('STANDARD' in m.defines)) continue; seen.add(m);
        if (on ? m.userData.__raw : !('JSS_RAW' in m.defines)) { if (on) { delete m.defines.JSS_RAW; delete m.userData.__raw } else { m.defines.JSS_RAW = ''; m.userData.__raw = true } m.needsUpdate = true } } }) };
    window.__one = () => { const g = R.getContext(), px = new Uint8Array(4); if (!PIC.on) R.setRenderTarget(PIC.comp.renderTarget1); draw(); R.setRenderTarget(null); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px) };
    MS.start(); MS.P.god = true; MS.bot(true) });
  /* the opening street, a full swarm, and a blast against a building */
  for (const [name, secs, blast] of [['street', 5], ['swarm', 28], ['blast', 6, true], ['rubble', 3]]) {
    await pg.evaluate(() => { MS.G.paused = false }); await pg.waitForTimeout(secs * 1000);
    if (name === 'rubble') { await pg.evaluate(async () => { const c = await import('./src/city.js'), P = MS.P, near = c.B.filter(b => b.alive).sort((a, b) => Math.hypot(a.cx - P.x, a.cz - P.z) - Math.hypot(b.cx - P.x, b.cz - P.z)).slice(0, 2); for (const b of near) c.hurtBuilding(b, 1e6, true, b.cx + 4, 5, b.cz); MS.G.paused = false }); await pg.waitForTimeout(7000) }
    if (blast) { await pg.evaluate(() => { const P = MS.P; for (const [x, z] of [[9, -14], [-14, -10], [4, 12]]) MS.explosion(P.x + x, 2, P.z + z, 2) }); await pg.waitForTimeout(350) }
    const got = await pg.evaluate(() => { MS.G.paused = true; return { state: MS.G.state, wave: MS.G.wave, alive: MS.U.list.filter(e => e.alive).length } });
    for (const mode of ['old', 'new']) {   /* straight to the canvas, whose edges are not smoothed while the look is on: judge surfaces and shadows here, not edges */
      await pg.evaluate(mode => new Promise(r => requestAnimationFrame(() => { __look(mode); for (let i = 0; i < 3; i++) { __draw() } requestAnimationFrame(r) })), mode);
      await pg.evaluate(() => new Promise(r => requestAnimationFrame(() => { __draw(); requestAnimationFrame(r) }))); await pg.screenshot({ path: `${OUT}/${name}_${mode}.jpg`, type: 'jpeg', quality: 90 }) }
    if (process.env.PICS) { console.log(JSON.stringify({ name, ...got })); await new Promise(r => setTimeout(r, 15000)); continue }   /* PICS=1: pictures only, timing overheats the card */
    const M = ['old', 'wear', 'new'], T = { old: [], wear: [], new: [] };   /* wear: the surfaces only, no finishing pass */
    for (let n = 0; n < 7; n++) for (let j = 0; j < 3; j++) { const mode = M[(n + j) % 3];
      T[mode].push(await pg.evaluate(mode => { __look(mode); for (let i = 0; i < 5; i++) __one(); const t = performance.now(); for (let i = 0; i < 8; i++) __one(); return (performance.now() - t) / 8 }, mode)); await new Promise(r => setTimeout(r, 300)) }
    const diff = (a, b) => mid(T[a].map((v, i) => v - T[b][i]));
    console.log(JSON.stringify({ name, ...got, old: mid(T.old), new: mid(T.new), wholeLook: diff('new', 'old'), surfaces: diff('wear', 'old'), finish: diff('new', 'wear'), oldBest: +Math.min(...T.old).toFixed(2), newBest: +Math.min(...T.new).toFixed(2) })) }
} catch (e) { console.log('FAILED', e.message.slice(0, 600)) }
finally { console.log('messages', JSON.stringify([...new Set(errs)].slice(0, 8))); await br.close(); srv.close() }
process.exit(0);
