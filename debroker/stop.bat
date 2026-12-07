@echo off
rem Stop the server listening on port 4242
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":4242 .*LISTENING"') do taskkill /f /pid %%p
pause
