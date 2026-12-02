import { useCallback } from "react";
import { useSessionStore } from "../store/sessionStore";
import {
  useSessionSocket,
  traduzirErroSessao,
  type UseSessionSocketReturn,
  type DispositivoConectadoPayload,
  type ErroSessaoPayload,
} from "@/core/web.socket";

// ============================================================================
// HOOK DE SINCRONIZAÇÃO: WebSocket ↔ SessionStore
// Sincroniza eventos remotos em tempo real com o estado global do Zustand
// ============================================================================

export interface UseSessionSyncOptions {
  /** Whether to leave the room when the consumer component unmounts (default: false to survive Modal -> Cockpit navigation). */
  leaveOnUnmount?: boolean;
}

/**
 * Connects WebSocket event lifecycle with Zustand SessionStore.
 * Handles device presence, disconnections, and operational session events.
 */
export function useSessionSync(
  options: UseSessionSyncOptions = {}
): UseSessionSocketReturn {
  const { leaveOnUnmount = false } = options;

  const sessionToken = useSessionStore((state) => state.pareamento?.sessionToken);
  const statusAtual = useSessionStore((state) => state.status);
  const statusAnterior = useSessionStore((state) => state.statusAnterior);
  // Erro transitório não deve derrubar a sala: vale o estado anterior ao erro.
  const status = statusAtual === "erro" ? (statusAnterior ?? "ocioso") : statusAtual;
  const confirmarConexao = useSessionStore((state) => state.confirmarConexaoDispositivo);
  const notificarDesconexao = useSessionStore((state) => state.notificarDesconexaoDispositivo);
  const setErro = useSessionStore((state) => state.setErro);

  const deveConectar =
    Boolean(sessionToken) &&
    (status === "aguardando_pareamento" ||
      status === "pareado" ||
      status === "em_andamento");

  const handleDispositivoConectado = useCallback(
    (dispositivo: DispositivoConectadoPayload) => {
      confirmarConexao(dispositivo);
    },
    [confirmarConexao]
  );

  const handleDispositivoDesconectado = useCallback(() => {
    notificarDesconexao();
  }, [notificarDesconexao]);

  const handleErroSessao = useCallback(
    (erro: ErroSessaoPayload) => {
      setErro(traduzirErroSessao(erro));
    },
    [setErro]
  );

  const socket = useSessionSocket({
    sessionToken: sessionToken || null,
    autoConnect: deveConectar,
    leaveOnUnmount,
    onDispositivoConectado: handleDispositivoConectado,
    onDispositivoDesconectado: handleDispositivoDesconectado,
    onErroSessao: handleErroSessao,
  });

  return socket;
}
