// Lumen Native Helper — tiny Win32 bridge used by the Electron main process.
// Compiled with the .NET Framework 4 csc (C# 5). Keep syntax C# 5 compatible.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace LumenNative
{
    static class Program
    {
        static int Main(string[] args)
        {
            try { Console.OutputEncoding = new UTF8Encoding(false); } catch { }
            // real pixels everywhere: without this Windows feeds the helper scaled coordinates on a 125% or 150% screen
            Win32.UsePhysicalPixels();
            if (args.Length == 0) { Console.WriteLine("LumenNative 1.0"); return 0; }
            if (args[0] == "serve") return ServeCmd();
            if (args[0] == "switcher") return Switcher.Run(args);
            return Dispatch(args);
        }

        // Long-lived mode: one request per stdin line ("id<TAB>cmd<TAB>arg..."), so polling does not spawn a process each time.
        static int ServeCmd()
        {
            TextWriter real = Console.Out;
            var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
            real.WriteLine("SERVE"); real.Flush();
            string line;
            while ((line = input.ReadLine()) != null)
            {
                string[] p = line.Split('\t');
                if (p.Length < 2) continue;
                string[] a = new string[p.Length - 1];
                Array.Copy(p, 1, a, 0, a.Length);
                var sw = new StringWriter();
                int code = 1;
                Console.SetOut(sw);
                try { code = Dispatch(a); }
                finally { Console.SetOut(real); }
                real.Write(sw.ToString());
                real.WriteLine("\u0001END " + p[0] + " " + code);
                real.Flush();
            }
            return 0;
        }

        static int Dispatch(string[] args)
        {
            string cmd = args[0].ToLowerInvariant();
            try
            {
                switch (cmd)
                {
                    case "version": Console.WriteLine("LumenNative 1.0"); return 0;
                    case "taskbar": return TaskbarCmd(args);
                    case "workarea": return WorkAreaCmd();
                    case "cursors-apply": return CursorApply(args);
                    case "cursors-restore": return CursorRestore(args);
                    case "cursors-current": return CursorCurrent(args);
                    case "volume": return VolumeCmd(args);
                    case "cursor-validate": return CursorValidate(args);
                    case "wallpaper": return WallpaperCmd(args);
                    case "attach-wallpaper": return AttachWallpaperCmd(args);
                    case "attach-check": return AttachCheckCmd(args);
                    case "fg-cover": return FgCoverCmd(args);
                    case "kblayout": return KbLayoutCmd();
                    case "kbswitch": return KbSwitchCmd();
                    case "list-windows": return ListWindowsCmd(args);
                    case "activate": return ActivateCmd(args);
                    case "minimize": Console.WriteLine(Win32.ShowWindow(ParseHwnd(args, 1), 6) ? "OK" : "OK"); return 0;
                    case "close": Console.WriteLine(Win32.PostMessage(ParseHwnd(args, 1), 0x0010, IntPtr.Zero, IntPtr.Zero) ? "OK" : "ERR"); return 0;
                    case "show-desktop": return ShowDesktopCmd();
                    case "lock": Console.WriteLine(Win32.LockWorkStation() ? "OK" : "ERR"); return 0;
                    case "dock-helper": return DockHelper(args);
                    case "region": return RegionCmd(args);
                    case "app-icon": return Switcher.AppIcon(args);
                    default: Console.WriteLine("ERR unknown-command " + cmd); return 2;
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine("ERR " + ex.GetType().Name + ": " + ex.Message);
                return 1;
            }
        }

        // ---------- basic system commands ----------
        static int TaskbarCmd(string[] args)
        {
            string mode = args.Length > 1 ? args[1].ToLowerInvariant() : "show";
            int n = 0;
            if (mode == "hide") n = Win32.HideTaskbars(); else { NativeBar.GiveBack(); n = Win32.ShowTaskbars(); }
            Console.WriteLine("OK " + n);
            return 0;
        }

        static int WorkAreaCmd()
        {
            Win32.RECT r;
            Win32.SystemParametersInfo(0x0030, 0, out r, 0);
            Console.WriteLine(r.Left + " " + r.Top + " " + r.Right + " " + r.Bottom);
            return 0;
        }

        static string Arg(string[] args, int i)
        {
            return i < args.Length ? args[i] : "";
        }

        static IntPtr ParseHwnd(string[] args, int i)
        {
            string s = Arg(args, i);
            long v;
            if (s.StartsWith("0x", StringComparison.OrdinalIgnoreCase)) v = Convert.ToInt64(s.Substring(2), 16);
            else long.TryParse(s, out v);
            return new IntPtr(v);
        }

        // ---------- cursors ----------
        static readonly string[] Roles = new string[] {
            "Arrow", "Help", "AppStarting", "Wait", "Crosshair", "IBeam", "NWPen", "No",
            "SizeNS", "SizeWE", "SizeNWSE", "SizeNESW", "SizeAll", "Hand", "UpArrow"
        };
        const string CursorKey = "Control Panel\\Cursors";

        static Dictionary<string, string> ReadBackupKinds(string file)
        {
            var d = new Dictionary<string, string>();
            if (!File.Exists(file)) return d;
            foreach (string line in File.ReadAllLines(file, Encoding.UTF8))
            {
                string[] p = line.Split(new char[] { '\t' }, 3);
                if (p.Length == 3 && p[0].Length > 0) d[p[0]] = p[1];
            }
            return d;
        }

        static Dictionary<string, string> ReadBackup(string file)
        {
            var d = new Dictionary<string, string>();
            if (!File.Exists(file)) return d;
            foreach (string line in File.ReadAllLines(file, Encoding.UTF8))
            {
                string[] p = line.Split(new char[] { '\t' }, 3);
                if (p.Length == 3) { if (p[0].Length > 0) d[p[0]] = p[2]; }
                else if (p.Length == 2) { if (p[0].Length > 0) d[p[0]] = p[1]; }
            }
            return d;
        }

        static void WriteBackup(string file, Dictionary<string, string> d, Dictionary<string, string> kinds = null)
        {
            string dir = Path.GetDirectoryName(file);
            if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
            var sb = new StringBuilder();
            foreach (var kv in d)
            {
                if (kinds != null && kinds.ContainsKey(kv.Key)) sb.Append(kv.Key).Append('\t').Append(kinds[kv.Key] ?? "REG_SZ").Append('\t').Append(kv.Value ?? "").Append("\n");
                else sb.Append(kv.Key).Append('\t').Append(kv.Value ?? "").Append("\n");
            }
            File.WriteAllText(file, sb.ToString(), new UTF8Encoding(false));
        }

        static string SafeKind(RegistryKey k, string name)
        {
            try { return k.GetValueKind(name).ToString(); } catch { return "REG_SZ"; }
        }

        static void BackupCurrent(string file)
        {
            if (File.Exists(file)) return;
            var d = new Dictionary<string, string>();
            var kinds = new Dictionary<string, string>();
            using (RegistryKey k = Registry.CurrentUser.OpenSubKey(CursorKey, false))
            {
                if (k != null)
                {
                    for (int i = 0; i < Roles.Length; i++)
                    {
                        object v = k.GetValue(Roles[i], null, RegistryValueOptions.DoNotExpandEnvironmentNames);
                        if (v == null) { d[Roles[i]] = ""; kinds[Roles[i]] = "ABSENT"; }
                        else { d[Roles[i]] = v.ToString(); kinds[Roles[i]] = SafeKind(k, Roles[i]); }
                    }
                    object dv = k.GetValue("", null, RegistryValueOptions.DoNotExpandEnvironmentNames);
                    if (dv == null) { d["__default__"] = ""; kinds["__default__"] = "ABSENT"; }
                    else { d["__default__"] = dv.ToString(); kinds["__default__"] = SafeKind(k, ""); }
                }
            }
            WriteBackup(file, d, kinds);
        }

        static void ApplyRegistryCursor(Dictionary<string, string> values, string name, Dictionary<string, string> kinds)
        {
            using (RegistryKey k = Registry.CurrentUser.CreateSubKey(CursorKey))
            {
                foreach (var kv in values)
                {
                    if (kv.Key == "__default__") continue;
                    string val = kv.Value ?? "";
                    if (kinds != null && kinds.ContainsKey(kv.Key))
                    {
                        string kind = kinds[kv.Key];
                        if (kind == "ABSENT") { try { k.DeleteValue(kv.Key, false); } catch { } continue; }
                        k.SetValue(kv.Key, val, kind == "REG_SZ" ? RegistryValueKind.String : RegistryValueKind.ExpandString);
                    }
                    else
                    {
                        if (val == "") { try { k.DeleteValue(kv.Key, false); } catch { } continue; }
                        k.SetValue(kv.Key, val, RegistryValueKind.ExpandString);
                    }
                }
                if (kinds != null && kinds.ContainsKey("__default__"))
                {
                    string dk = kinds["__default__"];
                    if (dk == "ABSENT") { try { k.DeleteValue("", false); } catch { } }
                    else k.SetValue("", name ?? "Lumen", dk == "REG_EXPAND_SZ" ? RegistryValueKind.ExpandString : RegistryValueKind.String);
                }
                else k.SetValue("", name ?? "Lumen", RegistryValueKind.String);
            }
            Win32.SetCursors(0x0057, 0, IntPtr.Zero, 0x0002);
            IntPtr res;
            // short timeout: hung top-level windows must not delay the cursor switch
            Win32.SendMessageTimeout(new IntPtr(0xffff), 0x001A, new IntPtr(0x0057), "Control Panel\\Cursors", 0x0002, 300, out res);
        }

        static string ExistingOrEmpty(string v)
        {
            // A cursor path whose file is gone (deleted pack / cleaned-up scheme) would leave the previous cursor on screen;
            // fall back to the Windows built-in cursor instead.
            if (v == null) return "";
            if (v.Length > 3 && v[1] == ':' && !File.Exists(v)) return "";
            return v;
        }

        static int CursorApply(string[] args)
        {
            // cursors-apply <backupFile> <activeFile> <schemeName> <15 values...>
            string backupFile = Arg(args, 1);
            string activeFile = Arg(args, 2);
            string schemeName = Arg(args, 3);
            bool dry = Environment.GetEnvironmentVariable("LUMEN_HELPER_DRY") == "1";
            if (!dry) BackupCurrent(backupFile);
            var backup = ReadBackup(backupFile);
            var active = ReadBackup(activeFile);
            var effective = new Dictionary<string, string>();
            for (int i = 0; i < Roles.Length; i++)
            {
                string role = Roles[i];
                string baseVal = null;
                if (active.ContainsKey(role)) baseVal = active[role];
                else if (backup.ContainsKey(role)) baseVal = backup[role];
                if (baseVal == null) baseVal = "";
                string a = Arg(args, 4 + i);
                string val;
                if (a == "-")
                {
                    val = baseVal;
                    // never inherit a path to a cursor file that no longer exists (cleaned-up scheme folder)
                    if (val.Length > 3 && val[1] == ':' && !File.Exists(val))
                        val = backup.ContainsKey(role) ? backup[role] : "";
                }
                else if (a == "!default") val = "";
                else val = a;
                effective[role] = ExistingOrEmpty(val);
            }
            if (!dry)
            {
                ApplyRegistryCursor(effective, schemeName, null);
            }
            string adir = Path.GetDirectoryName(activeFile);
            if (!string.IsNullOrEmpty(adir)) Directory.CreateDirectory(adir);
            WriteBackup(activeFile, effective);
            Console.WriteLine("OK " + (dry ? "dry" : "applied"));
            return 0;
        }

        static int CursorRestore(string[] args)
        {
            string backupFile = Arg(args, 1);
            string activeFile = Arg(args, 2);
            bool dry = Environment.GetEnvironmentVariable("LUMEN_HELPER_DRY") == "1";
            var backup = ReadBackup(backupFile);
            if (backup.Count == 0)
            {
                // nothing was ever backed up: the OS already has its original cursors
                Console.WriteLine("OK restored");
                return 0;
            }
            if (!dry)
            {
                var vals = new Dictionary<string, string>();
                foreach (var kv in backup) if (kv.Key != "__default__") vals[kv.Key] = ExistingOrEmpty(kv.Value);
                string def = backup.ContainsKey("__default__") ? backup["__default__"] : "Windows Default";
                var kinds = ReadBackupKinds(backupFile);
                ApplyRegistryCursor(vals, def, kinds.Count > 0 ? kinds : null);
            }
            if (!string.IsNullOrEmpty(activeFile) && File.Exists(activeFile) && !dry) File.Delete(activeFile);
            Console.WriteLine("OK restored");
            return 0;
        }

        // Is the scheme we applied still the one Windows uses? Another program or a theme may have replaced it.
        static int CursorCurrent(string[] args)
        {
            var active = ReadBackup(Arg(args, 1));
            string cur = "";
            using (RegistryKey k = Registry.CurrentUser.OpenSubKey(CursorKey, false))
            {
                object v = k != null ? k.GetValue("Arrow", null, RegistryValueOptions.DoNotExpandEnvironmentNames) : null;
                if (v != null) cur = v.ToString();
            }
            string want = active.ContainsKey("Arrow") ? (active["Arrow"] ?? "") : "";
            if (string.Equals(cur, want, StringComparison.OrdinalIgnoreCase)) Console.WriteLine("OK match");
            else if (cur.IndexOf("\\cursors\\scheme-", StringComparison.OrdinalIgnoreCase) >= 0) Console.WriteLine("OK own");
            else Console.WriteLine("OK foreign");
            return 0;
        }

        static int VolumeCmd(string[] args)
        {
            string d = Arg(args, 1);
            byte vk = d == "up" ? (byte)0xAF : d == "down" ? (byte)0xAE : (byte)0xAD;
            Win32.keybd_event(vk, 0, 0, UIntPtr.Zero);
            Win32.keybd_event(vk, 0, 2, UIntPtr.Zero);
            Console.WriteLine("OK");
            return 0;
        }

        static int CursorValidate(string[] args)
        {
            string file = Arg(args, 1);
            if (!File.Exists(file)) { Console.WriteLine("FAIL missing"); return 1; }
            IntPtr h = Win32.LoadCursorFromFile(file);
            if (h == IntPtr.Zero) { Console.WriteLine("FAIL load " + Marshal.GetLastWin32Error()); return 1; }
            Win32.DestroyCursor(h);
            Console.WriteLine("OK");
            return 0;
        }

        // ---------- desktop wallpaper ----------
        static int WallpaperCmd(string[] args)
        {
            string file = Arg(args, 1);
            if (!File.Exists(file)) { Console.WriteLine("ERR missing " + file); return 1; }
            using (RegistryKey k = Registry.CurrentUser.CreateSubKey("Control Panel\\Desktop"))
            {
                k.SetValue("WallpaperStyle", "10", RegistryValueKind.String);
                k.SetValue("TileWallpaper", "0", RegistryValueKind.String);
            }
            IntPtr res;
            bool ok = Win32.SystemParametersInfoTimeout(0x0014, 0, file, 0x0001 | 0x0002, 0x0002, 5000, out res);
            Console.WriteLine(ok ? "OK" : "ERR spi");
            return ok ? 0 : 1;
        }

        static IntPtr FindWallpaperWorker(out string how)
        {
            how = "none";
            IntPtr worker = IntPtr.Zero;
            // 1) any WorkerW without SHELLDLL_DefView (the classic wallpaper layer)
            Win32.EnumWindows(delegate(IntPtr h, IntPtr l)
            {
                if (!Win32.IsWindowVisible(h)) return true;
                if (Win32.ClassOf(h) != "WorkerW") return true;
                if (Win32.FindWindowEx(h, IntPtr.Zero, "SHELLDLL_DefView", null) == IntPtr.Zero)
                {
                    worker = h; return false;
                }
                return true;
            }, IntPtr.Zero);
            if (worker != IntPtr.Zero) { how = "workerw"; return worker; }
            // 2) child WorkerW of Progman without DefView (24H2 layout)
            IntPtr progman = Win32.FindWindow("Progman", null);
            if (progman != IntPtr.Zero)
            {
                Win32.EnumChildWindows(progman, delegate(IntPtr h, IntPtr l)
                {
                    if (Win32.ClassOf(h) != "WorkerW") return true;
                    if (Win32.FindWindowEx(h, IntPtr.Zero, "SHELLDLL_DefView", null) == IntPtr.Zero)
                    {
                        worker = h; return false;
                    }
                    return true;
                }, IntPtr.Zero);
            }
            if (worker != IntPtr.Zero) { how = "child-workerw"; return worker; }
            // 3) fallback: attach as child of Progman, bottom of z-order (under DefView icons)
            if (progman != IntPtr.Zero) { how = "progman"; return progman; }
            return IntPtr.Zero;
        }

        static int AttachWallpaperCmd(string[] args)
        {
            IntPtr hwnd = ParseHwnd(args, 1);
            int w = int.Parse(Arg(args, 2));
            int h = int.Parse(Arg(args, 3));
            IntPtr progman = Win32.FindWindow("Progman", null);
            if (progman == IntPtr.Zero) { Console.WriteLine("FAIL no-progman"); return 1; }
            IntPtr res;
            Win32.SendMessageTimeout(progman, 0x052C, IntPtr.Zero, IntPtr.Zero, 0x0002, 1200, out res);
            Thread.Sleep(90);
            Win32.SendMessageTimeout(progman, 0x052C, new IntPtr(0x0D), new IntPtr(0x1), 0x0002, 1200, out res);
            Thread.Sleep(160);
            string how;
            IntPtr worker = FindWallpaperWorker(out how);
            if (worker == IntPtr.Zero)
            {
                Thread.Sleep(250);
                worker = FindWallpaperWorker(out how);
            }
            if (worker == IntPtr.Zero) { Console.WriteLine("FAIL no-worker"); return 1; }
            int style = Win32.GetWindowLong(hwnd, -16);
            style = (style | 0x40000000) & 0x7FFFFFFF; // WS_CHILD, drop WS_POPUP
            Win32.SetWindowLong(hwnd, -16, style);
            Win32.SetParent(hwnd, worker);
            Win32.SetWindowPos(hwnd, new IntPtr(1), 0, 0, w, h, 0x0004 | 0x0010 | 0x0020); // HWND_BOTTOM, NOACTIVATE, FRAMECHANGED
            Console.WriteLine("OK 0x" + worker.ToInt64().ToString("X") + " " + how);
            return 0;
        }

        static int AttachCheckCmd(string[] args)
        {
            IntPtr hwnd = ParseHwnd(args, 1);
            if (hwnd == IntPtr.Zero || !Win32.IsWindow(hwnd)) { Console.WriteLine("DETACHED gone"); return 1; }
            IntPtr parent = Win32.GetParent(hwnd);
            if (parent == IntPtr.Zero || !Win32.IsWindow(parent) || !Win32.IsWindowVisible(parent)) { Console.WriteLine("DETACHED parent"); return 1; }
            string cls = Win32.ClassOf(parent);
            if (cls != "WorkerW" && cls != "Progman") { Console.WriteLine("DETACHED class " + cls); return 1; }
            Win32.RECT wr;
            if (!Win32.GetWindowRect(hwnd, out wr) || wr.Right - wr.Left <= 0 || wr.Bottom - wr.Top <= 0) { Console.WriteLine("DETACHED rect"); return 1; }
            Console.WriteLine("ATTACHED " + cls);
            return 0;
        }

        // True when the foreground window (another app) covers the desktop work area, e.g. a maximized or fullscreen window.
        static int FgCoverCmd(string[] args)
        {
            uint ownPid = 0;
            if (args.Length > 1) uint.TryParse(args[1], out ownPid);
            IntPtr fg = Win32.GetForegroundWindow();
            if (fg == IntPtr.Zero) { Console.WriteLine("COVER 0 none"); return 0; }
            uint pid; Win32.GetWindowThreadProcessId(fg, out pid);
            if (ownPid != 0 && pid == ownPid) { Console.WriteLine("COVER 0 own"); return 0; }
            if (Win32.IsIconic(fg) || !Win32.IsWindowVisible(fg)) { Console.WriteLine("COVER 0 hidden"); return 0; }
            string cls = Win32.ClassOf(fg);
            if (cls == "Progman" || cls == "WorkerW" || cls == "Shell_TrayWnd" || cls == "Shell_SecondaryTrayWnd" || cls == "ForegroundStaging") { Console.WriteLine("COVER 0 shell"); return 0; }
            Win32.RECT wr;
            if (!Win32.GetWindowRect(fg, out wr)) { Console.WriteLine("COVER 0 rect"); return 0; }
            Win32.RECT work;
            Win32.SystemParametersInfo(0x0030, 0, out work, 0);
            System.Drawing.Rectangle mon = Screen.PrimaryScreen.Bounds;
            int l = Math.Max(work.Left, mon.Left), t = Math.Max(work.Top, mon.Top);
            int r = Math.Min(work.Right, mon.Right), b = Math.Min(work.Bottom, mon.Bottom);
            if (r <= l || b <= t) { Console.WriteLine("COVER 0 nobounds"); return 0; }
            long workArea = (long)(r - l) * (b - t);
            long monArea = (long)mon.Width * mon.Height;
            long winArea = (long)Math.Max(0, wr.Right - wr.Left) * Math.Max(0, wr.Bottom - wr.Top);
            bool covers = workArea * 100 >= monArea * 78
                && winArea * 100 >= workArea * 92
                && wr.Left <= l + 2 && wr.Top <= t + 2 && wr.Right >= r - 2 && wr.Bottom >= b - 2;
            // a game or a video in full screen fills the whole monitor and has no window frame; a maximized window keeps its frame
            int style = Win32.GetWindowLong(fg, -16);
            bool fills = wr.Left <= mon.Left && wr.Top <= mon.Top && wr.Right >= mon.Right && wr.Bottom >= mon.Bottom;
            bool framed = Win32.IsZoomed(fg) && (style & 0x00C40000) != 0;
            Console.WriteLine("COVER " + (covers ? "1" : "0") + " " + cls + (fills && !framed ? " FULL" : ""));
            return 0;
        }

        // ---------- keyboard layout ----------
        static string LangCode(IntPtr hkl)
        {
            int primary = (int)(hkl.ToInt64() & 0x3FF);
            switch (primary)
            {
                case 0x01: return "AR"; case 0x02: return "BG"; case 0x03: return "CA"; case 0x04: return "ZH";
                case 0x05: return "CS"; case 0x06: return "DA"; case 0x07: return "DE"; case 0x08: return "EL";
                case 0x09: return "EN"; case 0x0a: return "ES"; case 0x0b: return "FI"; case 0x0c: return "FR";
                case 0x0d: return "HE"; case 0x0e: return "HU"; case 0x0f: return "IS"; case 0x10: return "IT";
                case 0x11: return "JA"; case 0x12: return "KO"; case 0x13: return "NL"; case 0x14: return "NO";
                case 0x15: return "PL"; case 0x16: return "PT"; case 0x18: return "RO"; case 0x19: return "RU";
                case 0x1a: return "HR"; case 0x1b: return "SK"; case 0x1c: return "SQ"; case 0x1d: return "SV";
                case 0x1e: return "TH"; case 0x1f: return "TR"; case 0x20: return "UR"; case 0x21: return "ID";
                case 0x22: return "UK"; case 0x23: return "BE"; case 0x24: return "SL"; case 0x25: return "ET";
                case 0x26: return "LV"; case 0x27: return "LT"; case 0x29: return "FA"; case 0x2a: return "VI";
                case 0x2b: return "HY"; case 0x2c: return "AZ"; case 0x2d: return "EU"; case 0x2f: return "MK";
                case 0x36: return "AF"; case 0x37: return "KA"; case 0x39: return "HI"; case 0x3e: return "MS";
                case 0x3f: return "KK"; case 0x40: return "KY"; case 0x41: return "SW"; case 0x43: return "UZ";
                case 0x44: return "TT"; case 0x45: return "BN"; case 0x46: return "PA"; case 0x47: return "GU";
                case 0x49: return "TA"; case 0x4a: return "TE"; case 0x4b: return "KN"; case 0x4e: return "MR";
                case 0x50: return "MN"; case 0x52: return "CY"; case 0x54: return "LO"; case 0x56: return "GL";
                default: return "EN";
            }
        }

        static uint ForegroundThread()
        {
            IntPtr fg = Win32.GetForegroundWindow();
            uint pid;
            uint tid = fg != IntPtr.Zero ? Win32.GetWindowThreadProcessId(fg, out pid) : 0;
            return tid != 0 ? tid : Win32.GetCurrentThreadId();
        }

        static int KbLayoutCmd()
        {
            Console.WriteLine(LangCode(Win32.GetKeyboardLayout(ForegroundThread())));
            return 0;
        }

        static int KbSwitchCmd()
        {
            uint tid = ForegroundThread();
            IntPtr cur = Win32.GetKeyboardLayout(tid);
            int n = Win32.GetKeyboardLayoutList(0, null);
            if (n <= 1) { Console.WriteLine(LangCode(cur)); return 0; }
            IntPtr[] list = new IntPtr[n];
            n = Win32.GetKeyboardLayoutList(n, list);
            int idx = -1;
            for (int i = 0; i < n; i++) { if (list[i] == cur) { idx = i; break; } }
            IntPtr next = list[(idx + 1) % n];
            IntPtr fg = Win32.GetForegroundWindow();
            if (fg != IntPtr.Zero) Win32.PostMessage(fg, 0x0050, IntPtr.Zero, next);
            Thread.Sleep(140);
            Console.WriteLine(LangCode(Win32.GetKeyboardLayout(tid)));
            return 0;
        }

        // ---------- windows enumeration ----------
        static readonly string[] SkipClasses = new string[] {
            "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "Windows.UI.Core.CoreWindow",
            "MultitaskingViewFrame", "ForegroundStaging", "TaskListThumbnailWnd", "tooltips_class32",
            "ApplicationManager_DesktopShellWindow", "SysShadow", "Shell_InputSwitchTopLevelWindow"
        };
        static readonly string[] SkipProcs = new string[] {
            "startmenuexperiencehost", "searchhost", "shellexperiencehost", "textinputhost", "lockapp",
            "applicationframehost", "lumen", "nativhelper", "nativehelper", "sihost", "dwm", "csrss", "winlogon"
        };

        static bool IsSkipped(string cls, string proc)
        {
            for (int i = 0; i < SkipClasses.Length; i++) if (SkipClasses[i] == cls) return true;
            for (int i = 0; i < SkipProcs.Length; i++) if (SkipProcs[i] == proc) return true;
            return false;
        }

        static int ListWindowsCmd(string[] args)
        {
            var exclude = new HashSet<uint>();
            if (args.Length > 1)
            {
                foreach (string s in args[1].Split(','))
                {
                    uint v; if (uint.TryParse(s.Trim(), out v)) exclude.Add(v);
                }
            }
            IntPtr fg = Win32.GetForegroundWindow();
            IntPtr fgRoot = fg != IntPtr.Zero ? Win32.GetAncestor(fg, 2) : IntPtr.Zero;
            IntPtr fgOwner = fg != IntPtr.Zero ? Win32.GetAncestor(fg, 3) : IntPtr.Zero;
            var lines = new List<string>();
            Win32.EnumWindows(delegate(IntPtr h, IntPtr l)
            {
                if (!Win32.IsWindowVisible(h)) return true;
                string cls = Win32.ClassOf(h);
                int len = Win32.GetWindowTextLength(h);
                if (len <= 0) return true;
                var sb = new StringBuilder(len + 2);
                Win32.GetWindowText(h, sb, sb.Capacity);
                string title = sb.ToString().Replace("\r", " ").Replace("\n", " ").Trim();
                if (title.Length == 0) return true;
                int ex = Win32.GetWindowLong(h, -20);
                IntPtr root = Win32.GetAncestor(h, 3);
                if ((ex & 0x00000080) != 0) return true; // WS_EX_TOOLWINDOW
                if (root != IntPtr.Zero && root != h && (ex & 0x00040000) == 0) return true; // owned window
                int cloaked = 0;
                try { Win32.DwmGetWindowAttribute(h, 14, out cloaked, 4); } catch { }
                if (cloaked != 0) return true;
                uint pid; Win32.GetWindowThreadProcessId(h, out pid);
                if (pid == (uint)Process.GetCurrentProcess().Id || exclude.Contains(pid)) return true;
                string exe = Switcher.ExeOf(pid); // cached: this runs every second for every window
                string procName = exe.Length > 0 ? Path.GetFileNameWithoutExtension(exe).ToLowerInvariant() : "";
                if (IsSkipped(cls, procName)) return true;
                bool active = (h == fg) || (h == fgRoot) || (root != IntPtr.Zero && root == fgOwner);
                bool min = Win32.IsIconic(h);
                lines.Add(h.ToInt64().ToString() + "|" + pid.ToString() + "|" + exe + "|" + (min ? "1" : "0") + "|" + (active ? "1" : "0") + "|" + title);
                return true;
            }, IntPtr.Zero);
            foreach (string s in lines) Console.WriteLine(s);
            Console.WriteLine("END");
            return 0;
        }

        static int ActivateCmd(string[] args)
        {
            IntPtr h = ParseHwnd(args, 1);
            if (h == IntPtr.Zero || !Win32.IsWindow(h)) { Console.WriteLine("ERR invalid-window"); return 1; }
            if (Win32.IsIconic(h)) Win32.ShowWindow(h, 9);
            else Win32.ShowWindow(h, 5);
            IntPtr fg = Win32.GetForegroundWindow();
            uint fgPid; uint fgThread = Win32.GetWindowThreadProcessId(fg, out fgPid);
            uint curThread = Win32.GetCurrentThreadId();
            if (fgThread != 0 && fgThread != curThread) Win32.AttachThreadInput(curThread, fgThread, true);
            Win32.BringWindowToTop(h);
            Win32.SetForegroundWindow(h);
            if (fgThread != 0 && fgThread != curThread) Win32.AttachThreadInput(curThread, fgThread, false);
            Console.WriteLine("OK");
            return 0;
        }

        static int ShowDesktopCmd()
        {
            Type t = Type.GetTypeFromProgID("Shell.Application");
            if (t == null) { Console.WriteLine("ERR no-shell"); return 1; }
            object shell = Activator.CreateInstance(t);
            t.InvokeMember("ToggleDesktop", System.Reflection.BindingFlags.InvokeMethod, null, shell, null);
            Console.WriteLine("OK");
            return 0;
        }

        static int RegionCmd(string[] args)
        {
            IntPtr hwnd = ParseHwnd(args, 1);
            int w = int.Parse(Arg(args, 2)), h = int.Parse(Arg(args, 3)), r = int.Parse(Arg(args, 4));
            IntPtr rgn = Win32.CreateRoundRectRgn(0, 0, w + 1, h + 1, r * 2, r * 2);
            Win32.SetWindowRgn(hwnd, rgn, true);
            Console.WriteLine("OK");
            return 0;
        }

        // ---------- dock helper (taskbar replacement + appbar) ----------
        static int DockHelper(string[] args)
        {
            // dock-helper <thickness in real pixels> <edge>. The screen size is read here, so it can never disagree with Windows.
            var host = new AppBarHost();
            host.Thickness = int.Parse(Arg(args, 1));
            host.Edge = Arg(args, 2) == "top" ? 1u : 3u;
            host.ParentPid = (uint)Process.GetCurrentProcess().Id;
            int parentIdx = Array.IndexOf(args, "--parent");
            if (parentIdx > 0 && parentIdx + 1 < args.Length) { uint pp; if (uint.TryParse(args[parentIdx + 1], out pp)) host.ParentPid = pp; }
            host.CreateHandle(new CreateParams { Caption = "LumenAppBarHost", X = 0, Y = 0, Width = 1, Height = 1, Style = 0 });
            NativeBar.Take();
            host.Register();
            bool hidden = Win32.HideTaskbars() > 0;
            Console.WriteLine("READY");
            Console.WriteLine("TASKBAR " + (hidden ? "hidden" : "absent"));
            Console.WriteLine("APPBAR " + (host.Registered ? "ok" : "fail"));
            Console.Out.Flush();
            Win32.SetTimer(host.Handle, new IntPtr(1), 1200, IntPtr.Zero);
            Thread stdinThread = new Thread(delegate()
            {
                try
                {
                    string line;
                    while ((line = Console.In.ReadLine()) != null)
                    {
                        line = line.Trim();
                        if (line.Length == 0) continue;
                        if (line == "quit") { Win32.PostMessage(host.Handle, 0x0010, IntPtr.Zero, IntPtr.Zero); break; }
                        if (line.StartsWith("thickness "))
                        {
                            int t; if (int.TryParse(line.Substring(10).Trim(), out t)) { host.Thickness = t; Win32.PostMessage(host.Handle, 0x8002, IntPtr.Zero, IntPtr.Zero); }
                        }
                        else if (line.StartsWith("edge "))
                        {
                            host.Edge = line.EndsWith("top") ? 1u : 3u; Win32.PostMessage(host.Handle, 0x8002, IntPtr.Zero, IntPtr.Zero);
                        }
                    }
                }
                catch { }
                Win32.PostMessage(host.Handle, 0x0010, IntPtr.Zero, IntPtr.Zero);
            });
            stdinThread.IsBackground = true;
            stdinThread.Start();
            Thread watch = new Thread(delegate()
            {
                while (true)
                {
                    Thread.Sleep(700);
                    try
                    {
                        if (host.ParentPid != 0 && Process.GetProcessById((int)host.ParentPid) == null) break;
                    }
                    catch { break; }
                }
                Win32.PostMessage(host.Handle, 0x0010, IntPtr.Zero, IntPtr.Zero);
            });
            watch.IsBackground = true;
            watch.Start();
            Win32.MSG msg;
            while (Win32.GetMessage(out msg, IntPtr.Zero, 0, 0) > 0)
            {
                Win32.TranslateMessage(ref msg);
                Win32.DispatchMessage(ref msg);
            }
            return 0;
        }

        class AppBarHost : NativeWindow
        {
            readonly uint explorerStarted = Win32.RegisterWindowMessage("TaskbarCreated");
            public int Thickness;
            public uint Edge;
            public uint ParentPid;
            public bool Registered;
            bool cleaned;
            const uint CallbackMsg = 0x8001;
            const uint RefreshMsg = 0x8002;

            int retries;
            // The strip can be refused while another bar (for example a Lumen that is just closing) still holds its own one,
            // so the result is checked and the request repeated a few times
            void Verify()
            {
                Win32.RECT work; Win32.SystemParametersInfo(0x0030, 0, out work, 0);
                int height = Win32.GetSystemMetrics(1);
                bool ok = Thickness <= 0 || (Edge == 1 ? work.Top >= Thickness : work.Bottom <= height - Thickness);
                if (ok) { retries = 0; return; }
                if (++retries > 8) return;
                if (retries % 2 == 0) { Thickness++; Apply(); Thickness--; } // the same rectangle again would be ignored
                Apply();
                Console.WriteLine("RETRY " + retries); Console.Out.Flush();
            }

            public void Register()
            {
                var abd = new Win32.APPBARDATA();
                abd.cbSize = Marshal.SizeOf(typeof(Win32.APPBARDATA));
                abd.hWnd = Handle;
                abd.uCallbackMessage = CallbackMsg;
                Registered = Win32.SHAppBarMessage(0, ref abd) != UIntPtr.Zero;
                Apply();
            }

            public void Apply()
            {
                var Monitor = new Win32.RECT { Left = 0, Top = 0, Right = Win32.GetSystemMetrics(0), Bottom = Win32.GetSystemMetrics(1) };
                Win32.RECT rc;
                if (Edge == 1)
                {
                    rc = new Win32.RECT { Left = Monitor.Left, Top = Monitor.Top, Right = Monitor.Right, Bottom = Monitor.Top + Thickness };
                }
                else
                {
                    rc = new Win32.RECT { Left = Monitor.Left, Top = Monitor.Bottom - Thickness, Right = Monitor.Right, Bottom = Monitor.Bottom };
                }
                var abd = new Win32.APPBARDATA();
                abd.cbSize = Marshal.SizeOf(typeof(Win32.APPBARDATA));
                abd.hWnd = Handle;
                abd.uCallbackMessage = CallbackMsg;
                abd.uEdge = Edge;
                abd.rc = rc;
                Win32.SHAppBarMessage(2, ref abd); // ABM_QUERYPOS
                if (Edge == 1) { abd.rc.Top = Monitor.Top; abd.rc.Bottom = Monitor.Top + Thickness; }
                else { abd.rc.Bottom = Monitor.Bottom; abd.rc.Top = Monitor.Bottom - Thickness; }
                abd.rc.Left = Monitor.Left; abd.rc.Right = Monitor.Right;
                Win32.SHAppBarMessage(3, ref abd); // ABM_SETPOS
                Win32.SetTimer(Handle, new IntPtr(2), 220, IntPtr.Zero);
            }

            public void Cleanup()
            {
                if (cleaned) return;
                cleaned = true;
                try
                {
                    Win32.KillTimer(Handle, new IntPtr(1));
                    var abd = new Win32.APPBARDATA();
                    abd.cbSize = Marshal.SizeOf(typeof(Win32.APPBARDATA));
                    abd.hWnd = Handle;
                    Win32.SHAppBarMessage(1, ref abd); // ABM_REMOVE
                }
                catch { }
                NativeBar.GiveBack();
                int n = Win32.ShowTaskbars();
                Console.WriteLine("BYE " + n);
                Console.Out.Flush();
            }

            protected override void WndProc(ref Message m)
            {
                if (m.Msg == (int)CallbackMsg)
                {
                    long code = m.LParam.ToInt64();
                    if (code == 1 || code == 3) Apply(); // ABN_POSCHANGED / ABN_WINDOWARRANGE
                }
                else if (m.Msg == (int)RefreshMsg || m.Msg == 0x007E) // settings or screen size changed
                {
                    retries = 0; Apply();
                }
                else if (explorerStarted != 0 && m.Msg == (int)explorerStarted)
                {
                    // Explorer was restarted and forgot everything about us
                    NativeBar.Take(); Register(); Win32.HideTaskbars();
                }
                else if (m.Msg == 0x0113) // WM_TIMER
                {
                    if (m.WParam.ToInt64() == 2) Win32.KillTimer(Handle, new IntPtr(2)); else Win32.HideTaskbars();
                    Verify();
                }
                else if (m.Msg == 0x0010) // WM_CLOSE
                {
                    Cleanup();
                    Win32.PostQuitMessage(0);
                    return;
                }
                base.WndProc(ref m);
            }
        }

        // The hidden Windows taskbar still keeps its strip of the screen unless it is in auto-hide mode, so windows would lose
        // space twice. The user's own mode is remembered in the registry and returned even after a crash.
        static class NativeBar
        {
            const string Key = "Software\\Lumen", Name = "TaskbarState";
            static int State()
            {
                var abd = new Win32.APPBARDATA(); abd.cbSize = Marshal.SizeOf(typeof(Win32.APPBARDATA));
                return (int)Win32.SHAppBarMessage(4, ref abd).ToUInt64();
            }
            static void Set(int state)
            {
                var abd = new Win32.APPBARDATA(); abd.cbSize = Marshal.SizeOf(typeof(Win32.APPBARDATA));
                abd.hWnd = Win32.FindWindow("Shell_TrayWnd", null); abd.lParam = new IntPtr(state);
                Win32.SHAppBarMessage(10, ref abd);
            }
            public static void Take()
            {
                try
                {
                    int now = State();
                    using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Key)) if (k.GetValue(Name) == null) k.SetValue(Name, now, RegistryValueKind.DWord);
                    if ((now & 1) == 0) Set(now | 1);
                }
                catch { }
            }
            public static void GiveBack()
            {
                try
                {
                    using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Key))
                    {
                        object was = k.GetValue(Name);
                        if (was == null) return;
                        if (State() != (int)was) Set((int)was);
                        k.DeleteValue(Name, false);
                    }
                }
                catch { }
            }
        }

        static class Win32
        {
            [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);
            public static void UsePhysicalPixels() { try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { } }
            [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
            [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
            [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern uint RegisterWindowMessage(string s);
            [StructLayout(LayoutKind.Sequential)]
            public struct RECT { public int Left, Top, Right, Bottom; }
            [StructLayout(LayoutKind.Sequential)]
            public struct APPBARDATA
            {
                public int cbSize; public IntPtr hWnd; public uint uCallbackMessage; public uint uEdge;
                public RECT rc; public IntPtr lParam;
            }
            [StructLayout(LayoutKind.Sequential)]
            public struct MSG
            {
                public IntPtr hwnd; public uint message; public IntPtr wParam; public IntPtr lParam;
                public uint time; public int ptX; public int ptY;
            }
            public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

            [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc cb, IntPtr lParam);
            [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr parent, EnumWindowsProc cb, IntPtr lParam);
            [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindow(string cls, string title);
            [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string cls, string title);
            [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
            [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
            [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowTextLength(IntPtr h);
            [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
            [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
            [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
            [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
            [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
            [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, IntPtr l, uint flags, uint timeout, out IntPtr result);
            [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SendMessageTimeoutW")] public static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, string l, uint flags, uint timeout, out IntPtr result);
            [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
            [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint flags);
            [DllImport("user32.dll")] public static extern IntPtr GetParent(IntPtr h);
            [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
            [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
            [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
            [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
            [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
            [DllImport("user32.dll")] public static extern IntPtr GetKeyboardLayout(uint tid);
            [DllImport("user32.dll")] public static extern int GetKeyboardLayoutList(int nBuff, [Out] IntPtr[] list);
            [DllImport("user32.dll")] public static extern uint GetCurrentThreadId();
            [DllImport("user32.dll", EntryPoint = "GetWindowLong")] public static extern int GetWindowLong(IntPtr h, int idx);
            [DllImport("user32.dll", EntryPoint = "SetWindowLong")] public static extern int SetWindowLong(IntPtr h, int idx, int val);
            [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
            [DllImport("user32.dll")] public static extern IntPtr SetParent(IntPtr child, IntPtr parent);
            [DllImport("user32.dll", EntryPoint = "GetWindowLongPtr")] public static extern IntPtr GetWindowLongPtr(IntPtr h, int idx);
            [DllImport("user32.dll")] public static extern IntPtr SetTimer(IntPtr h, IntPtr id, uint elapse, IntPtr proc);
            [DllImport("user32.dll")] public static extern bool KillTimer(IntPtr h, IntPtr id);
            [DllImport("user32.dll")] public static extern int GetMessage(out MSG msg, IntPtr h, uint min, uint max);
            [DllImport("user32.dll")] public static extern bool TranslateMessage(ref MSG msg);
            [DllImport("user32.dll")] public static extern IntPtr DispatchMessage(ref MSG msg);
            [DllImport("user32.dll")] public static extern void PostQuitMessage(int code);
            [DllImport("user32.dll")] public static extern IntPtr LoadCursorFromFile(string file);
            [DllImport("user32.dll")] public static extern bool DestroyCursor(IntPtr h);
            [DllImport("user32.dll")] public static extern IntPtr CreateRoundRectRgn(int l, int t, int r, int b, int w, int h);
            [DllImport("user32.dll")] public static extern int SetWindowRgn(IntPtr h, IntPtr rgn, bool redraw);
            [DllImport("user32.dll")] public static extern bool LockWorkStation();
            [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
            [DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint action, uint param, out RECT r, uint flags);
            [DllImport("user32.dll", CharSet = CharSet.Unicode, EntryPoint = "SystemParametersInfoW")] public static extern bool SystemParametersInfoTimeout(uint action, uint param, string v, uint flags, uint timeout, uint winIni, out IntPtr result);
            [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern bool SystemParametersInfo(uint action, uint param, string v, uint winIni);
            [DllImport("user32.dll", EntryPoint = "SystemParametersInfoW")] public static extern bool SetCursors(uint action, uint param, IntPtr v, uint winIni);
            [DllImport("shell32.dll", EntryPoint = "SHAppBarMessage")] public static extern UIntPtr SHAppBarMessage(uint msg, ref APPBARDATA abd);
            [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int val, int size);

            public static string ClassOf(IntPtr h)
            {
                var sb = new StringBuilder(128);
                GetClassName(h, sb, sb.Capacity);
                return sb.ToString();
            }

            public static List<IntPtr> FindTaskbars()
            {
                var list = new List<IntPtr>();
                IntPtr main = FindWindow("Shell_TrayWnd", null);
                if (main != IntPtr.Zero) list.Add(main);
                EnumWindows(delegate(IntPtr h, IntPtr l)
                {
                    if (ClassOf(h) == "Shell_SecondaryTrayWnd") list.Add(h);
                    return true;
                }, IntPtr.Zero);
                return list;
            }

            public static int HideTaskbars()
            {
                int n = 0;
                foreach (IntPtr h in FindTaskbars()) { if (IsWindowVisible(h)) { ShowWindow(h, 0); n++; } else n++; }
                return n;
            }

            public static int ShowTaskbars()
            {
                int n = 0;
                foreach (IntPtr h in FindTaskbars()) { ShowWindow(h, 5); n++; }
                return n;
            }
        }
    }
}
