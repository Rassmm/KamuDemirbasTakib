import React, { useState } from "react";
import { AlertCircle, Eye, EyeOff, Landmark, Loader2, Lock, User } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { useToast } from "../context/ToastContext.jsx";
import { getApiErrorMessage } from "../services/api.js";

export default function LoginPage() {
  const { login } = useAuth();
  const toast = useToast();

  const [kullaniciAdi, setKullaniciAdi] = useState("");
  const [sifre, setSifre] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const handleSubmit = async (event) => {
    event.preventDefault();
    setErrorMessage("");

    const temizKullanici = kullaniciAdi.trim();
    if (!temizKullanici || !sifre) {
      setErrorMessage("Lütfen kullanıcı adı ve şifre alanlarını doldurunuz.");
      return;
    }

    setSubmitting(true);
    try {
      const user = await login(temizKullanici, sifre);
      toast.success(`Hoş geldiniz, ${user?.KullaniciAdi || temizKullanici}.`);
    } catch (err) {
      const msg = await getApiErrorMessage(err);
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col justify-center bg-gradient-to-br from-[#0B3D2E] via-[#115E43] to-[#158057] px-4 py-10">
      <div className="mx-auto w-full max-w-md">
        <div className="text-center mb-6">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10 border border-white/20 shadow-lg backdrop-blur-sm">
            <Landmark className="h-8 w-8 text-white" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-200">
            T.C. Kamu Kurumu
          </p>
          <h1 className="mt-1 text-2xl font-bold text-white tracking-tight">
            Demirbaş ve Zimmet Takip Sistemi
          </h1>
          <p className="mt-1.5 text-sm text-emerald-100/80">
            Kurumsal Envanter, Zimmet ve Bakım Yönetim Portalı
          </p>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 shadow-2xl overflow-hidden">
          <div className="border-b border-[#E2ECE7] bg-[#F3F7F5] px-6 py-4">
            <h2 className="text-base font-bold text-[#0B3D2E]">Sistem Girişi</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Devam etmek için kurumsal kullanıcı hesabınızla oturum açınız.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {errorMessage && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
              >
                <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
                <span className="leading-snug">{errorMessage}</span>
              </div>
            )}

            <div>
              <label htmlFor="login-username" className="gov-label">
                Kullanıcı Adı
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  value={kullaniciAdi}
                  onChange={(e) => setKullaniciAdi(e.target.value)}
                  placeholder="Kullanıcı adınızı giriniz"
                  disabled={submitting}
                  className="gov-input pl-9"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="gov-label">
                Şifre
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={sifre}
                  onChange={(e) => setSifre(e.target.value)}
                  placeholder="Şifrenizi giriniz"
                  disabled={submitting}
                  className="gov-input pl-9 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Şifreyi gizle" : "Şifreyi göster"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="gov-btn-primary w-full py-2.5 text-sm font-semibold"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{submitting ? "Giriş Yapılıyor..." : "Giriş Yap"}</span>
            </button>
          </form>
        </div>

        <p className="mt-6 text-center text-xs text-emerald-100/70">
          KamuDemirbasDB • SQL Server &amp; FastAPI Tabanlı Envanter Sistemi
        </p>
      </div>
    </div>
  );
}
