// In the extracted directory, run the original entry point with a WinForms idle listener.
// Only this separate test executable drives the WebView. No debugging port or app test mode.
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

static class Play
{
    static CoreWebView2 page;
    static string output;
    static bool passed;

    [STAThread]
    static int Main(string[] args)
    {
        output = args[0];
        Application.Idle += Start;
        var app = Assembly.LoadFrom(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Guandan.exe"));
        app.EntryPoint.Invoke(null, null);
        return passed ? 0 : 1;
    }

    static async void Start(object sender, EventArgs e)
    {
        if (Application.OpenForms.Count == 0) return;
        Application.Idle -= Start;
        var window = Application.OpenForms[0];
        try
        {
            var view = (WebView2)window.Controls[0];
            for (int i = 0; i < 300 && view.CoreWebView2 == null; i++) await Task.Delay(200);
            page = view.CoreWebView2;
            if (page == null) throw new Exception("WebView2 did not start");
            await Wait("window.guandanApp && isSecureContext && location.hostname === 'guandan.example' && " + Ready);
            await Picture("start");
            await page.ExecuteScriptAsync("localStorage.setItem('guandan.prefs', JSON.stringify({lang:'zh',tempo:0.04,sound:0,voice:0}))");
            await page.CallDevToolsProtocolMethodAsync("Network.enable", "{}");
            await page.CallDevToolsProtocolMethodAsync("Network.emulateNetworkConditions",
                @"{""offline"":true,""latency"":0,""downloadThroughput"":0,""uploadThroughput"":0}");
            await Reload();
            await Click("挑对手");
            await Wait("document.querySelector('.begin')");
            await page.ExecuteScriptAsync("document.querySelector('.begin').click()");
            await Wait(Count + " === 27");
            await Wait(Dealt);
            await Picture("hand");
            await Wait(@"(() => {
              const n = document.querySelectorAll('.hand .card').length;
              if (n > 0 && n < 27 && localStorage.getItem('guandan.table')) return true;
              const action = label => [...document.querySelectorAll('.playing button:enabled')]
                .find(b => b.textContent.trim() === label && !b.classList.contains('weak'));
              const play = document.querySelector('.readings .main') || action('出牌');
              const pass = action('要不起') || (document.querySelector('.note,.speaks p') && action('不出'));
              (play || pass || action('提示'))?.click();
              return false;
            })()");
            var count = int.Parse(await page.ExecuteScriptAsync(Count));
            await Reload();
            await Click("接着上回打");
            await Wait(Count + " === " + count);
            await Wait(Dealt);
            await Picture("restored");
            Console.WriteLine("Dealt 27, played, restored {0} cards offline.", count);
            passed = true;
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error);
            if (page != null) await Picture("failure");
        }
        finally { window.Close(); }
    }

    const string Ready = "document.querySelector('.front,.home') && !document.querySelector('#veil:not(.gone)')";
    const string Dealt = @"(() => {
      const canvas = document.querySelector('canvas.world');
      if (!canvas) return !!document.querySelector('.table');
      const s = canvas.stage;
      return s && !s.dealing && !s.busy && s.hand.size === document.querySelectorAll('.hand .card').length;
    })()";
    const string Count = "document.querySelectorAll('.hand .card').length";

    static async Task Reload()
    {
        await page.ExecuteScriptAsync("window.beforeReload = true");
        page.Reload();
        await Wait("!window.beforeReload && " + Ready);
        await Wait("!navigator.onLine");
    }

    static async Task Click(string label)
    {
        await Wait("(() => {const b = [...document.querySelectorAll('.home button,.unseen button')]" +
            ".find(b => b.textContent.includes('" + label + "')); if (b) b.click(); return !!b})()");
    }

    static async Task Wait(string expression)
    {
        var watch = Stopwatch.StartNew();
        while (watch.Elapsed.TotalSeconds < 90)
        {
            if (await page.ExecuteScriptAsync("!!(" + expression + ")") == "true") return;
            await Task.Delay(250);
        }
        throw new Exception("Timed out on " + expression);
    }

    static async Task Picture(string name)
    {
        using (var stream = File.Create(Path.Combine(output, name + ".png")))
            await page.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, stream);
        Console.WriteLine("Captured " + name);
    }
}
