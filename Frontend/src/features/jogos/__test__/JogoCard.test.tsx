import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { JogoCard } from "../components/JogoCard";
import type { Jogo } from "../types";

describe("JogoCard Component", () => {
  const jogoMock: Jogo = {
    id: "jogo-test-1",
    titulo: "Aventura das Cores",
    versao: "1.2",
    descricaoClinica: "Estimula atenção compartilhada e reconhecimento facial",
    objetivoTerapeutico: "Atenção Compartilhada",
    manifesto: {
      nome: "Aventura das Cores",
      versao: "1.2",
      metricasSuportadas: [],
      faixaEtaria: "4-10 anos",
    },
  };

  it("deve renderizar o título, versão e descrição do jogo", () => {
    render(
      <JogoCard
        jogo={jogoMock}
        onIniciarSessao={vi.fn()}
        onModoLivre={vi.fn()}
      />
    );

    expect(screen.getByText("Aventura das Cores")).toBeDefined();
    expect(screen.getByText("v1.2")).toBeDefined();
    expect(screen.getByText("Estimula atenção compartilhada e reconhecimento facial")).toBeDefined();
  });

  it("deve disparar onModoLivre ao clicar no botão Modo Livre", () => {
    const onModoLivreMock = vi.fn();
    render(
      <JogoCard
        jogo={jogoMock}
        onIniciarSessao={vi.fn()}
        onModoLivre={onModoLivreMock}
      />
    );

    const botaoModoLivre = screen.getByRole("button", { name: /Modo Livre/i });
    fireEvent.click(botaoModoLivre);

    expect(onModoLivreMock).toHaveBeenCalledWith(jogoMock);
  });

  it("deve disparar onIniciarSessao ao clicar no botão Iniciar Sessão", () => {
    const onIniciarSessaoMock = vi.fn();
    render(
      <JogoCard
        jogo={jogoMock}
        onIniciarSessao={onIniciarSessaoMock}
        onModoLivre={vi.fn()}
      />
    );

    const botaoIniciar = screen.getByRole("button", { name: /Iniciar Sessão/i });
    fireEvent.click(botaoIniciar);

    expect(onIniciarSessaoMock).toHaveBeenCalledWith(jogoMock);
  });

  it("deve desabilitar botão Modo Livre enquanto isIniciandoModoLivre for true", () => {
    const onModoLivreMock = vi.fn();
    render(
      <JogoCard
        jogo={jogoMock}
        onIniciarSessao={vi.fn()}
        onModoLivre={onModoLivreMock}
        isIniciandoModoLivre={true}
      />
    );

    const botaoModoLivre = screen.getByRole("button", { name: /Modo Livre/i }) as HTMLButtonElement;
    expect(botaoModoLivre.disabled).toBe(true);
    fireEvent.click(botaoModoLivre);
    expect(onModoLivreMock).not.toHaveBeenCalled();
  });
  it("mostra o selo Ativo e deixa os botões habilitados para jogo ativo (padrão)", () => {
    render(<JogoCard jogo={jogoMock} onIniciarSessao={vi.fn()} onModoLivre={vi.fn()} />);

    expect(screen.getByTestId("jogo-badge-status").textContent).toBe("Ativo");
    expect((screen.getByRole("button", { name: /Iniciar Sessão/i }) as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByRole("button", { name: /Modo Livre/i }) as HTMLButtonElement).disabled).toBe(false);
  });

  it.each([
    ["em_breve", "Em breve"],
    ["manutencao", "Em manutenção"],
    ["desativado", "Desativado"],
  ])("mostra o selo de %s e bloqueia o uso do jogo", (status, rotulo) => {
    const onIniciarSessao = vi.fn();
    render(
      <JogoCard
        jogo={{ ...jogoMock, status_jogo: status }}
        onIniciarSessao={onIniciarSessao}
        onModoLivre={vi.fn()}
      />
    );

    expect(screen.getByTestId("jogo-badge-status").textContent).toBe(rotulo);
    const iniciar = screen.getByRole("button", { name: /Iniciar Sessão/i }) as HTMLButtonElement;
    expect(iniciar.disabled).toBe(true);
    expect(iniciar.title).toContain("ainda não pode ser usado");
    expect((screen.getByRole("button", { name: /Modo Livre/i }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(iniciar);
    expect(onIniciarSessao).not.toHaveBeenCalled();
  });
});
