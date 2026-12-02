import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CardAdicionarPaciente } from "../components/CardAdicionarPaciente";

describe("Componente CardAdicionarPaciente (Figma: 'Card add paciente' 67:1617)", () => {
  it("deve renderizar textos oficiais do Figma ('Novo Paciente' e 'Cadastrar no sistema')", () => {
    render(<CardAdicionarPaciente onClick={vi.fn()} />);

    expect(screen.getByText("Novo Paciente")).toBeDefined();
    expect(screen.getByText("Cadastrar no sistema")).toBeDefined();
  });

  it("deve disparar onClick ao clicar com o mouse", () => {
    const handleClick = vi.fn();
    render(<CardAdicionarPaciente onClick={handleClick} />);

    const card = screen.getByTestId("card-adicionar-paciente");
    fireEvent.click(card);

    expect(handleClick).toHaveBeenCalledTimes(1);
  });

  it("deve renderizar como botão nativo acessível com type='button'", () => {
    const handleClick = vi.fn();
    render(<CardAdicionarPaciente onClick={handleClick} />);

    const card = screen.getByTestId("card-adicionar-paciente");
    expect(card.tagName).toBe("BUTTON");
    expect(card.getAttribute("type")).toBe("button");

    fireEvent.click(card);
    expect(handleClick).toHaveBeenCalledTimes(1);
  });
});
