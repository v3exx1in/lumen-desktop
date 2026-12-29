/* Lumen weather: snow, rain, petals, leaves and fireflies on a transparent canvas.
   One engine for the layer above all windows, for the desktop wallpaper and for the studio preview. */
(function () {
  const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a);
  // n: particles on a full HD screen at 100%, v: fall speed px/s, r: size range px
  const KINDS = {
    snow: { n: 520, v: 62, r: [2, 7.5], sway: 22 },
    crystals: { n: 150, v: 48, r: [6, 15], sway: 26 },
    rain: { n: 520, v: 980, r: [11, 26], sway: 0 },
    sakura: { n: 90, v: 66, r: [6, 12], sway: 46 },
    leaves: { n: 60, v: 78, r: [9, 18], sway: 60 },
    fireflies: { n: 70, v: 0, r: [5, 13], sway: 34 }
  };
  const TINTS = { sakura: ['#ffd3e2', '#ffb3cf', '#ff9cc0'], leaves: ['#e8963c', '#d1602b', '#c9a227', '#9c3f22'] };
  const BIN = 6; // width of one snowdrift column, px

  function sprite(size, draw) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d'); x.translate(size / 2, size / 2); draw(x, size / 2); return c;
  }
  function rgba(hex, a) { const n = parseInt(hex.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; }
  function glow(color, core) {
    return sprite(64, (x, r) => {
      const g = x.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, rgba(color, 1)); g.addColorStop(core, rgba(color, .85)); g.addColorStop(1, rgba(color, 0));
      x.fillStyle = g; x.fillRect(-r, -r, r * 2, r * 2);
    });
  }
  function crystal(color, v) {
    return sprite(96, (x, r) => {
      x.strokeStyle = color; x.lineCap = 'round'; x.shadowColor = rgba(color, .7); x.shadowBlur = 5;
      const R = r * .82;
      for (let i = 0; i < 6; i++) {
        x.save(); x.rotate(i * TAU / 6);
        x.lineWidth = 4; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -R); x.stroke();
        x.lineWidth = 3;
        for (const [at, len] of [[[.42, .3], [.7, .22]], [[.3, .2], [.52, .3], [.76, .16]], [[.58, .36]]][v]) {
          x.beginPath(); x.moveTo(-len * R, -(at + len * .6) * R); x.lineTo(0, -at * R); x.lineTo(len * R, -(at + len * .6) * R); x.stroke();
        }
        x.restore();
      }
    });
  }
  function petal(color) {
    return sprite(64, (x, r) => {
      const g = x.createLinearGradient(0, -r, 0, r); g.addColorStop(0, '#fff6fa'); g.addColorStop(.5, color); g.addColorStop(1, rgba(color, .8));
      x.fillStyle = g; x.beginPath(); x.moveTo(0, r * .85);
      x.bezierCurveTo(-r * .95, r * .1, -r * .6, -r * .9, -r * .12, -r * .78); x.lineTo(0, -r * .55); x.lineTo(r * .12, -r * .78);
      x.bezierCurveTo(r * .6, -r * .9, r * .95, r * .1, 0, r * .85); x.fill();
    });
  }
  function leaf(color) {
    return sprite(64, (x, r) => {
      const g = x.createLinearGradient(-r, -r, r, r); g.addColorStop(0, '#f6cf6a'); g.addColorStop(.45, color); g.addColorStop(1, color);
      x.fillStyle = g; x.beginPath(); x.moveTo(0, -r * .92); x.bezierCurveTo(r * .85, -r * .45, r * .6, r * .5, 0, r * .66); x.bezierCurveTo(-r * .6, r * .5, -r * .85, -r * .45, 0, -r * .92); x.fill();
      x.strokeStyle = 'rgba(70,25,5,.45)'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, -r * .75); x.lineTo(0, r * .95); x.stroke();
      x.lineWidth = 1.2; for (const y of [-.35, 0, .32]) { x.beginPath(); x.moveTo(-r * .32, y * r - r * .16); x.lineTo(0, y * r); x.lineTo(r * .32, y * r - r * .16); x.stroke(); }
    });
  }
  function spritesFor(kind, color) {
    if (kind === 'snow') return [glow(color, .4)];
    if (kind === 'crystals') return [0, 1, 2].map((v) => crystal(color, v));
    if (kind === 'fireflies') return [glow(color === '#ffffff' ? '#ffe27a' : color, .12)];
    if (kind === 'sakura') return TINTS.sakura.map(petal);
    if (kind === 'leaves') return TINTS.leaves.map(leaf);
    return [];
  }

  function create(canvas, opts) {
    opts = opts || {};
    const x = canvas.getContext('2d');
    let cfg = { kind: 'snow', amount: .5, speed: 1, size: 1, wind: .15, opacity: .85, color: '#ffffff', pile: false, mouse: true, fps: '60' };
    let W = 0, H = 0, parts = [], sprites = [], look = '', raf = 0, last = 0, acc = 0, time = 0, drift = null, px = -1e4, py = -1e4, mvx = 0, mvy = 0, frames = 0;
    const scale = opts.scale || (() => 1); // the preview is a miniature of the real screen
    let k = 1;

    function spawn(p, anywhere) {
      const d = KINDS[cfg.kind];
      p.z = Math.pow(Math.random(), 1.6) * .75 + .25; // far flakes are smaller, slower and fainter
      p.r = (d.r[0] + (d.r[1] - d.r[0]) * p.z * rnd(.7, 1)) * cfg.size * k;
      p.x = rnd(-.12, 1.12) * W; p.y = anywhere ? rnd(-.05, 1) * H : -p.r * 2 - rnd(0, H * .08);
      p.ph = rnd(0, TAU); p.f = rnd(.35, 1.1); p.a = rnd(0, TAU); p.s = rnd(-1, 1); p.i = Math.random() * 12 | 0; p.vx = p.vy = 0;
      return p;
    }
    function fit() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      k = scale();
      if (w !== W || h !== H) { W = canvas.width = w; H = canvas.height = h; drift = null; parts.forEach((p) => spawn(p, true)); }
      const n = Math.min(3000, Math.round(KINDS[cfg.kind].n * cfg.amount * Math.max(.12, W * H / (k * k) / 2073600)));
      while (parts.length < n) parts.push(spawn({}, true));
      if (parts.length > n) parts.length = n;
    }
    function settle(p) { // the flake lands on the drift and spreads to its neighbours
      const i = Math.floor(p.x / BIN); if (i < 1 || i >= drift.length - 1) return;
      const max = 30 * k * (.75 + .25 * Math.sin(i * .11) * Math.sin(i * .037));
      if (drift[i] >= max) return;
      const v = p.r * p.r * .055 * (opts.pileRate || 1);
      drift[i] += v * .5; drift[i - 1] += v * .25; drift[i + 1] += v * .25;
    }
    function step(dt) {
      const d = KINDS[cfg.kind], sp = cfg.speed, gust = cfg.wind + Math.sin(time * .23) * .12 + Math.sin(time * .071 + 2) * .1;
      const wind = gust * (cfg.kind === 'rain' ? 420 : 150) * k, piling = cfg.pile && (cfg.kind === 'snow' || cfg.kind === 'crystals');
      if (piling && !drift) drift = new Float32Array(Math.ceil(W / BIN) + 2); else if (!piling) drift = null;
      if (piling) for (let i = 1, q = (time * 40 | 0) % 7; i < drift.length - 1; i += 7) { const j = Math.min(drift.length - 2, i + q); drift[j] += ((drift[j - 1] + drift[j + 1]) / 2 - drift[j]) * .3; }
      const R = 120 * k, push = cfg.mouse && px > -1e3;
      for (const p of parts) {
        p.ph += p.f * dt * 1.7; p.a += p.s * dt * 1.4;
        if (cfg.kind === 'fireflies') { p.x += (Math.sin(p.ph) * d.sway + wind * .25) * p.z * dt * sp * k; p.y += Math.cos(p.ph * .73 + p.a) * d.sway * p.z * dt * sp * k; }
        else { p.x += (wind * p.z + Math.sin(p.ph) * d.sway * k) * dt * sp; p.y += d.v * (.35 + p.z * .75) * k * dt * sp; }
        if (push) { // the pointer pushes the air around it
          const dx = p.x - px, dy = p.y - py, q = dx * dx + dy * dy;
          if (q < R * R && q > 1) { const l = Math.sqrt(q), f = (1 - l / R); p.vx += (dx / l * 260 * k + mvx * .5) * f * dt * 5; p.vy += (dy / l * 200 * k + mvy * .35) * f * dt * 5; }
        }
        if (p.vx || p.vy) { const e = Math.exp(-dt * 2.4); p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= e; p.vy *= e; }
        const m = p.r * 2 + 4;
        if (p.x < -W * .12 - m) p.x = W * 1.12; else if (p.x > W * 1.12 + m) p.x = -W * .12;
        const ground = drift && p.z > .5 && p.x > 0 && p.x < W ? H - drift[p.x / BIN | 0] : H + m;
        if (p.y > ground) { if (drift && ground < H + m) settle(p); spawn(p, cfg.kind === 'fireflies'); }
        else if (p.y < -H * .1 - m) p.y = cfg.kind === 'fireflies' ? H : -m;
      }
      mvx *= .86; mvy *= .86;
    }
    function draw() {
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, H);
      const kind = cfg.kind, o = cfg.opacity;
      if (kind === 'rain') {
        const lean = (cfg.wind + Math.sin(time * .23) * .12) * .42;
        x.lineCap = 'round'; x.strokeStyle = cfg.color === '#ffffff' ? '#cfe2ff' : cfg.color;
        for (let b = 0; b < 3; b++) { // three depths, one path each: hundreds of drops cost three strokes
          x.globalAlpha = o * (.22 + b * .2); x.lineWidth = (.8 + b * .5) * k * Math.min(1.6, cfg.size); x.beginPath();
          for (const p of parts) if ((p.z > .75 ? 2 : p.z > .5 ? 1 : 0) === b) { x.moveTo(p.x, p.y); x.lineTo(p.x - lean * p.r, p.y - p.r); }
          x.stroke();
        }
      } else if (sprites.length) for (const p of parts) {
        const im = sprites[p.i % sprites.length], r = p.r;
        x.globalAlpha = o * (kind === 'fireflies' ? Math.max(0, Math.sin(p.ph * 1.3 + p.i)) : .35 + p.z * .65);
        if (kind === 'snow' || kind === 'fireflies') { x.drawImage(im, p.x - r, p.y - r, r * 2, r * 2); continue; }
        const c = Math.cos(p.a), s = Math.sin(p.a), flat = kind === 'crystals' ? 1 : .35 + .65 * Math.abs(Math.cos(p.ph)); // petals and leaves tumble
        x.setTransform(c, s, -s * flat, c * flat, p.x, p.y); x.drawImage(im, -r, -r, r * 2, r * 2);
      }
      if (drift) {
        x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = Math.min(1, o + .1);
        x.beginPath(); x.moveTo(0, H);
        for (let i = 0; i < drift.length; i++) x.lineTo(i * BIN, H - drift[i]);
        x.lineTo(W, H); x.closePath();
        const g = x.createLinearGradient(0, H - 34 * k, 0, H); g.addColorStop(0, cfg.color); g.addColorStop(1, rgba(cfg.color, .72)); x.fillStyle = g; x.fill();
      }
      x.globalAlpha = 1;
    }
    function frame(now) {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(100, now - last); last = now; acc += dt;
      const min = cfg.fps === 'max' ? 0 : 1000 / Number(cfg.fps);
      if (acc < min - 2) return;
      const s = Math.min(.05, acc / 1000); acc = 0; time += s; frames++;
      fit(); step(s); draw();
    }
    const api = {
      setConfig(c) {
        const kind = cfg.kind; cfg = Object.assign({}, cfg, c);
        if (!KINDS[cfg.kind]) cfg.kind = 'snow';
        const l = cfg.kind + cfg.color + cfg.size;
        if (l !== look) { look = l; sprites = spritesFor(cfg.kind, cfg.color); if (W) parts.forEach((p) => { if (kind !== cfg.kind) spawn(p, true); else { const y = p.y, px0 = p.x; spawn(p, true); p.x = px0; p.y = y; } }); }
      },
      start() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } },
      stop() { cancelAnimationFrame(raf); raf = 0; },
      clear() { api.stop(); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, W, H); drift = null; },
      setPointer(u, v) { const nx = u * W, ny = v * H; if (px > -1e3) { mvx = Math.max(-900, Math.min(900, (nx - px) * 30)); mvy = Math.max(-900, Math.min(900, (ny - py) * 30)); } px = nx; py = ny; },
      isRunning: () => !!raf,
      state: () => ({ running: !!raf, kind: cfg.kind, count: parts.length, frames, w: W, h: H, drift: drift ? Math.max(...drift) : 0 })
    };
    return api;
  }
  window.LumenWeather = { create, KINDS: Object.keys(KINDS) };
})();
