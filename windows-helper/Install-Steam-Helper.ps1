[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
if (!$PSScriptRoot) { throw 'Run this .ps1 file from the extracted archive.' }
$folder = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'SteamDealPanel'
$extFolder = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'SteamEssentials\extension'
$binary = 'Steam Essentials Windows Helper.exe'
$previousBinary = 'Steam Deal Panel Window Helper.exe'
$monitor = 'Steam Essentials Startup Monitor.exe'
$watcher = 'Watch-Steam.vbs'
foreach ($name in $binary, $monitor, $watcher) {
    if (!(Test-Path -LiteralPath (Join-Path $PSScriptRoot $name) -PathType Leaf)) { throw "Missing $name. Extract the whole archive first." }
}
New-Item -ItemType Directory -Path $folder -Force | Out-Null
$startupMonitor = Join-Path $folder $monitor
$previousPath = Join-Path $folder $previousBinary
$binaryPath = Join-Path $folder $binary
$running = Get-Process -Name ([IO.Path]::GetFileNameWithoutExtension($previousBinary)), ([IO.Path]::GetFileNameWithoutExtension($binary)) -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -in $previousPath, $binaryPath }
if ($running) { throw 'Exit Steam before updating the helper, then run the installer again.' }
Get-Process -Name ([IO.Path]::GetFileNameWithoutExtension($monitor)) -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -eq $startupMonitor } |
    ForEach-Object { Stop-Process -InputObject $_; $_.WaitForExit(5000) | Out-Null }
foreach ($name in $binary, $monitor, $watcher) {
    Copy-Item -LiteralPath (Join-Path $PSScriptRoot $name) -Destination (Join-Path $folder $name) -Force
}
$startupFolder = [Environment]::GetFolderPath('Startup')
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut((Join-Path $startupFolder 'Steam Essentials Startup Monitor.lnk'))
$shortcut.TargetPath = $startupMonitor
$shortcut.WorkingDirectory = $folder
$shortcut.IconLocation = $startupMonitor + ',0'
$shortcut.Save()

Start-Process -FilePath $startupMonitor -WindowStyle Hidden
if (Test-Path -LiteralPath $previousPath -PathType Leaf) {
    Remove-Item -LiteralPath $previousPath
}

# Install or refresh the extension into %LocalAppData%\SteamEssentials\extension for automatic updates
$localZip = Get-ChildItem -LiteralPath $PSScriptRoot -Filter 'Steam-Essentials-*.zip' -File -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -notlike '*Windows-Helper*' } | Select-Object -First 1
if (-not $localZip) {
    $parentZip = Get-ChildItem -LiteralPath (Split-Path $PSScriptRoot -Parent) -Filter 'Steam-Essentials-*.zip' -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -notlike '*Windows-Helper*' } | Select-Object -First 1
    if ($parentZip) { $localZip = $parentZip }
}
Add-Type -AssemblyName System.IO.Compression.FileSystem
$tempZip = $null
if (-not $localZip) {
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
        $rel = Invoke-RestMethod -Uri 'https://api.github.com/repos/mix321777/Steam-Essentials/releases/latest' -Headers @{ 'User-Agent' = 'Steam-Essentials-Installer/1.0' } -TimeoutSec 15
        $asset = $rel.assets | Where-Object { $_.name -match '^Steam-Essentials-[0-9.]+\.zip$' } | Select-Object -First 1
        if ($asset) {
            $tempZip = Join-Path $env:TEMP ('steam-essentials-' + [guid]::NewGuid().ToString('N') + '.zip')
            Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $tempZip -UseBasicParsing -TimeoutSec 30
            $localZip = Get-Item -LiteralPath $tempZip
        }
    } catch {
        Write-Warning "Could not download the latest extension archive automatically: $_"
    }
}
if ($localZip) {
    if (Test-Path -LiteralPath $extFolder) { Remove-Item -LiteralPath $extFolder -Recurse -Force }
    New-Item -ItemType Directory -Path $extFolder -Force | Out-Null
    [System.IO.Compression.ZipFile]::ExtractToDirectory($localZip.FullName, $extFolder)
    if ($tempZip -and (Test-Path -LiteralPath $tempZip)) { Remove-Item -LiteralPath $tempZip -Force }
    Write-Output "Extension installed to: $extFolder"
    Write-Output "Load this folder in Steam (Extendium -> Load unpacked) to receive automatic updates."
}
Write-Output 'Steam Essentials Windows Helper is installed. It runs automatically when Steam is open.'
