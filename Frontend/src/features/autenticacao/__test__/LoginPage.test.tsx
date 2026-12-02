import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { LoginPage } from "../pages/LoginPage";
import { authService } from "../services/auth.service";
import { useAuthStore } from "../store/authStore";
import type { HttpError } from "@/shared/utils/request";

function LocalizacaoAtual() {
  const location = useLocation();
  return <div data-testid="rota-atual">{location.pathname}{location.search}</div>;
}

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={["/login"]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<LocalizacaoAtual />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("LoginPage — recuperação de senha, sessão expirada e rota de retorno", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    useAuthStore.getState().limparSessao();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  describe("Recuperação de senha", () => {
    it("mantém mensagem genérica de sucesso quando a API responde 404 (não revela existência de conta)", async () => {
      const erro404 = Object.assign(new Error("Não encontrado"), {
        status: 404,
      }) as HttpError;
      vi.spyOn(authService, "solicitarRecuperacaoSenha").mockRejectedValueOnce(erro404);

      renderLogin();
      fireEvent.click(screen.getByRole("button", { name: /esqueci minha senha/i }));

      const inputEmail = screen.getByLabelText(/e-mail cadastrado/i);
      fireEvent.change(inputEmail, { target: { value: "naoexiste@intea.com.br" } });
      fireEvent.click(screen.getByRole("button", { name: /enviar link mágico/i }));

      await waitFor(() => {
        expect(screen.getByRole("status").textContent).toMatch(
          /se o e-mail informado estiver cadastrado/i,
        );
      });
    });

    it("exibe erro inline com mapearErroApi e permite tentar novamente em falha de rede ou 5xx", async () => {
      const erroRede = Object.assign(new Error("Failed to fetch"), {
        isNetworkError: true,
      }) as HttpError;
      const spy = vi
        .spyOn(authService, "solicitarRecuperacaoSenha")
        .mockRejectedValueOnce(erroRede)
        .mockResolvedValueOnce({
          data: {
            recuperacao: { email: "terapeuta@intea.com.br", solicitado: true },
          },
          message: "Se o e-mail informado estiver cadastrado, as instruções foram enviadas.",
        });

      renderLogin();
      fireEvent.click(screen.getByRole("button", { name: /esqueci minha senha/i }));

      const inputEmail = screen.getByLabelText(/e-mail cadastrado/i) as HTMLInputElement;
      fireEvent.change(inputEmail, { target: { value: "terapeuta@intea.com.br" } });
      fireEvent.click(screen.getByRole("button", { name: /enviar link mágico/i }));

      await waitFor(() => {
        expect(screen.getByRole("alert").textContent).toMatch(/sem conexão com o servidor/i);
      });

      // Formulário permanece aberto com o e-mail preservado para tentar novamente
      expect(
        (screen.getByLabelText(/e-mail cadastrado/i) as HTMLInputElement).value,
      ).toBe("terapeuta@intea.com.br");
      fireEvent.click(screen.getByRole("button", { name: /enviar link mágico/i }));

      await waitFor(() => {
        expect(screen.getByRole("status").textContent).toMatch(/instruções foram enviadas/i);
      });
      expect(spy).toHaveBeenCalledTimes(2);
    });
  });

  describe("Aviso de sessão expirada e rota de retorno", () => {
    it("exibe aviso role=status quando intea:aviso-login é sessao_expirada e remove a chave", () => {
      sessionStorage.setItem("intea:aviso-login", "sessao_expirada");

      renderLogin();

      expect(screen.getByRole("status").textContent).toContain(
        "Sua sessão expirou. Entre novamente para continuar.",
      );
      expect(sessionStorage.getItem("intea:aviso-login")).toBeNull();
    });

    it("navega para intea:rota-retorno após login quando o caminho interno é seguro", async () => {
      sessionStorage.setItem("intea:rota-retorno", "/pacientes/pac-123");
      vi.spyOn(authService, "login").mockResolvedValueOnce({
        data: {
          token: {
            access_token: "tok",
            refresh_token: "ref",
            token_type: "Bearer",
            expires_in: 3600,
          },
          user: {
            id: "u-1",
            nome: "Dra. Ana",
            email: "ana@intea.com.br",
            clinica_id: "c-1",
            is_super_admin: false,
            status_ativo: true,
            role: "terapeuta",
          },
        },
        message: "OK",
      });

      renderLogin();
      fireEvent.change(screen.getByLabelText(/e-mail profissional/i), {
        target: { value: "ana@intea.com.br" },
      });
      fireEvent.change(screen.getByLabelText(/^senha$/i), {
        target: { value: "senha123" },
      });
      fireEvent.click(screen.getByRole("button", { name: /entrar na plataforma/i }));

      await waitFor(() => {
        expect(screen.getByTestId("rota-atual").textContent).toBe("/pacientes/pac-123");
      });
      expect(sessionStorage.getItem("intea:rota-retorno")).toBeNull();
    });

    it("ignora intea:rota-retorno insegura (//evil.com) e navega para /painel", async () => {
      sessionStorage.setItem("intea:rota-retorno", "//evil.com/phishing");
      vi.spyOn(authService, "login").mockResolvedValueOnce({
        data: {
          token: {
            access_token: "tok",
            refresh_token: "ref",
            token_type: "Bearer",
            expires_in: 3600,
          },
          user: {
            id: "u-1",
            nome: "Dra. Ana",
            email: "ana@intea.com.br",
            clinica_id: "c-1",
            is_super_admin: false,
            status_ativo: true,
            role: "terapeuta",
          },
        },
        message: "OK",
      });

      renderLogin();
      fireEvent.change(screen.getByLabelText(/e-mail profissional/i), {
        target: { value: "ana@intea.com.br" },
      });
      fireEvent.change(screen.getByLabelText(/^senha$/i), {
        target: { value: "senha123" },
      });
      fireEvent.click(screen.getByRole("button", { name: /entrar na plataforma/i }));

      await waitFor(() => {
        expect(screen.getByTestId("rota-atual").textContent).toBe("/painel");
      });
      expect(sessionStorage.getItem("intea:rota-retorno")).toBeNull();
    });
  });
});
