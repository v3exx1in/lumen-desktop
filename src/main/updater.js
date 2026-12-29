'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { pathToFileURL, fileURLToPath } = require('url');

function isLocalFeed(feed) { return /^([a-z]:\\|\\\\)/i.test(feed); }

const MAX_JSON = 512 * 1024;
const MAX_REDIRECTS = 5;

function cmpVersions(a, b) {
  const pa = String(a || '0').replace(/^v/i, '').split(/[.\-+]/).map((x) => parseInt(x, 10) || 0);
  const pb = String(b || '0').replace(/^v/i, '').split(/[.\-+]/).map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

function request(url, opts, cb, redirects) {
  redirects = redirects || 0;
  let u;
  try { u = new URL(url); } catch (e) { cb(new Error('Некорректная ссылка')); return; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') { cb(new Error('Поддерживаются только http/https')); return; }
  const mod = u.protocol === 'https:' ? https : http;
  const req = mod.get(u, { timeout: opts.timeout || 15000, headers: { 'User-Agent': 'Lumen-Updater', 'Accept': 'application/json, */*' } }, (res) => {
    if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
      res.resume();
      if (redirects >= MAX_REDIRECTS) { cb(new Error('Слишком много перенаправлений')); return; }
      request(new URL(res.headers.location, u).toString(), opts, cb, redirects + 1);
      return;
    }
    cb(null, res, u);
  });
  req.on('timeout', () => req.destroy(new Error('Сервер не отвечает')));
  req.on('error', (e) => cb(e));
}

function parseManifest(data, feedUrl) {
  if (!data || typeof data !== 'object') throw new Error('Пустой манифест обновления');
  let version = '', url = '', sha256 = '', size = 0, notes = '';
  if (data.tag_name || Array.isArray(data.assets)) {
    version = String(data.tag_name || '').replace(/^v/i, '');
    notes = String(data.body || '').slice(0, 2000);
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const exe = assets.filter((a) => a && typeof a.browser_download_url === 'string' && /\.exe(\?|$)/i.test(a.name || a.browser_download_url));
    const pick = exe.find((a) => /setup/i.test(a.name || '')) || exe[0];
    if (pick) {
      url = pick.browser_download_url;
      size = Number(pick.size) || 0;
      sha256 = String(pick.digest || '').replace(/^sha256:/i, '');
    }
  } else {
    version = String(data.version || '').replace(/^v/i, '');
    notes = String(data.notes || '').slice(0, 2000);
    size = Number(data.size) || 0;
    sha256 = String(data.sha256 || '').toLowerCase();
    if (data.url) url = String(data.url);
    else if (data.file) url = String(data.file);
  }
  if (!version || !/^\d+(\.\d+)*/.test(version)) throw new Error('В манифесте нет версии');
  if (!url) throw new Error('В манифесте нет ссылки на установщик');
  url = new URL(url, feedUrl).toString();
  if (sha256 && !/^[0-9a-f]{64}$/.test(sha256)) sha256 = '';
  return { version, url, sha256, size, notes };
}

class Updater {
  constructor(opts) {
    this.userData = opts.userData;
    this.currentVersion = opts.currentVersion;
    this.dryRun = !!opts.testMode;
    this.dir = path.join(this.userData, 'updates');
    this.onChange = opts.onChange || (() => {});
    this.state = {
      status: 'idle', currentVersion: this.currentVersion, version: '', notes: '', url: '', file: '', size: 0,
      received: 0, progress: 0, sha256: '', error: '', checkedAt: 0, feed: '', auto: true
    };
    this.busy = false;
    this.lastInstall = null;
  }

  getState() { return Object.assign({}, this.state); }
  reset() {
    if (this.busy || this.state.status === 'downloading') return this.getState();
    return this.set({ status: 'idle', error: '', version: '', notes: '', url: '', file: '', sha256: '', size: 0, received: 0, progress: 0 });
  }
  set(patch) {
    Object.assign(this.state, patch);
    try { this.onChange(this.getState()); } catch {}
    return this.getState();
  }

  async check(feedUrl, auto) {
    if (this.busy) return this.getState();
    if (this.state.status === 'downloading' || this.state.status === 'installing') return this.getState();
    const feed = String(feedUrl || '').trim();
    if (auto !== undefined) this.state.auto = !!auto;
    this.state.feed = feed;
    if (!feed) {
      return this.set({ status: 'idle', error: '', version: '', notes: '', url: '', checkedAt: Date.now() });
    }
    this.busy = true;
    this.set({ status: 'checking', error: '', checkedAt: Date.now() });
    try {
      const manifest = await this.fetchManifest(feed);
      if (cmpVersions(manifest.version, this.currentVersion) <= 0) {
        this.busy = false;
        return this.set({ status: 'up-to-date', version: manifest.version, notes: manifest.notes, url: '', sha256: '', size: 0, file: '', received: 0, progress: 0, error: '' });
      }
      this.busy = false;
      return this.set({ status: 'available', version: manifest.version, notes: manifest.notes, url: manifest.url, sha256: manifest.sha256, size: manifest.size, file: '', received: 0, progress: 0, error: '' });
    } catch (e) {
      this.busy = false;
      return this.set({ status: 'error', error: 'Не удалось проверить обновления: ' + (e && e.message ? e.message : 'ошибка сети') });
    }
  }

  fetchManifest(feed) {
    if (isLocalFeed(feed)) {
      return fs.promises.stat(feed).then((st) => {
        if (st.size > MAX_JSON) throw new Error('Манифест слишком большой');
        return fs.promises.readFile(feed, 'utf8');
      }).then((txt) => {
        const m = parseManifest(JSON.parse(txt.replace(/^\uFEFF/, '')), pathToFileURL(feed).toString());
        if (!m.sha256) throw new Error('В манифесте нет контрольной суммы');
        return m;
      });
    }
    return new Promise((resolve, reject) => {
      request(feed, { timeout: 15000 }, (err, res, u) => {
        if (err) { reject(err); return; }
        if (res.statusCode !== 200) { res.resume(); reject(new Error('HTTP ' + res.statusCode)); return; }
        let total = 0;
        const chunks = [];
        res.on('data', (c) => {
          total += c.length;
          if (total > MAX_JSON) { res.destroy(); reject(new Error('Манифест слишком большой')); return; }
          chunks.push(c);
        });
        res.on('end', () => {
          try { resolve(parseManifest(JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '')), u.toString())); }
          catch (e) { reject(e); }
        });
        res.on('error', reject);
      });
    });
  }

  async download() {
    if (this.busy) return this.getState();
    if (!this.state.url) return this.set({ error: 'Нет ссылки на установщик — сначала проверьте обновления', status: this.state.status === 'idle' ? 'idle' : 'error' });
    const target = path.join(this.dir, 'Lumen-' + (this.state.version || 'update') + '-Setup.exe');
    if (this.state.file === target && fs.existsSync(target) && this.state.status === 'ready') return this.getState();
    fs.mkdirSync(this.dir, { recursive: true });
    const part = target + '.part';
    this.busy = true;
    this.set({ status: 'downloading', error: '', file: '', received: 0, progress: 0 });
    try {
      await this.downloadTo(this.state.url, part, (received, total) => {
        const size = this.state.size || total || 0;
        this.set({ received, size, progress: size ? Math.min(1, received / size) : 0 });
      }, 0);
      let stat;
      try { stat = fs.statSync(part); } catch { throw new Error('Файл не загружен'); }
      if (this.state.size && stat.size !== this.state.size) throw new Error('Размер файла не совпадает (' + stat.size + ' вместо ' + this.state.size + ')');
      if (this.state.sha256) {
        const got = await hashFile(part);
        if (got !== this.state.sha256) throw new Error('Контрольная сумма не совпадает — файл повреждён или подменён');
      }
      try { fs.rmSync(target, { force: true }); } catch {}
      fs.renameSync(part, target);
      this.busy = false;
      return this.set({ status: 'ready', file: target, received: stat.size, size: stat.size || this.state.size, progress: 1, error: '' });
    } catch (e) {
      try { fs.rmSync(part, { force: true }); } catch {}
      this.busy = false;
      return this.set({ status: 'error', error: 'Не удалось скачать обновление: ' + (e && e.message ? e.message : 'ошибка сети'), progress: 0, file: '' });
    }
  }

  downloadTo(url, dest, onProgress, redirects) {
    if (/^file:/i.test(url)) {
      if (!isLocalFeed(this.state.feed)) return Promise.reject(new Error('Поддерживаются только http/https'));
      return fs.promises.copyFile(fileURLToPath(url), dest).then(() => onProgress(this.state.size, this.state.size));
    }
    return new Promise((resolve, reject) => {
      request(url, { timeout: 30000 }, (err, res, u) => {
        if (err) { reject(err); return; }
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          if (redirects >= MAX_REDIRECTS) { reject(new Error('Слишком много перенаправлений')); return; }
          this.downloadTo(new URL(res.headers.location, u).toString(), dest, onProgress, redirects + 1).then(resolve, reject);
          return;
        }
        if (res.statusCode !== 200) { res.resume(); reject(new Error('HTTP ' + res.statusCode)); return; }
        const total = Number(res.headers['content-length']) || 0;
        const out = fs.createWriteStream(dest);
        let received = 0;
        res.on('data', (c) => { received += c.length; onProgress(received, total); });
        res.on('error', reject);
        out.on('error', reject);
        out.on('finish', () => resolve());
        res.pipe(out);
      });
    });
  }

  install() {
    if (this.state.status !== 'ready' || !this.state.file || !fs.existsSync(this.state.file)) {
      return { ok: false, error: 'Обновление ещё не скачано' };
    }
    const args = ['/S', '--updated', '--force-run'];
    this.lastInstall = { file: this.state.file, args: args.slice(), at: Date.now(), dryRun: this.dryRun };
    if (this.dryRun) {
      this.set({ status: 'installing', error: '' });
      return { ok: true, dryRun: true, file: this.state.file, args };
    }
    try {
      const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
      const cmd = 'Start-Sleep -Milliseconds 1400; Start-Process -FilePath ' + q(this.state.file) + ' -ArgumentList ' + args.map(q).join(',');
      const child = spawn('powershell.exe', ['-NoProfile', '-WindowStyle', 'Hidden', '-Command', cmd], { detached: true, stdio: 'ignore', windowsHide: true });
      child.unref();
      this.set({ status: 'installing', error: '' });
      return { ok: true, dryRun: false, file: this.state.file, args };
    } catch (e) {
      return { ok: false, error: 'Не удалось запустить установщик: ' + e.message };
    }
  }

  hasReady() { return this.state.status === 'ready' && !!this.state.file && fs.existsSync(this.state.file); }
}

function hashFile(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    const s = fs.createReadStream(file);
    s.on('data', (d) => h.update(d));
    s.on('error', reject);
    s.on('end', () => resolve(h.digest('hex')));
  });
}

module.exports = { Updater, cmpVersions, parseManifest };
