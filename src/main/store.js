'use strict';
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  version: 1,
  accent: '#8b7cff',
  accent2: '#3fe0ff',
  taskbar: {
    enabled: true,
    position: 'bottom',
    mode: 'floating',
    height: 74,
    radius: 26,
    tint: '#0a0e1f',
    opacity: 0.62,
    blur: 16,
    saturation: 1.7,
    glow: 0.75,
    liquid: 0.85,
    iconSize: 38,
    magnification: 1.4,
    magnifyRadius: 110,
    autoHide: false,
    showLabels: false,
    showClock: true,
    clock24: true,
    clockSeconds: false,
    showDate: true,
    mediaInDock: true,
    showLang: true,
    glassIcons: true,
    glassTiles: true,
    showStats: false,
    hotkeyOnly: false,
    showRunning: false,
    margin: 10,
    align: 'center',
    iconGap: 5,
    reserve: true,
    hideFullscreen: true,
    hideDelay: 380,
    showAdd: true,
    showDesktopBtn: true,
    showStudioBtn: true,
    showWeatherBtn: true
  },
  start: { size: 'normal', place: 'dock' },
  weather: {
    on: false,
    kind: 'snow',
    layer: 'top',
    amount: 0.7,
    speed: 1,
    size: 1,
    wind: 0.15,
    opacity: 0.85,
    color: '#ffffff',
    pile: false,
    mouse: true,
    inFullscreen: false,
    hideCapture: false,
    fps: '60'
  },
  wallpaper: {
    type: 'live',
    scene: 'liquid-aurora',
    palette: 0,
    speed: 0.7,
    intensity: 0.85,
    customImage: '',
    desktopLive: true,
    reactToMouse: true,
    resolution: '720',
    fps: '60',
    smartPause: true,
    rotate: '0'
  },
  widgets: {
    accent: true,
    scale: 1,
    density: 1,
    rounding: 1,
    clock: { on: true, x: 50, y: 24, style: 'digital' },
    world: { on: false, x: 84, y: 22, zones: ['Europe/London', 'America/New_York', 'Asia/Tokyo'] },
    calendar: { on: false, x: 84, y: 60 },
    music: { on: false, x: 16, y: 74 },
    system: { on: false, x: 16, y: 24 }
  },
  hotkeys: {
    dock: 'Alt+X',
    start: 'Alt+Space',
    studio: 'Control+Alt+L',
    player: 'Control+Alt+P',
    wallpaper: 'Control+Alt+W',
    scene: 'Control+Alt+N',
    weather: 'Control+Alt+S'
  },
  cursor: {
    scheme: 'liquid-glass',
    customGrid: '',
    customColors: []
  },
  media: {
    glassTint: 0.72,
    liquid: 0.9,
    visualizer: 'liquid',
    demoMode: false
  },
  effects: {
    motion: 'ultra',
    grain: true,
    spotlight: true,
    powerSave: false,
    studioRes: 'medium',
    altTab: true
  },
  general: {
    autostart: false,
    launchMinimized: false,
    autoUpdate: true,
    updateFeed: '',
    language: 'auto',
    studioMode: 'maximized',
    uiScale: 1
  },
  pinned: ['explorer', 'browser', 'settings', 'notepad', 'calc', 'terminal', 'paint'],
  ui: {
    tab: 'overview',
    trayHintShown: false
  }
};

const STYLE_KEYS = ['accent', 'accent2', 'taskbar', 'wallpaper', 'cursor', 'media', 'effects', 'widgets', 'start', 'weather', 'pinned'];
const WIDGETS = ['clock', 'world', 'calendar', 'music', 'system'];
const WEATHER = ['snow', 'crystals', 'rain', 'sakura', 'leaves', 'fireflies'];
const TABS = ['overview', 'themes', 'taskbar', 'wallpaper', 'weather', 'widgets', 'cursors', 'music', 'settings'];
const ACCELERATOR = /^((Control|Alt|Shift|Super)\+){0,4}(F([1-9]|1\d|2[0-4])|[A-Z0-9]|Space|Tab|Insert|Delete|Home|End|PageUp|PageDown|Up|Down|Left|Right|num[0-9]|[`\-=[\];',.\/\\])$/;
function validAccelerator(a) {
  if (a === '') return true;
  // a bare letter or digit would swallow normal typing, so those need a modifier; F-keys may stand alone
  return typeof a === 'string' && ACCELERATOR.test(a) && (/^(F\d+|Insert|Home|End|PageUp|PageDown)$/.test(a) || /(Control|Alt|Super)\+/.test(a));
}
function validZone(z) { try { new Intl.DateTimeFormat('en', { timeZone: z }); return typeof z === 'string' && z.length < 60; } catch { return false; } }

function isObj(v) { return v && typeof v === 'object' && !Array.isArray(v); }

function clone(v) { return JSON.parse(JSON.stringify(v)); }

function deepMerge(base, patch) {
  if (!isObj(patch)) return base;
  const out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
  for (const key of Object.keys(patch)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    const val = patch[key];
    if (isObj(val) && isObj(out[key])) out[key] = deepMerge(out[key], val);
    else if (Array.isArray(val)) out[key] = val.slice();
    else if (val !== undefined) out[key] = val;
  }
  return out;
}

function clamp(n, lo, hi, fb) {
  n = Number(n);
  if (!Number.isFinite(n)) return fb;
  return Math.max(lo, Math.min(hi, n));
}

const HEX = /^#[0-9a-fA-F]{6}$/;

function sanitize(s) {
  const d = DEFAULTS;
  s.accent = HEX.test(s.accent) ? s.accent : d.accent;
  s.accent2 = HEX.test(s.accent2) ? s.accent2 : d.accent2;
  const t = s.taskbar;
  t.enabled = !!t.enabled;
  t.position = t.position === 'top' ? 'top' : 'bottom';
  t.mode = t.mode === 'full' ? 'full' : 'floating';
  t.height = Math.round(clamp(t.height, 58, 104, d.taskbar.height));
  t.radius = Math.round(clamp(t.radius, 0, 44, d.taskbar.radius));
  t.tint = HEX.test(t.tint) ? t.tint : d.taskbar.tint;
  t.opacity = clamp(t.opacity, 0.15, 0.98, d.taskbar.opacity);
  t.blur = clamp(t.blur, 0, 48, d.taskbar.blur);
  t.saturation = clamp(t.saturation, 0.8, 2.6, d.taskbar.saturation);
  t.glow = clamp(t.glow, 0, 1.5, d.taskbar.glow);
  t.liquid = clamp(t.liquid, 0, 1.5, d.taskbar.liquid);
  t.iconSize = Math.round(clamp(t.iconSize, 26, 56, d.taskbar.iconSize));
  t.magnification = clamp(t.magnification, 1, 1.7, d.taskbar.magnification);
  t.magnifyRadius = Math.round(clamp(t.magnifyRadius, 60, 260, d.taskbar.magnifyRadius));
  for (const k of ['autoHide', 'showLabels', 'showClock', 'clock24', 'clockSeconds', 'showDate', 'mediaInDock']) t[k] = !!t[k];
  t.showLang = t.showLang !== false;
  t.glassIcons = t.glassIcons !== false;
  t.glassTiles = t.glassTiles !== false;
  t.showStats = !!t.showStats;
  t.hotkeyOnly = !!t.hotkeyOnly;
  t.showRunning = !!t.showRunning;
  t.margin = Math.round(clamp(t.margin, 0, 40, d.taskbar.margin));
  t.align = ['left', 'center', 'right'].includes(t.align) ? t.align : 'center';
  t.iconGap = Math.round(clamp(t.iconGap, 0, 20, d.taskbar.iconGap));
  t.hideDelay = Math.round(clamp(t.hideDelay, 0, 3000, d.taskbar.hideDelay));
  for (const k of ['reserve', 'hideFullscreen', 'showAdd', 'showDesktopBtn', 'showStudioBtn', 'showWeatherBtn']) t[k] = t[k] !== false;
  const sm = s.start = isObj(s.start) ? s.start : clone(d.start);
  sm.size = ['compact', 'normal', 'large'].includes(sm.size) ? sm.size : 'normal';
  sm.place = sm.place === 'center' ? 'center' : 'dock';
  const we = s.weather = isObj(s.weather) ? s.weather : clone(d.weather);
  we.kind = WEATHER.includes(we.kind) ? we.kind : 'snow';
  we.layer = we.layer === 'desktop' ? 'desktop' : 'top';
  we.amount = clamp(we.amount, 0.05, 2, d.weather.amount);
  we.speed = clamp(we.speed, 0.2, 3, d.weather.speed);
  we.size = clamp(we.size, 0.4, 3, d.weather.size);
  we.wind = clamp(we.wind, -1, 1, d.weather.wind);
  we.opacity = clamp(we.opacity, 0.1, 1, d.weather.opacity);
  we.color = HEX.test(we.color) ? we.color : d.weather.color;
  we.fps = ['30', '60', 'max'].includes(String(we.fps)) ? String(we.fps) : '60';
  for (const k of ['on', 'pile', 'mouse', 'inFullscreen', 'hideCapture']) we[k] = !!we[k];
  const w = s.wallpaper;
  w.type = ['live', 'image', 'none'].includes(w.type) ? w.type : 'live';
  w.scene = String(w.scene || d.wallpaper.scene);
  w.palette = Math.round(clamp(w.palette, 0, 7, 0));
  w.speed = clamp(w.speed, 0.05, 2, d.wallpaper.speed);
  w.intensity = clamp(w.intensity, 0.1, 1.5, d.wallpaper.intensity);
  w.customImage = typeof w.customImage === 'string' ? w.customImage : '';
  w.desktopLive = !!w.desktopLive;
  w.reactToMouse = !!w.reactToMouse;
  w.resolution = ['540', '720', '1080', '1440', 'native'].includes(String(w.resolution)) ? String(w.resolution) : d.wallpaper.resolution;
  w.fps = ['24', '30', '60', '120', 'max'].includes(String(w.fps)) ? String(w.fps) : d.wallpaper.fps;
  w.smartPause = w.smartPause !== false;
  w.rotate = ['0', '5', '15', '30', '60'].includes(String(w.rotate)) ? String(w.rotate) : '0';
  const wd = s.widgets = isObj(s.widgets) ? s.widgets : clone(d.widgets);
  wd.accent = wd.accent !== false;
  wd.scale = clamp(wd.scale, 0.6, 1.8, 1);
  wd.density = clamp(wd.density, 0, 3, 1);
  wd.rounding = clamp(wd.rounding, 0, 1.6, 1);
  for (const k of WIDGETS) {
    const it = wd[k] = isObj(wd[k]) ? wd[k] : clone(d.widgets[k]);
    it.on = !!it.on;
    it.x = clamp(it.x, 0, 100, d.widgets[k].x);
    it.y = clamp(it.y, 0, 100, d.widgets[k].y);
  }
  wd.clock.style = ['digital', 'analog', 'thin', 'stack'].includes(wd.clock.style) ? wd.clock.style : 'digital';
  wd.world.zones = Array.isArray(wd.world.zones) ? wd.world.zones.filter(validZone).slice(0, 4) : d.widgets.world.zones.slice();
  const hk = s.hotkeys = isObj(s.hotkeys) ? s.hotkeys : clone(d.hotkeys);
  const used = new Set();
  for (const k of Object.keys(d.hotkeys)) {
    if (!validAccelerator(hk[k])) hk[k] = d.hotkeys[k];
    if (hk[k] && used.has(hk[k])) hk[k] = '';
    used.add(hk[k]);
  }
  const c = s.cursor;
  c.scheme = String(c.scheme || 'liquid-glass');
  c.customGrid = typeof c.customGrid === 'string' ? c.customGrid.slice(0, 8192) : '';
  c.customColors = Array.isArray(c.customColors) ? c.customColors.filter((x) => HEX.test(x)).slice(0, 16) : [];
  const m = s.media;
  m.glassTint = clamp(m.glassTint, 0, 1, d.media.glassTint);
  m.liquid = clamp(m.liquid, 0, 1.5, d.media.liquid);
  m.visualizer = ['liquid', 'bars', 'wave'].includes(m.visualizer) ? m.visualizer : 'liquid';
  m.demoMode = !!m.demoMode;
  s.effects.motion = ['off', 'normal', 'ultra'].includes(s.effects.motion) ? s.effects.motion : 'ultra';
  s.effects.grain = !!s.effects.grain;
  s.effects.spotlight = !!s.effects.spotlight;
  s.effects.powerSave = !!s.effects.powerSave;
  s.effects.altTab = !!s.effects.altTab;
  s.effects.studioRes = ['low', 'medium', 'high'].includes(s.effects.studioRes) ? s.effects.studioRes : 'medium';
  s.general.language = ['auto', 'ru', 'en'].includes(s.general.language) ? s.general.language : 'auto';
  s.general.studioMode = ['window', 'maximized', 'fullscreen'].includes(s.general.studioMode) ? s.general.studioMode : 'maximized';
  s.general.uiScale = clamp(s.general.uiScale, 0.7, 1.6, 1);
  s.general.autostart = !!s.general.autostart;
  s.general.launchMinimized = !!s.general.launchMinimized;
  s.general.autoUpdate = s.general.autoUpdate !== false;
  s.general.updateFeed = typeof s.general.updateFeed === 'string' && /^(https?:\/\/\S+|[a-z]:\\.+\.json|\\\\.+\.json)$/i.test(s.general.updateFeed.trim()) ? s.general.updateFeed.trim().slice(0, 600) : '';
  s.savedThemes = (Array.isArray(s.savedThemes) ? s.savedThemes : []).filter((x) => isObj(x) && typeof x.name === 'string' && isObj(x.theme) && HEX.test(x.theme.accent) && HEX.test(x.theme.accent2) && isObj(x.theme.taskbar) && HEX.test(x.theme.taskbar.tint) && isObj(x.theme.wallpaper)).slice(0, 12);
  if (!Array.isArray(s.pinned)) s.pinned = d.pinned.slice();
  s.pinned = s.pinned.filter((x) => typeof x === 'string' && x.length < 400).slice(0, 30);
  s.ui = isObj(s.ui) ? s.ui : {};
  s.ui.tab = TABS.includes(s.ui.tab) ? s.ui.tab : 'overview';
  s.ui.trayHintShown = !!s.ui.trayHintShown;
  return s;
}

class Store {
  constructor(dir) {
    this.dir = dir;
    this.file = path.join(dir, 'settings.json');
    this.listeners = new Set();
    this.data = clone(DEFAULTS);
    this.load();
  }
  load() {
    try {
      if (fs.existsSync(this.file)) {
        const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        this.data = sanitize(deepMerge(clone(DEFAULTS), raw));
      }
    } catch (e) {
      console.error('[store] load failed:', e.message);
      this.data = clone(DEFAULTS);
    }
    return this.data;
  }
  save() {
    try {
      fs.mkdirSync(this.dir, { recursive: true });
      const tmp = this.file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
      fs.renameSync(tmp, this.file);
    } catch (e) { console.error('[store] save failed:', e.message); }
  }
  get() { return this.data; }
  update(patch) {
    const before = clone(this.data);
    this.data = sanitize(deepMerge(this.data, patch));
    this.save();
    this.emit(before);
    return this.data;
  }
  replace(next) {
    const before = clone(this.data);
    this.data = sanitize(deepMerge(clone(DEFAULTS), next));
    this.save();
    this.emit(before);
    return this.data;
  }
  reset() {
    const before = clone(this.data);
    const keep = { general: clone(this.data.general), ui: clone(this.data.ui) };
    this.data = clone(DEFAULTS);
    this.data.general.autostart = before.general.autostart;
    this.data.general = Object.assign(this.data.general, { updateFeed: before.general.updateFeed, language: before.general.language, studioMode: before.general.studioMode, uiScale: before.general.uiScale });
    this.data.hotkeys = clone(before.hotkeys);
    this.data.savedThemes = clone(before.savedThemes || []);
    this.data.ui.trayHintShown = before.ui.trayHintShown;
    this.save();
    this.emit(before);
    return this.data;
  }
  exportStyle() {
    const out = {};
    for (const k of STYLE_KEYS) out[k] = clone(this.data[k]);
    if (out.wallpaper) { out.wallpaper.customImage = ''; out.wallpaper.type = out.wallpaper.type === 'image' ? 'live' : out.wallpaper.type; }
    return { format: 'lumen-theme', version: 1, exportedAt: new Date().toISOString(), theme: out };
  }
  importStyle(obj) {
    if (!isObj(obj)) throw new Error('Некорректный файл темы');
    const theme = isObj(obj.theme) ? obj.theme : obj;
    const patch = {};
    for (const k of STYLE_KEYS) if (Object.prototype.hasOwnProperty.call(theme, k)) patch[k] = theme[k];
    if (!Object.keys(patch).length) throw new Error('В файле нет настроек темы Lumen');
    if (patch.wallpaper && patch.wallpaper.type === 'image') patch.wallpaper.type = 'live';
    if (patch.wallpaper) patch.wallpaper.customImage = this.data.wallpaper.customImage;
    return this.update(patch);
  }
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(before) { for (const fn of this.listeners) { try { fn(this.data, before); } catch (e) { console.error('[store] listener:', e); } } }
}

module.exports = { Store, DEFAULTS, STYLE_KEYS, deepMerge, clone };
