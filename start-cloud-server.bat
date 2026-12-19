@echo off
chcp 65001 >nul
title Smart Agriculture - Local Server + Cloudflare Tunnel (api.nongnghiepthongminh.me)
echo ====================================================================
echo   SMART AGRICULTURE - MAY CHU LOCAL CO DINH (SQL SERVER + TUNNEL)
echo   - CSDL: Microsoft SQL Server (localhost:1433 / smart_agriculture)
echo   - MQTT: EMQX Cloud TLS (8883)
echo   - API Co dinh: https://api.nongnghiepthongminh.me/api
echo   - Giu cua so nay MO khi dang demo Website / Mobile!
echo ====================================================================
echo.

if not exist "%~dp0cloudflared-token.local.txt" (
  echo [LOI] Khong tim thay file cloudflared-token.local.txt!
  pause
  exit /b 1
)

set /p CF_TOKEN=<"%~dp0cloudflared-token.local.txt"

echo [1/2] Khoi dong Backend API tren cong 5000...
start "SmartAgri Backend API" /D "%~dp0backend" cmd /k "node dist/server.js"

timeout /t 4 /nobreak >nul

echo [2/2] Ket noi Cloudflare Tunnel co dinh (https://api.nongnghiepthongminh.me)...
echo.
set "CF_BIN=cloudflared"
where cloudflared >nul 2>&1
if errorlevel 1 (
  if exist "C:\Program Files (x86)\cloudflared\cloudflared.exe" set "CF_BIN=C:\Program Files (x86)\cloudflared\cloudflared.exe"
  if exist "C:\Program Files\cloudflared\cloudflared.exe" set "CF_BIN=C:\Program Files\cloudflared\cloudflared.exe"
)
"%CF_BIN%" tunnel --protocol http2 run --token "%CF_TOKEN%"
pause
