'use strict';
const { EventEmitter } = require('events');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { scriptPath } = require('./apps');

const EMPTY = { has: false, title: '', artist: '', album: '', status: 'stopped', pos: 0, dur: 0, art: '', artUrl: '', app: '', ts: 0 };

class MediaBridge extends EventEmitter {
  constructor(opts) {
    super();
    this.opts = opts;
    this.state = Object.assign({}, EMPTY);
    this.proc = null;
    this.stopped = false;
    this.restartTimer = null;
    this.bridgeOk = false;
    this.lastError = '';
    this.buf = '';
    this.fake = null;
    this.fakeTimer = null;
  }

  getState() { return this.state; }

  start() {
    this.stopped = false;
    if (this.opts.fake) { this.startFake(); return; }
    this.startReal();
  }

  setState(next) {
    this.state = Object.assign({}, EMPTY, next);
    this.emit('state', this.state);
  }

  // ---------- real SMTC bridge ----------
  startReal() {
    if (this.stopped) return;
    const script = scriptPath('media.ps1');
    const artDir = path.join(this.opts.userData, 'media-art');
    try { fs.mkdirSync(artDir, { recursive: true }); } catch {}
    const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
    const command = `& ${q(script)} -ArtDir ${q(artDir)}`;
    this.lastError = '';
    try {
      this.proc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command], {
        windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']
      });
    } catch (e) {
      this.lastError = e.message;
      this.scheduleRestart();
      return;
    }
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => {
      this.buf += chunk;
      let idx;
      while ((idx = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, idx).trim();
        this.buf = this.buf.slice(idx + 1);
        if (line) this.onLine(line);
      }
    });
    this.proc.stderr.setEncoding('utf8');
    this.proc.stderr.on('data', (d) => { const s = String(d).trim(); if (s) this.lastError = s.slice(0, 400); });
    this.proc.on('error', (e) => { this.lastError = e.message; });
    this.proc.on('exit', () => {
      this.proc = null;
      if (!this.stopped) {
        this.bridgeOk = false;
        this.emit('status', { bridgeOk: false, error: this.lastError });
        this.scheduleRestart();
      }
    });
  }

  scheduleRestart() {
    if (this.stopped || this.restartTimer) return;
    this.restartTimer = setTimeout(() => { this.restartTimer = null; this.startReal(); }, 3000);
  }

  onLine(line) {
    let msg;
    try { msg = JSON.parse(line); } catch { return; }
    if (!msg || msg.ok === false) { if (msg && msg.error) this.lastError = msg.error; return; }
    if (!this.bridgeOk) { this.bridgeOk = true; this.emit('status', { bridgeOk: true, error: '' }); }
    if (!msg.has) {
      this.setState(Object.assign({}, EMPTY, { ts: msg.ts || Date.now() }));
      return;
    }
    let artUrl = '';
    if (msg.art) {
      try {
        const st = fs.statSync(msg.art);
        artUrl = pathToFileURL(msg.art).href + '?v=' + Math.floor(st.mtimeMs);
      } catch { artUrl = ''; }
    }
    this.setState({
      has: true, title: msg.title || '', artist: msg.artist || '', album: msg.album || '',
      status: msg.status || 'stopped', pos: Number(msg.pos) || 0, dur: Number(msg.dur) || 0,
      art: msg.art || '', artUrl, app: msg.app || '', ts: msg.ts || Date.now()
    });
  }

  // ---------- fake media for tests/screenshots ----------
  startFake() {
    const tracks = this.opts.fakeTracks || [];
    if (!tracks.length) return;
    this.fake = { index: 0, playing: true, pos: 0, dur: tracks[0].dur || 214000 };
    this.bridgeOk = true;
    this.pushFake();
    clearInterval(this.fakeTimer);
    this.fakeTimer = setInterval(() => {
      if (!this.fake) return;
      if (this.fake.playing) this.fake.pos = Math.min(this.fake.dur, this.fake.pos + 500);
      if (this.fake.pos >= this.fake.dur) { this.fake.index = (this.fake.index + 1) % tracks.length; this.fake.pos = 0; this.fake.dur = tracks[this.fake.index].dur || 200000; }
      this.pushFake();
    }, 500);
  }

  pushFake() {
    const t = this.opts.fakeTracks[this.fake.index];
    let artUrl = '';
    if (t.art && fs.existsSync(t.art)) artUrl = pathToFileURL(t.art).href;
    const next = {
      has: true, title: t.title, artist: t.artist, album: t.album || '', app: t.app || 'Lumen Demo',
      status: this.fake.playing ? 'playing' : 'paused', pos: Math.round(this.fake.pos), dur: this.fake.dur,
      art: t.art || '', artUrl, ts: Date.now()
    };
    this.state = Object.assign({}, EMPTY, next);
    this.emit('state', this.state);
  }

  control(action, value) {
    if (this.fake) {
      const tracks = this.opts.fakeTracks || [];
      if (action === 'playpause') this.fake.playing = !this.fake.playing;
      else if (action === 'next') { this.fake.index = (this.fake.index + 1) % tracks.length; this.fake.pos = 0; this.fake.dur = tracks[this.fake.index].dur || 200000; this.fake.playing = true; }
      else if (action === 'previous') { this.fake.index = (this.fake.index - 1 + tracks.length) % tracks.length; this.fake.pos = 0; this.fake.dur = tracks[this.fake.index].dur || 200000; this.fake.playing = true; }
      else if (action === 'seek') this.fake.pos = Math.max(0, Math.min(this.fake.dur - 1000, Number(value) || 0));
      this.pushFake();
      return true;
    }
    if (!this.proc || !this.proc.stdin || this.proc.stdin.destroyed) return false;
    let line = '';
    if (action === 'playpause' || action === 'next' || action === 'previous' || action === 'refresh') line = action;
    else if (action === 'seek') line = 'seek:' + Math.max(0, Math.round(Number(value) || 0));
    if (!line) return false;
    try { this.proc.stdin.write(line + '\n'); return true; } catch { return false; }
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.restartTimer);
    clearInterval(this.fakeTimer);
    if (this.proc) {
      try { this.proc.stdin.write('quit\n'); this.proc.stdin.end(); } catch {}
      try { this.proc.kill(); } catch {}
      this.proc = null;
    }
  }
}

module.exports = { MediaBridge, EMPTY };
