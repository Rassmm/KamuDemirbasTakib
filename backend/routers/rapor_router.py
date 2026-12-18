"""
Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi - Raporlama ve Dışa Aktarım Yönlendiricisi.

Bu modül veritabanındaki 5 saklı yordam (Stored Procedure) üzerinden saf T-SQL
ile raporları sorgular ve ekrandaki filtrelenmiş aktif raporun JSON, PDF
(ReportLab yatay A4 Türkçe font destekli) ve Excel (OpenPyXL .xlsx) çıktılarını üretir.
"""

from datetime import date, datetime
from io import BytesIO
from pathlib import Path
from typing import Any, Optional, Union
from xml.sax.saxutils import escape as xml_escape

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
import pyodbc
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

try:
    from auth import require_permission
    from db import db_cursor, extract_sql_error_message, rows_to_dicts
except ImportError:
    from ..auth import require_permission
    from ..db import db_cursor, extract_sql_error_message, rows_to_dicts

router = APIRouter(prefix="/api/raporlar", tags=["Raporlama ve Dışa Aktarım"])

_REPORT_TITLES: dict[str, str] = {
    "personel-zimmet": "Personel Zimmet Arama Raporu",
    "demirbas-filtrele": "Demirbaş Envanter Filtreleme Raporu",
    "bakim-maliyet": "Bakım ve Arıza Maliyet Raporu",
    "birim-amortisman": "Birim Bazlı Amortisman Özet Raporu",
    "silinmis-demirbaslar": "Silinmiş Demirbaş Arşiv Raporu",
}

# PDF (yatay A4) için okunabilir özet sütunlar ve göreceli genişlik ağırlıkları
_PDF_COLUMNS: dict[str, list[tuple[str, str, float]]] = {
    "personel-zimmet": [
        ("ZimmetID", "Zimmet ID", 0.7),
        ("SicilNo", "Sicil No", 1.1),
        ("AdSoyad", "Personel", 1.5),
        ("BirimAdi", "Birim", 1.6),
        ("BarkodNo", "Barkod No", 1.2),
        ("DemirbasAdi", "Demirbaş Adı", 1.8),
        ("KategoriAdi", "Kategori", 1.3),
        ("ZimmetTarihi", "Zimmet Tarihi", 1.0),
        ("IadeTarihi", "İade Tarihi", 1.0),
        ("ZimmetDurumu", "Zimmet Durumu", 1.1),
        ("IslemYapanKullanici", "İşlem Yapan", 1.0),
    ],
    "demirbas-filtrele": [
        ("BarkodNo", "Barkod No", 1.2),
        ("DemirbasAdi", "Demirbaş Adı", 1.8),
        ("MarkaModel", "Marka / Model", 1.5),
        ("SeriNo", "Seri No", 1.3),
        ("KategoriAdi", "Kategori", 1.3),
        ("TedarikciFirma", "Tedarikçi Firma", 1.6),
        ("AlimTarihi", "Alım Tarihi", 1.0),
        ("AlimFiyati", "Alım Fiyatı (₺)", 1.1),
        ("Durum", "Durum", 0.9),
        ("ZimmetliPersonel", "Zimmetli Personel", 1.4),
        ("ZimmetliBirim", "Zimmetli Birim", 1.5),
    ],
    "bakim-maliyet": [
        ("BakimID", "Bakım ID", 0.7),
        ("BarkodNo", "Barkod No", 1.2),
        ("DemirbasAdi", "Demirbaş Adı", 1.7),
        ("KategoriAdi", "Kategori", 1.3),
        ("ArizaTarihi", "Arıza Tarihi", 1.0),
        ("BitisTarihi", "Bitiş Tarihi", 1.0),
        ("BakimDurumu", "Durum", 1.0),
        ("BakimSuresiGun", "Süre (Gün)", 0.8),
        ("Maliyet", "Maliyet (₺)", 1.0),
        ("YapilanIslem", "Yapılan İşlem", 2.2),
        ("DemirbasToplamMaliyet", "Demirbaş Toplam (₺)", 1.2),
        ("GenelToplamMaliyet", "Genel Toplam (₺)", 1.2),
    ],
    "birim-amortisman": [
        ("BirimID", "Birim ID", 0.7),
        ("BirimAdi", "Birim Adı", 2.2),
        ("DahiliTel", "Dahili Tel", 1.0),
        ("DemirbasSayisi", "Demirbaş Sayısı", 1.1),
        ("ToplamAlimTutari", "Toplam Alım Tutarı (₺)", 1.5),
        ("EnYakinAmortismanDolumYili", "En Yakın Dolum Yılı", 1.2),
        ("EnUzakAmortismanDolumYili", "En Uzak Dolum Yılı", 1.2),
        ("OrtalamaKalanYil", "Ort. Kalan Yıl", 1.1),
        ("AmortismaniDolanSayisi", "Amortismanı Dolan", 1.1),
    ],
    "silinmis-demirbaslar": [
        ("ArsivID", "Arşiv ID", 0.8),
        ("DemirbasID", "Demirbaş ID", 0.9),
        ("BarkodNo", "Barkod No", 1.4),
        ("DemirbasAdi", "Demirbaş Adı", 2.5),
        ("SilinmeTarihi", "Silinme Tarihi", 1.6),
        ("SilenKullanici", "Silen Kullanıcı", 1.4),
    ],
}

# Excel (.xlsx) için okunabilir Türkçe sütun başlıkları
_COLUMN_LABELS: dict[str, str] = {
    "ZimmetID": "Zimmet ID",
    "ZimmetTarihi": "Zimmet Tarihi",
    "IadeTarihi": "İade Tarihi",
    "ZimmetDurumu": "Zimmet Durumu",
    "Aciklama": "Açıklama",
    "PersonelID": "Personel ID",
    "SicilNo": "Sicil No",
    "Ad": "Ad",
    "Soyad": "Soyad",
    "AdSoyad": "Adı Soyadı",
    "Unvan": "Ünvan",
    "AktifMi": "Aktif Mi",
    "BirimID": "Birim ID",
    "BirimAdi": "Birim Adı",
    "DahiliTel": "Dahili Telefon",
    "DemirbasID": "Demirbaş ID",
    "BarkodNo": "Barkod No",
    "DemirbasAdi": "Demirbaş Adı",
    "MarkaModel": "Marka / Model",
    "SeriNo": "Seri No",
    "AlimTarihi": "Alım Tarihi",
    "AlimFiyati": "Alım Fiyatı (₺)",
    "Durum": "Durum",
    "DemirbasDurumu": "Demirbaş Durumu",
    "KategoriID": "Kategori ID",
    "KategoriAdi": "Kategori Adı",
    "AmortismanYili": "Amortisman Yılı",
    "TedarikciID": "Tedarikçi ID",
    "TedarikciFirma": "Tedarikçi Firma",
    "VergiNo": "Vergi No",
    "AktifZimmetID": "Aktif Zimmet ID",
    "AktifZimmetTarihi": "Aktif Zimmet Tarihi",
    "ZimmetliSicilNo": "Zimmetli Sicil No",
    "ZimmetliPersonel": "Zimmetli Personel",
    "ZimmetliBirim": "Zimmetli Birim",
    "IslemYapanKullanici": "İşlem Yapan Kullanıcı",
    "BakimID": "Bakım ID",
    "ArizaTarihi": "Arıza Tarihi",
    "BitisTarihi": "Bitiş Tarihi",
    "BakimDurumu": "Bakım Durumu",
    "BakimSuresiGun": "Bakım Süresi (Gün)",
    "Maliyet": "Maliyet (₺)",
    "YapilanIslem": "Yapılan İşlem",
    "DemirbasToplamMaliyet": "Demirbaş Toplam Maliyet (₺)",
    "GenelToplamMaliyet": "Genel Toplam Maliyet (₺)",
    "DemirbasSayisi": "Demirbaş Sayısı",
    "ToplamAlimTutari": "Toplam Alım Tutarı (₺)",
    "EnYakinAmortismanDolumYili": "En Yakın Amortisman Dolum Yılı",
    "EnUzakAmortismanDolumYili": "En Uzak Amortisman Dolum Yılı",
    "OrtalamaKalanYil": "Ortalama Kalan Yıl",
    "AmortismaniDolanSayisi": "Amortismanı Dolan Sayısı",
    "ArsivID": "Arşiv ID",
    "SilinmeTarihi": "Silinme Tarihi",
    "SilenKullanici": "Silen Kullanıcı",
}

_CURRENCY_KEYS = {
    "AlimFiyati",
    "Maliyet",
    "DemirbasToplamMaliyet",
    "GenelToplamMaliyet",
    "ToplamAlimTutari",
}


def _clean_str(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    temiz = value.strip()
    return temiz if temiz else None


def _clean_date(value: Optional[Union[date, str]]) -> Optional[date]:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    temiz = value.strip()
    if not temiz:
        return None
    try:
        return date.fromisoformat(temiz)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Geçersiz tarih biçimi: '{temiz}'. Beklenen biçim: YYYY-AA-GG.",
        ) from exc


def _run_report_sp(
    rapor_tipi: str,
    *,
    ad: Optional[str] = None,
    soyad: Optional[str] = None,
    sicil_no: Optional[str] = None,
    birim_id: Optional[int] = None,
    demirbas_adi: Optional[str] = None,
    barkod_no: Optional[str] = None,
    kategori_id: Optional[int] = None,
    tedarikci_id: Optional[int] = None,
    durum: Optional[str] = None,
    baslangic_tarihi: Optional[Union[date, str]] = None,
    bitis_tarihi: Optional[Union[date, str]] = None,
    silen_kullanici: Optional[str] = None,
) -> tuple[str, dict[str, Any], list[dict[str, Any]]]:
    """İlgili rapor tipine ait Stored Procedure'ü saf T-SQL ile çalıştırır."""
    tip = rapor_tipi.strip().lower()
    if tip not in _REPORT_TITLES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Geçersiz rapor tipi: '{rapor_tipi}'. "
                f"Desteklenen tipler: {', '.join(_REPORT_TITLES.keys())}."
            ),
        )

    baslik = _REPORT_TITLES[tip]
    filtreler: dict[str, Any] = {}

    if tip == "personel-zimmet":
        c_ad = _clean_str(ad)
        c_soyad = _clean_str(soyad)
        c_sicil = _clean_str(sicil_no)
        sql = (
            "EXEC dbo.SP_Rapor_PersonelZimmetAra "
            "@Ad = ?, @Soyad = ?, @SicilNo = ?, @BirimID = ?;"
        )
        params = (c_ad, c_soyad, c_sicil, birim_id)
        filtreler = {
            "Ad": c_ad,
            "Soyad": c_soyad,
            "Sicil No": c_sicil,
            "Birim ID": birim_id,
        }
    elif tip == "demirbas-filtrele":
        c_adi = _clean_str(demirbas_adi)
        c_barkod = _clean_str(barkod_no)
        c_durum = _clean_str(durum)
        sql = (
            "EXEC dbo.SP_Rapor_DemirbasFiltrele "
            "@DemirbasAdi = ?, @BarkodNo = ?, @KategoriID = ?, @TedarikciID = ?, @Durum = ?;"
        )
        params = (c_adi, c_barkod, kategori_id, tedarikci_id, c_durum)
        filtreler = {
            "Demirbaş Adı": c_adi,
            "Barkod No": c_barkod,
            "Kategori ID": kategori_id,
            "Tedarikçi ID": tedarikci_id,
            "Durum": c_durum,
        }
    elif tip == "bakim-maliyet":
        c_baslangic = _clean_date(baslangic_tarihi)
        c_bitis = _clean_date(bitis_tarihi)
        sql = (
            "EXEC dbo.SP_Rapor_BakimMaliyet "
            "@BaslangicTarihi = ?, @BitisTarihi = ?;"
        )
        params = (c_baslangic, c_bitis)
        filtreler = {
            "Başlangıç Tarihi": c_baslangic.isoformat() if c_baslangic else None,
            "Bitiş Tarihi": c_bitis.isoformat() if c_bitis else None,
        }
    elif tip == "birim-amortisman":
        sql = "EXEC dbo.SP_Rapor_BirimAmortismanOzet @BirimID = ?;"
        params = (birim_id,)
        filtreler = {"Birim ID": birim_id}
    else:  # "silinmis-demirbaslar"
        c_baslangic = _clean_date(baslangic_tarihi)
        c_bitis = _clean_date(bitis_tarihi)
        c_silen = _clean_str(silen_kullanici)
        sql = (
            "EXEC dbo.SP_Rapor_SilinmisDemirbaslar "
            "@BaslangicTarihi = ?, @BitisTarihi = ?, @SilenKullanici = ?;"
        )
        params = (c_baslangic, c_bitis, c_silen)
        filtreler = {
            "Başlangıç Tarihi": c_baslangic.isoformat() if c_baslangic else None,
            "Bitiş Tarihi": c_bitis.isoformat() if c_bitis else None,
            "Silen Kullanıcı": c_silen,
        }

    aktif_filtreler = {k: v for k, v in filtreler.items() if v is not None}

    try:
        with db_cursor() as (_, cursor):
            cursor.execute(sql, params)
            while cursor.description is None and cursor.nextset():
                pass
            kayitlar = rows_to_dicts(cursor)
    except pyodbc.Error as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=extract_sql_error_message(exc),
        ) from exc

    return baslik, aktif_filtreler, kayitlar


def _format_cell_text(key: str, value: Any) -> str:
    if value is None:
        return "-"
    if isinstance(value, bool):
        return "Evet" if value else "Hayır"
    if key in _CURRENCY_KEYS and isinstance(value, (int, float)):
        return f"{value:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    if isinstance(value, float):
        return f"{value:.2f}"
    return str(value)


def _format_filter_summary(filtreler: dict[str, Any]) -> str:
    if not filtreler:
        return "Filtre uygulanmadı (tüm kayıtlar)"
    return ", ".join(f"{k}: {v}" for k, v in filtreler.items())


def _register_pdf_fonts() -> tuple[str, str]:
    """Türkçe karakter destekli TrueType fontları ReportLab'e kaydeder."""
    fonts_dir = Path(r"C:\Windows\Fonts")
    candidates = [
        ("ArialTR", fonts_dir / "arial.ttf", "ArialTR-Bold", fonts_dir / "arialbd.ttf"),
        ("TahomaTR", fonts_dir / "tahoma.ttf", "TahomaTR-Bold", fonts_dir / "tahomabd.ttf"),
    ]
    registered = set(pdfmetrics.getRegisteredFontNames())

    for reg_name, reg_path, bold_name, bold_path in candidates:
        if reg_path.exists():
            if reg_name not in registered:
                pdfmetrics.registerFont(TTFont(reg_name, str(reg_path)))
            resolved_bold = reg_name
            if bold_path.exists():
                if bold_name not in registered:
                    pdfmetrics.registerFont(TTFont(bold_name, str(bold_path)))
                resolved_bold = bold_name
            pdfmetrics.registerFontFamily(
                reg_name,
                normal=reg_name,
                bold=resolved_bold,
                italic=reg_name,
                boldItalic=resolved_bold,
            )
            return reg_name, resolved_bold

    return "Helvetica", "Helvetica-Bold"


def _build_pdf_bytes(
    rapor_tipi: str,
    baslik: str,
    filtreler: dict[str, Any],
    kayitlar: list[dict[str, Any]],
) -> BytesIO:
    """Filtrelenmiş rapor verisinden yatay A4 PDF çıktısı üretir."""
    regular_font, bold_font = _register_pdf_fonts()
    buffer = BytesIO()

    doc = SimpleDocTemplate(
        buffer,
        pagesize=landscape(A4),
        leftMargin=24,
        rightMargin=24,
        topMargin=24,
        bottomMargin=24,
        title=baslik,
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "RaporBaslik",
        parent=styles["Title"],
        fontName=bold_font,
        fontSize=14,
        leading=18,
        textColor=colors.HexColor("#1E3A5F"),
        alignment=0,
        spaceAfter=4,
    )
    meta_style = ParagraphStyle(
        "RaporMeta",
        parent=styles["Normal"],
        fontName=regular_font,
        fontSize=8.5,
        leading=12,
        textColor=colors.HexColor("#475569"),
        spaceAfter=3,
    )
    header_cell_style = ParagraphStyle(
        "TabloBaslik",
        parent=styles["Normal"],
        fontName=bold_font,
        fontSize=7.5,
        leading=9.5,
        textColor=colors.white,
    )
    body_cell_style = ParagraphStyle(
        "TabloHucre",
        parent=styles["Normal"],
        fontName=regular_font,
        fontSize=7.2,
        leading=9.2,
        textColor=colors.HexColor("#0F172A"),
    )
    empty_style = ParagraphStyle(
        "BosMesaj",
        parent=styles["Normal"],
        fontName=regular_font,
        fontSize=10,
        leading=14,
        textColor=colors.HexColor("#64748B"),
        spaceBefore=12,
    )

    now_str = datetime.now().strftime("%d.%m.%Y %H:%M")
    filtre_ozeti = _format_filter_summary(filtreler)

    elements: list[Any] = [
        Paragraph(xml_escape(f"Kamu Demirbaş ve Zimmet Takip Sistemi — {baslik}"), title_style),
        Paragraph(
            xml_escape(
                f"Oluşturulma Tarihi: {now_str}   |   Toplam Kayıt: {len(kayitlar)}"
            ),
            meta_style,
        ),
        Paragraph(xml_escape(f"Uygulanan Filtreler: {filtre_ozeti}"), meta_style),
        Spacer(1, 8),
    ]

    if not kayitlar:
        elements.append(Paragraph("Kriterlere uygun kayıt bulunamadı.", empty_style))
    else:
        col_defs = _PDF_COLUMNS.get(rapor_tipi)
        if col_defs:
            selected_cols = [
                (key, label, weight)
                for key, label, weight in col_defs
                if key in kayitlar[0]
            ]
        else:
            selected_cols = [
                (key, _COLUMN_LABELS.get(key, key), 1.0)
                for key in kayitlar[0].keys()
            ]

        total_weight = sum(weight for _, _, weight in selected_cols) or 1.0
        col_widths = [doc.width * (weight / total_weight) for _, _, weight in selected_cols]

        header_row = [
            Paragraph(xml_escape(label), header_cell_style)
            for _, label, _ in selected_cols
        ]
        table_data: list[list[Paragraph]] = [header_row]

        for row in kayitlar:
            table_data.append(
                [
                    Paragraph(
                        xml_escape(_format_cell_text(key, row.get(key))),
                        body_cell_style,
                    )
                    for key, _, _ in selected_cols
                ]
            )

        table = Table(table_data, colWidths=col_widths, repeatRows=1)
        table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1E3A5F")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                    ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 4),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                    ("LEFTPADDING", (0, 0), (-1, -1), 4),
                    ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        elements.append(table)

    doc.build(elements)
    buffer.seek(0)
    return buffer


def _build_excel_bytes(
    rapor_tipi: str,
    baslik: str,
    filtreler: dict[str, Any],
    kayitlar: list[dict[str, Any]],
) -> BytesIO:
    """Filtrelenmiş rapor verisinden OpenPyXL .xlsx çıktısı üretir."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Rapor"

    now_str = datetime.now().strftime("%d.%m.%Y %H:%M")
    filtre_ozeti = _format_filter_summary(filtreler)

    ws["A1"] = f"Kamu Demirbaş ve Zimmet Takip Sistemi — {baslik}"
    ws["A1"].font = Font(name="Calibri", size=13, bold=True, color="1E3A5F")
    ws["A2"] = f"Oluşturulma Tarihi: {now_str} | Toplam Kayıt: {len(kayitlar)} | Filtreler: {filtre_ozeti}"
    ws["A2"].font = Font(name="Calibri", size=9, italic=True, color="475569")

    if kayitlar:
        keys = list(kayitlar[0].keys())
    else:
        col_defs = _PDF_COLUMNS.get(rapor_tipi, [])
        keys = [k for k, _, _ in col_defs] if col_defs else ["Bilgi"]

    headers = [_COLUMN_LABELS.get(k, k) for k in keys]

    header_fill = PatternFill(start_color="1E3A5F", end_color="1E3A5F", fill_type="solid")
    header_font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
    zebra_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
    thin_side = Side(border_style="thin", color="CBD5E1")
    cell_border = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)

    header_row_idx = 4
    for col_idx, header_text in enumerate(headers, start=1):
        cell = ws.cell(row=header_row_idx, column=col_idx, value=header_text)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
        cell.border = cell_border
    ws.row_dimensions[header_row_idx].height = 24

    if not kayitlar:
        empty_row_idx = 5
        empty_cell = ws.cell(
            row=empty_row_idx,
            column=1,
            value="Kriterlere uygun kayıt bulunamadı.",
        )
        empty_cell.font = Font(name="Calibri", size=10, italic=True, color="64748B")
        empty_cell.alignment = Alignment(horizontal="left", vertical="center")
        if len(headers) > 1:
            ws.merge_cells(
                start_row=empty_row_idx,
                start_column=1,
                end_row=empty_row_idx,
                end_column=len(headers),
            )
    else:
        for row_offset, row_data in enumerate(kayitlar, start=1):
            excel_row_idx = header_row_idx + row_offset
            for col_idx, key in enumerate(keys, start=1):
                raw_val = row_data.get(key)
                if isinstance(raw_val, bool):
                    val: Any = "Evet" if raw_val else "Hayır"
                elif raw_val is None:
                    val = "-"
                else:
                    val = raw_val

                cell = ws.cell(row=excel_row_idx, column=col_idx, value=val)
                cell.font = Font(name="Calibri", size=10, color="0F172A")
                cell.border = cell_border
                if row_offset % 2 == 0:
                    cell.fill = zebra_fill

                if key in _CURRENCY_KEYS and isinstance(raw_val, (int, float)):
                    cell.number_format = "#,##0.00"
                    cell.alignment = Alignment(horizontal="right", vertical="center")
                elif isinstance(raw_val, (int, float)) and not isinstance(raw_val, bool):
                    cell.alignment = Alignment(horizontal="right", vertical="center")
                else:
                    cell.alignment = Alignment(horizontal="left", vertical="center")

    # Sütun genişliklerini içerik uzunluğuna göre otomatik ayarla
    for col_idx, header_text in enumerate(headers, start=1):
        max_len = len(str(header_text))
        if kayitlar:
            key = keys[col_idx - 1]
            for row_data in kayitlar:
                val_text = _format_cell_text(key, row_data.get(key))
                if len(val_text) > max_len:
                    max_len = len(val_text)
        ws.column_dimensions[get_column_letter(col_idx)].width = min(max(max_len + 4, 12), 45)

    ws.freeze_panes = "A5"

    buffer = BytesIO()
    wb.save(buffer)
    buffer.seek(0)
    return buffer


# ------------------------------------------------------------------------------
# 5 JSON Rapor Uç Noktası
# ------------------------------------------------------------------------------


@router.get("/personel-zimmet")
def report_personel_zimmet(
    ad: Optional[str] = Query(default=None),
    soyad: Optional[str] = Query(default=None),
    sicil_no: Optional[str] = Query(default=None),
    birim_id: Optional[int] = Query(default=None),
    _user: dict[str, Any] = Depends(require_permission("OkumaYetki")),
) -> dict[str, Any]:
    baslik, _, kayitlar = _run_report_sp(
        "personel-zimmet",
        ad=ad,
        soyad=soyad,
        sicil_no=sicil_no,
        birim_id=birim_id,
    )
    return {
        "rapor_tipi": "personel-zimmet",
        "baslik": baslik,
        "toplam_kayit": len(kayitlar),
        "kayitlar": kayitlar,
    }


@router.get("/demirbas-filtrele")
def report_demirbas_filtrele(
    demirbas_adi: Optional[str] = Query(default=None),
    barkod_no: Optional[str] = Query(default=None),
    kategori_id: Optional[int] = Query(default=None),
    tedarikci_id: Optional[int] = Query(default=None),
    durum: Optional[str] = Query(default=None),
    _user: dict[str, Any] = Depends(require_permission("OkumaYetki")),
) -> dict[str, Any]:
    baslik, _, kayitlar = _run_report_sp(
        "demirbas-filtrele",
        demirbas_adi=demirbas_adi,
        barkod_no=barkod_no,
        kategori_id=kategori_id,
        tedarikci_id=tedarikci_id,
        durum=durum,
    )
    return {
        "rapor_tipi": "demirbas-filtrele",
        "baslik": baslik,
        "toplam_kayit": len(kayitlar),
        "kayitlar": kayitlar,
    }


@router.get("/bakim-maliyet")
def report_bakim_maliyet(
    baslangic_tarihi: Optional[date] = Query(default=None),
    bitis_tarihi: Optional[date] = Query(default=None),
    _user: dict[str, Any] = Depends(require_permission("OkumaYetki")),
) -> dict[str, Any]:
    baslik, _, kayitlar = _run_report_sp(
        "bakim-maliyet",
        baslangic_tarihi=baslangic_tarihi,
        bitis_tarihi=bitis_tarihi,
    )
    return {
        "rapor_tipi": "bakim-maliyet",
        "baslik": baslik,
        "toplam_kayit": len(kayitlar),
        "kayitlar": kayitlar,
    }


@router.get("/birim-amortisman")
def report_birim_amortisman(
    birim_id: Optional[int] = Query(default=None),
    _user: dict[str, Any] = Depends(require_permission("OkumaYetki")),
) -> dict[str, Any]:
    baslik, _, kayitlar = _run_report_sp(
        "birim-amortisman",
        birim_id=birim_id,
    )
    return {
        "rapor_tipi": "birim-amortisman",
        "baslik": baslik,
        "toplam_kayit": len(kayitlar),
        "kayitlar": kayitlar,
    }


@router.get("/silinmis-demirbaslar")
def report_silinmis_demirbaslar(
    baslangic_tarihi: Optional[date] = Query(default=None),
    bitis_tarihi: Optional[date] = Query(default=None),
    silen_kullanici: Optional[str] = Query(default=None),
    _user: dict[str, Any] = Depends(require_permission("OkumaYetki")),
) -> dict[str, Any]:
    baslik, _, kayitlar = _run_report_sp(
        "silinmis-demirbaslar",
        baslangic_tarihi=baslangic_tarihi,
        bitis_tarihi=bitis_tarihi,
        silen_kullanici=silen_kullanici,
    )
    return {
        "rapor_tipi": "silinmis-demirbaslar",
        "baslik": baslik,
        "toplam_kayit": len(kayitlar),
        "kayitlar": kayitlar,
    }


# ------------------------------------------------------------------------------
# 2 Dışa Aktarım (PDF / Excel) Uç Noktası
# ------------------------------------------------------------------------------


@router.get("/export/pdf")
def export_report_pdf(
    rapor_tipi: str = Query(...),
    ad: Optional[str] = Query(default=None),
    soyad: Optional[str] = Query(default=None),
    sicil_no: Optional[str] = Query(default=None),
    birim_id: Optional[int] = Query(default=None),
    demirbas_adi: Optional[str] = Query(default=None),
    barkod_no: Optional[str] = Query(default=None),
    kategori_id: Optional[int] = Query(default=None),
    tedarikci_id: Optional[int] = Query(default=None),
    durum: Optional[str] = Query(default=None),
    baslangic_tarihi: Optional[date] = Query(default=None),
    bitis_tarihi: Optional[date] = Query(default=None),
    silen_kullanici: Optional[str] = Query(default=None),
    _user: dict[str, Any] = Depends(require_permission("OkumaYetki")),
) -> StreamingResponse:
    """Aktif filtrelenmiş raporu yatay A4 PDF dosyası olarak indirir."""
    tip = rapor_tipi.strip().lower()
    baslik, filtreler, kayitlar = _run_report_sp(
        tip,
        ad=ad,
        soyad=soyad,
        sicil_no=sicil_no,
        birim_id=birim_id,
        demirbas_adi=demirbas_adi,
        barkod_no=barkod_no,
        kategori_id=kategori_id,
        tedarikci_id=tedarikci_id,
        durum=durum,
        baslangic_tarihi=baslangic_tarihi,
        bitis_tarihi=bitis_tarihi,
        silen_kullanici=silen_kullanici,
    )
    pdf_stream = _build_pdf_bytes(tip, baslik, filtreler, kayitlar)
    return StreamingResponse(
        pdf_stream,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="rapor_{tip}.pdf"'},
    )


@router.get("/export/excel")
def export_report_excel(
    rapor_tipi: str = Query(...),
    ad: Optional[str] = Query(default=None),
    soyad: Optional[str] = Query(default=None),
    sicil_no: Optional[str] = Query(default=None),
    birim_id: Optional[int] = Query(default=None),
    demirbas_adi: Optional[str] = Query(default=None),
    barkod_no: Optional[str] = Query(default=None),
    kategori_id: Optional[int] = Query(default=None),
    tedarikci_id: Optional[int] = Query(default=None),
    durum: Optional[str] = Query(default=None),
    baslangic_tarihi: Optional[date] = Query(default=None),
    bitis_tarihi: Optional[date] = Query(default=None),
    silen_kullanici: Optional[str] = Query(default=None),
    _user: dict[str, Any] = Depends(require_permission("OkumaYetki")),
) -> StreamingResponse:
    """Aktif filtrelenmiş raporu OpenPyXL .xlsx dosyası olarak indirir."""
    tip = rapor_tipi.strip().lower()
    baslik, filtreler, kayitlar = _run_report_sp(
        tip,
        ad=ad,
        soyad=soyad,
        sicil_no=sicil_no,
        birim_id=birim_id,
        demirbas_adi=demirbas_adi,
        barkod_no=barkod_no,
        kategori_id=kategori_id,
        tedarikci_id=tedarikci_id,
        durum=durum,
        baslangic_tarihi=baslangic_tarihi,
        bitis_tarihi=bitis_tarihi,
        silen_kullanici=silen_kullanici,
    )
    excel_stream = _build_excel_bytes(tip, baslik, filtreler, kayitlar)
    return StreamingResponse(
        excel_stream,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="rapor_{tip}.xlsx"'},
    )
