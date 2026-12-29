# Prints fingerprints of the system arrow/hand cursors as handed out by Windows (LoadCursor(NULL, IDC_*)),
# so tests can verify that SPI_SETCURSORS actually switched the cursors used by every app.
Add-Type @"
using System; using System.Runtime.InteropServices;
public class LumenCurProbe {
  [StructLayout(LayoutKind.Sequential)] public struct ICONINFO { public bool fIcon; public int xHotspot; public int yHotspot; public IntPtr hbmMask; public IntPtr hbmColor; }
  [StructLayout(LayoutKind.Sequential)] public struct BITMAP { public int bmType; public int bmWidth; public int bmHeight; public int bmWidthBytes; public ushort bmPlanes; public ushort bmBitsPixel; public IntPtr bmBits; }
  [StructLayout(LayoutKind.Sequential)] public struct BITMAPINFOHEADER { public uint biSize; public int biWidth; public int biHeight; public ushort biPlanes; public ushort biBitCount; public uint biCompression; public uint biSizeImage; public int biXPelsPerMeter; public int biYPelsPerMeter; public uint biClrUsed; public uint biClrImportant; }
  [DllImport("user32.dll", EntryPoint = "LoadCursorW")] public static extern IntPtr LoadCursor(IntPtr inst, IntPtr name);
  [DllImport("user32.dll")] public static extern bool GetIconInfo(IntPtr hIcon, out ICONINFO ii);
  [DllImport("user32.dll")] public static extern IntPtr CopyIcon(IntPtr hIcon);
  [DllImport("user32.dll")] public static extern bool DestroyIcon(IntPtr hIcon);
  [DllImport("gdi32.dll")] public static extern int GetObject(IntPtr h, int size, out BITMAP bmp);
  [DllImport("gdi32.dll")] public static extern int GetDIBits(IntPtr hdc, IntPtr hbm, uint start, uint lines, byte[] bits, ref BITMAPINFOHEADER bi, uint usage);
  [DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr h);
  [DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr h, IntPtr dc);
  [DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr o);
  public static string Fingerprint(int id) {
    IntPtr h = LoadCursor(IntPtr.Zero, new IntPtr(id));
    if (h == IntPtr.Zero) return "none";
    ICONINFO ii;
    if (!GetIconInfo(h, out ii)) return "noinfo";
    string outStr = "err";
    if (ii.hbmColor != IntPtr.Zero) {
      BITMAP bmp;
      GetObject(ii.hbmColor, Marshal.SizeOf(typeof(BITMAP)), out bmp);
      int w = bmp.bmWidth, hh = bmp.bmHeight;
      var bi = new BITMAPINFOHEADER();
      bi.biSize = (uint)Marshal.SizeOf(typeof(BITMAPINFOHEADER));
      bi.biWidth = w; bi.biHeight = -hh; bi.biPlanes = 1; bi.biBitCount = 32; bi.biCompression = 0;
      var buf = new byte[w * hh * 4];
      IntPtr dc = GetDC(IntPtr.Zero);
      int lines = GetDIBits(dc, ii.hbmColor, 0, (uint)hh, buf, ref bi, 0);
      ReleaseDC(IntPtr.Zero, dc);
      ulong fnv = 1469598103934665603UL;
      int opaque = 0;
      for (int i = 0; i < buf.Length; i++) { fnv ^= buf[i]; fnv *= 1099511628211UL; }
      for (int i = 3; i < buf.Length; i += 4) if (buf[i] > 128) opaque++;
      outStr = "c:" + w + "x" + hh + ":" + lines + ":" + fnv.ToString("x16") + ":" + opaque + ":" + ii.xHotspot + "," + ii.yHotspot;
      DeleteObject(ii.hbmColor);
    } else if (ii.hbmMask != IntPtr.Zero) {
      BITMAP bmp;
      GetObject(ii.hbmMask, Marshal.SizeOf(typeof(BITMAP)), out bmp);
      int w = bmp.bmWidth, hh = bmp.bmHeight;
      var bi = new BITMAPINFOHEADER();
      bi.biSize = (uint)Marshal.SizeOf(typeof(BITMAPINFOHEADER));
      bi.biWidth = w; bi.biHeight = -hh; bi.biPlanes = 1; bi.biBitCount = 1; bi.biCompression = 0;
      int stride = ((w + 31) / 32) * 4;
      var buf = new byte[stride * hh];
      IntPtr dc = GetDC(IntPtr.Zero);
      int lines = GetDIBits(dc, ii.hbmMask, 0, (uint)hh, buf, ref bi, 0);
      ReleaseDC(IntPtr.Zero, dc);
      ulong fnv = 1469598103934665603UL;
      for (int i = 0; i < buf.Length; i++) { fnv ^= buf[i]; fnv *= 1099511628211UL; }
      outStr = "m:" + w + "x" + hh + ":" + lines + ":" + fnv.ToString("x16") + ":0:" + ii.xHotspot + "," + ii.yHotspot;
    }
    if (ii.hbmMask != IntPtr.Zero) DeleteObject(ii.hbmMask);
    return outStr;
  }
}
"@
"arrow=" + [LumenCurProbe]::Fingerprint(32512)
"hand=" + [LumenCurProbe]::Fingerprint(32649)
"ibeam=" + [LumenCurProbe]::Fingerprint(32513)
