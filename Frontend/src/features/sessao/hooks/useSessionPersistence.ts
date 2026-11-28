import { useEffect } from "react";
import { useSessionStore, NIVEL_DDA_INICIAL } from "../store/sessionStore";
import { SessionSocketManager } from "@/core/web.socket";
import type { SessionState } from "../types";

export const SESSION_STORAGE_KEY = "intea_active_session";
export const CLINICAL_TIMER_STORAGE_PREFIX = "intea_clinical_timer_";

/**
 * Purges active clinical session persistence and all clinical timer entries from sessionStorage.
 */
export function limparPersistenciaSessao(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    const chavesRemover: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const chave = window.sessionStorage.key(i);
      if (chave && chave.startsWith(CLINICAL_TIMER_STORAGE_PREFIX)) {
        chavesRemover.push(chave);
      }
    }
    chavesRemover.forEach((chave) => window.sessionStorage.removeItem(chave));
  } catch {
    // Falha graciosa caso sessionStorage esteja indisponível
  }
}

export interface DadosPersistenciaSessao {
  status: SessionState["status"];
  config: SessionState["config"];
  pareamento: SessionState["pareamento"];
  dataHoraInicio?: string | null;
  nivelDdaAtual?: number;
  isPausado?: boolean;
  sessaoId?: string | null;
  tempoAcumuladoPausaMs?: number;
  timestampUltimaPausa?: number | null;
  salvoEm: string;
}

// ============================================================================
// HOOK: useSessionPersistence (Front-end 2 — Luma Maiara)
// Requisitos: Usabilidade (Proteção contra Refresh F5)
// ============================================================================

/**
 * Resilience and persistence hook for active session against accidental page reload (F5).
 * Saves and restores clinical session state via sessionStorage and intercepts beforeunload event.
 *
 * @returns Object with persistence cleanup function and cached session flag.
 */
export function useSessionPersistence() {
  const status = useSessionStore((state) => state.status);
  const config = useSessionStore((state) => state.config);
  const pareamento = useSessionStore((state) => state.pareamento);
  const dataHoraInicio = useSessionStore((state) => state.dataHoraInicio);
  const nivelDdaAtual = useSessionStore((state) => state.nivelDdaAtual);
  const isPausado = useSessionStore((state) => state.isPausado);
  const sessaoId = useSessionStore((state) => state.sessaoId);
  const tempoAcumuladoPausaMs = useSessionStore((state) => state.tempoAcumuladoPausaMs);
  const timestampUltimaPausa = useSessionStore((state) => state.timestampUltimaPausa);
  const restaurarSessao = useSessionStore((state) => state.restaurarSessao);

  // 1. Hidratação inicial ao montar (ex: após F5)
  useEffect(() => {
    if (typeof window === "undefined") return;

    try {
      const salvo = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
      if (salvo && status === "ocioso") {
        const parsed: DadosPersistenciaSessao = JSON.parse(salvo);
        // Purga sessões com dummy ID mock ou idade superior a 12 horas
        const isMockInvalido = parsed.sessaoId === "44444444-4444-4444-8444-444444444444";
        const idadeMs = parsed.salvoEm ? Date.now() - new Date(parsed.salvoEm).getTime() : Infinity;
        if (isMockInvalido || idadeMs > 12 * 60 * 60 * 1000) {
          window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
          return;
        }

        if (parsed.status === "em_andamento" || parsed.status === "pareado") {
          restaurarSessao({
            status: parsed.status,
            config: parsed.config,
            pareamento: parsed.pareamento,
            dataHoraInicio: parsed.dataHoraInicio,
            nivelDdaAtual: parsed.nivelDdaAtual ?? NIVEL_DDA_INICIAL,
            isPausado: parsed.isPausado ?? false,
            sessaoId: parsed.sessaoId ?? null,
            tempoAcumuladoPausaMs: parsed.tempoAcumuladoPausaMs ?? 0,
            timestampUltimaPausa: parsed.timestampUltimaPausa ?? null,
          });

          // Reconecta socket à sala se houver token
          const token = parsed.pareamento?.sessionToken;
          if (token) {
            const manager = SessionSocketManager.getInstance();
            manager.entrarSala(token);
          }
        }
      }
    } catch {
      // Falha graciosa na recuperação do sessionStorage
    }
  }, [status, restaurarSessao]);

  // 2. Persistência contínua durante estados ativos
  useEffect(() => {
    if (typeof window === "undefined") return;

    try {
      if (status === "em_andamento" || status === "pareado") {
        const payload: DadosPersistenciaSessao = {
          status,
          config,
          pareamento,
          dataHoraInicio,
          nivelDdaAtual,
          isPausado,
          sessaoId,
          tempoAcumuladoPausaMs,
          timestampUltimaPausa,
          salvoEm: new Date().toISOString(),
        };
        window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
      } else if (status === "finalizada" || status === "cancelada" || status === "expirada") {
        window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      // Falha graciosa ao gravar
    }
  }, [status, config, pareamento, dataHoraInicio, nivelDdaAtual, isPausado, sessaoId, tempoAcumuladoPausaMs, timestampUltimaPausa]);

  // 3. Alerta de beforeunload se a sessão estiver em andamento
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (status === "em_andamento") {
        event.preventDefault();
        event.returnValue = "Uma sessão clínica está em andamento. Deseja realmente sair?";
        return event.returnValue;
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [status]);

  return {
    isCached: status === "em_andamento" || status === "pareado",
  };
}
