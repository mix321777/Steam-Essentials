using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace SteamDealPanel.WindowHelper
{
    internal static class ExtensionUpdater
    {
        internal const string RepoOwner = "mix321777";
        internal const string RepoName = "Steam-Essentials";
        private const string LatestReleaseApi = "https://api.github.com/repos/" + RepoOwner + "/" + RepoName + "/releases/latest";
        private const long MaxArchiveBytes = 25 * 1024 * 1024;
        private static readonly TimeSpan CheckCooldown = TimeSpan.FromHours(6);

        private static readonly HashSet<string> BlockedExtensions = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            ".exe", ".dll", ".bat", ".cmd", ".ps1", ".vbs", ".vbe", ".js.exe", ".scr", ".com", ".msi", ".pif", ".hta"
        };

        internal static string HelperDataDir
        {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SteamDealPanel"); }
        }

        internal static string ExtensionDir
        {
            get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "SteamEssentials", "extension"); }
        }

        private static string DisabledFlagPath
        {
            get { return Path.Combine(HelperDataDir, "auto-update.disabled"); }
        }

        private static string LastCheckPath
        {
            get { return Path.Combine(HelperDataDir, "last-update-check.txt"); }
        }

        internal static bool IsEnabled()
        {
            return !File.Exists(DisabledFlagPath);
        }

        internal static void SetEnabled(bool enabled)
        {
            try
            {
                Directory.CreateDirectory(HelperDataDir);
                if (enabled)
                {
                    if (File.Exists(DisabledFlagPath)) File.Delete(DisabledFlagPath);
                }
                else
                {
                    File.WriteAllText(DisabledFlagPath, "disabled", Encoding.ASCII);
                }
            }
            catch (Exception error)
            {
                Trace.TraceError("Auto-update toggle failed: " + error.Message);
            }
        }

        internal static void CheckInBackground()
        {
            if (!IsEnabled()) return;
            Task.Run(() =>
            {
                try { CheckAndUpdate(); }
                catch (Exception error) { Trace.TraceError("Extension auto-update error: " + error.Message); }
            });
        }

        private static bool ShouldCheckNow()
        {
            try
            {
                if (!File.Exists(LastCheckPath)) return true;
                long ticks;
                if (long.TryParse(File.ReadAllText(LastCheckPath).Trim(), out ticks))
                {
                    var last = new DateTime(ticks, DateTimeKind.Utc);
                    if (DateTime.UtcNow - last < CheckCooldown) return false;
                }
            }
            catch { }
            return true;
        }

        private static void RecordCheckTime()
        {
            try
            {
                Directory.CreateDirectory(HelperDataDir);
                File.WriteAllText(LastCheckPath, DateTime.UtcNow.Ticks.ToString(), Encoding.ASCII);
            }
            catch { }
        }

        private static Version ReadInstalledVersion(string dir)
        {
            var manifestPath = Path.Combine(dir, "manifest.json");
            if (!File.Exists(manifestPath)) return null;
            var json = File.ReadAllText(manifestPath, Encoding.UTF8);
            var match = Regex.Match(json, "\"version\"\\s*:\\s*\"([0-9]+(?:\\.[0-9]+){1,3})\"");
            Version parsed;
            return match.Success && Version.TryParse(match.Groups[1].Value, out parsed) ? parsed : null;
        }

        private static Version ParseTagVersion(string tag)
        {
            if (string.IsNullOrWhiteSpace(tag)) return null;
            var cleaned = tag.Trim().TrimStart('v', 'V');
            var match = Regex.Match(cleaned, "\\A([0-9]+(?:\\.[0-9]+){1,3})");
            Version parsed;
            return match.Success && Version.TryParse(match.Groups[1].Value, out parsed) ? parsed : null;
        }

        private static void CheckAndUpdate()
        {
            if (!Directory.Exists(ExtensionDir)) return;
            var currentVersion = ReadInstalledVersion(ExtensionDir);
            if (currentVersion == null) return;
            if (!ShouldCheckNow()) return;
            RecordCheckTime();

            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            string payload;
            using (var client = new WebClient())
            {
                client.Encoding = Encoding.UTF8;
                client.Headers.Add(HttpRequestHeader.UserAgent, "Steam-Essentials-Windows-Helper/1.0");
                client.Headers.Add(HttpRequestHeader.Accept, "application/vnd.github+json");
                payload = client.DownloadString(LatestReleaseApi);
            }

            var serializer = new JavaScriptSerializer { MaxJsonLength = 4 * 1024 * 1024 };
            var release = serializer.Deserialize<Dictionary<string, object>>(payload);
            if (release == null) return;

            object tagObj;
            if (!release.TryGetValue("tag_name", out tagObj)) return;
            var remoteVersion = ParseTagVersion(tagObj as string);
            if (remoteVersion == null || remoteVersion <= currentVersion) return;

            object assetsObj;
            if (!release.TryGetValue("assets", out assetsObj)) return;
            var assets = assetsObj as ArrayList;
            if (assets == null) return;

            string downloadUrl = null;
            foreach (var item in assets)
            {
                var asset = item as Dictionary<string, object>;
                if (asset == null) continue;
                object nameObj, urlObj, sizeObj;
                if (!asset.TryGetValue("name", out nameObj) || !asset.TryGetValue("browser_download_url", out urlObj)) continue;
                var name = nameObj as string ?? "";
                var url = urlObj as string ?? "";
                if (!Regex.IsMatch(name, @"\ASteam-Essentials-[0-9.]+\.zip\z", RegexOptions.IgnoreCase)) continue;
                if (asset.TryGetValue("size", out sizeObj) && Convert.ToInt64(sizeObj) > MaxArchiveBytes) continue;
                Uri uri;
                if (!Uri.TryCreate(url, UriKind.Absolute, out uri) || uri.Scheme != Uri.UriSchemeHttps) continue;
                if (!uri.Host.Equals("github.com", StringComparison.OrdinalIgnoreCase) &&
                    !uri.Host.EndsWith(".githubusercontent.com", StringComparison.OrdinalIgnoreCase)) continue;
                downloadUrl = uri.AbsoluteUri;
                break;
            }
            if (downloadUrl == null) return;

            var parentDir = Path.GetDirectoryName(ExtensionDir);
            Directory.CreateDirectory(parentDir);
            var tempZip = Path.Combine(parentDir, "update-" + Guid.NewGuid().ToString("N") + ".zip");
            var stageDir = Path.Combine(parentDir, "stage-" + Guid.NewGuid().ToString("N"));
            var backupDir = Path.Combine(parentDir, "backup-" + Guid.NewGuid().ToString("N"));

            try
            {
                using (var client = new WebClient())
                {
                    client.Headers.Add(HttpRequestHeader.UserAgent, "Steam-Essentials-Windows-Helper/1.0");
                    client.DownloadFile(downloadUrl, tempZip);
                }

                var zipInfo = new FileInfo(tempZip);
                if (!zipInfo.Exists || zipInfo.Length == 0 || zipInfo.Length > MaxArchiveBytes) return;

                Directory.CreateDirectory(stageDir);
                var fullStageRoot = Path.GetFullPath(stageDir);
                if (!fullStageRoot.EndsWith(Path.DirectorySeparatorChar.ToString())) fullStageRoot += Path.DirectorySeparatorChar;

                using (var archive = ZipFile.OpenRead(tempZip))
                {
                    foreach (var entry in archive.Entries)
                    {
                        var normalized = entry.FullName.Replace('/', Path.DirectorySeparatorChar);
                        var destPath = Path.GetFullPath(Path.Combine(stageDir, normalized));
                        if (!destPath.StartsWith(fullStageRoot, StringComparison.OrdinalIgnoreCase))
                        {
                            throw new InvalidDataException("Archive contains unsafe path: " + entry.FullName);
                        }
                        if (string.IsNullOrEmpty(entry.Name))
                        {
                            Directory.CreateDirectory(destPath);
                            continue;
                        }
                        var ext = Path.GetExtension(entry.Name);
                        if (BlockedExtensions.Contains(ext))
                        {
                            throw new InvalidDataException("Archive contains disallowed executable file: " + entry.Name);
                        }
                        Directory.CreateDirectory(Path.GetDirectoryName(destPath));
                        entry.ExtractToFile(destPath, true);
                    }
                }

                var stagedVersion = ReadInstalledVersion(stageDir);
                if (stagedVersion == null || stagedVersion <= currentVersion) return;

                Directory.Move(ExtensionDir, backupDir);
                try
                {
                    Directory.Move(stageDir, ExtensionDir);
                }
                catch
                {
                    if (!Directory.Exists(ExtensionDir) && Directory.Exists(backupDir))
                    {
                        Directory.Move(backupDir, ExtensionDir);
                    }
                    throw;
                }
            }
            finally
            {
                try { if (File.Exists(tempZip)) File.Delete(tempZip); } catch { }
                try { if (Directory.Exists(stageDir)) Directory.Delete(stageDir, true); } catch { }
                try { if (Directory.Exists(backupDir)) Directory.Delete(backupDir, true); } catch { }
            }
        }
    }
}
