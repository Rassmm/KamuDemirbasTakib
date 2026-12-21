/*
================================================================================
Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi
04 - Örnek Başlangıç Verileri (Seed Data)

Açıklama:
Bu betik, KamuDemirbasDB veritabanına gerçekçi Türkçe kamu kurumu örnek
verilerini ekler. Yabancı anahtar (FK) bağlantıları sabit sayısal ID tahmini
yapılmadan benzersiz alanlar üzerinden değişkenlere çekilerek kurulur.

Beklenen Nihai Durum (Tetikleyiciler Çalıştıktan Sonra):
- KATEGORI                 : 5 kayıt
- TEDARIKCI                : 4 kayıt
- BIRIM                    : 5 kayıt
- ODA_LOKASYON             : 10 kayıt
- PERSONEL                 : 10 kayıt (9 aktif, 1 pasif)
- KULLANICI                : 3 kayıt (Admin, memur1, izleyici1)
- DEMIRBAS                 : 15 kayıt (8 Zimmetli, 4 Depoda, 2 Arizali, 1 Hurda)
- ZIMMET                   : 11 kayıt (8 aktif, 3 iade edilmiş)
- BAKIM_ARIZA              : 5 kayıt (3 tamamlanmış, 2 devam eden açık arıza)
- SILINMIS_DEMIRBAS_KAYIT  : 2 kayıt (TR_Demirbas_SilmeArsivle üzerinden arşivlenen)
================================================================================
*/

USE KamuDemirbasDB;
GO

SET NOCOUNT ON;

/*
--------------------------------------------------------------------------------
1. KATEGORI Verileri (5 Kayıt)
--------------------------------------------------------------------------------
*/
INSERT INTO dbo.KATEGORI (KategoriAdi, AmortismanYili)
VALUES
    (N'Bilgisayar ve Donanım', 4),
    (N'Yazıcı ve Çevre Birimleri', 5),
    (N'Ofis Mobilyası', 10),
    (N'Ağ ve İletişim Cihazları', 5),
    (N'Görüntüleme ve Sunum Cihazları', 5);

DECLARE @KatBilgisayar INT,
        @KatYazici     INT,
        @KatMobilya    INT,
        @KatAg         INT,
        @KatGoruntu    INT;

SELECT @KatBilgisayar = KategoriID FROM dbo.KATEGORI WHERE KategoriAdi = N'Bilgisayar ve Donanım';
SELECT @KatYazici     = KategoriID FROM dbo.KATEGORI WHERE KategoriAdi = N'Yazıcı ve Çevre Birimleri';
SELECT @KatMobilya    = KategoriID FROM dbo.KATEGORI WHERE KategoriAdi = N'Ofis Mobilyası';
SELECT @KatAg         = KategoriID FROM dbo.KATEGORI WHERE KategoriAdi = N'Ağ ve İletişim Cihazları';
SELECT @KatGoruntu    = KategoriID FROM dbo.KATEGORI WHERE KategoriAdi = N'Görüntüleme ve Sunum Cihazları';

/*
--------------------------------------------------------------------------------
2. TEDARIKCI Verileri (4 Kayıt)
--------------------------------------------------------------------------------
*/
INSERT INTO dbo.TEDARIKCI (VergiNo, FirmaAdi, Telefon)
VALUES
    (N'1234567890', N'Anadolu Bilişim Teknolojileri A.Ş.', N'0312 410 10 20'),
    (N'2345678901', N'Başkent Ofis Sistemleri Ltd. Şti.', N'0312 425 30 40'),
    (N'3456789012', N'Türksat Ağ ve İletişim Çözümleri A.Ş.', N'0312 440 50 60'),
    (N'4567890123', N'Ulus Büro Mobilya ve Donanım San. Tic. A.Ş.', N'0312 455 70 80');

DECLARE @TedAnadolu INT,
        @TedBaskent INT,
        @TedTurksat INT,
        @TedUlus    INT;

SELECT @TedAnadolu = TedarikciID FROM dbo.TEDARIKCI WHERE VergiNo = N'1234567890';
SELECT @TedBaskent = TedarikciID FROM dbo.TEDARIKCI WHERE VergiNo = N'2345678901';
SELECT @TedTurksat = TedarikciID FROM dbo.TEDARIKCI WHERE VergiNo = N'3456789012';
SELECT @TedUlus    = TedarikciID FROM dbo.TEDARIKCI WHERE VergiNo = N'4567890123';

/*
--------------------------------------------------------------------------------
3. BIRIM Verileri (5 Kayıt)
--------------------------------------------------------------------------------
*/
INSERT INTO dbo.BIRIM (BirimAdi, DahiliTel)
VALUES
    (N'Bilgi İşlem Daire Başkanlığı', N'1100'),
    (N'İnsan Kaynakları Müdürlüğü', N'1200'),
    (N'Mali İşler ve Muhasebe Müdürlüğü', N'1300'),
    (N'İdari ve Destek Hizmetleri Müdürlüğü', N'1400'),
    (N'Hukuk Müşavirliği', N'1500');

DECLARE @BirimBilgiIslem INT,
        @BirimIK         INT,
        @BirimMali       INT,
        @BirimIdari      INT,
        @BirimHukuk      INT;

SELECT @BirimBilgiIslem = BirimID FROM dbo.BIRIM WHERE BirimAdi = N'Bilgi İşlem Daire Başkanlığı';
SELECT @BirimIK         = BirimID FROM dbo.BIRIM WHERE BirimAdi = N'İnsan Kaynakları Müdürlüğü';
SELECT @BirimMali       = BirimID FROM dbo.BIRIM WHERE BirimAdi = N'Mali İşler ve Muhasebe Müdürlüğü';
SELECT @BirimIdari      = BirimID FROM dbo.BIRIM WHERE BirimAdi = N'İdari ve Destek Hizmetleri Müdürlüğü';
SELECT @BirimHukuk      = BirimID FROM dbo.BIRIM WHERE BirimAdi = N'Hukuk Müşavirliği';

/*
--------------------------------------------------------------------------------
4. ODA_LOKASYON Verileri (10 Kayıt - 5 birime 2'şer oda)
--------------------------------------------------------------------------------
*/
INSERT INTO dbo.ODA_LOKASYON (OdaNo, KatNo, BirimID)
VALUES
    (N'A-101', N'1. Kat', @BirimBilgiIslem),
    (N'A-102', N'1. Kat', @BirimBilgiIslem),
    (N'B-201', N'2. Kat', @BirimIK),
    (N'B-202', N'2. Kat', @BirimIK),
    (N'C-301', N'3. Kat', @BirimMali),
    (N'C-302', N'3. Kat', @BirimMali),
    (N'D-104', N'1. Kat', @BirimIdari),
    (N'D-105', N'1. Kat', @BirimIdari),
    (N'E-401', N'4. Kat', @BirimHukuk),
    (N'E-402', N'4. Kat', @BirimHukuk);

/*
--------------------------------------------------------------------------------
5. PERSONEL Verileri (10 Kayıt - 9 Aktif, 1 Pasif)
--------------------------------------------------------------------------------
*/
INSERT INTO dbo.PERSONEL (SicilNo, Ad, Soyad, Unvan, AktifMi, BirimID)
VALUES
    (N'KM-2020-001', N'Ahmet',   N'Yılmaz', N'Sistem Yöneticisi',          1, @BirimBilgiIslem),
    (N'KM-2021-002', N'Zeynep',  N'Kaya',   N'Ağ ve Güvenlik Uzmanı',      1, @BirimBilgiIslem),
    (N'KM-2021-003', N'Mehmet',  N'Demir',  N'İnsan Kaynakları Uzmanı',    1, @BirimIK),
    (N'KM-2022-004', N'Elif',    N'Şahin',  N'İdari İşler Şefi',           1, @BirimIK),
    (N'KM-2020-005', N'Mustafa', N'Çelik',  N'Mali Hizmetler Uzmanı',      1, @BirimMali),
    (N'KM-2023-006', N'Fatma',   N'Aydın',  N'Muhasebe Yetkilisi',         1, @BirimMali),
    (N'KM-2022-007', N'Emre',    N'Öztürk', N'Taşınır Kayıt Yetkilisi',    1, @BirimIdari),
    (N'KM-2024-008', N'Ayşe',    N'Arslan', N'Büro Personeli',             1, @BirimIdari),
    (N'KM-2023-009', N'Burak',   N'Yıldız', N'Hukuk Müşaviri',             1, @BirimHukuk),
    (N'KM-2025-010', N'Selin',   N'Koç',    N'Kurum Avukatı',              0, @BirimHukuk);

DECLARE @PerAhmet   INT,
        @PerZeynep  INT,
        @PerMehmet  INT,
        @PerElif    INT,
        @PerMustafa INT,
        @PerFatma   INT,
        @PerEmre    INT,
        @PerAyse    INT,
        @PerBurak   INT;

SELECT @PerAhmet   = PersonelID FROM dbo.PERSONEL WHERE SicilNo = N'KM-2020-001';
SELECT @PerZeynep  = PersonelID FROM dbo.PERSONEL WHERE SicilNo = N'KM-2021-002';
SELECT @PerMehmet  = PersonelID FROM dbo.PERSONEL WHERE SicilNo = N'KM-2021-003';
SELECT @PerElif    = PersonelID FROM dbo.PERSONEL WHERE SicilNo = N'KM-2022-004';
SELECT @PerMustafa = PersonelID FROM dbo.PERSONEL WHERE SicilNo = N'KM-2020-005';
SELECT @PerFatma   = PersonelID FROM dbo.PERSONEL WHERE SicilNo = N'KM-2023-006';
SELECT @PerEmre    = PersonelID FROM dbo.PERSONEL WHERE SicilNo = N'KM-2022-007';
SELECT @PerAyse    = PersonelID FROM dbo.PERSONEL WHERE SicilNo = N'KM-2024-008';
SELECT @PerBurak   = PersonelID FROM dbo.PERSONEL WHERE SicilNo = N'KM-2023-009';

/*
--------------------------------------------------------------------------------
6. KULLANICI Verileri (3 Kayıt - Admin, memur1, izleyici1)
--------------------------------------------------------------------------------
*/
INSERT INTO dbo.KULLANICI (KullaniciAdi, Sifre, Rol, OkumaYetki, EklemeYetki, GuncellemeYetki, SilmeYetki)
VALUES
    (N'Admin',     N'1234', N'Admin',    1, 1, 1, 1),
    (N'memur1',    N'1234', N'Personel', 1, 1, 0, 0),
    (N'izleyici1', N'1234', N'Izleyici', 1, 0, 0, 0);

DECLARE @KulAdmin INT,
        @KulMemur INT;

SELECT @KulAdmin = KullaniciID FROM dbo.KULLANICI WHERE KullaniciAdi = N'Admin';
SELECT @KulMemur = KullaniciID FROM dbo.KULLANICI WHERE KullaniciAdi = N'memur1';

/*
--------------------------------------------------------------------------------
7. DEMIRBAS Verileri (17 Kayıt - Son adımda 2 kayıt silinerek 15 kalacak)
--------------------------------------------------------------------------------
*/
INSERT INTO dbo.DEMIRBAS (BarkodNo, DemirbasAdi, MarkaModel, SeriNo, AlimTarihi, AlimFiyati, Durum, KategoriID, TedarikciID)
VALUES
    -- 1..8: Aktif zimmet verilecek (Trigger ile Zimmetli olacak)
    (N'DMB-2020-0001', N'Dizüstü Bilgisayar',                    N'Lenovo ThinkPad T14 Gen 1',    N'SN-LNV-2020-0001', '2020-03-15',  24500.00, N'Depoda', @KatBilgisayar, @TedAnadolu),
    (N'DMB-2025-0002', N'Kurumsal Raf Tipi Sunucu',              N'Dell PowerEdge R750',          N'SN-DLL-2025-0002', '2025-01-20', 145000.00, N'Depoda', @KatBilgisayar, @TedAnadolu),
    (N'DMB-2021-0003', N'Çok Fonksiyonlu Lazer Yazıcı',          N'HP LaserJet Enterprise M480',  N'SN-HP-2021-0003',  '2021-04-12',  18900.00, N'Depoda', @KatYazici,     @TedBaskent),
    (N'DMB-2024-0004', N'Yönetici Çalışma Masası Takımı',        N'Bürosit Vega L Masa',          N'SN-BRS-2024-0004', '2024-02-10',  22000.00, N'Depoda', @KatMobilya,    @TedUlus),
    (N'DMB-2023-0005', N'İş İstasyonu Masaüstü Bilgisayar',      N'HP Z2 Tower G9',               N'SN-HPZ-2023-0005', '2023-06-15',  36500.00, N'Depoda', @KatBilgisayar, @TedAnadolu),
    (N'DMB-2021-0006', N'Yüksek Hızlı Belge Tarayıcı',           N'Fujitsu fi-8170',              N'SN-FJT-2021-0006', '2021-09-01',  14200.00, N'Depoda', @KatYazici,     @TedBaskent),
    (N'DMB-2024-0007', N'Yönetilebilir Ağ Anahtarı (Switch)',    N'Cisco Catalyst 9200L-48P',     N'SN-CSC-2024-0007', '2024-08-22',  42000.00, N'Depoda', @KatAg,         @TedTurksat),
    (N'DMB-2022-0008', N'Projeksiyon ve Sunum Sistemi',          N'Epson EB-2250U',               N'SN-EPS-2022-0008', '2022-05-18',  28500.00, N'Depoda', @KatGoruntu,    @TedBaskent),

    -- 9..10: Yalnızca geçmiş iade edilmiş zimmet alacak (Depoda kalacak)
    (N'DMB-2020-0009', N'Taşınabilir Barkod Yazıcı',             N'Zebra ZQ521',                  N'SN-ZBR-2020-0009', '2020-11-10',   9800.00, N'Depoda', @KatYazici,     @TedBaskent),
    (N'DMB-2023-0010', N'Akıllı Toplantı Ekranı 65 İnç',         N'Samsung Flip Pro WM65B',       N'SN-SMS-2023-0010', '2023-03-25',  52000.00, N'Depoda', @KatGoruntu,    @TedAnadolu),

    -- 11..12: Hiç zimmet ve bakım görmeyecek (Depoda kalacak)
    (N'DMB-2026-0011', N'Kablosuz Erişim Noktası (Access Point)', N'Aruba AP-515',                N'SN-ARB-2026-0011', '2026-02-05',   8400.00, N'Depoda', @KatAg,         @TedTurksat),
    (N'DMB-2026-0012', N'Ergonomik Ortopedik Ofis Koltuğu',      N'Nurusa Fileli Yönetici Koltuk', N'SN-NRS-2026-0012', '2026-03-10',  11500.00, N'Depoda', @KatMobilya,    @TedUlus),

    -- 13..14: Açık bakım/arıza kaydı açılacak (Trigger ile Arizali olacak)
    (N'DMB-2019-0013', N'Renkli A3 Fotokopi Makinesi',           N'Canon imageRUNNER C3326i',     N'SN-CNN-2019-0013', '2019-07-04',  68000.00, N'Depoda', @KatYazici,     @TedBaskent),
    (N'DMB-2022-0014', N'Kurumsal Güvenlik Duvarı (Firewall)',   N'Fortinet FortiGate 100F',      N'SN-FRT-2022-0014', '2022-10-12',  74000.00, N'Depoda', @KatAg,         @TedTurksat),

    -- 15: Hurda kayıt
    (N'DMB-2019-0015', N'Eski Nesil Masaüstü Bilgisayar',        N'Casper Nirvana D300',          N'SN-CSP-2019-0015', '2019-02-14',  12000.00, N'Hurda',  @KatBilgisayar, @TedAnadolu),

    -- 16..17: Zimmetsiz/bakımsız eklenip en sonda DELETE ile arşivlenecek kayıtlar
    (N'DMB-2025-0016', N'Yedek Konferans Monitörü 55 İnç',       N'LG 55UH5J-H',                  N'SN-LG-2025-0016',  '2025-04-01',  16500.00, N'Depoda', @KatGoruntu,    @TedAnadolu),
    (N'DMB-2025-0017', N'Çelik Arşiv Dosya Dolabı',              N'Çeliksan Çift Kapılı Dolap',   N'SN-CLK-2025-0017', '2025-04-01',   9200.00, N'Depoda', @KatMobilya,    @TedUlus);

DECLARE @Dmb01 INT, @Dmb02 INT, @Dmb03 INT, @Dmb04 INT,
        @Dmb05 INT, @Dmb06 INT, @Dmb07 INT, @Dmb08 INT,
        @Dmb09 INT, @Dmb10 INT, @Dmb13 INT, @Dmb14 INT;

SELECT @Dmb01 = DemirbasID FROM dbo.DEMIRBAS WHERE BarkodNo = N'DMB-2020-0001';
SELECT @Dmb02 = DemirbasID FROM dbo.DEMIRBAS WHERE BarkodNo = N'DMB-2025-0002';
SELECT @Dmb03 = DemirbasID FROM dbo.DEMIRBAS WHERE BarkodNo = N'DMB-2021-0003';
SELECT @Dmb04 = DemirbasID FROM dbo.DEMIRBAS WHERE BarkodNo = N'DMB-2024-0004';
SELECT @Dmb05 = DemirbasID FROM dbo.DEMIRBAS WHERE BarkodNo = N'DMB-2023-0005';
SELECT @Dmb06 = DemirbasID FROM dbo.DEMIRBAS WHERE BarkodNo = N'DMB-2021-0006';
SELECT @Dmb07 = DemirbasID FROM dbo.DEMIRBAS WHERE BarkodNo = N'DMB-2024-0007';
SELECT @Dmb08 = DemirbasID FROM dbo.DEMIRBAS WHERE BarkodNo = N'DMB-2022-0008';
SELECT @Dmb09 = DemirbasID FROM dbo.DEMIRBAS WHERE BarkodNo = N'DMB-2020-0009';
SELECT @Dmb10 = DemirbasID FROM dbo.DEMIRBAS WHERE BarkodNo = N'DMB-2023-0010';
SELECT @Dmb13 = DemirbasID FROM dbo.DEMIRBAS WHERE BarkodNo = N'DMB-2019-0013';
SELECT @Dmb14 = DemirbasID FROM dbo.DEMIRBAS WHERE BarkodNo = N'DMB-2022-0014';

/*
--------------------------------------------------------------------------------
8. ZIMMET Verileri (3 Geçmiş İade Edilmiş + 8 Aktif Zimmet)
--------------------------------------------------------------------------------
*/
-- 8a. Geçmiş iade edilmiş zimmetler (9 ve 10 numaralı demirbaşlar)
INSERT INTO dbo.ZIMMET (ZimmetTarihi, IadeTarihi, Aciklama, DemirbasID, PersonelID, IslemYapanKullaniciID)
VALUES
    ('2021-02-01', '2022-06-15', N'Envanter sayımı için geçici barkod yazıcı zimmeti (iade alındı).', @Dmb09, @PerEmre,  @KulAdmin),
    ('2023-01-10', '2024-11-20', N'Depo taşınma sürecinde kullanım amaçlı zimmet (iade alındı).',     @Dmb09, @PerAyse,  @KulMemur),
    ('2023-05-05', '2025-08-30', N'Toplantı salonu yenilemesi nedeniyle geçici zimmet (iade alındı).', @Dmb10, @PerBurak, @KulAdmin);

-- 8b. Aktif zimmetler (1..8 numaralı demirbaşlar - 5 birimin tamamına dağılmış)
INSERT INTO dbo.ZIMMET (ZimmetTarihi, IadeTarihi, Aciklama, DemirbasID, PersonelID, IslemYapanKullaniciID)
VALUES
    ('2020-03-20', NULL, N'Bilgi İşlem sistem yönetimi görevi kapsamında zimmetlendi.',       @Dmb01, @PerAhmet,   @KulAdmin),
    ('2025-02-01', NULL, N'Sunucu odası ana sanallaştırma altyapısı sorumluluğu zimmeti.',     @Dmb02, @PerZeynep,  @KulAdmin),
    ('2021-04-20', NULL, N'İnsan Kaynakları özlük evrak baskı birimi zimmeti.',                @Dmb03, @PerMehmet,  @KulMemur),
    ('2024-02-15', NULL, N'İnsan Kaynakları Şef odası demirbaş zimmeti.',                      @Dmb04, @PerElif,    @KulMemur),
    ('2023-06-20', NULL, N'Bütçe ve muhasebe analiz işlemleri için zimmetlendi.',              @Dmb05, @PerMustafa, @KulAdmin),
    ('2021-09-10', NULL, N'Muhasebe evrak dijitalleştirme birimi zimmeti.',                    @Dmb06, @PerFatma,   @KulMemur),
    ('2024-09-01', NULL, N'İdari Hizmetler kat omurga ağ yönetimi zimmeti.',                   @Dmb07, @PerEmre,    @KulAdmin),
    ('2022-06-01', NULL, N'Hukuk Müşavirliği toplantı ve sunum odası zimmeti.',                @Dmb08, @PerBurak,   @KulMemur);

/*
--------------------------------------------------------------------------------
9. BAKIM_ARIZA Verileri (3 Tamamlanmış + 2 Açık Arıza)
--------------------------------------------------------------------------------
*/
-- 9a. Tamamlanmış bakım/arıza kayıtları (1, 9 ve 13 numaralı demirbaşlar)
INSERT INTO dbo.BAKIM_ARIZA (ArizaTarihi, BitisTarihi, Maliyet, YapilanIslem, DemirbasID)
VALUES
    ('2024-03-10', '2024-03-18', 1850.00, N'Dizüstü bilgisayar batarya değişimi ve termal macun bakımı yapıldı.', @Dmb01),
    ('2025-02-05', '2025-02-12',  950.00, N'Barkod yazıcı termal kafa temizliği ve sensör kalibrasyonu yapıldı.',   @Dmb09),
    ('2023-11-01', '2023-11-14', 3200.00, N'A3 fotokopi makinesi drum ünitesi ve kağıt besleme merdanesi değişti.', @Dmb13);

-- 9b. Devam eden açık bakım/arıza kayıtları (13 ve 14 numaralı demirbaşlar -> Trigger Arizali yapar)
-- Sunum/test tarihinden bağımsız olarak CK_BAKIM_ARIZA_BitisTarihi kısıtını korumak için dinamik geçmiş tarih kullanılır.
INSERT INTO dbo.BAKIM_ARIZA (ArizaTarihi, BitisTarihi, Maliyet, YapilanIslem, DemirbasID)
VALUES
    (DATEADD(DAY, -14, CAST(GETDATE() AS DATE)), NULL, 1450.00, N'Fuser ünitesi ısıtma hatası nedeniyle yetkili servis incelemesinde.', @Dmb13),
    (DATEADD(DAY, -5,  CAST(GETDATE() AS DATE)), NULL, 2100.00, N'Güç kaynağı (PSU) yedek modül arızası giderilmek üzere serviste.',  @Dmb14);

/*
--------------------------------------------------------------------------------
10. SILINMIS_DEMIRBAS_KAYIT İçin Trigger Tetikleme (16 ve 17 Numaralı Kayıtlar)
--------------------------------------------------------------------------------
*/
EXEC sys.sp_set_session_context @key = N'KullaniciAdi', @value = N'Admin';

DELETE FROM dbo.DEMIRBAS
WHERE BarkodNo IN (N'DMB-2025-0016', N'DMB-2025-0017');

EXEC sys.sp_set_session_context @key = N'KullaniciAdi', @value = NULL;
GO
