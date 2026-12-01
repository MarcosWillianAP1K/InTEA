import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { FormularioContextoDDA } from "../components/FormularioContextoDDA";

describe("FormularioContextoDDA", () => {
  it("mostra apenas os gatilhos e objetivos declarados pelo jogo, na ordem do catálogo, com nota do jogo", () => {
    const onToggleGatilho = vi.fn();
    const onObjetivoClinicoChange = vi.fn();

    render(
      <FormularioContextoDDA
        nivelEstresse={2}
        onNivelEstresseChange={vi.fn()}
        gatilhosAtivos={["som_alto", "vibracao"]}
        onToggleGatilho={onToggleGatilho}
        objetivoClinico="foco_atencional"
        onObjetivoClinicoChange={onObjetivoClinicoChange}
        gatilhosDisponiveis={["pressao_tempo", "som_alto"]}
        objetivosDisponiveis={["coordenacao_motora", "foco_atencional"]}
        nomeJogo="Toque no Alvo"
      />,
    );

    expect(screen.getByTestId("nota-capacidades-jogo").textContent).toContain(
      "Gatilhos e objetivos declarados pelo jogo Toque no Alvo. Mudam conforme o jogo escolhido.",
    );

    // Somente os 2 gatilhos informados aparecem (e na ordem do catálogo: Som Alto antes de Pressão de Tempo)
    const somAlto = screen.getByRole("button", { name: /Som Alto/i });
    const pressaoTempo = screen.getByRole("button", { name: /Pressão de Tempo/i });
    expect(somAlto).toBeDefined();
    expect(pressaoTempo).toBeDefined();
    expect(screen.queryByRole("button", { name: /Luz Intensa/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Vibração/i })).toBeNull();

    // Contador ignora "vibracao" porque não está disponível neste jogo
    expect(screen.getByTestId("contador-gatilhos-dda").textContent).toBe("1 selecionado(s)");

    // Somente os 2 objetivos informados aparecem, com value = código e na ordem do catálogo
    const select = screen.getByTestId("select-objetivo-clinico") as HTMLSelectElement;
    const valores = Array.from(select.options).map((opt) => opt.value);
    expect(valores).toEqual(["foco_atencional", "coordenacao_motora"]);

    fireEvent.change(select, { target: { value: "coordenacao_motora" } });
    expect(onObjetivoClinicoChange).toHaveBeenCalledWith("coordenacao_motora");

    fireEvent.click(pressaoTempo);
    expect(onToggleGatilho).toHaveBeenCalledWith("pressao_tempo");
  });

  it("mostra estado vazio quando o jogo não declara gatilhos ajustáveis e nota genérica sem nomeJogo", () => {
    render(
      <FormularioContextoDDA
        nivelEstresse={1}
        onNivelEstresseChange={vi.fn()}
        gatilhosAtivos={["som_alto"]}
        onToggleGatilho={vi.fn()}
        objetivoClinico="simulacao_rotina"
        onObjetivoClinicoChange={vi.fn()}
        gatilhosDisponiveis={[]}
        objetivosDisponiveis={["simulacao_rotina"]}
      />,
    );

    expect(screen.getByTestId("nota-capacidades-jogo").textContent).toContain(
      "Gatilhos e objetivos declarados pelo jogo selecionado. Mudam conforme o jogo escolhido.",
    );
    expect(screen.getByTestId("gatilhos-vazio-dda").textContent).toBe(
      "Este jogo não tem estímulos ajustáveis.",
    );
    expect(screen.queryByRole("button", { name: /Som Alto/i })).toBeNull();
    expect(screen.getByTestId("contador-gatilhos-dda").textContent).toBe("0 selecionado(s)");
  });

  it("exibe skeleton de gatilhos e objetivo enquanto carregandoCapacidades está ativo", () => {
    render(
      <FormularioContextoDDA
        nivelEstresse={1}
        onNivelEstresseChange={vi.fn()}
        gatilhosAtivos={[]}
        onToggleGatilho={vi.fn()}
        gatilhosDisponiveis={["som_alto"]}
        objetivosDisponiveis={["foco_atencional"]}
        carregandoCapacidades={true}
      />,
    );

    expect(screen.getByTestId("skeleton-gatilhos-dda")).toBeDefined();
    expect(screen.getByTestId("skeleton-objetivo-dda")).toBeDefined();
    expect(screen.queryByTestId("select-objetivo-clinico")).toBeNull();
  });
});
