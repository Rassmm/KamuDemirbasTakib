import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";

const ToastContext = createContext(null);

const TYPE_STYLES = {
  success: {
    container: "bg-white border-emerald-300 text-slate-800 shadow-lg ring-1 ring-emerald-200",
    accent: "bg-emerald-600",
    iconColor: "text-emerald-600",
    Icon: CheckCircle2,
    title: "Başarılı",
  },
  error: {
    container: "bg-white border-red-300 text-slate-800 shadow-lg ring-1 ring-red-200",
    accent: "bg-red-600",
    iconColor: "text-red-600",
    Icon: AlertCircle,
    title: "Hata",
  },
  warning: {
    container: "bg-white border-amber-300 text-slate-800 shadow-lg ring-1 ring-amber-200",
    accent: "bg-amber-500",
    iconColor: "text-amber-600",
    Icon: AlertTriangle,
    title: "Uyarı",
  },
  info: {
    container: "bg-white border-teal-300 text-slate-800 shadow-lg ring-1 ring-teal-200",
    accent: "bg-teal-700",
    iconColor: "text-teal-700",
    Icon: Info,
    title: "Bilgi",
  },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timersRef = useRef(new Map());

  const removeToast = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (message, type = "info", duration = 4500) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const normalizedType = TYPE_STYLES[type] ? type : "info";

      setToasts((prev) => [...prev, { id, message: String(message || ""), type: normalizedType }]);

      if (duration > 0) {
        const timer = setTimeout(() => {
          removeToast(id);
        }, duration);
        timersRef.current.set(id, timer);
      }
      return id;
    },
    [removeToast]
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const value = useMemo(
    () => ({
      showToast,
      success: (msg, duration) => showToast(msg, "success", duration),
      error: (msg, duration) => showToast(msg, "error", duration),
      warning: (msg, duration) => showToast(msg, "warning", duration),
      info: (msg, duration) => showToast(msg, "info", duration),
    }),
    [showToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[70] flex flex-col-reverse gap-2.5 w-full max-w-sm pointer-events-none px-4 sm:px-0"
      >
        {toasts.map((toast) => {
          const cfg = TYPE_STYLES[toast.type] || TYPE_STYLES.info;
          const IconComponent = cfg.Icon;
          return (
            <div
              key={toast.id}
              className={`pointer-events-auto relative overflow-hidden rounded-lg border p-3.5 pr-9 transition-all ${cfg.container}`}
            >
              <span className={`absolute left-0 top-0 bottom-0 w-1 ${cfg.accent}`} />
              <div className="flex items-start gap-2.5 pl-1">
                <IconComponent className={`w-5 h-5 shrink-0 mt-0.5 ${cfg.iconColor}`} />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                    {cfg.title}
                  </p>
                  <p className="text-sm text-slate-800 break-words leading-snug mt-0.5">
                    {toast.message}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => removeToast(toast.id)}
                aria-label="Bildirimi kapat"
                className="absolute top-2.5 right-2.5 rounded p-1 text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast yalnızca ToastProvider içinde kullanılabilir.");
  }
  return ctx;
}
