# Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi — Kurulum ve DVD Teslim Rehberi

Bu rehber; projenin başka bir bilgisayarda veya sunum/mülakat gününde **5 dakikada sıfırdan ayağa kaldırılmasını**, 2 dakikalık canlı demo akışını ve **DVD teslimi / ödev raporu** kontrol listesini adım adım açıklar.

---

## 1. Başka Bir Bilgisayarda / Sunum Günü 5 Dakikada Kurulum Rehberi

### 1.1. Ön Koşullar
Hedef Windows bilgisayarda aşağıdaki yazılımların kurulu olması gerekir:
- **İşletim Sistemi:** Windows 10 / Windows 11
- **Veritabanı Sunucusu:** Microsoft SQL Server 2022 / 2025 Express (`.\SQLEXPRESS`) veya Standart/Developer sürümü
- **Komut Satırı ve Sürücü:** `sqlcmd` ve **ODBC Driver 18 for SQL Server** (veya ODBC Driver 17 for SQL Server)
- **Tek Dosya `.EXE` Seçeneği (En Kolay):** **`KamuDemirbasTakip.exe`** ile çalıştırıldığında hedef bilgisayarda **ne Python ne de Node.js kurulu olmasına gerek yoktur!** Çift tıklandığında SQL Server'ı otomatik bulur, veritabanı yoksa `01..04` betiklerini otomatik kurar ve tarayıcıda `http://localhost:8000` adresini açar.
- **Python *(Kaynak koddan çalıştırmak için)*:** Python 3.11+ *(Python 3.14 ile doğrulandı)*
- **Node.js *(İsteğe Bağlı — sadece frontend geliştirme için)*:** Node.js 18+ ve npm *(Hazır derlenmiş `frontend\dist` klasörü mevcutsa hedef bilgisayarda Node.js kurulu olmasa dahi uygulama doğrudan `http://localhost:8000` adresinden çalışır)*

---

### 1.2. Adım 1 — Veritabanı Kurulumu (`database/`)

> **Temiz Kurulum Uyarısı:** Hedef makinede daha önce oluşturulmuş eski bir `KamuDemirbasDB` veritabanı varsa mevcut verileri silip sıfırdan kurmak için önce aşağıdaki komutu SSMS veya `sqlcmd` ile çalıştırınız:
> ```sql
> ALTER DATABASE KamuDemirbasDB SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
> DROP DATABASE KamuDemirbasDB;
> ```

PowerShell'de `database` klasörüne geçip 4 SQL betiğini **tam olarak aşağıdaki sırayla** çalıştırın (`-f 65001` parametresi UTF-8 Türkçe karakterlerin bozulmamasını, `-b` parametresi hata olursa durmasını, `-C` sunucu sertifikasına güvenilmesini sağlar):

```powershell
cd database

sqlcmd -S ".\SQLEXPRESS" -E -C -b -f 65001 -i 01_Create_Database_And_Tables.sql
sqlcmd -S ".\SQLEXPRESS" -E -C -b -f 65001 -i 02_Triggers.sql
sqlcmd -S ".\SQLEXPRESS" -E -C -b -f 65001 -i 03_Stored_Procedures.sql
sqlcmd -S ".\SQLEXPRESS" -E -C -b -f 65001 -i 04_Seed_Data.sql
```

*(Alternatif olarak aynı 4 dosyayı sırayla SQL Server Management Studio (SSMS) içinde açıp `Execute` / `F5` ile çalıştırabilirsiniz. Eğer SQL Server Authentication kullanıyorsanız `-E` yerine `-U sa -P <Sifreniz>` yazın.)*

---

### 1.3. Adım 2 — Yedekleme Klasörü Yetkisi (`C:\SQLBackups`)

SQL Server'ın arayüzdeki **"Yedekle"** (`BACKUP DATABASE`) ve **"Yedekten Dön"** (`RESTORE DATABASE`) işlemlerini yürütebilmesi için yedekleme klasörüne SQL Server hizmet hesabının tam erişim izni olmalıdır.

**Yönetici olarak açılmış PowerShell** penceresinde şu komutları çalıştırın:

```powershell
New-Item -ItemType Directory -Force -Path "C:\SQLBackups"
icacls "C:\SQLBackups" /grant "NT SERVICE\MSSQL$SQLEXPRESS:(OI)(CI)F" /T
```

*(Varsayılan SQL Server örneği kullanıyorsanız servis hesabı olarak `NT SERVICE\MSSQLSERVER` yazınız.)*

---

### 1.4. Adım 3 — Backend API Başlatma (`backend/`)

1. Sanal ortam oluşturun, etkinleştirin ve bağımlılıkları kurun:
   ```powershell
   cd backend
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```
2. `backend\.env` dosyasını kontrol edin (gerekirse `.env.example` dosyasını referans alın):
   - `DB_DRIVER=ODBC Driver 18 for SQL Server` *(veya Driver 17)*
   - `DB_SERVER=.\SQLEXPRESS`
   - `DB_DATABASE=KamuDemirbasDB`
   - `DB_TRUSTED_CONNECTION=yes` *(SQL Authentication kullanılacaksa `no` yapıp `DB_USERNAME` ve `DB_PASSWORD` doldurulur)*
   - `BACKUP_DIR=C:\SQLBackups`
3. FastAPI sunucusunu başlatın:
   ```powershell
   uvicorn main:app --reload --port 8000
   ```
4. Tarayıcıdan doğrulayın:
   - Sağlık Kontrolü: `http://localhost:8000/api/health` → `{"status":"ok","veritabani":"KamuDemirbasDB","sunucu":"..."}`
   - Swagger API Dokümantasyonu: `http://localhost:8000/docs`

---

### 1.5. Adım 4 — Frontend Arayüz Başlatma (`frontend/`)

Yeni bir PowerShell penceresi açın (backend çalışır durumda kalmalıdır):

> **Not (Node.js Yoksa):** Hedef bilgisayarda Node.js kurulu değilse bu adımı tamamen atlayabilirsiniz! `frontend\dist` hazır derlemesi sayesinde tarayıcıdan doğrudan **`http://localhost:8000`** adresini açarak tüm arayüzü kullanabilirsiniz.

```powershell
cd frontend
npm install
npm run dev
```

Tarayıcıda **`http://localhost:5173`** adresini açın.

**Hazır Kullanıcı Hesapları (`04_Seed_Data.sql` ile yüklenen):**

| Kullanıcı Adı | Şifre | Rol | Yetkiler |
| :--- | :--- | :--- | :--- |
| `Admin` | `1234` | Admin | Okuma, Ekleme, Güncelleme, Silme + Kullanıcı & Yedekleme |
| `memur1` | `1234` | Personel | Okuma ve Ekleme (Güncelleme ve Silme pasif) |
| `izleyici1` | `1234` | Izleyici | Yalnızca Okuma (Ekleme, Güncelleme ve Silme pasif) |

---

### 1.6. Adım 5 — Mülakat / Sunum Günü 2 Dakikalık Canlı Demo Akışı

Hocaya ödevdeki tüm gereksinimleri kısa sürede eksiksiz göstermek için şu sırayı izleyin:

1. **Giriş ve Ana Panel (`Admin` / `1234`):**
   - `Admin` ile giriş yapın; üst çubuktaki 4 yetki rozetini (`Okuma`, `Ekleme`, `Güncelleme`, `Silme`) ve Ana Panel'deki 15 demirbaş durum kartını (`8 Zimmetli, 4 Depoda, 2 Arizali, 1 Hurda`) gösterin.
2. **Demirbaş Yönetimi ve Çift Aşamalı Silme Arşivi:**
   - **Demirbaş Yönetimi** ekranında arama/filtreleme yapın.
   - Bir demirbaşı (ör. geçmiş kaydı olan `DMB-2020-0009`) silmeyi deneyin: ilk `TR_Demirbas_SilmeArsivle` uyarısını, ardından `HTTP 409` üzerine açılan ikinci onay (`force=true`) penceresini onaylayın; kaydın silindiğini ve **Raporlar Merkezi → Silinmiş Demirbaş Arşivi** sekmesine `SilenKullanici = Admin` olarak düştüğünü gösterin.
3. **Zimmet İşlemleri ve Tetikleyici (Trigger) Kanıtı:**
   - **Zimmet İşlemleri → Yeni Zimmet Ver** ekranında zaten `[Zimmetli]` veya `[Arizali]`/`[Hurda]` durumundaki bir demirbaşı seçin.
   - Modal içinde kırmızı **`Veritabanı Tetikleyici Uyarısı`** kutusunda `TR_Zimmet_CiftZimmetEngelle` `RAISERROR` mesajının göründüğünü gösterin.
   - Ardından `[Depoda]` olan bir demirbaşı zimmetleyip durumunun otomatik `Zimmetli` olduğunu, sonrasında **İade Al** ile tekrar `Depoda` durumuna döndüğünü gösterin.
4. **Bakım / Arıza Takibi:**
   - **Bakım / Arıza Takibi** ekranında açık bir arızayı **Bakımı Kapat** ile kapatıp `TR_Bakim_DurumGuncelle` tetikleyicisinin demirbaş durumunu otomatik geri aldığını gösterin.
5. **Raporlar Merkezi (Stored Procedures + PDF / Excel):**
   - 5 sekmeyi (`Personel Zimmet Arama`, `Demirbaş Filtreleme`, `Bakım Maliyet Analizi`, `Birim Amortisman Özeti`, `Silinmiş Demirbaş Arşivi`) kısaca gezdirin; filtre uygulayıp **PDF Olarak İndir** ve **Excel (.xlsx) Olarak İndir** butonlarıyla indirilen Türkçe raporları açın.
6. **Toplu TXT / CSV / Excel Import & Export:**
   - **Veri Import / Export** sayfasında `database\ornek_import_demirbas.csv` (veya `.txt` / `.xlsx`) dosyasını yükleyip **Veritabanına İçe Aktar** butonuna basın; `eklenen_sayisi: 3` sonucunu ve yeni kayıtların Demirbaş Yönetimi'ne kalıcı eklendiğini gösterin.
7. **Admin Yetki Yönetimi ve Kısıtlı Kullanıcı Testi:**
   - **Kullanıcı & Yetki Yönetimi** sayfasında checkbox ile anlık yetki değişikliği yapın.
   - **Çıkış Yap** diyerek `izleyici1` / `1234` (veya `memur1` / `1234`) ile giriş yapın; sol menüde Admin modüllerinin gizlendiğini ve yetkisiz Ekle/Düzenle/Sil butonlarının `disabled` olduğunu gösterin.
8. **Veritabanı Yedekle / Dön (`Admin`):**
   - Tekrar `Admin` ile giriş yapıp **Veritabanı Yedekle / Dön** ekranında **Yedekle** ile `.bak` dosyası oluşturun; gerekirse **Yedekten Dön** onay penceresiyle geri yüklemeyi gösterin.

---

### 1.7. Sık Karşılaşılan Kurulum Sorunları ve Çözümleri

| Sorun | Nedeni | Çözüm |
| :--- | :--- | :--- |
| `Data source name not found` / ODBC sürücü hatası | Makinede ODBC Driver 18 yerine 17 yüklü | `backend\.env` içinde `DB_DRIVER=ODBC Driver 17 for SQL Server` yapın (gerekirse `DB_ENCRYPT=no`). |
| `.\.venv\Scripts\Activate.ps1 cannot be loaded` | PowerShell betik çalıştırma politikası (`ExecutionPolicy`) kısıtlı | Aynı PowerShell oturumunda `Set-ExecutionPolicy -Scope Process Bypass` çalıştırıp tekrar deneyin. |
| Yedeklemede `Access is denied` / `Cannot open backup device` | SQL Server servis hesabının `C:\SQLBackups` yazma izni yok | Yönetici PowerShell ile `icacls "C:\SQLBackups" /grant "NT SERVICE\MSSQL$SQLEXPRESS:(OI)(CI)F" /T` komutunu çalıştırın. |
| `Address already in use` (`8000` veya `5173`) | Önceki bir sunucu süreci veya başka uygulama portu kullanıyor | Portu kullanan eski terminali kapatın ya da farklı port (`--port 8001` / `--port 5174`) kullanın. |
| `Login failed` / Windows Auth bağlantı hatası | SQL Server örneği farklı isimle kurulu (`MSSQLSERVER` vb.) | `backend\.env` içindeki `DB_SERVER` değerini `localhost` veya `(localdb)\MSSQLLocalDB` olarak güncelleyin. |

---

## 2. DVD Teslimi Klasör Düzeni ve Ödev Raporu Kontrol Listesi (Ödev Madde 10–14)

### 2.1. DVD Klasör Ağacı

DVD kök dizini aşağıdaki sade ve düzenli yapıda hazırlanmalıdır:

```text
KamuDemirbasTakip_DVD/
├── KamuDemirbasTakip.exe   (Python ve Node.js gerektirmeyen tek tıkla çalıştırılabilir paket)
├── kurulum.bat
├── kurulum.ps1
├── baslat.bat
├── exe_olustur.bat
├── exe_olustur.ps1
├── KamuDemirbasTakip.spec
├── README.md
├── database/
│   ├── 01_Create_Database_And_Tables.sql
│   ├── 02_Triggers.sql
│   ├── 03_Stored_Procedures.sql
│   ├── 04_Seed_Data.sql
│   ├── ornek_import_demirbas.csv
│   ├── ornek_import_demirbas.txt
│   └── ornek_import_demirbas.xlsx
├── backend/
│   ├── main.py
│   ├── exe_launcher.py
│   ├── db.py
│   ├── auth.py
│   ├── requirements.txt
│   ├── .env.example        (NOT: kendi makinenize ozel .env dosyasini DVD'ye koymayiniz)
│   ├── README.md
│   └── routers/
│       ├── __init__.py
│       ├── auth_router.py
│       ├── kullanici_router.py
│       ├── crud_router.py
│       ├── rapor_router.py
│       ├── import_export_router.py
│       └── backup_router.py
├── frontend/
│   ├── package.json
│   ├── vite.config.js
│   ├── tailwind.config.js
│   ├── postcss.config.js
│   ├── index.html
│   ├── .env.example
│   ├── README.md
│   ├── dist/               (Node.js olmayan bilgisayarlarda doğrudan çalışması için ~400 KB hazır derleme)
│   └── src/
│       ├── main.jsx
│       ├── App.jsx
│       ├── index.css
│       ├── services/api.js
│       ├── context/ (AuthContext.jsx, ToastContext.jsx)
│       ├── components/ (Layout.jsx, StatusBadge.jsx, ConfirmModal.jsx)
│       └── pages/ (11 adet sayfa bileşeni)
├── docs/
│   ├── ER_DIYAGRAMI_VE_VERITABANI_SEMASI.md
│   ├── MULAKAT_VE_SQL_REHBERI.md
│   └── KURULUM_VE_DVD_TESLIM_REHBERI.md
└── rapor/
    └── Proje_Odev_Raporu.pdf   (veya .docx - basılı raporun dijital kopyası)
```

---

### 2.2. DVD'ye Kopyalanmaması Gereken Ağır / Geçici Klasörler

DVD yazımından önce aşağıdaki klasörleri **kesinlikle hariç tutun**:

- `backend\.env` ve `frontend\.env` *(makineye özel SQL Server ayarları içerir; teslimde yalnızca `.env.example` dosyaları bırakılmalıdır)*
- `backend\.venv\` *(Python sanal ortamı — yüzlerce MB yer kaplar ve makineye özel ikili dosyalar içerir; hedef bilgisayarda `pip install -r requirements.txt` ile yeniden kurulur)*
- `backend\__pycache__\` ve `backend\routers\__pycache__\` *(otomatik derlenen geçici `.pyc` dosyaları)*
- `frontend\node_modules\` *(binlerce küçük dosya nedeniyle DVD yazımını çok yavaşlatır/bozabilir; kesinlikle hariç tutulmalıdır)*
- **İpucu (`frontend\dist\`):** Yaklaşık 400 KB boyutundaki `frontend\dist\` klasörünü DVD'de **tutmanız önerilir**; böylece hocanın bilgisayarında Node.js yüklü olmasa bile uygulama doğrudan FastAPI (`http://localhost:8000`) üzerinden tek tıkla açılır.

---

### 2.3. Ödev Raporuna Eklenecek Görseller ve Bölümler (Ödev Madde 10 Tam Listesi)

Teslim edilecek yazılı proje raporunda aşağıdaki bölümlerin ve ekran görüntülerinin eksiksiz yer aldığından emin olun:

1. **ER Diyagramı ve SSMS Database Diagram Ekran Görüntüsü:** 10 tablo arasındaki tüm ilişkileri (`PK`/`FK`) net gösteren SSMS diyagram çıktısı.
2. **10 Tablonun Yapısı ve Kısıt Açıklamaları:** `PK_`, `FK_` (`ON DELETE NO ACTION`), `CK_` (6 adet CHECK), `UQ_` (UNIQUE), `DF_` (DEFAULT) ve `IX_` (8 adet NONCLUSTERED INDEX) tanımları ve amaçları.
3. **4 Trigger Kodu ve Çalışma Kanıtları:** `TR_Demirbas_SilmeArsivle`, `TR_Zimmet_DurumGuncelle`, `TR_Zimmet_CiftZimmetEngelle`, `TR_Bakim_DurumGuncelle` kodları ile birlikte çift zimmet engeli hata uyarısı, otomatik durum değişimi ve silme arşivi ekran görüntüleri.
4. **5 Stored Procedure Kodu ve Rapor Çıktıları:** 5 adet `SP_Rapor_*` yordamının T-SQL kodları, 5 rapor sekmesinin arayüz ekran görüntüleri ve dışa aktarılmış PDF / Excel örnek çıktı görselleri.
5. **Giriş Ekranı, Kullanıcı Yönetimi ve RBAC Kanıtları:** Giriş ekranı, `Admin` kullanıcısı ile **Kullanıcı & Yetki Yönetimi** ekranı ve kısıtlı kullanıcı (`memur1` veya `izleyici1`) ile giriş yapıldığında pasif (`disabled`) butonların ve gizli Admin menülerinin ekran görüntüsü.
6. **Demirbaş Silme ve `SILINMIS_DEMIRBAS_KAYIT` Arşivi:** Demirbaş silme onay modalı ve silme sonrasında `SILINMIS_DEMIRBAS_KAYIT` tablosunun SSMS / Raporlar Merkezi ekran görüntüsü.
7. **CSV / Excel Import-Export Kanıtları:** **Veri Import / Export** ekranı, örnek dosya yükleme sonucu (`eklenen_sayisi`) ve kayıtların SQL Server `dbo.DEMIRBAS` tablosuna gerçekten yazıldığının SSMS / arayüz kanıtı.
8. **Yedekle ve Yedekten Dön Ekranları + `.bak` Dosyası Kanıtı:** **Veritabanı Yedekle / Dön** ekran görüntüleri, geri yükleme onay penceresi ve `C:\SQLBackups` klasöründe oluşan `.bak` dosyasının ekran görüntüsü.

---

### 2.4. Teslim Öncesi Son Kontrol Listesi

- [ ] DVD yazdırıldıktan sonra **farklı bir sürücüde veya başka bir bilgisayarda** tüm klasörlerin eksiksiz açılıp okunabildiği test edildi.
- [ ] DVD içinde `.venv`, `node_modules` ve `__pycache__` klasörlerinin bulunmadığı, hafif `frontend\dist` derlemesinin ise hazır olduğu doğrulandı.
- [ ] `database\01..04` betikleri temiz bir veritabanında sırayla hatasız çalıştırılıp doğrulandı.
- [ ] `rapor/` klasörüne basılı teslim edilecek raporun güncel PDF/Word kopyası eklendi.
- [ ] Tüm grup üyeleri hem SQL Server nesnelerini (`01..04`) hem de FastAPI (`backend/`) ve React (`frontend/`) akışlarını anlatabilecek şekilde pratik yaptı.
