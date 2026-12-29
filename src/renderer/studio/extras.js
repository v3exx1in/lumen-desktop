/* Lumen Studio extras: themes, desktop widgets stage, hotkey editor, gliding selection thumbs, language. */
(function () {
  const { $, $$, icon, toast, clamp } = window.UI;
  const bridge = window.lumen;
  const I18N = window.LumenI18n;
  const T = (s) => I18N.t(s);

  const THEMES = [
    { name: 'Liquid Iris', a: '#8b7cff', b: '#3fe0ff', tint: '#0a0e1f', scene: 'liquid-glass', palette: 0, radius: 26, mode: 'floating', opacity: 0.55, clock: 'digital' },
    { name: 'Frost', a: '#9fd0ff', b: '#e6f3ff', tint: '#111827', scene: 'liquid-glass', palette: 1, radius: 34, mode: 'floating', opacity: 0.42, clock: 'thin' },
    { name: 'Miami Night', a: '#ff5fa2', b: '#ffb86b', tint: '#26121f', scene: 'synth-horizon', palette: 0, radius: 22, mode: 'floating', opacity: 0.6, clock: 'stack' },
    { name: 'Deep Space', a: '#b18cff', b: '#ff8fe0', tint: '#1b1035', scene: 'nebula', palette: 0, radius: 30, mode: 'floating', opacity: 0.55, clock: 'thin' },
    { name: 'Emerald', a: '#5af0b3', b: '#3fe0ff', tint: '#0b1612', scene: 'caustic-glass', palette: 3, radius: 26, mode: 'floating', opacity: 0.55, clock: 'digital' },
    { name: 'Magma', a: '#ff7a4d', b: '#ffd166', tint: '#2a0f12', scene: 'ink-bloom', palette: 1, radius: 18, mode: 'floating', opacity: 0.62, clock: 'stack' },
    { name: 'Golden Hour', a: '#ffd166', b: '#ff8a5c', tint: '#1a1408', scene: 'silk-dunes', palette: 0, radius: 32, mode: 'floating', opacity: 0.55, clock: 'analog' },
    { name: 'Chrome', a: '#f2f5ff', b: '#9db1d8', tint: '#111827', scene: 'chrome-silk', palette: 0, radius: 14, mode: 'full', opacity: 0.6, clock: 'analog' },
    { name: 'Neon Rings', a: '#ff5cf5', b: '#3fe0ff', tint: '#0a0e1f', scene: 'halo-vortex', palette: 0, radius: 26, mode: 'floating', opacity: 0.5, clock: 'digital' },
    { name: 'Lagoon', a: '#6fb6ff', b: '#a7ff6b', tint: '#0b1f2a', scene: 'silk-dunes', palette: 2, radius: 40, mode: 'floating', opacity: 0.5, clock: 'thin' }
  ];
  const HOTKEYS = [
    ['dock', 'panel-bottom', 'Показать / скрыть таскбар', 'Нажми — док выедет, нажми ещё раз — спрячется'],
    ['start', 'layout-grid', 'Меню Lumen', 'Поиск и запуск приложений'],
    ['studio', 'sliders-horizontal', 'Открыть студию', 'Это окно с настройками'],
    ['player', 'music-2', 'Плеер', 'Что сейчас играет'],
    ['wallpaper', 'image', 'Живые обои вкл / выкл', 'Быстро освободить видеокарту'],
    ['scene', 'sparkles', 'Следующая сцена обоев', 'Листает сцены по кругу'],
    ['weather', 'snowflake', 'Снег вкл / выкл', 'Погода поверх всего экрана']
  ];
  const HOTKEY_DEFAULTS = { dock: 'Alt+X', start: 'Alt+Space', studio: 'Control+Alt+L', player: 'Control+Alt+P', wallpaper: 'Control+Alt+W', scene: 'Control+Alt+N', weather: 'Control+Alt+S' };
  const WIDGETS = [
    ['clock', 'clock', 'Часы', 'Время и дата, 4 стиля'],
    ['world', 'globe', 'Мировое время', 'До четырёх городов'],
    ['calendar', 'clipboard-list', 'Календарь', 'Текущий месяц'],
    ['music', 'music-2', 'Сейчас играет', 'Обложка, трек и прогресс'],
    ['system', 'cpu', 'Нагрузка системы', 'Процессор и память']
  ];

  let ctx = null, widgets = null, stageEngine = null, hkState = {}, recording = null, themesSig = '', worldSig = '';

  // ---------- gliding thumbs under segmented controls and the sidebar ----------
  function placeThumb(box, on, thumb) {
    if (!on || !on.offsetWidth) { thumb.style.opacity = '0'; return; }
    const fresh = thumb.style.opacity !== '1';
    if (fresh) thumb.style.transition = 'none';
    thumb.style.width = on.offsetWidth + 'px'; thumb.style.height = on.offsetHeight + 'px';
    thumb.style.transform = 'translate(' + on.offsetLeft + 'px,' + on.offsetTop + 'px)';
    thumb.style.opacity = '1';
    if (fresh) { void thumb.offsetWidth; thumb.style.transition = ''; }
  }
  function syncThumbs() {
    $$('.seg').forEach((seg) => {
      let th = seg.querySelector(':scope > .seg-thumb');
      if (!th) { th = document.createElement('span'); th.className = 'seg-thumb'; seg.prepend(th); seg.classList.add('has-thumb'); }
      placeThumb(seg, seg.querySelector('button.on'), th);
    });
    const nav = $('#nav');
    let th = nav.querySelector(':scope > .nav-thumb');
    if (!th) { th = document.createElement('span'); th.className = 'nav-thumb'; nav.prepend(th); }
    placeThumb(nav, nav.querySelector('.nav-item.on'), th);
  }

  // ---------- themes ----------
  function themePatch(t) {
    return {
      accent: t.a, accent2: t.b,
      taskbar: { tint: t.tint, radius: t.radius, mode: t.mode, opacity: t.opacity },
      wallpaper: { type: 'live', scene: t.scene, palette: t.palette },
      widgets: { clock: { style: t.clock } }
    };
  }
  function themeCard(name, a, b, tint, colors, full, isOn, onApply, onDelete) {
    const card = document.createElement('div'); card.className = 'theme-card' + (isOn ? ' on' : ''); card.tabIndex = 0; card.setAttribute('role', 'button');
    const art = document.createElement('div'); art.className = 'theme-art';
    art.style.background = 'radial-gradient(80% 90% at 20% 15%,' + colors[1] + ',transparent 70%),radial-gradient(70% 90% at 85% 25%,' + colors[2] + ',transparent 68%),radial-gradient(90% 80% at 60% 100%,' + colors[3] + ',transparent 70%),' + colors[0];
    const clock = document.createElement('b'); clock.textContent = '12:45';
    const dock = document.createElement('div'); dock.className = 'theme-dock' + (full ? ' full' : ''); dock.style.background = tint + 'b0';
    for (let i = 0; i < 5; i++) { const s = document.createElement('i'); s.style.background = 'linear-gradient(140deg,' + (i % 2 ? b : a) + ',' + (i % 2 ? a : b) + ')'; dock.appendChild(s); }
    art.append(clock, dock);
    const foot = document.createElement('div'); foot.className = 'theme-foot';
    const nm = document.createElement('span'); nm.textContent = name;
    const dots = document.createElement('em'); dots.style.background = 'linear-gradient(135deg,' + a + ',' + b + ')';
    foot.append(dots, nm);
    if (onDelete) {
      const x = document.createElement('button'); x.className = 'pin-x'; x.type = 'button'; x.title = 'Удалить тему'; x.innerHTML = icon('x');
      x.addEventListener('click', (e) => { e.stopPropagation(); onDelete(); });
      foot.appendChild(x);
    }
    card.append(art, foot);
    card.addEventListener('click', onApply);
    card.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === card) onApply(); });
    return card;
  }
  function paletteOf(scene, p) {
    const sc = window.LumenScenes.sceneById[scene] || window.LumenScenes.SCENES[0];
    return (sc.palettes[p] || sc.palettes[0]).colors;
  }
  function renderThemes(s) {
    const cur = [s.accent, s.accent2, s.wallpaper.scene, s.wallpaper.palette, s.wallpaper.type, s.taskbar.tint].join('|').toLowerCase();
    const sig = cur + JSON.stringify(s.savedThemes || []);
    if (sig === themesSig) return;
    themesSig = sig;
    const grid = $('#themeGrid'); grid.replaceChildren();
    for (const t of THEMES) {
      const on = cur === [t.a, t.b, t.scene, t.palette, 'live', t.tint].join('|').toLowerCase();
      grid.appendChild(themeCard(t.name, t.a, t.b, t.tint, paletteOf(t.scene, t.palette), t.mode === 'full', on, () => { ctx.setMany(themePatch(t)); toast('Тема применена', 'ok', 1600); }));
    }
    const mine = $('#myThemes'); mine.replaceChildren();
    const saved = s.savedThemes || [];
    $('#myThemesEmpty').hidden = saved.length > 0;
    saved.forEach((it, i) => {
      const th = it.theme;
      mine.appendChild(themeCard(it.name, th.accent, th.accent2, th.taskbar.tint, paletteOf(th.wallpaper.scene, th.wallpaper.palette), th.taskbar.mode === 'full', false,
        () => { ctx.setMany(JSON.parse(JSON.stringify(th))); toast('Тема применена', 'ok', 1600); },
        () => ctx.setMany({ savedThemes: saved.filter((_, k) => k !== i) })));
    });
  }
  function saveTheme() {
    const s = ctx.settings(), inp = $('#themeName');
    const saved = (s.savedThemes || []).slice();
    if (saved.length >= 12) { toast('Можно сохранить до 12 тем: удали лишнюю', 'err'); return; }
    const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
    saved.push({
      name: inp.value.trim().slice(0, 32) || T('Моя тема') + ' ' + (saved.length + 1),
      theme: JSON.parse(JSON.stringify({
        accent: s.accent, accent2: s.accent2,
        taskbar: pick(s.taskbar, ['tint', 'radius', 'mode', 'opacity', 'blur', 'saturation', 'glow', 'liquid', 'height', 'iconSize', 'magnification']),
        wallpaper: pick(s.wallpaper, ['type', 'scene', 'palette', 'speed', 'intensity']), widgets: s.widgets
      }))
    });
    if (saved[saved.length - 1].theme.wallpaper.type === 'image') saved[saved.length - 1].theme.wallpaper.type = 'live';
    inp.value = '';
    ctx.setMany({ savedThemes: saved });
    toast('Тема сохранена', 'ok', 1600);
  }

  // ---------- widgets ----------
  function buildWidgetRows() {
    const host = $('#widgetRows'); host.replaceChildren();
    for (const [id, ic, name, desc] of WIDGETS) {
      const f = document.createElement('div'); f.className = 'field';
      f.innerHTML = '<span class="feat-ic">' + icon(ic) + '</span><div class="ftext grow"><div class="ftitle"></div><div class="fdesc"></div></div><label class="switch"><input type="checkbox" data-switch="widgets.' + id + '.on" /><span class="track"></span></label>';
      f.querySelector('.ftitle').textContent = name; f.querySelector('.fdesc').textContent = desc;
      host.appendChild(f);
    }
  }
  function renderZones(s) {
    const zones = s.widgets.world.zones, sig = zones.join() + I18N.lang();
    if (sig === worldSig) return;
    worldSig = sig;
    const host = $('#zoneList'); host.replaceChildren();
    for (let i = 0; i < 4; i++) {
      const sel = document.createElement('select'); sel.className = 'input zone-sel'; sel.setAttribute('aria-label', 'Город');
      const none = new Option('—', ''); sel.add(none);
      const list = window.LumenWidgets.ZONES.slice(); if (zones[i] && !list.includes(zones[i])) list.push(zones[i]);
      list.forEach((z) => sel.add(new Option(window.LumenWidgets.cityName(z, I18N.lang()), z)));
      sel.value = zones[i] || '';
      sel.addEventListener('change', () => ctx.setMany({ widgets: { world: { zones: $$('.zone-sel').map((x) => x.value).filter((z, k, a) => z && a.indexOf(z) === k) } } }));
      host.appendChild(sel);
    }
  }
  function initStage() {
    const stage = $('#widgetStage');
    widgets = window.LumenWidgets.create($('#widgetLayer'));
    stageEngine = window.LumenScenes.createEngine($('#widgetScene'), { maxPixels: 220000, fps: 30 });
    let drag = null;
    stage.addEventListener('pointerdown', (e) => {
      const card = e.target.closest('.lw'); if (!card || e.button !== 0) return;
      const r = stage.getBoundingClientRect(), w = ctx.settings().widgets[card.dataset.kind];
      drag = { card, kind: card.dataset.kind, r, dx: e.clientX - (r.left + r.width * w.x / 100), dy: e.clientY - (r.top + r.height * w.y / 100), x: w.x, y: w.y };
      card.classList.add('dragging'); stage.classList.add('is-drag'); stage.setPointerCapture(e.pointerId); e.preventDefault();
    });
    stage.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const { r, card } = drag;
      const hw = card.offsetWidth / r.width * 50, hh = card.offsetHeight / r.height * 50;
      let x = clamp((e.clientX - drag.dx - r.left) / r.width * 100, hw, 100 - hw), y = clamp((e.clientY - drag.dy - r.top) / r.height * 100, hh, 100 - hh);
      const sx = Math.abs(x - 50) < 1.4, sy = Math.abs(y - 50) < 1.8;
      if (sx) x = 50; if (sy) y = 50;
      stage.classList.toggle('snap-x', sx); stage.classList.toggle('snap-y', sy);
      drag.x = Math.round(x * 10) / 10; drag.y = Math.round(y * 10) / 10;
      card.style.left = drag.x + '%'; card.style.top = drag.y + '%';
    });
    const end = () => {
      if (!drag) return;
      const d = drag; drag = null;
      d.card.classList.remove('dragging'); stage.classList.remove('is-drag', 'snap-x', 'snap-y');
      ctx.setMany({ widgets: { [d.kind]: { x: d.x, y: d.y } } });
    };
    stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end);
  }

  // ---------- weather ----------
  const KINDS = [['snow', 'snowflake', 'Снег'], ['crystals', 'sparkles', 'Снежинки'], ['rain', 'cloud-rain', 'Дождь'], ['sakura', 'flower-2', 'Сакура'], ['leaves', 'leaf', 'Листопад'], ['fireflies', 'moon-star', 'Светлячки']];
  let weather = null;
  function initWeather() {
    const cv = $('#weatherCanvas'), stage = $('#weatherStage');
    weather = window.LumenWeather.create(cv, { pileRate: 14, scale: () => Math.max(.25, cv.clientHeight / 1080 * 2) });
    stage.addEventListener('pointermove', (e) => { const r = stage.getBoundingClientRect(); weather.setPointer((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); });
    stage.addEventListener('pointerleave', () => weather.setPointer(-9, -9));
    for (const [id, ic, name] of KINDS) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'weather-kind'; b.dataset.kind = id; b.innerHTML = icon(ic) + '<span></span>'; b.querySelector('span').textContent = name;
      b.addEventListener('click', () => ctx.setMany({ weather: { kind: id } }));
      $('#weatherKinds').appendChild(b);
    }
  }
  function renderWeather(s) {
    weather.setConfig(s.weather);
    $$('.weather-kind').forEach((b) => b.classList.toggle('on', b.dataset.kind === s.weather.kind));
    const key = s.hotkeys.weather, pill = $('#weatherKeys'); pill.hidden = !key;
    const label = key.split('+').map((q) => KEY_LABEL[q] || q).join(' + '); if (pill.textContent !== label) pill.textContent = label;
    const c = s.wallpaper.type === 'live' ? paletteOf(s.wallpaper.scene, s.wallpaper.palette) : ['#0b1030', '#26346e', '#4a5fa8', '#1b2450'];
    $('#weatherStage').style.background = 'radial-gradient(70% 80% at 22% 18%,' + c[1] + ',transparent 70%),radial-gradient(70% 80% at 82% 30%,' + c[2] + ',transparent 66%),radial-gradient(90% 70% at 55% 105%,' + c[3] + ',transparent 70%),' + c[0];
  }

  // ---------- hotkeys ----------
  const KEY_LABEL = { Control: 'Ctrl', Super: 'Win', Up: '↑', Down: '↓', Left: '←', Right: '→' };
  function keysHtml(acc) { return acc ? acc.split('+').map((k) => '<kbd>' + (KEY_LABEL[k] || k) + '</kbd>').join('') : '<span class="dim">' + T('не задано') + '</span>'; }
  function keyFromEvent(e) {
    const c = e.code;
    let m;
    if ((m = /^Key([A-Z])$/.exec(c)) || (m = /^Digit(\d)$/.exec(c)) || (m = /^(F\d{1,2})$/.exec(c))) return m[1];
    if ((m = /^Numpad(\d)$/.exec(c))) return 'num' + m[1];
    if ((m = /^Arrow(\w+)$/.exec(c))) return m[1];
    return { Space: 'Space', Tab: 'Tab', Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\' }[c] || '';
  }
  function renderHotkeys(s) {
    const host = $('#hotkeyRows');
    if (!host.children.length) {
      for (const [id, ic, name, desc] of HOTKEYS) {
        const row = document.createElement('div'); row.className = 'field hk-row'; row.dataset.hk = id;
        row.innerHTML = '<span class="feat-ic">' + icon(ic) + '</span><div class="ftext grow"><div class="ftitle"></div><div class="fdesc"></div></div><button class="hk-btn" type="button"></button>';
        row.querySelector('.ftitle').textContent = name; row.querySelector('.fdesc').textContent = desc;
        row.querySelector('.hk-btn').addEventListener('click', () => startRecording(id));
        host.appendChild(row);
      }
    }
    for (const row of host.children) {
      const id = row.dataset.hk, btn = row.querySelector('.hk-btn'), busy = hkState[id] === 'busy';
      btn.classList.toggle('rec', recording === id); btn.classList.toggle('busy', busy && recording !== id);
      const html = recording === id ? T('Нажми сочетание…') : keysHtml(s.hotkeys[id]);
      if (btn._h !== html) { btn._h = html; btn.innerHTML = html; }
      btn.title = busy ? 'Сочетание занято другой программой — выбери другое' : 'Клик — записать новое сочетание';
    }
    const tip = $('#tipKeys');
    const label = (a) => (a ? a.split('+').map((k) => KEY_LABEL[k] || k).join('+') : '—');
    const lines = [['dock', 'таскбар'], ['start', 'меню Lumen'], ['studio', 'студия'], ['player', 'плеер'], ['scene', 'сменить сцену'], ['weather', 'снег']].map(([k, n]) => label(s.hotkeys[k]) + ' — ' + T(n));
    if (tip.dataset.v !== lines.join('|')) { tip.dataset.v = lines.join('|'); tip.replaceChildren(...lines.map((l) => { const d = document.createElement('div'); d.textContent = l; return d; })); }
  }
  function startRecording(id) {
    if (recording === id) { stopRecording(); return; }
    recording = id; bridge.hotkeys.suspend(true); renderHotkeys(ctx.settings());
  }
  async function stopRecording() {
    if (!recording) return;
    recording = null; await ctx.flush(); hkState = await bridge.hotkeys.suspend(false); renderHotkeys(ctx.settings());
  }
  function onRecordKey(e) {
    if (!recording) return;
    e.preventDefault(); e.stopPropagation();
    if (e.code === 'Escape') { stopRecording(); return; }
    if (e.code === 'Backspace') { ctx.setMany({ hotkeys: { [recording]: '' } }); stopRecording(); return; }
    const key = keyFromEvent(e); if (!key) return;
    const mods = [e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Super'].filter(Boolean);
    const alone = /^(F\d+|Insert|Home|End|PageUp|PageDown)$/.test(key);
    if (!alone && !mods.some((m) => m !== 'Shift')) { toast('Добавь Ctrl, Alt или Win — либо возьми F1–F24', 'err'); return; }
    const acc = mods.concat(key).join('+');
    const hk = ctx.settings().hotkeys;
    if (Object.keys(hk).some((k) => k !== recording && hk[k] === acc)) { toast('Это сочетание уже занято в Lumen', 'err'); return; }
    ctx.setMany({ hotkeys: { [recording]: acc } });
    stopRecording();
  }

  // ---------- public ----------
  function sync() {
    const s = ctx.settings(); if (!s) return;
    I18N.setLang(I18N.resolve(s.general.language, navigator.language));
    renderThemes(s); renderZones(s); renderHotkeys(s); renderWeather(s);
    if (widgets) widgets.update(s, I18N.lang());
    if (stageEngine) stageEngine.setConfig({ scene: s.wallpaper.scene, palette: s.wallpaper.palette, speed: s.wallpaper.speed, intensity: s.wallpaper.intensity, reactToMouse: s.wallpaper.reactToMouse, motion: s.effects.motion });
    const img = s.wallpaper.type === 'image' && s.wallpaper.customImage && !/\.(mp4|webm|m4v)$/i.test(s.wallpaper.customImage);
    $('#widgetStage').style.backgroundImage = img ? 'url("' + ('file:///' + s.wallpaper.customImage.replace(/\\/g, '/')).replace(/"/g, '%22') + '")' : '';
    $('#widgetScene').style.display = img ? 'none' : 'block';
    $('#widgetsOffHint').hidden = s.wallpaper.desktopLive;
    requestAnimationFrame(syncThumbs);
  }
  function onTab(tab, awake) {
    const on = tab === 'widgets' && awake;
    if (stageEngine) { if (on && !stageEngine.isRunning()) stageEngine.start(); else if (!on) stageEngine.stop(); }
    if (widgets) widgets.setPaused(!on);
    if (weather) { if (tab === 'weather' && awake) weather.start(); else weather.stop(); }
    if (on) bridge.sys.stats().then((x) => widgets.setStats(x)).catch(() => {});
    if (tab !== 'settings') stopRecording();
    requestAnimationFrame(syncThumbs);
  }
  function init(c) {
    ctx = c;
    buildWidgetRows(); initStage(); initWeather();
    $('#themeSave').addEventListener('click', saveTheme);
    $('#themeName').addEventListener('keydown', (e) => { if (e.key === 'Enter') saveTheme(); });
    $('#nextScene').addEventListener('click', () => bridge.wallpaper.nextScene());
    $('#hkReset').addEventListener('click', () => { stopRecording(); ctx.setMany({ hotkeys: Object.assign({}, HOTKEY_DEFAULTS) }); toast('Клавиши сброшены', 'ok', 1500); });
    $('#widgetsEnable').addEventListener('click', () => ctx.setMany({ wallpaper: { desktopLive: true } }));
    $('#updPickFeed').addEventListener('click', async () => { const f = await bridge.update.chooseFeed(); if (f) { $('#updFeed').value = f; $('#updSaveFeed').click(); } });
    document.addEventListener('keydown', onRecordKey, true);
    document.addEventListener('keydown', (e) => { if (e.code === 'F11' && !recording) { e.preventDefault(); bridge.app.toggleFullscreen(); } });
    window.addEventListener('blur', stopRecording);
    bridge.hotkeys.state().then((x) => { hkState = x || {}; renderHotkeys(ctx.settings()); });
    bridge.hotkeys.onState((x) => { hkState = x || {}; renderHotkeys(ctx.settings()); });
    bridge.sys.onStats((x) => widgets.setStats(x));
    window.addEventListener('resize', () => requestAnimationFrame(syncThumbs));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(syncThumbs);
  }
  window.StudioExtras = { init, sync, onTab, setMedia: (m) => { if (widgets) widgets.setMedia(m); }, THEMES };
})();
