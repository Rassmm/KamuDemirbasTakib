@echo off
chcp 65001 >nul
title Kamu Demirbas Takip Sistemi - Otomatik Kurulum
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0kurulum.ps1"
if %ERRORLEVEL% EQU 0 (
    echo.
    echo [BASARILI] Kurulum islemi tamamlandi.
) else (
    echo.
    echo [HATA] Kurulum sirasinda bir hata olustu. Lutfen yukaridaki ciktilari kontrol ediniz.
)
echo.
pause
