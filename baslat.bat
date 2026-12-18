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
if not exist "%ROOT%frontend\node_modules" (
    echo.
    echo Kurulum henüz yapılmamış! Lütfen önce kurulum.bat dosyasına çift tıklayın.
    echo.
    pause
    exit /b 1
)

echo Backend ve Frontend sunucuları başlatılıyor...
start "KamuDemirbas - Backend (8000)" cmd /k "chcp 65001 >nul && cd /d "%ROOT%backend" && .\.venv\Scripts\uvicorn.exe main:app --reload --port 8000"
start "KamuDemirbas - Frontend (5173)" cmd /k "chcp 65001 >nul && cd /d "%ROOT%frontend" && npm run dev"

echo Backend API hazır olana kadar bekleniyor (en fazla 10 saniye)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$deadline = (Get-Date).AddSeconds(10); while ((Get-Date) -lt $deadline) { try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://localhost:8000/api/health' -TimeoutSec 2; if ($r.StatusCode -eq 200) { break } } catch {} Start-Sleep -Milliseconds 500 }"

start "" "http://localhost:5173"

echo.
echo ========================================================================
echo   Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi Başlatıldı
echo ========================================================================
echo   Frontend       : http://localhost:5173
echo   Backend/Swagger: http://localhost:8000/docs
echo   Hazır Giriş    : Admin / 1234  (veya memur1 / 1234, izleyici1 / 1234)
echo.
echo   Kapatmak için açılan Backend ve Frontend terminal pencerelerini
echo   kapatmanız yeterlidir.
echo ========================================================================
echo.
pause
