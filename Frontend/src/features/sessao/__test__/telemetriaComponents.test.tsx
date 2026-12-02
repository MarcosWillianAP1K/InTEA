import { describe, it, expect } from "vitest";
import { render, screen, renderHook, act } from "@testing-library/react";
import { TelemetriaCards } from "../components/telemetria/TelemetriaCards";
import { TelemetriaChart } from "../components/telemetria/TelemetriaChart";
import { TabletDiagnosticCard } from "../components/telemetria/TabletDiagnosticCard";
import { useLiveTelemetry } from "../hooks/useLiveTelemetry";
import type { MetricaManifesto } from "@/features/jogos/types/jogos.types";
import type { MetricasTelemetria, PontoHistoricoTelemetria } from "../types";

describe("Testes de Componentes e Hook de Telemetria", () => {
  describe("TelemetriaCards", () => {
    it("deve renderizar empty state quando não houver eventos de telemetria", () => {
      const metricasVazias: MetricasTelemetria = {
        acertos: 0,
        erros: 0,
        tempoMedioRespostaMs: 0,
        nivelEngajamento: null,
        nivelAtencao: null,
        nivelEstresseAtual: null,
        totalEventos: 0,
      };

      render(<TelemetriaCards metricas={metricasVazias} />);

      expect(screen.getByTestId("telemetria-empty-state")).toBeDefined();
      expect(screen.getByText("Aguardando telemetria em tempo real")).toBeDefined();
    });

    it("deve exibir valores corretos de acertos, erros, tempo de reação e engajamento", () => {
      const metricasPreenchidas: MetricasTelemetria = {
        acertos: 14,
        erros: 2,
        tempoMedioRespostaMs: 1450,
        nivelEngajamento: 92,
        nivelAtencao: 88,
        nivelEstresseAtual: 2,
        totalEventos: 16,
      };

      render(<TelemetriaCards metricas={metricasPreenchidas} />);

      expect(screen.getByTestId("card-acertos-valor").textContent).toBe("14");
      expect(screen.getByTestId("card-erros-valor").textContent).toBe("2");
      expect(screen.getByTestId("card-tempo-resposta-valor").textContent).toContain("1.45s");
      expect(screen.getByTestId("card-engajamento-valor").textContent).toBe("92%");
      expect(screen.getByText(/Atenção: 88%/)).toBeDefined();
    });

    it("deve exibir '—' quando engajamento e atenção não foram recebidos", () => {
      const metricasSemEngajamento: MetricasTelemetria = {
        acertos: 3,
        erros: 0,
        tempoMedioRespostaMs: 500,
        nivelEngajamento: null,
        nivelAtencao: null,
        nivelEstresseAtual: null,
        totalEventos: 3,
      };

      render(<TelemetriaCards metricas={metricasSemEngajamento} />);

      expect(screen.getByTestId("card-engajamento-valor").textContent).toBe("—");
      expect(screen.getByText(/Atenção:\s*—/)).toBeDefined();
    });
  });

  describe("TelemetriaChart", () => {
    it("deve renderizar placeholder amigável se o histórico de pontos estiver vazio", () => {
      render(<TelemetriaChart historico={[]} />);
      expect(screen.getByTestId("telemetria-chart-empty")).toBeDefined();
    });

    it("deve renderizar gráfico vetorial SVG com múltiplos pontos temporais", () => {
      const historicoMock: PontoHistoricoTelemetria[] = [
        { tempoFormatado: "00:01", segundo: 1, atencao: 80, engajamento: 85, estresse: 1 },
        { tempoFormatado: "00:02", segundo: 2, atencao: 85, engajamento: 90, estresse: 1 },
        { tempoFormatado: "00:03", segundo: 3, atencao: 75, engajamento: 88, estresse: 2 },
      ];

      render(<TelemetriaChart historico={historicoMock} />);
      expect(screen.getByTestId("telemetria-chart-container")).toBeDefined();
      expect(screen.getByText(/Engajamento \(88%\)/)).toBeDefined();
      expect(screen.getByText(/Atenção \(75%\)/)).toBeDefined();
    });
  });

  describe("TabletDiagnosticCard", () => {
    it("deve exibir '—' quando latência, bateria e sinal não forem informados (sem valores inventados)", () => {
      render(<TabletDiagnosticCard isConectado={true} />);

      expect(screen.getByTestId("valor-latencia").textContent).toBe("—");
      expect(screen.getByTestId("badge-latencia").textContent).toBe("—");
      expect(screen.getByTestId("valor-bateria").textContent).toBe("—");
      expect(screen.getByTestId("valor-sinal").textContent).toBe("—");
    });

    it("deve renderizar latência em verde quando < 100ms", () => {
      render(
        <TabletDiagnosticCard
          latenciaMs={45}
          bateria={85}
          qualidadeSinal="excelente"
          isConectado={true}
        />
      );

      expect(screen.getByTestId("valor-latencia").textContent).toBe("45 ms");
      const badgeLatencia = screen.getByTestId("badge-latencia");
      expect(badgeLatencia.textContent).toBe("Excelente");
      expect(badgeLatencia.className).toContain("text-emerald-600");
    });

    it("deve renderizar latência em amarelo quando entre 100ms e 300ms", () => {
      render(
        <TabletDiagnosticCard
          latenciaMs={180}
          bateria={50}
          qualidadeSinal="bom"
          isConectado={true}
        />
      );

      const badgeLatencia = screen.getByTestId("badge-latencia");
      expect(badgeLatencia.textContent).toContain("Atenção");
      expect(badgeLatencia.className).toContain("text-amber-600");
    });

    it("deve renderizar latência em vermelho quando > 300ms", () => {
      render(
        <TabletDiagnosticCard
          latenciaMs={420}
          bateria={25}
          qualidadeSinal="fraco"
          isConectado={true}
        />
      );

      const badgeLatencia = screen.getByTestId("badge-latencia");
      expect(badgeLatencia.textContent).toContain("Instável");
      expect(badgeLatencia.className).toContain("text-rose-600");
    });

    it("deve renderizar alerta visual proeminente quando desconectado", () => {
      render(
        <TabletDiagnosticCard
          latenciaMs={0}
          bateria={0}
          isConectado={false}
        />
      );

      expect(screen.getByTestId("alerta-desconexao-tablet")).toBeDefined();
      expect(screen.getByText("Atenção: Comunicação interrompida com o tablet!")).toBeDefined();
    });
  });

  describe("Hook useLiveTelemetry (Contrato 3 e eixo X por tempo real)", () => {
    it("deve iniciar sem valores inventados e ler exclusivamente dados.id_metrica e dados.valor", () => {
      const { result } = renderHook(() =>
        useLiveTelemetry({
          habilitado: false,
          inicioSessaoIso: "2026-11-28T19:00:00.000Z",
        })
      );

      expect(result.current.metricas.nivelEngajamento).toBeNull();
      expect(result.current.metricas.nivelAtencao).toBeNull();
      expect(result.current.metricas.nivelEstresseAtual).toBeNull();

      act(() => {
        result.current.processarEvento({
          data_hora: "2026-11-28T19:00:15.000Z",
          tipo_evento: "metrica",
          dados: {
            id_metrica: "acerto",
            valor: true,
            // Campos legados devem ser ignorados
            atencao: 99,
            engajamento: 99,
            estresse: 5,
          },
        });
      });

      expect(result.current.metricas.acertos).toBe(1);
      expect(result.current.metricas.nivelAtencao).toBeNull();
      expect(result.current.metricas.nivelEngajamento).toBeNull();
      expect(result.current.metricas.nivelEstresseAtual).toBeNull();
      expect(result.current.historico[0].segundo).toBe(15);
      expect(result.current.historico[0].tempoFormatado).toBe("00:15");
      expect(result.current.historico[0].atencao).toBeNull();
      expect(result.current.historico[0].engajamento).toBeNull();
      expect(result.current.historico[0].estresse).toBeNull();
    });

    it("deve contar acerto categórico 'sim'/'nao' (manifesto do Toque no Alvo)", () => {
      const { result } = renderHook(() =>
        useLiveTelemetry({ habilitado: false, inicioSessaoIso: "2026-11-28T19:00:00.000Z" })
      );

      act(() => {
        for (const valor of ["sim", "nao", "nao"]) {
          result.current.processarEvento({
            data_hora: "2026-11-28T19:00:05.000Z",
            tipo_evento: "interacao_paciente",
            dados: { id_metrica: "acerto", valor },
          });
        }
      });

      expect(result.current.metricas.acertos).toBe(1);
      expect(result.current.metricas.erros).toBe(2);
    });

    it("deve calcular eixo X pelo tempo real e média de tempo de resposta de forma pura", () => {
      const { result } = renderHook(() =>
        useLiveTelemetry({
          habilitado: false,
          inicioSessaoIso: "2026-11-28T19:00:00.000Z",
        })
      );

      act(() => {
        result.current.processarEvento({
          data_hora: "2026-11-28T19:00:10.000Z",
          tipo_evento: "metrica",
          dados: { id_metrica: "tempo_resposta_ms", valor: 1000 },
        });
        result.current.processarEvento({
          data_hora: "2026-11-28T19:01:05.000Z",
          tipo_evento: "metrica",
          dados: { id_metrica: "tempo_resposta_ms", valor: 2000 },
        });
        result.current.processarEvento({
          data_hora: "2026-11-28T19:01:20.000Z",
          tipo_evento: "metrica",
          dados: { id_metrica: "engajamento", valor: 77 },
        });
      });

      expect(result.current.metricas.tempoMedioRespostaMs).toBe(1500);
      expect(result.current.metricas.nivelEngajamento).toBe(77);
      expect(result.current.historico.map((p) => p.tempoFormatado)).toEqual([
        "00:10",
        "01:05",
        "01:20",
      ]);
      expect(result.current.historico.map((p) => p.segundo)).toEqual([10, 65, 80]);
    });

    it("deve classificar acertos, erros e tempo em segundos pelo manifesto sem depender de heurística", () => {
      const metricasManifesto: MetricaManifesto[] = [
        {
          id_metrica: "tempo_resposta",
          tipo_metrica: "numerica",
          unidade: "segundos",
          agregacao: "media",
        },
        {
          id_metrica: "acerto",
          tipo_metrica: "categorica",
          valores: ["sim", "nao"],
          agregacao: "contagem_por_valor",
          valor_alvo: "sim",
        },
      ];

      const { result } = renderHook(() =>
        useLiveTelemetry({
          habilitado: false,
          inicioSessaoIso: "2026-11-28T19:00:00.000Z",
          metricasManifesto,
        })
      );

      act(() => {
        result.current.processarEvento({
          data_hora: "2026-11-28T19:00:05.000Z",
          tipo_evento: "interacao_paciente",
          dados: { id_metrica: "acerto", valor: "sim" },
        });
        result.current.processarEvento({
          data_hora: "2026-11-28T19:00:06.000Z",
          tipo_evento: "interacao_paciente",
          dados: { id_metrica: "acerto", valor: "nao" },
        });
        result.current.processarEvento({
          data_hora: "2026-11-28T19:00:07.000Z",
          tipo_evento: "interacao_paciente",
          dados: { id_metrica: "acerto", valor: "invalido" },
        });
        result.current.processarEvento({
          data_hora: "2026-11-28T19:00:08.000Z",
          tipo_evento: "metrica",
          dados: { id_metrica: "tempo_resposta", valor: 1.5 },
        });
        result.current.processarEvento({
          data_hora: "2026-11-28T19:00:09.000Z",
          tipo_evento: "metrica",
          dados: { id_metrica: "tempo_resposta", valor: 120 },
        });
      });

      expect(result.current.metricas.acertos).toBe(1);
      expect(result.current.metricas.erros).toBe(1);
      // (1.5 * 1000 + 120 * 1000) / 2 = 60750 ms (sem heurística valor > 100)
      expect(result.current.metricas.tempoMedioRespostaMs).toBe(60750);
    });

    it("deve reconhecer métrica com nome arbitrário (alvo_atingido) guiado apenas pelo manifesto", () => {
      const metricasManifesto: MetricaManifesto[] = [
        {
          id_metrica: "alvo_atingido",
          tipo_metrica: "categorica",
          valores: ["atingiu", "errou"],
          agregacao: "contagem_por_valor",
          valor_alvo: "atingiu",
        },
        {
          id_metrica: "latencia_toque",
          tipo_metrica: "numerica",
          unidade: "ms",
          agregacao: "media",
        },
      ];

      const { result } = renderHook(() =>
        useLiveTelemetry({
          habilitado: false,
          inicioSessaoIso: "2026-11-28T19:00:00.000Z",
          metricasManifesto,
        })
      );

      act(() => {
        result.current.processarEvento({
          data_hora: "2026-11-28T19:00:02.000Z",
          tipo_evento: "interacao_paciente",
          dados: { id_metrica: "alvo_atingido", valor: "atingiu" },
        });
        result.current.processarEvento({
          data_hora: "2026-11-28T19:00:04.000Z",
          tipo_evento: "interacao_paciente",
          dados: { id_metrica: "alvo_atingido", valor: "atingiu" },
        });
        result.current.processarEvento({
          data_hora: "2026-11-28T19:00:06.000Z",
          tipo_evento: "interacao_paciente",
          dados: { id_metrica: "alvo_atingido", valor: "errou" },
        });
        // Nome antigo não deve ser contado quando o manifesto define outra métrica
        result.current.processarEvento({
          data_hora: "2026-11-28T19:00:07.000Z",
          tipo_evento: "interacao_paciente",
          dados: { id_metrica: "acerto", valor: "sim" },
        });
        // Valor < 100 em ms não deve ser multiplicado por 1000
        result.current.processarEvento({
          data_hora: "2026-11-28T19:00:08.000Z",
          tipo_evento: "metrica",
          dados: { id_metrica: "latencia_toque", valor: 80 },
        });
      });

      expect(result.current.metricas.acertos).toBe(2);
      expect(result.current.metricas.erros).toBe(1);
      expect(result.current.metricas.tempoMedioRespostaMs).toBe(80);
      expect(result.current.eventosBrutos).toHaveLength(5);
      expect(result.current.eventosBrutos[0]).toEqual({
        data_hora: "2026-11-28T19:00:02.000Z",
        id_metrica: "alvo_atingido",
        valor: "atingiu",
      });
    });
  });
});
