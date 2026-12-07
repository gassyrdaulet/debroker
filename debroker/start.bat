@echo off
title Finance server
cd /d "%~dp0"
rem Open the browser two seconds after the server starts
start "" cmd /c "timeout /t 2 >nul & start http://localhost:4242"
node index.js
pause
