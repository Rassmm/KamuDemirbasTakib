import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Edit2,
  Loader2,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import ConfirmModal from "../components/ConfirmModal.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { api, getApiErrorMessage } from "../services/api.js";

const EMPTY_FORM = {
  KullaniciAdi: "",
  Sifre: "",
  Rol: "Izleyici",
  OkumaYetki: true,
  EklemeYetki: false,
  GuncellemeYetki: false,
  SilmeYetki: false,
};

const PERMISSION_COLUMNS = [
  { key: "OkumaYetki", label: "Okuma" },
  { key: "EklemeYetki", label: "Ekleme" },
  { key: "GuncellemeYetki", label: "Güncelleme" },
  { key: "SilmeYetki", label: "Silme" },
];

export default function KullaniciPage() {
  const { user, isAdmin, refreshUser } = useAuth();
  const toast = useToast();

  const [kullanicilar, setKullanicilar] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updatingCell, setUpdatingCell] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchKullanicilar = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await api.get("/api/kullanicilar");
      setKullanicilar(res.data || []);
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, toast]);

  useEffect(() => {
    fetchKullanicilar();
  }, [fetchKullanicilar]);

  const isMainAdminRow = (row) =>
    String(row?.KullaniciAdi || "").toLowerCase() === "admin";

  const handleTogglePermission = async (row, permKey) => {
    if (isMainAdminRow(row) || row?.Rol === "Admin") return;

    const cellKey = `${row.KullaniciID}_${permKey}`;
    setUpdatingCell(cellKey);

    const payload = {
      KullaniciAdi: row.KullaniciAdi,
      Rol: row.Rol,
      OkumaYetki: Boolean(row.OkumaYetki),
      EklemeYetki: Boolean(row.EklemeYetki),
      GuncellemeYetki: Boolean(row.GuncellemeYetki),
      SilmeYetki: Boolean(row.SilmeYetki),
      [permKey]: !row[permKey],
    };

    try {
      const res = await api.put(`/api/kullanicilar/${row.KullaniciID}`, payload);
      const updated = res.data;
      setKullanicilar((prev) =>
        prev.map((item) =>
          item.KullaniciID === row.KullaniciID ? updated : item
        )
      );
      if (user?.KullaniciID === row.KullaniciID) {
        await refreshUser();
      }
      const permLabel =
        PERMISSION_COLUMNS.find((col) => col.key === permKey)?.label || permKey;
      toast.success(
        `${row.KullaniciAdi} kullanıcısının ${permLabel} yetkisi güncellendi.`
      );
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
    } finally {
      setUpdatingCell("");
    }
  };

  const openCreateModal = () => {
    setEditingItem(null);
    setFormError("");
    setFormData(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (row) => {
    setEditingItem(row);
    setFormError("");
    setFormData({
      KullaniciAdi: row.KullaniciAdi || "",
      Sifre: "",
      Rol: row.Rol || "Izleyici",
      OkumaYetki: Boolean(row.OkumaYetki),
      EklemeYetki: Boolean(row.EklemeYetki),
      GuncellemeYetki: Boolean(row.GuncellemeYetki),
      SilmeYetki: Boolean(row.SilmeYetki),
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError("");

    if (!formData.KullaniciAdi.trim()) {
      setFormError("Kullanıcı adı zorunludur.");
      return;
    }
    if (!editingItem && !formData.Sifre) {
      setFormError("Yeni kullanıcı için şifre zorunludur.");
      return;
    }

    setSaving(true);
    try {
      if (editingItem) {
        const payload = {
          KullaniciAdi: formData.KullaniciAdi.trim(),
          Rol: formData.Rol,
          OkumaYetki: Boolean(formData.OkumaYetki),
          EklemeYetki: Boolean(formData.EklemeYetki),
          GuncellemeYetki: Boolean(formData.GuncellemeYetki),
          SilmeYetki: Boolean(formData.SilmeYetki),
        };
        if (formData.Sifre) {
          payload.Sifre = formData.Sifre;
        }
        await api.put(`/api/kullanicilar/${editingItem.KullaniciID}`, payload);
        if (user?.KullaniciID === editingItem.KullaniciID) {
          await refreshUser();
        }
        toast.success("Kullanıcı bilgileri güncellendi.");
      } else {
        await api.post("/api/kullanicilar", {
          KullaniciAdi: formData.KullaniciAdi.trim(),
          Sifre: formData.Sifre,
          Rol: formData.Rol,
          OkumaYetki: Boolean(formData.OkumaYetki),
          EklemeYetki: Boolean(formData.EklemeYetki),
          GuncellemeYetki: Boolean(formData.GuncellemeYetki),
          SilmeYetki: Boolean(formData.SilmeYetki),
        });
        toast.success("Yeni kullanıcı oluşturuldu.");
      }
      setModalOpen(false);
      fetchKullanicilar();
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
      const res = await api.delete(`/api/kullanicilar/${deleteTarget.KullaniciID}`);
      toast.success(res.data?.message || "Kullanıcı silindi.");
      setDeleteTarget(null);
      fetchKullanicilar();
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="gov-card p-6 flex items-start gap-3 border-red-200 bg-red-50">
        <ShieldAlert className="h-5 w-5 text-red-700 shrink-0 mt-0.5" />
        <div>
          <h2 className="text-sm font-bold text-red-900">Erişim Engellendi (Sadece Admin)</h2>
          <p className="text-sm text-red-800 mt-1">
            Kullanıcı ve Yetki Yönetimi modülüne yalnızca Admin rolüne sahip yöneticiler erişebilir.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0B3D2E]">Kullanıcı &amp; Yetki Yönetimi</h2>
          <p className="text-xs text-slate-500">
            Sistem kullanıcılarını yönetin; Okuma, Ekleme, Güncelleme ve Silme yetkilerini anlık düzenleyin
          </p>
        </div>
        <button type="button" onClick={openCreateModal} className="gov-btn-primary">
          <Plus className="h-4 w-4" />
          <span>Yeni Kullanıcı Ekle</span>
        </button>
      </div>

      <div className="gov-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <ShieldCheck className="h-4 w-4 text-emerald-700" />
            <span>Kayıtlı Kullanıcı: {kullanicilar.length}</span>
          </div>
          <span className="text-[11px] text-slate-500">
            Ana Admin hesabının yetkileri güvenlik amacıyla kilitlidir
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="gov-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Kullanıcı Adı</th>
                <th>Rol</th>
                <th className="text-center">Okuma</th>
                <th className="text-center">Ekleme</th>
                <th className="text-center">Güncelleme</th>
                <th className="text-center">Silme</th>
                <th className="text-right">İşlemler</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    <div className="inline-flex items-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
                      <span>Kullanıcılar yükleniyor...</span>
                    </div>
                  </td>
                </tr>
              ) : kullanicilar.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    Kullanıcı kaydı bulunamadı.
                  </td>
                </tr>
              ) : (
                kullanicilar.map((row) => {
                  const lockedAdmin = isMainAdminRow(row);
                  const isSelf = row.KullaniciID === user?.KullaniciID;
                  const deleteDisabled = lockedAdmin || isSelf;

                  return (
                    <tr key={row.KullaniciID}>
                      <td className="font-mono text-xs text-slate-500">#{row.KullaniciID}</td>
                      <td>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">{row.KullaniciAdi}</span>
                          {lockedAdmin && (
                            <span
                              title="Ana Admin Hesabı"
                              className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 border border-emerald-200"
                            >
                              <Lock className="h-2.5 w-2.5" />
                              Ana Yönetici
                            </span>
                          )}
                          {isSelf && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                              Siz
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <StatusBadge value={row.Rol} />
                      </td>

                      {PERMISSION_COLUMNS.map(({ key, label }) => {
                        const cellKey = `${row.KullaniciID}_${key}`;
                        const busy = updatingCell === cellKey;
                        return (
                          <td key={key} className="text-center">
                            <div className="inline-flex items-center justify-center">
                              {busy ? (
                                <Loader2 className="h-4 w-4 animate-spin text-emerald-700" />
                              ) : (
                                <input
                                  type="checkbox"
                                  checked={Boolean(row.Rol === "Admin" ? true : row[key])}
                                  disabled={lockedAdmin || row.Rol === "Admin" || updatingCell !== ""}
                                  onChange={() => handleTogglePermission(row, key)}
                                  title={
                                    lockedAdmin
                                      ? "Ana Admin yetkileri değiştirilemez"
                                      : row.Rol === "Admin"
                                      ? "Admin rolündeki kullanıcılar otomatik olarak tüm yetkilere sahiptir"
                                      : `${row.KullaniciAdi} - ${label} yetkisini değiştir`
                                  }
                                  className="h-4 w-4 rounded border-slate-300 accent-emerald-700 text-emerald-700 focus:ring-emerald-600 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                                />
                              )}
                            </div>
                          </td>
                        );
                      })}

                      <td className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(row)}
                            title="Kullanıcı rol ve şifresini düzenle"
                            className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(row)}
                            disabled={deleteDisabled}
                            title={
                              lockedAdmin
                                ? "Ana Admin hesabı silinemez"
                                : isSelf
                                ? "Kendi aktif oturumunuzu silemezsiniz"
                                : "Kullanıcıyı sil"
                            }
                            className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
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

      {/* Ekle / Düzenle Modalı */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
              <h3 className="text-base font-bold text-[#0B3D2E]">
                {editingItem ? "Kullanıcı Bilgilerini Düzenle" : "Yeni Kullanıcı Ekle"}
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
                <label className="gov-label">Kullanıcı Adı *</label>
                <input
                  type="text"
                  required
                  disabled={Boolean(editingItem && isMainAdminRow(editingItem))}
                  value={formData.KullaniciAdi}
                  onChange={(e) =>
                    setFormData({ ...formData, KullaniciAdi: e.target.value })
                  }
                  className="gov-input"
                />
              </div>

              <div>
                <label className="gov-label">
                  {editingItem ? "Yeni Şifre (Değiştirmek için doldurun)" : "Şifre *"}
                </label>
                <input
                  type="password"
                  required={!editingItem}
                  value={formData.Sifre}
                  onChange={(e) => setFormData({ ...formData, Sifre: e.target.value })}
                  placeholder={editingItem ? "Mevcut şifreyi korumak için boş bırakın" : ""}
                  className="gov-input"
                />
              </div>

              <div>
                <label className="gov-label">Rol *</label>
                <select
                  value={formData.Rol}
                  disabled={Boolean(editingItem && isMainAdminRow(editingItem))}
                  onChange={(e) => {
                    const nextRol = e.target.value;
                    if (nextRol === "Admin") {
                      setFormData({
                        ...formData,
                        Rol: nextRol,
                        OkumaYetki: true,
                        EklemeYetki: true,
                        GuncellemeYetki: true,
                        SilmeYetki: true,
                      });
                    } else {
                      setFormData({ ...formData, Rol: nextRol });
                    }
                  }}
                  className="gov-input"
                >
                  <option value="Admin">Admin</option>
                  <option value="Personel">Personel</option>
                  <option value="Izleyici">Izleyici</option>
                </select>
              </div>

              <div>
                <p className="gov-label mb-2">İşlem Yetkileri</p>
                <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  {PERMISSION_COLUMNS.map(({ key, label }) => {
                    const permDisabled = Boolean(
                      (editingItem && isMainAdminRow(editingItem)) ||
                        formData.Rol === "Admin"
                    );
                    return (
                      <label
                        key={key}
                        className={`inline-flex items-center gap-2 text-sm text-slate-700 ${
                          permDisabled ? "cursor-not-allowed opacity-70" : "cursor-pointer"
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={permDisabled}
                          checked={Boolean(formData[key])}
                          onChange={(e) =>
                            setFormData({ ...formData, [key]: e.target.checked })
                          }
                          className="h-4 w-4 rounded border-slate-300 accent-emerald-700 text-emerald-700 focus:ring-emerald-600 disabled:cursor-not-allowed"
                        />
                        <span>{label}</span>
                      </label>
                    );
                  })}
                </div>
                {formData.Rol === "Admin" && (
                  <p className="mt-1.5 text-[11px] text-emerald-700 font-medium">
                    Admin rolü otomatik olarak tüm yetkilere sahiptir.
                  </p>
                )}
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
                  <span>{editingItem ? "Güncelle" : "Oluştur"}</span>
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
        title="Kullanıcıyı Sil"
        description={
          deleteTarget
            ? `'${deleteTarget.KullaniciAdi}' kullanıcısını sistemden silmek istediğinize emin misiniz?`
            : ""
        }
        detail="Kullanıcı tarafından yapılmış geçmiş zimmet kayıtları varsa veri bütünlüğü nedeniyle silme işlemi engellenecektir."
        confirmText="Sil"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
