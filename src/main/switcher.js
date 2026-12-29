'use strict';
// Alt+Tab: talks to the keyboard helper, keeps the selection, shows the overlay window.
const { BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');
const { spawnHelper } = require('./helper');
const { prettifyExe } = require('./apps');

const SHOW_DELAY = 75; // a quick tap just switches, as in Windows, without flashing the overlay
const CLOSE_MS = 380;

class Switcher {
  constructor(o) {
    Object.assign(this, o); // preload, page, icon(exe), ownWindows(), test
    this.child = null; this.wanted = false; this.win = null; this.cur = null; this.fails = 0;
    this.images = new Map(); this.icons = new Map(); // last known pictures, so minimized windows have one too
    ipcMain.on('switcher:pick', (_e, i) => { if (!this.cur) return; if (i < 0) this.finish(false); else { this.cur.index = i; this.finish(true); } });
    ipcMain.on('switcher:step', (_e, d) => this.step(d > 0 ? 1 : -1));
    if (this.test) ipcMain.on('switcher:test-line', (_e, l) => this.line(l));
  }
  setEnabled(on) {
    this.wanted = on;
    if (on) { this.ensureWin(); if (!this.test) this.start(); } else { this.stop(); if (this.win && !this.win.isDestroyed()) this.win.destroy(); this.win = null; }
  }
  running() { return !!this.child; }
  start() {
    if (this.child || !this.wanted) return;
    let child;
    try { child = spawnHelper(['switcher', '--parent', String(process.pid)]); } catch { return; }
    this.child = child; let buf = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => { buf += d; const parts = buf.split('\n'); buf = parts.pop(); for (const l of parts) this.line(l.replace(/\r$/, '')); });
    child.stdin.on('error', () => {}); child.on('error', () => {});
    child.on('exit', () => {
      if (this.child !== child) return;
      this.child = null; if (this.cur) this.finish(false);
      if (this.wanted && ++this.fails < 6) setTimeout(() => this.start(), 1000 * this.fails);
    });
  }
  stop() { const c = this.child; this.child = null; this.wanted = false; if (c) { try { c.stdin.write('quit\n'); c.stdin.end(); } catch {} setTimeout(() => { try { c.kill(); } catch {} }, 600); } }
  tell(s) { if (this.child) { try { this.child.stdin.write(s + '\n'); } catch {} } }

  ensureWin() {
    if (this.win && !this.win.isDestroyed()) return this.win;
    const w = this.win = new BrowserWindow({
      width: 800, height: 600, frame: false, transparent: true, backgroundColor: '#00000000', show: false, focusable: false, skipTaskbar: true, resizable: false,
      movable: false, minimizable: false, maximizable: false, fullscreenable: false, hasShadow: false, enableLargerThanScreen: true, title: 'Lumen Switcher',
      webPreferences: { preload: this.preload, contextIsolation: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false }
    });
    w.setAlwaysOnTop(true, 'screen-saver');
    w.loadFile(this.page);
    w.on('close', (e) => { if (this.wanted) e.preventDefault(); });
    return w;
  }
  send(ch, ...a) { if (this.win && !this.win.isDestroyed()) this.win.webContents.send(ch, ...a); }

  line(l) {
    if (l.startsWith('OPEN ')) {
      const [head, rect] = l.split('|');
      this.pending = { dir: head.endsWith('-1') ? -1 : 1, mon: rect.split(',').map(Number), items: [] };
    } else if (l.startsWith('W|') && this.pending) {
      const p = l.split('|');
      this.pending.items.push({ hwnd: p[1], exe: p[2], min: p[3] === '1', active: p[4] === '1', rect: p[5].split(',').map(Number), title: p.slice(6).join('|') });
    } else if (l === 'LIST' && this.pending) { const p = this.pending; this.pending = null; this.begin(p); }
    else if (l.startsWith('STEP ')) this.step(Number(l.slice(5)));
    else if (l === 'COMMIT') this.finish(true);
    else if (l === 'CANCEL') this.finish(false);
    else if (l.startsWith('SHOT ')) { const u = 'data:image/jpeg;base64,' + l.slice(5); if (this.cur) { this.cur.shot = u; if (this.cur.shown) this.send('switcher:shot', u); } }
    else if (l.startsWith('T ') || l.startsWith('I ')) {
      const [k, id, b] = l.split(' '), pic = k === 'T', u = 'data:image/' + (pic ? 'jpeg' : 'png') + ';base64,' + b, m = pic ? this.images : this.icons;
      m.delete(id); m.set(id, u); while (m.size > 60) m.delete(m.keys().next().value);
      if (this.cur && this.cur.shown) this.send(pic ? 'switcher:image' : 'switcher:icon', id, u);
    } else if (l === 'READY') { this.fails = 0; this.tell('own ' + this.ownWindows().join(' ')); }
    else if (l.startsWith('ERR')) console.warn('[switcher]', l);
  }

  begin(p) {
    this.tell('ack');
    clearTimeout(this.showTimer);
    if (!p.items.length) { this.tell('end'); return; }
    const n = p.items.length;
    // nothing is in front (desktop): the first window is the natural choice, otherwise the previous one
    const start = p.items[0].active ? 0 : -1;
    this.cur = { items: p.items, mon: p.mon, dir: p.dir, index: p.dir > 0 ? Math.min(n - 1, start + 1) : n - 1, shown: false, shot: '' };
    this.showTimer = setTimeout(() => this.show().catch((e) => console.warn('[switcher]', e.message)), SHOW_DELAY);
  }
  async show() {
    const c = this.cur, win = this.ensureWin();
    if (!c) return;
    const first = c.items.map((x, i) => [Math.min(Math.abs(i - c.index), c.items.length - Math.abs(i - c.index)), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    this.tell('caps 900 ' + first.map((x) => x.hwnd).join(' '));
    const [mx, my, mw, mh] = c.mon;
    const b = screen.screenToDipRect ? screen.screenToDipRect(null, { x: mx, y: my, width: mw, height: mh }) : { x: mx, y: my, width: mw, height: mh };
    const k = b.width / mw;
    const wait = win.webContents.isLoading() ? new Promise((r) => win.webContents.once('did-finish-load', r)) : null;
    // icons usually come from the cache; the overlay never waits long for them
    const icons = Promise.all(c.items.map(async (x) => { x.icon = this.icons.get(x.hwnd) || await this.icon(x.exe); }));
    await Promise.all([wait, Promise.race([icons, new Promise((r) => setTimeout(r, 40))])]);
    if (this.cur !== c) return; // Alt was released meanwhile
    clearTimeout(this.hideTimer);
    win.setBounds(b); win.setIgnoreMouseEvents(false);
    const items = c.items.map((x) => ({ hwnd: x.hwnd, title: x.title, app: prettifyExe(path.basename(x.exe || '')), min: x.min, icon: x.icon || '', img: this.images.get(x.hwnd) || '', rect: [(x.rect[0] - mx) * k, (x.rect[1] - my) * k, Math.max(1, x.rect[2] * k), Math.max(1, x.rect[3] * k)] }));
    c.shown = true; this.busy(true, win.webContents.getOSProcessId());
    this.send('switcher:open', { items, index: c.index, dir: c.dir, shot: c.shot });
    if (!this.test || process.env.LUMEN_TEST_SHOW) { win.showInactive(); win.moveTop(); }
    icons.then(() => { if (this.cur === c) c.items.forEach((x, i) => { if (x.icon && !items[i].icon) this.send('switcher:icon', x.hwnd, x.icon); }); }).catch(() => {});
  }
  step(d) {
    const c = this.cur; if (!c) return;
    const n = c.items.length; c.index = (c.index + d + n) % n; c.dir = d;
    if (c.shown) this.send('switcher:select', { index: c.index, dir: d });
  }
  finish(commit) {
    const c = this.cur; if (!c) return;
    this.cur = null; clearTimeout(this.showTimer);
    this.tell('end');
    if (commit) this.tell('go ' + c.items[c.index].hwnd);
    this.lastPick = commit ? c.items[c.index].hwnd : '';
    if (!c.shown) return;
    this.send('switcher:close', { commit, index: c.index });
    const win = this.win;
    if (win && !win.isDestroyed()) {
      win.setIgnoreMouseEvents(true);
      this.hideTimer = setTimeout(() => { if (!win.isDestroyed()) { win.hide(); this.busy(false, win.webContents.getOSProcessId()); } }, this.still() ? 0 : CLOSE_MS);
    }
  }
}
module.exports = { Switcher };
