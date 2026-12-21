/*
================================================================================
Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi
03 - Raporlama ve Arama Saklı Yordamları (Stored Procedures)

Açıklama:
Bu betik, KamuDemirbasDB veritabanı için personel zimmet arama, demirbaş
filtreleme, bakım/arıza maliyet analizi, birim bazlı amortisman özeti ve
silinmiş demirbaş denetim raporlarını üreten saf T-SQL saklı yordamlarını
oluşturur veya günceller.

Genel Kurallar:
- Tüm metin aramalarında hem Türkçe büyük/küçük harf duyarsızlığı için
  COLLATE Turkish_CI_AI hem de klavyeden ASCII yazılan Türkçe harflerin
  (ç/c, ğ/g, ı/i, İ/i, ö/o, ş/s, ü/u — örn. 'yilmaz' -> 'Yılmaz', 'sahin' -> 'Şahin')
  eşleşmesi için TRANSLATE(... COLLATE Turkish_CS_AS, ...) COLLATE Latin1_General_CI_AI
  birlikte kullanılmıştır.
- Metin parametrelerinde NULL veya yalnızca boşluk içeren değerler filtre yok
  olarak değerlendirilir.
================================================================================
*/

USE KamuDemirbasDB;
GO

/*
--------------------------------------------------------------------------------
1. SP_Rapor_PersonelZimmetAra
Amaç:
Personel adı, soyadı, sicil numarası veya birim bilgisine göre zimmet
kayıtlarını (aktif ve iade edilmiş tüm geçmiş dahil) detaylı şekilde arar.
--------------------------------------------------------------------------------
*/
CREATE OR ALTER PROCEDURE dbo.SP_Rapor_PersonelZimmetAra
    @Ad      NVARCHAR(50) = NULL,
    @Soyad   NVARCHAR(50) = NULL,
    @SicilNo NVARCHAR(20) = NULL,
    @BirimID INT          = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @AdTrim    NVARCHAR(50)  = LTRIM(RTRIM(@Ad));
    DECLARE @SoyadTrim NVARCHAR(50)  = LTRIM(RTRIM(@Soyad));
    DECLARE @SicilTrim NVARCHAR(20)  = LTRIM(RTRIM(@SicilNo));
    DECLARE @AdAscii    NVARCHAR(50) = TRANSLATE(ISNULL(@AdTrim, N'') COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU');
    DECLARE @SoyadAscii NVARCHAR(50) = TRANSLATE(ISNULL(@SoyadTrim, N'') COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU');
    DECLARE @SicilAscii NVARCHAR(20) = TRANSLATE(ISNULL(@SicilTrim, N'') COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU');

    SELECT
        z.ZimmetID,
        z.ZimmetTarihi,
        z.IadeTarihi,
        CASE
            WHEN z.IadeTarihi IS NULL THEN N'Aktif Zimmet'
            ELSE N'İade Edildi'
        END AS ZimmetDurumu,
        z.Aciklama,
        p.PersonelID,
        p.SicilNo,
        p.Ad,
        p.Soyad,
        (p.Ad + N' ' + p.Soyad) AS AdSoyad,
        p.Unvan,
        p.AktifMi,
        b.BirimID,
        b.BirimAdi,
        d.DemirbasID,
        d.BarkodNo,
        d.DemirbasAdi,
        d.MarkaModel,
        d.SeriNo,
        d.Durum AS DemirbasDurumu,
        k.KategoriAdi,
        kul.KullaniciAdi AS IslemYapanKullanici
    FROM dbo.ZIMMET AS z
    INNER JOIN dbo.PERSONEL AS p
        ON z.PersonelID = p.PersonelID
    INNER JOIN dbo.BIRIM AS b
        ON p.BirimID = b.BirimID
    INNER JOIN dbo.DEMIRBAS AS d
        ON z.DemirbasID = d.DemirbasID
    INNER JOIN dbo.KATEGORI AS k
        ON d.KategoriID = k.KategoriID
    INNER JOIN dbo.KULLANICI AS kul
        ON z.IslemYapanKullaniciID = kul.KullaniciID
    WHERE (
              @AdTrim IS NULL
              OR @AdTrim = N''
              OR p.Ad COLLATE Turkish_CI_AI LIKE N'%' + @AdTrim + N'%'
              OR (p.Ad + N' ' + p.Soyad) COLLATE Turkish_CI_AI LIKE N'%' + @AdTrim + N'%'
              OR TRANSLATE(p.Ad COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU') COLLATE Latin1_General_CI_AI
                 LIKE N'%' + (@AdAscii COLLATE Latin1_General_CI_AI) + N'%'
              OR TRANSLATE((p.Ad + N' ' + p.Soyad) COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU') COLLATE Latin1_General_CI_AI
                 LIKE N'%' + (@AdAscii COLLATE Latin1_General_CI_AI) + N'%'
          )
      AND (
              @SoyadTrim IS NULL
              OR @SoyadTrim = N''
              OR p.Soyad COLLATE Turkish_CI_AI LIKE N'%' + @SoyadTrim + N'%'
              OR TRANSLATE(p.Soyad COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU') COLLATE Latin1_General_CI_AI
                 LIKE N'%' + (@SoyadAscii COLLATE Latin1_General_CI_AI) + N'%'
          )
      AND (
              @SicilTrim IS NULL
              OR @SicilTrim = N''
              OR p.SicilNo COLLATE Turkish_CI_AI LIKE N'%' + @SicilTrim + N'%'
              OR TRANSLATE(p.SicilNo COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU') COLLATE Latin1_General_CI_AI
                 LIKE N'%' + (@SicilAscii COLLATE Latin1_General_CI_AI) + N'%'
          )
      AND (@BirimID IS NULL OR p.BirimID = @BirimID)
    ORDER BY z.ZimmetTarihi DESC, z.ZimmetID DESC;
END;
GO

/*
--------------------------------------------------------------------------------
2. SP_Rapor_DemirbasFiltrele
Amaç:
Demirbaş adı, barkod numarası, kategori, tedarikçi ve durum kriterlerine göre
envanteri filtreler; varsa aktif zimmetli personel ve birim bilgisini döndürür.
--------------------------------------------------------------------------------
*/
CREATE OR ALTER PROCEDURE dbo.SP_Rapor_DemirbasFiltrele
    @DemirbasAdi NVARCHAR(150) = NULL,
    @BarkodNo    NVARCHAR(50)  = NULL,
    @KategoriID  INT           = NULL,
    @TedarikciID INT           = NULL,
    @Durum       NVARCHAR(20)  = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @AdiTrim    NVARCHAR(150) = LTRIM(RTRIM(@DemirbasAdi));
    DECLARE @BarkodTrim NVARCHAR(50)  = LTRIM(RTRIM(@BarkodNo));
    DECLARE @AdiAscii    NVARCHAR(150) = TRANSLATE(ISNULL(@AdiTrim, N'') COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU');
    DECLARE @BarkodAscii NVARCHAR(50)  = TRANSLATE(ISNULL(@BarkodTrim, N'') COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU');

    SELECT
        d.DemirbasID,
        d.BarkodNo,
        d.DemirbasAdi,
        d.MarkaModel,
        d.SeriNo,
        d.AlimTarihi,
        d.AlimFiyati,
        d.Durum,
        k.KategoriID,
        k.KategoriAdi,
        k.AmortismanYili,
        t.TedarikciID,
        t.FirmaAdi AS TedarikciFirma,
        t.VergiNo,
        z.ZimmetID AS AktifZimmetID,
        z.ZimmetTarihi AS AktifZimmetTarihi,
        p.SicilNo AS ZimmetliSicilNo,
        (p.Ad + N' ' + p.Soyad) AS ZimmetliPersonel,
        b.BirimAdi AS ZimmetliBirim
    FROM dbo.DEMIRBAS AS d
    INNER JOIN dbo.KATEGORI AS k
        ON d.KategoriID = k.KategoriID
    INNER JOIN dbo.TEDARIKCI AS t
        ON d.TedarikciID = t.TedarikciID
    LEFT JOIN dbo.ZIMMET AS z
        ON z.DemirbasID = d.DemirbasID
       AND z.IadeTarihi IS NULL
    LEFT JOIN dbo.PERSONEL AS p
        ON z.PersonelID = p.PersonelID
    LEFT JOIN dbo.BIRIM AS b
        ON p.BirimID = b.BirimID
    WHERE (
              @AdiTrim IS NULL
              OR @AdiTrim = N''
              OR d.DemirbasAdi COLLATE Turkish_CI_AI LIKE N'%' + @AdiTrim + N'%'
              OR TRANSLATE(d.DemirbasAdi COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU') COLLATE Latin1_General_CI_AI
                 LIKE N'%' + (@AdiAscii COLLATE Latin1_General_CI_AI) + N'%'
          )
      AND (
              @BarkodTrim IS NULL
              OR @BarkodTrim = N''
              OR d.BarkodNo COLLATE Turkish_CI_AI LIKE N'%' + @BarkodTrim + N'%'
              OR TRANSLATE(d.BarkodNo COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU') COLLATE Latin1_General_CI_AI
                 LIKE N'%' + (@BarkodAscii COLLATE Latin1_General_CI_AI) + N'%'
          )
      AND (@KategoriID IS NULL OR d.KategoriID = @KategoriID)
      AND (@TedarikciID IS NULL OR d.TedarikciID = @TedarikciID)
      AND (
              @Durum IS NULL
              OR LTRIM(RTRIM(@Durum)) = N''
              OR d.Durum = LTRIM(RTRIM(@Durum))
          )
    ORDER BY d.DemirbasID DESC;
END;
GO

/*
--------------------------------------------------------------------------------
3. SP_Rapor_BakimMaliyet
Amaç:
Belirtilen tarih aralığındaki bakım ve arıza kayıtlarını, bakım süresini (gün),
demirbaş bazlı toplam maliyeti ve genel toplam maliyeti hesaplayarak raporlar.
--------------------------------------------------------------------------------
*/
CREATE OR ALTER PROCEDURE dbo.SP_Rapor_BakimMaliyet
    @BaslangicTarihi DATE = NULL,
    @BitisTarihi     DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        ba.BakimID,
        d.DemirbasID,
        d.BarkodNo,
        d.DemirbasAdi,
        d.MarkaModel,
        k.KategoriAdi,
        ba.ArizaTarihi,
        ba.BitisTarihi,
        CASE
            WHEN ba.BitisTarihi IS NULL THEN N'Devam Ediyor'
            ELSE N'Tamamlandı'
        END AS BakimDurumu,
        DATEDIFF(DAY, ba.ArizaTarihi, ISNULL(ba.BitisTarihi, CAST(GETDATE() AS DATE))) AS BakimSuresiGun,
        ba.Maliyet,
        ba.YapilanIslem,
        SUM(ba.Maliyet) OVER (PARTITION BY ba.DemirbasID) AS DemirbasToplamMaliyet,
        SUM(ba.Maliyet) OVER () AS GenelToplamMaliyet
    FROM dbo.BAKIM_ARIZA AS ba
    INNER JOIN dbo.DEMIRBAS AS d
        ON ba.DemirbasID = d.DemirbasID
    INNER JOIN dbo.KATEGORI AS k
        ON d.KategoriID = k.KategoriID
    WHERE (@BaslangicTarihi IS NULL OR ba.ArizaTarihi >= @BaslangicTarihi)
      AND (@BitisTarihi IS NULL OR ba.ArizaTarihi <= @BitisTarihi)
    ORDER BY ba.ArizaTarihi DESC, ba.BakimID DESC;
END;
GO

/*
--------------------------------------------------------------------------------
4. SP_Rapor_BirimAmortismanOzet
Amaç:
Birim bazında aktif zimmetli demirbaş sayısını, toplam alım tutarını, en yakın
ve en uzak amortisman dolum yıllarını, ortalama kalan yılı ve amortismanı dolan
demirbaş sayısını özetler.
--------------------------------------------------------------------------------
*/
CREATE OR ALTER PROCEDURE dbo.SP_Rapor_BirimAmortismanOzet
    @BirimID INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        b.BirimID,
        b.BirimAdi,
        b.DahiliTel,
        COUNT(d.DemirbasID) AS DemirbasSayisi,
        ISNULL(SUM(d.AlimFiyati), 0) AS ToplamAlimTutari,
        MIN(YEAR(d.AlimTarihi) + k.AmortismanYili) AS EnYakinAmortismanDolumYili,
        MAX(YEAR(d.AlimTarihi) + k.AmortismanYili) AS EnUzakAmortismanDolumYili,
        ISNULL(
            CAST(
                AVG(
                    CAST(
                        CASE
                            WHEN d.DemirbasID IS NULL THEN NULL
                            WHEN (YEAR(d.AlimTarihi) + k.AmortismanYili - YEAR(GETDATE())) > 0
                                THEN (YEAR(d.AlimTarihi) + k.AmortismanYili - YEAR(GETDATE()))
                            ELSE 0
                        END
                    AS DECIMAL(10,2))
                )
            AS DECIMAL(10,2)),
            0
        ) AS OrtalamaKalanYil,
        SUM(
            CASE
                WHEN d.DemirbasID IS NOT NULL
                 AND (YEAR(d.AlimTarihi) + k.AmortismanYili) <= YEAR(GETDATE())
                    THEN 1
                ELSE 0
            END
        ) AS AmortismaniDolanSayisi
    FROM dbo.BIRIM AS b
    LEFT JOIN dbo.PERSONEL AS p
        ON p.BirimID = b.BirimID
    LEFT JOIN dbo.ZIMMET AS z
        ON z.PersonelID = p.PersonelID
       AND z.IadeTarihi IS NULL
    LEFT JOIN dbo.DEMIRBAS AS d
        ON d.DemirbasID = z.DemirbasID
    LEFT JOIN dbo.KATEGORI AS k
        ON k.KategoriID = d.KategoriID
    WHERE (@BirimID IS NULL OR b.BirimID = @BirimID)
    GROUP BY b.BirimID, b.BirimAdi, b.DahiliTel
    ORDER BY b.BirimAdi ASC;
END;
GO

/*
--------------------------------------------------------------------------------
5. SP_Rapor_SilinmisDemirbaslar
Amaç:
Silinen demirbaşların arşiv/denetim kayıtlarını tarih aralığı ve silen
kullanıcı filtresine göre listeler.
--------------------------------------------------------------------------------
*/
CREATE OR ALTER PROCEDURE dbo.SP_Rapor_SilinmisDemirbaslar
    @BaslangicTarihi DATE          = NULL,
    @BitisTarihi     DATE          = NULL,
    @SilenKullanici  NVARCHAR(128) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @SilenTrim  NVARCHAR(128) = LTRIM(RTRIM(@SilenKullanici));
    DECLARE @SilenAscii NVARCHAR(128) = TRANSLATE(ISNULL(@SilenTrim, N'') COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU');

    SELECT
        s.ArsivID,
        s.DemirbasID,
        s.BarkodNo,
        s.DemirbasAdi,
        s.SilinmeTarihi,
        s.SilenKullanici
    FROM dbo.SILINMIS_DEMIRBAS_KAYIT AS s
    WHERE (@BaslangicTarihi IS NULL OR s.SilinmeTarihi >= CAST(@BaslangicTarihi AS DATETIME))
      AND (@BitisTarihi IS NULL OR s.SilinmeTarihi < DATEADD(DAY, 1, CAST(@BitisTarihi AS DATETIME)))
      AND (
              @SilenTrim IS NULL
              OR @SilenTrim = N''
              OR s.SilenKullanici COLLATE Turkish_CI_AI LIKE N'%' + @SilenTrim + N'%'
              OR TRANSLATE(s.SilenKullanici COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU') COLLATE Latin1_General_CI_AI
                 LIKE N'%' + (@SilenAscii COLLATE Latin1_General_CI_AI) + N'%'
          )
    ORDER BY s.SilinmeTarihi DESC, s.ArsivID DESC;
END;
GO
