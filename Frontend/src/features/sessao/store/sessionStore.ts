import { create } from "zustand";
import type {
  SessionStore,
  SessionState,
  ConfiguracaoSessao,
} from "../types";
import type { DispositivoConectadoPayload } from "@/core/web.socket";

// ============================================================================
// STORE REATIVA DE SESSÃO E PAREAMENTO (Zustand) — InTEA
// Regra: TypeScript estrito sem o uso de `any`
// ============================================================================

/** Nível DDA (1 a 5) em que o jogo começa; o painel do terapeuta deve abrir nele. */
export const NIVEL_DDA_INICIAL = 3;

const initialState: SessionState = {
  status: "ocioso",
  statusAnterior: null,
  config: null,
  pareamento: null,
  isModalAberto: false,
  erro: null,
  dataHoraInicio: null,
  dataHoraFim: null,
  anotacoesClinicas: null,
  isPausado: false,
  nivelDdaAtual: NIVEL_DDA_INICIAL,
  sessaoId: null,
  tempoAcumuladoPausaMs: 0,
  timestampUltimaPausa: null,
};

export const useSessionStore = create<SessionStore>((set, get) => ({
  ...initialState,

  /** Opens pre-session modal and initializes default configuration for selected game. */
  abrirModalPreSessao: (jogo?: { id: string; titulo: string }) => {
    set({
      isModalAberto: true,
      status: "configurando",
      erro: null,
      config: {
        jogoId: jogo?.id || "",
        jogoTitulo: jogo?.titulo || "Selecione um jogo",
        pacienteId: "",
        pacienteNome: "",
        gatilhosEvitar: ["som_alto", "luz_piscante"],
        nivelEstresseInicial: 1,
        duracaoPlanejadaMinutos: 30,
      },
      pareamento: null,
    });
  },

  /** Associates or updates game in active session configuration. */
  selecionarJogo: (jogo: { id: string; titulo: string }) => {
    const currentConfig = get().config;
    if (!currentConfig) return;

    set({
      config: {
        ...currentConfig,
        jogoId: jogo.id,
        jogoTitulo: jogo.titulo,
      },
    });
  },

  /** Closes pre-session modal without changing session state. */
  fecharModal: () => {
    set({ isModalAberto: false });
  },

  /** Associates patient with active session configuration. */
  selecionarPaciente: (paciente: { id: string; nome: string }) => {
    const currentConfig = get().config;
    if (!currentConfig) return;

    set({
      config: {
        ...currentConfig,
        pacienteId: paciente.id,
        pacienteNome: paciente.nome,
      },
    });
  },

  /** Partially updates session clinical parameters (DDA, duration, triggers, etc.). */
  configurarParametros: (parametros: Partial<ConfiguracaoSessao>) => {
    const currentConfig = get().config;
    if (!currentConfig) return;

    set({
      config: {
        ...currentConfig,
        ...parametros,
      },
    });
  },

  /** Transitions to 'aguardando_pareamento' and saves backend session_token. */
  iniciarPareamento: ({
    sessionToken,
    expiraEm,
    tempoValidadeSegundos = 900, // 15 minutos padrão
  }: {
    sessionToken: string;
    expiraEm?: string;
    tempoValidadeSegundos?: number;
  }) => {
    const dataExpiracao =
      expiraEm ||
      new Date(Date.now() + tempoValidadeSegundos * 1000).toISOString();

    set({
      status: "aguardando_pareamento",
      erro: null,
      pareamento: {
        sessionToken,
        expiraEm: dataExpiracao,
        tempoValidadeSegundos,
        dispositivo: null,
      },
    });
  },

  /** Confirms remote device handshake and transitions status to 'pareado' (or preserves 'em_andamento' on reconnect). */
  confirmarConexaoDispositivo: (dispositivo: DispositivoConectadoPayload) => {
    const currentPareamento = get().pareamento;
    if (!currentPareamento) return;
    const currentStatus = get().status;

    set({
      status: currentStatus === "em_andamento" ? "em_andamento" : "pareado",
      erro: null,
      pareamento: {
        ...currentPareamento,
        dispositivo,
      },
    });
  },

  /** Handles remote device connection drop without interrupting active session. */
  notificarDesconexaoDispositivo: () => {
    const currentPareamento = get().pareamento;
    const currentStatus = get().status;

    if (!currentPareamento) return;

    // Se estava pareado aguardando início, volta para aguardar reconexão
    if (currentStatus === "pareado") {
      set({
        status: "aguardando_pareamento",
        pareamento: {
          ...currentPareamento,
          dispositivo: null,
        },
      });
      return;
    }

    // Se a intervenção já estava em andamento, sinaliza erro/alerta sem perder dados
    if (currentStatus === "em_andamento") {
      set({
        erro: "Conexão perdida com o dispositivo remoto.",
        pareamento: {
          ...currentPareamento,
          dispositivo: null,
        },
      });
    }
  },

  /** Formally starts clinical intervention, transitioning to 'em_andamento' and starting timer. */
  iniciarIntervencao: () => {
    const { status, config, pareamento } = get();

    if (status !== "pareado" || !config || !pareamento?.dispositivo) {
      set({ erro: "Não é possível iniciar intervenção sem dispositivo pareado." });
      return;
    }

    set({
      status: "em_andamento",
      erro: null,
      dataHoraInicio: get().dataHoraInicio || new Date().toISOString(),
      isPausado: false,
      nivelDdaAtual: NIVEL_DDA_INICIAL,
    });
  },

  /** Pauses timer and signals remote game that intervention is suspended. */
  pausarSessao: () => {
    const agora = Date.now();
    set({
      isPausado: true,
      timestampUltimaPausa: agora,
    });
  },

  /** Resumes timer and restarts intervention flow after pause without accumulating paused time. */
  retomarSessao: () => {
    const agora = Date.now();
    const ultima = get().timestampUltimaPausa;
    const dormido = ultima ? agora - ultima : 0;
    set({
      isPausado: false,
      timestampUltimaPausa: null,
      tempoAcumuladoPausaMs: (get().tempoAcumuladoPausaMs || 0) + dormido,
    });
  },

  /** Updates DDA level (1-5) sent to remote game for difficulty adaptation. */
  ajustarDda: (novoNivel: number) => {
    set({ nivelDdaAtual: Math.min(5, Math.max(1, novoNivel)) });
  },

  /** Sets the active session ID explicitly for synchronization across cards and Cockpit. */
  setSessaoId: (id: string | null) => {
    set({ sessaoId: id });
  },

  /** Saves therapist preliminary clinical notes during session. */
  salvarAnotacoes: (anotacoes: string) => {
    set({ anotacoesClinicas: anotacoes });
  },

  /** Formally concludes session in store, records end timestamp and consolidates notes. */
  finalizarSessao: (anotacoes?: string) => {
    set({
      status: "finalizada",
      isModalAberto: false,
      dataHoraFim: new Date().toISOString(),
      anotacoesClinicas: anotacoes !== undefined ? anotacoes : get().anotacoesClinicas,
    });
  },

  /** Rehydrates session state from sessionStorage after page refresh. */
  restaurarSessao: (dados: Partial<SessionState>) => {
    set((state) => ({
      ...state,
      ...dados,
    }));
  },

  /** Cancels session prior to formal completion, logging reason for audit trail */
  cancelarSessao: (motivo?: string) => {
    set({
      status: "cancelada",
      isModalAberto: false,
      erro: motivo || null,
    });
  },

  /** Transitions session state to 'expirada' when pairing token exceeds 15-minute TTL. */
  expirarToken: () => {
    set({
      status: "expirada",
      erro: "O tempo de validade do código de pareamento expirou.",
    });
  },

  /** Sets an error message in store, preserves previous status, and transitions to 'erro' state. */
  setErro: (mensagem: string | null) => {
    if (mensagem) {
      const currentStatus = get().status;
      set({
        statusAnterior: currentStatus !== "erro" ? currentStatus : get().statusAnterior,
        erro: mensagem,
        status: "erro",
      });
    } else {
      get().limparErro();
    }
  },

  /** Restores pre-failure status and clears error, unblocking state trap. */
  limparErro: () => {
    const statusAnterior = get().statusAnterior;
    set({
      erro: null,
      status: statusAnterior || (get().status === "erro" ? "ocioso" : get().status),
      statusAnterior: null,
    });
  },

  /** Resets store to initial state (useful post-completion or in testing). */
  reset: () => {
    set({ ...initialState });
  },
}));
