/* Lumen Alt+Tab renderer. The main process owns the selection; this file only turns it into motion. */
(function () {
  const { $, hexToRgb } = window.UI;
  const bridge = window.lumen;
  const I18N = window.LumenI18n;
  const body = document.body, scene = $('#scene'), shot = $('#shot'), caption = $('#caption'), iconsEl = $('#icons'), lens = $('#lens'), strip = $('#strip');
  const EASE = 'cubic-bezier(.22,1,.36,1)';
  let cards = [], n = 0, index = 0, target = 0, pos = 0, vel = 0, intro = 0, introVel = 0;
  let open = false, raf = 0, last = 0, W = 1, H = 1, cell = 52, motion = 'ultra', frames = [], shotUrl = '';

  // With many windows the row is a ring, so Alt+Shift+Tab from the first goes straight to the last one.
  const ring = () => n > 9;
  const wrap = (d) => (ring() ? d - n * Math.round(d / n) : d);

  function applySettings(s) {
    if (!s) return;
    motion = s.effects.motion;
    I18N.setLang(I18N.resolve(s.general && s.general.language, navigator.language));
    body.classList.toggle('eco', !!s.effects.powerSave);
    body.classList.toggle('still', motion === 'off');
    body.style.setProperty('--acc', hexToRgb(s.accent).join(', '));
    body.style.setProperty('--acc2', hexToRgb(s.accent2).join(', '));
  }

  function setIcon(el, it) {
    el.replaceChildren();
    if (it.icon) { const i = new Image(); i.src = it.icon; i.draggable = false; el.appendChild(i); }
    else { const b = document.createElement('b'); b.textContent = (it.app || it.title || '?').trim().charAt(0).toUpperCase(); el.appendChild(b); }
  }
  const div = (cls, parent) => { const d = document.createElement('div'); d.className = cls; if (parent) parent.appendChild(d); return d; };

  function build(it, i) {
    const [, , rw, rh] = it.rect, k = Math.min(W * 0.46 / rw, H * 0.54 / rh);
    // small windows are not blown up, thin ones keep a readable card
    const z = Math.min(k, 1.15), w = Math.max(220, Math.round(rw * z)), h = Math.max(150, Math.round(rh * z));
    const el = div('card'); el.style.cssText = `width:${w}px;height:${h}px;margin:${-h / 2}px 0 0 ${-w / 2}px;opacity:0`;
    const glow = div('glow', el), pic = new Image(); pic.className = 'pic'; pic.draggable = false; pic.onload = () => pic.classList.add('ready'); el.appendChild(pic);
    const ic = div('big-ic ico', el); setIcon(ic, it);
    const shade = div('shade', el); div('rim', el);
    if (it.img) pic.src = it.img;
    el.addEventListener('click', (e) => { e.stopPropagation(); bridge.switcher.pick(i); });
    const small = div('ico'); setIcon(small, it); small.addEventListener('click', (e) => { e.stopPropagation(); bridge.switcher.pick(i); });
    return { it, el, pic, ic, small, glow, shade, w, h };
  }

  function show(d) {
    cancelAnimationFrame(raf); raf = 0;
    W = innerWidth; H = innerHeight; n = d.items.length; index = target = d.index; vel = 0; introVel = 0; frames = [];
    // start one step back, so the very first frame already moves towards the chosen window
    pos = motion === 'off' ? target : target - d.dir * 0.85; intro = motion === 'off' ? 1 : 0;
    cards = d.items.map(build);
    scene.replaceChildren(...cards.map((c) => c.el));
    cell = Math.max(24, Math.min(58, Math.floor((W * 0.86 - 18) / n)));
    strip.style.setProperty('--cell', cell + 'px');
    iconsEl.replaceChildren(...cards.map((c) => c.small));
    shot.classList.remove('ready');
    caption.replaceChildren(); setCaption(d.dir);
    body.classList.remove('closing', 'on'); void body.offsetWidth; body.classList.add('on');
    open = true; last = 0; if (d.shot) setShot(d.shot); paint(); raf = requestAnimationFrame(tick);
  }
  function setShot(u) {
    shotUrl = u; const im = new Image();
    im.onload = () => {
      if (!open || shotUrl !== u) return;
      const w = shot.width = 430, h = shot.height = Math.round(430 * H / W), g = shot.getContext('2d'), css = getComputedStyle(body);
      g.filter = 'blur(6px) saturate(1.5)'; g.drawImage(im, -14, -14, w + 28, h + 28); g.filter = 'none';
      const fill = (x, y, r, stops) => { const q = g.createRadialGradient(x, y, 0, x, y, r); stops.forEach(([o, c]) => q.addColorStop(o, c)); g.fillStyle = q; g.fillRect(0, 0, w, h); };
      const a = css.getPropertyValue('--acc'), b = css.getPropertyValue('--acc2');
      fill(w / 2, h * 0.42, w * 0.6, [[0, 'rgba(10,12,30,.3)'], [1, 'rgba(6,8,20,.76)']]);
      fill(w * 0.1, -h * 0.1, w * 0.32, [[0, `rgba(${a},.32)`], [1, `rgba(${a},0)`]]);
      fill(w * 0.9, h * 1.1, w * 0.32, [[0, `rgba(${b},.24)`], [1, `rgba(${b},0)`]]);
      shot.classList.add('ready');
    };
    im.src = u;
  }

  function setCaption(dir) {
    const c = cards[index]; if (!c) return;
    const el = div('cap'); const t = div('t', el), a = div('a', el);
    t.textContent = c.it.title; a.textContent = I18N.t(c.it.app) + (c.it.min ? ' · ' + I18N.t('свёрнуто') : '');
    for (const o of Array.from(caption.children)) {
      if (motion === 'off' || o._out) { o.remove(); continue; }
      o._out = true; o.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-dir * 46}px)` }], { duration: 170, easing: 'ease-out', fill: 'forwards' }).onfinish = () => o.remove();
    }
    caption.appendChild(el);
    if (motion !== 'off') el.animate([{ opacity: 0, transform: `translateX(${dir * 60}px)` }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EASE });
  }

  function select(d) {
    if (!open) return;
    if (ring()) { let diff = d.index - (((target % n) + n) % n); if (diff > n / 2) diff -= n; else if (diff < -n / 2) diff += n; target += diff; } else target = d.index;
    index = d.index; setCaption(d.dir);
    if (motion === 'off') { pos = target; vel = 0; }
    if (!raf) { last = 0; raf = requestAnimationFrame(tick); }
  }

  function paint() {
    const gap = Math.min(W * 0.27, H * 0.62), far = Math.min(W * 0.1, H * 0.23), reach = Math.min(4.3, n > 9 ? (n - 1) / 2 : 4.3);
    const p = Math.max(0, intro);
    for (let i = 0; i < n; i++) {
      const c = cards[i], d = wrap(i - pos), a = Math.abs(d);
      if (a > reach) { if (c.vis !== false) { c.vis = false; c.el.style.visibility = 'hidden'; } continue; }
      if (c.vis !== true) { c.vis = true; c.el.style.visibility = 'visible'; }
      const near = Math.min(a, 1), s = Math.sign(d), e = near * near * (3 - 2 * near); // smooth centre, no jerk when a card arrives
      const x = s * (gap * (0.5 * near + 0.5 * e) + far * Math.max(0, a - 1)) * (0.45 + 0.55 * p);
      const z = -300 * e - 120 * Math.max(0, a - 1) - 420 * (1 - p);
      c.el.style.transform = `translate3d(${x.toFixed(2)}px,${((1 - p) * 60 * (1 + a * 0.35)).toFixed(2)}px,${z.toFixed(2)}px) rotateY(${(-s * 46 * e).toFixed(2)}deg)`;
      c.el.style.opacity = (Math.min(1, p * 1.5) * Math.min(1, Math.max(0, (reach - a) / 1.2))).toFixed(3);
      const zi = 100 - Math.round(a * 2) * 2 - (d > 0 ? 1 : 0); if (zi !== c.zi) { c.zi = zi; c.el.style.zIndex = zi; } // written only when the order really changes
      const lit = a < 1; if (lit !== c.lit) { c.lit = lit; c.glow.style.display = lit ? '' : 'none'; }
      if (lit) c.glow.style.opacity = (1 - e).toFixed(3);
      c.shade.style.opacity = Math.min(0.62, 0.3 * e + 0.09 * Math.max(0, a - 1)).toFixed(3);
    }
    const lp = ((pos % n) + n) % n, seam = ring() && lp > n - 1 ? (lp < n - 0.5 ? n - 1 : 0) : Math.min(n - 1, Math.max(0, ring() ? lp : pos));
    // the lens stretches with speed, like a drop of liquid
    const st = Math.min(0.42, Math.abs(vel) * 0.035);
    lens.style.transform = `translateX(${(seam * cell).toFixed(2)}px) scale(${(1 + st).toFixed(3)},${(1 - st * 0.45).toFixed(3)})`;
  }

  function tick(now) {
    raf = 0; if (!open) return;
    if (last) frames.push(now - last);
    let dt = last ? Math.min(0.05, (now - last) / 1000) : 0.008; last = now;
    const [k, c] = motion === 'ultra' ? [210, 25] : [300, 35];
    for (const h = 0.002; dt > 0; dt -= h) { // small steps: identical motion at 60 and 165 Hz
      const q = Math.min(h, dt);
      vel += ((target - pos) * k - vel * c) * q; pos += vel * q;
      introVel += ((1 - intro) * 190 - introVel * 25) * q; intro += introVel * q;
    }
    const rest = Math.abs(target - pos) < 0.0008 && Math.abs(vel) < 0.004 && Math.abs(1 - intro) < 0.001 && Math.abs(introVel) < 0.01;
    if (rest) { pos = target; vel = 0; intro = 1; introVel = 0; }
    paint();
    if (!rest) raf = requestAnimationFrame(tick);
  }

  // The chosen card grows into the exact place of its window, the rest falls back.
  function close(d) {
    if (!open) return;
    open = false; cancelAnimationFrame(raf); raf = 0; shotUrl = '';
    body.classList.add('closing'); body.classList.remove('on');
    if (motion === 'off') { scene.replaceChildren(); return; }
    cards.forEach((c, i) => {
      if (c.vis !== true) return;
      const from = { transform: c.el.style.transform, opacity: c.el.style.opacity };
      if (d.commit && i === d.index) {
        const [x, y, w, h] = c.it.rect, z = 'translate3d(' + (x + w / 2 - W / 2) + 'px,' + (y + h / 2 - H * 0.43) + 'px,0) rotateY(0deg) scale(' + (w / c.w) + ',' + (h / c.h) + ')';
        c.el.style.zIndex = '999';
        c.el.animate([Object.assign({ offset: 0, easing: EASE }, from), { offset: 0.72, transform: z, opacity: 1, easing: 'linear' }, { offset: 1, transform: z, opacity: 0 }], { duration: 360, fill: 'forwards' });
        c.glow.style.opacity = '0'; c.shade.style.opacity = '0';
      } else c.el.animate([from, { transform: from.transform + ' translate3d(0,40px,-260px)', opacity: 0 }], { duration: 200, easing: 'ease-in', fill: 'forwards' });
    });
  }

  const byId = (id) => cards.find((c) => c.it.hwnd === id);
  bridge.switcher.onOpen(show);
  bridge.switcher.onSelect(select);
  bridge.switcher.onClose(close);
  bridge.switcher.onShot((u) => setShot(u));
  bridge.switcher.onImage((id, u) => { const c = byId(id); if (c) c.pic.src = u; });
  bridge.switcher.onIcon((id, u) => { const c = byId(id); if (c) { c.it.icon = u; setIcon(c.ic, c.it); setIcon(c.small, c.it); } });
  addEventListener('wheel', (e) => { const now = performance.now(); if (open && now - (window._w || 0) > 60) { window._w = now; bridge.switcher.step(e.deltaY > 0 ? 1 : -1); } }, { passive: true });
  addEventListener('click', () => { if (open) bridge.switcher.pick(-1); });
  bridge.settings.get().then(applySettings); bridge.settings.onChanged(applySettings);
  window.__switcher = () => ({ open, n, index, pos, target, intro, frames: frames.slice(), resting: !raf });
})();
