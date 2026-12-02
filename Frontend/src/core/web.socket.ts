import { useEffect, useCallback, useSyncExternalStore } from "react";
import { io, Socket } from "socket.io-client";
import { useAuthStore } from "@/features/autenticacao/store/authStore";
import { tokenStorage } from "@/core/auth/token-storage";

/**
 * ============================================================================
 * STRICT WEBSOCKET (SOCKET.IO) CONTRACTS AND TYPES — InTEA
 * ============================================================================
 */

export type RoleSessaoSocket = "terapeuta" | "observador_equipe" | "dispositivo";

export interface SessaoConectadaPayload {
  status: string;
  sala: string;
  session_token: string;
  role: RoleSessaoSocket;
}

export interface DispositivoConectadoPayload {
  deviceId: string;
  tipoDispositivo?: "tablet" | "vr" | "desktop" | "mobile" | string;
  modelo?: string;
  bateria?: number;
  latenciaMs?: number;
  qualidadeSinal?: "excelente" | "bom" | "fraco" | "offline" | string;
  conectadoEm: string; // ISO 8601
  ip?: string;
}

export interface DispositivoDesconectadoPayload {
  session_token?: string;
  deviceId?: string;
  motivo: "desconexao_voluntaria" | "timeout" | "queda_rede" | "sessao_encerrada" | string;
  timestamp: string; // ISO 8601
  ultimo_heartbeat?: number;
}

export interface DispositivoReconectadoPayload {
  session_token: string;
  tempo_offline_ms: number;
  reconectado_em: string;
  status_sessao?: string;
  dispositivo_info?: Record<string, unknown> | null;
}

export interface AlertaConexaoPayload {
  session_token: string;
  motivo: string;
  status_sessao: string;
  janela_tolerancia_ms: number;
  expira_em: string;
  advertencia: string;
}

export interface SessaoInterrompidaPayload {
  session_token: string;
  motivo: string;
  status_sessao: string;
  tempo_offline_total_ms?: number;
  interrompida_em: string;
}

export interface SessaoFinalizadaPayload {
  session_token: string;
  status_sessao: string;
  finalizado_em: string;
}

export interface NotificacaoPayload {
  id: string;
  tipo: string;
  titulo: string;
  mensagem: string;
  sessao_id: string | null;
  paciente_id: string | null;
  lida: boolean;
  created_at: string;
}

export interface ErroSessaoPayload {
  error: string;
  codigo: string;
  detalhes?: unknown;
}

export interface RespostaComandoAck {
  sucesso: boolean;
  comando?: string;
  timestamp?: string;
  erro?: string;
  codigo?: string;
  codigo_detalhado?: string;
}

export type SessionConnectionStatus =
  | "desconectado"
  | "conectando"
  | "conectado"
  | "aguardando_dispositivo"
  | "dispositivo_conectado"
  | "reconectando"
  | "erro";

export interface EventoTelemetriaPayload {
  id_evento?: string;
  token_sessao?: string;
  session_token?: string;
  data_hora: string;
  recebido_em?: string;
  origem_socket_id?: string;
  tipo_evento: string;
  dados: {
    id_metrica: string;
    valor: number | string | boolean;
    [key: string]: unknown;
  };
}

export interface ComandoClinicoPayload {
  tipo: "pausar" | "retomar" | "ajustar_dda" | "finalizar";
  sessionToken: string;
  parametros?: {
    nivelDda?: number;
    motivo?: string;
    [key: string]: unknown;
  };
}

export interface PingPresencaPayload {
  timestamp_cliente?: number;
  bateria?: number;
  qualidade_sinal?: "excelente" | "bom" | "fraco" | string;
}

export interface PongPresencaResposta {
  status: "online";
  timestamp_servidor: number;
  timestamp_cliente?: number;
  latencia_estimada_ms?: number;
}

export interface ServerToClientEvents {
  sessao_conectada: (payload: SessaoConectadaPayload) => void;
  dispositivo_conectado: (payload: DispositivoConectadoPayload) => void;
  dispositivo_desconectado: (payload: DispositivoDesconectadoPayload) => void;
  dispositivo_reconectado: (payload: DispositivoReconectadoPayload) => void;
  "sessao:alerta_conexao": (payload: AlertaConexaoPayload) => void;
  sessao_interrompida: (payload: SessaoInterrompidaPayload) => void;
  "sessao:interrompida": (payload: SessaoInterrompidaPayload) => void;
  sessao_finalizada: (payload: SessaoFinalizadaPayload) => void;
  erro_sessao: (payload: ErroSessaoPayload) => void;
  erro_comando: (payload: RespostaComandoAck) => void;
  "notificacao:nova": (payload: NotificacaoPayload) => void;
  ping: () => void;
  pong: () => void;
  status_sessao: (status: string) => void;
  telemetria: (payload: EventoTelemetriaPayload) => void;
  "sessao:telemetria": (payload: EventoTelemetriaPayload) => void;
  telemetria_recebida: (payload: EventoTelemetriaPayload) => void;
  pong_presenca: (payload: PongPresencaResposta) => void;
}

export interface ClientToServerEvents {
  entrar_sala: (data: { sessionToken: string }) => void;
  entrar_sessao: (data: { session_token: string; role?: string }) => void;
  sair_sala: (data: { sessionToken: string }) => void;
  ping: () => void;
  pong: () => void;
  ping_presenca: (data?: PingPresencaPayload) => void;
  enviar_comando: (
    comando: ComandoClinicoPayload,
    ack?: (res: RespostaComandoAck) => void
  ) => void;
  "sessao:comando": (
    comando: ComandoClinicoPayload,
    ack?: (res: RespostaComandoAck) => void
  ) => void;
  finalizar_sessao: (dados?: { session_token?: string }) => void;
}

export type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const MENSAGENS_ERRO_SESSAO: Record<string, string> = {
  TOKEN_AUSENTE: "Código de pareamento não informado.",
  SESSAO_NAO_ENCONTRADA: "Sessão não encontrada. Verifique o código de pareamento.",
  SESSAO_ENCERRADA: "Esta sessão clínica já foi encerrada.",
  NAO_AUTORIZADO: "Sua sessão expirou ou não está autorizada. Faça login novamente.",
  PERMISSAO_NEGADA: "Você não tem permissão para acessar esta sessão.",
  TOKEN_EXPIRADO: "O código de pareamento expirou. Gere um novo código para continuar.",
  JOGO_DIVERGENTE: "O jogo conectado no dispositivo não corresponde ao jogo selecionado.",
  ERRO_INTERNO: "Não foi possível validar a sessão no momento. Tente novamente.",
};

const MENSAGENS_ERRO_COMANDO: Record<string, string> = {
  DISPOSITIVO_OFFLINE: "O tablet do paciente está desconectado e não pôde receber o comando.",
  PERMISSAO_NEGADA: "Somente o terapeuta condutor pode enviar comandos clínicos nesta sessão.",
  SESSAO_NAO_INGRESSADA: "Conexão com a sala da sessão ainda não estabelecida.",
  SOCKET_DESCONECTADO: "Sem conexão ativa com o servidor. Verifique sua rede e tente novamente.",
  TIMEOUT_COMANDO: "O servidor não confirmou o comando a tempo. Tente novamente.",
  TOKEN_DIVERGENTE: "A sessão ativa diverge da sala conectada.",
};

/**
 * Translates structured session error codes into user-friendly clinical UI messages.
 */
export function traduzirErroSessao(payload: ErroSessaoPayload): string {
  if (payload.codigo && MENSAGENS_ERRO_SESSAO[payload.codigo]) {
    return MENSAGENS_ERRO_SESSAO[payload.codigo];
  }
  return "Não foi possível conectar à sessão. Tente novamente.";
}

/**
 * Translates clinical command ack error codes into user-friendly UI messages.
 */
export function traduzirErroComando(ack: RespostaComandoAck): string {
  if (ack.codigo && MENSAGENS_ERRO_COMANDO[ack.codigo]) {
    return MENSAGENS_ERRO_COMANDO[ack.codigo];
  }
  return "Não foi possível executar o comando no dispositivo.";
}

/**
 * Resolves WebSocket server URL from environment variables.
 */
export function getSocketUrl(): string {
  if (typeof import.meta !== "undefined" && import.meta.env?.VITE_WS_URL) {
    return import.meta.env.VITE_WS_URL;
  }
  if (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_URL) {
    return import.meta.env.VITE_API_URL.replace(/\/api\/?$/, "");
  }
  return "http://localhost:3000";
}

function normalizarDispositivoInfo(
  raw: Record<string, unknown> | null | undefined,
  conectadoEmFallback: string,
  sessionTokenFallback?: string
): DispositivoConectadoPayload {
  const info = raw || {};
  return {
    deviceId:
      (typeof info.device_id === "string" && info.device_id) ||
      (typeof info.deviceId === "string" && info.deviceId) ||
      (typeof info.identificador_dispositivo === "string" && info.identificador_dispositivo) ||
      sessionTokenFallback ||
      "dispositivo_remoto",
    tipoDispositivo:
      (typeof info.tipo === "string" && info.tipo) ||
      (typeof info.tipo_dispositivo === "string" && info.tipo_dispositivo) ||
      "tablet",
    modelo: typeof info.modelo === "string" ? info.modelo : undefined,
    bateria: typeof info.bateria === "number" ? info.bateria : undefined,
    latenciaMs:
      typeof info.latencia_ms === "number"
        ? info.latencia_ms
        : typeof info.latenciaMs === "number"
          ? info.latenciaMs
          : undefined,
    qualidadeSinal:
      typeof info.qualidade_sinal === "string"
        ? info.qualidade_sinal
        : typeof info.qualidadeSinal === "string"
          ? info.qualidadeSinal
          : undefined,
    conectadoEm: conectadoEmFallback,
  };
}

/**
 * ============================================================================
 * SINGLETON WEBSOCKET CONNECTION MANAGER
 * Handles connection reuse, dynamic JWT auth callback, exponential backoff
 * reconnection, server-resolved role tracking, and typed clinical listeners.
 * ============================================================================
 */
export class SessionSocketManager {
  private static instance: SessionSocketManager | null = null;
  private socket: TypedSocket | null = null;
  private currentSessionToken: string | null = null;
  private status: SessionConnectionStatus = "desconectado";
  private role: RoleSessaoSocket | null = null;
  private dispositivo: DispositivoConectadoPayload | null = null;
  private ultimoErro: ErroSessaoPayload | null = null;
  private erroAutenticacao = false;
  private ignorarProximoDisconnect = false;
  private idsEventosTelemetriaVistos: Set<string> = new Set();
  private ultimoEspelhoTelemetria: {
    nomeEvento: string;
    payload: EventoTelemetriaPayload;
    chaveEmissao: string | null;
  } | null = null;
  private ultimaAssinaturaInterrupcao: string | null = null;

  private storeListeners: Set<() => void> = new Set();
  private statusListeners: Set<(status: SessionConnectionStatus) => void> = new Set();
  private listenersMap = {
    sessao_conectada: new Set<(payload: SessaoConectadaPayload) => void>(),
    dispositivo_conectado: new Set<(payload: DispositivoConectadoPayload) => void>(),
    dispositivo_desconectado: new Set<(payload: DispositivoDesconectadoPayload) => void>(),
    dispositivo_reconectado: new Set<(payload: DispositivoReconectadoPayload) => void>(),
    alerta_conexao: new Set<(payload: AlertaConexaoPayload) => void>(),
    sessao_interrompida: new Set<(payload: SessaoInterrompidaPayload) => void>(),
    sessao_finalizada: new Set<(payload: SessaoFinalizadaPayload) => void>(),
    erro_sessao: new Set<(payload: ErroSessaoPayload) => void>(),
    erro_comando: new Set<(payload: RespostaComandoAck) => void>(),
    telemetria: new Set<(payload: EventoTelemetriaPayload) => void>(),
    pong_presenca: new Set<(payload: PongPresencaResposta) => void>(),
    notificacao: new Set<(payload: NotificacaoPayload) => void>(),
  };

  private constructor() {}

  /**
   * Retrieves the singleton instance of the SessionSocketManager.
   */
  public static getInstance(): SessionSocketManager {
    if (!SessionSocketManager.instance) {
      SessionSocketManager.instance = new SessionSocketManager();
    }
    return SessionSocketManager.instance;
  }

  /**
   * Subscription callback compatible with React 19 `useSyncExternalStore`.
   */
  public subscribe = (listener: () => void): () => void => {
    this.storeListeners.add(listener);
    return () => {
      this.storeListeners.delete(listener);
    };
  };

  /**
   * Notifies all registered external listeners to trigger reactive React UI re-renders.
   */
  private notifyStore(): void {
    this.storeListeners.forEach((listener) => {
      try {
        listener();
      } catch {
        // Preserva a integridade do loop
      }
    });
  }

  /**
   * Updates the internal connection status and notifies registered listeners.
   */
  private updateStatus(newStatus: SessionConnectionStatus): void {
    if (this.status === newStatus) return;
    this.status = newStatus;
    this.notifyStore();
    this.statusListeners.forEach((listener) => {
      try {
        listener(newStatus);
      } catch {
        // Preserva a integridade do loop de notificação
      }
    });
  }

  /**
   * Initializes or reuses socket with dynamic JWT callback and exponential backoff reconnection.
   */
  public conectar(url?: string): TypedSocket {
    if (this.socket && this.socket.connected) {
      return this.socket;
    }

    this.erroAutenticacao = false;

    if (!this.socket) {
      const serverUrl = url || getSocketUrl();
      this.updateStatus("conectando");

      this.socket = io(serverUrl, {
        auth: (cb) => {
          const currentToken =
            tokenStorage.getAccessToken() ||
            useAuthStore.getState().tokens?.access_token;
          cb({ token: currentToken });
        },
        autoConnect: false,
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 10000,
        randomizationFactor: 0.5,
        timeout: 20000,
        transports: ["websocket", "polling"],
      }) as TypedSocket;

      this.configurarEventosInternos();
    }

    if (!this.socket.connected) {
      this.socket.connect();
    }

    return this.socket;
  }

  private emitirErroSessaoInterno(payload: ErroSessaoPayload): void {
    this.ultimoErro = payload;
    this.updateStatus("erro");
    this.notifyStore();
    this.listenersMap.erro_sessao.forEach((cb) => {
      try {
        cb(payload);
      } catch {
        // Protege o loop de notificação
      }
    });
  }

  /**
   * Registers internal Socket.IO event listeners for connection lifecycle, device pairing, telemetry, and session state updates.
   */
  private configurarEventosInternos(): void {
    if (!this.socket) return;

    this.socket.on("connect", () => {
      this.erroAutenticacao = false;
      this.ultimoErro = null;
      this.updateStatus(this.currentSessionToken ? "aguardando_dispositivo" : "conectado");
      if (this.currentSessionToken) {
        this.socket?.emit("entrar_sala", { sessionToken: this.currentSessionToken });
      }
    });

    this.socket.on("disconnect", (motivo) => {
      this.dispositivo = null;
      this.role = null;
      if (this.ignorarProximoDisconnect) {
        this.ignorarProximoDisconnect = false;
        this.notifyStore();
        return;
      }
      this.updateStatus(motivo === "io client disconnect" ? "desconectado" : "reconectando");
    });

    this.socket.on("connect_error", (err?: Error) => {
      if (err?.message === "NAO_AUTORIZADO") {
        this.erroAutenticacao = true;
        const payloadErro: ErroSessaoPayload = {
          codigo: "NAO_AUTORIZADO",
          error: err.message,
        };
        this.emitirErroSessaoInterno(payloadErro);
        if (this.socket) {
          this.ignorarProximoDisconnect = true;
          this.socket.disconnect();
        }
        return;
      }
      this.updateStatus("erro");
    });

    this.socket.on("sessao_conectada", (payload: SessaoConectadaPayload) => {
      if (payload && typeof payload.role === "string") {
        this.role = payload.role;
      }
      this.ultimoErro = null;
      this.erroAutenticacao = false;
      this.notifyStore();
      this.listenersMap.sessao_conectada.forEach((cb) => {
        try {
          cb(payload);
        } catch {
          // Protege o loop de notificação
        }
      });
    });

    this.socket.on("dispositivo_conectado", (rawPayload: unknown) => {
      let payload: DispositivoConectadoPayload;
      const raw = rawPayload as Record<string, unknown> | null;
      if (raw && typeof raw.deviceId === "string" && typeof raw.conectadoEm === "string") {
        payload = {
          deviceId: raw.deviceId,
          tipoDispositivo:
            typeof raw.tipoDispositivo === "string" ? raw.tipoDispositivo : undefined,
          modelo: typeof raw.modelo === "string" ? raw.modelo : undefined,
          bateria: typeof raw.bateria === "number" ? raw.bateria : undefined,
          latenciaMs: typeof raw.latenciaMs === "number" ? raw.latenciaMs : undefined,
          qualidadeSinal:
            typeof raw.qualidadeSinal === "string" ? raw.qualidadeSinal : undefined,
          conectadoEm: raw.conectadoEm,
          ip: typeof raw.ip === "string" ? raw.ip : undefined,
        };
      } else if (raw) {
        const info = (raw.dispositivo_info || {}) as Record<string, unknown>;
        payload = normalizarDispositivoInfo(
          info,
          typeof raw.conectado_em === "string" ? raw.conectado_em : new Date().toISOString(),
          typeof raw.session_token === "string" ? raw.session_token : undefined
        );
      } else {
        payload = {
          deviceId: "desconhecido",
          conectadoEm: new Date().toISOString(),
        };
      }

      this.dispositivo = payload;
      this.updateStatus("dispositivo_conectado");
      this.notifyStore();
      this.listenersMap.dispositivo_conectado.forEach((cb) => {
        try {
          cb(payload);
        } catch {
          // Protege o loop de notificação
        }
      });
    });

    this.socket.on("dispositivo_desconectado", (rawPayload: unknown) => {
      const raw = (rawPayload || {}) as Record<string, unknown>;
      const payload: DispositivoDesconectadoPayload = {
        session_token: typeof raw.session_token === "string" ? raw.session_token : undefined,
        deviceId: typeof raw.deviceId === "string" ? raw.deviceId : undefined,
        motivo: typeof raw.motivo === "string" ? raw.motivo : "queda_rede",
        timestamp:
          typeof raw.timestamp === "string"
            ? raw.timestamp
            : typeof raw.desconectadoEm === "string"
              ? raw.desconectadoEm
              : new Date().toISOString(),
        ultimo_heartbeat:
          typeof raw.ultimo_heartbeat === "number" ? raw.ultimo_heartbeat : undefined,
      };

      this.dispositivo = null;
      this.updateStatus(this.currentSessionToken ? "aguardando_dispositivo" : "conectado");
      this.notifyStore();
      this.listenersMap.dispositivo_desconectado.forEach((cb) => {
        try {
          cb(payload);
        } catch {
          // Protege o loop de notificação
        }
      });
    });

    this.socket.on("dispositivo_reconectado", (payload: DispositivoReconectadoPayload) => {
      const info = (payload?.dispositivo_info || null) as Record<string, unknown> | null;
      this.dispositivo = normalizarDispositivoInfo(
        info,
        payload?.reconectado_em || new Date().toISOString(),
        payload?.session_token
      );
      this.updateStatus("dispositivo_conectado");
      this.notifyStore();
      this.listenersMap.dispositivo_reconectado.forEach((cb) => {
        try {
          cb(payload);
        } catch {
          // Protege o loop de notificação
        }
      });
    });

    this.socket.on("sessao:alerta_conexao", (payload: AlertaConexaoPayload) => {
      this.listenersMap.alerta_conexao.forEach((cb) => {
        try {
          cb(payload);
        } catch {
          // Protege o loop de notificação
        }
      });
    });

    const notificarSessaoInterrompida = (payload: SessaoInterrompidaPayload) => {
      const assinatura = `${payload?.session_token ?? ""}|${payload?.interrompida_em ?? ""}`;
      if (assinatura !== "|" && assinatura === this.ultimaAssinaturaInterrupcao) {
        return;
      }
      this.ultimaAssinaturaInterrupcao = assinatura;
      this.dispositivo = null;
      this.notifyStore();
      this.listenersMap.sessao_interrompida.forEach((cb) => {
        try {
          cb(payload);
        } catch {
          // Protege o loop de notificação
        }
      });
    };

    this.socket.on("sessao_interrompida", notificarSessaoInterrompida);
    this.socket.on("sessao:interrompida", notificarSessaoInterrompida);

    this.socket.on("sessao_finalizada", (payload: SessaoFinalizadaPayload) => {
      this.dispositivo = null;
      this.notifyStore();
      this.listenersMap.sessao_finalizada.forEach((cb) => {
        try {
          cb(payload);
        } catch {
          // Protege o loop de notificação
        }
      });
    });

    this.socket.on("erro_sessao", (rawPayload: unknown) => {
      const raw = (rawPayload || {}) as Record<string, unknown>;
      const payload: ErroSessaoPayload = {
        codigo: typeof raw.codigo === "string" ? raw.codigo : "ERRO_INTERNO",
        error: typeof raw.error === "string" ? raw.error : "Erro de sessão",
        detalhes: raw.detalhes,
      };
      this.emitirErroSessaoInterno(payload);
    });

    this.socket.on("erro_comando", (payload: RespostaComandoAck) => {
      this.listenersMap.erro_comando.forEach((cb) => {
        try {
          cb(payload);
        } catch {
          // Protege o loop de notificação
        }
      });
    });

    const MAX_IDS_TELEMETRIA_VISTOS = 2000;

    const notificarTelemetria = (
      nomeEvento: string,
      payload: EventoTelemetriaPayload
    ) => {
      const idEvento =
        typeof payload?.id_evento === "string" ? payload.id_evento.trim() : "";

      if (idEvento.length > 0) {
        if (this.idsEventosTelemetriaVistos.has(idEvento)) {
          return;
        }
        this.idsEventosTelemetriaVistos.add(idEvento);
        if (this.idsEventosTelemetriaVistos.size > MAX_IDS_TELEMETRIA_VISTOS) {
          const maisAntigo = this.idsEventosTelemetriaVistos.values().next().value;
          if (maisAntigo !== undefined) {
            this.idsEventosTelemetriaVistos.delete(maisAntigo);
          }
        }
      } else {
        // Sem id_evento, nunca deduplica por valor: evita apenas a duplicata
        // do mesmo evento chegando simultaneamente por nomes de canal distintos.
        const chaveEmissao =
          payload?.recebido_em && payload?.origem_socket_id
            ? `${payload.session_token ?? payload.token_sessao ?? ""}|${payload.origem_socket_id}|${payload.recebido_em}|${payload.data_hora ?? ""}|${payload.dados?.id_metrica ?? ""}`
            : null;

        const anterior = this.ultimoEspelhoTelemetria;
        const mesmoEventoEmCanalDiferente =
          anterior !== null &&
          anterior.nomeEvento !== nomeEvento &&
          (anterior.payload === payload ||
            (chaveEmissao !== null && anterior.chaveEmissao === chaveEmissao));

        if (mesmoEventoEmCanalDiferente) {
          this.ultimoEspelhoTelemetria = null;
          return;
        }

        this.ultimoEspelhoTelemetria = {
          nomeEvento,
          payload,
          chaveEmissao,
        };
      }

      this.listenersMap.telemetria.forEach((cb) => {
        try {
          cb(payload);
        } catch {
          // Protege o loop
        }
      });
    };

    this.socket.on("telemetria", (payload) =>
      notificarTelemetria("telemetria", payload)
    );
    this.socket.on("sessao:telemetria", (payload) =>
      notificarTelemetria("sessao:telemetria", payload)
    );
    this.socket.on("telemetria_recebida", (payload) =>
      notificarTelemetria("telemetria_recebida", payload)
    );

    this.socket.on("notificacao:nova", (payload: NotificacaoPayload) => {
      this.listenersMap.notificacao.forEach((cb) => {
        try {
          cb(payload);
        } catch {
          // Protege o loop
        }
      });
    });

    this.socket.on("pong_presenca", (payload: PongPresencaResposta) => {
      if (
        this.dispositivo &&
        typeof payload?.latencia_estimada_ms === "number"
      ) {
        this.dispositivo = {
          ...this.dispositivo,
          latenciaMs: payload.latencia_estimada_ms,
        };
        this.notifyStore();
      }
      this.listenersMap.pong_presenca.forEach((cb) => {
        try {
          cb(payload);
        } catch {
          // Protege o loop
        }
      });
    });
  }

  /**
   * Retrieves the current connection status, taking remote device pairing state into account.
   */
  public getStatus(): SessionConnectionStatus {
    if (this.status === "conectado" && this.currentSessionToken) {
      return "aguardando_dispositivo";
    }
    return this.status;
  }

  /**
   * Retrieves the server-assigned role for the current session room.
   */
  public getRole(): RoleSessaoSocket | null {
    return this.role;
  }

  /**
   * Indicates whether the socket failed authentication (NAO_AUTORIZADO) and halted retries.
   */
  public hasAuthError(): boolean {
    return this.erroAutenticacao;
  }

  /**
   * Retrieves metadata of the remote paired device for the active session.
   */
  public getDispositivo(): DispositivoConectadoPayload | null {
    return this.dispositivo;
  }

  /**
   * Retrieves the last error payload received from the WebSocket gateway.
   */
  public getUltimoErro(): ErroSessaoPayload | null {
    return this.ultimoErro;
  }

  /**
   * Retrieves the underlying typed Socket.io client instance.
   */
  public getSocket(): TypedSocket | null {
    return this.socket;
  }

  /**
   * Retrieves the session token currently bound to this socket connection.
   */
  public getCurrentSessionToken(): string | null {
    return this.currentSessionToken;
  }

  /**
   * Associates socket with a specific session room via session_token (PIN).
   */
  public entrarSala(sessionToken: string): void {
    const mudouSala = this.currentSessionToken !== sessionToken;
    if (mudouSala) {
      this.role = null;
      this.ultimaAssinaturaInterrupcao = null;
      this.idsEventosTelemetriaVistos.clear();
      this.ultimoEspelhoTelemetria = null;
    }
    this.currentSessionToken = sessionToken;
    this.conectar();

    if (this.socket && this.socket.connected) {
      this.socket.emit("entrar_sala", { sessionToken });
      if (this.status !== "dispositivo_conectado" || mudouSala) {
        this.updateStatus("aguardando_dispositivo");
      }
      this.notifyStore();
    }
  }

  /**
   * Leaves current session room.
   */
  public sairSala(sessionToken?: string): void {
    const token = sessionToken || this.currentSessionToken;
    if (token && this.socket && this.socket.connected) {
      this.socket.emit("sair_sala", { sessionToken: token });
    }
    if (token === this.currentSessionToken) {
      this.currentSessionToken = null;
      this.dispositivo = null;
      this.role = null;
      this.ultimaAssinaturaInterrupcao = null;
      this.idsEventosTelemetriaVistos.clear();
      this.ultimoEspelhoTelemetria = null;
      if (this.socket?.connected) {
        this.updateStatus("conectado");
      } else {
        this.notifyStore();
      }
    }
  }

  /**
   * Completely disconnects socket and clears room, device, role, and error state.
   */
  public desconectar(): void {
    if (this.currentSessionToken) {
      this.sairSala(this.currentSessionToken);
    }
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.currentSessionToken = null;
    this.dispositivo = null;
    this.role = null;
    this.ultimoErro = null;
    this.erroAutenticacao = false;
    this.ignorarProximoDisconnect = false;
    this.idsEventosTelemetriaVistos.clear();
    this.ultimoEspelhoTelemetria = null;
    this.ultimaAssinaturaInterrupcao = null;
    this.updateStatus("desconectado");
    this.notifyStore();
  }

  public onSessaoConectada(
    handler: (payload: SessaoConectadaPayload) => void
  ): () => void {
    this.listenersMap.sessao_conectada.add(handler);
    return () => {
      this.listenersMap.sessao_conectada.delete(handler);
    };
  }

  public onDispositivoConectado(
    handler: (payload: DispositivoConectadoPayload) => void
  ): () => void {
    this.listenersMap.dispositivo_conectado.add(handler);
    return () => {
      this.listenersMap.dispositivo_conectado.delete(handler);
    };
  }

  public onDispositivoDesconectado(
    handler: (payload: DispositivoDesconectadoPayload) => void
  ): () => void {
    this.listenersMap.dispositivo_desconectado.add(handler);
    return () => {
      this.listenersMap.dispositivo_desconectado.delete(handler);
    };
  }

  public onDispositivoReconectado(
    handler: (payload: DispositivoReconectadoPayload) => void
  ): () => void {
    this.listenersMap.dispositivo_reconectado.add(handler);
    return () => {
      this.listenersMap.dispositivo_reconectado.delete(handler);
    };
  }

  public onAlertaConexao(
    handler: (payload: AlertaConexaoPayload) => void
  ): () => void {
    this.listenersMap.alerta_conexao.add(handler);
    return () => {
      this.listenersMap.alerta_conexao.delete(handler);
    };
  }

  public onSessaoInterrompida(
    handler: (payload: SessaoInterrompidaPayload) => void
  ): () => void {
    this.listenersMap.sessao_interrompida.add(handler);
    return () => {
      this.listenersMap.sessao_interrompida.delete(handler);
    };
  }

  public onSessaoFinalizada(
    handler: (payload: SessaoFinalizadaPayload) => void
  ): () => void {
    this.listenersMap.sessao_finalizada.add(handler);
    return () => {
      this.listenersMap.sessao_finalizada.delete(handler);
    };
  }

  public onErroSessao(handler: (payload: ErroSessaoPayload) => void): () => void {
    this.listenersMap.erro_sessao.add(handler);
    return () => {
      this.listenersMap.erro_sessao.delete(handler);
    };
  }

  public onErroComando(handler: (payload: RespostaComandoAck) => void): () => void {
    this.listenersMap.erro_comando.add(handler);
    return () => {
      this.listenersMap.erro_comando.delete(handler);
    };
  }

  public onTelemetria(handler: (payload: EventoTelemetriaPayload) => void): () => void {
    this.listenersMap.telemetria.add(handler);
    return () => {
      this.listenersMap.telemetria.delete(handler);
    };
  }

  public onNotificacao(handler: (payload: NotificacaoPayload) => void): () => void {
    this.listenersMap.notificacao.add(handler);
    return () => {
      this.listenersMap.notificacao.delete(handler);
    };
  }

  public onPongPresenca(handler: (payload: PongPresencaResposta) => void): () => void {
    this.listenersMap.pong_presenca.add(handler);
    return () => {
      this.listenersMap.pong_presenca.delete(handler);
    };
  }

  /**
   * Sends a clinical intervention command to the remote game via WebSocket and resolves with server ack.
   */
  public enviarComando(
    comando: ComandoClinicoPayload,
    timeoutMs = 5000
  ): Promise<RespostaComandoAck> {
    if (!this.socket || !this.socket.connected) {
      return Promise.resolve({
        sucesso: false,
        codigo: "SOCKET_DESCONECTADO",
        erro: "Sem conexão ativa com o servidor.",
      });
    }

    return new Promise<RespostaComandoAck>((resolve) => {
      let resolvido = false;
      const timer = setTimeout(() => {
        if (resolvido) return;
        resolvido = true;
        resolve({
          sucesso: false,
          codigo: "TIMEOUT_COMANDO",
          erro: "Tempo esgotado aguardando confirmação do comando.",
        });
      }, timeoutMs);

      this.socket?.emit("sessao:comando", comando, (ack?: RespostaComandoAck) => {
        if (resolvido) return;
        resolvido = true;
        clearTimeout(timer);
        if (ack && typeof ack === "object") {
          resolve(ack);
        } else {
          resolve({ sucesso: true });
        }
      });
    });
  }

  /**
   * Dispatches presence ping with local timestamp for RTT latency measurement.
   */
  public enviarPingPresenca(payload?: PingPresencaPayload): void {
    if (this.socket && this.socket.connected) {
      this.socket.emit("ping_presenca", payload);
    }
  }

  /**
   * Emits session finalization notice to room.
   */
  public finalizarSessaoRemota(token?: string): void {
    const tokenAlvo = token || this.currentSessionToken;
    if (tokenAlvo && this.socket && this.socket.connected) {
      this.socket.emit("finalizar_sessao", { session_token: tokenAlvo });
    }
  }

  /**
   * Notifies connection status changes.
   */
  public onStatusChange(listener: (status: SessionConnectionStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  /**
   * Exclusive method for resetting state in unit tests.
   */
  public static _resetInstanceForTesting(): void {
    if (SessionSocketManager.instance) {
      SessionSocketManager.instance.desconectar();
      SessionSocketManager.instance = null;
    }
  }
}

/**
 * ============================================================================
 * REACTIVE HOOK: useSessionSocket
 * Uses React 19 useSyncExternalStore for tear-free synchronization.
 * ============================================================================
 */
export interface UseSessionSocketOptions {
  sessionToken?: string | null;
  autoConnect?: boolean;
  leaveOnUnmount?: boolean;
  onSessaoConectada?: (payload: SessaoConectadaPayload) => void;
  onDispositivoConectado?: (payload: DispositivoConectadoPayload) => void;
  onDispositivoDesconectado?: (payload: DispositivoDesconectadoPayload) => void;
  onDispositivoReconectado?: (payload: DispositivoReconectadoPayload) => void;
  onAlertaConexao?: (payload: AlertaConexaoPayload) => void;
  onSessaoInterrompida?: (payload: SessaoInterrompidaPayload) => void;
  onSessaoFinalizada?: (payload: SessaoFinalizadaPayload) => void;
  onErroSessao?: (payload: ErroSessaoPayload) => void;
  onErroComando?: (payload: RespostaComandoAck) => void;
}

export interface UseSessionSocketReturn {
  status: SessionConnectionStatus;
  role: RoleSessaoSocket | null;
  dispositivo: DispositivoConectadoPayload | null;
  ultimoErro: ErroSessaoPayload | null;
  erroAutenticacao: boolean;
  isConnected: boolean;
  isDeviceConnected: boolean;
  conectar: (token?: string) => void;
  desconectar: () => void;
  entrarSala: (token: string) => void;
  sairSala: (token?: string) => void;
}

/**
 * Reactive React hook for seamless integration with active WebSocket session.
 * Uses React 19 useSyncExternalStore for tearing-free state synchronization.
 */
export function useSessionSocket(options: UseSessionSocketOptions = {}): UseSessionSocketReturn {
  const {
    sessionToken,
    autoConnect = true,
    leaveOnUnmount = true,
    onSessaoConectada,
    onDispositivoConectado,
    onDispositivoDesconectado,
    onDispositivoReconectado,
    onAlertaConexao,
    onSessaoInterrompida,
    onSessaoFinalizada,
    onErroSessao,
    onErroComando,
  } = options;

  const manager = SessionSocketManager.getInstance();

  const status = useSyncExternalStore(
    manager.subscribe,
    () => manager.getStatus(),
    () => "desconectado" as SessionConnectionStatus
  );

  const role = useSyncExternalStore(
    manager.subscribe,
    () => manager.getRole(),
    () => null
  );

  const dispositivo = useSyncExternalStore(
    manager.subscribe,
    () => manager.getDispositivo(),
    () => null
  );

  const ultimoErro = useSyncExternalStore(
    manager.subscribe,
    () => manager.getUltimoErro(),
    () => null
  );

  const erroAutenticacao = useSyncExternalStore(
    manager.subscribe,
    () => manager.hasAuthError(),
    () => false
  );

  useEffect(() => {
    if (!onSessaoConectada) return;
    return manager.onSessaoConectada(onSessaoConectada);
  }, [manager, onSessaoConectada]);

  useEffect(() => {
    if (!onDispositivoConectado) return;
    return manager.onDispositivoConectado(onDispositivoConectado);
  }, [manager, onDispositivoConectado]);

  useEffect(() => {
    if (!onDispositivoDesconectado) return;
    return manager.onDispositivoDesconectado(onDispositivoDesconectado);
  }, [manager, onDispositivoDesconectado]);

  useEffect(() => {
    if (!onDispositivoReconectado) return;
    return manager.onDispositivoReconectado(onDispositivoReconectado);
  }, [manager, onDispositivoReconectado]);

  useEffect(() => {
    if (!onAlertaConexao) return;
    return manager.onAlertaConexao(onAlertaConexao);
  }, [manager, onAlertaConexao]);

  useEffect(() => {
    if (!onSessaoInterrompida) return;
    return manager.onSessaoInterrompida(onSessaoInterrompida);
  }, [manager, onSessaoInterrompida]);

  useEffect(() => {
    if (!onSessaoFinalizada) return;
    return manager.onSessaoFinalizada(onSessaoFinalizada);
  }, [manager, onSessaoFinalizada]);

  useEffect(() => {
    if (!onErroSessao) return;
    return manager.onErroSessao(onErroSessao);
  }, [manager, onErroSessao]);

  useEffect(() => {
    if (!onErroComando) return;
    return manager.onErroComando(onErroComando);
  }, [manager, onErroComando]);

  // Gestão de entrada e saída na sala da sessão
  useEffect(() => {
    if (sessionToken && autoConnect) {
      manager.entrarSala(sessionToken);

      return () => {
        if (leaveOnUnmount) {
          manager.sairSala(sessionToken);
        }
      };
    }
  }, [sessionToken, autoConnect, leaveOnUnmount, manager]);

  const conectar = useCallback(
    (token?: string) => {
      if (token) {
        manager.entrarSala(token);
      } else {
        manager.conectar();
      }
    },
    [manager]
  );

  const desconectar = useCallback(() => {
    manager.desconectar();
  }, [manager]);

  const entrarSala = useCallback(
    (token: string) => {
      manager.entrarSala(token);
    },
    [manager]
  );

  const sairSala = useCallback(
    (token?: string) => {
      manager.sairSala(token);
    },
    [manager]
  );

  return {
    status,
    role,
    dispositivo,
    ultimoErro,
    erroAutenticacao,
    isConnected: status !== "desconectado" && status !== "conectando" && status !== "erro",
    isDeviceConnected: status === "dispositivo_conectado",
    conectar,
    desconectar,
    entrarSala,
    sairSala,
  };
}
