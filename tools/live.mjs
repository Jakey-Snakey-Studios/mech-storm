import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe', headless: true, args: ['--mute-audio', '--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const t = setTimeout(() => { b.close(); process.exit(2) }, 70000);
try { const p = await b.newPage({ viewport: { width: 844, height: 390 } }); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto('https://jakey-snakey-studios.github.io/mech-storm/?tier=phone'); await p.waitForFunction(() => window.MS && MS.G.state !== 'load', null, { timeout: 60000 });
  await p.evaluate(() => { MS.start(); MS.bot(true) }); await p.waitForTimeout(12000);
  console.log(JSON.stringify(await p.evaluate(() => ({ v: MS.version, state: MS.G.state, wave: MS.G.wave, fps: Math.round(MS.STATS.fps), kills: MS.U.kills, enemies: MS.U.list.length }))), 'errors:', errs.length ? errs.join(' | ') : 'none');
} finally { clearTimeout(t); await b.close() }
