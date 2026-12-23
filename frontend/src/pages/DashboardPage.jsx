import React, { useCallback, useEffect, useState } from "react";
import {
  Archive,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  FileBarChart2,
  FolderKanban,
  Info,
  Loader2,
  Package,
  RefreshCw,
  ShieldAlert,
  Truck,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { api, formatCurrency, getApiErrorMessage } from "../services/api.js";

export default function DashboardPage({ onNavigate }) {
  const { canRead } = useAuth();
  const toast = useToast();

  const [ozet, setOzet] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchOzet = useCallback(async () => {
    if (!canRead) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const response = await api.get("/api/dashboard/ozet");
      setOzet(response.data || {});
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [canRead, toast]);

  useEffect(() => {
    fetchOzet();
  }, [fetchOzet]);

  if (!canRead) {
    return (
      <div className="gov-card p-6 flex items-start gap-3 border-amber-200 bg-amber-50">
        <Info className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <h2 className="text-sm font-bold text-amber-900">Okuma Yetkisi Gerekli</h2>
          <p className="text-sm text-amber-800 mt-1">
            Ana panel özet verilerini görüntülemek için hesabınızda Okuma (OkumaYetki) yetkisi tanımlı olmalıdır.
          </p>
        </div>
      </div>
    );
  }

  if (loading && !ozet) {
    return (
      <div className="gov-card p-12 flex flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-700" />
        <p className="text-sm font-medium">Kurum özeti yükleniyor...</p>
      </div>
    );
  }

  const data = ozet || {};
  const toplamDemirbas = Number(data.ToplamDemirbas || 0);
  const zimmetli = Number(data.ZimmetliSayisi || 0);
  const depoda = Number(data.DepodaSayisi || 0);
  const arizali = Number(data.ArizaliSayisi || 0);
  const hurda = Number(data.HurdaSayisi || 0);
  const silinmis = Number(data.SilinmisDemirbasSayisi || 0);

  const calcPct = (val) =>
    toplamDemirbas > 0 ? Math.round((val / toplamDemirbas) * 100) : 0;

  const statusCards = [
    {
      label: "Toplam Demirbaş",
      value: toplamDemirbas,
      sub: "Aktif envanter kaydı",
      Icon: Package,
      accent: "border-l-4 border-l-[#0B3D2E]",
      iconBg: "bg-emerald-100/80 text-[#0B3D2E]",
    },
    {
      label: "Zimmetli",
      value: zimmetli,
      sub: `Envanterin %${calcPct(zimmetli)}'i`,
      Icon: ClipboardCheck,
      accent: "border-l-4 border-l-teal-600",
      iconBg: "bg-teal-50 text-teal-700",
    },
    {
      label: "Depoda",
      value: depoda,
      sub: `Envanterin %${calcPct(depoda)}'i`,
      Icon: CheckCircle2,
      accent: "border-l-4 border-l-green-600",
      iconBg: "bg-green-50 text-green-700",
    },
    {
      label: "Arızalı / Bakımda",
      value: arizali,
      sub: `${Number(data.AcikBakimSayisi || 0)} açık servis kaydı`,
      Icon: Wrench,
      accent: "border-l-4 border-l-amber-500",
      iconBg: "bg-amber-50 text-amber-700",
    },
    {
      label: "Hurda",
      value: hurda,
      sub: `Envanterin %${calcPct(hurda)}'i`,
      Icon: ShieldAlert,
      accent: "border-l-4 border-l-red-600",
      iconBg: "bg-red-50 text-red-700",
    },
    {
      label: "Silinen Arşiv",
      value: silinmis,
      sub: "Denetim arşiv kaydı",
      Icon: Archive,
      accent: "border-l-4 border-l-slate-500",
      iconBg: "bg-slate-100 text-slate-700",
    },
  ];

  const distributionItems = [
    { label: "Zimmetli", count: zimmetli, pct: calcPct(zimmetli), bar: "bg-teal-700", dot: "bg-teal-700" },
    { label: "Depoda", count: depoda, pct: calcPct(depoda), bar: "bg-green-500", dot: "bg-green-500" },
    { label: "Arızalı", count: arizali, pct: calcPct(arizali), bar: "bg-amber-500", dot: "bg-amber-500" },
    { label: "Hurda", count: hurda, pct: calcPct(hurda), bar: "bg-red-600", dot: "bg-red-600" },
  ];

  const quickLinks = [
    { id: "demirbaslar", label: "Demirbaş Envanteri", desc: "Kayıt ekle, filtrele, arşivle", Icon: Package },
    { id: "zimmetler", label: "Zimmet İşlemleri", desc: "Zimmet ver ve iade al", Icon: ClipboardCheck },
    { id: "bakimlar", label: "Bakım & Arıza", desc: "Servis kayıtlarını yönet", Icon: Wrench },
    { id: "raporlar", label: "Raporlar Merkezi", desc: "SP raporları, PDF & Excel", Icon: FileBarChart2 },
  ];

  return (
    <div className="space-y-6">
      {/* Üst Başlık ve Yenile */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0B3D2E]">Kurumsal Envanter Özeti</h2>
          <p className="text-xs text-slate-500">
            Demirbaş dağılımı, zimmet hareketleri, bakım maliyetleri ve birim istatistikleri
          </p>
        </div>
        <button
          type="button"
          onClick={fetchOzet}
          disabled={loading}
          className="gov-btn-secondary"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          <span>Verileri Yenile</span>
        </button>
      </div>

      {/* 6 Durum ve Sayım Kartı */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {statusCards.map(({ label, value, sub, Icon, accent, iconBg }) => (
          <div key={label} className={`gov-card p-4 ${accent}`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                  {label}
                </p>
                <p className="mt-1.5 text-2xl font-bold text-slate-900">{value}</p>
              </div>
              <div className={`rounded-lg p-2 ${iconBg}`}>
                <Icon className="h-5 w-5" />
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500">{sub}</p>
          </div>
        ))}
      </div>

      {/* Maliyet ve Kurumsal Özet Kartları */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="gov-card p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-emerald-50 p-2.5 text-emerald-700">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase">
                Toplam Envanter Değeri
              </p>
              <p className="text-xl font-bold text-[#0B3D2E] mt-0.5">
                {formatCurrency(data.ToplamDemirbasDegeri)}
              </p>
            </div>
          </div>
        </div>

        <div className="gov-card p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-amber-50 p-2.5 text-amber-700">
              <Wrench className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase">
                Toplam Bakım Maliyeti
              </p>
              <p className="text-xl font-bold text-slate-900 mt-0.5">
                {formatCurrency(data.ToplamBakimMaliyeti)}
              </p>
            </div>
          </div>
        </div>

        <div className="gov-card p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-green-50 p-2.5 text-green-700">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500 uppercase">
                Personel (Aktif / Toplam)
              </p>
              <p className="text-xl font-bold text-slate-900 mt-0.5">
                {Number(data.AktifPersonel || 0)} / {Number(data.ToplamPersonel || 0)}
              </p>
              <p className="text-xs text-slate-500">
                {Number(data.AktifZimmetSayisi || 0)} aktif zimmet kaydı
              </p>
            </div>
          </div>
        </div>

        <div className="gov-card p-5">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-teal-50 p-2.5 text-teal-700">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <p className="text-xs font-semibold text-slate-500 uppercase">
                Kurumsal Tanımlar
              </p>
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-700">
                <span className="inline-flex items-center gap-1">
                  <Building2 className="h-3.5 w-3.5 text-slate-400" />
                  {Number(data.BirimSayisi || 0)} Birim
                </span>
                <span className="inline-flex items-center gap-1">
                  <FolderKanban className="h-3.5 w-3.5 text-slate-400" />
                  {Number(data.KategoriSayisi || 0)} Kategori
                </span>
                <span className="inline-flex items-center gap-1">
                  <Truck className="h-3.5 w-3.5 text-slate-400" />
                  {Number(data.TedarikciSayisi || 0)} Tedarikçi
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Durum Dağılım Çubuğu ve Modüllere Hızlı Geçiş */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="gov-card p-5 lg:col-span-3 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#0B3D2E]">
              Demirbaş Durum Dağılımı
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Aktif envanterdeki {toplamDemirbas} demirbaşın durum bazlı yüzdesel dağılımı
            </p>

            <div className="mt-5 h-4 w-full rounded-full bg-slate-100 overflow-hidden flex">
              {toplamDemirbas > 0 ? (
                distributionItems.map((item) =>
                  item.count > 0 ? (
                    <div
                      key={item.label}
                      style={{ width: `${(item.count / toplamDemirbas) * 100}%` }}
                      className={`${item.bar} h-full transition-all`}
                      title={`${item.label}: ${item.count} (%${item.pct})`}
                    />
                  ) : null
                )
              ) : (
                <div className="w-full h-full bg-slate-200" />
              )}
            </div>
          </div>

          <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {distributionItems.map((item) => (
              <div
                key={item.label}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5"
              >
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${item.dot}`} />
                  <span className="text-xs font-semibold text-slate-700">{item.label}</span>
                </div>
                <p className="mt-1 text-base font-bold text-slate-900">
                  {item.count}{" "}
                  <span className="text-xs font-normal text-slate-500">
                    (%{item.pct})
                  </span>
                </p>
              </div>
            ))}
          </div>
        </div>

        <div className="gov-card p-5 lg:col-span-2">
          <h3 className="text-sm font-bold text-[#0B3D2E]">Hızlı Modül Geçişi</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Sık kullanılan işlemlere tek tıkla ulaşın
          </p>

          <div className="mt-4 space-y-2.5">
            {quickLinks.map(({ id, label, desc, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate && onNavigate(id)}
                className="w-full flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-left hover:border-emerald-300 hover:bg-emerald-50/60 transition group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="rounded-md bg-emerald-50 p-2 text-emerald-700 group-hover:bg-emerald-100">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800 truncate">{label}</p>
                    <p className="text-xs text-slate-500 truncate">{desc}</p>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400 group-hover:text-emerald-700 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
