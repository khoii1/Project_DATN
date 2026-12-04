@echo off
chcp 65001 >nul
title Khoi dong Ung dung Mobile React Native - Expo Go (Nong Nghiep Thong Minh)
cd /d "%~dp0mobile"
set EXPO_PUBLIC_API_URL=https://smart-agriculture-api-khoi-g9dza0c9aqdsebdj.eastasia-01.azurewebsites.net
echo ====================================================================
echo   UNG DUNG DI DONG NONG NGHIEP THONG MINH (REACT NATIVE + EXPO GO)
echo   - May chu Cloud mac dinh: %EXPO_PUBLIC_API_URL%
echo   - Quet ma QR ben duoi bang ung dung Expo Go tren Android / iPhone
echo   - Hoac nhan phim "w" trong cua so nay de mo giao dien Mobile tren Web
echo ====================================================================
npx expo start
pause
