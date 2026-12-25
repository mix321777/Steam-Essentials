# Steam Essentials Windows Helper

This required Windows companion app loads public GG.deals listings using Google Chrome on a separate Windows desktop and automatically updates the Steam Essentials extension from [GitHub Releases](https://github.com/mix321777/Steam-Essentials/releases/latest). It requires Google Chrome and Steam Essentials.

1. Exit Steam before upgrading. Extract the archive, open the extracted folder in PowerShell, and run `.\Install-Steam-Helper.ps1`.
2. The installer installs the helper, registers automatic startup when Steam opens, and extracts the extension to `%LocalAppData%\SteamEssentials\extension` (load that folder once in Extendium → **Load unpacked** to receive automatic updates).
3. Open **Steam Essentials Windows Helper.exe**, click **Copy code**, and paste it into **Settings → Windows Helper** in Steam. You can also toggle **Automatically update Steam Essentials extension from GitHub** in the same window.

The helper listens only on `127.0.0.1:47183` using your local pairing code, uses a temporary Chrome profile for public GG.deals pages, and never receives your GG.deals API key. Auto-updates only replace browser extension files in `%LocalAppData%\SteamEssentials\extension` (executables inside zip archives are rejected).

## Building from source

Compile with the Windows .NET Framework 4 compiler (`csc.exe`):

```powershell
C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /target:winexe /win32icon:SteamEssentials.ico `
  /out:"Steam Essentials Windows Helper.exe" `
  /reference:System.Windows.Forms.dll /reference:System.Drawing.dll /reference:System.Web.dll `
  /reference:System.Web.Extensions.dll /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll `
  WindowHelper.cs OfferServer.cs PrivateChrome.cs ExtensionUpdater.cs

C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe /target:winexe /win32icon:SteamEssentials.ico `
  /out:"Steam Essentials Startup Monitor.exe" SteamStartupMonitor.cs
```
