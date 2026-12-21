"""
Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi - Veri İçe/Dışa Aktarım Yönlendiricisi.

Demirbaş ve Personel tabloları için CSV (UTF-8 BOM, virgül/noktalı virgül ayraç
algılama ve cp1254 fallback) ve Excel (.xlsx) toplu içe/dışa aktarım uç noktalarını
satır bazlı transaction güvenliği ve saf T-SQL ile sağlar.
"""

import csv
from datetime import date, datetime, timedelta
from io import BytesIO, StringIO
from pathlib import Path
import re
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import StreamingResponse
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
import pyodbc

try:
    from auth import require_permission
    from db import db_cursor, extract_sql_error_message, rows_to_dicts
except ImportError:
    from ..auth import require_permission
    from ..db import db_cursor, extract_sql_error_message, rows_to_dicts

router = APIRouter(prefix="/api/veri", tags=["Veri İçe/Dışa Aktarım"])

ALLOWED_TABLES = {"demirbas", "personel"}
ALLOWED_FORMATS = {"csv", "xlsx", "txt"}
ALLOWED_DEMIRBAS_DURUMLARI = {"Depoda", "Zimmetli", "Arizali", "Hurda"}
_TR_ASCII_TABLE = str.maketrans("çÇğĞıİöÖşŞüÜ", "cCgGiIoOsSuU")


def _fold_turkish_ascii(value: str) -> str:
    return value.translate(_TR_ASCII_TABLE)

_HEADER_ALIAS_MAP = {
    "barkodno": "BarkodNo",
    "barkod": "BarkodNo",
    "demirbasadi": "DemirbasAdi",
    "demirbas": "DemirbasAdi",
    "markamodel": "MarkaModel",
    "marka": "MarkaModel",
    "serino": "SeriNo",
    "alimtarihi": "AlimTarihi",
    "alimfiyati": "AlimFiyati",
    "fiyat": "AlimFiyati",
    "durum": "Durum",
    "kategoriid": "KategoriID",
    "kategoriadi": "KategoriAdi",
    "kategori": "KategoriAdi",
    "tedarikciid": "TedarikciID",
    "vergino": "VergiNo",
    "verginumarasi": "VergiNo",
    "firmaadi": "FirmaAdi",
    "tedarikcifirma": "FirmaAdi",
    "tedarikci": "FirmaAdi",
    "sicilno": "SicilNo",
    "ad": "Ad",
    "adi": "Ad",
    "soyad": "Soyad",
    "soyadi": "Soyad",
    "unvan": "Unvan",
    "aktifmi": "AktifMi",
    "aktif": "AktifMi",
    "birimid": "BirimID",
    "birimadi": "BirimAdi",
    "birim": "BirimAdi",
}


def _normalize_header(header: Any) -> str:
    if header is None:
        return ""
    raw = str(header).strip()
    raw = (
        raw.replace("İ", "i")
        .replace("I", "i")
        .replace("ı", "i")
        .replace("Ğ", "g")
        .replace("ğ", "g")
        .replace("Ü", "u")
        .replace("ü", "u")
        .replace("Ş", "s")
        .replace("ş", "s")
        .replace("Ö", "o")
        .replace("ö", "o")
        .replace("Ç", "c")
        .replace("ç", "c")
    )
    cleaned = re.sub(r"[\s_\-/]+", "", raw.lower())
    return _HEADER_ALIAS_MAP.get(cleaned, cleaned)


def _cell_to_str(val: Any) -> Optional[str]:
    if val is None:
        return None
    if isinstance(val, bool):
        return "1" if val else "0"
    if isinstance(val, float) and val.is_integer():
        return str(int(val))
    temiz = str(val).strip()
    return temiz if temiz else None


def _parse_int_id(val: Any, field_name: str) -> int:
    s = _cell_to_str(val)
    if s is None:
        raise ValueError(f"{field_name} boş olamaz.")
    try:
        num = int(s)
    except ValueError as exc:
        raise ValueError(f"{field_name} geçerli bir tam sayı olmalıdır ('{s}').") from exc
    if num <= 0:
        raise ValueError(f"{field_name} 0'dan büyük olmalıdır.")
    return num


def _parse_date_value(val: Any) -> date:
    if isinstance(val, datetime):
        return val.date()
    if isinstance(val, date):
        return val
    if isinstance(val, (int, float)) and not isinstance(val, bool):
        # Excel seri tarih sayısı fallback (1899-12-30 tabanı)
        return (datetime(1899, 12, 30) + timedelta(days=int(val))).date()

    s = _cell_to_str(val)
    if s is None:
        raise ValueError("AlimTarihi zorunludur.")

    for fmt in ("%Y-%m-%d", "%d.%m.%Y", "%d/%m/%Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue

    try:
        return date.fromisoformat(s[:10])
    except ValueError as exc:
        raise ValueError(
            f"Geçersiz AlimTarihi biçimi: '{s}'. Beklenen biçim: YYYY-AA-GG."
        ) from exc


def _parse_positive_float(val: Any, field_name: str) -> float:
    if isinstance(val, (int, float)) and not isinstance(val, bool):
        num = float(val)
    else:
        s = _cell_to_str(val)
        if s is None:
            raise ValueError(f"{field_name} zorunludur.")
        s = s.replace("₺", "").replace("TL", "").replace(" ", "")
        if "," in s and "." in s:
            if s.rfind(",") > s.rfind("."):
                s = s.replace(".", "").replace(",", ".")
            else:
                s = s.replace(",", "")
        elif "," in s:
            s = s.replace(",", ".")
        try:
            num = float(s)
        except ValueError as exc:
            raise ValueError(f"{field_name} geçerli bir sayı olmalıdır ('{s}').") from exc

    if num <= 0:
        raise ValueError(f"{field_name} 0'dan büyük olmalıdır.")
    return round(num, 2)


def _parse_bool_value(val: Any, default: bool = True) -> bool:
    if val is None:
        return default
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, float)):
        if val == 1:
            return True
        if val == 0:
            return False

    s = _cell_to_str(val)
    if s is None:
        return default
    lowered = s.lower()
    if lowered in {"1", "true", "evet", "aktif", "yes", "e"}:
        return True
    if lowered in {"0", "false", "hayır", "hayir", "pasif", "no", "h"}:
        return False
    raise ValueError(f"Geçersiz AktifMi değeri: '{s}'. (1/0, true/false, evet/hayır)")


def _decode_csv_bytes(raw_bytes: bytes) -> str:
    for encoding in ("utf-8-sig", "cp1254", "latin-1"):
        try:
            return raw_bytes.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="CSV dosyası desteklenen karakter kodlamalarıyla (UTF-8 / Windows-1254) okunamadı.",
    )


def _detect_csv_delimiter(text: str) -> str:
    first_line = ""
    for line in text.splitlines():
        if line.strip():
            first_line = line
            break
    if not first_line:
        return ","
    try:
        dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t")
        if dialect.delimiter in {",", ";", "\t"}:
            return dialect.delimiter
    except csv.Error:
        pass
    counts = {
        "\t": first_line.count("\t"),
        ";": first_line.count(";"),
        ",": first_line.count(","),
    }
    best = max(counts, key=counts.get)
    return best if counts[best] > 0 else ","


def _read_uploaded_rows(file_ext: str, raw_bytes: bytes) -> list[tuple[int, dict[str, Any]]]:
    """TXT, CSV veya XLSX dosyasından (satır_numarası, normalize_sözlük) listesi okur."""
    rows_with_index: list[tuple[int, dict[str, Any]]] = []

    if file_ext in {".csv", ".txt"}:
        text = _decode_csv_bytes(raw_bytes)
        delimiter = _detect_csv_delimiter(text)
        reader = csv.reader(StringIO(text), delimiter=delimiter)
        raw_rows = list(reader)
        if not raw_rows:
            return []
        headers = [_normalize_header(h) for h in raw_rows[0]]
        for idx, values in enumerate(raw_rows[1:], start=2):
            if not any(str(v).strip() for v in values if v is not None):
                continue
            row_dict = {
                headers[i]: values[i] if i < len(values) else None
                for i in range(len(headers))
                if headers[i]
            }
            rows_with_index.append((idx, row_dict))
        return rows_with_index

    # .xlsx
    try:
        wb = load_workbook(BytesIO(raw_bytes), data_only=True)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Excel dosyası okunamadı: {exc}",
        ) from exc

    ws = wb.active
    iterator = ws.iter_rows(values_only=True)
    try:
        header_row = next(iterator)
    except StopIteration:
        return []

    headers = [_normalize_header(h) for h in header_row]
    for idx, values in enumerate(iterator, start=2):
        if values is None or not any(
            v is not None and str(v).strip() != "" for v in values
        ):
            continue
        row_dict = {
            headers[i]: values[i] if i < len(values) else None
            for i in range(len(headers))
            if headers[i]
        }
        rows_with_index.append((idx, row_dict))

    return rows_with_index


def _resolve_kategori_id(cursor: pyodbc.Cursor, row: dict[str, Any]) -> int:
    kat_id_val = _cell_to_str(row.get("KategoriID"))
    if kat_id_val is not None:
        kat_id = _parse_int_id(kat_id_val, "KategoriID")
        cursor.execute(
            "SELECT KategoriID FROM dbo.KATEGORI WHERE KategoriID = ?;",
            (kat_id,),
        )
        found = cursor.fetchone()
        if found is None:
            raise ValueError(f"KategoriID={kat_id} sistemde bulunamadı.")
        return int(found[0])

    kat_adi = _cell_to_str(row.get("KategoriAdi"))
    if kat_adi is not None:
        kat_ascii = _fold_turkish_ascii(kat_adi)
        cursor.execute(
            """
            SELECT KategoriID
            FROM dbo.KATEGORI
            WHERE KategoriAdi COLLATE Turkish_CI_AI = ?
               OR TRANSLATE(KategoriAdi COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU') COLLATE Latin1_General_CI_AI = ?;
            """,
            (kat_adi, kat_ascii),
        )
        found = cursor.fetchone()
        if found is None:
            raise ValueError(f"'{kat_adi}' adlı kategori sistemde bulunamadı.")
        return int(found[0])

    raise ValueError("KategoriID veya KategoriAdi alanı zorunludur.")


def _resolve_tedarikci_id(cursor: pyodbc.Cursor, row: dict[str, Any]) -> int:
    ted_id_val = _cell_to_str(row.get("TedarikciID"))
    if ted_id_val is not None:
        ted_id = _parse_int_id(ted_id_val, "TedarikciID")
        cursor.execute(
            "SELECT TedarikciID FROM dbo.TEDARIKCI WHERE TedarikciID = ?;",
            (ted_id,),
        )
        found = cursor.fetchone()
        if found is None:
            raise ValueError(f"TedarikciID={ted_id} sistemde bulunamadı.")
        return int(found[0])

    vergi_no = _cell_to_str(row.get("VergiNo"))
    if vergi_no is not None:
        cursor.execute(
            "SELECT TedarikciID FROM dbo.TEDARIKCI WHERE VergiNo = ?;",
            (vergi_no,),
        )
        found = cursor.fetchone()
        if found is not None:
            return int(found[0])
        if _cell_to_str(row.get("FirmaAdi")) is None:
            raise ValueError(f"'{vergi_no}' vergi numaralı tedarikçi sistemde bulunamadı.")

    firma_adi = _cell_to_str(row.get("FirmaAdi"))
    if firma_adi is not None:
        firma_ascii = _fold_turkish_ascii(firma_adi)
        cursor.execute(
            """
            SELECT TedarikciID
            FROM dbo.TEDARIKCI
            WHERE FirmaAdi COLLATE Turkish_CI_AI = ?
               OR TRANSLATE(FirmaAdi COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU') COLLATE Latin1_General_CI_AI = ?;
            """,
            (firma_adi, firma_ascii),
        )
        found = cursor.fetchone()
        if found is None:
            raise ValueError(f"'{firma_adi}' adlı tedarikçi sistemde bulunamadı.")
        return int(found[0])

    raise ValueError("TedarikciID, VergiNo veya FirmaAdi alanı zorunludur.")


def _resolve_birim_id(cursor: pyodbc.Cursor, row: dict[str, Any]) -> int:
    birim_id_val = _cell_to_str(row.get("BirimID"))
    if birim_id_val is not None:
        birim_id = _parse_int_id(birim_id_val, "BirimID")
        cursor.execute(
            "SELECT BirimID FROM dbo.BIRIM WHERE BirimID = ?;",
            (birim_id,),
        )
        found = cursor.fetchone()
        if found is None:
            raise ValueError(f"BirimID={birim_id} sistemde bulunamadı.")
        return int(found[0])

    birim_adi = _cell_to_str(row.get("BirimAdi"))
    if birim_adi is not None:
        birim_ascii = _fold_turkish_ascii(birim_adi)
        cursor.execute(
            """
            SELECT BirimID
            FROM dbo.BIRIM
            WHERE BirimAdi COLLATE Turkish_CI_AI = ?
               OR TRANSLATE(BirimAdi COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU') COLLATE Latin1_General_CI_AI = ?;
            """,
            (birim_adi, birim_ascii),
        )
        found = cursor.fetchone()
        if found is None:
            raise ValueError(f"'{birim_adi}' adlı birim sistemde bulunamadı.")
        return int(found[0])

    raise ValueError("BirimID veya BirimAdi alanı zorunludur.")


@router.get("/export/{tablo}")
def export_data(
    tablo: str,
    format: str = Query(default="csv"),
    _user: dict[str, Any] = Depends(require_permission("OkumaYetki")),
) -> StreamingResponse:
    """Demirbaş veya Personel verilerini saf T-SQL ile CSV (UTF-8 BOM) veya Excel (.xlsx) olarak dışa aktarır."""
    tablo_norm = tablo.strip().lower()
    if tablo_norm not in ALLOWED_TABLES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Geçersiz tablo adı. İzin verilen tablolar: demirbas, personel.",
        )

    fmt_norm = format.strip().lower()
    if fmt_norm not in ALLOWED_FORMATS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Geçersiz dosya formatı. İzin verilen formatlar: txt, csv, xlsx.",
        )

    if tablo_norm == "demirbas":
        sql = """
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
            d.TedarikciID,
            t.VergiNo,
            t.FirmaAdi AS TedarikciFirma
        FROM dbo.DEMIRBAS AS d
        INNER JOIN dbo.KATEGORI AS k ON d.KategoriID = k.KategoriID
        INNER JOIN dbo.TEDARIKCI AS t ON d.TedarikciID = t.TedarikciID
        ORDER BY d.DemirbasID ASC;
        """
    else:
        sql = """
        SELECT
            p.PersonelID,
            p.SicilNo,
            p.Ad,
            p.Soyad,
            p.Unvan,
            p.AktifMi,
            p.BirimID,
            b.BirimAdi
        FROM dbo.PERSONEL AS p
        INNER JOIN dbo.BIRIM AS b ON p.BirimID = b.BirimID
        ORDER BY p.PersonelID ASC;
        """

    try:
        with db_cursor() as (_, cursor):
            cursor.execute(sql)
            headers = [col[0] for col in cursor.description] if cursor.description else []
            rows = rows_to_dicts(cursor)
    except pyodbc.Error as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=extract_sql_error_message(exc),
        ) from exc

    if fmt_norm in {"csv", "txt"}:
        text_buf = StringIO()
        delim = "\t" if fmt_norm == "txt" else ","
        writer = csv.writer(text_buf, delimiter=delim, lineterminator="\r\n")
        if headers:
            writer.writerow(headers)
        for row in rows:
            writer.writerow(
                ["" if row.get(h) is None else row.get(h) for h in headers]
            )
        out_bytes = BytesIO(text_buf.getvalue().encode("utf-8-sig"))
        out_bytes.seek(0)
        media = (
            "text/plain; charset=utf-8"
            if fmt_norm == "txt"
            else "text/csv; charset=utf-8"
        )
        return StreamingResponse(
            out_bytes,
            media_type=media,
            headers={"Content-Disposition": f'attachment; filename="{tablo_norm}.{fmt_norm}"'},
        )

    # fmt_norm == "xlsx"
    wb = Workbook()
    ws = wb.active
    ws.title = "Demirbaşlar" if tablo_norm == "demirbas" else "Personeller"

    header_fill = PatternFill(start_color="1E3A5F", end_color="1E3A5F", fill_type="solid")
    header_font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
    thin_side = Side(border_style="thin", color="CBD5E1")
    border = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)

    for col_idx, header_name in enumerate(headers, start=1):
        cell = ws.cell(row=1, column=col_idx, value=header_name)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="left", vertical="center")
        cell.border = border
    ws.row_dimensions[1].height = 22

    for row_idx, row_data in enumerate(rows, start=2):
        for col_idx, header_name in enumerate(headers, start=1):
            val = row_data.get(header_name)
            cell = ws.cell(row=row_idx, column=col_idx, value=val)
            cell.border = border
            if header_name == "AlimFiyati" and isinstance(val, (int, float)):
                cell.number_format = "#,##0.00"

    for col_idx, header_name in enumerate(headers, start=1):
        max_len = len(str(header_name))
        for row_data in rows:
            val_str = "" if row_data.get(header_name) is None else str(row_data.get(header_name))
            if len(val_str) > max_len:
                max_len = len(val_str)
        ws.column_dimensions[get_column_letter(col_idx)].width = min(max(max_len + 4, 12), 45)

    ws.freeze_panes = "A2"

    xlsx_buf = BytesIO()
    wb.save(xlsx_buf)
    xlsx_buf.seek(0)
    return StreamingResponse(
        xlsx_buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{tablo_norm}.xlsx"'},
    )


@router.post("/import/{tablo}")
async def import_data(
    tablo: str,
    file: UploadFile = File(...),
    _user: dict[str, Any] = Depends(require_permission("EklemeYetki")),
) -> dict[str, Any]:
    """CSV veya Excel (.xlsx) dosyasından satır bazlı commit/rollback ile toplu veri aktarır."""
    tablo_norm = tablo.strip().lower()
    if tablo_norm not in ALLOWED_TABLES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Geçersiz tablo adı. İzin verilen tablolar: demirbas, personel.",
        )

    filename = file.filename or ""
    ext = Path(filename).suffix.lower()
    if ext not in {".csv", ".xlsx", ".txt"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Yalnızca .txt, .csv veya .xlsx uzantılı dosyalar içe aktarılabilir.",
        )

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Yüklenen dosya boş.",
        )

    parsed_rows = _read_uploaded_rows(ext, raw_bytes)
    if not parsed_rows:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Dosyada içe aktarılacak veri satırı bulunamadı.",
        )

    eklenen_sayisi = 0
    hatalar: list[dict[str, Any]] = []

    try:
        with db_cursor(autocommit=False) as (conn, cursor):
            for satir_no, row in parsed_rows:
                try:
                    if tablo_norm == "demirbas":
                        barkod_no = _cell_to_str(row.get("BarkodNo"))
                        demirbas_adi = _cell_to_str(row.get("DemirbasAdi"))
                        marka_model = _cell_to_str(row.get("MarkaModel"))
                        seri_no = _cell_to_str(row.get("SeriNo"))

                        if not barkod_no:
                            raise ValueError("BarkodNo zorunludur.")
                        if not demirbas_adi:
                            raise ValueError("DemirbasAdi zorunludur.")
                        if not seri_no:
                            raise ValueError("SeriNo zorunludur.")

                        alim_tarihi = _parse_date_value(row.get("AlimTarihi"))
                        alim_fiyati = _parse_positive_float(row.get("AlimFiyati"), "AlimFiyati")

                        durum = _cell_to_str(row.get("Durum")) or "Depoda"
                        if durum not in ALLOWED_DEMIRBAS_DURUMLARI:
                            raise ValueError(
                                f"Geçersiz Durum değeri: '{durum}'. "
                                "İzin verilenler: Depoda, Zimmetli, Arizali, Hurda."
                            )

                        kategori_id = _resolve_kategori_id(cursor, row)
                        tedarikci_id = _resolve_tedarikci_id(cursor, row)

                        cursor.execute(
                            """
                            INSERT INTO dbo.DEMIRBAS (
                                BarkodNo, DemirbasAdi, MarkaModel, SeriNo,
                                AlimTarihi, AlimFiyati, Durum, KategoriID, TedarikciID
                            )
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
                            """,
                            (
                                barkod_no,
                                demirbas_adi,
                                marka_model,
                                seri_no,
                                alim_tarihi,
                                alim_fiyati,
                                durum,
                                kategori_id,
                                tedarikci_id,
                            ),
                        )
                    else:  # personel
                        sicil_no = _cell_to_str(row.get("SicilNo"))
                        ad = _cell_to_str(row.get("Ad"))
                        soyad = _cell_to_str(row.get("Soyad"))
                        unvan = _cell_to_str(row.get("Unvan"))

                        if not sicil_no:
                            raise ValueError("SicilNo zorunludur.")
                        if not ad:
                            raise ValueError("Ad zorunludur.")
                        if not soyad:
                            raise ValueError("Soyad zorunludur.")

                        aktif_mi = _parse_bool_value(row.get("AktifMi"), default=True)
                        birim_id = _resolve_birim_id(cursor, row)

                        cursor.execute(
                            """
                            INSERT INTO dbo.PERSONEL (
                                SicilNo, Ad, Soyad, Unvan, AktifMi, BirimID
                            )
                            VALUES (?, ?, ?, ?, ?, ?);
                            """,
                            (
                                sicil_no,
                                ad,
                                soyad,
                                unvan,
                                int(aktif_mi),
                                birim_id,
                            ),
                        )

                    conn.commit()
                    eklenen_sayisi += 1
                except Exception as row_exc:
                    try:
                        conn.rollback()
                    except Exception:
                        pass
                    hata_mesaji = (
                        extract_sql_error_message(row_exc)
                        if isinstance(row_exc, pyodbc.Error)
                        else str(row_exc)
                    )
                    hatalar.append({"satir": satir_no, "hata": hata_mesaji})
    except pyodbc.Error as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=extract_sql_error_message(exc),
        ) from exc

    return {
        "tablo": tablo_norm,
        "dosya_adi": filename,
        "toplam_satir": len(parsed_rows),
        "eklenen_sayisi": eklenen_sayisi,
        "hatali_sayisi": len(hatalar),
        "hatalar": hatalar,
    }
