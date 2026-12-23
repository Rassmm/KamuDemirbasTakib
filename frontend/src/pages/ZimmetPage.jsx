import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ClipboardCheck,
  CornerDownLeft,
  Edit2,
  Info,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from "lucide-react";
import ConfirmModal from "../components/ConfirmModal.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { api, formatDate, getApiErrorMessage, matchesTurkishSearch } from "../services/api.js";

const getTodayIso = () => {
  const d = new Date();
  const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
};

export default function ZimmetPage() {
  const { canRead, canCreate, canUpdate, canDelete } = useAuth();
  const toast = useToast();

  const [zimmetler, setZimmetler] = useState([]);
  const [demirbaslar, setDemirbaslar] = useState([]);
  const [personeller, setPersoneller] = useState([]);
  const [loading, setLoading] = useState(true);

  const [sadeceAktif, setSadeceAktif] = useState(false);
  const [arama, setArama] = useState("");

  // Yeni Zimmet Modalı
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    DemirbasID: "",
    PersonelID: "",
    ZimmetTarihi: getTodayIso(),
    Aciklama: "",
  });
  const [triggerError, setTriggerError] = useState("");
  const [creating, setCreating] = useState(false);

  // İade Al Modalı
  const [iadeTarget, setIadeTarget] = useState(null);
  const [iadeForm, setIadeForm] = useState({
    IadeTarihi: getTodayIso(),
    Aciklama: "",
  });
  const [iadeError, setIadeError] = useState("");
  const [returning, setReturning] = useState(false);

  // Düzenle / Devret Modalı
  const [editTarget, setEditTarget] = useState(null);
  const [editForm, setEditForm] = useState({
    PersonelID: "",
    ZimmetTarihi: getTodayIso(),
    Aciklama: "",
  });
  const [editError, setEditError] = useState("");
  const [updating, setUpdating] = useState(false);

  // Silme Onayı
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const fetchData = useCallback(async () => {
    if (!canRead) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [zimRes, dmbRes, perRes] = await Promise.all([
        api.get("/api/zimmetler", { params: { sadece_aktif: sadeceAktif } }),
        api.get("/api/demirbaslar"),
        api.get("/api/personeller"),
      ]);
      setZimmetler(zimRes.data || []);
      setDemirbaslar(dmbRes.data || []);
      setPersoneller(perRes.data || []);
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [canRead, sadeceAktif, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const filteredZimmetler = useMemo(() => {
    const q = arama.trim();
    if (!q) return zimmetler;
    return zimmetler.filter((z) =>
      [
        z.BarkodNo,
        z.DemirbasAdi,
        z.SicilNo,
        z.AdSoyad,
        z.BirimAdi,
        z.Aciklama,
        z.IslemYapanKullanici,
      ]
        .filter(Boolean)
        .some((val) => matchesTurkishSearch(val, q))
    );
  }, [zimmetler, arama]);

  const openCreateModal = () => {
    setTriggerError("");
    const firstDepoda =
      demirbaslar.find((d) => d.Durum === "Depoda") || demirbaslar[0];
    const firstAktifPersonel =
      personeller.find((p) => Boolean(p.AktifMi)) || personeller[0];
    setCreateForm({
      DemirbasID: firstDepoda?.DemirbasID ? String(firstDepoda.DemirbasID) : "",
      PersonelID: firstAktifPersonel?.PersonelID ? String(firstAktifPersonel.PersonelID) : "",
      ZimmetTarihi: getTodayIso(),
      Aciklama: "",
    });
    setCreateModalOpen(true);
  };

  const handleCreateZimmet = async (e) => {
    e.preventDefault();
    setTriggerError("");

    if (!createForm.DemirbasID || !createForm.PersonelID) {
      setTriggerError("Lütfen demirbaş ve personel seçimi yapınız.");
      return;
    }

    setCreating(true);
    try {
      await api.post("/api/zimmetler", {
        DemirbasID: Number(createForm.DemirbasID),
        PersonelID: Number(createForm.PersonelID),
        ZimmetTarihi: createForm.ZimmetTarihi || null,
        Aciklama: createForm.Aciklama.trim() || null,
      });
      toast.success("Zimmet kaydı oluşturuldu ve demirbaş durumu güncellendi.");
      setCreateModalOpen(false);
      fetchData();
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      setTriggerError(msg);
      toast.error(msg);
    } finally {
      setCreating(false);
    }
  };

  const openIadeModal = (row) => {
    setIadeError("");
    setIadeTarget(row);
    setIadeForm({
      IadeTarihi: getTodayIso(),
      Aciklama: row.Aciklama || "",
    });
  };

  const handleConfirmIade = async (e) => {
    e.preventDefault();
    if (!iadeTarget) return;
    setIadeError("");
    setReturning(true);
    try {
      await api.put(`/api/zimmetler/${iadeTarget.ZimmetID}/iade`, {
        IadeTarihi: iadeForm.IadeTarihi || null,
        Aciklama: iadeForm.Aciklama.trim() || null,
      });
      toast.success("Zimmet iadesi tamamlandı.");
      setIadeTarget(null);
      fetchData();
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      setIadeError(msg);
      toast.error(msg);
    } finally {
      setReturning(false);
    }
  };

  const openEditModal = (row) => {
    setEditError("");
    setEditTarget(row);
    setEditForm({
      PersonelID: row.PersonelID ? String(row.PersonelID) : "",
      ZimmetTarihi: row.ZimmetTarihi
        ? String(row.ZimmetTarihi).slice(0, 10)
        : getTodayIso(),
      Aciklama: row.Aciklama || "",
    });
  };

  const handleUpdateZimmet = async (e) => {
    e.preventDefault();
    if (!editTarget) return;
    setEditError("");

    if (!editForm.PersonelID) {
      setEditError("Lütfen bir personel seçiniz.");
      return;
    }

    setUpdating(true);
    try {
      await api.put(`/api/zimmetler/${editTarget.ZimmetID}`, {
        PersonelID: Number(editForm.PersonelID),
        ZimmetTarihi: editForm.ZimmetTarihi || null,
        Aciklama: editForm.Aciklama.trim() || null,
      });
      toast.success("Zimmet kaydı güncellendi.");
      setEditTarget(null);
      fetchData();
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      setEditError(msg);
      toast.error(msg);
    } finally {
      setUpdating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/api/zimmetler/${deleteTarget.ZimmetID}`);
      toast.success("İade edilmiş zimmet kaydı silindi.");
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
            Zimmet kayıtlarını görüntülemek için Okuma (OkumaYetki) yetkisine sahip olmanız gerekir.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Başlık ve Yeni Zimmet Ver */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0B3D2E]">Zimmet İşlemleri</h2>
          <p className="text-xs text-slate-500">
            Demirbaş zimmetleme, iade alma ve tetikleyici tabanlı çift zimmet kontrolü
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          disabled={!canCreate}
          title={!canCreate ? "Bu işlem için Ekleme yetkiniz yok" : "Yeni zimmet ver"}
          className="gov-btn-primary"
        >
          <Plus className="h-4 w-4" />
          <span>Yeni Zimmet Ver</span>
        </button>
      </div>

      {/* Filtre ve Hızlı Arama */}
      <div className="gov-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={arama}
            onChange={(e) => setArama(e.target.value)}
            placeholder="Tabloda ara (barkod, demirbaş, sicil, personel, birim)..."
            className="gov-input pl-9"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={sadeceAktif}
            onChange={(e) => setSadeceAktif(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 accent-emerald-700 text-emerald-700 focus:ring-emerald-600"
          />
          <span>Sadece Aktif Zimmetler</span>
        </label>
      </div>

      {/* Zimmet Tablosu */}
      <div className="gov-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <ClipboardCheck className="h-4 w-4 text-emerald-700" />
            <span>Listelenen Zimmet Kaydı: {filteredZimmetler.length}</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="gov-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Demirbaş</th>
                <th>Personel &amp; Birim</th>
                <th>Zimmet Tarihi</th>
                <th>İade Tarihi</th>
                <th>Durum</th>
                <th>İşlem Yapan</th>
                <th>Açıklama</th>
                <th className="text-right">İşlemler</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    <div className="inline-flex items-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
                      <span>Zimmet kayıtları yükleniyor...</span>
                    </div>
                  </td>
                </tr>
              ) : filteredZimmetler.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-slate-500">
                    Kayıt bulunamadı.
                  </td>
                </tr>
              ) : (
                filteredZimmetler.map((row) => {
                  const isActive = row.IadeTarihi === null;
                  return (
                    <tr key={row.ZimmetID}>
                      <td className="font-mono text-xs text-slate-500">#{row.ZimmetID}</td>
                      <td>
                        <p className="font-semibold text-slate-900">{row.DemirbasAdi}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="font-mono text-xs text-slate-500">
                            {row.BarkodNo}
                          </span>
                          <StatusBadge value={row.DemirbasDurumu} size="sm" />
                        </div>
                      </td>
                      <td>
                        <p className="font-semibold text-slate-900">
                          {row.AdSoyad}{" "}
                          <span className="font-mono text-xs font-normal text-slate-500">
                            ({row.SicilNo})
                          </span>
                        </p>
                        <p className="text-xs text-slate-500">{row.BirimAdi}</p>
                      </td>
                      <td className="whitespace-nowrap text-xs text-slate-700">
                        {formatDate(row.ZimmetTarihi)}
                      </td>
                      <td className="whitespace-nowrap text-xs text-slate-700">
                        {formatDate(row.IadeTarihi)}
                      </td>
                      <td>
                        <StatusBadge value={row.ZimmetDurumu} />
                      </td>
                      <td className="text-xs text-slate-600">{row.IslemYapanKullanici}</td>
                      <td className="text-xs text-slate-600 max-w-xs truncate" title={row.Aciklama || ""}>
                        {row.Aciklama || "-"}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        {isActive ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(row)}
                              disabled={!canUpdate}
                              title={
                                !canUpdate
                                  ? "Bu işlem için Güncelleme yetkiniz yok"
                                  : "Zimmeti düzenle veya başka personele devret"
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                              <span>Düzenle / Devret</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openIadeModal(row)}
                              disabled={!canUpdate}
                              title={
                                !canUpdate
                                  ? "Bu işlem için Güncelleme yetkiniz yok"
                                  : "Zimmeti iade al"
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-100 disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <CornerDownLeft className="h-3.5 w-3.5" />
                              <span>İade Al</span>
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(row)}
                            disabled={!canDelete}
                            title={
                              !canDelete
                                ? "Bu işlem için Silme yetkiniz yok"
                                : "İade edilmiş zimmet kaydını sil"
                            }
                            className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Yeni Zimmet Ver Modalı */}
      {createModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
              <h3 className="text-base font-bold text-[#0B3D2E]">Yeni Zimmet Ver</h3>
              <button
                type="button"
                disabled={creating}
                onClick={() => setCreateModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateZimmet} className="p-5 space-y-4">
              {triggerError && (
                <div
                  role="alert"
                  className="rounded-lg border-2 border-red-300 bg-red-50 p-3.5 text-red-900"
                >
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-red-700">
                        Veritabanı Tetikleyici Uyarısı
                      </p>
                      <p className="text-sm font-medium text-red-900 mt-1 leading-snug">
                        {triggerError}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="gov-label">Demirbaş Seçimi *</label>
                <select
                  required
                  value={createForm.DemirbasID}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, DemirbasID: e.target.value })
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
                <p className="mt-1 text-[11px] text-slate-500">
                  Zimmetli, Arızalı veya Hurda durumundaki demirbaş seçilirse veritabanı
                  tetikleyicisi (TR_Zimmet_CiftZimmetEngelle) işlemi engeller.
                </p>
              </div>

              <div>
                <label className="gov-label">Personel Seçimi *</label>
                <select
                  required
                  value={createForm.PersonelID}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, PersonelID: e.target.value })
                  }
                  className="gov-input"
                >
                  <option value="">Seçiniz...</option>
                  {personeller.map((p) => (
                    <option key={p.PersonelID} value={p.PersonelID}>
                      {`${p.SicilNo} - ${p.Ad} ${p.Soyad} (${p.BirimAdi})${
                        p.AktifMi ? "" : " [Pasif]"
                      }`}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="gov-label">Zimmet Tarihi</label>
                <input
                  type="date"
                  value={createForm.ZimmetTarihi}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, ZimmetTarihi: e.target.value })
                  }
                  className="gov-input"
                />
              </div>

              <div>
                <label className="gov-label">Açıklama</label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={createForm.Aciklama}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, Aciklama: e.target.value })
                  }
                  placeholder="Zimmet teslim notu..."
                  className="gov-input"
                />
              </div>

              <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  disabled={creating}
                  onClick={() => setCreateModalOpen(false)}
                  className="gov-btn-secondary"
                >
                  İptal
                </button>
                <button type="submit" disabled={creating} className="gov-btn-primary">
                  {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Zimmetle</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* İade Al Modalı */}
      {iadeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
              <h3 className="text-base font-bold text-[#0B3D2E]">Zimmet İade Al</h3>
              <button
                type="button"
                disabled={returning}
                onClick={() => setIadeTarget(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmIade} className="p-5 space-y-4">
              <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900">
                <p className="font-bold">
                  {iadeTarget.BarkodNo} — {iadeTarget.DemirbasAdi}
                </p>
                <p className="mt-0.5">
                  Zimmetli Personel: {iadeTarget.AdSoyad} ({iadeTarget.BirimAdi})
                </p>
              </div>

              {iadeError && (
                <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{iadeError}</span>
                </div>
              )}

              <div>
                <label className="gov-label">İade Tarihi *</label>
                <input
                  type="date"
                  required
                  value={iadeForm.IadeTarihi}
                  onChange={(e) =>
                    setIadeForm({ ...iadeForm, IadeTarihi: e.target.value })
                  }
                  className="gov-input"
                />
              </div>

              <div>
                <label className="gov-label">İade Açıklaması</label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={iadeForm.Aciklama}
                  onChange={(e) =>
                    setIadeForm({ ...iadeForm, Aciklama: e.target.value })
                  }
                  placeholder="İade durumu veya notu..."
                  className="gov-input"
                />
              </div>

              <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  disabled={returning}
                  onClick={() => setIadeTarget(null)}
                  className="gov-btn-secondary"
                >
                  İptal
                </button>
                <button type="submit" disabled={returning} className="gov-btn-primary">
                  {returning && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>İadeyi Onayla</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Düzenle / Devret Modalı */}
      {editTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
              <h3 className="text-base font-bold text-[#0B3D2E]">
                Zimmet Kaydını Düzenle / Devret
              </h3>
              <button
                type="button"
                disabled={updating}
                onClick={() => setEditTarget(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateZimmet} className="p-5 space-y-4">
              {editError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
                >
                  <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{editError}</span>
                </div>
              )}

              <div>
                <label className="gov-label">Demirbaş (Salt Okunur)</label>
                <input
                  type="text"
                  disabled
                  value={`${editTarget.BarkodNo} - ${editTarget.DemirbasAdi} [${editTarget.DemirbasDurumu}]`}
                  className="gov-input"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Mevcut zimmet kaydının demirbaşı değiştirilemez.
                </p>
              </div>

              <div>
                <label className="gov-label">Zimmetli Personel (Devredilecek Personel) *</label>
                <select
                  required
                  value={editForm.PersonelID}
                  onChange={(e) =>
                    setEditForm({ ...editForm, PersonelID: e.target.value })
                  }
                  className="gov-input"
                >
                  <option value="">Seçiniz...</option>
                  {personeller.map((p) => (
                    <option key={p.PersonelID} value={p.PersonelID}>
                      {`${p.SicilNo} - ${p.Ad} ${p.Soyad} (${p.BirimAdi})${
                        p.AktifMi ? "" : " [Pasif]"
                      }`}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="gov-label">Zimmet Tarihi</label>
                <input
                  type="date"
                  value={editForm.ZimmetTarihi}
                  onChange={(e) =>
                    setEditForm({ ...editForm, ZimmetTarihi: e.target.value })
                  }
                  className="gov-input"
                />
              </div>

              <div>
                <label className="gov-label">Açıklama</label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={editForm.Aciklama}
                  onChange={(e) =>
                    setEditForm({ ...editForm, Aciklama: e.target.value })
                  }
                  placeholder="Devir veya zimmet açıklaması..."
                  className="gov-input"
                />
              </div>

              <div className="flex justify-end gap-2.5 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => setEditTarget(null)}
                  className="gov-btn-secondary"
                >
                  İptal
                </button>
                <button type="submit" disabled={updating} className="gov-btn-primary">
                  {updating && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>Değişiklikleri Kaydet</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Zimmet Silme Onay Modalı */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        variant="danger"
        loading={deleting}
        title="İade Edilmiş Zimmet Kaydını Sil"
        description={
          deleteTarget
            ? `#${deleteTarget.ZimmetID} numaralı zimmet geçmişi kaydını (${deleteTarget.BarkodNo} - ${deleteTarget.AdSoyad}) silmek istediğinize emin misiniz?`
            : ""
        }
        confirmText="Sil"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
