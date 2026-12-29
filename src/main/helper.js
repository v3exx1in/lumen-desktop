'use strict';
const { app } = require('electron');
const path = require('path');
const { execFile, spawn } = require('child_process');
const fs = require('fs');

function helperPath() {
  if (app.isPackaged) return path.join(process.resourcesPath, 'native', 'NativeHelper.exe');
  return path.join(__dirname, '..', '..', 'build', 'NativeHelper.exe');
}

function helperAvailable() {
  try { return fs.existsSync(helperPath()); } catch { return false; }
}

// ---------- persistent helper: cheap polling without spawning a process per request ----------
const SERVED = new Set(['kblayout', 'list-windows', 'fg-cover', 'attach-check', 'cursors-current', 'minimize', 'close', 'volume', 'app-icon']);
const server = { child: null, ready: false, buf: '', lines: [], pending: new Map(), seq: 0, fails: 0, stopped: false };

function dropServer(child) {
  if (server.child !== child) return;
  server.child = null; server.ready = false; server.buf = ''; server.lines = [];
  for (const p of server.pending.values()) p.fail();
  server.pending.clear();
}
function ensureServer() {
  if (server.child || server.stopped || server.fails > 5) return;
  let child;
  try { child = spawn(helperPath(), ['serve'], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }); } catch { server.fails++; return; }
  server.child = child;
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    if (server.child !== child) return;
    server.buf += d;
    let i;
    while ((i = server.buf.indexOf('\n')) >= 0) {
      const line = server.buf.slice(0, i).replace(/\r$/, '');
      server.buf = server.buf.slice(i + 1);
      if (line === 'SERVE') { server.ready = true; server.fails = 0; continue; }
      if (line.startsWith('\u0001END ')) {
        const [, id, code] = line.split(' ');
        const lines = server.lines; server.lines = [];
        const p = server.pending.get(id);
        if (p) { server.pending.delete(id); p.done(lines, Number(code)); }
      } else if (line) server.lines.push(line);
    }
  });
  child.stdin.on('error', () => {});
  child.on('error', () => { server.fails++; dropServer(child); });
  child.on('exit', () => { server.fails++; dropServer(child); });
}
function stopServer(forever) {
  if (forever) server.stopped = true;
  const child = server.child;
  if (!child) return;
  dropServer(child);
  try { child.stdin.end(); } catch {}
  setTimeout(() => { try { child.kill(); } catch {} }, 400);
}
function askServer(args, timeout) {
  return new Promise((resolve, reject) => {
    const id = String(++server.seq), started = Date.now(), child = server.child;
    const timer = setTimeout(() => { server.pending.delete(id); server.fails++; dropServer(child); try { child.kill(); } catch {} reject(new Error('helper timeout')); }, timeout);
    server.pending.set(id, {
      fail: () => { clearTimeout(timer); reject(new Error('helper gone')); },
      done: (lines, code) => { clearTimeout(timer); resolve({ ok: code === 0 && lines.some((l) => l.startsWith('OK')), code, stdout: lines.join('\n'), stderr: '', lines, ms: Date.now() - started }); }
    });
    child.stdin.write([id].concat(args.map((a) => String(a).replace(/[\t\r\n]/g, ' '))).join('\t') + '\n');
  });
}

function runHelper(args, opts = {}) {
  if (SERVED.has(args[0]) && !opts.env) {
    ensureServer();
    if (server.ready) return askServer(args, opts.timeout || 6000).catch(() => execHelper(args, opts));
  }
  return execHelper(args, opts);
}

function execHelper(args, opts = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    execFile(helperPath(), args, {
      windowsHide: true,
      timeout: opts.timeout || 6000,
      maxBuffer: 4 * 1024 * 1024,
      encoding: 'utf8',
      env: Object.assign({}, process.env, opts.env || {})
    }, (err, stdout, stderr) => {
      const out = (stdout || '').toString().trim();
      const lines = out.split(/\r?\n/).filter(Boolean);
      resolve({
        ok: !err && lines.some((l) => l.startsWith('OK')),
        code: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
        stdout: out,
        stderr: (stderr || '').toString().trim(),
        lines,
        ms: Date.now() - started
      });
    });
  });
}

function spawnHelper(args) {
  return spawn(helperPath(), args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
}

module.exports = { stopServer, serverActive: () => server.ready, helperPath, helperAvailable, runHelper, spawnHelper };
