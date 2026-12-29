/* Lumen start menu renderer. */
(function () {
  const { $, icon, hsvToHex } = window.UI;
  const bridge = window.lumen;
  if (!bridge) return;
  window.LumenI18n.attach(document.documentElement);

  const scrollEl = $('#scroll');
  const searchEl = $('#search');
  const clearBtn = $('#clearBtn');
  const pinnedGrid = $('#pinnedGrid');
  const appsGrid = $('#appsGrid');
  const resultsList = $('#resultsList');
  const secPinned = $('#secPinned');
  const secAll = $('#secAll');
  const secResults = $('#secResults');
  const noResults = $('#noResults');
  const resultCount = $('#resultCount');
  const pinnedCount = $('#pinnedCount');
  const allCount = $('#allCount');

  let apps = [];
  let pins = [];
  let settings = null;
  let glassFlag = null;
  function glassOn() { return !!(window.LumenGlass && (!settings || settings.taskbar.glassIcons !== false)); }
  let query = '';
  let results = [];
  let selIndex = 0;
  const iconCache = new Map();
  const inflight = new Map();

  $('#searchIc').innerHTML = icon('search');
  $('#clearBtn').innerHTML = icon('x', 'sm');
  $('#emptyIc').innerHTML = icon('search', 'lg');

  const iconObserver = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting) continue;
      iconObserver.unobserve(en.target);
      const holder = en.target;
      fillIcon(holder, holder.dataset.appId, holder.dataset.appName || '');
    }
  }, { root: scrollEl, rootMargin: '120px' }) : null;

  function hueFor(name) {
    let h = 0;
    for (let i = 0; i < name.length; i++) h = (h * 33 + name.charCodeAt(i)) % 360;
    return h;
  }
  function ensureLetter(holder, name) {
    holder.innerHTML = '';
    const letter = document.createElement('span');
    letter.className = 'letter-ic' + (holder.classList.contains('sm') ? ' sm' : '');
    letter.textContent = (String(name || '?').trim()[0] || '?').toUpperCase();
    const h = hueFor(name);
    letter.style.setProperty('--lc1', hsvToHex(h, 0.72, 0.96));
    letter.style.setProperty('--lc2', hsvToHex((h + 46) % 360, 0.78, 0.86));
    holder.appendChild(letter);
  }
  async function requestIcon(id) {
    if (iconCache.has(id)) return iconCache.get(id);
    if (inflight.has(id)) return inflight.get(id);
    const p = bridge.start.icon(id).then((u) => { iconCache.set(id, u || ''); inflight.delete(id); return u || ''; }).catch(() => { iconCache.set(id, ''); inflight.delete(id); return ''; });
    inflight.set(id, p);
    return p;
  }
  async function fillIcon(holder, id, name) {
    if (glassOn() && id.indexOf('app:') !== 0 && window.LumenGlass.has(id)) {
      holder.innerHTML = '';
      const gi = new Image();
      gi.className = 'glass-ic';
      gi.alt = '';
      gi.draggable = false;
      gi.src = window.LumenGlass.url(id);
      holder.appendChild(gi);
      return;
    }
    const url = await requestIcon(id);
    if (!holder.isConnected) return;
    if (url) {
      holder.innerHTML = '';
      const img = new Image();
      img.alt = '';
      img.draggable = false;
      img.onerror = () => ensureLetter(holder, name);
      img.src = url;
      holder.appendChild(img);
      const tiles = !settings || settings.taskbar.glassTiles !== false;
      holder.classList.toggle('tile', tiles);
      if (tiles) window.UI.extractPalette(url).then((p) => { const rgb = (h) => window.UI.hexToRgb(h).join(', '); holder.style.setProperty('--t1', rgb(p[0])); holder.style.setProperty('--t2', rgb(p[1])); });
    } else {
      ensureLetter(holder, name);
    }
  }
  function attachIcon(holder, app) {
    holder.dataset.appId = app.id;
    holder.dataset.appName = app.name;
    if (glassOn() && app.id.indexOf('app:') !== 0 && window.LumenGlass.has(app.id)) {
      fillIcon(holder, app.id, app.name);
    } else if (iconCache.has(app.id) && typeof iconCache.get(app.id) === 'string' && iconCache.get(app.id)) {
      fillIcon(holder, app.id, app.name);
    } else if (iconObserver) {
      iconObserver.observe(holder);
    } else {
      fillIcon(holder, app.id, app.name);
    }
  }

  function highlight(text, q) {
    const frag = document.createDocumentFragment();
    const lower = text.toLowerCase(), n = q.toLowerCase();
    const i = lower.indexOf(n);
    if (i < 0) { frag.appendChild(document.createTextNode(text)); return frag; }
    if (i > 0) frag.appendChild(document.createTextNode(text.slice(0, i)));
    const mark = document.createElement('mark');
    mark.textContent = text.slice(i, i + n.length);
    frag.appendChild(mark);
    if (i + n.length < text.length) frag.appendChild(document.createTextNode(text.slice(i + n.length)));
    return frag;
  }

  function isPinned(id) { return pins.includes(id); }
  async function togglePin(id) {
    const was = isPinned(id);
    try {
      if (was) { const r = await bridge.start.unpin(id); pins = pins.filter((x) => x !== id); }
      else { const r = await bridge.start.pin(id); if (!pins.includes(id)) pins.push(id); }
    } catch {}
    rerender();
  }
  function launch(id) { bridge.start.launch(id); }

  function buildTile(app, idx) {
    const btn = document.createElement('button');
    btn.className = 'app-tile';
    btn.style.setProperty('--d', Math.min(idx, 11) * 28 + 'ms');
    btn.title = app.name;
    const holder = document.createElement('span');
    holder.className = 'app-ic';
    const name = document.createElement('span');
    name.className = 'app-name';
    name.textContent = app.name;
    btn.appendChild(holder);
    btn.appendChild(name);
    attachIcon(holder, app);
    btn.addEventListener('click', () => launch(app.id));
    btn.addEventListener('contextmenu', (e) => { e.preventDefault(); bridge.start.context(app.id); });
    return btn;
  }
  function buildRow(app, opts) {
    const row = document.createElement('div');
    row.className = opts.result ? 'result-row' : 'app-row';
    row.tabIndex = 0;
    row.setAttribute('role', 'button');
    row.title = app.name;
    if (opts.result) row.style.setProperty('--d', Math.min(opts.idx, 10) * 22 + 'ms');
    const holder = document.createElement('span');
    holder.className = 'app-ic sm';
    const name = document.createElement('span');
    name.className = 'app-name';
    if (opts.result && query) name.appendChild(highlight(app.name, query)); else name.textContent = app.name;
    row.appendChild(holder);
    row.appendChild(name);
    if (opts.result) {
      const kind = document.createElement('span');
      kind.className = 'result-kind';
      kind.textContent = app.kind === 'builtin' ? 'Lumen' : 'Приложение';
      row.appendChild(kind);
      const arrow = document.createElement('span');
      arrow.className = 'result-arrow';
      arrow.innerHTML = icon('arrow-right', 'sm');
      row.appendChild(arrow);
    } else {
      const pin = document.createElement('span');
      pin.className = 'row-pin' + (isPinned(app.id) ? ' pinned' : '');
      pin.title = isPinned(app.id) ? 'Открепить' : 'Закрепить в доке';
      pin.innerHTML = icon(isPinned(app.id) ? 'pin-off' : 'pin', 'sm');
      pin.addEventListener('click', (e) => { e.stopPropagation(); togglePin(app.id); });
      row.appendChild(pin);
    }
    attachIcon(holder, app);
    row.addEventListener('click', () => launch(app.id));
    row.addEventListener('contextmenu', (e) => { e.preventDefault(); bridge.start.context(app.id); });
    return row;
  }

  // the right keys with the wrong layout: "ыеуфь" finds Steam, "ntktuhfv" finds Телеграм
  const EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.", RU = 'йцукенгшщзхъфывапролджэячсмитьбю';
  const swapLayout = (s) => Array.from(s, (c) => { const e = EN.indexOf(c), r = RU.indexOf(c); return e >= 0 ? RU[e] : r >= 0 ? EN[r] : c; }).join('');
  const plain = (s) => s.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  function searchApps(q) {
    const raw = q.trim().toLowerCase();
    if (!raw) return [];
    const found = rank(raw);
    return found.length ? found : rank(swapLayout(raw));
  }
  function rank(needle) {
    const words = plain(needle).split(' ').filter(Boolean), joined = words.join('');
    if (!joined) return [];
    const scored = [];
    for (const a of apps) {
      const name = plain(a.name), solid = name.replace(/ /g, '');
      const hay = name + ' ' + plain(a.keywords || '') + ' ' + plain((a.exeName || '').replace(/\.exe$/, ''));
      // every word in any order, or typed without spaces and dots: "repo" finds R.E.P.O.
      const initials = name.split(' ').map((w) => w[0]).join(''); // "rdr2", "cs"
      if (!words.every((w) => hay.includes(w)) && !solid.includes(joined) && !(joined.length > 1 && initials.startsWith(joined))) continue;
      let score = 5;
      if (solid === joined) score = 0;
      else if (solid.startsWith(joined)) score = 1;
      else if ((' ' + name).includes(' ' + words[0])) score = 2;
      else if (initials.startsWith(joined)) score = 3;
      else if (solid.includes(joined)) score = 4;
      scored.push({ a, score });
    }
    scored.sort((x, y) => x.score - y.score || x.a.name.localeCompare(y.a.name, 'ru'));
    return scored.map((s) => s.a);
  }

  function rerender() {
    const appMap = new Map(apps.map((a) => [a.id, a]));
    // pinned
    const pinnedApps = pins.map((id) => appMap.get(id)).filter(Boolean);
    pinnedGrid.innerHTML = '';
    pinnedApps.forEach((a, i) => pinnedGrid.appendChild(buildTile(a, i)));
    pinnedCount.textContent = pinnedApps.length ? String(pinnedApps.length) : '';
    // all apps
    const sorted = apps.slice().sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'builtin' ? -1 : 1;
      if (a.kind === 'builtin') return 0;
      return a.name.localeCompare(b.name, 'ru');
    });
    appsGrid.innerHTML = '';
    const frag = document.createDocumentFragment();
    for (const a of sorted) frag.appendChild(buildRow(a, { result: false }));
    appsGrid.appendChild(frag);
    allCount.textContent = sorted.length + ' шт.';
    applySearch(true);
  }

  function applySearch(resetSel) {
    if (!query.trim()) {
      secPinned.classList.remove('hidden');
      secAll.classList.remove('hidden');
      secResults.classList.add('hidden');
      results = [];
      return;
    }
    results = searchApps(query);
    if (resetSel) selIndex = results.length ? 0 : -1;
    secPinned.classList.add('hidden');
    secAll.classList.add('hidden');
    secResults.classList.remove('hidden');
    resultCount.textContent = results.length + ' найдено';
    noResults.classList.toggle('hidden', results.length > 0);
    resultsList.innerHTML = '';
    const frag = document.createDocumentFragment();
    results.forEach((a, i) => {
      const row = buildRow(a, { result: true, idx: i });
      if (i === selIndex) row.classList.add('sel');
      frag.appendChild(row);
    });
    resultsList.appendChild(frag);
    const sel = resultsList.querySelector('.result-row.sel');
    if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' });
  }

  function setQuery(q) {
    query = q;
    clearBtn.classList.toggle('hidden', !q);
    scrollEl.scrollTop = 0;
    applySearch(true);
  }
  searchEl.addEventListener('input', () => setQuery(searchEl.value));
  clearBtn.addEventListener('click', () => { searchEl.value = ''; setQuery(''); searchEl.focus(); });
  searchEl.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); if (searchEl.value) { searchEl.value = ''; setQuery(''); } else bridge.start.close(); return; }
    if (!results.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); selIndex = (selIndex + 1) % results.length; applySearch(false); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); selIndex = (selIndex - 1 + results.length) % results.length; applySearch(false); }
    else if (e.key === 'Enter') { e.preventDefault(); const a = results[selIndex]; if (a) launch(a.id); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.activeElement !== searchEl) bridge.start.close();
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); searchEl.focus(); searchEl.select(); }
  });

  function onData(d) {
    if (!d) return;
    apps = d.apps || [];
    pins = d.pins || [];
    rerender();
  }
  bridge.start.onData(onData);
  bridge.start.data().then(onData);

  $('#studioBtn').addEventListener('click', () => { bridge.start.close(); bridge.app.openStudio('overview'); });
  $('#lockBtn').addEventListener('click', () => { bridge.start.close(); bridge.app.lock(); });
  $('#quitBtn').addEventListener('click', () => { bridge.app.quit(); });

  function applySettings(s) {
    if (!s) return;
    settings = s;
    window.UI.applyTheme(s);
    const g = !s.taskbar || s.taskbar.glassIcons !== false;
    if (glassFlag !== null && g !== glassFlag && apps.length) { glassFlag = g; rerender(); }
    glassFlag = g;
  }
  bridge.settings.get().then(applySettings);
  bridge.settings.onChanged(applySettings);

  let openedAt = -1e4;
  function replayOpen() {
    const wrap = document.querySelector('.start-wrap');
    // show and focus both arrive on opening: restarting the animation midway is a visible stutter
    if (!wrap || performance.now() - openedAt < 400) return;
    openedAt = performance.now();
    wrap.classList.remove('reopen');
    void wrap.offsetWidth;
    wrap.classList.add('reopen');
  }
  if (bridge.start.onVis) bridge.start.onVis((v) => { document.querySelector('.start-wrap').classList.toggle('closing', !v); if (v) replayOpen(); });

  window.addEventListener('focus', () => { replayOpen(); setTimeout(() => { searchEl.focus(); searchEl.select(); }, 30); });
  window.addEventListener('blur', () => { setTimeout(() => { if (document.activeElement === searchEl) searchEl.blur(); }, 0); });
  searchEl.focus();
})();
