# -*- mode: python ; coding: utf-8 -*-
from pathlib import Path
from PyInstaller.utils.hooks import collect_data_files, collect_submodules

PROJECT_ROOT = Path(SPECPATH).resolve()
BACKEND_DIR = PROJECT_ROOT / "backend"
FRONTEND_DIST = PROJECT_ROOT / "frontend" / "dist"
DATABASE_DIR = PROJECT_ROOT / "database"

datas = [
    (str(FRONTEND_DIST), "frontend/dist"),
    (str(DATABASE_DIR), "database"),
]
datas += collect_data_files("reportlab")

hiddenimports = [
    "main",
    "db",
    "auth",
    "routers",
    "routers.auth_router",
    "routers.backup_router",
    "routers.crud_router",
    "routers.import_export_router",
    "routers.kullanici_router",
    "routers.rapor_router",
    "pyodbc",
    "jwt",
    "openpyxl",
    "multipart",
    "python_multipart",
]
hiddenimports += collect_submodules("uvicorn")
hiddenimports += collect_submodules("reportlab")

excludes = [
    "tkinter",
    "unittest",
    "pytest",
    "httpx",
    "httpcore",
]

a = Analysis(
    [str(BACKEND_DIR / "exe_launcher.py")],
    pathex=[str(BACKEND_DIR)],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=excludes,
    noarchive=False,
    optimize=0,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    a.binaries,
    a.datas,
    [],
    name="KamuDemirbasTakip",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    upx_exclude=[],
    runtime_tmpdir=None,
    console=True,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)
