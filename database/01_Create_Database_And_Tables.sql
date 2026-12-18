/*
================================================================================
Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi
01 - Veritabanı, Tablolar, Kısıtlamalar ve İndekslerin Oluşturulması

Açıklama:
Bu betik, KamuDemirbasDB veritabanını ve tüm temel tabloları, birincil/yabancı
anahtar kısıtlamalarını, benzersizlik/kontrol/varsayılan kısıtlamalarını ve
performans indekslerini saf T-SQL ile oluşturur.

Temiz Kurulum Notu (Dikkat: Mevcut tüm verileri kalıcı olarak siler):
Veritabanını sıfırdan temiz kurmak isterseniz aşağıdaki komutu ayrı olarak
çalıştırıp ardından bu betiği yürütebilirsiniz:
ALTER DATABASE KamuDemirbasDB SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE KamuDemirbasDB;
================================================================================
*/

USE master;
GO
IF DB_ID(N'KamuDemirbasDB') IS NULL
BEGIN
    CREATE DATABASE KamuDemirbasDB;
END
GO
USE KamuDemirbasDB;
GO

/*
--------------------------------------------------------------------------------
Veri Bütünlüğü İlkesi:
Tüm yabancı anahtar (FK) kısıtlamalarında varsayılan ON DELETE NO ACTION
kullanılmıştır. Bunun nedeni, kamu kurumunda zimmet, bakım/arıza ve ilişkili
kayıt geçmişinin yanlışlıkla silinmesini önlemek ve denetim izini korumaktır.
--------------------------------------------------------------------------------
*/

-- 1. KATEGORI Tablosu
CREATE TABLE dbo.KATEGORI (
    KategoriID     INT           IDENTITY(1,1) NOT NULL,
    KategoriAdi    NVARCHAR(100) NOT NULL,
    AmortismanYili INT           NOT NULL,
    CONSTRAINT PK_KATEGORI PRIMARY KEY CLUSTERED (KategoriID),
    CONSTRAINT UQ_KATEGORI_KategoriAdi UNIQUE (KategoriAdi),
    CONSTRAINT CK_KATEGORI_AmortismanYili CHECK (AmortismanYili > 0)
);
GO

-- 2. TEDARIKCI Tablosu
CREATE TABLE dbo.TEDARIKCI (
    TedarikciID INT           IDENTITY(1,1) NOT NULL,
    VergiNo     NVARCHAR(20)  NOT NULL,
    FirmaAdi    NVARCHAR(150) NOT NULL,
    Telefon     NVARCHAR(20)  NULL,
    CONSTRAINT PK_TEDARIKCI PRIMARY KEY CLUSTERED (TedarikciID),
    CONSTRAINT UQ_TEDARIKCI_VergiNo UNIQUE (VergiNo)
);
GO

-- 3. BIRIM Tablosu
CREATE TABLE dbo.BIRIM (
    BirimID   INT           IDENTITY(1,1) NOT NULL,
    BirimAdi  NVARCHAR(100) NOT NULL,
    DahiliTel NVARCHAR(20)  NULL,
    CONSTRAINT PK_BIRIM PRIMARY KEY CLUSTERED (BirimID),
    CONSTRAINT UQ_BIRIM_BirimAdi UNIQUE (BirimAdi)
);
GO

-- 4. ODA_LOKASYON Tablosu
-- ON DELETE NO ACTION: Birim silindiğinde bağlı oda/lokasyon kayıtlarının yanlışlıkla silinmesini önler.
CREATE TABLE dbo.ODA_LOKASYON (
    OdaID   INT          IDENTITY(1,1) NOT NULL,
    OdaNo   NVARCHAR(20) NOT NULL,
    KatNo   NVARCHAR(20) NOT NULL,
    BirimID INT          NOT NULL,
    CONSTRAINT PK_ODA_LOKASYON PRIMARY KEY CLUSTERED (OdaID),
    CONSTRAINT FK_ODA_LOKASYON_BIRIM FOREIGN KEY (BirimID) REFERENCES dbo.BIRIM(BirimID) ON DELETE NO ACTION
);
GO

-- 5. PERSONEL Tablosu
-- ON DELETE NO ACTION: Birim silindiğinde bağlı personel ve geçmiş zimmet ilişkilerinin yanlışlıkla silinmesini önler.
CREATE TABLE dbo.PERSONEL (
    PersonelID INT           IDENTITY(1,1) NOT NULL,
    SicilNo    NVARCHAR(20)  NOT NULL,
    Ad         NVARCHAR(50)  NOT NULL,
    Soyad      NVARCHAR(50)  NOT NULL,
    Unvan      NVARCHAR(100) NULL,
    AktifMi    BIT           NOT NULL CONSTRAINT DF_PERSONEL_AktifMi DEFAULT (1),
    BirimID    INT           NOT NULL,
    CONSTRAINT PK_PERSONEL PRIMARY KEY CLUSTERED (PersonelID),
    CONSTRAINT UQ_PERSONEL_SicilNo UNIQUE (SicilNo),
    CONSTRAINT FK_PERSONEL_BIRIM FOREIGN KEY (BirimID) REFERENCES dbo.BIRIM(BirimID) ON DELETE NO ACTION
);
GO

-- 6. KULLANICI Tablosu
CREATE TABLE dbo.KULLANICI (
    KullaniciID     INT           IDENTITY(1,1) NOT NULL,
    KullaniciAdi    NVARCHAR(50)  NOT NULL,
    Sifre           NVARCHAR(255) NOT NULL,
    Rol             NVARCHAR(30)  NOT NULL CONSTRAINT DF_KULLANICI_Rol DEFAULT (N'Izleyici'),
    OkumaYetki      BIT           NOT NULL CONSTRAINT DF_KULLANICI_OkumaYetki DEFAULT (1),
    EklemeYetki     BIT           NOT NULL CONSTRAINT DF_KULLANICI_EklemeYetki DEFAULT (0),
    GuncellemeYetki BIT           NOT NULL CONSTRAINT DF_KULLANICI_GuncellemeYetki DEFAULT (0),
    SilmeYetki      BIT           NOT NULL CONSTRAINT DF_KULLANICI_SilmeYetki DEFAULT (0),
    CONSTRAINT PK_KULLANICI PRIMARY KEY CLUSTERED (KullaniciID),
    CONSTRAINT UQ_KULLANICI_KullaniciAdi UNIQUE (KullaniciAdi)
);
GO

-- 7. DEMIRBAS Tablosu
-- ON DELETE NO ACTION: Kategori veya tedarikçi silindiğinde demirbaş envanter ve işlem geçmişinin yanlışlıkla silinmesini önler.
CREATE TABLE dbo.DEMIRBAS (
    DemirbasID  INT           IDENTITY(1,1) NOT NULL,
    BarkodNo    NVARCHAR(50)  NOT NULL,
    DemirbasAdi NVARCHAR(150) NOT NULL,
    MarkaModel  NVARCHAR(150) NULL,
    SeriNo      NVARCHAR(100) NOT NULL,
    AlimTarihi  DATE          NOT NULL,
    AlimFiyati  DECIMAL(12,2) NOT NULL,
    Durum       NVARCHAR(20)  NOT NULL CONSTRAINT DF_DEMIRBAS_Durum DEFAULT (N'Depoda'),
    KategoriID  INT           NOT NULL,
    TedarikciID INT           NOT NULL,
    CONSTRAINT PK_DEMIRBAS PRIMARY KEY CLUSTERED (DemirbasID),
    CONSTRAINT UQ_DEMIRBAS_BarkodNo UNIQUE (BarkodNo),
    CONSTRAINT UQ_DEMIRBAS_SeriNo UNIQUE (SeriNo),
    CONSTRAINT CK_DEMIRBAS_AlimFiyati CHECK (AlimFiyati > 0),
    CONSTRAINT CK_DEMIRBAS_Durum CHECK (Durum IN (N'Depoda', N'Zimmetli', N'Arizali', N'Hurda')),
    CONSTRAINT FK_DEMIRBAS_KATEGORI FOREIGN KEY (KategoriID) REFERENCES dbo.KATEGORI(KategoriID) ON DELETE NO ACTION,
    CONSTRAINT FK_DEMIRBAS_TEDARIKCI FOREIGN KEY (TedarikciID) REFERENCES dbo.TEDARIKCI(TedarikciID) ON DELETE NO ACTION
);
GO

-- 8. BAKIM_ARIZA Tablosu
-- ON DELETE NO ACTION: Demirbaş silinmeye çalışıldığında bakım/arıza geçmişinin yanlışlıkla silinmesini önler.
CREATE TABLE dbo.BAKIM_ARIZA (
    BakimID      INT           IDENTITY(1,1) NOT NULL,
    ArizaTarihi  DATE          NOT NULL CONSTRAINT DF_BAKIM_ARIZA_ArizaTarihi DEFAULT (CAST(GETDATE() AS DATE)),
    BitisTarihi  DATE          NULL,
    Maliyet      DECIMAL(12,2) NOT NULL CONSTRAINT DF_BAKIM_ARIZA_Maliyet DEFAULT (0),
    YapilanIslem NVARCHAR(500) NULL,
    DemirbasID   INT           NOT NULL,
    CONSTRAINT PK_BAKIM_ARIZA PRIMARY KEY CLUSTERED (BakimID),
    CONSTRAINT CK_BAKIM_ARIZA_Maliyet CHECK (Maliyet >= 0),
    CONSTRAINT CK_BAKIM_ARIZA_BitisTarihi CHECK (BitisTarihi IS NULL OR BitisTarihi >= ArizaTarihi),
    CONSTRAINT FK_BAKIM_ARIZA_DEMIRBAS FOREIGN KEY (DemirbasID) REFERENCES dbo.DEMIRBAS(DemirbasID) ON DELETE NO ACTION
);
GO

-- 9. ZIMMET Tablosu
-- ON DELETE NO ACTION: Demirbaş, personel veya işlem yapan kullanıcı kayıtları silinse bile zimmet geçmişinin yanlışlıkla silinmesini önler.
CREATE TABLE dbo.ZIMMET (
    ZimmetID              INT           IDENTITY(1,1) NOT NULL,
    ZimmetTarihi          DATE          NOT NULL CONSTRAINT DF_ZIMMET_ZimmetTarihi DEFAULT (CAST(GETDATE() AS DATE)),
    IadeTarihi            DATE          NULL,
    Aciklama              NVARCHAR(300) NULL,
    DemirbasID            INT           NOT NULL,
    PersonelID            INT           NOT NULL,
    IslemYapanKullaniciID INT           NOT NULL,
    CONSTRAINT PK_ZIMMET PRIMARY KEY CLUSTERED (ZimmetID),
    CONSTRAINT CK_ZIMMET_IadeTarihi CHECK (IadeTarihi IS NULL OR IadeTarihi >= ZimmetTarihi),
    CONSTRAINT FK_ZIMMET_DEMIRBAS FOREIGN KEY (DemirbasID) REFERENCES dbo.DEMIRBAS(DemirbasID) ON DELETE NO ACTION,
    CONSTRAINT FK_ZIMMET_PERSONEL FOREIGN KEY (PersonelID) REFERENCES dbo.PERSONEL(PersonelID) ON DELETE NO ACTION,
    CONSTRAINT FK_ZIMMET_KULLANICI FOREIGN KEY (IslemYapanKullaniciID) REFERENCES dbo.KULLANICI(KullaniciID) ON DELETE NO ACTION
);
GO

-- 10. SILINMIS_DEMIRBAS_KAYIT Tablosu
-- Denetim/arşiv tablosudur; silinen demirbaş kaydının bağımsız olarak saklanabilmesi için FK tanımlanmamıştır.
CREATE TABLE dbo.SILINMIS_DEMIRBAS_KAYIT (
    ArsivID        INT           IDENTITY(1,1) NOT NULL,
    DemirbasID     INT           NOT NULL,
    BarkodNo       NVARCHAR(50)  NOT NULL,
    DemirbasAdi    NVARCHAR(150) NOT NULL,
    SilinmeTarihi  DATETIME      NOT NULL CONSTRAINT DF_SILINMIS_DEMIRBAS_KAYIT_SilinmeTarihi DEFAULT (GETDATE()),
    SilenKullanici NVARCHAR(128) NOT NULL,
    CONSTRAINT PK_SILINMIS_DEMIRBAS_KAYIT PRIMARY KEY CLUSTERED (ArsivID)
);
GO

/*
--------------------------------------------------------------------------------
Performans İndeksleri (NONCLUSTERED INDEX)
--------------------------------------------------------------------------------
*/
CREATE NONCLUSTERED INDEX IX_Demirbas_DemirbasAdi ON dbo.DEMIRBAS (DemirbasAdi);
GO
CREATE NONCLUSTERED INDEX IX_Personel_AdSoyad ON dbo.PERSONEL (Ad, Soyad);
GO
CREATE NONCLUSTERED INDEX IX_Zimmet_DemirbasID ON dbo.ZIMMET (DemirbasID);
GO
CREATE NONCLUSTERED INDEX IX_Zimmet_PersonelID ON dbo.ZIMMET (PersonelID);
GO
CREATE NONCLUSTERED INDEX IX_Demirbas_KategoriID ON dbo.DEMIRBAS (KategoriID);
GO
CREATE NONCLUSTERED INDEX IX_Demirbas_Durum ON dbo.DEMIRBAS (Durum);
GO
CREATE NONCLUSTERED INDEX IX_BakimAriza_DemirbasID ON dbo.BAKIM_ARIZA (DemirbasID);
GO
CREATE NONCLUSTERED INDEX IX_Personel_BirimID ON dbo.PERSONEL (BirimID);
GO
