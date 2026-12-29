// Smoke test for the packaged build: launches dist/win-unpacked/Lumen.exe in isolated test mode.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const exe = path.join(root, 'dist', 'win-unpacked', 'Lumen.exe');
const resources = path.join(root, 'dist', 'win-unpacked', 'resources', 'native');
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-packaged-'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
function check(name, ok, extra) {
  if (!ok) failed++;
  console.log((ok ? '  ok  ' : ' FAIL ') + name + (extra ? ' — ' + extra : ''));
}

check('packaged exe exists', fs.existsSync(exe), exe);
check('packaged NativeHelper.exe resource', fs.existsSync(path.join(resources, 'NativeHelper.exe')));
check('packaged tray.png resource', fs.existsSync(path.join(resources, 'tray.png')));
check('packaged icon.png resource', fs.existsSync(path.join(resources, 'icon.png')));

const errs = [];
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const manifestPath = path.join(root, 'dist', 'latest.json');
const setupPath = path.join(root, 'dist', `Lumen-${pkg.version}-Setup.exe`);
let manifest = null;
try { manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); } catch { /* missing */ }
check('dist/latest.json present with version + sha256 + size', !!manifest && manifest.version === pkg.version && /^[0-9a-f]{64}$/.test(manifest.sha256 || '') && manifest.size > 1000000 && !!manifest.url, JSON.stringify(manifest && { version: manifest.version, size: manifest.size, file: manifest.file, url: manifest.url }));
if (manifest && fs.existsSync(setupPath)) {
  const h = crypto.createHash('sha256').update(fs.readFileSync(setupPath)).digest('hex');
  check('latest.json matches Setup.exe (sha256 + size + name)', h === manifest.sha256 && fs.statSync(setupPath).size === manifest.size && manifest.file === path.basename(setupPath), `hash=${h.slice(0, 12)}… size=${fs.statSync(setupPath).size}`);
} else {
  check('Setup.exe present for manifest verification', false, setupPath);
}
const app = await electron.launch({
  executablePath: exe,
  args: [],
  env: { ...process.env, LUMEN_TEST: '1', LUMEN_USER_DATA: userData, LUMEN_FAKE_MEDIA: '1' }
});
try {
  let studio = null;
  for (let i = 0; i < 80 && !studio; i++) {
    studio = app.windows().find((p) => p.url().includes('studio.html'));
    if (!studio) await sleep(250);
  }
  if (!studio) throw new Error('studio window not found; windows: ' + app.windows().map((p) => p.url()).join(', '));
  studio.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  studio.on('pageerror', (e) => errs.push(String(e.message || e)));
  await studio.waitForSelector('html[data-ready="1"]', { timeout: 30000 });
  await sleep(900);
  const st = await studio.evaluate(() => window.__studio.state());
  check('packaged: studio ready with settings', !!st.settings && st.settings.version !== 0);
  check('packaged: helper ok', !!(st.sysStatus && st.sysStatus.helperOk === true), JSON.stringify(st.sysStatus && { helperOk: st.sysStatus.helperOk }));
  check('packaged: fake media active', !!(st.media && st.media.has === true), (st.media && st.media.title) || '');
  check('packaged: dock items snapshot', Array.isArray(st.dockItems) && st.dockItems.length > 0, 'items=' + st.dockItems.length);
  const frames = await studio.evaluate(() => window.__studio.framesState());
  check('packaged: preview iframes ready', frames.length === 4 && frames.every((f) => f.ready), JSON.stringify(frames));
  const ver = await studio.evaluate(() => document.getElementById('tbVer').textContent);
  check('packaged: version label', ver === 'v' + pkg.version, ver);
  const newUi = await studio.evaluate(() => ({
    updateCard: !!document.getElementById('updateCard'), updCheck: !!document.getElementById('updCheck'), updFeed: !!document.getElementById('updFeed'),
    resSeg: !!document.getElementById('resSeg'), resSize: document.getElementById('resSize') ? document.getElementById('resSize').textContent : '',
    autoUpdate: window.__studio.state().settings.general.autoUpdate, resolution: window.__studio.state().settings.wallpaper.resolution,
    updStatus: window.__studio.state().updateState && window.__studio.state().updateState.status
  }));
  check('packaged: updater card + wallpaper resolution control present', newUi.updateCard && newUi.updCheck && newUi.updFeed && newUi.resSeg && /\d+×\d+ px/.test(newUi.resSize), JSON.stringify(newUi));
  check('packaged: defaults auto-update on + 720p', newUi.autoUpdate === true && newUi.resolution === '720', JSON.stringify({ autoUpdate: newUi.autoUpdate, resolution: newUi.resolution }));
  const perfUi = await studio.evaluate(() => ({
    fpsSeg: !!document.getElementById('fpsSeg'), fpsInfo: document.getElementById('fpsInfo') && document.getElementById('fpsInfo').textContent,
    smart: !!document.querySelector('[data-switch="wallpaper.smartPause"]'), eco: !!document.querySelector('[data-switch="effects.powerSave"]'),
    fps: window.__studio.state().settings.wallpaper.fps, smartPause: window.__studio.state().settings.wallpaper.smartPause, powerSave: window.__studio.state().settings.effects.powerSave,
    engines: window.__studio.engines()
  }));
  check('packaged: perf controls present (fps seg, smart pause, GPU eco) with defaults 60fps', perfUi.fpsSeg && /60 (к\/с|fps)/.test(perfUi.fpsInfo || '') && perfUi.smart && perfUi.eco && perfUi.fps === '60' && perfUi.smartPause === true && perfUi.powerSave === false, JSON.stringify(perfUi));
  check('packaged: studio engines capped at 30fps', !!(perfUi.engines && perfUi.engines.bg && perfUi.engines.bg.fps === 30 && perfUi.engines.ov && perfUi.engines.ov.fps === 30), JSON.stringify(perfUi.engines));
  const info = await studio.evaluate(() => window.lumen.app.info());
  check('packaged: app.info reports package', !!info && String(info.version || '').length > 0, JSON.stringify({ name: info && info.name, version: info && info.version }));
  await studio.evaluate(() => window.lumen.app.quit()).catch(() => {});
  try { await app.waitForEvent('close', { timeout: 10000 }); } catch { await app.close().catch(() => {}); }
} catch (e) {
  failed++;
  console.error('packaged smoke crashed:', e);
  await app.close().catch(() => {});
}
check('packaged: no console/page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
try { fs.rmSync(userData, { recursive: true, force: true }); } catch { /* locked */ }
console.log(failed ? `\nPACKAGED SMOKE: ${failed} failed` : '\nPACKAGED SMOKE: all passed');
process.exit(failed ? 1 : 0);
