using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using System.Diagnostics;
using System.Reflection;

[assembly: AssemblyTitle("Steam Essentials Windows Helper")]
[assembly: AssemblyProduct("Steam Essentials")]

namespace SteamDealPanel.WindowHelper
{
    internal static class Program
    {
        private const string AppName = "Steam Essentials Windows Helper";

        [STAThread]
        private static void Main(string[] args)
        {
            if (Array.IndexOf(args, "--steam-session") >= 0)
            {
                RunForSteam();
                return;
            }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            try { ShowPairingCode(PairingCode.LoadOrCreate()); }
            catch (Exception error) { MessageBox.Show(error.Message, AppName); }
        }

        private static void RunForSteam()
        {
            using (var instance = new Mutex(false, @"Local\SteamDealPanelWindowHelper"))
            {
                bool acquired;
                try { acquired = instance.WaitOne(5000); }
                catch (AbandonedMutexException) { acquired = true; }
                if (!acquired) return;
                try
                {
                    int session = Process.GetCurrentProcess().SessionId;
                    var processes = Process.GetProcessesByName("steam");
                    try
                    {
                        foreach (var steam in processes)
                        {
                            if (steam.SessionId != session || steam.HasExited) continue;
                            ExtensionUpdater.CheckInBackground();
                            ServeUntilExit(steam, PairingCode.LoadOrCreate());
                            break;
                        }
                    }
                    finally { foreach (var steam in processes) steam.Dispose(); }
                }
                catch (Exception error) { Trace.TraceError(error.ToString()); }
                finally { instance.ReleaseMutex(); }
            }
        }

        internal static void ServeUntilExit(Process steam, string code, int port = OfferServer.Port)
        {
            using (var server = new OfferServer(code, port)) steam.WaitForExit();
        }

        private static void ShowPairingCode(string code)
        {
            using (var icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath))
            using (var form = new Form { Text = AppName, ClientSize = new Size(470, 152),
                StartPosition = FormStartPosition.CenterScreen, FormBorderStyle = FormBorderStyle.FixedDialog, MaximizeBox = false,
                Icon = icon })
            {
                var label = new Label { Text = "Paste this pairing code into the extension settings.", AutoSize = true, Location = new Point(15, 15) };
                var field = new TextBox { Text = code, ReadOnly = true, Location = new Point(15, 40), Width = 435 };
                var copy = new Button { Text = "Copy code", AutoSize = true, Location = new Point(15, 72) };
                copy.Click += delegate {
                    try { Clipboard.SetText(code); copy.Text = "Copied"; }
                    catch (ExternalException) { field.Focus(); field.SelectAll(); }
                };
                var autoUpdate = new CheckBox {
                    Text = "Automatically update Steam Essentials extension from GitHub",
                    AutoSize = true,
                    Checked = ExtensionUpdater.IsEnabled(),
                    Location = new Point(15, 112)
                };
                autoUpdate.CheckedChanged += delegate { ExtensionUpdater.SetEnabled(autoUpdate.Checked); };
                form.Controls.AddRange(new Control[] { label, field, copy, autoUpdate });
                form.ShowDialog();
            }
        }
    }

    internal static class PairingCode
    {
        internal static bool IsValid(string code)
        {
            return code != null && Regex.IsMatch(code, "\\A[0-9a-f]{32}\\z");
        }

        internal static string LoadOrCreate()
        {
            var folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SteamDealPanel");
            var file = Path.Combine(folder, "window-helper.code");
            if (File.Exists(file))
            {
                var saved = File.ReadAllText(file).Trim();
                if (IsValid(saved)) return saved;
            }
            Directory.CreateDirectory(folder);
            var code = Guid.NewGuid().ToString("N");
            File.WriteAllText(file, code, Encoding.ASCII);
            return code;
        }
    }
}
