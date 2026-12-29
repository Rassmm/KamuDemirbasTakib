"""
Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi - Veritabanı Bağlantı Modülü.

Bu modül herhangi bir ORM kullanmadan pyodbc üzerinden saf T-SQL bağlantısı,
dinamik ortam yapılandırması, session context yönetimi, JSON uyumlu veri
serileştirme ve SQL Server hata ayrıştırma yardımcılarını sağlar.
"""

from contextlib import contextmanager
from datetime import date, datetime
from decimal import Decimal
import os
from pathlib import Path
import re
import sys
from typing import Any, Generator, Optional

from dotenv import load_dotenv
import pyodbc


def load_app_dotenv() -> Optional[Path]:
    """Normal veya PyInstaller (.exe) çalışma moduna göre .env dosyasını yükler."""
    candidates: list[Path] = []
    if getattr(sys, "frozen", False):
        exe_dir = Path(sys.executable).resolve().parent
        candidates.append(exe_dir / ".env")
        candidates.append(exe_dir / "backend" / ".env")
    else:
        candidates.append(Path(__file__).resolve().parent / ".env")

    for env_path in candidates:
        if env_path.is_file():
            load_dotenv(env_path, override=False)
            return env_path
    return None


load_app_dotenv()

_IDENTIFIER_RE = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")
_ODBC_PREFIX_RE = re.compile(r"(?:\[Microsoft\]\[ODBC[^\]]*\]\[SQL Server\]|\[Microsoft\]\[ODBC[^\]]*\])")
_SQLSTATE_RE = re.compile(r"\[\w{5}\]\s*")
_TRAILING_ODBC_CODE_RE = re.compile(r"(?:\s*\(\d+\))?(?:\s*\(SQL[A-Za-z]+\))?\s*$")
_ERR_CODE_RE = re.compile(r"\((\d+)\)")
_DUP_KEY_RE = re.compile(r"The duplicate key value is \(([^)]+)\)", re.IGNORECASE)
_CONSTRAINT_NAME_RE = re.compile(r"(?:constraint|index)\s+['\"]([^'\"]+)['\"]", re.IGNORECASE)

_TRUTHY_VALUES = {"yes", "true", "1", "on"}


def _is_truthy(value: str) -> bool:
    return value.strip().lower() in _TRUTHY_VALUES


def get_db_config() -> dict[str, str]:
    """Ortam değişkenlerinden veritabanı ve yedekleme ayarlarını dinamik olarak okur."""
    return {
        "DB_DRIVER": os.getenv("DB_DRIVER", "ODBC Driver 18 for SQL Server").strip(),
        "DB_SERVER": os.getenv("DB_SERVER", r".\SQLEXPRESS").strip(),
        "DB_DATABASE": os.getenv("DB_DATABASE", "KamuDemirbasDB").strip(),
        "DB_TRUSTED_CONNECTION": os.getenv("DB_TRUSTED_CONNECTION", "yes").strip(),
        "DB_USERNAME": os.getenv("DB_USERNAME", "").strip(),
        "DB_PASSWORD": os.getenv("DB_PASSWORD", ""),
        "DB_ENCRYPT": os.getenv("DB_ENCRYPT", "yes").strip(),
        "DB_TRUST_CERT": os.getenv("DB_TRUST_CERT", "yes").strip(),
        "BACKUP_DIR": os.getenv("BACKUP_DIR", r"C:\SQLBackups").strip(),
    }


def validate_sql_identifier(name: str) -> str:
    """SQL tanımlayıcı adının yalnızca güvenli harf, rakam ve alt çizgiden oluştuğunu doğrular."""
    if not isinstance(name, str) or not _IDENTIFIER_RE.fullmatch(name):
        raise ValueError(
            f"Geçersiz SQL tanımlayıcısı: '{name}'. Yalnızca harf, rakam ve '_' kullanılabilir."
        )
    return name


def build_connection_string(database: Optional[str] = None) -> str:
    """Ortam ayarlarına göre Windows veya SQL Server Auth ODBC bağlantı dizesi oluşturur."""
    cfg = get_db_config()
    target_db = cfg["DB_DATABASE"] if database is None else database.strip()

    parts = [
        f"DRIVER={{{cfg['DB_DRIVER']}}}",
        f"SERVER={cfg['DB_SERVER']}",
    ]

    if target_db:
        parts.append(f"DATABASE={target_db}")

    if _is_truthy(cfg["DB_TRUSTED_CONNECTION"]):
        parts.append("Trusted_Connection=yes")
    else:
        parts.append(f"UID={cfg['DB_USERNAME']}")
        parts.append(f"PWD={cfg['DB_PASSWORD']}")

    encrypt_val = "yes" if _is_truthy(cfg["DB_ENCRYPT"]) else "no"
    trust_cert_val = "yes" if _is_truthy(cfg["DB_TRUST_CERT"]) else "no"
    parts.append(f"Encrypt={encrypt_val}")
    parts.append(f"TrustServerCertificate={trust_cert_val}")

    return ";".join(parts) + ";"


def get_connection(database: Optional[str] = None, autocommit: bool = False) -> pyodbc.Connection:
    """Belirtilen veritabanına yeni bir pyodbc bağlantısı açar."""
    conn_str = build_connection_string(database=database)
    return pyodbc.connect(conn_str, autocommit=autocommit)


@contextmanager
def db_cursor(
    database: Optional[str] = None,
    autocommit: bool = False,
) -> Generator[tuple[pyodbc.Connection, pyodbc.Cursor], None, None]:
    """Transaction yönetimini otomatik yapan güvenli (conn, cursor) bağlam yöneticisi."""
    conn = get_connection(database=database, autocommit=autocommit)
    cursor = conn.cursor()
    try:
        yield conn, cursor
        if not autocommit:
            conn.commit()
    except Exception:
        if not autocommit:
            try:
                conn.rollback()
            except Exception:
                pass
        raise
    finally:
        try:
            cursor.close()
        finally:
            conn.close()


def set_session_context(cursor: pyodbc.Cursor, kullanici_adi: Optional[str]) -> None:
    """Tetikleyicilerin (örn. silme arşivi) kullanıcıyı tanıması için SESSION_CONTEXT ayarlar."""
    cursor.execute(
        "EXEC sys.sp_set_session_context @key = N'KullaniciAdi', @value = ?;",
        (kullanici_adi,),
    )


def serialize_value(value: Any) -> Any:
    """pyodbc dönüş tiplerini JSON uyumlu Python temel tiplerine dönüştürür."""
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, bytes):
        return value.decode("utf-8", errors="replace")
    return value


def row_to_dict(cursor: pyodbc.Cursor, row: Any) -> Optional[dict[str, Any]]:
    """Tek bir pyodbc satırını sütun adlarıyla eşleşen sözlüğe çevirir."""
    if row is None or cursor.description is None:
        return None
    columns = [col[0] for col in cursor.description]
    return {col: serialize_value(val) for col, val in zip(columns, row)}


def rows_to_dicts(cursor: pyodbc.Cursor) -> list[dict[str, Any]]:
    """Cursor sonucundaki tüm satırları sözlük listesine çevirir."""
    if cursor.description is None:
        return []
    columns = [col[0] for col in cursor.description]
    return [
        {col: serialize_value(val) for col, val in zip(columns, row)}
        for row in cursor.fetchall()
    ]


def _clean_odbc_text(raw: str) -> str:
    """ODBC/SQLSTATE teknik ön ve son eklerini temizler."""
    text = _ODBC_PREFIX_RE.sub("", raw)
    text = _SQLSTATE_RE.sub("", text)
    text = _TRAILING_ODBC_CODE_RE.sub("", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text


def extract_sql_error_message(exc: Exception) -> str:
    """SQL Server / pyodbc istisnalarından okunabilir Türkçe hata mesajı üretir."""
    args = getattr(exc, "args", ())
    if len(args) >= 2 and isinstance(args[1], str):
        raw = args[1]
    elif args:
        raw = " ".join(str(a) for a in args)
    else:
        raw = str(exc)

    err_codes = {int(code) for code in _ERR_CODE_RE.findall(raw)}
    cleaned = _clean_odbc_text(raw)

    if 50000 in err_codes:
        return cleaned or "İş kuralı hatası oluştu."

    if 2627 in err_codes or 2601 in err_codes:
        dup_match = _DUP_KEY_RE.search(raw)
        if dup_match:
            return (
                f"Benzersiz kayıt ihlali: '{dup_match.group(1)}' değeri "
                "sistemde zaten kayıtlı."
            )
        constraint_match = _CONSTRAINT_NAME_RE.search(raw)
        if constraint_match:
            return (
                f"Benzersiz kayıt ihlali ({constraint_match.group(1)}): "
                "Girdiğiniz değer sistemde zaten mevcut."
            )
        return "Benzersiz kayıt ihlali: Girdiğiniz değer sistemde zaten kayıtlı."

    if 547 in err_codes:
        constraint_match = _CONSTRAINT_NAME_RE.search(raw)
        constraint_info = f" ({constraint_match.group(1)})" if constraint_match else ""
        upper_raw = raw.upper()
        if "CHECK CONSTRAINT" in upper_raw:
            return (
                f"Veri doğrulama kısıtlaması ihlali{constraint_info}: "
                "Girilen değer, tutar veya tarih aralığı geçersiz."
            )
        if "DELETE" in upper_raw and "REFERENCE" in upper_raw:
            return (
                f"İlişkili kayıt bulunduğu için silme işlemi engellendi{constraint_info}: "
                "Bu kayda bağlı alt kayıtlar mevcut."
            )
        if "FOREIGN KEY" in upper_raw or "REFERENCE" in upper_raw:
            return (
                f"Geçersiz ilişkili kayıt referansı{constraint_info}: "
                "Seçilen bağlı kayıt sistemde bulunamadı."
            )
        return f"Veri bütünlüğü kısıtlaması ihlali{constraint_info}: İşlem kurallara uygun değil."

    return cleaned or "Veritabanı işlemi sırasında beklenmeyen bir hata oluştu."
