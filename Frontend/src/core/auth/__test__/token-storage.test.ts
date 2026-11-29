import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { tokenStorage } from "../token-storage";

describe("core/auth/tokenStorage — armazenamento exclusivo em sessionStorage", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("deve gravar e recuperar tokens apenas no sessionStorage, sem expor no localStorage", () => {
    tokenStorage.setTokens({
      access_token: "jwt-acesso-123",
      refresh_token: "jwt-refresh-456",
      token_type: "Bearer",
      expires_in: 3600,
    });

    expect(tokenStorage.getAccessToken()).toBe("jwt-acesso-123");
    expect(tokenStorage.getRefreshToken()).toBe("jwt-refresh-456");
    expect(sessionStorage.getItem("intea:auth-tokens")).toContain("jwt-acesso-123");

    expect(localStorage.getItem("access_token")).toBeNull();
    expect(localStorage.getItem("refresh_token")).toBeNull();
    expect(localStorage.getItem("intea:auth-tokens")).toBeNull();
  });

  it("deve limpar chaves atuais e legadas tanto do sessionStorage quanto do localStorage", () => {
    tokenStorage.setTokens({
      access_token: "jwt-atual",
      refresh_token: "refresh-atual",
      token_type: "Bearer",
      expires_in: 3600,
    });
    localStorage.setItem("access_token", "legado-1");
    localStorage.setItem("refresh_token", "legado-2");
    localStorage.setItem("token", "legado-3");
    localStorage.setItem("intea:auth-store", "legado-4");
    sessionStorage.setItem("token", "sessao-legada");

    tokenStorage.clear();

    expect(tokenStorage.getTokens()).toBeNull();
    expect(sessionStorage.getItem("intea:auth-tokens")).toBeNull();
    expect(sessionStorage.getItem("token")).toBeNull();
    expect(localStorage.getItem("access_token")).toBeNull();
    expect(localStorage.getItem("refresh_token")).toBeNull();
    expect(localStorage.getItem("token")).toBeNull();
    expect(localStorage.getItem("intea:auth-store")).toBeNull();
    expect(localStorage.getItem("intea:auth-tokens")).toBeNull();
  });
});
