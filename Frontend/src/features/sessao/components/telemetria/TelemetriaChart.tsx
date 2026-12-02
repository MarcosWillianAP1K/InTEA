import React from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/shared/components/ui/card";
import type { PontoHistoricoTelemetria } from "../../types";
import { TrendingUp, Activity } from "lucide-react";

export interface TelemetriaChartProps {
  historico: PontoHistoricoTelemetria[];
  titulo?: string;
}

/**
 * Real-time vector SVG chart for continuous visualization of patient engagement and attention.
 * Renders dynamic curves strictly from received telemetry points without fabricated defaults.
 */
export const TelemetriaChart = React.memo(function TelemetriaChart({
  historico,
  titulo = "Evolução Contínua de Engajamento e Atenção",
}: TelemetriaChartProps) {
  const width = 600;
  const height = 180;
  const paddingX = 40;
  const paddingY = 25;

  if (historico.length === 0) {
    return (
      <Card
        data-testid="telemetria-chart-empty"
        className="rounded-2xl border border-border bg-card shadow-xs"
      >
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
            <Activity className="h-4 w-4 text-primary" aria-hidden="true" />
            {titulo}
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground">
            Acompanhamento temporal segundo a segundo
          </CardDescription>
        </CardHeader>
        <CardContent className="h-44 flex flex-col items-center justify-center text-center p-4">
          <p className="text-xs text-muted-foreground">
            Aguardando pontos de telemetria para traçar a curva de engajamento do paciente.
          </p>
        </CardContent>
      </Card>
    );
  }

  const pontos = historico.length === 1 ? [historico[0], historico[0]] : historico;
  const stepX = (width - paddingX * 2) / Math.max(1, pontos.length - 1);

  const getCoordinates = (value: number, index: number) => {
    const x = paddingX + index * stepX;
    const y = height - paddingY - (value / 100) * (height - paddingY * 2);
    return { x, y };
  };

  const construirCaminho = (campo: "engajamento" | "atencao"): string => {
    let iniciado = false;
    const segmentos: string[] = [];

    pontos.forEach((p, i) => {
      const val = p[campo];
      if (typeof val !== "number" || !Number.isFinite(val)) return;
      const { x, y } = getCoordinates(val, i);
      segmentos.push(`${iniciado ? "L" : "M"} ${x.toFixed(1)} ${y.toFixed(1)}`);
      iniciado = true;
    });

    return segmentos.join(" ");
  };

  const caminhoEngajamento = construirCaminho("engajamento");
  const caminhoAtencao = construirCaminho("atencao");

  const indicesEngajamento = pontos
    .map((p, i) => (typeof p.engajamento === "number" ? i : -1))
    .filter((i) => i >= 0);

  let areaEngajamento = "";
  if (indicesEngajamento.length > 0 && caminhoEngajamento) {
    const primeiroIdx = indicesEngajamento[0];
    const ultimoIdx = indicesEngajamento[indicesEngajamento.length - 1];
    const primeiraCoord = getCoordinates(pontos[primeiroIdx].engajamento as number, primeiroIdx);
    const ultimaCoord = getCoordinates(pontos[ultimoIdx].engajamento as number, ultimoIdx);
    areaEngajamento = `${caminhoEngajamento} L ${ultimaCoord.x} ${height - paddingY} L ${primeiraCoord.x} ${height - paddingY} Z`;
  }

  const ultimoEngajamento = [...historico]
    .reverse()
    .find((p) => typeof p.engajamento === "number")?.engajamento ?? null;

  const ultimaAtencao = [...historico]
    .reverse()
    .find((p) => typeof p.atencao === "number")?.atencao ?? null;

  return (
    <Card
      data-testid="telemetria-chart-container"
      className="rounded-2xl border border-border bg-card shadow-xs"
    >
      <CardHeader className="pb-2 flex flex-row items-center justify-between">
        <div>
          <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-primary" aria-hidden="true" />
            {titulo}
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground">
            Acompanhamento temporal em tempo real
          </CardDescription>
        </div>

        {/* Legenda */}
        <div className="flex items-center gap-4 text-xs tabular-nums">
          <div className="flex items-center gap-1.5 font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-primary inline-block" />
            <span>
              Engajamento ({ultimoEngajamento !== null ? `${ultimoEngajamento}%` : "—"})
            </span>
          </div>
          <div className="flex items-center gap-1.5 font-medium text-muted-foreground">
            <span className="w-2.5 h-2.5 rounded-full bg-violet-500 inline-block" />
            <span>
              Atenção ({ultimaAtencao !== null ? `${ultimaAtencao}%` : "—"})
            </span>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-4 pt-1">
        <div className="w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-44 select-none"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="engajamentoGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-primary)" stopOpacity="0.3" />
                <stop offset="100%" stopColor="var(--color-primary)" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Linhas de grade de referência (25%, 50%, 75%, 100%) */}
            {[25, 50, 75, 100].map((level) => {
              const y = height - paddingY - (level / 100) * (height - paddingY * 2);
              return (
                <g key={level}>
                  <line
                    x1={paddingX}
                    y1={y}
                    x2={width - paddingX}
                    y2={y}
                    stroke="currentColor"
                    className="text-border/60"
                    strokeDasharray="3 3"
                    strokeWidth="1"
                  />
                  <text
                    x={paddingX - 8}
                    y={y + 3}
                    textAnchor="end"
                    className="fill-muted-foreground text-xs font-mono"
                  >
                    {level}%
                  </text>
                </g>
              );
            })}

            {areaEngajamento && <path d={areaEngajamento} fill="url(#engajamentoGrad)" />}

            {caminhoAtencao && (
              <path
                d={caminhoAtencao}
                fill="none"
                stroke="#8b5cf6"
                strokeWidth="2"
                strokeDasharray="4 4"
              />
            )}

            {caminhoEngajamento && (
              <path
                d={caminhoEngajamento}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                className="text-primary"
              />
            )}

            {/* Marcadores de tempo no eixo X */}
            {pontos.map((p, i) => {
              if (i === 0 || i === pontos.length - 1 || i % Math.ceil(pontos.length / 4) === 0) {
                const { x } = getCoordinates(0, i);
                return (
                  <text
                    key={i}
                    x={x}
                    y={height - 8}
                    textAnchor="middle"
                    className="fill-muted-foreground text-xs font-mono"
                  >
                    {p.tempoFormatado}
                  </text>
                );
              }
              return null;
            })}
          </svg>
        </div>
      </CardContent>
    </Card>
  );
});
