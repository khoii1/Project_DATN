@echo off
chcp 65001 >nul
title Smart Agriculture - Dung May Chu Cloud Local
echo ====================================================================
echo   DANG DUNG SMART AGRICULTURE BACKEND (CONG 5000) VA CLOUDFLARE TUNNEL
echo ====================================================================
echo.

echo [1/2] Dang dung Cloudflare Tunnel (cloudflared.exe)...
taskkill /F /IM cloudflared.exe >nul 2>&1
if errorlevel 1 (
  echo      - Khong co tien trinh cloudflared nao dang chay.
) else (
  echo      - Da dung cloudflared thanh cong.
)

echo [2/2] Dang dung Backend API tren cong 5000...
set "FOUND_PID="
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":5000 " ^| findstr "LISTENING"') do (
  set "FOUND_PID=%%a"
  taskkill /F /PID %%a >nul 2>&1
  echo      - Da dung Backend API ^(PID %%a^).
)
if not defined FOUND_PID (
  echo      - Khong co tien trinh nao dang chiem cong 5000.
)

echo.
echo [HOAN TAT] Da dung toan bo May chu Backend va Cloudflare Tunnel.
pause
