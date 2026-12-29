/* Weather above all windows: a click-through page that only draws. The main process decides when it runs. */
(function () {
  const bridge = window.lumen, w = window.LumenWeather.create(document.getElementById('c'));
  const apply = (s) => { if (s) w.setConfig(Object.assign({}, s.weather, s.effects.powerSave ? { fps: '30' } : {})); };
  bridge.settings.get().then(apply);
  bridge.settings.onChanged(apply);
  bridge.weather.onRun((v) => { if (v) w.start(); else w.stop(); });
  bridge.wallpaper.onPointer((x, y) => w.setPointer(x, y));
  window.__weather = w;
})();
