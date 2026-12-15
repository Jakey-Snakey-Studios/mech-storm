// Renders tools/rig.html frames headless on the RTX: node rigshot.mjs <outDir> [speed] [twist]
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..'); const [out, spd = 12, tw = 0] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true });
const T = { '.js': 'text/javascript', '.html': 'text/html' };
const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return } r.writeHead(200, { 'content-type': T[path.extname(p)] || 'application/octet-stream' }); r.end(d) }) }).listen(0);
const b = await chromium.launch({ executablePath: process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu'] });
const t = setTimeout(() => { b.close(); srv.close(); process.exit(2) }, 60000);
try { const p = await b.newPage({ viewport: { width: 900, height: 420 } }); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(`http://localhost:${srv.address().port}/tools/rig.html?spd=${spd}&tw=${tw}`); await p.waitForFunction(() => window.ready, null, { timeout: 30000 });
  console.log(JSON.stringify(await p.evaluate(() => window.dbg())));
  await p.evaluate(() => window.tick(90));
  console.log(JSON.stringify(await p.evaluate(() => window.dbg())));
  for (let i = 0; i < 12; i++) { await p.evaluate(() => window.tick(4)); await p.screenshot({ path: `${out}/r${String(i).padStart(2, '0')}.png` }) }
  console.log('steps', JSON.stringify(await p.evaluate(() => window.steps.slice(-8))), 'errors', errs.join(' | ') || 'none');
} finally { clearTimeout(t); await b.close(); srv.close() }
