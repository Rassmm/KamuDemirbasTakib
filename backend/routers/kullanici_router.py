"""
Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi - Kullanıcı Yönetimi Yönlendiricisi.

Yalnızca Admin rolündeki kullanıcıların erişebildiği kullanıcı listeleme,
ekleme, güncelleme/yetki düzenleme ve silme uç noktalarını saf T-SQL ile sunar.
"""

import re
from typing import Any, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, field_validator
import pyodbc

try:
    from auth import ALLOWED_PERMISSION_COLUMNS, is_admin, require_admin
    from db import db_cursor, extract_sql_error_message, row_to_dict, rows_to_dicts
except ImportError:
    from ..auth import ALLOWED_PERMISSION_COLUMNS, is_admin, require_admin
    from ..db import db_cursor, extract_sql_error_message, row_to_dict, rows_to_dicts

router = APIRouter(prefix="/api/kullanicilar", tags=["Kullanıcı Yönetimi"])

ALLOWED_ROLES = {"Admin", "Personel", "Izleyici"}
_ERR_CODE_RE = re.compile(r"\((\d+)\)")


def _get_sql_error_codes(exc: Exception) -> set[int]:
    args = getattr(exc, "args", ())
    raw = " ".join(str(a) for a in args) if args else str(exc)
    return {int(code) for code in _ERR_CODE_RE.findall(raw)}


def _normalize_user_output(user: dict[str, Any]) -> dict[str, Any]:
    """API yanıtında şifre alanını gizler ve yetki bayraklarını bool olarak düzenler."""
    user.pop("Sifre", None)
    for col in ALLOWED_PERMISSION_COLUMNS:
        user[col] = bool(user.get(col))
    user["is_admin"] = is_admin(user)
    return user


def _validate_role(value: str) -> str:
    temiz = value.strip()
    if temiz not in ALLOWED_ROLES:
        raise ValueError(
            "Geçersiz rol değeri. İzin verilen roller: Admin, Personel, Izleyici."
        )
    return temiz


def _validate_username(value: str) -> str:
    temiz = value.strip()
    if len(temiz) < 2 or len(temiz) > 50:
        raise ValueError("Kullanıcı adı 2 ile 50 karakter arasında olmalıdır.")
    return temiz


class KullaniciCreate(BaseModel):
    """Yeni kullanıcı oluşturma şeması."""

    KullaniciAdi: str
    Sifre: str
    Rol: str = "Izleyici"
    OkumaYetki: bool = True
    EklemeYetki: bool = False
    GuncellemeYetki: bool = False
    SilmeYetki: bool = False

    @field_validator("KullaniciAdi")
    @classmethod
    def check_kullanici_adi(cls, value: str) -> str:
        return _validate_username(value)

    @field_validator("Sifre")
    @classmethod
    def check_sifre(cls, value: str) -> str:
        if len(value) < 1 or len(value) > 255:
            raise ValueError("Şifre 1 ile 255 karakter arasında olmalıdır.")
        return value

    @field_validator("Rol")
    @classmethod
    def check_rol(cls, value: str) -> str:
        return _validate_role(value)


class KullaniciUpdate(BaseModel):
    """Mevcut kullanıcı bilgilerini ve yetkilerini güncelleme şeması."""

    KullaniciAdi: Optional[str] = None
    Sifre: Optional[str] = None
    Rol: Optional[str] = None
    OkumaYetki: Optional[bool] = None
    EklemeYetki: Optional[bool] = None
    GuncellemeYetki: Optional[bool] = None
    SilmeYetki: Optional[bool] = None

    @field_validator("KullaniciAdi")
    @classmethod
    def check_kullanici_adi(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return _validate_username(value)

    @field_validator("Sifre")
    @classmethod
    def check_sifre(cls, value: Optional[str]) -> Optional[str]:
        if value is None or value == "":
            return None
        if len(value) > 255:
            raise ValueError("Şifre en fazla 255 karakter olabilir.")
        return value

    @field_validator("Rol")
    @classmethod
    def check_rol(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        return _validate_role(value)


@router.get("")
def list_kullanicilar(
    _current_user: dict[str, Any] = Depends(require_admin),
) -> list[dict[str, Any]]:
    """Tüm kullanıcıları şifre bilgisi olmadan listeler (Sadece Admin)."""
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SELECT KullaniciID, KullaniciAdi, Rol,
                       OkumaYetki, EklemeYetki, GuncellemeYetki, SilmeYetki
                FROM dbo.KULLANICI
                ORDER BY KullaniciID ASC;
                """
            )
            rows = rows_to_dicts(cursor)
    except pyodbc.Error as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=extract_sql_error_message(exc),
        ) from exc

    return [_normalize_user_output(row) for row in rows]


@router.post("", status_code=status.HTTP_201_CREATED)
def create_kullanici(
    payload: KullaniciCreate,
    _current_user: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    """Yeni kullanıcı kaydı oluşturur ve şifre hariç kaydı döner (Sadece Admin)."""
    is_admin_role = payload.Rol == "Admin" or payload.KullaniciAdi.lower() == "admin"
    okuma = True if is_admin_role else payload.OkumaYetki
    ekleme = True if is_admin_role else payload.EklemeYetki
    guncelleme = True if is_admin_role else payload.GuncellemeYetki
    silme = True if is_admin_role else payload.SilmeYetki

    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SET NOCOUNT ON;
                INSERT INTO dbo.KULLANICI (
                    KullaniciAdi, Sifre, Rol,
                    OkumaYetki, EklemeYetki, GuncellemeYetki, SilmeYetki
                )
                VALUES (?, ?, ?, ?, ?, ?, ?);
                SELECT CAST(SCOPE_IDENTITY() AS INT) AS KullaniciID;
                """,
                (
                    payload.KullaniciAdi,
                    payload.Sifre,
                    payload.Rol,
                    int(okuma),
                    int(ekleme),
                    int(guncelleme),
                    int(silme),
                ),
            )
            while cursor.description is None and cursor.nextset():
                pass
            id_row = cursor.fetchone()
            yeni_id = int(id_row[0]) if id_row and id_row[0] is not None else None

            if yeni_id is None:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Kullanıcı oluşturuldu ancak kimlik değeri alınamadı.",
                )

            cursor.execute(
                """
                SELECT KullaniciID, KullaniciAdi, Rol,
                       OkumaYetki, EklemeYetki, GuncellemeYetki, SilmeYetki
                FROM dbo.KULLANICI
                WHERE KullaniciID = ?;
                """,
                (yeni_id,),
            )
            created = row_to_dict(cursor, cursor.fetchone())
    except pyodbc.Error as exc:
        err_codes = _get_sql_error_codes(exc)
        raw_msg = str(exc)
        if 2627 in err_codes or 2601 in err_codes or "UQ_KULLANICI_KullaniciAdi" in raw_msg:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=extract_sql_error_message(exc),
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=extract_sql_error_message(exc),
        ) from exc

    if created is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Oluşturulan kullanıcı kaydı okunamadı.",
        )
    return _normalize_user_output(created)


@router.put("/{kullanici_id}")
def update_kullanici(
    kullanici_id: int,
    payload: KullaniciUpdate,
    _current_user: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    """Kullanıcı bilgilerini, rolünü ve CRUD yetkilerini günceller (Sadece Admin)."""
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SELECT KullaniciID, KullaniciAdi, Sifre, Rol,
                       OkumaYetki, EklemeYetki, GuncellemeYetki, SilmeYetki
                FROM dbo.KULLANICI
                WHERE KullaniciID = ?;
                """,
                (kullanici_id,),
            )
            existing = row_to_dict(cursor, cursor.fetchone())
            if existing is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Güncellenecek kullanıcı bulunamadı.",
                )

            yeni_kullanici_adi = (
                payload.KullaniciAdi
                if payload.KullaniciAdi is not None
                else str(existing["KullaniciAdi"])
            )
            yeni_sifre = (
                payload.Sifre
                if payload.Sifre is not None
                else str(existing["Sifre"])
            )
            yeni_rol = (
                payload.Rol
                if payload.Rol is not None
                else str(existing["Rol"])
            )
            yeni_okuma = (
                payload.OkumaYetki
                if payload.OkumaYetki is not None
                else bool(existing["OkumaYetki"])
            )
            yeni_ekleme = (
                payload.EklemeYetki
                if payload.EklemeYetki is not None
                else bool(existing["EklemeYetki"])
            )
            yeni_guncelleme = (
                payload.GuncellemeYetki
                if payload.GuncellemeYetki is not None
                else bool(existing["GuncellemeYetki"])
            )
            yeni_silme = (
                payload.SilmeYetki
                if payload.SilmeYetki is not None
                else bool(existing["SilmeYetki"])
            )

            if str(existing["KullaniciAdi"]).lower() == "admin":
                if yeni_kullanici_adi.lower() != "admin":
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Ana Admin hesabının kullanıcı adı değiştirilemez.",
                    )
                if yeni_rol != "Admin" or not (
                    yeni_okuma and yeni_ekleme and yeni_guncelleme and yeni_silme
                ):
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Ana Admin hesabının rolü Admin dışına çekilemez ve yetkileri kapatılamaz.",
                    )
            elif yeni_rol == "Admin":
                yeni_okuma = True
                yeni_ekleme = True
                yeni_guncelleme = True
                yeni_silme = True

            cursor.execute(
                """
                UPDATE dbo.KULLANICI
                SET KullaniciAdi = ?,
                    Sifre = ?,
                    Rol = ?,
                    OkumaYetki = ?,
                    EklemeYetki = ?,
                    GuncellemeYetki = ?,
                    SilmeYetki = ?
                WHERE KullaniciID = ?;
                """,
                (
                    yeni_kullanici_adi,
                    yeni_sifre,
                    yeni_rol,
                    int(yeni_okuma),
                    int(yeni_ekleme),
                    int(yeni_guncelleme),
                    int(yeni_silme),
                    kullanici_id,
                ),
            )

            cursor.execute(
                """
                SELECT KullaniciID, KullaniciAdi, Rol,
                       OkumaYetki, EklemeYetki, GuncellemeYetki, SilmeYetki
                FROM dbo.KULLANICI
                WHERE KullaniciID = ?;
                """,
                (kullanici_id,),
            )
            updated = row_to_dict(cursor, cursor.fetchone())
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        err_codes = _get_sql_error_codes(exc)
        raw_msg = str(exc)
        if 2627 in err_codes or 2601 in err_codes or "UQ_KULLANICI_KullaniciAdi" in raw_msg:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=extract_sql_error_message(exc),
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=extract_sql_error_message(exc),
        ) from exc

    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Güncellenen kullanıcı kaydı bulunamadı.",
        )
    return _normalize_user_output(updated)


@router.delete("/{kullanici_id}")
def delete_kullanici(
    kullanici_id: int,
    current_user: dict[str, Any] = Depends(require_admin),
) -> dict[str, Any]:
    """Kullanıcı kaydını siler; ana Admin, aktif oturum ve zimmetli kullanıcı silinemez."""
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SELECT KullaniciID, KullaniciAdi, Rol,
                       OkumaYetki, EklemeYetki, GuncellemeYetki, SilmeYetki
                FROM dbo.KULLANICI
                WHERE KullaniciID = ?;
                """,
                (kullanici_id,),
            )
            existing = row_to_dict(cursor, cursor.fetchone())
            if existing is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Silinecek kullanıcı bulunamadı.",
                )

            if str(existing["KullaniciAdi"]).lower() == "admin":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Ana Admin hesabı silinemez.",
                )

            if kullanici_id == current_user["KullaniciID"]:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Kendi aktif kullanıcı hesabınızı silemezsiniz.",
                )

            cursor.execute(
                "DELETE FROM dbo.KULLANICI WHERE KullaniciID = ?;",
                (kullanici_id,),
            )
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        err_codes = _get_sql_error_codes(exc)
        raw_msg = str(exc)
        if 547 in err_codes or "FK_ZIMMET_KULLANICI" in raw_msg:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Bu kullanıcıya ait zimmet işlem kayıtları bulunduğu için silinemez.",
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=extract_sql_error_message(exc),
        ) from exc

    return {
        "message": f"'{existing['KullaniciAdi']}' kullanıcısı başarıyla silindi.",
        "KullaniciID": kullanici_id,
    }
