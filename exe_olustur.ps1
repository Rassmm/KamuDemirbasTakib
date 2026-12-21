[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "========================================================================" -ForegroundColor Cyan
Write-Host "  KamuDemirbasTakip.exe - Tek Dosya Tasinabilir EXE Olusturucu" -ForegroundColor Cyan
Write-Host "========================================================================" -ForegroundColor Cyan

$VenvPython = Join-Path $ProjectRoot "backend\.venv\Scripts\python.exe"
if (-not (Test-Path $VenvPython)) {
    Write-Host "[HATA] backend\.venv bulunamadı. Lütfen önce kurulum.bat çalıştırın." -ForegroundColor Red
    exit 1
}

# 1) Node.js varsa frontend/dist derlemesini guncelle
$FrontendDir = Join-Path $ProjectRoot "frontend"
$FrontendDistIndex = Join-Path $FrontendDir "dist\index.html"
$npmInfo = Get-Command npm.cmd -ErrorAction SilentlyContinue
if ($null -eq $npmInfo) { $npmInfo = Get-Command npm -ErrorAction SilentlyContinue }

if ($null -ne $npmInfo -and (Test-Path (Join-Path $FrontendDir "node_modules"))) {
    Write-Host "`n==> Adım 1/3: React arayüzü (frontend\dist) derleniyor..." -ForegroundColor Cyan
    Push-Location $FrontendDir
    try {
        & $npmInfo.Source run build
        if ($LASTEXITCODE -ne 0) { throw "npm run build başarısız oldu." }
    }
    finally {
        Pop-Location
    }
}
elseif (-not (Test-Path $FrontendDistIndex)) {
    Write-Host "[HATA] frontend\dist\index.html bulunamadı ve npm kurulu değil." -ForegroundColor Red
    exit 1
}
else {
    Write-Host "`n==> Adım 1/3: Mevcut hazır frontend\dist derlemesi kullanılıyor." -ForegroundColor Cyan
}

# 2) PyInstaller kontrolu / kurulumu
Write-Host "`n==> Adım 2/3: PyInstaller kontrol ediliyor..." -ForegroundColor Cyan
$prevEap = $ErrorActionPreference
$ErrorActionPreference = "Continue"
try {
    & $VenvPython -m PyInstaller --version >$null 2>&1
    $pyiCheck = $LASTEXITCODE
}
finally {
    $ErrorActionPreference = $prevEap
}
if ($pyiCheck -ne 0) {
    Write-Host "PyInstaller kuruluyor..."
    & $VenvPython -m pip install pyinstaller
    if ($LASTEXITCODE -ne 0) { throw "PyInstaller kurulamadı." }
}

# 3) Tek dosya .exe derlemesi
Write-Host "`n==> Adım 3/3: KamuDemirbasTakip.exe paketleniyor (PyInstaller)..." -ForegroundColor Cyan
$BuildTempDir = Join-Path $env:TEMP "kdt_pyinstaller_build"
$DistTempDir = Join-Path $env:TEMP "kdt_pyinstaller_dist"
$SpecPath = Join-Path $ProjectRoot "KamuDemirbasTakip.spec"
$TargetExe = Join-Path $ProjectRoot "KamuDemirbasTakip.exe"

if (Test-Path $BuildTempDir) { Remove-Item -Recurse -Force $BuildTempDir }
if (Test-Path $DistTempDir) { Remove-Item -Recurse -Force $DistTempDir }

& $VenvPython -m PyInstaller --noconfirm --clean --workpath $BuildTempDir --distpath $DistTempDir $SpecPath
if ($LASTEXITCODE -ne 0) {
    throw "PyInstaller derlemesi başarısız oldu."
}

$BuiltExe = Join-Path $DistTempDir "KamuDemirbasTakip.exe"
if (-not (Test-Path $BuiltExe)) {
    throw "Derlenen KamuDemirbasTakip.exe bulunamadı."
}

Copy-Item -Path $BuiltExe -Destination $TargetExe -Force
Remove-Item -Recurse -Force $BuildTempDir -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force $DistTempDir -ErrorAction SilentlyContinue

$ExeSizeMb = [Math]::Round(((Get-Item $TargetExe).Length / 1MB), 2)
Write-Host ""
Write-Host "========================================================================" -ForegroundColor Green
Write-Host "  TEK DOSYA EXE BASARIYLA OLUSTURULDU!" -ForegroundColor Green
Write-Host "========================================================================" -ForegroundColor Green
Write-Host ("  Dosya Yolu : " + $TargetExe) -ForegroundColor White
Write-Host ("  Boyut      : " + $ExeSizeMb + " MB") -ForegroundColor White
Write-Host "  Özellik    : Python veya Node.js kurulu olmayan bilgisayarlarda" -ForegroundColor White
Write-Host "               çift tıklamayla doğrudan çalışır!" -ForegroundColor White
Write-Host "========================================================================" -ForegroundColor Green
