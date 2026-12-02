import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { toast } from "sonner";
import { CadastroTerapeutaAdminPage } from "../pages/CadastroTerapeutaAdminPage";
import { AuditoriaAdminPage } from "../pages/AuditoriaAdminPage";
import { clinicaAdminService } from "../services/clinicaAdmin.service";
import { auditoriaAdminService, MOCK_EVENTOS_AUDITORIA } from "../services/auditoriaAdmin.service";
import { terapeutaService } from "@/features/terapeuta/services/terapeuta.service";
import type { Terapeuta } from "@/features/terapeuta/types/terapeuta.types";
import { useAuthStore } from "@/features/autenticacao/store/authStore";

const CLINICAS_MOCK = [
  {
    id: "c1111111-1111-4111-8111-111111111111",
    nome: "Clínica Integrar",
    status_ativo: true,
  },
  {
    id: "c2222222-2222-4222-8222-222222222222",
    nome: "Instituto Desenvolver",
    status_ativo: true,
  },
];

const TERAPEUTA_CRIADO_MOCK: Terapeuta = {
  id: "t1111111-1111-4111-8111-111111111111",
  clinica_id: CLINICAS_MOCK[0].id,
  nome: "Dra. Ana Clara Mendes",
  email: "ana.mendes@clinica.com.br",
  telefone: "(11) 98765-4321",
  registro_profissional: "CREFITO-14 12345-TO",
  especialidade: "Terapia Ocupacional",
  is_super_admin: false,
  status_ativo: true,
};

function renderCadastroPage() {
  return render(
    <MemoryRouter initialEntries={["/admin/terapeutas/cadastrar"]}>
      <Routes>
        <Route
          path="/admin/terapeutas/cadastrar"
          element={<CadastroTerapeutaAdminPage />}
        />
        <Route
          path="/admin/auditoria"
          element={<div data-testid="pagina-auditoria-destino">Auditoria</div>}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Frontend: Cadastro de Terapeuta pelo Admin", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(clinicaAdminService, "listar").mockResolvedValue(CLINICAS_MOCK);
    useAuthStore.setState({
      isAuthenticated: true,
      sessaoValidadaServidor: true,
      user: {
        id: "admin-uuid",
        nome: "Super Administrador",
        email: "superadmin@intea.com.br",
        clinica_id: CLINICAS_MOCK[0].id,
        is_super_admin: true,
        status_ativo: true,
        role: "super_admin",
      },
    });
  });

  it("valida campos obrigatórios e formato de e-mail antes de enviar", async () => {
    const spyCriar = vi.spyOn(terapeutaService, "criar");

    renderCadastroPage();
    await waitFor(() => {
      expect(screen.getByTestId("select-clinica-terapeuta")).toBeDefined();
    });

    fireEvent.click(screen.getByTestId("botao-submit-terapeuta"));

    expect(
      screen.getByText("Informe o nome completo do terapeuta."),
    ).toBeDefined();
    expect(screen.getByText("Informe o e-mail do terapeuta.")).toBeDefined();
    expect(screen.getByText("Informe a senha provisória.")).toBeDefined();
    expect(screen.getByText("Confirme a senha provisória.")).toBeDefined();
    expect(spyCriar).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/E-mail/i), {
      target: { value: "email-invalido" },
    });
    fireEvent.click(screen.getByTestId("botao-submit-terapeuta"));

    expect(
      screen.getByText("Informe um endereço de e-mail válido."),
    ).toBeDefined();
    expect(spyCriar).not.toHaveBeenCalled();
  });

  it("valida tamanho mínimo da senha e confirmação de senha", async () => {
    const spyCriar = vi.spyOn(terapeutaService, "criar");

    renderCadastroPage();
    await waitFor(() => {
      expect(screen.getByTestId("select-clinica-terapeuta")).toBeDefined();
    });

    fireEvent.change(screen.getByLabelText(/Nome completo/i), {
      target: { value: "Dra. Ana Clara" },
    });
    fireEvent.change(screen.getByLabelText(/E-mail/i), {
      target: { value: "ana@clinica.com.br" },
    });
    fireEvent.change(screen.getByLabelText(/^Senha provisória/i), {
      target: { value: "12345" },
    });
    fireEvent.change(screen.getByLabelText(/^Confirmar senha/i), {
      target: { value: "12345" },
    });

    fireEvent.click(screen.getByTestId("botao-submit-terapeuta"));

    expect(
      screen.getByText("A senha deve ter no mínimo 6 caracteres."),
    ).toBeDefined();
    expect(spyCriar).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/^Senha provisória/i), {
      target: { value: "senha123" },
    });
    fireEvent.change(screen.getByLabelText(/^Confirmar senha/i), {
      target: { value: "outrasenha" },
    });

    fireEvent.click(screen.getByTestId("botao-submit-terapeuta"));

    expect(
      screen.getByText("As senhas digitadas não coincidem."),
    ).toBeDefined();
    expect(spyCriar).not.toHaveBeenCalled();
  });

  it("alterna visibilidade da senha provisória", async () => {
    renderCadastroPage();
    await waitFor(() => {
      expect(screen.getByTestId("select-clinica-terapeuta")).toBeDefined();
    });

    const inputSenha = screen.getByLabelText(
      /^Senha provisória/i,
    ) as HTMLInputElement;
    expect(inputSenha.type).toBe("password");

    fireEvent.click(screen.getByTestId("toggle-mostrar-senha"));
    expect(inputSenha.type).toBe("text");

    fireEvent.click(screen.getByTestId("toggle-mostrar-senha"));
    expect(inputSenha.type).toBe("password");
  });

  it("envia os campos corretos para terapeutaService.criar, exibe toast e volta para auditoria", async () => {
    const spyCriar = vi
      .spyOn(terapeutaService, "criar")
      .mockResolvedValue(TERAPEUTA_CRIADO_MOCK);
    const spyToastSuccess = vi.spyOn(toast, "success");

    renderCadastroPage();
    await waitFor(() => {
      expect(screen.getByTestId("select-clinica-terapeuta")).toBeDefined();
    });

    fireEvent.change(screen.getByLabelText(/Nome completo/i), {
      target: { value: "  Dra. Ana Clara Mendes  " },
    });
    fireEvent.change(screen.getByLabelText(/E-mail/i), {
      target: { value: "ana.mendes@clinica.com.br" },
    });
    fireEvent.change(screen.getByLabelText(/^Senha provisória/i), {
      target: { value: "Senha@123" },
    });
    fireEvent.change(screen.getByLabelText(/^Confirmar senha/i), {
      target: { value: "Senha@123" },
    });
    fireEvent.change(screen.getByLabelText(/Registro profissional/i), {
      target: { value: "CREFITO-14 12345-TO" },
    });
    fireEvent.change(screen.getByLabelText(/Especialidade/i), {
      target: { value: "Terapia Ocupacional" },
    });
    fireEvent.change(screen.getByLabelText(/Telefone/i), {
      target: { value: "11987654321" },
    });
    fireEvent.change(screen.getByTestId("select-clinica-terapeuta"), {
      target: { value: CLINICAS_MOCK[0].id },
    });

    fireEvent.click(screen.getByTestId("botao-submit-terapeuta"));

    await waitFor(() => {
      expect(spyCriar).toHaveBeenCalledTimes(1);
    });

    const payload = spyCriar.mock.calls[0][0];
    expect(payload).toEqual({
      nome: "Dra. Ana Clara Mendes",
      email: "ana.mendes@clinica.com.br",
      password: "Senha@123",
      registro_profissional: "CREFITO-14 12345-TO",
      especialidade: "Terapia Ocupacional",
      telefone: "(11) 98765-4321",
      clinica_id: CLINICAS_MOCK[0].id,
    });
    expect("is_super_admin" in payload).toBe(false);
    expect(spyToastSuccess).toHaveBeenCalledWith("Terapeuta cadastrado.");

    await waitFor(() => {
      expect(screen.getByTestId("pagina-auditoria-destino")).toBeDefined();
    });
  });

  it("exibe mensagem de erro 409 do backend sem limpar os dados digitados", async () => {
    const mensagem409 =
      "Este endereço de e-mail já está cadastrado para outro terapeuta.";
    const erro409 = Object.assign(new Error(mensagem409), { status: 409 });

    vi.spyOn(terapeutaService, "criar").mockRejectedValue(erro409);
    const spyToastError = vi.spyOn(toast, "error");

    renderCadastroPage();
    await waitFor(() => {
      expect(screen.getByTestId("select-clinica-terapeuta")).toBeDefined();
    });

    const inputNome = screen.getByLabelText(
      /Nome completo/i,
    ) as HTMLInputElement;
    const inputEmail = screen.getByLabelText(/E-mail/i) as HTMLInputElement;

    fireEvent.change(inputNome, { target: { value: "Dr. João Silva" } });
    fireEvent.change(inputEmail, {
      target: { value: "duplicado@clinica.com.br" },
    });
    fireEvent.change(screen.getByLabelText(/^Senha provisória/i), {
      target: { value: "Senha@123" },
    });
    fireEvent.change(screen.getByLabelText(/^Confirmar senha/i), {
      target: { value: "Senha@123" },
    });

    fireEvent.click(screen.getByTestId("botao-submit-terapeuta"));

    await waitFor(() => {
      expect(screen.getByTestId("erro-envio-terapeuta")).toBeDefined();
    });

    expect(screen.getByTestId("erro-envio-terapeuta").textContent).toContain(
      mensagem409,
    );
    expect(spyToastError).toHaveBeenCalledWith(mensagem409);
    expect(inputNome.value).toBe("Dr. João Silva");
    expect(inputEmail.value).toBe("duplicado@clinica.com.br");
  });

  it("navega para /admin/auditoria ao clicar em Voltar", async () => {
    renderCadastroPage();
    await waitFor(() => {
      expect(screen.getByTestId("botao-voltar-auditoria")).toBeDefined();
    });

    fireEvent.click(screen.getByTestId("botao-voltar-auditoria"));

    await waitFor(() => {
      expect(screen.getByTestId("pagina-auditoria-destino")).toBeDefined();
    });
  });

  it("botão Cadastrar terapeuta na AuditoriaAdminPage navega para /admin/terapeutas/cadastrar", async () => {
    vi.spyOn(auditoriaAdminService, "listar").mockResolvedValue({
      data: MOCK_EVENTOS_AUDITORIA.slice(0, 2),
      total: 2,
      meta: { total: 2, page: 1, limit: 100, totalPages: 1 },
    });
    vi.spyOn(auditoriaAdminService, "buscarEstatisticas").mockResolvedValue({
      totalEventos: 2,
      acessosProntuario: 1,
      sessoesEIntervencoes: 1,
      alertasSeguranca: 0,
    });

    render(
      <MemoryRouter initialEntries={["/admin/auditoria"]}>
        <Routes>
          <Route path="/admin/auditoria" element={<AuditoriaAdminPage />} />
          <Route
            path="/admin/terapeutas/cadastrar"
            element={
              <div data-testid="pagina-cadastro-terapeuta-destino">
                Cadastro Terapeuta
              </div>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    const botaoCadastrar = await screen.findByTestId(
      "botao-cadastrar-terapeuta",
    );
    fireEvent.click(botaoCadastrar);

    await waitFor(() => {
      expect(
        screen.getByTestId("pagina-cadastro-terapeuta-destino"),
      ).toBeDefined();
    });
  });
});
