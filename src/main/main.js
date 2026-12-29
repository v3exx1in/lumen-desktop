'use strict';
const { app, BrowserWindow, ipcMain, dialog, Menu, Tray, nativeImage, shell, screen, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile, spawnSync } = require('child_process');
const { Store } = require('./store');
const { MediaBridge, EMPTY } = require('./media');
const { AppsService } = require('./apps');
const { CursorService } = require('./cursors');
const { Updater } = require('./updater');
const { Switcher } = require('./switcher');
const { helperAvailable, runHelper, spawnHelper, stopServer } = require('./helper');
const I18N = require('../renderer/shared/i18n.js');
const DEFAULT_FEED = require('../../package.json').lumenUpdateFeed || '';
const SCENE_IDS = ['liquid-aurora', 'ink-bloom', 'nebula', 'chrome-silk', 'synth-horizon', 'caustic-glass', 'silk-dunes', 'halo-vortex', 'liquid-glass'];

function lang() { return I18N.resolve(store ? store.get().general.language : 'auto', app.getLocale()); }
function t(s) { return I18N.translate(s, lang()); }
function tpl(items) {
  return Menu.buildFromTemplate(items.map((i) => (i.label ? Object.assign({}, i, { label: t(i.label) }) : i)));
}

const TEST = !!process.env.LUMEN_TEST;
const FAKE_MEDIA = process.env.LUMEN_FAKE_MEDIA === '1';
const REAL_DOCK_IN_TEST = process.env.LUMEN_TEST_REAL_DOCK === '1';
const OVERLAY_IN_TEST = process.env.LUMEN_TEST_OVERLAY === '1';
const ATTACH_IN_TEST = process.env.LUMEN_TEST_ATTACH === '1';
const ROOT = path.join(__dirname, '..', '..');
const RENDERER = path.join(__dirname, '..', 'renderer');
const PRELOAD = path.join(__dirname, '..', 'preload', 'preload.js');
const ASSETS = path.join(ROOT, 'assets');

let userDataDir;
if (process.env.LUMEN_USER_DATA) userDataDir = path.resolve(process.env.LUMEN_USER_DATA);
else if (TEST) userDataDir = path.join(os.tmpdir(), 'lumen-test-profile');
else userDataDir = app.getPath('userData');
if (userDataDir !== app.getPath('userData')) app.setPath('userData', userDataDir);
try { fs.mkdirSync(userDataDir, { recursive: true }); } catch {}

// "Auto" language: a Russian speaker often runs Windows in English, so look at every language in the Windows list, not just the first.
try { if (app.getPreferredSystemLanguages().some((l) => /^(ru|uk|be|kk)\b/i.test(l))) app.commandLine.appendSwitch('lang', 'ru'); } catch {}

const gotLock = TEST ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

let store = null;
let appsSvc = null;
let cursorSvc = null;
let media = null;
let mediaFakeActive = false;
let mediaStatus = { bridgeOk: false, error: '' };
let tray = null;
let studioWin = null;
let dockWin = null;
let startWin = null;
let mediaWin = null;
let wallpaperWin = null;
let weatherWin = null;
let quitting = false;
let cleanedUp = false;
let nativeWallpaperBackup = '';
let updater = null;
let switcher = null, switcherBusy = false;
let updateTimer = null;
let cursorSkinCss = '';
let cursorSkinLoaded = false;
const skinKeys = new Map();

const dockState = {
  items: [],
  barW: 540,
  barH: 74,
  helper: null,
  helperReady: false,
  helperMode: '',
  visible: true,
  hideTimer: null,
  cursorPollTimer: null,
  pollTimer: null,
  polling: false,
  pollingSoon: null,
  lastSig: '',
  lang: '',
  restarting: false,
  manual: '',
  fullscreen: false,
  animTimer: null
};
const DOCK_ANIM_MS = 360;
let hotkeyState = {}, hotkeysSuspended = false;
let statsTimer = null, lastCpu = null, lastStats = { cpu: 0, ram: 0, usedGb: 0, totalGb: 0, uptime: 0 };
let rotateTimer = null, rotateKey = '', pointerTimer = null, pointerSig = '', cursorVerifyTimer = null;

let wallpaperState = { attached: false, how: '', error: '', mode: 'off', width: 0, height: 0 };
let startShownAt = 0, mediaShownAt = 0;
let flowTimer = null, flowSig = '', fgCover = { covers: false, at: 0 };
let wallWatchTimer = null, wallWatchBusy = false;

function iconForWindow() {
  const candidates = app.isPackaged
    ? [path.join(process.resourcesPath, 'native', 'icon.png'), path.join(process.resourcesPath, 'native', 'tray.png')]
    : [path.join(ROOT, 'build', 'icon.png'), path.join(ROOT, 'build', 'icon.ico')];
  for (const c of candidates) { if (fs.existsSync(c)) return c; }
  return undefined;
}

function broadcast(channel, ...args) {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) { try { w.webContents.send(channel, ...args); } catch {} }
  }
}

// ---------- cursor skin (instant CSS cursors inside all Lumen windows) ----------
function skinFile() { return path.join(userDataDir, 'cursors', 'skin.json'); }
function loadSkin() {
  if (cursorSkinLoaded) return;
  cursorSkinLoaded = true;
  try {
    if (fs.existsSync(skinFile())) {
      const o = JSON.parse(fs.readFileSync(skinFile(), 'utf8'));
      if (o && typeof o.css === 'string' && o.css.length <= 300000) cursorSkinCss = o.css;
    }
  } catch { cursorSkinCss = ''; }
}
function applySkinTo(wc, css) {
  if (!wc || wc.isDestroyed() || !css) return;
  const prev = skinKeys.get(wc.id);
  const done = (key) => {
    if (wc.isDestroyed()) return;
    if (cursorSkinCss !== css) { try { wc.removeInsertedCSS(key); } catch {} return; }
    skinKeys.set(wc.id, key);
  };
  try {
    if (prev) { try { wc.removeInsertedCSS(prev); } catch {} skinKeys.delete(wc.id); }
    const p = wc.insertCSS(css, { cssOrigin: 'user' });
    if (p && p.then) p.then(done).catch(() => {});
  } catch {}
}
function clearSkinFrom(wc) {
  if (!wc || wc.isDestroyed()) return;
  const prev = skinKeys.get(wc.id);
  if (prev) { try { wc.removeInsertedCSS(prev); } catch {} skinKeys.delete(wc.id); }
}
function applySkinCss(css) {
  loadSkin();
  cursorSkinCss = typeof css === 'string' && css.length <= 300000 ? css : '';
  try {
    fs.mkdirSync(path.dirname(skinFile()), { recursive: true });
    if (cursorSkinCss) fs.writeFileSync(skinFile(), JSON.stringify({ css: cursorSkinCss, at: Date.now() }), 'utf8');
    else fs.rmSync(skinFile(), { force: true });
  } catch {}
  for (const w of BrowserWindow.getAllWindows()) {
    if (w.isDestroyed()) continue;
    if (cursorSkinCss) applySkinTo(w.webContents, cursorSkinCss);
    else clearSkinFrom(w.webContents);
  }
}

function demoTracks() {
  const art = (n) => path.join(ASSETS, 'demo', 'cover-' + n + '.png');
  return [
    { title: 'Midnight Glass', artist: 'Lumen Waves', album: 'Afterglow', dur: 214000, art: art(1), app: 'Lumen Демо' },
    { title: 'Neon Ocean', artist: 'Violet Static', album: 'Liquid Dreams', dur: 188000, art: art(2), app: 'Lumen Демо' },
    { title: 'Chrome Hearts', artist: 'Astra Bloom', album: 'Reflections', dur: 241000, art: art(3), app: 'Lumen Демо' }
  ];
}

// ---------- media ----------
function ensureMedia() {
  const wantFake = FAKE_MEDIA || store.get().media.demoMode;
  if (media && mediaFakeActive === wantFake) return;
  if (media) { media.removeAllListeners(); media.stop(); }
  mediaFakeActive = wantFake;
  media = new MediaBridge({ userData: userDataDir, fake: wantFake, fakeTracks: demoTracks() });
  media.on('state', (s) => broadcast('media:state', s));
  media.on('status', (st) => { mediaStatus = st; broadcast('media:status', st); });
  media.start();
  broadcast('media:state', media.getState());
}

// ---------- studio ----------
function createStudio() {
  studioWin = new BrowserWindow({
    width: 1440, height: 920, minWidth: 1120, minHeight: 700,
    frame: false, show: false, backgroundColor: '#06081a', title: 'Lumen',
    icon: iconForWindow(),
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, spellcheck: false }
  });
  studioWin.loadFile(path.join(RENDERER, 'studio', 'studio.html'));
  studioWin.once('ready-to-show', () => {
    const minimizedStart = process.argv.includes('--minimized') && !TEST;
    if (!minimizedStart) { applyStudioMode(); studioWin.show(); }
  });
  studioWin.on('maximize', () => { if (studioWin) studioWin.webContents.send('win:maximized', true); });
  studioWin.on('enter-full-screen', () => { if (studioWin) studioWin.webContents.send('win:maximized', true); });
  studioWin.on('leave-full-screen', () => { if (studioWin) studioWin.webContents.send('win:maximized', studioWin.isMaximized()); });
  studioWin.webContents.on('did-finish-load', applyUiScale);
  studioWin.on('unmaximize', () => { if (studioWin) studioWin.webContents.send('win:maximized', false); });
  const notifyVis = () => {
    if (!studioWin || studioWin.isDestroyed()) return;
    let vis = false;
    try { vis = studioWin.isVisible() && !studioWin.isMinimized(); } catch {}
    try { studioWin.webContents.send('win:visible', vis); } catch {}
    applyWallpaperFlow();
  };
  studioWin.on('show', notifyVis);
  studioWin.on('hide', notifyVis);
  studioWin.on('minimize', notifyVis);
  studioWin.on('restore', notifyVis);
  studioWin.on('focus', () => applyWallpaperFlow());
  studioWin.on('blur', () => applyWallpaperFlow());
  studioWin.on('close', (e) => { if (!quitting) { e.preventDefault(); studioWin.hide(); } });
  studioWin.on('closed', () => { studioWin = null; });
}

let studioModeApplied = false;
function applyStudioMode() {
  if (!studioWin || studioWin.isDestroyed() || TEST) return;
  studioModeApplied = true;
  const mode = store.get().general.studioMode;
  if (mode === 'fullscreen') { studioWin.setFullScreen(true); return; }
  if (studioWin.isFullScreen()) studioWin.setFullScreen(false);
  if (mode === 'maximized') studioWin.maximize();
  else if (studioWin.isMaximized()) studioWin.unmaximize();
}
function applyUiScale() {
  if (studioWin && !studioWin.isDestroyed()) studioWin.webContents.setZoomFactor(store.get().general.uiScale);
}

function showStudio(tab) {
  if (!studioWin || studioWin.isDestroyed()) createStudio();
  if (studioWin.isMinimized()) studioWin.restore();
  if (!studioWin.isVisible() && !studioModeApplied) applyStudioMode();
  studioWin.show();
  studioWin.focus();
  if (tab && studioWin.webContents && !studioWin.webContents.isLoading()) studioWin.webContents.send('nav:tab', tab);
}

// ---------- dock ----------
function taskbarMetrics() {
  const s = store.get().taskbar;
  const disp = screen.getPrimaryDisplay();
  const b = disp.bounds;
  const pos = s.position === 'top' ? 'top' : 'bottom';
  const full = s.mode === 'full';
  const autoHide = !!s.autoHide || !!s.hotkeyOnly || dockState.manual === 'hidden';
  const gap = full ? 0 : s.margin;
  const barH = Math.round(s.height);
  return { s, disp, b, pos, full, autoHide, gap, barH, thickness: (autoHide || !s.enabled || !s.reserve) ? 0 : barH + gap,
    // floating: the margin on the screen side, 10 px of air for zoomed icons on the other
    winH: full ? barH : barH + gap + 10 };
}
function dockRect() {
  const m = taskbarMetrics();
  const width = m.full ? m.b.width : Math.min(m.b.width, dockState.barW + 24);
  const free = m.b.width - width, k = m.full || m.s.align === 'left' ? 0 : m.s.align === 'right' ? 1 : 0.5;
  return { x: Math.round(m.b.x + free * k), y: m.pos === 'top' ? m.b.y : m.b.y + m.b.height - m.winH, width, height: m.winH };
}
// Electron counts in scaled units (text size 107% is enough to differ), Windows reserves space in real pixels.
function dockThicknessPx() { const m = taskbarMetrics(); return Math.round(m.thickness * (m.disp.scaleFactor || 1)); }

function createDock() {
  dockWin = new BrowserWindow({
    ...dockRect(),
    frame: false, transparent: true, backgroundColor: '#00000000', alwaysOnTop: true, skipTaskbar: true,
    resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, hasShadow: false,
    focusable: true, show: false, title: 'Lumen Dock', icon: iconForWindow(),
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, spellcheck: false }
  });
  try { dockWin.setAlwaysOnTop(true, 'screen-saver'); } catch {}
  dockWin.loadFile(path.join(RENDERER, 'dock', 'dock.html'));
  dockWin.once('ready-to-show', () => {
    if (!store.get().taskbar.enabled) return;
    layoutDock();
    if (dockAutoHides() && !TEST) { dockWin.webContents.send('dock:vis', false); dockWin.hide(); dockState.visible = false; }
    else { dockWin.showInactive(); dockState.visible = true; }
  });
  dockWin.on('closed', () => { dockWin = null; });
}

function layoutDock() {
  if (!dockWin || dockWin.isDestroyed()) return;
  try { dockWin.setBounds(dockRect()); } catch {}
}

function dockBounds() {
  const r = dockRect();
  return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.x + r.width, bottom: r.y + r.height };
}

function useRealDock() {
  return (!TEST || REAL_DOCK_IN_TEST) && helperAvailable();
}

function startDockHelper() {
  if (!useRealDock()) { dockState.helperMode = 'none'; return; }
  if (dockState.helper) { updateDockHelper(); return; }
  const args = ['dock-helper', String(dockThicknessPx()), taskbarMetrics().pos, '--parent', String(process.pid)];
  let child;
  try { child = spawnHelper(args); } catch (e) { console.error('[dock-helper] spawn failed', e.message); return; }
  dockState.helper = child;
  dockState.helperMode = 'starting';
  child.stdout.setEncoding('utf8');
  let buf = '';
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      console.log('[dock-helper]', line);
      if (line === 'READY') { dockState.helperReady = true; dockState.helperMode = 'ready'; layoutDock(); broadcast('sys:status', buildSysStatus()); }
    }
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d) => console.error('[dock-helper]', String(d).trim()));
  child.on('exit', () => {
    if (dockState.helper === child) {
      dockState.helper = null; dockState.helperReady = false; dockState.helperMode = '';
      broadcast('sys:status', buildSysStatus());
      // unexpected exit: bring the taskbar replacement back up if it is still wanted
      if (!quitting && !dockState.restarting && store.get().taskbar.enabled && useRealDock()) {
        setTimeout(() => {
          if (!quitting && !dockState.restarting && !dockState.helper && store.get().taskbar.enabled && useRealDock()) startDockHelper();
        }, 500);
      }
    }
  });
}

function restartDockHelper() {
  if (dockState.restarting) return;
  dockState.restarting = true;
  stopDockHelper().then(() => {
    dockState.restarting = false;
    if (!quitting && store.get().taskbar.enabled && useRealDock()) startDockHelper();
  });
}

function updateDockHelper() {
  const child = dockState.helper;
  if (!child || !child.stdin || child.stdin.destroyed) return;
  const m = taskbarMetrics();
  try { child.stdin.write('thickness ' + dockThicknessPx() + '\nedge ' + m.pos + '\n'); } catch {}
}

function stopDockHelper() {
  const child = dockState.helper;
  dockState.helper = null; dockState.helperReady = false; dockState.helperMode = '';
  if (!child) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    child.once('exit', finish);
    try { child.stdin.write('quit\n'); } catch { try { child.kill(); } catch {} }
    setTimeout(() => { try { child.kill(); } catch {} finish(); }, 1600);
  });
}

function clearDockHideTimer() {
  if (dockState.hideTimer) { clearTimeout(dockState.hideTimer); dockState.hideTimer = null; }
}

function dockAutoHides() { const s = store.get().taskbar; return s.autoHide || s.hotkeyOnly; }

// Keyboard toggle: works in every mode. A dock opened from the keyboard stays until the pointer visits it or the key is pressed again.
function toggleDock() {
  const s = store.get().taskbar;
  if (!s.enabled) { store.update({ taskbar: { enabled: true } }); return true; }
  if (dockState.visible) { dockState.manual = 'hidden'; hideStart(); hideDockTemporarily(); }
  else { dockState.manual = dockAutoHides() ? 'shown' : ''; showDockTemporarily(); }
  updateDockHelper();
  return dockState.visible;
}

function showDockTemporarily() {
  if (!dockWin || dockWin.isDestroyed()) return;
  clearDockHideTimer();
  clearTimeout(dockState.animTimer);
  dockState.visible = true;
  layoutDock();
  dockWin.showInactive();
  dockWin.webContents.send('dock:vis', true);
}

function hideDockTemporarily() {
  if (!dockWin || dockWin.isDestroyed()) return;
  dockState.visible = false;
  clearDockHideTimer();
  clearTimeout(dockState.animTimer);
  dockWin.webContents.send('dock:vis', false);
  dockState.animTimer = setTimeout(() => { if (!dockState.visible && dockWin && !dockWin.isDestroyed()) dockWin.hide(); }, DOCK_ANIM_MS);
}

function startAutoHidePoll() {
  if (TEST && !REAL_DOCK_IN_TEST) { dockState.visible = true; layoutDock(); return; }
  if (dockState.cursorPollTimer) return;
  dockState.cursorPollTimer = setInterval(() => {
    const s = store.get().taskbar;
    if (!dockWin || dockWin.isDestroyed() || !s.enabled || !s.autoHide || s.hotkeyOnly || dockState.fullscreen) return;
    const p = screen.getCursorScreenPoint();
    const b = screen.getPrimaryDisplay().bounds;
    const pos = s.position === 'top' ? 'top' : 'bottom';
    if (!dockState.visible) {
      const atEdge = pos === 'top' ? p.y <= b.y + 2 : p.y >= b.y + b.height - 3;
      if (atEdge && p.x >= b.x && p.x <= b.x + b.width) showDockTemporarily();
      return;
    }
    const r = dockWin.getBounds();
    const over = p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
    if (over) { clearDockHideTimer(); dockState.manual = ''; return; }
    if (dockState.manual === 'shown') return;
    if (startWin && !startWin.isDestroyed() && startWin.isVisible()) { clearDockHideTimer(); return; }
    if (!dockState.hideTimer) dockState.hideTimer = setTimeout(() => { dockState.hideTimer = null; hideDockTemporarily(); }, s.hideDelay);
  }, 50);
}

function stopAutoHidePoll() {
  if (dockState.cursorPollTimer) { clearInterval(dockState.cursorPollTimer); dockState.cursorPollTimer = null; }
  clearDockHideTimer();
}

function applyTaskbarSettings(prev) {
  const s = store.get().taskbar;
  if (!dockWin || dockWin.isDestroyed()) return;
  dockState.manual = '';
  clearTimeout(dockState.animTimer);
  if (!s.enabled) {
    stopAutoHidePoll();
    dockWin.hide();
    if (dockState.helper) stopDockHelper();
    return;
  }
  if (useRealDock()) { if (!dockState.helper) startDockHelper(); else updateDockHelper(); }
  if (s.hotkeyOnly && !TEST) {
    stopAutoHidePoll();
    if (prev && prev.taskbar.hotkeyOnly && prev.taskbar.enabled) { if (dockState.visible) layoutDock(); }
    else hideDockTemporarily();
  } else if (s.autoHide) {
    if (TEST && !REAL_DOCK_IN_TEST) { dockState.visible = true; layoutDock(); }
    else {
      startAutoHidePoll();
      if (!dockState.visible) dockWin.hide();
      else { layoutDock(); dockWin.showInactive(); }
    }
  } else {
    stopAutoHidePoll();
    if (!dockState.fullscreen) showDockTemporarily();
  }
}

// ---------- full screen games and videos: nothing of Lumen stays above them ----------
function setFullscreenApp(v) {
  if (dockState.fullscreen === v) return;
  dockState.fullscreen = v;
  syncWeather();
  const s = store.get().taskbar;
  if (!dockWin || dockWin.isDestroyed() || !s.enabled) return;
  if (v) { if (dockState.visible && s.hideFullscreen) { dockState.manual = ''; hideDockTemporarily(); } }
  else if (!dockAutoHides() && !dockState.visible && dockState.manual !== 'hidden') showDockTemporarily();
}

// ---------- weather over the whole screen ----------
function weatherOnTop() {
  const w = store.get().weather;
  return w.on && w.layer === 'top' && (!dockState.fullscreen || w.inFullscreen) && (!TEST || OVERLAY_IN_TEST);
}
function syncWeather() {
  const w = store.get().weather;
  if (!w.on || w.layer !== 'top' || (TEST && !OVERLAY_IN_TEST)) {
    if (weatherWin && !weatherWin.isDestroyed()) weatherWin.destroy(); // switched off costs nothing at all
    weatherWin = null; syncPointerFeed(); return;
  }
  if (!weatherWin || weatherWin.isDestroyed()) {
    const win = weatherWin = new BrowserWindow({
      ...screen.getPrimaryDisplay().bounds, frame: false, transparent: true, backgroundColor: '#00000000', show: false, focusable: false, skipTaskbar: true,
      resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false, hasShadow: false, enableLargerThanScreen: true, title: 'Lumen Weather',
      webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false }
    });
    win.setIgnoreMouseEvents(true); // clicks go straight through to the program below
    win.setAlwaysOnTop(true, 'screen-saver');
    win.loadFile(path.join(RENDERER, 'weather', 'weather.html'));
    win.webContents.once('did-finish-load', () => { win.ready = true; if (weatherWin === win) syncWeather(); });
    win.on('closed', () => { if (weatherWin === win) weatherWin = null; });
    return;
  }
  if (!weatherWin.ready) return;
  weatherWin.setContentProtection(w.hideCapture);
  const show = weatherOnTop();
  if (show && !weatherWin.isVisible()) { weatherWin.setBounds(screen.getPrimaryDisplay().bounds); weatherWin.showInactive(); if (dockWin && !dockWin.isDestroyed() && dockWin.isVisible()) dockWin.moveTop(); }
  else if (!show && weatherWin.isVisible()) weatherWin.hide();
  weatherWin.webContents.send('weather:run', show && !switcherBusy);
  syncPointerFeed();
}

function parseWindows(lines) {
  const out = [];
  for (const line of lines) {
    if (line === 'END' || line.indexOf('|') < 0) continue;
    const parts = line.split('|');
    if (parts.length < 6) continue;
    const hwnd = parts[0], pid = parts[1], exe = parts[2], min = parts[3], active = parts[4];
    const title = parts.slice(5).join('|').trim();
    if (!title) continue;
    const base = path.basename(exe || '');
    if (!base) continue;
    if (/^(program manager|программа manager|program manager.*)$/i.test(title)) continue;
    out.push({ hwnd, pid: Number(pid) || 0, exe, exeName: base.toLowerCase(), minimized: min === '1', active: active === '1', title });
  }
  return out;
}

function groupWindows(wins) {
  const map = new Map();
  for (const w of wins) {
    const key = w.exeName || ('pid:' + w.pid);
    let g = map.get(key);
    if (!g) { g = { key, exe: w.exe, exeName: w.exeName, windows: [] }; map.set(key, g); }
    g.windows.push(w);
    if (!g.exe && w.exe) g.exe = w.exe;
  }
  return Array.from(map.values());
}

function pushDockLang(code) {
  if (!/^[A-Z]{2,3}$/.test(code || '') || code === dockState.lang) return;
  dockState.lang = code;
  if (dockWin && !dockWin.isDestroyed()) dockWin.webContents.send('dock:lang', code);
}

async function refreshDockLang() {
  if (!helperAvailable()) return dockState.lang;
  try {
    const r = await runHelper(['kblayout'], { timeout: 2500 });
    pushDockLang((r.lines[0] || '').trim());
  } catch { /* keep last */ }
  return dockState.lang;
}

async function pollDock() {
  if (dockState.polling || !appsSvc) return;
  dockState.polling = true;
  try {
    // First run: show the pinned apps at once, the window list may take a moment on a busy computer.
    if (!dockState.items.length) {
      dockState.items = await appsSvc.mergeDock([]);
      if (dockWin && !dockWin.isDestroyed()) dockWin.webContents.send('dock:data', { items: dockState.items });
    }
    if (helperAvailable()) {
      try {
        const kb = await runHelper(['kblayout'], { timeout: 2500 });
        pushDockLang((kb.lines[0] || '').trim());
      } catch { /* ignore */ }
      const res = await runHelper(['list-windows', String(process.pid)], { timeout: 4000 });
      if (res.lines.includes('END') || res.ok) {
        const groups = groupWindows(parseWindows(res.lines));
        const items = await appsSvc.mergeDock(groups);
        dockState.items = items;
        const sig = JSON.stringify(items.map((i) => [i.id, !!i.iconUrl, i.pinned, i.running, i.windows.map((w) => w.hwnd + w.title + (w.active ? '!' : '') + (w.minimized ? 'm' : ''))]));
        if (sig !== dockState.lastSig) {
          dockState.lastSig = sig;
          if (dockWin && !dockWin.isDestroyed()) dockWin.webContents.send('dock:data', { items });
        }
      }
    }
  } catch (e) {
    console.warn('[dock] poll failed:', e.message);
  } finally {
    dockState.polling = false;
  }
}

function scheduleDockPoll() {
  if (dockState.pollTimer) return;
  dockState.pollTimer = setTimeout(async () => {
    dockState.pollTimer = null;
    await pollDock();
    if (!quitting && store && store.get().taskbar.enabled) scheduleDockPoll();
  }, 1000);
}

function pollDockSoon() {
  if (dockState.pollTimer) { clearTimeout(dockState.pollTimer); dockState.pollTimer = null; }
  pollDock().then(() => { if (!quitting && store && store.get().taskbar.enabled) scheduleDockPoll(); });
}

function pinApp(id) {
  const pins = store.get().pinned.slice();
  if (!pins.includes(id)) { pins.push(id); store.update({ pinned: pins }); pollDockSoon(); }
}
function unpinApp(id) {
  const pins = store.get().pinned.filter((x) => x !== id);
  store.update({ pinned: pins });
  pollDockSoon();
}

function dockItemMenu(id) {
  const item = dockState.items.find((i) => i.id === id);
  if (!item || !dockWin) return;
  const tpl = [];
  const isShortcutBuiltin = !item.id.startsWith('run:');
  if (item.running) {
    tpl.push({ label: 'Показать окно', enabled: item.windows.length > 0, click: () => item.windows.forEach((w) => runHelper(['activate', w.hwnd])) });
    tpl.push({ label: item.windows.length > 1 ? 'Закрыть все окна (' + item.windows.length + ')' : 'Закрыть окно', enabled: item.windows.length > 0, click: () => item.windows.forEach((w) => runHelper(['close', w.hwnd])) });
    if (item.windows.length > 1) {
      tpl.push({ type: 'separator' });
      for (const w of item.windows.slice(0, 8)) {
        tpl.push({ label: (w.active ? '● ' : '') + (w.minimized ? '▫ ' : '') + w.title.slice(0, 48), click: () => runHelper(['activate', w.hwnd]) });
      }
    }
  }
  if (isShortcutBuiltin) {
    if (tpl.length) tpl.push({ type: 'separator' });
    const pinned = store.get().pinned.includes(item.id);
    tpl.push(pinned ? { label: 'Открепить от дока', click: () => unpinApp(item.id) } : { label: 'Закрепить в доке', click: () => pinApp(item.id) });
    if (item.id.startsWith('app:')) {
      const a = appsSvc.appById(item.id);
      if (a && a.lnk) tpl.push({ label: 'Показать ярлык', click: () => shell.showItemInFolder(a.lnk) });
    }
  }
  if (!tpl.length) return;
  buildMenu(tpl).popup({ window: dockWin });
}
function buildMenu(items) { return tpl(items); }

// ---------- start menu ----------
function ensureStartWin() {
  if (startWin && !startWin.isDestroyed()) return startWin;
  startWin = new BrowserWindow({
    width: 664, height: 616, frame: false, transparent: true, backgroundColor: '#00000000', show: false,
    alwaysOnTop: true, skipTaskbar: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, hasShadow: false, title: 'Lumen Start', icon: iconForWindow(),
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, spellcheck: false }
  });
  try { startWin.setAlwaysOnTop(true, 'screen-saver'); } catch {}
  startWin.loadFile(path.join(RENDERER, 'start', 'start.html'));
  startWin.on('blur', () => {
    if (TEST || !startWin || startWin.isDestroyed() || !startWin.isVisible()) return;
    const w = startWin;
    const shownAt = startShownAt;
    // blur fired right after show() is a focus race, not a real click-outside: re-check before hiding
    const wait = Date.now() - shownAt < 280 ? 300 : 0;
    setTimeout(() => {
      if (!w.isDestroyed() && w.isVisible() && !w.isFocused() && Date.now() - shownAt > 260) hideStart();
    }, wait);
  });
  startWin.on('close', (e) => { if (!quitting) { e.preventDefault(); startWin.hide(); } });
  startWin.on('closed', () => { startWin = null; });
  return startWin;
}

async function showStart() {
  const win = ensureStartWin();
  const b = screen.getPrimaryDisplay().bounds;
  const db = dockBounds();
  const m = taskbarMetrics();
  const sm = store.get().start, center = sm.place === 'center';
  const [w, h0] = { compact: [560, 500], normal: [664, 616], large: [860, 780] }[sm.size];
  const h = Math.min(h0, b.height - m.winH - 20);
  const x = center ? b.x + (b.width - w) / 2 : Math.max(b.x + 10, Math.min(b.x + b.width - w - 10, Math.round(db.x + (db.width - w) / 2)));
  const y = center ? b.y + (b.height - h) / 2 : m.pos === 'top' ? Math.min(b.y + b.height - h - 10, db.bottom + (m.full ? 14 : 4)) : Math.max(b.y + 10, db.y - h - 12);
  win.setBounds({ x: Math.round(x), y: Math.round(y), width: w, height: h });
  try { win.setOpacity(1); } catch {}
  if (win.webContents.isLoading()) await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  const data = await appsSvc.startData();
  appsSvc.refreshIfOld(60000);
  startShownAt = Date.now();
  cancelClosing(win);
  win.show();
  win.focus();
  win.moveTop();
  win.webContents.send('start:data', data);
  win.webContents.send('start:vis', true);
  if (dockWin && !dockWin.isDestroyed()) dockWin.webContents.send('start:vis', true);
}

const CLOSE_ANIM_MS = 170;
// Play the closing animation first, then hide; showing again in the meantime cancels it.
function hideAnimated(win, channel) {
  if (!win || win.isDestroyed() || !win.isVisible() || win._closing) return;
  win.webContents.send(channel, false);
  win._closing = setTimeout(() => { win._closing = null; if (!win.isDestroyed()) win.hide(); }, CLOSE_ANIM_MS);
}
function cancelClosing(win) { if (win._closing) { clearTimeout(win._closing); win._closing = null; } }

function hideStart() {
  hideAnimated(startWin, 'start:vis');
  if (dockWin && !dockWin.isDestroyed()) dockWin.webContents.send('start:vis', false);
}

function toggleStart() {
  if (startWin && !startWin.isDestroyed() && startWin.isVisible() && !startWin._closing) { hideStart(); return false; }
  showStart();
  return true;
}

// ---------- now playing panel ----------
function ensureMediaWin() {
  if (mediaWin && !mediaWin.isDestroyed()) return mediaWin;
  mediaWin = new BrowserWindow({
    width: 476, height: 612, frame: false, transparent: true, backgroundColor: '#00000000', show: false,
    alwaysOnTop: true, skipTaskbar: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, hasShadow: false, title: 'Lumen Now Playing', icon: iconForWindow(),
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, spellcheck: false }
  });
  try { mediaWin.setAlwaysOnTop(true, 'screen-saver'); } catch {}
  mediaWin.loadFile(path.join(RENDERER, 'nowplaying', 'nowplaying.html'));
  mediaWin.on('blur', () => {
    if (TEST || !mediaWin || mediaWin.isDestroyed() || !mediaWin.isVisible()) return;
    const w = mediaWin;
    const shownAt = mediaShownAt;
    const wait = Date.now() - shownAt < 280 ? 300 : 0;
    setTimeout(() => {
      if (!w.isDestroyed() && w.isVisible() && !w.isFocused() && Date.now() - shownAt > 260) hideMediaPanel();
    }, wait);
  });
  mediaWin.on('close', (e) => { if (!quitting) { e.preventDefault(); mediaWin.hide(); } });
  mediaWin.on('closed', () => { mediaWin = null; });
  return mediaWin;
}

async function showMediaPanel() {
  const win = ensureMediaWin();
  const b = screen.getPrimaryDisplay().bounds;
  const db = dockBounds();
  const m = taskbarMetrics();
  const w = 476, h = Math.min(612, b.height - m.barH - 40);
  const x = Math.max(b.x + 10, Math.min(b.x + b.width - w - 10, Math.round(db.right - w + 8)));
  const y = m.pos === 'top' ? Math.min(b.y + b.height - h - 10, db.bottom + (m.full ? 14 : 4)) : Math.max(b.y + 10, db.y - h - 12);
  win.setBounds({ x: Math.round(x), y: Math.round(y), width: w, height: h });
  if (win.webContents.isLoading()) await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  mediaShownAt = Date.now();
  cancelClosing(win);
  win.webContents.send('panel:vis', true);
  win.show();
  win.focus();
  win.moveTop();
  if (media) win.webContents.send('media:state', media.getState());
}

function hideMediaPanel() {
  hideAnimated(mediaWin, 'panel:vis');
}

function toggleMediaPanel() {
  const win = ensureMediaWin();
  if (win.isVisible() && !win._closing) { hideMediaPanel(); return; }
  showMediaPanel();
}

// ---------- desktop live wallpaper ----------
function ensureWallpaperWin() {
  if (wallpaperWin && !wallpaperWin.isDestroyed()) return wallpaperWin;
  const b = screen.getPrimaryDisplay().bounds;
  wallpaperWin = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: false, show: false, skipTaskbar: true, focusable: false, resizable: false, movable: false,
    minimizable: false, maximizable: false, fullscreenable: false, hasShadow: false, enableLargerThanScreen: true,
    backgroundColor: '#05060f', title: 'Lumen Wallpaper',
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false }
  });
  wallpaperWin.setIgnoreMouseEvents(true);
  wallpaperWin.loadFile(path.join(RENDERER, 'wallpaper', 'wallpaper.html'));
  wallpaperWin.on('closed', () => { wallpaperWin = null; wallpaperState.attached = false; stopWallWatch(); });
  return wallpaperWin;
}

// ---------- wallpaper flow control (pause when covered / low fps in studio / power save) ----------
function wallpaperFlowTarget() {
  const st = store ? store.get() : null;
  if (!st) return { paused: false, fps: 30, reason: '' };
  const w = st.wallpaper || {};
  const fx = st.effects || {};
  let fps = w.fps === 'max' ? 0 : (Number(w.fps) || 30);
  if (fx.powerSave) fps = 12;
  let paused = switcherBusy, reason = switcherBusy ? 'switcher' : '';
  if (w.smartPause !== false) {
    if (fgCover.covers && Date.now() - fgCover.at < 4500) { paused = true; reason = 'window'; }
    else if (!fx.powerSave && studioWin && !studioWin.isDestroyed() && studioWin.isVisible() && !studioWin.isMinimized() && studioWin.isFocused()) { fps = Math.min(fps || 30, 30); reason = 'studio'; }
  }
  return { paused, fps, reason };
}
function applyWallpaperFlow(force) {
  if (!wallpaperWin || wallpaperWin.isDestroyed() || !wallpaperState.attached) return;
  const t = wallpaperFlowTarget();
  const sig = (t.paused ? 'p' : 'r') + t.fps + ':' + t.reason;
  if (!force && sig === flowSig) return;
  flowSig = sig;
  try { wallpaperWin.webContents.send('wallpaper:flow', t); } catch {}
  wallpaperState = Object.assign({}, wallpaperState, { flow: t });
  broadcast('wallpaper:status', wallpaperState);
}
async function pollWallpaperFlow() {
  if (!store || quitting || !helperAvailable()) return;
  const st = store.get();
  const forWall = wallpaperState.attached && st.wallpaper.smartPause, forDock = st.taskbar.enabled && st.taskbar.hideFullscreen, forWeather = st.weather.on;
  if (!forWall && !forDock && !forWeather) { setFullscreenApp(false); applyWallpaperFlow(); return; }
  try {
    const res = await runHelper(['fg-cover', String(process.pid)], { timeout: 2500 });
    const line = res.lines.find((l) => l.startsWith('COVER')) || '';
    fgCover = { covers: line.startsWith('COVER 1'), at: Date.now() };
    if (line) setFullscreenApp(line.endsWith(' FULL'));
  } catch {}
  applyWallpaperFlow();
}
function startWallpaperFlow() {
  if (flowTimer) return;
  flowSig = '';
  pollWallpaperFlow();
  flowTimer = setInterval(pollWallpaperFlow, 900);
  if (flowTimer.unref) flowTimer.unref();
}
function stopWallpaperFlow() {
  if (flowTimer) { clearInterval(flowTimer); flowTimer = null; }
  flowSig = '';
}
async function wallWatchdogTick() {
  if (wallWatchBusy || !wallpaperState.attached || !wallpaperWin || wallpaperWin.isDestroyed()) return;
  wallWatchBusy = true;
  try {
    const res = await runHelper(['attach-check', hwndOf(wallpaperWin)], { timeout: 3000 });
    if (!res.lines.some((l) => l.startsWith('ATTACHED'))) {
      wallpaperState = Object.assign({}, wallpaperState, { attached: false });
      await applyDesktopWallpaper(true);
    }
  } catch {} finally { wallWatchBusy = false; }
}
function startWallWatch() {
  if (wallWatchTimer) return;
  wallWatchTimer = setInterval(() => { wallWatchdogTick().catch(() => {}); }, 6000);
  if (wallWatchTimer.unref) wallWatchTimer.unref();
}
function stopWallWatch() {
  if (wallWatchTimer) { clearInterval(wallWatchTimer); wallWatchTimer = null; }
}

function hwndOf(win) {
  try {
    const buf = win.getNativeWindowHandle();
    if (buf.length >= 8) return buf.readBigUInt64LE(0).toString();
    return BigInt(buf.readUInt32LE(0)).toString();
  } catch { return '0'; }
}

function wallpaperPixelSize() {
  const disp = screen.getPrimaryDisplay();
  const b = disp.bounds;
  const sf = disp.scaleFactor || 1;
  return { w: Math.max(1, Math.round(b.width * sf)), h: Math.max(1, Math.round(b.height * sf)), dipW: b.width, dipH: b.height, scaleFactor: sf };
}

async function attachWallpaper() {
  if (!wallpaperWin || wallpaperWin.isDestroyed()) return;
  const b = screen.getPrimaryDisplay().bounds;
  try { wallpaperWin.setBounds({ x: b.x, y: b.y, width: b.width, height: b.height }); } catch {}
  const px = wallpaperPixelSize();
  // HWND is a physical-pixel child of WorkerW: pass the real monitor pixels, not DIP
  const res = await runHelper(['attach-wallpaper', hwndOf(wallpaperWin), String(px.w), String(px.h)], { timeout: 7000 });
  const okLine = res.lines.find((l) => l.startsWith('OK'));
  if (okLine) {
    wallpaperState = { attached: true, how: okLine.split(' ').slice(2).join(' '), error: '', mode: 'desktop', width: px.w, height: px.h, dipWidth: px.dipW, dipHeight: px.dipH, scaleFactor: px.scaleFactor };
    startWallWatch();
    flowSig = '';
    applyWallpaperFlow(true);
  } else {
    wallpaperState = { attached: false, how: '', error: res.stdout || res.stderr || 'Не удалось встроить обои в рабочий стол', mode: 'window', width: px.w, height: px.h };
    stopWallWatch();
  }
  syncPointerFeed();
  broadcast('wallpaper:status', wallpaperState);
  broadcast('sys:status', buildSysStatus());
}

function wallpaperWanted(st) {
  const w = st.wallpaper;
  return w.desktopLive && (w.type === 'live' || (w.type === 'image' && !!w.customImage));
}

// The wallpaper window sits under the desktop icons and gets no mouse events, so pointer moves are fed to it from here.
function syncPointerFeed() {
  const st = store.get(), w = st.wallpaper, we = st.weather;
  const wall = () => wallpaperState.attached && wallpaperWin && !wallpaperWin.isDestroyed() && !(wallpaperState.flow && wallpaperState.flow.paused);
  const top = () => weatherWin && !weatherWin.isDestroyed() && weatherWin.isVisible();
  const on = (wallpaperState.attached && !st.effects.powerSave && ((w.reactToMouse && w.type === 'live') || (we.on && we.mouse && we.layer === 'desktop'))) || (we.on && we.mouse && top());
  if (!on) { clearInterval(pointerTimer); pointerTimer = null; return; }
  if (pointerTimer) return;
  pointerTimer = setInterval(() => {
    const toWall = wall(), toTop = top();
    if (!toWall && !toTop) return;
    const p = screen.getCursorScreenPoint(), b = screen.getPrimaryDisplay().bounds;
    const sig = p.x + ',' + p.y;
    if (sig === pointerSig) return;
    pointerSig = sig;
    const x = (p.x - b.x) / b.width, y = (p.y - b.y) / b.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    if (toWall) wallpaperWin.webContents.send('wallpaper:pointer', x, y);
    if (toTop) weatherWin.webContents.send('wallpaper:pointer', x, y);
  }, 33);
}

function nextScene() {
  const i = SCENE_IDS.indexOf(store.get().wallpaper.scene);
  store.update({ wallpaper: { type: 'live', scene: SCENE_IDS[(i + 1) % SCENE_IDS.length], palette: Math.floor(Math.random() * 4) } });
}
function syncRotation() {
  const w = store.get().wallpaper;
  const key = w.type === 'live' ? w.rotate : '0';
  if (key === rotateKey) return;
  rotateKey = key;
  clearInterval(rotateTimer); rotateTimer = null;
  if (key !== '0') rotateTimer = setInterval(nextScene, Number(key) * 60000);
}

// ---------- system stats (dock + desktop widget) ----------
function readStats() {
  let idle = 0, total = 0;
  for (const c of os.cpus()) { idle += c.times.idle; for (const k of Object.keys(c.times)) total += c.times[k]; }
  if (lastCpu && total > lastCpu.total) lastStats.cpu = Math.round((1 - (idle - lastCpu.idle) / (total - lastCpu.total)) * 100);
  lastCpu = { idle, total };
  const tot = os.totalmem(), used = tot - os.freemem();
  Object.assign(lastStats, { ram: Math.round(used / tot * 100), usedGb: used / 1073741824, totalGb: tot / 1073741824, uptime: os.uptime() });
  return lastStats;
}
function syncStats() {
  const st = store.get();
  const on = (st.taskbar.enabled && st.taskbar.showStats) || st.widgets.system.on;
  if (on && !statsTimer) { readStats(); statsTimer = setInterval(() => broadcast('sys:stats', readStats()), 2000); }
  else if (!on && statsTimer) { clearInterval(statsTimer); statsTimer = null; }
}

// ---------- Alt+Tab ----------
function syncSwitcher() {
  const on = store.get().effects.altTab && helperAvailable();
  if (!switcher) {
    if (!on) return;
    switcher = new Switcher({
      preload: PRELOAD, page: path.join(RENDERER, 'switcher', 'switcher.html'), test: TEST && process.env.LUMEN_TEST_SWITCHER !== 'live',
      icon: (exe) => (exe ? appsSvc.getIconFile(exe) : Promise.resolve('')), still: () => store.get().effects.motion === 'off',
      // Lumen's own live scenes wait while the carousel moves: they share one GPU process
      busy: (v, rendererPid) => {
        switcherBusy = v;
        if (studioWin && !studioWin.isDestroyed()) studioWin.webContents.send('win:visible', !v && studioWin.isVisible() && !studioWin.isMinimized());
        if (studioWin && !studioWin.isDestroyed()) for (const f of studioWin.webContents.mainFrame.framesInSubtree) f.executeJavaScript('document.documentElement.classList.toggle("frozen",' + v + ')').catch(() => {});
        applyWallpaperFlow(); syncWeather();
        // on a busy computer the carousel must still get its share: a bit more priority, only while it is open
        try {
          const p = v ? os.constants.priority.PRIORITY_ABOVE_NORMAL : os.constants.priority.PRIORITY_NORMAL;
          const pids = [process.pid].concat(app.getAppMetrics().filter((m) => m.type === 'GPU').map((m) => m.pid), rendererPid ? [rendererPid] : []);
          for (const id of pids) os.setPriority(id, p);
        } catch {}
      },
      ownWindows: () => (studioWin && !studioWin.isDestroyed() ? [studioWin.getNativeWindowHandle().readUInt32LE(0)] : [])
    });
  }
  if (on !== switcher.wanted) switcher.setEnabled(on);
}

// ---------- global hotkeys ----------
const HOTKEY_ACTIONS = {
  dock: () => toggleDock(), start: () => toggleStart(), studio: () => showStudio(), player: () => toggleMediaPanel(),
  wallpaper: () => store.update({ wallpaper: { desktopLive: !store.get().wallpaper.desktopLive } }), scene: () => nextScene(),
  weather: () => store.update({ weather: { on: !store.get().weather.on } })
};
function registerHotkeys() {
  hotkeyState = {};
  if (!TEST || REAL_DOCK_IN_TEST) globalShortcut.unregisterAll();
  const hk = store.get().hotkeys;
  for (const id of Object.keys(HOTKEY_ACTIONS)) {
    if (!hk[id]) { hotkeyState[id] = 'off'; continue; }
    if (TEST && !REAL_DOCK_IN_TEST) { hotkeyState[id] = 'ok'; continue; }
    if (hotkeysSuspended) { hotkeyState[id] = 'paused'; continue; }
    let ok = false;
    try { ok = globalShortcut.register(hk[id], HOTKEY_ACTIONS[id]); } catch {}
    hotkeyState[id] = ok ? 'ok' : 'busy';
  }
  broadcast('hotkeys:state', hotkeyState);
}

async function applyDesktopWallpaper(forceReattach) {
  const s = store.get().wallpaper;
  const want = wallpaperWanted(store.get());
  if (TEST && !ATTACH_IN_TEST) {
    wallpaperState = { attached: false, how: '', error: '', mode: TEST ? 'test' : 'off', width: 0, height: 0 };
    return;
  }
  if (!want) {
    stopWallWatch();
    if (wallpaperWin && !wallpaperWin.isDestroyed()) wallpaperWin.hide();
    wallpaperState = { attached: false, how: '', error: '', mode: 'off', width: 0, height: 0 };
    syncPointerFeed();
    broadcast('wallpaper:status', wallpaperState);
    return;
  }
  const win = ensureWallpaperWin();
  const wasAttached = wallpaperState.attached;
  if (win.webContents.isLoading()) await new Promise((resolve) => win.webContents.once('did-finish-load', resolve));
  win.webContents.send('wallpaper:config', s);
  // attach to the desktop layer first so the fullscreen window never flashes over other windows
  if (!wasAttached || forceReattach) await attachWallpaper();
  try { if (wallpaperState.attached) { win.showInactive(); if (wallpaperWin && !wallpaperWin.isDestroyed()) wallpaperWin.webContents.send('wallpaper:config', s); } else win.hide(); } catch {}
}

// ---------- native wallpaper backup ----------
function readNativeWallpaper() {
  return new Promise((resolve) => {
    execFile('reg', ['query', 'HKCU\\Control Panel\\Desktop', '/v', 'WallPaper'], { windowsHide: true, timeout: 3000 }, (err, stdout) => {
      if (err || !stdout) return resolve('');
      const m = String(stdout).match(/WallPaper\s+REG_\w+\s+(.+)/);
      resolve(m ? m[1].trim() : '');
    });
  });
}

async function loadWallpaperBackup() {
  const f = path.join(userDataDir, 'wallpaper-backup.json');
  try { if (fs.existsSync(f)) { const o = JSON.parse(fs.readFileSync(f, 'utf8')); nativeWallpaperBackup = o.original || ''; return; } } catch {}
  nativeWallpaperBackup = (await readNativeWallpaper()) || '';
  try { fs.writeFileSync(f, JSON.stringify({ original: nativeWallpaperBackup }), 'utf8'); } catch {}
}

// ---------- store side effects ----------
function onSettingsChanged(next, prev) {
  const demoChanged = prev.media.demoMode !== next.media.demoMode;
  const autoChanged = prev.general.autostart !== next.general.autostart || prev.general.launchMinimized !== next.general.launchMinimized;
  broadcast('settings:changed', next, prev);
  if (demoChanged) ensureMedia();
  if (autoChanged && !TEST) {
    try { app.setLoginItemSettings({ openAtLogin: !!next.general.autostart, path: process.execPath, args: next.general.launchMinimized ? ['--minimized'] : [] }); } catch {}
  }
  if (JSON.stringify(prev.hotkeys) !== JSON.stringify(next.hotkeys)) registerHotkeys();
  if (prev.general.studioMode !== next.general.studioMode) applyStudioMode();
  if (prev.general.uiScale !== next.general.uiScale) applyUiScale();
  syncStats();
  syncSwitcher();
  syncRotation();
  syncPointerFeed();
  if (JSON.stringify(prev.weather) !== JSON.stringify(next.weather)) syncWeather();
  const tKeys = ['enabled', 'position', 'mode', 'height', 'autoHide', 'hotkeyOnly', 'margin', 'reserve'];
  const taskbarChanged = tKeys.some((k) => prev.taskbar[k] !== next.taskbar[k]);
  if (taskbarChanged) applyTaskbarSettings(prev);
  else if (dockWin && !dockWin.isDestroyed()) layoutDock();
  const wKeys = ['type', 'scene', 'palette', 'speed', 'intensity', 'desktopLive', 'reactToMouse', 'customImage', 'resolution', 'fps', 'smartPause'];
  const wallChanged = wKeys.some((k) => prev.wallpaper[k] !== next.wallpaper[k]);
  if (wallChanged) {
    if (wallpaperWanted(prev) !== wallpaperWanted(next)) applyDesktopWallpaper();
    else if (wallpaperWin && !wallpaperWin.isDestroyed() && !wallpaperWin.webContents.isLoading()) wallpaperWin.webContents.send('wallpaper:config', next.wallpaper);
    applyWallpaperFlow();
  }
  if (prev.effects.powerSave !== next.effects.powerSave) applyWallpaperFlow();
  if (prev.general.updateFeed !== next.general.updateFeed) {
    if (updater) updater.reset();
    if (!next.general.updateFeed) {
      if (updater) updater.set({ feed: '' });
    } else if (!TEST) {
      setTimeout(() => { runUpdateCheck(next.general.autoUpdate).catch(() => {}); }, 250);
    }
  } else if (!TEST && !prev.general.autoUpdate && next.general.autoUpdate && updater) {
    const us = updater.getState();
    if (us.status === 'available' && store.get().general.updateFeed) updater.download().catch(() => {});
  }
  if (prev.pinned.join('|') !== next.pinned.join('|') || prev.taskbar.showRunning !== next.taskbar.showRunning) pollDockSoon();
  if (tray && !TEST) updateTrayMenu();
}

async function runUpdateCheck(auto) {
  if (!updater) return null;
  const g = Object.assign({}, store.get().general);
  g.updateFeed = g.updateFeed || DEFAULT_FEED;
  if (!g.updateFeed) return updater.set({ status: 'idle', feed: '', auto: g.autoUpdate, error: '' });
  const st = await updater.check(g.updateFeed, g.autoUpdate);
  if (auto && g.autoUpdate && st.status === 'available') {
    const dl = await updater.download();
    if (dl.status === 'ready' && lang() === 'en') toastLike('Lumen ' + dl.version + ' is downloaded and will install when you quit');
    else if (dl.status === 'ready') toastLike('Обновление Lumen ' + dl.version + ' скачано — установится при выходе');
  }
  return st;
}

// ---------- sys status ----------
function buildSysStatus() {
  let cursorActive = false;
  try { cursorActive = fs.existsSync(path.join(userDataDir, 'cursors', 'active-scheme.tsv')); } catch {}
  return {
    cursor: cursorSvc ? cursorSvc.lastApplied : null,
    cursorActive,
    helperOk: helperAvailable(),
    dockHelperReady: dockState.helperReady,
    dockHelperMode: dockState.helperMode,
    media: { bridgeOk: !!(media && media.bridgeOk), error: (media && media.lastError) || mediaStatus.error || '' },
    fakeMedia: FAKE_MEDIA || store.get().media.demoMode,
    wallpaper: wallpaperState,
    autostart: store.get().general.autostart,
    version: app.getVersion(),
    dataDir: userDataDir,
    update: updater ? updater.getState() : null
  };
}

// ---------- tray ----------
function updateTrayMenu() {
  if (!tray) return;
  const s = store.get();
  const us = updater ? updater.getState() : null;
  const menu = tpl([
    { label: 'Открыть Lumen', click: () => showStudio() },
    { label: 'Показать / скрыть таскбар', click: () => toggleDock() },
    { label: 'Следующая сцена обоев', click: () => nextScene() },
    { type: 'separator' },
    { label: 'Своя панель задач', type: 'checkbox', checked: s.taskbar.enabled, click: (mi) => store.update({ taskbar: { enabled: mi.checked } }) },
    { label: 'Снег и погода на экране', type: 'checkbox', checked: s.weather.on, click: (mi) => store.update({ weather: { on: mi.checked } }) },
    { label: 'Живые обои на рабочем столе', type: 'checkbox', checked: wallpaperWanted(s), click: (mi) => store.update({ wallpaper: { desktopLive: mi.checked } }) },
    { label: 'Умная пауза обоев', type: 'checkbox', checked: s.wallpaper.smartPause !== false, click: (mi) => store.update({ wallpaper: { smartPause: mi.checked } }) },
    { label: 'Экономия GPU', type: 'checkbox', checked: !!s.effects.powerSave, click: (mi) => store.update({ effects: { powerSave: mi.checked } }) },
    { type: 'separator' },
    { label: 'Открыть «Студию»', click: () => showStudio('overview') },
    { label: 'Показать рабочий стол', click: () => runHelper(['show-desktop']) },
    ...(us && us.status === 'ready' ? [{ label: 'Установить обновление v' + us.version + ' сейчас', click: () => { updater.install(); app.quit(); } }] : []),
    { type: 'separator' },
    { label: 'Восстановить систему (курсоры и панель задач)', click: async () => { await restoreSystem(); toastLike('Система восстановлена'); } },
    { label: 'Выход', click: () => app.quit() }
  ]);
  tray.setContextMenu(menu);
}

function trayIconPath() {
  const candidates = app.isPackaged
    ? [path.join(process.resourcesPath, 'native', 'tray.png'), path.join(process.resourcesPath, 'native', 'icon.png')]
    : [path.join(ROOT, 'build', 'tray.png'), path.join(ROOT, 'build', 'icon.png')];
  for (const c of candidates) { if (fs.existsSync(c)) return c; }
  return null;
}

function createTray() {
  if (TEST) return;
  const p = trayIconPath();
  if (!p) return;
  try {
    const img = nativeImage.createFromPath(p);
    tray = new Tray(img.isEmpty() ? p : img);
    tray.setToolTip('Lumen — liquid desktop');
    tray.on('click', () => showStudio());
    updateTrayMenu();
  } catch (e) { console.warn('[tray] failed:', e.message); }
}

function toastLike(message) {
  if (tray && process.platform === 'win32') {
    try { tray.displayBalloon({ title: 'Lumen', content: t(message), iconType: 'info' }); } catch {}
  }
}

// ---------- system restore ----------
async function restoreSystem() {
  const out = { ok: true, cursor: null, wallpaper: null, taskbar: false };
  try { out.cursor = await cursorSvc.restore(); } catch (e) { out.cursor = { ok: false, error: e.message }; }
  applySkinCss('');
  broadcast('cursor:state', { lastApplied: cursorSvc.lastApplied });
  const hadHelper = !!dockState.helper;
  if (hadHelper) { await stopDockHelper(); out.taskbar = true; }
  else if (useRealDock()) { const r = await runHelper(['taskbar', 'show']); out.taskbar = r.ok; }
  wallpaperState = { attached: false, how: '', error: '', mode: 'off' };
  stopWallWatch();
  if (wallpaperWin && !wallpaperWin.isDestroyed()) wallpaperWin.hide();
  if (nativeWallpaperBackup) {
    try {
      if (fs.existsSync(nativeWallpaperBackup)) { const r = await runHelper(['wallpaper', nativeWallpaperBackup]); out.wallpaper = r.ok; } else out.wallpaper = false;
    } catch { out.wallpaper = false; }
  }
  if (store.get().taskbar.enabled) store.update({ taskbar: { enabled: false } });
  return out;
}

// ---------- IPC ----------
function registerIpc() {
  ipcMain.handle('settings:get', () => store.get());
  ipcMain.handle('settings:update', (_e, patch) => {
    if (!patch || typeof patch !== 'object') return store.get();
    // wallpaper/cursor paths from renderer cannot set arbitrary file access except known keys; store sanitizes values
    return store.update(patch);
  });
  ipcMain.handle('settings:reset', () => store.reset());
  ipcMain.handle('settings:export', async () => {
    const data = store.exportStyle();
    const r = await dialog.showSaveDialog(studioWin || undefined, { title: 'Экспорт темы Lumen', defaultPath: 'lumen-theme.json', filters: [{ name: 'Тема Lumen', extensions: ['json'] }] });
    if (r.canceled || !r.filePath) return { ok: false, canceled: true };
    try { fs.writeFileSync(r.filePath, JSON.stringify(data, null, 2), 'utf8'); return { ok: true, path: r.filePath }; } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('settings:import', async () => {
    const r = await dialog.showOpenDialog(studioWin || undefined, { title: 'Импорт темы Lumen', properties: ['openFile'], filters: [{ name: 'Тема Lumen', extensions: ['json'] }] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
    try {
      const obj = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8').replace(/^\uFEFF/, ''));
      const next = store.importStyle(obj);
      return { ok: true, settings: next };
    } catch (e) { return { ok: false, error: e.message }; }
  });

  ipcMain.handle('app:info', () => ({ version: app.getVersion(), test: TEST, fakeMedia: FAKE_MEDIA, packaged: app.isPackaged, dataDir: userDataDir, helperOk: helperAvailable(), electron: process.versions.electron }));
  ipcMain.handle('win:minimize', (e) => { const w = BrowserWindow.fromWebContents(e.sender); if (w && w === studioWin) w.minimize(); });
  ipcMain.handle('win:toggleMaximize', (e) => { const w = BrowserWindow.fromWebContents(e.sender); if (w && w === studioWin) { if (w.isMaximized()) w.unmaximize(); else w.maximize(); } });
  ipcMain.handle('win:close', (e) => { const w = BrowserWindow.fromWebContents(e.sender); if (w && w === studioWin) w.hide(); else if (w) w.hide(); });
  ipcMain.handle('win:hideStudio', () => { if (studioWin) studioWin.hide(); });
  ipcMain.handle('win:openStudio', (_e, tab) => { showStudio(tab); return true; });
  ipcMain.handle('win:quit', () => { app.quit(); return true; });
  ipcMain.handle('win:openExternal', (_e, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) { shell.openExternal(url); return true; }
    return false;
  });
  ipcMain.handle('win:openDataDir', () => { shell.openPath(userDataDir); return true; });
  ipcMain.handle('win:toggleFullscreen', () => { if (studioWin && !studioWin.isDestroyed()) studioWin.setFullScreen(!studioWin.isFullScreen()); return true; });
  ipcMain.handle('win:volume', async (_e, dir) => (await runHelper(['volume', dir === 'up' ? 'up' : dir === 'down' ? 'down' : 'mute'])).ok);
  ipcMain.handle('sys:stats', () => readStats());
  ipcMain.handle('hotkeys:state', () => hotkeyState);
  ipcMain.handle('hotkeys:suspend', (_e, v) => { if (hotkeysSuspended !== !!v) { hotkeysSuspended = !!v; registerHotkeys(); } return hotkeyState; });
  ipcMain.handle('dock:toggle', () => toggleDock());
  ipcMain.handle('wallpaper:nextScene', () => { nextScene(); return true; });
  ipcMain.handle('update:chooseFeed', async () => {
    const r = await dialog.showOpenDialog(studioWin || undefined, { title: 'latest.json', properties: ['openFile'], filters: [{ name: 'latest.json', extensions: ['json'] }] });
    return r.canceled ? '' : (r.filePaths[0] || '');
  });
  ipcMain.handle('win:lock', async () => { const r = await runHelper(['lock']); return r.ok; });

  ipcMain.handle('sys:status', () => buildSysStatus());
  ipcMain.handle('sys:restore', async () => { const r = await restoreSystem(); broadcast('sys:status', buildSysStatus()); return r; });

  ipcMain.handle('cursor:applyScheme', async (_e, payload, opts) => {
    let res;
    try { res = await cursorSvc.applyScheme(Object.assign({}, payload || {}, opts && typeof opts === 'object' ? { dryRun: opts.dryRun } : {})); }
    catch (e) { res = { ok: false, error: e.message }; }
    broadcast('cursor:state', { lastApplied: cursorSvc.lastApplied });
    broadcast('sys:status', buildSysStatus());
    return res;
  });
  ipcMain.handle('cursor:restore', async () => {
    const res = await cursorSvc.restore();
    applySkinCss('');
    broadcast('cursor:state', { lastApplied: cursorSvc.lastApplied });
    broadcast('sys:status', buildSysStatus());
    return res;
  });
  ipcMain.handle('cursor:state', async () => { await cursorSvc.verify(); return { lastApplied: cursorSvc.lastApplied }; });
  ipcMain.handle('cursor:setSkin', (_e, css) => {
    if (typeof css !== 'string' && css !== null) return { ok: false, error: 'bad css' };
    applySkinCss(css || '');
    return { ok: true, active: !!cursorSkinCss };
  });
  ipcMain.handle('cursor:skinInfo', () => { loadSkin(); return { active: !!cursorSkinCss, length: cursorSkinCss.length }; });

  ipcMain.handle('update:status', () => {
    const g = store.get().general;
    const base = updater ? updater.getState() : { status: 'idle', currentVersion: app.getVersion() };
    return Object.assign(base, { feed: g.updateFeed || DEFAULT_FEED, auto: g.autoUpdate });
  });
  ipcMain.handle('update:check', async () => {
    if (!updater) return { ok: false };
    const st = await runUpdateCheck(false);
    return { ok: !!(st && st.status !== 'error'), state: st };
  });
  ipcMain.handle('update:download', async () => {
    if (!updater) return { ok: false };
    const st = await updater.download();
    return { ok: st.status === 'ready', state: st };
  });
  ipcMain.handle('update:install', () => {
    if (!updater) return { ok: false, error: 'updater off' };
    return updater.install();
  });
  ipcMain.handle('cursor:validate', async (_e, file) => {
    if (typeof file !== 'string' || !file) return { ok: false, error: 'no file' };
    return cursorSvc.validate(file);
  });

  ipcMain.handle('wallpaper:chooseImage', async () => {
    const r = await dialog.showOpenDialog(studioWin || undefined, { title: 'Свои обои', properties: ['openFile'], filters: [{ name: t('Картинки, гифки и видео'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif', 'avif', 'mp4', 'webm', 'm4v'] }] });
    if (r.canceled || !r.filePaths[0]) return { ok: false, canceled: true };
    try {
      const src = r.filePaths[0];
      const ext = path.extname(src).toLowerCase() || '.png';
      const dir = path.join(userDataDir, 'wallpapers');
      fs.mkdirSync(dir, { recursive: true });
      const dest = path.join(dir, 'wall-' + Date.now() + ext);
      fs.copyFileSync(src, dest);
      const next = store.update({ wallpaper: { type: 'image', customImage: dest } });
      return { ok: true, path: dest, settings: next };
    } catch (e) { return { ok: false, error: e.message }; }
  });
  ipcMain.handle('wallpaper:applyNative', async () => {
    const s = store.get().wallpaper;
    if (s.type !== 'image' || !s.customImage) return { ok: false, error: 'Сначала выберите своё изображение' };
    if (!fs.existsSync(s.customImage)) return { ok: false, error: 'Файл обоев не найден' };
    // Windows itself cannot play motion wallpapers: gif and video are shown by Lumen's own desktop layer
    if (/\.(gif|mp4|webm|m4v)$/i.test(s.customImage)) { store.update({ wallpaper: { desktopLive: true } }); return { ok: true, live: true }; }
    const backupFile = path.join(userDataDir, 'wallpaper-backup.json');
    if (!fs.existsSync(backupFile)) { nativeWallpaperBackup = await readNativeWallpaper(); try { fs.writeFileSync(backupFile, JSON.stringify({ original: nativeWallpaperBackup }), 'utf8'); } catch {} }
    const res = await runHelper(['wallpaper', s.customImage], { timeout: 9000 });
    return { ok: res.ok, error: res.ok ? '' : (res.stdout || res.stderr || 'Windows отклонила смену обоев') };
  });
  ipcMain.handle('wallpaper:restoreNative', async () => {
    if (!nativeWallpaperBackup) return { ok: false, error: 'Исходные обои не найдены' };
    if (!fs.existsSync(nativeWallpaperBackup)) return { ok: false, error: 'Файл исходных обоев не найден' };
    const res = await runHelper(['wallpaper', nativeWallpaperBackup], { timeout: 9000 });
    return { ok: res.ok, error: res.ok ? '' : (res.stdout || res.stderr || 'Не удалось вернуть обои') };
  });
  ipcMain.handle('wallpaper:status', () => wallpaperState);

  ipcMain.handle('media:get', () => (media ? media.getState() : EMPTY));
  ipcMain.handle('media:art', (_e, file) => {
    if (typeof file !== 'string' || !file) return '';
    try {
      const abs = path.resolve(file);
      const roots = [path.resolve(userDataDir), path.resolve(ASSETS)];
      if (!roots.some((root) => abs === root || abs.startsWith(root + path.sep))) return '';
      if (!fs.existsSync(abs)) return '';
      const ext = path.extname(abs).toLowerCase();
      const mime = ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : ext === '.gif' ? 'image/gif' : 'image/png';
      const buf = fs.readFileSync(abs);
      if (buf.length > 4 * 1024 * 1024) return '';
      return 'data:' + mime + ';base64,' + buf.toString('base64');
    } catch { return ''; }
  });
  ipcMain.handle('media:control', (_e, action, value) => ({ ok: media ? media.control(action, value) : false }));
  ipcMain.handle('media:togglePanel', () => { toggleMediaPanel(); return true; });
  ipcMain.handle('media:closePanel', () => { hideMediaPanel(); return true; });

  ipcMain.on('dock:resize', (_e, size) => {
    if (!size) return;
    const w = Math.max(120, Math.round(Number(size.width) || 0));
    const h = Math.round(Number(size.height) || 0);
    const wChanged = Math.abs(w - dockState.barW) > 1;
    const hChanged = h > 0 && Math.abs(h - dockState.barH) > 1;
    if (!wChanged && !hChanged) return;
    dockState.barW = w;
    if (h > 0) dockState.barH = h;
    layoutDock();
    if (hChanged) updateDockHelper();
  });
  ipcMain.handle('dock:openStart', async () => { await showStart(); return true; });
  ipcMain.handle('dock:closeStart', () => { hideStart(); return true; });
  ipcMain.handle('dock:showDesktop', async () => { const r = await runHelper(['show-desktop']); return r.ok; });
  ipcMain.handle('dock:lang', async () => (await refreshDockLang()) || 'EN');
  ipcMain.handle('dock:switchLang', async () => {
    try {
      const r = await runHelper(['kbswitch'], { timeout: 3000 });
      pushDockLang((r.lines[0] || '').trim());
    } catch { /* ignore */ }
    return dockState.lang || 'EN';
  });
  ipcMain.handle('dock:itemClick', async (_e, id) => {
    if (typeof id !== 'string') return false;
    const item = dockState.items.find((i) => i.id === id);
    if (!item) return false;
    if (item.running && item.windows && item.windows.length) {
      if (item.windows.length === 1) {
        const w = item.windows[0];
        if (w.active && !w.minimized) await runHelper(['minimize', w.hwnd]);
        else await runHelper(['activate', w.hwnd]);
      } else if (dockWin) {
        const tpl = item.windows.slice(0, 10).map((w) => ({ label: (w.active ? '● ' : '') + (w.minimized ? '▫ ' : '') + (w.title || 'Окно'), click: () => runHelper(['activate', w.hwnd]) }));
        tpl.push({ type: 'separator' });
        tpl.push({ label: 'Закрыть все окна', click: () => item.windows.forEach((w) => runHelper(['close', w.hwnd])) });
        buildMenu(tpl).popup({ window: dockWin });
      }
      pollDockSoon();
      return true;
    }
    return appsSvc.launch(id);
  });
  ipcMain.handle('dock:itemMenu', (_e, id) => { dockItemMenu(id); return true; });
  ipcMain.handle('dock:snapshot', async () => {
    if (!dockState.items.length) {
      for (let i = 0; i < 40 && dockState.polling; i++) await new Promise((r) => setTimeout(r, 100));
      // never hold the studio back: later data arrives through dock:data
      if (!dockState.polling && !dockState.items.length) await Promise.race([pollDock(), new Promise((r) => setTimeout(r, 4000))]);
    }
    return { items: dockState.items };
  });

  ipcMain.handle('start:data', async () => appsSvc.startData());
  ipcMain.handle('start:icon', async (_e, id) => {
    try { return await appsSvc.iconForId(String(id || '')); } catch { return ''; }
  });
  ipcMain.handle('start:launch', async (_e, id) => {
    hideStart();
    return appsSvc.launch(String(id || ''));
  });
  ipcMain.handle('start:pin', (_e, id) => { pinApp(String(id)); return true; });
  ipcMain.handle('start:unpin', (_e, id) => { unpinApp(String(id)); return true; });
  ipcMain.handle('start:context', (_e, id) => {
    if (!startWin || typeof id !== 'string') return false;
    const pinned = store.get().pinned.includes(id);
    const a = appsSvc.appById(id);
    const tpl = [
      { label: 'Открыть', click: () => { hideStart(); appsSvc.launch(id); } },
      pinned ? { label: 'Открепить от дока', click: () => unpinApp(id) } : { label: 'Закрепить в доке', click: () => pinApp(id) }
    ];
    if (a && a.lnk) tpl.push({ label: 'Показать ярлык', click: () => shell.showItemInFolder(a.lnk) });
    buildMenu(tpl).popup({ window: startWin });
    return true;
  });
  ipcMain.handle('start:close', () => { hideStart(); return true; });
  ipcMain.handle('start:toggle', async () => { const open = toggleStart(); return open; });
  ipcMain.handle('start:visible', () => !!(startWin && !startWin.isDestroyed() && startWin.isVisible()));
}

// ---------- lifecycle ----------
const singleLockOk = TEST ? true : gotLock;
if (singleLockOk) {
  app.on('second-instance', () => { showStudio(); });

  app.on('web-contents-created', (_e, wc) => {
    wc.on('did-finish-load', () => { if (cursorSkinCss) applySkinTo(wc, cursorSkinCss); });
    wc.on('destroyed', () => { skinKeys.delete(wc.id); });
  });

  app.whenReady().then(async () => {
    store = new Store(userDataDir);
    store.onChange((next, prev) => { try { onSettingsChanged(next, prev); } catch (e) { console.error('[settings] side effect failed:', e && e.message); } });
    cursorSvc = new CursorService({ userData: userDataDir, testMode: TEST || !helperAvailable() });
    loadSkin();
    updater = new Updater({
      userData: userDataDir, currentVersion: app.getVersion(), testMode: TEST,
      onChange: (st) => { broadcast('update:status', Object.assign({}, st, { feed: store ? store.get().general.updateFeed : '', auto: store ? store.get().general.autoUpdate : true })); if (tray && !TEST) updateTrayMenu(); }
    });
    appsSvc = new AppsService({ app, shell, userData: userDataDir, store });
    appsSvc.on('apps-updated', () => { broadcast('apps:updated'); if (startWin && !startWin.isDestroyed()) appsSvc.startData().then((d) => { if (startWin && !startWin.isDestroyed()) startWin.webContents.send('start:data', d); }); pollDockSoon(); });
    registerIpc();
    await loadWallpaperBackup();
    ensureMedia();
    createStudio();
    createDock();

    if (store.get().taskbar.enabled) {
      if (useRealDock()) startDockHelper();
      if (store.get().taskbar.autoHide && !store.get().taskbar.hotkeyOnly) startAutoHidePoll();
      scheduleDockPoll();
    }
    createTray();
    registerHotkeys();
    syncSwitcher();
    syncStats();
    syncRotation();
    syncWeather();
    if (!TEST || REAL_DOCK_IN_TEST || ATTACH_IN_TEST) startWallpaperFlow();

    if (!TEST) {
      cursorVerifyTimer = setInterval(() => {
        cursorSvc.verify().then((lost) => { if (lost) { applySkinCss(''); broadcast('cursor:state', { lastApplied: null }); broadcast('sys:status', buildSysStatus()); } }).catch(() => {});
      }, 15000);
      setTimeout(() => { appsSvc.refreshStartApps().catch(() => {}); }, 1200);
      if (wallpaperWanted(store.get())) setTimeout(() => applyDesktopWallpaper(), 900);
      setTimeout(() => { runUpdateCheck(true).catch(() => {}); }, 6000);
      updateTimer = setInterval(() => { runUpdateCheck(true).catch(() => {}); }, 6 * 3600 * 1000);
      if (updateTimer.unref) updateTimer.unref();
    } else {
      if (ATTACH_IN_TEST && wallpaperWanted(store.get())) setTimeout(() => applyDesktopWallpaper(), 900);
      appsSvc.refreshStartApps().catch(() => {});
    }

    const onDisplay = (changed) => {
      // Our own AppBar registration changes the work area; that is not a real display change.
      const metrics = Array.isArray(changed) ? changed : [];
      const workAreaOnly = metrics.length > 0 && metrics.every((k) => k === 'workArea');
      layoutDock();
      if (workAreaOnly) return;
      if (weatherWin && !weatherWin.isDestroyed()) weatherWin.setBounds(screen.getPrimaryDisplay().bounds);
      stopServer(); // it caches monitor bounds; the next request starts a fresh one
      if (dockState.helper) restartDockHelper();
      if (wallpaperState.attached) applyDesktopWallpaper(true);
    };
    screen.on('display-metrics-changed', (_e, _display, changed) => onDisplay(changed));
    screen.on('display-added', () => onDisplay());
    screen.on('display-removed', () => onDisplay());
  });

  app.on('window-all-closed', () => { /* keep running from tray */ });

  app.on('before-quit', async (e) => {
    quitting = true;
    if (cleanedUp) return;
    e.preventDefault();
    cleanedUp = true;
    try { globalShortcut.unregisterAll(); } catch {}
    stopWallWatch();
    stopWallpaperFlow();
    for (const x of [statsTimer, rotateTimer, pointerTimer, cursorVerifyTimer]) clearInterval(x);
    stopServer(true);
    if (switcher) switcher.stop();
    try { if (media) media.stop(); } catch {}
    try { if (tray) { tray.destroy(); tray = null; } } catch {}
    try { if (wallpaperWin && !wallpaperWin.isDestroyed()) wallpaperWin.destroy(); } catch {}
    try { if (weatherWin && !weatherWin.isDestroyed()) weatherWin.destroy(); } catch {}
    try { await stopDockHelper(); } catch {}
    try { if (!TEST) spawnSync(require('./helper').helperPath(), ['taskbar', 'show'], { windowsHide: true, timeout: 2500 }); } catch {}
    if (!TEST && updater && store && store.get().general.autoUpdate && updater.hasReady()) {
      try { updater.install(); await new Promise((r) => setTimeout(r, 350)); } catch {}
    }
    app.quit();
  });

  process.on('exit', () => {
    try { if (dockState.helper && dockState.helper.stdin && !dockState.helper.stdin.destroyed) dockState.helper.stdin.write('quit\n'); } catch {}
  });
}
