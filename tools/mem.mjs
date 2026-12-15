// Headless memory audit at a device tier: GPU texture and geometry bytes, draw calls, JS heap, mid-fight.
import { chromium } from 'playwright-core';
const [url, tier, W, H, dpr] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
const t = setTimeout(() => { b.close(); process.exit(2) }, 90000);
try { const p = await b.newPage({ viewport: { width: +W, height: +H }, deviceScaleFactor: +dpr, hasTouch: true });
  await p.goto(url + '?tier=' + tier); await p.waitForFunction(() => window.MS && MS.G.state !== 'load', null, { timeout: 60000 });
  await p.evaluate(() => { MS.start(); MS.bot(true) }); await p.waitForTimeout(6000);
  await p.evaluate(() => { const S = MS.spawnEnemy; for (const k of ['raider', 'raider', 'striker', 'tank', 'heavy', 'gunship', 'dropship', 'elite']) S(k, MS.P.x + (Math.random() - .5) * 80, MS.P.z - 40 - Math.random() * 30) });
  await p.waitForTimeout(12000);
  const r = await p.evaluate(async () => { const { R, S } = await import('./src/core.js'); const seen = new Set(); let tex = 0, n = 0, big = [], geo = 0, gn = new Set();
    const bpp = t => (t.isCompressedTexture ? 1 : 4);
    S.traverse(o => { if (o.geometry && !gn.has(o.geometry)) { gn.add(o.geometry); for (const a of Object.values(o.geometry.attributes)) geo += a.array.byteLength; if (o.geometry.index) geo += o.geometry.index.array.byteLength }
      const ms = o.material ? [].concat(o.material) : []; for (const m of ms) for (const v of Object.values(m)) if (v && v.isTexture && !seen.has(v)) { seen.add(v); const im = v.image || {}; const w = im.width || 0, h = im.height || 0; const by = w * h * bpp(v) * (v.generateMipmaps !== false ? 1.33 : 1); tex += by; n++; if (w > 512 || h > 512) big.push((v.name || '?') + ' ' + w + 'x' + h) } });
    const i = R.info; return { texMB: +(tex / 1048576).toFixed(1), textures: n, over512: big.slice(0, 12), overCount: big.length, geoMB: +(geo / 1048576).toFixed(1), calls: i.render.calls, tris: i.render.triangles, glTex: i.memory.textures, glGeo: i.memory.geometries,
      canvas: [R.domElement.width, R.domElement.height], heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null, fps: Math.round(MS.STATS.fps) } });
  console.log(tier, W + 'x' + H + '@' + dpr, JSON.stringify(r));
} finally { clearTimeout(t); await b.close() }
