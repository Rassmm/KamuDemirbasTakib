# Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi (`KamuDemirbasDB`)

Kamu kurumları için geliştirilmiş; **Microsoft SQL Server**, **Python FastAPI (`pyodbc` — ORM kullanılmadan saf T-SQL)** ve **React (Vite + Tailwind CSS)** tabanlı kurumsal demirbaş, zimmet, bakım/arıza ve amortisman takip sistemidir.

### Öne Çıkan Mimari Özellikler
- **Zero-ORM / Saf T-SQL (`pyodbc`):** Tüm veritabanı sorguları `?` parametreli saf T-SQL ile yazılmıştır (SQLAlchemy veya benzeri ORM kullanılmamıştır).
- **10 Tablo / 58 Sütun ER Şeması:** `PK_`, `FK_` (`ON DELETE NO ACTION`), `UQ_`, `CK_` (6 adet `CHECK`), `DF_` ve `IX_` (8 adet `NONCLUSTERED INDEX`) standartlarıyla tam uyumlu yapı.
- **4 Küme Tabanlı (Set-Based) Trigger (`FOR` / `AFTER` ve `INSTEAD OF`):**
  - `TR_Zimmet_CiftZimmetEngelle` (`INSTEAD OF INSERT`) — aktif zimmetli, arızalı veya hurda demirbaşın tekrar zimmetlenmesini veritabanı seviyesinde engeller.
  - `TR_Zimmet_DurumGuncelle` (`AFTER INSERT, UPDATE`) — zimmet verme ve iade işlemlerinde demirbaş durumunu (açık bakım kaydını da gözeterek) otomatik (`Zimmetli` / `Depoda`) günceller.
  - `TR_Bakim_DurumGuncelle` (`AFTER INSERT, UPDATE`) — açık bakımda `Arizali`, bakım kapatıldığında `Zimmetli` / `Depoda` durumuna döndürür.
  - `TR_Demirbas_SilmeArsivle` (`FOR DELETE`) — `SESSION_CONTEXT(N'KullaniciAdi')` ile silen uygulama kullanıcısını `SILINMIS_DEMIRBAS_KAYIT` tablosuna arşivler.
- **5 Parametreli Stored Procedure + Türkçe PDF/Excel Raporlar:** Hem `COLLATE Turkish_CI_AI` hem `TRANSLATE` destekli (Türkçe ve ASCII harf duyarsız) 5 rapor saklı yordamı ve filtrelenmiş aktif raporları **PDF** (`ReportLab`) / **Excel** (`OpenPyXL`) olarak indirme.
- **Toplu TXT / CSV / Excel İçe & Dışa Aktarım:** Satır bazlı `commit`/`rollback` ile kalıcı TXT/CSV/XLSX aktarımı.
- **Dinamik RBAC Yetki Yönetimi ve Veritabanı Yedekle / Dön:** `Admin` panelinden anlık Okuma/Ekleme/Güncelleme/Silme yetkisi düzenleme ve `.bak` dosyası üzerinden `BACKUP DATABASE` / `RESTORE DATABASE`.
- **Taşınabilir Tek Dosya `.EXE` & Sıfır Node.js Desteği:** Python ve Node.js kurulu olmayan bilgisayarlarda doğrudan çift tıklamayla çalışan **`KamuDemirbasTakip.exe`** paketi ve FastAPI üzerinden gömülü `frontend/dist` sunumu.

---

## 1. Kurulması Gereken Programlar (Ön Koşullar)

Projeyi ilk kez çalıştıracak bilgisayarda aşağıdaki programların kurulu olması gerekir:

| Program | Zorunluluk | İndirme Linki | Kritik Kurulum Uyarısı |
| :--- | :--- | :--- | :--- |
| **Microsoft SQL Server Express (2022 / 2025)** | Zorunlu | [SQL Server Downloads](https://www.microsoft.com/en-us/sql-server/sql-server-downloads) | Kurulumda **Basic** seçimi yeterlidir (`.\SQLEXPRESS` örneği kurulur). İsteğe bağlı görsel yönetim için [SSMS](https://aka.ms/ssmsfullsetup) kurulabilir. |
| **Microsoft ODBC Driver 18 for SQL Server** *(veya 17)* | Zorunlu | [ODBC Driver İndir](https://learn.microsoft.com/sql/connect/odbc/download-odbc-driver-for-sql-server) | FastAPI `pyodbc` bağlantısı için gereklidir (Driver 18 veya 17 ikisinden biri yeterlidir). |
| **Python 3.11+** | İsteğe Bağlı *(Kaynak kod için)* | [python.org/downloads](https://www.python.org/downloads/) | Hazır **`KamuDemirbasTakip.exe`** ile çalıştıracaksanız **Python kurmanıza gerek yoktur!** Kaynak koddan çalıştıracaksanız **"Add python.exe to PATH"** işaretleyin. |
| **Node.js (LTS 18+)** | İsteğe Bağlı *(Geliştirme için)* | [nodejs.org](https://nodejs.org/) | Hazır `KamuDemirbasTakip.exe` veya `frontend/dist` mevcutsa **Node.js kurulu olmasa bile** arayüz doğrudan `http://localhost:8000` üzerinden çalışır. |
| **Git** | İsteğe Bağlı | [git-scm.com/downloads](https://git-scm.com/downloads) | Git yoksa projeyi GitHub üzerinden **Download ZIP** ile indirebilirsiniz. |

---

## 2. Projeyi Bilgisayara İndirme

### Yöntem A — Git ile İndirme
```powershell
git clone https://github.com/Rassmm/KamuDemirbasTakin.git
cd KamuDemirbasTakin
```

### Yöntem B — ZIP Olarak İndirme (Git Yoksa)
1. GitHub depo sayfasında yeşil **`<> Code`** butonuna tıklayıp **`Download ZIP`** seçin.
2. İndirilen `.zip` dosyasına sağ tıklayıp **"Tümünü Ayıkla... (Extract All)"** diyerek normal bir klasöre çıkartın.
> **ÖNEMLİ UYARI:** ZIP dosyasının içinden çıkarmadan doğrudan `.bat` veya `.ps1` dosyalarını çalıştırmayın! Önce mutlaka klasöre çıkartın.

---

## 3. Hızlı Kurulum ve Başlatma — Çift Tıkla (Önerilen En Kolay Yol)

### Seçenek 0 — Tek Dosya Taşınabilir `.EXE` ile Çalıştırma (`KamuDemirbasTakip.exe` — Python & Node.js Gerektirmez!)
Hedef bilgisayarda yalnızca **SQL Server** ve **ODBC Driver (18 veya 17)** kuruluysa, Python veya Node.js kurmadan doğrudan **`KamuDemirbasTakip.exe`** dosyasına çift tıklayabilirsiniz *(ilk çalıştırmada `C:\SQLBackups` yedekleme klasörü yetkisini otomatik tanımlayabilmesi için sağ tıklayıp **"Yönetici olarak çalıştır"** seçilmesi önerilir)*:
- Sistemdeki ODBC sürücüsünü ve çalışan SQL Server örneğini (`.\SQLEXPRESS`, `localhost`, `LocalDB` vb.) otomatik algılar.
- `KamuDemirbasDB` veritabanı henüz kurulmamışsa içindeki gömülü `01..04` SQL betikleriyle veritabanını otomatik kurar.
- Backend API + gömülü React arayüzünü tek porttan (`http://localhost:8000`) başlatır ve tarayıcıyı otomatik açar.
- *(Kaynak kodda değişiklik yaptıktan sonra `.exe` dosyasını yeniden üretmek için `exe_olustur.bat` dosyasına çift tıklamanız yeterlidir.)*

### Seçenek 1 — Kaynak Koddan Otomatik Kurulum (`kurulum.bat` + `baslat.bat`)

#### Adım 1 — Tek Seferlik Kurulum (`kurulum.bat`)
1. Klasör içindeki **`kurulum.bat`** dosyasına sağ tıklayıp **"Yönetici olarak çalıştır"** seçeneğine tıklayın *(Yönetici yetkisi, `C:\SQLBackups` klasörüne SQL Server yedekleme izni verebilmek için önerilir).*
2. `kurulum.bat` arka planda şu adımları otomatik gerçekleştirir:
   - Python (`3.10+`) sürümünü doğrular; Node.js (`18+`) kuruluysa algılar, kurulu değilse hazır `frontend\dist` statik arayüz moduna geçer.
   - `backend\.venv` sanal ortamını oluşturur ve `requirements.txt` paketlerini kurar.
   - Sistemdeki ODBC Driver 18 / 17 sürücüsünü ve çalışan SQL Server örneğini (`.\SQLEXPRESS`, `localhost`, `(localdb)\MSSQLLocalDB` vb.) otomatik algılar; bağlantı testiyle `backend\.env` ve `frontend\.env` dosyalarını oluşturur.
   - `KamuDemirbasDB` veritabanını (`01..04` SQL betiklerini) `pyodbc` ile kurar ve tablo/trigger/SP/kayıt sayılarını doğrular *(mevcut veritabanı varsa sıfırlayıp sıfırlamayacağınızı sorar).*
   - `C:\SQLBackups` klasörünü oluşturup SQL Server hizmet hesabına (`NT SERVICE\MSSQL$SQLEXPRESS` veya `MSSQLSERVER`) NTFS yetkisi tanımlar.
   - Node.js mevcutsa `frontend` klasöründe `npm install` çalıştırır *(Node.js yoksa hazır `frontend\dist` kullanılır).*

*(PowerShell üzerinden doğrudan çalıştırmak isterseniz: `powershell -NoProfile -ExecutionPolicy Bypass -File .\kurulum.ps1`)*

#### Adım 2 — Uygulamayı Başlatma (`baslat.bat`)
1. Kurulum tamamlandıktan sonra **`baslat.bat`** dosyasına çift tıklayın.
2. Node.js ve `frontend\node_modules` mevcutsa Backend (`http://localhost:8000`) + Frontend (`http://localhost:5173`) açılır; **Node.js kurulu değilse** hazır arayüz doğrudan FastAPI üzerinden **`http://localhost:8000`** adresinde otomatik açılır.
3. Sistemi kapatmak için açılan terminal pencerelerini kapatmanız yeterlidir.

---

## 4. Manuel Kurulum ve Başlatma (Adım Adım Komutlarla)

Kurulumu otomatik betik yerine kendi elinizle adım adım yapmak isterseniz aşağıdaki sırayı izleyin.

### 4.1. Veritabanı Kurulumu (`database/`)

#### Seçenek A — SSMS (SQL Server Management Studio) ile
SSMS ile SQL Server'a bağlanıp aşağıdaki 4 dosyayı **sırayla** açın ve her birini **`Execute` (`F5`)** ile çalıştırın:
1. `database\01_Create_Database_And_Tables.sql`
2. `database\02_Triggers.sql`
3. `database\03_Stored_Procedures.sql`
4. `database\04_Seed_Data.sql`

#### Seçenek B — `sqlcmd` Komut Satırı ile
```powershell
cd database
sqlcmd -S ".\SQLEXPRESS" -E -C -b -f 65001 -i 01_Create_Database_And_Tables.sql
sqlcmd -S ".\SQLEXPRESS" -E -C -b -f 65001 -i 02_Triggers.sql
sqlcmd -S ".\SQLEXPRESS" -E -C -b -f 65001 -i 03_Stored_Procedures.sql
sqlcmd -S ".\SQLEXPRESS" -E -C -b -f 65001 -i 04_Seed_Data.sql
```
- **Eski `sqlcmd` sürümü notu:** Eğer `-C` parametresi tanınmıyor hatası alırsanız komutlardan `-C` bayrağını kaldırarak çalıştırın.
- **SQL Server Authentication kullanıyorsanız:** `-E` yerine `-U sa -P <Sifreniz>` yazın.

### 4.2. Yedekleme Klasörü Yetkilendirmesi (`C:\SQLBackups`)
**Yönetici olarak açılmış PowerShell** penceresinde çalıştırın:
```powershell
New-Item -ItemType Directory -Force -Path "C:\SQLBackups"

# SQLEXPRESS kurulumu için:
icacls "C:\SQLBackups" /grant "NT SERVICE\MSSQL$SQLEXPRESS:(OI)(CI)F" /T

# Varsayılan örnek (localhost / MSSQLSERVER) kurulumu için:
# icacls "C:\SQLBackups" /grant "NT SERVICE\MSSQLSERVER:(OI)(CI)F" /T
```

### 4.3. Backend Kurulumu ve Çalıştırma (`backend/`)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
Copy-Item .env.example .env
```
`backend\.env` dosyasını açıp ortamınıza göre kontrol edin:
- `DB_SERVER=.\SQLEXPRESS` *(varsayılan örnekse `localhost`)*
- `DB_DRIVER=ODBC Driver 18 for SQL Server` *(veya `ODBC Driver 17 for SQL Server` — Driver 17 için `DB_ENCRYPT=no` yapabilirsiniz)*
- **Windows Auth:** `DB_TRUSTED_CONNECTION=yes` | **SQL Auth:** `DB_TRUSTED_CONNECTION=no`, `DB_USERNAME=sa`, `DB_PASSWORD=...`

Backend sunucusunu başlatın:
```powershell
.\.venv\Scripts\uvicorn.exe main:app --reload --port 8000
```
- **Doğrudan Kullanım (Node.js Olmadan):** `frontend/dist` derlemesi hazır olduğu için tarayıcıda doğrudan **`http://localhost:8000`** adresini açarak tüm uygulamayı kullanabilirsiniz.
- **API Doğrulama:** `http://localhost:8000/api/health` (`"status": "ok"`) ve `http://localhost:8000/docs`

### 4.4. Frontend Geliştirme Sunucusu (`frontend/` — İsteğe Bağlı)
Arayüz kaynak kodunda geliştirme yapacaksanız, backend çalışır durumdayken **yeni (ikinci) bir PowerShell penceresi** açın:
```powershell
cd frontend
Copy-Item .env.example .env
npm install
npm run dev
```
Tarayıcıda **`http://localhost:5173`** adresini açın.

### 4.5. Ertesi Gün / Bilgisayarı Yeniden Açınca Nasıl Başlatırım?
İlk kurulum yapıldıktan sonra **kurulum adımlarını (`kurulum.bat`, `pip install`, `npm install`, SQL betikleri) tekrar ETMEYİN.**
- **En kolay yol:** Doğrudan **`KamuDemirbasTakip.exe`** veya **`baslat.bat`** dosyasına çift tıklayın.
- **Manuel yol:**
  - Tek port (`backend/`): `.\.venv\Scripts\uvicorn.exe main:app --reload --port 8000` → `http://localhost:8000`
  - Geliştirme modu (`frontend/`): `npm run dev` → `http://localhost:5173`

---

## 5. Hazır Giriş Hesapları (`04_Seed_Data.sql`)

| Kullanıcı Adı | Şifre | Rol | Yetkiler |
| :--- | :--- | :--- | :--- |
| `Admin` | `1234` | `Admin` | Tam yetki (Okuma, Ekleme, Güncelleme, Silme + Kullanıcı Yönetimi + Yedekle / Yedekten Dön) |
| `memur1` | `1234` | `Personel` | Okuma ve Ekleme yetkisi (Güncelleme, Silme ve Admin sayfaları kapalı) |
| `izleyici1` | `1234` | `Izleyici` | Yalnızca Okuma yetkisi (tüm Ekle, Düzenle, Sil butonları pasif) |

---

## 6. Sık Karşılaşılan Hatalar ve Çözümleri

| Hata / Durum | Nedeni | Çözüm |
| :--- | :--- | :--- |
| `Data source name not found` / ODBC sürücü hatası | Sistemde Driver 18 yerine ODBC Driver 17 kurulu | `backend\.env` içinde `DB_DRIVER=ODBC Driver 17 for SQL Server` yapın (gerekirse `DB_ENCRYPT=no`). |
| `Login failed` veya sunucuya bağlanılamadı | Yanlış `DB_SERVER` adı | `backend\.env` içinde `.\SQLEXPRESS`, `localhost`, `.` veya `(localdb)\MSSQLLocalDB` değerlerinden kurulu olanı yazın; `services.msc` üzerinden SQL Server'ın çalıştığını doğrulayın. |
| `python` bulunamadı veya Microsoft Store açılıyor | Kurulumda PATH eklenmemiş (`WindowsApps` stub tetikleniyor) | Python kurulumunu yeniden çalıştırıp **"Add python.exe to PATH"** işaretleyin ya da `py -3` kullanın. |
| `Activate.ps1 cannot be loaded` (ExecutionPolicy) | PowerShell betik kısıtlaması | `Activate.ps1` yerine doğrudan `.\.venv\Scripts\pip.exe` ve `.\.venv\Scripts\uvicorn.exe` kullanın (veya `Set-ExecutionPolicy -Scope Process Bypass`). |
| Yedeklemede `Access is denied` / `Cannot open backup device` | SQL Server servis hesabının `C:\SQLBackups` izni yok | `kurulum.bat`'ı Yönetici olarak çalıştırın veya Yönetici PowerShell'de `icacls "C:\SQLBackups" /grant "NT SERVICE\MSSQL$SQLEXPRESS:(OI)(CI)F" /T` uygulayın. |
| `Address already in use` (`8000` veya `5173`) | Eski sunucu penceresi açık kalmış | Açık eski terminali kapatın veya farklı port (`--port 8001` / `--port 5174`) kullanın. |
| Windows SmartScreen *"Windows kişisel bilgisayarınızı korudu"* uyarısı | `KamuDemirbasTakip.exe` dijital kod imzası taşımayan yerel PyInstaller paketidir | Penceredeki **"Ek bilgi (More info)"** bağlantısına tıklayıp **"Yine de çalıştır (Run anyway)"** butonuna basın. |
| `KamuDemirbasDB` veritabanını sıfırdan kurmak istiyorum | Eski/bozuk veriyle yeniden başlama ihtiyacı | `kurulum.bat` çalıştırıp sıfırlama sorusuna `E` deyin veya SSMS'de `ALTER DATABASE KamuDemirbasDB SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE KamuDemirbasDB;` sonrası `01..04` betiklerini yürütün. |

---

## 7. Proje Klasör Yapısı ve Ek Dokümanlar

```text
ZeroToHero/
├── KamuDemirbasTakip.exe           # Tek dosya taşınabilir çalıştırıcı (Python & Node.js gerektirmez)
├── KamuDemirbasTakip.spec          # PyInstaller tek dosya .exe paketleme tanımı
├── exe_olustur.bat                 # Çift tıkla KamuDemirbasTakip.exe yeniden üretici
├── exe_olustur.ps1                 # PyInstaller derleme otomasyon betiği
├── kurulum.bat                     # Çift tıkla tek seferlik otomatik kurulum başlatıcısı
├── kurulum.ps1                     # Otomatik kurulum betiği (PowerShell 5.1 uyumlu)
├── baslat.bat                      # Çift tıkla Backend + Frontend başlatıcısı
├── .gitignore                      # Geçici ve ortama özel dosyalar için Git kuralları
├── README.md                       # Bu kurulum ve kullanım rehberi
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
│   ├── .env.example
│   ├── README.md
│   └── routers/
├── frontend/
│   ├── dist/                       # Node.js gerektirmeyen hazır üretim arayüzü derlemesi
│   ├── package.json
│   ├── vite.config.js
│   ├── .env.example
│   ├── README.md
│   └── src/
└── docs/
    ├── ER_DIYAGRAMI_VE_VERITABANI_SEMASI.md
    ├── MULAKAT_VE_SQL_REHBERI.md
    └── KURULUM_VE_DVD_TESLIM_REHBERI.md
```

### Ek Dokümanlar
- **ER Diyagramı ve İlişkisel Veritabanı Şeması:** [`docs/ER_DIYAGRAMI_VE_VERITABANI_SEMASI.md`](docs/ER_DIYAGRAMI_VE_VERITABANI_SEMASI.md)
- **Mülakat Savunma ve Detaylı SQL Rehberi:** [`docs/MULAKAT_VE_SQL_REHBERI.md`](docs/MULAKAT_VE_SQL_REHBERI.md)
- **DVD Teslimi ve 5 Dakikada Kurulum Rehberi:** [`docs/KURULUM_VE_DVD_TESLIM_REHBERI.md`](docs/KURULUM_VE_DVD_TESLIM_REHBERI.md)
