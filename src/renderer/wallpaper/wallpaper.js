/* Lumen desktop live wallpaper renderer (embedded behind desktop icons via WorkerW). */
(function () {
  const bridge = window.lumen;
  const canvas = document.getElementById('bg');
  const img = document.getElementById('img');
  if (!bridge || !window.LumenScenes) return;
  const vid = document.getElementById('vid');
  const I18N = window.LumenI18n;
  I18N.attach(document.documentElement);
  const widgets = window.LumenWidgets.create(document.getElementById('widgets'));
  const weatherEl = document.getElementById('weather'), weather = window.LumenWeather.create(weatherEl);
  function weatherOn() { const w = settings && settings.weather; return !!(w && w.on && w.layer === 'desktop'); }
  let engine = null;
  let settings = null;
  let flow = { paused: false, fps: 0, reason: '' };
  let flowAt = 0;
  let baseFps = 30;

  function fileUrl(p) {
    if (!p) return '';
    return 'file:///' + String(p).replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/').replace('file%3A//', 'file:///');
  }

  const RES_HEIGHTS = { '540': 540, '720': 720, '1080': 1080, '1440': 1440, native: -1 };
  function maxHeightFor(res) {
    const key = String(res || '720');
    return Object.prototype.hasOwnProperty.call(RES_HEIGHTS, key) ? RES_HEIGHTS[key] : 720;
  }

  function isLive() {
    const w = (settings && settings.wallpaper) || {};
    return !(w.type === 'image' && w.customImage);
  }
  function effectiveFps() {
    const w = (settings && settings.wallpaper) || {};
    let fps = baseFps;
    if (settings && settings.effects && settings.effects.powerSave) fps = 12;
    else if (flow && flow.reason === 'studio' && w.smartPause !== false) fps = Math.min(fps || 30, 30);
    return fps;
  }
  function syncRun() {
    const awake = !flow.paused && !document.hidden;
    widgets.setPaused(!awake);
    if (awake && weatherOn()) weather.start(); else weather.stop();
    if (vid.src) { if (awake) vid.play().catch(() => {}); else vid.pause(); }
    img.style.visibility = awake || !/\.gif$/i.test(img.src) ? '' : 'hidden'; // a hidden gif stops decoding
    if (!engine) return;
    const run = isLive() && !flow.paused && !document.hidden;
    engine.setFps(effectiveFps());
    if (run) { if (!engine.isRunning()) engine.start(); }
    else if (engine.isRunning()) engine.stop();
  }

  function apply(s) {
    if (!s) return;
    settings = s;
    const w = s.wallpaper || {};
    baseFps = w.fps === 'max' ? 0 : (Number(w.fps) || 30);
    I18N.setLang(I18N.resolve(s.general.language, navigator.language));
    widgets.update(s, I18N.lang());
    weatherEl.style.display = weatherOn() ? 'block' : 'none';
    if (weatherOn()) weather.setConfig(Object.assign({}, s.weather, s.effects.powerSave ? { fps: '30' } : {})); else weather.clear();
    const motion = (s.effects && s.effects.motion) || 'ultra';
    if (w.type === 'image' && w.customImage) {
      const url = fileUrl(w.customImage), video = /\.(mp4|webm|m4v)$/i.test(w.customImage);
      const show = video ? vid : img, hide = video ? img : vid;
      if (show.dataset.u !== url) { show.dataset.u = url; show.src = url; }
      hide.removeAttribute('src'); hide.dataset.u = ''; if (!video) vid.load();
      show.style.display = 'block'; hide.style.display = 'none';
      canvas.style.display = 'none';
      if (engine) engine.stop();
      syncRun();
      return;
    }
    if (vid.dataset.u) { vid.removeAttribute('src'); vid.dataset.u = ''; vid.load(); }
    vid.style.display = 'none';
    img.dataset.u = '';
    if (!img.getAttribute('src') || img.style.display !== 'none') {
      img.style.display = 'none';
      img.removeAttribute('src');
    }
    canvas.style.display = 'block';
    const mh = maxHeightFor(w.resolution);
    if (!engine) {
      engine = window.LumenScenes.createEngine(canvas, { maxHeight: mh, fps: effectiveFps() });
    } else {
      engine.setMaxHeight(mh);
    }
    engine.setConfig({
      scene: w.scene || 'liquid-aurora',
      palette: Number(w.palette) || 0,
      speed: Number(w.speed) || 0.7,
      intensity: Number(w.intensity) || 0.85,
      reactToMouse: !!w.reactToMouse,
      motion: motion
    });
    syncRun();
  }

  if (bridge.wallpaper && bridge.wallpaper.onFlow) {
    bridge.wallpaper.onFlow((f) => {
      flow = Object.assign({ paused: false, fps: 0, reason: '' }, f || {});
      flowAt = Date.now();
      syncRun();
    });
  }
  bridge.wallpaper.onPointer((x, y) => { if (engine && settings && settings.wallpaper.reactToMouse) engine.setPointer(x, y); weather.setPointer(x, y); });
  bridge.media.get().then((m) => widgets.setMedia(m));
  bridge.media.onState((m) => widgets.setMedia(m));
  bridge.sys.stats().then((x) => widgets.setStats(x));
  bridge.sys.onStats((x) => widgets.setStats(x));
  document.addEventListener('visibilitychange', syncRun);
  bridge.settings.get().then(apply);
  bridge.settings.onChanged((next) => apply(next));
  window.__wallpaper = {
    state() {
      return {
        resolution: settings && settings.wallpaper ? settings.wallpaper.resolution : null,
        fps: effectiveFps(),
        weather: weather.state(),
        paused: !!flow.paused || !!(document.hidden),
        reason: flow.paused ? flow.reason : (flow.reason || ''),
        flowSeen: flowAt > 0,
        running: !!(engine && engine.isRunning && engine.isRunning()),
        backing: engine && engine.getBackingSize ? engine.getBackingSize() : null,
        media: { image: img.style.display === 'block', video: vid.style.display === 'block', videoTime: vid.currentTime || 0, videoPaused: vid.paused },
        widgets: window.LumenWidgets.KINDS.filter((k) => widgets.node(k)),
        client: { width: canvas.clientWidth, height: canvas.clientHeight },
        devicePixelRatio: window.devicePixelRatio || 1
      };
    }
  };
})();
