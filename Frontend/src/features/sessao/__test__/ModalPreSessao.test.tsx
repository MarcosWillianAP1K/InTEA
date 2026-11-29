import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import { ModalPreSessao } from "../components/ModalPreSessao";
import { useSessionStore } from "../store/sessionStore";
import { sessaoService } from "../services/sessao.service";
import { toast } from "sonner";

// Socket simulado: sem isso o modal abre conexão real com VITE_WS_URL e o teste depende de o backend estar desligado.
vi.mock("socket.io-client", () => ({
  io: vi.fn(() => ({
    connected: false,
    connect: vi.fn(),
    disconnect: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    emit: vi.fn(),
  })),
}));

vi.mock("sonner", () => ({
  toast: {
    info: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
  },
}));

const mockWriteText = vi.fn().mockResolvedValue(undefined);
Object.defineProperty(navigator, "clipboard", {
  value: {
    writeText: mockWriteText,
  },
  writable: true,
  configurable: true,
});

describe("Testes de Componentes e Validação no Vitest (ModalPreSessao)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useSessionStore.getState().reset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("não deve renderizar conteúdo se a configuração da sessão for nula", () => {
    const { container } = render(<ModalPreSessao />);
    expect(container.firstChild).toBeNull();
  });

  it("deve renderizar a tela de configuração pré-sessão sem mostrar PIN antes de criar a sessão no backend", () => {
    act(() => {
      useSessionStore.getState().abrirModalPreSessao({
        id: "jogo-calmo-1",
        titulo: "Formas Calmas",
      });
    });

    render(<ModalPreSessao />);

    expect(screen.getByText("Configuração Pré-Sessão")).toBeDefined();
    expect(screen.getByText("Ajuste os parâmetros DDA antes de iniciar a intervenção.")).toBeDefined();
    expect(screen.getByText("Contexto DDA")).toBeDefined();
    expect(screen.getByText("Nível de Estresse Inicial")).toBeDefined();
    expect(screen.getByText("Gatilhos a Evitar")).toBeDefined();
    expect(screen.getByText("Pareamento Remoto")).toBeDefined();
    expect(screen.queryByTestId("pin-display")).toBeNull();
    expect(screen.getByTestId("btn-gerar-pareamento")).toBeDefined();
  });

  it("deve criar a sessão via POST /api/sessao/iniciar antes de exibir o PIN de pareamento", async () => {
    vi.spyOn(sessaoService, "gerarCodigoPareamento").mockResolvedValue("741-963");
    const spyIniciar = vi.spyOn(sessaoService, "iniciarSessao").mockResolvedValue({
      id: "uuid-sessao-criada-1",
      terapeuta_id: "terapeuta-1",
      paciente_id: "pac-001",
      jogo_id: "jogo-1",
      session_token: "741-963",
      modo_sessao: "sessao_clinica",
      status_sessao: "aguardando_pareamento",
    });

    act(() => {
      useSessionStore.getState().abrirModalPreSessao({
        id: "jogo-1",
        titulo: "Aventura das Cores",
      });
      useSessionStore.getState().selecionarPaciente({
        id: "pac-001",
        nome: "Pedro Augusto",
      });
    });

    render(<ModalPreSessao />);

    expect(screen.queryByTestId("pin-display")).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByTestId("btn-gerar-pareamento"));
    });

    await waitFor(() => {
      expect(spyIniciar).toHaveBeenCalledWith(
        expect.objectContaining({
          jogo_id: "jogo-1",
          paciente_id: "pac-001",
          codigo_pareamento: "741-963",
          status_sessao: "aguardando_pareamento",
        })
      );
    });

    expect(screen.getByTestId("pin-display").textContent).toBe("741-963");
    expect(useSessionStore.getState().sessaoId).toBe("uuid-sessao-criada-1");
  });

  it("deve exibir erro amigável ao usuário e não mostrar PIN quando POST /api/sessao/iniciar retornar 409", async () => {
    vi.spyOn(sessaoService, "gerarCodigoPareamento").mockResolvedValue("741-963");
    vi.spyOn(sessaoService, "iniciarSessao").mockRejectedValue({
      status: 409,
      data: { error: "Já existe uma sessão ativa para este paciente." },
    });

    act(() => {
      useSessionStore.getState().abrirModalPreSessao({
        id: "jogo-1",
        titulo: "Aventura das Cores",
      });
      useSessionStore.getState().selecionarPaciente({
        id: "pac-001",
        nome: "Pedro Augusto",
      });
    });

    render(<ModalPreSessao />);

    await act(async () => {
      fireEvent.click(screen.getByTestId("btn-gerar-pareamento"));
    });

    await waitFor(() => {
      expect(screen.getByTestId("erro-pre-sessao").textContent).toBe(
        "Já existe uma sessão ativa para este paciente."
      );
    });

    expect(screen.queryByTestId("pin-display")).toBeNull();
    expect(toast.error).toHaveBeenCalledWith("Já existe uma sessão ativa para este paciente.");
  });

  it("deve permitir alterar o nível de estresse e alternar gatilhos a evitar", () => {
    act(() => {
      useSessionStore.getState().abrirModalPreSessao({
        id: "jogo-1",
        titulo: "Aventura das Cores",
      });
    });

    render(<ModalPreSessao />);

    expect(screen.getByTestId("valor-estresse").textContent).toBe("1");

    const gatilhoPressao = screen.getByRole("button", { name: /Pressão de Tempo/i });
    fireEvent.click(gatilhoPressao);
    expect(useSessionStore.getState().config?.gatilhosEvitar).toContain("Pressão de Tempo");

    const gatilhoSom = screen.getByRole("button", { name: /Som Alto/i });
    fireEvent.click(gatilhoSom);
    expect(useSessionStore.getState().config?.gatilhosEvitar).not.toContain("Som Alto");
  });

  it("deve permitir copiar o PIN de pareamento para o clipboard com feedback", async () => {
    act(() => {
      useSessionStore.getState().abrirModalPreSessao({
        id: "jogo-1",
        titulo: "Aventura das Cores",
      });
      useSessionStore.getState().setSessaoId("uuid-sessao-1");
      useSessionStore.getState().iniciarPareamento({
        sessionToken: "849 - 291",
        tempoValidadeSegundos: 900,
      });
    });

    render(<ModalPreSessao />);

    expect(screen.getByText("849 - 291")).toBeDefined();

    const botaoCopiar = screen.getByTitle("Copiar Código");
    await act(async () => {
      fireEvent.click(botaoCopiar);
    });

    expect(mockWriteText).toHaveBeenCalledWith("849 - 291");
    expect(toast.success).toHaveBeenCalledWith("Código de pareamento copiado!");
  });

  it("deve atualizar reativamente a UI e liberar o botão de iniciar intervenção quando dispositivo conectar", async () => {
    vi.spyOn(sessaoService, "atualizarStatus").mockResolvedValue({
      id: "uuid-sessao-1",
      terapeuta_id: "ter-1",
      paciente_id: "pac-001",
      jogo_id: "jogo-1",
      session_token: "849 - 291",
      modo_sessao: "sessao_clinica",
      status_sessao: "em_andamento",
    });

    act(() => {
      useSessionStore.getState().abrirModalPreSessao({
        id: "jogo-1",
        titulo: "Aventura das Cores",
      });
      useSessionStore.getState().setSessaoId("uuid-sessao-1");
      useSessionStore.getState().iniciarPareamento({
        sessionToken: "849 - 291",
        tempoValidadeSegundos: 900,
      });
    });

    render(<ModalPreSessao />);

    const botaoIniciar = screen.getByRole("button", {
      name: /Confirmar e Iniciar Intervenção/i,
    });
    expect((botaoIniciar as HTMLButtonElement).disabled).toBe(true);

    act(() => {
      useSessionStore.getState().confirmarConexaoDispositivo({
        deviceId: "tablet-samsung-s9",
        modelo: "Galaxy Tab S9 FE+",
        tipoDispositivo: "tablet",
        bateria: 88,
        conectadoEm: "2026-09-30T17:50:00.000Z",
      });
    });

    expect(useSessionStore.getState().status).toBe("pareado");
    expect(screen.getByText("Dispositivo Conectado com Sucesso!")).toBeDefined();
    expect((botaoIniciar as HTMLButtonElement).disabled).toBe(false);

    await act(async () => {
      fireEvent.click(botaoIniciar);
    });

    expect(sessaoService.atualizarStatus).toHaveBeenCalledWith("uuid-sessao-1", "em_andamento");
    expect(useSessionStore.getState().status).toBe("em_andamento");
    expect(toast.success).toHaveBeenCalledWith(
      'Intervenção clínica iniciada com "Aventura das Cores"!'
    );
  });

  it("deve cancelar a sessão, notificar o terapeuta e resetar o estado ao clicar em Cancelar", () => {
    act(() => {
      useSessionStore.getState().abrirModalPreSessao({
        id: "jogo-1",
        titulo: "Aventura das Cores",
      });
      useSessionStore.getState().iniciarPareamento({
        sessionToken: "849 - 291",
        tempoValidadeSegundos: 900,
      });
    });

    render(<ModalPreSessao />);

    const botaoCancelar = screen.getByRole("button", { name: /Cancelar/i });
    fireEvent.click(botaoCancelar);

    const state = useSessionStore.getState();
    expect(state.status).toBe("cancelada");
    expect(state.isModalAberto).toBe(false);
    expect(toast.info).toHaveBeenCalledWith("Configuração de sessão cancelada.");
  });

  it("deve renderizar o seletor dinâmico de pacientes e permitir simular conexão remota em DEV após gerar PIN", () => {
    act(() => {
      useSessionStore.getState().abrirModalPreSessao({
        id: "jogo-1",
        titulo: "Aventura das Cores",
      });
      useSessionStore.getState().setSessaoId("uuid-sessao-sim");
      useSessionStore.getState().iniciarPareamento({
        sessionToken: "849-291",
        tempoValidadeSegundos: 900,
      });
    });

    render(<ModalPreSessao />);

    expect(screen.getByText("Paciente em Atendimento")).toBeDefined();
    expect(screen.getByTestId("select-paciente-pre-sessao")).toBeDefined();

    const btnSimular = screen.getByTestId("btn-simular-pareamento");
    expect(btnSimular).toBeDefined();

    fireEvent.click(btnSimular);

    expect(useSessionStore.getState().status).toBe("pareado");
    expect(toast.success).toHaveBeenCalledWith(
      "Dispositivo pareado com sucesso (Simulação)!"
    );

    const botaoIniciar = screen.getByRole("button", {
      name: /Confirmar e Iniciar Intervenção/i,
    });
    expect((botaoIniciar as HTMLButtonElement).disabled).toBe(false);
  });

  it("deve carregar automaticamente gatilhos e contexto sugerido do paciente via sessaoService", async () => {
    const pacienteId = "paciente-teste-uuid";
    vi.spyOn(sessaoService, "obterContextoSugerido").mockResolvedValue({
      origem: "ultima_sessao",
      estresse_inicial: 3,
      gatilhos_a_evitar: ["Luz Estroboscópica", "Ruído Repentino"],
      objetivo_terapeutico: "Regulação Sensorial",
    });

    act(() => {
      useSessionStore.getState().abrirModalPreSessao({
        id: "jogo-1",
        titulo: "Aventura das Cores",
      });
      useSessionStore.getState().selecionarPaciente({
        id: pacienteId,
        nome: "Gabriel Silva",
      });
    });

    render(<ModalPreSessao />);

    await waitFor(() => {
      expect(sessaoService.obterContextoSugerido).toHaveBeenCalledWith(pacienteId);
    });

    await waitFor(() => {
      expect(useSessionStore.getState().config?.gatilhosEvitar).toContain("Luz Estroboscópica");
      expect(useSessionStore.getState().config?.gatilhosEvitar).toContain("Ruído Repentino");
    });
  });

  it("deve suprimir contexto DDA e exibir banner explicativo quando em Modo Livre", () => {
    act(() => {
      useSessionStore.getState().abrirModalPreSessao({
        id: "jogo-1",
        titulo: "Aventura das Cores",
      });
      useSessionStore.getState().selecionarPaciente({
        id: "modo-livre",
        nome: "Modo Livre (Sem Prontuário)",
      });
    });

    render(<ModalPreSessao />);

    expect(screen.getByTestId("banner-modo-livre-dda")).toBeDefined();
    expect(screen.getByText("Partida em Modo Livre (Sem Prontuário)")).toBeDefined();
    expect(
      screen.getByText(/partidas em modo livre suprimem a injeção de contexto DDA/i)
    ).toBeDefined();
    expect(screen.queryByTestId("valor-estresse")).toBeNull();
  });
});
