# Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi — Frontend (React + Vite)

Bu dizin, FastAPI REST API (`http://localhost:8000`) ile çalışan React, Vite, Tailwind CSS, Axios ve Lucide Icons tabanlı kurumsal yönetim arayüzünü içerir.

## 1. Bağımlılıkların Kurulumu

```powershell
cd frontend
npm install
```

## 2. Ortam Ayarları (`.env`)

Varsayılan API adresi `.env` dosyasında tanımlıdır:

```env
VITE_API_BASE_URL=http://localhost:8000
```

> Not: Geliştirme sırasında Vite `/api` proxy'sini (`vite.config.js`) doğrudan kullanmak için `VITE_API_BASE_URL` değerini boş bırakabilirsiniz.

## 3. Geliştirme ve Derleme Komutları

- **Geliştirme sunucusunu başlatma:** `npm run dev` (varsayılan adres: `http://localhost:5173`)
- **Üretim derlemesi alma:** `npm run build`
- **Derlenen çıktıyı önizleme:** `npm run preview`

## 4. Not

Arayüzün tam çalışabilmesi için `/backend` FastAPI sunucusunun `http://localhost:8000` adresinde çalışıyor olması gerekir. Üretim derlemesi (`frontend/dist`) hazır olduğunda Node.js çalıştırmadan doğrudan `http://localhost:8000` üzerinden de erişilebilir.
