/* Lumen Now Playing panel: SMTC media card + procedural visualizer. */
(function () {
  const { $, icon, fmtTime, hexToRgb, rgbToHex, hsvToHex, fmtTime: ft, clamp, lerp } = window.UI;
  const bridge = window.lumen || null;
  const PREVIEW = new URLSearchParams(location.search).has('preview') || !bridge;

  const bodyEl = document.body;
  const card = $('#card');
  const npDot = $('#npDot');
  const npApp = $('#npApp');
  const closeBtn = $('#closeBtn');
  const artWrap = $('#artWrap');
  const art = $('#art');
  const artImg = $('#artImg');
  const artGlow = $('#artGlow');
  const artEmpty = $('#artEmpty');
  const title = $('#title');
  const artist = $('#artist');
  const album = $('#album');
  const seek = $('#seek');
  const cur = $('#cur');
  const dur = $('#dur');
  const prevBtn = $('#prevBtn');
  const playBtn = $('#playBtn');
  const nextBtn = $('#nextBtn');
  const viz = $('#viz');
  const vizMode = $('#vizMode');

  const PLAY_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.2v13.6a.9.9 0 0 0 1.38.76l10.4-6.8a.9.9 0 0 0 0-1.52L9.38 4.44A.9.9 0 0 0 8 5.2z"/></svg>';
  const PAUSE_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.2" y="5" width="4" height="14" rx="1.3"/><rect x="13.8" y="5" width="4" height="14" rx="1.3"/></svg>';
  const PREV_SVG = '<svg class="ic" viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h2.2v14H6zM20 5.6v12.8a.8.8 0 0 1-1.24.67L9.2 12.67a.8.8 0 0 1 0-1.34l9.56-6.4A.8.8 0 0 1 20 5.6z"/></svg>';
  const NEXT_SVG = '<svg class="ic" viewBox="0 0 24 24" fill="currentColor"><path d="M15.8 5H18v14h-2.2zM4 5.6v12.8a.8.8 0 0 0 1.24.67l9.56-6.4a.8.8 0 0 0 0-1.34l-9.56-6.4A.8.8 0 0 0 4 5.6z"/></svg>';

  closeBtn.innerHTML = icon('x');
  artEmpty.innerHTML = icon('music-2');
  prevBtn.innerHTML = PREV_SVG;
  nextBtn.innerHTML = NEXT_SVG;
  playBtn.innerHTML = PLAY_SVG;

  let settings = { accent: '#8b7cff', accent2: '#3fe0ff', media: { glassTint: 0.72, liquid: 0.9, visualizer: 'liquid' } };
  let state = { has: false, title: '', artist: '', album: '', status: 'stopped', pos: 0, dur: 0, art: '', artUrl: '', app: '', ts: 0 };
  let dragging = false;
  let artKey = '';
  let lastTrackKey = '';
  let palette = ['#8b7cff', '#3fe0ff'];
  let vizKind = 'liquid';
  let amp = 0.15;
  const barHeights = new Array(56).fill(0.1);

  // ---------- settings ----------
  function applySettings(s) {
    if (!s) return;
    settings = s;
    const m = s.media || {};
    bodyEl.style.setProperty('--tint', String(m.glassTint == null ? 0.72 : m.glassTint));
    bodyEl.style.setProperty('--liq', String(m.liquid == null ? 0.9 : m.liquid));
    vizKind = m.visualizer || 'liquid';
    vizMode.textContent = vizKind === 'liquid' ? 'liquid' : vizKind === 'bars' ? 'spectrum' : 'wave';
    UI.applyTheme(s);
    if (!artKey) setPalette(s.accent || '#8b7cff', s.accent2 || '#3fe0ff');
  }
  function setPalette(a, b) {
    palette = [a, b];
    bodyEl.style.setProperty('--na', a);
    bodyEl.style.setProperty('--nb', b);
    bodyEl.style.setProperty('--na-rgb', hexToRgb(a).join(', '));
    bodyEl.style.setProperty('--nb-rgb', hexToRgb(b).join(', '));
  }
  function derivePalette(pal) {
    const a = pal && pal[0];
    if (!a) return null;
    const [r, g, b] = hexToRgb(a);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let h = 0;
    if (d > 0) {
      if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
      h *= 60; if (h < 0) h += 360;
    }
    const sat = mx ? d / mx : 0.55;
    const val = mx / 255;
    const c1 = rgbToHex(clamp(r * 1.06 + 8, 0, 255), clamp(g * 1.06 + 8, 0, 255), clamp(b * 1.06 + 8, 0, 255));
    const c2 = hsvToHex(h + 44, clamp(Math.max(0.58, sat) + 0.08, 0, 1), clamp(Math.max(0.78, val) + 0.04, 0, 1));
    return [c1, c2];
  }

  // ---------- media state ----------
  function prettyApp(app) {
    let s = String(app || '').trim();
    if (!s) return '';
    if (/yandex/i.test(s)) return 'Яндекс Музыка';
    s = s.replace(/^.*[\\/]/, '').replace(/\.exe$/i, '').replace(/\.(app|desktop)$/i, '');
    const map = { spotify: 'Spotify', aimp: 'AIMP', vlc: 'VLC', telegram: 'Telegram', discord: 'Discord', music: 'Музыка', itunes: 'iTunes', applemusic: 'Apple Music', cloudmusic: 'NetEase Music', foobar2000: 'foobar2000' };
    const low = s.toLowerCase();
    if (map[low]) return map[low];
    if (/lumen/i.test(s)) return s;
    return s.replace(/[-_]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim().slice(0, 24);
  }

  async function loadArt(s) {
    const key = s.has ? (s.art || s.artUrl || '') : '';
    if (key === artKey) return;
    artKey = key;
    if (!key) {
      art.classList.remove('has-art');
      artWrap.classList.remove('has-art');
      artImg.removeAttribute('src');
      artGlow.style.backgroundImage = 'none';
      setPalette(settings.accent || '#8b7cff', settings.accent2 || '#3fe0ff');
      return;
    }
    let src = s.artData || '';
    if (!src && bridge && bridge.media && bridge.media.art && s.art) {
      try { src = await bridge.media.art(s.art); } catch { src = ''; }
    }
    if (!src) src = s.artUrl || '';
    if (artKey !== key) return;
    if (!src) {
      art.classList.remove('has-art');
      artWrap.classList.remove('has-art');
      return;
    }
    const probe = new Image();
    probe.onload = () => {
      if (artKey !== key) return;
      artImg.src = src;
      art.classList.add('has-art');
      artWrap.classList.add('has-art');
      artGlow.style.backgroundImage = 'url("' + src.replace(/"/g, '%22') + '")';
    };
    probe.onerror = () => {
      if (artKey !== key) return;
      if (s.artUrl && src !== s.artUrl) {
        const p2 = new Image();
        p2.onload = () => { if (artKey === key) { artImg.src = s.artUrl; art.classList.add('has-art'); artWrap.classList.add('has-art'); artGlow.style.backgroundImage = 'url("' + s.artUrl + '")'; } };
        p2.src = s.artUrl;
      }
    };
    probe.src = src;
    try {
      const pal = await UI.extractPalette(src);
      if (artKey !== key) return;
      const d = derivePalette(pal);
      if (d) setPalette(d[0], d[1]);
    } catch { /* keep default palette */ }
  }

  function replaySwap() {
    const meta = document.querySelector('.np-meta');
    if (!meta) return;
    meta.classList.remove('swap');
    void meta.offsetWidth;
    meta.classList.add('swap');
  }
  function applyState(s) {
    if (!s) return;
    state = s;
    const has = !!s.has;
    const playing = has && s.status === 'playing';
    const trackKey = has ? ((s.title || '') + '|' + (s.artist || '')) : '';
    if (trackKey !== lastTrackKey) {
      const wasEmpty = lastTrackKey === '';
      lastTrackKey = trackKey;
      if (has && !wasEmpty) replaySwap();
    }
    card.classList.toggle('playing', playing);
    card.classList.toggle('has-track', has);
    npApp.textContent = has ? prettyApp(s.app) : '';
    title.textContent = has ? (s.title || 'Без названия') : 'Ничего не играет';
    artist.textContent = has ? (s.artist || s.album || s.app || 'Неизвестный исполнитель') : 'Включи музыку в любом плеере — Lumen подхватит трек';
    album.textContent = has && s.album ? s.album : '';
    dur.textContent = fmtTime(Math.ceil((s.dur || 0) / 1000));
    seek.disabled = !has || !(s.dur > 0);
    playBtn.disabled = prevBtn.disabled = nextBtn.disabled = !has;
    playBtn.classList.toggle('playing', playing);
    playBtn.innerHTML = playing ? PAUSE_SVG : PLAY_SVG;
    playBtn.title = playing ? 'Пауза' : 'Плей';
    loadArt(s);
    if (!dragging) updateProgressUI();
  }

  function currentPos() {
    if (!state.has) return 0;
    let p = state.pos || 0;
    if (state.status === 'playing') p += clamp(Date.now() - (state.ts || Date.now()), 0, 5000);
    if (state.dur > 0) p = Math.min(state.dur, p);
    return Math.max(0, p);
  }
  function updateProgressUI() {
    if (dragging || !state.has || !(state.dur > 0)) {
      if (!state.has || !(state.dur > 0)) { seek.value = 0; seek.style.setProperty('--fill', '0%'); cur.textContent = '0:00'; }
      return;
    }
    const pos = currentPos();
    const ratio = clamp(pos / state.dur, 0, 1);
    seek.value = String(Math.round(ratio * 1000));
    seek.style.setProperty('--fill', (ratio * 100).toFixed(1) + '%');
    cur.textContent = fmtTime(Math.round(pos / 1000));
  }

  function sendControl(action, value) {
    if (bridge) { bridge.media.control(action, value); return; }
    try { window.parent.postMessage({ __lumen: 'control', action, value }, '*'); } catch {}
  }
  playBtn.addEventListener('click', () => { if (!state.has) return; sendControl('playpause'); });
  prevBtn.addEventListener('click', () => { if (!state.has) return; sendControl('previous'); });
  nextBtn.addEventListener('click', () => { if (!state.has) return; sendControl('next'); });
  closeBtn.addEventListener('click', () => { if (bridge) bridge.media.closePanel(); });
  if (PREVIEW) closeBtn.style.display = 'none';

  seek.addEventListener('pointerdown', () => { dragging = true; });
  seek.addEventListener('input', () => {
    dragging = true;
    const v = Number(seek.value);
    const posMs = (state.dur || 0) * v / 1000;
    seek.style.setProperty('--fill', (v / 10) + '%');
    cur.textContent = fmtTime(Math.round(posMs / 1000));
  });
  const commitSeek = () => {
    if (!state.has || !(state.dur > 0)) { dragging = false; return; }
    const v = Number(seek.value);
    const posMs = Math.round(state.dur * v / 1000);
    state.pos = posMs; state.ts = Date.now();
    dragging = false;
    sendControl('seek', posMs);
  };
  seek.addEventListener('change', commitSeek);
  seek.addEventListener('pointerup', () => { setTimeout(() => { dragging = false; }, 40); });
  seek.addEventListener('pointercancel', () => { dragging = false; });

  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space') { e.preventDefault(); if (state.has) sendControl('playpause'); }
    else if (e.code === 'ArrowRight') { e.preventDefault(); if (state.has) sendControl('seek', Math.min(state.dur - 500, currentPos() + 5000)); }
    else if (e.code === 'ArrowLeft') { e.preventDefault(); if (state.has) sendControl('seek', Math.max(0, currentPos() - 5000)); }
  });

  // ---------- visualizer ----------
  const ctx = viz.getContext('2d');
  let vw = 0, vh = 0, vdpr = 1;
  function resizeViz() {
    const r = viz.getBoundingClientRect();
    vdpr = Math.min(2, window.devicePixelRatio || 1);
    vw = Math.max(10, Math.round(r.width));
    vh = Math.max(10, Math.round(r.height));
    viz.width = Math.round(vw * vdpr);
    viz.height = Math.round(vh * vdpr);
    ctx.setTransform(vdpr, 0, 0, vdpr, 0, 0);
  }
  resizeViz();
  if ('ResizeObserver' in window) new ResizeObserver(resizeViz).observe(viz);

  function sample(x, t) {
    return 0.5 + 0.5 * (0.5 * Math.sin(x * 1.7 + t * 2.1) + 0.3 * Math.sin(x * 3.9 - t * 1.4 + 1.3) + 0.2 * Math.sin(x * 7.3 + t * 0.9 + 2.1));
  }

  function drawViz(now) {
    const t = now / 1000;
    const playing = state.has && state.status === 'playing';
    const target = playing ? 1 : 0.16;
    amp += (target - amp) * 0.08;
    const c1 = hexToRgb(palette[0]), c2 = hexToRgb(palette[1]);
    const c1s = c1.join(','), c2s = c2.join(',');
    ctx.clearRect(0, 0, vw, vh);
    ctx.save();
    if (vizKind === 'bars') {
      const n = 44, gap = 3;
      const bw = Math.max(2, (vw - 24 - gap * (n - 1)) / n);
      const x0 = (vw - (bw * n + gap * (n - 1))) / 2;
      for (let i = 0; i < n; i++) {
        const centerBias = 1 - Math.abs((i - (n - 1) / 2) / ((n - 1) / 2)) * 0.55;
        const noise = sample(i * 0.55, t * 1.6) * 0.7 + sample(i * 1.3 + 9, t * 2.4) * 0.3;
        const tgt = clamp((0.1 + noise * 0.95) * centerBias * amp, 0.06, 1);
        barHeights[i] = lerp(barHeights[i] || 0.1, tgt, 0.22);
        const h = Math.max(3, barHeights[i] * (vh - 12));
        const x = x0 + i * (bw + gap);
        const y = vh - 6 - h;
        const mix = i / (n - 1);
        const col = 'rgb(' + Math.round(lerp(c1[0], c2[0], mix)) + ',' + Math.round(lerp(c1[1], c2[1], mix)) + ',' + Math.round(lerp(c1[2], c2[2], mix)) + ')';
        const g = ctx.createLinearGradient(0, y, 0, vh - 6);
        g.addColorStop(0, 'rgba(' + Math.round(lerp(c1[0], c2[0], mix)) + ',' + Math.round(lerp(c1[1], c2[1], mix)) + ',' + Math.round(lerp(c1[2], c2[2], mix)) + ',.98)');
        g.addColorStop(1, 'rgba(' + Math.round(lerp(c1[0], c2[0], mix)) + ',' + Math.round(lerp(c1[1], c2[1], mix)) + ',' + Math.round(lerp(c1[2], c2[2], mix)) + ',.28)');
        ctx.fillStyle = g;
        ctx.shadowColor = col; ctx.shadowBlur = 10 * amp;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, bw, h, bw / 2); else ctx.rect(x, y, bw, h);
        ctx.fill();
        ctx.shadowBlur = 0;
      }
    } else if (vizKind === 'wave') {
      ctx.globalCompositeOperation = 'lighter';
      const mid = vh * 0.52;
      for (let pass = 0; pass < 2; pass++) {
        ctx.beginPath();
        for (let x = 0; x <= vw; x += 4) {
          const u = x / vw;
          const env = 0.55 + 0.45 * Math.sin(u * Math.PI);
          const y = mid + (Math.sin(u * 11 + t * 3.4) * 0.6 + Math.sin(u * 23 - t * 2.2 + 1.2) * 0.28 + Math.sin(u * 41 + t * 1.3) * 0.12) * vh * 0.3 * env * amp;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        if (pass === 0) {
          ctx.strokeStyle = 'rgba(' + c1s + ',.35)'; ctx.lineWidth = 7; ctx.shadowColor = 'rgba(' + c1s + ',.8)'; ctx.shadowBlur = 14;
        } else {
          const g = ctx.createLinearGradient(0, 0, vw, 0);
          g.addColorStop(0, 'rgba(' + c1s + ',.95)'); g.addColorStop(1, 'rgba(' + c2s + ',.95)');
          ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.shadowBlur = 6; ctx.shadowColor = 'rgba(' + c2s + ',.6)';
        }
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.shadowBlur = 0;
    } else {
      // liquid: layered flowing ribbons + drifting light blobs
      ctx.globalCompositeOperation = 'lighter';
      for (let layer = 0; layer < 3; layer++) {
        const baseY = vh * (0.42 + layer * 0.11);
        const ampY = vh * (0.22 - layer * 0.04) * amp;
        const speed = 1.1 + layer * 0.45;
        ctx.beginPath();
        for (let x = 0; x <= vw; x += 5) {
          const u = x / vw;
          const y = baseY + Math.sin(u * (5.2 + layer * 2.1) + t * speed + layer * 1.9) * ampY + Math.sin(u * 11.5 - t * speed * 0.7 + layer) * ampY * 0.34;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.lineTo(vw, vh); ctx.lineTo(0, vh); ctx.closePath();
        const g = ctx.createLinearGradient(0, 0, vw, 0);
        const al = 0.34 - layer * 0.08;
        if (layer % 2 === 0) { g.addColorStop(0, 'rgba(' + c1s + ',' + (al + .1) + ')'); g.addColorStop(0.55, 'rgba(' + c2s + ',' + al + ')'); g.addColorStop(1, 'rgba(' + c1s + ',.05)'); }
        else { g.addColorStop(0, 'rgba(' + c2s + ',.05)'); g.addColorStop(0.5, 'rgba(' + c1s + ',' + al + ')'); g.addColorStop(1, 'rgba(' + c2s + ',' + (al + .08) + ')'); }
        ctx.fillStyle = g;
        ctx.fill();
      }
      for (let k = 0; k < 3; k++) {
        const bx = (0.2 + 0.3 * k + 0.16 * Math.sin(t * (0.5 + k * 0.17) + k * 2.2)) * vw;
        const by = vh * (0.5 + 0.22 * Math.cos(t * (0.4 + k * 0.13) + k));
        const rad = (16 + 10 * Math.sin(t * 0.9 + k)) * (0.6 + amp * 0.8);
        const rg = ctx.createRadialGradient(bx, by, 0, bx, by, rad);
        const cc = k % 2 === 0 ? c1s : c2s;
        rg.addColorStop(0, 'rgba(' + cc + ',' + (0.5 * amp + 0.1).toFixed(3) + ')');
        rg.addColorStop(1, 'rgba(' + cc + ',0)');
        ctx.fillStyle = rg;
        ctx.fillRect(bx - rad, by - rad, rad * 2, rad * 2);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.restore();
  }

  let lastUi = 0;
  function frame(now) {
    drawViz(now);
    if (now - lastUi > 90) { lastUi = now; updateProgressUI(); }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---------- wire up ----------
  window.LumenI18n.attach(document.documentElement);
  let openedAt = -1e4;
  function replayOpen() {
    const wrap = document.querySelector('.np-wrap');
    if (!wrap || performance.now() - openedAt < 400) return;
    openedAt = performance.now();
    wrap.classList.remove('closing');
    wrap.classList.remove('reopen');
    void wrap.offsetWidth;
    wrap.classList.add('reopen');
  }
  window.addEventListener('focus', replayOpen);
  if (PREVIEW) {
    window.addEventListener('message', (e) => {
      const d = e.data;
      if (!d || !d.__lumen) return;
      if (d.__lumen === 'ping') { try { window.parent.postMessage({ __lumen: 'ready', page: 'nowplaying' }, '*'); } catch {} return; }
      if (d.__lumen !== 'push') return;
      if (d.type === 'settings') applySettings(d.payload);
      else if (d.type === 'media') applyState(d.payload);
    });
    try { window.parent.postMessage({ __lumen: 'ready', page: 'nowplaying' }, '*'); } catch {}
    applySettings(settings);
  } else {
    bridge.settings.get().then(applySettings);
    bridge.settings.onChanged(applySettings);
    bridge.media.get().then(applyState);
    bridge.media.onState(applyState);
    bridge.panel.onVis((v) => { document.querySelector('.np-wrap').classList.toggle('closing', !v); if (v) replayOpen(); });
  }
})();
