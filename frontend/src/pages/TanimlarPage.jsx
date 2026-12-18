import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Building2,
  DoorOpen,
  Edit2,
  FolderKanban,
  Info,
  Loader2,
  Plus,
  Search,
  Trash2,
  Truck,
  X,
} from "lucide-react";
import ConfirmModal from "../components/ConfirmModal.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { api, getApiErrorMessage } from "../services/api.js";

const TABS = [
  { id: "birimler", label: "Birimler", Icon: Building2, endpoint: "/api/birimler", idKey: "BirimID" },
  { id: "odalar", label: "Oda / Lokasyonlar", Icon: DoorOpen, endpoint: "/api/odalar", idKey: "OdaID" },
  { id: "kategoriler", label: "Kategoriler", Icon: FolderKanban, endpoint: "/api/kategoriler", idKey: "KategoriID" },
  { id: "tedarikciler", label: "Tedarikçiler", Icon: Truck, endpoint: "/api/tedarikciler", idKey: "TedarikciID" },
];

export default function TanimlarPage() {
  const { canRead, canCreate, canUpdate, canDelete } = useAuth();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState("birimler");
  const [dataMap, setDataMap] = useState({
    birimler: [],
    odalar: [],
    kategoriler: [],
    tedarikciler: [],
  });
  const [loading, setLoading] = useState(true);
  const [arama, setArama] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [formData, setFormData] = useState({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchAll = useCallback(async () => {
    if (!canRead) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [birRes, odaRes, katRes, tedRes] = await Promise.all([
        api.get("/api/birimler"),
        api.get("/api/odalar"),
        api.get("/api/kategoriler"),
        api.get("/api/tedarikciler"),
      ]);
      setDataMap({
        birimler: birRes.data || [],
        odalar: odaRes.data || [],
        kategoriler: katRes.data || [],
        tedarikciler: tedRes.data || [],
      });
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [canRead, toast]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  const activeTabConfig = TABS.find((t) => t.id === activeTab) || TABS[0];
  const currentRows = dataMap[activeTab] || [];

  const filteredRows = useMemo(() => {
    const q = arama.trim().toLocaleLowerCase("tr-TR");
    if (!q) return currentRows;
    return currentRows.filter((row) =>
      Object.values(row)
        .filter((v) => v !== null && v !== undefined)
        .some((v) => String(v).toLocaleLowerCase("tr-TR").includes(q))
    );
  }, [currentRows, arama]);

  const openCreateModal = () => {
    setEditingItem(null);
    setFormError("");
    if (activeTab === "birimler") {
      setFormData({ BirimAdi: "", DahiliTel: "" });
    } else if (activeTab === "odalar") {
      setFormData({
        OdaNo: "",
        KatNo: "",
        BirimID: dataMap.birimler[0]?.BirimID ? String(dataMap.birimler[0].BirimID) : "",
      });
    } else if (activeTab === "kategoriler") {
      setFormData({ KategoriAdi: "", AmortismanYili: "5" });
    } else {
      setFormData({ VergiNo: "", FirmaAdi: "", Telefon: "" });
    }
    setModalOpen(true);
  };

  const openEditModal = (row) => {
    setEditingItem(row);
    setFormError("");
    if (activeTab === "birimler") {
      setFormData({
        BirimAdi: row.BirimAdi || "",
        DahiliTel: row.DahiliTel || "",
      });
    } else if (activeTab === "odalar") {
      setFormData({
        OdaNo: row.OdaNo || "",
        KatNo: row.KatNo || "",
        BirimID: row.BirimID ? String(row.BirimID) : "",
      });
    } else if (activeTab === "kategoriler") {
      setFormData({
        KategoriAdi: row.KategoriAdi || "",
        AmortismanYili: row.AmortismanYili ? String(row.AmortismanYili) : "5",
      });
    } else {
      setFormData({
        VergiNo: row.VergiNo || "",
        FirmaAdi: row.FirmaAdi || "",
        Telefon: row.Telefon || "",
      });
    }
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setFormError("");

    let payload = {};
    if (activeTab === "birimler") {
      if (!formData.BirimAdi?.trim()) {
        setFormError("Birim adı zorunludur.");
        return;
      }
      payload = {
        BirimAdi: formData.BirimAdi.trim(),
        DahiliTel: formData.DahiliTel?.trim() || null,
      };
    } else if (activeTab === "odalar") {
      if (!formData.OdaNo?.trim() || !formData.KatNo?.trim() || !formData.BirimID) {
        setFormError("Oda No, Kat No ve Birim zorunludur.");
        return;
      }
      payload = {
        OdaNo: formData.OdaNo.trim(),
        KatNo: formData.KatNo.trim(),
        BirimID: Number(formData.BirimID),
      };
    } else if (activeTab === "kategoriler") {
      const yil = Number(formData.AmortismanYili);
      if (!formData.KategoriAdi?.trim() || Number.isNaN(yil) || yil <= 0) {
        setFormError("Kategori adı ve 0'dan büyük amortisman yılı zorunludur.");
        return;
      }
      payload = {
        KategoriAdi: formData.KategoriAdi.trim(),
        AmortismanYili: yil,
      };
    } else {
      if (!formData.VergiNo?.trim() || !formData.FirmaAdi?.trim()) {
        setFormError("Vergi numarası ve firma adı zorunludur.");
        return;
      }
      payload = {
        VergiNo: formData.VergiNo.trim(),
        FirmaAdi: formData.FirmaAdi.trim(),
        Telefon: formData.Telefon?.trim() || null,
      };
    }

    setSaving(true);
    try {
      const endpoint = activeTabConfig.endpoint;
      if (editingItem) {
        const id = editingItem[activeTabConfig.idKey];
        await api.put(`${endpoint}/${id}`, payload);
        toast.success("Kayıt güncellendi.");
      } else {
        await api.post(endpoint, payload);
        toast.success("Yeni kayıt eklendi.");
      }
      setModalOpen(false);
      fetchAll();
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
      const id = deleteTarget[activeTabConfig.idKey];
      await api.delete(`${activeTabConfig.endpoint}/${id}`);
      toast.success("Kayıt silindi.");
      setDeleteTarget(null);
      fetchAll();
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const getDeleteLabel = (row) => {
    if (!row) return "";
    if (activeTab === "birimler") return row.BirimAdi;
    if (activeTab === "odalar") return `${row.OdaNo} (${row.KatNo})`;
    if (activeTab === "kategoriler") return row.KategoriAdi;
    return row.FirmaAdi;
  };

  if (!canRead) {
    return (
      <div className="gov-card p-6 flex items-start gap-3 border-amber-200 bg-amber-50">
        <Info className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <h2 className="text-sm font-bold text-amber-900">Okuma Yetkisi Gerekli</h2>
          <p className="text-sm text-amber-800 mt-1">
            Kurumsal tanımları görüntülemek için Okuma (OkumaYetki) yetkisine sahip olmanız gerekir.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0F294A]">
            Birim / Oda / Kategori &amp; Tedarikçi Tanımları
          </h2>
          <p className="text-xs text-slate-500">
            Sistem genelinde kullanılan temel sözlük ve organizasyon tanımlarını yönetin
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          disabled={!canCreate}
          title={!canCreate ? "Bu işlem için Ekleme yetkiniz yok" : "Yeni tanım ekle"}
          className="gov-btn-primary"
        >
          <Plus className="h-4 w-4" />
          <span>Yeni {activeTabConfig.label.replace(/ler$|lar$/, "")} Ekle</span>
        </button>
      </div>

      {/* Sekme Çubuğu */}
      <div className="gov-card p-1.5 flex flex-wrap gap-1.5">
        {TABS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setActiveTab(id);
                setArama("");
              }}
              className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-sm font-semibold transition ${
                active
                  ? "bg-[#0F294A] text-white shadow-sm"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] ${
                  active ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"
                }`}
              >
                {(dataMap[id] || []).length}
              </span>
            </button>
          );
        })}
      </div>

      {/* Arama Çubuğu */}
      <div className="gov-card p-4">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={arama}
            onChange={(e) => setArama(e.target.value)}
            placeholder={`${activeTabConfig.label} içinde ara...`}
            className="gov-input pl-9"
          />
        </div>
      </div>

      {/* Sekme Tablosu */}
      <div className="gov-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="gov-table">
            <thead>
              <tr>
                <th>ID</th>
                {activeTab === "birimler" && (
                  <>
                    <th>Birim Adı</th>
                    <th>Dahili Telefon</th>
                  </>
                )}
                {activeTab === "odalar" && (
                  <>
                    <th>Oda No</th>
                    <th>Kat No</th>
                    <th>Bağlı Birim</th>
                  </>
                )}
                {activeTab === "kategoriler" && (
                  <>
                    <th>Kategori Adı</th>
                    <th>Amortisman Süresi</th>
                  </>
                )}
                {activeTab === "tedarikciler" && (
                  <>
                    <th>Vergi No</th>
                    <th>Firma Adı</th>
                    <th>Telefon</th>
                  </>
                )}
                <th className="text-right">İşlemler</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    <div className="inline-flex items-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin text-blue-700" />
                      <span>Kayıtlar yükleniyor...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    Kayıt bulunamadı.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const idVal = row[activeTabConfig.idKey];
                  return (
                    <tr key={idVal}>
                      <td className="font-mono text-xs text-slate-500">#{idVal}</td>
                      {activeTab === "birimler" && (
                        <>
                          <td className="font-semibold text-slate-900">{row.BirimAdi}</td>
                          <td className="text-slate-700">{row.DahiliTel || "-"}</td>
                        </>
                      )}
                      {activeTab === "odalar" && (
                        <>
                          <td className="font-mono font-semibold text-[#0F294A]">
                            {row.OdaNo}
                          </td>
                          <td className="text-slate-700">{row.KatNo}</td>
                          <td className="font-medium text-slate-800">{row.BirimAdi}</td>
                        </>
                      )}
                      {activeTab === "kategoriler" && (
                        <>
                          <td className="font-semibold text-slate-900">{row.KategoriAdi}</td>
                          <td className="text-slate-700">{row.AmortismanYili} Yıl</td>
                        </>
                      )}
                      {activeTab === "tedarikciler" && (
                        <>
                          <td className="font-mono text-xs font-semibold text-[#0F294A]">
                            {row.VergiNo}
                          </td>
                          <td className="font-semibold text-slate-900">{row.FirmaAdi}</td>
                          <td className="text-slate-700">{row.Telefon || "-"}</td>
                        </>
                      )}
                      <td className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(row)}
                            disabled={!canUpdate}
                            title={
                              !canUpdate
                                ? "Bu işlem için Güncelleme yetkiniz yok"
                                : "Düzenle"
                            }
                            className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(row)}
                            disabled={!canDelete}
                            title={
                              !canDelete ? "Bu işlem için Silme yetkiniz yok" : "Sil"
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
              <h3 className="text-base font-bold text-[#0F294A]">
                {editingItem
                  ? `${activeTabConfig.label} - Kayıt Düzenle`
                  : `${activeTabConfig.label} - Yeni Kayıt`}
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

              {activeTab === "birimler" && (
                <>
                  <div>
                    <label className="gov-label">Birim Adı *</label>
                    <input
                      type="text"
                      required
                      value={formData.BirimAdi || ""}
                      onChange={(e) => setFormData({ ...formData, BirimAdi: e.target.value })}
                      className="gov-input"
                    />
                  </div>
                  <div>
                    <label className="gov-label">Dahili Telefon</label>
                    <input
                      type="text"
                      value={formData.DahiliTel || ""}
                      onChange={(e) => setFormData({ ...formData, DahiliTel: e.target.value })}
                      placeholder="Örn: 1600"
                      className="gov-input"
                    />
                  </div>
                </>
              )}

              {activeTab === "odalar" && (
                <>
                  <div>
                    <label className="gov-label">Oda No *</label>
                    <input
                      type="text"
                      required
                      value={formData.OdaNo || ""}
                      onChange={(e) => setFormData({ ...formData, OdaNo: e.target.value })}
                      placeholder="Örn: A-103"
                      className="gov-input"
                    />
                  </div>
                  <div>
                    <label className="gov-label">Kat No *</label>
                    <input
                      type="text"
                      required
                      value={formData.KatNo || ""}
                      onChange={(e) => setFormData({ ...formData, KatNo: e.target.value })}
                      placeholder="Örn: 1. Kat"
                      className="gov-input"
                    />
                  </div>
                  <div>
                    <label className="gov-label">Bağlı Birim *</label>
                    <select
                      required
                      value={formData.BirimID || ""}
                      onChange={(e) => setFormData({ ...formData, BirimID: e.target.value })}
                      className="gov-input"
                    >
                      <option value="">Seçiniz...</option>
                      {dataMap.birimler.map((b) => (
                        <option key={b.BirimID} value={b.BirimID}>
                          {b.BirimAdi}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}

              {activeTab === "kategoriler" && (
                <>
                  <div>
                    <label className="gov-label">Kategori Adı *</label>
                    <input
                      type="text"
                      required
                      value={formData.KategoriAdi || ""}
                      onChange={(e) =>
                        setFormData({ ...formData, KategoriAdi: e.target.value })
                      }
                      className="gov-input"
                    />
                  </div>
                  <div>
                    <label className="gov-label">Amortisman Yılı (&gt; 0) *</label>
                    <input
                      type="number"
                      required
                      min="1"
                      step="1"
                      value={formData.AmortismanYili || ""}
                      onChange={(e) =>
                        setFormData({ ...formData, AmortismanYili: e.target.value })
                      }
                      className="gov-input"
                    />
                  </div>
                </>
              )}

              {activeTab === "tedarikciler" && (
                <>
                  <div>
                    <label className="gov-label">Vergi Numarası *</label>
                    <input
                      type="text"
                      required
                      value={formData.VergiNo || ""}
                      onChange={(e) => setFormData({ ...formData, VergiNo: e.target.value })}
                      placeholder="10 haneli vergi numarası"
                      className="gov-input"
                    />
                  </div>
                  <div>
                    <label className="gov-label">Firma Adı *</label>
                    <input
                      type="text"
                      required
                      value={formData.FirmaAdi || ""}
                      onChange={(e) => setFormData({ ...formData, FirmaAdi: e.target.value })}
                      className="gov-input"
                    />
                  </div>
                  <div>
                    <label className="gov-label">Telefon</label>
                    <input
                      type="text"
                      value={formData.Telefon || ""}
                      onChange={(e) => setFormData({ ...formData, Telefon: e.target.value })}
                      placeholder="Örn: 0312 400 00 00"
                      className="gov-input"
                    />
                  </div>
                </>
              )}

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
        title="Tanım Kaydını Sil"
        description={`'${getDeleteLabel(deleteTarget)}' kaydını silmek istediğinize emin misiniz?`}
        detail="Bağlı alt kayıtlar (personel, oda, demirbaş vb.) mevcutsa veri bütünlüğü nedeniyle silme işlemi veritabanı tarafından engellenir."
        confirmText="Sil"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
