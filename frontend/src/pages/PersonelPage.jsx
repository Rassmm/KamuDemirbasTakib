import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Edit2,
  Info,
  Loader2,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import ConfirmModal from "../components/ConfirmModal.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { api, getApiErrorMessage, matchesTurkishSearch } from "../services/api.js";

const EMPTY_FORM = {
  SicilNo: "",
  Ad: "",
  Soyad: "",
  Unvan: "",
  AktifMi: true,
  BirimID: "",
};

export default function PersonelPage() {
  const { canRead, canCreate, canUpdate, canDelete } = useAuth();
  const toast = useToast();

  const [personeller, setPersoneller] = useState([]);
  const [birimler, setBirimler] = useState([]);
  const [loading, setLoading] = useState(true);

  const [arama, setArama] = useState("");
  const [aktifFiltre, setAktifFiltre] = useState("all");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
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
      const [perRes, birimRes] = await Promise.all([
        api.get("/api/personeller"),
        api.get("/api/birimler"),
      ]);
      setPersoneller(perRes.data || []);
      setBirimler(birimRes.data || []);
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [canRead, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const filteredPersoneller = useMemo(() => {
    const q = arama.trim();
    return personeller.filter((p) => {
      if (aktifFiltre === "aktif" && !p.AktifMi) return false;
      if (aktifFiltre === "pasif" && p.AktifMi) return false;
      if (!q) return true;
      return [p.SicilNo, p.Ad, p.Soyad, p.AdSoyad, p.Unvan, p.BirimAdi]
        .filter(Boolean)
        .some((v) => matchesTurkishSearch(v, q));
    });
  }, [personeller, arama, aktifFiltre]);

  const openCreateModal = () => {
    setEditingItem(null);
    setFormError("");
    setFormData({
      ...EMPTY_FORM,
      BirimID: birimler[0]?.BirimID ? String(birimler[0].BirimID) : "",
    });
    setModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setFormError("");
    setFormData({
      SicilNo: item.SicilNo || "",
      Ad: item.Ad || "",
      Soyad: item.Soyad || "",
      Unvan: item.Unvan || "",
      AktifMi: Boolean(item.AktifMi),
      BirimID: item.BirimID ? String(item.BirimID) : "",
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError("");

    if (!formData.SicilNo.trim() || !formData.Ad.trim() || !formData.Soyad.trim() || !formData.BirimID) {
      setFormError("Lütfen tüm zorunlu alanları doldurunuz.");
      return;
    }

    const payload = {
      SicilNo: formData.SicilNo.trim(),
      Ad: formData.Ad.trim(),
      Soyad: formData.Soyad.trim(),
      Unvan: formData.Unvan.trim() || null,
      AktifMi: Boolean(formData.AktifMi),
      BirimID: Number(formData.BirimID),
    };

    setSaving(true);
    try {
      if (editingItem) {
        await api.put(`/api/personeller/${editingItem.PersonelID}`, payload);
        toast.success("Personel kaydı güncellendi.");
      } else {
        await api.post("/api/personeller", payload);
        toast.success("Yeni personel kaydı eklendi.");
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
      await api.delete(`/api/personeller/${deleteTarget.PersonelID}`);
      toast.success("Personel kaydı silindi.");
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
            Personel listesini görüntülemek için Okuma (OkumaYetki) yetkisine sahip olmanız gerekir.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0B3D2E]">Personel Yönetimi</h2>
          <p className="text-xs text-slate-500">
            Kurum personel sicil kayıtlarını, birim atamalarını ve aktiflik durumlarını yönetin
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          disabled={!canCreate}
          title={!canCreate ? "Bu işlem için Ekleme yetkiniz yok" : "Yeni personel ekle"}
          className="gov-btn-primary"
        >
          <Plus className="h-4 w-4" />
          <span>Yeni Personel Ekle</span>
        </button>
      </div>

      <div className="gov-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={arama}
            onChange={(e) => setArama(e.target.value)}
            placeholder="Sicil no, ad, soyad, ünvan veya birim ara..."
            className="gov-input pl-9"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-600">Aktiflik:</span>
          <select
            value={aktifFiltre}
            onChange={(e) => setAktifFiltre(e.target.value)}
            className="gov-input w-40"
          >
            <option value="all">Tümü</option>
            <option value="aktif">Aktif</option>
            <option value="pasif">Pasif</option>
          </select>
        </div>
      </div>

      <div className="gov-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <Users className="h-4 w-4 text-emerald-700" />
            <span>Listelenen Personel: {filteredPersoneller.length}</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="gov-table">
            <thead>
              <tr>
                <th>Sicil No</th>
                <th>Adı Soyadı</th>
                <th>Ünvan</th>
                <th>Birim</th>
                <th>Durum</th>
                <th className="text-right">İşlemler</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    <div className="inline-flex items-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
                      <span>Personel listesi yükleniyor...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredPersoneller.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    Kriterlere uygun personel kaydı bulunamadı.
                  </td>
                </tr>
              ) : (
                filteredPersoneller.map((item) => (
                  <tr key={item.PersonelID}>
                    <td className="font-mono text-xs font-semibold text-[#0B3D2E]">
                      {item.SicilNo}
                    </td>
                    <td className="font-semibold text-slate-900">
                      {item.AdSoyad || `${item.Ad} ${item.Soyad}`}
                    </td>
                    <td className="text-slate-700">{item.Unvan || "-"}</td>
                    <td className="text-slate-700">{item.BirimAdi}</td>
                    <td>
                      <StatusBadge value={Boolean(item.AktifMi)} />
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
                              : "Personel düzenle"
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
                              : "Personel sil"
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
          <div className="w-full max-w-lg rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
              <h3 className="text-base font-bold text-[#0B3D2E]">
                {editingItem ? "Personel Kaydını Güncelle" : "Yeni Personel Ekle"}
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="gov-label">Sicil No *</label>
                  <input
                    type="text"
                    required
                    value={formData.SicilNo}
                    onChange={(e) => setFormData({ ...formData, SicilNo: e.target.value })}
                    placeholder="Örn: KM-2026-011"
                    className="gov-input"
                  />
                </div>
                <div>
                  <label className="gov-label">Birim *</label>
                  <select
                    required
                    value={formData.BirimID}
                    onChange={(e) => setFormData({ ...formData, BirimID: e.target.value })}
                    className="gov-input"
                  >
                    <option value="">Seçiniz...</option>
                    {birimler.map((b) => (
                      <option key={b.BirimID} value={b.BirimID}>
                        {b.BirimAdi}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="gov-label">Ad *</label>
                  <input
                    type="text"
                    required
                    value={formData.Ad}
                    onChange={(e) => setFormData({ ...formData, Ad: e.target.value })}
                    className="gov-input"
                  />
                </div>

                <div>
                  <label className="gov-label">Soyad *</label>
                  <input
                    type="text"
                    required
                    value={formData.Soyad}
                    onChange={(e) => setFormData({ ...formData, Soyad: e.target.value })}
                    className="gov-input"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="gov-label">Ünvan</label>
                  <input
                    type="text"
                    value={formData.Unvan}
                    onChange={(e) => setFormData({ ...formData, Unvan: e.target.value })}
                    placeholder="Örn: Sistem Uzmanı"
                    className="gov-input"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formData.AktifMi}
                  onChange={(e) => setFormData({ ...formData, AktifMi: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 accent-emerald-700 text-emerald-700 focus:ring-emerald-600"
                />
                <span>Personel Aktif (AktifMi = 1)</span>
              </label>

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

      {/* Silme Onay Modalı */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        variant="danger"
        loading={deleting}
        title="Personel Kaydını Sil"
        description={
          deleteTarget
            ? `'${deleteTarget.Ad} ${deleteTarget.Soyad}' (${deleteTarget.SicilNo}) kaydını silmek istediğinize emin misiniz?`
            : ""
        }
        detail="Personelin geçmiş veya aktif zimmet kayıtları varsa veritabanı bütünlüğü (ON DELETE NO ACTION) gereği silme işlemi engellenecektir."
        confirmText="Sil"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
