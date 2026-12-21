"""
Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi - Temel CRUD ve İşlem Yönlendiricisi.

Bu modül Dashboard özeti ile Kategori, Tedarikçi, Birim, Oda/Lokasyon,
Personel, Demirbaş, Zimmet ve Bakım/Arıza tablolarının tüm okuma, ekleme,
güncelleme ve silme işlemlerini RBAC yetki kontrolleri ve saf T-SQL ile sunar.
"""

from datetime import date
import re
from typing import Any, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Query, status
from pydantic import BaseModel, field_validator
import pyodbc

try:
    from auth import require_permission
    from db import (
        db_cursor,
        extract_sql_error_message,
        row_to_dict,
        rows_to_dicts,
        set_session_context,
    )
except ImportError:
    from ..auth import require_permission
    from ..db import (
        db_cursor,
        extract_sql_error_message,
        row_to_dict,
        rows_to_dicts,
        set_session_context,
    )

router = APIRouter(prefix="/api", tags=["Temel Kayıtlar ve İşlemler"])

ALLOWED_DEMIRBAS_DURUMLARI = {"Depoda", "Zimmetli", "Arizali", "Hurda"}
_ERR_CODE_RE = re.compile(r"\((\d+)\)")
_TR_ASCII_TABLE = str.maketrans("çÇğĞıİöÖşŞüÜ", "cCgGiIoOsSuU")


def _fold_turkish_ascii(value: str) -> str:
    return value.translate(_TR_ASCII_TABLE)


def _get_sql_error_codes(exc: Exception) -> set[int]:
    args = getattr(exc, "args", ())
    raw = " ".join(str(a) for a in args) if args else str(exc)
    return {int(code) for code in _ERR_CODE_RE.findall(raw)}


def _handle_pyodbc_error(
    exc: pyodbc.Error,
    default_status: int = status.HTTP_500_INTERNAL_SERVER_ERROR,
) -> HTTPException:
    codes = _get_sql_error_codes(exc)
    msg = extract_sql_error_message(exc)
    if 2627 in codes or 2601 in codes:
        return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=msg)
    if 547 in codes or 50000 in codes or "HATA:" in msg:
        return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=msg)
    return HTTPException(status_code=default_status, detail=msg)


def _fetch_scalar_id(cursor: pyodbc.Cursor) -> Optional[int]:
    while cursor.description is None and cursor.nextset():
        pass
    row = cursor.fetchone()
    if row is None or row[0] is None:
        return None
    return int(row[0])


def _clean_required_str(value: str, field_label: str, min_len: int, max_len: int) -> str:
    temiz = value.strip()
    if len(temiz) < min_len or len(temiz) > max_len:
        raise ValueError(
            f"{field_label} {min_len} ile {max_len} karakter arasında olmalıdır."
        )
    return temiz


def _clean_optional_str(value: Optional[str], field_label: str, max_len: int) -> Optional[str]:
    if value is None:
        return None
    temiz = value.strip()
    if temiz == "":
        return None
    if len(temiz) > max_len:
        raise ValueError(f"{field_label} en fazla {max_len} karakter olabilir.")
    return temiz


# ------------------------------------------------------------------------------
# Pydantic Şemaları
# ------------------------------------------------------------------------------


class KategoriPayload(BaseModel):
    KategoriAdi: str
    AmortismanYili: int

    @field_validator("KategoriAdi")
    @classmethod
    def check_kategori_adi(cls, value: str) -> str:
        return _clean_required_str(value, "Kategori adı", 2, 100)

    @field_validator("AmortismanYili")
    @classmethod
    def check_amortisman_yili(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("Amortisman yılı 0'dan büyük olmalıdır.")
        return value


class TedarikciPayload(BaseModel):
    VergiNo: str
    FirmaAdi: str
    Telefon: Optional[str] = None

    @field_validator("VergiNo")
    @classmethod
    def check_vergi_no(cls, value: str) -> str:
        return _clean_required_str(value, "Vergi numarası", 1, 20)

    @field_validator("FirmaAdi")
    @classmethod
    def check_firma_adi(cls, value: str) -> str:
        return _clean_required_str(value, "Firma adı", 2, 150)

    @field_validator("Telefon")
    @classmethod
    def check_telefon(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value, "Telefon", 20)


class BirimPayload(BaseModel):
    BirimAdi: str
    DahiliTel: Optional[str] = None

    @field_validator("BirimAdi")
    @classmethod
    def check_birim_adi(cls, value: str) -> str:
        return _clean_required_str(value, "Birim adı", 2, 100)

    @field_validator("DahiliTel")
    @classmethod
    def check_dahili_tel(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value, "Dahili telefon", 20)


class OdaPayload(BaseModel):
    OdaNo: str
    KatNo: str
    BirimID: int

    @field_validator("OdaNo")
    @classmethod
    def check_oda_no(cls, value: str) -> str:
        return _clean_required_str(value, "Oda numarası", 1, 20)

    @field_validator("KatNo")
    @classmethod
    def check_kat_no(cls, value: str) -> str:
        return _clean_required_str(value, "Kat numarası", 1, 20)

    @field_validator("BirimID")
    @classmethod
    def check_birim_id(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("Geçerli bir BirimID seçilmelidir.")
        return value


class PersonelPayload(BaseModel):
    SicilNo: str
    Ad: str
    Soyad: str
    Unvan: Optional[str] = None
    AktifMi: bool = True
    BirimID: int

    @field_validator("SicilNo")
    @classmethod
    def check_sicil_no(cls, value: str) -> str:
        return _clean_required_str(value, "Sicil numarası", 1, 20)

    @field_validator("Ad")
    @classmethod
    def check_ad(cls, value: str) -> str:
        return _clean_required_str(value, "Ad", 1, 50)

    @field_validator("Soyad")
    @classmethod
    def check_soyad(cls, value: str) -> str:
        return _clean_required_str(value, "Soyad", 1, 50)

    @field_validator("Unvan")
    @classmethod
    def check_unvan(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value, "Ünvan", 100)

    @field_validator("BirimID")
    @classmethod
    def check_birim_id(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("Geçerli bir BirimID seçilmelidir.")
        return value


class DemirbasPayload(BaseModel):
    BarkodNo: str
    DemirbasAdi: str
    MarkaModel: Optional[str] = None
    SeriNo: str
    AlimTarihi: date
    AlimFiyati: float
    Durum: str = "Depoda"
    KategoriID: int
    TedarikciID: int

    @field_validator("BarkodNo")
    @classmethod
    def check_barkod_no(cls, value: str) -> str:
        return _clean_required_str(value, "Barkod numarası", 1, 50)

    @field_validator("DemirbasAdi")
    @classmethod
    def check_demirbas_adi(cls, value: str) -> str:
        return _clean_required_str(value, "Demirbaş adı", 1, 150)

    @field_validator("MarkaModel")
    @classmethod
    def check_marka_model(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value, "Marka/Model", 150)

    @field_validator("SeriNo")
    @classmethod
    def check_seri_no(cls, value: str) -> str:
        return _clean_required_str(value, "Seri numarası", 1, 100)

    @field_validator("AlimFiyati")
    @classmethod
    def check_alim_fiyati(cls, value: float) -> float:
        if value <= 0:
            raise ValueError("Alım fiyatı 0'dan büyük olmalıdır.")
        return value

    @field_validator("Durum")
    @classmethod
    def check_durum(cls, value: str) -> str:
        temiz = value.strip()
        if temiz not in ALLOWED_DEMIRBAS_DURUMLARI:
            raise ValueError(
                "Geçersiz durum değeri. İzin verilen değerler: "
                "Depoda, Zimmetli, Arizali, Hurda."
            )
        return temiz

    @field_validator("KategoriID")
    @classmethod
    def check_kategori_id(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("Geçerli bir KategoriID seçilmelidir.")
        return value

    @field_validator("TedarikciID")
    @classmethod
    def check_tedarikci_id(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("Geçerli bir TedarikciID seçilmelidir.")
        return value


class ZimmetCreatePayload(BaseModel):
    DemirbasID: int
    PersonelID: int
    ZimmetTarihi: Optional[date] = None
    IadeTarihi: Optional[date] = None
    Aciklama: Optional[str] = None

    @field_validator("DemirbasID")
    @classmethod
    def check_demirbas_id(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("Geçerli bir DemirbasID seçilmelidir.")
        return value

    @field_validator("PersonelID")
    @classmethod
    def check_personel_id(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("Geçerli bir PersonelID seçilmelidir.")
        return value

    @field_validator("Aciklama")
    @classmethod
    def check_aciklama(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value, "Açıklama", 300)


class ZimmetUpdatePayload(BaseModel):
    DemirbasID: Optional[int] = None
    PersonelID: Optional[int] = None
    ZimmetTarihi: Optional[date] = None
    IadeTarihi: Optional[date] = None
    Aciklama: Optional[str] = None

    @field_validator("DemirbasID")
    @classmethod
    def check_demirbas_id(cls, value: Optional[int]) -> Optional[int]:
        if value is not None and value <= 0:
            raise ValueError("Geçerli bir DemirbasID seçilmelidir.")
        return value

    @field_validator("PersonelID")
    @classmethod
    def check_personel_id(cls, value: Optional[int]) -> Optional[int]:
        if value is not None and value <= 0:
            raise ValueError("Geçerli bir PersonelID seçilmelidir.")
        return value

    @field_validator("Aciklama")
    @classmethod
    def check_aciklama(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value, "Açıklama", 300)


class ZimmetIadePayload(BaseModel):
    IadeTarihi: Optional[date] = None
    Aciklama: Optional[str] = None

    @field_validator("Aciklama")
    @classmethod
    def check_aciklama(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value, "Açıklama", 300)


class BakimCreatePayload(BaseModel):
    DemirbasID: int
    ArizaTarihi: Optional[date] = None
    BitisTarihi: Optional[date] = None
    Maliyet: float = 0.0
    YapilanIslem: Optional[str] = None

    @field_validator("DemirbasID")
    @classmethod
    def check_demirbas_id(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("Geçerli bir DemirbasID seçilmelidir.")
        return value

    @field_validator("Maliyet")
    @classmethod
    def check_maliyet(cls, value: float) -> float:
        if value < 0:
            raise ValueError("Bakım maliyeti negatif olamaz.")
        return value

    @field_validator("YapilanIslem")
    @classmethod
    def check_yapilan_islem(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value, "Yapılan işlem", 500)


class BakimUpdatePayload(BaseModel):
    DemirbasID: Optional[int] = None
    ArizaTarihi: Optional[date] = None
    BitisTarihi: Optional[date] = None
    Maliyet: Optional[float] = None
    YapilanIslem: Optional[str] = None

    @field_validator("DemirbasID")
    @classmethod
    def check_demirbas_id(cls, value: Optional[int]) -> Optional[int]:
        if value is not None and value <= 0:
            raise ValueError("Geçerli bir DemirbasID seçilmelidir.")
        return value

    @field_validator("Maliyet")
    @classmethod
    def check_maliyet(cls, value: Optional[float]) -> Optional[float]:
        if value is not None and value < 0:
            raise ValueError("Bakım maliyeti negatif olamaz.")
        return value

    @field_validator("YapilanIslem")
    @classmethod
    def check_yapilan_islem(cls, value: Optional[str]) -> Optional[str]:
        return _clean_optional_str(value, "Yapılan işlem", 500)


# ------------------------------------------------------------------------------
# Yardımcı SELECT Sorguları
# ------------------------------------------------------------------------------

_DEMIRBAS_SELECT_SQL = """
SELECT
    d.DemirbasID,
    d.BarkodNo,
    d.DemirbasAdi,
    d.MarkaModel,
    d.SeriNo,
    d.AlimTarihi,
    d.AlimFiyati,
    d.Durum,
    d.KategoriID,
    k.KategoriAdi,
    k.AmortismanYili,
    d.TedarikciID,
    t.FirmaAdi AS TedarikciFirma,
    t.VergiNo,
    z.ZimmetID AS AktifZimmetID,
    z.ZimmetTarihi AS AktifZimmetTarihi,
    z.PersonelID AS ZimmetliPersonelID,
    p.SicilNo AS ZimmetliSicilNo,
    (p.Ad + N' ' + p.Soyad) AS ZimmetliPersonel,
    b.BirimAdi AS ZimmetliBirim,
    ob.BakimID AS AcikBakimID
FROM dbo.DEMIRBAS AS d
INNER JOIN dbo.KATEGORI AS k ON d.KategoriID = k.KategoriID
INNER JOIN dbo.TEDARIKCI AS t ON d.TedarikciID = t.TedarikciID
LEFT JOIN dbo.ZIMMET AS z ON z.DemirbasID = d.DemirbasID AND z.IadeTarihi IS NULL
LEFT JOIN dbo.PERSONEL AS p ON z.PersonelID = p.PersonelID
LEFT JOIN dbo.BIRIM AS b ON p.BirimID = b.BirimID
OUTER APPLY (
    SELECT TOP 1 ba.BakimID
    FROM dbo.BAKIM_ARIZA AS ba
    WHERE ba.DemirbasID = d.DemirbasID AND ba.BitisTarihi IS NULL
    ORDER BY ba.BakimID DESC
) AS ob
"""

_ZIMMET_SELECT_SQL = """
SELECT
    z.ZimmetID,
    z.ZimmetTarihi,
    z.IadeTarihi,
    CASE
        WHEN z.IadeTarihi IS NULL THEN N'Aktif Zimmet'
        ELSE N'İade Edildi'
    END AS ZimmetDurumu,
    z.Aciklama,
    z.DemirbasID,
    d.BarkodNo,
    d.DemirbasAdi,
    d.MarkaModel,
    d.SeriNo,
    d.Durum AS DemirbasDurumu,
    z.PersonelID,
    p.SicilNo,
    p.Ad,
    p.Soyad,
    (p.Ad + N' ' + p.Soyad) AS AdSoyad,
    b.BirimID,
    b.BirimAdi,
    z.IslemYapanKullaniciID,
    kul.KullaniciAdi AS IslemYapanKullanici
FROM dbo.ZIMMET AS z
INNER JOIN dbo.DEMIRBAS AS d ON z.DemirbasID = d.DemirbasID
INNER JOIN dbo.PERSONEL AS p ON z.PersonelID = p.PersonelID
INNER JOIN dbo.BIRIM AS b ON p.BirimID = b.BirimID
INNER JOIN dbo.KULLANICI AS kul ON z.IslemYapanKullaniciID = kul.KullaniciID
"""

_BAKIM_SELECT_SQL = """
SELECT
    ba.BakimID,
    ba.ArizaTarihi,
    ba.BitisTarihi,
    CASE
        WHEN ba.BitisTarihi IS NULL THEN N'Devam Ediyor'
        ELSE N'Tamamlandı'
    END AS BakimDurumu,
    ba.Maliyet,
    ba.YapilanIslem,
    ba.DemirbasID,
    d.BarkodNo,
    d.DemirbasAdi,
    d.MarkaModel,
    d.Durum AS DemirbasDurumu,
    k.KategoriAdi
FROM dbo.BAKIM_ARIZA AS ba
INNER JOIN dbo.DEMIRBAS AS d ON ba.DemirbasID = d.DemirbasID
INNER JOIN dbo.KATEGORI AS k ON d.KategoriID = k.KategoriID
"""


# ------------------------------------------------------------------------------
# 1. Dashboard Özeti
# ------------------------------------------------------------------------------


@router.get("/dashboard/ozet")
def get_dashboard_ozet(
    _user: dict[str, Any] = Depends(require_permission("OkumaYetki")),
) -> dict[str, Any]:
    """Kurum envanteri, zimmet, bakım maliyeti ve personel istatistiklerini döner."""
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SELECT
                    (SELECT COUNT(*) FROM dbo.DEMIRBAS) AS ToplamDemirbas,
                    (SELECT ISNULL(SUM(AlimFiyati), 0) FROM dbo.DEMIRBAS) AS ToplamDemirbasDegeri,
                    (SELECT COUNT(*) FROM dbo.DEMIRBAS WHERE Durum = N'Depoda') AS DepodaSayisi,
                    (SELECT COUNT(*) FROM dbo.DEMIRBAS WHERE Durum = N'Zimmetli') AS ZimmetliSayisi,
                    (SELECT COUNT(*) FROM dbo.DEMIRBAS WHERE Durum = N'Arizali') AS ArizaliSayisi,
                    (SELECT COUNT(*) FROM dbo.DEMIRBAS WHERE Durum = N'Hurda') AS HurdaSayisi,
                    (SELECT COUNT(*) FROM dbo.ZIMMET WHERE IadeTarihi IS NULL) AS AktifZimmetSayisi,
                    (SELECT COUNT(*) FROM dbo.BAKIM_ARIZA WHERE BitisTarihi IS NULL) AS AcikBakimSayisi,
                    (SELECT ISNULL(SUM(Maliyet), 0) FROM dbo.BAKIM_ARIZA) AS ToplamBakimMaliyeti,
                    (SELECT COUNT(*) FROM dbo.PERSONEL) AS ToplamPersonel,
                    (SELECT COUNT(*) FROM dbo.PERSONEL WHERE AktifMi = 1) AS AktifPersonel,
                    (SELECT COUNT(*) FROM dbo.BIRIM) AS BirimSayisi,
                    (SELECT COUNT(*) FROM dbo.KATEGORI) AS KategoriSayisi,
                    (SELECT COUNT(*) FROM dbo.TEDARIKCI) AS TedarikciSayisi,
                    (SELECT COUNT(*) FROM dbo.SILINMIS_DEMIRBAS_KAYIT) AS SilinmisDemirbasSayisi;
                """
            )
            ozet = row_to_dict(cursor, cursor.fetchone())
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc) from exc

    if ozet is None:
        ozet = {}

    ozet["durum_dagilimi"] = {
        "Depoda": ozet.get("DepodaSayisi", 0),
        "Zimmetli": ozet.get("ZimmetliSayisi", 0),
        "Arizali": ozet.get("ArizaliSayisi", 0),
        "Hurda": ozet.get("HurdaSayisi", 0),
    }
    return ozet


# ------------------------------------------------------------------------------
# 2. Kategoriler (/api/kategoriler)
# ------------------------------------------------------------------------------


@router.get("/kategoriler")
def list_kategoriler(
    _user: dict[str, Any] = Depends(require_permission("OkumaYetki")),
) -> list[dict[str, Any]]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SELECT KategoriID, KategoriAdi, AmortismanYili
                FROM dbo.KATEGORI
                ORDER BY KategoriAdi ASC;
                """
            )
            return rows_to_dicts(cursor)
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc) from exc


@router.post("/kategoriler", status_code=status.HTTP_201_CREATED)
def create_kategori(
    payload: KategoriPayload,
    _user: dict[str, Any] = Depends(require_permission("EklemeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SET NOCOUNT ON;
                INSERT INTO dbo.KATEGORI (KategoriAdi, AmortismanYili)
                VALUES (?, ?);
                SELECT CAST(SCOPE_IDENTITY() AS INT) AS KategoriID;
                """,
                (payload.KategoriAdi, payload.AmortismanYili),
            )
            yeni_id = _fetch_scalar_id(cursor)
            if yeni_id is None:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Kategori oluşturuldu ancak kimlik değeri alınamadı.",
                )
            cursor.execute(
                """
                SELECT KategoriID, KategoriAdi, AmortismanYili
                FROM dbo.KATEGORI
                WHERE KategoriID = ?;
                """,
                (yeni_id,),
            )
            created = row_to_dict(cursor, cursor.fetchone())
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    if created is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Oluşturulan kategori kaydı okunamadı.",
        )
    return created


@router.put("/kategoriler/{kategori_id}")
def update_kategori(
    kategori_id: int,
    payload: KategoriPayload,
    _user: dict[str, Any] = Depends(require_permission("GuncellemeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                "SELECT KategoriID FROM dbo.KATEGORI WHERE KategoriID = ?;",
                (kategori_id,),
            )
            if cursor.fetchone() is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Güncellenecek kategori bulunamadı.",
                )
            cursor.execute(
                """
                UPDATE dbo.KATEGORI
                SET KategoriAdi = ?, AmortismanYili = ?
                WHERE KategoriID = ?;
                """,
                (payload.KategoriAdi, payload.AmortismanYili, kategori_id),
            )
            cursor.execute(
                """
                SELECT KategoriID, KategoriAdi, AmortismanYili
                FROM dbo.KATEGORI
                WHERE KategoriID = ?;
                """,
                (kategori_id,),
            )
            updated = row_to_dict(cursor, cursor.fetchone())
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Güncellenen kategori bulunamadı.",
        )
    return updated


@router.delete("/kategoriler/{kategori_id}")
def delete_kategori(
    kategori_id: int,
    _user: dict[str, Any] = Depends(require_permission("SilmeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                "SELECT KategoriID, KategoriAdi FROM dbo.KATEGORI WHERE KategoriID = ?;",
                (kategori_id,),
            )
            existing = row_to_dict(cursor, cursor.fetchone())
            if existing is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Silinecek kategori bulunamadı.",
                )
            cursor.execute(
                "DELETE FROM dbo.KATEGORI WHERE KategoriID = ?;",
                (kategori_id,),
            )
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    return {
        "message": f"'{existing['KategoriAdi']}' kategorisi silindi.",
        "KategoriID": kategori_id,
    }


# ------------------------------------------------------------------------------
# 3. Tedarikçiler (/api/tedarikciler)
# ------------------------------------------------------------------------------


@router.get("/tedarikciler")
def list_tedarikciler(
    _user: dict[str, Any] = Depends(require_permission("OkumaYetki")),
) -> list[dict[str, Any]]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SELECT TedarikciID, VergiNo, FirmaAdi, Telefon
                FROM dbo.TEDARIKCI
                ORDER BY FirmaAdi ASC;
                """
            )
            return rows_to_dicts(cursor)
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc) from exc


@router.post("/tedarikciler", status_code=status.HTTP_201_CREATED)
def create_tedarikci(
    payload: TedarikciPayload,
    _user: dict[str, Any] = Depends(require_permission("EklemeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SET NOCOUNT ON;
                INSERT INTO dbo.TEDARIKCI (VergiNo, FirmaAdi, Telefon)
                VALUES (?, ?, ?);
                SELECT CAST(SCOPE_IDENTITY() AS INT) AS TedarikciID;
                """,
                (payload.VergiNo, payload.FirmaAdi, payload.Telefon),
            )
            yeni_id = _fetch_scalar_id(cursor)
            if yeni_id is None:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Tedarikçi oluşturuldu ancak kimlik değeri alınamadı.",
                )
            cursor.execute(
                """
                SELECT TedarikciID, VergiNo, FirmaAdi, Telefon
                FROM dbo.TEDARIKCI
                WHERE TedarikciID = ?;
                """,
                (yeni_id,),
            )
            created = row_to_dict(cursor, cursor.fetchone())
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    if created is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Oluşturulan tedarikçi kaydı okunamadı.",
        )
    return created


@router.put("/tedarikciler/{tedarikci_id}")
def update_tedarikci(
    tedarikci_id: int,
    payload: TedarikciPayload,
    _user: dict[str, Any] = Depends(require_permission("GuncellemeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                "SELECT TedarikciID FROM dbo.TEDARIKCI WHERE TedarikciID = ?;",
                (tedarikci_id,),
            )
            if cursor.fetchone() is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Güncellenecek tedarikçi bulunamadı.",
                )
            cursor.execute(
                """
                UPDATE dbo.TEDARIKCI
                SET VergiNo = ?, FirmaAdi = ?, Telefon = ?
                WHERE TedarikciID = ?;
                """,
                (payload.VergiNo, payload.FirmaAdi, payload.Telefon, tedarikci_id),
            )
            cursor.execute(
                """
                SELECT TedarikciID, VergiNo, FirmaAdi, Telefon
                FROM dbo.TEDARIKCI
                WHERE TedarikciID = ?;
                """,
                (tedarikci_id,),
            )
            updated = row_to_dict(cursor, cursor.fetchone())
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Güncellenen tedarikçi bulunamadı.",
        )
    return updated


@router.delete("/tedarikciler/{tedarikci_id}")
def delete_tedarikci(
    tedarikci_id: int,
    _user: dict[str, Any] = Depends(require_permission("SilmeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                "SELECT TedarikciID, FirmaAdi FROM dbo.TEDARIKCI WHERE TedarikciID = ?;",
                (tedarikci_id,),
            )
            existing = row_to_dict(cursor, cursor.fetchone())
            if existing is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Silinecek tedarikçi bulunamadı.",
                )
            cursor.execute(
                "DELETE FROM dbo.TEDARIKCI WHERE TedarikciID = ?;",
                (tedarikci_id,),
            )
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    return {
        "message": f"'{existing['FirmaAdi']}' tedarikçisi silindi.",
        "TedarikciID": tedarikci_id,
    }


# ------------------------------------------------------------------------------
# 4. Birimler (/api/birimler)
# ------------------------------------------------------------------------------


@router.get("/birimler")
def list_birimler(
    _user: dict[str, Any] = Depends(require_permission("OkumaYetki")),
) -> list[dict[str, Any]]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SELECT BirimID, BirimAdi, DahiliTel
                FROM dbo.BIRIM
                ORDER BY BirimAdi ASC;
                """
            )
            return rows_to_dicts(cursor)
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc) from exc


@router.post("/birimler", status_code=status.HTTP_201_CREATED)
def create_birim(
    payload: BirimPayload,
    _user: dict[str, Any] = Depends(require_permission("EklemeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SET NOCOUNT ON;
                INSERT INTO dbo.BIRIM (BirimAdi, DahiliTel)
                VALUES (?, ?);
                SELECT CAST(SCOPE_IDENTITY() AS INT) AS BirimID;
                """,
                (payload.BirimAdi, payload.DahiliTel),
            )
            yeni_id = _fetch_scalar_id(cursor)
            if yeni_id is None:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Birim oluşturuldu ancak kimlik değeri alınamadı.",
                )
            cursor.execute(
                """
                SELECT BirimID, BirimAdi, DahiliTel
                FROM dbo.BIRIM
                WHERE BirimID = ?;
                """,
                (yeni_id,),
            )
            created = row_to_dict(cursor, cursor.fetchone())
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    if created is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Oluşturulan birim kaydı okunamadı.",
        )
    return created


@router.put("/birimler/{birim_id}")
def update_birim(
    birim_id: int,
    payload: BirimPayload,
    _user: dict[str, Any] = Depends(require_permission("GuncellemeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                "SELECT BirimID FROM dbo.BIRIM WHERE BirimID = ?;",
                (birim_id,),
            )
            if cursor.fetchone() is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Güncellenecek birim bulunamadı.",
                )
            cursor.execute(
                """
                UPDATE dbo.BIRIM
                SET BirimAdi = ?, DahiliTel = ?
                WHERE BirimID = ?;
                """,
                (payload.BirimAdi, payload.DahiliTel, birim_id),
            )
            cursor.execute(
                """
                SELECT BirimID, BirimAdi, DahiliTel
                FROM dbo.BIRIM
                WHERE BirimID = ?;
                """,
                (birim_id,),
            )
            updated = row_to_dict(cursor, cursor.fetchone())
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Güncellenen birim bulunamadı.",
        )
    return updated


@router.delete("/birimler/{birim_id}")
def delete_birim(
    birim_id: int,
    _user: dict[str, Any] = Depends(require_permission("SilmeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                "SELECT BirimID, BirimAdi FROM dbo.BIRIM WHERE BirimID = ?;",
                (birim_id,),
            )
            existing = row_to_dict(cursor, cursor.fetchone())
            if existing is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Silinecek birim bulunamadı.",
                )
            cursor.execute(
                "DELETE FROM dbo.BIRIM WHERE BirimID = ?;",
                (birim_id,),
            )
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    return {
        "message": f"'{existing['BirimAdi']}' birimi silindi.",
        "BirimID": birim_id,
    }


# ------------------------------------------------------------------------------
# 5. Odalar / Lokasyonlar (/api/odalar)
# ------------------------------------------------------------------------------


@router.get("/odalar")
def list_odalar(
    _user: dict[str, Any] = Depends(require_permission("OkumaYetki")),
) -> list[dict[str, Any]]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SELECT o.OdaID, o.OdaNo, o.KatNo, o.BirimID, b.BirimAdi
                FROM dbo.ODA_LOKASYON AS o
                INNER JOIN dbo.BIRIM AS b ON o.BirimID = b.BirimID
                ORDER BY b.BirimAdi ASC, o.OdaNo ASC;
                """
            )
            return rows_to_dicts(cursor)
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc) from exc


@router.post("/odalar", status_code=status.HTTP_201_CREATED)
def create_oda(
    payload: OdaPayload,
    _user: dict[str, Any] = Depends(require_permission("EklemeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SET NOCOUNT ON;
                INSERT INTO dbo.ODA_LOKASYON (OdaNo, KatNo, BirimID)
                VALUES (?, ?, ?);
                SELECT CAST(SCOPE_IDENTITY() AS INT) AS OdaID;
                """,
                (payload.OdaNo, payload.KatNo, payload.BirimID),
            )
            yeni_id = _fetch_scalar_id(cursor)
            if yeni_id is None:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Oda kaydı oluşturuldu ancak kimlik değeri alınamadı.",
                )
            cursor.execute(
                """
                SELECT o.OdaID, o.OdaNo, o.KatNo, o.BirimID, b.BirimAdi
                FROM dbo.ODA_LOKASYON AS o
                INNER JOIN dbo.BIRIM AS b ON o.BirimID = b.BirimID
                WHERE o.OdaID = ?;
                """,
                (yeni_id,),
            )
            created = row_to_dict(cursor, cursor.fetchone())
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    if created is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Oluşturulan oda kaydı okunamadı.",
        )
    return created


@router.put("/odalar/{oda_id}")
def update_oda(
    oda_id: int,
    payload: OdaPayload,
    _user: dict[str, Any] = Depends(require_permission("GuncellemeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                "SELECT OdaID FROM dbo.ODA_LOKASYON WHERE OdaID = ?;",
                (oda_id,),
            )
            if cursor.fetchone() is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Güncellenecek oda kaydı bulunamadı.",
                )
            cursor.execute(
                """
                UPDATE dbo.ODA_LOKASYON
                SET OdaNo = ?, KatNo = ?, BirimID = ?
                WHERE OdaID = ?;
                """,
                (payload.OdaNo, payload.KatNo, payload.BirimID, oda_id),
            )
            cursor.execute(
                """
                SELECT o.OdaID, o.OdaNo, o.KatNo, o.BirimID, b.BirimAdi
                FROM dbo.ODA_LOKASYON AS o
                INNER JOIN dbo.BIRIM AS b ON o.BirimID = b.BirimID
                WHERE o.OdaID = ?;
                """,
                (oda_id,),
            )
            updated = row_to_dict(cursor, cursor.fetchone())
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Güncellenen oda kaydı bulunamadı.",
        )
    return updated


@router.delete("/odalar/{oda_id}")
def delete_oda(
    oda_id: int,
    _user: dict[str, Any] = Depends(require_permission("SilmeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                "SELECT OdaID, OdaNo FROM dbo.ODA_LOKASYON WHERE OdaID = ?;",
                (oda_id,),
            )
            existing = row_to_dict(cursor, cursor.fetchone())
            if existing is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Silinecek oda kaydı bulunamadı.",
                )
            cursor.execute(
                "DELETE FROM dbo.ODA_LOKASYON WHERE OdaID = ?;",
                (oda_id,),
            )
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    return {
        "message": f"'{existing['OdaNo']}' odası silindi.",
        "OdaID": oda_id,
    }


# ------------------------------------------------------------------------------
# 6. Personeller (/api/personeller)
# ------------------------------------------------------------------------------


@router.get("/personeller")
def list_personeller(
    _user: dict[str, Any] = Depends(require_permission("OkumaYetki")),
) -> list[dict[str, Any]]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SELECT p.PersonelID, p.SicilNo, p.Ad, p.Soyad,
                       (p.Ad + N' ' + p.Soyad) AS AdSoyad,
                       p.Unvan, p.AktifMi, p.BirimID, b.BirimAdi
                FROM dbo.PERSONEL AS p
                INNER JOIN dbo.BIRIM AS b ON p.BirimID = b.BirimID
                ORDER BY p.Ad ASC, p.Soyad ASC;
                """
            )
            rows = rows_to_dicts(cursor)
            for row in rows:
                row["AktifMi"] = bool(row.get("AktifMi"))
            return rows
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc) from exc


@router.post("/personeller", status_code=status.HTTP_201_CREATED)
def create_personel(
    payload: PersonelPayload,
    _user: dict[str, Any] = Depends(require_permission("EklemeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SET NOCOUNT ON;
                INSERT INTO dbo.PERSONEL (SicilNo, Ad, Soyad, Unvan, AktifMi, BirimID)
                VALUES (?, ?, ?, ?, ?, ?);
                SELECT CAST(SCOPE_IDENTITY() AS INT) AS PersonelID;
                """,
                (
                    payload.SicilNo,
                    payload.Ad,
                    payload.Soyad,
                    payload.Unvan,
                    int(payload.AktifMi),
                    payload.BirimID,
                ),
            )
            yeni_id = _fetch_scalar_id(cursor)
            if yeni_id is None:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Personel kaydı oluşturuldu ancak kimlik değeri alınamadı.",
                )
            cursor.execute(
                """
                SELECT p.PersonelID, p.SicilNo, p.Ad, p.Soyad,
                       (p.Ad + N' ' + p.Soyad) AS AdSoyad,
                       p.Unvan, p.AktifMi, p.BirimID, b.BirimAdi
                FROM dbo.PERSONEL AS p
                INNER JOIN dbo.BIRIM AS b ON p.BirimID = b.BirimID
                WHERE p.PersonelID = ?;
                """,
                (yeni_id,),
            )
            created = row_to_dict(cursor, cursor.fetchone())
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    if created is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Oluşturulan personel kaydı okunamadı.",
        )
    created["AktifMi"] = bool(created.get("AktifMi"))
    return created


@router.put("/personeller/{personel_id}")
def update_personel(
    personel_id: int,
    payload: PersonelPayload,
    _user: dict[str, Any] = Depends(require_permission("GuncellemeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                "SELECT PersonelID FROM dbo.PERSONEL WHERE PersonelID = ?;",
                (personel_id,),
            )
            if cursor.fetchone() is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Güncellenecek personel bulunamadı.",
                )
            if not payload.AktifMi:
                cursor.execute(
                    "SELECT COUNT(*) FROM dbo.ZIMMET WHERE PersonelID = ? AND IadeTarihi IS NULL;",
                    (personel_id,),
                )
                if int(cursor.fetchone()[0]) > 0:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Üzerinde aktif zimmet bulunan personel pasif duruma alınamaz. Önce zimmetleri iade alınız.",
                    )
            cursor.execute(
                """
                UPDATE dbo.PERSONEL
                SET SicilNo = ?, Ad = ?, Soyad = ?, Unvan = ?, AktifMi = ?, BirimID = ?
                WHERE PersonelID = ?;
                """,
                (
                    payload.SicilNo,
                    payload.Ad,
                    payload.Soyad,
                    payload.Unvan,
                    int(payload.AktifMi),
                    payload.BirimID,
                    personel_id,
                ),
            )
            cursor.execute(
                """
                SELECT p.PersonelID, p.SicilNo, p.Ad, p.Soyad,
                       (p.Ad + N' ' + p.Soyad) AS AdSoyad,
                       p.Unvan, p.AktifMi, p.BirimID, b.BirimAdi
                FROM dbo.PERSONEL AS p
                INNER JOIN dbo.BIRIM AS b ON p.BirimID = b.BirimID
                WHERE p.PersonelID = ?;
                """,
                (personel_id,),
            )
            updated = row_to_dict(cursor, cursor.fetchone())
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Güncellenen personel bulunamadı.",
        )
    updated["AktifMi"] = bool(updated.get("AktifMi"))
    return updated


@router.delete("/personeller/{personel_id}")
def delete_personel(
    personel_id: int,
    _user: dict[str, Any] = Depends(require_permission("SilmeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                "SELECT PersonelID, Ad, Soyad FROM dbo.PERSONEL WHERE PersonelID = ?;",
                (personel_id,),
            )
            existing = row_to_dict(cursor, cursor.fetchone())
            if existing is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Silinecek personel bulunamadı.",
                )
            cursor.execute(
                "DELETE FROM dbo.PERSONEL WHERE PersonelID = ?;",
                (personel_id,),
            )
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    return {
        "message": f"'{existing['Ad']} {existing['Soyad']}' personeli silindi.",
        "PersonelID": personel_id,
    }


# ------------------------------------------------------------------------------
# 7. Demirbaşlar (/api/demirbaslar)
# ------------------------------------------------------------------------------


@router.get("/demirbaslar")
def list_demirbaslar(
    arama: Optional[str] = Query(default=None),
    durum: Optional[str] = Query(default=None),
    kategori_id: Optional[int] = Query(default=None),
    _user: dict[str, Any] = Depends(require_permission("OkumaYetki")),
) -> list[dict[str, Any]]:
    conditions: list[str] = []
    params: list[Any] = []

    if arama is not None and arama.strip() != "":
        temiz_arama = arama.strip()
        kalip = f"%{temiz_arama}%"
        kalip_ascii = f"%{_fold_turkish_ascii(temiz_arama)}%"
        conditions.append(
            "("
            "d.DemirbasAdi COLLATE Turkish_CI_AI LIKE ? "
            "OR d.BarkodNo COLLATE Turkish_CI_AI LIKE ? "
            "OR d.SeriNo COLLATE Turkish_CI_AI LIKE ? "
            "OR ISNULL(d.MarkaModel, N'') COLLATE Turkish_CI_AI LIKE ? "
            "OR TRANSLATE(d.DemirbasAdi COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU') COLLATE Latin1_General_CI_AI LIKE ? "
            "OR TRANSLATE(d.BarkodNo COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU') COLLATE Latin1_General_CI_AI LIKE ? "
            "OR TRANSLATE(d.SeriNo COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU') COLLATE Latin1_General_CI_AI LIKE ? "
            "OR TRANSLATE(ISNULL(d.MarkaModel, N'') COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU') COLLATE Latin1_General_CI_AI LIKE ?"
            ")"
        )
        params.extend([kalip, kalip, kalip, kalip, kalip_ascii, kalip_ascii, kalip_ascii, kalip_ascii])

    if durum is not None and durum.strip() != "":
        conditions.append("d.Durum = ?")
        params.append(durum.strip())

    if kategori_id is not None:
        conditions.append("d.KategoriID = ?")
        params.append(kategori_id)

    where_sql = f"WHERE {' AND '.join(conditions)}" if conditions else ""
    sql = f"{_DEMIRBAS_SELECT_SQL} {where_sql} ORDER BY d.DemirbasID DESC;"

    try:
        with db_cursor() as (_, cursor):
            cursor.execute(sql, tuple(params))
            return rows_to_dicts(cursor)
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc) from exc


@router.get("/demirbaslar/{demirbas_id}")
def get_demirbas(
    demirbas_id: int,
    _user: dict[str, Any] = Depends(require_permission("OkumaYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                f"{_DEMIRBAS_SELECT_SQL} WHERE d.DemirbasID = ?;",
                (demirbas_id,),
            )
            item = row_to_dict(cursor, cursor.fetchone())
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc) from exc

    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Demirbaş kaydı bulunamadı.",
        )
    return item


@router.post("/demirbaslar", status_code=status.HTTP_201_CREATED)
def create_demirbas(
    payload: DemirbasPayload,
    _user: dict[str, Any] = Depends(require_permission("EklemeYetki")),
) -> dict[str, Any]:
    if payload.Durum == "Zimmetli":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Yeni demirbaş doğrudan 'Zimmetli' olarak eklenemez. "
                "Önce 'Depoda' olarak ekleyip Zimmet İşlemleri ekranından zimmetleyiniz."
            ),
        )
    if payload.Durum == "Arizali":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Yeni demirbaş doğrudan 'Arızalı' olarak eklenemez. "
                "Önce 'Depoda' olarak ekleyip Bakım / Arıza Takibi ekranından arıza kaydı açınız."
            ),
        )
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SET NOCOUNT ON;
                INSERT INTO dbo.DEMIRBAS (
                    BarkodNo, DemirbasAdi, MarkaModel, SeriNo,
                    AlimTarihi, AlimFiyati, Durum, KategoriID, TedarikciID
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
                SELECT CAST(SCOPE_IDENTITY() AS INT) AS DemirbasID;
                """,
                (
                    payload.BarkodNo,
                    payload.DemirbasAdi,
                    payload.MarkaModel,
                    payload.SeriNo,
                    payload.AlimTarihi,
                    payload.AlimFiyati,
                    payload.Durum,
                    payload.KategoriID,
                    payload.TedarikciID,
                ),
            )
            yeni_id = _fetch_scalar_id(cursor)
            if yeni_id is None:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Demirbaş oluşturuldu ancak kimlik değeri alınamadı.",
                )
            cursor.execute(
                f"{_DEMIRBAS_SELECT_SQL} WHERE d.DemirbasID = ?;",
                (yeni_id,),
            )
            created = row_to_dict(cursor, cursor.fetchone())
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    if created is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Oluşturulan demirbaş kaydı okunamadı.",
        )
    return created


@router.put("/demirbaslar/{demirbas_id}")
def update_demirbas(
    demirbas_id: int,
    payload: DemirbasPayload,
    _user: dict[str, Any] = Depends(require_permission("GuncellemeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                "SELECT DemirbasID, Durum FROM dbo.DEMIRBAS WHERE DemirbasID = ?;",
                (demirbas_id,),
            )
            existing_dmb = cursor.fetchone()
            if existing_dmb is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Güncellenecek demirbaş bulunamadı.",
                )
            existing_durum = str(existing_dmb[1] or "")

            cursor.execute(
                "SELECT COUNT(*) FROM dbo.ZIMMET WHERE DemirbasID = ? AND IadeTarihi IS NULL;",
                (demirbas_id,),
            )
            aktif_zimmet = int(cursor.fetchone()[0])

            cursor.execute(
                "SELECT COUNT(*) FROM dbo.BAKIM_ARIZA WHERE DemirbasID = ? AND BitisTarihi IS NULL;",
                (demirbas_id,),
            )
            acik_bakim = int(cursor.fetchone()[0])

            if aktif_zimmet > 0 and acik_bakim == 0 and payload.Durum != "Zimmetli":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        "Bu demirbaş üzerinde aktif zimmet bulunduğu için durumu doğrudan değiştirilemez. "
                        "Önce Zimmet İşlemleri ekranından iade alınız."
                    ),
                )
            if acik_bakim > 0 and payload.Durum != "Arizali":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        "Bu demirbaş için açık bakım/arıza kaydı bulunduğundan durumu doğrudan değiştirilemez. "
                        "Önce Bakım / Arıza Takibi ekranından bakımı kapatınız."
                    ),
                )
            if aktif_zimmet == 0 and payload.Durum == "Zimmetli" and existing_durum != "Zimmetli":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        "Aktif zimmet kaydı olmayan demirbaşın durumu doğrudan 'Zimmetli' yapılamaz. "
                        "Zimmet İşlemleri ekranından zimmet veriniz."
                    ),
                )
            if acik_bakim == 0 and payload.Durum == "Arizali" and existing_durum != "Arizali":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        "Açık bakım/arıza kaydı olmayan demirbaşın durumu doğrudan 'Arızalı' yapılamaz. "
                        "Bakım / Arıza Takibi ekranından arıza kaydı açınız."
                    ),
                )

            cursor.execute(
                """
                UPDATE dbo.DEMIRBAS
                SET BarkodNo = ?,
                    DemirbasAdi = ?,
                    MarkaModel = ?,
                    SeriNo = ?,
                    AlimTarihi = ?,
                    AlimFiyati = ?,
                    Durum = ?,
                    KategoriID = ?,
                    TedarikciID = ?
                WHERE DemirbasID = ?;
                """,
                (
                    payload.BarkodNo,
                    payload.DemirbasAdi,
                    payload.MarkaModel,
                    payload.SeriNo,
                    payload.AlimTarihi,
                    payload.AlimFiyati,
                    payload.Durum,
                    payload.KategoriID,
                    payload.TedarikciID,
                    demirbas_id,
                ),
            )
            cursor.execute(
                f"{_DEMIRBAS_SELECT_SQL} WHERE d.DemirbasID = ?;",
                (demirbas_id,),
            )
            updated = row_to_dict(cursor, cursor.fetchone())
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Güncellenen demirbaş bulunamadı.",
        )
    return updated


@router.delete("/demirbaslar/{demirbas_id}")
def delete_demirbas(
    demirbas_id: int,
    force: bool = Query(default=False),
    current_user: dict[str, Any] = Depends(require_permission("SilmeYetki")),
) -> dict[str, Any]:
    """Demirbaşı arşiv tetikleyicisini çalıştırarak siler; geçmiş kayıt varsa force onayı ister."""
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SELECT DemirbasID, BarkodNo, DemirbasAdi
                FROM dbo.DEMIRBAS
                WHERE DemirbasID = ?;
                """,
                (demirbas_id,),
            )
            existing = row_to_dict(cursor, cursor.fetchone())
            if existing is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Silinecek demirbaş bulunamadı.",
                )

            cursor.execute(
                "SELECT COUNT(*) FROM dbo.ZIMMET WHERE DemirbasID = ? AND IadeTarihi IS NULL;",
                (demirbas_id,),
            )
            aktif_zimmet_sayisi = int(cursor.fetchone()[0])
            if aktif_zimmet_sayisi > 0:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Bu demirbaş halen aktif zimmetlidir. Silmeden önce zimmet iadesi yapılmalıdır.",
                )

            cursor.execute(
                "SELECT COUNT(*) FROM dbo.BAKIM_ARIZA WHERE DemirbasID = ? AND BitisTarihi IS NULL;",
                (demirbas_id,),
            )
            acik_bakim_sayisi = int(cursor.fetchone()[0])
            if acik_bakim_sayisi > 0:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        "Bu demirbaş için devam eden açık bakım/arıza kaydı bulunmaktadır. "
                        "Silmeden önce Bakım / Arıza Takibi ekranından bakımı kapatınız."
                    ),
                )

            cursor.execute(
                "SELECT COUNT(*) FROM dbo.ZIMMET WHERE DemirbasID = ? AND IadeTarihi IS NOT NULL;",
                (demirbas_id,),
            )
            gecmis_zimmet_sayisi = int(cursor.fetchone()[0])

            cursor.execute(
                "SELECT COUNT(*) FROM dbo.BAKIM_ARIZA WHERE DemirbasID = ? AND BitisTarihi IS NOT NULL;",
                (demirbas_id,),
            )
            bakim_sayisi = int(cursor.fetchone()[0])

            if gecmis_zimmet_sayisi > 0 or bakim_sayisi > 0:
                if not force:
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=(
                            "Bu demirbaşa ait geçmiş zimmet veya bakım/arıza kayıtları mevcuttur. "
                            "İlişkili geçmiş kayıtları temizleyip demirbaşı arşivleyerek silmek için "
                            "onay (force=true) gereklidir."
                        ),
                    )
                cursor.execute(
                    "DELETE FROM dbo.ZIMMET WHERE DemirbasID = ? AND IadeTarihi IS NOT NULL;",
                    (demirbas_id,),
                )
                cursor.execute(
                    "DELETE FROM dbo.BAKIM_ARIZA WHERE DemirbasID = ? AND BitisTarihi IS NOT NULL;",
                    (demirbas_id,),
                )

            set_session_context(cursor, current_user["KullaniciAdi"])
            try:
                cursor.execute(
                    "DELETE FROM dbo.DEMIRBAS WHERE DemirbasID = ?;",
                    (demirbas_id,),
                )
            finally:
                try:
                    set_session_context(cursor, None)
                except Exception:
                    pass
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    return {
        "message": f"'{existing['DemirbasAdi']}' ({existing['BarkodNo']}) silindi ve arşivlendi.",
        "DemirbasID": demirbas_id,
        "arsivlendi": True,
    }


# ------------------------------------------------------------------------------
# 8. Zimmetler (/api/zimmetler)
# ------------------------------------------------------------------------------


@router.get("/zimmetler")
def list_zimmetler(
    sadece_aktif: bool = Query(default=False),
    _user: dict[str, Any] = Depends(require_permission("OkumaYetki")),
) -> list[dict[str, Any]]:
    where_sql = "WHERE z.IadeTarihi IS NULL" if sadece_aktif else ""
    sql = f"{_ZIMMET_SELECT_SQL} {where_sql} ORDER BY z.ZimmetTarihi DESC, z.ZimmetID DESC;"
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(sql)
            return rows_to_dicts(cursor)
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc) from exc


@router.post("/zimmetler", status_code=status.HTTP_201_CREATED)
def create_zimmet(
    payload: ZimmetCreatePayload,
    current_user: dict[str, Any] = Depends(require_permission("EklemeYetki")),
) -> dict[str, Any]:
    """Yeni zimmet kaydı oluşturur; INSTEAD OF INSERT trigger'ı çift zimmeti engeller."""
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                "SELECT PersonelID, AktifMi FROM dbo.PERSONEL WHERE PersonelID = ?;",
                (payload.PersonelID,),
            )
            per_row = cursor.fetchone()
            if per_row is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Seçilen personel bulunamadı.",
                )
            if payload.IadeTarihi is None and not bool(per_row[1]):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Pasif durumdaki personele aktif zimmet verilemez.",
                )

            cursor.execute(
                """
                INSERT INTO dbo.ZIMMET (
                    ZimmetTarihi, IadeTarihi, Aciklama,
                    DemirbasID, PersonelID, IslemYapanKullaniciID
                )
                VALUES (ISNULL(?, CAST(GETDATE() AS DATE)), ?, ?, ?, ?, ?);
                """,
                (
                    payload.ZimmetTarihi,
                    payload.IadeTarihi,
                    payload.Aciklama,
                    payload.DemirbasID,
                    payload.PersonelID,
                    current_user["KullaniciID"],
                ),
            )
            # dbo.ZIMMET üzerinde INSTEAD OF INSERT tetikleyicisi olduğu için
            # OUTPUT INSERTED ve SCOPE_IDENTITY() yerine aynı transaction içinde kimlik okunur.
            cursor.execute(
                """
                SELECT TOP 1 ZimmetID
                FROM dbo.ZIMMET
                WHERE DemirbasID = ? AND PersonelID = ?
                ORDER BY ZimmetID DESC;
                """,
                (payload.DemirbasID, payload.PersonelID),
            )
            id_row = cursor.fetchone()
            yeni_id = int(id_row[0]) if id_row and id_row[0] is not None else None
            if yeni_id is None:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Zimmet oluşturuldu ancak kimlik değeri alınamadı.",
                )
            cursor.execute(
                f"{_ZIMMET_SELECT_SQL} WHERE z.ZimmetID = ?;",
                (yeni_id,),
            )
            created = row_to_dict(cursor, cursor.fetchone())
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    if created is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Oluşturulan zimmet kaydı okunamadı.",
        )
    return created


@router.put("/zimmetler/{zimmet_id}")
def update_zimmet(
    zimmet_id: int,
    payload: ZimmetUpdatePayload,
    current_user: dict[str, Any] = Depends(require_permission("GuncellemeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SELECT ZimmetID, ZimmetTarihi, IadeTarihi, Aciklama, DemirbasID, PersonelID
                FROM dbo.ZIMMET
                WHERE ZimmetID = ?;
                """,
                (zimmet_id,),
            )
            existing = row_to_dict(cursor, cursor.fetchone())
            if existing is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Güncellenecek zimmet kaydı bulunamadı.",
                )

            zimmet_tarihi = (
                payload.ZimmetTarihi
                if payload.ZimmetTarihi is not None
                else existing["ZimmetTarihi"]
            )
            iade_tarihi = (
                payload.IadeTarihi
                if "IadeTarihi" in payload.model_fields_set
                else existing["IadeTarihi"]
            )
            aciklama = (
                payload.Aciklama
                if "Aciklama" in payload.model_fields_set
                else existing["Aciklama"]
            )
            if payload.DemirbasID is not None and payload.DemirbasID != existing["DemirbasID"]:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        "Mevcut zimmet kaydının demirbaşı değiştirilemez. "
                        "Yanlış demirbaş seçildiyse önce bu zimmeti iade alıp yeni zimmet oluşturunuz."
                    ),
                )

            demirbas_id = existing["DemirbasID"]
            personel_id = (
                payload.PersonelID
                if payload.PersonelID is not None
                else existing["PersonelID"]
            )

            cursor.execute(
                "SELECT PersonelID, AktifMi FROM dbo.PERSONEL WHERE PersonelID = ?;",
                (personel_id,),
            )
            per_row = cursor.fetchone()
            if per_row is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Seçilen personel bulunamadı.",
                )
            if iade_tarihi is None and not bool(per_row[1]):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Pasif durumdaki personele aktif zimmet verilemez.",
                )

            if existing["IadeTarihi"] is not None and iade_tarihi is None:
                cursor.execute(
                    "SELECT Durum FROM dbo.DEMIRBAS WHERE DemirbasID = ?;",
                    (demirbas_id,),
                )
                dmb_row = cursor.fetchone()
                if dmb_row is None:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Demirbaş kaydı bulunamadı.",
                    )
                if dmb_row[0] in ("Hurda", "Arizali"):
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Arızalı veya hurda durumundaki demirbaş için zimmet yeniden aktif edilemez.",
                    )
                cursor.execute(
                    "SELECT COUNT(*) FROM dbo.ZIMMET WHERE DemirbasID = ? AND ZimmetID <> ? AND IadeTarihi IS NULL;",
                    (demirbas_id, zimmet_id),
                )
                if int(cursor.fetchone()[0]) > 0:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Bu demirbaş üzerinde başka bir aktif zimmet bulunduğu için kayıt yeniden aktif edilemez.",
                    )

            cursor.execute(
                """
                UPDATE dbo.ZIMMET
                SET ZimmetTarihi = ?,
                    IadeTarihi = ?,
                    Aciklama = ?,
                    DemirbasID = ?,
                    PersonelID = ?,
                    IslemYapanKullaniciID = ?
                WHERE ZimmetID = ?;
                """,
                (
                    zimmet_tarihi,
                    iade_tarihi,
                    aciklama,
                    demirbas_id,
                    personel_id,
                    current_user["KullaniciID"],
                    zimmet_id,
                ),
            )
            cursor.execute(
                f"{_ZIMMET_SELECT_SQL} WHERE z.ZimmetID = ?;",
                (zimmet_id,),
            )
            updated = row_to_dict(cursor, cursor.fetchone())
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Güncellenen zimmet kaydı bulunamadı.",
        )
    return updated


@router.put("/zimmetler/{zimmet_id}/iade")
def iade_zimmet(
    zimmet_id: int,
    payload: Optional[ZimmetIadePayload] = Body(default=None),
    current_user: dict[str, Any] = Depends(require_permission("GuncellemeYetki")),
) -> dict[str, Any]:
    """Aktif zimmet kaydını iade eder; TR_Zimmet_DurumGuncelle demirbaş durumunu günceller."""
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SELECT ZimmetID, ZimmetTarihi, IadeTarihi, Aciklama
                FROM dbo.ZIMMET
                WHERE ZimmetID = ?;
                """,
                (zimmet_id,),
            )
            existing = row_to_dict(cursor, cursor.fetchone())
            if existing is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="İade edilecek zimmet kaydı bulunamadı.",
                )

            if existing["IadeTarihi"] is not None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Bu zimmet kaydı zaten iade edilmiştir.",
                )

            iade_tarihi = payload.IadeTarihi if payload is not None else None
            aciklama = (
                payload.Aciklama
                if payload is not None and payload.Aciklama is not None
                else existing["Aciklama"]
            )

            cursor.execute(
                """
                UPDATE dbo.ZIMMET
                SET IadeTarihi = ISNULL(?, CAST(GETDATE() AS DATE)),
                    Aciklama = ?,
                    IslemYapanKullaniciID = ?
                WHERE ZimmetID = ?;
                """,
                (
                    iade_tarihi,
                    aciklama,
                    current_user["KullaniciID"],
                    zimmet_id,
                ),
            )
            cursor.execute(
                f"{_ZIMMET_SELECT_SQL} WHERE z.ZimmetID = ?;",
                (zimmet_id,),
            )
            updated = row_to_dict(cursor, cursor.fetchone())
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="İade edilen zimmet kaydı okunamadı.",
        )
    return updated


@router.delete("/zimmetler/{zimmet_id}")
def delete_zimmet(
    zimmet_id: int,
    _user: dict[str, Any] = Depends(require_permission("SilmeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                "SELECT ZimmetID, IadeTarihi FROM dbo.ZIMMET WHERE ZimmetID = ?;",
                (zimmet_id,),
            )
            existing = row_to_dict(cursor, cursor.fetchone())
            if existing is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Silinecek zimmet kaydı bulunamadı.",
                )
            if existing["IadeTarihi"] is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Aktif zimmet kaydı silinemez. Önce iade işlemi yapılmalıdır.",
                )
            cursor.execute(
                "DELETE FROM dbo.ZIMMET WHERE ZimmetID = ?;",
                (zimmet_id,),
            )
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    return {
        "message": "İade edilmiş zimmet kaydı silindi.",
        "ZimmetID": zimmet_id,
    }


# ------------------------------------------------------------------------------
# 9. Bakım ve Arıza Kayıtları (/api/bakimlar)
# ------------------------------------------------------------------------------


@router.get("/bakimlar")
def list_bakimlar(
    sadece_acik: bool = Query(default=False),
    _user: dict[str, Any] = Depends(require_permission("OkumaYetki")),
) -> list[dict[str, Any]]:
    where_sql = "WHERE ba.BitisTarihi IS NULL" if sadece_acik else ""
    sql = f"{_BAKIM_SELECT_SQL} {where_sql} ORDER BY ba.ArizaTarihi DESC, ba.BakimID DESC;"
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(sql)
            return rows_to_dicts(cursor)
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc) from exc


@router.post("/bakimlar", status_code=status.HTTP_201_CREATED)
def create_bakim(
    payload: BakimCreatePayload,
    _user: dict[str, Any] = Depends(require_permission("EklemeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                "SELECT DemirbasID, Durum FROM dbo.DEMIRBAS WHERE DemirbasID = ?;",
                (payload.DemirbasID,),
            )
            dmb_row = cursor.fetchone()
            if dmb_row is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Seçilen demirbaş bulunamadı.",
                )
            if dmb_row[1] == "Hurda":
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Hurda durumundaki demirbaş için bakım/arıza kaydı açılamaz.",
                )
            if payload.BitisTarihi is None:
                cursor.execute(
                    "SELECT COUNT(*) FROM dbo.BAKIM_ARIZA WHERE DemirbasID = ? AND BitisTarihi IS NULL;",
                    (payload.DemirbasID,),
                )
                if int(cursor.fetchone()[0]) > 0:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Bu demirbaş için halihazırda devam eden açık bir bakım/arıza kaydı bulunmaktadır.",
                    )

            cursor.execute(
                """
                SET NOCOUNT ON;
                INSERT INTO dbo.BAKIM_ARIZA (
                    ArizaTarihi, BitisTarihi, Maliyet, YapilanIslem, DemirbasID
                )
                VALUES (ISNULL(?, CAST(GETDATE() AS DATE)), ?, ?, ?, ?);
                SELECT CAST(SCOPE_IDENTITY() AS INT) AS BakimID;
                """,
                (
                    payload.ArizaTarihi,
                    payload.BitisTarihi,
                    payload.Maliyet,
                    payload.YapilanIslem,
                    payload.DemirbasID,
                ),
            )
            yeni_id = _fetch_scalar_id(cursor)
            if yeni_id is None:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Bakım/arıza kaydı oluşturuldu ancak kimlik değeri alınamadı.",
                )
            cursor.execute(
                f"{_BAKIM_SELECT_SQL} WHERE ba.BakimID = ?;",
                (yeni_id,),
            )
            created = row_to_dict(cursor, cursor.fetchone())
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    if created is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Oluşturulan bakım/arıza kaydı okunamadı.",
        )
    return created


@router.put("/bakimlar/{bakim_id}")
def update_bakim(
    bakim_id: int,
    payload: BakimUpdatePayload,
    _user: dict[str, Any] = Depends(require_permission("GuncellemeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                """
                SELECT BakimID, ArizaTarihi, BitisTarihi, Maliyet, YapilanIslem, DemirbasID
                FROM dbo.BAKIM_ARIZA
                WHERE BakimID = ?;
                """,
                (bakim_id,),
            )
            existing = row_to_dict(cursor, cursor.fetchone())
            if existing is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Güncellenecek bakım/arıza kaydı bulunamadı.",
                )

            ariza_tarihi = (
                payload.ArizaTarihi
                if payload.ArizaTarihi is not None
                else existing["ArizaTarihi"]
            )
            bitis_tarihi = (
                payload.BitisTarihi
                if "BitisTarihi" in payload.model_fields_set
                else existing["BitisTarihi"]
            )
            maliyet = (
                payload.Maliyet
                if payload.Maliyet is not None
                else existing["Maliyet"]
            )
            yapilan_islem = (
                payload.YapilanIslem
                if "YapilanIslem" in payload.model_fields_set
                else existing["YapilanIslem"]
            )
            if payload.DemirbasID is not None and payload.DemirbasID != existing["DemirbasID"]:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Mevcut bakım/arıza kaydının demirbaşı değiştirilemez.",
                )

            demirbas_id = existing["DemirbasID"]

            if existing["BitisTarihi"] is not None and bitis_tarihi is None:
                cursor.execute(
                    "SELECT Durum FROM dbo.DEMIRBAS WHERE DemirbasID = ?;",
                    (demirbas_id,),
                )
                dmb_row = cursor.fetchone()
                if dmb_row is not None and dmb_row[0] == "Hurda":
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Hurda durumundaki demirbaş için bakım/arıza kaydı yeniden açılamaz.",
                    )
                cursor.execute(
                    "SELECT COUNT(*) FROM dbo.BAKIM_ARIZA WHERE DemirbasID = ? AND BakimID <> ? AND BitisTarihi IS NULL;",
                    (demirbas_id, bakim_id),
                )
                if int(cursor.fetchone()[0]) > 0:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="Bu demirbaş için halihazırda devam eden açık bir bakım/arıza kaydı bulunmaktadır.",
                    )

            cursor.execute(
                """
                UPDATE dbo.BAKIM_ARIZA
                SET ArizaTarihi = ?,
                    BitisTarihi = ?,
                    Maliyet = ?,
                    YapilanIslem = ?,
                    DemirbasID = ?
                WHERE BakimID = ?;
                """,
                (
                    ariza_tarihi,
                    bitis_tarihi,
                    maliyet,
                    yapilan_islem,
                    demirbas_id,
                    bakim_id,
                ),
            )
            cursor.execute(
                f"{_BAKIM_SELECT_SQL} WHERE ba.BakimID = ?;",
                (bakim_id,),
            )
            updated = row_to_dict(cursor, cursor.fetchone())
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Güncellenen bakım/arıza kaydı bulunamadı.",
        )
    return updated


@router.delete("/bakimlar/{bakim_id}")
def delete_bakim(
    bakim_id: int,
    _user: dict[str, Any] = Depends(require_permission("SilmeYetki")),
) -> dict[str, Any]:
    try:
        with db_cursor() as (_, cursor):
            cursor.execute(
                "SELECT BakimID, BitisTarihi FROM dbo.BAKIM_ARIZA WHERE BakimID = ?;",
                (bakim_id,),
            )
            existing = row_to_dict(cursor, cursor.fetchone())
            if existing is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Silinecek bakım/arıza kaydı bulunamadı.",
                )
            if existing["BitisTarihi"] is None:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Açık bakım/arıza kaydı kapatılmadan silinemez. Önce bitiş tarihi giriniz.",
                )
            cursor.execute(
                "DELETE FROM dbo.BAKIM_ARIZA WHERE BakimID = ?;",
                (bakim_id,),
            )
    except HTTPException:
        raise
    except pyodbc.Error as exc:
        raise _handle_pyodbc_error(exc, status.HTTP_400_BAD_REQUEST) from exc

    return {
        "message": "Tamamlanmış bakım/arıza kaydı silindi.",
        "BakimID": bakim_id,
    }
