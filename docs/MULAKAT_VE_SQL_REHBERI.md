# Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi — Mülakat ve SQL Mimarisi Rehberi

Bu rehber, **Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi (`KamuDemirbasDB`)** projesinin veritabanı tasarımını, saf T-SQL nesnelerini, kritik mimari kararlarını ve mülakatta yöneltilebilecek olası teknik soruların net yanıtlarını içerir.

---

## 1. Proje Genel Mimarisi ve Tasarım Felsefesi

Proje, katmanların sorumluluklarını net biçimde ayıran **3 katmanlı** bir mimari üzerine kuruludur:

```text
[ React (Vite) + Tailwind CSS + Axios ]      --> Sunum Katmanı (frontend/)
                  |  REST API (JSON / Blob + Bearer JWT)
                  v
[ Python FastAPI + pyodbc (ORM Yok) ]        --> İş Mantığı & API Katmanı (backend/)
                  |  ? Parametreli Saf T-SQL & EXEC SP_...
                  v
[ Microsoft SQL Server (KamuDemirbasDB) ]    --> Veri & Bütünlük Katmanı (database/)
```

### Temel Tasarım İlkeleri
1. **ORM Kullanılmayan Saf T-SQL Yaklaşımı:** `backend/` katmanında SQLAlchemy veya benzeri hiçbir ORM aracı kullanılmamıştır. Tüm sorgular `pyodbc` üzerinden `?` parametreli `SELECT`, `INSERT`, `UPDATE`, `DELETE`, `EXEC dbo.SP_...`, `BACKUP DATABASE` ve `RESTORE DATABASE` ifadeleriyle doğrudan T-SQL olarak çalıştırılır.
2. **Veri Bütünlüğünün Veritabanında Garanti Altına Alınması:** İş kurallarının kritik bir bölümü (`ON DELETE NO ACTION` kısıtlamaları, `CHECK` kuralları, çift zimmet engeli ve otomatik durum senkronizasyonu) yalnızca uygulama koduna bırakılmamış; doğrudan SQL Server kısıtlamaları ve tetikleyicileri (`TRIGGER`) ile veritabanı seviyesinde güvenceye alınmıştır.
3. **10 Tablo / 58 Sütun ER Şeması ve İsimlendirme Standartları:**
   - **Tablolar (10 adet):** `dbo.KATEGORI` (3), `dbo.TEDARIKCI` (4), `dbo.BIRIM` (3), `dbo.ODA_LOKASYON` (4), `dbo.PERSONEL` (7), `dbo.KULLANICI` (8), `dbo.DEMIRBAS` (10), `dbo.BAKIM_ARIZA` (6), `dbo.ZIMMET` (7) ve `dbo.SILINMIS_DEMIRBAS_KAYIT` (6) olmak üzere toplam **58 sütun**.
   - **Ön Ek Sözleşmesi:**
     - `PK_<Tablo>` — Birincil anahtarlar (Primary Key, Clustered)
     - `FK_<Tablo>_<HedefTablo>` — Yabancı anahtarlar (Foreign Key)
     - `UQ_<Tablo>_<Sutun>` — Benzersizlik kısıtlamaları (Unique)
     - `CK_<Tablo>_<Sutun>` — Doğrulama kuralları (Check)
     - `DF_<Tablo>_<Sutun>` — Varsayılan değerler (Default)
     - `IX_<Tablo>_<Sutun>` — Arama ve JOIN performans indeksleri (Nonclustered Index)
     - `TR_<Tablo>_<Islem>` — Veritabanı tetikleyicileri (Triggers)
     - `SP_Rapor_<Ad>` — Raporlama saklı yordamları (Stored Procedures)

---

## 2. SQL Dosyalarının Blok Blok / Satır Satır Açıklaması (`database/01`..`04`)

### 2.1. `database/01_Create_Database_And_Tables.sql`

Bu betik veritabanını, 10 tabloyu, kısıtlamaları ve indeksleri sıfırdan oluşturur.

1. **Temiz Kurulum Notu ve Veritabanı Oluşturma Bloğu:**
   - Dosya başındaki yorum bloğunda sıfırdan kurulum yapmak isteyenler için `ALTER DATABASE KamuDemirbasDB SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE KamuDemirbasDB;` komutu **çalıştırılmayan yorum notu** olarak yer alır.
   - Ardından `USE master;` ile sistem veritabanına geçilir, `IF DB_ID(N'KamuDemirbasDB') IS NULL` kontrolü ile veritabanı yoksa `CREATE DATABASE KamuDemirbasDB;` çalıştırılır ve `USE KamuDemirbasDB;` ile hedef veritabanına geçilir.

2. **10 Tablo ve Veri Tipleri:**
   - Tüm metin alanlarında Türkçe karakter desteği (`ç, ğ, ı, İ, ö, ş, ü`) için Unicode `NVARCHAR(...)` kullanılmıştır.
   - Parasal değerler (`AlimFiyati`, `Maliyet`) kuruş kaybı olmaması için `DECIMAL(12,2)` olarak seçilmiştir (`FLOAT` yerine kesin ondalık).
   - Tarihler (`AlimTarihi`, `ZimmetTarihi`, `IadeTarihi`, `ArizaTarihi`, `BitisTarihi`) için `DATE`, arşiv zaman damgası (`SilinmeTarihi`) için saat/dakika/saniye hassasiyetli `DATETIME` kullanılmıştır.
   - Mantıksal bayraklar (`AktifMi`, `OkumaYetki`, `EklemeYetki`, `GuncellemeYetki`, `SilmeYetki`) için `BIT`, birincil anahtarlar için `INT IDENTITY(1,1)` seçilmiştir.
   - **Tabloların İşlevi:**
     - `dbo.KATEGORI`: Demirbaş kategorileri ve kategori bazlı `AmortismanYili`.
     - `dbo.TEDARIKCI`: Tedarikçi firmalar ve benzersiz `VergiNo`.
     - `dbo.BIRIM`: Kurum müdürlük/daire başkanlıkları ve dahili telefonlar.
     - `dbo.ODA_LOKASYON`: Birimlere bağlı fiziksel oda ve kat bilgileri.
     - `dbo.PERSONEL`: Kurum personeli, benzersiz `SicilNo`, aktiflik durumu ve bağlı birimi.
     - `dbo.KULLANICI`: Uygulama kullanıcıları, rol (`Admin`, `Personel`, `Izleyici`) ve satır içi 4 adet `BIT` CRUD yetkisi.
     - `dbo.DEMIRBAS`: Ana envanter tablosu (`BarkodNo`, `SeriNo`, alım bilgileri, `Durum`, kategori ve tedarikçi bağları).
     - `dbo.BAKIM_ARIZA`: Demirbaşların arıza ve bakım geçmişi ile maliyet kayıtları.
     - `dbo.ZIMMET`: Demirbaşın hangi personele, hangi kullanıcı tarafından, ne zaman zimmetlendiği ve ne zaman iade alındığı.
     - `dbo.SILINMIS_DEMIRBAS_KAYIT`: Silinen demirbaşların bağımsız denetim/arşiv tablosu.

3. **Yabancı Anahtarlarda `ON DELETE NO ACTION` Tercihi:**
   - 8 yabancı anahtarın (`FK_ODA_LOKASYON_BIRIM`, `FK_PERSONEL_BIRIM`, `FK_DEMIRBAS_KATEGORI`, `FK_DEMIRBAS_TEDARIKCI`, `FK_BAKIM_ARIZA_DEMIRBAS`, `FK_ZIMMET_DEMIRBAS`, `FK_ZIMMET_PERSONEL`, `FK_ZIMMET_KULLANICI`) tamamında `ON DELETE NO ACTION` tanımlanmıştır.
   - **Nedeni:** Kamu kurumunda bir birim, kategori, tedarikçi, personel veya demirbaş silinmeye çalışıldığında `CASCADE` yüzünden geçmiş zimmet ve bakım/arıza kayıtlarının yanlışlıkla zincirleme silinmesini önlemek ve denetim bütünlüğünü korumaktır.

4. **6 `CHECK` Kısıtı, `UNIQUE` Alanlar ve `DEFAULT` Kısıtları:**
   - `CK_KATEGORI_AmortismanYili`: `AmortismanYili > 0`
   - `CK_DEMIRBAS_AlimFiyati`: `AlimFiyati > 0`
   - `CK_DEMIRBAS_Durum`: `Durum IN (N'Depoda', N'Zimmetli', N'Arizali', N'Hurda')`
   - `CK_BAKIM_ARIZA_Maliyet`: `Maliyet >= 0`
   - `CK_BAKIM_ARIZA_BitisTarihi`: `BitisTarihi IS NULL OR BitisTarihi >= ArizaTarihi`
   - `CK_ZIMMET_IadeTarihi`: `IadeTarihi IS NULL OR IadeTarihi >= ZimmetTarihi`
   - **Benzersiz (`UNIQUE`) alanlar:** `UQ_KATEGORI_KategoriAdi`, `UQ_TEDARIKCI_VergiNo`, `UQ_BIRIM_BirimAdi`, `UQ_PERSONEL_SicilNo`, `UQ_KULLANICI_KullaniciAdi`, `UQ_DEMIRBAS_BarkodNo`, `UQ_DEMIRBAS_SeriNo`.
   - **Varsayılanlar (`DEFAULT`):** `DF_PERSONEL_AktifMi (1)`, `DF_KULLANICI_Rol (N'Izleyici')`, `DF_KULLANICI_*Yetki (1/0/0/0)`, `DF_DEMIRBAS_Durum (N'Depoda')`, `DF_BAKIM_ARIZA_ArizaTarihi (CAST(GETDATE() AS DATE))`, `DF_BAKIM_ARIZA_Maliyet (0)`, `DF_ZIMMET_ZimmetTarihi (CAST(GETDATE() AS DATE))`, `DF_SILINMIS_DEMIRBAS_KAYIT_SilinmeTarihi (GETDATE())`.

5. **8 `NONCLUSTERED INDEX`:**
   - Arama ve `JOIN`/`WHERE` sorgularını hızlandırmak için:
     - `IX_Demirbas_DemirbasAdi` (`dbo.DEMIRBAS (DemirbasAdi)`)
     - `IX_Personel_AdSoyad` (`dbo.PERSONEL (Ad, Soyad)`)
     - `IX_Zimmet_DemirbasID` (`dbo.ZIMMET (DemirbasID)`)
     - `IX_Zimmet_PersonelID` (`dbo.ZIMMET (PersonelID)`)
     - `IX_Demirbas_KategoriID` (`dbo.DEMIRBAS (KategoriID)`)
     - `IX_Demirbas_Durum` (`dbo.DEMIRBAS (Durum)`)
     - `IX_BakimAriza_DemirbasID` (`dbo.BAKIM_ARIZA (DemirbasID)`)
     - `IX_Personel_BirimID` (`dbo.PERSONEL (BirimID)`)

---

### 2.2. `database/02_Triggers.sql`

Tüm tetikleyiciler `CREATE OR ALTER TRIGGER` ve `SET NOCOUNT ON;` ile oluşturulmuş olup `WHILE` döngüsü veya `CURSOR` kullanmadan **tamamen küme tabanlı (set-based)** çalışır ve başlarında `IF NOT EXISTS (SELECT 1 FROM inserted/deleted) RETURN;` koruması taşır.

1. **`dbo.TR_Demirbas_SilmeArsivle` (`FOR DELETE ON dbo.DEMIRBAS`):**
   - T-SQL'de `FOR` ve `AFTER` eş anlamlıdır; ödev şartnamesindeki `FOR` ve `INSTEAD OF` kullanımını doğrudan göstermek için `FOR DELETE` sözdizimiyle tanımlanmıştır.
   - `deleted` sanal tablosundaki tüm silinen satırları `INSERT INTO dbo.SILINMIS_DEMIRBAS_KAYIT (...) SELECT ... FROM deleted` ile tek seferde arşivler.
   - `SilenKullanici` alanına önce uygulama oturumundan gönderilen `SESSION_CONTEXT(N'KullaniciAdi')` değerini yazar; eğer oturum bağlamı boşsa (`NULL`) SQL Server oturum kullanıcısı olan `SUSER_SNAME()` değerini alır.

2. **`dbo.TR_Zimmet_DurumGuncelle` (`AFTER INSERT, UPDATE ON dbo.ZIMMET`):**
   - **Aktif zimmet bloğu:** `inserted` içinde `IadeTarihi IS NULL` kaydı bulunan, durumu `N'Hurda'` olmayan ve üzerinde açık `dbo.BAKIM_ARIZA` (`BitisTarihi IS NULL`) kaydı bulunmayan demirbaşların `DEMIRBAS.Durum` değerini `N'Zimmetli'` yapar.
   - **İade bloğu:** `inserted` içinde `IadeTarihi IS NOT NULL` olan demirbaşlar için `dbo.ZIMMET` tablosunda başka aktif zimmet (`IadeTarihi IS NULL`) ve `dbo.BAKIM_ARIZA` tablosunda açık arıza (`BitisTarihi IS NULL`) yoksa, ayrıca demirbaş `N'Hurda'` değilse durumu `N'Depoda'` olarak günceller.

3. **`dbo.TR_Zimmet_CiftZimmetEngelle` (`INSTEAD OF INSERT ON dbo.ZIMMET`):**
   - **Kontrol 1 (Çift Zimmet Engeli):** `inserted` içinde `IadeTarihi IS NULL` olan bir `DemirbasID` için tabloda zaten açık zimmet varsa **veya** aynı çoklu `INSERT` batch'i içinde aynı `DemirbasID` birden fazla kez `IadeTarihi IS NULL` olarak eklenmeye çalışılıyorsa (`GROUP BY i.DemirbasID HAVING COUNT(*) > 1`), `RAISERROR(N'HATA: Bu demirbaş halen başka bir personel üzerinde aktif zimmetlidir. Önce iade işlemi yapılmalıdır.', 16, 1); RETURN;` ile eklemeyi durdurur.
   - **Kontrol 2 (Arızalı / Hurda Engeli):** İlgili `dbo.DEMIRBAS` kaydının `Durum IN (N'Hurda', N'Arizali')` olması halinde `RAISERROR(N'HATA: Arızalı veya hurda durumundaki demirbaş zimmetlenemez.', 16, 1); RETURN;` fırlatır.
   - **Gerçek `INSERT`:** İki denetimden geçen satırlar için `ISNULL(i.ZimmetTarihi, CAST(GETDATE() AS DATE))` ile varsayılan tarihi koruyarak `dbo.ZIMMET` tablosuna asıl eklemeyi yapar (bu ekleme ardından `TR_Zimmet_DurumGuncelle` tetikleyicisini çalıştırır).

4. **`dbo.TR_Bakim_DurumGuncelle` (`AFTER INSERT, UPDATE ON dbo.BAKIM_ARIZA`):**
   - `inserted` içinde `BitisTarihi IS NULL` olan ve `N'Hurda'` olmayan demirbaşların durumunu `N'Arizali'` yapar.
   - `BitisTarihi IS NOT NULL` olan kayıtlarda ilgili demirbaş için başka açık bakım kaydı (`BitisTarihi IS NULL`) kalmamışsa ve demirbaş `N'Hurda'` değilse: aktif zimmet varsa `N'Zimmetli'`, yoksa `N'Depoda'` durumuna döndürür.

**Neden `WHILE`/Cursor Yerine Set-Based Yazıldılar?**
SQL Server'da bir `INSERT`, `UPDATE` veya `DELETE` cümlesi aynı anda 100 satırı etkileyebilir (örneğin `04_Seed_Data.sql` içindeki toplu `DELETE ... WHERE BarkodNo IN (...)`). `DECLARE @id INT; SELECT @id = ... FROM inserted` gibi tek satır varsayan yazımlar yalnızca 1 satırı işler ve diğerlerini sessizce atlar; cursor/döngü ise kilit süresini ve maliyeti artırır. `EXISTS`, `JOIN` ve `GROUP BY` tabanlı set-based yapı tek geçişte tüm etkilenen satırları hatasız işler.

---

### 2.3. `database/03_Stored_Procedures.sql`

Tüm saklı yordamlar `CREATE OR ALTER PROCEDURE` ve `SET NOCOUNT ON;` kullanır. Opsiyonel metin filtrelerinde `(@Param IS NULL OR LTRIM(RTRIM(@Param)) = N'' OR ...)` deseniyle hem `NULL` hem boş/boşluklu stringler "filtre yok" sayılır; `LIKE` aramalarında Türkçe harf/aksan duyarsızlığı için `COLLATE Turkish_CI_AI` uygulanır.

1. **`dbo.SP_Rapor_PersonelZimmetAra`:**
   - Parametreler: `@Ad`, `@Soyad`, `@SicilNo`, `@BirimID`.
   - `ZIMMET`, `PERSONEL`, `BIRIM`, `DEMIRBAS`, `KATEGORI` ve `KULLANICI` (`IslemYapanKullaniciID`) tablolarını birleştirir.
   - `@Ad` parametresi hem `p.Ad` içinde hem de `(p.Ad + N' ' + p.Soyad)` içinde `COLLATE Turkish_CI_AI LIKE` ile arar; böylece kullanıcı arama kutusuna tek ad ya da tam ad soyad yazdığında her iki senaryo da yakalanır.

2. **`dbo.SP_Rapor_DemirbasFiltrele`:**
   - Parametreler: `@DemirbasAdi`, `@BarkodNo`, `@KategoriID`, `@TedarikciID`, `@Durum`.
   - `DEMIRBAS`, `KATEGORI`, `TEDARIKCI` tablolarını `INNER JOIN` ile; varsa yalnızca aktif zimmeti görmek için `LEFT JOIN dbo.ZIMMET z ON z.DemirbasID = d.DemirbasID AND z.IadeTarihi IS NULL` koşuluyla `PERSONEL` ve `BIRIM` bilgilerini bağlar.

3. **`dbo.SP_Rapor_BakimMaliyet`:**
   - Parametreler: `@BaslangicTarihi`, `@BitisTarihi`.
   - `DATEDIFF(DAY, ba.ArizaTarihi, ISNULL(ba.BitisTarihi, CAST(GETDATE() AS DATE)))` ile bakım süresini gün olarak hesaplar.
   - Pencere fonksiyonları (`Window Functions`) kullanır: `SUM(ba.Maliyet) OVER (PARTITION BY ba.DemirbasID)` ile her demirbaşın kendi toplam bakım maliyetini, `SUM(ba.Maliyet) OVER ()` ile filtrelenen aralıktaki genel toplam maliyeti `GROUP BY` yapıp satır detayını kaybetmeden aynı sorguda döndürür.

4. **`dbo.SP_Rapor_BirimAmortismanOzet`:**
   - Parametre: `@BirimID`.
   - `BIRIM` tablosundan başlayarak `PERSONEL`, aktif `ZIMMET` (`IadeTarihi IS NULL`), `DEMIRBAS` ve `KATEGORI` tablolarını `LEFT JOIN` ile bağlar; `GROUP BY b.BirimID, b.BirimAdi, b.DahiliTel` ile özetler.
   - `YEAR(d.AlimTarihi) + k.AmortismanYili` üzerinden en yakın/en uzak amortisman dolum yılını (`MIN`/`MAX`), kalan pozitif yılların ortalamasını (`OrtalamaKalanYil`) ve dolum yılı bugünün yılına eşit veya küçük olanların sayısını (`AmortismaniDolanSayisi`) hesaplar.

5. **`dbo.SP_Rapor_SilinmisDemirbaslar`:**
   - Parametreler: `@BaslangicTarihi`, `@BitisTarihi`, `@SilenKullanici`.
   - `SILINMIS_DEMIRBAS_KAYIT` üzerinde `SilinmeTarihi` `DATETIME` tipinde olduğu için bitiş günü filtresinde saat kaybını önlemek adına `s.SilinmeTarihi < DATEADD(DAY, 1, CAST(@BitisTarihi AS DATETIME))` (yarı açık aralık `[başlangıç, bitiş+1gün)`) deseni uygulanmıştır.

---

### 2.4. `database/04_Seed_Data.sql`

- Üstten aşağıya doğru FK bağımlılık sırasıyla ekleme yapılır: `KATEGORI` → `TEDARIKCI` → `BIRIM` → `ODA_LOKASYON` → `PERSONEL` → `KULLANICI` → `DEMIRBAS` → `ZIMMET` → `BAKIM_ARIZA`.
- Sabit sayısal ID (`1, 2, 3...`) tahmini yapılmaz; benzersiz iş anahtarları (`KategoriAdi`, `VergiNo`, `BirimAdi`, `SicilNo`, `KullaniciAdi`, `BarkodNo`) üzerinden `DECLARE @... INT; SELECT @... = ... WHERE ...;` ile değişkenlere çekilerek bağlanır.
- 3 standart kullanıcı (`Admin`, `memur1`, `izleyici1`) eklenir.
- 17 demirbaş eklenir; bunların 8'ine aktif zimmet (`TR_Zimmet_DurumGuncelle` ile `N'Zimmetli'`), 2'sine yalnızca iade edilmiş geçmiş zimmet (`N'Depoda'`), 2'si boşta (`N'Depoda'`), 2'sine açık bakım (`TR_Bakim_DurumGuncelle` ile `N'Arizali'`), 1'i doğrudan `N'Hurda'` olarak bırakılır.
- Son adımda `EXEC sys.sp_set_session_context @key = N'KullaniciAdi', @value = N'Admin';` ayarlanıp 2 zimmetsiz demirbaş (`DMB-2025-0016`, `DMB-2025-0017`) `DELETE` ile silinir ve `TR_Demirbas_SilmeArsivle` tetikleyicisi ile `dbo.SILINMIS_DEMIRBAS_KAYIT` tablosuna arşivlenir; ardından oturum bağlamı `NULL` ile temizlenir. Nihai durumda `DEMIRBAS` tablosunda **15 kayıt** (`8 Zimmetli, 4 Depoda, 2 Arizali, 1 Hurda`) ve `SILINMIS_DEMIRBAS_KAYIT` tablosunda **2 kayıt** oluşur.

---

## 3. Kritik Mimari Kararlar (Mülakat Savunma Başlıkları)

### 3.1. `FOR / AFTER` vs. `INSTEAD OF` Trigger Farkı ve Seçim Nedeni
- **`AFTER` (eski adıyla `FOR`) Tetikleyiciler:** İşlem (`INSERT`, `UPDATE`, `DELETE`) tabloda gerçekleştikten ve kısıtlamalar geçildikten sonra çalışır.
  - Projede `TR_Demirbas_SilmeArsivle` (`AFTER DELETE`), `TR_Zimmet_DurumGuncelle` (`AFTER INSERT, UPDATE`) ve `TR_Bakim_DurumGuncelle` (`AFTER INSERT, UPDATE`) için `AFTER` seçilmiştir; çünkü arşivleme veya başka bir tablodaki (`DEMIRBAS.Durum`) türetilmiş durumu güncelleme işi, ancak asıl işlem başarıyla tamamlandıktan sonra yapılmalıdır.
- **`INSTEAD OF` Tetikleyiciler:** Asıl `INSERT`/`UPDATE`/`DELETE` işleminin **yerine** çalışır; satır tabloya yazılmadan önce devreye girer.
  - Projede `TR_Zimmet_CiftZimmetEngelle` için **`INSTEAD OF INSERT`** seçilmiştir. Böylece çift zimmet veya arızalı/hurda demirbaşa zimmet girişi daha tabloya hiç yazılmadan engellenir ve geçerliyse `INSERT INTO dbo.ZIMMET` tetikleyici içinden yürütülür (ardından `AFTER INSERT` tetikleyicisi otomatik çalışır).
- **`crud_router.py` İçinde `OUTPUT INSERTED` / `SCOPE_IDENTITY()` Kullanılmama Nedeni:**
  - SQL Server'da üzerinde `INSTEAD OF INSERT` tetikleyicisi bulunan bir tabloya yapılan `INSERT` cümlesinde `OUTPUT INSERTED.*` sözdizimi hata verir (`The target table 'dbo.ZIMMET' of the INSERT statement cannot have an INSTEAD OF trigger if the INSERT statement has an OUTPUT clause`). Ayrıca asıl `INSERT` tetikleyicinin içindeki alt kapsamda gerçekleştiği için dış kapsamda `SCOPE_IDENTITY()` `NULL` döner.
  - Bu nedenle `backend/routers/crud_router.py` içindeki `create_zimmet` fonksiyonu `ZimmetTarihi` için `ISNULL(?, CAST(GETDATE() AS DATE))` kullanıp `INSERT` sonrası **aynı transaction içinde** `SELECT TOP 1 ZimmetID FROM dbo.ZIMMET WHERE DemirbasID = ? AND PersonelID = ? ORDER BY ZimmetID DESC;` ile yeni kimliği güvenli biçimde alır.

### 3.2. `SESSION_CONTEXT` ile Silen Kullanıcıyı Aktarma
- FastAPI veritabanına tek bir ODBC/SQL servis kullanıcısıyla (ör. Windows Auth veya tek SQL kullanıcısı) bağlandığından, SQL Server içindeki `SUSER_SNAME()` fonksiyonu silme işlemini yapan uygulama kullanıcısını (`Admin`, `memur1` vb.) değil, yalnızca bağlantı hesabını görür.
- Bunu aşmak için `backend/db.py` içindeki `set_session_context(cursor, kullanici_adi)` fonksiyonu `EXEC sys.sp_set_session_context @key = N'KullaniciAdi', @value = ?;` komutunu çalıştırır. `crud_router.py` içindeki `DELETE /api/demirbaslar/{demirbas_id}` uç noktası `DELETE` öncesi oturum bağlamına aktif JWT kullanıcısının adını yazar; `TR_Demirbas_SilmeArsivle` ise `ISNULL(CAST(SESSION_CONTEXT(N'KullaniciAdi') AS NVARCHAR(50)), SUSER_SNAME())` ile bu kullanıcı adını yakalar (SSMS üzerinden manuel silinirse otomatik `SUSER_SNAME()` düşer).
- İşlem biter bitmez `try ... finally` bloğu içinde `set_session_context(cursor, None)` çağrılarak bağlam temizlenir. **Önemi:** `pyodbc` bağlantıları havuzlandığında (connection pooling) bir sonraki başka kullanıcının isteğine önceki kullanıcının `KullaniciAdi` değerinin sızması tamamen önlenir.

### 3.3. `SILINMIS_DEMIRBAS_KAYIT` Tablosunda Neden FK Olmadığı
- `SILINMIS_DEMIRBAS_KAYIT`, `dbo.DEMIRBAS` tablosundan kalıcı olarak silinmiş kayıtların denetim izi/arşiv tablosudur.
- Eğer `SILINMIS_DEMIRBAS_KAYIT.DemirbasID` üzerinde `DEMIRBAS(DemirbasID)` tablosuna `ON DELETE NO ACTION` bir FK olsaydı, arşiv kaydı varken ana demirbaş hiç silinemezdi (tam bir kilitlenme); `ON DELETE CASCADE` olsaydı da ana demirbaş silinince arşiv kaydı da silinirdi ve arşiv tablosunun varlık amacı ortadan kalkardı. Bağımsız tarihçe tutulabilmesi için bu tabloda kesinlikle FK yoktur.

### 3.4. `BACKUP` ve `RESTORE` Sürecinde `master` + `autocommit=True` + `SINGLE_USER WITH ROLLBACK IMMEDIATE`
- **`autocommit=True` Nedeni:** SQL Server'da `BACKUP DATABASE`, `RESTORE DATABASE` ve `ALTER DATABASE` komutları açık bir kullanıcı transaction'ı (`BEGIN TRAN` / ODBC implicit transaction) içinde çalıştırılamaz; çalıştırılırsa `Cannot perform a backup or restore operation within a transaction` hatası verir.
- **`database="master"` Nedeni:** Aktif olarak `KamuDemirbasDB` veritabanına bağlıyken o veritabanını geri yükleyemezsiniz (kendi bindiğiniz dalı kesemezsiniz). Bu yüzden `backup_router.py` içindeki `POST /api/restore` bağlantıyı `db_cursor(database="master", autocommit=True)` ile açar.
- **`SINGLE_USER WITH ROLLBACK IMMEDIATE` ve `finally` İçinde `MULTI_USER`:** Mevcut açık API veya SSMS bağlantıları varsa `RESTORE DATABASE` engellenir. Önce `ALTER DATABASE [KamuDemirbasDB] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;` ile diğer tüm oturumlar sonlandırılır, ardından `RESTORE DATABASE ... WITH REPLACE` çalıştırılır ve geri yükleme başarılı olsa da hata alsa da **`finally` bloğu içinde mutlaka `ALTER DATABASE [KamuDemirbasDB] SET MULTI_USER;`** çalıştırılarak veritabanının tek kullanıcı modunda kilitli kalması önlenir.

---

## 4. Mülakatta Sorulabilecek 15 Olası Teknik Soru ve Kısa, Net Cevapları

1. **Soru: Neden ORM (SQLAlchemy, Entity Framework vb.) yerine saf T-SQL ve `pyodbc` kullandınız?**
   - **Cevap:** VTYS projesi kapsamında veritabanı motorunun gücünü (`CHECK`, `UNIQUE`, `FK`, `INSTEAD OF` / `AFTER` trigger'lar, `COLLATE Turkish_CI_AI`, pencere fonksiyonlu saklı yordamlar, `SESSION_CONTEXT`, `BACKUP`/`RESTORE`) doğrudan ve şeffaf biçimde göstermek ve her sorgu üzerinde tam performans/plan kontrolü sağlamak için ORM yerine `?` parametreli saf T-SQL tercih ettik.

2. **Soru: SQL Injection saldırılarına karşı hangi önlemleri aldınız?**
   - **Cevap:** Tüm kullanıcı girdilerini `pyodbc` parametreli sorgularında `?` yer tutucusuyla gönderiyoruz; hiçbir girdi string birleştirme (`f-string`) ile SQL sorgusuna gömülmez. Dinamik veritabanı/sütun adlarında ise katı allow-list (`ALLOWED_PERMISSION_COLUMNS`, `ALLOWED_TABLES`, `ALLOWED_ROLES`) ve `validate_sql_identifier` (`^[A-Za-z_][A-Za-z0-9_]*$`) doğrulaması uyguluyoruz.

3. **Soru: `ZIMMET` tablosunda neden `INSTEAD OF INSERT` trigger'ı kullandınız, `AFTER INSERT` yetmez miydi?**
   - **Cevap:** Aktif zimmetli veya `Arizali`/`Hurda` durumundaki bir demirbaşın veritabanına hiç yazılmadan engellenmesi gerekir. `INSTEAD OF INSERT` eklemeden önce kontrol yapar, hatalıysa `RAISERROR` ile keser; geçerliyse asıl `INSERT` işlemini gerçekleştirir. Ayrıca hem veritabanındaki mevcut kayıtları hem aynı batch içindeki çift kayıtları (`HAVING COUNT(*) > 1`) yakalar.

4. **Soru: `ZIMMET` eklerken neden `SCOPE_IDENTITY()` veya `OUTPUT INSERTED` kullanmadınız?**
   - **Cevap:** `dbo.ZIMMET` üzerinde `INSTEAD OF INSERT` tetikleyicisi olduğu için SQL Server `OUTPUT INSERTED` kullanımına izin vermez ve `SCOPE_IDENTITY()` tetikleyici içindeki alt kapsamda kaldığından dışarıya `NULL` döner. Bu yüzden aynı transaction içinde `SELECT TOP 1 ZimmetID FROM dbo.ZIMMET WHERE DemirbasID = ? AND PersonelID = ? ORDER BY ZimmetID DESC;` ile kimliği okuyoruz.

5. **Soru: Tüm yabancı anahtarlarda neden `ON DELETE CASCADE` yerine `ON DELETE NO ACTION` tercih ettiniz?**
   - **Cevap:** Kamu kurumunda bir personel, birim veya demirbaş silindiğinde geçmiş zimmet ve bakım maliyet kayıtlarının sessizce yok olması denetim izini bozar. `NO ACTION` sayesinde ilişkili alt kayıtlar varken silme engellenir; yalnızca demirbaş silme işleminde kullanıcıya açık onay (`force=true`) sunularak geçmiş temizliği ve arşivleme kontrollü yapılır.

6. **Soru: Bir demirbaş silindiğinde hangi kullanıcı tarafından silindiğini trigger nasıl biliyor?**
   - **Cevap:** API bağlantı hesabından bağımsız olarak silen uygulama kullanıcısını iletmek için `DELETE` öncesinde `EXEC sys.sp_set_session_context @key = N'KullaniciAdi', @value = ?;` çağırıyoruz. `TR_Demirbas_SilmeArsivle` bu değeri `SESSION_CONTEXT(N'KullaniciAdi')` ile okur (tanımsızsa `SUSER_SNAME()` kullanır), işlem bitince `finally` bloğunda `None` ile sıfırlanır.

7. **Soru: Neden `SILINMIS_DEMIRBAS_KAYIT` tablosunda Foreign Key tanımlamadınız?**
   - **Cevap:** Bu tablo silinen demirbaşların bağımsız denetim arşividir. `DEMIRBAS` tablosuna FK verilseydi ya ana demirbaşın silinmesini engellerdi (`NO ACTION`) ya da ana demirbaş silinince arşiv kaydını da silerdi (`CASCADE`).

8. **Soru: `COLLATE Turkish_CI_AI` ve `TRANSLATE` ne işe yarar, neden SP'lerde birlikte kullandınız?**
   - **Cevap:** SQL Server'da `Turkish_CI_AI` Türkçe büyük/küçük harf dönüşümlerini (`i/İ`, `ı/I`) doğru yapar ancak Türkçe alfabede `ş, ç, ğ, ö, ü, ı` harfleri aksan değil ayrı harfler olduğu için tek başına `Turkish_CI_AI` ile `sahin` veya `yilmaz` arandığında `Şahin` veya `Yılmaz` eşleşmez. Bu yüzden `COLLATE Turkish_CI_AI` ile birlikte `TRANSLATE(... COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU') COLLATE Latin1_General_CI_AI` kullanarak hem Türkçe karakterli hem de klavyeden ASCII yazılmış (`sahin`, `yilmaz`, `idari`) aramaların %100 eşleşmesini sağladık.

9. **Soru: `SP_Rapor_BakimMaliyet` içinde `GROUP BY` kullanmadan demirbaş toplamını ve genel toplamı nasıl hesapladınız?**
   - **Cevap:** T-SQL Pencere Fonksiyonları (`Window Functions`) kullandık: `SUM(ba.Maliyet) OVER (PARTITION BY ba.DemirbasID)` ile her satırın yanında o demirbaşın toplam bakım maliyetini, `SUM(ba.Maliyet) OVER ()` ile de rapor genel toplamını satır detaylarını kaybetmeden tek sorguda ürettik.

10. **Soru: Hem JWT kullanıp hem de `get_current_user` içinde neden tekrar `dbo.KULLANICI` sorguluyorsunuz?**
    - **Cevap:** Admin kullanıcı yönetim ekranından bir kullanıcının yetkisini (`OkumaYetki`, `EklemeYetki`, `GuncellemeYetki`, `SilmeYetki`) veya hesabını anlık değiştirdiğinde, eski JWT'nin süresi dolmadan yetki değişikliğinin anında geçerli olması için `KullaniciID` üzerinden güncel yetkiler veritabanından okunur.

11. **Soru: Frontend tarafında yetkisiz butonları `disabled` yapmak güvenlik için yeterli mi?**
    - **Cevap:** Hayır, frontend kontrolü yalnızca kullanıcı deneyimi içindir. Gerçek güvenlik backend'deki `require_permission("...")` ve `require_admin` FastAPI bağımlılıklarıyla her HTTP isteğinde sunucu ve veritabanı seviyesinde zorunlu tutulur.

12. **Soru: PDF raporlarda Türkçe karakterlerin (`ç, ğ, ı, İ, ö, ş, ü`) bozuk çıkmaması için ne yaptınız?**
    - **Cevap:** ReportLab'in varsayılan `Helvetica` fontu Türkçe karakterleri desteklemediği için `rapor_router.py` içinde `C:\Windows\Fonts\arial.ttf` ve `arialbd.ttf` (yoksa `tahoma.ttf` / `tahomabd.ttf`) fontlarını `pdfmetrics.registerFont(TTFont(...))` ile kaydedip paragraf ve tablo stillerinde kullandık.

13. **Soru: Toplu Excel/CSV içe aktarımda 10 satırlık dosyanın 5. satırı hatalıysa ne olur?**
    - **Cevap:** `import_export_router.py` satır bazlı `conn.commit()` ve hata halinde `conn.rollback()` uygular. Böylece 5. satır geri alınır ve hata listesine satır numarasıyla eklenir; diğer 9 geçerli satır veritabanına kalıcı olarak yazılır.

14. **Soru: Yedekleme (`BACKUP DATABASE`) alırken "Access is denied / Cannot open backup device" hatası neden olur?**
    - **Cevap:** Dosyayı FastAPI değil SQL Server servis süreci diske yazar. Bu nedenle hedef klasör (`C:\SQLBackups`) üzerinde SQL Server hizmet hesabına (`NT SERVICE\MSSQL$SQLEXPRESS`) `icacls` ile yazma/okuma (Full Control) izni verilmiş olmalıdır.

15. **Soru: `POST /api/restore` işleminde neden `master` veritabanına bağlanıp `SINGLE_USER` yapıyorsunuz?**
    - **Cevap:** Geri yüklenecek veritabanına bağlıyken o veritabanı üzerine `RESTORE` çalıştırılamaz ve açık API bağlantıları işlemi kilitler. Bu yüzden `master` üzerinde `autocommit=True` ile önce `SET SINGLE_USER WITH ROLLBACK IMMEDIATE`, sonra `RESTORE DATABASE ... WITH REPLACE` çalıştırılır ve `finally` bloğunda hata olsa bile mutlaka `SET MULTI_USER` ile veritabanı tekrar kullanıma açılır.
