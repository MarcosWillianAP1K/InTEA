import type { AuthTokens } from "@/features/autenticacao/types/auth.types";

export const AUTH_TOKENS_STORAGE_KEY = "intea:auth-tokens";

const LEGACY_AUTH_KEYS = [
  "access_token",
  "refresh_token",
  "token",
  "intea:auth-store",
  AUTH_TOKENS_STORAGE_KEY,
] as const;

function obterStorage(tipo: "session" | "local"): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return tipo === "session" ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

export const tokenStorage = {
  getTokens(): AuthTokens | null {
    const ss = obterStorage("session");
    if (!ss) return null;
    try {
      const raw = ss.getItem(AUTH_TOKENS_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<AuthTokens>;
      if (parsed && typeof parsed.access_token === "string" && parsed.access_token) {
        return {
          access_token: parsed.access_token,
          refresh_token: parsed.refresh_token ?? null,
          token_type: parsed.token_type || "Bearer",
          expires_in: parsed.expires_in || 3600,
        };
      }
      return null;
    } catch {
      return null;
    }
  },

  getAccessToken(): string | undefined {
    const tokenBundle = this.getTokens()?.access_token;
    if (tokenBundle) return tokenBundle;
    const ss = obterStorage("session");
    const legacySession = ss?.getItem("access_token") || ss?.getItem("token");
    return legacySession || undefined;
  },

  getRefreshToken(): string | undefined {
    const refreshBundle = this.getTokens()?.refresh_token;
    if (refreshBundle) return refreshBundle;
    const ss = obterStorage("session");
    return ss?.getItem("refresh_token") || undefined;
  },

  setTokens(tokens: AuthTokens): void {
    const ss = obterStorage("session");
    if (ss) {
      try {
        ss.setItem(AUTH_TOKENS_STORAGE_KEY, JSON.stringify(tokens));
      } catch {
        // Falha silenciosa em ambientes sem sessionStorage
      }
    }
    const ls = obterStorage("local");
    if (ls) {
      try {
        ls.removeItem("access_token");
        ls.removeItem("refresh_token");
        ls.removeItem("token");
      } catch {
        // Falha silenciosa
      }
    }
  },

  clear(): void {
    const ss = obterStorage("session");
    const ls = obterStorage("local");
    for (const chave of LEGACY_AUTH_KEYS) {
      try {
        ss?.removeItem(chave);
      } catch {
        // Falha silenciosa
      }
      try {
        ls?.removeItem(chave);
      } catch {
        // Falha silenciosa
      }
    }
  },
};

export default tokenStorage;
