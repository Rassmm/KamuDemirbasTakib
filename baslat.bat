@echo off
chcp 65001 >nul
setlocal
title Kamu Demirbas Takip Sistemi - Baslatici
set "ROOT=%~dp0"

if not exist "%ROOT%backend\.venv\Scripts\uvicorn.exe" (
    echo.
    echo [HATA] Kurulum henuz yapilmamis! Lutfen once kurulum.bat dosyasina cift tiklayin.
    echo.
    pause
    exit /b 1
)
if not exist "%ROOT%backend\.env" (
    echo.
    echo [HATA] Kurulum henuz yapilmamis! Lutfen once kurulum.bat dosyasina cift tiklayin.
    echo.
    pause
    exit /b 1
)

set "USE_VITE=0"
where npm >nul 2>nul
if %ERRORLEVEL% EQU 0 (
    if exist "%ROOT%frontend\node_modules" (
        set "USE_VITE=1"
    )
)

if "%USE_VITE%"=="0" (
    if not exist "%ROOT%frontend\dist\index.html" (
        echo.
        echo [HATA] Frontend kurulumu bulunamadi! Lutfen once kurulum.bat dosyasina cift tiklayin.
        echo.
        pause
        exit /b 1
    )
)

echo Backend sunucusu baslatiliyor...
start "KamuDemirbas - Backend (8000)" /D "%ROOT%backend" cmd /k "chcp 65001 >nul && .\.venv\Scripts\uvicorn.exe main:app --reload --port 8000"

if "%USE_VITE%"=="1" (
    echo Frontend gelistirme sunucusu baslatiliyor...
    start "KamuDemirbas - Frontend (5173)" /D "%ROOT%frontend" cmd /k "chcp 65001 >nul && npm run dev"
    set "TARGET_URL=http://localhost:5173"
) else (
    echo Hazir derlenmis arayuz dogrudan FastAPI uzerinden sunuluyor ^(Node.js gerekmez^)...
    set "TARGET_URL=http://localhost:8000"
)

echo Backend API hazir olana kadar bekleniyor (en fazla 10 saniye)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$deadline = (Get-Date).AddSeconds(10); while ((Get-Date) -lt $deadline) { try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:8000/api/health' -TimeoutSec 2; if ($r.StatusCode -eq 200) { break } } catch {} Start-Sleep -Milliseconds 500 }"

start "" "%TARGET_URL%"

echo.
echo ========================================================================
echo   Kamu Kurumu Demirbas ve Zimmet Takip Sistemi Baslatildi
echo ========================================================================
echo   Uygulama Arayuzu : %TARGET_URL%
echo   Tek Port Arayuz  : http://localhost:8000
echo   Backend / Swagger: http://localhost:8000/docs
echo   Hazir Giris      : Admin / 1234  (veya memur1 / 1234, izleyici1 / 1234)
echo.
echo   Kapatmak icin acilan terminal pencerelerini kapatmaniz yeterlidir.
echo ========================================================================
echo.
pause
