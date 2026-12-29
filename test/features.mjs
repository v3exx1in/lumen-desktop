// Lumen 1.5 features: languages, themes, widgets, hotkeys, custom gif/video wallpaper, dock motion. Isolated test profile.
import { studioWindow } from './studio-window.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(root, 'test', 'shots-features');
fs.mkdirSync(shots, { recursive: true });
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-feat-'));
fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ general: { language: 'ru' } }));
const errors = []; let failed = 0, total = 0;
const check = (n, ok, x) => { total++; if (!ok) failed++; console.log((ok ? '  ok  ' : ' FAIL ') + n + (x ? ' — ' + String(x).slice(0, 700) : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const attach = (p, l) => { p.on('console', (m) => { if (m.type() === 'error') errors.push(l + ': ' + m.text()); }); p.on('pageerror', (e) => errors.push(l + ': ' + (e.stack || e))); };

const part = process.argv[2] || 'all', A = part !== 'b', B = part !== 'a'; // "a" and "b" are independent and can run side by side
const app = await electron.launch({ args: [root], cwd: root, env: { ...process.env, LUMEN_TEST: '1', LUMEN_USER_DATA: userData, LUMEN_FAKE_MEDIA: '1' } });
try {
  const studio = await studioWindow(app);
  attach(studio, 'studio'); studio.setDefaultTimeout(8000);
  await studio.waitForSelector('html[data-ready="1"]', { timeout: 30000 });
  const dock = app.windows().find((p) => p.url().includes('dock.html')); attach(dock, 'dock');
  const get = () => studio.evaluate(() => window.lumen.settings.get());
  const tab = async (t) => { await studio.evaluate((x) => window.__studio.switchTab(x), t); await sleep(850); };
  const shot = (n) => studio.screenshot({ path: path.join(shots, n + '.png') });
  await sleep(1200); await shot('overview');

  if (A) {
  // ---- themes ----
  await tab('themes'); await shot('themes');
  await studio.click('#themeGrid .theme-card:nth-child(3)'); await sleep(700);
  let s = await get();
  check('theme applies colours + scene + clock at once', s.accent === '#ff5fa2' && s.wallpaper.scene === 'synth-horizon' && s.widgets.clock.style === 'stack' && s.taskbar.radius === 22, JSON.stringify([s.accent, s.wallpaper.scene, s.widgets.clock.style]));
  check('applied theme is marked', await studio.locator('#themeGrid .theme-card.on').count() === 1);
  await studio.fill('#themeName', 'Проверка'); await studio.click('#themeSave'); await sleep(500);
  await studio.click('#themeGrid .theme-card:nth-child(1)'); await sleep(500);
  await studio.click('#myThemes .theme-card'); await sleep(600);
  s = await get();
  check('own theme saved and re-applied', s.savedThemes.length === 1 && s.savedThemes[0].name === 'Проверка' && s.accent === '#ff5fa2', s.accent);
  await studio.click('#myThemes .pin-x'); await sleep(500);
  check('own theme deleted', (await get()).savedThemes.length === 0);
  await studio.click('#themeGrid .theme-card:nth-child(1)'); await sleep(400);

  // ---- widgets ----
  await tab('widgets');
  await studio.evaluate(() => { for (const k of window.LumenWidgets.KINDS) { const c = document.querySelector(`[data-switch="widgets.${k}.on"]`); if (!c.checked) c.click(); } });
  await sleep(1500); await shot('widgets');
  check('all five widgets rendered', await studio.locator('#widgetLayer .lw').count() === 5);
  const cards = await studio.evaluate(() => Array.from(document.querySelectorAll('#widgetLayer .lw')).map((c) => ({ k: c.dataset.kind, lens: getComputedStyle(c).backdropFilter.includes('url('), filter: !!document.querySelector('#' + c._lensId), over: c.scrollWidth - c.clientWidth })));
  check('widgets have a lens filter and do not overflow', cards.every((c) => c.lens && c.filter && c.over <= 1), JSON.stringify(cards));
  const box = await studio.locator('#widgetLayer .lw-clock').boundingBox(), st = await studio.locator('#widgetStage').boundingBox();
  await studio.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await studio.mouse.down();
  await studio.mouse.move(st.x + st.width * .5, st.y + st.height * .3, { steps: 8 }); await studio.mouse.move(st.x + st.width * .72, st.y + st.height * .4, { steps: 8 }); await studio.mouse.up(); await sleep(600);
  s = await get();
  check('dragging a widget is saved', Math.abs(s.widgets.clock.x - 72) < 1.5 && Math.abs(s.widgets.clock.y - 40) < 1.5, JSON.stringify([s.widgets.clock.x, s.widgets.clock.y]));
  for (const style of ['digital', 'thin', 'analog', 'stack']) { await studio.click(`[data-seg="widgets.clock.style"] button[data-val="${style}"]`); await sleep(900); await studio.locator('#widgetStage').screenshot({ path: path.join(shots, 'clock-' + style + '.png') }); }
  check('clock style switches to one card', await studio.locator('#widgetLayer .lw-clock.s-stack').count() === 1);

  // ---- hotkeys ----
  await tab('settings'); await shot('settings');
  await studio.click('[data-hk="dock"] .hk-btn'); await studio.keyboard.press('k'); await sleep(150);
  check('a bare letter is refused', (await get()).hotkeys.dock === 'Alt+X' && await studio.locator('.hk-btn.rec').count() === 1);
  await studio.keyboard.press('Control+Alt+KeyK'); await sleep(600);
  s = await get(); check('hotkey recorded', s.hotkeys.dock === 'Control+Alt+K', s.hotkeys.dock);
  await studio.click('[data-hk="scene"] .hk-btn'); await studio.keyboard.press('Control+Alt+KeyK'); await sleep(250);
  check('duplicate hotkey refused', (await get()).hotkeys.scene === 'Control+Alt+N');
  await studio.keyboard.press('Backspace'); await sleep(500);
  check('hotkey cleared', (await get()).hotkeys.scene === '');
  await studio.click('#hkReset'); await sleep(500);
  s = await get(); check('hotkeys reset', s.hotkeys.dock === 'Alt+X' && s.hotkeys.scene === 'Control+Alt+N');

  }
  if (B) {
  await studio.evaluate(() => window.lumen.settings.update({ widgets: { clock: { on: true }, world: { on: true }, calendar: { on: true }, music: { on: true }, system: { on: true } } }));
  // ---- dock ----
  await studio.evaluate(() => window.lumen.settings.update({ taskbar: { showStats: true } })); await sleep(1200);
  const d = await dock.evaluate(() => ({ tiles: document.querySelectorAll('.di-inner.tile, .di-inner .glass-ic').length, items: document.querySelectorAll('.dock-item').length, stats: getComputedStyle(document.querySelector('.stats-pill')).display }));
  check('dock tiles + stats pill', d.items > 0 && d.tiles === d.items && d.stats === 'flex', JSON.stringify(d));
  await dock.screenshot({ path: path.join(shots, 'dock.png') });
  const kept = await dock.evaluate(async () => { const a = document.querySelector('.dock-item'); a._mark = 1; await window.lumen.settings.update({ taskbar: { glow: 0.5 } }); await new Promise((r) => setTimeout(r, 500)); return document.querySelector('.dock-item')._mark === 1; });
  check('dock buttons survive a settings change', kept);

  // ---- only pinned apps unless the switch is on ----
  const ids = () => dock.evaluate(() => Array.from(document.querySelectorAll('.dock-item')).map((n) => n.dataset.id));
  const pinned = (await get()).pinned, off = await ids();
  check('dock shows only pinned apps by default', off.length === pinned.length && off.every((i) => pinned.includes(i)), off.join());
  await tab('taskbar'); const sw = studio.locator('label.switch:has([data-switch="taskbar.showRunning"])');
  await sw.scrollIntoViewIfNeeded(); await sleep(300); await shot('taskbar-running-switch'); await sw.click(); await sleep(3500);
  const on = await ids(); check('switch adds open programs', on.length > off.length && on.some((i) => i.startsWith('run:')), off.length + ' -> ' + on.length);
  await sw.click(); await sleep(3500);
  check('switch removes them again', (await ids()).join() === off.join());

  // ---- desktop layer with gif / video (in a plain window, the real desktop is not touched) ----
  const webm = await studio.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d');
    const r = new MediaRecorder(c.captureStream(30), { mimeType: 'video/webm' }), parts = []; r.ondataavailable = (e) => parts.push(e.data); r.start();
    for (let i = 0; i < 45; i++) { x.fillStyle = `hsl(${i * 8} 80% 50%)`; x.fillRect(0, 0, 320, 180); await new Promise((q) => setTimeout(q, 33)); }
    await new Promise((q) => { r.onstop = q; r.stop(); });
    return Array.from(new Uint8Array(await new Blob(parts).arrayBuffer()));
  });
  const vf = path.join(userData, 'clip.webm'); fs.writeFileSync(vf, Buffer.from(webm));
  const gf = path.join(userData, 'dot.gif'); fs.writeFileSync(gf, Buffer.from('R0lGODlhAQABAIAAAP8AAP///yH5BAAAAAAALAAAAAABAAEAAAICRAEAOw==', 'base64'));
  await app.evaluate(({ BrowserWindow, app: a }) => {
    const p = a.getAppPath() + '/src/';
    const w = new BrowserWindow({ width: 1280, height: 720, show: true, webPreferences: { preload: p + 'preload/preload.js', backgroundThrottling: false, contextIsolation: true, sandbox: false } });
    return w.loadFile(p + 'renderer/wallpaper/wallpaper.html');
  });
  await sleep(1500);
  const wp = app.windows().find((p) => p.url().includes('wallpaper.html')); attach(wp, 'wallpaper');
  let w = await wp.evaluate(() => window.__wallpaper.state());
  check('live scene + widgets on the desktop layer', w.widgets.length === 5 && w.media.image === false, JSON.stringify(w));
  await wp.screenshot({ path: path.join(shots, 'desktop-layer.png') });
  const setImg = (f) => studio.evaluate(async (x) => { await window.lumen.settings.update({ wallpaper: { type: 'image', customImage: x } }); }, f);
  await setImg(vf); await wp.reload(); await sleep(1300);
  const v1 = await wp.evaluate(() => window.__wallpaper.state().media); await sleep(400); const v2 = await wp.evaluate(() => window.__wallpaper.state().media);
  check('video wallpaper is moving', v1.video && !v1.videoPaused && v1.videoTime !== v2.videoTime, JSON.stringify([v1, v2]));
  await setImg(gf); await wp.reload(); await sleep(700);
  const g = await wp.evaluate(() => window.__wallpaper.state().media); check('gif wallpaper shown', g.image && !g.video, JSON.stringify(g));
  await tab('wallpaper'); await shot('wallpaper-image');
  await studio.evaluate(() => window.lumen.settings.update({ wallpaper: { type: 'live' } }));

  // ---- English everywhere, then back ----
  await tab('settings');
  await studio.click('[data-seg="general.language"] button[data-val="en"]'); await sleep(900);
  await dock.evaluate(() => window.lumen.start.toggle()); await sleep(1300);
  await studio.evaluate(() => window.lumen.media.togglePanel()); await sleep(1300);
  const left = (p) => p.evaluate(() => {
    const out = new Set(), C = /[А-Яа-яЁё]/;
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (tw.nextNode()) { const n = tw.currentNode, e = n.parentElement; if (/SCRIPT|STYLE/.test(e.nodeName) || e.closest('.app-name, .st-name, .sa-name, .dock-item')) continue; if (C.test(n.nodeValue)) out.add(n.nodeValue.trim()); }
    for (const a of ['title', 'placeholder', 'aria-label']) document.querySelectorAll('[' + a + ']').forEach((e) => { if (C.test(e.getAttribute(a)) && !e.closest('.dock-item')) out.add(a + '=' + e.getAttribute(a)); });
    out.delete('Русский'); return Array.from(out);
  });
  const rest = {};
  for (const t of ['overview', 'themes', 'taskbar', 'wallpaper', 'weather', 'widgets', 'cursors', 'music', 'settings']) { await tab(t); const l = await left(studio); if (l.length) rest[t] = l; await shot('en-' + t); }
  check('studio in English has no Russian left', !Object.keys(rest).length, JSON.stringify(rest));
  for (const n of ['dock', 'start', 'nowplaying']) { const p = app.windows().find((q) => q.url().includes(n + '.html')); attach(p, n); const own = (await studio.evaluate(() => window.lumen.start.data())).apps.filter((x) => x.kind === 'shortcut').map((x) => x.name); /* names of installed programs are not translated */ const l = (await left(p)).filter((x) => !own.includes(x.replace(/^\w+=/, ''))); check(n + ' in English has no Russian left', !l.length, JSON.stringify(l)); await p.screenshot({ path: path.join(shots, 'en-' + n + '.png') }).catch(() => {}); }
  await tab('settings'); await studio.click('[data-seg="general.language"] button[data-val="ru"]'); await sleep(700);
  const nav = await studio.evaluate(() => Array.from(document.querySelectorAll('.nav-item span')).map((n) => n.textContent).join());
  check('switching back restores Russian', nav === 'Обзор,Темы,Таскбар,Обои,Погода,Виджеты,Курсоры,Музыка,Настройки', nav);
  await studio.click('[data-seg="general.uiScale"] button[data-val="1.25"]'); await sleep(700); await shot('scale-125');
  }
  if (B) {
    const dpr = (p) => p.evaluate(() => window.devicePixelRatio), start = app.windows().find((q) => q.url().includes('start.html'));
    const z = [await dpr(studio), await dpr(dock), await dpr(start)];
    check('UI scale changes the studio only', Math.abs(z[0] / z[1] - 1.25) < 0.01 && z[1] === z[2], z.join());
  }
} catch (e) { failed++; console.log(' CRASH ' + (e.stack || e).toString().slice(0, 900)); }
await app.close().catch(() => {});
console.log('\nerrors: ' + errors.length); errors.slice(0, 20).forEach((e) => console.log('  ' + e.slice(0, 400)));
console.log(`${failed} of ${total} checks failed`);
try { fs.rmSync(userData, { recursive: true, force: true }); } catch { /* locked */ }
process.exit(failed || errors.length ? 1 : 0);
