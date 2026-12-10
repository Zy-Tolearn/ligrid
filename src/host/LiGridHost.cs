// 栗格 LiGrid 窗口：用系统自带的 WebView2 显示界面。没有系统标题栏——界面自己的顶栏就是标题栏
// （拖动、双击最大化、右键系统菜单由 WebView2 的 app-region 支持；最小化 / 最大化 / 关闭按钮画在网页里，发消息过来）。
// 编译：scripts/build-exe.mjs 用 Windows 自带的 .NET Framework csc（只支持 C# 5：不要用 $""、?.、=> 成员）。
//
// 用法：ligrid-host.exe --url <网址> --data <WebView2 数据目录> --state <窗口位置文件>
//       ligrid-host.exe --check                       只查 WebView2 运行时：打印版本，退出码 0；没有则退出码 3
//       ligrid-host.exe --url … --offscreen           窗口放在屏幕外、不进任务栏、不抢焦点（自检用）
//       ligrid-host.exe --url … --capture <png> [--size 1280x800]   屏幕外打开，截整个窗口存 PNG 后退出（自检用）
// 退出码：0 正常关闭；2 参数不对；3 没有 WebView2 运行时；4 WebView2 初始化失败；5 截图失败
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("栗格 LiGrid")]
[assembly: AssemblyProduct("栗格 LiGrid")]
[assembly: AssemblyDescription("栗格 LiGrid 窗口")]
[assembly: AssemblyCompany("LiGrid contributors")]
[assembly: AssemblyCopyright("MIT License")]

static class Program {
  [STAThread]
  static int Main(string[] argv) {
    var a = Args.Parse(argv);
    string ver = null;
    try { ver = CoreWebView2Environment.GetAvailableBrowserVersionString(); } catch (Exception) { ver = null; }
    if (a.Has("check")) { Out.Line(string.IsNullOrEmpty(ver) ? "no-runtime" : ver); return string.IsNullOrEmpty(ver) ? 3 : 0; }
    if (string.IsNullOrEmpty(ver)) { Out.Err("没有 WebView2 运行时"); return 3; }
    if (!a.Has("url")) { Out.Err("缺少 --url"); return 2; }
    Application.EnableVisualStyles();
    Application.SetCompatibleTextRenderingDefault(false);
    var f = new HostForm(a);
    Application.Run(f);
    return f.ExitCode;
  }
}

// 输出给栗格写日志；管道断了（栗格已退出）也不能让窗口崩
static class Out {
  public static void Err(string s) { try { Console.Error.WriteLine(s); } catch (Exception) { } }
  public static void Line(string s) { try { Console.WriteLine(s); } catch (Exception) { } }
}

class Args {
  readonly Dictionary<string, string> d = new Dictionary<string, string>();
  public static Args Parse(string[] argv) {
    var a = new Args();
    for (int i = 0; i < argv.Length; i++) {
      if (!argv[i].StartsWith("--")) continue;
      string k = argv[i].Substring(2), v = "";
      if (i + 1 < argv.Length && !argv[i + 1].StartsWith("--")) v = argv[++i];
      a.d[k] = v;
    }
    return a;
  }
  public bool Has(string k) { return d.ContainsKey(k); }
  public string Get(string k, string def) { string v; return d.TryGetValue(k, out v) && v != "" ? v : def; }
}

static class Native {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct NCCALCSIZE_PARAMS { public RECT r0, r1, r2; public IntPtr lppos; }
  [DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetDpiForWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetDpiForSystem();
  [DllImport("user32.dll")] public static extern int GetSystemMetricsForDpi(int i, uint dpi);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool FlashWindow(IntPtr h, bool invert);
  [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int v, int size);
  public const int WM_NCCALCSIZE = 0x0083, WM_DPICHANGED = 0x02E0;
  public const int SM_CYSIZEFRAME = 33, SM_CXPADDEDBORDER = 92;
  public const uint SWP_NOZORDER = 0x4, SWP_NOACTIVATE = 0x10, SWP_FRAMECHANGED = 0x20, SWP_NOMOVE = 0x2, SWP_NOSIZE = 0x1;
}

class HostForm : Form {
  readonly Args a;
  readonly WebView2 wv;
  readonly bool capture, offscreen;
  readonly string statePath, origin;
  public int ExitCode;
  bool ready;

  public HostForm(Args args) {
    a = args;
    capture = a.Has("capture");
    offscreen = capture || a.Has("offscreen");
    statePath = offscreen ? null : a.Get("state", null);
    var u = new Uri(a.Get("url", "about:blank"));
    origin = u.GetLeftPart(UriPartial.Authority);
    Text = "栗格 LiGrid";
    try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch (Exception) { }
    bool dark = SystemDark();
    BackColor = dark ? Color.FromArgb(0x26, 0x27, 0x2B) : Color.White;
    StartPosition = FormStartPosition.Manual;
    if (offscreen) ShowInTaskbar = false;
    wv = new WebView2();
    wv.Dock = DockStyle.Fill;
    wv.DefaultBackgroundColor = dark ? Color.FromArgb(0x1A, 0x1B, 0x1E) : Color.FromArgb(0xED, 0xEE, 0xF0);
    Controls.Add(wv);
    PlaceWindow();
  }

  // ── 窗口位置：上次的位置大小（要还在某块屏幕上），没有就按 1440×900 居中 ──
  void PlaceWindow() {
    float s = Native.GetDpiForSystem() / 96f;
    MinimumSize = new Size((int)(880 * s), (int)(560 * s));
    if (offscreen) {
      var sz = ParseSize(a.Get("size", "1280x800"));
      var vs = SystemInformation.VirtualScreen;
      Bounds = new Rectangle(vs.Right + 200, vs.Top, sz.Width, sz.Height);
      return;
    }
    var st = LoadState();
    if (st != null) {
      Bounds = st.Item1;
      if (st.Item2) WindowState = FormWindowState.Maximized;
      return;
    }
    var wa = Screen.FromPoint(Cursor.Position).WorkingArea;
    int w = Math.Min((int)(1440 * s), (int)(wa.Width * 0.92)), h = Math.Min((int)(900 * s), (int)(wa.Height * 0.92));
    Bounds = new Rectangle(wa.Left + (wa.Width - w) / 2, wa.Top + (wa.Height - h) / 2, w, h);
  }
  static Size ParseSize(string v) {
    var p = v.Split('x');
    int w, h;
    return p.Length == 2 && int.TryParse(p[0], out w) && int.TryParse(p[1], out h) ? new Size(w, h) : new Size(1280, 800);
  }
  Tuple<Rectangle, bool> LoadState() {
    try {
      if (statePath == null || !File.Exists(statePath)) return null;
      var p = File.ReadAllText(statePath).Trim().Split(' ');
      var r = new Rectangle(int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3]));
      if (r.Width < 400 || r.Height < 300) return null;
      foreach (var sc in Screen.AllScreens) {
        var x = Rectangle.Intersect(sc.WorkingArea, r);
        if (x.Width >= 160 && x.Height >= 80) return Tuple.Create(r, p.Length > 4 && p[4] == "1");
      }
    } catch (Exception) { }
    return null;
  }
  void SaveState() {
    if (statePath == null) return;
    try {
      var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
      Directory.CreateDirectory(Path.GetDirectoryName(statePath));
      File.WriteAllText(statePath, string.Format("{0} {1} {2} {3} {4}", r.X, r.Y, r.Width, r.Height, WindowState == FormWindowState.Maximized ? 1 : 0));
    } catch (Exception) { }
  }

  static bool SystemDark() {
    try {
      var v = Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1);
      return v is int && (int)v == 0;
    } catch (Exception) { return false; }
  }
  void SetDarkFrame(bool dark) {
    int v = dark ? 1 : 0;
    try { Native.DwmSetWindowAttribute(Handle, 20, ref v, 4); } catch (Exception) { }
  }

  // ── 自检模式：不显示、不进任务栏、不抢焦点 ──
  protected override bool ShowWithoutActivation { get { return offscreen; } }
  protected override CreateParams CreateParams {
    get {
      var cp = base.CreateParams;
      if (offscreen) cp.ExStyle |= 0x80 | 0x08000000; // WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE
      return cp;
    }
  }

  // ── 去掉系统标题栏：客户区顶到窗口最上沿；左右下保留系统的（看不见的）缩放边框和阴影、圆角 ──
  protected override void WndProc(ref Message m) {
    if (m.Msg == Native.WM_NCCALCSIZE && m.WParam != IntPtr.Zero) {
      var p = (Native.NCCALCSIZE_PARAMS)Marshal.PtrToStructure(m.LParam, typeof(Native.NCCALCSIZE_PARAMS));
      int top = p.r0.Top;
      base.WndProc(ref m);
      p = (Native.NCCALCSIZE_PARAMS)Marshal.PtrToStructure(m.LParam, typeof(Native.NCCALCSIZE_PARAMS));
      // 最大化时窗口四边超出屏幕一个边框宽，顶边要让回来
      p.r0.Top = top + (Native.IsZoomed(m.HWnd) ? FrameY(m.HWnd) : 0);
      Marshal.StructureToPtr(p, m.LParam, false);
      m.Result = IntPtr.Zero;
      return;
    }
    if (m.Msg == Native.WM_DPICHANGED) {
      var r = (Native.RECT)Marshal.PtrToStructure(m.LParam, typeof(Native.RECT));
      Native.SetWindowPos(m.HWnd, IntPtr.Zero, r.Left, r.Top, r.Right - r.Left, r.Bottom - r.Top, Native.SWP_NOZORDER | Native.SWP_NOACTIVATE);
      m.Result = IntPtr.Zero;
      return;
    }
    base.WndProc(ref m);
  }
  static int FrameY(IntPtr h) {
    uint dpi = Native.GetDpiForWindow(h);
    return Native.GetSystemMetricsForDpi(Native.SM_CYSIZEFRAME, dpi) + Native.GetSystemMetricsForDpi(Native.SM_CXPADDEDBORDER, dpi);
  }
  protected override void OnHandleCreated(EventArgs e) {
    base.OnHandleCreated(e);
    SetDarkFrame(SystemDark());
    Native.SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOZORDER | Native.SWP_NOACTIVATE | Native.SWP_FRAMECHANGED);
  }

  protected override async void OnLoad(EventArgs e) {
    base.OnLoad(e);
    try {
      var opts = new CoreWebView2EnvironmentOptions();
      // 屏幕外的窗口会被当成被遮住而不画，自检截图时关掉遮挡检测
      if (offscreen) opts.AdditionalBrowserArguments = "--disable-features=CalculateNativeWinOcclusion";
      var env = await CoreWebView2Environment.CreateAsync(null, a.Get("data", null), opts);
      await wv.EnsureCoreWebView2Async(env);
    } catch (Exception ex) {
      Out.Err("WebView2 初始化失败：" + ex.Message);
      ExitCode = 4;
      Close();
      return;
    }
    var core = wv.CoreWebView2;
    var s = core.Settings;
    s.IsNonClientRegionSupportEnabled = true;     // 顶栏 app-region: drag 当标题栏用
    s.IsStatusBarEnabled = false;
    s.IsZoomControlEnabled = false;
    s.IsPinchZoomEnabled = false;
    s.IsSwipeNavigationEnabled = false;
    s.AreBrowserAcceleratorKeysEnabled = false;   // 没有 Ctrl+F / Ctrl+P / F5 这些浏览器快捷键
    s.IsGeneralAutofillEnabled = false;
    s.IsPasswordAutosaveEnabled = false;
    s.AreDevToolsEnabled = Environment.GetEnvironmentVariable("LIGRID_DEVTOOLS") == "1";
    core.DocumentTitleChanged += delegate { Text = core.DocumentTitle; };
    core.WebMessageReceived += OnMessage;
    // 外部链接（立创商城等）交给默认浏览器
    core.NewWindowRequested += delegate (object o, CoreWebView2NewWindowRequestedEventArgs ev) { ev.Handled = true; OpenExternal(ev.Uri); };
    core.NavigationStarting += delegate (object o, CoreWebView2NavigationStartingEventArgs ev) {
      if (ev.Uri.StartsWith(origin + "/") || ev.Uri == origin || !ev.Uri.StartsWith("http")) return;
      ev.Cancel = true;
      OpenExternal(ev.Uri);
    };
    // 右键：只在输入框和选中文字上出菜单（剪切 / 复制 / 粘贴）
    core.ContextMenuRequested += delegate (object o, CoreWebView2ContextMenuRequestedEventArgs ev) {
      if (!ev.ContextMenuTarget.IsEditable && !ev.ContextMenuTarget.HasSelection) ev.Handled = true;
    };
    core.ProcessFailed += delegate (object o, CoreWebView2ProcessFailedEventArgs ev) {
      Out.Err("WebView2 进程出错：" + ev.ProcessFailedKind);
      if (ev.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited || ev.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessUnresponsive) core.Reload();
    };
    if (capture) core.NavigationCompleted += async delegate { await Task.Delay(int.Parse(a.Get("wait", "3500"))); SaveCapture(); };
    ready = true;
    core.Navigate(a.Get("url", "about:blank"));
  }

  static void OpenExternal(string uri) {
    if (uri == null || !(uri.StartsWith("http://") || uri.StartsWith("https://") || uri.StartsWith("mailto:"))) return;
    try { Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true }); } catch (Exception) { }
  }

  // 网页发来的消息：win:min / win:max / win:close / win:focus / win:hello、theme:dark / theme:light
  void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs ev) {
    string m;
    try { m = ev.TryGetWebMessageAsString(); } catch (Exception) { return; }
    if (m == "win:min") WindowState = FormWindowState.Minimized;
    else if (m == "win:max") WindowState = WindowState == FormWindowState.Maximized ? FormWindowState.Normal : FormWindowState.Maximized;
    else if (m == "win:close") Close();
    else if (m == "win:focus" && !offscreen) {
      if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
      Activate();
      if (!Native.SetForegroundWindow(Handle)) Native.FlashWindow(Handle, true);
    }
    else if (m == "win:hello") { PostState(); Post(ContainsFocus ? "win:active" : "win:inactive"); }
    else if (m == "theme:dark" || m == "theme:light") SetDarkFrame(m == "theme:dark");
  }
  void Post(string m) { if (ready && wv.CoreWebView2 != null) try { wv.CoreWebView2.PostWebMessageAsString(m); } catch (Exception) { } }
  void PostState() { Post(WindowState == FormWindowState.Maximized ? "win:max" : "win:normal"); }
  FormWindowState last = FormWindowState.Normal;
  protected override void OnResize(EventArgs e) {
    base.OnResize(e);
    if (WindowState != last) { last = WindowState; PostState(); }
  }
  protected override void OnActivated(EventArgs e) { base.OnActivated(e); Post("win:active"); }
  protected override void OnDeactivate(EventArgs e) { base.OnDeactivate(e); Post("win:inactive"); }
  protected override void OnFormClosing(FormClosingEventArgs e) { SaveState(); base.OnFormClosing(e); }

  // 自检：把整个窗口（包括网页顶栏和窗口按钮）画到 PNG
  void SaveCapture() {
    try {
      using (var bmp = new Bitmap(Width, Height, PixelFormat.Format32bppArgb)) {
        using (var g = Graphics.FromImage(bmp)) {
          IntPtr hdc = g.GetHdc();
          bool ok = Native.PrintWindow(Handle, hdc, 2); // PW_RENDERFULLCONTENT
          g.ReleaseHdc(hdc);
          if (!ok) throw new Exception("PrintWindow 失败");
        }
        bmp.Save(a.Get("capture", "capture.png"), ImageFormat.Png);
      }
      Out.Line("captured " + Width + "x" + Height);
    } catch (Exception ex) {
      Out.Err("截图失败：" + ex.Message);
      ExitCode = 5;
    }
    Close();
  }
}
