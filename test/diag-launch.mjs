// Diagnostic: launches Lumen in real mode with a copy of the installed user's settings and
// logs native taskbar visibility transitions + main-process dock-helper log lines.
import { studioWindow } from './studio-window.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright-core';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lumen-diag-'));
fs.mkdirSync(path.join(root, 'test', 'lag'), { recursive: true });
const realSettings = path.join(process.env.APPDATA, 'Lumen', 'settings.json');
if (fs.existsSync(realSettings)) fs.copyFileSync(realSettings, path.join(profile, 'settings.json'));

const PS = `Add-Type @'
using System; using System.Runtime.InteropServices;
public class LW2 { [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t); [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h); }
'@
$h=[LW2]::FindWindow("Shell_TrayWnd",$null); if($h -eq [IntPtr]::Zero){"none"} elseif([LW2]::IsWindowVisible($h)){"visible"} else {"hidden"}`;
const monitor = spawn('powershell.exe', ['-NoProfile', '-Command',
  `$sw=[Diagnostics.Stopwatch]::StartNew(); $last=''; while($sw.Elapsed.TotalSeconds -lt 22){ ${PS.replace(/\$h/g, '$h2').replace(/\$null/g, '$null')}; if($h -ne $last){ $last=$h; Write-Output ("{0:N2} {1}" -f $sw.Elapsed.TotalSeconds, $h) }; Start-Sleep -Milliseconds 60 }`],
  { stdio: ['ignore', 'pipe', 'pipe'] });
monitor.stdout.setEncoding('utf8');
monitor.stdout.on('data', (d) => process.stdout.write('[tray] ' + d.replace(/\n/g, '\n[tray] ').replace(/\n\[tray\] $/, '\n')));
monitor.stderr.setEncoding('utf8');
monitor.stderr.on('data', (d) => process.stdout.write('[tray-err] ' + d));

const t0 = Date.now();
const ts = () => ((Date.now() - t0) / 1000).toFixed(2) + 's';
const env = { ...process.env, LUMEN_USER_DATA: profile };
delete env.LUMEN_TEST; delete env.LUMEN_FAKE_MEDIA; delete env.LUMEN_SHOW_STUDIO;
const app = await electron.launch({ args: [root], cwd: root, env });
const proc = app.process();
if (proc.stdout) proc.stdout.on('data', (d) => process.stdout.write('[main ' + ts() + '] ' + String(d).replace(/\n$/, '').replace(/\n/g, '\n[main] ') + '\n'));
if (proc.stderr) proc.stderr.on('data', (d) => process.stdout.write('[err ' + ts() + '] ' + String(d).replace(/\n$/, '').replace(/\n/g, '\n[err] ') + '\n'));
const studio = await studioWindow(app);
console.log('[diag ' + ts() + '] firstWindow');
await studio.waitForSelector('html[data-ready="1"]', { timeout: 30000 });
console.log('[diag ' + ts() + '] studio data-ready');
for (let i = 0; i < 60; i++) {
  const st = await studio.evaluate(() => window.lumen.sys.status());
  if (st.wallpaper && st.wallpaper.attached) { console.log('[diag ' + ts() + '] wallpaper attached'); break; }
  await sleep(250);
}
await sleep(2500);
const wpProbe = `Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text; using System.Collections.Generic;
public class WpProbe {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string t);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int n);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  public struct RECT { public int L, T, R, B; }
  public static string Info() {
    var sb = new StringBuilder();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      var c = new StringBuilder(128); GetClassName(h, c, 128); string cls = c.ToString();
      if (cls == "WorkerW" || cls == "Progman") {
        var kids = new List<string>();
        EnumChildWindows(h, delegate(IntPtr ch, IntPtr l2) {
          var cc = new StringBuilder(128); GetClassName(ch, cc, 128); string kc = cc.ToString();
          if (kc.StartsWith("Chrome")) {
            var t = new StringBuilder(128); GetWindowText(ch, t, 128);
            RECT r; GetWindowRect(ch, out r);
            kids.Add(kc + " '" + t + "' vis=" + IsWindowVisible(ch) + " rect=" + r.L + "," + r.T + "," + r.R + "," + r.B);
          }
          return true;
        }, IntPtr.Zero);
        if (kids.Count > 0) sb.AppendLine(cls + " vis=" + IsWindowVisible(h) + " kids=" + string.Join(" ; ", kids));
      }
      return true;
    }, IntPtr.Zero);
    return sb.Length == 0 ? "no-chrome-children" : sb.ToString().Trim();
  }
}
'@
[WpProbe]::Info()`;
try { console.log('[diag ' + ts() + '] wallpaper window: ' + execFileSync('powershell.exe', ['-NoProfile', '-Command', wpProbe], { encoding: 'utf8' }).trim()); } catch (e) { console.log('wp probe failed', e.message); }
const shotDesktop = (file) => {
  const ps = `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp=New-Object System.Drawing.Bitmap $b.Width,$b.Height; $g=[System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $bmp.Save('${file.replace(/\\/g, '\\\\')}',[System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose()`;
  try { execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { timeout: 15000 }); console.log('[diag ' + ts() + '] desktop shot saved: ' + path.basename(file)); } catch (e) { console.log('desktop shot failed', e.message); }
};
shotDesktop(path.join(root, 'test', 'lag', 'diag-desktop.png'));
await studio.evaluate(() => window.lumen.app.minimize());
await sleep(2200);
shotDesktop(path.join(root, 'test', 'lag', 'diag-minimized.png'));
await studio.evaluate(() => window.lumen.app.openStudio());
await sleep(1500);
try {
  if (studio) {
    const st = await studio.evaluate(() => window.lumen.sys.status().catch((e) => ({ error: String(e) })));
    console.log('[status ' + ts() + ']', JSON.stringify({ dockHelperReady: st.dockHelperReady, dockHelperMode: st.dockHelperMode, wallpaper: st.wallpaper }));
    await studio.evaluate(() => window.lumen.app.quit()).catch(() => {});
  }
} catch (e) { console.log('status probe failed:', e.message); }
try { await app.waitForEvent('close', { timeout: 8000 }); } catch {}
await sleep(1000);
try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
try { monitor.kill(); } catch {}
process.exit(0);
