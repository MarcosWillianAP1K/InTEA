import { beforeEach, describe, expect, it, vi } from "vitest";

const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (...args: unknown[]) => toastError(...args) } }));

import { mapearErroApi, notificarErro } from "../utils/feedback";

function erroHttp(extra: Record<string, unknown>, message = "mensagem do servidor") {
  return Object.assign(new Error(message), extra);
}

describe("mapearErroApi", () => {
  it("traduz falha de rede sem expor texto técnico", () => {
    const r = mapearErroApi(erroHttp({ isNetworkError: true }, "Failed to fetch"));
    expect(r.mensagem).toMatch(/Sem conexão/);
    expect(r.mensagem).not.toMatch(/fetch/i);
    expect(r.recuperavel).toBe(true);
  });

  it("traduz timeout", () => {
    const r = mapearErroApi(erroHttp({ isTimeoutError: true }));
    expect(r.mensagem).toMatch(/demorou/);
    expect(r.recuperavel).toBe(true);
  });

  it("repassa a mensagem de regra de negócio em 403, 404, 409 e 422", () => {
    for (const status of [403, 404, 409, 422]) {
      const r = mapearErroApi(erroHttp({ status }, "Regra violada"));
      expect(r.mensagem).toBe("Regra violada");
      expect(r.status).toBe(status);
      expect(r.recuperavel).toBe(false);
    }
  });

  it("usa texto padrão quando o backend não envia mensagem", () => {
    expect(mapearErroApi(erroHttp({ status: 403 }, "")).mensagem).toMatch(/permissão/);
    expect(mapearErroApi(erroHttp({ status: 409 }, "")).mensagem).toMatch(/conflita/);
  });

  it("não vaza a mensagem de erros 5xx", () => {
    const r = mapearErroApi(erroHttp({ status: 500 }, "ECONNRESET stack trace"));
    expect(r.mensagem).not.toMatch(/ECONNRESET/);
    expect(r.recuperavel).toBe(true);
  });

  it("marca 401 como não recuperável por nova tentativa", () => {
    const r = mapearErroApi(erroHttp({ status: 401 }));
    expect(r.mensagem).toMatch(/sessão expirou/);
    expect(r.recuperavel).toBe(false);
  });

  it("usa o fallback para valores que não são erro de API", () => {
    expect(mapearErroApi(undefined, "Falhou").mensagem).toBe("Falhou");
    expect(mapearErroApi(new Error("TypeError: x is undefined"), "Falhou").mensagem).toBe("Falhou");
  });
});

describe("notificarErro", () => {
  beforeEach(() => toastError.mockClear());

  it("oferece 'Tentar de novo' só quando há retry e o erro é recuperável", () => {
    const retry = vi.fn();
    notificarErro(erroHttp({ isNetworkError: true }), { onRetry: retry });
    const opcoes = toastError.mock.calls[0][1] as { action?: { label: string; onClick: () => void } };
    expect(opcoes.action?.label).toBe("Tentar de novo");
    opcoes.action?.onClick();
    expect(retry).toHaveBeenCalledTimes(1);

    toastError.mockClear();
    notificarErro(erroHttp({ status: 403 }), { onRetry: retry });
    expect((toastError.mock.calls[0][1] as { action?: unknown }).action).toBeUndefined();
  });
});
