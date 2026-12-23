import React, { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import Layout from "./components/Layout.jsx";
import { useAuth } from "./context/AuthContext.jsx";
import { useToast } from "./context/ToastContext.jsx";
import BakimPage from "./pages/BakimPage.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import DemirbasPage from "./pages/DemirbasPage.jsx";
import ImportExportPage from "./pages/ImportExportPage.jsx";
import KullaniciPage from "./pages/KullaniciPage.jsx";
import LoginPage from "./pages/LoginPage.jsx";
import PersonelPage from "./pages/PersonelPage.jsx";
import RaporlarPage from "./pages/RaporlarPage.jsx";
import TanimlarPage from "./pages/TanimlarPage.jsx";
import YedeklemePage from "./pages/YedeklemePage.jsx";
import ZimmetPage from "./pages/ZimmetPage.jsx";

const ADMIN_ONLY_PAGES = new Set(["kullanicilar", "yedekleme"]);

export default function App() {
  const { user, loading, isAdmin } = useAuth();
  const toast = useToast();
  const [activePage, setActivePage] = useState("dashboard");

  useEffect(() => {
    if (!user) {
      setActivePage("dashboard");
      return;
    }
    if (!isAdmin && ADMIN_ONLY_PAGES.has(activePage)) {
      setActivePage("dashboard");
    }
  }, [user, isAdmin, activePage]);

  const handleNavigate = useCallback(
    (pageId) => {
      if (ADMIN_ONLY_PAGES.has(pageId) && !isAdmin) {
        toast.warning("Bu modüle yalnızca Admin yetkisine sahip kullanıcılar erişebilir.");
        setActivePage("dashboard");
        return;
      }
      setActivePage(pageId);
    },
    [isAdmin, toast]
  );

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F3F7F5] gap-3 text-slate-600">
        <Loader2 className="h-9 w-9 animate-spin text-emerald-700" />
        <p className="text-sm font-semibold text-[#0B3D2E]">Oturum doğrulanıyor...</p>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  const renderPage = () => {
    switch (activePage) {
      case "dashboard":
        return <DashboardPage onNavigate={handleNavigate} />;
      case "demirbaslar":
        return <DemirbasPage />;
      case "zimmetler":
        return <ZimmetPage />;
      case "bakimlar":
        return <BakimPage />;
      case "personeller":
        return <PersonelPage />;
      case "tanimlar":
        return <TanimlarPage />;
      case "raporlar":
        return <RaporlarPage />;
      case "import-export":
        return <ImportExportPage />;
      case "kullanicilar":
        return isAdmin ? <KullaniciPage /> : <DashboardPage onNavigate={handleNavigate} />;
      case "yedekleme":
        return isAdmin ? <YedeklemePage /> : <DashboardPage onNavigate={handleNavigate} />;
      default:
        return <DashboardPage onNavigate={handleNavigate} />;
    }
  };

  return (
    <Layout activePage={activePage} onNavigate={handleNavigate}>
      {renderPage()}
    </Layout>
  );
}
