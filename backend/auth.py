"""
Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi - Kimlik Doğrulama ve Yetkilendirme Modülü.

Bu modül dbo.KULLANICI tablosu üzerinden saf T-SQL ile kimlik doğrulama,
PyJWT (HS256) ile Bearer token üretimi/doğrulaması ve satır/işlem bazlı
yetki (Okuma, Ekleme, Güncelleme, Silme, Admin) kontrollerini sağlar.
"""

from datetime import datetime, timedelta, timezone
import hmac
import os
from typing import Any, Callable, Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt

try:
    from db import db_cursor, row_to_dict
except ImportError:
    from .db import db_cursor, row_to_dict

ALLOWED_PERMISSION_COLUMNS = {
    "OkumaYetki",
    "EklemeYetki",
    "GuncellemeYetki",
    "SilmeYetki",
}

_PERMISSION_LABELS = {
    "OkumaYetki": "Okuma",
    "EklemeYetki": "Ekleme",
    "GuncellemeYetki": "Güncelleme",
    "SilmeYetki": "Silme",
}

_DEFAULT_JWT_SECRET = "kamu-demirbas-vtys-2026-gizli-anahtar-degistiriniz"
_DEFAULT_JWT_EXPIRE_MINUTES = 480

security = HTTPBearer(auto_error=False)


def _get_jwt_secret() -> str:
    return os.getenv("JWT_SECRET_KEY", _DEFAULT_JWT_SECRET).strip() or _DEFAULT_JWT_SECRET


def _get_jwt_expire_minutes() -> int:
    raw = os.getenv("JWT_EXPIRE_MINUTES", str(_DEFAULT_JWT_EXPIRE_MINUTES)).strip()
    try:
        minutes = int(raw)
        return minutes if minutes > 0 else _DEFAULT_JWT_EXPIRE_MINUTES
    except ValueError:
        return _DEFAULT_JWT_EXPIRE_MINUTES


def is_admin(user: dict[str, Any]) -> bool:
    """Kullanıcının Yönetici (Admin) yetkisine sahip olup olmadığını kontrol eder."""
    return (
        str(user.get("KullaniciAdi", "")).lower() == "admin"
        or str(user.get("Rol", "")) == "Admin"
    )


def _normalize_user_record(user: dict[str, Any]) -> dict[str, Any]:
    """Kullanıcı sözlüğündeki hassas alanları temizler ve yetki bayraklarını bool yapar."""
    user.pop("Sifre", None)
    for col in ALLOWED_PERMISSION_COLUMNS:
        user[col] = bool(user.get(col))
    user["is_admin"] = is_admin(user)
    return user


def authenticate_user(kullanici_adi: str, sifre: str) -> Optional[dict[str, Any]]:
    """Kullanıcı adı ve şifreyi dbo.KULLANICI tablosundan doğrular."""
    if not isinstance(kullanici_adi, str) or not isinstance(sifre, str):
        return None

    temiz_kullanici = kullanici_adi.strip()
    if not temiz_kullanici or not sifre:
        return None

    with db_cursor() as (_, cursor):
        cursor.execute(
            """
            SELECT KullaniciID, KullaniciAdi, Sifre, Rol,
                   OkumaYetki, EklemeYetki, GuncellemeYetki, SilmeYetki
            FROM dbo.KULLANICI
            WHERE KullaniciAdi = ?;
            """,
            (temiz_kullanici,),
        )
        row = cursor.fetchone()
        user = row_to_dict(cursor, row)

    if user is None:
        return None

    stored = str(user.get("Sifre") or "")
    if not hmac.compare_digest(stored.encode("utf-8"), sifre.encode("utf-8")):
        return None

    return _normalize_user_record(user)


def create_access_token(user: dict[str, Any]) -> str:
    """Doğrulanmış kullanıcı için HS256 algoritmasıyla JWT erişim anahtarı üretir."""
    now = datetime.now(timezone.utc)
    expire = now + timedelta(minutes=_get_jwt_expire_minutes())
    payload = {
        "sub": str(user["KullaniciID"]),
        "username": user["KullaniciAdi"],
        "rol": user["Rol"],
        "is_admin": is_admin(user),
        "iat": now,
        "exp": expire,
    }
    return jwt.encode(payload, _get_jwt_secret(), algorithm="HS256")


def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(security),
) -> dict[str, Any]:
    """Bearer JWT token'ı doğrular ve güncel kullanıcı yetkilerini veritabanından yükler."""
    auth_headers = {"WWW-Authenticate": "Bearer"}

    if (
        credentials is None
        or not credentials.credentials
        or credentials.scheme.lower() != "bearer"
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Kimlik doğrulama gerekli. Lütfen giriş yapınız.",
            headers=auth_headers,
        )

    try:
        payload = jwt.decode(
            credentials.credentials,
            _get_jwt_secret(),
            algorithms=["HS256"],
        )
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Oturum süreniz dolmuştur. Lütfen tekrar giriş yapınız.",
            headers=auth_headers,
        ) from exc
    except jwt.InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Geçersiz kimlik doğrulama anahtarı.",
            headers=auth_headers,
        ) from exc

    try:
        kullanici_id = int(payload.get("sub"))
    except (TypeError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token içeriğinde geçerli kullanıcı kimliği bulunamadı.",
            headers=auth_headers,
        ) from exc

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
        row = cursor.fetchone()
        user = row_to_dict(cursor, row)

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Kullanıcı hesabı sistemde bulunamadı.",
            headers=auth_headers,
        )

    return _normalize_user_record(user)


def require_admin(
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    """Yalnızca Yönetici (Admin) kullanıcıların erişebileceği uç noktalar için bağımlılık."""
    if not is_admin(user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Bu işlem için Yönetici (Admin) yetkisi gereklidir.",
        )
    return user


def require_permission(yetki_alani: str) -> Callable[..., dict[str, Any]]:
    """Belirtilen CRUD yetki sütununu (veya Admin rolünü) zorunlu kılan bağımlılık üretir."""
    if yetki_alani not in ALLOWED_PERMISSION_COLUMNS:
        raise ValueError(
            f"Geçersiz yetki sütunu: '{yetki_alani}'. "
            f"İzin verilenler: {sorted(ALLOWED_PERMISSION_COLUMNS)}"
        )

    def _permission_dependency(
        user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:
        if is_admin(user) or bool(user.get(yetki_alani)):
            return user
        yetki_etiketi = _PERMISSION_LABELS.get(yetki_alani, yetki_alani)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Bu işlem için '{yetki_etiketi}' ({yetki_alani}) yetkiniz bulunmamaktadır.",
        )

    return _permission_dependency
