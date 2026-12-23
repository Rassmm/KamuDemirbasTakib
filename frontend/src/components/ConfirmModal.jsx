import React, { useEffect } from "react";
import { AlertTriangle, CheckCircle2, Loader2, ShieldAlert, X } from "lucide-react";

const VARIANT_CONFIG = {
  danger: {
    iconWrap: "bg-red-100 text-red-700",
    Icon: ShieldAlert,
    detailBox: "bg-red-50 border-red-200 text-red-800",
    confirmBtn: "bg-red-600 hover:bg-red-700 focus:ring-red-500 text-white",
  },
  warning: {
    iconWrap: "bg-amber-100 text-amber-700",
    Icon: AlertTriangle,
    detailBox: "bg-amber-50 border-amber-200 text-amber-900",
    confirmBtn: "bg-amber-600 hover:bg-amber-700 focus:ring-amber-500 text-white",
  },
  primary: {
    iconWrap: "bg-emerald-100 text-emerald-700",
    Icon: CheckCircle2,
    detailBox: "bg-emerald-50 border-emerald-200 text-emerald-900",
    confirmBtn: "bg-emerald-700 hover:bg-emerald-800 focus:ring-emerald-600 text-white",
  },
};

export default function ConfirmModal({
  open = false,
  isOpen,
  title = "İşlemi Onaylayın",
  description = "",
  message,
  detail = "",
  variant = "danger",
  loading = false,
  confirmText = "Onayla",
  cancelText = "İptal",
  onConfirm,
  onCancel,
  onClose,
}) {
  const visible = isOpen !== undefined ? isOpen : open;
  const handleClose = onCancel || onClose;
  const bodyText = description || message || "";
  const cfg = VARIANT_CONFIG[variant] || VARIANT_CONFIG.danger;
  const IconComponent = cfg.Icon;

  useEffect(() => {
    if (!visible) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape" && !loading && handleClose) {
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visible, loading, handleClose]);

  if (!visible) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3">
          <div className="flex items-start gap-3">
            <div className={`shrink-0 rounded-full p-2.5 ${cfg.iconWrap}`}>
              <IconComponent className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 leading-snug">
                {title}
              </h3>
              {bodyText && (
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                  {bodyText}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={handleClose}
            aria-label="Kapat"
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {detail && (
          <div className="px-5 pb-3">
            <div className={`rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${cfg.detailBox}`}>
              {detail}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 bg-slate-50 border-t border-slate-200 px-5 py-3.5">
          <button
            type="button"
            disabled={loading}
            onClick={handleClose}
            className="gov-btn-secondary"
          >
            {cancelText}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`inline-flex items-center justify-center gap-2 rounded-md px-4 py-2 text-sm font-medium shadow-sm focus:outline-none focus:ring-2 focus:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed transition ${cfg.confirmBtn}`}
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
