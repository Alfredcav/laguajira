@echo off
chcp 65001 > nul
cd /d "%~dp0"
echo Reiniciando TPV Local - La Guajira...

for /f "tokens=5" %%b in ('netstat -ano -p tcp ^| findstr /R "0\.0\.0\.0:3000 \|127\.0\.0\.1:3000 \|\[\:\:\]:3000 "') do (
  if not "%%b"=="0" (
    taskkill /F /PID %%b /FI "IMAGENAME eq node.exe" > nul 2>&1
  )
)

powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }" > nul 2>&1
timeout /t 1 /nobreak > nul

start /B "" cmd /c "timeout /t 2 /nobreak > nul && start "" http://localhost:3000"
node server.js
pause
