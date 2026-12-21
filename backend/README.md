# Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi — Backend (FastAPI + Saf T-SQL)

Bu dizin, `KamuDemirbasDB` SQL Server veritabanına `pyodbc` ve parametreli saf T-SQL sorguları üzerinden bağlanan FastAPI REST API uygulamasını içerir (ORM kullanılmamıştır).

## 1. Sanal Ortam Kurulumu ve Paket Yükleme (PowerShell)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

## 2. Ortam Değişkenleri (`.env`)

Gerekirse `.env.example` dosyasını referans alarak `.env` içindeki SQL Server bağlantı ayarlarını düzenleyin:

- **Windows Authentication (varsayılan):** `DB_TRUSTED_CONNECTION=yes`
- **SQL Server Authentication:** `DB_TRUSTED_CONNECTION=no`, `DB_USERNAME=...`, `DB_PASSWORD=...`
- **ODBC Sürücüsü:** Sisteminizdeki sürücüye göre `DB_DRIVER=ODBC Driver 18 for SQL Server` veya `ODBC Driver 17 for SQL Server`
- **JWT Gizli Anahtarı:** Üretim ortamında `JWT_SECRET_KEY` değerini mutlaka değiştirin.

## 3. Yedekleme Klasörü Yetkilendirmesi (`C:\SQLBackups`)

SQL Server'ın `BACKUP DATABASE` ve `RESTORE DATABASE` komutlarını çalıştırabilmesi için SQL Server hizmet hesabına (`NT SERVICE\MSSQL$SQLEXPRESS` veya varsayılan örnek için `NT SERVICE\MSSQLSERVER`) klasör yetkisi verilmelidir (Yönetici PowerShell):

```powershell
New-Item -ItemType Directory -Force -Path "C:\SQLBackups"
icacls "C:\SQLBackups" /grant "NT SERVICE\MSSQL$SQLEXPRESS:(OI)(CI)F" /T
```

## 4. API Sunucusunu Başlatma

```powershell
uvicorn main:app --reload --port 8000
```

- Web Arayüzü (`frontend/dist` mevcutsa doğrudan sunulur): `http://localhost:8000`
- Sağlık Kontrolü: `http://localhost:8000/api/health`
- Swagger / OpenAPI Dokümantasyonu: `http://localhost:8000/docs`
