import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, setUnauthorizedHandler, TOKEN_STORAGE_KEY } from "../services/api.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_STORAGE_KEY));
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem(TOKEN_STORAGE_KEY)));

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
    setLoading(false);
  }, []);

  const refreshUser = useCallback(async () => {
    const activeToken = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!activeToken) {
      setUser(null);
      setLoading(false);
      return null;
    }

    try {
      const response = await api.get("/api/auth/me");
      const kullanici = response.data?.kullanici || null;
      setUser(kullanici);
      return kullanici;
    } catch {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      setToken(null);
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    if (token) {
      refreshUser();
    } else {
      setLoading(false);
    }
  }, [token, refreshUser]);

  const login = useCallback(async (kullaniciAdi, sifre) => {
    const response = await api.post("/api/auth/login", {
      kullanici_adi: kullaniciAdi,
      sifre,
    });
    const accessToken = response.data?.access_token;
    const kullanici = response.data?.kullanici || null;
    if (accessToken) {
      localStorage.setItem(TOKEN_STORAGE_KEY, accessToken);
      setToken(accessToken);
    }
    setUser(kullanici);
    setLoading(false);
    return kullanici;
  }, []);

  const permissions = useMemo(() => {
    const isAdmin = Boolean(
      user?.is_admin ||
        user?.Rol === "Admin" ||
        String(user?.KullaniciAdi || "").toLowerCase() === "admin"
    );
    return {
      isAdmin,
      canRead: Boolean(isAdmin || user?.OkumaYetki),
      canCreate: Boolean(isAdmin || user?.EklemeYetki),
      canUpdate: Boolean(isAdmin || user?.GuncellemeYetki),
      canDelete: Boolean(isAdmin || user?.SilmeYetki),
    };
  }, [user]);

  const value = useMemo(
    () => ({
      user,
      token,
      loading,
      login,
      logout,
      refreshUser,
      ...permissions,
    }),
    [user, token, loading, login, logout, refreshUser, permissions]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth yalnızca AuthProvider içinde kullanılabilir.");
  }
  return ctx;
}
