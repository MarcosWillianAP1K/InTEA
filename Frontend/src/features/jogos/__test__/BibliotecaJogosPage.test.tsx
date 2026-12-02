import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { BibliotecaJogosPage } from "../pages/BibliotecaJogosPage";
import { jogosService } from "../services/jogos.service";
import { useSessionStore, sessaoService } from "@/features/sessao";
import { toast } from "sonner";
import type { ReactNode } from "react";

// Mock do DashboardLayout para isolar o teste da página
vi.mock("@/layout/dashboardLayout", () => ({
  default: ({ children }: { children: ReactNode }) => (
    <div data-testid="dashboard-layout">{children}</div>
  ),
}));

// Mock do Sonner para verificar feedbacks visuais sem poluir a saída
vi.mock("sonner", () => ({
  toast: {
    info: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
  },
}));

describe("Card 4.3 — Integração do Fluxo 'Iniciar Sessão' na Biblioteca de Jogos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useSessionStore.getState().reset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("deve carregar e renderizar os cards de jogos disponíveis na biblioteca", async () => {
    render(<BibliotecaJogosPage />);

    // Aguarda o término do loading e exibição do card
    await waitFor(() => {
      expect(screen.getByText("Aventura das Cores")).toBeDefined();
      expect(screen.getByText("Formas Calmas")).toBeDefined();
    });
  });

  it("deve abrir o modal de pré-sessão com o ID e título do jogo ao clicar em 'Iniciar Sessão'", async () => {
    render(<BibliotecaJogosPage />);

    await waitFor(() => {
      expect(screen.getByText("Aventura das Cores")).toBeDefined();
    });

    // Localiza todos os botões de Iniciar Sessão e clica no primeiro
    const botoesIniciar = screen.getAllByRole("button", { name: /Iniciar Sessão/i });
    expect(botoesIniciar.length).toBeGreaterThan(0);

    fireEvent.click(botoesIniciar[0]);

    // Valida que o modal foi aberto na store com o jogo correspondente
    const state = useSessionStore.getState();
    expect(state.isModalAberto).toBe(true);
    expect(state.config?.jogoId).toBe("jogo-1");
    expect(state.config?.jogoTitulo).toBe("Aventura das Cores");
    expect(state.status).toBe("configurando");

    // Valida o feedback do toast
    expect(toast.info).toHaveBeenCalledWith(
      'Configurando sessão clínica para "Aventura das Cores"',
    );
  });

  it("deve executar o 'Modo Livre' de forma independente sem abrir modal ou gravar sessão (RN01 / RF11)", async () => {
    render(<BibliotecaJogosPage />);

    await waitFor(() => {
      expect(screen.getByText("Aventura das Cores")).toBeDefined();
    });

    // Localiza botões de Modo Livre
    const botoesModoLivre = screen.getAllByRole("button", { name: /Modo Livre/i });
    expect(botoesModoLivre.length).toBeGreaterThan(0);

    fireEvent.click(botoesModoLivre[0]);

    // O modal NÃO deve ser aberto e nenhuma configuração de sessão clínica deve ser instanciada
    const state = useSessionStore.getState();
    expect(state.isModalAberto).toBe(false);
    expect(state.config).toBeNull();
    expect(state.status).toBe("ocioso");

    // Valida notificação informativa do Modo Livre disparada APÓS a criação com sucesso
    await waitFor(() => {
      expect(toast.info).toHaveBeenCalledWith(
        '"Aventura das Cores" aberto em Modo Livre (sem gravação de prontuário)',
      );
    });
  });

  it("deve permitir configurar outro jogo sucessivamente atualizando o contexto do modal", async () => {
    render(<BibliotecaJogosPage />);

    await waitFor(() => {
      expect(screen.getByText("Formas Calmas")).toBeDefined();
    });

    const botoesIniciar = screen.getAllByRole("button", { name: /Iniciar Sessão/i });
    
    // Clica no segundo jogo ("Formas Calmas")
    fireEvent.click(botoesIniciar[1]);

    const state = useSessionStore.getState();
    expect(state.isModalAberto).toBe(true);
    expect(state.config?.jogoId).toBe("jogo-2");
    expect(state.config?.jogoTitulo).toBe("Formas Calmas");
  });

  it("deve popular objetivos formatados dinamicamente, preservar filtros e exibir 'Limpar filtros' no empty state", async () => {
    const spyListar = vi
      .spyOn(jogosService, "listar")
      .mockResolvedValueOnce([
        {
          id: "j-din-1",
          titulo: "Jogo Foco",
          versao: "1.0.0",
          descricaoClinica: "Descrição foco",
          objetivoTerapeutico: "foco_atencional",
          objetivo_clinico: "foco_atencional",
          manifesto: {
            id_jogo: "j-din-1",
            nome: "Jogo Foco",
            versao: "1.0.0",
            descricaoClinica: "Descrição foco",
            objetivoTerapeutico: "foco_atencional",
            objetivo_clinico: "foco_atencional",
            metricasSuportadas: [],
          },
        },
      ])
      .mockResolvedValue([]);

    render(<BibliotecaJogosPage />);

    expect(await screen.findByText("Foco atencional")).toBeDefined();
    expect(screen.getByTestId("jogo-badge-objetivo").textContent).toBe("Foco atencional");

    const campoBusca = screen.getByRole("textbox");
    fireEvent.change(campoBusca, { target: { value: "termo-inexistente-xyz" } });

    expect(
      await screen.findByText("Nenhum jogo encontrado para os filtros selecionados."),
    ).toBeDefined();

    // Barra de filtros permanece visível e o botão Limpar filtros restaura o catálogo
    expect(screen.getByRole("textbox")).toBeDefined();
    const btnLimpar = screen.getByTestId("btn-limpar-filtros-jogos");
    fireEvent.click(btnLimpar);

    await waitFor(() => {
      expect(spyListar).toHaveBeenCalledWith(
        { busca: "", objetivo: "todos" },
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });
  });

  it("deve prevenir duplo clique ao iniciar Modo Livre enquanto a requisição está em andamento", async () => {
    let resolverRequisicao!: (valor: {
      id: string;
      session_token: string;
    }) => void;
    const pendente = new Promise<{
      id: string;
      session_token: string;
    }>((resolve) => {
      resolverRequisicao = resolve;
    });

    const spyIniciar = vi
      .spyOn(sessaoService, "iniciarSessao")
      .mockReturnValue(pendente as ReturnType<typeof sessaoService.iniciarSessao>);

    render(<BibliotecaJogosPage />);

    await waitFor(() => {
      expect(screen.getByText("Aventura das Cores")).toBeDefined();
    });

    const botoesModoLivre = screen.getAllByRole("button", {
      name: /Modo Livre/i,
    }) as HTMLButtonElement[];

    fireEvent.click(botoesModoLivre[0]);
    fireEvent.click(botoesModoLivre[0]);

    expect(spyIniciar).toHaveBeenCalledTimes(1);
    expect(botoesModoLivre[0].disabled).toBe(true);

    resolverRequisicao({
      id: "s-livre-99",
      session_token: "ABC-789",
    });

    await waitFor(() => {
      expect(screen.getByTestId("pin-modo-livre").textContent).toBe("ABC-789");
      expect(botoesModoLivre[0].disabled).toBe(false);
    });
  });

  it("não deve disparar toast.info se iniciar Modo Livre falhar e deve exibir apenas erro", async () => {
    vi.spyOn(sessaoService, "iniciarSessao").mockRejectedValueOnce(
      new Error("Network error")
    );

    render(<BibliotecaJogosPage />);

    await waitFor(() => {
      expect(screen.getByText("Aventura das Cores")).toBeDefined();
    });

    const botoesModoLivre = screen.getAllByRole("button", { name: /Modo Livre/i });
    fireEvent.click(botoesModoLivre[0]);

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalled();
    });
    expect(toast.info).not.toHaveBeenCalled();
    expect(screen.queryByTestId("painel-modo-livre-ativo")).toBeNull();
  });

  it("deve cancelar a sessão no backend ao fechar o banner de Modo Livre ativo", async () => {
    vi.spyOn(sessaoService, "iniciarSessao").mockResolvedValueOnce({
      id: "sessao-livre-cancelar-1",
      session_token: "XYZ-123",
      terapeuta_id: "t-1",
      paciente_id: null,
      jogo_id: "jogo-1",
      modo_sessao: "modo_livre",
      status_sessao: "aguardando_pareamento",
    });
    const spyCancelar = vi
      .spyOn(sessaoService, "cancelarSessao")
      .mockResolvedValueOnce({ sucesso: true });

    render(<BibliotecaJogosPage />);

    await waitFor(() => {
      expect(screen.getByText("Aventura das Cores")).toBeDefined();
    });

    fireEvent.click(screen.getAllByRole("button", { name: /Modo Livre/i })[0]);

    const btnFechar = await screen.findByTestId("btn-fechar-modo-livre");
    fireEvent.click(btnFechar);

    await waitFor(() => {
      expect(spyCancelar).toHaveBeenCalledWith(
        "sessao-livre-cancelar-1",
        expect.any(String)
      );
      expect(screen.queryByTestId("painel-modo-livre-ativo")).toBeNull();
    });
  });
});
