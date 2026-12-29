// Alt+Tab replacement: a low-level keyboard hook that only looks at Alt+Tab, plus window previews.
// Lumen draws the picture; this process reports what happens and brings the chosen window forward.
// Compiled together with NativeHelper.cs (C# 5).
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace LumenNative
{
    static class Switcher
    {
        const int VK_TAB = 0x09, VK_SHIFT = 0x10, VK_CONTROL = 0x11, VK_MENU = 0x12, VK_ESCAPE = 0x1B;
        const byte VK_DUMMY = 0xE8; // unassigned key: stops the Alt release from opening an app's menu bar
        static readonly object OutLock = new object();
        static readonly BlockingCollection<string> Events = new BlockingCollection<string>();
        static readonly Dictionary<uint, string> ExeCache = new Dictionary<uint, string>();
        static TextWriter outw;
        static HookProc hookRef;
        static IntPtr hook;
        static volatile bool active;
        static volatile int waitingSince; // tick of the last OPEN that Lumen has not answered yet, 0 = none
        static volatile int session;
        static HashSet<long> own = new HashSet<long>();
        static uint parentPid;

        public static int Run(string[] args)
        {
            try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { }
            outw = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false), 1 << 16);
            for (int i = 1; i + 1 < args.Length; i++) if (args[i] == "--parent") uint.TryParse(args[i + 1], out parentPid);
            bool noHook = Array.IndexOf(args, "--no-hook") > 0;
            uint mainThread = GetCurrentThreadId();

            var worker = new Thread(EventLoop); worker.IsBackground = true; worker.Start();
            var stdin = new Thread(delegate()
            {
                try
                {
                    var input = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
                    string line;
                    while ((line = input.ReadLine()) != null) { if (line == "quit") break; try { Command(line); } catch { } }
                }
                catch { }
                PostThreadMessage(mainThread, 0x0012, IntPtr.Zero, IntPtr.Zero); // stdin closed: Lumen is gone, give Alt+Tab back
            });
            stdin.IsBackground = true; stdin.Start();
            // Alt can be released where the hook does not see it (UAC, an elevated window)
            var guard = new Thread(delegate() { while (true) { Thread.Sleep(60); if (active && !noHook && !Down(VK_MENU)) Finish("COMMIT"); } });
            guard.IsBackground = true; guard.Start();

            if (!noHook)
            {
                try { Thread.CurrentThread.Priority = ThreadPriority.Highest; } catch { }
                hookRef = OnKey;
                hook = SetWindowsHookEx(13, hookRef, GetModuleHandle(null), 0);
                Say(hook != IntPtr.Zero ? "READY" : "ERR hook " + Marshal.GetLastWin32Error());
                if (hook == IntPtr.Zero) return 1;
            }
            else Say("READY");
            MSG m;
            while (GetMessage(out m, IntPtr.Zero, 0, 0) > 0) { TranslateMessage(ref m); DispatchMessage(ref m); }
            if (hook != IntPtr.Zero) UnhookWindowsHookEx(hook);
            return 0;
        }

        static bool Down(int vk) { return (GetAsyncKeyState(vk) & 0x8000) != 0; }
        static void Say(string s) { lock (OutLock) { outw.WriteLine(s); outw.Flush(); } }
        static void Finish(string how) { lock (Events) { if (!active) return; active = false; } Events.Add(how); }

        // Runs for every key press in the system, so it must return at once: no window work here, only a queue.
        static IntPtr OnKey(int code, IntPtr wParam, IntPtr lParam)
        {
            if (code == 0)
            {
                int vk = Marshal.ReadInt32(lParam), flags = Marshal.ReadInt32(lParam, 8);
                bool up = (flags & 0x80) != 0, alt = (flags & 0x20) != 0;
                if (vk == VK_TAB && alt && !up && !Down(VK_CONTROL))
                {
                    int dir = Down(VK_SHIFT) ? -1 : 1;
                    if (active) { Events.Add("STEP " + dir); return new IntPtr(1); }
                    int since = waitingSince;
                    bool lumenHangs = since != 0 && Environment.TickCount - since > 1500;
                    if (!lumenHangs && !ExclusiveFullscreen())
                    {
                        active = true;
                        if (since == 0) waitingSince = Environment.TickCount | 1;
                        keybd_event(VK_DUMMY, 0, 0, UIntPtr.Zero); keybd_event(VK_DUMMY, 0, 2, UIntPtr.Zero);
                        Events.Add("OPEN " + dir);
                        return new IntPtr(1);
                    }
                }
                else if (active)
                {
                    if (up && (vk == VK_MENU || vk == 0xA4 || vk == 0xA5)) Finish("COMMIT"); // the release itself goes on to Windows
                    else if (vk == VK_TAB) return new IntPtr(1);
                    else if (vk == VK_ESCAPE) { if (!up) Finish("CANCEL"); return new IntPtr(1); }
                    else if (vk >= 0x25 && vk <= 0x28) { if (!up) Events.Add("STEP " + (vk <= 0x26 ? -1 : 1)); return new IntPtr(1); }
                    else if (vk == 0x0D) { if (!up) Finish("COMMIT"); return new IntPtr(1); }
                }
            }
            return CallNextHookEx(hook, code, wParam, lParam);
        }

        static bool ExclusiveFullscreen()
        {
            int st; return SHQueryUserNotificationState(out st) == 0 && st == 3; // a D3D exclusive game: nothing can be drawn above it
        }

        static void Command(string line)
        {
            string[] p = line.Split(' ');
            switch (p[0])
            {
                case "ack": waitingSince = 0; break;
                case "end": active = false; session++; break;
                case "own": { var s = new HashSet<long>(); for (int i = 1; i < p.Length; i++) { long v; if (long.TryParse(p[i], out v)) s.Add(v); } own = s; break; }
                case "go": session++; Activate(new IntPtr(long.Parse(p[1]))); break;
                case "caps": StartCaptures(p); break;
                case "sim": active = false; Events.Add(line.Substring(4)); break; // tests: same path without the keyboard
            }
        }

        static void EventLoop()
        {
            foreach (string e in Events.GetConsumingEnumerable())
            {
                try { if (e.StartsWith("OPEN")) Open(e); else Say(e); }
                catch (Exception ex) { active = false; Say("ERR " + ex.Message.Replace('\n', ' ')); }
            }
        }

        // ---------- window list ----------
        static void Open(string e)
        {
            POINT pt; GetCursorPos(out pt);
            var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
            GetMonitorInfo(MonitorFromPoint(pt, 2), ref mi);
            RECT mon = mi.rcMonitor;
            IntPtr fg = GetAncestor(GetForegroundWindow(), 3);
            var sb = new StringBuilder();
            sb.Append(e).Append('|').Append(Rect(mon)).Append("\r\n");
            EnumWindows(delegate(IntPtr h, IntPtr l) { string s = Describe(h, fg); if (s != null) sb.Append(s).Append("\r\n"); return true; }, IntPtr.Zero);
            sb.Append("LIST");
            Say(sb.ToString());
            int mine = ++session;
            ThreadPool.QueueUserWorkItem(delegate { try { string b = Backdrop(mon); if (mine == session) Say("SHOT " + b); } catch { } });
        }

        static string Rect(RECT r) { return r.Left + "," + r.Top + "," + (r.Right - r.Left) + "," + (r.Bottom - r.Top); }

        static string Describe(IntPtr h, IntPtr fg)
        {
            if (!IsWindowVisible(h)) return null;
            int len = GetWindowTextLength(h);
            if (len <= 0) return null;
            int ex = GetWindowLong(h, -20);
            bool appWindow = (ex & 0x00040000) != 0;
            if ((ex & 0x00000080) != 0 || ((ex & 0x08000000) != 0 && !appWindow)) return null; // tool / never-active windows
            if (GetWindow(h, 4) != IntPtr.Zero && !appWindow) return null; // owned dialog: its owner is listed
            int cloaked = 0; DwmGetWindowAttribute(h, 14, out cloaked, 4);
            if (cloaked != 0) return null; // other virtual desktop, suspended store app
            var cls = new StringBuilder(128); GetClassName(h, cls, 128);
            string c = cls.ToString();
            if (c == "Progman" || c == "WorkerW" || c == "Shell_TrayWnd" || c == "Shell_SecondaryTrayWnd" || c == "Windows.UI.Core.CoreWindow") return null;
            uint pid; GetWindowThreadProcessId(h, out pid);
            if (pid == parentPid && !own.Contains(h.ToInt64())) return null;
            if (c == "ApplicationFrameWindow")
            {
                // a store app lives in a child window that belongs to another process
                uint frame = pid, inner = 0;
                EnumChildWindows(h, delegate(IntPtr k, IntPtr l) { uint q; GetWindowThreadProcessId(k, out q); if (q != frame) { inner = q; return false; } return true; }, IntPtr.Zero);
                if (inner != 0) pid = inner;
            }
            var t = new StringBuilder(len + 2); GetWindowText(h, t, t.Capacity);
            string title = t.ToString().Replace('\r', ' ').Replace('\n', ' ').Trim();
            if (title.Length == 0) return null;
            bool min = IsIconic(h);
            return "W|" + h.ToInt64() + "|" + ExeOf(pid) + "|" + (min ? "1" : "0") + "|" + (h == fg ? "1" : "0") + "|" + Rect(Frame(h, min)) + "|" + title;
        }

        static RECT Frame(IntPtr h, bool min)
        {
            RECT r;
            if (min)
            {
                var wp = new WINDOWPLACEMENT(); wp.length = Marshal.SizeOf(typeof(WINDOWPLACEMENT));
                GetWindowPlacement(h, ref wp);
                if ((wp.flags & 2) != 0) { var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO)); GetMonitorInfo(MonitorFromWindow(h, 2), ref mi); return mi.rcWork; } // was maximized
                return wp.rcNormalPosition;
            }
            if (DwmGetWindowRect(h, 9, out r, 16) != 0) GetWindowRect(h, out r);
            return r;
        }

        public static string ExeOf(uint pid)
        {
            string s;
            lock (ExeCache) if (ExeCache.TryGetValue(pid, out s)) return s;
            s = "";
            IntPtr p = OpenProcess(0x1000, false, pid);
            if (p != IntPtr.Zero)
            {
                var sb = new StringBuilder(1024); int n = 1024;
                if (QueryFullProcessImageName(p, 0, sb, ref n)) s = sb.ToString();
                CloseHandle(p);
            }
            lock (ExeCache) { if (ExeCache.Count > 300) ExeCache.Clear(); ExeCache[pid] = s; }
            return s;
        }

        // ---------- pictures ----------
        static string Encode(Bitmap b, bool png)
        {
            using (var ms = new MemoryStream())
            {
                if (png) b.Save(ms, ImageFormat.Png);
                else
                {
                    ImageCodecInfo jpg = null;
                    foreach (ImageCodecInfo c in ImageCodecInfo.GetImageEncoders()) if (c.MimeType == "image/jpeg") jpg = c;
                    var ep = new EncoderParameters(1); ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 84L);
                    b.Save(ms, jpg, ep);
                }
                return Convert.ToBase64String(ms.ToArray());
            }
        }

        static Bitmap Shrink(IntPtr src, int x, int y, int w, int h, int dw, int dh)
        {
            IntPtr screen = GetDC(IntPtr.Zero), dc = CreateCompatibleDC(screen), bmp = CreateCompatibleBitmap(screen, dw, dh), old = SelectObject(dc, bmp);
            try { SetStretchBltMode(dc, 4); SetBrushOrgEx(dc, 0, 0, IntPtr.Zero); StretchBlt(dc, 0, 0, dw, dh, src, x, y, w, h, 0x00CC0020); SelectObject(dc, old); return Image.FromHbitmap(bmp); }
            finally { DeleteObject(bmp); DeleteDC(dc); ReleaseDC(IntPtr.Zero, screen); }
        }

        // The current screen, tiny: the renderer blurs it into frosted glass.
        static string Backdrop(RECT m)
        {
            IntPtr s = GetDC(IntPtr.Zero);
            try { using (Bitmap b = Shrink(s, m.Left, m.Top, m.Right - m.Left, m.Bottom - m.Top, Math.Max(1, (m.Right - m.Left) / 12), Math.Max(1, (m.Bottom - m.Top) / 12))) return Encode(b, false); }
            finally { ReleaseDC(IntPtr.Zero, s); }
        }

        // caps <maxWidth> <hwnd> <hwnd>... — in the order they should appear
        static void StartCaptures(string[] p)
        {
            int mine = session, max = int.Parse(p[1]);
            var q = new ConcurrentQueue<long>();
            for (int i = 2; i < p.Length; i++) q.Enqueue(long.Parse(p[i]));
            for (int n = 0; n < 3; n++)
            {
                var t = new Thread(delegate()
                {
                    long v;
                    while (mine == session && q.TryDequeue(out v))
                    {
                        IntPtr h = new IntPtr(v);
                        if (!IsWindow(h) || IsHungAppWindow(h)) continue;
                        try { string ic = IconOf(h); if (ic != null) Say("I " + v + " " + ic); } catch { }
                        try { string im = Capture(h, max); if (im != null) Say("T " + v + " " + im); } catch { }
                    }
                });
                t.IsBackground = true; t.Priority = ThreadPriority.BelowNormal; t.Start();
            }
        }

        static string Capture(IntPtr h, int max)
        {
            if (IsIconic(h)) return null;
            RECT wr; GetWindowRect(h, out wr); RECT fr = Frame(h, false);
            int w = wr.Right - wr.Left, hh = wr.Bottom - wr.Top;
            int fw = Math.Min(fr.Right, wr.Right) - Math.Max(fr.Left, wr.Left), fh = Math.Min(fr.Bottom, wr.Bottom) - Math.Max(fr.Top, wr.Top);
            if (w < 8 || hh < 8 || fw < 8 || fh < 8 || w > 12000 || hh > 12000) return null;
            IntPtr screen = GetDC(IntPtr.Zero), dc = CreateCompatibleDC(screen), bmp = CreateCompatibleBitmap(screen, w, hh), old = SelectObject(dc, bmp);
            try
            {
                if (!PrintWindow(h, dc, 2)) return null; // 2 = also windows drawn by the GPU
                double k = Math.Min(1.0, (double)max / fw);
                using (Bitmap b = Shrink(dc, Math.Max(0, fr.Left - wr.Left), Math.Max(0, fr.Top - wr.Top), fw, fh, Math.Max(1, (int)(fw * k)), Math.Max(1, (int)(fh * k))))
                    return Blank(b) ? null : Encode(b, false);
            }
            finally { SelectObject(dc, old); DeleteObject(bmp); DeleteDC(dc); ReleaseDC(IntPtr.Zero, screen); }
        }

        static bool Blank(Bitmap b)
        {
            for (int y = 1; y < 16; y++) for (int x = 1; x < 16; x++) if ((b.GetPixel(b.Width * x / 16, b.Height * y / 16).ToArgb() & 0xFFFFFF) != 0) return false;
            return true;
        }

        static string IconOf(IntPtr h)
        {
            IntPtr ic = IntPtr.Zero;
            foreach (int kind in new int[] { 1, 2, 0 }) { if (ic == IntPtr.Zero) SendMessageTimeout(h, 0x7F, new IntPtr(kind), IntPtr.Zero, 2, 60, out ic); }
            if (ic == IntPtr.Zero) ic = GetClassLongPtr(h, -14);
            if (ic == IntPtr.Zero) return null;
            using (Icon i = Icon.FromHandle(ic)) using (Bitmap b = i.ToBitmap()) 
            {
                if (b.Width < 24) return null;
                if (b.Width <= 64) return Encode(b, true);
                using (var s = new Bitmap(b, 64, 64)) return Encode(s, true);
            }
        }

        // app-icon <AppID>: the icon the Windows Start menu shows for it
        public static int AppIcon(string[] args)
        {
            Guid iid = new Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b");
            IShellItemImageFactory f;
            SHCreateItemFromParsingName(args[1].Length > 2 && args[1][1] == ':' && args[1][2] == '\\' && args[1].EndsWith(".lnk", StringComparison.OrdinalIgnoreCase) ? args[1] : "shell:AppsFolder\\" + args[1], IntPtr.Zero, ref iid, out f);
            IntPtr hb = IntPtr.Zero;
            try
            {
                f.GetImage(new SIZE { cx = 64, cy = 64 }, 4, out hb); // 4 = the icon, never a thumbnail
                BITMAP bm; GetObject(hb, Marshal.SizeOf(typeof(BITMAP)), out bm);
                if (bm.bits == IntPtr.Zero || bm.bpp != 32) { Console.WriteLine("ERR format"); return 1; }
                // read with transparency; Image.FromHbitmap would paint it black
                using (var raw = new Bitmap(bm.width, bm.height, bm.stride, PixelFormat.Format32bppPArgb, bm.bits))
                using (var copy = new Bitmap(raw))
                {
                    copy.RotateFlip(RotateFlipType.RotateNoneFlipY); // rows are stored bottom to top
                    Console.WriteLine("PNG " + Encode(copy, true));
                }
                return 0;
            }
            finally { if (hb != IntPtr.Zero) DeleteObject(hb); Marshal.ReleaseComObject(f); }
        }

        // ---------- bring forward ----------
        static void Activate(IntPtr h)
        {
            if (!IsWindow(h)) { Say("GONE"); return; }
            // Windows lets the process with the latest input change the foreground window
            keybd_event(VK_DUMMY, 0, 0, UIntPtr.Zero); keybd_event(VK_DUMMY, 0, 2, UIntPtr.Zero);
            if (IsIconic(h)) ShowWindowAsync(h, 9);
            IntPtr pop = GetLastActivePopup(h);
            IntPtr target = pop != IntPtr.Zero && IsWindowVisible(pop) ? pop : h;
            SetForegroundWindow(target);
            for (int i = 0; i < 8 && GetAncestor(GetForegroundWindow(), 3) != GetAncestor(h, 3); i++)
            {
                Thread.Sleep(15);
                uint pid, a = GetWindowThreadProcessId(GetForegroundWindow(), out pid), me = GetCurrentThreadId();
                bool at = a != 0 && a != me && AttachThreadInput(me, a, true);
                BringWindowToTop(target); SetForegroundWindow(target);
                if (at) AttachThreadInput(me, a, false);
            }
            Say("DONE " + (GetAncestor(GetForegroundWindow(), 3) == GetAncestor(h, 3) ? 1 : 0));
        }

        // ---------- Win32 ----------
        [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        interface IShellItemImageFactory { void GetImage(SIZE size, int flags, out IntPtr bitmap); }
        [StructLayout(LayoutKind.Sequential)] struct SIZE { public int cx, cy; }
        [StructLayout(LayoutKind.Sequential)] struct BITMAP { public int type, width, height, stride; public ushort planes, bpp; public IntPtr bits; }
        [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)] static extern void SHCreateItemFromParsingName(string path, IntPtr ctx, ref Guid iid, out IShellItemImageFactory item);
        [DllImport("gdi32.dll", EntryPoint = "GetObjectW")] static extern int GetObject(IntPtr h, int n, out BITMAP b);
        delegate IntPtr HookProc(int code, IntPtr w, IntPtr l);
        delegate bool EnumProc(IntPtr h, IntPtr l);
        [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
        [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
        [StructLayout(LayoutKind.Sequential)] struct MSG { public IntPtr hwnd; public uint message; public IntPtr w; public IntPtr l; public uint time; public int x; public int y; }
        [StructLayout(LayoutKind.Sequential)] struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint flags; }
        [StructLayout(LayoutKind.Sequential)] struct WINDOWPLACEMENT { public int length, flags, showCmd; public POINT min, max; public RECT rcNormalPosition; }
        [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int id, HookProc p, IntPtr mod, uint thread);
        [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr h);
        [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr h, int code, IntPtr w, IntPtr l);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string n);
        [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
        [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
        [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr p, int flags, StringBuilder sb, ref int n);
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
        [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
        [DllImport("user32.dll")] static extern bool PostThreadMessage(uint t, uint msg, IntPtr w, IntPtr l);
        [DllImport("user32.dll")] static extern int GetMessage(out MSG m, IntPtr h, uint a, uint b);
        [DllImport("user32.dll")] static extern bool TranslateMessage(ref MSG m);
        [DllImport("user32.dll")] static extern IntPtr DispatchMessage(ref MSG m);
        [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);
        [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
        [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(POINT p, uint f);
        [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint f);
        [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref MONITORINFO i);
        [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
        [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, EnumProc p, IntPtr l);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
        [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
        [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextLength(IntPtr h);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder sb, int n);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder sb, int n);
        [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
        [DllImport("user32.dll", EntryPoint = "GetClassLongPtrW")] static extern IntPtr GetClassLongPtr(IntPtr h, int i);
        [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint c);
        [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint f);
        [DllImport("user32.dll")] static extern IntPtr GetLastActivePopup(IntPtr h);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
        [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
        [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr h, int c);
        [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool on);
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
        [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
        [DllImport("user32.dll")] static extern bool GetWindowPlacement(IntPtr h, ref WINDOWPLACEMENT p);
        [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
        [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h);
        [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
        [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint ms, out IntPtr r);
        [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
        [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleBitmap(IntPtr dc, int w, int h);
        [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
        [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr o);
        [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
        [DllImport("gdi32.dll")] static extern int SetStretchBltMode(IntPtr dc, int m);
        [DllImport("gdi32.dll")] static extern bool SetBrushOrgEx(IntPtr dc, int x, int y, IntPtr p);
        [DllImport("gdi32.dll")] static extern bool StretchBlt(IntPtr d, int x, int y, int w, int h, IntPtr s, int sx, int sy, int sw, int sh, uint rop);
        [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int n);
        [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")] static extern int DwmGetWindowRect(IntPtr h, int a, out RECT r, int n);
        [DllImport("shell32.dll")] static extern int SHQueryUserNotificationState(out int s);
    }
}
