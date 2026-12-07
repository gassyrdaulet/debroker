Set sh = CreateObject("WScript.Shell")
dir = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = dir
' 1) stop the old instance (whatever listens on port 4242), wait until done
sh.Run "cmd /c for /f ""tokens=5"" %p in ('netstat -ano ^| findstr "":4242 .*LISTENING""') do taskkill /f /pid %p", 0, True
WScript.Sleep 800
' 2) start a fresh one, fully hidden, log to server.log
sh.Run "cmd /c node index.js >> server.log 2>&1", 0, False
WScript.Sleep 2000
' 3) open the browser
sh.Run "http://localhost:4242"
