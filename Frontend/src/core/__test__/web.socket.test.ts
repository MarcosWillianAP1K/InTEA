import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { act } from "react";
import {
  SessionSocketManager,
  getSocketUrl,
  useSessionSocket,
  traduzirErroSessao,
  traduzirErroComando,
  type DispositivoConectadoPayload,
  type DispositivoDesconectadoPayload,
  type DispositivoReconectadoPayload,
  type ErroSessaoPayload,
  type RespostaComandoAck,
} from "../web.socket";
import { io } from "socket.io-client";
import { useAuthStore } from "@/features/autenticacao/store/authStore";
import { useSessionSync } from "@/features/sessao/hooks/useSessionSync";
import { useSessionStore } from "@/features/sessao/store/sessionStore";

vi.mock("socket.io-client", () => {
  return {
    io: vi.fn(),
  };
});

describe("Integração do Cliente WebSocket / Socket.IO (core/web.socket.ts)", () => {
  let mockSocket: {
    connected: boolean;
    connect: ReturnType<typeof vi.fn>;
    disconnect: ReturnType<typeof vi.fn>;
    on: ReturnType<typeof vi.fn>;
    off: ReturnType<typeof vi.fn>;
    emit: ReturnType<typeof vi.fn>;
    listeners: Record<string, ((...args: unknown[]) => void)[]>;
    triggerEvent: (event: string, ...args: unknown[]) => void;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    SessionSocketManager._resetInstanceForTesting();
    useSessionStore.getState().reset();

    const listeners: Record<string, ((...args: unknown[]) => void)[]> = {};

    mockSocket = {
      connected: false,
      listeners,
      connect: vi.fn().mockImplementation(() => {
        mockSocket.connected = true;
        mockSocket.triggerEvent("connect");
      }),
      disconnect: vi.fn().mockImplementation(() => {
        mockSocket.connected = false;
        mockSocket.triggerEvent("disconnect", "io client disconnect");
      }),
      on: vi.fn().mockImplementation((event: string, callback: (...args: unknown[]) => void) => {
        if (!listeners[event]) listeners[event] = [];
        listeners[event].push(callback);
        return mockSocket;
      }),
      off: vi.fn().mockImplementation((event: string, callback: (...args: unknown[]) => void) => {
        if (listeners[event]) {
          listeners[event] = listeners[event].filter((cb) => cb !== callback);
        }
        return mockSocket;
      }),
      emit: vi.fn(),
      triggerEvent: (event: string, ...args: unknown[]) => {
        listeners[event]?.forEach((cb) => cb(...args));
      },
    };

    vi.mocked(io).mockReturnValue(mockSocket as unknown as ReturnType<typeof io>);
  });

  afterEach(() => {
    SessionSocketManager._resetInstanceForTesting();
  });

  describe("Configuração, JWT Dinâmico e Resiliência da Conexão", () => {
    it("deve ser uma instância Singleton reutilizável em toda a aplicação", () => {
      const instance1 = SessionSocketManager.getInstance();
      const instance2 = SessionSocketManager.getInstance();
      expect(instance1).toBe(instance2);
    });

    it("deve inicializar o Socket.IO com callback dinâmico de auth lendo o token renovado da authStore", () => {
      useAuthStore.setState({
        tokens: {
          access_token: "jwt-terapeuta-inicial",
          refresh_token: "refresh-1",
          expires_in: 3600,
          token_type: "Bearer",
        },
      });

      const manager = SessionSocketManager.getInstance();
      manager.conectar("http://localhost:3000");

      expect(io).toHaveBeenCalledTimes(1);
      const [, options] = vi.mocked(io).mock.calls[0];
      expect(options).toEqual(
        expect.objectContaining({
          autoConnect: false,
          reconnection: true,
          reconnectionAttempts: 10,
          reconnectionDelay: 1000,
          reconnectionDelayMax: 10000,
          randomizationFactor: 0.5,
          timeout: 20000,
          transports: ["websocket", "polling"],
        })
      );
      expect(typeof options?.auth).toBe("function");

      const authFn = options?.auth as (cb: (data: { token?: string }) => void) => void;
      const cb1 = vi.fn();
      authFn(cb1);
      expect(cb1).toHaveBeenCalledWith({ token: "jwt-terapeuta-inicial" });

      // Simula renovação do JWT na authStore
      useAuthStore.setState({
        tokens: {
          access_token: "jwt-terapeuta-renovado",
          refresh_token: "refresh-2",
          expires_in: 3600,
          token_type: "Bearer",
        },
      });

      const cb2 = vi.fn();
      authFn(cb2);
      expect(cb2).toHaveBeenCalledWith({ token: "jwt-terapeuta-renovado" });
      expect(mockSocket.connect).toHaveBeenCalled();
    });

    it("deve interromper reconexão e sinalizar erro de autenticação quando connect_error retornar NAO_AUTORIZADO", () => {
      const manager = SessionSocketManager.getInstance();
      manager.conectar("http://localhost:3000");
      const erroHandler = vi.fn();
      manager.onErroSessao(erroHandler);

      mockSocket.triggerEvent("connect_error", new Error("NAO_AUTORIZADO"));

      expect(manager.hasAuthError()).toBe(true);
      expect(manager.getStatus()).toBe("erro");
      expect(manager.getUltimoErro()?.codigo).toBe("NAO_AUTORIZADO");
      expect(erroHandler).toHaveBeenCalledWith(
        expect.objectContaining({ codigo: "NAO_AUTORIZADO" })
      );
      expect(mockSocket.disconnect).toHaveBeenCalledTimes(1);
    });

    it("deve reaproveitar a conexão existente sem recriar sockets se já estiver conectado", () => {
      const manager = SessionSocketManager.getInstance();
      manager.conectar();
      mockSocket.connected = true;

      manager.conectar();
      expect(io).toHaveBeenCalledTimes(1);
    });

    it("deve resolver a URL de WebSocket padrão de forma resiliente", () => {
      const url = getSocketUrl();
      expect(url).toBeDefined();
      expect(typeof url).toBe("string");
    });
  });

  describe("Gerenciamento de Canais, Salas e Papel do Servidor", () => {
    it("deve emitir 'entrar_sala' ao invocar entrarSala com sessionToken e armazenar role de sessao_conectada", () => {
      const manager = SessionSocketManager.getInstance();
      const token = "TEA-4092";

      mockSocket.connected = true;
      manager.entrarSala(token);

      expect(mockSocket.emit).toHaveBeenCalledWith("entrar_sala", {
        sessionToken: token,
      });
      expect(manager.getCurrentSessionToken()).toBe(token);
      expect(manager.getStatus()).toBe("aguardando_dispositivo");

      mockSocket.triggerEvent("sessao_conectada", {
        status: "ok",
        sala: `session_${token}`,
        session_token: token,
        role: "terapeuta",
      });

      expect(manager.getRole()).toBe("terapeuta");
    });

    it("deve emitir 'sair_sala' ao chamar sairSala e limpar sessionToken e role", () => {
      const manager = SessionSocketManager.getInstance();
      const token = "TEA-4092";

      mockSocket.connected = true;
      manager.entrarSala(token);
      mockSocket.triggerEvent("sessao_conectada", {
        status: "ok",
        sala: `session_${token}`,
        session_token: token,
        role: "observador_equipe",
      });
      expect(manager.getRole()).toBe("observador_equipe");

      manager.sairSala(token);

      expect(mockSocket.emit).toHaveBeenCalledWith("sair_sala", {
        sessionToken: token,
      });
      expect(manager.getCurrentSessionToken()).toBeNull();
      expect(manager.getRole()).toBeNull();
      expect(manager.getStatus()).toBe("conectado");
    });

    it("deve desconectar completamente e resetar o status para 'desconectado'", () => {
      const manager = SessionSocketManager.getInstance();
      manager.conectar();
      mockSocket.connected = true;

      manager.desconectar();

      expect(mockSocket.disconnect).toHaveBeenCalled();
      expect(manager.getStatus()).toBe("desconectado");
      expect(manager.getSocket()).toBeNull();
      expect(manager.getRole()).toBeNull();
    });
  });

  describe("Listeners e Handlers Tipados (erro_sessao, eventos de fim/queda e comandos com ack)", () => {
    it("deve registrar e disparar handler tipado para 'dispositivo_conectado'", () => {
      const manager = SessionSocketManager.getInstance();
      manager.conectar();
      const handlerMock = vi.fn();

      const unsubscribe = manager.onDispositivoConectado(handlerMock);

      const payload: DispositivoConectadoPayload = {
        deviceId: "tablet-samsung-taba8",
        tipoDispositivo: "tablet",
        modelo: "Galaxy Tab A8",
        bateria: 85,
        latenciaMs: 42,
        conectadoEm: "2026-09-30T17:30:00.000Z",
      };

      mockSocket.triggerEvent("dispositivo_conectado", payload);

      expect(handlerMock).toHaveBeenCalledTimes(1);
      expect(handlerMock).toHaveBeenCalledWith(payload);

      unsubscribe();
      handlerMock.mockClear();

      mockSocket.triggerEvent("dispositivo_conectado", payload);
      expect(handlerMock).not.toHaveBeenCalled();
    });

    it("deve tratar 'dispositivo_desconectado' usando o campo timestamp do servidor", () => {
      const manager = SessionSocketManager.getInstance();
      manager.conectar();
      const handlerMock = vi.fn();

      const unsubscribe = manager.onDispositivoDesconectado(handlerMock);

      const payload: DispositivoDesconectadoPayload = {
        session_token: "TEA-4092",
        deviceId: "tablet-samsung-taba8",
        motivo: "queda_rede",
        timestamp: "2026-09-30T17:35:00.000Z",
      };

      mockSocket.triggerEvent("dispositivo_desconectado", payload);

      expect(handlerMock).toHaveBeenCalledTimes(1);
      expect(handlerMock).toHaveBeenCalledWith(
        expect.objectContaining({
          motivo: "queda_rede",
          timestamp: "2026-09-30T17:35:00.000Z",
        })
      );

      unsubscribe();
      handlerMock.mockClear();

      mockSocket.triggerEvent("dispositivo_desconectado", payload);
      expect(handlerMock).not.toHaveBeenCalled();
    });

    it("deve ler erro_sessao com { error, codigo } e traduzir para mensagem amigável no useSessionSync", async () => {
      useSessionStore.getState().abrirModalPreSessao({ id: "j-1", titulo: "Jogo 1" });
      useSessionStore.getState().iniciarPareamento({ sessionToken: "TEA-5501" });

      const hook = renderHook(() => useSessionSync());

      await act(async () => {});

      const payload: ErroSessaoPayload = {
        codigo: "PERMISSAO_NEGADA",
        error: "Acesso negado: sem vínculo ativo com o paciente desta sessão.",
      };

      await act(async () => {
        mockSocket.triggerEvent("erro_sessao", payload);
      });

      expect(useSessionStore.getState().erro).toBe(
        "Você não tem permissão para acessar esta sessão."
      );
      expect(traduzirErroSessao({ codigo: "SESSAO_NAO_ENCONTRADA", error: "raw" })).toBe(
        "Sessão não encontrada. Verifique o código de pareamento."
      );
      expect(traduzirErroSessao({ codigo: "CODIGO_DESCONHECIDO", error: "SQL error xyz" })).toBe(
        "Não foi possível conectar à sessão. Tente novamente."
      );

      hook.unmount();
    });

    it("deve tratar dispositivo_reconectado, sessao_interrompida (com dedupe) e sessao_finalizada", () => {
      const manager = SessionSocketManager.getInstance();
      manager.conectar();

      const onReconectado = vi.fn();
      const onInterrompida = vi.fn();
      const onFinalizada = vi.fn();

      manager.onDispositivoReconectado(onReconectado);
      manager.onSessaoInterrompida(onInterrompida);
      manager.onSessaoFinalizada(onFinalizada);

      const reconectadoPayload: DispositivoReconectadoPayload = {
        session_token: "TEA-7788",
        tempo_offline_ms: 4200,
        reconectado_em: "2026-11-28T19:00:00.000Z",
        status_sessao: "em_andamento",
        dispositivo_info: { modelo: "Galaxy Tab S9" },
      };

      mockSocket.triggerEvent("dispositivo_reconectado", reconectadoPayload);
      expect(onReconectado).toHaveBeenCalledWith(reconectadoPayload);
      expect(manager.getStatus()).toBe("dispositivo_conectado");
      expect(manager.getDispositivo()?.modelo).toBe("Galaxy Tab S9");

      const interrompidaPayload = {
        session_token: "TEA-7788",
        motivo: "interrompida_por_queda",
        status_sessao: "interrompida_por_queda",
        tempo_offline_total_ms: 60000,
        interrompida_em: "2026-11-28T19:05:00.000Z",
      };

      mockSocket.triggerEvent("sessao_interrompida", interrompidaPayload);
      mockSocket.triggerEvent("sessao:interrompida", interrompidaPayload);
      expect(onInterrompida).toHaveBeenCalledTimes(1);

      const finalizadaPayload = {
        session_token: "TEA-7788",
        status_sessao: "finalizada",
        finalizado_em: "2026-11-28T19:10:00.000Z",
      };
      mockSocket.triggerEvent("sessao_finalizada", finalizadaPayload);
      expect(onFinalizada).toHaveBeenCalledWith(finalizadaPayload);
    });

    it("deve resolver enviarComando com ack do servidor (sucesso, DISPOSITIVO_OFFLINE e socket desconectado)", async () => {
      const manager = SessionSocketManager.getInstance();

      // Desconectado
      const ackOff = await manager.enviarComando({
        tipo: "pausar",
        sessionToken: "TEA-1111",
      });
      expect(ackOff.sucesso).toBe(false);
      expect(ackOff.codigo).toBe("SOCKET_DESCONECTADO");

      manager.conectar();
      mockSocket.connected = true;

      // Ack de erro DISPOSITIVO_OFFLINE
      mockSocket.emit.mockImplementationOnce(
        (_evento: string, _payload: unknown, ack?: (res: RespostaComandoAck) => void) => {
          ack?.({
            sucesso: false,
            codigo: "DISPOSITIVO_OFFLINE",
            erro: "Dispositivo remoto desconectado",
          });
        }
      );

      const ackErro = await manager.enviarComando({
        tipo: "pausar",
        sessionToken: "TEA-1111",
      });
      expect(ackErro.sucesso).toBe(false);
      expect(ackErro.codigo).toBe("DISPOSITIVO_OFFLINE");
      expect(traduzirErroComando(ackErro)).toContain("desconectado");

      // Ack de sucesso
      mockSocket.emit.mockImplementationOnce(
        (_evento: string, _payload: unknown, ack?: (res: RespostaComandoAck) => void) => {
          ack?.({ sucesso: true, comando: "pausar_jogo" });
        }
      );

      const ackOk = await manager.enviarComando({
        tipo: "pausar",
        sessionToken: "TEA-1111",
      });
      expect(ackOk.sucesso).toBe(true);

      // Comando finalizar aceito
      mockSocket.emit.mockImplementationOnce(
        (_evento: string, _payload: unknown, ack?: (res: RespostaComandoAck) => void) => {
          ack?.({ sucesso: true, comando: "solicitar_encerramento" });
        }
      );

      const ackFinalizar = await manager.enviarComando({
        tipo: "finalizar",
        sessionToken: "TEA-1111",
      });
      expect(ackFinalizar.sucesso).toBe(true);
    });

    it("deduplica telemetria por id_evento e sem id_evento não descarta eventos legítimos com mesmo valor", () => {
      const manager = SessionSocketManager.getInstance();
      manager.conectar();
      const handler = vi.fn();
      manager.onTelemetria(handler);

      // Com id_evento: descarta duplicata e aceita id_evento diferente com mesmo valor
      const evLote1 = {
        id_evento: "ev-1",
        data_hora: "2026-12-02T14:00:00.000Z",
        tipo_evento: "interacao",
        dados: { id_metrica: "acerto", valor: "sim" },
      };
      mockSocket.triggerEvent("sessao:telemetria", evLote1);
      mockSocket.triggerEvent("telemetria_recebida", evLote1);
      mockSocket.triggerEvent("sessao:telemetria", {
        ...evLote1,
        id_evento: "ev-2",
      });
      expect(handler).toHaveBeenCalledTimes(2);

      // Sem id_evento: dois eventos distintos com mesmo valor no mesmo canal passam
      const evSemIdA = {
        data_hora: "2026-12-02T14:00:05.000Z",
        tipo_evento: "interacao",
        dados: { id_metrica: "acerto", valor: "sim" },
      };
      const evSemIdB = {
        data_hora: "2026-12-02T14:00:05.000Z",
        tipo_evento: "interacao",
        dados: { id_metrica: "acerto", valor: "sim" },
      };
      mockSocket.triggerEvent("sessao:telemetria", evSemIdA);
      mockSocket.triggerEvent("sessao:telemetria", evSemIdB);
      expect(handler).toHaveBeenCalledTimes(4);

      // Sem id_evento: mesmo objeto chegando pelos dois nomes de evento é deduplicado
      const evEspelho = {
        data_hora: "2026-12-02T14:00:10.000Z",
        recebido_em: "2026-12-02T14:00:10.050Z",
        origem_socket_id: "sock-dev-1",
        tipo_evento: "interacao",
        dados: { id_metrica: "acerto", valor: "nao" },
      };
      mockSocket.triggerEvent("sessao:telemetria", evEspelho);
      mockSocket.triggerEvent("telemetria_recebida", { ...evEspelho });
      expect(handler).toHaveBeenCalledTimes(5);
    });
  });

  describe("Notificação Reativa de Mudanças de Status", () => {
    it("deve notificar listeners sobre transições de estado (connect, disconnect, erro)", () => {
      const manager = SessionSocketManager.getInstance();
      const statusHistory: string[] = [];

      manager.onStatusChange((status) => {
        statusHistory.push(status);
      });

      manager.conectar();

      const connectHandler = mockSocket.listeners["connect"]?.[0];
      connectHandler?.();

      const dispConectadoHandler = mockSocket.listeners["dispositivo_conectado"]?.[0];
      dispConectadoHandler?.();

      const errorHandler = mockSocket.listeners["connect_error"]?.[0];
      errorHandler?.();

      expect(statusHistory).toContain("conectando");
      expect(statusHistory).toContain("conectado");
      expect(statusHistory).toContain("dispositivo_conectado");
      expect(statusHistory).toContain("erro");
    });
  });

  describe("Hook Reativo useSessionSocket", () => {
    it("deve inicializar com status inicial correto e desconectado sem sessionToken", () => {
      const { result } = renderHook(() => useSessionSocket({ autoConnect: false }));

      expect(result.current.status).toBe("desconectado");
      expect(result.current.role).toBeNull();
      expect(result.current.dispositivo).toBeNull();
      expect(result.current.ultimoErro).toBeNull();
      expect(result.current.isConnected).toBe(false);
      expect(result.current.isDeviceConnected).toBe(false);
    });

    it("deve associar o sessionToken e entrar na sala automaticamente", async () => {
      mockSocket.connected = true;

      const hookResult = renderHook(() =>
        useSessionSocket({ sessionToken: "TEA-9988", autoConnect: true })
      );

      await act(async () => {});

      expect(mockSocket.emit).toHaveBeenCalledWith("entrar_sala", {
        sessionToken: "TEA-9988",
      });
      expect(hookResult.result.current.status).toBe("aguardando_dispositivo");
      hookResult.unmount();
    });

    it("deve atualizar estado e invocar callback ao conectar dispositivo", async () => {
      const onConectado = vi.fn();
      mockSocket.connected = true;

      const hookResult = renderHook(() =>
        useSessionSocket({
          sessionToken: "TEA-9988",
          onDispositivoConectado: onConectado,
        })
      );

      await act(async () => {});

      const payload: DispositivoConectadoPayload = {
        deviceId: "vr-oculus-quest2",
        tipoDispositivo: "vr",
        modelo: "Meta Quest 2",
        conectadoEm: "2026-09-30T17:40:00.000Z",
      };

      await act(async () => {
        mockSocket.triggerEvent("dispositivo_conectado", payload);
      });

      expect(onConectado).toHaveBeenCalledWith(payload);
      expect(hookResult.result.current.dispositivo).toEqual(payload);
      expect(hookResult.result.current.isDeviceConnected).toBe(true);
      hookResult.unmount();
    });

    it("deve resetar dispositivo e invocar callback ao desconectar dispositivo", async () => {
      const onDesconectado = vi.fn();
      mockSocket.connected = true;

      const hookResult = renderHook(() =>
        useSessionSocket({
          sessionToken: "TEA-9988",
          onDispositivoDesconectado: onDesconectado,
        })
      );

      await act(async () => {});

      const payloadConectado: DispositivoConectadoPayload = {
        deviceId: "vr-oculus-quest2",
        conectadoEm: "2026-09-30T17:40:00.000Z",
      };

      await act(async () => {
        mockSocket.triggerEvent("dispositivo_conectado", payloadConectado);
      });
      expect(hookResult.result.current.dispositivo).not.toBeNull();

      const payloadDesconectado: DispositivoDesconectadoPayload = {
        deviceId: "vr-oculus-quest2",
        motivo: "sessao_encerrada",
        timestamp: "2026-09-30T17:45:00.000Z",
      };

      await act(async () => {
        mockSocket.triggerEvent("dispositivo_desconectado", payloadDesconectado);
      });

      expect(onDesconectado).toHaveBeenCalledWith(
        expect.objectContaining({
          deviceId: "vr-oculus-quest2",
          motivo: "sessao_encerrada",
          timestamp: "2026-09-30T17:45:00.000Z",
        })
      );
      expect(hookResult.result.current.dispositivo).toBeNull();
      expect(hookResult.result.current.isDeviceConnected).toBe(false);
      hookResult.unmount();
    });

    it("deve sair da sala ao desmontar o hook quando leaveOnUnmount é true e preservar quando false", async () => {
      mockSocket.connected = true;

      const hookPreserve = renderHook(() =>
        useSessionSocket({
          sessionToken: "TEA-9988",
          autoConnect: true,
          leaveOnUnmount: false,
        })
      );
      await act(async () => {});
      await act(async () => {
        hookPreserve.unmount();
      });
      expect(mockSocket.emit).not.toHaveBeenCalledWith("sair_sala", expect.anything());

      const hookLeave = renderHook(() =>
        useSessionSocket({
          sessionToken: "TEA-9988",
          autoConnect: true,
          leaveOnUnmount: true,
        })
      );
      await act(async () => {});
      await act(async () => {
        hookLeave.unmount();
      });
      expect(mockSocket.emit).toHaveBeenCalledWith("sair_sala", {
        sessionToken: "TEA-9988",
      });
    });
  });
});
