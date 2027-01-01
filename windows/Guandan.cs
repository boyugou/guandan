// Build with scripts/windows.ps1. The game runs from the adjacent web directory.
using System;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("Guandan")]
[assembly: AssemblyProduct("Guandan")]
[assembly: AssemblyDescription("掼蛋 · Guandan")]
[assembly: AssemblyCopyright("Copyright 2027 Boyu Gou")]

internal sealed class Guandan : Form
{
    // A stable, app-only HTTPS origin for localStorage, workers and Web Crypto.
    const string Host = "guandan.example";
    const string Install = "https://developer.microsoft.com/microsoft-edge/webview2/";
    static readonly bool Zh = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "zh";
    readonly WebView2 game = new WebView2();
    bool failed;

    static readonly bool Diagnostics = Array.IndexOf(Environment.GetCommandLineArgs(), "--diagnostics") >= 0;

    static void TraceLaunch(string message)
    {
        if (Diagnostics) Console.Error.WriteLine(message);
    }

    [STAThread]
    static void Main()
    {
        TraceLaunch("Guandan starting");
        if (Diagnostics) Application.SetUnhandledExceptionMode(UnhandledExceptionMode.ThrowException);
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        try { Application.Run(new Guandan()); }
        catch (Exception error)
        {
            TraceLaunch(error.ToString());
            if (!Diagnostics) throw;
            Environment.ExitCode = 1;
        }
    }

    Guandan()
    {
        Text = Zh ? "掼蛋" : "Guandan";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(28, 18, 11);
        StartPosition = FormStartPosition.CenterScreen;
        AutoScaleMode = AutoScaleMode.Dpi;
        var screen = Screen.FromPoint(Cursor.Position).WorkingArea;
        ClientSize = new Size(Math.Min(1200, screen.Width * 9 / 10), Math.Min(760, screen.Height * 8 / 10));
        MinimumSize = SizeFromClientSize(new Size(568, 320));
        game.Dock = DockStyle.Fill;
        game.DefaultBackgroundColor = BackColor;
        Controls.Add(game);
        Shown += Start;
    }

    async void Start(object sender, EventArgs e)
    {
        TraceLaunch("Window shown");
        string web = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "web");
        if (!File.Exists(Path.Combine(web, "index.html")))
        {
            Failed(Zh ? "请先把压缩包完整解压到同一个文件夹，再打开 Guandan.exe。" :
                "Extract the entire ZIP to one folder, then open Guandan.exe.");
            return;
        }
        try
        {
            string data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Guandan", "WebView2");
            var env = await CoreWebView2Environment.CreateAsync(null, data);
            TraceLaunch("WebView2 " + env.BrowserVersionString);
            if (IsDisposed) return;
            await game.EnsureCoreWebView2Async(env);
            if (IsDisposed) return;
            TraceLaunch("Browser ready");
            var page = game.CoreWebView2;
            page.SetVirtualHostNameToFolderMapping(Host, web, CoreWebView2HostResourceAccessKind.Deny);
            page.Settings.IsStatusBarEnabled = false;
            page.Settings.AreDefaultContextMenusEnabled = false;
            page.Settings.AreHostObjectsAllowed = false;
            page.Settings.IsWebMessageEnabled = false;
            page.Settings.IsPasswordAutosaveEnabled = false;
            page.Settings.IsGeneralAutofillEnabled = false;
            page.NavigationStarting += (_, args) =>
            {
                Uri url;
                args.Cancel = !Uri.TryCreate(args.Uri, UriKind.Absolute, out url) ||
                    url.Scheme != "https" || url.Host != Host || !url.IsDefaultPort;
            };
            page.NewWindowRequested += (_, args) => args.Handled = true;
            page.PermissionRequested += (_, args) => args.State = CoreWebView2PermissionState.Deny;
            page.NavigationCompleted += (_, args) =>
            {
                TraceLaunch("Navigation " + args.WebErrorStatus);
                if (!args.IsSuccess && args.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                    Failed(Zh ? "没有打开本机游戏文件。请重新解压压缩包。" :
                        "The local game could not load. Extract the complete ZIP again.");
            };
            page.ProcessFailed += (_, args) =>
            {
                if (args.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                    args.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                    Failed(Zh ? "游戏窗口已停止响应。请重新打开掼蛋。" :
                        "The game window stopped responding. Please reopen Guandan.");
            };
            await page.AddScriptToExecuteOnDocumentCreatedAsync(
                "Object.defineProperty(window, 'guandanApp', {value:Object.freeze({})})");
            page.Navigate("https://" + Host + "/index.html");
            game.Focus();
        }
        catch (WebView2RuntimeNotFoundException)
        {
            TraceLaunch("WebView2 runtime not found");
            var answer = MessageBox.Show(this, Zh ? "需要 Microsoft Edge WebView2 运行时。打开微软下载页？" :
                "Guandan needs the Microsoft Edge WebView2 Runtime. Open the Microsoft download page?",
                Text, MessageBoxButtons.YesNo, MessageBoxIcon.Information);
            if (answer == DialogResult.Yes) Process.Start(new ProcessStartInfo(Install) { UseShellExecute = true });
            Close();
        }
        catch (Exception error)
        {
            TraceLaunch(error.ToString());
            Failed((Zh ? "游戏未能启动。请检查 WebView2 是否已安装，并确认文件已完整解压。" :
                "Could not start Guandan. Check WebView2 and extract all files from the ZIP.") +
                Environment.NewLine + error.Message);
        }
    }

    void Failed(string text)
    {
        if (failed || IsDisposed || Disposing) return;
        failed = true;
        TraceLaunch(text);
        BeginInvoke((Action)(() =>
        {
            MessageBox.Show(this, text, Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            Close();
        }));
    }
}
