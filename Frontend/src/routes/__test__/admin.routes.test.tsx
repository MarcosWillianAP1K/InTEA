import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { SuperAdminGuard } from "../admin.routes";
import { useAuthStore } from "@/features/autenticacao/store/authStore";
import { authService } from "@/features/autenticacao/services/auth.service";

describe("Rotas Administrativas: SuperAdminGuard (RF07 / RF08)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().limparSessao();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("deve redirecionar para /login caso o usuário NÃO esteja autenticado", () => {
    useAuthStore.setState({
      isAuthenticated: false,
      user: null,
      tokens: null,
    });

    render(
      <MemoryRouter initialEntries={["/admin/auditoria"]}>
        <Routes>
          <Route path="/login" element={<div>Tela de Login</div>} />
          <Route element={<SuperAdminGuard />}>
            <Route path="/admin/auditoria" element={<div>Painel de Auditoria</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Tela de Login")).toBeDefined();
    expect(screen.queryByText("Painel de Auditoria")).toBeNull();
  });

  it("deve redirecionar terapeuta comum (sem flag is_super_admin) para /painel", () => {
    useAuthStore.setState({
      isAuthenticated: true,
      sessaoValidadaServidor: true,
      user: {
        id: "t1111111-1111-4111-8111-111111111111",
        nome: "Dr. Terapeuta Comum",
        email: "terapeuta@intea.com.br",
        clinica_id: "c1111111-1111-4111-8111-111111111111",
        is_super_admin: false,
        status_ativo: true,
        role: "terapeuta",
      },
      tokens: {
        access_token: "mock-token",
        refresh_token: null,
        token_type: "Bearer",
        expires_in: 3600,
      },
    });

    render(
      <MemoryRouter initialEntries={["/admin/auditoria"]}>
        <Routes>
          <Route path="/painel" element={<div>Dashboard do Terapeuta</div>} />
          <Route element={<SuperAdminGuard />}>
            <Route path="/admin/auditoria" element={<div>Painel de Auditoria</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Dashboard do Terapeuta")).toBeDefined();
    expect(screen.queryByText("Painel de Auditoria")).toBeNull();
  });

  it("deve autorizar e exibir o painel administrativo quando o usuário possuir is_super_admin = true", () => {
    useAuthStore.setState({
      isAuthenticated: true,
      sessaoValidadaServidor: true,
      user: {
        id: "admin-uuid-1234",
        nome: "Administrador Global",
        email: "admin@intea.com.br",
        clinica_id: "c1111111-1111-4111-8111-111111111111",
        is_super_admin: true,
        status_ativo: true,
        role: "terapeuta",
      },
      tokens: {
        access_token: "mock-token-admin",
        refresh_token: null,
        token_type: "Bearer",
        expires_in: 3600,
      },
    });

    render(
      <MemoryRouter initialEntries={["/admin/auditoria"]}>
        <Routes>
          <Route path="/painel" element={<div>Dashboard do Terapeuta</div>} />
          <Route element={<SuperAdminGuard />}>
            <Route path="/admin/auditoria" element={<div>Painel de Auditoria SuperAdmin</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Painel de Auditoria SuperAdmin")).toBeDefined();
    expect(screen.queryByText("Dashboard do Terapeuta")).toBeNull();
  });

  it("deve autorizar quando o usuário possuir role = 'super_admin'", () => {
    useAuthStore.setState({
      isAuthenticated: true,
      sessaoValidadaServidor: true,
      user: {
        id: "admin-uuid-5678",
        nome: "SuperAdmin Institucional",
        email: "superadmin@intea.com.br",
        clinica_id: "c1111111-1111-4111-8111-111111111111",
        is_super_admin: false,
        status_ativo: true,
        role: "super_admin",
      },
      tokens: {
        access_token: "mock-token-admin-role",
        refresh_token: null,
        token_type: "Bearer",
        expires_in: 3600,
      },
    });

    render(
      <MemoryRouter initialEntries={["/admin/auditoria"]}>
        <Routes>
          <Route path="/painel" element={<div>Dashboard do Terapeuta</div>} />
          <Route element={<SuperAdminGuard />}>
            <Route path="/admin/auditoria" element={<div>Área Restrita Auditada</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("Área Restrita Auditada")).toBeDefined();
  });

  it("deve revalidar no /auth/me e bloquear acesso quando usuário forjado no storage não for admin no servidor", async () => {
    vi.spyOn(authService, "obterUsuarioAtual").mockResolvedValueOnce({
      id: "t-spoof",
      nome: "Terapeuta Forjado",
      email: "terapeuta@intea.com.br",
      clinica_id: "cli-1",
      is_super_admin: false,
      status_ativo: true,
      role: "terapeuta",
    });

    useAuthStore.setState({
      isAuthenticated: true,
      user: {
        id: "t-spoof",
        nome: "Terapeuta Forjado",
        email: "terapeuta@intea.com.br",
        clinica_id: "cli-1",
        is_super_admin: true,
        status_ativo: true,
        role: "super_admin",
      },
      tokens: null,
    });

    render(
      <MemoryRouter initialEntries={["/admin/auditoria"]}>
        <Routes>
          <Route path="/painel" element={<div>Dashboard do Terapeuta</div>} />
          <Route element={<SuperAdminGuard />}>
            <Route path="/admin/auditoria" element={<div>Painel Secreto Admin</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.queryByText("Painel Secreto Admin")).toBeNull();
    await waitFor(() => {
      expect(screen.getByText("Dashboard do Terapeuta")).toBeDefined();
    });
  });

  it("deve limpar sessão e redirecionar para /login se /auth/me rejeitar com 401 durante revalidação", async () => {
    const err401 = Object.assign(new Error("Não autorizado"), { status: 401 });
    vi.spyOn(authService, "obterUsuarioAtual").mockRejectedValueOnce(err401);

    useAuthStore.setState({
      isAuthenticated: true,
      user: {
        id: "admin-expirado",
        nome: "Admin Expirado",
        email: "admin@intea.com.br",
        clinica_id: "cli-1",
        is_super_admin: true,
        status_ativo: true,
        role: "super_admin",
      },
      tokens: null,
    });

    render(
      <MemoryRouter initialEntries={["/admin/auditoria"]}>
        <Routes>
          <Route path="/login" element={<div>Tela de Login</div>} />
          <Route element={<SuperAdminGuard />}>
            <Route path="/admin/auditoria" element={<div>Painel Secreto Admin</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(screen.queryByText("Painel Secreto Admin")).toBeNull();
    await waitFor(() => {
      expect(screen.getByText("Tela de Login")).toBeDefined();
    });
  });
});
