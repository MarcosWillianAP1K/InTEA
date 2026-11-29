import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { RedefinirSenhaPage } from "../pages/RedefinirSenhaPage";

describe("RedefinirSenhaPage — Limpeza de URL contra vazamento de token (XSS / History)", () => {
  const originalLocation = window.location;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    Object.defineProperty(window, "location", {
      writable: true,
      value: originalLocation,
    });
  });

  it("deve limpar query e hash da barra de endereços via history.replaceState após capturar token", () => {
    const replaceSpy = vi.spyOn(window.history, "replaceState").mockImplementation(() => {});
    Object.defineProperty(window, "location", {
      writable: true,
      value: {
        ...originalLocation,
        pathname: "/redefinir-senha",
        search: "?token=tok-query",
        hash: "#access_token=tok-hash&type=recovery",
      },
    });

    render(
      <MemoryRouter initialEntries={["/redefinir-senha?token=tok-query"]}>
        <RedefinirSenhaPage />
      </MemoryRouter>,
    );

    expect(replaceSpy).toHaveBeenCalledWith(null, "", "/redefinir-senha");
  });
});
