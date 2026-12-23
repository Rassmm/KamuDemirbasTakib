import React, { useCallback, useEffect, useState } from "react";
import {
  DatabaseBackup,
  FolderOpen,
  HardDriveDownload,
  History,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from "lucide-react";
import ConfirmModal from "../components/ConfirmModal.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { api, formatDateTime, getApiErrorMessage } from "../services/api.js";

export default function YedeklemePage() {
  const { isAdmin } = useAuth();
  const toast = useToast();

  const [backupDir, setBackupDir] = useState("");
  const [yedekler, setYedekler] = useState([]);
  const [loading, setLoading] = useState(true);

  const [selectedFile, setSelectedFile] = useState("");
  const [backingUp, setBackingUp] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState("");
  const [restoring, setRestoring] = useState(false);

  const fetchBackups = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await api.get("/api/backups");
      const list = res.data?.yedekler || [];
      setBackupDir(res.data?.backup_dir || "");
      setYedekler(list);
      setSelectedFile((prev) => {
        if (prev && list.some((item) => item.dosya_adi === prev)) {
          return prev;
        }
        return list[0]?.dosya_adi || "";
      });
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [isAdmin, toast]);

  useEffect(() => {
    fetchBackups();
  }, [fetchBackups]);

  const handleBackupNow = async () => {
    setBackingUp(true);
    try {
      const res = await api.post("/api/backup");
      const created = res.data?.olusturulan_yedek;
      const list = res.data?.yedekler || [];
      setBackupDir(res.data?.backup_dir || backupDir);
      setYedekler(list);
      if (created?.dosya_adi) {
        setSelectedFile(created.dosya_adi);
      }
      toast.success(res.data?.message || "Veritabanı yedeği alındı.");
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
    } finally {
      setBackingUp(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreTarget) return;
    setRestoring(true);
    try {
      const res = await api.post("/api/restore", { dosya_adi: restoreTarget });
      toast.success(res.data?.message || "Veritabanı başarıyla geri yüklendi.");
      setRestoreTarget("");
      fetchBackups();
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      toast.error(msg);
      setRestoreTarget("");
    } finally {
      setRestoring(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="gov-card p-6 flex items-start gap-3 border-red-200 bg-red-50">
        <ShieldAlert className="h-5 w-5 text-red-700 shrink-0 mt-0.5" />
        <div>
          <h2 className="text-sm font-bold text-red-900">Erişim Engellendi (Sadece Admin)</h2>
          <p className="text-sm text-red-800 mt-1">
            Veritabanı yedekleme ve geri yükleme işlemleri yalnızca Admin rolüne sahip yöneticiler tarafından yapılabilir.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#0B3D2E]">Veritabanı Yedekle / Dön</h2>
          <p className="text-xs text-slate-500">
            KamuDemirbasDB için tam yedek (.bak) alın veya mevcut bir yedekten geri yükleyin
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={fetchBackups}
            disabled={loading || backingUp || restoring}
            className="gov-btn-secondary"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            <span>Listeyi Yenile</span>
          </button>

          <button
            type="button"
            onClick={handleBackupNow}
            disabled={backingUp || restoring}
            className="gov-btn-primary"
          >
            {backingUp ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <HardDriveDownload className="h-4 w-4" />
            )}
            <span>{backingUp ? "Yedekleniyor..." : "Yedekle"}</span>
          </button>

          <button
            type="button"
            onClick={() => setRestoreTarget(selectedFile)}
            disabled={!selectedFile || backingUp || restoring}
            title={!selectedFile ? "Geri yüklemek için listeden bir .bak dosyası seçiniz" : "Seçili yedekten dön"}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-amber-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Yedekten Dön</span>
          </button>
        </div>
      </div>

      {/* Yedekleme Dizini Bilgi Kartı */}
      <div className="gov-card p-4 bg-emerald-50/60 border-emerald-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <FolderOpen className="h-5 w-5 text-emerald-700 shrink-0" />
          <div>
            <p className="text-xs font-semibold uppercase text-slate-500">
              Yedekleme Klasörü (BACKUP_DIR)
            </p>
            <p className="font-mono text-sm font-bold text-[#0B3D2E]">
              {backupDir || "-"}
            </p>
          </div>
        </div>
        {selectedFile && (
          <div className="text-xs text-slate-700">
            Seçili Yedek:{" "}
            <span className="font-mono font-bold text-[#0B3D2E]">{selectedFile}</span>
          </div>
        )}
      </div>

      {/* Yedek Dosyaları Tablosu */}
      <div className="gov-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
            <DatabaseBackup className="h-4 w-4 text-emerald-700" />
            <span>Mevcut Yedek Dosyaları ({yedekler.length})</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="gov-table">
            <thead>
              <tr>
                <th className="w-12 text-center">Seç</th>
                <th>Dosya Adı</th>
                <th className="text-right">Boyut (MB)</th>
                <th>Oluşturulma Tarihi</th>
                <th className="text-right">İşlem</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    <div className="inline-flex items-center gap-2">
                      <Loader2 className="h-5 w-5 animate-spin text-emerald-700" />
                      <span>Yedek dosyaları listeleniyor...</span>
                    </div>
                  </td>
                </tr>
              ) : yedekler.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500">
                    Henüz alınmış bir veritabanı yedeği (.bak) bulunamadı.
                  </td>
                </tr>
              ) : (
                yedekler.map((item) => {
                  const isSelected = selectedFile === item.dosya_adi;
                  return (
                    <tr
                      key={item.dosya_adi}
                      onClick={() => setSelectedFile(item.dosya_adi)}
                      className={`cursor-pointer ${isSelected ? "bg-emerald-50/80" : ""}`}
                    >
                      <td className="text-center">
                        <input
                          type="radio"
                          name="selected_backup"
                          checked={isSelected}
                          onChange={() => setSelectedFile(item.dosya_adi)}
                          className="h-4 w-4 accent-emerald-700 text-emerald-700 focus:ring-emerald-600"
                        />
                      </td>
                      <td>
                        <p className="font-mono text-xs font-bold text-[#0B3D2E]">
                          {item.dosya_adi}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 truncate max-w-md">
                          {item.tam_yol}
                        </p>
                      </td>
                      <td className="text-right font-semibold text-slate-800 whitespace-nowrap">
                        {Number(item.boyut_mb || 0).toFixed(2)} MB
                      </td>
                      <td className="whitespace-nowrap text-xs text-slate-700">
                        {formatDateTime(item.olusturulma_tarihi)}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedFile(item.dosya_adi);
                            setRestoreTarget(item.dosya_adi);
                          }}
                          disabled={backingUp || restoring}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                        >
                          <History className="h-3.5 w-3.5" />
                          <span>Yedekten Dön</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Geri Yükleme Onay Modalı */}
      <ConfirmModal
        open={Boolean(restoreTarget)}
        variant="warning"
        loading={restoring}
        title="Yedekten Geri Yüklemeyi Onayla"
        description={
          restoreTarget
            ? `Veritabanını '${restoreTarget}' yedek dosyasına geri yüklemek istediğinize emin misiniz?`
            : ""
        }
        detail="DİKKAT: Bu işlem master veritabanı üzerinden hedef veritabanını SINGLE_USER WITH ROLLBACK IMMEDIATE moduna alır, RESTORE DATABASE ... WITH REPLACE komutunu çalıştırır ve ardından MULTI_USER moduna döndürür. Yedek tarihinden sonraki tüm değişiklikler kaybolacaktır!"
        confirmText="Evet, Yedekten Dön"
        onConfirm={handleConfirmRestore}
        onCancel={() => setRestoreTarget("")}
      />
    </div>
  );
}
