import * as React from "react";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { Badge } from "@/shared/components/ui/badge";
import { BarChart3 } from "lucide-react";
import type { SerieMetricaJogo, PontoSerieMetrica } from "../types/historico.types";

export interface GraficoBarrasCategoricoProps {
  serie: SerieMetricaJogo;
  titulo?: string;
  isLoading?: boolean;
  className?: string;
}

// Cores temáticas para categorias/níveis
const CORES_CATEGORIAS = [
  "#3b82f6", // Azul
  "#10b981", // Esmeralda
  "#f59e0b", // Âmbar
  "#8b5cf6", // Violeta
  "#ec4899", // Rosa
  "#06b6d4", // Ciano
];

const MAPA_NOMES_METRICAS: Record<string, string> = {
  tempo_resposta: "Tempo de Resposta",
  tempo_reacao: "Tempo de Reação",
  precisao: "Precisão de Acertos",
  taxa_acerto: "Taxa de Acerto",
  acertos: "Total de Acertos",
  erros: "Total de Erros",
  estabilidade_emocional: "Estabilidade Emocional",
  estabilidade_foco: "Regularidade de Interação",
  nivel_frustracao: "Nível de Frustração",
  tolerancia_frustracao: "Tolerância à Frustração",
  latencia_foco_ms: "Latência de Foco",
  engajamento: "Nível de Engajamento",
};

function formatarNomeMetricaLegivel(idOuNome?: string): string {
  if (!idOuNome) return "Métrica";
  const chave = idOuNome.trim().toLowerCase();
  if (MAPA_NOMES_METRICAS[chave]) {
    return MAPA_NOMES_METRICAS[chave];
  }
  if (!idOuNome.includes("_")) return idOuNome;
  return idOuNome
    .replace(/_/g, " ")
    .replace(/\b\w/g, (l) => l.toUpperCase());
}

function formatarDataPonto(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

/**
 * Renders a categorical bar chart for longitudinal ordinal or categorical game metrics.
 *
 * @param props - Metric series data, optional title, loading flag, and CSS classes.
 * @returns Rendered categorical bar chart card.
 */
export function GraficoBarrasCategorico({
  serie,
  titulo,
  isLoading = false,
  className = "",
}: GraficoBarrasCategoricoProps) {
  const [pontoAtivo, setPontoAtivo] = React.useState<PontoSerieMetrica | null>(null);

  const pontosValidos = React.useMemo(
    () => (serie.pontos || []).filter((p) => p.valor !== null && p.valor !== undefined),
    [serie.pontos]
  );

  // Identificação das categorias (do manifesto ou deduzidas da série)
  const categorias = React.useMemo(() => {
    if (serie.valores && serie.valores.length > 0) {
      return serie.valores;
    }
    const unicas = Array.from(new Set(pontosValidos.map((p) => String(p.valor))));
    return unicas.length > 0 ? unicas : ["Padrão"];
  }, [serie.valores, pontosValidos]);

  // Distribuição agregada por categoria
  const distribuicao = React.useMemo(() => {
    const mapa: Record<string, number> = {};
    categorias.forEach((c) => {
      mapa[c] = 0;
    });
    pontosValidos.forEach((p) => {
      const v = String(p.valor);
      mapa[v] = (mapa[v] || 0) + 1;
    });
    return mapa;
  }, [categorias, pontosValidos]);

  // 1. Loading State (Zero CLS)
  if (isLoading) {
    return (
      <div
        data-testid="grafico-barras-skeleton"
        className={`rounded-2xl border border-border bg-card p-5 shadow-xs flex flex-col gap-4 h-72 ${className}`}
      >
        <div className="flex items-center justify-between">
          <Skeleton className="h-4 w-44 rounded-md" />
          <Skeleton className="h-5 w-24 rounded-full" />
        </div>
        <div className="flex-1 w-full flex items-end gap-3 pt-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton
              key={`bar-skel-${i}`}
              className="flex-1 rounded-t-lg"
              style={{ height: `${20 + i * 15}%` }}
            />
          ))}
        </div>
        <div className="flex justify-between pt-1">
          <Skeleton className="h-3 w-20 rounded-md" />
          <Skeleton className="h-3 w-20 rounded-md" />
        </div>
      </div>
    );
  }

  const nomeExibicao = formatarNomeMetricaLegivel(
    titulo || serie.nome_metrica || serie.id_metrica
  );

  // 2. Empty State
  if (pontosValidos.length === 0) {
    return (
      <div
        data-testid="grafico-barras-empty"
        className={`rounded-2xl border border-dashed border-border/80 bg-muted/15 p-6 text-center flex flex-col items-center justify-center gap-2 h-72 ${className}`}
      >
        <div className="p-2.5 rounded-full bg-primary/10 text-primary">
          <BarChart3 className="h-5 w-5" />
        </div>
        <h4 className="text-sm font-semibold text-foreground">
          Sem Dados Categóricos Registrados
        </h4>
        <p className="text-xs text-muted-foreground max-w-sm">
          A métrica &ldquo;{nomeExibicao}&rdquo; ainda não possui registros para traçar a evolução categórica.
        </p>
      </div>
    );
  }

  // Dimensões do SVG
  const svgWidth = 680;
  const svgHeight = 230;
  const padLeft = 80;
  const padRight = 30;
  const padTop = 30;
  const padBottom = 40;

  const chartWidth = svgWidth - padLeft - padRight;
  const chartHeight = svgHeight - padTop - padBottom;

  const totalBarras = pontosValidos.length;
  const barSlotWidth = chartWidth / totalBarras;
  const barWidth = Math.min(48, Math.max(16, barSlotWidth * 0.55));

  const totalNiveis = Math.max(1, categorias.length);

  const isOrdinal = serie.tipo_metrica === "ordinal";

  const maxFreq = Math.max(1, ...Object.values(distribuicao));
  const ticksFrequencia = (() => {
    if (maxFreq <= 4) {
      return Array.from({ length: maxFreq + 1 }, (_, i) => i);
    }
    const passo = Math.ceil(maxFreq / 4);
    const ticks: number[] = [];
    for (let v = 0; v < maxFreq; v += passo) {
      ticks.push(v);
    }
    ticks.push(maxFreq);
    return ticks;
  })();
  const topoFrequencia = ticksFrequencia[ticksFrequencia.length - 1] || 1;

  return (
    <div
      data-testid={`grafico-barras-${serie.id_metrica}`}
      className={`rounded-2xl border border-border bg-card p-5 shadow-xs flex flex-col justify-between gap-3 ${className}`}
    >
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-border/40 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-bold text-foreground">{nomeExibicao}</h4>
            <Badge variant="outline" className="text-2xs font-medium text-muted-foreground">
              {isOrdinal ? "Ordinal" : "Categórica"}
            </Badge>
          </div>
          {serie.descricao && (
            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
              {serie.descricao}
            </p>
          )}
        </div>

        {/* Mini Legenda de Categorias */}
        <div className="flex flex-wrap items-center gap-2">
          {categorias.slice(0, 4).map((cat, idx) => (
            <div key={`legenda-${cat}`} className="flex items-center gap-1 text-2xs text-muted-foreground">
              <span
                className="h-2 w-2 rounded-full inline-block"
                style={{ backgroundColor: CORES_CATEGORIAS[idx % CORES_CATEGORIAS.length] }}
              />
              <span>{cat}</span>
              <span className="font-semibold text-foreground">({distribuicao[cat] || 0})</span>
            </div>
          ))}
        </div>
      </div>

      {/* SVG de Barras Verticais */}
      <div className="w-full overflow-x-auto relative">
        <svg
          data-testid="grafico-barras-svg"
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto min-w-135 select-none"
          role="img"
          aria-label={`Gráfico de barras categórico da métrica ${nomeExibicao}`}
        >
          <title>{`Gráfico categórico de ${nomeExibicao}`}</title>
          <desc>
            {`Distribuição por sessão das categorias: ${categorias.join(", ")}.`}
          </desc>

          {/* Linhas de Grade no Eixo Y: categorias para ordinal; escala numérica de contagem para categórica */}
          {isOrdinal
            ? categorias.map((cat, idx) => {
                const nivelIndex = idx + 1; // 1-indexed
                const y = padTop + chartHeight - (nivelIndex / totalNiveis) * chartHeight;

                return (
                  <g key={`grid-cat-${cat}`}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={svgWidth - padRight}
                      y2={y}
                      stroke="currentColor"
                      className="text-border/60"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    <text
                      x={padLeft - 10}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-muted-foreground text-2xs select-none font-medium max-w-20"
                    >
                      {cat}
                    </text>
                  </g>
                );
              })
            : ticksFrequencia.map((tick) => {
                const y = padTop + chartHeight - (tick / topoFrequencia) * chartHeight;

                return (
                  <g key={`grid-freq-${tick}`}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={svgWidth - padRight}
                      y2={y}
                      stroke="currentColor"
                      className="text-border/60"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    <text
                      x={padLeft - 10}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-muted-foreground text-2xs font-mono select-none"
                    >
                      {tick}
                    </text>
                  </g>
                );
              })}

          {/* Linha de Base (Eixo X) */}
          <line
            x1={padLeft}
            y1={padTop + chartHeight}
            x2={svgWidth - padRight}
            y2={padTop + chartHeight}
            stroke="currentColor"
            className="text-border"
            strokeWidth="1.5"
          />

          {/* Renderização Condicional: Ordinal (por Sessão) vs Categórica Pura (Distribuição de Frequência) */}
          {isOrdinal
            ? pontosValidos.map((ponto, idx) => {
                const valorStr = String(ponto.valor);
                const catIndex = categorias.indexOf(valorStr);
                const nivel = catIndex >= 0 ? catIndex + 1 : 1;
                const barHeight = (nivel / totalNiveis) * chartHeight;

                const xCenter = padLeft + idx * barSlotWidth + barSlotWidth / 2;
                const x = xCenter - barWidth / 2;
                const y = padTop + chartHeight - barHeight;

                const cor =
                  catIndex >= 0
                    ? CORES_CATEGORIAS[catIndex % CORES_CATEGORIAS.length]
                    : "#6b7280";

                const isHovered = pontoAtivo?.sessao_id === ponto.sessao_id;
                const rotuloData =
                  ponto.rotulo || formatarDataPonto(ponto.data_hora) || `S${idx + 1}`;

                return (
                  <g key={`barra-ordinal-${idx}`}>
                    {/* Data no Eixo X */}
                    <text
                      x={xCenter}
                      y={padTop + chartHeight + 18}
                      textAnchor="middle"
                      className="fill-muted-foreground text-2xs font-medium select-none"
                    >
                      {rotuloData}
                    </text>

                    {/* Valor exibido acima da barra */}
                    <text
                      x={xCenter}
                      y={y - 6}
                      textAnchor="middle"
                      className="fill-foreground text-[10px] font-bold select-none"
                    >
                      {valorStr}
                    </text>

                    <rect
                      data-testid={`barra-svg-${idx}`}
                      x={x}
                      y={y}
                      width={barWidth}
                      height={barHeight}
                      rx="4"
                      fill={cor}
                      opacity={isHovered ? 1 : 0.85}
                      className="transition-all duration-150"
                    />

                    <rect
                      data-testid={`hitbox-barra-${idx}`}
                      x={xCenter - 22}
                      y={y - 10}
                      width="44"
                      height={Math.max(44, barHeight + 20)}
                      fill="transparent"
                      className="cursor-pointer"
                      tabIndex={0}
                      role="button"
                      aria-label={`${ponto.rotulo || formatarDataPonto(ponto.data_hora) || `Sessão ${idx + 1}`}: ${valorStr}`}
                      onMouseEnter={() => setPontoAtivo(ponto)}
                      onMouseLeave={() => setPontoAtivo(null)}
                      onFocus={() => setPontoAtivo(ponto)}
                      onBlur={() => setPontoAtivo(null)}
                    />
                  </g>
                );
              })
            : categorias.map((cat, idx) => {
                const freq = distribuicao[cat] || 0;
                const barHeight =
                  freq > 0 ? Math.max(4, (freq / topoFrequencia) * chartHeight) : 0;

                const slotWidth = chartWidth / categorias.length;
                const catBarWidth = Math.min(56, Math.max(20, slotWidth * 0.55));
                const xCenter = padLeft + idx * slotWidth + slotWidth / 2;
                const x = xCenter - catBarWidth / 2;
                const y = padTop + chartHeight - barHeight;
                const cor = CORES_CATEGORIAS[idx % CORES_CATEGORIAS.length];

                const pontoCat: PontoSerieMetrica = {
                  sessao_id: `cat-${idx}`,
                  data_hora: "",
                  valor: cat,
                  rotulo: `${cat} (${freq} ${freq === 1 ? "registro" : "registros"})`,
                };

                const isHovered = pontoAtivo?.valor === cat;

                return (
                  <g key={`barra-cat-${idx}`}>
                    <text
                      x={xCenter}
                      y={padTop + chartHeight + 18}
                      textAnchor="middle"
                      className="fill-muted-foreground text-2xs select-none font-medium"
                    >
                      {cat}
                    </text>

                    {freq > 0 && (
                      <text
                        x={xCenter}
                        y={y - 6}
                        textAnchor="middle"
                        className="fill-foreground text-2xs font-bold select-none"
                      >
                        {freq}×
                      </text>
                    )}

                    <rect
                      data-testid={`barra-svg-${idx}`}
                      x={x}
                      y={y}
                      width={catBarWidth}
                      height={barHeight}
                      rx="4"
                      fill={cor}
                      opacity={isHovered ? 1 : 0.85}
                      className="transition-all duration-150"
                    />

                    <rect
                      data-testid={`hitbox-barra-${idx}`}
                      x={xCenter - 22}
                      y={y - 10}
                      width="44"
                      height={Math.max(44, barHeight + 20)}
                      fill="transparent"
                      className="cursor-pointer"
                      tabIndex={0}
                      role="button"
                      aria-label={`${cat}: ${freq} ocorrências`}
                      onMouseEnter={() => setPontoAtivo(pontoCat)}
                      onMouseLeave={() => setPontoAtivo(null)}
                      onFocus={() => setPontoAtivo(pontoCat)}
                      onBlur={() => setPontoAtivo(null)}
                    />
                  </g>
                );
              })}
        </svg>

        {/* Tooltip Dinâmico */}
        {pontoAtivo && (
          <div
            data-testid="tooltip-ponto-barras"
            className="mt-2 p-2.5 rounded-xl bg-popover text-popover-foreground border border-border shadow-md flex items-center justify-between text-xs"
          >
            <div>
              <span className="font-semibold text-foreground">
                {pontoAtivo.rotulo || formatarDataPonto(pontoAtivo.data_hora) || "Sessão selecionada"}:
              </span>{" "}
              <Badge
                variant="outline"
                className="ml-1 text-2xs font-semibold px-2 py-0.5 rounded-full bg-primary/10 text-primary border-primary/20"
              >
                {String(pontoAtivo.valor)}
              </Badge>
            </div>
            {pontoAtivo.data_hora && (
              <span className="text-2xs text-muted-foreground">
                {new Date(pontoAtivo.data_hora).toLocaleDateString("pt-BR")}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
