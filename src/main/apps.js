'use strict';
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { runHelper } = require('./helper');

// PowerShell cannot read files inside app.asar: the scripts are shipped unpacked next to it.
function scriptPath(name) { return path.join(__dirname, 'ps', name).replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep); }
// Windows' own copies of the apps Lumen already lists under its built-in names
const BUILTIN_TWINS = /^(Microsoft\.WindowsCalculator_|windows\.immersivecontrolpanel_|Microsoft\.WindowsNotepad_|Microsoft\.WindowsTerminal_|Microsoft\.Paint_|Microsoft\.Windows\.Explorer$)/i;

function prettifyExe(exeName) {
  const base = String(exeName || '').replace(/\.exe$/i, '');
  const map = {
    explorer: 'Проводник', notepad: 'Блокнот', calc: 'Калькулятор', CalculatorApp: 'Калькулятор',
    mspaint: 'Paint', 'ApplicationFrameHost': 'Приложение', chrome: 'Google Chrome', msedge: 'Microsoft Edge',
    firefox: 'Mozilla Firefox', browser: 'Яндекс Браузер', opera: 'Opera', brave: 'Brave',
    Telegram: 'Telegram', steam: 'Steam', steamwebhelper: 'Steam', Code: 'Visual Studio Code',
    Discord: 'Discord', Spotify: 'Spotify', 'Lumen': 'Lumen', Aura: 'Aura', Qoder: 'Qoder'
  };
  if (map[base]) return map[base];
  return base.replace(/[-_]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim() || 'Приложение';
}

class AppsService extends EventEmitter {
  constructor(opts) {
    super();
    this.app = opts.app;
    this.shell = opts.shell;
    this.userData = opts.userData;
    this.store = opts.store;
    this.iconCache = new Map();
    this.iconJobs = new Map();
    this.iconFile = path.join(this.userData, 'icons-cache.json');
    this.appsFile = path.join(this.userData, 'apps-cache.json');
    this.startApps = [];
    this.ready = false;
    this.scannedAt = 0; this.scanning = null; this.scanError = ''; this.iconQueue = Promise.resolve();
    this.browser = this.detectBrowser();
    this.builtins = this.buildBuiltins();
    this.loadCaches();
  }

  detectBrowser() {
    const pf = process.env.ProgramFiles || 'C:\\Program Files';
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    const local = process.env.LOCALAPPDATA || '';
    const candidates = [
      { name: 'Microsoft Edge', exe: path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe') },
      { name: 'Google Chrome', exe: path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe') },
      { name: 'Google Chrome', exe: path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe') },
      { name: 'Яндекс Браузер', exe: path.join(local, 'Yandex', 'YandexBrowser', 'Application', 'browser.exe') },
      { name: 'Mozilla Firefox', exe: path.join(pf, 'Mozilla Firefox', 'firefox.exe') },
      { name: 'Brave', exe: path.join(pf, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe') },
      { name: 'Opera', exe: path.join(local, 'Programs', 'Opera', 'opera.exe') }
    ];
    for (const c of candidates) { if (fs.existsSync(c.exe)) return c; }
    return { name: 'Браузер', exe: path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe') };
  }

  buildBuiltins() {
    const win = process.env.SystemRoot || 'C:\\Windows';
    const local = process.env.LOCALAPPDATA || '';
    const sys = path.join(win, 'System32');
    const wt = path.join(local, 'Microsoft', 'WindowsApps', 'wt.exe');
    const settingsExe = fs.existsSync(path.join(win, 'ImmersiveControlPanel', 'SystemSettings.exe'))
      ? path.join(win, 'ImmersiveControlPanel', 'SystemSettings.exe') : path.join(sys, 'shell32.dll');
    const list = [
      { id: 'explorer', name: 'Проводник', exeName: 'explorer.exe', launch: { type: 'exe', target: path.join(win, 'explorer.exe') }, iconPath: path.join(win, 'explorer.exe'), keywords: 'файлы папки files file explorer' },
      { id: 'browser', name: this.browser.name, exeName: path.basename(this.browser.exe), launch: { type: 'exe', target: this.browser.exe }, iconPath: this.browser.exe, keywords: 'интернет browser internet' },
      { id: 'settings', name: 'Параметры', exeName: 'SystemSettings.exe', launch: { type: 'uri', target: 'ms-settings:' }, iconPath: settingsExe, keywords: 'настройки settings система' },
      { id: 'notepad', name: 'Блокнот', exeName: 'notepad.exe', launch: { type: 'exe', target: path.join(sys, 'notepad.exe') }, iconPath: path.join(sys, 'notepad.exe'), keywords: 'текст заметки notepad' },
      { id: 'calc', name: 'Калькулятор', exeName: 'CalculatorApp.exe', launch: { type: 'uri', target: 'calculator:' }, iconPath: this.findCalcIcon(), keywords: 'счёт maths calculator calc' },
      { id: 'terminal', name: 'Терминал', exeName: 'WindowsTerminal.exe', altExe: ['cmd.exe', 'powershell.exe', 'conhost.exe'], launch: fs.existsSync(wt) ? { type: 'open', target: wt } : { type: 'exe', target: path.join(sys, 'cmd.exe') }, iconPath: fs.existsSync(wt) ? wt : path.join(sys, 'cmd.exe'), keywords: 'cmd консоль powershell terminal' },
      { id: 'paint', name: 'Paint', exeName: 'mspaint.exe', launch: { type: 'exe', target: path.join(sys, 'mspaint.exe') }, iconPath: path.join(sys, 'mspaint.exe'), keywords: 'рисование paint' }
    ];
    return list;
  }

  findCalcIcon() {
    const win = process.env.SystemRoot || 'C:\\Windows';
    const apps = path.join(win, 'SystemApps');
    try {
      const dir = fs.readdirSync(apps).find((d) => /Calculator/i.test(d));
      if (dir) return path.join(apps, dir, 'CalculatorApp.exe');
    } catch {}
    return path.join(win, 'System32', 'calc.exe');
  }

  loadCaches() {
    try {
      if (fs.existsSync(this.iconFile)) {
        const obj = JSON.parse(fs.readFileSync(this.iconFile, 'utf8'));
        for (const [k, v] of Object.entries(obj)) this.iconCache.set(k, v);
      }
    } catch {}
    try {
      if (fs.existsSync(this.appsFile)) {
        const arr = JSON.parse(fs.readFileSync(this.appsFile, 'utf8'));
        if (Array.isArray(arr)) { this.startApps = arr.map((a) => Object.assign({ id: 'app:' + a.lnk }, a)); this.ready = true; }
      }
    } catch {}
  }

  saveIconCache() {
    try {
      const obj = {};
      let n = 0;
      for (const [k, v] of this.iconCache) { obj[k] = v; if (++n > 600) break; }
      fs.writeFileSync(this.iconFile, JSON.stringify(obj), 'utf8');
    } catch {}
  }

  // Called whenever the menu opens, so a freshly installed program shows up without restarting Lumen.
  refreshIfOld(ms) { if (Date.now() - this.scannedAt > ms) this.refreshStartApps().catch(() => {}); }

  refreshStartApps() {
    if (this.scanning) return this.scanning;
    this.scanning = new Promise((resolve) => {
      const script = scriptPath('shortcuts.ps1');
      const outFile = path.join(this.userData, 'apps-scan.json');
      execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-OutFile', outFile], { windowsHide: true, timeout: 60000 }, (err, _out, stderr) => {
        try {
          let arr = JSON.parse(fs.readFileSync(outFile, 'utf8').replace(/^\uFEFF/, ''));
          if (!Array.isArray(arr)) arr = arr ? [arr] : [];
          const builtin = new Set(this.builtins.map((b) => b.name.toLowerCase()));
          arr = arr.filter((a) => a && a.name && a.id && !BUILTIN_TWINS.test(a.appid || '') && !builtin.has(a.name.toLowerCase()));
          const changed = JSON.stringify(arr) !== JSON.stringify(this.startApps);
          this.startApps = arr;
          this.ready = true; this.scannedAt = Date.now(); this.scanError = '';
          try { fs.writeFileSync(this.appsFile, JSON.stringify(arr), 'utf8'); } catch {}
          try { fs.unlinkSync(outFile); } catch {}
          if (changed) this.emit('apps-updated');
        } catch (e) { this.scanError = String(stderr || (err && err.message) || e.message).trim().slice(0, 300); console.warn('[apps] scan failed:', this.scanError); }
        this.scanning = null;
        resolve();
      });
    });
    return this.scanning;
  }

  async getIconFile(filePath) {
    if (!filePath) return '';
    const key = String(filePath).toLowerCase();
    if (this.iconCache.has(key)) return this.iconCache.get(key);
    // Windows can take very long to answer on a busy computer: wait a moment, the icon lands in the cache later.
    let job = this.iconJobs.get(key);
    if (!job) {
      job = this.app.getFileIcon(filePath, { size: 'large' }).then((img) => {
        if (!img || img.isEmpty()) return '';
        const url = img.toDataURL();
        this.iconCache.set(key, url);
        return url;
      }).catch(() => '').finally(() => this.iconJobs.delete(key));
      this.iconJobs.set(key, job);
    }
    let timer;
    const late = new Promise((r) => { timer = setTimeout(() => r(''), 1500); });
    return Promise.race([job, late]).finally(() => clearTimeout(timer));
  }

  // Store apps and Steam games have no file to take the icon from: Windows itself draws it. One request at a time.
  getAppIcon(appid) {
    const key = 'sys:' + appid;
    if (this.iconCache.has(key)) return Promise.resolve(this.iconCache.get(key));
    const job = this.iconQueue.then(async () => {
      if (this.iconCache.has(key)) return this.iconCache.get(key);
      const r = await runHelper(['app-icon', appid], { timeout: 5000 });
      const line = r.lines.find((l) => l.startsWith('PNG '));
      const url = line ? 'data:image/png;base64,' + line.slice(4) : '';
      if (url) this.iconCache.set(key, url);
      return url;
    }).catch(() => '');
    this.iconQueue = job;
    return job;
  }
  async iconOf(a) {
    if (!a.icon && (a.appid || a.lnk)) { const u = await this.getAppIcon(a.appid || a.lnk); if (u) return u; }
    return this.getIconFile(a.iconPath);
  }

  appById(id) {
    if (/^(app|sys|exe|uri):/.test(id)) {
      const low = id.toLowerCase();
      const a = this.startApps.find((x) => x.id.toLowerCase() === low);
      if (!a) return null;
      return {
        id, kind: 'shortcut', name: a.name, lnk: a.lnk || '', appid: a.appid || '', exe: a.exe || '', uri: a.uri || '', icon: a.icon || '', target: a.target || '', iconPath: a.icon || ((a.target && fs.existsSync(a.target)) ? a.target : a.lnk),
        exeName: a.target ? path.basename(a.target).toLowerCase() : '', keywords: a.name.toLowerCase()
      };
    }
    const b = this.builtins.find((x) => x.id === id);
    if (!b) return null;
    return Object.assign({ kind: 'builtin', keywords: '' }, b, { keywords: (b.keywords || '') + ' ' + b.name.toLowerCase() });
  }

  async resolveItem(id) {
    const a = this.appById(id);
    if (!a) return null;
    return { id: a.id, name: a.name, iconUrl: await this.iconOf(a), exeName: a.exeName || '', altExe: a.altExe || [], kind: a.kind, launch: a.launch || null, lnk: a.lnk || '' };
  }

  async startData() {
    const pins = this.store.get().pinned;
    const apps = [];
    for (const b of this.builtins) {
      apps.push({ id: b.id, name: b.name, kind: 'builtin', keywords: b.keywords || '' });
    }
    for (const a of this.startApps) {
      apps.push({ id: a.id, name: a.name, kind: 'shortcut', keywords: a.name.toLowerCase(), exeName: a.target ? path.basename(a.target).toLowerCase() : '' });
    }
    return { apps, pins };
  }

  async iconForId(id) {
    if (id.startsWith('run:')) {
      const exe = id.slice(4);
      return exe ? this.getIconFile(exe) : '';
    }
    const a = this.appById(id);
    if (!a) return '';
    return this.iconOf(a);
  }

  async mergeDock(runningGroups) {
    const pins = this.store.get().pinned.slice();
    const usedGroups = new Set();
    const items = [];
    const matchGroup = (a, g) => {
      const names = [a.exeName].concat(a.altExe || []).filter(Boolean).map((s) => s.toLowerCase());
      return names.includes((g.exeName || '').toLowerCase());
    };
    for (const id of pins) {
      const a = this.appById(id);
      if (!a) continue;
      const group = runningGroups.find((g) => !usedGroups.has(g.key) && matchGroup(a, g));
      if (group) usedGroups.add(group.key);
      items.push({
        id: a.id, name: a.name, iconUrl: await this.iconOf(a), pinned: true,
        running: !!group, windows: group ? group.windows : [], groupKey: group ? group.key : ''
      });
    }
    // Programs that are not pinned appear only when the user turned that on.
    if (!this.store.get().taskbar.showRunning) return items;
    for (const g of runningGroups) {
      if (usedGroups.has(g.key)) continue;
      const name = g.exeName ? prettifyExe(g.exeName) : (g.windows[0]?.title || 'Приложение');
      items.push({
        id: 'run:' + (g.exe || g.key), name, iconUrl: g.exe ? await this.getIconFile(g.exe) : '',
        pinned: false, running: true, windows: g.windows, groupKey: g.key
      });
    }
    return items;
  }

  launch(id) {
    const a = this.appById(id);
    if (!a) return false;
    try {
      if (a.kind === 'shortcut') {
        if (a.lnk) this.shell.openPath(a.lnk);
        else if (a.uri) this.shell.openExternal(a.uri);
        else if (a.exe) spawn('explorer.exe', [a.exe], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
        else spawn('explorer.exe', ['shell:AppsFolder\\' + a.appid], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
        return true;
      }
      const l = a.launch;
      if (!l) return false;
      if (l.type === 'uri') { this.shell.openExternal(l.target); return true; }
      if (l.type === 'open') { this.shell.openPath(l.target); return true; }
      const child = spawn(l.target, l.args || [], { detached: true, stdio: 'ignore', windowsHide: false });
      child.on('error', () => { try { this.shell.openPath(l.target); } catch {} });
      child.unref();
      return true;
    } catch (e) { console.warn('[apps] launch failed:', e.message); return false; }
  }
}

module.exports = { AppsService, prettifyExe, scriptPath };
