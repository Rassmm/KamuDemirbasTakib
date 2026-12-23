import React, { useCallback, useEffect, useState } from "react";
import {
  Archive,
  Building2,
  FileBarChart2,
  FileSpreadsheet,
  FileText,
  Filter,
  Info,
  Loader2,
  Package,
  RotateCcw,
  Users,
  Wrench,
} from "lucide-react";
import StatusBadge from "../components/StatusBadge.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import {
  api,
  downloadBlob,
  formatCurrency,
  formatDate,
  formatDateTime,
  getApiErrorMessage,
} from "../services/api.js";

const REPORT_TABS = [
  { id: "personel-zimmet", label: "Personel Zimmet Arama", Icon: Users },
  { id: "demirbas-filtrele", label: "Demirbaş Filtreleme", Icon: Package },
  { id: "bakim-maliyet", label: "Bakım Maliyet Analizi", Icon: Wrench },
  { id: "birim-amortisman", label: "Birim Amortisman Özeti", Icon: Building2 },
  { id: "silinmis-demirbaslar", label: "Silinmiş Demirbaş Arşivi", Icon: Archive },
];

const INITIAL_DRAFT = {
  ad: "",
  soyad: "",
  sicil_no: "",
  birim_id: "",
  demirbas_adi: "",
  barkod_no: "",
  kategori_id: "",
  tedarikci_id: "",
  durum: "",
  baslangic_tarihi: "",
  bitis_tarihi: "",
  silen_kullanici: "",
};

function buildCleanParamsForTab(tabId, draft) {
  const params = {};
  const addStr = (key) => {
    const v = draft[key]?.trim();
    if (v) params[key] = v;
  };
  const addInt = (key) => {
    const v = draft[key];
    if (v !== undefined && v !== null && String(v).trim() !== "") {
      params[key] = Number(v);
    }
  };

  if (tabId === "personel-zimmet") {
    addStr("ad");
    addStr("soyad");
    addStr("sicil_no");
    addInt("birim_id");
  } else if (tabId === "demirbas-filtrele") {
    addStr("demirbas_adi");
    addStr("barkod_no");
    addInt("kategori_id");
    addInt("tedarikci_id");
    addStr("durum");
  } else if (tabId === "bakim-maliyet") {
    addStr("baslangic_tarihi");
    addStr("bitis_tarihi");
  } else if (tabId === "birim-amortisman") {
    addInt("birim_id");
  } else if (tabId === "silinmis-demirbaslar") {
    addStr("baslangic_tarihi");
    addStr("bitis_tarihi");
    addStr("silen_kullanici");
  }
  return params;
}

export default function RaporlarPage() {
  const { canRead } = useAuth();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState("personel-zimmet");
  const [draftFilters, setDraftFilters] = useState(INITIAL_DRAFT);
  const [appliedFilters, setAppliedFilters] = useState({});

  const [kayitlar, setKayitlar] = useState([]);
  const [baslik, setBaslik] = useState("");
  const [loading, setLoading] = useState(true);
  const [exportingType, setExportingType] = useState("");

  const [birimler, setBirimler] = useState([]);
  const [kategoriler, setKategoriler] = useState([]);
  const [tedarikciler, setTedarikciler] = useState([]);

  const fetchLookups = useCallback(async () => {
    if (!canRead) return;
    try {
      const [birRes, katRes, tedRes] = await Promise.all([
        api.get("/api/birimler"),
        api.get("/api/kategoriler"),
        api.get("/api/tedarikciler"),
      ]);
      setBirimler(birRes.data || []);
      setKategoriler(katRes.data || []);
      setTedarikciler(tedRes.data || []);
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
    }
  }, [canRead, toast]);

  const fetchReport = useCallback(
    async (tabId, paramsObj) => {
      if (!canRead) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await api.get(`/api/raporlar/${tabId}`, {
          params: paramsObj,
        });
        setBaslik(res.data?.baslik || "");
        setKayitlar(res.data?.kayitlar || []);
        setAppliedFilters(paramsObj);
      } catch (err) {
        const msg = await getApiErrorMessage(err);
        toast.error(msg);
      } finally {
        setLoading(false);
      }
    },
    [canRead, toast]
  );

  useEffect(() => {
    fetchLookups();
  }, [fetchLookups]);

  useEffect(() => {
    fetchReport(activeTab, {});
  }, [activeTab, fetchReport]);

  const handleTabChange = (tabId) => {
    setKayitlar([]);
    setBaslik("");
    setLoading(true);
    setActiveTab(tabId);
    setDraftFilters(INITIAL_DRAFT);
    setAppliedFilters({});
  };

  const handleFilterSubmit = (e) => {
    e.preventDefault();
    const cleanParams = buildCleanParamsForTab(activeTab, draftFilters);
    fetchReport(activeTab, cleanParams);
  };

  const handleResetFilters = () => {
    setDraftFilters(INITIAL_DRAFT);
    fetchReport(activeTab, {});
  };

  const handleExport = async (type) => {
    setExportingType(type);
    try {
      const endpoint =
        type === "pdf" ? "/api/raporlar/export/pdf" : "/api/raporlar/export/excel";
      const ext = type === "pdf" ? "pdf" : "xlsx";
      const filename = await downloadBlob(
        endpoint,
        { rapor_tipi: activeTab, ...appliedFilters },
        `rapor_${activeTab}.${ext}`
      );
      toast.success(`${filename} indirildi.`);
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
    } finally {
      setExportingType("");
    }
  };

  if (!canRead) {
    return (
      <div className="gov-card p-6 flex items-start gap-3 border-amber-200 bg-amber-50">
        <Info className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <h2 className="text-sm font-bold text-amber-900">Okuma Yetkisi Gerekli</h2>
          <p className="text-sm text-amber-800 mt-1">
            Raporlar Merkezini görüntülemek ve dışa aktarmak için Okuma (OkumaYetki) yetkisine sahip olmanız gerekir.
          </p>
        </div>
      </div>
    );
  }

  const genelToplamMaliyet =
    activeTab === "bakim-maliyet" && kayitlar.length > 0
      ? Number(kayitlar[0].GenelToplamMaliyet || 0)
      : 0;

  return (
    <div className="space-y-5">
      {/* Üst Başlık ve PDF/Excel İndirme Butonları */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0B3D2E]">Raporlar Merkezi</h2>
          <p className="text-xs text-slate-500">
            SQL Server Saklı Yordamları (Stored Procedures) ile filtrelenmiş kurumsal raporlar
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleExport("pdf")}
            disabled={loading || exportingType !== ""}
            className="inline-flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-2 text-sm font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50 transition"
          >
            {exportingType === "pdf" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileText className="h-4 w-4" />
            )}
            <span>PDF Olarak İndir</span>
          </button>

          <button
            type="button"
            onClick={() => handleExport("excel")}
            disabled={loading || exportingType !== ""}
            className="inline-flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 transition"
          >
            {exportingType === "excel" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-4 w-4" />
            )}
            <span>Excel (.xlsx) Olarak İndir</span>
          </button>
        </div>
      </div>

      {/* 5 Rapor Sekmesi */}
      <div className="gov-card p-1.5 flex flex-wrap gap-1.5">
        {REPORT_TABS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleTabChange(id)}
              className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-sm font-semibold transition ${
                active
                  ? "bg-[#0B3D2E] text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Dinamik Filtre Formu */}
      <form onSubmit={handleFilterSubmit} className="gov-card p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          {activeTab === "personel-zimmet" && (
            <>
              <div>
                <label className="gov-label">Ad / Ad Soyad</label>
                <input
                  type="text"
                  value={draftFilters.ad}
                  onChange={(e) => setDraftFilters({ ...draftFilters, ad: e.target.value })}
                  placeholder="Örn: Ahmet veya Ahmet Yılmaz"
                  className="gov-input"
                />
              </div>
              <div>
                <label className="gov-label">Soyad</label>
                <input
                  type="text"
                  value={draftFilters.soyad}
                  onChange={(e) => setDraftFilters({ ...draftFilters, soyad: e.target.value })}
                  placeholder="Örn: Yılmaz"
                  className="gov-input"
                />
              </div>
              <div>
                <label className="gov-label">Sicil No</label>
                <input
                  type="text"
                  value={draftFilters.sicil_no}
                  onChange={(e) =>
                    setDraftFilters({ ...draftFilters, sicil_no: e.target.value })
                  }
                  placeholder="Örn: KM-2020"
                  className="gov-input"
                />
              </div>
              <div>
                <label className="gov-label">Birim</label>
                <select
                  value={draftFilters.birim_id}
                  onChange={(e) =>
                    setDraftFilters({ ...draftFilters, birim_id: e.target.value })
                  }
                  className="gov-input"
                >
                  <option value="">Tüm Birimler</option>
                  {birimler.map((b) => (
                    <option key={b.BirimID} value={b.BirimID}>
                      {b.BirimAdi}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}

          {activeTab === "demirbas-filtrele" && (
            <>
              <div>
                <label className="gov-label">Demirbaş Adı</label>
                <input
                  type="text"
                  value={draftFilters.demirbas_adi}
                  onChange={(e) =>
                    setDraftFilters({ ...draftFilters, demirbas_adi: e.target.value })
                  }
                  placeholder="Örn: Bilgisayar"
                  className="gov-input"
                />
              </div>
              <div>
                <label className="gov-label">Barkod No</label>
                <input
                  type="text"
                  value={draftFilters.barkod_no}
                  onChange={(e) =>
                    setDraftFilters({ ...draftFilters, barkod_no: e.target.value })
                  }
                  placeholder="Örn: DMB-2020"
                  className="gov-input"
                />
              </div>
              <div>
                <label className="gov-label">Kategori</label>
                <select
                  value={draftFilters.kategori_id}
                  onChange={(e) =>
                    setDraftFilters({ ...draftFilters, kategori_id: e.target.value })
                  }
                  className="gov-input"
                >
                  <option value="">Tümü</option>
                  {kategoriler.map((k) => (
                    <option key={k.KategoriID} value={k.KategoriID}>
                      {k.KategoriAdi}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="gov-label">Tedarikçi</label>
                <select
                  value={draftFilters.tedarikci_id}
                  onChange={(e) =>
                    setDraftFilters({ ...draftFilters, tedarikci_id: e.target.value })
                  }
                  className="gov-input"
                >
                  <option value="">Tümü</option>
                  {tedarikciler.map((t) => (
                    <option key={t.TedarikciID} value={t.TedarikciID}>
                      {t.FirmaAdi}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="gov-label">Durum</label>
                <select
                  value={draftFilters.durum}
                  onChange={(e) =>
                    setDraftFilters({ ...draftFilters, durum: e.target.value })
                  }
                  className="gov-input"
                >
                  <option value="">Tümü</option>
                  <option value="Depoda">Depoda</option>
                  <option value="Zimmetli">Zimmetli</option>
                  <option value="Arizali">Arızalı</option>
                  <option value="Hurda">Hurda</option>
                </select>
              </div>
            </>
          )}

          {activeTab === "bakim-maliyet" && (
            <>
              <div>
                <label className="gov-label">Başlangıç Tarihi</label>
                <input
                  type="date"
                  value={draftFilters.baslangic_tarihi}
                  onChange={(e) =>
                    setDraftFilters({ ...draftFilters, baslangic_tarihi: e.target.value })
                  }
                  className="gov-input"
                />
              </div>
              <div>
                <label className="gov-label">Bitiş Tarihi</label>
                <input
                  type="date"
                  value={draftFilters.bitis_tarihi}
                  onChange={(e) =>
                    setDraftFilters({ ...draftFilters, bitis_tarihi: e.target.value })
                  }
                  className="gov-input"
                />
              </div>
            </>
          )}

          {activeTab === "birim-amortisman" && (
            <div className="sm:col-span-2">
              <label className="gov-label">Birim Seçimi</label>
              <select
                value={draftFilters.birim_id}
                onChange={(e) =>
                  setDraftFilters({ ...draftFilters, birim_id: e.target.value })
                }
                className="gov-input"
              >
                <option value="">Tüm Birimler</option>
                {birimler.map((b) => (
                  <option key={b.BirimID} value={b.BirimID}>
                    {b.BirimAdi}
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeTab === "silinmis-demirbaslar" && (
            <>
              <div>
                <label className="gov-label">Başlangıç Tarihi</label>
                <input
                  type="date"
                  value={draftFilters.baslangic_tarihi}
                  onChange={(e) =>
                    setDraftFilters({ ...draftFilters, baslangic_tarihi: e.target.value })
                  }
                  className="gov-input"
                />
              </div>
              <div>
                <label className="gov-label">Bitiş Tarihi</label>
                <input
                  type="date"
                  value={draftFilters.bitis_tarihi}
                  onChange={(e) =>
                    setDraftFilters({ ...draftFilters, bitis_tarihi: e.target.value })
                  }
                  className="gov-input"
                />
              </div>
              <div>
                <label className="gov-label">Silen Kullanıcı</label>
                <input
                  type="text"
                  value={draftFilters.silen_kullanici}
                  onChange={(e) =>
                    setDraftFilters({ ...draftFilters, silen_kullanici: e.target.value })
                  }
                  placeholder="Örn: Admin"
                  className="gov-input"
                />
              </div>
            </>
          )}

          <div className="flex gap-2">
            <button type="submit" disabled={loading} className="gov-btn-primary flex-1">
              <Filter className="h-4 w-4" />
              <span>Raporla</span>
            </button>
            <button
              type="button"
              onClick={handleResetFilters}
              disabled={loading}
              title="Filtreleri sıfırla"
              className="gov-btn-secondary px-3"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>
      </form>

      {/* Bakım Maliyet Özet Bandı */}
      {activeTab === "bakim-maliyet" && (
        <div className="gov-card p-4 bg-emerald-50/70 border-emerald-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Wrench className="h-5 w-5 text-emerald-700" />
            <span className="text-sm font-bold text-[#0B3D2E]">
              Filtrelenen Dönem Genel Bakım Maliyeti Toplamı:
            </span>
          </div>
          <span className="text-lg font-extrabold text-emerald-800">
            {formatCurrency(genelToplamMaliyet)}
          </span>
        </div>
      )}

      {/* Rapor Tablosu */}
      <div className="gov-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
            <FileBarChart2 className="h-4 w-4 text-emerald-700" />
            <span>{baslik || "Rapor Sonuçları"}</span>
          </div>
          <span className="text-xs font-semibold text-slate-600">
            Toplam Kayıt: {kayitlar.length}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="gov-table">
            <thead>
              {activeTab === "personel-zimmet" && (
                <tr>
                  <th>Zimmet ID</th>
                  <th>Sicil No</th>
                  <th>Personel</th>
                  <th>Birim</th>
                  <th>Barkod No</th>
                  <th>Demirbaş Adı</th>
                  <th>Kategori</th>
                  <th>Zimmet Tarihi</th>
                  <th>İade Tarihi</th>
                  <th>Zimmet Durumu</th>
                  <th>İşlem Yapan</th>
                </tr>
              )}
              {activeTab === "demirbas-filtrele" && (
                <tr>
                  <th>Barkod No</th>
                  <th>Demirbaş Adı</th>
                  <th>Marka / Model</th>
                  <th>Seri No</th>
                  <th>Kategori</th>
                  <th>Tedarikçi</th>
                  <th>Alım Tarihi</th>
                  <th className="text-right">Alım Fiyatı</th>
                  <th>Durum</th>
                  <th>Zimmetli Personel</th>
                  <th>Zimmetli Birim</th>
                </tr>
              )}
              {activeTab === "bakim-maliyet" && (
                <tr>
                  <th>Bakım ID</th>
                  <th>Barkod No</th>
                  <th>Demirbaş</th>
                  <th>Kategori</th>
                  <th>Arıza Tarihi</th>
                  <th>Bitiş Tarihi</th>
                  <th>Durum</th>
                  <th className="text-right">Süre (Gün)</th>
                  <th className="text-right">Maliyet</th>
                  <th className="text-right">Demirbaş Toplamı</th>
                  <th>Yapılan İşlem</th>
                </tr>
              )}
              {activeTab === "birim-amortisman" && (
                <tr>
                  <th>Birim ID</th>
                  <th>Birim Adı</th>
                  <th>Dahili Tel</th>
                  <th className="text-right">Demirbaş Sayısı</th>
                  <th className="text-right">Toplam Alım Tutarı</th>
                  <th className="text-right">En Yakın Dolum</th>
                  <th className="text-right">En Uzak Dolum</th>
                  <th className="text-right">Ort. Kalan Yıl</th>
                  <th className="text-right">Amortismanı Dolan</th>
                </tr>
              )}
              {activeTab === "silinmis-demirbaslar" && (
                <tr>
                  <th>Arşiv ID</th>
                  <th>Demirbaş ID</th>
                  <th>Barkod No</th>
                  <th>Demirbaş Adı</th>
                  <th>Silinme Tarihi</th>
                  <th>Silen Kullanıcı</th>
                </tr>
              )}
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={12} className="py-10 text-center text-slate-500">
                    <div className="inline-flex items-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
                      <span>Saklı yordam raporu çalıştırılıyor...</span>
                    </div>
                  </td>
                </tr>
              ) : kayitlar.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-10 text-center text-slate-500">
                    Kriterlere uygun kayıt bulunamadı.
                  </td>
                </tr>
              ) : (
                kayitlar.map((row, idx) => {
                  if (activeTab === "personel-zimmet") {
                    return (
                      <tr key={`pz_${row.ZimmetID ?? "r"}_${idx}`}>
                        <td className="font-mono text-xs text-slate-500">#{row.ZimmetID}</td>
                        <td className="font-mono text-xs font-semibold text-[#0B3D2E]">
                          {row.SicilNo}
                        </td>
                        <td className="font-semibold text-slate-900">{row.AdSoyad}</td>
                        <td className="text-xs text-slate-700">{row.BirimAdi}</td>
                        <td className="font-mono text-xs text-slate-700">{row.BarkodNo}</td>
                        <td className="font-medium text-slate-800">{row.DemirbasAdi}</td>
                        <td className="text-xs text-slate-600">{row.KategoriAdi}</td>
                        <td className="whitespace-nowrap text-xs">
                          {formatDate(row.ZimmetTarihi)}
                        </td>
                        <td className="whitespace-nowrap text-xs">
                          {formatDate(row.IadeTarihi)}
                        </td>
                        <td>
                          <StatusBadge value={row.ZimmetDurumu} />
                        </td>
                        <td className="text-xs text-slate-600">{row.IslemYapanKullanici}</td>
                      </tr>
                    );
                  }
                  if (activeTab === "demirbas-filtrele") {
                    return (
                      <tr key={`df_${row.DemirbasID ?? "r"}_${idx}`}>
                        <td className="font-mono text-xs font-semibold text-[#0B3D2E]">
                          {row.BarkodNo}
                        </td>
                        <td className="font-semibold text-slate-900">{row.DemirbasAdi}</td>
                        <td className="text-xs text-slate-600">{row.MarkaModel || "-"}</td>
                        <td className="font-mono text-xs text-slate-600">{row.SeriNo}</td>
                        <td className="text-xs text-slate-700">{row.KategoriAdi}</td>
                        <td className="text-xs text-slate-700">{row.TedarikciFirma}</td>
                        <td className="whitespace-nowrap text-xs">
                          {formatDate(row.AlimTarihi)}
                        </td>
                        <td className="text-right font-semibold whitespace-nowrap">
                          {formatCurrency(row.AlimFiyati)}
                        </td>
                        <td>
                          <StatusBadge value={row.Durum} />
                        </td>
                        <td className="text-xs text-slate-800">
                          {row.ZimmetliPersonel || "-"}
                        </td>
                        <td className="text-xs text-slate-600">{row.ZimmetliBirim || "-"}</td>
                      </tr>
                    );
                  }
                  if (activeTab === "bakim-maliyet") {
                    return (
                      <tr key={`bm_${row.BakimID ?? "r"}_${idx}`}>
                        <td className="font-mono text-xs text-slate-500">#{row.BakimID}</td>
                        <td className="font-mono text-xs font-semibold text-[#0B3D2E]">
                          {row.BarkodNo}
                        </td>
                        <td className="font-semibold text-slate-900">{row.DemirbasAdi}</td>
                        <td className="text-xs text-slate-600">{row.KategoriAdi}</td>
                        <td className="whitespace-nowrap text-xs">
                          {formatDate(row.ArizaTarihi)}
                        </td>
                        <td className="whitespace-nowrap text-xs">
                          {formatDate(row.BitisTarihi)}
                        </td>
                        <td>
                          <StatusBadge value={row.BakimDurumu} />
                        </td>
                        <td className="text-right text-xs">{row.BakimSuresiGun}</td>
                        <td className="text-right font-semibold whitespace-nowrap">
                          {formatCurrency(row.Maliyet)}
                        </td>
                        <td className="text-right font-bold text-[#0B3D2E] whitespace-nowrap">
                          {formatCurrency(row.DemirbasToplamMaliyet)}
                        </td>
                        <td className="text-xs text-slate-600 max-w-xs truncate" title={row.YapilanIslem || ""}>
                          {row.YapilanIslem || "-"}
                        </td>
                      </tr>
                    );
                  }
                  if (activeTab === "birim-amortisman") {
                    return (
                      <tr key={`ba_${row.BirimID ?? "r"}_${idx}`}>
                        <td className="font-mono text-xs text-slate-500">#{row.BirimID}</td>
                        <td className="font-semibold text-slate-900">{row.BirimAdi}</td>
                        <td className="text-xs text-slate-600">{row.DahiliTel || "-"}</td>
                        <td className="text-right font-semibold">{row.DemirbasSayisi}</td>
                        <td className="text-right font-semibold whitespace-nowrap">
                          {formatCurrency(row.ToplamAlimTutari)}
                        </td>
                        <td className="text-right text-xs">
                          {row.EnYakinAmortismanDolumYili ?? "-"}
                        </td>
                        <td className="text-right text-xs">
                          {row.EnUzakAmortismanDolumYili ?? "-"}
                        </td>
                        <td className="text-right text-xs">
                          {row.OrtalamaKalanYil !== null && row.OrtalamaKalanYil !== undefined
                            ? Number(row.OrtalamaKalanYil).toFixed(2)
                            : "0.00"}
                        </td>
                        <td className="text-right font-semibold text-amber-700">
                          {row.AmortismaniDolanSayisi}
                        </td>
                      </tr>
                    );
                  }
                  return (
                    <tr key={`sd_${row.ArsivID ?? "r"}_${idx}`}>
                      <td className="font-mono text-xs text-slate-500">#{row.ArsivID}</td>
                      <td className="font-mono text-xs text-slate-600">{row.DemirbasID}</td>
                      <td className="font-mono text-xs font-semibold text-[#0B3D2E]">
                        {row.BarkodNo}
                      </td>
                      <td className="font-semibold text-slate-900">{row.DemirbasAdi}</td>
                      <td className="whitespace-nowrap text-xs">
                        {formatDateTime(row.SilinmeTarihi)}
                      </td>
                      <td className="font-semibold text-slate-800">{row.SilenKullanici}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
