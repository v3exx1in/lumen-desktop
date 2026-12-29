// Short live-desktop check: real dock, wallpaper behind the icons, global hotkeys, frame pacing. Never touches cursors or takes screen captures.
import { studioWindow } from './studio-window.mjs';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawnSync, execSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), helper = path.join(root, 'build', 'NativeHelper.exe');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-rd-')), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.writeFileSync(path.join(profile, 'settings.json'), JSON.stringify({ general: { language: 'ru' }, wallpaper: { fps: 'max' }, widgets: { clock: { on: true }, system: { on: true } } }));
let failed = 0; const errs = [];
const check = (n, ok, x) => { if (!ok) failed++; console.log((ok ? '  ok  ' : ' FAIL ') + n + (x === undefined ? '' : ' — ' + JSON.stringify(x))); };
const PS = `Add-Type 'using System;using System.Runtime.InteropServices;public class T{[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern IntPtr FindWindow(string c,string t);[DllImport("user32.dll")]public static extern bool IsWindowVisible(IntPtr h);}';[T]::IsWindowVisible([T]::FindWindow('Shell_TrayWnd',$null))`;
const tray = () => spawnSync('powershell', ['-NoProfile', '-Command', PS], { encoding: 'utf8' }).stdout.trim();
const frames = (p, ms) => p.evaluate((d) => new Promise((res) => { const t = []; const s = performance.now(); const f = (n) => { t.push(n); if (n - s < d) requestAnimationFrame(f); else { const g = t.slice(1).map((x, i) => x - t[i]).sort((a, b) => a - b); res({ fps: Math.round(1000 * g.length / (t[t.length - 1] - t[0])), p95: +g[Math.floor(g.length * .95)].toFixed(1), max: +g[g.length - 1].toFixed(1) }); } }; requestAnimationFrame(f); }), ms);
let app = null;
try {
  app = await electron.launch({ args: [root], cwd: root, env: { ...process.env, LUMEN_TEST: '1', LUMEN_TEST_REAL_DOCK: '1', LUMEN_TEST_ATTACH: '1', LUMEN_USER_DATA: profile } });
  const studio = await studioWindow(app); studio.on('pageerror', (e) => errs.push(String(e))); await studio.waitForSelector('html[data-ready="1"]', { timeout: 25000 });
  let st; for (let i = 0; i < 30; i++) { st = await studio.evaluate(() => window.lumen.sys.status()); if (st.wallpaper && st.wallpaper.attached && st.dockHelperReady) break; await sleep(350); }
  check('wallpaper attached behind the icons', st.wallpaper.attached, [st.wallpaper.width, st.wallpaper.height, st.wallpaper.error]);
  check('native taskbar hidden, dock helper ready', st.dockHelperReady && tray() === 'False');
  const hk = await app.evaluate(({ globalShortcut: g }) => ['Alt+X', 'Alt+Space', 'Control+Alt+L', 'Control+Alt+P', 'Control+Alt+W', 'Control+Alt+N'].map((k) => k + ':' + g.isRegistered(k)));
  check('global hotkeys registered', hk.every((k) => k.endsWith('true')), hk);
  const vis = () => app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes('dock.html')); return [w.isVisible(), w.getBounds()]; });
  const dock = app.windows().find((p) => p.url().includes('dock.html')); dock.on('pageerror', (e) => errs.push(String(e)));
  const over = await dock.evaluate(() => { const b = document.querySelector('.bar').getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right), innerWidth]; });
  check('dock bar fits its window', over[0] >= 0 && over[1] <= over[2], over);
  await dock.evaluate(() => window.lumen.dock.toggle()); await sleep(700); const h = await vis();
  await dock.evaluate(() => window.lumen.dock.toggle()); const slide = await dock.evaluate(() => new Promise((res) => { const b = document.querySelector('.bar'), y = [], s = performance.now(); let p = 0; const g = []; const f = (n) => { const r = b.getBoundingClientRect().top; if (y.length && Math.abs(r - y[y.length - 1]) > 0.05) g.push(+(n - p).toFixed(1)); y.push(+r.toFixed(1)); p = n; if (n - s < 900) requestAnimationFrame(f); else res({ movingFrames: g.length, worst: Math.max(0, ...g), gaps: g.join(), y: y.join() }); }; requestAnimationFrame(f); })); const v = await vis();
  check('hotkey action hides, then shows the dock', !h[0] && v[0]); console.log('       slide-in frames', slide);
  console.log('       studio frames, overview', await frames(studio, 2000));
  await studio.evaluate(() => window.lumen.app.minimize()); await sleep(1200);
  const wp = app.windows().find((p) => p.url().includes('wallpaper.html')); const wf = await frames(wp, 2000);
  const ws = await wp.evaluate(() => window.__wallpaper.state()); check('wallpaper alive with widgets', ws.widgets.length === 2, { frames: wf, fps: ws.fps, paused: ws.paused });
  const count = () => execSync('powershell -NoProfile -Command "(Get-Process NativeHelper -ErrorAction SilentlyContinue).Id -join \',\'"', { encoding: 'utf8' }).trim();
  const p1 = count(); await sleep(3000); const p2 = count(); check('no new helper processes while idle', p1 === p2, [p1, p2]);
  check('no page errors', !errs.length, errs);
  await studio.evaluate(() => window.lumen.app.quit()).catch(() => {}); await app.waitForEvent('close', { timeout: 9000 }).catch(() => {}); app = null;
} catch (e) { failed++; console.log(' CRASH', String(e.stack || e).slice(0, 700)); }
if (app) await app.close().catch(() => {});
await sleep(900);
check('native taskbar is back after quit', tray() === 'True');
spawnSync(helper, ['taskbar', 'show'], { timeout: 4000 });
try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* locked */ }
process.exit(failed ? 1 : 0);
