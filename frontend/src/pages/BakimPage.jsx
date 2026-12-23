import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Edit2,
  Info,
  Loader2,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import ConfirmModal from "../components/ConfirmModal.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import {
  api,
  formatCurrency,
  formatDate,
  getApiErrorMessage,
  matchesTurkishSearch,
} from "../services/api.js";

const getTodayIso = () => {
  const d = new Date();
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
};

export default function BakimPage() {
  const { canRead, canCreate, canUpdate, canDelete } = useAuth();
  const toast = useToast();

  const [bakimlar, setBakimlar] = useState([]);
  const [demirbaslar, setDemirbaslar] = useState([]);
  const [loading, setLoading] = useState(true);

  const [sadeceAcik, setSadeceAcik] = useState(false);
  const [arama, setArama] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [closingMode, setClosingMode] = useState(false);
  const [formData, setFormData] = useState({
    DemirbasID: "",
    ArizaTarihi: getTodayIso(),
    BitisTarihi: "",
    Maliyet: "0",
    YapilanIslem: "",
  });
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchData = useCallback(async () => {
    if (!canRead) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [bakimRes, dmbRes] = await Promise.all([
        api.get("/api/bakimlar", { params: { sadece_acik: sadeceAcik } }),
        api.get("/api/demirbaslar"),
      ]);
      setBakimlar(bakimRes.data || []);
      setDemirbaslar(dmbRes.data || []);
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [canRead, sadeceAcik, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const filteredBakimlar = useMemo(() => {
    const q = arama.trim();
    if (!q) return bakimlar;
    return bakimlar.filter((b) =>
      [b.BarkodNo, b.DemirbasAdi, b.MarkaModel, b.KategoriAdi, b.YapilanIslem]
        .filter(Boolean)
        .some((val) => matchesTurkishSearch(val, q))
    );
  }, [bakimlar, arama]);

  const openCreateModal = () => {
    setEditingItem(null);
    setClosingMode(false);
    setFormError("");
    const firstNonHurda =
      demirbaslar.find((d) => d.Durum !== "Hurda") || demirbaslar[0];
    setFormData({
      DemirbasID: firstNonHurda?.DemirbasID ? String(firstNonHurda.DemirbasID) : "",
      ArizaTarihi: getTodayIso(),
      BitisTarihi: "",
      Maliyet: "0",
      YapilanIslem: "",
    });
    setModalOpen(true);
  };

  const openEditModal = (row, closeNow = false) => {
    setEditingItem(row);
    setClosingMode(closeNow);
    setFormError("");
    setFormData({
      DemirbasID: row.DemirbasID ? String(row.DemirbasID) : "",
      ArizaTarihi: row.ArizaTarihi ? String(row.ArizaTarihi).slice(0, 10) : getTodayIso(),
      BitisTarihi: closeNow
        ? getTodayIso()
        : row.BitisTarihi
        ? String(row.BitisTarihi).slice(0, 10)
        : "",
      Maliyet:
        row.Maliyet !== null && row.Maliyet !== undefined ? String(row.Maliyet) : "0",
      YapilanIslem: row.YapilanIslem || "",
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError("");

    if (!formData.DemirbasID) {
      setFormError("Lütfen bir demirbaş seçiniz.");
      return;
    }

    const maliyet = Number(formData.Maliyet || 0);
    if (Number.isNaN(maliyet) || maliyet < 0) {
      setFormError("Maliyet 0 veya daha büyük olmalıdır.");
      return;
    }

    const payload = {
      DemirbasID: Number(formData.DemirbasID),
      ArizaTarihi: formData.ArizaTarihi || null,
      BitisTarihi: formData.BitisTarihi ? formData.BitisTarihi : null,
      Maliyet: maliyet,
      YapilanIslem: formData.YapilanIslem.trim() || null,
    };

    setSaving(true);
    try {
      if (editingItem) {
        await api.put(`/api/bakimlar/${editingItem.BakimID}`, payload);
        toast.success(
          closingMode
            ? "Bakım kaydı kapatıldı ve demirbaş durumu güncellendi."
            : "Bakım/arıza kaydı güncellendi."
        );
      } else {
        await api.post("/api/bakimlar", payload);
        toast.success("Yeni bakım/arıza kaydı oluşturuldu.");
      }
      setModalOpen(false);
      fetchData();
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/api/bakimlar/${deleteTarget.BakimID}`);
      toast.success("Tamamlanmış bakım/arıza kaydı silindi.");
      setDeleteTarget(null);
      fetchData();
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  if (!canRead) {
    return (
      <div className="gov-card p-6 flex items-start gap-3 border-amber-200 bg-amber-50">
        <Info className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <h2 className="text-sm font-bold text-amber-900">Okuma Yetkisi Gerekli</h2>
          <p className="text-sm text-amber-800 mt-1">
            Bakım ve arıza kayıtlarını görüntülemek için Okuma (OkumaYetki) yetkisine sahip olmanız gerekir.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Üst Başlık ve Yeni Kayıt */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0B3D2E]">Bakım ve Arıza Takibi</h2>
          <p className="text-xs text-slate-500">
            Açık arıza kayıtlarını açın, bakım maliyetlerini izleyin ve tamamlanan bakımları kapatın
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          disabled={!canCreate}
          title={!canCreate ? "Bu işlem için Ekleme yetkiniz yok" : "Yeni bakım/arıza kaydı aç"}
          className="gov-btn-primary"
        >
          <Plus className="h-4 w-4" />
          <span>Yeni Bakım / Arıza</span>
        </button>
      </div>

      {/* Arama ve Açık Arıza Filtresi */}
      <div className="gov-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={arama}
            onChange={(e) => setArama(e.target.value)}
            placeholder="Barkod, demirbaş adı, kategori veya işlem ara..."
            className="gov-input pl-9"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={sadeceAcik}
            onChange={(e) => setSadeceAcik(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 accent-emerald-700 text-emerald-700 focus:ring-emerald-600"
          />
          <span>Sadece Açık Arızalar</span>
        </label>
      </div>

      {/* Bakım Tablosu */}
      <div className="gov-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <Wrench className="h-4 w-4 text-emerald-700" />
            <span>Listelenen Kayıt: {filteredBakimlar.length}</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="gov-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Demirbaş</th>
                <th>Kategori</th>
                <th>Arıza Tarihi</th>
                <th>Bitiş Tarihi</th>
                <th>Durum</th>
                <th className="text-right">Maliyet</th>
                <th>Yapılan İşlem</th>
                <th className="text-right">İşlemler</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    <div className="inline-flex items-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
                      <span>Bakım/arıza kayıtları yükleniyor...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredBakimlar.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    Kayıt bulunamadı.
                  </td>
                </tr>
              ) : (
                filteredBakimlar.map((row) => {
                  const isOpen = row.BitisTarihi === null;
                  return (
                    <tr key={row.BakimID}>
                      <td className="font-mono text-xs text-slate-500">#{row.BakimID}</td>
                      <td>
                        <p className="font-semibold text-slate-900">{row.DemirbasAdi}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="font-mono text-xs text-slate-500">
                            {row.BarkodNo}
                          </span>
                          <StatusBadge value={row.DemirbasDurumu} size="sm" />
                        </div>
                      </td>
                      <td className="text-xs text-slate-700">{row.KategoriAdi}</td>
                      <td className="whitespace-nowrap text-xs text-slate-700">
                        {formatDate(row.ArizaTarihi)}
                      </td>
                      <td className="whitespace-nowrap text-xs text-slate-700">
                        {formatDate(row.BitisTarihi)}
                      </td>
                      <td>
                        <StatusBadge value={row.BakimDurumu} />
                      </td>
                      <td className="text-right font-semibold whitespace-nowrap text-slate-900">
                        {formatCurrency(row.Maliyet)}
                      </td>
                      <td
                        className="text-xs text-slate-600 max-w-xs truncate"
                        title={row.YapilanIslem || ""}
                      >
                        {row.YapilanIslem || "-"}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {isOpen && (
                            <button
                              type="button"
                              onClick={() => openEditModal(row, true)}
                              disabled={!canUpdate}
                              title={
                                !canUpdate
                                  ? "Bu işlem için Güncelleme yetkiniz yok"
                                  : "Bakımı kapat (bitiş tarihi gir)"
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Bakımı Kapat</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(row, false)}
                            disabled={!canUpdate}
                            title={
                              !canUpdate
                                ? "Bu işlem için Güncelleme yetkiniz yok"
                                : "Bakım kaydını düzenle"
                            }
                            className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          {!isOpen && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(row)}
                              disabled={!canDelete}
                              title={
                                !canDelete
                                  ? "Bu işlem için Silme yetkiniz yok"
                                  : "Tamamlanmış bakım kaydını sil"
                              }
                              className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Ekle / Düzenle / Bakımı Kapat Modalı */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
              <h3 className="text-base font-bold text-[#0B3D2E]">
                {closingMode
                  ? "Bakım / Arıza Kaydını Kapat"
                  : editingItem
                  ? "Bakım / Arıza Kaydını Düzenle"
                  : "Yeni Bakım / Arıza Kaydı"}
              </h3>
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4">
              {formError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="gov-label">Demirbaş *</label>
                <select
                  required
                  disabled={Boolean(editingItem)}
                  value={formData.DemirbasID}
                  onChange={(e) =>
                    setFormData({ ...formData, DemirbasID: e.target.value })
                  }
                  className="gov-input"
                >
                  <option value="">Seçiniz...</option>
                  {demirbaslar.map((d) => (
                    <option key={d.DemirbasID} value={d.DemirbasID}>
                      {`${d.BarkodNo} - ${d.DemirbasAdi} [${d.Durum}]`}
                    </option>
                  ))}
                </select>
                {editingItem && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    Mevcut bakım/arıza kaydının demirbaşı değiştirilemez.
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="gov-label">Arıza Tarihi</label>
                  <input
                    type="date"
                    value={formData.ArizaTarihi}
                    onChange={(e) =>
                      setFormData({ ...formData, ArizaTarihi: e.target.value })
                    }
                    className="gov-input"
                  />
                </div>
                <div>
                  <label className="gov-label">Bitiş Tarihi (Açık için boş bırakın)</label>
                  <input
                    type="date"
                    value={formData.BitisTarihi}
                    onChange={(e) =>
                      setFormData({ ...formData, BitisTarihi: e.target.value })
                    }
                    className="gov-input"
                  />
                </div>
              </div>

              <div>
                <label className="gov-label">Maliyet (₺) *</label>
                <input
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={formData.Maliyet}
                  onChange={(e) =>
                    setFormData({ ...formData, Maliyet: e.target.value })
                  }
                  className="gov-input"
                />
              </div>

              <div>
                <label className="gov-label">Yapılan İşlem / Arıza Açıklaması</label>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={formData.YapilanIslem}
                  onChange={(e) =>
                    setFormData({ ...formData, YapilanIslem: e.target.value })
                  }
                  placeholder="Arıza detayı veya yapılan teknik müdahale..."
                  className="gov-input"
                />
              </div>

              <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="gov-btn-secondary"
                >
                  İptal
                </button>
                <button type="submit" disabled={saving} className="gov-btn-primary">
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>
                    {closingMode ? "Bakımı Kapat ve Kaydet" : editingItem ? "Güncelle" : "Kaydet"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Silme Onayı */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        variant="danger"
        loading={deleting}
        title="Bakım / Arıza Kaydını Sil"
        description={
          deleteTarget
            ? `#${deleteTarget.BakimID} numaralı bakım kaydını (${deleteTarget.BarkodNo} - ${deleteTarget.DemirbasAdi}) silmek istediğinize emin misiniz?`
            : ""
        }
        confirmText="Sil"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
