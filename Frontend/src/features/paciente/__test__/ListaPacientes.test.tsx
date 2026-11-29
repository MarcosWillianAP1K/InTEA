import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ListaPacientes } from "../components/ListaPacientes";
import { usePacienteStore, PATIENTS_DICTIONARY } from "../store/paciente.store";
import { pacienteService } from "../services/paciente.service";
import { useAuthStore } from "@/features/autenticacao";

describe("Componente ListaPacientes (Alternador Tabela vs Grid de Cards)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({ user: null, isAuthenticated: false });
    usePacienteStore.setState({
      patients: PATIENTS_DICTIONARY,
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
    expect(screen.getByText("Falha ao buscar pacientes")).toBeDefined();

    const spyListarOk = vi.spyOn(pacienteService, "listar").mockResolvedValueOnce([]);
    fireEvent.click(screen.getByRole("button", { name: /Tentar novamente/i }));

    await waitFor(() => {
      expect(spyListarOk).toHaveBeenCalled();
      expect(screen.queryByTestId("lista-pacientes-error")).toBeNull();
    });
  });
});
