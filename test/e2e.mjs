// Lumen end-to-end smoke test: launches Electron in isolated test mode, drives the studio, dock, start menu and media panel.
import { studioWindow } from './studio-window.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(root, 'test', 'shots');
fs.mkdirSync(shots, { recursive: true });
for (const f of fs.readdirSync(shots)) if (f.endsWith('.png')) fs.unlinkSync(path.join(shots, f));

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-e2e-'));
fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ general: { language: 'ru' } }));
const consoleErrors = [];
const pageErrors = [];
const shaderWarns = [];
let failed = 0;
const results = [];
function check(name, ok, extra) {
  results.push({ name, ok: !!ok, extra: extra || '' });
  if (!ok) failed++;
  console.log((ok ? '  ok  ' : ' FAIL ') + name + (extra ? ' — ' + extra : ''));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeout = 8000, step = 120) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const v = await fn();
    if (v) return v;
    await sleep(step);
  }
  return null;
}

// ---------- local update feed server (auto-update verification, fully offline) ----------
const setupPayload = Buffer.alloc(96 * 1024);
for (let i = 0; i < setupPayload.length; i++) setupPayload[i] = (i * 31 + 7) & 0xff;
const setupSha = crypto.createHash('sha256').update(setupPayload).digest('hex');
const setup2Payload = Buffer.concat([setupPayload, Buffer.from('v998')]);
const setup2Sha = crypto.createHash('sha256').update(setup2Payload).digest('hex');
const feedLog = [];
const feedServer = http.createServer((req, res) => {
  feedLog.push(req.url);
  const base = 'http://127.0.0.1:' + feedServer.address().port;
  const json = (obj) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  if (req.url === '/latest.json') json({ version: '9.9.9', file: 'Lumen-9.9.9-Setup.exe', url: 'setup.exe', sha256: setupSha, size: setupPayload.length, notes: 'Тестовое обновление 9.9.9' });
  else if (req.url === '/bad.json') json({ version: '9.9.7', file: 'Lumen-9.9.7-Setup.exe', url: 'setup.exe', sha256: '0'.repeat(64), size: setupPayload.length });
  else if (req.url === '/old.json') json({ version: '1.0.0', url: 'setup.exe' });
  else if (req.url === '/gh.json') json({ tag_name: 'v9.9.8', body: 'GitHub notes 9.9.8', assets: [{ name: 'Lumen-9.9.8-Setup.exe', browser_download_url: base + '/setup2.exe', size: setup2Payload.length, digest: 'sha256:' + setup2Sha }] });
  else if (req.url === '/setup.exe') { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': setupPayload.length }); res.end(setupPayload); }
  else if (req.url === '/setup2.exe') { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': setup2Payload.length }); res.end(setup2Payload); }
  else if (req.url === '/broken.json') { res.writeHead(404); res.end('nope'); }
  else { res.writeHead(404); res.end('not found'); }
});
await new Promise((r) => feedServer.listen(0, '127.0.0.1', r));
const feedBase = 'http://127.0.0.1:' + feedServer.address().port;

function attach(page, label) {
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`[${label}] ${m.text()}`);
    else if (m.type() === 'warning' && m.text().includes('[scenes]')) shaderWarns.push(`[${label}] ${m.text()}`);
  });
  page.on('pageerror', (e) => pageErrors.push(`[${label}] ${e.message || e}`));
}

const app = await electron.launch({
  args: [root],
  cwd: root,
  env: { ...process.env, LUMEN_TEST: '1', LUMEN_USER_DATA: userData, LUMEN_FAKE_MEDIA: '1' }
});

try {
  // ---------- studio ----------
  const studio = await studioWindow(app);
  attach(studio, 'studio');
  studio.setDefaultTimeout(8000);
  await studio.waitForSelector('html[data-ready="1"]', { timeout: 30000 });
  await sleep(900);
  await studio.setViewportSize({ width: 1440, height: 920 }).catch(() => {});

  const st0 = await studio.evaluate(() => window.__studio.state());
  check('studio init: settings loaded', !!st0.settings && st0.settings.version !== 0);
  check('studio init: sys status loaded', !!st0.sysStatus && st0.sysStatus.helperOk === true, JSON.stringify({ helperOk: st0.sysStatus && st0.sysStatus.helperOk }));
  check('studio init: fake media active', !!st0.media && st0.media.has === true, 'title=' + (st0.media && st0.media.title));
  check('studio init: dock items snapshot', Array.isArray(st0.dockItems) && st0.dockItems.length > 0, 'items=' + st0.dockItems.length);
  check('studio init: default cursor scheme selected', st0.appliedSchemeId === '');
  check('defaults: auto-update on, wallpaper 720p', st0.settings.general.autoUpdate === true && st0.settings.wallpaper.resolution === '720', JSON.stringify({ autoUpdate: st0.settings.general.autoUpdate, res: st0.settings.wallpaper.resolution }));
  check('defaults: wallpaper 60fps + smart pause, power-save off', st0.settings.wallpaper.fps === '60' && st0.settings.wallpaper.smartPause === true && st0.settings.effects.powerSave === false, JSON.stringify({ fps: st0.settings.wallpaper.fps, smartPause: st0.settings.wallpaper.smartPause, powerSave: st0.settings.effects.powerSave }));
  check('defaults: glass icons + dock language indicator on', st0.settings.taskbar.glassIcons === true && st0.settings.taskbar.showLang === true, JSON.stringify({ glassIcons: st0.settings.taskbar.glassIcons, showLang: st0.settings.taskbar.showLang }));
  const frames = await studio.evaluate(() => window.__studio.framesState());
  check('previews handshake: all 4 iframes ready', frames.every((f) => f.ready), JSON.stringify(frames));
  await sleep(400);

  const tabs = ['overview', 'themes', 'taskbar', 'wallpaper', 'weather', 'widgets', 'cursors', 'music', 'settings'];
  for (const tab of tabs) {
    await studio.evaluate((t) => window.__studio.switchTab(t), tab);
    await sleep(tab === 'wallpaper' ? 1100 : 650);
    await studio.screenshot({ path: path.join(shots, `studio-${tab}.png`) });
    const active = await studio.evaluate(() => document.querySelector('.page.on') && document.querySelector('.page.on').dataset.page);
    check(`tab ${tab}: page visible`, active === tab);
  }

  // overview derived info
  const derived = await studio.evaluate(() => ({
    scene: document.getElementById('statScene').textContent,
    dock: document.getElementById('statDock').textContent,
    chip: document.getElementById('ovChipScene').textContent,
    clock: document.getElementById('ovChipClock').textContent,
    date: document.getElementById('heroDate').textContent,
    ver: document.getElementById('tbVer').textContent,
    sideTitle: document.getElementById('snTitle').textContent,
    sysRows: document.querySelectorAll('#ovSysRows .sys-row').length
  }));
  check('overview: hero stats populated', derived.scene.length > 2 && derived.dock.length > 2 && derived.chip.includes('·'), JSON.stringify(derived));
  check('overview: clock + date present', /^\d{2}:\d{2}$/.test(derived.clock) && derived.date.length > 3, derived.clock + ' / ' + derived.date);
  check('overview: now playing sidebar shows fake track', derived.sideTitle === 'Midnight Glass', derived.sideTitle);
  check('overview: system rows rendered', derived.sysRows === 4, 'rows=' + derived.sysRows);

  // settings change → persisted + previews re-pushed
  await studio.evaluate(() => window.__studio.switchTab('taskbar'));
  await sleep(500);
  await studio.click('[data-seg="taskbar.position"] button[data-val="top"]');
  await sleep(450);
  const afterPos = await studio.evaluate(async () => {
    const s = await window.lumen.settings.get();
    return { pos: s.taskbar.position, stageTop: document.getElementById('stageDock').classList.contains('pos-top'), pill: document.getElementById('tbPreviewPill').textContent };
  });
  check('taskbar position seg → top persisted', afterPos.pos === 'top' && afterPos.stageTop, JSON.stringify(afterPos));
  await studio.click('[data-seg="taskbar.position"] button[data-val="bottom"]');
  await sleep(400);

  // range input drag
  await studio.evaluate(() => {
    const inp = document.querySelector('[data-range="taskbar.height"]');
    inp.value = '90';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await sleep(450);
  const hSaved = await studio.evaluate(async () => (await window.lumen.settings.get()).taskbar.height);
  check('range input → taskbar.height=90 persisted', hSaved === 90, 'height=' + hSaved);
  await studio.evaluate(() => {
    const inp = document.querySelector('[data-range="taskbar.height"]');
    inp.value = '74';
    inp.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await sleep(350);

  // switch toggle
  await studio.evaluate(() => {
    const sw = document.querySelector('[data-switch="taskbar.showDate"]');
    sw.checked = false;
    sw.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(400);
  const dateOff = await studio.evaluate(async () => (await window.lumen.settings.get()).taskbar.showDate);
  check('switch toggle → taskbar.showDate=false persisted', dateOff === false);
  await studio.evaluate(() => {
    const sw = document.querySelector('[data-switch="taskbar.showDate"]');
    sw.checked = true;
    sw.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await sleep(350);

  // glass icons + language indicator switches
  const lookSw = await studio.evaluate(() => {
    const g = document.querySelector('[data-switch="taskbar.glassIcons"]');
    const l = document.querySelector('[data-switch="taskbar.showLang"]');
    return { glass: !!g, glassOn: !!(g && g.checked), lang: !!l, langOn: !!(l && l.checked) };
  });
  check('taskbar UI: glass icons + language switches present and on by default', lookSw.glass && lookSw.glassOn && lookSw.lang && lookSw.langOn, JSON.stringify(lookSw));
  await studio.evaluate(() => { const cb = document.querySelector('[data-switch="taskbar.glassIcons"]'); cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(450);
  const glassOff = await studio.evaluate(async () => (await window.lumen.settings.get()).taskbar.glassIcons);
  await studio.evaluate(() => { const cb = document.querySelector('[data-switch="taskbar.glassIcons"]'); cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(450);
  const glassOn = await studio.evaluate(async () => (await window.lumen.settings.get()).taskbar.glassIcons);
  check('glass icons switch toggles setting', glassOff === false && glassOn === true, JSON.stringify({ glassOff, glassOn }));
  await studio.evaluate(() => { const cb = document.querySelector('[data-switch="taskbar.showLang"]'); cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(400);
  const langOff = await studio.evaluate(async () => (await window.lumen.settings.get()).taskbar.showLang);
  await studio.evaluate(() => { const cb = document.querySelector('[data-switch="taskbar.showLang"]'); cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); });
  await sleep(400);
  const langOn = await studio.evaluate(async () => (await window.lumen.settings.get()).taskbar.showLang);
  check('language indicator switch toggles setting', langOff === false && langOn === true, JSON.stringify({ langOff, langOn }));

  // accent preset
  await studio.evaluate(() => window.__studio.switchTab('overview'));
  await sleep(500);
  await studio.click('#accentPresets .acc-btn[data-a="#ff5fa2"]');
  await sleep(450);
  const accentNow = await studio.evaluate(async () => (await window.lumen.settings.get()).accent);
  check('accent preset → accent persisted', accentNow === '#ff5fa2', accentNow);
  await studio.click('#accentPresets .acc-btn[data-a="#8b7cff"]');
  await sleep(400);

  // scene + palette select on wallpaper tab
  await studio.evaluate(() => window.__studio.switchTab('wallpaper'));
  await sleep(700);
  await studio.click('#sceneGrid .scene-tile[data-scene="nebula"]');
  await sleep(1100);
  await studio.click('#paletteRow .pal:nth-child(2)');
  await sleep(700);
  const sceneNow = await studio.evaluate(async () => {
    const s = await window.lumen.settings.get();
    return { scene: s.wallpaper.scene, palette: s.wallpaper.palette, tag: document.getElementById('sceneTag').textContent };
  });
  check('scene tile + palette → wallpaper updated', sceneNow.scene === 'nebula' && sceneNow.palette === 1, JSON.stringify(sceneNow));
  await studio.screenshot({ path: path.join(shots, 'studio-wallpaper-nebula.png') });
  await studio.click('#sceneGrid .scene-tile[data-scene="silk-dunes"]');
  await sleep(900);
  const dunes = await studio.evaluate(async () => (await window.lumen.settings.get()).wallpaper.scene);
  check('new scene silk-dunes selectable', dunes === 'silk-dunes', dunes);
  await studio.click('#sceneGrid .scene-tile[data-scene="halo-vortex"]');
  await sleep(900);
  const halo = await studio.evaluate(async () => (await window.lumen.settings.get()).wallpaper.scene);
  check('new scene halo-vortex selectable', halo === 'halo-vortex', halo);
  await studio.click('#sceneGrid .scene-tile[data-scene="liquid-glass"]');
  await sleep(900);
  const lgSel = await studio.evaluate(async () => (await window.lumen.settings.get()).wallpaper.scene);
  check('new scene liquid-glass selectable', lgSel === 'liquid-glass', lgSel);
  const shaderPixels = await studio.evaluate(() => {
    const results = {};
    for (const id of ['silk-dunes', 'halo-vortex', 'liquid-glass']) {
      const cv = document.createElement('canvas'); cv.width = 96; cv.height = 96;
      cv.style.cssText = 'position:fixed;left:-9999px;top:0;width:96px;height:96px;';
      document.body.appendChild(cv);
      const eng = window.LumenScenes.createEngine(cv, { maxPixels: 12000, static: true });
      eng.setConfig({ scene: id, palette: 0, speed: 1, intensity: 0.9, reactToMouse: false, motion: 'ultra' });
      eng.renderOnce(3.3);
      const c2 = document.createElement('canvas'); c2.width = 96; c2.height = 96;
      const cx = c2.getContext('2d'); cx.drawImage(cv, 0, 0);
      const d = cx.getImageData(0, 0, 96, 96).data;
      let lit = 0, sum = 0;
      for (let i = 0; i < d.length; i += 4) { const v = d[i] + d[i + 1] + d[i + 2]; sum += v; if (v > 90) lit++; }
      results[id] = { lit, avg: Math.round(sum / (96 * 96 * 3)) };
      eng.destroy();
      cv.remove();
    }
    return results;
  });
  check('new scenes render non-black lit pixels', shaderPixels['silk-dunes'].lit > 600 && shaderPixels['halo-vortex'].lit > 400 && shaderPixels['liquid-glass'] && shaderPixels['liquid-glass'].lit > 600, JSON.stringify(shaderPixels));
  await studio.click('#sceneGrid .scene-tile[data-scene="liquid-aurora"]');
  await sleep(700);
  await studio.click('#paletteRow .pal:nth-child(1)');
  await sleep(500);

  // wallpaper render resolution (full-screen + configurable)
  const resUi = await studio.evaluate(() => ({ seg: !!document.getElementById('resSeg'), size: document.getElementById('resSize').textContent, dpr: window.devicePixelRatio, sw: screen.width, sh: screen.height }));
  check('wallpaper res control present with pixel readout', resUi.seg && /\d+×\d+ px/.test(resUi.size), JSON.stringify(resUi));
  await studio.click('#resSeg button[data-val="1080"]');
  await sleep(600);
  const res1080 = await studio.evaluate(async () => ({ res: (await window.lumen.settings.get()).wallpaper.resolution, size: document.getElementById('resSize').textContent, on: document.querySelector('#resSeg button.on') && document.querySelector('#resSeg button.on').dataset.val }));
  const exp1080 = Math.min(1080, Math.round(resUi.sh * resUi.dpr));
  check('wallpaper res 1080p → persisted + sized 1080px tall (clamped to screen)', res1080.res === '1080' && res1080.on === '1080' && res1080.size.includes('×' + exp1080 + ' px'), JSON.stringify({ ...res1080, exp: exp1080 }));
  await studio.screenshot({ path: path.join(shots, 'studio-wallpaper-res.png') });
  await studio.click('#resSeg button[data-val="native"]');
  await sleep(600);
  const resNative = await studio.evaluate(async () => ({ res: (await window.lumen.settings.get()).wallpaper.resolution, size: document.getElementById('resSize').textContent }));
  check('wallpaper res native → physical screen pixels', resNative.res === 'native' && resNative.size.includes('нативно'), JSON.stringify(resNative));
  await studio.click('#resSeg button[data-val="720"]');
  await sleep(500);
  const resBack = await studio.evaluate(async () => ({ res: (await window.lumen.settings.get()).wallpaper.resolution, size: document.getElementById('resSize').textContent }));
  check('wallpaper res back to 720p', resBack.res === '720' && /×720 px/.test(resBack.size), JSON.stringify(resBack));

  // performance controls: wallpaper fps, smart pause, GPU power-save, lightweight studio engines
  const perfUi = await studio.evaluate(() => ({ fpsSeg: !!document.getElementById('fpsSeg'), fpsInfo: document.getElementById('fpsInfo') && document.getElementById('fpsInfo').textContent, smart: !!document.querySelector('[data-switch="wallpaper.smartPause"]'), eco: !!document.querySelector('[data-switch="effects.powerSave"]') }));
  check('perf UI: fps seg + fps readout + smart pause + eco switches present', perfUi.fpsSeg && /60 к\/с/.test(perfUi.fpsInfo || '') && perfUi.smart && perfUi.eco, JSON.stringify(perfUi));
  await studio.click('#fpsSeg button[data-val="60"]');
  await sleep(450);
  const fps60 = await studio.evaluate(async () => ({ fps: (await window.lumen.settings.get()).wallpaper.fps, info: document.getElementById('fpsInfo').textContent, on: document.querySelector('#fpsSeg button.on') && document.querySelector('#fpsSeg button.on').dataset.val }));
  check('wallpaper fps 60 → persisted + readout', fps60.fps === '60' && fps60.on === '60' && fps60.info.includes('60 к/с'), JSON.stringify(fps60));
  await studio.click('#fpsSeg button[data-val="24"]');
  await sleep(450);
  const fps24 = await studio.evaluate(async () => ({ fps: (await window.lumen.settings.get()).wallpaper.fps, info: document.getElementById('fpsInfo').textContent }));
  check('wallpaper fps 24 → persisted + readout', fps24.fps === '24' && fps24.info.includes('24 к/с'), JSON.stringify(fps24));
  await studio.click('#fpsSeg button[data-val="30"]');
  await sleep(400);
  await studio.evaluate(() => { const cb = document.querySelector('[data-switch="wallpaper.smartPause"]'); cb.click(); });
  await sleep(450);
  const spOff = await studio.evaluate(async () => (await window.lumen.settings.get()).wallpaper.smartPause);
  await studio.evaluate(() => { const cb = document.querySelector('[data-switch="wallpaper.smartPause"]'); cb.click(); });
  await sleep(450);
  const spOn = await studio.evaluate(async () => (await window.lumen.settings.get()).wallpaper.smartPause);
  check('smart pause switch toggles off and back on', spOff === false && spOn === true, JSON.stringify({ spOff, spOn }));
  const engBefore = await studio.evaluate(() => window.__studio.engines());
  check('studio engines capped (bg 30fps, reduced backing size)', engBefore.bg && engBefore.bg.running && engBefore.bg.fps === 30 && engBefore.bg.backing.width * engBefore.bg.backing.height <= 420000 && engBefore.ov && engBefore.ov.fps === 30, JSON.stringify(engBefore));
  await studio.evaluate(() => { window.__studio.switchTab('settings'); });
  await sleep(500);
  await studio.evaluate(() => { const cb = document.querySelector('[data-switch="effects.powerSave"]'); cb.click(); });
  await sleep(700);
  const eco = await studio.evaluate(async () => {
    const card = document.querySelector('.page.on .card.glass') || document.querySelector('.card.glass');
    return {
      on: (await window.lumen.settings.get()).effects.powerSave,
      cls: document.body.classList.contains('power-save'),
      grain: document.body.classList.contains('grain-on'),
      blur: card ? getComputedStyle(card).backdropFilter || getComputedStyle(card).webkitBackdropFilter : '',
      engines: window.__studio.engines()
    };
  });
  check('GPU power-save: class on, no backdrop blur, no grain, engines at 15fps', eco.on === true && eco.cls === true && eco.grain === false && (eco.blur === 'none' || eco.blur === '') && eco.engines.bg.fps === 15 && eco.engines.ov.fps === 15, JSON.stringify(eco));
  await studio.screenshot({ path: path.join(shots, 'studio-settings-eco.png') });
  await studio.evaluate(() => { const cb = document.querySelector('[data-switch="effects.powerSave"]'); cb.click(); });
  await sleep(700);
  const ecoOff = await studio.evaluate(async () => ({ on: (await window.lumen.settings.get()).effects.powerSave, cls: document.body.classList.contains('power-save'), fps: window.__studio.engines().bg.fps, blur: getComputedStyle(document.querySelector('.sidebar')).backdropFilter }));
  check('GPU power-save off restores blur + 30fps', ecoOff.on === false && ecoOff.cls === false && ecoOff.fps === 30 && ecoOff.blur !== 'none', JSON.stringify(ecoOff));
  await studio.evaluate(() => { window.__studio.switchTab('wallpaper'); });
  await sleep(400);
  const engSizes = await studio.evaluate(() => {
    const out = {};
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const mk = (opts) => {
      const cv = document.createElement('canvas');
      cv.style.cssText = 'position:fixed;left:-9999px;top:0;width:1200px;height:900px;';
      document.body.appendChild(cv);
      const eng = window.LumenScenes.createEngine(cv, opts);
      eng.renderOnce(0.5);
      const sz = eng.getBackingSize();
      eng.destroy();
      cv.remove();
      return sz;
    };
    out.dpr = dpr;
    out.h720 = mk({ maxHeight: 720 });
    out.h540 = mk({ maxHeight: 540 });
    out.hNative = mk({ maxHeight: -1 });
    out.hCap = mk({ maxHeight: 4000 });
    out.legacy = mk({ maxPixels: 200000 });
    out.ok720 = out.h720.width === 960 && out.h720.height === 720;
    out.ok540 = out.h540.width === 720 && out.h540.height === 540;
    out.okNative = out.hNative.width === Math.round(1200 * dpr) && out.hNative.height === Math.round(900 * dpr);
    out.okCap = out.hCap.height === Math.round(900 * dpr);
    out.okLegacy = out.legacy.width === Math.round(1200 * Math.min(dpr, 1.25, Math.sqrt(200000 / 1080000))) && out.legacy.width < 600;
    return out;
  });
  check('engine maxHeight: 720p → 960×720, 540p → 720×540, -1 → native', engSizes.ok720 && engSizes.ok540 && engSizes.okNative, JSON.stringify(engSizes));
  check('engine maxHeight: caps at native height, legacy maxPixels intact', engSizes.okCap && engSizes.okLegacy, JSON.stringify({ cap: engSizes.hCap, legacy: engSizes.legacy, dpr: engSizes.dpr }));

  // custom image wallpaper (copied into isolated profile; native Windows wallpaper not touched)
  await app.evaluate(({ dialog }, coverPath) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [coverPath] }); }, path.join(root, 'assets', 'demo', 'cover-2.png'));
  await studio.click('#customWallBody .cw-empty button');
  await sleep(1000);
  const cw = await studio.evaluate(async () => {
    const s = await window.lumen.settings.get();
    return {
      type: s.wallpaper.type, img: s.wallpaper.customImage || '',
      bg: document.getElementById('bgImage').style.display, ov: document.getElementById('ovImage').style.display,
      canvasBg: document.getElementById('bgCanvas').style.display,
      hasPreview: !!document.querySelector('#customWallBody .cw-preview img'),
      actions: document.querySelectorAll('#customWallBody .cw-actions button').length
    };
  });
  check('custom wallpaper: file copied + type image', cw.type === 'image' && cw.img.length > 0 && fs.existsSync(cw.img), cw.img);
  check('custom wallpaper: studio + desktop mock use image', cw.bg === 'block' && cw.ov === 'block' && cw.canvasBg === 'none', JSON.stringify({ bg: cw.bg, ov: cw.ov, canvas: cw.canvasBg }));
  check('custom wallpaper: card shows preview + actions', cw.hasPreview && cw.actions >= 4, 'actions=' + cw.actions);
  await sleep(500);
  await studio.screenshot({ path: path.join(shots, 'studio-wallpaper-custom.png') });
  await studio.click('#customWallBody .cw-actions button.danger');
  await sleep(700);
  const cwGone = await studio.evaluate(async () => {
    const s = await window.lumen.settings.get();
    return { type: s.wallpaper.type, img: s.wallpaper.customImage, bg: document.getElementById('bgImage').style.display, empty: !!document.querySelector('#customWallBody .cw-empty') };
  });
  check('custom wallpaper removed → back to live scene', cwGone.type === 'live' && cwGone.img === '' && cwGone.bg === 'none' && cwGone.empty, JSON.stringify(cwGone));

  // ---------- cursors ----------
  await studio.evaluate(() => window.__studio.switchTab('cursors'));
  await sleep(700);
  const schemeCount = await studio.locator('#schemeGrid .scheme-card').count();
  check('cursor schemes rendered', schemeCount === 8, 'cards=' + schemeCount);
  const newSchemes = await studio.evaluate(() => ({
    gold: !!document.querySelector('#schemeGrid .scheme-card[data-scheme="royal-gold"] canvas'),
    toxic: !!document.querySelector('#schemeGrid .scheme-card[data-scheme="toxic-void"] canvas')
  }));
  check('new cursor schemes present', newSchemes.gold && newSchemes.toxic, JSON.stringify(newSchemes));

  // instant cursor switch: optimistic UI + CSS skin applied synchronously, system confirms shortly after
  const instant = await studio.evaluate(async () => {
    const card = document.querySelector('#schemeGrid .scheme-card[data-scheme="royal-gold"]');
    const t0 = performance.now();
    card.click();
    const sync = {
      ms: Math.round(performance.now() - t0),
      appliedId: window.__studio.state().appliedSchemeId,
      skinLen: window.__studio.skin().length,
      skinHasPng: window.__studio.skin().includes('url("data:image/png'),
      hasStyle: !!document.getElementById('skinStyle'),
      pill: document.getElementById('cursorActiveText').textContent
    };
    let final = null;
    for (let i = 0; i < 80; i++) {
      const s = await window.lumen.cursor.state();
      if (s.lastApplied && s.lastApplied.schemeId === 'royal-gold' && !s.lastApplied.pending) { final = s; break; }
      await new Promise((r) => setTimeout(r, 50));
    }
    return { sync, final };
  });
  check('cursor switch is instant (optimistic UI + local skin style)', instant.sync.ms < 150 && instant.sync.appliedId === 'royal-gold' && instant.sync.hasStyle && instant.sync.skinHasPng && instant.sync.pill.includes('Royal Gold'), JSON.stringify(instant.sync));
  check('system cursor confirm right after switch', !!instant.final && instant.final.lastApplied.schemeId === 'royal-gold' && instant.final.lastApplied.roles.length >= 15, JSON.stringify(instant.final && instant.final.lastApplied && { id: instant.final.lastApplied.schemeId, roles: instant.final.lastApplied.roles.length }));
  await sleep(500);
  const skinMain = await studio.evaluate(() => window.lumen.cursor.skinInfo());
  check('cursor skin injected into main process', skinMain.active === true && skinMain.length > 200, JSON.stringify(skinMain));
  const cursorsDir = path.join(userData, 'cursors');
  check('skin + applied cursor persisted in profile', fs.existsSync(path.join(cursorsDir, 'skin.json')) && fs.existsSync(path.join(cursorsDir, 'applied.json')), fs.existsSync(cursorsDir) ? fs.readdirSync(cursorsDir).join(',') : 'no dir');
  const dockEarly = app.windows().find((p) => p.url().includes('dock.html'));
  const dockSkin = dockEarly ? await dockEarly.evaluate(() => getComputedStyle(document.body).cursor.slice(0, 26)) : '';
  check('CSS cursor skin injected into other Lumen windows (dock)', dockSkin.startsWith('url("data:image/png'), dockSkin);

  await studio.click('#schemeGrid .scheme-card[data-scheme="neon-pulse"]');
  await sleep(1200);
  let cs = await studio.evaluate(async () => ({ ...(await window.lumen.cursor.state()), ui: document.getElementById('cursorActiveText').textContent, on: document.querySelectorAll('#schemeGrid .scheme-card.on').length }));
  check('preset cursor apply (dry-run)', cs.lastApplied && cs.lastApplied.schemeId === 'neon-pulse' && Array.isArray(cs.lastApplied.roles) && cs.lastApplied.roles.length >= 15, JSON.stringify({ id: cs.lastApplied && cs.lastApplied.schemeId, roles: cs.lastApplied && cs.lastApplied.roles.length }));
  check('cursor active pill updated', cs.ui.includes('Neon Pulse') && cs.on === 1, cs.ui);

  await studio.evaluate(() => {
    const c = document.querySelector('.tz-hand');
    c.scrollIntoView({ block: 'center' });
  });
  await sleep(400);
  await studio.screenshot({ path: path.join(shots, 'studio-cursors-active.png') });

  // custom editor: clear, draw stroke, apply
  await studio.click('#edClear');
  await sleep(200);
  const box = await studio.locator('#edCanvas').boundingBox();
  await studio.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2);
  await studio.mouse.down();
  for (let i = 1; i <= 10; i++) {
    await studio.mouse.move(box.x + box.width * (0.2 + i * 0.045), box.y + box.height * (0.2 + i * 0.05));
    await sleep(15);
  }
  await studio.mouse.up();
  await sleep(250);
  const drawn = await studio.evaluate(() => {
    const s = window.__studio.state();
    const payload = window.__studio.editor.payload();
    return { filled: s.editorGrid.filter(Boolean).length, hasPayload: !!payload && payload.roles.Arrow.length === 2, w: payload && payload.roles.Arrow[0].width, hot: payload && [payload.roles.Arrow[0].hotspotX, payload.roles.Arrow[0].hotspotY] };
  });
  check('editor: pointer stroke paints cells', drawn.filled > 5, 'filled=' + drawn.filled);
  check('editor: custom payload 32+48 with hotspot', drawn.hasPayload && drawn.w === 32, JSON.stringify(drawn));
  await studio.click('#edApply');
  await sleep(1100);
  cs = await studio.evaluate(async () => ({ ...(await window.lumen.cursor.state()), ui: document.getElementById('cursorActiveText').textContent, testCursor: document.querySelector('.tz-arrow').style.cursor.slice(0, 24) }));
  check('custom cursor apply (dry-run)', cs.lastApplied && cs.lastApplied.schemeId === 'custom' && cs.lastApplied.name === 'Мой курсор', JSON.stringify({ id: cs.lastApplied && cs.lastApplied.schemeId, name: cs.lastApplied && cs.lastApplied.name }));
  check('test zone uses custom cursor url', cs.testCursor.startsWith('url("data:image/png'));
  await sleep(700);
  const gridPersist = await studio.evaluate(async () => { const s = await window.lumen.settings.get(); return { grid: (s.cursor.customGrid || '').length, colors: (s.cursor.customColors || []).length, scheme: s.cursor.scheme }; });
  check('editor grid persisted in settings', gridPersist.grid > 500 && gridPersist.colors >= 1 && gridPersist.scheme === 'custom', JSON.stringify(gridPersist));
  await studio.screenshot({ path: path.join(shots, 'studio-cursors-custom.png') });

  // painting while the custom cursor is active live re-applies to the system (debounced)
  const beforeLive = await studio.evaluate(() => window.__studio.state().cursorState.lastApplied);
  const box2 = await studio.locator('#edCanvas').boundingBox();
  await studio.mouse.move(box2.x + box2.width * 0.66, box2.y + box2.height * 0.7);
  await studio.mouse.down();
  for (let i = 1; i <= 6; i++) {
    await studio.mouse.move(box2.x + box2.width * (0.66 + i * 0.035), box2.y + box2.height * (0.7 + i * 0.03));
    await sleep(30);
  }
  await studio.mouse.up();
  const liveState = await waitFor(async () => {
    const s = await studio.evaluate(() => window.lumen.cursor.state());
    return s.lastApplied && s.lastApplied.schemeId === 'custom' && beforeLive && s.lastApplied.at > beforeLive.at ? s.lastApplied : null;
  }, 4000);
  check('painting with active custom cursor live re-applies', !!liveState && liveState.schemeId === 'custom', JSON.stringify({ before: beforeLive && beforeLive.at, after: liveState && liveState.at }));

  await studio.click('#edUndo');
  await sleep(200);
  await studio.click('#edRedo');
  await sleep(200);
  await studio.click('#edLoadPreset');
  await sleep(400);

  await studio.click('#btnRestoreCursor');
  await sleep(1000);
  cs = await studio.evaluate(async () => ({ ...(await window.lumen.cursor.state()), ui: document.getElementById('cursorActiveText').textContent }));
  check('restore cursors clears active scheme', !cs.lastApplied && cs.ui === 'Исходные курсоры Windows', cs.ui);
  const restoredSkin = await studio.evaluate(async () => ({ style: !!document.getElementById('skinStyle'), css: window.__studio.skin().length, info: await window.lumen.cursor.skinInfo() }));
  check('restore clears CSS cursor skin everywhere', !restoredSkin.style && restoredSkin.css === 0 && restoredSkin.info.active === false, JSON.stringify({ style: restoredSkin.style, css: restoredSkin.css, info: restoredSkin.info }));
  check('restore removes skin.json + applied.json', !fs.existsSync(path.join(cursorsDir, 'skin.json')) && !fs.existsSync(path.join(cursorsDir, 'applied.json')), fs.existsSync(cursorsDir) ? fs.readdirSync(cursorsDir).slice(0, 6).join(',') : 'no dir');
  check('dock cursor skin cleared after restore', dockEarly ? !(await dockEarly.evaluate(() => getComputedStyle(document.body).cursor.startsWith('url("data:'))) : true);

  // ---------- export / import / reset ----------
  const styleFile = path.join(userData, 'style-export.json');
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] });
  }, styleFile);
  await studio.evaluate(() => window.__studio.switchTab('settings'));
  await sleep(600);
  await studio.click('#setExport');
  await sleep(700);
  let exported = null;
  try { exported = JSON.parse(fs.readFileSync(styleFile, 'utf8')); } catch { /* missing */ }
  check('export style writes JSON', !!exported && !!exported.theme && exported.theme.accent === '#8b7cff', exported ? Object.keys(exported).join(',') : 'missing');

  // tweak accent then import should restore exported accent
  await studio.evaluate(() => window.__studio.switchTab('overview'));
  await sleep(400);
  await studio.click('#accentPresets .acc-btn[data-a="#5af0b3"]');
  await sleep(500);
  await studio.evaluate(() => window.__studio.switchTab('settings'));
  await sleep(500);
  await studio.click('#setImport');
  await sleep(900);
  const afterImport = await studio.evaluate(async () => (await window.lumen.settings.get()).accent);
  check('import style restores accent', afterImport === '#8b7cff', afterImport);

  // reset through modal
  await studio.click('#setReset');
  await studio.waitForSelector('.modal [data-act="ok"]', { timeout: 4000 });
  await sleep(250);
  await studio.screenshot({ path: path.join(shots, 'studio-reset-modal.png') });
  await studio.click('.modal [data-act="ok"]');
  await sleep(900);
  const afterReset = await studio.evaluate(async () => { const s = await window.lumen.settings.get(); return { accent: s.accent, tab: s.ui.tab, scene: s.wallpaper.scene }; });
  check('reset restores defaults', afterReset.accent === '#8b7cff' && afterReset.scene === 'liquid-aurora', JSON.stringify(afterReset));

  // ---------- auto-update (offline local feed) ----------
  await studio.evaluate(() => window.__studio.switchTab('settings'));
  await sleep(500);
  const updDefault = await studio.evaluate(async () => {
    const s = await window.lumen.settings.get();
    const sw = document.querySelector('[data-switch="general.autoUpdate"]');
    return { on: s.general.autoUpdate, sw: !!(sw && sw.checked), card: !!document.getElementById('updateCard'), pill: document.getElementById('updPillText').textContent };
  });
  check('update card: auto-update on by default + empty-source state', updDefault.on === true && updDefault.sw === true && updDefault.card && updDefault.pill === 'Источник не задан', JSON.stringify(updDefault));
  const pollPill = (want) => waitFor(async () => {
    const t = await studio.evaluate(() => document.getElementById('updPillText').textContent);
    return t === want ? t : null;
  }, 8000);

  // feed 1: generic manifest with sha256 → available → download → ready → install (dry-run)
  await studio.fill('#updFeed', feedBase + '/latest.json');
  await studio.click('#updSaveFeed');
  check('update check: available v9.9.9', !!(await pollPill('Доступно v9.9.9')), await studio.evaluate(() => document.getElementById('updPillText').textContent + ' | ' + document.getElementById('updInfo').textContent));
  const updUi = await studio.evaluate(() => ({
    dlVisible: !document.getElementById('updDownload').hidden, dlText: document.getElementById('updDownload').textContent,
    notes: document.getElementById('updNotes').textContent, info: document.getElementById('updInfo').textContent,
    feed: window.__studio.state().settings.general.updateFeed
  }));
  check('update available: download button + notes + info', updUi.dlVisible && updUi.dlText.includes('Скачать v9.9.9') && updUi.notes === 'Тестовое обновление 9.9.9' && updUi.info.includes('0.1 МБ') && updUi.feed === feedBase + '/latest.json', JSON.stringify(updUi));
  await studio.evaluate(() => document.getElementById('updateCard').scrollIntoView({ block: 'center' }));
  await sleep(500);
  await studio.screenshot({ path: path.join(shots, 'studio-settings-update-available.png') });
  await studio.click('#updDownload');
  check('update download: ready to install', !!(await pollPill('Готово к установке')), await studio.evaluate(() => document.getElementById('updPillText').textContent + ' | ' + document.getElementById('updInfo').textContent));
  const dlState = await studio.evaluate(() => window.__studio.state().updateState);
  const dlFile = path.join(userData, 'updates', 'Lumen-9.9.9-Setup.exe');
  const dlOk = fs.existsSync(dlFile) && fs.statSync(dlFile).size === setupPayload.length && crypto.createHash('sha256').update(fs.readFileSync(dlFile)).digest('hex') === setupSha;
  check('downloaded installer verified (size + sha256)', dlOk && dlState.status === 'ready' && dlState.progress === 1 && feedLog.includes('/setup.exe'), JSON.stringify({ status: dlState.status, size: dlState.size }));
  const instUi = await studio.evaluate(() => ({ instVisible: !document.getElementById('updInstall').hidden, bar: document.getElementById('updProgressBar').style.width, wrap: document.getElementById('updProgressWrap').classList.contains('on') }));
  check('update ready: install button + 100% progress bar', instUi.instVisible && instUi.bar === '100%' && instUi.wrap, JSON.stringify(instUi));
  await studio.screenshot({ path: path.join(shots, 'studio-settings-update-ready.png') });
  await studio.click('#updInstall');
  check('update install (dry-run): installing state', !!(await pollPill('Установка…')), await studio.evaluate(() => document.getElementById('updPillText').textContent));
  const instToast = await studio.evaluate(() => Array.from(document.querySelectorAll('.toast')).map((t) => t.textContent).join(' | '));
  check('update install (dry-run): silent NSIS args toast', instToast.includes('(тест)') && instToast.includes('/S --updated --force-run'), instToast);
  const instState = await studio.evaluate(() => window.__studio.state().updateState);
  check('update state installing after install click', instState && instState.status === 'installing' && instState.version === '9.9.9', JSON.stringify({ status: instState && instState.status, version: instState && instState.version }));

  // feed 2: checksum mismatch → error, corrupt installer discarded
  await studio.fill('#updFeed', feedBase + '/bad.json');
  await studio.click('#updSaveFeed');
  check('update check: bad feed → v9.9.7 available', !!(await pollPill('Доступно v9.9.7')), await studio.evaluate(() => document.getElementById('updPillText').textContent));
  await studio.click('#updDownload');
  check('update download: checksum mismatch → error', !!(await pollPill('Ошибка')), await studio.evaluate(() => document.getElementById('updPillText').textContent));
  const badUi = await studio.evaluate(() => ({ info: document.getElementById('updInfo').textContent, status: window.__studio.state().updateState.status }));
  const badFiles = fs.existsSync(path.join(userData, 'updates')) ? fs.readdirSync(path.join(userData, 'updates')) : [];
  check('checksum mismatch reported, corrupt installer discarded', badUi.status === 'error' && badUi.info.includes('Контрольная сумма') && !badFiles.some((f) => f.includes('9.9.7')), JSON.stringify({ info: badUi.info, files: badFiles }));
  await studio.screenshot({ path: path.join(shots, 'studio-settings-update-error.png') });

  // feed 3: older version → up to date
  await studio.fill('#updFeed', feedBase + '/old.json');
  await studio.click('#updSaveFeed');
  check('update check: older feed → up to date', !!(await pollPill('Актуальная версия')), await studio.evaluate(() => document.getElementById('updPillText').textContent));

  // feed 4: GitHub releases/latest shape (digest sha256:)
  await studio.fill('#updFeed', feedBase + '/gh.json');
  await studio.click('#updSaveFeed');
  check('update check: GitHub release manifest → v9.9.8', !!(await pollPill('Доступно v9.9.8')), await studio.evaluate(() => document.getElementById('updPillText').textContent));
  const ghUi = await studio.evaluate(() => ({ notes: document.getElementById('updNotes').textContent, dl: document.getElementById('updDownload').textContent }));
  check('GitHub manifest: notes + installer asset picked', ghUi.notes === 'GitHub notes 9.9.8' && ghUi.dl.includes('v9.9.8'), JSON.stringify(ghUi));
  await studio.evaluate(() => document.getElementById('updateCard').scrollIntoView({ block: 'center' }));
  await sleep(400);
  await studio.screenshot({ path: path.join(shots, 'studio-settings-update.png') });
  await studio.click('#updDownload');
  check('GitHub asset download → ready', !!(await pollPill('Готово к установке')), await studio.evaluate(() => document.getElementById('updPillText').textContent));
  const ghFile = path.join(userData, 'updates', 'Lumen-9.9.8-Setup.exe');
  const ghOk = fs.existsSync(ghFile) && crypto.createHash('sha256').update(fs.readFileSync(ghFile)).digest('hex') === setup2Sha;
  check('GitHub asset digest verified', ghOk, ghFile);

  // feed 5: invalid URL rejected, 404 → error, clearing feed resets
  await studio.fill('#updFeed', 'ftp://nope.example/latest.json');
  await studio.click('#updSaveFeed');
  await sleep(300);
  const badUrl = await studio.evaluate(async () => ({ feed: (await window.lumen.settings.get()).general.updateFeed, toasts: Array.from(document.querySelectorAll('.toast')).map((t) => t.textContent).join(' | ') }));
  check('invalid feed URL rejected (must be http/https)', badUrl.feed === feedBase + '/gh.json' && badUrl.toasts.includes('http(s)'), JSON.stringify(badUrl));
  await studio.fill('#updFeed', feedBase + '/broken.json');
  await studio.click('#updSaveFeed');
  check('unreachable feed (404) → error state', !!(await pollPill('Ошибка')), await studio.evaluate(() => document.getElementById('updInfo').textContent));
  await studio.fill('#updFeed', '');
  await studio.click('#updSaveFeed');
  await sleep(400);
  const cleared = await studio.evaluate(async () => ({ feed: (await window.lumen.settings.get()).general.updateFeed, pill: document.getElementById('updPillText').textContent, status: window.__studio.state().updateState.status }));
  check('clearing feed resets updater to idle', cleared.feed === '' && cleared.pill === 'Источник не задан' && cleared.status === 'idle', JSON.stringify(cleared));

  // ---------- other windows ----------
  const dock = app.windows().find((p) => p.url().includes('dock.html'));
  check('dock window exists', !!dock);
  if (dock) {
    attach(dock, 'dock');
    await sleep(700);
    const dockInfo = await dock.evaluate(() => ({ items: document.querySelectorAll('.dock-item, .item, [data-id]').length, hasBar: !!document.querySelector('.bar'), glass: document.querySelectorAll('.di-inner img.glass-ic').length, lang: document.getElementById('langText') ? document.getElementById('langText').textContent : '', langShown: !!(document.getElementById('langBtn') && getComputedStyle(document.getElementById('langBtn')).display !== 'none') }));
    check('dock rendered bar items', dockInfo.hasBar, JSON.stringify(dockInfo));
    check('dock uses liquid-glass icons for builtin apps', dockInfo.glass >= 4, JSON.stringify({ glass: dockInfo.glass }));
    check('dock shows keyboard language pill', /^[A-Z]{2,3}$/.test(dockInfo.lang) && dockInfo.langShown, JSON.stringify({ lang: dockInfo.lang, langShown: dockInfo.langShown }));
    await dock.screenshot({ path: path.join(shots, 'dock.png'), omitBackground: true }).catch(async () => { await dock.screenshot({ path: path.join(shots, 'dock.png') }); });
  }

  // now playing panel via fake media
  await studio.evaluate(() => window.lumen.media.togglePanel());
  await sleep(1200);
  let np = app.windows().find((p) => p.url().includes('nowplaying.html'));
  check('nowplaying window opened', !!np);
  if (np) {
    attach(np, 'nowplaying');
    await sleep(1400);
    const npInfo = await np.evaluate(() => ({ title: (document.querySelector('.np-title, #title, .title') || {}).textContent || '', txt: document.body.innerText.slice(0, 200) }));
    check('nowplaying shows fake track', /Midnight Glass/.test(npInfo.txt), npInfo.title);
    await np.screenshot({ path: path.join(shots, 'nowplaying.png') }).catch(() => {});
  }

  // start menu via keyboard-toggle path (same handler as the Alt+Space global shortcut)
  if (dock) {
    const visBefore = await dock.evaluate(() => window.lumen.start.visible());
    const toggled = await dock.evaluate(() => window.lumen.start.toggle());
    await sleep(1100);
    const start = app.windows().find((p) => p.url().includes('start.html'));
    check('start toggle opens menu (hotkey path)', visBefore === false && toggled === true && !!start, JSON.stringify({ visBefore, toggled, win: !!start }));
    if (start) {
      attach(start, 'start');
      await sleep(900);
      const sInfo = await start.evaluate(() => ({ tiles: document.querySelectorAll('.st-app, .start-app, .tile, [data-app]').length, txt: document.body.innerText.slice(0, 160), reopen: !!document.querySelector('.start-wrap.reopen'), glass: document.querySelectorAll('.app-ic img.glass-ic').length, searchIc: !!document.querySelector('#searchIc svg') }));
      check('start menu has content', sInfo.txt.length > 5, JSON.stringify(sInfo).slice(0, 160));
      check('start menu uses liquid-glass icons + search icon', sInfo.glass >= 4 && sInfo.searchIc, JSON.stringify({ glass: sInfo.glass, searchIc: sInfo.searchIc }));
      check('start menu entrance animation replays on open', sInfo.reopen);
      await start.screenshot({ path: path.join(shots, 'start.png') }).catch(() => {});
    }
    const visOpen = await dock.evaluate(() => window.lumen.start.visible());
    const toggledOff = await dock.evaluate(() => window.lumen.start.toggle());
    await sleep(400);
    const visClose = await dock.evaluate(() => window.lumen.start.visible());
    check('start toggle closes menu', visOpen === true && toggledOff === false && visClose === false, JSON.stringify({ visOpen, toggledOff, visClose }));
    // reopen through dock bridge still works
    await dock.evaluate(() => window.lumen.dock.openStart());
    await sleep(700);
    const visAgain = await dock.evaluate(() => window.lumen.start.visible());
    await dock.evaluate(() => window.lumen.start.close());
    await sleep(300);
    check('start opens via dock bridge after toggle close', visAgain === true, JSON.stringify({ visAgain }));
  }

  // settings persistence across restart is validated by checking profile file exists
  await sleep(600);
  const raw = fs.existsSync(path.join(userData, 'settings.json')) ? JSON.parse(fs.readFileSync(path.join(userData, 'settings.json'), 'utf8')) : null;
  check('settings.json persisted in profile', !!raw && raw.accent === '#8b7cff', raw ? 'accent=' + raw.accent : 'missing');
} catch (e) {
  failed++;
  console.error('E2E crashed:', e);
  results.push({ name: 'crash', ok: false, extra: String(e && e.message || e) });
} finally {
  await app.close().catch(() => {});
  try { if (feedServer.closeAllConnections) feedServer.closeAllConnections(); } catch { /* ignore */ }
  await new Promise((r) => feedServer.close(() => r()));
}

console.log('\nconsole errors:', consoleErrors.length);
consoleErrors.slice(0, 30).forEach((l) => console.log('  ERR', l));
console.log('page errors:', pageErrors.length);
pageErrors.slice(0, 30).forEach((l) => console.log('  PAGEERR', l));
check('no shader compile/link warnings', shaderWarns.length === 0, shaderWarns.slice(0, 3).join(' | '));
if (consoleErrors.length || pageErrors.length) failed += 1;
console.log(`\n${results.length - results.filter((r) => r.ok).length} checks failed; errors: ${consoleErrors.length + pageErrors.length}`);
try { fs.rmSync(userData, { recursive: true, force: true }); } catch { /* locked */ }
process.exit(failed ? 1 : 0);
