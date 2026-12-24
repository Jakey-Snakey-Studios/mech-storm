/* The only way tests here open a browser on the graphics card. Takes the studio's shared lock (%LOCALAPPDATA%/Temp/snakey-gpu.lock, a folder), reads the heat
   every second, and stops at 85 C, 6.5 GB or the time limit by closing this test's own browser. Processor-only runs (SOFT=1) skip all of it.
   Jacob comes first: no run starts until 15 minutes after the last key or mouse input, and none starts or goes on while a visible browser shows a studio game (a controller leaves
   no key or mouse input), port 8790 is open, or a browser that is not this test's uses over 10% of the card. The first key or mouse input during a run ends it.
   START (70 C) hottest start, WAIT (540 s) longest wait, LIMIT (600 s, never more) longest run. A lock is never taken over by age: it is given back only by its owner. */
import { chromium as real } from 'playwright-core'; import fs from 'node:fs'; import path from 'node:path'; import { execFile, spawn } from 'node:child_process';
/* the machine-wide line: a test that waits in here keeps its session's place, and never starts ahead of one in front (~/.claude/hooks/line.mjs; without it nothing changes) */
const line = await import('file:///' + String(process.env.USERPROFILE).replaceAll('\\', '/') + '/.claude/hooks/line.mjs').catch(() => ({ turn: async () => '', park() {}, done() {} }));
const TMP = path.join(process.env.LOCALAPPDATA, 'Temp'), LOCK = path.join(TMP, 'snakey-gpu.lock'), NOTE = path.join(TMP, 'mech-look-gpu.pid'), env = (k, d) => +(process.env[k] || d), zz = ms => new Promise(r => setTimeout(r, ms));
const run = (f, a) => new Promise(d => execFile(f, a, { windowsHide: true, timeout: 8000 }, (e, o) => d(e ? null : o)));
const smi = async watching => { if (watching && process.env.FAKE_HOT) return [+process.env.FAKE_HOT, 0, 0]; const o = await run('nvidia-smi', ['--query-gpu=temperature.gpu,utilization.gpu,memory.used', '--format=csv,noheader,nounits']), v = o && o.split(',').map(Number); return v && v.every(isFinite) ? v : null };
/* port 8790 listening means Jacob is playing on this card */
const port = async () => /:8790 .*LISTENING/.test(await run('netstat', ['-ano', '-p', 'tcp']) || '');
/* presence.ps1 stays open for the whole wait and run: idle seconds, and whether a visible browser window shows a game */
const IDLE = 900; let eyes = null, seen = null, seenAt = 0;
const look = () => { if (eyes) return; eyes = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(import.meta.dirname, 'presence.ps1'), '-Parent', String(process.pid)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); let buf = ''; eyes.stdout.on('data', d => { buf += d; const l = buf.split(/\r?\n/); buf = l.pop(); for (const x of l) if (/^\d+ [01]$/.test(x)) { seen = x.split(' ').map(Number); seenAt = Date.now() } }); eyes.on('exit', () => { eyes = null }); eyes.unref(); eyes.stdout.unref() };
const blink = () => { if (eyes) { eyes.kill(); eyes = null } seen = null };
/* browsers on the card that are not ours: ours are the children of this process, up to four steps up */
const kin = new Map(); const ours = async pid => { if (kin.has(pid)) return kin.get(pid); const o = await run('powershell', ['-NoProfile', '-Command', `$i=${pid}; for($k=0;$k -lt 4;$k++){ $p=Get-CimInstance Win32_Process -Filter "ProcessId=$i"; if(!$p){break}; $i=$p.ParentProcessId; $i }`]); if (o === null) return false; const y = o.split(/\s+/).map(Number).includes(process.pid); kin.set(pid, y); return y };
const strangers = async () => { const o = await run('nvidia-smi', ['pmon', '-c', '1', '-s', 'u']); if (o === null) return true; for (const l of o.split('\n')) { const w = l.trim().split(/\s+/); if (w[0] === '#' || !/^(msedge|chrome)/i.test(w[w.length - 1]) || !(+w[3] > 10)) continue; if (!await ours(+w[1])) return true } return false };
/* why the card must be left alone, or '' */
const taken = async running => { look(); for (let i = 0; i < 40 && !seen; i++) await zz(250); if (!seen || Date.now() - seenAt > 15000) return 'cannot tell whether Jacob is at the laptop'; const [idle, game] = seen;
  if (game) return 'a studio game is open in a visible browser'; if (idle < (running ? 8 : IDLE)) return running ? 'Jacob is back at the laptop' : `the laptop was used ${Math.floor(idle / 60)} min ago (needs 15)`; if (await port()) return 'Jacob is playing (port 8790)'; if (await strangers()) return 'another browser is using the card'; return '' };
let mine = false, users = 0, watch = null, brs = new Set(), top = 0;
const free = () => { if (!mine) return; mine = false; try { fs.rmdirSync(LOCK) } catch {} try { fs.unlinkSync(NOTE) } catch {} };
process.on('exit', () => { blink(); free() }); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(s, () => process.exit(1));
/* a test of ours that was killed outright leaves its lock behind: the note says which process and when, so only our own dead lock is cleared */
const sweep = () => { try { const [pid, at] = fs.readFileSync(NOTE, 'utf8').split(' ').map(Number); let alive = true; try { process.kill(pid, 0) } catch (e) { alive = e.code !== 'ESRCH' } if (!alive) { if (Math.abs(fs.statSync(LOCK).birthtimeMs - at) < 5) fs.rmdirSync(LOCK); fs.unlinkSync(NOTE) } } catch {} };
const others = () => fs.readdirSync(TMP).some(f => f.endsWith('-gpu.lock'));
const take = () => { sweep(); if (others()) return false; try { fs.mkdirSync(LOCK) } catch { return false } mine = true; fs.writeFileSync(NOTE, process.pid + ' ' + fs.statSync(LOCK).birthtimeMs); return true };
async function stop(why) { console.log('STOPPED: ' + why); clearInterval(watch); setTimeout(() => process.exit(4), 6000); /* leaving also ends the browser */ await Promise.allSettled([...brs].map(b => b.close())); process.exit(4) }
async function hold() {
  if (users++) return; const T0 = Date.now(); let why = '';
  for (;;) { if (why = await taken()) line.park(); else if (why = await line.turn()) ; else if (!take()) why = 'another test holds the card'; else { const a = await smi(); await zz(700); const b = await smi(); if (a && b && b[0] <= env('START', 70) && Math.min(a[1], b[1]) < 40 && b[2] < env('MEM', 5000)) break; why = `card is busy or warm (${b})`; free() }
    if (Date.now() - T0 > env('WAIT', 540) * 1000) { console.log('NOT RUN: ' + why); process.exit(3) } await zz(4000 + Math.random() * 2000) }
  const T1 = Date.now(), lim = Math.min(600, env('LIMIT', 600)); let blind = 0, busy = false, n = 0, odd = 0; top = 0; console.log(`card taken after ${Math.round((T1 - T0) / 1000)} s`);
  watch = setInterval(async () => { if (busy) return; busy = true; const v = await smi(1); if (!v) { if (++blind > 4) return stop('the heat reading failed') } else { blind = 0; top = Math.max(top, v[0]); if (v[0] >= 85) return stop(v[0] + ' C'); if (v[2] > 6500) return stop(v[2] + ' MB') }
    if (Date.now() - T1 > lim * 1000) return stop('time limit'); if (++n % 2 === 0) { const y = await taken(true); if (y && (!/another browser/.test(y) || ++odd > 1)) return stop(y); if (!y) odd = 0 } busy = false }, 1000);
}
const drop = async () => { if (--users) return; clearInterval(watch); blink(); await zz(500); free(); console.log(`card given back, peak ${top} C`) };
export const chromium = { async launch(o) { if ((o.args || []).some(a => /swiftshader/.test(a))) return real.launch(o); await hold(); let b; try { b = await real.launch(o) } catch (e) { await drop(); throw e }
  line.done(); brs.add(b); const close = b.close.bind(b); let shut = false; b.close = async () => { if (shut) return; shut = true; try { await close() } finally { brs.delete(b); await drop() } }; return b } };
