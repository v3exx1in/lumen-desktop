// Weather and the new bar settings. "ui": studio page, isolated. "live": real desktop for a few seconds (reserved space, full screen, overlay).
import { studioWindow } from './studio-window.mjs';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process'; import { _electron as electron } from 'playwright-core';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), shots = path.join(root, 'test', 'shots-weather'); fs.mkdirSync(shots, { recursive: true });
// The live part keeps low bars at the top edge: an installed Lumen up to 1.5.3 that is running holds a stray strip near the bottom.
const live = process.argv[2] === 'live', packed = process.argv[3] === 'packed', ud = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-we-')), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0; const errors = [], check = (n, ok, x) => { if (!ok) failed++; console.log((ok ? '  ok  ' : ' FAIL ') + n + (x === undefined ? '' : ' — ' + JSON.stringify(x))); };
const until = async (fn, ms = 6000) => { const t = Date.now(); let v; do { v = await fn(); if (v) return v; await sleep(120); } while (Date.now() - t < ms); return v; };
fs.writeFileSync(path.join(ud, 'settings.json'), JSON.stringify({ general: { language: 'ru' }, wallpaper: { desktopLive: false }, effects: { altTab: false }, taskbar: { autoHide: false, position: live ? 'top' : 'bottom' }, hotkeys: { dock: '', start: '', studio: '', player: '', wallpaper: '', scene: '', weather: '' } }));
const helper = path.join(root, 'build', 'NativeHelper.exe'), H = (...a) => spawnSync(helper, a, { encoding: 'utf8' }).stdout.trim();
const PS = (s) => spawnSync('powershell', ['-NoProfile', '-Command', s], { encoding: 'utf8' }).stdout.trim();
const env = { ...process.env, LUMEN_TEST: '1', LUMEN_USER_DATA: ud, LUMEN_FAKE_MEDIA: '1', ...(live ? { LUMEN_TEST_REAL_DOCK: '1', LUMEN_TEST_OVERLAY: '1' } : {}) };
const app = await electron.launch(packed ? { executablePath: path.join(root, 'dist', 'win-unpacked', 'Lumen.exe'), args: [], env } : { args: [root], cwd: root, env });
try {
  const studio = await studioWindow(app); studio.on('pageerror', (e) => errors.push(String(e))); studio.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await studio.waitForSelector('html[data-ready="1"]', { timeout: 25000 });
  const set = (p) => studio.evaluate((x) => window.lumen.settings.update(x), p), get = () => studio.evaluate(() => window.lumen.settings.get());
  const win = (part) => app.evaluate(({ BrowserWindow }, q) => { const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes(q)); return w ? { visible: w.isVisible(), ...w.getBounds() } : null; }, part);
  if (!live) {
    await studio.evaluate(() => window.__studio.switchTab('weather')); await sleep(900);
    for (const k of ['snow', 'crystals', 'rain', 'sakura', 'leaves', 'fireflies']) { await studio.click(`.weather-kind[data-kind="${k}"]`); await sleep(900); await studio.locator('#weatherStage').screenshot({ path: path.join(shots, k + '.png') }); }
    check('kind is saved', (await get()).weather.kind === 'fireflies');
    await studio.click('.weather-kind[data-kind="snow"]'); await set({ weather: { pile: true, amount: 2, speed: 3 } }); await sleep(3500); await studio.screenshot({ path: path.join(shots, 'page.png') });
    await studio.locator('#weatherStage').screenshot({ path: path.join(shots, 'pile.png') });
    const dock = app.windows().find((p) => p.url().includes('dock.html'));
    const click = () => dock.evaluate(() => document.querySelector('#weatherBtn').click());
    await click(); check('dock snowflake turns it on', await until(async () => (await get()).weather.on)); check('button is lit', await until(() => dock.evaluate(() => document.querySelector('#weatherBtn').classList.contains('on'))));
    await click(); check('and off', await until(async () => !(await get()).weather.on));
    const b0 = await win('dock.html');
    await set({ taskbar: { margin: 30 } }); await sleep(400); const b1 = await win('dock.html'); check('margin grows the dock window', Math.abs(b1.height - b0.height - 20) < 2 && Math.abs(b1.y - b0.y + 20) < 2, [b0, b1]);
    const bar = await dock.evaluate(() => { const r = document.querySelector('#bar').getBoundingClientRect(); return [r.top, innerHeight - r.bottom]; }); check('bar sits 30 px above the edge', Math.abs(bar[1] - 30) < 2 && Math.abs(bar[0] - 10) < 2, bar);
    await set({ taskbar: { align: 'left' } }); await sleep(300); const l = await win('dock.html'); await set({ taskbar: { align: 'right' } }); await sleep(300); const r = await win('dock.html'); check('left / right alignment', l.x < b0.x && r.x > b0.x, [l.x, b0.x, r.x]);
    await set({ taskbar: { position: 'top' } }); await sleep(500); const tb = await dock.evaluate(() => document.querySelector('#bar').getBoundingClientRect().top); check('top edge margin', Math.abs(tb - 30) < 2, tb);
    await set({ taskbar: { showAdd: false, showDesktopBtn: false, showStudioBtn: false, showWeatherBtn: false } }); await sleep(300);
    check('bar buttons can be hidden', await dock.evaluate(() => ['#addBtn', '#desktopBtn', '#studioBtn', '#weatherBtn'].every((q) => getComputedStyle(document.querySelector(q)).display === 'none')));
    for (const [size, w] of [['compact', 560], ['large', 860]]) { await set({ start: { size, place: 'center' } }); await studio.evaluate(() => window.lumen.start.toggle()); await sleep(1100); const b = await win('start.html'); check('menu ' + size, Math.abs(b.width - w) < 3, b); await app.windows().find((p) => p.url().includes('start.html')).screenshot({ path: path.join(shots, 'start-' + size + '.png') }); await studio.evaluate(() => window.lumen.start.toggle()); await sleep(400); }
    await app.evaluate(({ BrowserWindow, app: a }) => { const p = a.getAppPath() + '/src/'; const w = new BrowserWindow({ width: 1280, height: 720, show: true, webPreferences: { preload: p + 'preload/preload.js', backgroundThrottling: false, contextIsolation: true } }); return w.loadFile(p + 'renderer/wallpaper/wallpaper.html'); });
    await set({ weather: { on: true, layer: 'desktop', kind: 'snow' } }); await sleep(1500);
    const wp = app.windows().find((p) => p.url().includes('wallpaper.html')), ws = () => wp.evaluate(() => window.__wallpaper.state().weather); const w1 = await ws(); check('snow on the desktop layer', w1.running && w1.frames > 20 && !(await win('weather.html')), w1);
    await wp.screenshot({ path: path.join(shots, 'desktop.png') }); await set({ weather: { on: false, layer: 'top' } }); await sleep(400); check('desktop snow stops', !(await ws()).running);
    await set({ widgets: { density: 2.5, rounding: .3, clock: { on: true } } }); await studio.evaluate(() => window.__studio.switchTab('widgets')); await sleep(1200); await studio.screenshot({ path: path.join(shots, 'widgets.png') });
    await studio.evaluate(() => window.__studio.switchTab('taskbar')); await sleep(900); await studio.screenshot({ path: path.join(shots, 'taskbar.png') });
  } else {
    await until(async () => (await studio.evaluate(() => window.lumen.sys.status())).dockHelperReady, 12000);
    const scr = await app.evaluate(({ screen }) => { const d = screen.getPrimaryDisplay(); return { h: d.bounds.height, s: d.scaleFactor }; }), px = Math.round(scr.h * scr.s);
    const work = () => H('workarea').split(' ').map(Number), reserved = async (want) => { await until(() => { const w = work(); return Math.abs(px - (w[3] - w[1]) - want) <= 1; }, 3500); const w = work(); return px - (w[3] - w[1]); };
    const s0 = await get(), need = (h, m) => Math.round((h + m) * scr.s), t0 = need(s0.taskbar.height, 10);
    let v = await reserved(t0); check('windows lose exactly the bar and nothing more', Math.abs(v - t0) <= 1, { screen: px, scale: scr.s, reserved: v, bar: t0 });
    await set({ taskbar: { height: 100, margin: 20 } }); v = await reserved(need(100, 20)); check('a taller bar', Math.abs(v - need(100, 20)) <= 1, v);
    await set({ taskbar: { height: 74, mode: 'full' } }); v = await reserved(need(74, 0)); check('full width bar', Math.abs(v - need(74, 0)) <= 1, v);
    check('that was the top edge', work()[1] > 0, work());
    await set({ taskbar: { mode: 'floating', position: 'bottom', height: 100 } }); v = await reserved(need(100, 20)); check('bar at the bottom', Math.abs(v - need(100, 20)) <= 1 && work()[1] === 0, work());
    await set({ taskbar: { reserve: false } }); check('no reserved space when switched off', await reserved(0) === 0);
    await set({ taskbar: { reserve: true, autoHide: true } }); check('auto-hide leaves the whole screen', await reserved(0) === 0);
    await set({ taskbar: { autoHide: false }, weather: { on: true, amount: 1 } }); await reserved(need(100, 20));
    check('snow window covers the screen', !!(await until(async () => { const w = await win('weather.html'); return w && w.visible; })), await win('weather.html'));
    const wp = await until(() => app.windows().find((p) => p.url().includes('weather.html'))); wp.on('pageerror', (e) => errors.push(String(e)));
    await sleep(700); const a = await wp.evaluate(() => window.__weather.state()); await sleep(2500); const b = await wp.evaluate(() => window.__weather.state()); check('snow is falling', b.frames - a.frames > 75, { fps: Math.round((b.frames - a.frames) / 2.5), flakes: b.count, w: b.w, h: b.h });
    const ex = PS(`Add-Type 'using System;using System.Runtime.InteropServices;public class W{[DllImport("user32.dll",CharSet=CharSet.Unicode)]public static extern IntPtr FindWindow(string c,string t);[DllImport("user32.dll")]public static extern int GetWindowLong(IntPtr h,int i);}';[W]::GetWindowLong([W]::FindWindow([NullString]::Value,'Lumen Weather'),-20)`); check('clicks pass through, never takes focus', (Number(ex) & 0x20) !== 0 && (Number(ex) & 0x08000000) !== 0, Number(ex).toString(16));
    const full = spawn('powershell', ['-NoProfile', '-Command', `Add-Type -A System.Windows.Forms;$f=New-Object Windows.Forms.Form;$f.FormBorderStyle='None';$f.WindowState='Maximized';$f.TopMost=$true;$f.BackColor='Black';$t=New-Object Windows.Forms.Timer;$t.Interval=4500;$t.add_Tick({$f.Close()});$f.add_Shown({$f.Activate();$t.Start()});[Windows.Forms.Application]::Run($f)`], { stdio: 'ignore', windowsHide: false });
    const gone = await until(async () => { const [d, w] = [await win('dock.html'), await win('weather.html')]; return !d.visible && !w.visible; }, 9000); console.log('       foreground:', H('fg-cover'));
    check('full screen program: bar and snow step aside', gone); await new Promise((r) => full.exitCode != null ? r() : full.on('exit', r));
    check('both come back', await until(async () => (await win('dock.html')).visible && (await win('weather.html')).visible, 6000));
    await set({ weather: { on: false } }); await sleep(400); check('switched off: no window left', (await win('weather.html')) === null);
  }
} catch (e) { failed++; console.log(' CRASH', String(e.stack || e).slice(0, 900)); }
await app.close().catch(() => {});
if (live) { await sleep(1200); console.log('       work area after quit:', H('workarea')); }
console.log('errors:', errors.length, errors.join('\n')); console.log(failed + ' failed'); process.exit(failed ? 1 : 0);
