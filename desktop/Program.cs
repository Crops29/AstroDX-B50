using System;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Diagnostics;
using System.Drawing;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
[assembly: AssemblyTitle("AstroDX B50 查分器 1.2")]
[assembly: AssemblyProduct("AstroDX B50")]
[assembly: AssemblyVersion("1.2.0.0")]
[assembly: AssemblyFileVersion("1.2.0.0")]
[assembly: AssemblyInformationalVersion("1.2")]

internal static class Program {
    internal const string Title = "AstroDX B50 查分器 1.2";
    internal static readonly string Root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AstroDX-B50");
    static Assembly core, forms;
    internal static byte[] Bytes(string name) {
        using (var input = typeof(Program).Assembly.GetManifestResourceStream(name))
        using (var output = new MemoryStream()) {
            if (input == null) throw new IOException("缺少程序资源 " + name);
            input.CopyTo(output);
            return output.ToArray();
        }
    }
    internal static MemoryStream Page() {
        using (var input = typeof(Program).Assembly.GetManifestResourceStream("page.gz"))
        using (var gz = new GZipStream(input, CompressionMode.Decompress)) {
            var page = new MemoryStream(19 * 1024 * 1024);
            gz.CopyTo(page);
            page.Position = 0;
            return page;
        }
    }
    static Assembly Resolve(object sender, ResolveEventArgs e) {
        switch (new AssemblyName(e.Name).Name) {
            case "Microsoft.Web.WebView2.Core": return core;
            case "Microsoft.Web.WebView2.WinForms": return forms;
            default: return null;
        }
    }
    internal static Form CreateWindow() {
        AppDomain.CurrentDomain.AssemblyResolve += Resolve;
        core = Assembly.Load(Bytes("core.dll"));
        forms = Assembly.Load(Bytes("forms.dll"));
        string folder = Path.Combine(Root, "webview-1.0.3405.78-x64");
        Directory.CreateDirectory(folder);
        string loader = Path.Combine(folder, "WebView2Loader.dll");
        var contents = Bytes("loader.dll");
        if (!File.Exists(loader) || !System.Linq.Enumerable.SequenceEqual(File.ReadAllBytes(loader), contents)) {
            using (var file = new FileStream(loader, FileMode.Create, FileAccess.Write, FileShare.None))
                file.Write(contents, 0, contents.Length);
        }
        return NewForm(folder);
    }
    [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
    static Form NewForm(string folder) { return new ScoreWindow(folder); }
    internal static void StartupError(Exception error) {
        MessageBox.Show("无法启动查分器，请检查 Microsoft Edge WebView2 运行时。\n\n" + error.GetBaseException().Message, Title, MessageBoxButtons.OK, MessageBoxIcon.Warning);
    }
    [STAThread]
    static void Main() {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try { using (Form form = CreateWindow()) Application.Run(form); }
        catch (Exception error) { StartupError(error); }
    }
}

internal sealed partial class ScoreWindow : Form {
    const string Home = "https://astro-b50.invalid/";
    readonly WebView2 view = new WebView2();
    readonly Label startup = new Label();
    internal ScoreWindow(string folder) {
        CoreWebView2Environment.SetLoaderDllFolderPath(folder);
        Text = Program.Title;
        Icon = Icon.ExtractAssociatedIcon(typeof(Program).Assembly.Location);
        AutoScaleMode = AutoScaleMode.Dpi;
        AutoScaleDimensions = new SizeF(96, 96);
        StartPosition = FormStartPosition.CenterScreen;
        var bounds = Screen.PrimaryScreen.WorkingArea;
        MinimumSize = new Size(720, 510);
        Size = new Size(Math.Min(1320, bounds.Width * 94 / 100), Math.Min(940, bounds.Height * 93 / 100));
        BackColor = Color.FromArgb(242, 240, 255);
        startup.Text = "正在打开查分器…";
        startup.Font = new Font("Microsoft YaHei UI", 13, FontStyle.Bold);
        startup.ForeColor = Color.FromArgb(95, 64, 190);
        startup.TextAlign = ContentAlignment.MiddleCenter;
        startup.Dock = DockStyle.Fill;
        view.Dock = DockStyle.Fill;
        Controls.Add(view);
        Controls.Add(startup);
        startup.BringToFront();
        Shown += Initialize;
    }
    async void Initialize(object sender, EventArgs e) {
        try {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Root,"Browser"));
            if (IsDisposed) return;
            await view.EnsureCoreWebView2Async(env);
            if (IsDisposed) return;
            var web = view.CoreWebView2;
            web.Settings.IsStatusBarEnabled = false;
            web.Settings.AreDevToolsEnabled = false;
            web.Settings.IsWebMessageEnabled = true;
            web.Settings.IsPasswordAutosaveEnabled = false;
            web.Settings.IsGeneralAutofillEnabled = false;
            web.Settings.AreHostObjectsAllowed = false;
            web.WebMessageReceived += Receive;
            web.AddWebResourceRequestedFilter(Home + "*", CoreWebView2WebResourceContext.All);
            web.WebResourceRequested += (s, a) => {
                if (a.Request.Uri == Home)
                    a.Response = env.CreateWebResourceResponse(Program.Page(), 200, "OK", "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store");
                else a.Response = env.CreateWebResourceResponse(null, 404, "Not Found", "");
            };
            web.NavigationStarting += (s, a) => { if (a.Uri != Home) a.Cancel = true; else current=editing=null; };
            web.NewWindowRequested += (s, a) => {
                a.Handled = true;
                Uri uri;
                if (a.IsUserInitiated && Uri.TryCreate(a.Uri, UriKind.Absolute, out uri) && uri.Scheme == Uri.UriSchemeHttps) {
                    try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) {UseShellExecute=true}); }
                    catch (Exception ex) { MessageBox.Show(this, ex.Message, Text); }
                }
            };
            web.NavigationCompleted += (s, a) => {
                if (a.IsSuccess) { startup.Hide(); SendBinding(); }
                else if (startup.Visible) startup.Text = "页面加载失败，请关闭后重新打开。";
            };
            web.DownloadStarting += SaveDownload;
            web.Navigate(Home);
        } catch (Exception ex) {
            if (!IsDisposed) { Program.StartupError(ex); Close(); }
        }
    }
    void SaveDownload(object sender, CoreWebView2DownloadStartingEventArgs args) {
        string name = Path.GetFileName(args.ResultFilePath);
        bool zip = name.EndsWith(".zip", StringComparison.OrdinalIgnoreCase);
        if (!zip && !name.EndsWith(".png", StringComparison.OrdinalIgnoreCase)) { args.Cancel = true; return; }
        var deferral = args.GetDeferral();
        BeginInvoke(new Action(delegate {
            try {
                using (var save = new SaveFileDialog()) {
                    save.FileName = name;
                    save.Filter = zip ? "ZIP 文件 (*.zip)|*.zip" : "PNG 图片 (*.png)|*.png";
                    save.DefaultExt = zip ? "zip" : "png";
                    save.RestoreDirectory = true;
                    if (save.ShowDialog(this) == DialogResult.OK) {
                        args.ResultFilePath = save.FileName;
                        args.Handled = true;
                        args.DownloadOperation.StateChanged += (s, e) => {
                            var op = (CoreWebView2DownloadOperation)s;
                            if (op.State == CoreWebView2DownloadState.Interrupted && !IsDisposed)
                                MessageBox.Show(this, "文件保存中断，请重新保存。", Text);
                        };
                    } else args.Cancel = true;
                }
            } catch (Exception ex) { args.Cancel = true; MessageBox.Show(this, ex.Message, Text); }
            finally { deferral.Complete(); }
        }));
    }
}
