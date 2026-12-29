'use strict';
const { contextBridge, ipcRenderer } = require('electron');

function on(channel, cb) {
  const fn = (_e, ...args) => cb(...args);
  ipcRenderer.on(channel, fn);
  return () => ipcRenderer.removeListener(channel, fn);
}

const api = {
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    update: (patch) => ipcRenderer.invoke('settings:update', patch),
    reset: () => ipcRenderer.invoke('settings:reset'),
    exportStyle: () => ipcRenderer.invoke('settings:export'),
    importStyle: () => ipcRenderer.invoke('settings:import'),
    onChanged: (cb) => on('settings:changed', cb)
  },
  app: {
    info: () => ipcRenderer.invoke('app:info'),
    minimize: () => ipcRenderer.invoke('win:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('win:toggleMaximize'),
    close: () => ipcRenderer.invoke('win:close'),
    hideStudio: () => ipcRenderer.invoke('win:hideStudio'),
    openStudio: (tab) => ipcRenderer.invoke('win:openStudio', tab),
    quit: () => ipcRenderer.invoke('win:quit'),
    openExternal: (url) => ipcRenderer.invoke('win:openExternal', url),
    openDataDir: () => ipcRenderer.invoke('win:openDataDir'),
    lock: () => ipcRenderer.invoke('win:lock'),
    toggleFullscreen: () => ipcRenderer.invoke('win:toggleFullscreen'),
    volume: (dir) => ipcRenderer.invoke('win:volume', dir),
    onNav: (cb) => on('nav:tab', cb),
    onMaximized: (cb) => on('win:maximized', cb),
    onVisibility: (cb) => on('win:visible', cb)
  },
  sys: {
    status: () => ipcRenderer.invoke('sys:status'),
    restoreAll: () => ipcRenderer.invoke('sys:restore'),
    onStatus: (cb) => on('sys:status', cb),
    stats: () => ipcRenderer.invoke('sys:stats'),
    onStats: (cb) => on('sys:stats', cb)
  },
  hotkeys: {
    state: () => ipcRenderer.invoke('hotkeys:state'),
    suspend: (v) => ipcRenderer.invoke('hotkeys:suspend', v),
    onState: (cb) => on('hotkeys:state', cb)
  },
  cursor: {
    applyScheme: (payload, opts) => ipcRenderer.invoke('cursor:applyScheme', payload, opts),
    restore: () => ipcRenderer.invoke('cursor:restore'),
    state: () => ipcRenderer.invoke('cursor:state'),
    validateFile: (file) => ipcRenderer.invoke('cursor:validate', file),
    setSkin: (css) => ipcRenderer.invoke('cursor:setSkin', css),
    skinInfo: () => ipcRenderer.invoke('cursor:skinInfo'),
    onState: (cb) => on('cursor:state', cb)
  },
  update: {
    status: () => ipcRenderer.invoke('update:status'),
    check: () => ipcRenderer.invoke('update:check'),
    download: () => ipcRenderer.invoke('update:download'),
    install: () => ipcRenderer.invoke('update:install'),
    chooseFeed: () => ipcRenderer.invoke('update:chooseFeed'),
    onStatus: (cb) => on('update:status', cb)
  },
  wallpaper: {
    chooseImage: () => ipcRenderer.invoke('wallpaper:chooseImage'),
    applyNative: () => ipcRenderer.invoke('wallpaper:applyNative'),
    restoreNative: () => ipcRenderer.invoke('wallpaper:restoreNative'),
    status: () => ipcRenderer.invoke('wallpaper:status'),
    onStatus: (cb) => on('wallpaper:status', cb),
    onFlow: (cb) => on('wallpaper:flow', cb),
    nextScene: () => ipcRenderer.invoke('wallpaper:nextScene'),
    onPointer: (cb) => on('wallpaper:pointer', cb)
  },
  media: {
    get: () => ipcRenderer.invoke('media:get'),
    control: (action, value) => ipcRenderer.invoke('media:control', action, value),
    togglePanel: () => ipcRenderer.invoke('media:togglePanel'),
    closePanel: () => ipcRenderer.invoke('media:closePanel'),
    art: (file) => ipcRenderer.invoke('media:art', file),
    onState: (cb) => on('media:state', cb),
    onStatus: (cb) => on('media:status', cb)
  },
  dock: {
    resize: (size) => ipcRenderer.send('dock:resize', size),
    openStart: () => ipcRenderer.invoke('dock:openStart'),
    closeStart: () => ipcRenderer.invoke('dock:closeStart'),
    itemClick: (id) => ipcRenderer.invoke('dock:itemClick', id),
    itemMenu: (id) => ipcRenderer.invoke('dock:itemMenu', id),
    showDesktop: () => ipcRenderer.invoke('dock:showDesktop'),
    toggle: () => ipcRenderer.invoke('dock:toggle'),
    openMedia: () => ipcRenderer.invoke('media:togglePanel'),
    onData: (cb) => on('dock:data', cb),
    onStartVis: (cb) => on('start:vis', cb),
    snapshot: () => ipcRenderer.invoke('dock:snapshot'),
    lang: () => ipcRenderer.invoke('dock:lang'),
    switchLang: () => ipcRenderer.invoke('dock:switchLang'),
    onLang: (cb) => on('dock:lang', cb),
    onVisibility: (cb) => on('dock:vis', cb)
  },
  start: {
    data: () => ipcRenderer.invoke('start:data'),
    icon: (id) => ipcRenderer.invoke('start:icon', id),
    launch: (id) => ipcRenderer.invoke('start:launch', id),
    pin: (id) => ipcRenderer.invoke('start:pin', id),
    unpin: (id) => ipcRenderer.invoke('start:unpin', id),
    context: (id) => ipcRenderer.invoke('start:context', id),
    close: () => ipcRenderer.invoke('start:close'),
    toggle: () => ipcRenderer.invoke('start:toggle'),
    visible: () => ipcRenderer.invoke('start:visible'),
    onData: (cb) => on('start:data', cb),
    onVis: (cb) => on('start:vis', cb)
  },
  switcher: {
    pick: (i) => ipcRenderer.send('switcher:pick', i),
    step: (d) => ipcRenderer.send('switcher:step', d),
    onOpen: (cb) => on('switcher:open', cb),
    onSelect: (cb) => on('switcher:select', cb),
    onClose: (cb) => on('switcher:close', cb),
    onShot: (cb) => on('switcher:shot', cb),
    onImage: (cb) => on('switcher:image', cb),
    onIcon: (cb) => on('switcher:icon', cb)
  },
  weather: { onRun: (cb) => on('weather:run', cb) },
  panel: { onVis: (cb) => on('panel:vis', cb) }
};

contextBridge.exposeInMainWorld('lumen', api);
