import { describe, it, expect } from "vitest";
import type { MetricaManifesto } from "@/features/jogos/types/jogos.types";
import { montarSeriesSessao, type EventoBrutoSessao } from "../utils/seriesSessao";

const INICIO = "2026-12-02T14:00:00.000Z";

function isoApos(segundos: number): string {
  return new Date(Date.parse(INICIO) + segundos * 1000).toISOString();
}

describe("montarSeriesSessao", () => {
  it("monta série de linha para métrica numérica com X em segundos desde o início", () => {
    const manifesto: MetricaManifesto[] = [
      {
        id_metrica: "tempo_resposta",
        tipo_metrica: "numerica",
        unidade: "segundos",
        agregacao: "media",
        grafico_sessao: { tipo: "linha" },
      },
    ];

    const eventos: EventoBrutoSessao[] = [
      { data_hora: isoApos(25), id_metrica: "tempo_resposta", valor: 1.4 },
      { data_hora: isoApos(-5), id_metrica: "tempo_resposta", valor: 2.1 },
      { data_hora: isoApos(10), id_metrica: "tempo_resposta", valor: 1.8 },
    ];

    const [serie] = montarSeriesSessao(eventos, manifesto, INICIO);

    expect(serie.tipo).toBe("linha");
    if (serie.tipo === "linha") {
      expect(serie.pontos).toEqual([
        { segundo: 0, valor: 2.1, data_hora: isoApos(-5) },
        { segundo: 10, valor: 1.8, data_hora: isoApos(10) },
        { segundo: 25, valor: 1.4, data_hora: isoApos(25) },
      ]);
    }
  });

  it("agrega barras numéricas por soma, média e último, preenchendo janelas vazias com zero", () => {
    const manifesto: MetricaManifesto[] = [
      {
        id_metrica: "toques_fora_alvo",
        tipo_metrica: "numerica",
        agregacao: "soma",
        grafico_sessao: { tipo: "barras", janela_segundos: 60 },
      },
      {
        id_metrica: "latencia",
        tipo_metrica: "numerica",
        agregacao: "media",
        grafico_sessao: { tipo: "barras", janela_segundos: 30 },
      },
      {
        id_metrica: "nivel_atual",
        tipo_metrica: "numerica",
        agregacao: "ultimo",
        grafico_sessao: { tipo: "barras", janela_segundos: 60 },
      },
    ];

    const eventos: EventoBrutoSessao[] = [
      // Janela 0 (inclui evento antes do início -> janela 0)
      { data_hora: isoApos(-10), id_metrica: "toques_fora_alvo", valor: 2 },
      { data_hora: isoApos(15), id_metrica: "toques_fora_alvo", valor: 3 },
      // Janela 1 vazia -> deve aparecer com valor 0
      // Janela 2 (120s..180s)
      { data_hora: isoApos(130), id_metrica: "toques_fora_alvo", valor: 4 },

      // Média na janela 0 (0..30s) e janela 2 (60..90s)
      { data_hora: isoApos(5), id_metrica: "latencia", valor: 100 },
      { data_hora: isoApos(20), id_metrica: "latencia", valor: 200 },
      { data_hora: isoApos(65), id_metrica: "latencia", valor: 90 },

      // Último na janela 0
      { data_hora: isoApos(10), id_metrica: "nivel_atual", valor: 1 },
      { data_hora: isoApos(45), id_metrica: "nivel_atual", valor: 3 },
    ];

    const series = montarSeriesSessao(eventos, manifesto, INICIO);
    const [somaSerie, mediaSerie, ultimoSerie] = series;

    expect(somaSerie.tipo).toBe("barras");
    if (somaSerie.tipo === "barras" && somaSerie.modoBarras === "numerica") {
      expect(somaSerie.janela_segundos).toBe(60);
      expect(somaSerie.janelas).toEqual([
        { indice: 0, inicioSegundos: 0, fimSegundos: 60, valor: 5, contagem: 2 },
        { indice: 1, inicioSegundos: 60, fimSegundos: 120, valor: 0, contagem: 0 },
        { indice: 2, inicioSegundos: 120, fimSegundos: 180, valor: 4, contagem: 1 },
      ]);
    }

    expect(mediaSerie.tipo).toBe("barras");
    if (mediaSerie.tipo === "barras" && mediaSerie.modoBarras === "numerica") {
      expect(mediaSerie.janela_segundos).toBe(30);
      expect(mediaSerie.janelas).toEqual([
        { indice: 0, inicioSegundos: 0, fimSegundos: 30, valor: 150, contagem: 2 },
        { indice: 1, inicioSegundos: 30, fimSegundos: 60, valor: 0, contagem: 0 },
        { indice: 2, inicioSegundos: 60, fimSegundos: 90, valor: 90, contagem: 1 },
      ]);
    }

    expect(ultimoSerie.tipo).toBe("barras");
    if (ultimoSerie.tipo === "barras" && ultimoSerie.modoBarras === "numerica") {
      expect(ultimoSerie.janelas).toEqual([
        { indice: 0, inicioSegundos: 0, fimSegundos: 60, valor: 3, contagem: 2 },
      ]);
    }
  });

  it("monta barras categóricas empilhadas na ordem do manifesto com janelas intermediárias zeradas", () => {
    const manifesto: MetricaManifesto[] = [
      {
        id_metrica: "acerto",
        tipo_metrica: "categorica",
        valores: ["sim", "nao"],
        agregacao: "contagem_por_valor",
        valor_alvo: "sim",
        grafico_sessao: { tipo: "barras", janela_segundos: 60 },
      },
    ];

    const eventos: EventoBrutoSessao[] = [
      { data_hora: isoApos(5), id_metrica: "acerto", valor: "sim" },
      { data_hora: isoApos(12), id_metrica: "acerto", valor: "nao" },
      { data_hora: isoApos(20), id_metrica: "acerto", valor: "sim" },
      // Janela 1 (60..120s) vazia
      { data_hora: isoApos(125), id_metrica: "acerto", valor: "nao" },
    ];

    const [serie] = montarSeriesSessao(eventos, manifesto, INICIO);

    expect(serie.tipo).toBe("barras");
    if (serie.tipo === "barras" && serie.modoBarras === "categorica") {
      expect(serie.valores).toEqual(["sim", "nao"]);
      expect(serie.janela_segundos).toBe(60);
      expect(serie.janelas).toEqual([
        {
          indice: 0,
          inicioSegundos: 0,
          fimSegundos: 60,
          contagens: { sim: 2, nao: 1 },
          total: 3,
        },
        {
          indice: 1,
          inicioSegundos: 60,
          fimSegundos: 120,
          contagens: { sim: 0, nao: 0 },
          total: 0,
        },
        {
          indice: 2,
          inicioSegundos: 120,
          fimSegundos: 180,
          contagens: { sim: 0, nao: 1 },
          total: 1,
        },
      ]);
    }
  });

  it("aplica defaults quando grafico_sessao não está definido (numérica -> linha; categórica -> barras 60s)", () => {
    const manifesto: MetricaManifesto[] = [
      { id_metrica: "tempo_resposta", tipo_metrica: "numerica", unidade: "s" },
      { id_metrica: "acerto", tipo_metrica: "categorica", valores: ["sim", "nao"] },
    ];

    const eventos: EventoBrutoSessao[] = [
      { data_hora: isoApos(10), id_metrica: "tempo_resposta", valor: 1.5 },
      { data_hora: isoApos(15), id_metrica: "acerto", valor: "sim" },
    ];

    const [serieNum, serieCat] = montarSeriesSessao(eventos, manifesto, INICIO);

    expect(serieNum.tipo).toBe("linha");
    expect(serieCat.tipo).toBe("barras");
    if (serieCat.tipo === "barras") {
      expect(serieCat.janela_segundos).toBe(60);
    }
  });

  it("ignora eventos de métricas fora do manifesto e valores com tipo ou domínio inválido", () => {
    const manifesto: MetricaManifesto[] = [
      { id_metrica: "tempo_resposta", tipo_metrica: "numerica" },
      { id_metrica: "acerto", tipo_metrica: "categorica", valores: ["sim", "nao"] },
    ];

    const eventos: EventoBrutoSessao[] = [
      { data_hora: isoApos(5), id_metrica: "metrica_desconhecida", valor: 99 },
      { data_hora: isoApos(6), id_metrica: "tempo_resposta", valor: "texto_errado" },
      { data_hora: isoApos(7), id_metrica: "tempo_resposta", valor: Number.NaN },
      { data_hora: isoApos(8), id_metrica: "tempo_resposta", valor: 2.5 },
      { data_hora: isoApos(9), id_metrica: "acerto", valor: 123 },
      { data_hora: isoApos(10), id_metrica: "acerto", valor: "fora_do_dominio" },
      { data_hora: isoApos(11), id_metrica: "acerto", valor: "sim" },
    ];

    const [serieNum, serieCat] = montarSeriesSessao(eventos, manifesto, INICIO);

    expect(serieNum.tipo === "linha" && serieNum.pontos).toHaveLength(1);
    if (serieNum.tipo === "linha") {
      expect(serieNum.pontos[0].valor).toBe(2.5);
    }
    expect(serieCat.tipo === "barras" && serieCat.modoBarras === "categorica").toBe(true);
    if (serieCat.tipo === "barras" && serieCat.modoBarras === "categorica") {
      expect(serieCat.janelas).toHaveLength(1);
      expect(serieCat.janelas[0].contagens).toEqual({ sim: 1, nao: 0 });
    }
  });
});
