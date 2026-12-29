'use strict';
const fs = require('fs');
const path = require('path');
const { buildCur } = require('./cursor-format');
const { runHelper } = require('./helper');

const ROLES = ['Arrow', 'Help', 'AppStarting', 'Wait', 'Crosshair', 'IBeam', 'NWPen', 'No', 'SizeNS', 'SizeWE', 'SizeNWSE', 'SizeNESW', 'SizeAll', 'Hand', 'UpArrow'];

class CursorService {
  constructor(opts) {
    this.userData = opts.userData;
    this.testMode = !!opts.testMode;
    this.dir = path.join(this.userData, 'cursors');
    this.backupFile = path.join(this.dir, 'backup-original.tsv');
    this.activeFile = path.join(this.dir, 'active-scheme.tsv');
    this.appliedFile = path.join(this.dir, 'applied.json');
    fs.mkdirSync(this.dir, { recursive: true });
    this.lastApplied = null;
    try {
      if (fs.existsSync(this.appliedFile) && fs.existsSync(this.activeFile)) {
        const o = JSON.parse(fs.readFileSync(this.appliedFile, 'utf8'));
        if (o && typeof o === 'object') this.lastApplied = { schemeId: String(o.schemeId || ''), name: String(o.name || 'Lumen'), roles: Array.isArray(o.roles) ? o.roles : [], at: Number(o.at) || 0 };
      } else if (fs.existsSync(this.appliedFile) && !fs.existsSync(this.activeFile)) {
        fs.rmSync(this.appliedFile, { force: true });
      }
    } catch { this.lastApplied = null; }
  }

  cleanOld(keep) {
    // Keep folders still referenced by the active scheme: a partial scheme (e.g. the custom
    // cursor) inherits the remaining roles from the previous set.
    const keepDirs = new Set([path.resolve(keep)]);
    try {
      if (fs.existsSync(this.activeFile)) {
        const txt = fs.readFileSync(this.activeFile, 'utf8');
        const re = /scheme-\d+/g;
        let m;
        while ((m = re.exec(txt))) keepDirs.add(path.resolve(this.dir, m[0]));
      }
    } catch {}
    try {
      for (const entry of fs.readdirSync(this.dir)) {
        const full = path.join(this.dir, entry);
        if (entry.startsWith('scheme-') && !keepDirs.has(path.resolve(full))) {
          fs.rmSync(full, { recursive: true, force: true });
        }
      }
    } catch {}
  }

  async applyScheme(payload) {
    if (!payload || typeof payload !== 'object' || !payload.roles) return { ok: false, error: 'Нет данных курсора' };
    const stamp = Date.now();
    const schemeDir = path.join(this.dir, 'scheme-' + stamp);
    fs.mkdirSync(schemeDir, { recursive: true });
    const args = [];
    const written = [];
    for (const role of ROLES) {
      const imgs = payload.roles[role];
      if (!Array.isArray(imgs) || !imgs.length) { args.push('-'); continue; }
      try {
        const packed = imgs.map((im) => ({
          width: im.width, height: im.height, hotspotX: im.hotspotX, hotspotY: im.hotspotY,
          rgba: Buffer.isBuffer(im.rgba) ? im.rgba : Buffer.from(im.rgba.buffer ? im.rgba.buffer : im.rgba, im.rgba.byteOffset || 0, im.rgba.byteLength || im.rgba.length)
        }));
        const cur = buildCur(packed);
        const file = path.join(schemeDir, role + '.cur');
        fs.writeFileSync(file, cur);
        written.push(role);
        args.push(file);
      } catch (e) {
        console.error('[cursors] pack failed for', role, e.message);
        args.push('-');
      }
    }
    if (!written.length) return { ok: false, error: 'Не удалось собрать курсор' };
    const name = String(payload.name || 'Lumen');
    const env = (this.testMode && payload.dryRun !== false) ? { LUMEN_HELPER_DRY: '1' } : {};
    const res = await runHelper(['cursors-apply', this.backupFile, this.activeFile, name].concat(args), { env });
    if (!res.ok) return { ok: false, error: res.stdout || res.stderr || 'Ошибка применения курсоров' };
    this.cleanOld(schemeDir);
    this.lastApplied = { schemeId: payload.schemeId || '', name, roles: written, at: stamp };
    try { fs.writeFileSync(this.appliedFile, JSON.stringify(this.lastApplied), 'utf8'); } catch {}
    return { ok: true, roles: written, dir: schemeDir, dryRun: env.LUMEN_HELPER_DRY === '1' };
  }

  // Drop the "active" mark when Windows no longer uses our scheme, so the user can always apply it again.
  async verify() {
    if (this.testMode || !this.lastApplied || !fs.existsSync(this.activeFile)) return false;
    const seen = this.lastApplied;
    const res = await runHelper(['cursors-current', this.activeFile], { timeout: 3000 });
    if (!res.ok || this.lastApplied !== seen || !res.lines.includes('OK foreign')) return false;
    this.lastApplied = null;
    try { fs.rmSync(this.appliedFile, { force: true }); fs.rmSync(this.activeFile, { force: true }); } catch {}
    // these cursors were chosen outside Lumen: they are what "restore" must bring back from now on
    try { if (fs.existsSync(this.backupFile)) fs.renameSync(this.backupFile, this.backupFile.replace(/\.tsv$/, '.prev.tsv')); } catch {}
    return true;
  }

  async restore() {
    const env = this.testMode ? { LUMEN_HELPER_DRY: '1' } : {};
    const res = await runHelper(['cursors-restore', this.backupFile, this.activeFile], { env });
    if (res.ok) {
      this.lastApplied = null;
      try { fs.rmSync(this.appliedFile, { force: true }); } catch {}
    }
    return { ok: res.ok, error: res.ok ? '' : (res.stdout || 'Не удалось восстановить курсоры') };
  }

  async validate(file) {
    return runHelper(['cursor-validate', file]);
  }
}

module.exports = { CursorService, ROLES };
