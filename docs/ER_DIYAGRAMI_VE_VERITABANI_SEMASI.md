# Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi — ER Diyagramı ve İlişkisel Veritabanı Şeması (Ödev Madde 1, 2 ve 10)

Bu doküman; ödev şartnamesinin **1., 2. ve 10. maddeleri** kapsamında konu senaryosu analizini, **Varlık-İlişki (ER) Diyagramını** ve ER diyagramının **SQL Server (`KamuDemirbasDB`) İlişkisel Veritabanı Şemasına** (`PK`, `FK`, kardinalite, indeks ve kısıtlarla) aktarımını sunar.

---

## 1. Senaryo Analizi ve İş Kuralları (Ödev Madde 1)

**Senaryo:** Bir kamu kurumunda satın alınan taşınır demirbaşların (bilgisayar, yazıcı, ağ cihazları, ofis mobilyası vb.) envanter kaydının tutulması, kurum birimlerine bağlı personellere zimmetlenmesi ve iade alınması, arıza/bakım süreçleri ile maliyetlerinin izlenmesi, kategori bazlı amortisman sürelerinin hesaplanması, rol ve işlem yetkilerine (`Admin`, `Personel`, `Izleyici` + `Okuma/Ekleme/Güncelleme/Silme`) göre güvenli erişim sağlanması ve silinen demirbaşların denetim amacıyla ayrı bir arşiv tablosunda saklanmasıdır.

### Temel Varlıklar ve İlişki Kardinaliteleri
1. **`BIRIM` (1) — (N) `ODA_LOKASYON`:** Her birimin birden fazla fiziksel odası/lokasyonu olabilir; her oda bir birime bağlıdır.
2. **`BIRIM` (1) — (N) `PERSONEL`:** Her birimde birden fazla personel görev yapabilir; her personel bir birime bağlıdır.
3. **`KATEGORI` (1) — (N) `DEMIRBAS`:** Her kategoride (amortisman yılı tanımlı) birden fazla demirbaş bulunabilir; her demirbaş bir kategoriye aittir.
4. **`TEDARIKCI` (1) — (N) `DEMIRBAS`:** Bir tedarikçi firmadan birden fazla demirbaş temin edilebilir; her demirbaşın temin edildiği bir tedarikçi vardır.
5. **`DEMIRBAS` (1) — (N) `BAKIM_ARIZA`:** Bir demirbaş zaman içinde birden fazla kez bakım/arızaya girebilir; her bakım kaydı bir demirbaşa aittir.
6. **`DEMIRBAS` (1) — (N) `ZIMMET`:** Bir demirbaş farklı zamanlarda farklı personellere zimmetlenip iade alınabilir *(ancak aynı anda yalnızca 1 aktif zimmeti olabilir — `TR_Zimmet_CiftZimmetEngelle`)*.
7. **`PERSONEL` (1) — (N) `ZIMMET`:** Bir personele birden fazla demirbaş zimmetlenebilir.
8. **`KULLANICI` (1) — (N) `ZIMMET`:** Zimmet ve iade işlemlerini gerçekleştiren uygulama kullanıcısı her zimmet hareketinde kayıt altına alınır.
9. **`SILINMIS_DEMIRBAS_KAYIT` (Bağımsız Denetim Arşivi):** `DEMIRBAS` tablosundan silinen kayıtlar `TR_Demirbas_SilmeArsivle` (`FOR DELETE`) tetikleyicisi tarafından silen kullanıcı ve zaman damgasıyla buraya yazılır. Ana kayıt silindiğinde arşiv kaydının etkilenmemesi için kasıtlı olarak FK bağı içermez.

---

## 2. Varlık-İlişki (ER) Diyagramı (Mermaid `erDiagram`)

```mermaid
erDiagram
    BIRIM ||--o{ ODA_LOKASYON : "barindirir (1:N)"
    BIRIM ||--o{ PERSONEL : "istihdam_eder (1:N)"
    KATEGORI ||--o{ DEMIRBAS : "siniflandirir (1:N)"
    TEDARIKCI ||--o{ DEMIRBAS : "tedarik_eder (1:N)"
    DEMIRBAS ||--o{ BAKIM_ARIZA : "bakim_gecirir (1:N)"
    DEMIRBAS ||--o{ ZIMMET : "zimmetlenir (1:N)"
    PERSONEL ||--o{ ZIMMET : "teslim_alir (1:N)"
    KULLANICI ||--o{ ZIMMET : "islem_yapar (1:N)"

    KATEGORI {
        INT KategoriID PK "IDENTITY(1,1)"
        NVARCHAR_100 KategoriAdi UK "NOT NULL"
        INT AmortismanYili "NOT NULL, CHECK > 0"
    }

    TEDARIKCI {
        INT TedarikciID PK "IDENTITY(1,1)"
        NVARCHAR_20 VergiNo UK "NOT NULL"
        NVARCHAR_150 FirmaAdi "NOT NULL"
        NVARCHAR_20 Telefon "NULL"
    }

    BIRIM {
        INT BirimID PK "IDENTITY(1,1)"
        NVARCHAR_100 BirimAdi UK "NOT NULL"
        NVARCHAR_20 DahiliTel "NULL"
    }

    ODA_LOKASYON {
        INT OdaID PK "IDENTITY(1,1)"
        NVARCHAR_20 OdaNo "NOT NULL"
        NVARCHAR_20 KatNo "NOT NULL"
        INT BirimID FK "NOT NULL -> BIRIM(BirimID)"
    }

    PERSONEL {
        INT PersonelID PK "IDENTITY(1,1)"
        NVARCHAR_20 SicilNo UK "NOT NULL"
        NVARCHAR_50 Ad "NOT NULL"
        NVARCHAR_50 Soyad "NOT NULL"
        NVARCHAR_100 Unvan "NULL"
        BIT AktifMi "NOT NULL, DEFAULT 1"
        INT BirimID FK "NOT NULL -> BIRIM(BirimID)"
    }

    KULLANICI {
        INT KullaniciID PK "IDENTITY(1,1)"
        NVARCHAR_50 KullaniciAdi UK "NOT NULL"
        NVARCHAR_255 Sifre "NOT NULL"
        NVARCHAR_30 Rol "NOT NULL, DEFAULT Izleyici"
        BIT OkumaYetki "NOT NULL, DEFAULT 1"
        BIT EklemeYetki "NOT NULL, DEFAULT 0"
        BIT GuncellemeYetki "NOT NULL, DEFAULT 0"
        BIT SilmeYetki "NOT NULL, DEFAULT 0"
    }

    DEMIRBAS {
        INT DemirbasID PK "IDENTITY(1,1)"
        NVARCHAR_50 BarkodNo UK "NOT NULL"
        NVARCHAR_150 DemirbasAdi "NOT NULL"
        NVARCHAR_150 MarkaModel "NULL"
        NVARCHAR_100 SeriNo UK "NOT NULL"
        DATE AlimTarihi "NOT NULL"
        DECIMAL_12_2 AlimFiyati "NOT NULL, CHECK > 0"
        NVARCHAR_20 Durum "DEFAULT Depoda, CHECK IN (...)"
        INT KategoriID FK "NOT NULL -> KATEGORI(KategoriID)"
        INT TedarikciID FK "NOT NULL -> TEDARIKCI(TedarikciID)"
    }

    BAKIM_ARIZA {
        INT BakimID PK "IDENTITY(1,1)"
        DATE ArizaTarihi "NOT NULL, DEFAULT GETDATE()"
        DATE BitisTarihi "NULL, CHECK >= ArizaTarihi"
        DECIMAL_12_2 Maliyet "NOT NULL, DEFAULT 0, CHECK >= 0"
        NVARCHAR_500 YapilanIslem "NULL"
        INT DemirbasID FK "NOT NULL -> DEMIRBAS(DemirbasID)"
    }

    ZIMMET {
        INT ZimmetID PK "IDENTITY(1,1)"
        DATE ZimmetTarihi "NOT NULL, DEFAULT GETDATE()"
        DATE IadeTarihi "NULL, CHECK >= ZimmetTarihi"
        NVARCHAR_300 Aciklama "NULL"
        INT DemirbasID FK "NOT NULL -> DEMIRBAS(DemirbasID)"
        INT PersonelID FK "NOT NULL -> PERSONEL(PersonelID)"
        INT IslemYapanKullaniciID FK "NOT NULL -> KULLANICI(KullaniciID)"
    }

    SILINMIS_DEMIRBAS_KAYIT {
        INT ArsivID PK "IDENTITY(1,1)"
        INT DemirbasID "NOT NULL (Arsivlenen ID)"
        NVARCHAR_50 BarkodNo "NOT NULL"
        NVARCHAR_150 DemirbasAdi "NOT NULL"
        DATETIME SilinmeTarihi "NOT NULL, DEFAULT GETDATE()"
        NVARCHAR_128 SilenKullanici "NOT NULL"
    }
```

---

## 3. İlişkisel Veritabanı Şeması Aktarımı (Ödev Madde 2 & 4a)

Toplam **10 tablo, 58 sütun, 10 Primary Key (`IDENTITY`), 8 Foreign Key (`ON DELETE NO ACTION`), 7 Unique kısıt, 6 Check kısıtı, 11 Default kısıt ve 8 Nonclustered Index** bulunmaktadır:

| Tablo Adı | Birincil Anahtar (`PK`) | Yabancı Anahtarlar (`FK` -> Referans) | Tekil / Kontrol / Varsayılan Kısıtlar |
| :--- | :--- | :--- | :--- |
| `dbo.KATEGORI` | `PK_KATEGORI (KategoriID)` | — | `UQ_KATEGORI_KategoriAdi`, `CK_KATEGORI_AmortismanYili (> 0)` |
| `dbo.TEDARIKCI` | `PK_TEDARIKCI (TedarikciID)` | — | `UQ_TEDARIKCI_VergiNo` |
| `dbo.BIRIM` | `PK_BIRIM (BirimID)` | — | `UQ_BIRIM_BirimAdi` |
| `dbo.ODA_LOKASYON` | `PK_ODA_LOKASYON (OdaID)` | `FK_ODA_LOKASYON_BIRIM` → `BIRIM(BirimID)` | `ON DELETE NO ACTION` |
| `dbo.PERSONEL` | `PK_PERSONEL (PersonelID)` | `FK_PERSONEL_BIRIM` → `BIRIM(BirimID)` | `UQ_PERSONEL_SicilNo`, `DF_PERSONEL_AktifMi (1)` |
| `dbo.KULLANICI` | `PK_KULLANICI (KullaniciID)` | — | `UQ_KULLANICI_KullaniciAdi`, `DF_KULLANICI_Rol ('Izleyici')`, 4× `DF_KULLANICI_*Yetki` |
| `dbo.DEMIRBAS` | `PK_DEMIRBAS (DemirbasID)` | `FK_DEMIRBAS_KATEGORI` → `KATEGORI(KategoriID)`<br>`FK_DEMIRBAS_TEDARIKCI` → `TEDARIKCI(TedarikciID)` | `UQ_DEMIRBAS_BarkodNo`, `UQ_DEMIRBAS_SeriNo`, `CK_DEMIRBAS_AlimFiyati (> 0)`, `CK_DEMIRBAS_Durum`, `DF_DEMIRBAS_Durum ('Depoda')` |
| `dbo.BAKIM_ARIZA` | `PK_BAKIM_ARIZA (BakimID)` | `FK_BAKIM_ARIZA_DEMIRBAS` → `DEMIRBAS(DemirbasID)` | `CK_BAKIM_ARIZA_Maliyet (>= 0)`, `CK_BAKIM_ARIZA_BitisTarihi`, `DF_BAKIM_ARIZA_ArizaTarihi`, `DF_BAKIM_ARIZA_Maliyet (0)` |
| `dbo.ZIMMET` | `PK_ZIMMET (ZimmetID)` | `FK_ZIMMET_DEMIRBAS` → `DEMIRBAS(DemirbasID)`<br>`FK_ZIMMET_PERSONEL` → `PERSONEL(PersonelID)`<br>`FK_ZIMMET_KULLANICI` → `KULLANICI(KullaniciID)` | `CK_ZIMMET_IadeTarihi (IadeTarihi >= ZimmetTarihi)`, `DF_ZIMMET_ZimmetTarihi` |
| `dbo.SILINMIS_DEMIRBAS_KAYIT` | `PK_SILINMIS_DEMIRBAS_KAYIT (ArsivID)` | *(Bağımsız arşiv — FK yok)* | `DF_SILINMIS_DEMIRBAS_KAYIT_SilinmeTarihi (GETDATE())` |

---

## 4. Ödev Maddeleri — Proje Karşılık Matrisi (Madde 1–10 Tam Doğrulama)

| Ödev Maddesi | İstenen Özellik | Projedeki Tam Karşılığı |
| :--- | :--- | :--- |
| **Madde 1 & 2** | Konu analizi, ER diyagramı ve PK/FK şema aktarımı | Bu doküman (`docs/ER_DIYAGRAMI_VE_VERITABANI_SEMASI.md`) + SSMS Database Diagram + `01_Create_Database_And_Tables.sql` |
| **Madde 3** | SQL Server + seçilen programlama dili ile uygulama | Microsoft SQL Server (`KamuDemirbasDB`) + Python FastAPI (`pyodbc` saf T-SQL) + React arayüzü |
| **Madde 4a** | En az 4 tablo, uygun veri türleri, PK/FK, otomatik sayı, index, default, constraint | **10 tablo**, `IDENTITY(1,1)`, 8 FK, 7 UNIQUE, 6 CHECK, 11 DEFAULT, **8 NONCLUSTERED INDEX** |
| **Madde 4b** | En az 3 trigger (`Insert/Update/Delete` en az ikisi; `For` ve `Instead Of` ikisi de) | **4 trigger** (`INSERT`, `UPDATE` ve `DELETE` üçü de mevcut): `TR_Demirbas_SilmeArsivle` (`FOR DELETE`), `TR_Zimmet_CiftZimmetEngelle` (`INSTEAD OF INSERT`), `TR_Zimmet_DurumGuncelle` (`AFTER INSERT, UPDATE`), `TR_Bakim_DurumGuncelle` (`AFTER INSERT, UPDATE`) |
| **Madde 4c** | 5 farklı rapor seçeneği (en az 2'si SP; Ad, Soyad, Ad+Soyad arama vb.) | **5 raporun tamamı Stored Procedure** (`SP_Rapor_PersonelZimmetAra` ile Ad, Soyad, Ad+Soyad, Sicil, Birim arama; Demirbaş Filtreleme; Bakım Maliyet; Birim Amortisman; Silinmiş Demirbaşlar) |
| **Madde 4d** | Ekrandaki aktif raporun `pdf/doc/xls` uzantılarından en az biriyle kaydı | Ekrandaki o anki filtrelenmiş rapor hem **PDF (`.pdf`)** hem **Excel (`.xlsx`)** olarak indirilebilmektedir |
| **Madde 5** | Giriş ekranında kullanıcı adı ve şifre güvenlik kontrolü | `LoginPage.jsx` + `POST /api/auth/login` (`dbo.KULLANICI` doğrulaması + Bearer JWT) |
| **Madde 6** | `Admin` kullanıcısı ile kullanıcı tanımlama ve okuma/girme/güncelleme/silme yetkilendirme | `Admin` hesabı ile `Kullanıcı & Yetki Yönetimi` ekranı; kullanıcı ekleme/düzenleme/silme ve 4 yetki kutusu (`OkumaYetki`, `EklemeYetki`, `GuncellemeYetki`, `SilmeYetki`) hem API hem arayüzde zorunlu |
| **Madde 7** | Kayıt silme ve `"Silinmiş X Kayıtları"` tablosuna yazma | Demirbaş silindiğinde `TR_Demirbas_SilmeArsivle` tetikleyicisi kaydı `dbo.SILINMIS_DEMIRBAS_KAYIT` tablosuna silen kullanıcıyla yazar |
| **Madde 8** | `txt/csv/xls…` dosyasından veri alma (tabloya yazma) ve veri verme | `Veri Import / Export` ekranı: **`.txt`, `.csv` ve `.xlsx`** formatlarında hem dışa aktarım hem de doğrudan `dbo.DEMIRBAS` / `dbo.PERSONEL` tablolarına kalıcı içe aktarım |
| **Madde 9** | `"Yedekle"` ve `"Yedekten Dön"` iki butonla yedek alma ve döndürme | `Veritabanı Yedekle / Dön` ekranında **`Yedekle`** (`BACKUP DATABASE`) ve **`Yedekten Dön`** (`RESTORE DATABASE`) butonları |
