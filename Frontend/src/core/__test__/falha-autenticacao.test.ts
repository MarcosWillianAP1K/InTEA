import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHAVE_AVISO_LOGIN,
  CHAVE_ROTA_RETORNO,
  tratarFalhaAutenticacao,
} from "../api/http-client";

describe("tratarFalhaAutenticacao", () => {
  const locationOriginal = window.location;

  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    Object.defineProperty(window, "location", {
      value: locationOriginal,
      writable: true,
      configurable: true,
    });
  });

  function simularLocalizacao(pathname: string, search = "") {
    const destino = { pathname, search, href: `${pathname}${search}` };
    Object.defineProperty(window, "location", {
      value: destino,
      writable: true,
      configurable: true,
    });
    return destino;
  }

  it("guarda aviso e rota de retorno antes de enviar ao login", () => {
    const loc = simularLocalizacao("/pacientes/123", "?aba=historico");
    tratarFalhaAutenticacao();

    expect(sessionStorage.getItem(CHAVE_AVISO_LOGIN)).toBe("sessao_expirada");
    expect(sessionStorage.getItem(CHAVE_ROTA_RETORNO)).toBe("/pacientes/123?aba=historico");
    expect(loc.href).toBe("/login");
  });

  it("não grava aviso quando já está na tela de login", () => {
    simularLocalizacao("/login");
    tratarFalhaAutenticacao();

    expect(sessionStorage.getItem(CHAVE_AVISO_LOGIN)).toBeNull();
    expect(sessionStorage.getItem(CHAVE_ROTA_RETORNO)).toBeNull();
  });

  it("não quebra quando o sessionStorage está indisponível", () => {
    const loc = simularLocalizacao("/painel");
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });

    expect(() => tratarFalhaAutenticacao()).not.toThrow();
    expect(loc.href).toBe("/login");
    spy.mockRestore();
  });
});
