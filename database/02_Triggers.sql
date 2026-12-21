/*
================================================================================
Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi
02 - Veritabanı Tetikleyicileri (Triggers)

Açıklama:
Bu betik, KamuDemirbasDB veritabanında veri bütünlüğünü, iş kurallarını ve
otomatik durum/arşiv yönetimini sağlayan set-based (çoklu satır destekli)
T-SQL tetikleyicilerini oluşturur veya günceller.
================================================================================
*/

USE KamuDemirbasDB;
GO

/*
--------------------------------------------------------------------------------
1. TR_Demirbas_SilmeArsivle
Amaç:
dbo.DEMIRBAS tablosundan kayıt silindiğinde (tekli veya çoklu satır), silinen
demirbaşların temel kimlik bilgilerini, silinme zamanını ve işlemi yapan
kullanıcı bilgisini denetim/arşiv amacıyla dbo.SILINMIS_DEMIRBAS_KAYIT
tablosuna kaydeder.

Çalışma Mantığı:
 * - FOR DELETE (T-SQL'de AFTER DELETE ile eş anlamlıdır) olarak çalışır ve set-based INSERT...SELECT kullanır.
 * - SilenKullanici bilgisi öncelikli olarak uygulama oturumundan gönderilen
 *   SESSION_CONTEXT(N'KullaniciAdi') değerinden alınır; tanımlı değilse
 *   SQL Server oturum kullanıcısı (SUSER_SNAME()) yazılır.
--------------------------------------------------------------------------------
*/
CREATE OR ALTER TRIGGER dbo.TR_Demirbas_SilmeArsivle
ON dbo.DEMIRBAS
FOR DELETE
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM deleted)
        RETURN;

    INSERT INTO dbo.SILINMIS_DEMIRBAS_KAYIT (
        DemirbasID,
        BarkodNo,
        DemirbasAdi,
        SilinmeTarihi,
        SilenKullanici
    )
    SELECT
        d.DemirbasID,
        d.BarkodNo,
        d.DemirbasAdi,
        GETDATE(),
        ISNULL(CAST(SESSION_CONTEXT(N'KullaniciAdi') AS NVARCHAR(50)), SUSER_SNAME())
    FROM deleted AS d;
END;
GO

/*
--------------------------------------------------------------------------------
2. TR_Zimmet_DurumGuncelle
Amaç:
dbo.ZIMMET tablosuna yeni zimmet eklendiğinde veya mevcut zimmet kaydı
güncellendiğinde (örneğin iade tarihi girildiğinde), ilgili demirbaşın
dbo.DEMIRBAS.Durum sütununu otomatik ve tutarlı biçimde günceller.

Çalışma Mantığı:
- AFTER INSERT, UPDATE olarak set-based çalışır; Hurda statüsündeki kayıtlara
  dokunmaz (d.Durum <> N'Hurda').
- Aktif zimmet kaydı (inserted.IadeTarihi IS NULL) olan demirbaşları
  N'Zimmetli' durumuna geçirir.
- İade edilmiş (inserted.IadeTarihi IS NOT NULL) demirbaşlarda başka aktif
  zimmet kaydı ve açık bakım/arıza kaydı yoksa durumu N'Depoda' yapar.
--------------------------------------------------------------------------------
*/
CREATE OR ALTER TRIGGER dbo.TR_Zimmet_DurumGuncelle
ON dbo.ZIMMET
AFTER INSERT, UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted)
        RETURN;

    -- Aktif zimmet kaydı girilen/güncellenen (Hurda veya açık bakımda olmayan) demirbaşları Zimmetli yap
    UPDATE d
    SET d.Durum = N'Zimmetli'
    FROM dbo.DEMIRBAS AS d
    WHERE d.Durum <> N'Hurda'
      AND EXISTS (
          SELECT 1
          FROM inserted AS i
          WHERE i.DemirbasID = d.DemirbasID
            AND i.IadeTarihi IS NULL
      )
      AND NOT EXISTS (
          SELECT 1
          FROM dbo.BAKIM_ARIZA AS b
          WHERE b.DemirbasID = d.DemirbasID
            AND b.BitisTarihi IS NULL
      );

    -- İade edilen demirbaşlarda başka aktif zimmet ve açık bakım yoksa Depoda yap
    UPDATE d
    SET d.Durum = N'Depoda'
    FROM dbo.DEMIRBAS AS d
    WHERE d.Durum <> N'Hurda'
      AND EXISTS (
          SELECT 1
          FROM inserted AS i
          WHERE i.DemirbasID = d.DemirbasID
            AND i.IadeTarihi IS NOT NULL
      )
      AND NOT EXISTS (
          SELECT 1
          FROM dbo.ZIMMET AS z
          WHERE z.DemirbasID = d.DemirbasID
            AND z.IadeTarihi IS NULL
      )
      AND NOT EXISTS (
          SELECT 1
          FROM dbo.BAKIM_ARIZA AS b
          WHERE b.DemirbasID = d.DemirbasID
            AND b.BitisTarihi IS NULL
      );
END;
GO

/*
--------------------------------------------------------------------------------
3. TR_Zimmet_CiftZimmetEngelle
Amaç:
Aynı demirbaşın aynı anda birden fazla personele aktif olarak zimmetlenmesini
(çift zimmet) ve arızalı veya hurda durumundaki demirbaşların zimmetlenmesini
veritabanı düzeyinde engeller.

Çalışma Mantığı:
- INSTEAD OF INSERT olarak set-based çalışır; ekleme öncesi tüm satırları denetler.
- Kontrol 1: Eklenmek istenen aktif zimmetler (IadeTarihi IS NULL) için
  dbo.ZIMMET tablosunda halihazırda aktif zimmet varsa veya aynı batch içinde
  aynı DemirbasID birden fazla kez aktif zimmetlenmek isteniyorsa hata fırlatır.
- Kontrol 2: İlgili demirbaşın durumu N'Hurda' veya N'Arizali' ise hata fırlatır.
- Kontrollerden geçerse varsayılan ZimmetTarihi değerini koruyarak gerçek INSERT
  işlemini gerçekleştirir (bu işlem ardından AFTER INSERT tetikleyicisini çalıştırır).
--------------------------------------------------------------------------------
*/
CREATE OR ALTER TRIGGER dbo.TR_Zimmet_CiftZimmetEngelle
ON dbo.ZIMMET
INSTEAD OF INSERT
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted)
        RETURN;

    -- Kontrol 1: Aktif zimmet çakışması veya aynı batch içinde çift aktif zimmet engeli
    IF EXISTS (
        SELECT 1
        FROM inserted AS i
        INNER JOIN dbo.ZIMMET AS z
            ON z.DemirbasID = i.DemirbasID
        WHERE i.IadeTarihi IS NULL
          AND z.IadeTarihi IS NULL
    )
    OR EXISTS (
        SELECT i.DemirbasID
        FROM inserted AS i
        WHERE i.IadeTarihi IS NULL
        GROUP BY i.DemirbasID
        HAVING COUNT(*) > 1
    )
    BEGIN
        RAISERROR(N'HATA: Bu demirbaş halen başka bir personel üzerinde aktif zimmetlidir. Önce iade işlemi yapılmalıdır.', 16, 1);
        RETURN;
    END

    -- Kontrol 2: Arızalı veya hurda durumundaki demirbaşın zimmetlenmesi engeli
    IF EXISTS (
        SELECT 1
        FROM inserted AS i
        INNER JOIN dbo.DEMIRBAS AS d
            ON d.DemirbasID = i.DemirbasID
        WHERE d.Durum IN (N'Hurda', N'Arizali')
    )
    BEGIN
        RAISERROR(N'HATA: Arızalı veya hurda durumundaki demirbaş zimmetlenemez.', 16, 1);
        RETURN;
    END

    -- Kontroller başarılı; gerçek INSERT işlemi yürütülür
    INSERT INTO dbo.ZIMMET (
        ZimmetTarihi,
        IadeTarihi,
        Aciklama,
        DemirbasID,
        PersonelID,
        IslemYapanKullaniciID
    )
    SELECT
        ISNULL(i.ZimmetTarihi, CAST(GETDATE() AS DATE)),
        i.IadeTarihi,
        i.Aciklama,
        i.DemirbasID,
        i.PersonelID,
        i.IslemYapanKullaniciID
    FROM inserted AS i;
END;
GO

/*
--------------------------------------------------------------------------------
4. TR_Bakim_DurumGuncelle
Amaç:
dbo.BAKIM_ARIZA tablosuna yeni bakım/arıza kaydı açıldığında veya mevcut kayıt
kapatıldığında (BitisTarihi girildiğinde), ilgili demirbaşın durumunu otomatik
olarak senkronize eder.

Çalışma Mantığı:
- AFTER INSERT, UPDATE olarak set-based çalışır; Hurda statüsündeki kayıtlara
  dokunmaz (d.Durum <> N'Hurda').
- BitisTarihi IS NULL olan açık bakım/arıza kayıtları için demirbaş durumunu
  N'Arizali' yapar.
- BitisTarihi IS NOT NULL olan ve demirbaş üzerinde başka açık bakım kaydı
  kalmayan durumlarda: aktif zimmet (IadeTarihi IS NULL) varsa N'Zimmetli',
  yoksa N'Depoda' durumuna geri alır.
--------------------------------------------------------------------------------
*/
CREATE OR ALTER TRIGGER dbo.TR_Bakim_DurumGuncelle
ON dbo.BAKIM_ARIZA
AFTER INSERT, UPDATE
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (SELECT 1 FROM inserted)
        RETURN;

    -- Açık bakım/arıza kaydı bulunan (Hurda olmayan) demirbaşları Arizali yap
    UPDATE d
    SET d.Durum = N'Arizali'
    FROM dbo.DEMIRBAS AS d
    WHERE d.Durum <> N'Hurda'
      AND EXISTS (
          SELECT 1
          FROM inserted AS i
          WHERE i.DemirbasID = d.DemirbasID
            AND i.BitisTarihi IS NULL
      );

    -- Bakım/arıza kapanan ve başka açık bakımı olmayan (Hurda olmayan) demirbaşları güncelle
    UPDATE d
    SET d.Durum = CASE
        WHEN EXISTS (
            SELECT 1
            FROM dbo.ZIMMET AS z
            WHERE z.DemirbasID = d.DemirbasID
              AND z.IadeTarihi IS NULL
        ) THEN N'Zimmetli'
        ELSE N'Depoda'
    END
    FROM dbo.DEMIRBAS AS d
    WHERE d.Durum <> N'Hurda'
      AND EXISTS (
          SELECT 1
          FROM inserted AS i
          WHERE i.DemirbasID = d.DemirbasID
            AND i.BitisTarihi IS NOT NULL
      )
      AND NOT EXISTS (
          SELECT 1
          FROM dbo.BAKIM_ARIZA AS b
          WHERE b.DemirbasID = d.DemirbasID
            AND b.BitisTarihi IS NULL
      );
END;
GO
