using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web;
using System.Web.Script.Serialization;

namespace SteamDealPanel.WindowHelper
{
    internal sealed class OfferServer : IDisposable
    {
        internal const int Port = 47183;
        private readonly string authorization;
        private readonly TcpListener server;
        private readonly int port;
        private readonly object browserGate = new object();
        private volatile PrivateChrome browser;
        private volatile bool stopped;

        internal OfferServer(string code, int port = Port)
        {
            this.port = port;
            server = new TcpListener(IPAddress.Loopback, port);
            authorization = "Bearer " + code;
            server.ExclusiveAddressUse = true;
            server.Start(8);
            Task.Run((Func<Task>)Listen);
        }

        private async Task Listen()
        {
            while (!stopped)
            {
                TcpClient client;
                try { client = await server.AcceptTcpClientAsync(); }
                catch (SocketException) { if (stopped) return; throw; }
                catch (ObjectDisposedException) { return; }
                ThreadPool.QueueUserWorkItem(delegate { Serve(client); });
            }
        }

        private void Serve(TcpClient client)
        {
            using (client)
            {
                try
                {
                    client.ReceiveTimeout = 2500;
                    client.SendTimeout = 4000;
                    client.NoDelay = true;
                    using (var stream = client.GetStream()) Respond(stream);
                }
                catch (IOException) {}
                catch (SocketException) {}
            }
        }

        private void Respond(NetworkStream stream)
        {
            var lines = ReadHeaders(stream);
            if (lines == null || lines.Length == 0) return;
            var request = lines[0].Split(' ');
            if (request.Length != 3 || request[2] != "HTTP/1.1") return;
            var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            foreach (var line in lines)
            {
                var colon = line.IndexOf(':');
                if (colon > 0) headers[line.Substring(0, colon)] = line.Substring(colon + 1).Trim();
            }
            string host, origin;
            if (!headers.TryGetValue("Host", out host) || host != "127.0.0.1:" + port) return;
            headers.TryGetValue("Origin", out origin);
            if (origin != null && !Regex.IsMatch(origin, @"\Achrome-extension://[a-p]{32}\z")) return;
            Uri address;
            if (!request[1].StartsWith("/offer-page/?", StringComparison.Ordinal) ||
                !Uri.TryCreate("http://127.0.0.1:" + port + request[1], UriKind.Absolute, out address)) return;
            if (request[0] == "OPTIONS" && origin != null)
            {
                Write(stream, "204 No Content", origin, "");
                return;
            }
            string token;
            if (request[0] != "POST" || !headers.TryGetValue("Authorization", out token) || !String.Equals(token, authorization, StringComparison.Ordinal))
            {
                Write(stream, "401 Unauthorized", origin, "");
                return;
            }
            var query = HttpUtility.ParseQueryString(address.Query);
            var region = query["region"];
            var path = query["path"];
            if (!Regex.IsMatch(region ?? "", @"\A[a-z]{2}\z") ||
                !Regex.IsMatch(path ?? "", @"\A(?:game|pack|dlc)/[a-z0-9-]{1,160}\z"))
            {
                Write(stream, "400 Bad Request", origin, "");
                return;
            }

            if (!Monitor.TryEnter(browserGate, 4000))
            {
                Write(stream, "429 Too Many Requests", origin, "");
                return;
            }
            var streaming = query["progress"] == "1";
            Action<string> report = null;
            string html;
            try
            {
                if (streaming)
                {
                    WriteHeaders(stream, "200 OK", origin, "application/x-ndjson", null);
                    report = stage =>
                    {
                        try { WriteBody(stream, "{\"stage\":\"" + stage + "\"}\n"); }
                        catch (IOException) { }
                        catch (SocketException) { }
                    };
                }
                var game = new Uri("https://gg.deals/" + region + "/" + path + "/");
                var expand = query["expand"] == "1";
                html = TryReadOffers(game, expand, 9, report);
                if (html == null && !stopped)
                {
                    if (report != null) report("retrying");
                    html = TryReadOffers(game, expand, 12, report);
                }
            }
            finally { Monitor.Exit(browserGate); }
            if (!streaming && html == null)
            {
                Write(stream, "503 Service Unavailable", origin, "");
                return;
            }
            var serializer = new JavaScriptSerializer { MaxJsonLength = 10000000 };
            var body = serializer.Serialize(new { html });
            if (streaming) WriteBody(stream, body + "\n");
            else Write(stream, "200 OK", origin, body);
        }

        private string TryReadOffers(Uri game, bool expand, int seconds, Action<string> report)
        {
            if (stopped) return null;
            try
            {
                if (browser == null)
                {
                    if (report != null) report("preparing");
                    browser = new PrivateChrome();
                }
                if (!stopped)
                {
                    var html = browser.ReadOffers(game, expand, seconds, report);
                    if (html != null) return html;
                }
            }
            catch (Exception) { }
            if (browser != null) browser.Dispose();
            browser = null;
            return null;
        }

        private static string[] ReadHeaders(NetworkStream stream)
        {
            var buffer = new byte[4096];
            for (int i = 0; i < buffer.Length; i++)
            {
                int value = stream.ReadByte();
                if (value < 0) return null;
                buffer[i] = (byte)value;
                if (i >= 3 && buffer[i] == 10 && buffer[i - 1] == 13 && buffer[i - 2] == 10 && buffer[i - 3] == 13)
                    return Encoding.ASCII.GetString(buffer, 0, i - 3).Split(new[] { "\r\n" }, StringSplitOptions.None);
            }
            return null;
        }

        private static void Write(NetworkStream stream, string status, string origin, string body)
        {
            var content = Encoding.UTF8.GetBytes(body);
            WriteHeaders(stream, status, origin, "application/json", content.Length);
            if (content.Length > 0) stream.Write(content, 0, content.Length);
        }

        private static void WriteBody(NetworkStream stream, string body)
        {
            var content = Encoding.UTF8.GetBytes(body);
            stream.Write(content, 0, content.Length);
        }

        private static void WriteHeaders(NetworkStream stream, string status, string origin, string contentType, int? length)
        {
            var headers = "HTTP/1.1 " + status + "\r\nConnection: close\r\nCache-Control: no-store\r\n" +
                "Content-Type: " + contentType + "; charset=utf-8\r\n";
            if (length.HasValue) headers += "Content-Length: " + length.Value + "\r\n";
            if (origin != null)
                headers += "Access-Control-Allow-Origin: " + origin + "\r\nVary: Origin\r\n" +
                    "Access-Control-Allow-Methods: POST, OPTIONS\r\nAccess-Control-Allow-Headers: Authorization\r\n" +
                    "Access-Control-Allow-Private-Network: true\r\n";
            var prefix = Encoding.ASCII.GetBytes(headers + "\r\n");
            stream.Write(prefix, 0, prefix.Length);
        }

        public void Dispose()
        {
            stopped = true;
            server.Stop();
            // Leaving via the tray closes the private browser even during an offer lookup.
            var active = browser;
            if (active != null) active.Cancel();
            lock (browserGate)
            {
                if (browser != null) browser.Dispose();
                browser = null;
            }
        }
    }
}
