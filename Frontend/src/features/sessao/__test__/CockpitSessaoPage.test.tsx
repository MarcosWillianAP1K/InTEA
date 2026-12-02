import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import { BrowserRouter } from "react-router-dom";
import { CockpitSessaoPage } from "../pages/CockpitSessaoPage";
import { useSessionStore } from "../store/sessionStore";
import { sessaoService } from "../services/sessao.service";
import { SessionSocketManager, type RespostaComandoAck } from "@/core/web.socket";
import { io } from "socket.io-client";
import { toast } from "sonner";

vi.mock("sonner", () => ({
  toast: {
    info: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}));

let currentMockSocket: Record<string, unknown>;
vi.mock("socket.io-client", () => ({
  io: vi.fn(() => currentMockSocket),
}));

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
    useParams: () => ({ id: "sessao-teste-123" }),
  };
});

describe("Testes do Cockpit de Monitoramento da Sessão", () => {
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
    window.sessionStorage.clear();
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
      emit: vi.fn().mockImplementation(
        (evento: string, _payload: unknown, ack?: (res: RespostaComandoAck) => void) => {
          if (evento === "sessao:comando" && typeof ack === "function") {
            ack({ sucesso: true });
          }
        }
      ),
      triggerEvent: (event: string, ...args: unknown[]) => {
        listeners[event]?.forEach((cb) => cb(...args));
      },
    };

    currentMockSocket = mockSocket;
    vi.mocked(io).mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    SessionSocketManager._resetInstanceForTesting();
    vi.restoreAllMocks();
  });

  const montarAmbienteSessaoAtiva = (opcoes?: { modoLivre?: boolean }) => {
    act(() => {
      useSessionStore.getState().abrirModalPreSessao({
        id: "jogo-aventura",
        titulo: "Aventura das Cores",
      });
      if (!opcoes?.modoLivre) {
        useSessionStore.getState().selecionarPaciente({
          id: "pac-hermeson",
          nome: "Hermeson Alves",
        });
      }
      useSessionStore.getState().setSessaoId("sessao-teste-123");
      useSessionStore.getState().iniciarPareamento({
        sessionToken: "849 - 291",
      });
      useSessionStore.getState().confirmarConexaoDispositivo({
        deviceId: "tab-clinico",
        modelo: "Galaxy Tab S9 FE+",
        bateria: 95,
        latenciaMs: 34,
        conectadoEm: new Date().toISOString(),
      });
      useSessionStore.getState().iniciarIntervencao();
    });
  };

  const emitirPapelServidor = (role: "terapeuta" | "observador_equipe") => {
    act(() => {
      mockSocket.triggerEvent("sessao_conectada", {
        status: "ok",
        sala: "session_849 - 291",
        session_token: "849 - 291",
        role,
      });
    });
  };

  it("deve renderizar o Cockpit com identificação do paciente, jogo e cronômetro ativo", () => {
    montarAmbienteSessaoAtiva();

    render(
      <BrowserRouter>
        <CockpitSessaoPage />
      </BrowserRouter>
    );

    expect(screen.getByTestId("cockpit-sessao-page")).toBeDefined();
    expect(screen.getByTestId("cockpit-paciente-nome").textContent).toBe("Hermeson Alves");
    expect(screen.getByTestId("cockpit-jogo-titulo").textContent).toBe("Aventura das Cores");
    expect(screen.getByTestId("cronometro-sessao")).toBeDefined();
    expect(screen.getByTestId("status-sessao-badge").textContent).toBe("Em Andamento");
  });

  it("deve manter controles desabilitados para observador_equipe e antes da confirmação do servidor, inclusive após F5", async () => {
    vi.spyOn(sessaoService, "buscarPorId").mockResolvedValue({
      id: "sessao-teste-123",
      terapeuta_id: "outro-terapeuta",
      paciente_id: "pac-hermeson",
      jogo_id: "jogo-aventura",
      session_token: "849 - 291",
      modo_sessao: "sessao_clinica",
      status_sessao: "em_andamento",
      paciente: { id: "pac-hermeson", nome: "Hermeson Alves" },
      jogo: { id: "jogo-aventura", nome: "Aventura das Cores" },
      terapeuta: { id: "outro-terapeuta", nome: "Dra. Condutora" },
    });

    render(
      <BrowserRouter>
        <CockpitSessaoPage />
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(mockSocket.emit).toHaveBeenCalledWith("entrar_sala", {
        sessionToken: "849 - 291",
      });
    });

    // Antes de sessao_conectada, controles permanecem desabilitados
    expect((screen.getByTestId("botao-pausar") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("botao-finalizar-sessao") as HTMLButtonElement).disabled).toBe(true);

    // Servidor confirma papel observador_equipe
    emitirPapelServidor("observador_equipe");

    expect(screen.getByTestId("banner-modo-observador")).toBeDefined();
    expect((screen.getByTestId("botao-pausar") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("botao-finalizar-sessao") as HTMLButtonElement).disabled).toBe(true);
  });

  it("deve alternar entre pausa e retomada quando servidor confirma role terapeuta e ack de sucesso", async () => {
    montarAmbienteSessaoAtiva();

    render(
      <BrowserRouter>
        <CockpitSessaoPage />
      </BrowserRouter>
    );

    emitirPapelServidor("terapeuta");

    const botaoPausar = screen.getByTestId("botao-pausar");
    await act(async () => {
      fireEvent.click(botaoPausar);
    });

    expect(useSessionStore.getState().isPausado).toBe(true);
    expect(toast.info).toHaveBeenCalledWith("Comando de pausa enviado ao jogo remoto.");

    const botaoRetomar = screen.getByTestId("botao-retomar");
    await act(async () => {
      fireEvent.click(botaoRetomar);
    });

    expect(useSessionStore.getState().isPausado).toBe(false);
    expect(toast.success).toHaveBeenCalledWith("Intervenção retomada no dispositivo.");
  });

  it("deve exibir erro amigável e não pausar quando o ack de comando retornar DISPOSITIVO_OFFLINE", async () => {
    montarAmbienteSessaoAtiva();

    mockSocket.emit.mockImplementation(
      (evento: string, _payload: unknown, ack?: (res: RespostaComandoAck) => void) => {
        if (evento === "sessao:comando" && typeof ack === "function") {
          ack({
            sucesso: false,
            codigo: "DISPOSITIVO_OFFLINE",
            erro: "Dispositivo remoto desconectado",
          });
        }
      }
    );

    render(
      <BrowserRouter>
        <CockpitSessaoPage />
      </BrowserRouter>
    );

    emitirPapelServidor("terapeuta");

    await act(async () => {
      fireEvent.click(screen.getByTestId("botao-pausar"));
    });

    expect(useSessionStore.getState().isPausado).toBe(false);
    expect(toast.error).toHaveBeenCalledWith(
      "O tablet do paciente está desconectado e não pôde receber o comando."
    );
  });

  it("deve enviar comando WS finalizar, aguardar 2s e finalizar via REST com UUID navegando para resultado", async () => {
    vi.useFakeTimers();
    montarAmbienteSessaoAtiva();

    render(
      <BrowserRouter>
        <CockpitSessaoPage />
      </BrowserRouter>
    );

    emitirPapelServidor("terapeuta");

    fireEvent.click(screen.getByTestId("botao-finalizar-sessao"));
    expect(screen.getByTestId("modal-finalizar-sessao")).toBeDefined();

    fireEvent.change(screen.getByTestId("textarea-anotacoes-clinicas"), {
      target: { value: "Excelente resposta ao reforço positivo." },
    });

    const spyFinalizarRest = vi.spyOn(sessaoService, "finalizar").mockResolvedValue({
      sucesso: true,
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId("botao-confirmar-finalizacao"));
    });

    // Envia finalizar via WS e aguarda 2s antes do REST
    expect(mockSocket.emit).toHaveBeenCalledWith(
      "sessao:comando",
      expect.objectContaining({ tipo: "finalizar", sessionToken: "849 - 291" }),
      expect.any(Function)
    );
    expect(spyFinalizarRest).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(spyFinalizarRest).toHaveBeenCalledWith(
      "sessao-teste-123",
      "Excelente resposta ao reforço positivo."
    );
    expect(useSessionStore.getState().status).toBe("finalizada");
    expect(toast.success).toHaveBeenCalledWith(
      "Sessão finalizada com sucesso! Prontuário atualizado."
    );
    expect(mockNavigate).toHaveBeenCalledWith("/sessao/sessao-teste-123/resultado");
  });

  it("deve ignorar falha do ack de finalizar, aguardar 2s e concluir encerramento REST", async () => {
    vi.useFakeTimers();
    montarAmbienteSessaoAtiva();

    mockSocket.emit.mockImplementation(
      (evento: string, _payload: unknown, ack?: (res: RespostaComandoAck) => void) => {
        if (evento === "sessao:comando" && typeof ack === "function") {
          ack({ sucesso: false, codigo: "DISPOSITIVO_OFFLINE", erro: "Offline" });
        }
      }
    );

    render(
      <BrowserRouter>
        <CockpitSessaoPage />
      </BrowserRouter>
    );

    emitirPapelServidor("terapeuta");
    fireEvent.click(screen.getByTestId("botao-finalizar-sessao"));

    const spyFinalizarRest = vi.spyOn(sessaoService, "finalizar").mockResolvedValue({
      sucesso: true,
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId("botao-confirmar-finalizacao"));
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(spyFinalizarRest).toHaveBeenCalledWith("sessao-teste-123", "");
    expect(mockNavigate).toHaveBeenCalledWith("/sessao/sessao-teste-123/resultado");
  });

  it("não deve navegar nem finalizar localmente quando PATCH /api/sessao/:uuid/finalizar falhar", async () => {
    vi.useFakeTimers();
    montarAmbienteSessaoAtiva();

    render(
      <BrowserRouter>
        <CockpitSessaoPage />
      </BrowserRouter>
    );

    emitirPapelServidor("terapeuta");
    fireEvent.click(screen.getByTestId("botao-finalizar-sessao"));

    vi.spyOn(sessaoService, "finalizar").mockResolvedValue({
      sucesso: false,
      error: "Erro interno ao persistir finalização.",
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId("botao-confirmar-finalizacao"));
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(toast.error).toHaveBeenCalledWith("Erro interno ao persistir finalização.");
    expect(useSessionStore.getState().status).toBe("em_andamento");
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("deve redirecionar sessão em Modo Livre para /jogos com toast informativo", async () => {
    vi.useFakeTimers();
    montarAmbienteSessaoAtiva({ modoLivre: true });

    render(
      <BrowserRouter>
        <CockpitSessaoPage />
      </BrowserRouter>
    );

    emitirPapelServidor("terapeuta");
    fireEvent.click(screen.getByTestId("botao-finalizar-sessao"));

    vi.spyOn(sessaoService, "finalizar").mockResolvedValue({
      sucesso: true,
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId("botao-confirmar-finalizacao"));
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(useSessionStore.getState().status).toBe("finalizada");
    expect(toast.info).toHaveBeenCalledWith(
      "Partida em Modo Livre concluída sem persistência em prontuário."
    );
    expect(mockNavigate).toHaveBeenCalledWith("/jogos");
  });

  it("oculta TelemetriaChart sem pontos de engajamento/atenção e exibe apenas quando houver dados", () => {
    montarAmbienteSessaoAtiva();

    render(
      <BrowserRouter>
        <CockpitSessaoPage />
      </BrowserRouter>
    );

    expect(screen.queryByTestId("telemetria-chart-empty")).toBeNull();
    expect(screen.queryByTestId("telemetria-chart-container")).toBeNull();
    expect(screen.getByTestId("graficos-sessao-empty")).toBeDefined();

    act(() => {
      mockSocket.triggerEvent("sessao:telemetria", {
        data_hora: new Date().toISOString(),
        tipo_evento: "metrica",
        dados: { id_metrica: "engajamento", valor: 82 },
      });
    });

    expect(screen.getByTestId("telemetria-chart-container")).toBeDefined();
  });

  it("pede confirmação ao sair do monitoramento com a sessão em andamento", () => {
    montarAmbienteSessaoAtiva();

    render(
      <BrowserRouter>
        <CockpitSessaoPage />
      </BrowserRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: "Sair do monitoramento" }));

    expect(screen.getByTestId("dialogo-sair-cockpit")).toBeDefined();
    expect(mockNavigate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Continuar monitorando" }));
    expect(mockNavigate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Sair do monitoramento" }));
    fireEvent.click(
      screen.getAllByRole("button", { name: "Sair do monitoramento" }).at(-1) as HTMLElement
    );
    expect(mockNavigate).toHaveBeenCalledWith("/painel");
  });

  it("não envia o segundo comando enquanto o primeiro ainda aguarda confirmação", async () => {
    montarAmbienteSessaoAtiva();
    const ackPendentes: Array<(res: RespostaComandoAck) => void> = [];
    mockSocket.emit.mockImplementation(
      (evento: string, _payload: unknown, ack?: (res: RespostaComandoAck) => void) => {
        if (evento === "sessao:comando" && typeof ack === "function") {
          ackPendentes.push(ack);
        }
      }
    );

    render(
      <BrowserRouter>
        <CockpitSessaoPage />
      </BrowserRouter>
    );
    emitirPapelServidor("terapeuta");

    const botaoPausar = screen.getByTestId("botao-pausar");
    fireEvent.click(botaoPausar);
    fireEvent.click(botaoPausar);
    fireEvent.click(botaoPausar);

    const comandos = mockSocket.emit.mock.calls.filter((c) => c[0] === "sessao:comando");
    expect(comandos).toHaveLength(1);

    await act(async () => {
      ackPendentes[0]({ sucesso: true });
    });
    expect(useSessionStore.getState().isPausado).toBe(true);
  });

  it("avisa com opção de tentar de novo quando o servidor não salva a pausa", async () => {
    montarAmbienteSessaoAtiva();
    vi.spyOn(sessaoService, "atualizarStatus").mockRejectedValue(
      Object.assign(new Error("offline"), { isNetworkError: true })
    );

    render(
      <BrowserRouter>
        <CockpitSessaoPage />
      </BrowserRouter>
    );
    emitirPapelServidor("terapeuta");

    await act(async () => {
      fireEvent.click(screen.getByTestId("botao-pausar"));
    });

    expect(useSessionStore.getState().isPausado).toBe(true);
    expect(toast.error).toHaveBeenCalledWith(
      expect.stringMatching(/Sem conexão/),
      expect.objectContaining({
        action: expect.objectContaining({ label: "Tentar de novo" }),
      })
    );
  });

  it("mostra erro com botão para tentar novamente quando carregar a sessão falha", async () => {
    const buscar = vi
      .spyOn(sessaoService, "buscarPorId")
      .mockRejectedValueOnce(Object.assign(new Error("x"), { status: 500 }))
      .mockResolvedValue(null);
    vi.spyOn(sessaoService, "buscarPorToken").mockResolvedValue(null);

    render(
      <BrowserRouter>
        <CockpitSessaoPage />
      </BrowserRouter>
    );

    const alerta = await screen.findByTestId("erro-sincronizacao-cockpit");
    expect(alerta.textContent).toMatch(/servidor encontrou um problema/);

    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await waitFor(() => expect(buscar).toHaveBeenCalledTimes(2));
  });
});
