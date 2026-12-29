/* Lumen desktop widgets: liquid-glass clock, world clock, calendar, music and system cards.
   Shared by the desktop wallpaper window and the draggable preview in the studio. */
(function () {
  const KINDS = ['clock', 'world', 'calendar', 'music', 'system'];
  const CITY_RU = {
    'Europe/London': 'Лондон', 'Europe/Berlin': 'Берлин', 'Europe/Paris': 'Париж', 'Europe/Madrid': 'Мадрид', 'Europe/Rome': 'Рим',
    'Europe/Warsaw': 'Варшава', 'Europe/Kiev': 'Киев', 'Europe/Istanbul': 'Стамбул', 'Europe/Moscow': 'Москва', 'Europe/Minsk': 'Минск',
    'Asia/Tbilisi': 'Тбилиси', 'Asia/Dubai': 'Дубай', 'Asia/Yekaterinburg': 'Екатеринбург', 'Asia/Tashkent': 'Ташкент', 'Asia/Almaty': 'Алматы',
    'Asia/Novosibirsk': 'Новосибирск', 'Asia/Bangkok': 'Бангкок', 'Asia/Shanghai': 'Шанхай', 'Asia/Tokyo': 'Токио', 'Asia/Seoul': 'Сеул',
    'Asia/Vladivostok': 'Владивосток', 'Australia/Sydney': 'Сидней', 'America/New_York': 'Нью-Йорк', 'America/Chicago': 'Чикаго',
    'America/Los_Angeles': 'Лос-Анджелес', 'America/Sao_Paulo': 'Сан-Паулу'
  };
  const CITY_EN = { 'Europe/Kiev': 'Kyiv' };
  const ZONES = Object.keys(CITY_RU);
  let lensSeq = 0;

  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function cityName(zone, lang) { return lang === 'ru' ? (CITY_RU[zone] || zone) : (CITY_EN[zone] || zone.split('/').pop().replace(/_/g, ' ')); }

  // Displacement map for a rounded glass slab: neutral in the middle, bending light inwards near the rim.
  function lensMap(w, h, radius, rim) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'); const img = ctx.createImageData(w, h); const d = img.data;
    const hw = w / 2, hh = h / 2;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const px = x + 0.5 - hw, py = y + 0.5 - hh;
      const qx = Math.abs(px) - hw + radius, qy = Math.abs(py) - hh + radius;
      const ox = Math.max(qx, 0), oy = Math.max(qy, 0), len = Math.hypot(ox, oy);
      const inside = -(len + Math.min(Math.max(qx, qy), 0) - radius);
      let nx = 0, ny = 0;
      if (len > 0) { nx = ox / len * Math.sign(px); ny = oy / len * Math.sign(py); }
      else if (qx > qy) nx = Math.sign(px); else ny = Math.sign(py);
      const k = inside < rim ? Math.pow(1 - Math.max(0, inside) / rim, 2.2) : 0;
      const i = (y * w + x) * 4;
      d[i] = 128 - nx * k * 127; d[i + 1] = 128 - ny * k * 127; d[i + 2] = 128; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return c.toDataURL('image/png');
  }

  function create(host) {
    host.classList.add('lw-host');
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'lw-defs'); svg.setAttribute('aria-hidden', 'true');
    host.appendChild(svg);
    const nodes = {};
    let st = null, lang = 'ru', media = null, stats = { cpu: 0, ram: 0, usedGb: 0, totalGb: 0, uptime: 0 }, timer = null, paused = false;

    function lensFor(card) {
      if (!card.isConnected || !card.offsetWidth) return;
      const w = Math.round(card.offsetWidth), h = Math.round(card.offsetHeight), key = w + 'x' + h;
      if (card._lens === key) return;
      card._lens = key;
      const id = card._lensId || (card._lensId = 'lwLens' + (++lensSeq));
      const r = Math.min(parseFloat(getComputedStyle(card).borderTopLeftRadius) || 0, w / 2, h / 2);
      const old = svg.querySelector('#' + id); if (old) old.remove();
      const f = document.createElementNS(NS, 'filter');
      const set = (n, o) => { for (const k of Object.keys(o)) n.setAttribute(k, o[k]); return n; };
      set(f, { id, x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' });
      const im = set(document.createElementNS(NS, 'feImage'), { x: 0, y: 0, width: w, height: h, result: 'map', preserveAspectRatio: 'none', href: lensMap(w, h, r, Math.max(10, Math.min(w, h) * 0.22)) });
      const dm = set(document.createElementNS(NS, 'feDisplacementMap'), { in: 'SourceGraphic', in2: 'map', scale: Math.round(Math.min(w, h) * 0.42), xChannelSelector: 'R', yChannelSelector: 'G' });
      f.append(im, dm); svg.appendChild(f);
      card.style.setProperty('--lens', 'url(#' + id + ')');
    }
    const ro = new ResizeObserver((entries) => { for (const e of entries) { if (e.target === host) scale(); else lensFor(e.target); } });
    ro.observe(host);
    function scale() { host.style.setProperty('--lw', (host.clientHeight / 1080 * 16 * ((st && st.widgets.scale) || 1)).toFixed(2) + 'px'); }

    // ---------- builders ----------
    const build = {
      clock(card, w) {
        card.classList.add('s-' + w.style);
        if (w.style === 'analog') {
          const face = el('div', 'lw-face');
          for (let i = 0; i < 12; i++) { const m = el('i', 'lw-mark' + (i % 3 ? '' : ' big')); m.style.transform = 'rotate(' + i * 30 + 'deg)'; face.appendChild(m); }
          card._h = el('i', 'lw-hand h'); card._m = el('i', 'lw-hand m'); card._s = el('i', 'lw-hand s');
          face.append(card._h, card._m, card._s, el('i', 'lw-pin'));
          const now = new Date();
          card._s.style.animationDelay = -(now.getSeconds() + now.getMilliseconds() / 1000) + 's';
          card.appendChild(face);
        } else {
          card._time = el('div', 'lw-time'); card._date = el('div', 'lw-date');
          card.append(card._time, card._date);
        }
      },
      world(card, w) {
        card._rows = w.zones.map((z) => {
          const r = el('div', 'lw-zone'); const tx = el('div'); const sub = el('span'); const tm = el('strong');
          tx.append(el('b', '', cityName(z, lang)), sub); r.append(tx, tm); card.appendChild(r);
          return { z, sub, tm };
        });
        if (!w.zones.length) card.appendChild(el('div', 'lw-empty', 'Города не выбраны'));
      },
      calendar(card) { card._head = el('div', 'lw-cal-head'); card._grid = el('div', 'lw-cal'); card.append(card._head, card._grid); card._key = ''; },
      music(card) {
        card._art = el('div', 'lw-art'); card._img = el('img'); card._img.alt = ''; card._img.draggable = false; card._art.appendChild(card._img);
        const tx = el('div', 'lw-mtext'); card._title = el('b'); card._artist = el('span'); card._bar = el('i'); const bar = el('div', 'lw-bar'); bar.appendChild(card._bar);
        const eq = el('div', 'lw-eq'); for (let i = 0; i < 4; i++) eq.appendChild(el('i'));
        tx.append(card._title, card._artist, bar); card.append(card._art, tx, eq);
      },
      system(card) {
        const ring = (name) => {
          const w = el('div', 'lw-ring'); const c = el('div', 'lw-ring-c'); const v = el('b'); c.appendChild(v); w.append(c, el('span', '', name)); card.appendChild(w);
          return { c, v };
        };
        card._cpu = ring('CPU'); card._ram = ring('RAM');
        card._up = el('div', 'lw-up'); card.appendChild(card._up);
      }
    };

    // ---------- painters ----------
    function hm(date, zone, seconds) {
      const o = { hour: '2-digit', minute: '2-digit', hour12: !st.taskbar.clock24 };
      if (seconds) o.second = '2-digit';
      if (zone) o.timeZone = zone;
      return new Intl.DateTimeFormat(st.taskbar.clock24 ? 'ru-RU' : 'en-US', o).format(date);
    }
    function setText(n, v) { if (n && n._src !== v) { n._src = v; n.textContent = v; } }
    const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    const paint = {
      clock(card, now) {
        const loc = lang === 'ru' ? 'ru-RU' : 'en-GB';
        if (card._h) {
          const m = now.getMinutes() + now.getSeconds() / 60;
          card._h.style.transform = 'rotate(' + ((now.getHours() % 12) * 30 + m / 2) + 'deg)';
          card._m.style.transform = 'rotate(' + m * 6 + 'deg)';
          return;
        }
        const txt = hm(now, null, st.taskbar.clockSeconds);
        if (st.widgets.clock.style === 'stack') {
          const [h, m] = txt.split(':'); const mm = String(m).replace(/\D+$/, '');
          if (card._time.dataset.v !== h + mm) { card._time.dataset.v = h + mm; card._time.replaceChildren(el('span', '', h), el('span', 'acc', mm)); }
        } else setText(card._time, txt);
        setText(card._date, cap(new Intl.DateTimeFormat(loc, { weekday: 'long', day: 'numeric', month: 'long' }).format(now)));
      },
      world(card, now) {
        for (const r of card._rows) {
          setText(r.tm, hm(now, r.z));
          setText(r.sub, cap(new Intl.DateTimeFormat(lang === 'ru' ? 'ru-RU' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: r.z }).format(now)));
        }
      },
      calendar(card, now) {
        const key = now.toDateString() + lang; if (card._key === key) return; card._key = key;
        const loc = lang === 'ru' ? 'ru-RU' : 'en-GB', y = now.getFullYear(), mo = now.getMonth();
        setText(card._head, cap(new Intl.DateTimeFormat(loc, { month: 'long', year: 'numeric' }).format(now)));
        card._grid.replaceChildren();
        for (let i = 0; i < 7; i++) card._grid.appendChild(el('em', i > 4 ? 'we' : '', new Intl.DateTimeFormat(loc, { weekday: 'short' }).format(new Date(2024, 0, 1 + i)).slice(0, 2)));
        const lead = (new Date(y, mo, 1).getDay() + 6) % 7, days = new Date(y, mo + 1, 0).getDate();
        for (let i = 0; i < lead; i++) card._grid.appendChild(el('span'));
        for (let d = 1; d <= days; d++) card._grid.appendChild(el('span', (d === now.getDate() ? 'today' : '') + ((lead + d - 1) % 7 > 4 ? ' we' : ''), String(d)));
      },
      music(card) {
        const m = media || {}, has = !!m.has, playing = has && m.status === 'playing';
        card.classList.toggle('playing', playing);
        setText(card._title, has ? (m.title || 'Без названия') : 'Ничего не играет');
        setText(card._artist, has ? (m.artist || m.app || '') : 'Включи музыку в любом плеере');
        const art = has ? (m.artUrl || '') : '';
        if (card._img.dataset.src !== art) { card._img.dataset.src = art; if (art) card._img.src = art; else card._img.removeAttribute('src'); card._art.classList.toggle('has', !!art); }
        let p = m.pos || 0; if (playing) p += Math.max(0, Math.min(5000, Date.now() - (m.ts || Date.now())));
        card._bar.style.transform = 'scaleX(' + (m.dur > 0 ? Math.min(1, p / m.dur) : 0).toFixed(4) + ')';
      },
      system(card) {
        for (const [r, v] of [[card._cpu, stats.cpu], [card._ram, stats.ram]]) { r.c.style.setProperty('--p', v); setText(r.v, v + '%'); }
        const h = Math.floor(stats.uptime / 3600), m = Math.floor(stats.uptime % 3600 / 60);
        setText(card._up, lang === 'ru' ? stats.usedGb.toFixed(1) + ' / ' + stats.totalGb.toFixed(0) + ' ГБ · в сети ' + h + ' ч ' + m + ' мин' : stats.usedGb.toFixed(1) + ' / ' + stats.totalGb.toFixed(0) + ' GB · up ' + h + ' h ' + m + ' min');
      }
    };
    function tick() {
      if (!st || paused) return;
      const now = new Date();
      for (const k of KINDS) if (nodes[k]) paint[k](nodes[k], now);
    }
    function schedule() {
      clearTimeout(timer);
      if (paused || !Object.keys(nodes).length) return;
      timer = setTimeout(() => { tick(); schedule(); }, 1000 - (Date.now() % 1000) + 8);
    }

    function update(settings, l) {
      if (!settings || !settings.widgets) return;
      st = settings; lang = l || lang;
      scale();
      host.style.setProperty('--lw-d', String(st.widgets.density == null ? 1 : st.widgets.density));
      host.style.setProperty('--lw-r', String(st.widgets.rounding == null ? 1 : st.widgets.rounding));
      host.style.setProperty('--wa', st.widgets.accent ? st.accent : '#ffffff');
      host.style.setProperty('--wb', st.widgets.accent ? st.accent2 : '#cfd8f5');
      host.classList.toggle('eco', !!st.effects.powerSave);
      for (const k of KINDS) {
        const w = st.widgets[k];
        const sig = JSON.stringify([lang, w.style, w.zones]);
        let card = nodes[k];
        if (card && (!w.on || card._sig !== sig)) {
          ro.unobserve(card); delete nodes[k];
          if (card._lensId) { const f = svg.querySelector('#' + card._lensId); if (f) f.remove(); }
          if (w.on) card.remove(); else { card.classList.add('out'); setTimeout(() => card.remove(), 320); }
          card = null;
        }
        if (w.on && !card) {
          card = nodes[k] = el('div', 'lw lw-' + k); card.dataset.kind = k; card._sig = sig;
          build[k](card, w); host.appendChild(card); ro.observe(card);
        }
        if (card && !card.classList.contains('dragging')) { card.style.left = w.x + '%'; card.style.top = w.y + '%'; }
      }
      tick(); schedule();
    }
    return {
      update, node: (k) => nodes[k] || null,
      setMedia(m) { media = m; if (nodes.music) tick(); },
      setStats(s) { if (s) { stats = s; if (nodes.system) paint.system(nodes.system); } },
      setPaused(v) { paused = !!v; host.classList.toggle('lw-paused', paused); if (!paused) tick(); schedule(); },
      destroy() { clearTimeout(timer); ro.disconnect(); host.replaceChildren(); }
    };
  }

  window.LumenWidgets = { create, ZONES, KINDS, cityName };
})();
