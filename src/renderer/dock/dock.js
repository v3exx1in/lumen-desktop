/* Lumen dock renderer: pinned + running apps, liquid magnification, media pill, clock. */
(function () {
  const { $, hexToRgb, hsvToHex } = window.UI;
  const PREVIEW = new URLSearchParams(location.search).has('preview');
  const bridge = window.lumen || null;
  if (!PREVIEW && !bridge) return;

  const dockEl = $('#dock');
  const barEl = $('#bar');
  const itemsEl = $('#items');
  const lensEl = $('#lens');
  const startBtn = $('#startBtn');
  const addBtn = $('#addBtn');
  const mediaPill = $('#mediaPill');
  const mpArt = $('#mpArt');
  const mpTitle = $('#mpTitle');
  const mpArtist = $('#mpArtist');
  const mpPlay = $('#mpPlay');
  const mpPrev = $('#mpPrev');
  const mpNext = $('#mpNext');
  const langBtn = $('#langBtn');
  const langText = $('#langText');
  const clockBtn = $('#clockBtn');
  const clockTime = $('#clockTime');
  const clockDate = $('#clockDate');
  const desktopBtn = $('#desktopBtn');
  const studioBtn = $('#studioBtn');
  const weatherBtn = $('#weatherBtn');

  const I18N = window.LumenI18n;
  const T = (s) => I18N.t(s);
  I18N.attach(document.documentElement);
  let settings = null;
  let dockItems = [];
  let mediaState = { has: false, title: '', artist: '', status: 'stopped', artUrl: '' };
  let startOpen = false;
  let lastArt = '';
  let lastItemsSig = '';
  let lastTrackKey = '';
  let pointerX = null, pointerY = null;
  let lensX = 0, lensY = 0, lensAlpha = 0, lensInit = false;

  const PLAY_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.2v13.6a.9.9 0 0 0 1.38.76l10.4-6.8a.9.9 0 0 0 0-1.52L9.38 4.44A.9.9 0 0 0 8 5.2z"/></svg>';
  const PAUSE_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.2" y="5" width="4" height="14" rx="1.3"/><rect x="13.8" y="5" width="4" height="14" rx="1.3"/></svg>';

  const FALLBACK_ITEMS = [
    { id: 'explorer', name: 'Проводник', pinned: true, running: true, windows: [{ title: 'Проводник', active: true }] },
    { id: 'browser', name: 'Браузер', pinned: true, running: true, windows: [{ title: 'Новая вкладка', active: false }] },
    { id: 'settings', name: 'Параметры', pinned: true, running: false, windows: [] },
    { id: 'notepad', name: 'Блокнот', pinned: true, running: false, windows: [] },
    { id: 'calc', name: 'Калькулятор', pinned: true, running: false, windows: [] },
    { id: 'terminal', name: 'Терминал', pinned: true, running: false, windows: [] },
    { id: 'paint', name: 'Paint', pinned: true, running: false, windows: [] }
  ];

  // ---------- settings ----------
  function applySettings(s) {
    if (!s) return;
    settings = s;
    const t = s.taskbar;
    I18N.setLang(I18N.resolve(s.general && s.general.language, navigator.language));
    clockBtn.title = 'Часы';
    document.body.classList.toggle('stats-on', !!t.showStats);
    document.body.classList.toggle('power-save', !!s.effects.powerSave);
    const st = document.body.style;
    st.setProperty('--accent', s.accent);
    st.setProperty('--accent-2', s.accent2);
    st.setProperty('--acc-rgb', hexToRgb(s.accent).join(', '));
    st.setProperty('--acc2-rgb', hexToRgb(s.accent2).join(', '));
    st.setProperty('--tint-rgb', hexToRgb(t.tint).join(', '));
    st.setProperty('--opacity', String(t.opacity));
    st.setProperty('--blur', t.blur + 'px');
    st.setProperty('--sat', String(t.saturation));
    st.setProperty('--glow', String(t.glow));
    st.setProperty('--liquid', String(t.liquid));
    st.setProperty('--icon-size', t.iconSize + 'px');
    st.setProperty('--gap', t.iconGap + 'px');
    st.setProperty('--edge', (PREVIEW ? 10 : t.margin) + 'px');
    for (const [cls, key] of [['no-add', 'showAdd'], ['no-desk', 'showDesktopBtn'], ['no-studio', 'showStudioBtn'], ['no-weather', 'showWeatherBtn']]) document.body.classList.toggle(cls, t[key] === false);
    weatherBtn.classList.toggle('on', !!(s.weather && s.weather.on));
    st.setProperty('--bar-radius', (t.mode === 'full' ? 0 : t.radius) + 'px');
    dockEl.classList.toggle('full', t.mode === 'full');
    dockEl.classList.toggle('pos-top', t.position === 'top');
    dockEl.classList.toggle('pos-bottom', t.position !== 'top');
    barEl.style.height = Math.round(t.height) + 'px';
    document.body.classList.toggle('no-media', !t.mediaInDock);
    document.body.classList.toggle('no-clock', !t.showClock);
    document.body.classList.toggle('no-labels', !t.showDate);
    document.body.classList.toggle('no-lang', t.showLang === false);
    document.body.classList.toggle('compact', t.height < 64);
    document.body.classList.toggle('motion-off', s.effects.motion === 'off');
    const lensSize = Math.max(120, t.magnifyRadius * 2.3);
    lensEl.style.width = lensSize + 'px';
    lensEl.style.height = lensSize + 'px';
    updateClock();
    scheduleMeasure();
    const look = [t.glassIcons, t.glassTiles].join();
    renderItems(look !== lastLook);
    lastLook = look;
  }
  let lastLook = '';

  // ---------- items ----------
  function fallbackLetter(name) {
    return (String(name || '?').trim()[0] || '?').toUpperCase();
  }
  function fallbackHue(name) {
    let h = 0;
    for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
    return h;
  }
  function ripple(el, e) {
    if (!el) return;
    const r = el.getBoundingClientRect();
    const size = Math.max(r.width, r.height) * 1.7;
    const s = document.createElement('span');
    s.className = 'ripple';
    s.style.width = s.style.height = size + 'px';
    const x = e && e.clientX != null ? e.clientX - r.left : r.width / 2;
    const y = e && e.clientY != null ? e.clientY - r.top : r.height / 2;
    s.style.left = (x - size / 2) + 'px';
    s.style.top = (y - size / 2) + 'px';
    el.appendChild(s);
    setTimeout(() => s.remove(), 640);
  }
  function popClass(el, cls, ms) {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    const key = '_t_' + cls;
    clearTimeout(el[key]);
    el[key] = setTimeout(() => el.classList.remove(cls), ms);
  }
  function setItemState(btn, it) {
    btn.classList.toggle('running', !!it.running);
    btn.classList.toggle('active', !!(it.running && it.windows && it.windows.some((w) => w.active && !w.minimized)));
    btn.classList.toggle('minimized', !!(it.running && it.windows && it.windows.length > 0 && it.windows.every((w) => w.minimized)));
    const title = it.name + (it.running && it.windows && it.windows.length > 1 ? ' · ' + T('окон') + ': ' + it.windows.length : '');
    if (btn._title !== title) { btn._title = title; btn.title = title; }
  }
  function buildItem(it) {
    const btn = document.createElement('button');
    btn.className = 'dock-item';
    btn.dataset.id = it.id;
    btn._it = it;
    setItemState(btn, it);
    btn.setAttribute('aria-label', it.name);
    const inner = document.createElement('span');
    inner.className = 'di-inner';
    const useGlass = !!(window.LumenGlass && settings && settings.taskbar.glassIcons !== false && window.LumenGlass.has(it.id));
    if (useGlass) {
      inner.classList.add('has-glass');
      const img = document.createElement('img');
      img.className = 'glass-ic';
      img.alt = '';
      img.draggable = false;
      img.src = window.LumenGlass.url(it.id);
      inner.appendChild(img);
    } else if (it.iconUrl) {
      const img = document.createElement('img');
      img.alt = '';
      img.draggable = false;
      img.src = it.iconUrl;
      img.onerror = () => { img.remove(); inner.appendChild(fallbackIcon(it.name)); };
      inner.appendChild(img);
      if (!settings || settings.taskbar.glassTiles !== false) tintTile(inner, it.iconUrl);
    } else {
      inner.appendChild(fallbackIcon(it.name));
    }
    const dot = document.createElement('span');
    dot.className = 'run-dot';
    btn.appendChild(inner);
    btn.appendChild(dot);
    btn.addEventListener('click', (e) => {
      if (PREVIEW || !bridge) return;
      ripple(inner, e);
      btn.animate([{ transform: 'scale(1)' }, { transform: 'scale(.86)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'cubic-bezier(.34,1.56,.64,1)' });
      if (!btn._it.running) popClass(btn, 'launch', 640);
      bridge.dock.itemClick(it.id);
    });
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (!PREVIEW && bridge) bridge.dock.itemMenu(it.id);
    });
    return btn;
  }
  // glass tile tinted with the icon's own dominant colour
  const tintCache = new Map();
  function tintTile(inner, url) {
    inner.classList.add('tile');
    if (!tintCache.has(url)) tintCache.set(url, window.UI.extractPalette(url));
    tintCache.get(url).then((p) => { inner.style.setProperty('--t1', hexToRgb(p[0]).join(', ')); inner.style.setProperty('--t2', hexToRgb(p[1]).join(', ')); });
  }
  function fallbackIcon(name) {
    const span = document.createElement('span');
    span.className = 'di-fallback';
    span.textContent = fallbackLetter(name);
    const h = fallbackHue(String(name || ''));
    span.style.setProperty('--lc1', hsvToHex(h, 0.72, 0.96));
    span.style.setProperty('--lc2', hsvToHex((h + 48) % 360, 0.78, 0.86));
    return span;
  }
  function renderItems(force) {
    const items = dockItems.length ? dockItems : (PREVIEW ? FALLBACK_ITEMS : []);
    const sig = items.map((i) => [i.id, i.name, i.iconUrl || '', i.pinned, i.running, i.windows && i.windows.length, i.windows && i.windows.some((w) => w.active && !w.minimized), i.windows && i.windows.every((w) => w.minimized)].join('~')).join('|');
    if (!force && sig === lastItemsSig) return;
    const first = lastItemsSig === '' && !itemsEl.children.length;
    lastItemsSig = sig;
    const motion = !settings || settings.effects.motion !== 'off';
    // Reuse the button of every app that stays: only its state classes change, so hover zoom never resets.
    const old = new Map(), from = new Map();
    for (const n of Array.from(itemsEl.children)) { old.set(n.dataset.id, n); from.set(n.dataset.id, n.offsetLeft); }
    const next = items.map((it, idx) => {
      const look = it.name + '|' + (it.iconUrl || '');
      const prev = old.get(it.id);
      if (prev && !force && prev._look === look) { old.delete(it.id); prev._it = it; setItemState(prev, it); return prev; }
      const el = buildItem(it);
      el._look = look;
      if (!prev && motion) { el.classList.add('enter'); if (first) el.style.animationDelay = Math.min(idx, 14) * 28 + 'ms'; el.addEventListener('animationend', () => { el.classList.remove('enter'); el.style.animationDelay = ''; }, { once: true }); }
      return el;
    });
    itemsEl.replaceChildren(...next);
    if (motion && !first) for (const n of next) {
      const x0 = from.get(n.dataset.id);
      const dx = x0 == null ? 0 : x0 - n.offsetLeft;
      if (Math.abs(dx) > 1) n.animate([{ transform: 'translateX(' + dx + 'px)' }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.25,1.25,.4,1)' });
    }
    scheduleMeasure();
  }
  function applyDockData(data) {
    if (!data) return;
    dockItems = Array.isArray(data.items) ? data.items : [];
    renderItems();
  }

  // ---------- media ----------
  function applyMedia(s) {
    if (!s) return;
    mediaState = s;
    const playing = !!s.has && s.status === 'playing';
    const trackKey = s.has ? ((s.title || '') + '|' + (s.artist || '')) : '';
    if (trackKey !== lastTrackKey) {
      const wasEmpty = lastTrackKey === '';
      lastTrackKey = trackKey;
      if (s.has && !wasEmpty) popClass(mediaPill.querySelector('.mp-text'), 'swap', 540);
    }
    mediaPill.classList.toggle('off', !s.has);
    mediaPill.classList.toggle('playing', playing);
    if (s.has) {
      mpTitle.textContent = s.title || 'Без названия';
      mpArtist.textContent = s.artist || s.album || s.app || 'Сейчас играет';
      if (s.artUrl) {
        if (s.artUrl !== lastArt) {
          lastArt = s.artUrl;
          mpArt.parentElement.classList.remove('has-art');
          const probe = new Image();
          probe.onload = () => { mpArt.src = s.artUrl; mpArt.parentElement.classList.add('has-art'); popClass(mpArt.parentElement, 'swap', 580); };
          probe.onerror = () => { mpArt.parentElement.classList.remove('has-art'); };
          probe.src = s.artUrl;
        }
      } else if (lastArt !== '') {
        lastArt = '';
        mpArt.removeAttribute('src');
        mpArt.parentElement.classList.remove('has-art');
      }
      mpPlay.innerHTML = playing ? PAUSE_SVG : PLAY_SVG;
      mediaPill.title = s.title + ' — ' + (s.artist || '');
    } else {
      mpTitle.textContent = 'Ничего не играет';
      mpArtist.textContent = 'Открой плеер';
      mpPlay.innerHTML = PLAY_SVG;
      mediaPill.title = 'Сейчас играет';
    }
  }

  // ---------- clock ----------
  let lastClockText = '';
  function updateClock() {
    const s = settings ? settings.taskbar : { clock24: true, clockSeconds: false, showDate: true };
    const now = new Date();
    let h = now.getHours();
    const m = now.getMinutes(), sec = now.getSeconds();
    let suffix = '';
    if (!s.clock24) { suffix = h >= 12 ? ' PM' : ' AM'; h = h % 12 || 12; }
    const text = (h < 10 && !suffix ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m + (s.clockSeconds ? ':' + (sec < 10 ? '0' : '') + sec : '') + suffix;
    if (text !== lastClockText) { lastClockText = text; clockTime.textContent = text; }
    let dateText = '';
    try { dateText = new Intl.DateTimeFormat(I18N.locale(), { weekday: 'short', day: 'numeric', month: 'short' }).format(now).replace(/\./g, ''); } catch {}
    if (clockDate.textContent !== dateText) clockDate.textContent = dateText;
    if (clockBtn.title === 'Часы' || clockBtn.title === 'Clock') {
      try { clockBtn.title = new Intl.DateTimeFormat(I18N.locale(), { dateStyle: 'full', timeStyle: 'short' }).format(now); } catch {}
    }
  }

  // ---------- magnification loop (idle-stopped: runs only while pointer is on the dock or items settle) ----------
  let lastT = performance.now();
  let rafOn = false;
  function scheduleTick() {
    if (rafOn || document.hidden) return;
    rafOn = true;
    requestAnimationFrame(tick);
  }
  function tick(now) {
    rafOn = false;
    const dt = Math.min(48, Math.max(4, now - lastT));
    lastT = now;
    const s = settings ? settings.taskbar : null;
    const hover = pointerX != null && !!s && document.body.classList.contains('dock-hover');
    const magnify = s ? s.magnification : 1.4;
    const radius = s ? s.magnifyRadius : 110;
    const barRect = barEl.getBoundingClientRect();
    const nodes = itemsEl.children;
    let busy = hover;
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const inner = node.firstElementChild;
      if (!inner) continue;
      let target = 1;
      if (hover) {
        const r = node.getBoundingClientRect();
        const cx = (r.left + r.width / 2) - barRect.left;
        const dist = Math.abs(pointerX - cx);
        if (dist < radius) {
          const t = 0.5 * (1 + Math.cos(Math.PI * dist / radius));
          target = 1 + (magnify - 1) * Math.pow(t, 1.35);
        }
      }
      // critically soft spring, integrated in small steps so it looks the same at 60, 100 and 144 Hz
      let next = node._scale == null ? 1 : node._scale, vel = node._vel || 0;
      const steps = Math.ceil(dt / 6), h = dt / 1000 / steps;
      for (let q = 0; q < steps; q++) { vel += ((target - next) * 420 - vel * 31) * h; next += vel * h; }
      if (Math.abs(next - target) < 0.0012 && Math.abs(vel) < 0.01) { next = target; vel = 0; }
      node._vel = vel;
      if (next !== node._scale) {
        node._scale = next;
        inner.style.transform = 'translateY(' + (-(next - 1) * 15).toFixed(2) + 'px) scale(' + next.toFixed(4) + ')';
      }
      if (next !== target) busy = true;
    }
    const wantLens = hover ? 1 : 0;
    if (wantLens) {
      if (!lensInit) { lensX = pointerX; lensY = pointerY; lensInit = true; }
      const lk = 1 - Math.exp(-dt / 1000 * 14);
      lensX += (pointerX - lensX) * lk;
      lensY += (pointerY - lensY) * lk;
      lensEl.style.setProperty('--lx', lensX.toFixed(1) + 'px');
      lensEl.style.setProperty('--ly', lensY.toFixed(1) + 'px');
    } else {
      lensInit = false;
    }
    lensAlpha += (wantLens - lensAlpha) * (1 - Math.exp(-dt / 1000 * 10));
    if (wantLens || lensAlpha > 0.004) {
      lensEl.style.opacity = lensAlpha.toFixed(3);
      busy = true;
    } else if (lensAlpha !== 0) {
      lensAlpha = 0;
      lensEl.style.opacity = '0';
    }
    if (busy) scheduleTick();
  }
  barEl.addEventListener('pointermove', (e) => {
    const r = barEl.getBoundingClientRect();
    pointerX = e.clientX - r.left;
    pointerY = e.clientY - r.top;
    document.body.classList.add('dock-hover');
    scheduleTick();
  });
  barEl.addEventListener('pointerleave', () => { pointerX = null; document.body.classList.remove('dock-hover'); scheduleTick(); });
  window.addEventListener('blur', () => { pointerX = null; document.body.classList.remove('dock-hover'); scheduleTick(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) scheduleTick(); });

  // ---------- measure & report size ----------
  let measureQueued = false;
  // Too many apps for the screen: the preview becomes a smaller miniature, the real dock gets smaller icons.
  function fitBar() {
    if (!settings) return;
    const full = settings.taskbar.mode === 'full', body = document.body.style, size = settings.taskbar.iconSize;
    const need = () => (full ? barEl.scrollWidth : barEl.offsetWidth);
    if (PREVIEW) {
      body.zoom = '1';
      const avail = window.innerWidth - (full ? 0 : 24), kids = Array.from(itemsEl.children);
      kids.forEach((n) => { n.style.display = ''; });
      for (let i = kids.length - 1; i > 3 && avail / need() < 0.68; i--) kids[i].style.display = 'none';
      const k = Math.min(1, avail / need());
      body.zoom = k < 0.995 ? k.toFixed(3) : '1';
      return;
    }
    body.setProperty('--icon-size', size + 'px');
    const over = need() - (window.screen.width - (full ? 0 : 48));
    if (over > 0) body.setProperty('--icon-size', Math.max(20, Math.floor(size - over / (itemsEl.children.length + 1))) + 'px');
  }
  function measureNow() {
    measureQueued = false;
    fitBar();
    if (PREVIEW || !bridge || !settings) return;
    if (settings.taskbar.mode === 'full') return;
    const w = Math.ceil(barEl.offsetWidth);
    const h = Math.ceil(barEl.offsetHeight);
    if (w > 80 && h > 30) bridge.dock.resize({ width: w, height: h });
  }
  function scheduleMeasure() {
    if (measureQueued) return;
    measureQueued = true;
    requestAnimationFrame(() => requestAnimationFrame(measureNow));
  }
  if ('ResizeObserver' in window) new ResizeObserver(scheduleMeasure).observe(barEl);

  // ---------- interactions ----------
  let startWasOpenOnPress = false;
  startBtn.addEventListener('mousedown', () => { startWasOpenOnPress = startOpen; });
  startBtn.addEventListener('click', (e) => {
    ripple(startBtn.querySelector('.start-orb'), e);
    if (PREVIEW || !bridge) { flash(startBtn); return; }
    if (startWasOpenOnPress) { setStartOpen(false); bridge.dock.closeStart(); }
    else { setStartOpen(true); bridge.dock.openStart(); }
    startWasOpenOnPress = false;
  });
  addBtn.addEventListener('click', () => { if (PREVIEW || !bridge) return; setStartOpen(true); bridge.dock.openStart(); });
  mediaPill.addEventListener('click', (e) => { ripple(mediaPill, e); if (!PREVIEW && bridge) bridge.media.togglePanel(); });
  for (const [el, act] of [[mpPrev, 'previous'], [mpPlay, 'playpause'], [mpNext, 'next']]) {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      if (PREVIEW || !bridge) return;
      el.animate([{ transform: 'scale(1)' }, { transform: 'scale(.82)' }, { transform: 'scale(1)' }], { duration: 240, easing: 'cubic-bezier(.34,1.56,.64,1)' });
      bridge.media.control(act);
    });
  }
  const PREVIEW_LANGS = ['EN', 'RU'];
  let previewLangIdx = 0;
  function applyLang(code) {
    if (!langText || !/^[A-Z]{2,3}$/.test(code || '')) return;
    if (langText.textContent !== code) {
      langText.textContent = code;
      langBtn.classList.remove('pop');
      void langBtn.offsetWidth;
      langBtn.classList.add('pop');
    }
    langBtn.dataset.lang = code;
    langBtn.title = 'Раскладка: ' + code + ' · клик — переключить';
  }
  langBtn.addEventListener('click', () => {
    if (PREVIEW || !bridge) { previewLangIdx = (previewLangIdx + 1) % PREVIEW_LANGS.length; applyLang(PREVIEW_LANGS[previewLangIdx]); return; }
    bridge.dock.switchLang().then(applyLang).catch(() => {});
  });
  // wheel over the player pill or the clock changes the system volume
  let wheelAcc = 0;
  for (const el of [mediaPill, clockBtn]) el.addEventListener('wheel', (e) => {
    e.preventDefault(); if (PREVIEW || !bridge) return;
    wheelAcc += e.deltaY;
    if (Math.abs(wheelAcc) < 40) return;
    bridge.app.volume(wheelAcc > 0 ? 'down' : 'up'); wheelAcc = 0;
    popClass(el, 'vol', 260);
  }, { passive: false });
  function applyStats(s) {
    if (!s) return;
    for (const [id, v, n] of [['#stCpu', s.cpu, 'CPU'], ['#stRam', s.ram, 'RAM']]) { const r = $(id); r.style.setProperty('--p', v); r.firstElementChild.textContent = v; r.title = n + ' ' + v + '%'; }
  }
  clockBtn.addEventListener('click', () => { if (!PREVIEW && bridge) bridge.app.openStudio('overview'); });
  desktopBtn.addEventListener('click', () => { if (PREVIEW || !bridge) return; bridge.dock.showDesktop(); });
  weatherBtn.addEventListener('click', () => { if (!PREVIEW && bridge) bridge.settings.update({ weather: { on: !settings.weather.on } }); });
  weatherBtn.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!PREVIEW && bridge) bridge.app.openStudio('weather'); });
  studioBtn.addEventListener('click', () => { if (!PREVIEW && bridge) bridge.app.openStudio(); });
  function flash(el) { el.animate([{ transform: 'scale(1)' }, { transform: 'scale(.9)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'cubic-bezier(.34,1.56,.64,1)' }); }
  function setStartOpen(v) { startOpen = v; startBtn.classList.toggle('open', v); }

  // ---------- wire up ----------
  setInterval(updateClock, 500);
  updateClock();
  scheduleTick();
  scheduleMeasure();

  if (PREVIEW) {
    window.addEventListener('message', (e) => {
      const d = e.data;
      if (!d || !d.__lumen) return;
      if (d.__lumen === 'ping') { try { window.parent.postMessage({ __lumen: 'ready', page: 'dock' }, '*'); } catch {} return; }
      if (d.__lumen !== 'push') return;
      if (d.type === 'settings') applySettings(d.payload);
      else if (d.type === 'media') applyMedia(d.payload);
      else if (d.type === 'dock') applyDockData(d.payload);
    });
    try { window.parent.postMessage({ __lumen: 'ready', page: 'dock' }, '*'); } catch {}
    applyStats({ cpu: 24, ram: 48 });
    setTimeout(() => { if (!settings) applySettings({ accent: '#8b7cff', accent2: '#3fe0ff', effects: { motion: 'ultra' }, taskbar: { enabled: true, position: 'bottom', mode: 'floating', height: 74, radius: 26, tint: '#0a0e1f', opacity: 0.62, blur: 24, saturation: 1.7, glow: 0.75, liquid: 0.85, iconSize: 38, magnification: 1.4, magnifyRadius: 110, autoHide: false, showClock: true, clock24: true, clockSeconds: false, showDate: true, mediaInDock: true } }); }, 900);
  } else {
    bridge.settings.get().then(applySettings);
    bridge.settings.onChanged(applySettings);
    bridge.dock.onData(applyDockData);
    // A window that was hidden delivers its first frames late (~100 ms). Slide in only once two frames in a row are on time.
    let visSeq = 0;
    bridge.dock.onVisibility((v) => {
      const seq = ++visSeq;
      if (!v) { dockEl.classList.add('dock-hidden'); return; }
      scheduleTick();
      let last = 0, good = 0;
      const t0 = performance.now();
      const wait = (now) => {
        if (seq !== visSeq) return;
        good = last && now - last < 22 ? good + 1 : 0; last = now;
        if (good >= 2 || performance.now() - t0 > 260) dockEl.classList.remove('dock-hidden'); else requestAnimationFrame(wait);
      };
      requestAnimationFrame(wait);
    });
    if (bridge.dock.lang) bridge.dock.lang().then(applyLang).catch(() => {});
    if (bridge.dock.onLang) bridge.dock.onLang(applyLang);
    bridge.dock.onStartVis((v) => { if (!v) setStartOpen(false); });
    bridge.media.get().then(applyMedia);
    bridge.media.onState(applyMedia);
    bridge.sys.stats().then(applyStats).catch(() => {});
    bridge.sys.onStats(applyStats);
  }
})();
