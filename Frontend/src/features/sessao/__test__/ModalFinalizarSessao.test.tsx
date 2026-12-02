import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ModalFinalizarSessao } from "../components/ModalFinalizarSessao";

describe("ModalFinalizarSessao", () => {
  it("deve exibir texto clínico e campo de anotações quando modoLivre for false", () => {
    const onConfirmar = vi.fn();
    render(
      <ModalFinalizarSessao
        aberto={true}
        tempoDecorrido="12:30"
        onConfirmar={onConfirmar}
        onCancelar={vi.fn()}
      />
    );

    expect(screen.getByText("Finalizar Sessão Clínica")).toBeDefined();
    expect(screen.getByTestId("textarea-anotacoes-clinicas")).toBeDefined();

    fireEvent.change(screen.getByTestId("textarea-anotacoes-clinicas"), {
      target: { value: "Boa regulação" },
    });
    fireEvent.click(screen.getByTestId("botao-confirmar-finalizacao"));
    expect(onConfirmar).toHaveBeenCalledWith("Boa regulação");
  });

  it("deve adaptar título/texto para partida livre e ocultar anotações quando modoLivre for true", () => {
    const onConfirmar = vi.fn();
    render(
      <ModalFinalizarSessao
        aberto={true}
        tempoDecorrido="05:10"
        modoLivre={true}
        onConfirmar={onConfirmar}
        onCancelar={vi.fn()}
      />
    );

    expect(screen.getByText("Encerrar Partida Livre")).toBeDefined();
    expect(
      screen.getByText(/Nada desta sessão é salvo no prontuário/i)
    ).toBeDefined();
    expect(screen.queryByTestId("textarea-anotacoes-clinicas")).toBeNull();

    fireEvent.click(screen.getByTestId("botao-confirmar-finalizacao"));
    expect(onConfirmar).toHaveBeenCalledWith("");
  });
});
