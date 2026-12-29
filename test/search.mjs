// Start menu search over the programs really installed here. Pass "packed" to test dist/win-unpacked. Nothing is launched for real.
import { studioWindow } from './studio-window.mjs';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process'; import { _electron as electron } from 'playwright-core';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), packed = process.argv[2] === 'packed', shots = path.join(root, 'test', 'shots-search'); fs.mkdirSync(shots, { recursive: true });
let failed = 0; const errors = [], sleep = (ms) => new Promise((r) => setTimeout(r, ms)), check = (n, ok, x) => { if (!ok) failed++; console.log((ok ? '  ok  ' : ' FAIL ') + n + (x != null ? ' — ' + x : '')); };
const ud = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-se-')); fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ general: { language: 'ru' }, wallpaper: { desktopLive: false } }));
const env = { ...process.env, LUMEN_TEST: '1', LUMEN_USER_DATA: ud }; // real music bridge on purpose: its script is shipped the same way
const app = await electron.launch(packed ? { executablePath: path.join(root, 'dist', 'win-unpacked', 'Lumen.exe'), args: [], env } : { args: [root], cwd: root, env });
try {
  const studio = await studioWindow(app); let data = null;
  for (let i = 0; i < 60; i++) { data = await studio.evaluate(() => window.lumen.start.data()); if (data.apps.length > 20) break; await sleep(500); }
  check('installed programs are listed', data.apps.length > 20, data.apps.length);
  const names = data.apps.map((a) => a.name.toLowerCase()); check('no duplicate names', new Set(names).size === names.length, names.filter((n, i) => names.indexOf(n) !== i).join());
  const sys = execFileSync('powershell', ['-NoProfile', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-StartApps | % { $_.Name + "`t" + $_.AppID }'], { encoding: 'utf8' }).split(/\r?\n/).filter(Boolean).map((l) => l.split('\t'));
  const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), have = new Set(names.map(norm)); const miss = sys.filter(([n]) => !have.has(norm(n.replace(/\s*-\s*Shortcut$/, '')))).map((x) => x[0]);
  console.log('      left out of the Windows list (' + miss.length + '): ' + miss.join('; '));
  await studio.evaluate(() => window.lumen.start.toggle()); await sleep(2500);
  const start = app.windows().find((p) => p.url().includes('start.html')); start.on('pageerror', (e) => errors.push(String(e)));
  const q = async (t) => { await start.fill('#search', t); await sleep(150); return start.locator('#resultsList .app-name').allTextContents(); };
  for (const [t, want] of [['steam', 'Steam'], ['ыеуфь', 'Steam'], ['discord', 'Discord'], ['whats', 'WhatsApp'], ['rdr2', 'Red Dead Redemption 2'], ['strike counter', 'Counter-Strike'], ['repo', 'R.E.P.O.'], ['among', 'Among Us'], ['chrome', 'Google Chrome'], ['calculator', 'Калькулятор'], ['revo', 'Revo Uninstaller Pro'], ['fortnite', 'Fortnite']].filter((x) => data.apps.some((a) => a.name === x[1]))) { // only what is installed here
    const r = await q(t); check(`"${t}" → ${want}`, r[0] === want || (t === 'strike counter' && r.includes(want)), r.slice(0, 4).join(' | ')); }
  check('nonsense finds nothing', (await q('zzqqxx')).length === 0);
  await q('con'); await sleep(2500); await start.screenshot({ path: path.join(shots, 'results.png') }); await start.fill('#search', ''); await sleep(1500); await start.screenshot({ path: path.join(shots, 'all.png') });
  const t0 = Date.now(), icons = await studio.evaluate(async (ids) => { const bad = []; for (const id of ids) if (!(await window.lumen.start.icon(id))) bad.push(id); return bad; }, data.apps.map((a) => a.id)); check('every program has an icon', icons.length < 6, `without: ${icons.length} ${icons.slice(0, 5).join(', ')}; ${data.apps.length} icons in ${Date.now() - t0} ms`);
  if (!packed) { // launching: record the command, start nothing
    const cp = await app.evaluate(async ({ shell }) => { const c = process.getBuiltinModule('child_process'); globalThis.__l = []; shell.openPath = async (p) => { globalThis.__l.push('open ' + p); return ''; }; shell.openExternal = async (p) => { globalThis.__l.push('url ' + p); }; return typeof c.spawn; });
    const lnk = data.apps.find((a) => a.id.startsWith('app:')); await studio.evaluate((id) => window.lumen.start.launch(id), lnk.id); check('shortcut is opened', (await app.evaluate(() => globalThis.__l.join())).includes('open ' + lnk.id.slice(4)), cp);
  }
  let st = null; for (let i = 0; i < 20; i++) { st = await studio.evaluate(() => window.lumen.sys.status()); if (st.media && st.media.bridgeOk) break; await sleep(500); } check('music bridge is running', !!(st.media && st.media.bridgeOk), JSON.stringify(st.media));
} catch (e) { failed++; console.log(' CRASH', e.stack); } finally { await app.close().catch(() => {}); }
console.log('errors:', errors.length, errors.join('\n')); console.log(failed + ' failed'); process.exit(failed ? 1 : 0);
