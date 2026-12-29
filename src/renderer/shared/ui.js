/* Lumen shared renderer helpers. */
(function () {
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const uid = (() => { let n = 0; return (p) => (p || 'u') + (++n) + Math.random().toString(36).slice(2, 6); })();

  function icon(name, cls) {
    if (!window.LUMEN_ICONS) return '';
    const body = window.LUMEN_ICONS[name];
    if (!body) return '';
    return '<svg class="ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + '</svg>';
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function debounce(fn, ms) {
    let t = null;
    const wrapped = function () { const args = arguments, self = this; clearTimeout(t); t = setTimeout(() => { t = null; fn.apply(self, args); }, ms); };
    wrapped.flush = function () { if (t) { clearTimeout(t); t = null; fn(); } };
    wrapped.cancel = function () { clearTimeout(t); t = null; };
    return wrapped;
  }

  function rafThrottle(fn) {
    let queued = false, lastArgs = null;
    return function () {
      lastArgs = arguments;
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; fn.apply(null, lastArgs); });
    };
  }

  function hexToRgb(hex) {
    hex = String(hex || '').trim().replace('#', '');
    if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
    if (hex.length !== 6) return [139, 124, 255];
    return [parseInt(hex.slice(0, 2), 16) || 0, parseInt(hex.slice(2, 4), 16) || 0, parseInt(hex.slice(4, 6), 16) || 0];
  }
  function rgbToHex(r, g, b) {
    const h = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
    return '#' + h(r) + h(g) + h(b);
  }
  function mixRgb(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }

  function applyTheme(settings) {
    if (!settings) return;
    const root = document.documentElement;
    const a = settings.accent || '#8b7cff';
    const a2 = settings.accent2 || '#3fe0ff';
    root.style.setProperty('--accent', a);
    root.style.setProperty('--accent-2', a2);
    root.style.setProperty('--accent-rgb', hexToRgb(a).join(', '));
    const motion = (settings.effects && settings.effects.motion) || 'ultra';
    if (window.LumenI18n && settings.general) window.LumenI18n.setLang(window.LumenI18n.resolve(settings.general.language, navigator.language));
    document.body.classList.toggle('motion-off', motion === 'off');
    document.body.classList.toggle('motion-normal', motion === 'normal');
    document.body.classList.toggle('grain-on', !!(settings.effects && settings.effects.grain) && !(settings.effects && settings.effects.powerSave));
    document.body.classList.toggle('spot-on', !!(settings.effects && settings.effects.spotlight) && !(settings.effects && settings.effects.powerSave));
    document.body.classList.toggle('power-save', !!(settings.effects && settings.effects.powerSave));
  }

  let toastHost = null;
  function toast(message, type, ms) {
    if (!toastHost) {
      toastHost = document.createElement('div');
      toastHost.className = 'toast-host';
      document.body.appendChild(toastHost);
    }
    const t = document.createElement('div');
    t.className = 'toast ' + (type === 'ok' ? 'ok' : type === 'err' ? 'err' : '');
    const ic = type === 'ok' ? 'circle-check' : type === 'err' ? 'triangle-alert' : 'sparkles';
    t.innerHTML = '<span class="tico">' + icon(ic, 'sm') + '</span><span></span>';
    t.lastElementChild.textContent = window.LumenI18n ? window.LumenI18n.t(message) : message;
    toastHost.appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 380); }, ms || 2600);
  }

  function setPath(target, path, value) {
    const parts = path.split('.');
    let o = target;
    for (let i = 0; i < parts.length - 1; i++) {
      if (o[parts[i]] == null || typeof o[parts[i]] !== 'object') o[parts[i]] = {};
      o = o[parts[i]];
    }
    o[parts[parts.length - 1]] = value;
    return target;
  }
  function getPath(target, path) {
    return path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), target);
  }

  function initSpotlight() {
    document.addEventListener('pointermove', rafThrottle((e) => {
      if (!document.body.classList.contains('spot-on')) return;
      const el = e.target && e.target.closest ? e.target.closest('.spot') : null;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%');
      el.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%');
    }), { passive: true });
  }

  function initReveal() {
    const els = $$('.reveal');
    if (!('IntersectionObserver' in window)) { els.forEach((el) => el.classList.add('in')); return; }
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } }
    }, { threshold: 0.06 });
    els.forEach((el) => io.observe(el));
  }

  function initGrain() {
    // subtle animated film grain overlay rendered once into a tiled data URL
    try {
      const c = document.createElement('canvas'); c.width = 128; c.height = 128;
      const ctx = c.getContext('2d');
      const img = ctx.createImageData(128, 128);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = 140 + Math.floor(Math.random() * 115);
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      const style = document.createElement('style');
      style.textContent = 'body.grain-on::after{content:"";position:fixed;inset:-60px;pointer-events:none;z-index:900;opacity:.055;mix-blend-mode:overlay;background-image:url(' + c.toDataURL('image/png') + ');background-size:160px 160px;animation:grainShift 1.4s steps(4) infinite}@keyframes grainShift{0%{transform:translate(0,0)}25%{transform:translate(-18px,10px)}50%{transform:translate(12px,-16px)}75%{transform:translate(-8px,-8px)}100%{transform:translate(0,0)}}';
      document.head.appendChild(style);
    } catch (e) { /* ignore */ }
  }

  function hexToRgb01(hex) { const c = hexToRgb(hex); return [c[0] / 255, c[1] / 255, c[2] / 255]; }

  function relativeLum(hex) {
    const [r, g, b] = hexToRgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function hsvToHex(h, s, v) {
    h = ((h % 360) + 360) % 360; s = clamp(s, 0, 1); v = clamp(v, 0, 1);
    const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; } else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
    return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
  }

  async function extractPalette(url) {
    return new Promise((resolve) => {
      if (!url) return resolve(['#8b7cff', '#3fe0ff']);
      const img = new Image();
      img.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = 40; c.height = 40;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, 40, 40);
          const d = ctx.getImageData(0, 0, 40, 40).data;
          const buckets = new Map();
          let rs = 0, gs = 0, bs = 0, n = 0;
          for (let i = 0; i < d.length; i += 4) {
            const r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3];
            if (a < 180) continue;
            const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
            const sat = mx === 0 ? 0 : (mx - mn) / mx;
            if (sat < 0.18 || mx < 40) continue;
            rs += r; gs += g; bs += b; n++;
            const key = (r >> 5) << 6 | (g >> 5) << 3 | (b >> 5);
            const cur = buckets.get(key) || [0, 0, 0, 0];
            cur[0] += r; cur[1] += g; cur[2] += b; cur[3]++;
            buckets.set(key, cur);
          }
          if (n > 10) {
            const avg = rgbToHex(rs / n, gs / n, bs / n);
            const sorted = Array.from(buckets.values()).sort((a, b) => b[3] - a[3]);
            const top = sorted[0];
            const main = rgbToHex(top[0] / top[3], top[1] / top[3], top[2] / top[3]);
            resolve([main, avg]);
            return;
          }
          resolve(['#8b7cff', '#3fe0ff']);
        } catch (e) { resolve(['#8b7cff', '#3fe0ff']); }
      };
      img.onerror = () => resolve(['#8b7cff', '#3fe0ff']);
      img.src = url;
    });
  }

  window.UI = {
    $, $$, clamp, lerp, uid, icon, fmtTime, debounce, rafThrottle,
    hexToRgb, rgbToHex, mixRgb, hexToRgb01, relativeLum, hsvToHex,
    applyTheme, toast, setPath, getPath, initSpotlight, initReveal, initGrain, extractPalette
  };
})();
