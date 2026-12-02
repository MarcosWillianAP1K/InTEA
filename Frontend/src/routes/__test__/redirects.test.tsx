import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { useAuthStore } from "@/features/autenticacao";
import { RedirecionarParaRotaCanonica, RedirecionarRaiz } from "../redirects";
import { NotFoundPage } from "../NotFoundPage";

function MostraLocalizacao({ rotulo }: { rotulo: string }) {
  const { pathname, search, hash } = useLocation();
  return <div data-testid={rotulo}>{`${pathname}${search}${hash}`}</div>;
}

function montar(entrada: string) {
  return render(
    <MemoryRouter initialEntries={[entrada]}>
      <Routes>
        <Route path="/" element={<RedirecionarRaiz />} />
        <Route path="/login" element={<MostraLocalizacao rotulo="destino" />} />
        <Route path="/painel" element={<MostraLocalizacao rotulo="destino" />} />
        <Route path="/jogos" element={<MostraLocalizacao rotulo="destino" />} />
        <Route path="/redefinir-senha" element={<MostraLocalizacao rotulo="destino" />} />
        <Route path="/games" element={<RedirecionarParaRotaCanonica to="/jogos" />} />
        <Route
          path="/reset-password"
          element={<RedirecionarParaRotaCanonica to="/redefinir-senha" />}
        />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("redirecionamentos de rota", () => {
  beforeEach(() => {
    useAuthStore.setState({ isAuthenticated: false });
  });

  it("raiz leva visitante ao login", () => {
    montar("/");
    expect(screen.getByTestId("destino").textContent).toBe("/login");
  });

  it("raiz leva usuário autenticado ao painel", () => {
    useAuthStore.setState({ isAuthenticated: true });
    montar("/");
    expect(screen.getByTestId("destino").textContent).toBe("/painel");
  });

  it("alias /games vai para /jogos", () => {
    montar("/games");
    expect(screen.getByTestId("destino").textContent).toBe("/jogos");
  });

  it("alias /reset-password preserva query e hash do link de recuperação", () => {
    montar("/reset-password?type=recovery#access_token=abc");
    expect(screen.getByTestId("destino").textContent).toBe(
      "/redefinir-senha?type=recovery#access_token=abc",
    );
  });
});

describe("NotFoundPage", () => {
  beforeEach(() => {
    useAuthStore.setState({ isAuthenticated: false });
  });

  it("mostra a página 404 com link ao login para visitante", () => {
    montar("/rota-que-nao-existe");
    expect(screen.getByRole("heading", { name: "Página não encontrada" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "Ir para o login" }).getAttribute("href"),
    ).toBe("/login");
  });

  it("aponta para o painel quando o usuário está autenticado", () => {
    useAuthStore.setState({ isAuthenticated: true });
    montar("/rota-que-nao-existe");
    expect(
      screen.getByRole("link", { name: "Ir para o painel" }).getAttribute("href"),
    ).toBe("/painel");
  });
});
