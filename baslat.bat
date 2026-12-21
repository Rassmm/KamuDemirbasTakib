@echo off
chcp 65001 >nul
setlocal
title Kamu Demirbas Takip Sistemi - Baslatici
set "ROOT=%~dp0"

if not exist "%ROOT%backend\.venv\Scripts\uvicorn.exe" (
    echo.
    echo Kurulum henüz yapılmamış! Lütfen önce kurulum.bat dosyasına çift tıklayın.
    echo.
    pause
    exit /b 1
)
if not exist "%ROOT%backend\.env" (
    echo.
    echo Kurulum henüz yapılmamış! Lütfen önce kurulum.bat dosyasına çift tıklayın.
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
        echo Frontend kurulumu bulunamadı! Lütfen önce kurulum.bat dosyasına çift tıklayın.
        echo.
        pause
        exit /b 1
    )
)

echo Backend sunucusu başlatılıyor...
start "KamuDemirbas - Backend (8000)" cmd /k "chcp 65001 >nul && cd /d "%ROOT%backend" && .\.venv\Scripts\uvicorn.exe main:app --reload --port 8000"

if "%USE_VITE%"=="1" (
    echo Frontend geliştirme sunucusu başlatılıyor...
    start "KamuDemirbas - Frontend (5173)" cmd /k "chcp 65001 >nul && cd /d "%ROOT%frontend" && npm run dev"
    set "TARGET_URL=http://localhost:5173"
) else (
    echo Hazır derlenmiş arayüz doğrudan FastAPI üzerinden sunuluyor ^(Node.js gerekmez^)...
    set "TARGET_URL=http://localhost:8000"
)

echo Backend API hazır olana kadar bekleniyor (en fazla 10 saniye)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$deadline = (Get-Date).AddSeconds(10); while ((Get-Date) -lt $deadline) { try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:8000/api/health' -TimeoutSec 2; if ($r.StatusCode -eq 200) { break } } catch {} Start-Sleep -Milliseconds 500 }"

start "" "%TARGET_URL%"

echo.
echo ========================================================================
echo   Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi Başlatıldı
echo ========================================================================
echo   Uygulama Arayüzü : %TARGET_URL%
echo   Tek Port Arayüz  : http://localhost:8000
echo   Backend / Swagger: http://localhost:8000/docs
echo   Hazır Giriş      : Admin / 1234  (veya memur1 / 1234, izleyici1 / 1234)
echo.
echo   Kapatmak için açılan terminal pencerelerini kapatmanız yeterlidir.
echo ========================================================================
echo.
pause
