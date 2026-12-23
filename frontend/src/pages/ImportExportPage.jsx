import React, { useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Info,
  Loader2,
  Upload,
} from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { api, downloadBlob, getApiErrorMessage } from "../services/api.js";

const EXPECTED_COLUMNS = {
  demirbas: {
    zorunlu: "BarkodNo, DemirbasAdi, SeriNo, AlimTarihi (YYYY-AA-GG), AlimFiyati (> 0)",
    iliskisel: "KategoriID veya KategoriAdi  |  TedarikciID veya VergiNo / FirmaAdi",
    opsiyonel: "MarkaModel, Durum (Depoda / Zimmetli / Arizali / Hurda — boşsa Depoda)",
  },
  personel: {
    zorunlu: "SicilNo, Ad, Soyad",
    iliskisel: "BirimID veya BirimAdi",
    opsiyonel: "Unvan, AktifMi (1/0, true/false, evet/hayır — boşsa Aktif)",
  },
};

export default function ImportExportPage() {
  const { canRead, canCreate } = useAuth();
  const toast = useToast();
  const fileInputRef = useRef(null);

  const [exportingKey, setExportingKey] = useState("");
  const [targetTable, setTargetTable] = useState("demirbas");
  const [selectedFile, setSelectedFile] = useState(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);

  const handleExport = async (tablo, format) => {
    const key = `${tablo}_${format}`;
    setExportingKey(key);
    try {
      const filename = await downloadBlob(
        `/api/veri/export/${tablo}`,
        { format },
        `${tablo}.${format}`
      );
      toast.success(`${filename} dışa aktarıldı.`);
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
    } finally {
      setExportingKey("");
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0] || null;
    setSelectedFile(file);
    setImportResult(null);
  };

  const handleImportSubmit = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      toast.warning("Lütfen önce bir .txt, .csv veya .xlsx dosyası seçiniz.");
      return;
    }

    const formData = new FormData();
    formData.append("file", selectedFile);

    setImporting(true);
    setImportResult(null);
    try {
      const res = await api.post(`/api/veri/import/${targetTable}`, formData);
      const data = res.data;
      setImportResult(data);

      if (data.hatali_sayisi === 0) {
        toast.success(
          `${data.eklenen_sayisi} kayıt veritabanına başarıyla eklendi.`
        );
      } else if (data.eklenen_sayisi > 0) {
        toast.warning(
          `${data.eklenen_sayisi} kayıt eklendi, ${data.hatali_sayisi} satırda hata oluştu.`
        );
      } else {
        toast.error(
          `Hiçbir kayıt eklenemedi (${data.hatali_sayisi} hatalı satır).`
        );
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      setSelectedFile(null);
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
    } finally {
      setImporting(false);
    }
  };

  const colGuide = EXPECTED_COLUMNS[targetTable];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-[#0B3D2E]">Veri İçe / Dışa Aktarım Merkezi</h2>
        <p className="text-xs text-slate-500">
          Demirbaş ve Personel tablolarını TXT / CSV / Excel (.xlsx) olarak indirin veya toplu veri yükleyin
        </p>
      </div>

      {/* Dışa Aktarım Bölümü */}
      <div className="gov-card p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <Download className="h-5 w-5 text-emerald-700" />
          <div>
            <h3 className="text-sm font-bold text-[#0B3D2E]">Dışa Aktarım (Export)</h3>
            <p className="text-xs text-slate-500">
              Mevcut veritabanı kayıtlarını UTF-8 TXT, CSV veya Excel (.xlsx) formatında indirin
            </p>
          </div>
        </div>

        {!canRead && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            <Info className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <span>Dışa aktarım için Okuma (OkumaYetki) yetkisi gereklidir.</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[
            {
              key: "demirbas",
              title: "Demirbaş Envanteri (dbo.DEMIRBAS)",
              desc: "Kategori ve tedarikçi bilgileriyle tüm demirbaş kayıtları",
            },
            {
              key: "personel",
              title: "Personel Listesi (dbo.PERSONEL)",
              desc: "Birim adları ve aktiflik bilgileriyle tüm personel kayıtları",
            },
          ].map((item) => (
            <div
              key={item.key}
              className="rounded-lg border border-slate-200 bg-slate-50 p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <p className="text-sm font-bold text-slate-900">{item.title}</p>
                <p className="text-xs text-slate-500 mt-0.5">{item.desc}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleExport(item.key, "txt")}
                  disabled={!canRead || exportingKey !== ""}
                  title={!canRead ? "Bu işlem için Okuma yetkiniz yok" : "TXT indir"}
                  className="gov-btn-secondary text-xs py-1.5"
                >
                  {exportingKey === `${item.key}_txt` ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileText className="h-3.5 w-3.5 text-slate-700" />
                  )}
                  <span>TXT İndir</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleExport(item.key, "csv")}
                  disabled={!canRead || exportingKey !== ""}
                  title={!canRead ? "Bu işlem için Okuma yetkiniz yok" : "CSV indir"}
                  className="gov-btn-secondary text-xs py-1.5"
                >
                  {exportingKey === `${item.key}_csv` ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileText className="h-3.5 w-3.5 text-teal-700" />
                  )}
                  <span>CSV İndir</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleExport(item.key, "xlsx")}
                  disabled={!canRead || exportingKey !== ""}
                  title={!canRead ? "Bu işlem için Okuma yetkiniz yok" : "Excel indir"}
                  className="gov-btn-secondary text-xs py-1.5"
                >
                  {exportingKey === `${item.key}_xlsx` ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
                  )}
                  <span>Excel (.xlsx) İndir</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* İçe Aktarım Bölümü */}
      <div className="gov-card p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <Upload className="h-5 w-5 text-emerald-700" />
          <div>
            <h3 className="text-sm font-bold text-[#0B3D2E]">Toplu Veri İçe Aktarımı (Import)</h3>
            <p className="text-xs text-slate-500">
              TXT, CSV veya Excel dosyası yükleyerek satır bazlı doğrulamayla veritabanına kalıcı kayıt ekleyin
            </p>
          </div>
        </div>

        {!canCreate && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            <Info className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <span>İçe aktarım için Ekleme (EklemeYetki) yetkisi gereklidir.</span>
          </div>
        )}

        <form onSubmit={handleImportSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="gov-label">Hedef Tablo</label>
              <select
                value={targetTable}
                onChange={(e) => {
                  setTargetTable(e.target.value);
                  setImportResult(null);
                }}
                disabled={!canCreate || importing}
                className="gov-input"
              >
                <option value="demirbas">Demirbaş (dbo.DEMIRBAS)</option>
                <option value="personel">Personel (dbo.PERSONEL)</option>
              </select>
            </div>

            <div>
              <label className="gov-label">Dosya Seçimi (.txt, .csv veya .xlsx)</label>
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.csv,.xlsx"
                disabled={!canCreate || importing}
                onChange={handleFileChange}
                className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border file:border-slate-300 file:bg-slate-100 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-slate-700 hover:file:bg-slate-200 disabled:opacity-50"
              />
            </div>
          </div>

          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-950 space-y-1">
            <p className="font-bold text-[#0B3D2E]">
              Beklenen Sütunlar ({targetTable === "demirbas" ? "Demirbaş" : "Personel"}):
            </p>
            <p>
              <span className="font-semibold">Zorunlu:</span> {colGuide.zorunlu}
            </p>
            <p>
              <span className="font-semibold">İlişkisel Eşleştirme:</span> {colGuide.iliskisel}
            </p>
            <p>
              <span className="font-semibold">Opsiyonel:</span> {colGuide.opsiyonel}
            </p>
          </div>

          <div className="flex items-center justify-end">
            <button
              type="submit"
              disabled={!canCreate || !selectedFile || importing}
              title={
                !canCreate
                  ? "Bu işlem için Ekleme yetkiniz yok"
                  : !selectedFile
                  ? "Önce dosya seçiniz"
                  : "Dosyayı veritabanına aktar"
              }
              className="gov-btn-primary"
            >
              {importing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              <span>{importing ? "Aktarılıyor..." : "Veritabanına İçe Aktar"}</span>
            </button>
          </div>
        </form>
      </div>

      {/* İçe Aktarım Sonuç Özeti ve Hatalı Satırlar Tablosu */}
      {importResult && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="gov-card p-4 border-l-4 border-l-[#0B3D2E]">
              <p className="text-xs font-semibold text-slate-500 uppercase">Toplam Satır</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {importResult.toplam_satir}
              </p>
            </div>
            <div className="gov-card p-4 border-l-4 border-l-emerald-600">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-500 uppercase">Eklenen Kayıt</p>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-1 text-2xl font-bold text-emerald-700">
                {importResult.eklenen_sayisi}
              </p>
            </div>
            <div className="gov-card p-4 border-l-4 border-l-red-600">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-slate-500 uppercase">Hatalı Satır</p>
                <AlertCircle className="h-4 w-4 text-red-600" />
              </div>
              <p className="mt-1 text-2xl font-bold text-red-700">
                {importResult.hatali_sayisi}
              </p>
            </div>
          </div>

          {Array.isArray(importResult.hatalar) && importResult.hatalar.length > 0 && (
            <div className="gov-card overflow-hidden border-red-200">
              <div className="border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-800">
                Hata Alınan Satırlar ({importResult.hatalar.length})
              </div>
              <div className="overflow-x-auto">
                <table className="gov-table">
                  <thead>
                    <tr>
                      <th>Dosya Satır No</th>
                      <th>Hata Nedeni</th>
                    </tr>
                  </thead>
                  <tbody>
                    {importResult.hatalar.map((h, idx) => (
                      <tr key={`${h.satir}_${idx}`}>
                        <td className="font-mono text-xs font-bold text-red-700 whitespace-nowrap">
                          Satır {h.satir}
                        </td>
                        <td className="text-sm text-slate-800">{h.hata}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
