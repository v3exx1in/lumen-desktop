/* Lumen Studio renderer: settings workspace with live previews (dock, now playing, wallpaper, cursors). */
(function () {
  const { $, $$, clamp, icon, fmtTime, hexToRgb, applyTheme, toast, getPath } = window.UI;
  const bridge = window.lumen;
  const Scenes = window.LumenScenes;
  const Cursors = window.LumenCursors;
  const Extras = window.StudioExtras;
  const I18N = window.LumenI18n;
  const isVideo = (p) => /\.(mp4|webm|m4v)$/i.test(p || '');
  const STUDIO_RES = { low: [140000, 24], medium: [360000, 30], high: [1100000, 60] };
  if (!bridge) return;

  const PLAY_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.2v13.6a.9.9 0 0 0 1.38.76l10.4-6.8a.9.9 0 0 0 0-1.52L9.38 4.44A.9.9 0 0 0 8 5.2z"/></svg>';
  const PAUSE_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.2" y="5" width="4" height="14" rx="1.3"/><rect x="13.8" y="5" width="4" height="14" rx="1.3"/></svg>';

  const ACCENTS = [
    { a: '#8b7cff', b: '#3fe0ff', name: 'Iris' },
    { a: '#ff5fa2', b: '#ffb86b', name: 'Sunset' },
    { a: '#5af0b3', b: '#3fe0ff', name: 'Mint' },
    { a: '#ff7a4d', b: '#ffd166', name: 'Ember' },
    { a: '#b18cff', b: '#ff8fe0', name: 'Orchid' },
    { a: '#6fb6ff', b: '#a7ff6b', name: 'Lagoon' },
    { a: '#ffd166', b: '#ff8a5c', name: 'Gold' },
    { a: '#f2f5ff', b: '#9db1d8', name: 'Chrome' }
  ];
  const TINTS = ['#0a0e1f', '#111827', '#1b1035', '#0b1f2a', '#26121f', '#1a1408', '#0b1612', '#2a0f12'];
  const ED_COLORS = ['#8b7cff', '#3fe0ff', '#ffffff', '#0b0e20', '#ff5cf5', '#ff8fc7', '#c8ff4d', '#5af0b3', '#ffd166', '#ff6b6b', '#6c8cff', '#b7a6ff'];
  const PIN_NAMES = { explorer: 'Проводник', browser: 'Браузер', settings: 'Параметры', notepad: 'Блокнот', calc: 'Калькулятор', terminal: 'Терминал', paint: 'Paint' };

  // ---------- state ----------
  let settings = null;
  let sysStatus = null;
  let cursorState = { lastApplied: null };
  let dockItems = [];
  let dockSig = '';
  let appInfo = { version: '1.0.0' };
  let wallpaperState = { attached: false, how: '', error: '', mode: 'off' };
  let updateState = null;
  let activeTab = 'overview';
  let inited = false;

  let pendingPatch = null;
  let saveTimer = null;
  let saving = 0;
  let localEditAt = 0;
  let tabSaveTimer = null;

  let media = { has: false, title: '', artist: '', album: '', status: 'stopped', pos: 0, dur: 0, art: '', artUrl: '', app: '', ts: 0 };
  let mediaOut = null;
  let mediaArtKey = '';
  let mediaArtData = '';
  let lastSideArt = '';
  let lastNowArt = '';

  const frames = {};
  const activePage = { sig: '' };

  // ---------- icons hydrate ----------
  function hydrateIcons() {
    $$('i[data-ic]').forEach((el) => {
      const span = document.createElement('span');
      span.innerHTML = icon(el.dataset.ic, el.getAttribute('class') || '');
      const svg = span.firstElementChild;
      if (svg) el.replaceWith(svg); else el.remove();
    });
  }

  // ---------- patch helpers ----------
  function mergeDeep(target, patch) {
    for (const k of Object.keys(patch)) {
      const v = patch[k];
      if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object' && !Array.isArray(target[k])) mergeDeep(target[k], v);
      else target[k] = v;
    }
    return target;
  }
  function wrapPatch(path, value) {
    const parts = path.split('.');
    const root = {};
    let o = root;
    for (let i = 0; i < parts.length - 1; i++) o = (o[parts[i]] = {});
    o[parts[parts.length - 1]] = value;
    return root;
  }
  function setMany(patch) {
    if (!settings) return;
    localEditAt = Date.now();
    mergeDeep(settings, patch);
    pendingPatch = mergeDeep(pendingPatch || {}, patch);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 60);
    applyAll();
  }
  function setSetting(path, value) { setMany(wrapPatch(path, value)); }

  async function flushSave() {
    saveTimer = null;
    if (!pendingPatch) return;
    const patch = pendingPatch;
    pendingPatch = null;
    saving++;
    try {
      const next = await bridge.settings.update(patch);
      if (!pendingPatch && !saveTimer && saving === 1 && next) { settings = next; }
    } catch (e) { console.warn('[studio] save failed', e); }
    saving--;
    if (saving === 0 && Date.now() - localEditAt > 30) applyAll();
  }
  async function flushSaveNow() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    if (pendingPatch) await flushSave();
  }
  function adoptExternal(next, opts) {
    if (!next) return;
    settings = next;
    pendingPatch = null;
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    if (opts && opts.editor) reloadEditorFromSettings(true);
    applyAll();
    renderStatus();
    if (opts && opts.cursors) { bridge.cursor.state().then((s) => { cursorState = s || { lastApplied: null }; syncCursorUI(); updateTestCursors(); }).catch(() => {}); }
  }

  // ---------- iframes preview bridge ----------
  ['dockPreviewOv', 'dockPreviewTb', 'npPreviewOv', 'npPreviewMusic'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    const f = { el, kind: id.startsWith('dock') ? 'dock' : 'np', ready: false };
    frames[id] = f;
    // the child posts 'ready' on load; the load event is a fallback for frames that finished before this script ran
    el.addEventListener('load', () => { f.ready = true; pushTo(f); });
  });
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || !d.__lumen) return;
    if (d.__lumen === 'ready') {
      for (const k of Object.keys(frames)) {
        const f = frames[k];
        if (f.el.contentWindow === e.source) { f.ready = true; pushTo(f); }
      }
    } else if (d.__lumen === 'control') {
      bridge.media.control(d.action, d.value);
    }
  });
  function pingFrames() {
    let pending = false;
    for (const k of Object.keys(frames)) {
      const f = frames[k];
      if (f.ready) continue;
      pending = true;
      try { if (f.el.contentWindow) f.el.contentWindow.postMessage({ __lumen: 'ping' }, '*'); } catch { /* not loaded */ }
    }
    return pending;
  }
  function startFramePing() {
    const timer = setInterval(() => { if (!pingFrames() || !settings) clearInterval(timer); }, 280);
  }
  function pushTo(f) {
    if (!settings) return;
    const win = f.el.contentWindow;
    if (!win) return;
    if (!f.ready) { try { win.postMessage({ __lumen: 'ping' }, '*'); } catch { /* not loaded */ } return; }
    try {
      win.postMessage({ __lumen: 'push', type: 'settings', payload: settings }, '*');
      if (f.kind === 'dock') {
        win.postMessage({ __lumen: 'push', type: 'dock', payload: { items: dockItems } }, '*');
        win.postMessage({ __lumen: 'push', type: 'media', payload: mediaOut || media }, '*');
      } else if (f.kind === 'np') {
        win.postMessage({ __lumen: 'push', type: 'media', payload: mediaOut || media }, '*');
      }
    } catch (e) { /* frame navigated */ }
  }
  function pushAll(kind) {
    for (const k of Object.keys(frames)) {
      const f = frames[k];
      if (!kind || f.kind === kind) pushTo(f);
    }
  }

  // ---------- backgrounds ----------
  let bgEngine = null, ovEngine = null;
  let winVisible = true;
  function fileUrl(p) {
    if (!p) return '';
    return 'file:///' + String(p).replace(/\\/g, '/');
  }
  function sceneConfig() {
    const w = settings.wallpaper || {};
    return {
      scene: w.scene || 'liquid-aurora', palette: Number(w.palette) || 0,
      speed: Number(w.speed) || 0.7, intensity: Number(w.intensity) || 0.85,
      reactToMouse: !!w.reactToMouse, motion: (settings.effects && settings.effects.motion) || 'ultra'
    };
  }
  function syncEngines() {
    if (!bgEngine) return;
    const w = (settings && settings.wallpaper) || {};
    const fx = (settings && settings.effects) || {};
    const live = !(w.type === 'image' && w.customImage && !isVideo(w.customImage));
    const [maxPx, resFps] = STUDIO_RES[fx.studioRes] || STUDIO_RES.medium;
    const capFps = fx.powerSave ? 15 : resFps;
    bgEngine.setMaxPixels(maxPx);
    Extras.onTab(activeTab, winVisible && !document.hidden);
    const awake = live && winVisible && !document.hidden;
    bgEngine.setFps(capFps);
    if (awake) { if (!bgEngine.isRunning()) bgEngine.start(); }
    else if (bgEngine.isRunning()) bgEngine.stop();
    if (ovEngine) {
      ovEngine.setFps(capFps);
      const ovAwake = awake && activeTab === 'overview';
      if (ovAwake) { if (!ovEngine.isRunning()) ovEngine.start(); }
      else if (ovEngine.isRunning()) ovEngine.stop();
    }
  }
  function initBackgrounds() {
    bgEngine = Scenes.createEngine($('#bgCanvas'), { maxPixels: 360000, fps: 30 });
    ovEngine = Scenes.createEngine($('#ovScene'), { maxPixels: 150000, fps: 30 });
    syncEngines();
  }
  function updateBackgrounds() {
    const w = settings.wallpaper || {};
    const isImage = w.type === 'image' && !!w.customImage && !isVideo(w.customImage);
    const url = isImage ? fileUrl(w.customImage) : '';
    const bgImg = $('#bgImage'), ovImg = $('#ovImage');
    if (isImage) {
      if (bgImg.dataset.src !== url) { bgImg.src = url; bgImg.dataset.src = url; ovImg.src = url; }
      bgImg.style.display = 'block'; $('#bgCanvas').style.display = 'none';
      ovImg.style.display = 'block'; $('#ovScene').style.display = 'none';
    } else {
      bgImg.style.display = 'none'; $('#bgCanvas').style.display = 'block';
      ovImg.style.display = 'none'; $('#ovScene').style.display = 'block';
    }
    const cfg = sceneConfig();
    if (bgEngine) bgEngine.setConfig(cfg);
    if (ovEngine) ovEngine.setConfig(cfg);
    syncEngines();
  }

  // ---------- controls ----------
  function fmtRangeValue(inp) {
    const v = Number(inp.value);
    const fmt = inp.dataset.fmt || '';
    const unit = inp.dataset.unit || '';
    if (fmt === 'pct') return Math.round(v * 100) + '%';
    if (fmt === 'wind') return Math.abs(v) < .03 ? '0' : (v < 0 ? '← ' : '') + Math.round(Math.abs(v) * 100) + (v > 0 ? ' →' : '');
    if (fmt === 'f2') return v.toFixed(2);
    if (fmt === 'x') return v.toFixed(2) + '×';
    if (Number(inp.step) < 1) return v.toFixed(2) + unit;
    return Math.round(v) + unit;
  }
  function syncControls() {
    if (!settings) return;
    $$('[data-range]').forEach((inp) => {
      const v = Number(getPath(settings, inp.dataset.range));
      if (!Number.isFinite(v)) return;
      inp.value = String(v);
      const min = Number(inp.min), max = Number(inp.max);
      inp.style.setProperty('--fill', clamp((v - min) / (max - min) * 100, 0, 100).toFixed(1) + '%');
      const label = fmtRangeValue(inp);
      $$('.val[data-val="' + inp.dataset.range + '"]').forEach((el) => { el.textContent = label; });
    });
    $$('[data-switch]').forEach((inp) => { inp.checked = !!getPath(settings, inp.dataset.switch); });
    $$('[data-seg]').forEach((seg) => {
      const v = String(getPath(settings, seg.dataset.seg));
      seg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.val === v));
    });
    $$('[data-color]').forEach((inp) => {
      const v = getPath(settings, inp.dataset.color);
      if (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v)) {
        inp.value = v.toLowerCase();
        const lab = inp.closest('.color-input');
        if (lab) lab.style.setProperty('--c', v);
      }
    });
  }

  // ---------- static lists ----------
  function buildAccents() {
    const host = $('#accentPresets'); host.innerHTML = '';
    ACCENTS.forEach((ac) => {
      const b = document.createElement('button');
      b.className = 'acc-btn'; b.type = 'button'; b.title = ac.name; b.dataset.a = ac.a; b.dataset.b = ac.b;
      b.style.background = 'linear-gradient(135deg,' + ac.a + ',' + ac.b + ')';
      b.innerHTML = icon('check');
      b.addEventListener('click', () => setMany({ accent: ac.a, accent2: ac.b }));
      host.appendChild(b);
    });
  }
  function buildTintSwatches() {
    const host = $('#tintSwatches'); host.innerHTML = '';
    TINTS.forEach((c) => {
      const b = document.createElement('button');
      b.className = 'swatch'; b.type = 'button'; b.dataset.tint = c; b.style.background = c; b.title = c;
      b.addEventListener('click', () => setSetting('taskbar.tint', c));
      host.appendChild(b);
    });
  }
  function buildOvScenes() {
    const host = $('#ovScenes'); host.innerHTML = '';
    Scenes.SCENES.forEach((sc) => {
      const cols = sc.palettes[0].colors;
      const b = document.createElement('button');
      b.className = 'ov-scene'; b.type = 'button'; b.dataset.scene = sc.id;
      b.style.background = 'linear-gradient(140deg,' + cols[1] + ',' + cols[2] + ' 48%,' + cols[3] + ' 78%,' + cols[4] + ')';
      const s = document.createElement('span'); s.textContent = sc.name;
      b.appendChild(s);
      b.addEventListener('click', () => setMany({ wallpaper: { type: 'live', scene: sc.id, palette: 0 } }));
      host.appendChild(b);
    });
  }
  function buildSceneGrid() {
    const grid = $('#sceneGrid'); grid.innerHTML = '';
    Scenes.SCENES.forEach((sc) => {
      const tile = document.createElement('button');
      tile.className = 'scene-tile'; tile.type = 'button'; tile.dataset.scene = sc.id;
      const cv = document.createElement('canvas'); cv.dataset.scene = sc.id;
      const info = document.createElement('div'); info.className = 'sc-info';
      const nm = document.createElement('div'); nm.className = 'sc-name'; nm.textContent = sc.name;
      const tg = document.createElement('div'); tg.className = 'sc-tag'; tg.textContent = sc.tag;
      info.append(nm, tg);
      const chk = document.createElement('span'); chk.className = 'sc-check'; chk.innerHTML = icon('check');
      tile.append(cv, info, chk);
      tile.addEventListener('click', () => {
        const w = settings.wallpaper;
        if (w.scene !== sc.id) setMany({ wallpaper: { scene: sc.id, palette: 0, type: 'live' } });
        else if (w.type !== 'live') setMany({ wallpaper: { type: 'live' } });
      });
      grid.appendChild(tile);
    });
  }
  let thumbSig = '';
  function renderSceneThumbs(force) {
    if (!settings || activeTab !== 'wallpaper') return;
    const w = settings.wallpaper || {};
    const sig = (w.scene || '') + '|' + (Number(w.palette) || 0);
    if (!force && sig === thumbSig) return;
    thumbSig = sig;
    $$('#sceneGrid canvas').forEach((cv) => {
      const id = cv.dataset.scene;
      const sc = Scenes.sceneById[id];
      if (!sc) return;
      const palIdx = w.scene === id ? clamp(Number(w.palette) || 0, 0, sc.palettes.length - 1) : 0;
      let e = null;
      try {
        e = Scenes.createEngine(cv, { maxPixels: 60000, static: true });
        e.setConfig({ scene: id, palette: palIdx, speed: 1, intensity: 0.92, reactToMouse: false, motion: 'ultra' });
        const order = Scenes.SCENES.findIndex((s) => s.id === id);
        e.renderOnce(2.2 + order * 0.9);
      } catch (err) { console.warn('[thumbs]', err.message); }
      if (e) e.destroy();
    });
  }
  function renderPaletteRow() {
    const w = settings.wallpaper || {};
    const sc = Scenes.sceneById[w.scene] || Scenes.SCENES[0];
    const row = $('#paletteRow'); row.innerHTML = '';
    const cur = clamp(Number(w.palette) || 0, 0, sc.palettes.length - 1);
    sc.palettes.forEach((p, i) => {
      const b = document.createElement('button');
      b.className = 'pal' + (i === cur ? ' on' : ''); b.type = 'button'; b.title = p.name;
      p.colors.slice(1).forEach((c) => { const s = document.createElement('i'); s.style.background = c; b.appendChild(s); });
      b.addEventListener('click', () => setMany({ wallpaper: { palette: i, type: 'live' } }));
      row.appendChild(b);
    });
    const tag = $('#sceneTag');
    tag.innerHTML = icon('sparkles', 'sm');
    const sp = document.createElement('span'); sp.textContent = sc.name + ' — ' + sc.tag;
    tag.appendChild(sp);
  }

  // ---------- pins ----------
  let pinsSig = null;
  function renderPins(force) {
    if (!settings) return;
    const pinned = settings.pinned || [];
    const sig = pinned.join('|') + '|' + ((settings.taskbar && settings.taskbar.glassIcons === false) ? '0' : '1');
    if (!force && sig === pinsSig) return;
    pinsSig = sig;
    const list = $('#pinList'); list.innerHTML = '';
    $('#pinsCount').textContent = String(pinned.length);
    pinned.forEach((id) => {
      const chip = document.createElement('div'); chip.className = 'pin-chip';
      const img = document.createElement('img'); img.alt = '';
      const name = document.createElement('span');
      const known = dockItems.find((d) => d.id === id);
      name.textContent = (known && known.name) || PIN_NAMES[id] || String(id).replace(/^app:.*[\\/]/, '').replace(/\.lnk$/i, '');
      const x = document.createElement('button'); x.className = 'pin-x'; x.type = 'button'; x.title = 'Открепить'; x.innerHTML = icon('x');
      x.addEventListener('click', () => bridge.start.unpin(id));
      chip.append(img, name, x);
      list.appendChild(chip);
      const useGlass = !!(window.LumenGlass && window.LumenGlass.has(id) && id.indexOf('app:') !== 0 && (!settings.taskbar || settings.taskbar.glassIcons !== false));
      if (useGlass) { img.className = 'glass-ic'; img.src = window.LumenGlass.url(id); }
      else bridge.start.icon(id).then((url) => { if (url) img.src = url; else img.remove(); }).catch(() => img.remove());
    });
  }

  // ---------- custom wallpaper card ----------
  let customSig = null;
  function renderCustomWall(force) {
    if (!settings) return;
    const w = settings.wallpaper || {};
    const sig = (w.customImage || '') + '|' + (w.type || '') + '|' + (w.desktopLive ? 1 : 0);
    if (!force && sig === customSig) return;
    customSig = sig;
    const body = $('#customWallBody'); body.innerHTML = '';
    const pill = $('#customWallPill');
    if (!w.customImage) {
      pill.textContent = 'не выбрано'; pill.className = 'pill';
      const dz = document.createElement('div'); dz.className = 'cw-empty';
      const ic = document.createElement('div'); ic.className = 'cw-ic'; ic.innerHTML = icon('image');
      const b = document.createElement('b'); b.textContent = 'Свои обои вместо сцены';
      const s = document.createElement('span'); s.textContent = 'PNG, JPG, WEBP, GIF, MP4 или WEBM. Гифки и видео двигаются прямо на рабочем столе.';
      const btn = document.createElement('button'); btn.className = 'btn primary small'; btn.type = 'button';
      btn.innerHTML = icon('upload') + 'Выбрать файл';
      btn.addEventListener('click', chooseWallpaper);
      dz.append(ic, b, s, btn);
      body.appendChild(dz);
      return;
    }
    const grid = document.createElement('div'); grid.className = 'cw-grid';
    pill.textContent = w.type === 'image' ? 'фон Lumen' : 'сохранено'; pill.className = 'pill accent';
    const prev = document.createElement('div'); prev.className = 'cw-preview';
    const vid = isVideo(w.customImage);
    const img = document.createElement(vid ? 'video' : 'img');
    if (vid) { img.muted = true; img.loop = true; img.autoplay = true; } else img.alt = '';
    img.src = fileUrl(w.customImage);
    const badge = document.createElement('span'); badge.className = 'pill';
    badge.textContent = w.type === 'image' ? 'фон Lumen' : 'сохранено';
    prev.append(img, badge);
    const side = document.createElement('div'); side.className = 'cw-side';
    const t = document.createElement('div'); t.className = 'card-title sm'; t.textContent = 'Твои обои';
    const p = document.createElement('div'); p.className = 'cw-path'; p.textContent = w.customImage;
    const acts = document.createElement('div'); acts.className = 'cw-actions';
    if (w.type !== 'image') {
      const b1 = document.createElement('button'); b1.className = 'btn primary small'; b1.type = 'button';
      b1.innerHTML = icon('image') + 'Сделать фоном Lumen';
      b1.addEventListener('click', () => setSetting('wallpaper.type', 'image'));
      acts.appendChild(b1);
    }
    const b2 = document.createElement('button'); b2.className = 'btn small'; b2.type = 'button';
    b2.innerHTML = icon('monitor') + 'Поставить на рабочий стол';
    b2.addEventListener('click', applyNativeWall);
    const b3 = document.createElement('button'); b3.className = 'btn small'; b3.type = 'button';
    b3.innerHTML = icon('refresh-cw') + 'Вернуть родные обои';
    b3.addEventListener('click', restoreNativeWall);
    const b4 = document.createElement('button'); b4.className = 'btn small'; b4.type = 'button';
    b4.innerHTML = icon('upload') + 'Заменить';
    b4.addEventListener('click', chooseWallpaper);
    const b5 = document.createElement('button'); b5.className = 'btn small danger'; b5.type = 'button';
    b5.innerHTML = icon('trash-2') + 'Убрать';
    b5.addEventListener('click', () => { setMany({ wallpaper: { customImage: '', type: 'live' } }); toast('Свои обои убраны'); });
    acts.append(b2, b3, b4, b5);
    side.append(t, p, acts);
    grid.append(prev, side);
    body.appendChild(grid);
  }
  async function chooseWallpaper() {
    try {
      const res = await bridge.wallpaper.chooseImage();
      if (!res || res.canceled) return;
      if (!res.ok) { toast(res.error || 'Не удалось добавить обои', 'err'); return; }
      if (res.settings) adoptExternal(res.settings);
      else { const next = await bridge.settings.get(); adoptExternal(next); }
      customSig = null;
      applyAll();
      toast('Обои добавлены', 'ok');
    } catch (e) { toast('Ошибка: ' + e.message, 'err'); }
  }
  async function applyNativeWall() {
    try {
      await flushSaveNow();
      if (settings.wallpaper.type !== 'image') { setMany({ wallpaper: { type: 'image' } }); await flushSaveNow(); }
      const res = await bridge.wallpaper.applyNative();
      if (res && res.live) { const next = await bridge.settings.get(); if (next) adoptExternal(next); }
      if (res && res.ok) toast('Обои рабочего стола обновлены', 'ok');
      else toast((res && res.error) || 'Windows не приняла смену обоев', 'err');
    } catch (e) { toast('Ошибка: ' + e.message, 'err'); }
  }
  async function restoreNativeWall() {
    try {
      const res = await bridge.wallpaper.restoreNative();
      if (res && res.ok) toast('Родные обои Windows возвращены', 'ok');
      else toast((res && res.error) || 'Не удалось вернуть обои', 'err');
    } catch (e) { toast('Ошибка: ' + e.message, 'err'); }
  }

  // ---------- derived UI sync ----------
  let lastSceneSig = '';
  function setStat(id, text) {
    const el = document.getElementById(id);
    if (!el || el._src === text) return;
    el._src = text;
    el.textContent = text;
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  }
  function syncDerivedUI() {
    if (!settings) return;
    const w = settings.wallpaper || {}; const t = settings.taskbar || {};
    const sc = Scenes.sceneById[w.scene] || Scenes.SCENES[0];
    const pal = sc.palettes[clamp(Number(w.palette) || 0, 0, sc.palettes.length - 1)];
    const $id = (id) => document.getElementById(id);
    setStat('statScene', sc.name);
    setStat('statSceneSub', pal.name);
    setStat('statDock', t.mode === 'full' ? 'Во всю ширину' : 'Парящая капсула');
    setStat('statDockSub', (t.position === 'top' ? 'сверху' : 'снизу') + ' · ' + (t.enabled ? (t.autoHide ? 'авто-скрытие' : 'видна всегда') : 'выключена'));
    setStat('ovChipScene', sc.name + ' · ' + pal.name);

    const dockH = Math.round(Number(t.height) || 74) + 20;
    const top = t.position === 'top';
    const dd = $id('deskDock'); dd.style.height = dockH + 'px'; dd.classList.toggle('pos-top', top);
    $id('deskMock').classList.toggle('dock-off', !t.enabled);
    const sd = $id('stageDock'); sd.style.height = dockH + 'px'; sd.classList.toggle('pos-top', top);
    $id('tbPreviewPill').textContent = (t.mode === 'full' ? 'Во всю ширину' : 'Парящая') + ' · ' + (top ? 'сверху' : 'снизу') + (t.autoHide ? ' · авто' : '');

    $$('#accentPresets .acc-btn').forEach((b) => {
      b.classList.toggle('on', b.dataset.a.toLowerCase() === String(settings.accent).toLowerCase() && b.dataset.b.toLowerCase() === String(settings.accent2).toLowerCase());
    });
    $$('#tintSwatches .swatch').forEach((s) => s.classList.toggle('on', s.dataset.tint.toLowerCase() === String(t.tint).toLowerCase()));

    const sig = sc.id + '|' + (Number(w.palette) || 0) + '|' + (w.type || '');
    if (sig !== lastSceneSig) {
      lastSceneSig = sig;
      $$('#sceneGrid .scene-tile').forEach((tile) => tile.classList.toggle('on', tile.dataset.scene === sc.id && w.type !== 'image'));
      $$('#ovScenes .ov-scene').forEach((tile) => tile.classList.toggle('on', tile.dataset.scene === sc.id));
      renderPaletteRow();
      renderSceneThumbs(false);
    }
    renderPins(false);
    renderCustomWall(false);
    syncResSize();
    syncFlowInfo();
  }

  function syncFlowInfo() {
    const el = $('#fpsInfo');
    if (!el || !settings) return;
    const w = settings.wallpaper || {};
    const fl = wallpaperState && wallpaperState.flow;
    let txt = w.fps === 'max' ? 'частота монитора' : (Number(w.fps) || 30) + ' к/с';
    if (fl && fl.paused) txt += ' · пауза';
    else if (fl && fl.reason === 'studio') txt += ' · студия';
    if (settings.effects && settings.effects.powerSave) txt = 'эко · ' + txt;
    if (el._src !== txt) { el._src = txt; el.textContent = txt; }
  }

  function syncResSize() {
    const el = $('#resSize');
    if (!el || !settings) return;
    const res = String((settings.wallpaper && settings.wallpaper.resolution) || '720');
    const dpr = window.devicePixelRatio || 1;
    const sw = Math.round(((window.screen && window.screen.width) || 1920) * dpr);
    const sh = Math.round(((window.screen && window.screen.height) || 1080) * dpr);
    let w, h;
    if (res === 'native') { w = sw; h = sh; }
    else { h = Math.min(parseInt(res, 10) || 720, sh); w = Math.round(h * sw / Math.max(1, sh)); }
    const txt = w + '×' + h + ' px' + (res === 'native' ? ' · нативно' : '');
    if (el.textContent !== txt) el.textContent = txt;
  }

  // ---------- media ----------
  function mediaPos() {
    let p = media.pos || 0;
    if (media.has && media.status === 'playing') p += clamp(Date.now() - (media.ts || Date.now()), 0, 5000);
    if (media.dur > 0) p = Math.min(media.dur, p);
    return Math.max(0, p);
  }
  function updateMediaUI() {
    const playing = !!media.has && media.status === 'playing';
    const title = media.has ? (media.title || 'Без названия') : 'Ничего не играет';
    const sub = media.has ? (media.artist || media.album || media.app || 'Неизвестный исполнитель') : 'Включи музыку в любом плеере';

    const tbTrack = $('#tbTrack'); if (tbTrack) tbTrack.textContent = media.has ? (media.title || 'Без названия') : 'Плеер';
    const tbEq = $('#tbEq'); if (tbEq) tbEq.classList.toggle('playing', playing);

    const snTitle = $('#snTitle'), snArtist = $('#snArtist');
    if (snTitle) snTitle.textContent = title;
    if (snArtist) snArtist.textContent = sub;
    const snWrap = $('#snArtWrap'), snArt = $('#snArt');
    if (snWrap && snArt) {
      if (media.has && media.artUrl) {
        if (lastSideArt !== media.artUrl) { lastSideArt = media.artUrl; snArt.src = media.artUrl; }
        snWrap.classList.add('has-art');
      } else { snWrap.classList.remove('has-art'); }
    }
    const snPlay = $('#snPlay');
    if (snPlay) {
      snPlay.innerHTML = playing ? PAUSE_SVG : PLAY_SVG;
      snPlay.classList.toggle('idle', !media.has);
      snPlay.title = playing ? 'Пауза' : 'Плей';
    }

    const mTitle = $('#musicNowTitle'), mArtist = $('#musicNowArtist');
    if (mTitle) mTitle.textContent = title;
    if (mArtist) mArtist.textContent = media.has ? ([media.artist, media.album].filter(Boolean).join(' · ') || sub) : 'Включи трек в любимом плеере';
    const mArt = $('#musicNowArt');
    if (mArt) {
      let mImg = mArt.querySelector('img');
      if (media.has && media.artUrl) {
        if (!mImg) { mImg = document.createElement('img'); mImg.alt = ''; mArt.appendChild(mImg); }
        if (lastNowArt !== media.artUrl) { lastNowArt = media.artUrl; mImg.src = media.artUrl; }
        mArt.classList.add('has-art');
      } else mArt.classList.remove('has-art');
    }
    const mPlay = $('#musicPlay');
    if (mPlay) {
      mPlay.innerHTML = icon(playing ? 'pause' : 'play');
      mPlay.title = playing ? 'Пауза' : 'Плей';
    }
    ['musicPrev', 'musicPlay', 'musicNext'].forEach((id) => { const b = document.getElementById(id); if (b) b.disabled = !media.has; });
    const mTime = $('#musicTime');
    if (mTime) mTime.textContent = fmtTime(Math.round(mediaPos() / 1000)) + ' / ' + fmtTime(Math.ceil((media.dur || 0) / 1000));
  }
  async function handleMedia(s) {
    if (!s) return;
    media = s;
    Extras.setMedia(s);
    updateMediaUI();
    const key = s.has ? (s.art || '') : '';
    if (key) {
      if (mediaArtKey !== key) {
        mediaArtKey = key; mediaArtData = '';
        try { mediaArtData = (await bridge.media.art(key)) || ''; } catch { mediaArtData = ''; }
      }
    } else { mediaArtKey = ''; mediaArtData = ''; }
    mediaOut = Object.assign({}, s, { artData: s.has && mediaArtKey === key ? mediaArtData : '' });
    pushAll('np');
    pushAll('dock');
    renderStatus();
  }

  // ---------- status ----------
  function renderSysRows(host, rows) {
    if (!host) return;
    host.innerHTML = '';
    rows.forEach((r) => {
      const el = document.createElement('div'); el.className = 'sys-row';
      const ic = document.createElement('span'); ic.innerHTML = icon(r.ic, 'sm');
      const icSvg = ic.firstElementChild; if (icSvg) el.appendChild(icSvg);
      const lbl = document.createElement('span'); lbl.className = 'lbl'; lbl.textContent = r.label;
      const st = document.createElement('span'); st.className = 'st ' + (r.cls || ''); st.textContent = r.val; st.title = r.val;
      el.append(lbl, st);
      host.appendChild(el);
    });
  }
  function renderStatus() {
    if (!settings) return;
    const st = sysStatus || {};
    const wall = (st.wallpaper && (st.wallpaper.mode || st.wallpaper.error)) ? st.wallpaper : wallpaperState;
    const la = cursorState && cursorState.lastApplied;
    const fake = !!(st.fakeMedia || (settings.media && settings.media.demoMode));
    const mediaOk = fake || !!(st.media && st.media.bridgeOk);
    const t = settings.taskbar;
    const dockVal = st.dockHelperReady ? 'работает' : (st.dockHelperMode === 'fallback' ? 'резервный режим' : (t.enabled ? 'запускается' : 'выключена'));
    const dockCls = st.dockHelperReady ? '' : (st.dockHelperMode === 'fallback' ? 'warn' : 'off');
    const wallVal = wall.attached ? 'на рабочем столе' : (wall.mode === 'test' ? 'тест-режим' : (wall.error ? 'ошибка' : (settings.wallpaper.desktopLive ? 'не встроены' : 'выключены')));
    const wallCls = wall.attached || wall.mode === 'test' ? '' : (wall.error ? 'warn' : 'off');
    const mediaVal = fake ? 'демо-треки' : (mediaOk ? 'SMTC подключён' : 'ждёт сессию');
    const cursorVal = la ? la.name : 'исходные Windows';

    const side = $('#sideStatus'), sideText = $('#sideStatusText');
    if (side && sideText) {
      side.classList.toggle('warn', !st.helperOk);
      sideText.textContent = !st.helperOk ? 'Хелпер недоступен — часть функций ограничена' : (t.enabled ? (st.dockHelperReady ? 'Lumen активен · своя панель задач' : 'Lumen активен · панель запускается') : 'Lumen активен');
    }
    const ovRows = [
      { ic: 'panel-bottom', label: 'Своя панель задач', val: dockVal, cls: dockCls },
      { ic: 'image', label: 'Живые обои', val: wallVal, cls: wallCls },
      { ic: 'radio', label: 'Медиа-мост', val: mediaVal, cls: mediaOk ? '' : 'warn' },
      { ic: 'mouse-pointer-2', label: 'Курсоры', val: cursorVal, cls: '' }
    ];
    renderSysRows($('#ovSysRows'), ovRows);
    const sysPill = $('#ovSysPill');
    if (sysPill) { sysPill.className = 'pill ' + (st.helperOk ? 'good' : 'warn'); sysPill.innerHTML = '<span class="dot"></span>' + (st.helperOk ? 'OK' : '!'); }

    renderSysRows($('#setSysRows'), [
      { ic: 'cpu', label: 'Native Helper', val: st.helperOk ? 'доступен' : 'не найден', cls: st.helperOk ? '' : 'warn' },
      { ic: 'panel-bottom', label: 'Своя панель задач', val: dockVal, cls: dockCls },
      { ic: 'image', label: 'Живые обои', val: wall.attached ? 'на рабочем столе' : (wall.mode === 'test' ? 'тест-режим' : (wall.error || 'выключены')), cls: wallCls },
      { ic: 'radio', label: 'Медиа-мост', val: fake ? 'демо-треки' : (mediaOk ? 'SMTC подключён' : (st.media && st.media.error ? 'ошибка: ' + st.media.error : 'ждёт медиа-сессию')), cls: mediaOk ? '' : 'warn' },
      { ic: 'mouse-pointer-2', label: 'Курсоры', val: la ? 'набор «' + la.name + '»' : 'исходные Windows', cls: '' },
      { ic: 'folder', label: 'Папка данных', val: st.dataDir || '—', cls: 'off' },
      { ic: 'badge-check', label: 'Версия', val: 'v' + (st.version || appInfo.version || '1.0.0') + (st.fakeMedia ? ' · тест' : ''), cls: 'off' }
    ]);

    const wp = $('#wallDeskPill'), wt = $('#wallDeskText'), wh = $('#wallDeskHint');
    if (wp && wt) {
      let txt = 'Выключены на рабочем столе', cls = 'pill';
      if (wall.mode === 'test') { txt = 'Тест-режим: встраивание отключено'; cls = 'pill warn'; }
      else if (wall.attached) { txt = 'Живые обои на рабочем столе'; cls = 'pill good'; }
      else if (wall.error) { txt = 'Ошибка встраивания'; cls = 'pill warn'; }
      else if (settings.wallpaper.desktopLive) { txt = 'Ожидание встраивания…'; }
      wp.className = cls; wt.textContent = txt;
    }
    if (wh) {
      wh.innerHTML = '';
      const ic = document.createElement('span'); ic.innerHTML = icon(wall.error ? 'triangle-alert' : 'info', 'sm');
      if (ic.firstElementChild) wh.appendChild(ic.firstElementChild);
      const sp = document.createElement('span');
      sp.textContent = wall.error ? wall.error : 'Фон студии всегда следует за выбранной сценой или своим фото. На рабочем столе живые обои встраиваются за иконки.';
      wh.appendChild(sp);
    }

    const ms = $('#mediaSourcePill'), mt = $('#mediaSourceText');
    if (ms && mt) {
      if (settings.media.demoMode) { mt.textContent = 'Демо-режим: встроенные треки'; ms.className = 'pill accent'; }
      else if (mediaOk) { mt.textContent = 'SMTC подключён'; ms.className = 'pill good'; }
      else if (st.media && st.media.error) { mt.textContent = 'Источник недоступен'; ms.className = 'pill warn'; }
      else { mt.textContent = 'Ждём медиа-сессию'; ms.className = 'pill warn'; }
    }
    // titlebar/version labels
    const ver = 'v' + (appInfo.version || '1.0.0');
    const tbVer = $('#tbVer'), aboutVer = $('#aboutVer');
    if (tbVer) tbVer.textContent = ver;
    if (aboutVer) aboutVer.textContent = ver;
    syncUpdateUI();
  }
  async function refreshStatus() {
    try { sysStatus = await bridge.sys.status(); } catch { return; }
    if (sysStatus && sysStatus.wallpaper) wallpaperState = sysStatus.wallpaper;
    if (sysStatus && sysStatus.update) updateState = sysStatus.update;
    renderStatus();
  }

  // ---------- updater ----------
  function fmtMB(bytes) { return (Math.max(0, Number(bytes) || 0) / 1048576).toFixed(1) + ' МБ'; }
  function syncUpdateUI() {
    const st = updateState || {};
    const cur = 'v' + (appInfo.version || '1.0.0');
    const status = st.status || 'idle';
    const pill = $('#updPill'), pillTxt = $('#updPillText'), info = $('#updInfo'), notes = $('#updNotes');
    const checkBtn = $('#updCheck'), dlBtn = $('#updDownload'), instBtn = $('#updInstall');
    const wrap = $('#updProgressWrap'), bar = $('#updProgressBar');
    const feedInput = $('#updFeed');
    const feedVal = (settings && settings.general && settings.general.updateFeed) || '';
    if (feedInput && document.activeElement !== feedInput && feedInput.value !== feedVal) feedInput.value = feedVal;
    let pillClass = 'pill', pillText = 'Не проверялось', infoText = 'Установлена версия ' + cur, notesText = '';
    let showCheck = true, showDl = false, showInst = false, checkDisabled = false, progress = -1;
    switch (status) {
      case 'checking':
        pillClass = 'pill accent'; pillText = 'Проверка…'; infoText = 'Проверяем источник обновлений…'; checkDisabled = true;
        break;
      case 'available':
        pillClass = 'pill accent'; pillText = 'Доступно v' + st.version;
        infoText = 'Доступна версия v' + st.version + (st.size ? ' · ' + fmtMB(st.size) : '') + '. Установлена ' + cur + '.';
        notesText = st.notes || ''; showDl = true;
        break;
      case 'downloading':
        pillClass = 'pill accent'; pillText = 'Загрузка ' + Math.round((st.progress || 0) * 100) + '%';
        infoText = 'Скачиваем v' + (st.version || '') + ' · ' + fmtMB(st.received) + ' из ' + fmtMB(st.size);
        checkDisabled = true; showDl = true; progress = Math.round((st.progress || 0) * 100);
        break;
      case 'ready':
        pillClass = 'pill good'; pillText = 'Готово к установке';
        infoText = 'Версия v' + st.version + ' скачана (' + fmtMB(st.size) + '). Установится при выходе из Lumen или по кнопке — установщик сам перезапустит Lumen.';
        notesText = st.notes || ''; showInst = true; progress = 100;
        break;
      case 'installing':
        pillClass = 'pill accent'; pillText = 'Установка…';
        infoText = 'Запускаем установщик v' + (st.version || '') + '…'; checkDisabled = true; showInst = true;
        break;
      case 'up-to-date':
        pillClass = 'pill good'; pillText = 'Актуальная версия';
        infoText = 'Установлена последняя версия ' + cur + (st.checkedAt ? ' · проверено ' + new Date(st.checkedAt).toLocaleTimeString(I18N.locale(), { hour: '2-digit', minute: '2-digit' }) : '') + '.';
        notesText = st.notes || '';
        break;
      case 'error':
        pillClass = 'pill warn'; pillText = 'Ошибка';
        infoText = st.error || 'Не удалось проверить обновления';
        notesText = st.notes || '';
        break;
      default:
        pillText = feedVal ? 'Не проверялось' : 'Источник не задан';
        infoText = 'Установлена версия ' + cur + (feedVal ? '' : '. Укажи ссылку на latest.json или GitHub-релиз, чтобы включить автообновление.');
    }
    if (pill) pill.className = pillClass;
    if (pillTxt) pillTxt.textContent = pillText;
    if (info) info.textContent = infoText;
    if (notes) notes.textContent = notesText;
    if (checkBtn) { checkBtn.hidden = !showCheck; checkBtn.disabled = checkDisabled; }
    if (dlBtn) { dlBtn.hidden = !showDl; dlBtn.disabled = status === 'downloading' || checkDisabled; dlBtn.innerHTML = icon('download') + (status === 'downloading' ? 'Загрузка ' + Math.round((st.progress || 0) * 100) + '%' : (status === 'ready' ? 'Скачано' : 'Скачать' + (st.version ? ' v' + st.version : ''))); }
    if (instBtn) { instBtn.hidden = !showInst; instBtn.disabled = status === 'installing'; instBtn.innerHTML = icon('rocket') + (status === 'installing' ? 'Установка…' : 'Установить и перезапустить'); }
    if (wrap) wrap.classList.toggle('on', progress >= 0);
    if (bar) bar.style.width = Math.max(0, Math.min(100, progress >= 0 ? progress : 0)) + '%';
  }
  async function doUpdateCheck() {
    try {
      updateState = Object.assign({}, updateState || {}, { status: 'checking', error: '' });
      syncUpdateUI();
      const r = await bridge.update.check();
      if (r && r.state) updateState = r.state;
      if (r && r.state && r.state.status === 'available') toast('Доступно обновление v' + r.state.version, 'ok');
      else if (r && r.state && r.state.status === 'up-to-date') toast('Установлена последняя версия', 'ok', 1800);
      else if (r && r.state && r.state.status === 'error') toast(r.state.error || 'Не удалось проверить обновления', 'err');
      else if (r && r.state && r.state.status === 'idle') toast('Сначала укажи источник обновлений', 'err');
      syncUpdateUI();
    } catch (e) { toast('Ошибка проверки: ' + e.message, 'err'); }
  }
  async function doUpdateDownload() {
    try {
      const r = await bridge.update.download();
      if (r && r.state) updateState = r.state;
      if (r && r.ok) toast('Обновление v' + (updateState.version || '') + ' скачано', 'ok');
      else toast((r && r.state && r.state.error) || 'Не удалось скачать обновление', 'err');
      syncUpdateUI();
    } catch (e) { toast('Ошибка загрузки: ' + e.message, 'err'); }
  }
  async function doUpdateInstall() {
    try {
      await flushSaveNow();
      const r = await bridge.update.install();
      if (!r || !r.ok) { toast((r && r.error) || 'Установщик недоступен', 'err'); return; }
      updateState = Object.assign({}, updateState || {}, { status: 'installing' });
      syncUpdateUI();
      if (r.dryRun) { toast('Установщик запущен (тест): ' + (r.args || []).join(' '), 'ok', 2600); return; }
      toast('Установщик запущен — Lumen перезапустится', 'ok', 2600);
      setTimeout(() => { try { bridge.app.quit(); } catch {} }, 450);
    } catch (e) { toast('Ошибка установки: ' + e.message, 'err'); }
  }
  async function saveUpdateFeed() {
    const inp = $('#updFeed'); if (!inp) return;
    let raw = String(inp.value || '').trim().replace(/^"|"$/g, '');
    const gh = /^(?:https?:\/\/github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(raw);
    if (gh) { raw = 'https://api.github.com/repos/' + gh[1] + '/' + gh[2] + '/releases/latest'; inp.value = raw; }
    if (raw && !/^(https?:\/\/\S+|[a-z]:\\.+\.json|\\\\.+\.json)$/i.test(raw)) { toast('Нужна ссылка http(s), автор/проект с GitHub или файл .json', 'err'); return; }
    setMany({ general: { updateFeed: raw } });
    await flushSaveNow();
    if (raw) { toast('Источник обновлений сохранён', 'ok', 1600); await doUpdateCheck(); }
    else { updateState = Object.assign({}, updateState || {}, { status: 'idle', error: '', version: '', notes: '', url: '', file: '', progress: 0 }); syncUpdateUI(); toast('Источник обновлений очищен'); }
  }

  // ---------- cursors: schemes ----------
  let appliedSchemeId = '';
  function buildSchemeCards() {
    const grid = $('#schemeGrid'); grid.innerHTML = '';
    const layout = [['Arrow', 64, 104, 66], ['Hand', 46, 82, 50], ['IBeam', 36, 74, 40], ['Wait', 40, 80, 44]];
    Cursors.SCHEMES.forEach((sc) => {
      const card = document.createElement('div');
      card.className = 'scheme-card'; card.dataset.scheme = sc.id; card.tabIndex = 0; card.setAttribute('role', 'button');
      const prev = document.createElement('div'); prev.className = 'sc-previews';
      layout.forEach(([role, w, h, cw]) => {
        const cell = document.createElement('div'); cell.className = 'sc-cell'; cell.style.width = w + 'px'; cell.style.height = h + 'px';
        const cv = document.createElement('canvas'); cell.appendChild(cv); prev.appendChild(cell);
        try { Cursors.preview(cv, sc.id, role, cw); } catch (e) { /* noop */ }
      });
      const nm = document.createElement('div'); nm.className = 'sc-name'; nm.textContent = sc.name;
      const ds = document.createElement('div'); ds.className = 'sc-desc'; ds.textContent = sc.desc;
      const foot = document.createElement('div'); foot.className = 'sc-foot';
      const sw = document.createElement('div'); sw.className = 'sc-swatch'; sw.style.background = sc.swatch;
      const st = document.createElement('span'); st.className = 'sc-state';
      foot.append(sw, st);
      const busy = document.createElement('div'); busy.className = 'sc-busy'; busy.innerHTML = icon('refresh-cw');
      card.append(prev, nm, ds, foot, busy);
      const apply = () => applyScheme(sc.id, card);
      card.addEventListener('click', apply);
      card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); apply(); } });
      grid.appendChild(card);
    });
  }
  // payloads are computed once per scheme and reused, so clicking a card goes straight to the system apply
  const payloadCache = new Map();
  function getPayload(id) {
    if (!payloadCache.has(id)) payloadCache.set(id, Cursors.buildPayload(id));
    return payloadCache.get(id);
  }
  function warmPayloads() {
    const ids = Cursors.SCHEMES.map((s) => s.id).filter((id) => !payloadCache.has(id));
    let i = 0;
    const step = () => {
      if (i >= ids.length) return;
      try { getPayload(ids[i++]); } catch { /* ignore */ }
      setTimeout(step, 25);
    };
    setTimeout(step, 150);
  }

  // instant CSS skin: every Lumen window switches cursor on the same frame the card is clicked
  let lastSkinCss = null;
  function applySkinStyle(css) {
    const next = css || '';
    if (next === lastSkinCss) return;
    lastSkinCss = next;
    let st = document.getElementById('skinStyle');
    if (!next) { if (st) st.remove(); } else {
      if (!st) { st = document.createElement('style'); st.id = 'skinStyle'; document.head.appendChild(st); }
      st.textContent = next;
    }
    try { bridge.cursor.setSkin(next).catch(() => {}); } catch { /* ignore */ }
  }
  function buildSkinCss(map) {
    const cur = (role) => {
      const bm = map[role] || map.Arrow;
      return bm ? 'url("' + bm.dataUrl + '") ' + bm.hotspotX + ' ' + bm.hotspotY : '';
    };
    const arrow = cur('Arrow'), hand = cur('Hand'), text = cur('IBeam');
    if (!arrow) return '';
    const skip = ':not(.tz-arrow):not(.tz-hand):not(.tz-text):not(.tz-wait)';
    const sel = (list) => list.map((s) => 'body ' + s + skip).join(', ');
    let css = 'html, body, body *' + skip + ' { cursor: ' + arrow + ', auto !important; }\n';
    css += sel(['a', 'button', '[role="button"]', '[role="link"]', '.btn', '.nav-item', '.scheme-card', '.scene-tile', '.seg button', '.ed-tool', '.pal', '.acc-btn', '.swatch', '.ed-pal', '.ov-scene', '.pin-x', 'label.switch', '.tb-btn', 'select', 'summary', '.input', '.modal-backdrop button', '.upd-feed-row button']) + ' { cursor: ' + hand + ', pointer !important; }\n';
    css += sel(['input[type="text"]', 'input[type="search"]', 'input[type="url"]', 'input[type="number"]', 'input[type="password"]', 'input[type="email"]', 'input:not([type])', 'textarea', '[contenteditable="true"]']) + ' { cursor: ' + text + ', text !important; }\n';
    css += sel(['input[type="range"]', 'input[type="color"]', 'input[type="checkbox"]', 'input[type="radio"]']) + ' { cursor: ' + hand + ', pointer !important; }\n';
    return css;
  }
  function skinMapFor(schemeId) {
    const map = {};
    if (schemeId === 'custom') {
      const b = customCursorBitmap(grid, 32, true);
      if (b) { map.Arrow = b; map.Hand = b; }
      map.IBeam = schemeBitmap(baseSchemeId(), 'IBeam', 32);
    } else {
      map.Arrow = schemeBitmap(schemeId, 'Arrow', 32);
      map.Hand = schemeBitmap(schemeId, 'Hand', 32);
      map.IBeam = schemeBitmap(schemeId, 'IBeam', 32);
    }
    return map;
  }
  function applySkinFor(schemeId) {
    if (!schemeId) { applySkinStyle(''); return; }
    applySkinStyle(buildSkinCss(skinMapFor(schemeId)));
  }
  function syncSkinFromState() {
    const la = cursorState && cursorState.lastApplied;
    if (la && la.schemeId && (la.schemeId !== 'custom' || hasDrawing())) applySkinFor(la.schemeId);
    else applySkinStyle('');
  }

  async function applyScheme(id, card) {
    if (card) card.classList.add('busy');
    const sc = Cursors.byId[id];
    const prevState = cursorState;
    // optimistic: card, status and every Lumen window update before the system helper answers
    cursorState = { lastApplied: { schemeId: id, name: sc ? sc.name : id, roles: [], at: Date.now(), pending: true } };
    appliedSchemeId = id;
    syncCursorUI();
    applySkinFor(id);
    updateTestCursors();
    try {
      const payload = getPayload(id);
      const res = await bridge.cursor.applyScheme(payload);
      if (res && res.ok) {
        toast('Курсор «' + (sc ? sc.name : id) + '» применён', 'ok');
        setMany({ cursor: { scheme: id } });
      } else {
        cursorState = prevState;
        syncCursorUI(); syncSkinFromState(); updateTestCursors();
        toast((res && res.error) || 'Не удалось применить курсор', 'err');
      }
    } catch (e) {
      cursorState = prevState;
      syncCursorUI(); syncSkinFromState(); updateTestCursors();
      toast('Ошибка: ' + e.message, 'err');
    }
    if (card) card.classList.remove('busy');
    await syncCursorState();
  }
  async function syncCursorState() {
    try { cursorState = (await bridge.cursor.state()) || { lastApplied: null }; } catch { /* keep */ }
    syncCursorUI();
    syncSkinFromState();
    updateTestCursors();
  }
  function syncCursorUI() {
    if (!settings) return;
    const la = cursorState && cursorState.lastApplied;
    appliedSchemeId = la ? (la.schemeId || '') : '';
    const pill = $('#cursorActivePill'), txt = $('#cursorActiveText');
    if (txt) txt.textContent = la ? ('Активен: ' + la.name) : 'Исходные курсоры Windows';
    if (pill) { pill.className = 'pill' + (la ? ' good' : ''); }
    $$('#schemeGrid .scheme-card').forEach((c) => {
      const on = !!la && la.schemeId === c.dataset.scheme;
      c.classList.toggle('on', on);
      const st = c.querySelector('.sc-state');
      if (st) st.innerHTML = (on ? icon('badge-check', 'sm') : icon('mouse-pointer-click', 'sm')) + (on ? 'Активен' : 'Применить');
    });
    const edOn = !!la && la.schemeId === 'custom';
    const edBtn = $('#edApply');
    if (edBtn) {
      edBtn.classList.toggle('primary', !edOn);
      edBtn.classList.toggle('accent-soft', edOn);
      edBtn.innerHTML = edOn ? (icon('badge-check') + 'Мой курсор активен') : (icon('check') + 'Применить мой курсор');
    }
    const sc = Cursors.byId[settings.cursor.scheme];
    setStat('statCursor', la ? la.name : (sc ? sc.name : 'Исходный'));
    setStat('statCursorSub', la ? 'активен в системе' : 'набор Lumen');
  }
  async function applyCustomCursor() {
    if (!hasDrawing()) { toast('Сначала нарисуй что-нибудь на холсте', 'err'); return; }
    const btn = $('#edApply'); if (btn) btn.disabled = true;
    const prevState = cursorState;
    try {
      await flushSaveNow();
      const payload = buildCustomPayload();
      cursorState = { lastApplied: { schemeId: 'custom', name: 'Мой курсор', roles: [], at: Date.now(), pending: true } };
      appliedSchemeId = 'custom';
      syncCursorUI();
      applySkinFor('custom');
      updateTestCursors();
      const res = await bridge.cursor.applyScheme(payload);
      if (res && res.ok) { toast('Твой курсор применён к системе', 'ok'); setMany({ cursor: { scheme: 'custom' } }); }
      else {
        cursorState = prevState;
        syncCursorUI(); syncSkinFromState(); updateTestCursors();
        toast((res && res.error) || 'Не удалось применить курсор', 'err');
      }
    } catch (e) {
      cursorState = prevState;
      syncCursorUI(); syncSkinFromState(); updateTestCursors();
      toast('Ошибка: ' + e.message, 'err');
    }
    if (btn) btn.disabled = false;
    await syncCursorState();
  }
  async function restoreCursors() {
    try {
      const res = await bridge.cursor.restore();
      await syncCursorState();
      if (res && res.ok) toast('Исходные курсоры Windows возвращены', 'ok');
      else toast((res && res.error) || 'Не удалось вернуть курсоры', 'err');
    } catch (e) { toast('Ошибка: ' + e.message, 'err'); }
  }

  // ---------- cursor test zone ----------
  function schemeBitmap(schemeId, role, size) {
    const c = document.createElement('canvas'); c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    Cursors.drawRole(ctx, schemeId, role, size);
    const hs = Cursors.hotspotFor(schemeId, role, size);
    return { dataUrl: c.toDataURL('image/png'), hotspotX: hs[0], hotspotY: hs[1] };
  }
  function baseSchemeId() {
    const s = settings && settings.cursor && settings.cursor.scheme;
    return Cursors.byId[s] ? s : 'liquid-glass';
  }
  function updateTestCursors() {
    if (!settings) return;
    const zone = $('#testZone'); if (!zone) return;
    const customOn = appliedSchemeId === 'custom';
    const sid = baseSchemeId();
    const mk = (role, useCustom) => {
      let bm = null;
      if (useCustom && customOn) {
        const b = customCursorBitmap(grid, 32, true);
        if (b) bm = b;
      }
      if (!bm) bm = schemeBitmap(sid, role, 32);
      return 'url("' + bm.dataUrl + '") ' + bm.hotspotX + ' ' + bm.hotspotY + ', auto';
    };
    const arrow = zone.querySelector('.tz-arrow'), hand = zone.querySelector('.tz-hand'), text = zone.querySelector('.tz-text'), wait = zone.querySelector('.tz-wait');
    if (arrow) arrow.style.cursor = mk('Arrow', true);
    if (hand) hand.style.cursor = mk('Hand', true);
    if (text) text.style.cursor = mk('IBeam', false);
    if (wait) wait.style.cursor = mk('Wait', false);
  }

  // ---------- cursor editor ----------
  let grid = new Array(32 * 32).fill('');
  let edTool = 'brush';
  let edBrush = '#8b7cff';
  let edShowGrid = true;
  let painting = false;
  let lastCell = null;
  const undoStack = [];
  const redoStack = [];
  let editorSaveTimer = null;

  function normHex(c) { return typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c) ? c.toLowerCase() : ''; }
  function mixHex(a, b, t) {
    const A = hexToRgb(a), B = hexToRgb(b);
    const m = Math.max(0, Math.min(1, t));
    return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * m).toString(16).padStart(2, '0')).join('');
  }
  function templateArrow() {
    const a = normHex(settings.accent) || '#8b7cff', b = normHex(settings.accent2) || '#3fe0ff';
    const g = new Array(32 * 32).fill('');
    const rows = Cursors.PIXEL_ARROW;
    for (let y = 0; y < rows.length; y++) {
      for (let x = 0; x < rows[y].length; x++) {
        const ch = rows[y][x];
        if (ch === '.') continue;
        const c = ch === '#' ? '#0b0e20' : mixHex(a, b, clamp((x + y) / 22, 0, 1));
        for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) g[(y * 2 + dy) * 32 + (x * 2 + dx)] = c;
      }
    }
    return g;
  }
  function encodeGrid() {
    const uniq = [];
    grid.forEach((c) => { if (c && uniq.indexOf(c) < 0 && uniq.length < 15) uniq.push(c); });
    const rows = [];
    for (let y = 0; y < 32; y++) {
      let row = '';
      for (let x = 0; x < 32; x++) {
        const c = grid[y * 32 + x];
        const i = c ? uniq.indexOf(c) : -1;
        row += i >= 0 ? i.toString(16) : '.';
      }
      rows.push(row);
    }
    return { customGrid: rows.join('\n'), customColors: uniq };
  }
  function decodeGrid(str, colors) {
    const g = new Array(32 * 32).fill('');
    if (!str || !Array.isArray(colors)) return g;
    const rows = String(str).split(/\r?\n/);
    for (let y = 0; y < 32 && y < rows.length; y++) {
      const row = rows[y];
      for (let x = 0; x < 32 && x < row.length; x++) {
        const ch = row[x];
        if (ch === '.' || ch === ' ') continue;
        const i = parseInt(ch, 16);
        if (Number.isFinite(i) && i >= 0 && i < colors.length) {
          const c = normHex(colors[i]);
          if (c) g[y * 32 + x] = c;
        }
      }
    }
    return g;
  }
  function hasDrawing() { for (let i = 0; i < grid.length; i++) if (grid[i]) return true; return false; }
  function reloadEditorFromSettings(autoPersist) {
    if (!settings) return;
    const c = settings.cursor || {};
    if (c.customGrid) {
      grid = decodeGrid(c.customGrid, c.customColors || []);
      if (!hasDrawing()) grid = templateArrow();
    } else {
      grid = templateArrow();
      if (autoPersist) persistEditor();
    }
    undoStack.length = 0; redoStack.length = 0;
    updateEditorButtons();
    drawEditor();
  }
  function persistEditor() {
    scheduleLiveApply();
    clearTimeout(editorSaveTimer);
    editorSaveTimer = setTimeout(() => {
      if (!settings) return;
      const enc = encodeGrid();
      if (enc.customGrid === settings.cursor.customGrid && JSON.stringify(enc.customColors) === JSON.stringify(settings.cursor.customColors)) return;
      setMany({ cursor: { customGrid: enc.customGrid, customColors: enc.customColors } });
    }, 380);
  }
  // while the custom cursor is active, edits stream to Windows: Lumen windows switch instantly via the CSS skin,
  // the system-wide .cur files are rewritten at most every 250 ms
  let liveTimer = null, liveApplying = false, liveDirty = false;
  function scheduleLiveApply() {
    if (appliedSchemeId !== 'custom' || !inited) return;
    if (!liveTimer && !liveApplying) liveTimer = setTimeout(liveWorker, 250);
    liveDirty = true;
  }
  async function liveWorker() {
    liveTimer = null;
    if (appliedSchemeId !== 'custom' || !hasDrawing()) { liveDirty = false; return; }
    liveDirty = false;
    liveApplying = true;
    try {
      const payload = buildCustomPayload();
      if (payload) {
        applySkinFor('custom');
        await bridge.cursor.applyScheme(payload);
      }
    } catch { /* keep painting */ }
    liveApplying = false;
    if (liveDirty) scheduleLiveApply();
  }
  function customCursorBitmap(gridData, size, wantUrl) {
    const k = size / 32;
    let minX = 32, minY = 32;
    for (let gy = 0; gy < 32; gy++) for (let gx = 0; gx < 32; gx++) {
      if (!gridData[gy * 32 + gx]) continue;
      if (gx < minX) minX = gx; if (gy < minY) minY = gy;
    }
    if (minX === 32) return null;
    const src = new Array(size * size).fill(null);
    for (let sy = 0; sy < size; sy++) for (let sx = 0; sx < size; sx++) {
      const col = gridData[Math.floor(sy / k) * 32 + Math.floor(sx / k)];
      if (col) src[sy * size + sx] = hexToRgb(col);
    }
    const out = new Uint8ClampedArray(size * size * 4);
    for (let sy = 0; sy < size; sy++) for (let sx = 0; sx < size; sx++) {
      const i = sy * size + sx, o = i * 4, c = src[i];
      if (c) { out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255; }
      else {
        const n = (sx > 0 && src[i - 1]) || (sx < size - 1 && src[i + 1]) || (sy > 0 && src[i - size]) || (sy < size - 1 && src[i + size]);
        if (n) { out[o] = 8; out[o + 1] = 10; out[o + 2] = 24; out[o + 3] = 242; }
      }
    }
    const hsX = clamp(Math.round(minX * k + k * 0.4), 0, size - 1);
    const hsY = clamp(Math.round(minY * k + k * 0.4), 0, size - 1);
    let dataUrl = '';
    if (wantUrl) {
      const cv = document.createElement('canvas'); cv.width = size; cv.height = size;
      const ctx = cv.getContext('2d');
      const img = ctx.createImageData(size, size);
      img.data.set(out);
      ctx.putImageData(img, 0, 0);
      dataUrl = cv.toDataURL('image/png');
    }
    return { width: size, height: size, hotspotX: hsX, hotspotY: hsY, rgba: new Uint8Array(out.buffer), dataUrl };
  }
  function buildCustomPayload() {
    const a = customCursorBitmap(grid, 32, false);
    const b = customCursorBitmap(grid, 48, false);
    if (!a || !b) return null;
    const roles = {};
    ['Arrow', 'NWPen', 'UpArrow', 'Hand'].forEach((role) => {
      roles[role] = [
        { width: 32, height: 32, hotspotX: a.hotspotX, hotspotY: a.hotspotY, rgba: a.rgba },
        { width: 48, height: 48, hotspotX: b.hotspotX, hotspotY: b.hotspotY, rgba: b.rgba }
      ];
    });
    return { name: 'Мой курсор', schemeId: 'custom', roles };
  }
  function drawEditorPreview() {
    const prev = $('#edPrev'); if (!prev) return;
    const pctx = prev.getContext('2d');
    pctx.clearRect(0, 0, prev.width, prev.height);
    const bm = customCursorBitmap(grid, 32, false);
    if (!bm) return;
    const tmp = document.createElement('canvas'); tmp.width = 32; tmp.height = 32;
    const tctx = tmp.getContext('2d');
    const img = tctx.createImageData(32, 32); img.data.set(bm.rgba); tctx.putImageData(img, 0, 0);
    pctx.imageSmoothingEnabled = false;
    pctx.drawImage(tmp, 0, 0, prev.width, prev.height);
  }
  function drawEditor() {
    const cv = $('#edCanvas'); if (!cv) return;
    const ctx = cv.getContext('2d');
    const S = cv.width, cell = S / 32;
    ctx.clearRect(0, 0, S, S);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const c = grid[y * 32 + x];
      if (c) { ctx.fillStyle = c; ctx.fillRect(x * cell, y * cell, cell + 0.6, cell + 0.6); }
    }
    if (edShowGrid) {
      ctx.strokeStyle = 'rgba(255,255,255,.075)'; ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 1; i < 32; i++) { const p = Math.round(i * cell) + 0.5; ctx.moveTo(p, 0); ctx.lineTo(p, S); ctx.moveTo(0, p); ctx.lineTo(S, p); }
      ctx.stroke();
    }
    let hx = -1, hy = -1;
    for (let y = 0; y < 32 && hy < 0; y++) for (let x = 0; x < 32 && hx < 0; x++) { if (grid[y * 32 + x]) { hx = x; hy = y; } }
    const dot = $('#edHotspot');
    if (dot) {
      if (hx >= 0) { dot.style.display = 'block'; dot.style.left = ((hx + 0.6) / 32 * 100) + '%'; dot.style.top = ((hy + 0.6) / 32 * 100) + '%'; }
      else dot.style.display = 'none';
    }
    drawEditorPreview();
    if (appliedSchemeId === 'custom' && activeTab === 'cursors') updateTestCursors();
  }
  function updateEditorButtons() {
    const u = $('#edUndo'), r = $('#edRedo');
    if (u) u.disabled = undoStack.length === 0;
    if (r) r.disabled = redoStack.length === 0;
  }
  function pushUndo() {
    undoStack.push(grid.slice());
    if (undoStack.length > 50) undoStack.shift();
    redoStack.length = 0;
    updateEditorButtons();
  }
  function undoEditor() {
    if (!undoStack.length) return;
    redoStack.push(grid.slice());
    grid = undoStack.pop();
    updateEditorButtons(); drawEditor(); persistEditor();
  }
  function redoEditor() {
    if (!redoStack.length) return;
    undoStack.push(grid.slice());
    grid = redoStack.pop();
    updateEditorButtons(); drawEditor(); persistEditor();
  }
  function cellFromEvent(e) {
    const rect = $('#edCanvas').getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const x = clamp(Math.floor((e.clientX - rect.left) / rect.width * 32), 0, 31);
    const y = clamp(Math.floor((e.clientY - rect.top) / rect.height * 32), 0, 31);
    return { x, y };
  }
  function applyTool(tool, x, y) {
    const i = y * 32 + x;
    if (tool === 'brush') { if (grid[i] !== edBrush) grid[i] = edBrush; }
    else if (tool === 'eraser') { if (grid[i]) grid[i] = ''; }
  }
  function lineCells(a, b, fn) {
    let x0 = a.x, y0 = a.y;
    const x1 = b.x, y1 = b.y;
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;
    for (let guard = 0; guard < 128; guard++) {
      fn(x0, y0);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x0 += sx; }
      if (e2 < dx) { err += dx; y0 += sy; }
    }
  }
  function floodFill(x, y, color) {
    const start = grid[y * 32 + x];
    if (start === color) return;
    const stack = [[x, y]];
    const seen = new Uint8Array(32 * 32);
    while (stack.length) {
      const [cx, cy] = stack.pop();
      const i = cy * 32 + cx;
      if (seen[i]) continue;
      seen[i] = 1;
      if (grid[i] !== start) continue;
      grid[i] = color;
      if (cx > 0) stack.push([cx - 1, cy]);
      if (cx < 31) stack.push([cx + 1, cy]);
      if (cy > 0) stack.push([cx, cy - 1]);
      if (cy < 31) stack.push([cx, cy + 1]);
    }
  }
  function setBrush(color) {
    edBrush = color;
    $$('#edPalette .ed-pal').forEach((b) => b.classList.toggle('on', b.dataset.color.toLowerCase() === color.toLowerCase()));
    const inp = $('#edColor');
    if (inp) { inp.value = color; const lab = inp.closest('.color-input'); if (lab) lab.style.setProperty('--c', color); }
  }
  function initEditor() {
    const host = $('#edPalette'); host.innerHTML = '';
    ED_COLORS.forEach((c) => {
      const b = document.createElement('button');
      b.className = 'ed-pal'; b.type = 'button'; b.dataset.color = c; b.style.background = c; b.title = c;
      b.addEventListener('click', () => setBrush(c));
      host.appendChild(b);
    });
    const colorInp = $('#edColor');
    colorInp.addEventListener('input', () => setBrush(colorInp.value));

    $$('#edTools .ed-tool[data-tool]').forEach((b) => {
      b.addEventListener('click', () => {
        edTool = b.dataset.tool;
        $$('#edTools .ed-tool[data-tool]').forEach((x) => x.classList.toggle('on', x === b));
      });
    });
    $('#edUndo').addEventListener('click', undoEditor);
    $('#edRedo').addEventListener('click', redoEditor);
    $('#edGridToggle').addEventListener('click', () => {
      edShowGrid = !edShowGrid;
      $('#edGridToggle').classList.toggle('on', edShowGrid);
      drawEditor();
    });
    $('#edClear').addEventListener('click', () => { pushUndo(); grid = new Array(32 * 32).fill(''); drawEditor(); persistEditor(); });
    $('#edLoadPreset').addEventListener('click', () => { pushUndo(); grid = templateArrow(); drawEditor(); persistEditor(); toast('Шаблон стрелки загружен — можно перекрасить'); });
    $('#edApply').addEventListener('click', applyCustomCursor);

    const cv = $('#edCanvas');
    cv.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.button !== 2) return;
      const cell = cellFromEvent(e); if (!cell) return;
      cv.setPointerCapture(e.pointerId);
      const tool = e.button === 2 ? 'eraser' : edTool;
      if (tool === 'picker') {
        const c = grid[cell.y * 32 + cell.x];
        if (c) setBrush(c);
        return;
      }
      if (tool === 'fill') {
        pushUndo(); floodFill(cell.x, cell.y, edBrush); painting = false; drawEditor(); persistEditor();
        return;
      }
      pushUndo();
      painting = true; lastCell = cell;
      applyTool(tool, cell.x, cell.y);
      drawEditor();
    });
    cv.addEventListener('pointermove', (e) => {
      if (!painting) return;
      const cell = cellFromEvent(e); if (!cell) return;
      if (lastCell && (lastCell.x !== cell.x || lastCell.y !== cell.y)) lineCells(lastCell, cell, (x, y) => applyTool(edTool, x, y));
      else applyTool(edTool, cell.x, cell.y);
      lastCell = cell;
      drawEditor();
      if (appliedSchemeId === 'custom') scheduleLiveApply();
    });
    const endPaint = () => { if (!painting) return; painting = false; lastCell = null; persistEditor(); };
    cv.addEventListener('pointerup', endPaint);
    cv.addEventListener('pointercancel', endPaint);
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    setBrush(ED_COLORS[0]);
  }

  // ---------- apply all ----------
  function applyAll() {
    if (!settings) return;
    applyTheme(settings);
    syncControls();
    updateBackgrounds();
    syncDerivedUI();
    syncCursorUI();
    Extras.sync();
    pushAll();
  }

  // ---------- tabs ----------
  function switchTab(tab) {
    const valid = ['overview', 'themes', 'taskbar', 'wallpaper', 'weather', 'widgets', 'cursors', 'music', 'settings'];
    if (!tab || valid.indexOf(tab) < 0) tab = 'overview';
    activeTab = tab;
    $$('.nav-item').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    $$('.page').forEach((p) => p.classList.toggle('on', p.dataset.page === tab));
    const page = document.querySelector('.page.on');
    $$('.page.on .reveal').forEach((el) => {
      el.classList.remove('in'); void el.offsetWidth; el.classList.add('in');
    });
    const content = $('#content'); if (content) content.scrollTop = 0;
    syncEngines();
    if (tab === 'wallpaper') renderSceneThumbs(true);
    if (tab === 'cursors') { drawEditor(); updateTestCursors(); }
    if (tab === 'settings') refreshStatus();
    if (settings && settings.ui && settings.ui.tab !== tab) {
      settings.ui.tab = tab;
      clearTimeout(tabSaveTimer);
      tabSaveTimer = setTimeout(() => { if (settings) bridge.settings.update({ ui: { tab } }).catch(() => {}); }, 350);
    }
    if (page) page.dataset.visit = String(Date.now());
  }

  // ---------- actions ----------
  function randomVibe() {
    if (!settings) return;
    const cur = (settings.accent + settings.accent2).toLowerCase();
    let a = ACCENTS[Math.floor(Math.random() * ACCENTS.length)];
    if (ACCENTS.length > 1 && (a.a + a.b).toLowerCase() === cur) a = ACCENTS[(ACCENTS.indexOf(a) + 1) % ACCENTS.length];
    const curScene = settings.wallpaper.scene;
    let sc = Scenes.SCENES[Math.floor(Math.random() * Scenes.SCENES.length)];
    if (Scenes.SCENES.length > 1 && sc.id === curScene) sc = Scenes.SCENES[(Scenes.SCENES.indexOf(sc) + 1) % Scenes.SCENES.length];
    const pal = Math.floor(Math.random() * sc.palettes.length);
    const tint = TINTS[Math.floor(Math.random() * TINTS.length)];
    setMany({
      accent: a.a, accent2: a.b,
      taskbar: { tint, liquid: +(0.6 + Math.random() * 0.6).toFixed(2), glow: +(0.55 + Math.random() * 0.5).toFixed(2), opacity: +(0.52 + Math.random() * 0.2).toFixed(2) },
      wallpaper: { type: 'live', scene: sc.id, palette: pal }
    });
    toast('Новое настроение: ' + a.name + ' · ' + sc.name, 'ok', 2200);
  }

  function confirmDialog(opts) {
    opts = opts || {};
    return new Promise((resolve) => {
      const host = $('#modalHost');
      const back = document.createElement('div'); back.className = 'modal-backdrop';
      const m = document.createElement('div'); m.className = 'modal' + (opts.danger ? ' danger' : '');
      m.innerHTML = '<div class="modal-ic">' + icon(opts.icon || 'circle-help', 'lg') + '</div><h3></h3><p></p><div class="modal-actions"><button class="btn" type="button" data-act="cancel"></button><button class="btn ' + (opts.danger ? 'danger' : 'primary') + '" type="button" data-act="ok"></button></div>';
      m.querySelector('h3').textContent = opts.title || '';
      m.querySelector('p').textContent = opts.text || '';
      m.querySelector('[data-act="cancel"]').textContent = opts.cancel || 'Отмена';
      m.querySelector('[data-act="ok"]').textContent = opts.ok || 'Продолжить';
      let done = false;
      const close = (v) => {
        if (done) return; done = true;
        document.removeEventListener('keydown', onKey, true);
        back.style.transition = 'opacity .2s'; back.style.opacity = '0';
        setTimeout(() => back.remove(), 200);
        resolve(v);
      };
      const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(false); } else if (e.key === 'Enter') { e.stopPropagation(); close(true); } };
      back.addEventListener('click', (e) => {
        if (e.target === back) { close(false); return; }
        const b = e.target.closest('[data-act]');
        if (b) close(b.dataset.act === 'ok');
      });
      document.addEventListener('keydown', onKey, true);
      back.appendChild(m); host.appendChild(back);
      setTimeout(() => { const ok = m.querySelector('[data-act="ok"]'); if (ok) ok.focus(); }, 30);
    });
  }
  async function doExport() {
    try {
      const r = await bridge.settings.exportStyle();
      if (r && r.ok) toast('Тема сохранена в файл', 'ok');
      else if (!r || !r.canceled) toast((r && r.error) || 'Не удалось сохранить тему', 'err');
    } catch (e) { toast('Ошибка: ' + e.message, 'err'); }
  }
  async function doImport() {
    try {
      await flushSaveNow();
      const r = await bridge.settings.importStyle();
      if (r && r.ok) { adoptExternal(r.settings, { editor: true }); toast('Тема загружена', 'ok'); }
      else if (!r || !r.canceled) toast((r && r.error) || 'Не удалось прочитать файл темы', 'err');
    } catch (e) { toast('Ошибка: ' + e.message, 'err'); }
  }
  async function doReset() {
    const ok = await confirmDialog({ title: 'Сбросить оформление?', text: 'Акцент, таскбар, обои, курсоры, плеер и эффекты вернутся к значениям по умолчанию. Автозапуск и системные интеграции не трогаем.', ok: 'Сбросить', icon: 'rotate-ccw' });
    if (!ok) return;
    try {
      await flushSaveNow();
      const next = await bridge.settings.reset();
      adoptExternal(next, { editor: true });
      toast('Оформление сброшено', 'ok');
    } catch (e) { toast('Ошибка: ' + e.message, 'err'); }
  }
  async function doRestoreAll() {
    const ok = await confirmDialog({ title: 'Вернуть всё как было?', text: 'Исходные курсоры Windows, стандартная панель задач и родные обои будут восстановлены. Lumen останется работать в трее.', ok: 'Восстановить', danger: true, icon: 'history' });
    if (!ok) return;
    try {
      await flushSaveNow();
      const r = await bridge.sys.restore();
      await refreshStatus();
      const next = await bridge.settings.get();
      if (next) adoptExternal(next);
      if (r && r.ok) toast('Система возвращена в исходное состояние', 'ok');
      else toast('Восстановлено, но с замечаниями — проверьте статус', 'err');
    } catch (e) { toast('Ошибка: ' + e.message, 'err'); }
  }
  async function doQuit() {
    const ok = await confirmDialog({ title: 'Выйти из Lumen?', text: 'Таскбар, живые обои и курсоры перестанут работать до следующего запуска. Системные настройки Windows будут возвращены автоматически.', ok: 'Выйти', danger: true, icon: 'power-off' });
    if (ok) bridge.app.quit();
  }

  // ---------- wiring ----------
  function bindControls() {
    document.addEventListener('input', (e) => {
      const t = e.target;
      if (!t || !t.matches) return;
      if (t.matches('[data-range]')) setSetting(t.dataset.range, Number(t.value));
      else if (t.matches('[data-color]')) setSetting(t.dataset.color, t.value);
    });
    document.addEventListener('change', (e) => {
      const t = e.target;
      if (t && t.matches && t.matches('[data-switch]')) setSetting(t.dataset.switch, t.checked);
    });
    document.addEventListener('pointerdown', (e) => {
      const t = e.target;
      const b = t && t.closest ? t.closest('.btn, .nav-item, .tb-btn, .acc-btn') : null;
      if (!b) return;
      const r = b.getBoundingClientRect();
      const size = Math.max(r.width, r.height) * 1.9;
      const s = document.createElement('span');
      s.className = 'fx-ripple';
      s.style.width = s.style.height = size + 'px';
      s.style.left = (e.clientX - r.left - size / 2) + 'px';
      s.style.top = (e.clientY - r.top - size / 2) + 'px';
      b.appendChild(s);
      setTimeout(() => s.remove(), 660);
    });
    document.addEventListener('click', (e) => {
      const t = e.target;
      if (!t || !t.closest) return;
      const segBtn = t.closest('[data-seg] button');
      if (segBtn) { const seg = segBtn.closest('[data-seg]'); if (seg) setSetting(seg.dataset.seg, segBtn.dataset.val); return; }
      const goto = t.closest('[data-goto]');
      if (goto) { switchTab(goto.dataset.goto); return; }
      const nav = t.closest('.nav-item');
      if (nav) { switchTab(nav.dataset.tab); return; }
    });
    document.addEventListener('keydown', (e) => {
      if (activeTab !== 'cursors') return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); if (e.shiftKey) redoEditor(); else undoEditor(); }
      else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') { e.preventDefault(); redoEditor(); }
    });

    $('#btnMin').addEventListener('click', () => bridge.app.minimize());
    $('#btnMax').addEventListener('click', () => bridge.app.toggleMaximize());
    $('#btnClose').addEventListener('click', () => bridge.app.close());
    bridge.app.onMaximized((m) => {
      const b = $('#btnMax');
      if (!b) return;
      b.innerHTML = icon(m ? 'copy' : 'maximize-2');
      b.title = m ? 'Восстановить' : 'Развернуть';
    });
    bridge.app.onNav((tab) => switchTab(tab || 'overview'));

    const openPanel = () => bridge.media.togglePanel();
    $('#tbMediaBtn').addEventListener('click', openPanel);
    $('#heroPanel').addEventListener('click', openPanel);
    $('#ovPanelBtn').addEventListener('click', openPanel);
    $('#musicOpenPanel').addEventListener('click', openPanel);
    $('#snOpen').addEventListener('click', openPanel);
    $('#snPlay').addEventListener('click', () => { if (media.has) bridge.media.control('playpause'); });
    $('#musicPlay').addEventListener('click', () => { if (media.has) bridge.media.control('playpause'); });
    $('#musicPrev').addEventListener('click', () => { if (media.has) bridge.media.control('previous'); });
    $('#musicNext').addEventListener('click', () => { if (media.has) bridge.media.control('next'); });

    $('#heroVibe').addEventListener('click', randomVibe);
    $('#btnVibe').addEventListener('click', randomVibe);
    $('#heroExport').addEventListener('click', doExport);
    $('#btnImportOv').addEventListener('click', doImport);
    $('#btnResetOv').addEventListener('click', doReset);
    $('#setExport').addEventListener('click', doExport);
    $('#setImport').addEventListener('click', doImport);
    $('#setReset').addEventListener('click', doReset);
    $('#setRestoreAll').addEventListener('click', doRestoreAll);
    $('#setQuit').addEventListener('click', doQuit);
    $('#setOpenData').addEventListener('click', () => bridge.app.openDataDir());
    $('#setRefresh').addEventListener('click', async () => { await refreshStatus(); toast('Статус обновлён', 'ok', 1500); });
    $('#sideStatus').addEventListener('click', () => switchTab('settings'));
    $('#btnRestoreCursor').addEventListener('click', restoreCursors);

    const updCheck = $('#updCheck'), updDl = $('#updDownload'), updInst = $('#updInstall'), updSave = $('#updSaveFeed'), updFeed = $('#updFeed');
    if (updCheck) updCheck.addEventListener('click', doUpdateCheck);
    if (updDl) updDl.addEventListener('click', doUpdateDownload);
    if (updInst) updInst.addEventListener('click', doUpdateInstall);
    if (updSave) updSave.addEventListener('click', saveUpdateFeed);
    if (updFeed) updFeed.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveUpdateFeed(); } });

    // halo for color labels
    $$('.color-input input[type=color]').forEach((inp) => {
      inp.addEventListener('input', () => { const lab = inp.closest('.color-input'); if (lab) lab.style.setProperty('--c', inp.value); });
    });
  }

  function wireBridge() {
    bridge.settings.onChanged((next) => {
      if (!inited) return;
      if (pendingPatch || saveTimer || saving > 0 || Date.now() - localEditAt < 350) return;
      settings = next;
      if (settings.ui && settings.ui.tab && settings.ui.tab !== activeTab) { /* keep current view */ }
      applyAll();
    });
    bridge.cursor.onState((c) => { cursorState = c || { lastApplied: null }; syncCursorUI(); syncSkinFromState(); updateTestCursors(); });
    bridge.sys.onStatus((st) => { if (st) { sysStatus = st; if (st.wallpaper) wallpaperState = st.wallpaper; if (st.update) updateState = st.update; renderStatus(); syncFlowInfo(); } });
    bridge.wallpaper.onStatus((w) => { if (w) { wallpaperState = w; refreshStatus(); syncFlowInfo(); } });
    bridge.media.onState((s) => { handleMedia(s); });
    if (bridge.update && bridge.update.onStatus) bridge.update.onStatus((st) => { if (st) { updateState = st; syncUpdateUI(); } });
    if (bridge.app && bridge.app.onVisibility) bridge.app.onVisibility((v) => { winVisible = !!v; syncEngines(); });
    document.addEventListener('visibilitychange', syncEngines);
  }

  function tickClock() {
    const el = $('#ovChipClock');
    if (el) { const d = new Date(); el.textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  }
  function dockSigOf(items) {
    return items.map((i) => [i.id, i.name, (i.iconUrl || '').slice(-28), i.running ? 1 : 0, (i.windows || []).length, (i.windows || []).some((w) => w.active && !w.minimized) ? 1 : 0].join(':')).join('|');
  }
  async function pollDock() {
    if (document.hidden) return;
    try {
      const snap = await bridge.dock.snapshot();
      const items = (snap && snap.items) || [];
      const sig = dockSigOf(items);
      if (sig !== dockSig) { dockItems = items; dockSig = sig; renderPins(true); pushAll('dock'); }
    } catch { /* ignore */ }
  }
  function startTimers() {
    tickClock(); setInterval(tickClock, 1000);
    setInterval(pollDock, 1600);
    setInterval(() => { if (!document.hidden) refreshStatus(); }, 5000);
    setInterval(() => {
      if (media && media.has) {
        const t = $('#musicTime');
        if (t) t.textContent = fmtTime(Math.round(mediaPos() / 1000)) + ' / ' + fmtTime(Math.ceil((media.dur || 0) / 1000));
      }
    }, 500);
  }

  // ---------- init ----------
  async function init() {
    hydrateIcons();
    const d = new Date();
    const hd = $('#heroDate');
    const heroDate = () => { if (hd) { const s = d.toLocaleDateString(I18N.locale(), { weekday: 'long', day: 'numeric', month: 'long' }); hd.textContent = s.charAt(0).toUpperCase() + s.slice(1); } };
    I18N.attach(document.documentElement);
    I18N.onChange(() => { heroDate(); if (inited) { renderStatus(); syncDerivedUI(); } });
    heroDate();
    buildAccents(); buildTintSwatches(); buildOvScenes(); buildSceneGrid(); buildSchemeCards();
    bindControls();
    try {
      const [s, info, st, cst, m, snap, wp, ust] = await Promise.all([
        bridge.settings.get(), bridge.app.info(), bridge.sys.status(), bridge.cursor.state(),
        bridge.media.get(), bridge.dock.snapshot(), bridge.wallpaper.status(),
        bridge.update && bridge.update.status ? bridge.update.status() : Promise.resolve(null)
      ]);
      settings = s || settings;
      appInfo = info || appInfo;
      sysStatus = st || null;
      cursorState = cst || { lastApplied: null };
      if (wp) wallpaperState = wp;
      if (sysStatus && sysStatus.wallpaper) wallpaperState = sysStatus.wallpaper;
      updateState = ust || (sysStatus && sysStatus.update) || null;
      dockItems = (snap && snap.items) || []; dockSig = dockSigOf(dockItems);
      I18N.setLang(I18N.resolve(settings.general.language, navigator.language));
      Extras.init({ settings: () => settings, setMany, flush: flushSaveNow });
      Extras.setMedia(m);
      initBackgrounds();
      initEditor();
      reloadEditorFromSettings(true);
      wireBridge();
      applyAll();
      syncCursorUI();
      syncSkinFromState();
      await handleMedia(m);
      renderStatus();
      inited = true;
      switchTab((settings.ui && settings.ui.tab) || 'overview');
      pollDock();
      startFramePing();
      startTimers();
      warmPayloads();
      document.documentElement.dataset.ready = '1';
    } catch (e) {
      console.error('[studio] init failed', e);
      toast('Ошибка запуска студии: ' + e.message, 'err', 5000);
    }
  }

  window.__studio = {
    switchTab, randomVibe,
    framesState: () => Object.keys(frames).map((k) => ({ id: k, ready: frames[k].ready })),
    state: () => ({ settings, sysStatus, media, mediaOut, dockItems, cursorState, appliedSchemeId, editorGrid: grid.slice(), activeTab, updateState }),
    skin: () => { const el = document.getElementById('skinStyle'); return el ? el.textContent : ''; },
    engines: () => ({
      winVisible,
      bg: bgEngine ? { running: bgEngine.isRunning(), fps: bgEngine.getFps(), backing: bgEngine.getBackingSize() } : null,
      ov: ovEngine ? { running: ovEngine.isRunning(), fps: ovEngine.getFps(), backing: ovEngine.getBackingSize() } : null
    }),
    editor: { undo: undoEditor, redo: redoEditor, encode: encodeGrid, payload: buildCustomPayload }
  };

  init();
})();
