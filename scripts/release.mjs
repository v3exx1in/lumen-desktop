// Builds the Lumen Windows installer: rebuilds the helper + generated assets, runs electron-builder into a
// temp output dir (avoids Windows file locks in the repo), then copies the Setup EXE and unpacked app to dist/.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const dist = path.join(root, 'dist');
const outDir = path.join(os.tmpdir(), 'lumen-release-' + Date.now());

function run(script) {
  console.log('\n> ' + path.basename(script));
  execFileSync(process.execPath, [script], { cwd: root, stdio: 'inherit' });
}

run(path.join(root, 'scripts', 'build-helper.mjs'));
run(path.join(root, 'scripts', 'gen-assets.mjs'));
run(path.join(root, 'scripts', 'gen-icons.mjs'));

console.log('\n> electron-builder');
const cli = path.join(root, 'node_modules', 'electron-builder', 'out', 'cli', 'cli.js');
const electronDist = path.join(root, 'node_modules', 'electron', 'dist');
execFileSync(process.execPath, [
  cli,
  '--win', 'nsis',
  '--publish', 'never',
  '-c.electronDist=' + electronDist,
  '-c.directories.output=' + outDir
], { cwd: root, stdio: 'inherit' });

const setupName = `${pkg.productName}-${pkg.version}-Setup.exe`;
const builtSetup = path.join(outDir, setupName);
if (!fs.existsSync(builtSetup)) {
  console.error('Setup EXE not found in ' + outDir);
  process.exit(1);
}

fs.mkdirSync(dist, { recursive: true });
const targetSetup = path.join(dist, setupName);
fs.rmSync(targetSetup, { force: true });
fs.copyFileSync(builtSetup, targetSetup);
console.log('\nSetup EXE: ' + targetSetup + ' (' + (fs.statSync(targetSetup).size / 1048576).toFixed(1) + ' MB)');

// Update manifest consumed by Lumen's built-in updater (general.updateFeed → latest.json or a GitHub "releases/latest" URL).
const sha256 = crypto.createHash('sha256').update(fs.readFileSync(targetSetup)).digest('hex');
const base = (process.env.LUMEN_UPDATE_BASE_URL || '').replace(/\/+$/, '');
const manifest = {
  version: pkg.version,
  file: setupName,
  url: base ? base + '/' + setupName : setupName,
  sha256,
  size: fs.statSync(targetSetup).size,
  notes: process.env.LUMEN_UPDATE_NOTES || ('Lumen ' + pkg.version)
};
const manifestPath = path.join(dist, 'latest.json');
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
console.log('Update manifest: ' + manifestPath + ' (sha256 ' + sha256.slice(0, 12) + '…)');

const builtUnpacked = path.join(outDir, 'win-unpacked');
const targetUnpacked = path.join(dist, 'win-unpacked');
if (fs.existsSync(builtUnpacked)) {
  try { fs.rmSync(targetUnpacked, { recursive: true, force: true }); } catch { /* locked, overwrite in place */ }
  fs.cpSync(builtUnpacked, targetUnpacked, { recursive: true, force: true });
  console.log('Unpacked app: ' + path.join(targetUnpacked, 'Lumen.exe'));
}

for (const f of fs.readdirSync(outDir)) {
  if (f.endsWith('.yml') || f.endsWith('.yaml')) {
    try { fs.copyFileSync(path.join(outDir, f), path.join(dist, f)); } catch { /* ignore */ }
  }
}
try { fs.rmSync(outDir, { recursive: true, force: true }); } catch { /* temp leftovers are fine */ }
console.log('\nRelease build complete.');
