import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import { ModalPreSessao } from "../components/ModalPreSessao";
import { useSessionStore } from "../store/sessionStore";
import { sessaoService } from "../services/sessao.service";
import { jogosService } from "@/features/jogos/services/jogos.service";
import type { Jogo, ManifestoJogo } from "@/features/jogos/types/jogos.types";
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
    // O erro fica inline no modal; toast duplicado atrás do diálogo não é exibido.
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("deve permitir alterar o nível de estresse e alternar gatilhos a evitar", async () => {
    act(() => {
      useSessionStore.getState().abrirModalPreSessao({
        id: "jogo-1",
        titulo: "Aventura das Cores",
      });
    });

    render(<ModalPreSessao />);

    expect(screen.getByTestId("valor-estresse").textContent).toBe("1");

    const gatilhoPressao = await screen.findByRole("button", { name: /Pressão de Tempo/i });
    fireEvent.click(gatilhoPressao);
    expect(useSessionStore.getState().config?.gatilhosEvitar).toContain("pressao_tempo");

    const gatilhoSom = screen.getByRole("button", { name: /Som Alto/i });
    fireEvent.click(gatilhoSom);
    expect(useSessionStore.getState().config?.gatilhosEvitar).not.toContain("som_alto");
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

  it("deve listar apenas jogos com status ativo no seletor de jogos", async () => {
    const jogosMock: Jogo[] = [
      {
        id: "jogo-toque",
        titulo: "Toque no Alvo",
        versao: "1.0.0",
        descricaoClinica: "Atenção e resposta motora",
        objetivoTerapeutico: "foco_atencional",
        status_jogo: "ativo",
        manifesto: { nome: "Toque no Alvo", versao: "1.0.0", metricasSuportadas: [] },
      },
      {
        id: "jogo-breve",
        titulo: "Labirinto Calmo",
        versao: "0.1.0",
        descricaoClinica: "Em desenvolvimento",
        objetivoTerapeutico: "regulacao_emocional",
        status_jogo: "em_breve",
        manifesto: { nome: "Labirinto Calmo", versao: "0.1.0", metricasSuportadas: [] },
      },
      {
        id: "jogo-desativado",
        titulo: "Jogo Arquivado",
        versao: "1.0.0",
        descricaoClinica: "Inativo",
        objetivoTerapeutico: "interacao_social",
        status_jogo: "desativado",
        manifesto: { nome: "Jogo Arquivado", versao: "1.0.0", metricasSuportadas: [] },
      },
    ];

    vi.spyOn(jogosService, "listar").mockResolvedValue(jogosMock);
    vi.spyOn(jogosService, "obterManifesto").mockResolvedValue({
      nome: "Toque no Alvo",
      versao: "1.0.0",
      objetivo_clinico: "foco_atencional",
      objetivos_clinicos: ["foco_atencional", "coordenacao_motora"],
      gatilhos_suportados: ["som_alto", "pressao_tempo"],
      metricasSuportadas: [],
    });

    act(() => {
      useSessionStore.getState().abrirModalPreSessao();
    });

    render(<ModalPreSessao />);

    await waitFor(() => {
      expect(useSessionStore.getState().config?.jogoId).toBe("jogo-toque");
    });

    const triggerJogo = await screen.findByTestId("select-jogo-pre-sessao");
    fireEvent.click(triggerJogo);

    expect(screen.queryByText("Labirinto Calmo")).toBeNull();
    expect(screen.queryByText("Jogo Arquivado")).toBeNull();
  });

  it("ao trocar de jogo, descarta gatilhos e objetivo não suportados pelo jogo novo", async () => {
    const manifestos: Record<string, ManifestoJogo> = {
      "jogo-a": {
        nome: "Jogo A",
        versao: "1.0.0",
        objetivo_clinico: "interacao_social",
        objetivos_clinicos: ["interacao_social", "foco_atencional"],
        gatilhos_suportados: ["som_alto", "luz_piscante", "vibracao"],
        metricasSuportadas: [],
      },
      "jogo-b": {
        nome: "Jogo B",
        versao: "1.0.0",
        objetivo_clinico: "coordenacao_motora",
        objetivos_clinicos: ["coordenacao_motora", "foco_atencional"],
        gatilhos_suportados: ["som_alto"],
        metricasSuportadas: [],
      },
    };

    vi.spyOn(jogosService, "obterManifesto").mockImplementation(async (id) => manifestos[id] ?? null);
    vi.spyOn(sessaoService, "obterContextoSugerido").mockResolvedValue(null);

    act(() => {
      useSessionStore.getState().abrirModalPreSessao({ id: "jogo-a", titulo: "Jogo A" });
      useSessionStore.getState().configurarParametros({
        gatilhosEvitar: ["som_alto", "vibracao"],
        objetivoClinico: "interacao_social",
      });
    });

    render(<ModalPreSessao />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Vibração/i })).toBeDefined();
    });

    act(() => {
      useSessionStore.getState().selecionarJogo({ id: "jogo-b", titulo: "Jogo B" });
    });

    await waitFor(() => {
      expect(useSessionStore.getState().config?.gatilhosEvitar).toEqual(["som_alto"]);
      expect(useSessionStore.getState().config?.objetivoClinico).toBe("coordenacao_motora");
    });

    expect(screen.queryByRole("button", { name: /Vibração/i })).toBeNull();
    const selectObjetivo = screen.getByTestId("select-objetivo-clinico") as HTMLSelectElement;
    expect(selectObjetivo.value).toBe("coordenacao_motora");
  });

  it("filtra sugestão do backend pelos gatilhos e objetivos declarados pelo jogo", async () => {
    vi.spyOn(jogosService, "obterManifesto").mockResolvedValue({
      nome: "Toque no Alvo",
      versao: "1.0.0",
      objetivo_clinico: "foco_atencional",
      objetivos_clinicos: ["foco_atencional", "coordenacao_motora"],
      gatilhos_suportados: ["som_alto", "pressao_tempo"],
      metricasSuportadas: [],
    });
    vi.spyOn(sessaoService, "obterContextoSugerido").mockResolvedValue({
      origem: "ultima_sessao",
      estresse_inicial: 4,
      gatilhos_a_evitar: ["som_alto", "vibracao"],
      objetivo_terapeutico: "interacao_social",
    });

    act(() => {
      useSessionStore.getState().abrirModalPreSessao({
        id: "jogo-toque",
        titulo: "Toque no Alvo",
      });
      useSessionStore.getState().selecionarPaciente({
        id: "pac-sugestao",
        nome: "Lucas Pereira",
      });
    });

    render(<ModalPreSessao />);

    await waitFor(() => {
      expect(useSessionStore.getState().config?.nivelEstresseInicial).toBe(4);
      expect(useSessionStore.getState().config?.gatilhosEvitar).toEqual(["som_alto"]);
      expect(useSessionStore.getState().config?.objetivoClinico).toBe("foco_atencional");
    });
  });

  it("envia o objetivo clínico como código ao criar a sessão", async () => {
    vi.spyOn(jogosService, "obterManifesto").mockResolvedValue({
      nome: "Toque no Alvo",
      versao: "1.0.0",
      objetivo_clinico: "foco_atencional",
      objetivos_clinicos: ["foco_atencional", "coordenacao_motora"],
      gatilhos_suportados: ["som_alto", "pressao_tempo"],
      metricasSuportadas: [],
    });
    vi.spyOn(sessaoService, "gerarCodigoPareamento").mockResolvedValue("123-456");
    const spyIniciar = vi.spyOn(sessaoService, "iniciarSessao").mockResolvedValue({
      id: "uuid-sessao-codigo",
      terapeuta_id: "terapeuta-1",
      paciente_id: "pac-001",
      jogo_id: "jogo-toque",
      session_token: "123-456",
      modo_sessao: "sessao_clinica",
      status_sessao: "aguardando_pareamento",
    });

    act(() => {
      useSessionStore.getState().abrirModalPreSessao({
        id: "jogo-toque",
        titulo: "Toque no Alvo",
      });
      useSessionStore.getState().selecionarPaciente({
        id: "pac-001",
        nome: "Pedro Augusto",
      });
    });

    render(<ModalPreSessao />);

    const selectObjetivo = (await screen.findByTestId(
      "select-objetivo-clinico",
    )) as HTMLSelectElement;
    fireEvent.change(selectObjetivo, { target: { value: "coordenacao_motora" } });

    await act(async () => {
      fireEvent.click(screen.getByTestId("btn-gerar-pareamento"));
    });

    await waitFor(() => {
      expect(spyIniciar).toHaveBeenCalledWith(
        expect.objectContaining({
          objetivo_clinico: "coordenacao_motora",
          contexto_dda_json: expect.objectContaining({
            objetivo_clinico: "coordenacao_motora",
          }),
        }),
      );
    });
  });

  it("mantém catálogo completo e exibe aviso amigável quando falha ao carregar o manifesto", async () => {
    vi.spyOn(jogosService, "obterManifesto").mockRejectedValue(new Error("Falha de rede"));

    act(() => {
      useSessionStore.getState().abrirModalPreSessao({
        id: "jogo-erro",
        titulo: "Jogo Instável",
      });
    });

    render(<ModalPreSessao />);

    expect(await screen.findByTestId("aviso-erro-manifesto")).toBeDefined();
    expect(screen.getByRole("button", { name: /Som Alto/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /Vibração/i })).toBeDefined();
  });
});

describe("ModalPreSessao: ciclo de vida e feedback", () => {
  function abrirComSessaoAguardando() {
    act(() => {
      useSessionStore.getState().abrirModalPreSessao({
        id: "jogo-1",
        titulo: "Aventura das Cores",
      });
      useSessionStore.getState().selecionarPaciente({ id: "pac-001", nome: "Pedro Augusto" });
      useSessionStore.getState().setSessaoId("uuid-sessao-1");
      useSessionStore.getState().iniciarPareamento({
        sessionToken: "849-291",
        tempoValidadeSegundos: 900,
      });
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
    useSessionStore.getState().reset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Cancelar cancela no backend a sessão que aguardava pareamento", async () => {
    const spy = vi
      .spyOn(sessaoService, "cancelarSessao")
      .mockResolvedValue({ sucesso: true });
    abrirComSessaoAguardando();
    render(<ModalPreSessao />);

    fireEvent.click(screen.getByRole("button", { name: /^Cancelar$/i }));

    await waitFor(() =>
      expect(spy).toHaveBeenCalledWith("uuid-sessao-1", expect.stringMatching(/cancelada/i)),
    );
    expect(useSessionStore.getState().sessaoId).toBeNull();
    expect(useSessionStore.getState().isModalAberto).toBe(false);
  });

  it("fechar com ESC também cancela a sessão pendente", async () => {
    const spy = vi
      .spyOn(sessaoService, "cancelarSessao")
      .mockResolvedValue({ sucesso: true });
    abrirComSessaoAguardando();
    render(<ModalPreSessao />);

    fireEvent.keyDown(screen.getByTestId("modal-pre-sessao"), { key: "Escape" });

    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(useSessionStore.getState().status).toBe("cancelada");
  });

  it("avisa com opção de tentar de novo quando o cancelamento no servidor falha", async () => {
    vi.spyOn(sessaoService, "cancelarSessao").mockRejectedValue(
      Object.assign(new Error("Failed to fetch"), { isNetworkError: true }),
    );
    abrirComSessaoAguardando();
    render(<ModalPreSessao />);

    fireEvent.click(screen.getByRole("button", { name: /^Cancelar$/i }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        expect.stringMatching(/Sem conexão/),
        expect.objectContaining({
          action: expect.objectContaining({ label: "Tentar de novo" }),
        }),
      ),
    );
  });

  it("depois de falhar ao iniciar, o botão continua habilitado para nova tentativa", async () => {
    const spy = vi
      .spyOn(sessaoService, "atualizarStatus")
      .mockRejectedValueOnce(
        Object.assign(new Error("boom"), { status: 500 }),
      )
      .mockResolvedValueOnce({
        id: "uuid-sessao-1",
        terapeuta_id: "ter-1",
        paciente_id: "pac-001",
        jogo_id: "jogo-1",
        session_token: "849-291",
        modo_sessao: "sessao_clinica",
        status_sessao: "em_andamento",
      });
    abrirComSessaoAguardando();
    act(() => {
      useSessionStore.getState().confirmarConexaoDispositivo({
        deviceId: "tablet-1",
        modelo: "Galaxy Tab",
        tipoDispositivo: "tablet",
        bateria: 90,
        conectadoEm: "2026-12-02T10:00:00.000Z",
      });
    });
    render(<ModalPreSessao />);

    const botao = screen.getByRole("button", { name: /Confirmar e Iniciar Intervenção/i });
    await act(async () => {
      fireEvent.click(botao);
    });

    await waitFor(() => {
      expect(screen.getByTestId("erro-pre-sessao").textContent).toMatch(/servidor encontrou um problema/);
    });
    expect(screen.getByTestId("erro-pre-sessao").textContent).not.toMatch(/boom/);
    expect((botao as HTMLButtonElement).disabled).toBe(false);

    await act(async () => {
      fireEvent.click(botao);
    });
    expect(spy).toHaveBeenCalledTimes(2);
    expect(useSessionStore.getState().status).toBe("em_andamento");
  });

  it("mostra por quanto tempo o código de pareamento continua válido", () => {
    abrirComSessaoAguardando();
    render(<ModalPreSessao />);

    expect(screen.getByTestId("validade-codigo").textContent).toMatch(
      /Código válido por 1[45]:\d{2}/,
    );
  });

  it("quando o código expira, oferece gerar um novo e cancela a sessão antiga", async () => {
    vi.spyOn(sessaoService, "gerarCodigoPareamento").mockResolvedValue("111-222");
    const cancelar = vi
      .spyOn(sessaoService, "cancelarSessao")
      .mockResolvedValue({ sucesso: true });
    vi.spyOn(sessaoService, "iniciarSessao").mockResolvedValue({
      id: "uuid-sessao-2",
      terapeuta_id: "ter-1",
      paciente_id: "pac-001",
      jogo_id: "jogo-1",
      session_token: "111-222",
      modo_sessao: "sessao_clinica",
      status_sessao: "aguardando_pareamento",
    });

    act(() => {
      useSessionStore.getState().abrirModalPreSessao({
        id: "jogo-1",
        titulo: "Aventura das Cores",
      });
      useSessionStore.getState().selecionarPaciente({ id: "pac-001", nome: "Pedro Augusto" });
      useSessionStore.getState().setSessaoId("uuid-sessao-1");
      useSessionStore.getState().iniciarPareamento({
        sessionToken: "849-291",
        expiraEm: new Date(Date.now() - 1000).toISOString(),
      });
    });
    render(<ModalPreSessao />);

    expect(await screen.findByText("Código expirado.")).toBeDefined();

    await act(async () => {
      fireEvent.click(screen.getByTestId("btn-gerar-novo-codigo"));
    });

    await waitFor(() => expect(screen.getByTestId("pin-display").textContent).toBe("111-222"));
    expect(cancelar).toHaveBeenCalledWith("uuid-sessao-1", expect.any(String));
    expect(useSessionStore.getState().sessaoId).toBe("uuid-sessao-2");
  });

  it("falha ao carregar a lista de jogos mostra erro com botão para tentar novamente", async () => {
    const listar = vi
      .spyOn(jogosService, "listar")
      .mockRejectedValueOnce(new Error("falhou"))
      .mockResolvedValue([]);
    act(() => {
      useSessionStore.getState().abrirModalPreSessao();
    });
    render(<ModalPreSessao />);

    const alerta = await screen.findByTestId("erro-lista-jogos");
    expect(alerta.textContent).toMatch(/lista de jogos/);

    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/i }));
    await waitFor(() => expect(listar).toHaveBeenCalledTimes(2));
  });

  it("avisa quando o contexto sugerido do paciente não pôde ser carregado", async () => {
    vi.spyOn(sessaoService, "obterContextoSugerido").mockRejectedValue(new Error("falhou"));
    act(() => {
      useSessionStore.getState().abrirModalPreSessao({
        id: "jogo-1",
        titulo: "Aventura das Cores",
      });
      useSessionStore.getState().selecionarPaciente({ id: "pac-009", nome: "Gabriel" });
    });
    render(<ModalPreSessao />);

    const aviso = await screen.findByTestId("aviso-contexto-sugerido");
    expect(aviso.textContent).toMatch(/contexto sugerido/);
  });
});
