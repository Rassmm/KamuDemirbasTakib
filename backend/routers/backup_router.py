"""
Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi - Yedekleme ve Geri Yükleme Yönlendiricisi.

Yalnızca Admin yetkisine sahip kullanıcıların erişebildiği SQL Server tam yedek
(.bak) listeleme, yedek alma (BACKUP DATABASE) ve geri yükleme (RESTORE DATABASE)
uç noktalarını sağlar.
"""

from datetime import datetime
from pathlib import Path
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, field_validator
import pyodbc

try:
    from auth import require_admin
    from db import (
        db_cursor,
        extract_sql_error_message,
        get_db_config,
        validate_sql_identifier,
    )
except ImportError:
    from ..auth import require_admin
    from ..db import (
        db_cursor,
        extract_sql_error_message,
        get_db_config,
        validate_sql_identifier,
    )

router = APIRouter(prefix="/api", tags=["Yedekleme ve Geri Yükleme"])


class RestoreRequest(BaseModel):
    """Yedekten geri yükleme isteği şeması."""

    dosya_adi: str

    @field_validator("dosya_adi")
    @classmethod
    def check_dosya_adi(cls, value: str) -> str:
        temiz = value.strip()
        if not temiz:
            raise ValueError("Geri yüklenecek yedek dosya adı boş olamaz.")
        return temiz


def _list_bak_files(backup_dir: Path) -> list[dict[str, Any]]:
    if not backup_dir.exists() or not backup_dir.is_dir():
        return []

    files: list[dict[str, Any]] = []
    for entry in backup_dir.iterdir():
        if entry.is_file() and entry.suffix.lower() == ".bak":
            stat = entry.stat()
            files.append(
                {
                    "dosya_adi": entry.name,
                    "tam_yol": str(entry.resolve()),
                    "boyut_byte": stat.st_size,
                    "boyut_mb": round(stat.st_size / (1024 * 1024), 2),
                    "olusturulma_tarihi": datetime.fromtimestamp(stat.st_mtime).isoformat(),
                    "_mtime": stat.st_mtime,
                }
            )

    files.sort(key=lambda item: item["_mtime"], reverse=True)
    for item in files:
        item.pop("_mtime", None)
    return files


def _is_ntfs_access_error(raw_msg: str) -> bool:
    lowered = raw_msg.lower()
    return (
        "access is denied" in lowered
        or "cannot open backup device" in lowered
        or "erişim engellendi" in lowered
        or "(5)" in raw_msg
        or "(3201)" in raw_msg
    )


@router.get("/backups")
def list_backups(
    _current_user: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    """BACKUP_DIR klasöründeki mevcut .bak yedek dosyalarını listeler (Sadece Admin)."""
    cfg = get_db_config()
    backup_dir = Path(cfg["BACKUP_DIR"])
    return {
        "backup_dir": str(backup_dir),
        "yedekler": _list_bak_files(backup_dir),
    }


@router.post("/backup")
def create_backup(
    _current_user: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    """Veritabanının tam yedeğini (.bak) BACKUP DATABASE ile oluşturur (Sadece Admin)."""
    cfg = get_db_config()
    backup_dir = Path(cfg["BACKUP_DIR"])

    try:
        backup_dir.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=(
                f"Yedekleme klasörü ({backup_dir}) oluşturulamadı: {exc}. "
                "NT Service\\MSSQL$SQLEXPRESS ve uygulama servis izinlerini kontrol ediniz."
            ),
        ) from exc

    try:
        db_name = validate_sql_identifier(cfg["DB_DATABASE"])
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    filename = f"{db_name}_{timestamp}.bak"
    backup_path = backup_dir / filename
    backup_label = f"{db_name} Tam Yedek ({datetime.now().strftime('%Y-%m-%d %H:%M:%S')})"

    try:
        with db_cursor(autocommit=True) as (_, cursor):
            cursor.execute(
                f"BACKUP DATABASE [{db_name}] TO DISK = ? WITH FORMAT, INIT, NAME = ?;",
                (str(backup_path), backup_label),
            )
            while cursor.nextset():
                pass
    except pyodbc.Error as exc:
        raw_msg = str(exc)
        clean_msg = extract_sql_error_message(exc)
        if _is_ntfs_access_error(raw_msg):
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=(
                    f"Yedekleme başarısız: SQL Server servis hesabı "
                    f"(NT Service\\MSSQL$SQLEXPRESS), '{backup_dir}' klasörüne yazma iznine "
                    f"sahip değil veya yedek aygıtı açılamadı. Lütfen klasör NTFS izinlerini "
                    f"kontrol ediniz. Detay: {clean_msg}"
                ),
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Yedekleme hatası: {clean_msg}",
        ) from exc

    yedekler = _list_bak_files(backup_dir)
    olusturulan = next((y for y in yedekler if y["dosya_adi"] == filename), None)
    if olusturulan is None:
        olusturulan = {
            "dosya_adi": filename,
            "tam_yol": str(backup_path),
        }

    return {
        "message": f"Veritabanı yedeği başarıyla oluşturuldu: {filename}",
        "olusturulan_yedek": olusturulan,
        "backup_dir": str(backup_dir),
        "yedekler": yedekler,
    }


@router.post("/restore")
def restore_backup(
    payload: RestoreRequest,
    _current_user: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    """Seçilen .bak dosyasından veritabanını master üzerinden geri yükler (Sadece Admin)."""
    dosya_adi = payload.dosya_adi

    if (
        Path(dosya_adi).name != dosya_adi
        or "/" in dosya_adi
        or "\\" in dosya_adi
        or ".." in dosya_adi
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Geçersiz yedek dosya adı (dizin geçişine izin verilmez).",
        )

    if not dosya_adi.lower().endswith(".bak"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Yalnızca .bak uzantılı yedek dosyaları geri yüklenebilir.",
        )

    cfg = get_db_config()
    backup_dir = Path(cfg["BACKUP_DIR"])
    if not backup_dir.exists() or not backup_dir.is_dir():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Yedekleme klasörü bulunamadı: {backup_dir}",
        )

    resolved_dir = backup_dir.resolve()
    target_path = (resolved_dir / dosya_adi).resolve()
    if target_path.parent != resolved_dir:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Geçersiz yedek dosya yolu.",
        )

    if not target_path.is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Belirtilen yedek dosyası bulunamadı: {dosya_adi}",
        )

    try:
        db_name = validate_sql_identifier(cfg["DB_DATABASE"])
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    try:
        with db_cursor(database="master", autocommit=True) as (_, cursor):
            cursor.execute(
                f"ALTER DATABASE [{db_name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;"
            )
            while cursor.nextset():
                pass

            restore_error: Optional[Exception] = None
            try:
                cursor.execute(
                    f"RESTORE DATABASE [{db_name}] FROM DISK = ? WITH REPLACE;",
                    (str(target_path),),
                )
                while cursor.nextset():
                    pass
            except Exception as exc:
                restore_error = exc
                raise
            finally:
                try:
                    cursor.execute(f"ALTER DATABASE [{db_name}] SET MULTI_USER;")
                    while cursor.nextset():
                        pass
                except Exception:
                    if restore_error is None:
                        raise
    except pyodbc.Error as exc:
        raw_msg = str(exc)
        clean_msg = extract_sql_error_message(exc)
        if _is_ntfs_access_error(raw_msg):
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=(
                    f"Geri yükleme başarısız: SQL Server servis hesabı "
                    f"(NT Service\\MSSQL$SQLEXPRESS) '{target_path}' dosyasını okuyamadı. "
                    f"Klasör izinlerini kontrol ediniz. Detay: {clean_msg}"
                ),
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Geri yükleme hatası: {clean_msg}",
        ) from exc

    return {
        "message": f"'{db_name}' veritabanı '{dosya_adi}' yedeğinden başarıyla geri yüklendi.",
        "veritabani": db_name,
        "dosya_adi": dosya_adi,
    }
