"""
Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi - Kimlik Doğrulama Yönlendiricisi.

Kullanıcı girişi (JWT üretimi) ve aktif oturum profil bilgisi uç noktalarını sunar.
"""

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, field_validator
import pyodbc

try:
    from auth import authenticate_user, create_access_token, get_current_user
    from db import extract_sql_error_message
except ImportError:
    from ..auth import authenticate_user, create_access_token, get_current_user
    from ..db import extract_sql_error_message

router = APIRouter(prefix="/api/auth", tags=["Kimlik Doğrulama"])


class LoginRequest(BaseModel):
    """Kullanıcı giriş isteği şeması."""

    kullanici_adi: str
    sifre: str

    @field_validator("kullanici_adi")
    @classmethod
    def validate_kullanici_adi(cls, value: str) -> str:
        temiz = value.strip()
        if not temiz:
            raise ValueError("Kullanıcı adı boş bırakılamaz.")
        return temiz

    @field_validator("sifre")
    @classmethod
    def validate_sifre(cls, value: str) -> str:
        if not value:
            raise ValueError("Şifre boş bırakılamaz.")
        return value


@router.post("/login")
def login(payload: LoginRequest) -> dict[str, Any]:
    """Kullanıcı adı ve şifreyi doğrular, başarılıysa Bearer JWT token döner."""
    try:
        user = authenticate_user(payload.kullanici_adi, payload.sifre)
    except pyodbc.Error as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=extract_sql_error_message(exc),
        ) from exc

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Kullanıcı adı veya şifre hatalı.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = create_access_token(user)
    return {
        "access_token": token,
        "token_type": "bearer",
        "kullanici": user,
    }


@router.get("/me")
def me(current_user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Geçerli oturumdaki kullanıcının güncel profil ve yetki bilgilerini döner."""
    return {"kullanici": current_user}
