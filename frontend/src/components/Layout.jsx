import React, { useState } from "react";
import {
  ArrowLeftRight,
  Building2,
  ClipboardCheck,
  DatabaseBackup,
  FileBarChart2,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  ShieldCheck,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import StatusBadge from "./StatusBadge.jsx";

export const GENERAL_NAV_ITEMS = [
  { id: "dashboard", label: "Ana Panel", Icon: LayoutDashboard },
  { id: "demirbaslar", label: "Demirbaş Yönetimi", Icon: Package },
  { id: "zimmetler", label: "Zimmet İşlemleri", Icon: ClipboardCheck },
  { id: "bakimlar", label: "Bakım / Arıza Takibi", Icon: Wrench },
  { id: "personeller", label: "Personel Yönetimi", Icon: Users },
  { id: "tanimlar", label: "Birim / Oda / Kategori & Tedarikçi", Icon: Building2 },
  { id: "raporlar", label: "Raporlar Merkezi", Icon: FileBarChart2 },
  { id: "import-export", label: "Veri Import / Export", Icon: ArrowLeftRight },
];

export const ADMIN_NAV_ITEMS = [
  { id: "kullanicilar", label: "Kullanıcı & Yetki Yönetimi", Icon: ShieldCheck },
  { id: "yedekleme", label: "Veritabanı Yedekle / Dön", Icon: DatabaseBackup },
];

export default function Layout({ activePage, onNavigate, children }) {
  const { user, isAdmin, canRead, canCreate, canUpdate, canDelete, logout } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const visibleNavItems = isAdmin
    ? [...GENERAL_NAV_ITEMS, ...ADMIN_NAV_ITEMS]
    : GENERAL_NAV_ITEMS;

  const activeNav =
    visibleNavItems.find((item) => item.id === activePage) || GENERAL_NAV_ITEMS[0];

  const permissionBadges = [
    { key: "Okuma", granted: canRead },
    { key: "Ekleme", granted: canCreate },
    { key: "Güncelleme", granted: canUpdate },
    { key: "Silme", granted: canDelete },
  ];

  const handleSelect = (pageId) => {
    if (onNavigate) onNavigate(pageId);
    setSidebarOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-[#0B3D2E] text-white">
      <div className="flex items-center justify-between gap-2.5 border-b border-white/10 px-4 py-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600/90 shadow-inner">
            <Landmark className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold tracking-wider uppercase text-emerald-200 truncate">
              Kamu Kurumu
            </p>
            <p className="text-sm font-bold text-white truncate leading-tight">
              Demirbaş & Zimmet
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Menüyü kapat"
          className="lg:hidden rounded-md p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        <div>
          <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-200/75">
            Genel Modüller
          </p>
          <ul className="space-y-1">
            {GENERAL_NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = activePage === id;
              return (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => handleSelect(id)}
                    className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition ${
                      active
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-slate-200 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate leading-snug">{label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {isAdmin && (
          <div>
            <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-amber-300/80">
              Sistem Yönetimi
            </p>
            <ul className="space-y-1">
              {ADMIN_NAV_ITEMS.map(({ id, label, Icon }) => {
                const active = activePage === id;
                return (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => handleSelect(id)}
                      className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition ${
                        active
                          ? "bg-emerald-600 text-white shadow-sm"
                          : "text-slate-200 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate leading-snug">{label}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </nav>

      <div className="border-t border-white/10 px-4 py-3 text-[11px] text-emerald-200/75">
        <p className="font-medium text-emerald-100">KamuDemirbasDB v1.0</p>
        <p>T.C. Kurumsal Envanter Takip</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F3F7F5]">
      {/* Masaüstü Sabit Yan Menü */}
      <aside className="hidden lg:block lg:w-60 xl:w-64 shrink-0 border-r border-[#D7E3DD]">
        <div className="sticky top-0 h-screen">{renderSidebarContent()}</div>
      </aside>

      {/* Mobil Çekmece Yan Menü */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Sağ Ana İçerik Alanı */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white border-b border-[#D7E3DD] shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Menüyü aç"
                className="lg:hidden rounded-md border border-slate-200 p-2 text-slate-700 hover:bg-slate-100"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-[#0B3D2E] truncate">
                  {activeNav.label}
                </h1>
                <p className="text-xs text-slate-500 hidden sm:block">
                  Kamu Kurumu Demirbaş ve Zimmet Takip Sistemi
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              {/* Aktif Kullanıcı ve Rol */}
              <div className="flex items-center gap-2 rounded-lg bg-[#F3F7F5] border border-[#D7E3DD] px-3 py-1.5">
                <div className="text-right">
                  <p className="text-xs font-bold text-slate-900 leading-tight">
                    {user?.KullaniciAdi || "-"}
                  </p>
                </div>
                <StatusBadge value={user?.Rol} size="sm" />
              </div>

              {/* 4 Yetki Rozeti */}
              <div className="hidden md:flex items-center gap-1 rounded-lg bg-[#F3F7F5] border border-[#D7E3DD] px-2 py-1">
                {permissionBadges.map((perm) => (
                  <span
                    key={perm.key}
                    title={`${perm.key} Yetkisi: ${perm.granted ? "Var" : "Yok"}`}
                    className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                      perm.granted
                        ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                        : "bg-slate-100 text-slate-400 border border-slate-200 line-through"
                    }`}
                  >
                    {perm.key}
                  </span>
                ))}
              </div>

              <button
                type="button"
                onClick={logout}
                className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 transition"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Çıkış Yap</span>
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
