import axios from "axios";

export const TOKEN_STORAGE_KEY = "kamu_demirbas_token";

function resolveApiBaseUrl() {
  const envUrl = (import.meta.env.VITE_API_BASE_URL || "").trim().replace(/\/+$/, "");
  if (typeof window !== "undefined") {
    const port = window.location.port;
    if (port && !["5173", "5174", "4173"].includes(port)) {
      return "";
    }
  }
  return envUrl;
}

export const api = axios.create({
  baseURL: resolveApiBaseUrl(),
  timeout: 60000,
});

let unauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = typeof fn === "function" ? fn : null;
}

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (token) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401) {
      const reqUrl = String(error?.config?.url || "");
      const cleanUrl = reqUrl.split("?")[0];
      if (!cleanUrl.endsWith("/api/auth/login") && unauthorizedHandler) {
        unauthorizedHandler();
      }
    }
    return Promise.reject(error);
  }
);

function formatPydanticDetailList(details) {
  return details
    .map((item) => {
      if (typeof item === "string") return item;
      const loc = Array.isArray(item?.loc)
        ? item.loc.filter((p) => !["body", "query", "path"].includes(String(p)))
        : [];
      const field = loc.length ? loc.join(".") : "";
      const rawMsg = String(item?.msg || "Geçersiz değer")
        .replace(/^Value error,\s*/i, "")
        .trim();
      return field ? `${field}: ${rawMsg}` : rawMsg;
    })
    .filter(Boolean)
    .join(" | ");
}

export async function getApiErrorMessage(error) {
  if (!error) return "Bilinmeyen bir hata oluştu.";

  if (!error.response) {
    return "Sunucuya bağlanılamadı. Backend API servisinin çalıştığından ve ağ bağlantınızdan emin olunuz.";
  }

  let data = error.response.data;

  if (data instanceof Blob) {
    try {
      const text = await data.text();
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          return text.trim();
        }
      }
    } catch {
      return "Dosya indirilirken sunucu hatası oluştu.";
    }
  }

  if (typeof data === "string" && data.trim()) {
    return data.trim();
  }

  if (data && typeof data === "object") {
    if (typeof data.detail === "string" && data.detail.trim()) {
      return data.detail.trim();
    }
    if (Array.isArray(data.detail)) {
      const parsed = formatPydanticDetailList(data.detail);
      if (parsed) return parsed;
    }
    if (typeof data.message === "string" && data.message.trim()) {
      return data.message.trim();
    }
  }

  const status = error.response.status;
  if (status === 401) return "Oturumunuz geçersiz veya süresi dolmuş. Lütfen tekrar giriş yapınız.";
  if (status === 403) return "Bu işlem için yetkiniz bulunmamaktadır.";
  if (status === 404) return "İstenen kayıt veya kaynak bulunamadı.";
  if (status === 409) return "Kayıt çakışması veya ilişkili veri uyarısı oluştu.";
  if (status >= 500) return "Sunucu tarafında beklenmeyen bir hata oluştu.";

  return "İşlem sırasında bir hata oluştu.";
}

function parseFilenameFromDisposition(headerValue, fallbackFilename) {
  if (!headerValue) return fallbackFilename;

  const utf8Match = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(headerValue);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^["']|["']$/g, ""));
    } catch {
      return utf8Match[1].trim();
    }
  }

  const asciiMatch = /filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;\s]+)/i.exec(headerValue);
  const rawName = asciiMatch?.[1] || asciiMatch?.[2];
  return rawName ? rawName.trim() : fallbackFilename;
}

export async function downloadBlob(url, params = {}, fallbackFilename = "dosya") {
  const cleanParams = {};
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      cleanParams[key] = value;
    }
  });

  const response = await api.get(url, {
    params: cleanParams,
    responseType: "blob",
  });

  const disposition = response.headers?.["content-disposition"];
  const filename = parseFilenameFromDisposition(disposition, fallbackFilename);

  const blob = new Blob([response.data], {
    type: response.headers?.["content-type"] || "application/octet-stream",
  });
  const blobUrl = window.URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = blobUrl;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  setTimeout(() => {
    window.URL.revokeObjectURL(blobUrl);
  }, 1500);

  return filename;
}

export function formatCurrency(val) {
  if (val === null || val === undefined || val === "") return "-";
  const num = Number(val);
  if (Number.isNaN(num)) return "-";
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "TRY",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDate(val) {
  if (!val) return "-";
  const str = String(val).trim();
  const isoDateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (isoDateOnly) {
    return `${isoDateOnly[3]}.${isoDateOnly[2]}.${isoDateOnly[1]}`;
  }
  const dt = new Date(str);
  if (Number.isNaN(dt.getTime())) return str;
  return new Intl.DateTimeFormat("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(dt);
}

export function formatDateTime(val) {
  if (!val) return "-";
  const dt = new Date(String(val));
  if (Number.isNaN(dt.getTime())) return String(val);
  return new Intl.DateTimeFormat("tr-TR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(dt);
}

export function foldTurkishAscii(val) {
  if (val === null || val === undefined) return "";
  return String(val)
    .replace(/ç/g, "c")
    .replace(/Ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/Ğ/g, "g")
    .replace(/ı/g, "i")
    .replace(/I/g, "i")
    .replace(/İ/g, "i")
    .replace(/ö/g, "o")
    .replace(/Ö/g, "o")
    .replace(/ş/g, "s")
    .replace(/Ş/g, "s")
    .replace(/ü/g, "u")
    .replace(/Ü/g, "u")
    .toLowerCase();
}

export function matchesTurkishSearch(value, query) {
  const q = String(query || "").trim();
  if (!q) return true;
  if (value === null || value === undefined) return false;
  const s = String(value);
  return (
    s.toLocaleLowerCase("tr-TR").includes(q.toLocaleLowerCase("tr-TR")) ||
    foldTurkishAscii(s).includes(foldTurkishAscii(q))
  );
}
