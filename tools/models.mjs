// Renders a grid of models with tools/view.html (headless, RTX, muted, closes itself).
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(import.meta.dirname, '..'); const [out, list] = process.argv.slice(2);
const srv = http.createServer((q, r) => { const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); fs.readFile(p, (e, d) => { if (e) { r.writeHead(404); r.end(); return } r.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : p.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); r.end(d) }) }).listen(0);
const b = await chromium.launch({ executablePath: process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu'] });
const t = setTimeout(() => { b.close(); srv.close(); process.exit(2) }, 60000);
try { const n = list.split(',').length; const p = await b.newPage({ viewport: { width: 1500, height: 240 * Math.ceil(n / 5) } });
  await p.goto(`http://localhost:${srv.address().port}/tools/view.html?f=${list}`); await p.waitForFunction(n => window.done >= n, n, { timeout: 50000 }); await p.screenshot({ path: out });
} finally { clearTimeout(t); await b.close(); srv.close() }
