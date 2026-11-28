import axios from "axios";
import i18n from "./i18n";
import type { Session } from "./types";

export const SESSION_KEY = "el-valle-session";
export function readSession(): Session | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "null");
    return value?.access_token &&
      ["admin", "cashier", "kitchen", "bar"].includes(value?.user?.role)
      ? value
      : null;
  } catch {
    return null;
  }
}
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  timeout: 25000,
});
api.interceptors.request.use((config) => {
  const token = readSession()?.access_token;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (
      error.response?.status === 401 &&
      !error.config?.url?.includes("/auth/login")
    ) {
      sessionStorage.removeItem(SESSION_KEY);
      window.dispatchEvent(new Event("el-valle-session-expired"));
    }
    return Promise.reject(error);
  },
);

export function errorMessage(
  error: unknown,
  context?: "login" | "groq" | "cash" | "replenishment",
): string {
  if (!axios.isAxiosError(error)) return i18n.t("failed");
  const status = error.response?.status;
  const detail = error.response?.data?.detail;
  if (!error.response) return i18n.t("networkError");
  if (status === 401)
    return i18n.t(context === "login" ? "invalidCredentials" : "expired");
  if (status === 403) return i18n.t("forbidden");
  if (
    /insufficient\s+(?:inventory|stock)|not enough\s+(?:inventory|stock)|inventario\s+insuficiente/i.test(
      typeof detail === "string" ? detail : "",
    )
  )
    return i18n.t("insufficientStock");
  if (status === 409)
    return i18n.t(
      context === "cash"
        ? "cashConflict"
        : context === "replenishment"
          ? "requestConflict"
          : "conflict",
    );
  if (context === "groq" && (status === 503 || status === 502))
    return i18n.t("groqUnavailable");
  if (status === 422 || status === 400) return i18n.t("invalidInput");
  return i18n.t("failed");
}
