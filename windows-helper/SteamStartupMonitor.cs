using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Threading;

[assembly: AssemblyTitle("Steam Essentials Startup Monitor")]
[assembly: AssemblyProduct("Steam Essentials")]

internal static class SteamStartupMonitor
{
    private static void Main()
    {
        using (var instance = new Mutex(false, @"Local\SteamEssentialsStartupMonitor"))
        {
            try { if (!instance.WaitOne(0)) return; }
            catch (AbandonedMutexException) { }

            var helperPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Steam Essentials Windows Helper.exe");
            int session;
            using (var current = Process.GetCurrentProcess()) session = current.SessionId;

            while (File.Exists(helperPath))
            {
                try
                {
                    if (IsRunning("steam", session) && !IsRunning("Steam Essentials Windows Helper", session))
                    {
                        using (Process.Start(new ProcessStartInfo(helperPath, "--steam-session")
                        {
                            UseShellExecute = false,
                            CreateNoWindow = true
                        })) { }
                    }
                }
                catch (System.ComponentModel.Win32Exception error) { Trace.TraceError(error.Message); }
                Thread.Sleep(2000);
            }
            instance.ReleaseMutex();
        }
    }

    private static bool IsRunning(string processName, int session)
    {
        var processes = Process.GetProcessesByName(processName);
        try
        {
            foreach (var process in processes)
            {
                try { if (!process.HasExited && process.SessionId == session) return true; }
                catch (InvalidOperationException) { }
                catch (System.ComponentModel.Win32Exception) { }
            }
            return false;
        }
        finally
        {
            foreach (var process in processes) process.Dispose();
        }
    }
}
