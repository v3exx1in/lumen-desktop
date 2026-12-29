// Real-mode verification: launches Lumen against the live Windows desktop (isolated profile),
// verifies dock helper + live wallpaper attach + real SMTC + real cursor apply/restore,
// then confirms the taskbar is visible again and HKCU\Control Panel\Cursors is byte-identical.
import { studioWindow } from './studio-window.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.join(root, 'test', 'shots');
fs.mkdirSync(shots, { recursive: true });
const helperExe = path.join(root, 'build', 'NativeHelper.exe');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-real-'));
const regBefore = path.join(profile, 'cursors-before.reg');
const regAfter = path.join(profile, 'cursors-after.reg');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
function check(name, ok, extra) {
  if (!ok) failed++;
  console.log((ok ? '  ok  ' : ' FAIL ') + name + (extra ? ' — ' + extra : ''));
}

function regExport(file) {
  const r = spawnSync('reg', ['export', 'HKCU\\Control Panel\\Cursors', file, '/y'], { encoding: 'utf8' });
  return r.status === 0 && fs.existsSync(file);
}
function regLines(file) {
  return fs.readFileSync(file, 'utf16le').replace(/\r/g, '').split('\n')
    .map((l) => l.trim()).filter((l) => l && !l.startsWith('Windows Registry') && !l.startsWith('HKEY_CURRENT_USER') && !l.startsWith('[') && l !== ']').sort();
}
function regQueryValue(name) {
  const r = spawnSync('reg', ['query', 'HKCU\\Control Panel\\Cursors', '/v', name], { encoding: 'utf8' });
  return (r.stdout || '').trim();
}
function cursorPrint() {
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'test', 'cursor-probe.ps1')], { encoding: 'utf8', timeout: 25000 });
    const map = {};
    for (const line of out.split(/\r?\n/)) { const i = line.indexOf('='); if (i > 0) map[line.slice(0, i)] = line.slice(i + 1).trim(); }
    return map;
  } catch (e) { return { error: String(e.message || e) }; }
}
const TRAY_PS = `Add-Type @'
using System; using System.Runtime.InteropServices;
public class LumenW { [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t); [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h); }
'@
$h=[LumenW]::FindWindow("Shell_TrayWnd",$null); if($h -eq [IntPtr]::Zero){"none"} elseif([LumenW]::IsWindowVisible($h)){"visible"} else {"hidden"}`;
function trayState() {
  try { return execFileSync('powershell.exe', ['-NoProfile', '-Command', TRAY_PS], { encoding: 'utf8' }).trim(); } catch (e) { return 'error:' + e.message; }
}
function screenPhysical() {
  try {
    const out = execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Add-Type -AssemblyName System.Windows.Forms; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; "$($b.Width)x$($b.Height)"'], { encoding: 'utf8' }).trim();
    const m = /^(\d+)x(\d+)$/.exec(out);
    return m ? { width: Number(m[1]), height: Number(m[2]) } : null;
  } catch { return null; }
}
function shotDesktop(file) {
  const f = file.replace(/\\/g, '\\\\');
  const ps = `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $bmp.Save('${f}',[System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose()`;
  try { execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { encoding: 'utf8', timeout: 15000 }); return true; } catch (e) { console.log('desktop shot failed:', e.message); return false; }
}
function cleanupSystem() {
  try { execFileSync(helperExe, ['taskbar', 'show'], { timeout: 4000 }); } catch { /* ignore */ }
  const backup = path.join(profile, 'cursors', 'backup-original.tsv');
  const active = path.join(profile, 'cursors', 'active-scheme.tsv');
  if (fs.existsSync(backup)) {
    try { execFileSync(helperExe, ['cursors-restore', backup, active], { timeout: 6000 }); } catch { /* ignore */ }
  }
}

check('registry export before', regExport(regBefore));
const lines0 = regLines(regBefore);
const tray0 = trayState();
const fp0 = cursorPrint();
console.log('  info tray before:', tray0, '| cursor registry lines:', lines0.length, '| scheme name value:', regQueryValue('Arrow').split('\n').pop());
console.log('  info system cursors before:', JSON.stringify(fp0));

let app = null;
try {
  const env = { ...process.env, LUMEN_USER_DATA: profile };
  delete env.LUMEN_TEST; delete env.LUMEN_FAKE_MEDIA; delete env.LUMEN_SHOW_STUDIO;
  app = await electron.launch({ args: [root], cwd: root, env });
  const studio = await studioWindow(app);
  const errs = [];
  studio.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  studio.on('pageerror', (e) => errs.push(String(e.message || e)));
  await studio.waitForSelector('html[data-ready="1"]', { timeout: 30000 });
  await sleep(600);

  // wait for dock helper
  let st = null;
  for (let i = 0; i < 40; i++) {
    st = await studio.evaluate(() => window.lumen.sys.status());
    if (st.dockHelperReady) break;
    await sleep(400);
  }
  check('real dock helper READY', !!(st && st.dockHelperReady), JSON.stringify({ ready: st && st.dockHelperReady, mode: st && st.dockHelperMode }));
  let trayNow = trayState();
  for (let i = 0; i < 16 && trayNow !== 'hidden'; i++) { await sleep(400); trayNow = trayState(); }
  check('native taskbar hidden while dock active', trayNow === 'hidden', trayNow);

  // wait for live wallpaper attach
  for (let i = 0; i < 40; i++) {
    st = await studio.evaluate(() => window.lumen.sys.status());
    if (st.wallpaper && st.wallpaper.attached) break;
    await sleep(400);
  }
  check('live wallpaper attached on desktop', !!(st && st.wallpaper && st.wallpaper.attached), JSON.stringify(st && st.wallpaper));
  const phys = screenPhysical();
  st = await studio.evaluate(() => window.lumen.sys.status());
  const wp = (st && st.wallpaper) || {};
  check('live wallpaper covers full physical screen (not DIP-sized)', !!phys && wp.attached && wp.width === phys.width && wp.height === phys.height && wp.width >= (wp.dipWidth || 0), JSON.stringify({ physical: phys, width: wp.width, height: wp.height, dipWidth: wp.dipWidth, dipHeight: wp.dipHeight, scaleFactor: wp.scaleFactor }));

  // flow control + attachment health (smart pause / fps cap / watchdog primitives)
  const fgProbe = spawnSync(helperExe, ['fg-cover', String(process.pid)], { encoding: 'utf8', timeout: 4000 });
  check('helper fg-cover reports foreground cover state', /^COVER [01] /.test((fgProbe.stdout || '').trim()), (fgProbe.stdout || fgProbe.stderr || '').trim());
  const wpHwnd = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => { try { return x.webContents.getURL().includes('wallpaper.html'); } catch { return false; } });
    if (!w) return '';
    const buf = w.getNativeWindowHandle();
    return buf.length >= 8 ? buf.readBigUInt64LE(0).toString() : String(buf.readUInt32LE(0));
  });
  const acProbe = wpHwnd ? spawnSync(helperExe, ['attach-check', wpHwnd], { encoding: 'utf8', timeout: 4000 }) : { stdout: '', stderr: 'no hwnd' };
  check('helper attach-check confirms wallpaper parented to desktop', (acProbe.stdout || '').includes('ATTACHED'), (acProbe.stdout || acProbe.stderr || '').trim());
  let wpSt = null;
  for (let i = 0; i < 20; i++) {
    try {
      wpSt = await app.evaluate(async ({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows().find((x) => { try { return x.webContents.getURL().includes('wallpaper.html'); } catch { return false; } });
        if (!w) return null;
        return await w.webContents.executeJavaScript('window.__wallpaper.state()');
      });
      if (wpSt && wpSt.running && wpSt.flowSeen) break;
    } catch { /* window not ready */ }
    await sleep(350);
  }
  check('wallpaper engine running at capped fps (60, or 30 under focused studio)', !!(wpSt && wpSt.running && (wpSt.fps === 60 || wpSt.fps === 30) && wpSt.paused === false), JSON.stringify(wpSt));
  st = await studio.evaluate(() => window.lumen.sys.status());
  const flow = st && st.wallpaper && st.wallpaper.flow;
  check('main flow controller active (fps ≤ 60, studio reason when focused)', !!(flow && flow.fps <= 60 && (flow.reason === 'studio' || flow.reason === '' || flow.reason === 'window')), JSON.stringify(flow));

  // the dock helper must stay up: no restart loop, taskbar still hidden a few seconds later
  await sleep(3500);
  const trayStable = trayState();
  const stStable = await studio.evaluate(() => window.lumen.sys.status());
  check('native taskbar stays hidden (helper stable)', trayStable === 'hidden' && !!stStable.dockHelperReady, JSON.stringify({ tray: trayStable, ready: stStable.dockHelperReady }));

  // global hotkeys + Start toggle through the same handler the Alt+Space shortcut uses
  const hotkeys = await app.evaluate(({ globalShortcut }) => ({
    altSpace: globalShortcut.isRegistered('Alt+Space'),
    dock: globalShortcut.isRegistered('Alt+X'),
    studio: globalShortcut.isRegistered('Control+Alt+L'),
    media: globalShortcut.isRegistered('Control+Alt+P'),
    wallpaper: globalShortcut.isRegistered('Control+Alt+W')
  }));
  check('global hotkeys registered incl. Alt+Space Start toggle', !!(hotkeys.altSpace && hotkeys.dock && hotkeys.studio && hotkeys.media && hotkeys.wallpaper), JSON.stringify(hotkeys));
  const stOpen = await studio.evaluate(() => window.lumen.start.toggle());
  await sleep(800);
  const stVis = await studio.evaluate(() => window.lumen.start.visible());
  const stClosed = await studio.evaluate(() => window.lumen.start.toggle());
  await sleep(400);
  const stVis2 = await studio.evaluate(() => window.lumen.start.visible());
  check('real Start toggle opens and closes menu', stOpen === true && stVis === true && stClosed === false && stVis2 === false, JSON.stringify({ stOpen, stVis, stClosed, stVis2 }));

  // real SMTC media
  let md = null;
  for (let i = 0; i < 30; i++) {
    md = await studio.evaluate(() => window.lumen.media.get());
    if (md && md.has) break;
    await sleep(500);
  }
  st = await studio.evaluate(() => window.lumen.sys.status());
  check('real SMTC bridge reports session', !!(md && md.has), JSON.stringify({ title: md && md.title, artist: md && md.artist, app: md && md.app, bridgeOk: st.media && st.media.bridgeOk }));
  check('real media has album art', !!(md && md.artUrl), md && md.artUrl);

  // desktop screenshot with studio minimized
  await studio.evaluate(() => window.lumen.app.minimize());
  await sleep(1400);
  const des1 = shotDesktop(path.join(shots, 'real-desktop.png'));
  check('desktop screenshot captured', des1);
  await studio.evaluate(() => window.lumen.app.openStudio());
  await sleep(600);

  // real cursor apply
  await studio.evaluate(() => window.__studio.switchTab('cursors'));
  await sleep(600);
  await studio.click('#schemeGrid .scheme-card[data-scheme="liquid-glass"]');
  let cs = null;
  for (let i = 0; i < 40; i++) {
    cs = await studio.evaluate(() => window.lumen.cursor.state());
    if (cs && cs.lastApplied && cs.lastApplied.schemeId === 'liquid-glass') break;
    await sleep(300);
  }
  check('real cursor scheme applied', !!(cs && cs.lastApplied && cs.lastApplied.schemeId === 'liquid-glass'), JSON.stringify(cs && cs.lastApplied && { name: cs.lastApplied.name, roles: (cs.lastApplied.roles || []).length }));
  const arrowVal = regQueryValue('Arrow').split('\n').slice(-1)[0] || '';
  const curDir = path.join(profile, 'cursors');
  const schemeDirs = fs.existsSync(curDir) ? fs.readdirSync(curDir).filter((d) => d.startsWith('scheme-')) : [];
  const curFile = schemeDirs.length ? path.join(curDir, schemeDirs[0], 'Arrow.cur') : '';
  check('registry now points at generated .cur', arrowVal.includes(profile.replace(/\\/g, '\\')) && fs.existsSync(curFile), arrowVal.replace(profile, '<profile>'));
  const fp1 = cursorPrint();
  check('system-wide cursors switched (SPI_SETCURSORS)', !!(fp1.arrow && fp0.arrow) && fp1.arrow !== fp0.arrow && fp1.hand !== fp0.hand && fp1.ibeam !== fp0.ibeam, JSON.stringify({ arrowBefore: fp0.arrow, arrowAfter: fp1.arrow, ibeamAfter: fp1.ibeam }));
  if (curFile) {
    const v = spawnSync(helperExe, ['cursor-validate', curFile], { encoding: 'utf8' });
    check('Windows LoadCursorFromFile accepts Arrow.cur', (v.stdout || '').includes('OK'), (v.stdout || v.stderr || '').trim());
    let validAll = true;
    for (const f of fs.readdirSync(path.dirname(curFile))) {
      if (!f.endsWith('.cur')) continue;
      const r = spawnSync(helperExe, ['cursor-validate', path.join(path.dirname(curFile), f)], { encoding: 'utf8' });
      if (!(r.stdout || '').includes('OK')) { validAll = false; console.log('    invalid cur:', f, (r.stdout || r.stderr || '').trim()); }
    }
    check('all 15 generated .cur files valid', validAll);
  }

  // real cursor restore
  await studio.click('#btnRestoreCursor');
  for (let i = 0; i < 40; i++) {
    cs = await studio.evaluate(() => window.lumen.cursor.state());
    if (!cs || !cs.lastApplied) break;
    await sleep(300);
  }
  check('cursor restore clears active scheme', !(cs && cs.lastApplied));
  regExport(regAfter);
  const lines1 = regLines(regAfter);
  const same = lines0.join('\n') === lines1.join('\n');
  check('cursor registry identical after restore', same, same ? '' : 'diff lines: ' + lines0.filter((l) => !lines1.includes(l)).slice(0, 3).join(' | ') + ' || ' + lines1.filter((l) => !lines0.includes(l)).slice(0, 3).join(' | '));
  const fp2 = cursorPrint();
  check('system cursors restored to original', !!fp2.arrow && fp2.arrow === fp0.arrow && fp2.hand === fp0.hand && fp2.ibeam === fp0.ibeam, JSON.stringify({ before: fp0.arrow, restored: fp2.arrow }));

  const errCount = errs.length;
  check('no console/page errors during real session', errCount === 0, errs.slice(0, 3).join(' | '));

  // graceful quit through the app's own path (before-quit restores taskbar + stops dock helper)
  await studio.evaluate(() => window.lumen.app.quit()).catch(() => {});
  try { await app.waitForEvent('close', { timeout: 12000 }); } catch { /* handled by tray check */ }
  app = null;
  await sleep(1200);
} catch (e) {
  failed++;
  console.error('real-check crashed:', e);
} finally {
  if (app) { try { await app.close(); } catch { /* ignore */ } }
  await sleep(800);
}

let trayAfter = trayState();
for (let i = 0; i < 16 && trayAfter !== 'visible'; i++) { await sleep(400); trayAfter = trayState(); }
check('native taskbar visible again after quit', trayAfter === 'visible', trayAfter);
cleanupSystem();
await sleep(600);
const trayFinal = trayState();
if (trayFinal !== 'visible') { console.log('  WARN tray still', trayFinal, '— retrying taskbar show'); cleanupSystem(); await sleep(800); console.log('  tray now:', trayState()); }
regExport(path.join(profile, 'cursors-final.reg'));
if (fs.existsSync(path.join(profile, 'cursors-final.reg'))) {
  const lf = regLines(path.join(profile, 'cursors-final.reg'));
  check('cursor registry identical at end', lines0.join('\n') === lf.join('\n'), lines0.join('\n') === lf.join('\n') ? '' : 'MISMATCH');
}
shotDesktop(path.join(shots, 'real-desktop-after.png'));
fs.writeFileSync(path.join(shots, 'real-check-info.txt'), 'profile=' + profile + '\ntray after=' + trayAfter + '\n');
try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* locked files are fine */ }
console.log(failed ? `\nREAL CHECK: ${failed} failed` : '\nREAL CHECK: all passed');
process.exit(failed ? 1 : 0);
