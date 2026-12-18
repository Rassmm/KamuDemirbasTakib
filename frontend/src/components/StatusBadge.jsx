import React from "react";

const BADGE_MAP = {
  // Demirbaş durumları
  Depoda: {
    label: "Depoda",
    classes: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dot: "bg-emerald-500",
  },
  Zimmetli: {
    label: "Zimmetli",
    classes: "bg-blue-50 text-blue-700 border-blue-200",
    dot: "bg-blue-600",
  },
  Arizali: {
    label: "Arızalı",
    classes: "bg-amber-50 text-amber-800 border-amber-200",
    dot: "bg-amber-500",
  },
  Arızalı: {
    label: "Arızalı",
    classes: "bg-amber-50 text-amber-800 border-amber-200",
    dot: "bg-amber-500",
  },
  Hurda: {
    label: "Hurda",
    classes: "bg-red-50 text-red-700 border-red-200",
    dot: "bg-red-600",
  },

  // Zimmet durumları
  "Aktif Zimmet": {
    label: "Aktif Zimmet",
    classes: "bg-blue-50 text-blue-700 border-blue-200",
    dot: "bg-blue-600",
  },
  "Iade Edildi": {
    label: "İade Edildi",
    classes: "bg-slate-100 text-slate-700 border-slate-300",
    dot: "bg-slate-500",
  },
  "İade Edildi": {
    label: "İade Edildi",
    classes: "bg-slate-100 text-slate-700 border-slate-300",
    dot: "bg-slate-500",
  },

  // Bakım durumları
  "Devam Ediyor": {
    label: "Devam Ediyor",
    classes: "bg-amber-50 text-amber-800 border-amber-200",
    dot: "bg-amber-500",
  },
  Tamamlandı: {
    label: "Tamamlandı",
    classes: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dot: "bg-emerald-500",
  },

  // Personel aktiflik durumları
  Aktif: {
    label: "Aktif",
    classes: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dot: "bg-emerald-500",
  },
  Pasif: {
    label: "Pasif",
    classes: "bg-slate-100 text-slate-600 border-slate-300",
    dot: "bg-slate-400",
  },

  // Kullanıcı rolleri
  Admin: {
    label: "Admin",
    classes: "bg-indigo-50 text-indigo-800 border-indigo-200",
    dot: "bg-indigo-600",
  },
  Personel: {
    label: "Personel",
    classes: "bg-sky-50 text-sky-800 border-sky-200",
    dot: "bg-sky-600",
  },
  Izleyici: {
    label: "İzleyici",
    classes: "bg-slate-100 text-slate-700 border-slate-300",
    dot: "bg-slate-500",
  },
  İzleyici: {
    label: "İzleyici",
    classes: "bg-slate-100 text-slate-700 border-slate-300",
    dot: "bg-slate-500",
  },
};

export default function StatusBadge({ value, status, size = "sm" }) {
  const raw = value !== undefined ? value : status;

  let key = "";
  if (typeof raw === "boolean") {
    key = raw ? "Aktif" : "Pasif";
  } else if (raw !== null && raw !== undefined) {
    key = String(raw).trim();
  }

  const config = BADGE_MAP[key] || {
    label: key || "-",
    classes: "bg-slate-100 text-slate-700 border-slate-200",
    dot: "bg-slate-400",
  };

  const sizeClass =
    size === "md" ? "px-2.5 py-1 text-xs" : "px-2 py-0.5 text-[11px]";

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap ${sizeClass} ${config.classes}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${config.dot}`} />
      {config.label}
    </span>
  );
}
