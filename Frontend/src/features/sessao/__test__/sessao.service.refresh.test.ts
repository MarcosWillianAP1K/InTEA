import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { sessaoService } from "../services/sessao.service";
import { tokenStorage } from "@/core/auth/token-storage";

const API = "http://localhost:3000/api";

function resposta(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("sessaoService.buscarResultado — renovação de token em 401", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    tokenStorage.setTokens({
      access_token: "expirado",
      refresh_token: "refresh-1",
      token_type: "Bearer",
      expires_in: 3600,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    tokenStorage.clear();
    localStorage.clear();
    sessionStorage.clear();
  });

  it("renova o token e repete a requisição com o token novo", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/auth/refresh")) {
        return resposta(200, {
          data: { token: { access_token: "novo", refresh_token: "refresh-2" } },
        });
      }
      const auth = (init?.headers as Record<string, string>).Authorization;
      return auth === "Bearer novo"
        ? resposta(200, { data: { sessao: { id: "s1" } } })
        : resposta(401, { error: "Token JWT inválido" });
    });
    vi.stubGlobal("fetch", fetchMock);

    const r = await sessaoService.buscarResultado("s1");

    expect(r.sucesso).toBe(true);
    expect(tokenStorage.getAccessToken()).toBe("novo");
    expect(tokenStorage.getRefreshToken()).toBe("refresh-2");
    expect(localStorage.getItem("access_token")).toBeNull();
    const urls = fetchMock.mock.calls.map(([u]) => u);
    expect(urls.filter((u) => u.startsWith(`${API}/sessao/`))).toHaveLength(2);
  });

  it("devolve o 401 sem repetir quando a renovação falha", async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith("/auth/refresh")
        ? resposta(401, { error: "refresh inválido" })
        : resposta(401, { error: "Token JWT inválido" }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const r = await sessaoService.buscarResultado("s1");

    expect(r.sucesso).toBe(false);
    expect(r.status).toBe(401);
    const chamadasSessao = fetchMock.mock.calls.filter(([u]) =>
      u.includes("/sessao/"),
    );
    expect(chamadasSessao).toHaveLength(1);
  });
});
