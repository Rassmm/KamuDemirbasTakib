r"""
Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi - Tek Dosya (.exe) Başlatıcısı.

Bu modül PyInstaller ile derlendiğinde Python veya Node.js kurulu olmayan Windows
bilgisayarlarda:
1) Sistemdeki SQL Server ODBC sürücüsünü (Driver 18 / 17) otomatik algılar,
2) Çalışan yerel SQL Server örneğine (.\SQLEXPRESS, localhost, LocalDB vb.) bağlanır,
3) KamuDemirbasDB veritabanı henüz kurulmamışsa gömülü 01..04 SQL betiklerini kurar,
4) C:\SQLBackups yedekleme klasörünü hazırlar,
5) FastAPI + gömülü React arayüzünü başlatıp varsayılan tarayıcıyı otomatik açar.
"""

import argparse
import ctypes
import getpass
import os
from pathlib import Path
import re
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser

import pyodbc
import uvicorn


def _configure_console_utf8() -> None:
    if os.name == "nt":
        try:
            ctypes.windll.kernel32.SetConsoleCP(65001)
            ctypes.windll.kernel32.SetConsoleOutputCP(65001)
            ctypes.windll.kernel32.SetConsoleTitleW(
                "Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi"
            )
        except Exception:
            pass
    for stream_name in ("stdout", "stderr"):
        stream = getattr(sys, stream_name, None)
        if stream is not None and hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass


def _resolve_sql_dir() -> Path:
    if getattr(sys, "frozen", False):
        exe_dir = Path(sys.executable).resolve().parent
        if (exe_dir / "database" / "01_Create_Database_And_Tables.sql").is_file():
            return exe_dir / "database"
        meipass = Path(getattr(sys, "_MEIPASS", exe_dir))
        return meipass / "database"
    return Path(__file__).resolve().parent.parent / "database"


def _pause_on_exit(interactive: bool) -> None:
    if not interactive:
        return
    try:
        if sys.stdin is not None and sys.stdin.isatty():
            input("\nKapatmak için Enter tuşuna basınız...")
    except Exception:
        pass


def _test_sql_connection(
    driver: str,
    server: str,
    database: str = "master",
    trusted: str = "yes",
    username: str = "",
    password: str = "",
    encrypt: str = "yes",
    trust_cert: str = "yes",
    timeout: int = 4,
    check_db_name: str = "",
) -> tuple[bool, str, bool]:
    parts = [f"DRIVER={{{driver}}}", f"SERVER={server}", f"DATABASE={database}"]
    if trusted.strip().lower() in {"yes", "true", "1", "on"}:
        parts.append("Trusted_Connection=yes")
    else:
        parts.append(f"UID={username}")
        parts.append(f"PWD={password}")
    enc_val = "yes" if encrypt.strip().lower() in {"yes", "true", "1", "on"} else "no"
    tc_val = "yes" if trust_cert.strip().lower() in {"yes", "true", "1", "on"} else "no"
    parts.append(f"Encrypt={enc_val}")
    parts.append(f"TrustServerCertificate={tc_val}")
    conn_str = ";".join(parts) + ";"

    try:
        conn = pyodbc.connect(conn_str, autocommit=True, timeout=timeout)
        try:
            cur = conn.cursor()
            cur.execute("SELECT @@SERVERNAME;")
            row = cur.fetchone()
            srv_name = str(row[0]) if row and row[0] else server
            has_db = False
            if check_db_name:
                try:
                    cur.execute("SELECT DB_ID(?);", (check_db_name,))
                    db_row = cur.fetchone()
                    if db_row and db_row[0] is not None:
                        cur.execute(
                            f"SELECT COUNT(*) FROM [{check_db_name}].INFORMATION_SCHEMA.TABLES "
                            "WHERE TABLE_TYPE = 'BASE TABLE';"
                        )
                        t_row = cur.fetchone()
                        has_db = bool(t_row and int(t_row[0] or 0) > 0)
                except Exception:
                    has_db = False
            return True, srv_name, has_db
        finally:
            conn.close()
    except Exception as exc:
        return False, str(exc), False


def _discover_sql_candidates() -> tuple[list[str], list[str]]:
    """Çalışan yerel SQL Server servislerini öncelik sırasıyla ve yedek adayları döndürür."""
    running_sqlexpress: list[str] = []
    running_default: list[str] = []
    running_named: list[str] = []

    if os.name == "nt":
        try:
            proc = subprocess.run(
                ["sc", "query", "state=", "all"],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=5,
            )
            current_service = ""
            for line in proc.stdout.splitlines():
                stripped = line.strip()
                if stripped.startswith("SERVICE_NAME:"):
                    current_service = stripped.split(":", 1)[1].strip()
                elif "RUNNING" in stripped and current_service:
                    upper_svc = current_service.upper()
                    if upper_svc == "MSSQL$SQLEXPRESS":
                        running_sqlexpress.append(r".\SQLEXPRESS")
                    elif upper_svc == "MSSQLSERVER":
                        running_default.append("localhost")
                    elif upper_svc.startswith("MSSQL$"):
                        inst = current_service[6:]
                        running_named.append(rf".\{inst}")
                    current_service = ""
        except Exception:
            pass

    running_ordered = running_sqlexpress + running_default + sorted(running_named, key=str.lower)

    unique_running: list[str] = []
    seen: set[str] = set()
    for item in running_ordered:
        key = item.strip().lower()
        if key and key not in seen:
            seen.add(key)
            unique_running.append(item.strip())

    unique_fallbacks: list[str] = []
    for default_srv in (r".\SQLEXPRESS", "localhost", ".", r"(localdb)\MSSQLLocalDB"):
        key = default_srv.strip().lower()
        if key not in seen:
            seen.add(key)
            unique_fallbacks.append(default_srv)

    return unique_running, unique_fallbacks


def _ensure_odbc_and_sql_server(interactive: bool) -> tuple[str, str]:
    from db import get_db_config, load_app_dotenv

    has_explicit_env = bool(os.environ.get("DB_SERVER", "").strip())
    loaded_env_path = load_app_dotenv()
    has_explicit_config = has_explicit_env or (loaded_env_path is not None)
    cfg = get_db_config()
    target_db_name = cfg["DB_DATABASE"]

    installed_drivers = list(pyodbc.drivers())
    chosen_driver = ""
    default_encrypt = "yes"

    if cfg["DB_DRIVER"] in installed_drivers:
        chosen_driver = cfg["DB_DRIVER"]
        default_encrypt = cfg["DB_ENCRYPT"]
    elif "ODBC Driver 18 for SQL Server" in installed_drivers:
        chosen_driver = "ODBC Driver 18 for SQL Server"
        default_encrypt = "yes"
    elif "ODBC Driver 17 for SQL Server" in installed_drivers:
        chosen_driver = "ODBC Driver 17 for SQL Server"
        default_encrypt = "no"
    else:
        sql_drivers = [d for d in installed_drivers if "sql server" in d.lower()]
        if sql_drivers:
            chosen_driver = sql_drivers[0]
            default_encrypt = "no"

    if not chosen_driver:
        print("\n[HATA] Sistemde Microsoft ODBC Driver (18 veya 17) for SQL Server bulunamadı!")
        print("Lütfen şu adresten ODBC sürücüsünü kurunuz:")
        print("  https://learn.microsoft.com/sql/connect/odbc/download-odbc-driver-for-sql-server")
        _pause_on_exit(interactive)
        sys.exit(1)

    os.environ["DB_DRIVER"] = chosen_driver
    print(f"[OK] ODBC Sürücüsü      : {chosen_driver}")

    # 1) Kullanıcı .env veya DB_SERVER ile açıkça sunucu belirttiyse önce onu test et
    if has_explicit_config:
        ok, info, _ = _test_sql_connection(
            driver=chosen_driver,
            server=cfg["DB_SERVER"],
            database="master",
            trusted=cfg["DB_TRUSTED_CONNECTION"],
            username=cfg["DB_USERNAME"],
            password=cfg["DB_PASSWORD"],
            encrypt=default_encrypt,
            trust_cert="yes",
        )
        if ok:
            os.environ["DB_ENCRYPT"] = default_encrypt
            os.environ["DB_TRUST_CERT"] = "yes"
            print(f"[OK] SQL Server         : {cfg['DB_SERVER']} ({info})")
            return chosen_driver, cfg["DB_SERVER"]

    # 2) Otomatik yerel örnek keşfi:
    #    Öncelik: (a) Mevcut KamuDemirbasDB veritabanını barındıran çalışan örnek,
    #             (b) .\SQLEXPRESS > localhost (MSSQLSERVER) > diğer çalışan örnekler,
    #             (c) Yedek adaylar (., LocalDB)
    running_candidates, fallback_candidates = _discover_sql_candidates()
    first_reachable: tuple[str, str] | None = None

    for cand in running_candidates:
        ok, info, has_db = _test_sql_connection(
            driver=chosen_driver,
            server=cand,
            database="master",
            trusted="yes",
            encrypt=default_encrypt,
            trust_cert="yes",
            check_db_name=target_db_name,
        )
        if ok:
            if has_db:
                os.environ["DB_SERVER"] = cand
                os.environ["DB_TRUSTED_CONNECTION"] = "yes"
                os.environ["DB_ENCRYPT"] = default_encrypt
                os.environ["DB_TRUST_CERT"] = "yes"
                print(f"[OK] SQL Server         : {cand} ({info}) [mevcut {target_db_name}]")
                return chosen_driver, cand
            if first_reachable is None:
                first_reachable = (cand, info)

    if first_reachable is not None:
        cand, info = first_reachable
        os.environ["DB_SERVER"] = cand
        os.environ["DB_TRUSTED_CONNECTION"] = "yes"
        os.environ["DB_ENCRYPT"] = default_encrypt
        os.environ["DB_TRUST_CERT"] = "yes"
        print(f"[OK] SQL Server         : {cand} ({info})")
        return chosen_driver, cand

    for cand in fallback_candidates:
        ok, info, _ = _test_sql_connection(
            driver=chosen_driver,
            server=cand,
            database="master",
            trusted="yes",
            encrypt=default_encrypt,
            trust_cert="yes",
        )
        if ok:
            os.environ["DB_SERVER"] = cand
            os.environ["DB_TRUSTED_CONNECTION"] = "yes"
            os.environ["DB_ENCRYPT"] = default_encrypt
            os.environ["DB_TRUST_CERT"] = "yes"
            print(f"[OK] SQL Server         : {cand} ({info})")
            return chosen_driver, cand

    if not interactive or sys.stdin is None or not sys.stdin.isatty():
        print("\n[HATA] Yerel SQL Server örneğine otomatik bağlanılamadı.")
        print("SQL Server servisinin çalıştığından emin olun veya .exe yanına .env dosyası ekleyin.")
        sys.exit(1)

    print("\n[UYARI] Yerel SQL Server örneklerine Windows Authentication ile bağlanılamadı.")
    manual_srv = input(r"SQL Server sunucu adı [.\SQLEXPRESS]: ").strip() or r".\SQLEXPRESS"
    auth_mode = input("Kimlik doğrulama (1 = Windows Auth, 2 = SQL Server Auth) [1]: ").strip() or "1"
    if auth_mode == "2":
        trusted = "no"
        user = input("SQL kullanıcı adı [sa]: ").strip() or "sa"
        pwd = getpass.getpass("SQL şifresi: ")
    else:
        trusted = "yes"
        user = ""
        pwd = ""

    ok, info, _ = _test_sql_connection(
        driver=chosen_driver,
        server=manual_srv,
        database="master",
        trusted=trusted,
        username=user,
        password=pwd,
        encrypt=default_encrypt,
        trust_cert="yes",
        timeout=6,
    )
    if not ok:
        print(f"\n[HATA] SQL Server bağlantısı kurulamadı: {info}")
        _pause_on_exit(interactive)
        sys.exit(1)

    os.environ["DB_SERVER"] = manual_srv
    os.environ["DB_TRUSTED_CONNECTION"] = trusted
    os.environ["DB_USERNAME"] = user
    os.environ["DB_PASSWORD"] = pwd
    os.environ["DB_ENCRYPT"] = default_encrypt
    os.environ["DB_TRUST_CERT"] = "yes"
    print(f"[OK] SQL Server         : {manual_srv} ({info})")
    return chosen_driver, manual_srv


def _strip_sql_comments(sql_text: str) -> str:
    no_block = re.sub(r"/\*.*?\*/", "", sql_text, flags=re.DOTALL)
    no_line = re.sub(r"--[^\r\n]*", "", no_block)
    return no_line.strip()


def _ensure_database_installed(interactive: bool) -> None:
    from db import get_connection, get_db_config

    cfg = get_db_config()
    db_name = cfg["DB_DATABASE"]

    conn = get_connection(database="master", autocommit=True)
    try:
        cur = conn.cursor()
        cur.execute("SELECT DB_ID(?);", (db_name,))
        row = cur.fetchone()
        exists = bool(row and row[0] is not None)
        table_count = 0
        if exists:
            cur.execute(
                f"SELECT COUNT(*) FROM [{db_name}].INFORMATION_SCHEMA.TABLES WHERE TABLE_TYPE = 'BASE TABLE';"
            )
            t_row = cur.fetchone()
            table_count = int(t_row[0]) if t_row and t_row[0] is not None else 0

        if not exists or table_count == 0:
            sql_dir = _resolve_sql_dir()
            sql_files = [
                "01_Create_Database_And_Tables.sql",
                "02_Triggers.sql",
                "03_Stored_Procedures.sql",
                "04_Seed_Data.sql",
            ]
            print(f"==> '{db_name}' veritabanı bulunamadı; otomatik olarak kuruluyor...")
            for fname in sql_files:
                fpath = sql_dir / fname
                if not fpath.is_file():
                    raise FileNotFoundError(f"Gömülü SQL betiği bulunamadı: {fpath}")
                content = fpath.read_text(encoding="utf-8-sig")
                batches = re.split(r"(?im)^\s*GO\s*(?:--.*)?\r?$", content)
                for batch in batches:
                    if not _strip_sql_comments(batch):
                        continue
                    cur.execute(batch)
                    while cur.nextset():
                        pass
                print(f"    [+] Çalıştırıldı: {fname}")
    except Exception as exc:
        print(f"\n[HATA] Veritabanı hazırlığı sırasında hata oluştu: {exc}")
        _pause_on_exit(interactive)
        sys.exit(1)
    finally:
        conn.close()

    conn_db = get_connection(database=db_name, autocommit=True)
    try:
        cur = conn_db.cursor()
        cur.execute(
            """
            SELECT
                (SELECT COUNT(*) FROM sys.tables WHERE is_ms_shipped = 0),
                (SELECT COUNT(*) FROM sys.triggers),
                (SELECT COUNT(*) FROM sys.procedures),
                (SELECT COUNT(*) FROM dbo.DEMIRBAS),
                (SELECT COUNT(*) FROM dbo.SILINMIS_DEMIRBAS_KAYIT);
            """
        )
        s = cur.fetchone()
        print(
            f"[OK] Veritabanı Hazır   : {db_name} "
            f"({s[0]} Tablo, {s[1]} Trigger, {s[2]} SP, {s[3]} Demirbaş, {s[4]} Arşiv)"
        )
    finally:
        conn_db.close()


def _prepare_backup_directory(server_name: str) -> None:
    from db import get_db_config

    backup_dir = Path(get_db_config()["BACKUP_DIR"])
    try:
        backup_dir.mkdir(parents=True, exist_ok=True)
    except Exception:
        return

    if os.name != "nt":
        return

    svc_account = r"NT SERVICE\MSSQL$SQLEXPRESS"
    if server_name.lower() in {"localhost", ".", "(local)", "127.0.0.1"}:
        svc_account = r"NT SERVICE\MSSQLSERVER"
    else:
        m = re.match(r"^[.\\]+([^\\,]+)$", server_name)
        if m:
            svc_account = rf"NT SERVICE\MSSQL${m.group(1)}"

    try:
        subprocess.run(
            ["icacls", str(backup_dir), "/grant", f"{svc_account}:(OI)(CI)F", "/T"],
            capture_output=True,
            timeout=5,
        )
    except Exception:
        pass


def _pick_available_port(preferred_port: int) -> int:
    for candidate in (preferred_port, preferred_port + 1, preferred_port + 2, 8080):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                sock.bind(("127.0.0.1", candidate))
                return candidate
            except OSError:
                continue
    return preferred_port


def _open_browser_when_ready(url: str, health_url: str) -> None:
    deadline = time.time() + 15.0
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(health_url, timeout=1.5) as resp:
                if resp.status == 200:
                    break
        except Exception:
            pass
        time.sleep(0.4)
    try:
        webbrowser.open(url)
    except Exception:
        pass


def main() -> None:
    _configure_console_utf8()

    parser = argparse.ArgumentParser(
        description="Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi (.exe Sunucu)"
    )
    parser.add_argument("--host", default="127.0.0.1", help="Dinlenecek IP adresi (varsayılan: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8000, help="Dinlenecek port (varsayılan: 8000)")
    parser.add_argument("--no-browser", action="store_true", help="Tarayıcıyı otomatik açma")
    args = parser.parse_args()

    interactive = not args.no_browser

    print("========================================================================")
    print("  Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi — Taşınabilir Çalıştırıcı")
    print("  (Python veya Node.js kurulumu gerektirmez)")
    print("========================================================================")

    _, detected_server = _ensure_odbc_and_sql_server(interactive=interactive)
    _ensure_database_installed(interactive=interactive)
    _prepare_backup_directory(detected_server)

    port = _pick_available_port(args.port)
    os.environ["CORS_ORIGINS"] = (
        f"http://localhost:{port},http://127.0.0.1:{port},"
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000,http://127.0.0.1:8000"
    )

    from main import app

    app_url = f"http://localhost:{port}"
    health_url = f"http://127.0.0.1:{port}/api/health"

    print("------------------------------------------------------------------------")
    print(f"  Uygulama Arayüzü : {app_url}")
    print(f"  Swagger API Dok. : {app_url}/docs")
    print("  Hazır Girişler   : Admin / 1234  |  memur1 / 1234  |  izleyici1 / 1234")
    print("  Kapatmak İçin    : Bu pencereyi kapatın veya Ctrl+C tuşlarına basın.")
    print("------------------------------------------------------------------------")

    if not args.no_browser:
        threading.Thread(
            target=_open_browser_when_ready,
            args=(app_url, health_url),
            daemon=True,
        ).start()

    use_default_log = (
        sys.stdout is not None
        and sys.stderr is not None
        and hasattr(sys.stdout, "isatty")
        and hasattr(sys.stderr, "isatty")
    )
    uvicorn_kwargs = {
        "host": args.host,
        "port": port,
        "log_level": "info",
    }
    if not use_default_log:
        uvicorn_kwargs["log_config"] = None

    uvicorn.run(app, **uvicorn_kwargs)


if __name__ == "__main__":
    main()
