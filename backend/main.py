"""
Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi - FastAPI Ana Uygulama Giriş Noktası.

Tüm REST API yönlendiricilerini, CORS yapılandırmasını ve veritabanı sağlık
kontrolü (/api/health) uç noktasını başlatır.
"""

import os
from pathlib import Path
import sys
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
import pyodbc

try:
    from db import db_cursor, extract_sql_error_message, load_app_dotenv, row_to_dict
    from routers.auth_router import router as auth_router
    from routers.backup_router import router as backup_router
    from routers.crud_router import router as crud_router
    from routers.import_export_router import router as import_export_router
    from routers.kullanici_router import router as kullanici_router
    from routers.rapor_router import router as rapor_router
except ImportError:
    from .db import db_cursor, extract_sql_error_message, load_app_dotenv, row_to_dict
    from .routers.auth_router import router as auth_router
    from .routers.backup_router import router as backup_router
    from .routers.crud_router import router as crud_router
    from .routers.import_export_router import router as import_export_router
    from .routers.kullanici_router import router as kullanici_router
    from .routers.rapor_router import router as rapor_router

load_app_dotenv()

app = FastAPI(
    title="Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi API",
    description="FastAPI ve pyodbc (saf T-SQL) tabanlı kurumsal demirbaş, zimmet, bakım ve raporlama servisi.",
    version="1.0.0",
)

_raw_cors = os.getenv(
    "CORS_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,http://localhost:8000,http://127.0.0.1:8000,http://localhost:3000",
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


def _resolve_frontend_dist_dir() -> Path:
    """Kaynak kod veya PyInstaller (.exe) moduna göre frontend/dist yolunu bulur."""
    if getattr(sys, "frozen", False):
        exe_dir = Path(sys.executable).resolve().parent
        external_dist = exe_dir / "frontend" / "dist"
        if (external_dist / "index.html").is_file():
            return external_dist
        meipass = Path(getattr(sys, "_MEIPASS", exe_dir))
        return meipass / "frontend" / "dist"
    return Path(__file__).resolve().parent.parent / "frontend" / "dist"


_FRONTEND_DIST_DIR = _resolve_frontend_dist_dir()
_FRONTEND_INDEX_FILE = _FRONTEND_DIST_DIR / "index.html"

if (_FRONTEND_DIST_DIR / "assets").is_dir():
    app.mount(
        "/assets",
        StaticFiles(directory=str(_FRONTEND_DIST_DIR / "assets")),
        name="frontend_assets",
    )


@app.get("/api", tags=["Sistem"])
def api_root() -> dict[str, str]:
    """API kök bilgilendirme uç noktası."""
    return {
        "uygulama": "Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi API",
        "dokumantasyon": "/docs",
        "saglik": "/api/health",
    }


@app.get("/", response_model=None)
def root() -> Any:
    """Derlenmiş React arayüzü mevcutsa doğrudan sunar (Node.js gerektirmez); yoksa API bilgisini döner."""
    if _FRONTEND_INDEX_FILE.is_file():
        return FileResponse(str(_FRONTEND_INDEX_FILE))
    return api_root()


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


@app.get("/{full_path:path}", include_in_schema=False, response_model=None)
def serve_spa_fallback(full_path: str) -> Any:
    """Tek sayfa uygulaması (SPA) statik dosyalarını ve yönlendirmelerini sunar."""
    reserved_prefixes = ("api/", "docs", "redoc", "openapi.json")
    if full_path == "api" or full_path.startswith(reserved_prefixes):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Kaynak bulunamadı.")

    if not _FRONTEND_INDEX_FILE.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Kaynak bulunamadı.")

    resolved_dist = _FRONTEND_DIST_DIR.resolve()
    candidate = (resolved_dist / full_path).resolve()
    if str(candidate).startswith(str(resolved_dist)) and candidate.is_file():
        return FileResponse(str(candidate))

    return FileResponse(str(_FRONTEND_INDEX_FILE))
