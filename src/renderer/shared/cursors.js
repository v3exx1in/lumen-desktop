/* Lumen cursor art: vector + pixel cursor schemes, drawn on canvas and packed into Windows .cur files by the main process. */
(function () {
  const ALL_ROLES = ['Arrow', 'Help', 'AppStarting', 'Wait', 'Crosshair', 'IBeam', 'NWPen', 'No', 'SizeNS', 'SizeWE', 'SizeNWSE', 'SizeNESW', 'SizeAll', 'Hand', 'UpArrow'];

  const SCHEMES = [
    {
      id: 'liquid-glass', name: 'Liquid Glass', desc: 'Стеклянный градиент с бликами', colors: ['#b7a6ff', '#6c8cff', '#3fe0ff'], outline: '#ffffff', shadow: 'rgba(8,10,32,.55)', gloss: 0.55, glow: 'rgba(110,140,255,.0)', swatch: 'linear-gradient(135deg,#b7a6ff,#6c8cff 50%,#3fe0ff)'
    },
    {
      id: 'neon-pulse', name: 'Neon Pulse', desc: 'Тёмное стекло с неоновым контуром', colors: ['#ff3df2', '#9b5cff', '#3df2ff'], outline: '#ff5cf5', outline2: '#3df2ff', fill: '#100c2a', shadow: 'rgba(0,0,0,.5)', glow: 'rgba(255,61,242,.85)', gloss: 0.22, swatch: 'linear-gradient(135deg,#ff3df2,#3df2ff)'
    },
    {
      id: 'sakura', name: 'Sakura Dream', desc: 'Нежно-розовое стекло', colors: ['#ffd6ea', '#ff8fc7', '#b58cff'], outline: '#ffffff', shadow: 'rgba(60,10,40,.45)', gloss: 0.6, glow: 'rgba(255,143,199,.35)', swatch: 'linear-gradient(135deg,#ffd6ea,#ff8fc7 55%,#b58cff)'
    },
    {
      id: 'chrome', name: 'Liquid Chrome', desc: 'Жидкий металл с холодным блеском', colors: ['#ffffff', '#b9c6e6', '#6f80ab'], outline: '#f4f7ff', fill: null, shadow: 'rgba(0,0,0,.55)', gloss: 0.7, glow: 'rgba(170,200,255,.25)', swatch: 'linear-gradient(135deg,#ffffff,#b9c6e6 45%,#6f80ab)'
    },
    {
      id: 'pixel-quest', name: 'Pixel Quest', desc: 'Пиксельный ретро-указатель', colors: ['#c8ff4d', '#5cf2c8', '#4dc8ff'], outline: '#0b0e20', shadow: 'rgba(0,0,0,.45)', pixel: true, gloss: 0, glow: 'rgba(120,255,170,.35)', swatch: 'linear-gradient(135deg,#c8ff4d,#5cf2c8 55%,#4dc8ff)'
    },
    {
      id: 'mono', name: 'Mono Classic', desc: 'Чистый белый указатель с чёрным контуром', colors: ['#ffffff', '#f2f4fb', '#d7dcec'], outline: '#0a0c16', shadow: 'rgba(0,0,0,.45)', gloss: 0.3, glow: 'rgba(0,0,0,0)', swatch: 'linear-gradient(135deg,#ffffff,#cfd5e6)'
    },
    {
      id: 'royal-gold', name: 'Royal Gold', desc: 'Чёрное золото с тёплым блеском', colors: ['#fff3c4', '#ffc84d', '#c9821a'], outline: '#2a1806', shadow: 'rgba(30,15,0,.5)', gloss: 0.6, glow: 'rgba(255,205,90,.45)', swatch: 'linear-gradient(135deg,#fff3c4,#ffc84d 50%,#c9821a)'
    },
    {
      id: 'toxic-void', name: 'Toxic Void', desc: 'Кислотный неон на тёмном стекле', colors: ['#c8ff3d', '#3dffb0', '#1fd0ff'], outline: '#7dff3d', outline2: '#1fffc2', fill: '#0a1710', shadow: 'rgba(0,0,0,.5)', glow: 'rgba(110,255,140,.8)', gloss: 0.2, swatch: 'linear-gradient(135deg,#c8ff3d,#3fffb0 55%,#1fd0ff)'
    }
  ];

  const byId = {};
  SCHEMES.forEach((s) => { byId[s.id] = s; });

  const ARROW = [[3.2, 2.6], [3.2, 35.2], [11.5, 27.8], [18.2, 42.4], [23.6, 40.1], [17, 25.8], [29.4, 25.3]];

  const PIXEL_ARROW = [
    '##..............',
    '#+#.............',
    '#++#............',
    '#+++#...........',
    '#++++#..........',
    '#+++++#.........',
    '#++++++#........',
    '#+++++++#.......',
    '#++++++++#......',
    '#+++++++++#.....',
    '#++++++#####....',
    '#+++#++#........',
    '#++##++#........',
    '#+#.#++#........',
    '##..#++#........',
    '#....##.........'
  ];
  const PIXEL_HAND = [
    '......##........',
    '.....#++#.......',
    '.....#++#.......',
    '.....#++#.......',
    '.....#++#.......',
    '.....#++###.....',
    '.....#++#+##....',
    '.##..#++#+++#...',
    '#++##+++#++++#..',
    '#+++++++++++++#.',
    '.#++++++++++++#.',
    '..#++++++++++#..',
    '...#+++++++++#..',
    '....#+++++++#...',
    '.....#######....',
    '................'
  ];

  function grad(ctx, s, x0, y0, x1, y1) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, s.colors[0]);
    g.addColorStop(0.5, s.colors[1]);
    g.addColorStop(1, s.colors[2]);
    return g;
  }

  function arrowPath() {
    const p = new Path2D();
    ARROW.forEach(([x, y], i) => { if (i === 0) p.moveTo(x, y); else p.lineTo(x, y); });
    p.closePath();
    return p;
  }

  function drawVectorArrow(ctx, s, scale, dx, dy) {
    ctx.save();
    ctx.translate(dx || 0, dy || 0);
    if (scale && scale !== 1) { ctx.translate(24, 24); ctx.scale(scale, scale); ctx.translate(-24, -24); }
    const p = arrowPath();
    // outline / glow pass
    ctx.save();
    ctx.shadowColor = s.shadow || 'rgba(0,0,0,.45)';
    ctx.shadowBlur = 3.2; ctx.shadowOffsetY = 1.2;
    if (s.glow && !/rgba\([^)]*,0\)$/.test(s.glow)) { ctx.shadowColor = s.glow; ctx.shadowBlur = 6; }
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = s.fill || s.outline; ctx.lineWidth = 5.2;
    ctx.fillStyle = s.fill || s.outline;
    if (s.outline2 && s.fill) {
      // dual-tone neon rim: outer stroke in outline2, inner in outline
      ctx.strokeStyle = s.outline2; ctx.stroke(p); ctx.fill(p);
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = s.outline; ctx.lineWidth = 3.2; ctx.stroke(p);
    } else {
      ctx.stroke(p); ctx.fill(p);
    }
    ctx.restore();
    // fill pass
    if (s.fill && s.outline2) {
      ctx.fillStyle = s.fill; ctx.fill(p);
      // inner fine gradient line along top-left edge
      ctx.save(); ctx.clip(p);
      ctx.strokeStyle = grad(ctx, s, 4, 3, 28, 34); ctx.lineWidth = 2.6; ctx.lineJoin = 'round';
      const inner = new Path2D();
      inner.moveTo(5.4, 4.9); inner.lineTo(5.4, 31.4); inner.lineTo(11.6, 25.6);
      ctx.globalAlpha = 0.95; ctx.stroke(inner);
      ctx.restore();
    } else {
      ctx.fillStyle = grad(ctx, s, 5, 3, 28, 40); ctx.fill(p);
    }
    // gloss
    if (s.gloss > 0.01) {
      ctx.save(); ctx.clip(p);
      ctx.globalAlpha = s.gloss;
      ctx.fillStyle = '#ffffff';
      const gl = new Path2D();
      gl.moveTo(5.2, 6.2); gl.lineTo(5.2, 26.5); gl.lineTo(9.6, 22.2); gl.lineTo(8.4, 10.5); gl.closePath();
      ctx.fill(gl);
      ctx.globalAlpha = s.gloss * 0.65;
      const gl2 = new Path2D();
      gl2.moveTo(12.2, 27.8); gl2.lineTo(15.8, 24.2); gl2.lineTo(19.6, 33.4); gl2.lineTo(17.6, 34.4); gl2.closePath();
      ctx.fill(gl2);
      ctx.restore();
    }
    ctx.restore();
  }

  function handShapes(ctx) {
    ctx.beginPath(); ctx.roundRect(12.5, 17, 23.5, 23.5, 8.5);
    ctx.roundRect(16.2, 4, 6.6, 25, 3.3);
    ctx.moveTo(30.8, 15.8); ctx.arc(26.4, 15.8, 4.4, 0, Math.PI * 2); ctx.closePath();
    ctx.moveTo(35.6, 16.6); ctx.arc(31.5, 16.6, 4.1, 0, Math.PI * 2); ctx.closePath();
    ctx.moveTo(39.7, 20); ctx.arc(35.9, 20, 3.8, 0, Math.PI * 2); ctx.closePath();
    // thumb
    ctx.save(); ctx.translate(15.4, 31.6); ctx.rotate(-0.68); ctx.roundRect(-3.6, -16, 7.2, 17.5, 3.6); ctx.restore();
  }

  function drawVectorHand(ctx, s) {
    ctx.save();
    ctx.shadowColor = (s.glow && !/rgba\([^)]*,0\)$/.test(s.glow)) ? s.glow : s.shadow;
    ctx.shadowBlur = 3.4; ctx.shadowOffsetY = 1.2;
    // sticker outline
    handShapes(ctx);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.lineWidth = 5.2;
    if (s.outline2 && s.fill) {
      ctx.strokeStyle = s.outline2; ctx.stroke();
      ctx.shadowColor = 'transparent';
      handShapes(ctx); ctx.strokeStyle = s.outline; ctx.lineWidth = 3.2; ctx.stroke();
    } else {
      ctx.strokeStyle = s.fill || s.outline; ctx.stroke();
    }
    ctx.shadowColor = 'transparent';
    handShapes(ctx);
    ctx.fillStyle = (s.outline2 && s.fill) ? s.fill : grad(ctx, s, 8, 4, 38, 42);
    ctx.fill();
    if (s.gloss > 0.01) {
      ctx.save(); ctx.globalAlpha = s.gloss;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.roundRect(18, 6.2, 2.3, 14, 1.2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(23, 22.5, 5.5, 2.6, -0.35, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawStrokeShape(ctx, s, lw, drawPath, extraCap) {
    ctx.save();
    ctx.lineCap = extraCap || 'round'; ctx.lineJoin = 'round';
    ctx.shadowColor = (s.glow && !/rgba\([^)]*,0\)$/.test(s.glow)) ? s.glow : s.shadow;
    ctx.shadowBlur = 3; ctx.shadowOffsetY = 1;
    ctx.strokeStyle = s.fill || s.outline; ctx.lineWidth = lw + 4.6; ctx.stroke(drawPath());
    if (s.outline2 && s.fill) {
      ctx.shadowColor = 'transparent'; ctx.strokeStyle = s.outline; ctx.lineWidth = lw + 2.2; ctx.stroke(drawPath());
      ctx.strokeStyle = grad(ctx, s, 6, 6, 42, 42); ctx.lineWidth = lw; ctx.stroke(drawPath());
    } else {
      ctx.shadowColor = 'transparent'; ctx.strokeStyle = grad(ctx, s, 6, 6, 42, 42); ctx.lineWidth = lw; ctx.stroke(drawPath());
    }
    ctx.restore();
  }

  function drawPixelBitmap(ctx, s, rows, cell, offsetX, offsetY) {
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === '.') continue;
        if (ch === '#') ctx.fillStyle = s.outline;
        else {
          const t = (x + y) / (row.length + rows.length - 2);
          ctx.fillStyle = t < 0.5 ? mixHex(s.colors[0], s.colors[1], t * 2) : mixHex(s.colors[1], s.colors[2], (t - 0.5) * 2);
        }
        ctx.fillRect(offsetX + x * cell, offsetY + y * cell, cell + 0.02, cell + 0.02);
      }
    }
    // pixel highlight on the arrow
    if (rows === PIXEL_ARROW) {
      ctx.fillStyle = 'rgba(255,255,255,.62)';
      ctx.fillRect(offsetX + 2 * cell, offsetY + 2 * cell, cell, cell);
      ctx.fillRect(offsetX + 2 * cell, offsetY + 3 * cell, cell, cell);
      ctx.fillStyle = 'rgba(255,255,255,.32)';
      ctx.fillRect(offsetX + 3 * cell, offsetY + 4 * cell, cell, cell);
    }
  }

  function hexToRgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function mixHex(a, b, t) {
    const A = hexToRgb(a), B = hexToRgb(b);
    const c = A.map((v, i) => Math.round(v + (B[i] - v) * Math.max(0, Math.min(1, t))));
    return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
  }

  function drawResize(ctx, s, angle, fourWay) {
    ctx.save(); ctx.translate(24, 24); ctx.rotate(angle * Math.PI / 180);
    const shape = () => {
      const p = new Path2D();
      // vertical double arrow
      p.moveTo(24, 4); p.lineTo(31.5, 13.5); p.lineTo(26.4, 13.5); p.lineTo(26.4, 34.5); p.lineTo(31.5, 34.5); p.lineTo(24, 44); p.lineTo(16.5, 34.5); p.lineTo(21.6, 34.5); p.lineTo(21.6, 13.5); p.lineTo(16.5, 13.5); p.closePath();
      return p;
    };
    const fillShape = (path) => {
      ctx.save();
      ctx.shadowColor = (s.glow && !/rgba\([^)]*,0\)$/.test(s.glow)) ? s.glow : s.shadow; ctx.shadowBlur = 3; ctx.shadowOffsetY = 1;
      ctx.lineJoin = 'round'; ctx.strokeStyle = s.outline; ctx.lineWidth = 5; ctx.stroke(path); ctx.fillStyle = s.outline; ctx.fill(path);
      ctx.restore();
      ctx.fillStyle = grad(ctx, s, -16, -20, 18, 20); ctx.fill(path);
    };
    fillShape(shape());
    if (fourWay) { ctx.rotate(Math.PI / 2); fillShape(shape()); }
    ctx.restore();
  }

  function drawRole(ctx, schemeId, role, size) {
    const s = byId[schemeId] || SCHEMES[0];
    const k = size / 48;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, 48, 48);
    ctx.imageSmoothingEnabled = !s.pixel;

    if (s.pixel) {
      const cell = 3;
      if (role === 'Arrow' || role === 'NWPen') { drawPixelBitmap(ctx, s, PIXEL_ARROW, cell, 0, 0); return; }
      if (role === 'Hand') { drawPixelBitmap(ctx, s, PIXEL_HAND, cell, 0, 0); return; }
      if (role === 'Help') { drawVectorArrow(ctx, s, 0.8, -3.5, -2.5); drawBadge(ctx, s); return; }
      if (role === 'AppStarting') { drawVectorArrow(ctx, s, 0.82, -2.5, -2.5); drawSpinnerDots(ctx, s); return; }
      if (role === 'UpArrow') { drawPixelBitmap(ctx, s, PIXEL_ARROW, cell, 0, 0); return; }
    } else {
      if (role === 'Arrow' || role === 'NWPen' || role === 'UpArrow') { drawVectorArrow(ctx, s, 1, 0, 0); return; }
      if (role === 'Hand') { drawVectorHand(ctx, s); return; }
      if (role === 'Help') { drawVectorArrow(ctx, s, 0.82, -3.2, -2.4); drawBadge(ctx, s); return; }
      if (role === 'AppStarting') { drawVectorArrow(ctx, s, 0.84, -2.4, -2.4); drawSpinnerDots(ctx, s); return; }
    }

    if (role === 'IBeam') {
      drawStrokeShape(ctx, s, 3.4, () => { const p = new Path2D(); p.moveTo(15, 9); p.lineTo(23.5, 9); p.moveTo(19.2, 9); p.lineTo(19.2, 39); p.moveTo(15, 39); p.lineTo(23.5, 39); return p; }, s.pixel ? 'butt' : 'round');
      return;
    }
    if (role === 'Crosshair') {
      drawStrokeShape(ctx, s, 3.2, () => { const p = new Path2D(); p.moveTo(24, 5); p.lineTo(24, 19); p.moveTo(24, 29); p.lineTo(24, 43); p.moveTo(5, 24); p.lineTo(19, 24); p.moveTo(29, 24); p.lineTo(43, 24); return p; });
      ctx.fillStyle = s.colors[1]; ctx.strokeStyle = s.outline; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(24, 24, 2.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      return;
    }
    if (role === 'Wait') {
      ctx.save();
      ctx.shadowColor = (s.glow && !/rgba\([^)]*,0\)$/.test(s.glow)) ? s.glow : s.shadow; ctx.shadowBlur = 4;
      for (let i = 0; i < 8; i++) {
        const a0 = (i / 8) * Math.PI * 2 + 0.18, a1 = a0 + Math.PI / 4 - 0.32;
        ctx.beginPath(); ctx.arc(24, 24, 13, a0, a1);
        ctx.strokeStyle = s.outline; ctx.lineWidth = s.pixel ? 7.5 : 6.5; ctx.lineCap = s.pixel ? 'butt' : 'round'; ctx.stroke();
      }
      ctx.shadowColor = 'transparent';
      for (let i = 0; i < 8; i++) {
        const a0 = (i / 8) * Math.PI * 2 + 0.18, a1 = a0 + Math.PI / 4 - 0.32;
        ctx.beginPath(); ctx.arc(24, 24, 13, a0, a1);
        ctx.globalAlpha = 0.22 + 0.78 * (i / 7);
        ctx.strokeStyle = i < 3 ? s.colors[1] : s.colors[2]; ctx.lineWidth = s.pixel ? 4 : 3.4; ctx.lineCap = s.pixel ? 'butt' : 'round'; ctx.stroke();
      }
      ctx.restore();
      return;
    }
    if (role === 'No') {
      ctx.save();
      const ring = () => { const p = new Path2D(); p.arc(24, 24, 14, 0, Math.PI * 2); p.moveTo(14, 14); p.lineTo(34, 34); return p; };
      ctx.lineCap = 'round';
      ctx.shadowColor = (s.glow && !/rgba\([^)]*,0\)$/.test(s.glow)) ? s.glow : s.shadow; ctx.shadowBlur = 3;
      ctx.strokeStyle = s.outline; ctx.lineWidth = 9; ctx.stroke(ring());
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = s.fill || grad(ctx, s, 8, 8, 40, 40); ctx.lineWidth = 4.4; ctx.stroke(ring());
      ctx.restore();
      return;
    }
    if (role === 'SizeNS') { drawResize(ctx, s, 0, false); return; }
    if (role === 'SizeWE') { drawResize(ctx, s, 90, false); return; }
    if (role === 'SizeNWSE') { drawResize(ctx, s, 45, false); return; }
    if (role === 'SizeNESW') { drawResize(ctx, s, -45, false); return; }
    if (role === 'SizeAll') { drawResize(ctx, s, 0, true); return; }
    drawVectorArrow(ctx, s, 1, 0, 0);
  }

  function drawBadge(ctx, s) {
    ctx.save();
    ctx.shadowColor = s.shadow; ctx.shadowBlur = 3; ctx.shadowOffsetY = 1;
    ctx.beginPath(); ctx.arc(36.5, 36.5, 9.4, 0, Math.PI * 2);
    ctx.fillStyle = s.fill || grad(ctx, s, 28, 28, 45, 45); ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 2.6; ctx.strokeStyle = s.outline; ctx.stroke();
    ctx.fillStyle = (s.fill && s.outline2) ? '#fff' : /* on light badge */ '#1a1436';
    if (!s.fill) { ctx.fillStyle = '#201443'; }
    if (s.id === 'neon-pulse') ctx.fillStyle = '#ffffff';
    ctx.font = '800 14px Manrope, Segoe UI, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('?', 36.6, 37.2);
    ctx.restore();
  }

  function drawSpinnerDots(ctx, s) {
    ctx.save();
    const pts = [[36.5, 38, 3.2, 1], [41, 32.5, 2.4, 0.7], [31, 41, 2.2, 0.5]];
    for (const [x, y, r, a] of pts) {
      ctx.globalAlpha = a;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = s.colors[2]; ctx.fill(); ctx.lineWidth = 1.8; ctx.strokeStyle = s.outline; ctx.stroke();
    }
    ctx.restore();
  }

  const HOTSPOTS = {
    Arrow: [3.2, 2.6], NWPen: [3.2, 2.6], UpArrow: [3.2, 2.6],
    Help: [3.2, 2.6], AppStarting: [3.2, 2.6],
    Hand: [19.4, 4.4], IBeam: [19.2, 24], Crosshair: [24, 24], Wait: [24, 24], No: [24, 24],
    SizeNS: [24, 24], SizeWE: [24, 24], SizeNWSE: [24, 24], SizeNESW: [24, 24], SizeAll: [24, 24]
  };

  function hotspotFor(schemeId, role, size) {
    const s = byId[schemeId] || SCHEMES[0];
    let h = HOTSPOTS[role] || [0, 0];
    if (s.pixel) {
      if (role === 'Arrow' || role === 'NWPen' || role === 'UpArrow') h = [3, 3];
      else if (role === 'Hand') h = [22.5, 4.5];
    }
    const k = size / 48;
    return [Math.max(0, Math.round(h[0] * k)), Math.max(0, Math.round(h[1] * k))];
  }

  function renderRole(schemeId, role, size) {
    const c = document.createElement('canvas'); c.width = size; c.height = size;
    const ctx = c.getContext('2d');
    drawRole(ctx, schemeId, role, size);
    const data = ctx.getImageData(0, 0, size, size).data;
    const hs = hotspotFor(schemeId, role, size);
    return { width: size, height: size, hotspotX: hs[0], hotspotY: hs[1], rgba: new Uint8Array(data.buffer.slice(0)) };
  }

  function buildPayload(schemeId, roles, name, schemeName) {
    const out = {};
    const list = roles || ALL_ROLES;
    for (const role of list) out[role] = [renderRole(schemeId, role, 32), renderRole(schemeId, role, 48)];
    return { name: schemeName || (byId[schemeId] ? byId[schemeId].name : 'Lumen'), schemeId, roles: out };
  }

  function preview(canvas, schemeId, role, size) {
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(size * dpr); canvas.height = Math.round(size * dpr);
    canvas.style.width = size + 'px'; canvas.style.height = size + 'px';
    const ctx = canvas.getContext('2d');
    drawRole(ctx, schemeId, role, canvas.width);
    return canvas;
  }

  window.LumenCursors = { SCHEMES, ALL_ROLES, byId, drawRole, renderRole, buildPayload, preview, hotspotFor, mixHex, PIXEL_ARROW, PIXEL_HAND };
})();
