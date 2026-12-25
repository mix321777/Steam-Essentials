Option Explicit
Dim shell, fs, monitor
Set shell = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
monitor = fs.BuildPath(fs.GetParentFolderName(WScript.ScriptFullName), "Steam Essentials Startup Monitor.exe")
If fs.FileExists(monitor) Then shell.Run """" & monitor & """", 0, False
