import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Edit2,
  Filter,
  Info,
  Loader2,
  Package,
  Plus,
  RotateCcw,
  Search,
  Trash2,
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
} from "../services/api.js";

const getTodayIso = () => {
  const d = new Date();
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
};

const EMPTY_FORM = {
  BarkodNo: "",
  DemirbasAdi: "",
  MarkaModel: "",
  SeriNo: "",
  AlimTarihi: getTodayIso(),
  AlimFiyati: "",
  Durum: "Depoda",
  KategoriID: "",
  TedarikciID: "",
};

export default function DemirbasPage() {
  const { canRead, canCreate, canUpdate, canDelete } = useAuth();
  const toast = useToast();

  const [demirbaslar, setDemirbaslar] = useState([]);
  const [kategoriler, setKategoriler] = useState([]);
  const [tedarikciler, setTedarikciler] = useState([]);
  const [loading, setLoading] = useState(true);

  const [arama, setArama] = useState("");
  const [durumFiltre, setDurumFiltre] = useState("");
  const [kategoriFiltre, setKategoriFiltre] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [forceTarget, setForceTarget] = useState(null);
  const [forceMessage, setForceMessage] = useState("");
  const [deleting, setDeleting] = useState(false);

  const fetchLookups = useCallback(async () => {
    if (!canRead) return;
    try {
      const [katRes, tedRes] = await Promise.all([
        api.get("/api/kategoriler"),
        api.get("/api/tedarikciler"),
      ]);
      setKategoriler(katRes.data || []);
      setTedarikciler(tedRes.data || []);
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
    }
  }, [canRead, toast]);

  const fetchDemirbaslar = useCallback(
    async (filters = { arama, durum: durumFiltre, kategori_id: kategoriFiltre }) => {
      if (!canRead) {
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const params = {};
        if (filters.arama && filters.arama.trim()) params.arama = filters.arama.trim();
        if (filters.durum) params.durum = filters.durum;
        if (filters.kategori_id) params.kategori_id = Number(filters.kategori_id);

        const response = await api.get("/api/demirbaslar", { params });
        setDemirbaslar(response.data || []);
      } catch (err) {
        const msg = await getApiErrorMessage(err);
        toast.error(msg);
      } finally {
        setLoading(false);
      }
    },
    [arama, durumFiltre, kategoriFiltre, canRead, toast]
  );

  useEffect(() => {
    fetchLookups();
    fetchDemirbaslar({ arama: "", durum: "", kategori_id: "" });
  }, [fetchLookups]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleFilterSubmit = (e) => {
    e.preventDefault();
    fetchDemirbaslar({ arama, durum: durumFiltre, kategori_id: kategoriFiltre });
  };

  const handleResetFilters = () => {
    setArama("");
    setDurumFiltre("");
    setKategoriFiltre("");
    fetchDemirbaslar({ arama: "", durum: "", kategori_id: "" });
  };

  const openCreateModal = () => {
    setEditingItem(null);
    setFormError("");
    setFormData({
      ...EMPTY_FORM,
      AlimTarihi: getTodayIso(),
      KategoriID: kategoriler[0]?.KategoriID ? String(kategoriler[0].KategoriID) : "",
      TedarikciID: tedarikciler[0]?.TedarikciID ? String(tedarikciler[0].TedarikciID) : "",
    });
    setModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setFormError("");
    setFormData({
      BarkodNo: item.BarkodNo || "",
      DemirbasAdi: item.DemirbasAdi || "",
      MarkaModel: item.MarkaModel || "",
      SeriNo: item.SeriNo || "",
      AlimTarihi: item.AlimTarihi ? String(item.AlimTarihi).slice(0, 10) : getTodayIso(),
      AlimFiyati: item.AlimFiyati !== null && item.AlimFiyati !== undefined ? String(item.AlimFiyati) : "",
      Durum: item.Durum || "Depoda",
      KategoriID: item.KategoriID ? String(item.KategoriID) : "",
      TedarikciID: item.TedarikciID ? String(item.TedarikciID) : "",
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError("");

    if (
      !formData.BarkodNo.trim() ||
      !formData.DemirbasAdi.trim() ||
      !formData.SeriNo.trim() ||
      !formData.AlimTarihi ||
      !formData.AlimFiyati ||
      !formData.KategoriID ||
      !formData.TedarikciID
    ) {
      setFormError("Lütfen tüm zorunlu alanları doldurunuz.");
      return;
    }

    const fiyat = Number(formData.AlimFiyati);
    if (Number.isNaN(fiyat) || fiyat <= 0) {
      setFormError("Alım fiyatı 0'dan büyük geçerli bir sayı olmalıdır.");
      return;
    }

    const payload = {
      BarkodNo: formData.BarkodNo.trim(),
      DemirbasAdi: formData.DemirbasAdi.trim(),
      MarkaModel: formData.MarkaModel.trim() || null,
      SeriNo: formData.SeriNo.trim(),
      AlimTarihi: formData.AlimTarihi,
      AlimFiyati: fiyat,
      Durum: formData.Durum,
      KategoriID: Number(formData.KategoriID),
      TedarikciID: Number(formData.TedarikciID),
    };

    setSaving(true);
    try {
      if (editingItem) {
        await api.put(`/api/demirbaslar/${editingItem.DemirbasID}`, payload);
        toast.success("Demirbaş kaydı güncellendi.");
      } else {
        await api.post("/api/demirbaslar", payload);
        toast.success("Yeni demirbaş kaydı oluşturuldu.");
      }
      setModalOpen(false);
      fetchDemirbaslar();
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
      const res = await api.delete(`/api/demirbaslar/${deleteTarget.DemirbasID}`, {
        params: { force: false },
      });
      toast.success(res.data?.message || "Demirbaş silindi ve arşivlendi.");
      setDeleteTarget(null);
      fetchDemirbaslar();
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      if (err?.response?.status === 409) {
        setForceTarget(deleteTarget);
        setForceMessage(msg);
        setDeleteTarget(null);
      } else {
        toast.error(msg);
        setDeleteTarget(null);
      }
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmForceDelete = async () => {
    if (!forceTarget) return;
    setDeleting(true);
    try {
      const res = await api.delete(`/api/demirbaslar/${forceTarget.DemirbasID}`, {
        params: { force: true },
      });
      toast.success(
        res.data?.message || "İlişkili geçmiş temizlenerek demirbaş silindi ve arşivlendi."
      );
      setForceTarget(null);
      setForceMessage("");
      fetchDemirbaslar();
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
      setForceTarget(null);
      setForceMessage("");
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
            Demirbaş kayıtlarını görüntülemek için Okuma (OkumaYetki) yetkisine sahip olmanız gerekir.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Üst Başlık & Yeni Ekle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0B3D2E]">Demirbaş Envanteri</h2>
          <p className="text-xs text-slate-500">
            Kurum demirbaşlarını arayın, durum ve kategoriye göre filtreleyin veya yönetin
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          disabled={!canCreate}
          title={!canCreate ? "Bu işlem için Ekleme yetkiniz yok" : "Yeni demirbaş ekle"}
          className="gov-btn-primary"
        >
          <Plus className="h-4 w-4" />
          <span>Yeni Demirbaş Ekle</span>
        </button>
      </div>

      {/* Filtre Çubuğu */}
      <form onSubmit={handleFilterSubmit} className="gov-card p-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-5">
            <label className="gov-label">Hızlı Arama (Ad, Barkod, Seri No, Marka)</label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={arama}
                onChange={(e) => setArama(e.target.value)}
                placeholder="Örn: DMB-2020-0001 veya Dizüstü..."
                className="gov-input pl-9"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="gov-label">Durum</label>
            <select
              value={durumFiltre}
              onChange={(e) => setDurumFiltre(e.target.value)}
              className="gov-input"
            >
              <option value="">Tümü</option>
              <option value="Depoda">Depoda</option>
              <option value="Zimmetli">Zimmetli</option>
              <option value="Arizali">Arızalı</option>
              <option value="Hurda">Hurda</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <label className="gov-label">Kategori</label>
            <select
              value={kategoriFiltre}
              onChange={(e) => setKategoriFiltre(e.target.value)}
              className="gov-input"
            >
              <option value="">Tüm Kategoriler</option>
              {kategoriler.map((k) => (
                <option key={k.KategoriID} value={k.KategoriID}>
                  {k.KategoriAdi}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2 flex gap-2">
            <button type="submit" className="gov-btn-primary flex-1">
              <Filter className="h-4 w-4" />
              <span>Filtrele</span>
            </button>
            <button
              type="button"
              onClick={handleResetFilters}
              title="Filtreleri sıfırla"
              className="gov-btn-secondary px-3"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>
        </div>
      </form>

      {/* Demirbaş Tablosu */}
      <div className="gov-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <Package className="h-4 w-4 text-emerald-700" />
            <span>Listelenen Kayıt: {demirbaslar.length}</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="gov-table">
            <thead>
              <tr>
                <th>Barkod No</th>
                <th>Demirbaş Adı &amp; Marka</th>
                <th>Seri No</th>
                <th>Kategori / Tedarikçi</th>
                <th>Alım Tarihi</th>
                <th className="text-right">Alım Fiyatı</th>
                <th>Durum</th>
                <th>Aktif Zimmetli</th>
                <th className="text-right">İşlemler</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    <div className="inline-flex items-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
                      <span>Demirbaş listesi yükleniyor...</span>
                    </div>
                  </td>
                </tr>
              ) : demirbaslar.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    Kriterlere uygun demirbaş kaydı bulunamadı.
                  </td>
                </tr>
              ) : (
                demirbaslar.map((item) => (
                  <tr key={item.DemirbasID}>
                    <td className="font-mono text-xs font-semibold text-[#0B3D2E] whitespace-nowrap">
                      {item.BarkodNo}
                    </td>
                    <td>
                      <p className="font-semibold text-slate-900">{item.DemirbasAdi}</p>
                      {item.MarkaModel && (
                        <p className="text-xs text-slate-500">{item.MarkaModel}</p>
                      )}
                    </td>
                    <td className="font-mono text-xs text-slate-600 whitespace-nowrap">
                      {item.SeriNo}
                    </td>
                    <td>
                      <p className="text-xs font-medium text-slate-800">{item.KategoriAdi}</p>
                      <p className="text-xs text-slate-500">{item.TedarikciFirma}</p>
                    </td>
                    <td className="whitespace-nowrap text-xs text-slate-700">
                      {formatDate(item.AlimTarihi)}
                    </td>
                    <td className="text-right font-semibold whitespace-nowrap text-slate-900">
                      {formatCurrency(item.AlimFiyati)}
                    </td>
                    <td>
                      <StatusBadge value={item.Durum} />
                    </td>
                    <td>
                      {item.ZimmetliPersonel ? (
                        <div>
                          <p className="text-xs font-semibold text-slate-800">
                            {item.ZimmetliPersonel}
                          </p>
                          <p className="text-[11px] text-slate-500">{item.ZimmetliBirim}</p>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">-</span>
                      )}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          disabled={!canUpdate}
                          title={
                            !canUpdate
                              ? "Bu işlem için Güncelleme yetkiniz yok"
                              : "Demirbaş düzenle"
                          }
                          className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(item)}
                          disabled={!canDelete}
                          title={
                            !canDelete
                              ? "Bu işlem için Silme yetkiniz yok"
                              : "Demirbaş sil ve arşivle"
                          }
                          className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Ekle / Düzenle Modalı */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
              <h3 className="text-base font-bold text-[#0B3D2E]">
                {editingItem ? "Demirbaş Kaydını Güncelle" : "Yeni Demirbaş Ekle"}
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

            <form onSubmit={handleSave} className="overflow-y-auto p-5 space-y-4">
              {formError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="gov-label">Barkod No *</label>
                  <input
                    type="text"
                    required
                    value={formData.BarkodNo}
                    onChange={(e) => setFormData({ ...formData, BarkodNo: e.target.value })}
                    placeholder="Örn: DMB-2026-0020"
                    className="gov-input"
                  />
                </div>
                <div>
                  <label className="gov-label">Seri No *</label>
                  <input
                    type="text"
                    required
                    value={formData.SeriNo}
                    onChange={(e) => setFormData({ ...formData, SeriNo: e.target.value })}
                    placeholder="Örn: SN-XYZ-2026-001"
                    className="gov-input"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="gov-label">Demirbaş Adı *</label>
                  <input
                    type="text"
                    required
                    value={formData.DemirbasAdi}
                    onChange={(e) =>
                      setFormData({ ...formData, DemirbasAdi: e.target.value })
                    }
                    placeholder="Örn: Dizüstü Bilgisayar"
                    className="gov-input"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="gov-label">Marka / Model</label>
                  <input
                    type="text"
                    value={formData.MarkaModel}
                    onChange={(e) =>
                      setFormData({ ...formData, MarkaModel: e.target.value })
                    }
                    placeholder="Örn: Lenovo ThinkPad T14"
                    className="gov-input"
                  />
                </div>

                <div>
                  <label className="gov-label">Alım Tarihi *</label>
                  <input
                    type="date"
                    required
                    value={formData.AlimTarihi}
                    onChange={(e) =>
                      setFormData({ ...formData, AlimTarihi: e.target.value })
                    }
                    className="gov-input"
                  />
                </div>

                <div>
                  <label className="gov-label">Alım Fiyatı (₺) *</label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    value={formData.AlimFiyati}
                    onChange={(e) =>
                      setFormData({ ...formData, AlimFiyati: e.target.value })
                    }
                    placeholder="Örn: 25000.00"
                    className="gov-input"
                  />
                </div>

                <div>
                  <label className="gov-label">Kategori *</label>
                  <select
                    required
                    value={formData.KategoriID}
                    onChange={(e) =>
                      setFormData({ ...formData, KategoriID: e.target.value })
                    }
                    className="gov-input"
                  >
                    <option value="">Seçiniz...</option>
                    {kategoriler.map((k) => (
                      <option key={k.KategoriID} value={k.KategoriID}>
                        {k.KategoriAdi}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="gov-label">Tedarikçi *</label>
                  <select
                    required
                    value={formData.TedarikciID}
                    onChange={(e) =>
                      setFormData({ ...formData, TedarikciID: e.target.value })
                    }
                    className="gov-input"
                  >
                    <option value="">Seçiniz...</option>
                    {tedarikciler.map((t) => (
                      <option key={t.TedarikciID} value={t.TedarikciID}>
                        {t.FirmaAdi}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="gov-label">Durum *</label>
                  {(() => {
                    const durumLocked = Boolean(
                      editingItem &&
                        (editingItem.AktifZimmetID || editingItem.AcikBakimID)
                    );
                    return (
                      <>
                        <select
                          value={formData.Durum}
                          disabled={durumLocked}
                          onChange={(e) =>
                            setFormData({ ...formData, Durum: e.target.value })
                          }
                          className="gov-input"
                        >
                          <option value="Depoda">Depoda</option>
                          {formData.Durum === "Zimmetli" && (
                            <option value="Zimmetli">Zimmetli</option>
                          )}
                          {formData.Durum === "Arizali" && (
                            <option value="Arizali">Arızalı</option>
                          )}
                          <option value="Hurda">Hurda</option>
                        </select>
                        <p className="mt-1 text-[11px] text-slate-500">
                          {durumLocked
                            ? "Aktif zimmeti veya açık bakımı olan demirbaşın durumu bu ekrandan değiştirilemez; Zimmet veya Bakım ekranını kullanınız."
                            : !editingItem
                            ? "Yeni demirbaş 'Depoda' veya 'Hurda' eklenebilir; zimmet ve arıza geçişleri ilgili işlem ekranlarından tetikleyicilerle yönetilir."
                            : "Zimmetli ve Arızalı durum geçişleri Zimmet İşlemleri ile Bakım / Arıza Takibi ekranlarından otomatik yönetilir."}
                        </p>
                      </>
                    );
                  })()}
                </div>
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
                  <span>{editingItem ? "Güncelle" : "Kaydet"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* İlk Silme Onay Modalı */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        variant="danger"
        loading={deleting}
        title="Demirbaş Kaydını Sil ve Arşivle"
        description={
          deleteTarget
            ? `'${deleteTarget.DemirbasAdi}' (${deleteTarget.BarkodNo}) kaydını silmek istediğinize emin misiniz?`
            : ""
        }
        detail="Silme işlemi gerçekleştirildiğinde SQL Server üzerindeki TR_Demirbas_SilmeArsivle tetikleyicisi çalışır ve kayıt otomatik olarak SILINMIS_DEMIRBAS_KAYIT arşiv tablosuna kullanıcı adınızla kaydedilir."
        confirmText="Sil ve Arşivle"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* İkinci Force Onay Modalı (HTTP 409 Geçmiş Kayıtlar Varsa) */}
      <ConfirmModal
        open={Boolean(forceTarget)}
        variant="warning"
        loading={deleting}
        title="Geçmiş Kayıtları Temizleyerek Sil"
        description={
          forceTarget
            ? `'${forceTarget.DemirbasAdi}' (${forceTarget.BarkodNo}) için ilişkili geçmiş kayıtlar bulundu.`
            : ""
        }
        detail={
          forceMessage ||
          "Bu demirbaşa ait iade edilmiş eski zimmet veya bakım/arıza kayıtları temizlenerek demirbaş SILINMIS_DEMIRBAS_KAYIT tablosuna arşivlenecektir. Onaylıyor musunuz?"
        }
        confirmText="Evet, Geçmişi Temizle ve Sil"
        onConfirm={handleConfirmForceDelete}
        onCancel={() => {
          setForceTarget(null);
          setForceMessage("");
        }}
      />
    </div>
  );
}
