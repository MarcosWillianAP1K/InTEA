import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import type { MetricaManifesto } from "@/features/jogos/types/jogos.types";
import { montarSeriesSessao, type EventoBrutoSessao } from "../utils/seriesSessao";
import { GraficosSessaoAtual } from "../components/GraficosSessaoAtual";

const INICIO = "2026-12-02T14:00:00.000Z";
const isoApos = (s: number) => new Date(Date.parse(INICIO) + s * 1000).toISOString();

const MANIFESTO_TOQUE_NO_ALVO: MetricaManifesto[] = [
  {
    id_metrica: "tempo_resposta",
    tipo_metrica: "numerica",
    unidade: "segundos",
    agregacao: "media",
    grafico_sessao: { tipo: "linha" },
  },
  {
    id_metrica: "acerto",
    tipo_metrica: "categorica",
    valores: ["sim", "nao"],
    agregacao: "contagem_por_valor",
    valor_alvo: "sim",
    grafico_sessao: { tipo: "barras", janela_segundos: 60 },
  },
  {
    id_metrica: "toques_fora_alvo",
    tipo_metrica: "numerica",
    unidade: "contagem_por_janela",
    agregacao: "soma",
    grafico_sessao: { tipo: "barras", janela_segundos: 60 },
  },
];

describe("GraficosSessaoAtual", () => {
  it("renderiza skeleton quando isLoading é true", () => {
    render(<GraficosSessaoAtual series={[]} isLoading={true} />);
    expect(screen.getByTestId("graficos-sessao-skeleton")).toBeDefined();
  });

  it("renderiza estado vazio 'Aguardando dados do jogo' sem eventos", () => {
    const seriesVazias = montarSeriesSessao([], MANIFESTO_TOQUE_NO_ALVO, INICIO);
    render(<GraficosSessaoAtual series={seriesVazias} />);
    expect(screen.getByTestId("graficos-sessao-empty")).toBeDefined();
    expect(screen.getByText("Aguardando dados do jogo")).toBeDefined();
  });

  it("renderiza cartões de linha, barras empilhadas com legenda e barras numéricas com eixo X em mm:ss", () => {
    const eventos: EventoBrutoSessao[] = [
      { data_hora: isoApos(12), id_metrica: "tempo_resposta", valor: 1.2 },
      { data_hora: isoApos(75), id_metrica: "tempo_resposta", valor: 0.8 },
      { data_hora: isoApos(15), id_metrica: "acerto", valor: "sim" },
      { data_hora: isoApos(25), id_metrica: "acerto", valor: "nao" },
      { data_hora: isoApos(70), id_metrica: "acerto", valor: "sim" },
      { data_hora: isoApos(20), id_metrica: "toques_fora_alvo", valor: 3 },
    ];

    const series = montarSeriesSessao(eventos, MANIFESTO_TOQUE_NO_ALVO, INICIO);
    render(<GraficosSessaoAtual series={series} />);

    expect(screen.getByTestId("graficos-sessao-atual")).toBeDefined();
    expect(screen.getByTestId("grafico-sessao-tempo_resposta")).toBeDefined();
    expect(screen.getByTestId("grafico-sessao-acerto")).toBeDefined();
    expect(screen.getByTestId("grafico-sessao-toques_fora_alvo")).toBeDefined();

    // Eixo X em mm:ss
    expect(screen.getAllByText("00:12").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("01:15").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("00:00").length).toBeGreaterThanOrEqual(1);

    // Legenda com texto e contagem nas barras empilhadas + acessibilidade
    const cardAcerto = screen.getByTestId("grafico-sessao-acerto");
    expect(cardAcerto.textContent).toContain("sim");
    expect(cardAcerto.textContent).toContain("(2)");
    expect(cardAcerto.textContent).toContain("nao");
    expect(cardAcerto.textContent).toContain("(1)");
    expect(cardAcerto.textContent).toContain("Total: 3");

    const svgAcerto = screen.getByTestId("svg-sessao-acerto");
    expect(svgAcerto.getAttribute("role")).toBe("img");
    expect(svgAcerto.getAttribute("aria-label")).toContain("Total: 3");
  });

  it("seleciona por clique (não por hover), com o último ponto já selecionado e um contorno no item", () => {
    const eventos: EventoBrutoSessao[] = [
      { data_hora: isoApos(10), id_metrica: "tempo_resposta", valor: 1.5 },
      { data_hora: isoApos(20), id_metrica: "tempo_resposta", valor: 0.7 },
    ];
    const series = montarSeriesSessao(eventos, MANIFESTO_TOQUE_NO_ALVO.slice(0, 1), INICIO);
    render(<GraficosSessaoAtual series={series} />);

    const primeiro = screen.getByRole("button", { name: /em 00:10/ });
    const ultimo = screen.getByRole("button", { name: /em 00:20/ });

    // Sem clique, o painel já mostra o último ponto e só ele tem contorno
    expect(ultimo.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getAllByTestId("selecao-tempo_resposta")).toHaveLength(1);
    expect(screen.getAllByText("0.7s").length).toBeGreaterThan(0);

    fireEvent.mouseEnter(primeiro);
    expect(primeiro.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(primeiro);
    expect(primeiro.getAttribute("aria-pressed")).toBe("true");
    expect(ultimo.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getAllByText("1.5s").length).toBeGreaterThan(0);

    fireEvent.keyDown(ultimo, { key: "Enter" });
    expect(ultimo.getAttribute("aria-pressed")).toBe("true");
  });
});
