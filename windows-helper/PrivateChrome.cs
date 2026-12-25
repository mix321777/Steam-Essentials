using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

namespace SteamDealPanel.WindowHelper
{
    internal sealed class PrivateChrome : IDisposable
    {
        private static readonly Regex ProductPath = new Regex(@"^/(?:[a-z]{2}/)?((?:game|pack|dlc)/[a-z0-9-]+)/$",
            RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);
        private readonly string profile;
        private readonly AnonymousPipeServerStream toBrowser;
        private readonly AnonymousPipeServerStream fromBrowser;
        private readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 6000000 };
        private readonly byte[] buffer = new byte[8192];
        private IntPtr process;
        private IntPtr desktop;
        private int offset, received, sequence;
        private int disposed;

        internal PrivateChrome()
        {
            var chrome = FindChrome();
            profile = Path.Combine(Path.GetTempPath(), "SteamDealPanel-" + Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(profile);
            toBrowser = new AnonymousPipeServerStream(PipeDirection.Out, HandleInheritability.Inheritable);
            fromBrowser = new AnonymousPipeServerStream(PipeDirection.In, HandleInheritability.Inheritable);
            try
            {
                var desktopName = "SteamDealPanel-" + Guid.NewGuid().ToString("N");
                desktop = CreateDesktop(desktopName, null, IntPtr.Zero, 0, 0x10000000, IntPtr.Zero);
                if (desktop == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error());
                var startup = new StartupInfo { size = Marshal.SizeOf(typeof(StartupInfo)), desktop = @"WinSta0\" + desktopName };
                var command = Quote(chrome) + " --user-data-dir=" + Quote(profile) +
                    " --remote-debugging-pipe --remote-debugging-io-pipes=" + toBrowser.GetClientHandleAsString() +
                    "," + fromBrowser.GetClientHandleAsString() + " --no-first-run --no-default-browser-check" +
                    " --disable-background-networking --window-size=1000,760 about:blank";
                ChildProcess child;
                if (!CreateProcess(chrome, new StringBuilder(command), IntPtr.Zero, IntPtr.Zero, true, 0x08000000,
                    IntPtr.Zero, null, ref startup, out child)) throw new Win32Exception(Marshal.GetLastWin32Error());
                process = child.process;
                CloseHandle(child.thread);
            }
            catch
            {
                Dispose();
                throw;
            }
            toBrowser.DisposeLocalCopyOfClientHandle();
            fromBrowser.DisposeLocalCopyOfClientHandle();
        }

        private static string FindChrome()
        {
            foreach (var folder in new[] {
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
                Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData)
            })
            {
                if (String.IsNullOrEmpty(folder)) continue;
                var path = Path.Combine(folder, @"Google\Chrome\Application\chrome.exe");
                if (File.Exists(path)) return path;
            }
            throw new FileNotFoundException("Google Chrome is required for invisible loading.");
        }

        internal string ReadOffers(Uri url, bool expand, int seconds, Action<string> report)
        {
            var wanted = ProductPath.Match(url.AbsolutePath).Groups[1].Value;
            var deadline = DateTime.UtcNow.AddSeconds(seconds);
            using (new Timer(delegate { Stop(); }, null, (seconds + 1) * 1000, Timeout.Infinite))
            {
                if (report != null) report("opening");
                var target = (string)Call("Target.createTarget", new { url = "about:blank" })["targetId"];
                try
                {
                    var session = (string)Call("Target.attachToTarget", new { targetId = target, flatten = true })["sessionId"];
                    Call("Page.navigate", new { url = url.AbsoluteUri }, session);
                    if (report != null) report("waiting");
                    return ReadListing(session, wanted, expand, deadline, report);
                }
                finally
                {
                    if (Volatile.Read(ref disposed) == 0) Call("Target.closeTarget", new { targetId = target });
                }
            }
        }

        private string ReadListing(string session, string wanted, bool expand, DateTime deadline, Action<string> report)
        {
            // Only read GG.deals documents for the requested product. The extension parses the extracted HTML.
            const string inspect = @"(() => {
                const groups = [...document.querySelectorAll('#official-stores, #keyshops')];
                const rows = groups.flatMap(group => [...group.querySelectorAll('.game-deals-item')]);
                const buttons = groups.flatMap(group => [...group.querySelectorAll('button')]).filter(button =>
                    !button.disabled && !button.closest('[hidden]') && button.getAttribute('aria-expanded') !== 'true'
                    && /^Show all\s+\d[\d,.\s]*\s+(?:deals|offers)$/i.test(button.textContent.trim()));
                return {address: location.href, rows: rows.length, more: buttons.length};
            })()";
            const string doExpand = @"(() => {
                const buttons = [...document.querySelectorAll('#official-stores button, #keyshops button')];
                for (const button of buttons) if (!button.disabled && !button.closest('[hidden]') &&
                    button.getAttribute('aria-expanded') !== 'true' &&
                    /^Show all\s+\d[\d,.\s]*\s+(?:deals|offers)$/i.test(button.textContent.trim())) button.click();
            })()";
            const string markup = @"(() => {
                const parts = [...document.querySelectorAll('h1, picture.image-game, #official-stores, #keyshops')];
                const rating = document.querySelector('.game-info-rating-value')?.parentElement;
                if (rating) parts.push(rating);
                return parts.map(part => part.outerHTML).join('\n');
            })()";
            DateTime? expandedAt = null;
            while (DateTime.UtcNow < deadline)
            {
                var result = Evaluate(session, inspect) as Dictionary<string, object>;
                Uri address;
                if (result != null && Uri.TryCreate(result["address"] as string, UriKind.Absolute, out address) &&
                    address.Scheme == Uri.UriSchemeHttps && address.Host == "gg.deals" && address.IsDefaultPort &&
                    ProductPath.Match(address.AbsolutePath).Groups[1].Value == wanted && (int)result["rows"] > 0)
                {
                    if (!expand || (int)result["more"] == 0 || expandedAt.HasValue && DateTime.UtcNow - expandedAt.Value > TimeSpan.FromSeconds(3))
                    {
                        if (report != null) report("reading");
                        var html = Evaluate(session, markup) as string;
                        return html != null && html.Length <= 2000000 ? html : null;
                    }
                    if (!expandedAt.HasValue)
                    {
                        if (report != null) report("expanding");
                        Evaluate(session, doExpand);
                        expandedAt = DateTime.UtcNow;
                    }
                }
                Thread.Sleep(300);
            }
            return null;
        }

        private object Evaluate(string session, string script)
        {
            try
            {
                var result = Call("Runtime.evaluate", new { expression = script, returnByValue = true }, session);
                var value = (Dictionary<string, object>)result["result"];
                return value.ContainsKey("value") ? value["value"] : null;
            }
            catch (InvalidOperationException) { return null; } // The page may still be navigating.
        }

        private Dictionary<string, object> Call(string method, object arguments, string session = null)
        {
            var id = ++sequence;
            var message = new Dictionary<string, object> { { "id", id }, { "method", method }, { "params", arguments } };
            if (session != null) message.Add("sessionId", session);
            var bytes = Encoding.UTF8.GetBytes(json.Serialize(message) + "\0");
            toBrowser.Write(bytes, 0, bytes.Length);
            toBrowser.Flush();
            while (true)
            {
                var reply = (Dictionary<string, object>)json.DeserializeObject(ReadMessage());
                if (!reply.ContainsKey("id") || !Object.Equals(reply["id"], id)) continue;
                if (reply.ContainsKey("error")) throw new InvalidOperationException("Chrome could not process " + method);
                return (Dictionary<string, object>)reply["result"];
            }
        }

        private string ReadMessage()
        {
            using (var data = new MemoryStream())
            {
                while (true)
                {
                    if (offset == received)
                    {
                        received = fromBrowser.Read(buffer, 0, buffer.Length);
                        offset = 0;
                        if (received == 0) throw new EndOfStreamException();
                    }
                    var end = Array.IndexOf(buffer, (byte)0, offset, received - offset);
                    var length = (end < 0 ? received : end) - offset;
                    if (data.Length + length > 6000000) throw new InvalidDataException("Chrome response too large");
                    data.Write(buffer, offset, length);
                    offset = end < 0 ? received : end + 1;
                    if (end >= 0) return Encoding.UTF8.GetString(data.ToArray());
                }
            }
        }

        private static string Quote(string value) { return "\"" + value + "\""; }

        private void Stop()
        {
            if (Interlocked.Exchange(ref disposed, 1) != 0) return;
            if (process != IntPtr.Zero) TerminateProcess(process, 1);
            toBrowser.Dispose();
            fromBrowser.Dispose();
        }

        internal void Cancel()
        {
            Stop();
        }

        public void Dispose()
        {
            Stop();
            if (process != IntPtr.Zero)
            {
                WaitForSingleObject(process, 2000);
                CloseHandle(process);
                process = IntPtr.Zero;
            }
            if (desktop != IntPtr.Zero)
            {
                CloseDesktop(desktop);
                desktop = IntPtr.Zero;
            }
            try { Directory.Delete(profile, true); }
            catch (IOException) {}
            catch (UnauthorizedAccessException) {}
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct StartupInfo
        {
            public int size;
            public string reserved, desktop, title;
            public int x, y, xSize, ySize, xChars, yChars, fill, flags;
            public short show, reservedSize;
            public IntPtr reservedBytes, input, output, error;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct ChildProcess
        {
            public IntPtr process, thread;
            public int processId, threadId;
        }

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr CreateDesktop(string name, string device, IntPtr devmode, uint flags, uint access, IntPtr security);
        [DllImport("user32.dll")] private static extern bool CloseDesktop(IntPtr desktop);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool CreateProcess(string app, StringBuilder command, IntPtr processAttrs,
            IntPtr threadAttrs, bool inheritHandles, int flags, IntPtr environment, string directory,
            ref StartupInfo startup, out ChildProcess child);
        [DllImport("kernel32.dll")] private static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);
        [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
        [DllImport("kernel32.dll")] private static extern bool TerminateProcess(IntPtr process, uint exitCode);
    }
}
