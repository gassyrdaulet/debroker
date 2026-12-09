@echo off
rem Stop the server listening on port 4242
powershell -NoProfile -Command "$p = Get-NetTCPConnection -LocalPort 4242 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique; if ($p) { $p | ForEach-Object { Stop-Process -Id $_ -Force; Write-Host ('Server stopped (PID ' + $_ + ')') } } else { Write-Host 'Server is not running' }"
pause
