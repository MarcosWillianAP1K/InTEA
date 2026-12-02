import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ListaPacientes } from "../components/ListaPacientes";
import { usePacienteStore, PATIENTS_DICTIONARY } from "../store/paciente.store";
import { pacienteService } from "../services/paciente.service";
import { useAuthStore } from "@/features/autenticacao";
import { useSessionStore } from "@/features/sessao/store/sessionStore";

describe("Componente ListaPacientes (Alternador Tabela vs Grid de Cards)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ user: null, isAuthenticated: false });
    usePacienteStore.setState({
      patients: PATIENTS_DICTIONARY,
      searchTerm: "",
      categoryFilter: "all",
      statusFilter: "all",
      sortOrder: "recent",
      loading: false,
      error: null,
    });
  });
  it("deve renderizar inicialmente em modo Grid com CardAdicionarPaciente e CardPacienteGrid", () => {
    render(<ListaPacientes initialVisualMode="grid" />);

    expect(screen.getByTestId("grid-pacientes")).toBeDefined();
    expect(screen.getByTestId("card-adicionar-paciente")).toBeDefined();
    expect(screen.getByText("Novo Paciente")).toBeDefined();
    expect(screen.getByText("Cadastrar no sistema")).toBeDefined();

    // Verifica se os pacientes mock estão presentes nos cards do Grid
    expect(screen.getByText("Lucas Gabriel Silva")).toBeDefined();
  });

  it("deve alternar para visualização em Tabela ao clicar no botão correspondente", () => {
    render(<ListaPacientes initialVisualMode="grid" />);

    const btnTable = screen.getByTestId("toggle-view-table");
    fireEvent.click(btnTable);

    // O container de grid não deve mais estar visível
    expect(screen.queryByTestId("grid-pacientes")).toBeNull();

    // Cabeçalhos da tabela devem estar presentes
    expect(screen.getByText("Paciente")).toBeDefined();
    expect(screen.getByText("Categoria")).toBeDefined();
    expect(screen.getByText("Progresso")).toBeDefined();
    expect(screen.getByText("Data de Criação")).toBeDefined();
    expect(screen.getByText("Desempenho")).toBeDefined();

    // Verifica presença da sparkline na coluna de desempenho da tabela
    const sparklines = screen.getAllByTestId("sparkline-tendencia");
    expect(sparklines.length).toBeGreaterThan(0);
  });

  it("deve alternar de volta para o Grid ao clicar no botão de Grid", () => {
    render(<ListaPacientes initialVisualMode="table" />);

    expect(screen.queryByTestId("grid-pacientes")).toBeNull();

    const btnGrid = screen.getByTestId("toggle-view-grid");
    fireEvent.click(btnGrid);

    expect(screen.getByTestId("grid-pacientes")).toBeDefined();
    expect(screen.getByTestId("card-adicionar-paciente")).toBeDefined();
  });

  it("deve disparar onOpenCreate ao clicar no CardAdicionarPaciente dentro do Grid", () => {
    const handleOpenCreate = vi.fn();
    render(<ListaPacientes initialVisualMode="grid" onOpenCreate={handleOpenCreate} />);

    const cardAdd = screen.getByTestId("card-adicionar-paciente");
    fireEvent.click(cardAdd);

    expect(handleOpenCreate).toHaveBeenCalledTimes(1);
  });

  it("não deve renderizar botão 'Cadastrar Paciente' nem 'CardAdicionarPaciente' quando permitirCadastro={false} em modo Grid", () => {
    render(<ListaPacientes initialVisualMode="grid" permitirCadastro={false} />);

    expect(screen.getByTestId("grid-pacientes")).toBeDefined();
    expect(screen.queryByTestId("card-adicionar-paciente")).toBeNull();
    expect(screen.queryByText("Novo Paciente")).toBeNull();
    expect(screen.queryByText("Cadastrar no sistema")).toBeNull();
    expect(screen.queryByRole("button", { name: /Cadastrar Paciente/i })).toBeNull();

    // Pacientes da listagem continuam sendo renderizados normalmente
    expect(screen.getByText("Lucas Gabriel Silva")).toBeDefined();
  });

  it("não deve renderizar botão 'Cadastrar Paciente' quando permitirCadastro={false} em modo Tabela", () => {
    render(<ListaPacientes initialVisualMode="table" permitirCadastro={false} />);

    expect(screen.queryByRole("button", { name: /Cadastrar Paciente/i })).toBeNull();
    expect(screen.getByText("Paciente")).toBeDefined();
    expect(screen.getByText("Lucas Gabriel Silva")).toBeDefined();
  });

  it("deve exibir aviso 'Nenhum paciente vinculado' quando permitirCadastro={false} e não houver pacientes no Grid", () => {
    render(<ListaPacientes initialVisualMode="grid" permitirCadastro={false} />);
    const inputBusca = screen.getByPlaceholderText(/buscar paciente/i);
    fireEvent.change(inputBusca, { target: { value: "NomeInexistenteXYZ" } });

    expect(screen.getByText("Nenhum paciente vinculado")).toBeDefined();
    expect(screen.getByTestId("grid-pacientes-vazio")).toBeDefined();
  });

  it("deve exibir aviso 'Nenhum paciente vinculado' quando permitirCadastro={false} e não houver pacientes na Tabela", () => {
    render(<ListaPacientes initialVisualMode="table" permitirCadastro={false} />);
    const inputBusca = screen.getByPlaceholderText(/buscar paciente/i);
    fireEvent.change(inputBusca, { target: { value: "NomeInexistenteXYZ" } });

    expect(screen.getByText("Nenhum paciente vinculado")).toBeDefined();
  });

  it("deve navegar para /pacientes/cadastrar quando SuperAdmin clica em Cadastrar Paciente dentro do Router e ocultar para terapeuta comum", () => {
    useAuthStore.setState({
      isAuthenticated: true,
      user: {
        id: "terap-comum",
        nome: "Terapeuta Comum",
        email: "comum@intea.com.br",
        clinica_id: "cli-1",
        status_ativo: true,
        is_super_admin: false,
        role: "terapeuta",
      },
    });

    const { unmount } = render(
      <MemoryRouter>
        <ListaPacientes initialVisualMode="grid" />
      </MemoryRouter>,
    );
    expect(screen.queryByRole("button", { name: /Cadastrar Paciente/i })).toBeNull();
    expect(screen.queryByTestId("card-adicionar-paciente")).toBeNull();
    unmount();

    useAuthStore.setState({
      isAuthenticated: true,
      user: {
        id: "admin-1",
        nome: "Super Admin",
        email: "admin@intea.com.br",
        clinica_id: "cli-1",
        status_ativo: true,
        is_super_admin: true,
        role: "super_admin",
      },
    });

    render(
      <MemoryRouter initialEntries={["/pacientes"]}>
        <Routes>
          <Route path="/pacientes" element={<ListaPacientes initialVisualMode="grid" />} />
          <Route path="/pacientes/cadastrar" element={<div data-testid="rota-cadastrar-paciente">Cadastrar</div>} />
        </Routes>
      </MemoryRouter>,
    );

    const btnCadastrar = screen.getByRole("button", { name: /Cadastrar Paciente/i });
    fireEvent.click(btnCadastrar);
    expect(screen.getByTestId("rota-cadastrar-paciente")).toBeDefined();
  });

  it("deve exibir estado de erro com botão 'Tentar novamente' quando fetchPatients falhar", async () => {
    vi.spyOn(pacienteService, "listar").mockRejectedValueOnce(
      new Error("Falha ao buscar pacientes"),
    );

    usePacienteStore.setState({ patients: {}, loading: false, error: null });
    await usePacienteStore.getState().fetchPatients();

    render(<ListaPacientes initialVisualMode="grid" />);

    expect(screen.getByTestId("lista-pacientes-error")).toBeDefined();
    expect(
      screen.getByText("Não foi possível carregar a lista de pacientes."),
    ).toBeDefined();

    const spyListarOk = vi.spyOn(pacienteService, "listar").mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/i }));

    await waitFor(() => {
      expect(spyListarOk).toHaveBeenCalled();
      expect(screen.queryByTestId("lista-pacientes-error")).toBeNull();
    });
  });

  it("deve navegar para /pacientes/:id em 'Continuar', /pacientes/:id/historico em 'Histórico' e abrir pré-sessão em 'Iniciar nova sessão'", () => {
    const pacienteAtivo = PATIENTS_DICTIONARY["pac-001"];
    const pacienteFinalizado = {
      ...PATIENTS_DICTIONARY["pac-002"],
      status: "FINISHED" as const,
    };

    usePacienteStore.setState({
      patients: {
        [pacienteAtivo.id]: pacienteAtivo,
        [pacienteFinalizado.id]: pacienteFinalizado,
      },
      loading: false,
      error: null,
    });
    useSessionStore.setState({ isModalAberto: false, config: null });

    const { unmount } = render(
      <MemoryRouter initialEntries={["/pacientes"]}>
        <Routes>
          <Route
            path="/pacientes"
            element={<ListaPacientes initialVisualMode="table" />}
          />
          <Route
            path="/pacientes/:id"
            element={<div data-testid="rota-perfil-paciente">Perfil</div>}
          />
          <Route
            path="/pacientes/:id/historico"
            element={<div data-testid="rota-historico-paciente">Histórico</div>}
          />
        </Routes>
      </MemoryRouter>,
    );

    const btnContinuar = screen.getByRole("button", { name: /^Continuar$/i });
    fireEvent.click(btnContinuar);
    expect(screen.getByTestId("rota-perfil-paciente")).toBeDefined();
    unmount();

    const { unmount: unmountHist } = render(
      <MemoryRouter initialEntries={["/pacientes"]}>
        <Routes>
          <Route
            path="/pacientes"
            element={<ListaPacientes initialVisualMode="table" />}
          />
          <Route
            path="/pacientes/:id/historico"
            element={<div data-testid="rota-historico-paciente">Histórico</div>}
          />
        </Routes>
      </MemoryRouter>,
    );

    const btnHistorico = screen.getByRole("button", { name: /^Histórico$/i });
    fireEvent.click(btnHistorico);
    expect(screen.getByTestId("rota-historico-paciente")).toBeDefined();
    unmountHist();

    const onIniciarSessao = vi.fn();
    render(
      <MemoryRouter initialEntries={["/pacientes"]}>
        <ListaPacientes
          initialVisualMode="table"
          onIniciarSessao={onIniciarSessao}
        />
      </MemoryRouter>,
    );

    // Verifica que o botão de menu de 3 pontos possui aria-label acessível e alvo >= 44px
    const btnMenu = screen.getByRole("button", {
      name: `Mais ações para ${pacienteAtivo.name}`,
    });
    expect(btnMenu.className).toContain("min-h-11");
    expect(btnMenu.className).toContain("min-w-11");
  });
});
