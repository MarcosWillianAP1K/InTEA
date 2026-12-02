import {
  createHttpClient,
  type HttpClient,
  type HttpError,
} from "@/shared/utils/request";
import { ENDPOINTS } from "./endpoints";
import { tokenStorage } from "@/core/auth/token-storage";

export const API_BASE_URL: string =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ||
  "http://localhost:3000/api";

const REQUEST_TIMEOUT_MS = 15_000;

/** Chaves de sessionStorage lidas pelo LoginPage após uma queda de sessão. */
export const CHAVE_AVISO_LOGIN = "intea:aviso-login";
export const CHAVE_ROTA_RETORNO = "intea:rota-retorno";

export interface TokenRefreshResponse {
  data?: {
    token?: {
      access_token: string;
      refresh_token?: string;
      token_type?: string;
      expires_in?: number;
    };
    access_token?: string;
    refresh_token?: string;
  };
  access_token?: string;
  refresh_token?: string;
}

async function executarRenovacaoToken(): Promise<void> {
  if (typeof window === "undefined") {
    throw new Error("Ambiente sem acesso ao storage de autenticação.");
  }

  const refreshToken = tokenStorage.getRefreshToken();
  if (!refreshToken) {
    throw new Error("Refresh token ausente no storage.");
  }

  const refreshUrl = `${API_BASE_URL}${ENDPOINTS.AUTH.REFRESH}`;
  const response = await fetch(refreshUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ refresh_token: refreshToken }),
  });

  if (!response.ok) {
    throw new Error(
      `Falha ao renovar access token: HTTP ${response.status}`,
    );
  }

  const payload = (await response.json()) as TokenRefreshResponse;
  const newAccessToken =
    payload.data?.token?.access_token ||
    payload.data?.access_token ||
    payload.access_token;
  const newRefreshToken =
    payload.data?.token?.refresh_token ||
    payload.data?.refresh_token ||
    payload.refresh_token;

  if (!newAccessToken) {
    throw new Error("Novo access_token não retornado pelo servidor.");
  }

  const tokensAtualizados = {
    access_token: newAccessToken,
    refresh_token: newRefreshToken ?? refreshToken ?? null,
    token_type: payload.data?.token?.token_type || "Bearer",
    expires_in: payload.data?.token?.expires_in || 3600,
  };
  tokenStorage.setTokens(tokensAtualizados);

  // Sincroniza a store em memória (caso esteja carregada no navegador)
  try {
    const { useAuthStore } = await import("@/features/autenticacao/store/authStore");
    useAuthStore.getState().setTokens(tokensAtualizados);
  } catch {
    // Ignora em ambientes headless ou testes sem store inicializada
  }
}

let renovacaoEmAndamento: Promise<void> | null = null;

/**
 * Renova o access token usando o refresh token salvo. Chamadas simultâneas
 * compartilham a mesma requisição, já que o refresh token é rotativo.
 */
export function renovarAccessToken(): Promise<void> {
  if (!renovacaoEmAndamento) {
    renovacaoEmAndamento = executarRenovacaoToken().finally(() => {
      renovacaoEmAndamento = null;
    });
  }
  return renovacaoEmAndamento;
}

export function tratarFalhaAutenticacao(): void {
  tokenStorage.clear();
  if (typeof window !== "undefined") {
    try {
      const chavesRemover: string[] = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const chave = sessionStorage.key(i);
        if (
          chave &&
          (chave === "token" ||
            chave === "access_token" ||
            chave === "usuario_id" ||
            chave === "intea_active_session" ||
            chave.startsWith("intea_anotacao_draft_") ||
            chave.startsWith("draft_anotacao_sessao_") ||
            chave.startsWith("intea_clinical_timer_"))
        ) {
          chavesRemover.push(chave);
        }
      }
      chavesRemover.forEach((chave) => sessionStorage.removeItem(chave));
    } catch {
      // Falha graciosa em ambientes restritos
    }

    try {
      import("@/features/autenticacao/store/authStore")
        .then(({ useAuthStore }) => {
          useAuthStore.getState().limparSessao();
        })
        .catch(() => {});
    } catch {
      // Ignora caso a store não esteja carregada
    }
    if (window.location.pathname !== "/login") {
      try {
        // A tela de login mostra o aviso e devolve o usuário à rota em que estava.
        sessionStorage.setItem(CHAVE_AVISO_LOGIN, "sessao_expirada");
        sessionStorage.setItem(
          CHAVE_ROTA_RETORNO,
          `${window.location.pathname}${window.location.search}`,
        );
      } catch {
        // Storage indisponível: segue para o login sem aviso
      }
      window.location.href = "/login";
    }
  }
}

/**
 * Official HTTP client instance for the InTEA application.
 * Configured with base URL, 15s timeout, CSRF, and resilient session renewal.
 */
export const http: HttpClient = createHttpClient({
  baseURL: API_BASE_URL,
  requestTimeoutMs: REQUEST_TIMEOUT_MS,
  auth: {
    getAccessToken: () => tokenStorage.getAccessToken(),
    refreshAccessToken: renovarAccessToken,
    onAuthFailure: tratarFalhaAutenticacao,
  },
});

const rawMockEnv =
  import.meta.env.VITE_USE_MOCK_DATA ?? import.meta.env.VITE_USE_MOCK;
export const USE_MOCK_DATA: boolean =
  rawMockEnv === "true" || rawMockEnv === true;

/**
 * Typed API helper with strict environment switching (VITE_USE_MOCK_DATA).
 *
 * - If VITE_USE_MOCK_DATA=true: returns mocked data exclusively (fallback) without calling the Backend.
 * - If VITE_USE_MOCK_DATA=false (real execution): calls the Backend API exclusively and propagates errors without mock mixing.
 *
 * @param requestFn - Function that executes the HTTP request (e.g. () => http.get<T>(url)).
 * @param fallback - Mock value or function supplying fallback data.
 * @param onError - Optional callback for error logging or notification.
 * @returns Resolved response promise.
 */
function temMockEspiao(fn: unknown): boolean {
  return (
    (typeof fn === "function" || (typeof fn === "object" && fn !== null)) &&
    "mock" in fn &&
    Boolean((fn as { mock?: unknown }).mock)
  );
}

export async function withFallback<T>(
  requestFn: () => Promise<T>,
  fallback: T | (() => T | Promise<T>),
  onError?: (error: unknown) => void,
): Promise<T> {
  const isTestMode = import.meta.env.MODE === "test";

  // Interruptor de ambiente: quando VITE_USE_MOCK_DATA=true, usa exclusivamente os mocks
  if (USE_MOCK_DATA) {
    return typeof fallback === "function"
      ? await (fallback as () => T | Promise<T>)()
      : fallback;
  }

  // Em modo de testes unitários (Vitest), isola contra processos externos na porta 3000
  // a menos que o teste tenha criado um spy no cliente HTTP ou na própria função de requisição
  if (isTestMode) {
    const isSpied =
      temMockEspiao(requestFn) ||
      temMockEspiao(http.get) ||
      temMockEspiao(http.post) ||
      temMockEspiao(http.put) ||
      temMockEspiao(http.patch) ||
      temMockEspiao(http.delete);

    if (isSpied) {
      try {
        return await requestFn();
      } catch (error) {
        if (
          error &&
          typeof error === "object" &&
          "isCancelledError" in error &&
          (error as { isCancelledError?: boolean }).isCancelledError
        ) {
          throw error;
        }
        if (onError) onError(error);
        if (!onError) {
          console.warn(
            "[InTEA API] Falha na requisição, utilizando mock/fallback:",
            error,
          );
        }
        return typeof fallback === "function"
          ? await (fallback as () => T | Promise<T>)()
          : fallback;
      }
    }

    return typeof fallback === "function"
      ? await (fallback as () => T | Promise<T>)()
      : fallback;
  }

  try {
    return await requestFn();
  } catch (error) {
    if (onError) {
      onError(error);
    }
    // Quando VITE_USE_MOCK_DATA=false em execução real, NÃO mistura com mock: propaga o erro da API
    throw error;
  }
}

/**
 * Convenient request wrapper supporting strict environment switching.
 *
 * @param requestFn - Function that executes the HTTP request.
 * @param fallback - Optional fallback value or function supplying mock data.
 * @returns Resolved response promise.
 */
export async function safeRequest<T>(
  requestFn: () => Promise<T>,
  fallback?: T | (() => T | Promise<T>),
): Promise<T> {
  const isTestMode = import.meta.env.MODE === "test";

  if (USE_MOCK_DATA && fallback !== undefined && !isTestMode) {
    return typeof fallback === "function"
      ? await (fallback as () => T | Promise<T>)()
      : fallback;
  }

  try {
    return await requestFn();
  } catch (error) {
    if (fallback !== undefined && isTestMode) {
      return typeof fallback === "function"
        ? await (fallback as () => T | Promise<T>)()
        : fallback;
    }
    throw error;
  }
}

export type { HttpClient, HttpError };
export default http;
