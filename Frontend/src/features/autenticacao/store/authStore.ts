/**
 * ============================================================================
 * STORE REATIVA DE AUTENTICAÇÃO (Zustand) — InTEA
 * Gerenciamento centralizado de sessão, tokens JWT e perfil do usuário ativo.
 * TypeScript estrito sem o uso de `any`.
 * ============================================================================
 */

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type {
  UsuarioAutenticado,
  AuthTokens,
  LoginPayload,
  LoginResponse,
} from "../types/auth.types";
import { authService } from "../services/auth.service";
import { tokenStorage } from "@/core/auth/token-storage";
import { SessionSocketManager } from "@/core/web.socket";
import { useSessionStore } from "@/features/sessao/store/sessionStore";
import { usePatientsStore } from "@/features/paciente/store/paciente.store";
import { limparPersistenciaSessao } from "@/features/sessao/hooks/useSessionPersistence";
import { limparTodosRascunhosAnotacao } from "@/features/anotacao/hooks/useAnotacaoDraft";
import { mapearErroApi } from "@/shared/utils/feedback";

/**
 * Normalizes nested `{ user: { ... } }` structures persisted in localStorage.
 * State Consistency: Guarantees `state.user` exposes root properties (`id`, `nome`, `email`, `is_super_admin`).
 *
 * @param raw - Raw user object or localStorage rehydrated state
 * @returns Flattened UsuarioAutenticado object or null
 */
function normalizarUsuarioStore(raw: unknown): UsuarioAutenticado | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if ("user" in obj && obj.user && typeof obj.user === "object") {
    const u = obj.user as Partial<UsuarioAutenticado> & { is_admin?: unknown };
    const isAdmin = Boolean(u.is_super_admin ?? u.is_admin);
    return {
      id: typeof u.id === "string" ? u.id : "",
      nome: typeof u.nome === "string" ? u.nome : "",
      email: typeof u.email === "string" ? u.email : "",
      clinica_id: typeof u.clinica_id === "string" ? u.clinica_id : null,
      clinica_nome: typeof u.clinica_nome === "string" ? u.clinica_nome : undefined,
      status_ativo: typeof u.status_ativo === "boolean" ? u.status_ativo : true,
      is_super_admin: isAdmin,
      role:
        u.role === "super_admin" || isAdmin ? "super_admin" : "terapeuta",
      crefito: u.crefito,
      registro_profissional: u.registro_profissional,
      especialidade: u.especialidade,
      avatar: u.avatar,
      telefone: u.telefone,
      tempo_experiencia_anos: u.tempo_experiencia_anos,
      areas_foco: u.areas_foco,
      created_at: u.created_at,
    };
  }
  return raw as UsuarioAutenticado;
}

export interface AuthStoreState {
  user: UsuarioAutenticado | null;
  tokens: AuthTokens | null;
  isAuthenticated: boolean;
  sessaoValidadaServidor: boolean;
  loading: boolean;
  error: string | null;

  // Ações de Autenticação
  login: (payload: LoginPayload) => Promise<LoginResponse>;
  logout: () => Promise<void>;
  refresh: () => Promise<AuthTokens | null>;
  carregarUsuario: () => Promise<UsuarioAutenticado | null>;
  setUser: (user: UsuarioAutenticado | null) => void;
  setTokens: (tokens: AuthTokens | null) => void;
  setError: (error: string | null) => void;
  limparSessao: () => void;
}

export const useAuthStore = create<AuthStoreState>()(
  persist(
    (set, get) => ({
      user: null,
      tokens: null,
      isAuthenticated: false,
      sessaoValidadaServidor: false,
      loading: false,
      error: null,

      login: async (payload: LoginPayload): Promise<LoginResponse> => {
        set({ loading: true, error: null });
        try {
          const resposta = await authService.login(payload);
          let usuario = normalizarUsuarioStore(resposta.data?.user || null);
          const tokens = resposta.data?.token || null;

          if (!usuario && tokens?.access_token) {
            try {
              usuario = normalizarUsuarioStore(
                await authService.obterUsuarioAtual(),
              );
            } catch {
              // Mantém usuário null se falhar ao obter perfil
            }
          }

          const autenticado = Boolean(tokens?.access_token);
          set({
            user: usuario,
            tokens,
            isAuthenticated: autenticado,
            sessaoValidadaServidor: autenticado,
            loading: false,
            error: null,
          });

          return resposta;
        } catch (erro) {
          const mapeado = mapearErroApi(
            erro,
            "Falha ao realizar autenticação no sistema.",
          );
          const mensagem =
            mapeado.status === 401
              ? erro instanceof Error && erro.message.trim()
                ? erro.message.trim()
                : "E-mail ou senha inválidos."
              : mapeado.mensagem;
          set({
            loading: false,
            error: mensagem,
            isAuthenticated: false,
            sessaoValidadaServidor: false,
          });
          throw erro;
        }
      },

      logout: async (): Promise<void> => {
        set({ loading: true });
        try {
          await authService.logout();
        } finally {
          get().limparSessao();
        }
      },

      refresh: async (): Promise<AuthTokens | null> => {
        try {
          const tokens = await authService.refresh();
          set({ tokens, isAuthenticated: true });
          return tokens;
        } catch {
          get().limparSessao();
          return null;
        }
      },

      carregarUsuario: async (): Promise<UsuarioAutenticado | null> => {
        set({ loading: true });
        try {
          const usuario = normalizarUsuarioStore(
            await authService.obterUsuarioAtual(),
          );
          set({
            user: usuario,
            isAuthenticated: true,
            sessaoValidadaServidor: true,
            loading: false,
          });
          return usuario;
        } catch (erro: unknown) {
          const status =
            erro && typeof erro === "object" && "status" in erro
              ? (erro as { status?: number }).status
              : undefined;
          if (status === 401 || status === 403) {
            get().limparSessao();
            return null;
          }
          set({ loading: false, sessaoValidadaServidor: false });
          return null;
        }
      },

      setUser: (user: UsuarioAutenticado | null) => {
        const normalizado = normalizarUsuarioStore(user);
        set({ user: normalizado, isAuthenticated: !!normalizado });
      },

      setTokens: (tokens: AuthTokens | null) => {
        set({ tokens, isAuthenticated: !!tokens?.access_token });
      },

      setError: (error: string | null) => {
        set({ error });
      },

      limparSessao: () => {
        tokenStorage.clear();
        SessionSocketManager.getInstance().desconectar();
        useSessionStore.getState().reset();
        usePatientsStore.getState().reset();
        limparPersistenciaSessao();
        limparTodosRascunhosAnotacao();
        if (typeof window !== "undefined") {
          try {
            window.sessionStorage.removeItem("usuario_id");
          } catch {
            // Falha graciosa
          }
        }
        set({
          user: null,
          tokens: null,
          isAuthenticated: false,
          sessaoValidadaServidor: false,
          loading: false,
          error: null,
        });
      },
    }),
    {
      name: "intea:auth-store",
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
      onRehydrateStorage: () => (state) => {
        if (state && state.user) {
          const normalizado = normalizarUsuarioStore(state.user);
          if (normalizado !== state.user) {
            state.setUser(normalizado);
          }
        }
      },
    },
  ),
);

export default useAuthStore;
