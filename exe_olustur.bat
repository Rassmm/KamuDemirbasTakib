@echo off
chcp 65001 >nul
title KamuDemirbasTakip.exe - Tek Dosya EXE Olusturucu
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0exe_olustur.ps1"
echo.
pause
