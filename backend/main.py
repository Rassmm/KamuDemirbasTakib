"""
Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi - FastAPI Ana Uygulama Giriş Noktası.

Tüm REST API yönlendiricilerini, CORS yapılandırmasını ve veritabanı sağlık
kontrolü (/api/health) uç noktasını başlatır.
"""

import os
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
import pyodbc

load_dotenv(Path(__file__).resolve().parent / ".env", override=False)

try:
    from db import db_cursor, extract_sql_error_message, row_to_dict
    from routers.auth_router import router as auth_router
    from routers.backup_router import router as backup_router
    from routers.crud_router import router as crud_router
    from routers.import_export_router import router as import_export_router
    from routers.kullanici_router import router as kullanici_router
    from routers.rapor_router import router as rapor_router
except ImportError:
    from .db import db_cursor, extract_sql_error_message, row_to_dict
    from .routers.auth_router import router as auth_router
    from .routers.backup_router import router as backup_router
    from .routers.crud_router import router as crud_router
    from .routers.import_export_router import router as import_export_router
    from .routers.kullanici_router import router as kullanici_router
    from .routers.rapor_router import router as rapor_router

app = FastAPI(
    title="Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi API",
    description="FastAPI ve pyodbc (saf T-SQL) tabanlı kurumsal demirbaş, zimmet, bakım ve raporlama servisi.",
    version="1.0.0",
)

_raw_cors = os.getenv(
    "CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000",
)
_cors_origins = [origin.strip() for origin in _raw_cors.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(kullanici_router)
app.include_router(crud_router)
app.include_router(rapor_router)
app.include_router(import_export_router)
app.include_router(backup_router)


@app.get("/")
def root() -> dict[str, str]:
    """API kök bilgilendirme uç noktası."""
    return {
        "uygulama": "Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi API",
        "dokumantasyon": "/docs",
        "saglik": "/api/health",
    }


@app.get("/api/health", tags=["Sistem"])
def health_check() -> dict[str, Any]:
    """Veritabanı bağlantısını saf T-SQL sorgusu ile doğrular."""
    try:
        with db_cursor() as (_, cursor):
            cursor.execute("SELECT DB_NAME() AS veritabani, @@SERVERNAME AS sunucu;")
            info = row_to_dict(cursor, cursor.fetchone()) or {}
    except pyodbc.Error as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Veritabanı bağlantısı kurulamadı: {extract_sql_error_message(exc)}",
        ) from exc

    return {
        "status": "ok",
        "veritabani": info.get("veritabani"),
        "sunucu": info.get("sunucu"),
    }
