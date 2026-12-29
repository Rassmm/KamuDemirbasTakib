param([switch]$SkipDbPrompt)

[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path

function Write-Step {
    param([string]$Message)
    Write-Host ""
    Write-Host ("==> " + $Message) -ForegroundColor Cyan
}

function Write-Ok {
    param([string]$Message)
    Write-Host ("[OK] " + $Message) -ForegroundColor Green
}

function Write-Warn {
    param([string]$Message)
    Write-Host ("[UYARI] " + $Message) -ForegroundColor Yellow
}

function Write-Err {
    param([string]$Message)
    Write-Host ("[HATA] " + $Message) -ForegroundColor Red
}

function Get-BooleanText {
    param([string]$Value, [string]$DefaultVal)
    if ([string]::IsNullOrWhiteSpace($Value)) {
        return $DefaultVal
    }
    $lower = $Value.Trim().ToLowerInvariant()
    if ($lower -eq "yes" -or $lower -eq "true" -or $lower -eq "1" -or $lower -eq "on") {
        return "yes"
    }
    return "no"
}

function Read-DotEnvFile {
    param([string]$Path)
    $map = @{}
    $lines = [System.IO.File]::ReadAllLines($Path, [System.Text.Encoding]::UTF8)
    foreach ($rawLine in $lines) {
        $line = $rawLine.Trim()
        if ($line -eq "" -or $line.StartsWith("#")) {
            continue
        }
        $parts = $line -split '=', 2
        if ($parts.Length -eq 2) {
            $k = $parts[0].Trim()
            $v = $parts[1].Trim()
            $map[$k] = $v
        }
    }
    return $map
}

function Invoke-DbHelper {
    param(
        [string]$PythonExe,
        [string]$HelperPath,
        [string]$Action,
        [hashtable]$EnvValues
    )

    $keys = @(
        "KDT_ACTION", "KDT_DB_DRIVER", "KDT_DB_SERVER", "KDT_DB_DATABASE",
        "KDT_DB_TRUSTED", "KDT_DB_USER", "KDT_DB_PASS", "KDT_DB_ENCRYPT",
        "KDT_DB_TRUST_CERT", "KDT_DB_TIMEOUT", "KDT_SQL_DIR", "KDT_SQL_DROP"
    )
    $saved = @{}
    foreach ($k in $keys) {
        $saved[$k] = [System.Environment]::GetEnvironmentVariable($k, "Process")
    }

    try {
        [System.Environment]::SetEnvironmentVariable("KDT_ACTION", $Action, "Process")
        foreach ($entry in $EnvValues.GetEnumerator()) {
            [System.Environment]::SetEnvironmentVariable($entry.Key, [string]$entry.Value, "Process")
        }

        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        try {
            $rawOutput = & $PythonExe $HelperPath 2>&1
            $exitCode = $LASTEXITCODE
        }
        finally {
            $ErrorActionPreference = $prevEap
        }

        $lines = @()
        foreach ($item in $rawOutput) {
            $lines += [string]$item
        }
        $joined = ($lines -join [Environment]::NewLine).Trim()
        return [PSCustomObject]@{
            ExitCode = $exitCode
            Output   = $joined
            Lines    = $lines
        }
    }
    finally {
        foreach ($k in $keys) {
            [System.Environment]::SetEnvironmentVariable($k, $saved[$k], "Process")
        }
    }
}

Write-Host "========================================================================" -ForegroundColor Cyan
Write-Host "  Kamu Kurumu Demirbas ve Zimmet Takip Sistemi - Otomatik Kurulum" -ForegroundColor Cyan
Write-Host "========================================================================" -ForegroundColor Cyan

# ------------------------------------------------------------------------------
# Adim 1/6 - Python Kontrolu
# ------------------------------------------------------------------------------
Write-Step "Adım 1/6: Python (3.10+) kontrol ediliyor..."

function Test-PythonCandidate {
    param(
        [string]$Executable,
        [string[]]$PrefixArgs = @()
    )

    if ([string]::IsNullOrWhiteSpace($Executable) -or -not (Test-Path -LiteralPath $Executable)) {
        return $null
    }

    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        if ($PrefixArgs.Count -gt 0) {
            $verOut = & $Executable @PrefixArgs --version 2>&1
            $verCode = $LASTEXITCODE
        }
        else {
            $verOut = & $Executable --version 2>&1
            $verCode = $LASTEXITCODE
        }
    }
    catch {
        return $null
    }
    finally {
        $ErrorActionPreference = $prevEap
    }

    $verStr = (($verOut | ForEach-Object { [string]$_ }) -join " ").Trim()
    if ($verCode -ne 0 -or $verStr -notmatch 'Python 3\.(\d+)(?:\.(\d+))?') {
        return $null
    }
    $minorVer = [int]$Matches[1]
    $patchVer = if ($Matches[2]) { [int]$Matches[2] } else { 0 }
    if ($minorVer -lt 10) {
        return $null
    }

    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        if ($PrefixArgs.Count -gt 0) {
            $exeOut = & $Executable @PrefixArgs -c "import sys, venv; print(sys.executable)" 2>&1
            $exeCode = $LASTEXITCODE
        }
        else {
            $exeOut = & $Executable -c "import sys, venv; print(sys.executable)" 2>&1
            $exeCode = $LASTEXITCODE
        }
    }
    catch {
        return $null
    }
    finally {
        $ErrorActionPreference = $prevEap
    }

    if ($exeCode -ne 0) {
        return $null
    }

    $exeLines = @($exeOut | ForEach-Object { ([string]$_).Trim() } | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
    if ($exeLines.Count -eq 0) {
        return $null
    }
    $exePath = $exeLines[$exeLines.Count - 1]
    if (-not (Test-Path -LiteralPath $exePath)) {
        return $null
    }

    return [PSCustomObject]@{
        Executable    = $exePath
        VersionText   = $verStr
        Minor         = $minorVer
        Patch         = $patchVer
        IsWindowsApps = ($exePath -like "*\WindowsApps\*")
    }
}

$pythonProbeList = @()
$probeSeen = @{}

function Add-PythonProbe {
    param(
        [string]$Executable,
        [string[]]$PrefixArgs = @()
    )
    if ([string]::IsNullOrWhiteSpace($Executable)) {
        return
    }
    $probeKey = ($Executable.Trim().ToLowerInvariant() + "|" + (($PrefixArgs -join " ").ToLowerInvariant()))
    if (-not $probeSeen.ContainsKey($probeKey)) {
        $probeSeen[$probeKey] = $true
        $script:pythonProbeList += [PSCustomObject]@{
            Executable = $Executable.Trim()
            PrefixArgs = $PrefixArgs
        }
    }
}

# 1) Python Launcher (py.exe): once varsayilan -3, sonra py -0p listesi ve acik 3.14..3.10 surumleri
$pyLauncher = Get-Command py -ErrorAction SilentlyContinue
if ($null -ne $pyLauncher -and -not [string]::IsNullOrWhiteSpace($pyLauncher.Source)) {
    Add-PythonProbe -Executable $pyLauncher.Source -PrefixArgs @("-3")

    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $pyListOut = & $pyLauncher.Source -0p 2>&1
        $pyListCode = $LASTEXITCODE
    }
    catch {
        $pyListOut = @()
        $pyListCode = 1
    }
    finally {
        $ErrorActionPreference = $prevEap
    }

    if ($pyListCode -eq 0) {
        foreach ($rawItem in $pyListOut) {
            $lineStr = ([string]$rawItem).Trim()
            if ($lineStr -match '([A-Za-z]:\\.+?python(?:\d+(?:\.\d+)?)?\.exe)\s*$') {
                Add-PythonProbe -Executable $Matches[1]
            }
        }
    }

    foreach ($verFlag in @("-3.14", "-3.13", "-3.12", "-3.11", "-3.10")) {
        Add-PythonProbe -Executable $pyLauncher.Source -PrefixArgs @($verFlag)
    }
}

# 2) PATH uzerindeki tum python / python3 girdileri (Microsoft Store kurulumlari dahil)
foreach ($cmdName in @("python", "python3")) {
    $allCmds = @(Get-Command $cmdName -All -ErrorAction SilentlyContinue)
    foreach ($ci in $allCmds) {
        if ($null -ne $ci -and -not [string]::IsNullOrWhiteSpace($ci.Source)) {
            Add-PythonProbe -Executable $ci.Source
        }
    }
}

# 3) PATH'e eklenmemis standart Python kurulum dizinleri
$searchGlobs = @(
    (Join-Path $env:LOCALAPPDATA "Programs\Python\Python3*\python.exe"),
    "C:\Python3*\python.exe"
)
if (-not [string]::IsNullOrWhiteSpace($env:ProgramFiles)) {
    $searchGlobs += (Join-Path $env:ProgramFiles "Python3*\python.exe")
}
foreach ($glob in $searchGlobs) {
    $foundExes = @(Get-ChildItem -Path $glob -ErrorAction SilentlyContinue | Sort-Object FullName -Descending)
    foreach ($f in $foundExes) {
        Add-PythonProbe -Executable $f.FullName
    }
}

$PythonExe = $null
$SelectedPython = $null
$StoreFallbackPython = $null

foreach ($probe in $pythonProbeList) {
    $res = Test-PythonCandidate -Executable $probe.Executable -PrefixArgs $probe.PrefixArgs
    if ($null -eq $res) {
        continue
    }
    if (-not $res.IsWindowsApps) {
        $SelectedPython = $res
        break
    }
    elseif ($null -eq $StoreFallbackPython -or $res.Minor -gt $StoreFallbackPython.Minor -or ($res.Minor -eq $StoreFallbackPython.Minor -and $res.Patch -gt $StoreFallbackPython.Patch)) {
        $StoreFallbackPython = $res
    }
}

if ($null -eq $SelectedPython -and $null -ne $StoreFallbackPython) {
    $SelectedPython = $StoreFallbackPython
}

if ($null -ne $SelectedPython) {
    $PythonExe = $SelectedPython.Executable
    Write-Ok ("Python bulundu: " + $SelectedPython.VersionText + " (" + $PythonExe + ")")
}

if ([string]::IsNullOrWhiteSpace($PythonExe)) {
    Write-Err "Python 3.10 veya üzeri bir sürüm bulunamadı."
    Write-Host "Lütfen şu adresten Python indirip kurunuz: https://www.python.org/downloads/" -ForegroundColor Yellow
    Write-Host "ÖNEMLİ: Kurulumda 'Add python.exe to PATH' kutucuğunu mutlaka işaretleyin!" -ForegroundColor Yellow
    exit 1
}

# ------------------------------------------------------------------------------
# Adim 2/6 - Node.js & npm Kontrolu (Hazir frontend\dist varsa opsiyonel)
# ------------------------------------------------------------------------------
Write-Step "Adım 2/6: Node.js (18+) ve npm kontrol ediliyor..."

$FrontendDistIndex = Join-Path $ProjectRoot "frontend\dist\index.html"
$HasPrebuiltDist = Test-Path $FrontendDistIndex
$NodeAvailable = $false
$NpmCmd = $null

$nodeInfo = Get-Command node -ErrorAction SilentlyContinue
if ($null -ne $nodeInfo) {
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $nodeVerOut = & $nodeInfo.Source -v 2>&1
        $nodeCode = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $prevEap
    }

    $nodeVerStr = (($nodeVerOut | ForEach-Object { [string]$_ }) -join " ").Trim()
    if ($nodeCode -eq 0 -and $nodeVerStr -match '^v(\d+)\.' -and ([int]$Matches[1] -ge 18)) {
        $npmInfo = Get-Command npm.cmd -ErrorAction SilentlyContinue
        if ($null -eq $npmInfo) {
            $npmInfo = Get-Command npm -ErrorAction SilentlyContinue
        }
        if ($null -ne $npmInfo) {
            $NpmCmd = $npmInfo.Source
            $prevEap = $ErrorActionPreference
            $ErrorActionPreference = "Continue"
            try {
                $npmVerOut = & $NpmCmd -v 2>&1
                $npmCode = $LASTEXITCODE
            }
            finally {
                $ErrorActionPreference = $prevEap
            }
            if ($npmCode -eq 0) {
                $npmVerStr = (($npmVerOut | ForEach-Object { [string]$_ }) -join " ").Trim()
                $NodeAvailable = $true
                Write-Ok ("Node.js " + $nodeVerStr + " ve npm " + $npmVerStr + " doğrulandı.")
            }
        }
    }
}

if (-not $NodeAvailable) {
    if ($HasPrebuiltDist) {
        Write-Warn "Node.js (18+) bulunamadı ancak hazır derlenmiş arayüz (frontend\dist) mevcut."
        Write-Ok "Uygulama Node.js gerektirmeden doğrudan FastAPI (http://localhost:8000) üzerinden çalışacaktır."
    }
    else {
        Write-Err "Node.js (18+) bulunamadı ve hazır frontend\dist derlemesi mevcut değil."
        Write-Host "Lütfen şu adresten Node.js LTS sürümünü indirip kurunuz: https://nodejs.org/" -ForegroundColor Yellow
        exit 1
    }
}

# ------------------------------------------------------------------------------
# Adim 3/6 - Backend .venv ve Python Paketleri
# ------------------------------------------------------------------------------
Write-Step "Adım 3/6: Backend sanal ortamı (.venv) ve Python paketleri hazırlanıyor..."

$BackendDir = Join-Path $ProjectRoot "backend"
$VenvDir = Join-Path $BackendDir ".venv"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
$RequirementsPath = Join-Path $BackendDir "requirements.txt"

if (-not (Test-Path $VenvPython)) {
    Write-Host "Sanal ortam oluşturuluyor: $VenvDir"
    $prevEap = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        & $PythonExe -m venv $VenvDir
        $venvExit = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $prevEap
    }
    if ($venvExit -ne 0 -or -not (Test-Path $VenvPython)) {
        Write-Err "Python sanal ortamı (.venv) oluşturulamadı."
        exit 1
    }
    Write-Ok "Sanal ortam oluşturuldu."
}
else {
    Write-Ok "Mevcut backend\.venv sanal ortamı bulundu."
}

Write-Host "Python bağımlılıkları kuruluyor (requirements.txt)..."
$prevEap = $ErrorActionPreference
$ErrorActionPreference = "Continue"
try {
    & $VenvPython -m pip install -r $RequirementsPath
    $pipExit = $LASTEXITCODE
}
finally {
    $ErrorActionPreference = $prevEap
}
if ($pipExit -ne 0) {
    Write-Err ("pip install başarısız oldu (Çıkış kodu: " + $pipExit + ").")
    exit 1
}

$prevEap = $ErrorActionPreference
$ErrorActionPreference = "Continue"
try {
    $modCheck = & $VenvPython -c "import pyodbc, fastapi, uvicorn, openpyxl, reportlab, jwt; print('MODULES_OK')" 2>&1
    $modExit = $LASTEXITCODE
}
finally {
    $ErrorActionPreference = $prevEap
}
$modStr = (($modCheck | ForEach-Object { [string]$_ }) -join " ").Trim()
if ($modExit -ne 0 -or ($modStr -notlike "*MODULES_OK*")) {
    Write-Err ("Temel Python modülleri doğrulanamadı: " + $modStr)
    exit 1
}
Write-Ok "Tüm Backend Python paketleri kuruldu ve doğrulandı (MODULES_OK)."

# ------------------------------------------------------------------------------
# Gecici Pure-ASCII Python DB Helper Hazirlama (Adim 4 ve Adim 5 icin)
# ------------------------------------------------------------------------------
$HelperPath = Join-Path $env:TEMP ("kdt_db_helper_" + $PID + ".py")
$HelperCode = @'
import json
import os
import re
import sys
import pyodbc


def is_truthy(val):
    return str(val or "").strip().lower() in ("yes", "true", "1", "on")


def build_conn_str(database=None):
    driver = os.environ.get("KDT_DB_DRIVER", "ODBC Driver 18 for SQL Server").strip()
    server = os.environ.get("KDT_DB_SERVER", ".\\SQLEXPRESS").strip()
    db_name = database if database is not None else os.environ.get("KDT_DB_DATABASE", "master").strip()
    trusted = os.environ.get("KDT_DB_TRUSTED", "yes").strip()
    user = os.environ.get("KDT_DB_USER", "").strip()
    pwd = os.environ.get("KDT_DB_PASS", "")
    enc = "yes" if is_truthy(os.environ.get("KDT_DB_ENCRYPT", "yes")) else "no"
    tcert = "yes" if is_truthy(os.environ.get("KDT_DB_TRUST_CERT", "yes")) else "no"

    parts = [
        "DRIVER={" + driver + "}",
        "SERVER=" + server,
    ]
    if db_name:
        parts.append("DATABASE=" + db_name)
    if is_truthy(trusted):
        parts.append("Trusted_Connection=yes")
    else:
        parts.append("UID=" + user)
        parts.append("PWD=" + pwd)
    parts.append("Encrypt=" + enc)
    parts.append("TrustServerCertificate=" + tcert)
    return ";".join(parts) + ";"


def connect_db(database="master", autocommit=True):
    timeout_raw = os.environ.get("KDT_DB_TIMEOUT", "5").strip()
    try:
        timeout = int(timeout_raw)
    except ValueError:
        timeout = 5
    return pyodbc.connect(build_conn_str(database=database), autocommit=autocommit, timeout=timeout)


def action_drivers():
    print(json.dumps({"drivers": list(pyodbc.drivers())}, ensure_ascii=True))


def action_test():
    db = os.environ.get("KDT_DB_DATABASE", "master").strip() or "master"
    try:
        conn = connect_db(database=db, autocommit=True)
        try:
            cur = conn.cursor()
            cur.execute("SELECT @@SERVERNAME;")
            row = cur.fetchone()
            srv = str(row[0]) if row and row[0] is not None else ""
            has_db = "0"
            try:
                cur.execute("SELECT DB_ID(N'KamuDemirbasDB');")
                db_row = cur.fetchone()
                if db_row and db_row[0] is not None:
                    cur.execute(
                        "SELECT COUNT(*) FROM KamuDemirbasDB.INFORMATION_SCHEMA.TABLES WHERE TABLE_TYPE = 'BASE TABLE';"
                    )
                    t_row = cur.fetchone()
                    if t_row and int(t_row[0] or 0) > 0:
                        has_db = "1"
            except Exception:
                has_db = "0"
            print("OK|" + srv + "|" + has_db)
        finally:
            conn.close()
    except Exception as exc:
        print("ERR|" + str(exc))
        sys.exit(2)


def action_check_db():
    conn = connect_db(database="master", autocommit=True)
    try:
        cur = conn.cursor()
        cur.execute("SELECT DB_ID(N'KamuDemirbasDB');")
        row = cur.fetchone()
        if not row or row[0] is None:
            print(json.dumps({"exists": False, "table_count": 0}))
            return
        cur.execute(
            "SELECT COUNT(*) FROM KamuDemirbasDB.INFORMATION_SCHEMA.TABLES WHERE TABLE_TYPE = 'BASE TABLE';"
        )
        t_row = cur.fetchone()
        t_count = int(t_row[0]) if t_row and t_row[0] is not None else 0
        print(json.dumps({"exists": True, "table_count": t_count}))
    finally:
        conn.close()


def strip_comments_only_for_empty_check(sql_text):
    no_block = re.sub(r"/\*.*?\*/", "", sql_text, flags=re.DOTALL)
    no_line = re.sub(r"--[^\r\n]*", "", no_block)
    return no_line.strip()


def action_install_db():
    sql_dir = os.environ.get("KDT_SQL_DIR", "").strip()
    drop_first = os.environ.get("KDT_SQL_DROP", "0").strip() == "1"
    files = [
        "01_Create_Database_And_Tables.sql",
        "02_Triggers.sql",
        "03_Stored_Procedures.sql",
        "04_Seed_Data.sql",
    ]

    conn = connect_db(database="master", autocommit=True)
    try:
        cur = conn.cursor()
        if drop_first:
            cur.execute(
                "IF DB_ID(N'KamuDemirbasDB') IS NOT NULL "
                "BEGIN "
                "ALTER DATABASE KamuDemirbasDB SET SINGLE_USER WITH ROLLBACK IMMEDIATE; "
                "DROP DATABASE KamuDemirbasDB; "
                "END;"
            )
            while cur.nextset():
                pass

        for fname in files:
            fpath = os.path.join(sql_dir, fname)
            if not os.path.isfile(fpath):
                raise FileNotFoundError("SQL file not found: " + fpath)
            with open(fpath, "r", encoding="utf-8-sig") as f:
                text = f.read()

            batches = re.split(r"(?im)^\s*GO\s*(?:--.*)?\r?$", text)
            for batch in batches:
                if not strip_comments_only_for_empty_check(batch):
                    continue
                try:
                    cur.execute(batch)
                    while cur.nextset():
                        pass
                except Exception as exc:
                    print("ERR|" + fname + ": " + str(exc))
                    sys.exit(2)
            print("EXECUTED|" + fname)
    finally:
        conn.close()


def action_summary():
    conn = connect_db(database="KamuDemirbasDB", autocommit=True)
    try:
        cur = conn.cursor()
        cur.execute(
            """
            SELECT
                (SELECT COUNT(*) FROM sys.tables WHERE is_ms_shipped = 0) AS tables,
                (SELECT COUNT(*) FROM sys.triggers) AS triggers,
                (SELECT COUNT(*) FROM sys.procedures) AS procedures,
                (SELECT COUNT(*) FROM dbo.DEMIRBAS) AS demirbas,
                (SELECT COUNT(*) FROM dbo.KULLANICI) AS kullanici,
                (SELECT COUNT(*) FROM dbo.SILINMIS_DEMIRBAS_KAYIT) AS arsiv;
            """
        )
        row = cur.fetchone()
        data = {
            "tables": int(row[0]),
            "triggers": int(row[1]),
            "procedures": int(row[2]),
            "demirbas": int(row[3]),
            "kullanici": int(row[4]),
            "arsiv": int(row[5]),
        }
        print(json.dumps(data))
    finally:
        conn.close()


def main():
    act = os.environ.get("KDT_ACTION", "").strip()
    if act == "drivers":
        action_drivers()
    elif act == "test":
        action_test()
    elif act == "check_db":
        action_check_db()
    elif act == "install_db":
        action_install_db()
    elif act == "summary":
        action_summary()
    else:
        print("ERR|Unknown action: " + act)
        sys.exit(1)


if __name__ == "__main__":
    main()
'@

$FrontendDir = Join-Path $ProjectRoot "frontend"
$BackendEnvPath = Join-Path $BackendDir ".env"
$FrontendEnvPath = Join-Path $FrontendDir ".env"
$FrontendEnvExamplePath = Join-Path $FrontendDir ".env.example"
$SqlDir = Join-Path $ProjectRoot "database"

$FinalDriver = ""
$FinalServer = ""
$FinalTrusted = "yes"
$FinalUser = ""
$FinalPass = ""
$FinalEncrypt = "yes"
$FinalTrustCert = "yes"
$DbSummary = $null

try {
    [System.IO.File]::WriteAllText($HelperPath, $HelperCode, [System.Text.UTF8Encoding]::new($false))

    # --------------------------------------------------------------------------
    # Adim 4/6 - ODBC Surucu & SQL Server Otomatik Algilama + .env Olusturma
    # --------------------------------------------------------------------------
    Write-Step "Adım 4/6: ODBC sürücüsü, SQL Server bağlantısı ve .env ayarları kontrol ediliyor..."

    $drvRes = Invoke-DbHelper -PythonExe $VenvPython -HelperPath $HelperPath -Action "drivers" -EnvValues @{}
    if ($drvRes.ExitCode -ne 0) {
        Write-Err ("ODBC sürücü listesi okunamadı: " + $drvRes.Output)
        exit 1
    }

    $drvObj = $drvRes.Output | ConvertFrom-Json
    $drivers = @()
    foreach ($d in $drvObj.drivers) {
        $drivers += [string]$d
    }
    $DetectedDriver = $null
    $DefaultEncrypt = "yes"
    $DefaultTrustCert = "yes"

    if ($drivers -contains "ODBC Driver 18 for SQL Server") {
        $DetectedDriver = "ODBC Driver 18 for SQL Server"
        $DefaultEncrypt = "yes"
        $DefaultTrustCert = "yes"
    }
    elseif ($drivers -contains "ODBC Driver 17 for SQL Server") {
        $DetectedDriver = "ODBC Driver 17 for SQL Server"
        $DefaultEncrypt = "no"
        $DefaultTrustCert = "yes"
    }
    else {
        Write-Err "Sistemde 'ODBC Driver 18 for SQL Server' veya 'ODBC Driver 17 for SQL Server' bulunamadı."
        Write-Host "Lütfen şu adresten Microsoft ODBC Driver for SQL Server indirip kurunuz:" -ForegroundColor Yellow
        Write-Host "https://learn.microsoft.com/sql/connect/odbc/download-odbc-driver-for-sql-server" -ForegroundColor Yellow
        exit 1
    }
    Write-Ok ("Algılanan ODBC Sürücüsü: " + $DetectedDriver)

    $useExistingEnv = $false
    if (Test-Path $BackendEnvPath) {
        $existingMap = Read-DotEnvFile -Path $BackendEnvPath
        $exDriver = $existingMap["DB_DRIVER"]
        if ([string]::IsNullOrWhiteSpace($exDriver)) { $exDriver = $DetectedDriver }
        $exServer = $existingMap["DB_SERVER"]
        if ([string]::IsNullOrWhiteSpace($exServer)) { $exServer = ".\SQLEXPRESS" }
        $exTrusted = Get-BooleanText -Value $existingMap["DB_TRUSTED_CONNECTION"] -DefaultVal "yes"
        $exUser = $existingMap["DB_USERNAME"]
        if ($null -eq $exUser) { $exUser = "" }
        $exPass = $existingMap["DB_PASSWORD"]
        if ($null -eq $exPass) { $exPass = "" }
        $exEncrypt = Get-BooleanText -Value $existingMap["DB_ENCRYPT"] -DefaultVal $DefaultEncrypt
        $exTrustCert = Get-BooleanText -Value $existingMap["DB_TRUST_CERT"] -DefaultVal $DefaultTrustCert

        $testRes = Invoke-DbHelper -PythonExe $VenvPython -HelperPath $HelperPath -Action "test" -EnvValues @{
            KDT_DB_DRIVER     = $exDriver
            KDT_DB_SERVER     = $exServer
            KDT_DB_DATABASE   = "master"
            KDT_DB_TRUSTED    = $exTrusted
            KDT_DB_USER       = $exUser
            KDT_DB_PASS       = $exPass
            KDT_DB_ENCRYPT    = $exEncrypt
            KDT_DB_TRUST_CERT = $exTrustCert
            KDT_DB_TIMEOUT    = "4"
        }

        if ($testRes.ExitCode -eq 0) {
            $useExistingEnv = $true
            $FinalDriver = $exDriver
            $FinalServer = $exServer
            $FinalTrusted = $exTrusted
            $FinalUser = $exUser
            $FinalPass = $exPass
            $FinalEncrypt = $exEncrypt
            $FinalTrustCert = $exTrustCert
            Write-Ok ("Mevcut backend\.env bağlantı testi başarılı (" + $FinalServer + "); dosya korundu.")
        }
        else {
            Write-Warn "Mevcut backend\.env ile SQL Server bağlantısı kurulamadı; otomatik sunucu algılama başlatılıyor..."
        }
    }

    if (-not $useExistingEnv) {
        $runningSqlExpress = @()
        $runningDefault = @()
        $runningNamed = @()

        $sqlServices = Get-Service -ErrorAction SilentlyContinue | Where-Object {
            $_.Name -like 'MSSQL$*' -or $_.Name -eq 'MSSQLSERVER'
        }

        foreach ($svc in $sqlServices) {
            if ($svc.Status -eq "Running") {
                if ($svc.Name -eq 'MSSQL$SQLEXPRESS') {
                    $runningSqlExpress += ".\SQLEXPRESS"
                }
                elseif ($svc.Name -eq "MSSQLSERVER") {
                    $runningDefault += "localhost"
                }
                elseif ($svc.Name -like 'MSSQL$*') {
                    $instName = $svc.Name.Substring(6)
                    $runningNamed += (".\" + $instName)
                }
            }
            else {
                Write-Warn ("SQL Server servisi durdurulmuş görünüyor: " + $svc.Name + " (" + $svc.DisplayName + ")")
            }
        }

        $runningNamed = @($runningNamed | Sort-Object)
        $orderedRunning = @()
        $orderedRunning += $runningSqlExpress
        $orderedRunning += $runningDefault
        $orderedRunning += $runningNamed

        $uniqueRunning = @()
        $seenMap = @{}
        foreach ($candSrv in $orderedRunning) {
            $keyLower = $candSrv.Trim().ToLowerInvariant()
            if (-not [string]::IsNullOrWhiteSpace($keyLower) -and -not $seenMap.ContainsKey($keyLower)) {
                $seenMap[$keyLower] = $true
                $uniqueRunning += $candSrv.Trim()
            }
        }

        $uniqueFallbacks = @()
        foreach ($candSrv in @(".\SQLEXPRESS", "localhost", ".", "(localdb)\MSSQLLocalDB")) {
            $keyLower = $candSrv.Trim().ToLowerInvariant()
            if (-not $seenMap.ContainsKey($keyLower)) {
                $seenMap[$keyLower] = $true
                $uniqueFallbacks += $candSrv.Trim()
            }
        }

        $connected = $false
        $firstReachableRunning = $null

        foreach ($candSrv in $uniqueRunning) {
            Write-Host ("SQL Server test ediliyor: " + $candSrv + " ...")
            $candRes = Invoke-DbHelper -PythonExe $VenvPython -HelperPath $HelperPath -Action "test" -EnvValues @{
                KDT_DB_DRIVER     = $DetectedDriver
                KDT_DB_SERVER     = $candSrv
                KDT_DB_DATABASE   = "master"
                KDT_DB_TRUSTED    = "yes"
                KDT_DB_USER       = ""
                KDT_DB_PASS       = ""
                KDT_DB_ENCRYPT    = $DefaultEncrypt
                KDT_DB_TRUST_CERT = $DefaultTrustCert
                KDT_DB_TIMEOUT    = "4"
            }

            if ($candRes.ExitCode -eq 0) {
                $hasExistingDb = ($candRes.Output -match '\|1$')
                if ($hasExistingDb) {
                    $connected = $true
                    $FinalDriver = $DetectedDriver
                    $FinalServer = $candSrv
                    $FinalTrusted = "yes"
                    $FinalUser = ""
                    $FinalPass = ""
                    $FinalEncrypt = $DefaultEncrypt
                    $FinalTrustCert = $DefaultTrustCert
                    Write-Ok ("SQL Server bağlantısı sağlandı: " + $FinalServer + " (mevcut KamuDemirbasDB bulundu)")
                    break
                }
                elseif ($null -eq $firstReachableRunning) {
                    $firstReachableRunning = $candSrv
                }
            }
        }

        if (-not $connected -and $null -ne $firstReachableRunning) {
            $connected = $true
            $FinalDriver = $DetectedDriver
            $FinalServer = $firstReachableRunning
            $FinalTrusted = "yes"
            $FinalUser = ""
            $FinalPass = ""
            $FinalEncrypt = $DefaultEncrypt
            $FinalTrustCert = $DefaultTrustCert
            Write-Ok ("SQL Server bağlantısı sağlandı: " + $FinalServer)
        }

        if (-not $connected) {
            foreach ($candSrv in $uniqueFallbacks) {
                Write-Host ("SQL Server test ediliyor: " + $candSrv + " ...")
                $candRes = Invoke-DbHelper -PythonExe $VenvPython -HelperPath $HelperPath -Action "test" -EnvValues @{
                    KDT_DB_DRIVER     = $DetectedDriver
                    KDT_DB_SERVER     = $candSrv
                    KDT_DB_DATABASE   = "master"
                    KDT_DB_TRUSTED    = "yes"
                    KDT_DB_USER       = ""
                    KDT_DB_PASS       = ""
                    KDT_DB_ENCRYPT    = $DefaultEncrypt
                    KDT_DB_TRUST_CERT = $DefaultTrustCert
                    KDT_DB_TIMEOUT    = "4"
                }

                if ($candRes.ExitCode -eq 0) {
                    $connected = $true
                    $FinalDriver = $DetectedDriver
                    $FinalServer = $candSrv
                    $FinalTrusted = "yes"
                    $FinalUser = ""
                    $FinalPass = ""
                    $FinalEncrypt = $DefaultEncrypt
                    $FinalTrustCert = $DefaultTrustCert
                    Write-Ok ("SQL Server bağlantısı sağlandı: " + $FinalServer)
                    break
                }
            }
        }

        if (-not $connected) {
            if ($SkipDbPrompt) {
                Write-Err "Otomatik SQL Server bağlantısı kurulamadı (-SkipDbPrompt aktif)."
                Write-Host "Lütfen SQL Server servisinin çalıştığından emin olun veya backend\.env dosyasını manuel düzenleyin." -ForegroundColor Yellow
                exit 1
            }

            Write-Warn "Windows Authentication ile yerel SQL Server örneklerine otomatik bağlanılamadı."
            $manualSrv = Read-Host "SQL Server sunucu adını giriniz (örn. .\SQLEXPRESS veya localhost)"
            if ([string]::IsNullOrWhiteSpace($manualSrv)) {
                $manualSrv = ".\SQLEXPRESS"
            }
            $authChoice = Read-Host "Kimlik doğrulama yöntemi seçiniz (1 = Windows Authentication, 2 = SQL Server Auth) [1]"
            if ($authChoice -eq "2") {
                $manualTrusted = "no"
                $manualUser = Read-Host "SQL Server kullanıcı adı (örn. sa)"
                $secPass = Read-Host "SQL Server şifresi" -AsSecureString
                $manualPass = [System.Net.NetworkCredential]::new("", $secPass).Password
            }
            else {
                $manualTrusted = "yes"
                $manualUser = ""
                $manualPass = ""
            }

            $manualRes = Invoke-DbHelper -PythonExe $VenvPython -HelperPath $HelperPath -Action "test" -EnvValues @{
                KDT_DB_DRIVER     = $DetectedDriver
                KDT_DB_SERVER     = $manualSrv.Trim()
                KDT_DB_DATABASE   = "master"
                KDT_DB_TRUSTED    = $manualTrusted
                KDT_DB_USER       = $manualUser
                KDT_DB_PASS       = $manualPass
                KDT_DB_ENCRYPT    = $DefaultEncrypt
                KDT_DB_TRUST_CERT = $DefaultTrustCert
                KDT_DB_TIMEOUT    = "5"
            }

            if ($manualRes.ExitCode -ne 0) {
                Write-Err ("SQL Server bağlantısı kurulamadı: " + $manualRes.Output)
                Write-Host "Sorun giderme:" -ForegroundColor Yellow
                Write-Host "  1) Services (services.msc) üzerinden SQL Server servisinin 'Running' olduğundan emin olun." -ForegroundColor Yellow
                Write-Host "  2) SQL Server Configuration Manager üzerinden TCP/IP ve Named Pipes protokollerini kontrol edin." -ForegroundColor Yellow
                Write-Host "  3) Kullanıcı adı/şifre veya Windows oturum yetkilerinizi doğrulayın." -ForegroundColor Yellow
                exit 1
            }

            $FinalDriver = $DetectedDriver
            $FinalServer = $manualSrv.Trim()
            $FinalTrusted = $manualTrusted
            $FinalUser = $manualUser
            $FinalPass = $manualPass
            $FinalEncrypt = $DefaultEncrypt
            $FinalTrustCert = $DefaultTrustCert
            Write-Ok ("SQL Server bağlantısı sağlandı: " + $FinalServer)
        }

        $envLines = @(
            ("DB_DRIVER=" + $FinalDriver),
            ("DB_SERVER=" + $FinalServer),
            "DB_DATABASE=KamuDemirbasDB",
            ("DB_TRUSTED_CONNECTION=" + $FinalTrusted),
            ("DB_USERNAME=" + $FinalUser),
            ("DB_PASSWORD=" + $FinalPass),
            ("DB_ENCRYPT=" + $FinalEncrypt),
            ("DB_TRUST_CERT=" + $FinalTrustCert),
            "JWT_SECRET_KEY=kamu-demirbas-vtys-2026-gizli-anahtar-degistiriniz",
            "JWT_EXPIRE_MINUTES=480",
            "BACKUP_DIR=C:\SQLBackups",
            "CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000,http://127.0.0.1:8000,http://localhost:3000"
        )
        $envText = ($envLines -join "`r`n") + "`r`n"
        [System.IO.File]::WriteAllText($BackendEnvPath, $envText, [System.Text.UTF8Encoding]::new($false))
        Write-Ok "backend\.env dosyası oluşturuldu (UTF-8 BOM'suz)."
    }

    if (-not (Test-Path $FrontendEnvPath) -and (Test-Path $FrontendEnvExamplePath)) {
        Copy-Item -Path $FrontendEnvExamplePath -Destination $FrontendEnvPath -Force
        Write-Ok "frontend\.env dosyası .env.example dosyasından oluşturuldu."
    }
    elseif (Test-Path $FrontendEnvPath) {
        Write-Ok "Mevcut frontend\.env dosyası korundu."
    }

    # --------------------------------------------------------------------------
    # Adim 5/6 - Veritabani (KamuDemirbasDB) Kurulumu ve C:\SQLBackups Yetkisi
    # --------------------------------------------------------------------------
    Write-Step "Adım 5/6: KamuDemirbasDB veritabanı ve C:\SQLBackups klasörü hazırlanıyor..."

    $dbEnv = @{
        KDT_DB_DRIVER     = $FinalDriver
        KDT_DB_SERVER     = $FinalServer
        KDT_DB_DATABASE   = "master"
        KDT_DB_TRUSTED    = $FinalTrusted
        KDT_DB_USER       = $FinalUser
        KDT_DB_PASS       = $FinalPass
        KDT_DB_ENCRYPT    = $FinalEncrypt
        KDT_DB_TRUST_CERT = $FinalTrustCert
        KDT_DB_TIMEOUT    = "10"
        KDT_SQL_DIR       = $SqlDir
        KDT_SQL_DROP      = "0"
    }

    $chkRes = Invoke-DbHelper -PythonExe $VenvPython -HelperPath $HelperPath -Action "check_db" -EnvValues $dbEnv
    if ($chkRes.ExitCode -ne 0) {
        Write-Err ("Veritabanı durumu sorgulanamadı: " + $chkRes.Output)
        exit 1
    }
    $dbInfo = $chkRes.Output | ConvertFrom-Json

    $needInstall = $false
    $dropFirst = "0"

    if ($dbInfo.exists -and $dbInfo.table_count -gt 0) {
        if ($SkipDbPrompt) {
            Write-Ok ("Mevcut KamuDemirbasDB veritabanı (" + $dbInfo.table_count + " tablo) korundu.")
            $needInstall = $false
        }
        else {
            $answer = Read-Host "KamuDemirbasDB veritabanı zaten mevcut. Sıfırdan silip yeniden kurulsun mu? (E = Evet sıfırla / H = Hayır koru) [Varsayılan: H]"
            if ($answer -eq "E" -or $answer -eq "e") {
                $needInstall = $true
                $dropFirst = "1"
            }
            else {
                $needInstall = $false
                Write-Ok "Mevcut KamuDemirbasDB veritabanı korundu."
            }
        }
    }
    else {
        $needInstall = $true
        $dropFirst = "0"
    }

    if ($needInstall) {
        Write-Host "SQL betikleri pyodbc ile çalıştırılıyor (01..04)..."
        $dbEnv["KDT_SQL_DROP"] = $dropFirst
        $instRes = Invoke-DbHelper -PythonExe $VenvPython -HelperPath $HelperPath -Action "install_db" -EnvValues $dbEnv
        if ($instRes.ExitCode -ne 0) {
            Write-Err ("Veritabanı kurulumu başarısız oldu:`n" + $instRes.Output)
            exit 1
        }
        Write-Ok "KamuDemirbasDB tabloları, tetikleyicileri, saklı yordamları ve başlangıç verileri başarıyla kuruldu."
    }

    $sumRes = Invoke-DbHelper -PythonExe $VenvPython -HelperPath $HelperPath -Action "summary" -EnvValues $dbEnv
    if ($sumRes.ExitCode -ne 0) {
        Write-Err ("Veritabanı özet doğrulaması başarısız oldu: " + $sumRes.Output)
        exit 1
    }
    $DbSummary = $sumRes.Output | ConvertFrom-Json
    Write-Ok (
        "Veritabanı doğrulandı -> Tablo: " + $DbSummary.tables +
        ", Trigger: " + $DbSummary.triggers +
        ", SP: " + $DbSummary.procedures +
        ", Demirbaş: " + $DbSummary.demirbas +
        ", Kullanıcı: " + $DbSummary.kullanici +
        ", Arşiv: " + $DbSummary.arsiv
    )

    $BackupDir = "C:\SQLBackups"
    $SvcAccount = 'NT SERVICE\MSSQL$SQLEXPRESS'
    if ($FinalServer -match '(?i)SQLEXPRESS$') {
        $SvcAccount = 'NT SERVICE\MSSQL$SQLEXPRESS'
    }
    elseif ($FinalServer -eq "localhost" -or $FinalServer -eq "." -or $FinalServer -eq "(local)" -or $FinalServer -eq "127.0.0.1") {
        $SvcAccount = 'NT SERVICE\MSSQLSERVER'
    }
    elseif ($FinalServer -match '^[.\\]+([^\\,]+)$') {
        $SvcAccount = 'NT SERVICE\MSSQL$' + $Matches[1]
    }
    $grantArg = $SvcAccount + ":(OI)(CI)F"

    try {
        if (-not (Test-Path $BackupDir)) {
            New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
            Write-Ok "C:\SQLBackups klasörü oluşturuldu."
        }

        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        try {
            $icaclsOut = & icacls $BackupDir /grant $grantArg /T 2>&1
            $icaclsCode = $LASTEXITCODE
        }
        finally {
            $ErrorActionPreference = $prevEap
        }

        if ($icaclsCode -eq 0) {
            Write-Ok ("C:\SQLBackups klasörü için " + $SvcAccount + " yetkisi tanımlandı.")
        }
        else {
            Write-Warn "C:\SQLBackups klasörüne servis hesabı NTFS yetkisi verilemedi (Yönetici izni gerekebilir)."
            Write-Host "Yedekle/Yedekten Dön özelliği için kurulum.bat dosyasını sağ tıklayıp Yönetici olarak çalıştırın veya şu komutu Yönetici PowerShell'de çalıştırın:" -ForegroundColor Yellow
            Write-Host ("  icacls `"C:\SQLBackups`" /grant `"" + $grantArg + "`" /T") -ForegroundColor Yellow
        }
    }
    catch {
        Write-Warn ("C:\SQLBackups klasörü oluşturulamadı veya yetki verilemedi (Yönetici izni gerekebilir): " + $_.Exception.Message)
        Write-Host "Yedekle/Yedekten Dön özelliği için kurulum.bat dosyasını sağ tıklayıp Yönetici olarak çalıştırın veya şu komutu Yönetici PowerShell'de çalıştırın:" -ForegroundColor Yellow
        Write-Host ("  New-Item -ItemType Directory -Force -Path `"C:\SQLBackups`"; icacls `"C:\SQLBackups`" /grant `"" + $grantArg + "`" /T") -ForegroundColor Yellow
    }
}
finally {
    Remove-Item -Path $HelperPath -Force -ErrorAction SilentlyContinue
}

# ------------------------------------------------------------------------------
# Adim 6/6 - Frontend Bagimliliklari (npm install / hazir dist)
# ------------------------------------------------------------------------------
Write-Step "Adım 6/6: Frontend arayüzü hazırlanıyor..."

if ($NodeAvailable) {
    Push-Location $FrontendDir
    try {
        $prevEap = $ErrorActionPreference
        $ErrorActionPreference = "Continue"
        try {
            & $NpmCmd install
            $npmInstallExit = $LASTEXITCODE
        }
        finally {
            $ErrorActionPreference = $prevEap
        }
        if ($npmInstallExit -ne 0) {
            if (Test-Path $FrontendDistIndex) {
                Write-Warn ("npm install tamamlanamadı (kod: " + $npmInstallExit + ") ancak hazır frontend\dist mevcut; statik sunum kullanılacak.")
            }
            else {
                throw ("npm install hata kodu döndürdü: " + $npmInstallExit)
            }
        }
        else {
            Write-Ok "Frontend bağımlılıkları kuruldu."
        }
    }
    finally {
        Pop-Location
    }
}
else {
    Write-Ok "Hazır derlenmiş arayüz (frontend\dist) kullanılacak (Node.js gerekmez)."
}

# ------------------------------------------------------------------------------
# Final Ozet
# ------------------------------------------------------------------------------
Write-Host ""
Write-Host "========================================================================" -ForegroundColor Green
Write-Host "  KURULUM BASARIYLA TAMAMLANDI" -ForegroundColor Green
Write-Host "========================================================================" -ForegroundColor Green
Write-Host ("  SQL Server      : " + $FinalServer) -ForegroundColor White
Write-Host ("  ODBC Sürücüsü   : " + $FinalDriver) -ForegroundColor White
if ($null -ne $DbSummary) {
    Write-Host (
        "  Veritabanı      : KamuDemirbasDB (" +
        $DbSummary.tables + " Tablo, " +
        $DbSummary.triggers + " Trigger, " +
        $DbSummary.procedures + " SP, " +
        $DbSummary.demirbas + " Demirbaş, " +
        $DbSummary.kullanici + " Kullanıcı, " +
        $DbSummary.arsiv + " Arşiv)"
    ) -ForegroundColor White
}
Write-Host "  Hazır Girişler  : Admin / 1234  |  memur1 / 1234  |  izleyici1 / 1234" -ForegroundColor White
Write-Host ""
Write-Host "  Şimdi baslat.bat dosyasına çift tıklayarak sistemi başlatabilirsiniz!" -ForegroundColor Cyan
Write-Host "========================================================================" -ForegroundColor Green
