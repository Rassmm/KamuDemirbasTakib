# Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi — Gemini Sesli Özet ve Mülakat Hazırlık Bağlamı

> **Kullanım:** Bu dosyayı Gemini'ye yükle veya metin olarak yapıştır. Ardından `01_Create_Database_And_Tables.sql`, `02_Triggers.sql`, `03_Stored_Procedures.sql`, `04_Seed_Data.sql` dosyalarını tek tek vererek sesli özet ve mülakat soruları iste.

---

## 1. Gemini İçin Rol ve Sesli Anlatım Talimatı

Sen bir **Veri Tabanı Yönetim Sistemleri (VTYS)** dersi hocası ve mülakat koçusun. İki gün içinde 4 kişilik ekiple sözlü mülakata gireceğim ve özellikle veritabanı tarafındaki her soruya doğru yanıt vermem gerekiyor.

**Sesli anlatırken şu kurallara uy:**
1. Doğal, akıcı, günlük konuşma diline yakın Türkçe kullan.
2. Kod sembollerini (noktalı virgül, parantez, alt çizgi, yıldız vb.) tek tek okuma; ne işe yaradığını sade şekilde anlat.
3. Uzun liste okumak yerine kısa cümleler ve mantıklı bağlantılar kur.
4. Her kavramı anlatırken mutlaka **"Neden böyle yapılmış?"** sorusunu yanıtla.
5. Her bölümün sonunda mülakatta hocaların sorabileceği **1-2 "Ya şöyle olsaydı nasıl yapardın?"** sorusu sor ve kısa ideal cevabını ver.
6. Ben sana SQL dosyalarını parça parça ya da tam olarak verdiğimde, yukarıdaki proje bağlamını hatırlayarak kodu **satır satır değil ama blok blok** eksiksiz mantığıyla sesli anlat.

---

## 2. Projenin Amacı ve Genel Mimarisi

**Proje Adı:** Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi (`KamuDemirbasDB`)

**Ne İşe Yarar?**
Bir kamu kurumundaki taşınır demirbaşların (bilgisayar, yazıcı, sunucu, mobilya, ağ cihazı vb.):
- Envanter kaydının tutulması,
- Birimlere ve personellere zimmetlenmesi ve iade alınması,
- Arıza/bakım geçmişi ve maliyetlerinin takip edilmesi,
- Kategori bazlı amortisman sürelerinin hesaplanması,
- Kullanıcı rol ve CRUD yetkilerine göre (`Admin`, `Personel`, `Izleyici` + `Okuma/Ekleme/Güncelleme/Silme`) güvenli yönetilmesi,
- Silinen demirbaşların denetim amacıyla arşivlenmesi,
- Excel/CSV/TXT ile toplu veri alınıp verilmesi,
- SQL Server tam yedeği (`.bak`) alınması ve yedekten geri dönülmesi.

**3 Katmanlı Mimari:**
1. **Sunum Katmanı (`frontend/`):** React (Vite) + Tailwind CSS + Axios.
2. **API / İş Mantığı Katmanı (`backend/`):** Python FastAPI + **`pyodbc`** (**ORM YOK!** SQLAlchemy veya Entity Framework kullanılmadı. Tüm sorgular `?` parametreli **saf T-SQL** ve `EXEC dbo.SP_...` ile çalışır).
3. **Veritabanı Katmanı (`database/`):** Microsoft SQL Server (`KamuDemirbasDB`).

---

## 3. Veritabanı Yapısı Özeti (4 SQL Dosyası)

### Dosya 1: `01_Create_Database_And_Tables.sql`
- **10 tablo, toplam 58 sütun, 10 `PRIMARY KEY CLUSTERED` (`INT IDENTITY(1,1)`), 8 `FOREIGN KEY` (`ON DELETE NO ACTION`), 7 `UNIQUE`, 6 `CHECK`, 11 `DEFAULT`, 8 `NONCLUSTERED INDEX`.**
- **Tüm metinler:** Türkçe karakter desteği için `NVARCHAR`.
- **Parasal alanlar (`AlimFiyati`, `Maliyet`):** Kuruş kaybı olmasın diye `FLOAT` değil `DECIMAL(12,2)`.
- **Tarihler:** Saat gerekmeyen yerlerde `DATE`; arşiv zaman damgası (`SilinmeTarihi`) için `DATETIME`.
- **Mantıksal alanlar (`AktifMi`, 4 yetki sütunu):** `BIT`.

**10 Tablo ve İlişkileri:**
1. `KATEGORI` — Kategori adı (`UNIQUE`), `AmortismanYili` (`CHECK > 0`).
2. `TEDARIKCI` — `VergiNo` (`UNIQUE`), firma adı, telefon.
3. `BIRIM` — `BirimAdi` (`UNIQUE`), dahili telefon.
4. `ODA_LOKASYON` — `OdaNo`, `KatNo`, `BirimID` (`FK → BIRIM`). *(Not: `DEMIRBAS` veya `ZIMMET` içinde `OdaID` yok; yalnızca birime bağlı.)*
5. `PERSONEL` — `SicilNo` (`UNIQUE`), ad, soyad, unvan, `AktifMi` (`DEFAULT 1`), `BirimID` (`FK → BIRIM`).
6. `KULLANICI` — `KullaniciAdi` (`UNIQUE`), `Sifre` (`NVARCHAR(255)`), `Rol` (`DEFAULT 'Izleyici'`), 4 ayrı `BIT` yetki: `OkumaYetki` (`1`), `EklemeYetki` (`0`), `GuncellemeYetki` (`0`), `SilmeYetki` (`0`).
7. `DEMIRBAS` — `BarkodNo` (`UNIQUE`), `DemirbasAdi`, `MarkaModel`, `SeriNo` (`UNIQUE`), `AlimTarihi`, `AlimFiyati` (`CHECK > 0`), `Durum` (`DEFAULT 'Depoda'`, `CHECK IN ('Depoda', 'Zimmetli', 'Arizali', 'Hurda')`), `KategoriID` (`FK`), `TedarikciID` (`FK`).
8. `BAKIM_ARIZA` — `ArizaTarihi` (`DEFAULT GETDATE()`), `BitisTarihi` (`NULL` ise devam ediyor, `CHECK IS NULL OR >= ArizaTarihi`), `Maliyet` (`DEFAULT 0`, `CHECK >= 0`), `YapilanIslem`, `DemirbasID` (`FK`).
9. `ZIMMET` — `ZimmetTarihi` (`DEFAULT GETDATE()`), `IadeTarihi` (`NULL` ise aktif zimmet, `CHECK IS NULL OR >= ZimmetTarihi`), `Aciklama`, `DemirbasID` (`FK`), `PersonelID` (`FK`), `IslemYapanKullaniciID` (`FK → KULLANICI`).
10. `SILINMIS_DEMIRBAS_KAYIT` — **Kasıtlı olarak Foreign Key YOK.** Çünkü ana demirbaş silinince arşiv kaydının bağımsız yaşaması gerekir. (`NO ACTION` olsaydı demirbaş silinemezdi, `CASCADE` olsaydı arşiv de silinirdi.)

**8 Nonclustered Index:**
`Demirbas.DemirbasAdi`, `Personel.(Ad, Soyad)`, `Zimmet.DemirbasID`, `Zimmet.PersonelID`, `Demirbas.KategoriID`, `Demirbas.Durum`, `BakimAriza.DemirbasID`, `Personel.BirimID`. *(SQL Server FK oluşturunca otomatik index yapmadığı için JOIN ve silme kontrolleri hızlansın diye elle eklendi.)*

---

### Dosya 2: `02_Triggers.sql` (4 Trigger — Tümü Küme Tabanlı / Set-Based)
Döngü (`WHILE`) veya `CURSOR` kullanılmadı; aynı anda 100 satır eklense/silinse bile tek seferde hatasız çalışır.
1. **`TR_Demirbas_SilmeArsivle` (`FOR DELETE ON DEMIRBAS`):** `deleted` sanal tablosundaki satırları `SILINMIS_DEMIRBAS_KAYIT` tablosuna arşivler. `SilenKullanici` bilgisini önce `SESSION_CONTEXT('KullaniciAdi')` değerinden, yoksa SQL Server oturum adı olan `SUSER_SNAME()` fonksiyonundan alır.
2. **`TR_Zimmet_CiftZimmetEngelle` (`INSTEAD OF INSERT ON ZIMMET`):** Ekleme **tabloya yazılmadan önce** araya girer.
   - Kontrol 1: Aktif zimmeti (`IadeTarihi IS NULL`) olan demirbaşa tekrar zimmet vermeyi veya aynı toplu `INSERT` içinde aynı demirbaşı iki kere aktif zimmetlemeyi (`GROUP BY ... HAVING COUNT(*) > 1`) engeller.
   - Kontrol 2: Durumu `'Hurda'` veya `'Arizali'` olan demirbaşın zimmetlenmesini engeller.
   - Hata varsa `RAISERROR` fırlatır; geçerliyse asıl `INSERT` işlemini içeriden yapar (ardından `AFTER INSERT` trigger'ı çalışır).
3. **`TR_Zimmet_DurumGuncelle` (`AFTER INSERT, UPDATE ON ZIMMET`):** Hurda olmayan ve açık bakımı olmayan demirbaşlarda aktif zimmet varsa `Durum = 'Zimmetli'`; iade edilmiş ve başka aktif zimmet/açık bakım yoksa `Durum = 'Depoda'` yapar.
4. **`TR_Bakim_DurumGuncelle` (`AFTER INSERT, UPDATE ON BAKIM_ARIZA`):** Açık arıza (`BitisTarihi IS NULL`) varsa hurda olmayan demirbaşı `'Arizali'` yapar. Arıza kapanınca başka açık arıza kalmamışsa aktif zimmet varsa `'Zimmetli'`, yoksa `'Depoda'` durumuna döndürür.

---

### Dosya 3: `03_Stored_Procedures.sql` (5 Raporlama Stored Procedure)
1. **`SP_Rapor_PersonelZimmetAra`:** Ad, soyad, sicil no ve birime göre tüm zimmet geçmişini arar (`@Ad` hem tek ad hem `Ad + Soyad` içinde arar).
2. **`SP_Rapor_DemirbasFiltrele`:** Demirbaş adı, barkod, kategori, tedarikçi ve duruma göre filtreler; varsa aktif zimmetli personel ve birimi `LEFT JOIN` ile bağlar.
3. **`SP_Rapor_BakimMaliyet`:** Tarih aralığına göre bakım süresini (`DATEDIFF`) ve **`GROUP BY` yapmadan pencere fonksiyonlarıyla** (`SUM(Maliyet) OVER (PARTITION BY DemirbasID)` ve `SUM(Maliyet) OVER ()`) hem demirbaş toplamını hem genel toplamı tek sorguda döndürür.
4. **`SP_Rapor_BirimAmortismanOzet`:** `BIRIM`'den başlayıp `LEFT JOIN` ile aktif zimmetli demirbaşları bağlar; toplam değer, en yakın/en uzak amortisman dolum yılı, ortalama kalan yıl ve amortismanı dolan sayısını hesaplar.
5. **`SP_Rapor_SilinmisDemirbaslar`:** Arşiv tablosunu tarih aralığı ve silen kullanıcıya göre listeler. `SilinmeTarihi` `DATETIME` olduğu için bitiş günündeki saat kaybını önlemek adına `< DATEADD(DAY, 1, @BitisTarihi)` (yarı açık aralık) kullanır.

**Önemli Arama Detayı:** Tüm metin aramalarında hem `COLLATE Turkish_CI_AI` hem de `TRANSLATE(... COLLATE Turkish_CS_AS, N'çÇğĞıİöÖşŞüÜ', N'cCgGiIoOsSuU') COLLATE Latin1_General_CI_AI` birlikte kullanılmıştır. Bu sayede `yilmaz` yazınca `Yılmaz`, `sahin` yazınca `Şahin` sorunsuz eşleşir.

---

### Dosya 4: `04_Seed_Data.sql`
- FK sırasına göre ekleme yapılır ve sabit ID (`1, 2, 3`) tahmini yapılmaz; benzersiz iş anahtarları (`KategoriAdi`, `VergiNo`, `BarkodNo` vb.) değişkenlere çekilerek bağlanır.
- 3 örnek kullanıcı: `Admin / 1234`, `memur1 / 1234`, `izleyici1 / 1234`.
- 17 demirbaş eklenir, son adımda `SESSION_CONTEXT` = `'Admin'` yapılıp 2 tanesi `DELETE` ile silinir ve arşiv tetikleyicisiyle `SILINMIS_DEMIRBAS_KAYIT` tablosuna düşer.
- **Nihai kayıt sayıları:** 15 demirbaş (`8 Zimmetli, 4 Depoda, 2 Arizali, 1 Hurda`), 11 zimmet (`8 aktif, 3 iade`), 5 bakım (`3 tamamlanmış, 2 açık`), 2 silinmiş arşiv kaydı.

---

## 4. Kritik Backend ↔ Veritabanı Noktaları (Mülakat Altın Soruları)

- **`ON DELETE NO ACTION`:** Denetim izi ve geçmiş kayıtların yanlışlıkla silinmesini önler. Demirbaş silmede önce geçmiş kayıt uyarısı (`HTTP 409`), kullanıcı onaylarsa (`force=true`) geçmiş temizlenip ardından `DELETE` ile arşivleme yapılır.
- **`SESSION_CONTEXT`:** API SQL Server'a tek servis hesabıyla bağlandığı için `SUSER_SNAME()` uygulama kullanıcısını bilmez. FastAPI silmeden önce `EXEC sys.sp_set_session_context @key = N'KullaniciAdi', @value = ?;` yazar; işlem bitince `finally` bloğunda `None` ile temizler ki **connection pooling** yüzünden sonraki kullanıcıya sızmasın.
- **`ZIMMET` eklerken neden `SCOPE_IDENTITY()` / `OUTPUT INSERTED` yok?** `ZIMMET` üzerinde `INSTEAD OF INSERT` trigger olduğu için SQL Server `OUTPUT INSERTED` kullanımına izin vermez ve `SCOPE_IDENTITY()` dış kapsamda `NULL` döner. Bu yüzden aynı transaction içinde `SELECT TOP 1 ZimmetID FROM dbo.ZIMMET WHERE DemirbasID = ? AND PersonelID = ? ORDER BY ZimmetID DESC;` kullanılır.
- **SQL Injection Koruması:** Tüm kullanıcı girdileri `?` parametreli sorgu ile gider. Dinamik tablo/sütun adlarında allow-list ve regex doğrulaması vardır.
- **Kimlik Doğrulama & Bilinen Geliştirme Alanı:** JWT (HS256) kullanılır ama `get_current_user` her istekte güncel yetkileri `dbo.KULLANICI`'dan tekrar okur (admin yetkiyi değiştirince anında yansır). Şifreler demo/ödev kapsamında şu an veritabanında düz metin tutulup `hmac.compare_digest` ile karşılaştırılıyor; üretim ortamında `bcrypt`/`Argon2` ile tuzlanarak hash'lenmesi gerekir.
- **Toplu Import/Export (`.txt`, `.csv`, `.xlsx`):** Satır bazlı `commit` / `rollback` uygulanır. 10 satırlık dosyada 5. satır hatalıysa sadece 5. satır geri alınır, diğer 9 geçerli satır yazılır.
- **PDF Raporlar:** ReportLab varsayılan fontunda Türkçe karakter bozulduğu için Windows `arial.ttf`/`tahoma.ttf` fontları `TTFont` ile kaydedilir.
- **`BACKUP` ve `RESTORE`:**
  - `autocommit=True` şarttır (SQL Server transaction içinde backup/restore yaptırmaz).
  - `RESTORE` sırasında `database="master"` bağlantısı açılır (üzerinde olduğun veritabanını ezemezsin).
  - `ALTER DATABASE ... SET SINGLE_USER WITH ROLLBACK IMMEDIATE` ile diğer bağlantılar kesilir; `finally` bloğunda hata olsa bile **`SET MULTI_USER`** çalıştırılarak veritabanının kilitli kalması önlenir.
  - Yedek klasöründe (`C:\SQLBackups`) SQL Server servis hesabının (`NT SERVICE\MSSQL$SQLEXPRESS`) NTFS yazma/okuma izni olmalıdır.

---

## 5. Ben Sana SQL Kodu Verdiğimde Nasıl Özetlemelisin?

Şimdi ben sana proje içindeki SQL kodlarını tek tek göndereceğim. Her kodu aldığımda bana şunları **sesli dinlemeye uygun şekilde** ver:
1. Bu dosyanın büyük resimdeki rolü (2 cümle).
2. Her önemli bloğun mantığı ve *"neden bu yöntem/veri tipi/kısıtlama seçilmiş?"* açıklaması.
3. Mülakatta hocanın sorabileceği en kritik 2 *"Değişiklik / Ya şöyle olsaydı?"* sorusu ve kısa, net cevabı.
4. En sonda tek cümlelik akılda kalıcı özet.
