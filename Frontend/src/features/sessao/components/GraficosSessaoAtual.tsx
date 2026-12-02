import * as React from "react";
import { Activity, BarChart3, Clock } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { Skeleton } from "@/shared/components/ui/skeleton";
import type { AgregacaoMetrica } from "@/features/jogos/types/jogos.types";
import {
  formatarMinSeg,
  type JanelaBarraCategorica,
  type JanelaBarraNumerica,
  type PontoLinhaSessao,
  type SerieSessao,
  type SerieSessaoBarrasCategorica,
  type SerieSessaoBarrasNumerica,
  type SerieSessaoLinha,
} from "../utils/seriesSessao";

export interface GraficosSessaoAtualProps {
  series: SerieSessao[];
  nomesMetricas?: Record<string, string>;
  unidadesMetricas?: Record<string, string>;
  isLoading?: boolean;
  titulo?: string;
  subtitulo?: string;
  className?: string;
}

const CORES_EMPILHADAS = [
  "#10b981", // Esmeralda
  "#f43f5e", // Rosa
  "#3b82f6", // Azul
  "#f59e0b", // Âmbar
  "#8b5cf6", // Violeta
  "#06b6d4", // Ciano
];

const MAPA_NOMES_PADRAO: Record<string, string> = {
  tempo_resposta: "Tempo de Resposta",
  tempo_reacao: "Tempo de Reação",
  tempo_reacao_ms: "Tempo de Reação",
  tempo_resposta_ms: "Tempo de Resposta",
  acerto: "Acerto",
  acertos: "Acertos",
  erros: "Erros",
  toques_fora_alvo: "Toques Fora do Alvo",
  tempo_ocioso: "Tempo Ocioso",
  engajamento: "Engajamento",
  atencao: "Atenção",
  estresse: "Estresse",
};

const MAPA_UNIDADES_CURTAS: Record<string, string> = {
  segundos: "s",
  segundo: "s",
  ms: "ms",
  milissegundos: "ms",
  contagem_por_janela: "un",
  porcentagem: "%",
  percentual: "%",
  "%": "%",
};

const ROTULO_AGREGACAO: Partial<Record<AgregacaoMetrica, string>> = {
  soma: "soma",
  media: "média",
  ultimo: "último",
  contagem_por_valor: "contagem",
};

function resolverNomeMetrica(
  serie: SerieSessao,
  nomesMetricas?: Record<string, string>,
): string {
  const custom = nomesMetricas?.[serie.id_metrica];
  if (custom && custom.trim().length > 0) return custom.trim();
  if (serie.nome && serie.nome.trim().length > 0) return serie.nome.trim();
  const chave = serie.id_metrica.trim().toLowerCase();
  if (MAPA_NOMES_PADRAO[chave]) return MAPA_NOMES_PADRAO[chave];
  return serie.id_metrica
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letra) => letra.toUpperCase());
}

function resolverUnidadeCurta(
  serie: SerieSessao,
  unidadesMetricas?: Record<string, string>,
): string {
  const bruta = (
    unidadesMetricas?.[serie.id_metrica] ??
    serie.unidade ??
    ""
  ).trim();
  if (!bruta) return "";
  const mapeada = MAPA_UNIDADES_CURTAS[bruta.toLowerCase()];
  return mapeada ?? bruta;
}

function formatarNumero(valor: number): string {
  if (!Number.isFinite(valor)) return "0";
  if (Number.isInteger(valor)) return String(valor);
  return valor.toFixed(1);
}

function formatarValorComUnidade(valor: number, unidadeCurta: string): string {
  const num = formatarNumero(valor);
  if (!unidadeCurta) return num;
  if (unidadeCurta === "%" || unidadeCurta === "s" || unidadeCurta === "ms") {
    return `${num}${unidadeCurta}`;
  }
  return `${num} ${unidadeCurta}`;
}

function calcularTicksNumericos(minVal: number, maxVal: number, apenasInteiros: boolean): number[] {
  if (apenasInteiros) {
    const topo = Math.max(1, Math.ceil(maxVal));
    if (topo <= 4) {
      return Array.from({ length: topo + 1 }, (_, i) => i);
    }
    const passo = Math.ceil(topo / 4);
    const ticks: number[] = [];
    for (let v = 0; v < topo; v += passo) {
      ticks.push(v);
    }
    ticks.push(topo);
    return ticks;
  }

  const range = maxVal - minVal || 1;
  return [0, 0.33, 0.66, 1].map((pct) => minVal + pct * range);
}

function formatarJanelaBadge(janelaSegundos: number): string {
  if (janelaSegundos % 60 === 0) {
    const min = janelaSegundos / 60;
    return `janelas de ${min} min`;
  }
  return `janelas de ${janelaSegundos}s`;
}

/** Enter/Espaço selecionam o item focado, como o clique. */
function selecionarComTeclado(evento: React.KeyboardEvent, selecionar: () => void): void {
  if (evento.key === "Enter" || evento.key === " ") {
    evento.preventDefault();
    selecionar();
  }
}

/** Índice selecionado; sem seleção (ou fora do intervalo após dados novos) vale o último item. */
function resolverIndiceSelecionado(indice: number | null, total: number): number {
  return indice !== null && indice < total ? indice : total - 1;
}

function serieTemDados(serie: SerieSessao): boolean {
  return serie.tipo === "linha"
    ? serie.pontos.length > 0
    : serie.janelas.length > 0;
}

interface CartaoLinhaProps {
  serie: SerieSessaoLinha;
  nome: string;
  unidadeCurta: string;
}

const CartaoLinha = React.memo(function CartaoLinha({
  serie,
  nome,
  unidadeCurta,
}: CartaoLinhaProps) {
  const [indiceSelecionado, setIndiceSelecionado] = React.useState<number | null>(null);
  const pontos = serie.pontos;
  const indiceAtivo = resolverIndiceSelecionado(indiceSelecionado, pontos.length);
  const pontoAtivo: PontoLinhaSessao | undefined = pontos[indiceAtivo];

  if (pontos.length === 0) {
    return (
      <div
        data-testid={`grafico-sessao-${serie.id_metrica}`}
        className="rounded-2xl border border-dashed border-border/80 bg-muted/15 p-5 flex flex-col justify-between gap-3 min-h-64"
      >
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-foreground">{nome}</h4>
          <Badge variant="outline" className="text-2xs font-medium text-muted-foreground">
            Linha{unidadeCurta ? ` · ${unidadeCurta}` : ""}
          </Badge>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-1.5 py-6">
          <Activity className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <p className="text-xs text-muted-foreground">Aguardando dados do jogo</p>
        </div>
      </div>
    );
  }

  const svgWidth = 560;
  const svgHeight = 200;
  const padLeft = 52;
  const padRight = 24;
  const padTop = 24;
  const padBottom = 36;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;

  const valores = pontos.map((p) => p.valor);
  const rawMin = Math.min(...valores);
  const rawMax = Math.max(...valores);
  const delta = rawMax - rawMin;
  const minY = delta === 0 ? Math.max(0, rawMin * 0.7) : Math.max(0, rawMin - delta * 0.15);
  const maxY = delta === 0 ? Math.max(1, rawMax * 1.3) : rawMax + delta * 0.15;
  const rangeY = maxY - minY || 1;

  const minSec = pontos[0].segundo;
  const maxSec = pontos[pontos.length - 1].segundo;
  const spanSec = maxSec - minSec;

  const coords = pontos.map((p, idx) => {
    const x =
      pontos.length === 1
        ? padLeft + plotW / 2
        : spanSec > 0
          ? padLeft + ((p.segundo - minSec) / spanSec) * plotW
          : padLeft + (idx / (pontos.length - 1)) * plotW;
    const y = padTop + plotH - ((p.valor - minY) / rangeY) * plotH;
    return { x, y, ponto: p };
  });

  const pathLine =
    coords.length > 1
      ? coords
          .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
          .join(" ")
      : "";

  const pathArea =
    coords.length > 1
      ? `${pathLine} L ${coords[coords.length - 1].x.toFixed(1)} ${padTop + plotH} L ${coords[0].x.toFixed(1)} ${padTop + plotH} Z`
      : "";

  const ticksY = calcularTicksNumericos(minY, maxY, false);
  const media = valores.reduce((acc, v) => acc + v, 0) / valores.length;
  const ultimo = valores[valores.length - 1];

  const passoRotuloX = Math.max(1, Math.ceil(coords.length / 5));
  const gradientId = `grad-sessao-${serie.id_metrica.replace(/[^a-zA-Z0-9_-]/g, "_")}`;

  const resumoAria = `Gráfico de linha de ${nome} nesta sessão. ${pontos.length} registros. Média: ${formatarValorComUnidade(media, unidadeCurta)}. Último valor: ${formatarValorComUnidade(ultimo, unidadeCurta)}.`;

  return (
    <div
      data-testid={`grafico-sessao-${serie.id_metrica}`}
      className="rounded-2xl border border-border bg-card p-5 shadow-xs flex flex-col justify-between gap-3"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/40 pb-2.5">
        <div className="flex items-center gap-2 flex-wrap">
          <h4 className="text-sm font-bold text-foreground">{nome}</h4>
          <Badge variant="outline" className="text-2xs font-medium text-muted-foreground">
            Linha{unidadeCurta ? ` · ${unidadeCurta}` : ""}
          </Badge>
        </div>
        <div className="flex items-center gap-2 text-xs tabular-nums">
          <span className="text-muted-foreground">
            Média:{" "}
            <strong className="text-foreground">
              {formatarValorComUnidade(media, unidadeCurta)}
            </strong>
          </span>
          <span className="text-muted-foreground">•</span>
          <span className="text-muted-foreground">
            Último:{" "}
            <strong className="text-primary">
              {formatarValorComUnidade(ultimo, unidadeCurta)}
            </strong>
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          data-testid={`svg-sessao-${serie.id_metrica}`}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto select-none"
          role="img"
          aria-label={resumoAria}
        >
          <desc>{resumoAria}</desc>

          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-primary, #3b82f6)" stopOpacity="0.22" />
              <stop offset="100%" stopColor="var(--color-primary, #3b82f6)" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {ticksY.map((val, i) => {
            const y = padTop + plotH - ((val - minY) / rangeY) * plotH;
            return (
              <g key={`tick-y-${i}`}>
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
                  x={padLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-muted-foreground text-2xs font-mono"
                >
                  {formatarValorComUnidade(val, unidadeCurta)}
                </text>
              </g>
            );
          })}

          <line
            x1={padLeft}
            y1={padTop + plotH}
            x2={svgWidth - padRight}
            y2={padTop + plotH}
            stroke="currentColor"
            className="text-border"
            strokeWidth="1.5"
          />

          {coords.length > 1 && (
            <>
              <path d={pathArea} fill={`url(#${gradientId})`} />
              <path
                d={pathLine}
                fill="none"
                stroke="var(--color-primary, #3b82f6)"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          )}

          {coords.map(({ x, y, ponto }, idx) => {
            const mostrarRotuloX =
              idx === 0 || idx === coords.length - 1 || idx % passoRotuloX === 0;
            const isAtivo = idx === indiceAtivo;
            const tempoTexto = formatarMinSeg(ponto.segundo);
            const valorTexto = formatarValorComUnidade(ponto.valor, unidadeCurta);

            return (
              <g key={`pt-${idx}`}>
                {mostrarRotuloX && (
                  <text
                    x={x}
                    y={padTop + plotH + 18}
                    textAnchor="middle"
                    className="fill-muted-foreground text-2xs font-mono"
                  >
                    {tempoTexto}
                  </text>
                )}

                <circle
                  cx={x}
                  cy={y}
                  r={isAtivo ? 5.5 : coords.length <= 20 ? 4 : 2.5}
                  className="fill-background stroke-primary transition-all duration-150"
                  strokeWidth={isAtivo ? 3 : 2}
                />

                {isAtivo && (
                  <rect
                    data-testid={`selecao-${serie.id_metrica}`}
                    x={x - 10}
                    y={y - 10}
                    width="20"
                    height="20"
                    rx="4"
                    className="fill-primary/10 stroke-primary/40"
                    strokeWidth="1"
                    pointerEvents="none"
                  />
                )}

                <rect
                  x={x - 16}
                  y={y - 16}
                  width="32"
                  height="32"
                  fill="transparent"
                  className="cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-primary"
                  tabIndex={0}
                  role="button"
                  aria-label={`${nome} em ${tempoTexto}: ${valorTexto}`}
                  aria-pressed={isAtivo}
                  onClick={() => setIndiceSelecionado(idx)}
                  onKeyDown={(e) => selecionarComTeclado(e, () => setIndiceSelecionado(idx))}
                />
              </g>
            );
          })}
        </svg>

        {pontoAtivo && (
          <div className="mt-2 px-3 py-2 rounded-xl bg-popover text-popover-foreground border border-border shadow-xs flex items-center justify-between text-xs tabular-nums">
            <span className="font-mono text-muted-foreground">
              {formatarMinSeg(pontoAtivo.segundo)}
            </span>
            <strong className="text-primary font-bold">
              {formatarValorComUnidade(pontoAtivo.valor, unidadeCurta)}
            </strong>
          </div>
        )}
      </div>
    </div>
  );
});

interface CartaoBarrasNumericasProps {
  serie: SerieSessaoBarrasNumerica;
  nome: string;
  unidadeCurta: string;
}

const CartaoBarrasNumericas = React.memo(function CartaoBarrasNumericas({
  serie,
  nome,
  unidadeCurta,
}: CartaoBarrasNumericasProps) {
  const [indiceSelecionado, setIndiceSelecionado] = React.useState<number | null>(null);
  const indiceAtivo = resolverIndiceSelecionado(indiceSelecionado, serie.janelas.length);
  const janelaAtiva: JanelaBarraNumerica | undefined = serie.janelas[indiceAtivo];
  const janelas = serie.janelas;

  const rotuloAgreg = serie.agregacao ? ROTULO_AGREGACAO[serie.agregacao] : undefined;
  const badgeTexto = [
    rotuloAgreg,
    unidadeCurta || null,
    formatarJanelaBadge(serie.janela_segundos),
  ]
    .filter(Boolean)
    .join(" · ");

  if (janelas.length === 0) {
    return (
      <div
        data-testid={`grafico-sessao-${serie.id_metrica}`}
        className="rounded-2xl border border-dashed border-border/80 bg-muted/15 p-5 flex flex-col justify-between gap-3 min-h-64"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h4 className="text-sm font-bold text-foreground">{nome}</h4>
          <Badge variant="outline" className="text-2xs font-medium text-muted-foreground">
            {badgeTexto}
          </Badge>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-1.5 py-6">
          <BarChart3 className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <p className="text-xs text-muted-foreground">Aguardando dados do jogo</p>
        </div>
      </div>
    );
  }

  const svgWidth = 560;
  const svgHeight = 200;
  const padLeft = 52;
  const padRight = 24;
  const padTop = 24;
  const padBottom = 36;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;

  const valores = janelas.map((j) => j.valor);
  const todosInteiros = valores.every((v) => Number.isInteger(v));
  const rawMax = Math.max(0, ...valores);
  const ticksY = calcularTicksNumericos(0, Math.max(1, rawMax), todosInteiros);
  const maxY = ticksY[ticksY.length - 1] || 1;

  const slotW = plotW / janelas.length;
  const barW = Math.min(44, Math.max(10, slotW * 0.6));
  const passoRotuloX = Math.max(1, Math.ceil(janelas.length / 6));

  const totalSessao = valores.reduce((acc, v) => acc + v, 0);
  const resumoValor =
    serie.agregacao === "soma"
      ? `Total: ${formatarValorComUnidade(totalSessao, unidadeCurta)}`
      : serie.agregacao === "ultimo"
        ? `Último: ${formatarValorComUnidade(valores[valores.length - 1], unidadeCurta)}`
        : `Média: ${formatarValorComUnidade(totalSessao / valores.length, unidadeCurta)}`;

  const detalhesAria = janelas
    .map(
      (j) =>
        `${formatarMinSeg(j.inicioSegundos)} a ${formatarMinSeg(j.fimSegundos)}: ${formatarValorComUnidade(j.valor, unidadeCurta)}`,
    )
    .join("; ");

  const resumoAria = `Gráfico de barras de ${nome} por ${formatarJanelaBadge(serie.janela_segundos)}. ${resumoValor}. ${detalhesAria}.`;

  return (
    <div
      data-testid={`grafico-sessao-${serie.id_metrica}`}
      className="rounded-2xl border border-border bg-card p-5 shadow-xs flex flex-col justify-between gap-3"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/40 pb-2.5">
        <div className="flex items-center gap-2 flex-wrap">
          <h4 className="text-sm font-bold text-foreground">{nome}</h4>
          <Badge variant="outline" className="text-2xs font-medium text-muted-foreground">
            {badgeTexto}
          </Badge>
        </div>
        <span className="text-xs font-semibold text-foreground tabular-nums">
          {resumoValor}
        </span>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          data-testid={`svg-sessao-${serie.id_metrica}`}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto select-none"
          role="img"
          aria-label={resumoAria}
        >
          <desc>{resumoAria}</desc>

          {ticksY.map((val, i) => {
            const y = padTop + plotH - (val / maxY) * plotH;
            return (
              <g key={`tick-y-${i}`}>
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
                  x={padLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-muted-foreground text-2xs font-mono"
                >
                  {formatarValorComUnidade(val, unidadeCurta)}
                </text>
              </g>
            );
          })}

          <line
            x1={padLeft}
            y1={padTop + plotH}
            x2={svgWidth - padRight}
            y2={padTop + plotH}
            stroke="currentColor"
            className="text-border"
            strokeWidth="1.5"
          />

          {janelas.map((j, idx) => {
            const xCenter = padLeft + idx * slotW + slotW / 2;
            const x = xCenter - barW / 2;
            const barH = j.valor > 0 ? Math.max(2, (j.valor / maxY) * plotH) : 0;
            const y = padTop + plotH - barH;
            const mostrarRotuloX =
              idx === 0 || idx === janelas.length - 1 || idx % passoRotuloX === 0;
            const isAtiva = idx === indiceAtivo;
            // Janela com zero não tem barra: o contorno fica rente ao eixo.
            const topoSelecao = barH > 0 ? y : padTop + plotH - 4;

            return (
              <g key={`bar-${j.indice}`}>
                {mostrarRotuloX && (
                  <text
                    x={xCenter}
                    y={padTop + plotH + 18}
                    textAnchor="middle"
                    className="fill-muted-foreground text-2xs font-mono"
                  >
                    {formatarMinSeg(j.inicioSegundos)}
                  </text>
                )}

                {j.valor > 0 && (
                  <>
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      rx="3"
                      className="fill-primary transition-opacity duration-150"
                      opacity={isAtiva ? 1 : 0.85}
                    />
                    {janelas.length <= 12 && (
                      <text
                        x={xCenter}
                        y={y - (isAtiva ? 11 : 5)}
                        textAnchor="middle"
                        className="fill-foreground text-2xs font-bold font-mono"
                      >
                        {formatarNumero(j.valor)}
                      </text>
                    )}
                  </>
                )}

                <rect
                  x={xCenter - Math.max(barW / 2, 16)}
                  y={padTop}
                  width={Math.max(barW, 32)}
                  height={plotH}
                  fill="transparent"
                  className="cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-primary"
                  tabIndex={0}
                  role="button"
                  aria-label={`${nome} (${formatarMinSeg(j.inicioSegundos)}–${formatarMinSeg(j.fimSegundos)}): ${formatarValorComUnidade(j.valor, unidadeCurta)}`}
                  aria-pressed={isAtiva}
                  onClick={() => setIndiceSelecionado(idx)}
                  onKeyDown={(e) => selecionarComTeclado(e, () => setIndiceSelecionado(idx))}
                />

                {isAtiva && (
                  <rect
                    data-testid={`selecao-${serie.id_metrica}`}
                    x={x - 4}
                    y={topoSelecao - 4}
                    width={barW + 8}
                    height={padTop + plotH - topoSelecao + 4}
                    rx="4"
                    className="fill-primary/10 stroke-primary/40"
                    strokeWidth="1"
                    pointerEvents="none"
                  />
                )}
              </g>
            );
          })}
        </svg>

        {janelaAtiva && (
          <div className="mt-2 px-3 py-2 rounded-xl bg-popover text-popover-foreground border border-border shadow-xs flex items-center justify-between text-xs tabular-nums">
            <span className="font-mono text-muted-foreground">
              {formatarMinSeg(janelaAtiva.inicioSegundos)}–{formatarMinSeg(janelaAtiva.fimSegundos)}
            </span>
            <strong className="text-primary font-bold">
              {formatarValorComUnidade(janelaAtiva.valor, unidadeCurta)}
            </strong>
          </div>
        )}
      </div>
    </div>
  );
});

interface CartaoBarrasEmpilhadasProps {
  serie: SerieSessaoBarrasCategorica;
  nome: string;
}

const CartaoBarrasEmpilhadas = React.memo(function CartaoBarrasEmpilhadas({
  serie,
  nome,
}: CartaoBarrasEmpilhadasProps) {
  const [indiceSelecionado, setIndiceSelecionado] = React.useState<number | null>(null);
  const indiceAtivo = resolverIndiceSelecionado(indiceSelecionado, serie.janelas.length);
  const janelaAtiva: JanelaBarraCategorica | undefined = serie.janelas[indiceAtivo];
  const janelas = serie.janelas;
  const categorias = serie.valores;

  const totaisPorCategoria = React.useMemo(() => {
    const mapa: Record<string, number> = {};
    for (const cat of categorias) {
      mapa[cat] = 0;
    }
    for (const j of janelas) {
      for (const cat of categorias) {
        mapa[cat] += j.contagens[cat] ?? 0;
      }
    }
    return mapa;
  }, [categorias, janelas]);

  const totalGeral = React.useMemo(
    () => janelas.reduce((acc, j) => acc + j.total, 0),
    [janelas],
  );

  if (janelas.length === 0) {
    return (
      <div
        data-testid={`grafico-sessao-${serie.id_metrica}`}
        className="rounded-2xl border border-dashed border-border/80 bg-muted/15 p-5 flex flex-col justify-between gap-3 min-h-64"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h4 className="text-sm font-bold text-foreground">{nome}</h4>
          <Badge variant="outline" className="text-2xs font-medium text-muted-foreground">
            {formatarJanelaBadge(serie.janela_segundos)}
          </Badge>
        </div>
        <div className="flex-1 flex flex-col items-center justify-center text-center gap-1.5 py-6">
          <BarChart3 className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <p className="text-xs text-muted-foreground">Aguardando dados do jogo</p>
        </div>
      </div>
    );
  }

  const svgWidth = 560;
  const svgHeight = 200;
  const padLeft = 44;
  const padRight = 24;
  const padTop = 24;
  const padBottom = 36;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;

  const maxTotal = Math.max(1, ...janelas.map((j) => j.total));
  const ticksY = calcularTicksNumericos(0, maxTotal, true);
  const topoY = ticksY[ticksY.length - 1] || 1;

  const slotW = plotW / janelas.length;
  const barW = Math.min(44, Math.max(10, slotW * 0.6));
  const passoRotuloX = Math.max(1, Math.ceil(janelas.length / 6));

  const resumoCategorias = categorias
    .map((cat) => `${cat}: ${totaisPorCategoria[cat] ?? 0}`)
    .join(", ");
  const resumoAria = `Gráfico de barras empilhadas de ${nome} por ${formatarJanelaBadge(serie.janela_segundos)}. Total: ${totalGeral} (${resumoCategorias}).`;

  return (
    <div
      data-testid={`grafico-sessao-${serie.id_metrica}`}
      className="rounded-2xl border border-border bg-card p-5 shadow-xs flex flex-col justify-between gap-3"
    >
      <div className="flex flex-col gap-2 border-b border-border/40 pb-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <h4 className="text-sm font-bold text-foreground">{nome}</h4>
            <Badge variant="outline" className="text-2xs font-medium text-muted-foreground">
              {formatarJanelaBadge(serie.janela_segundos)}
            </Badge>
          </div>
          <span className="text-xs font-semibold text-foreground tabular-nums">
            Total: {totalGeral}
          </span>
        </div>

        {/* Legenda acessível com cor + rótulo textual + contagem */}
        <div
          className="flex flex-wrap items-center gap-3 text-xs tabular-nums"
          aria-label={`Legenda de ${nome}`}
        >
          {categorias.map((cat, idx) => (
            <div key={cat} className="flex items-center gap-1.5 text-muted-foreground">
              <span
                className="h-2.5 w-2.5 rounded-xs inline-block shrink-0"
                style={{ backgroundColor: CORES_EMPILHADAS[idx % CORES_EMPILHADAS.length] }}
                aria-hidden="true"
              />
              <span>{cat}</span>
              <strong className="text-foreground font-semibold">
                ({totaisPorCategoria[cat] ?? 0})
              </strong>
            </div>
          ))}
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          data-testid={`svg-sessao-${serie.id_metrica}`}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto select-none"
          role="img"
          aria-label={resumoAria}
        >
          <desc>{resumoAria}</desc>

          {ticksY.map((val, i) => {
            const y = padTop + plotH - (val / topoY) * plotH;
            return (
              <g key={`tick-y-${i}`}>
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
                  x={padLeft - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-muted-foreground text-2xs font-mono"
                >
                  {val}
                </text>
              </g>
            );
          })}

          <line
            x1={padLeft}
            y1={padTop + plotH}
            x2={svgWidth - padRight}
            y2={padTop + plotH}
            stroke="currentColor"
            className="text-border"
            strokeWidth="1.5"
          />

          {janelas.map((j, idx) => {
            const xCenter = padLeft + idx * slotW + slotW / 2;
            const x = xCenter - barW / 2;
            const mostrarRotuloX =
              idx === 0 || idx === janelas.length - 1 || idx % passoRotuloX === 0;
            const isAtiva = idx === indiceAtivo;

            let yCursor = padTop + plotH;
            const segmentos: Array<{
              cat: string;
              qtd: number;
              y: number;
              h: number;
              cor: string;
            }> = [];

            categorias.forEach((cat, catIdx) => {
              const qtd = j.contagens[cat] ?? 0;
              if (qtd <= 0) return;
              const h = (qtd / topoY) * plotH;
              yCursor -= h;
              segmentos.push({
                cat,
                qtd,
                y: yCursor,
                h,
                cor: CORES_EMPILHADAS[catIdx % CORES_EMPILHADAS.length],
              });
            });

            const detalhesJanela = categorias
              .map((cat) => `${cat}: ${j.contagens[cat] ?? 0}`)
              .join(", ");

            return (
              <g key={`stack-${j.indice}`}>
                {mostrarRotuloX && (
                  <text
                    x={xCenter}
                    y={padTop + plotH + 18}
                    textAnchor="middle"
                    className="fill-muted-foreground text-2xs font-mono"
                  >
                    {formatarMinSeg(j.inicioSegundos)}
                  </text>
                )}

                {segmentos.map((seg) => (
                  <rect
                    key={`${j.indice}-${seg.cat}`}
                    x={x}
                    y={seg.y}
                    width={barW}
                    height={Math.max(1, seg.h)}
                    fill={seg.cor}
                    opacity={isAtiva ? 1 : 0.88}
                    className="transition-opacity duration-150"
                  />
                ))}

                {j.total > 0 && janelas.length <= 12 && (
                  <text
                    x={xCenter}
                    y={yCursor - (isAtiva ? 11 : 5)}
                    textAnchor="middle"
                    className="fill-foreground text-2xs font-bold font-mono"
                  >
                    {j.total}
                  </text>
                )}

                <rect
                  x={xCenter - Math.max(barW / 2, 16)}
                  y={padTop}
                  width={Math.max(barW, 32)}
                  height={plotH}
                  fill="transparent"
                  className="cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-primary"
                  tabIndex={0}
                  role="button"
                  aria-label={`${nome} (${formatarMinSeg(j.inicioSegundos)}–${formatarMinSeg(j.fimSegundos)}): total ${j.total} (${detalhesJanela})`}
                  aria-pressed={isAtiva}
                  onClick={() => setIndiceSelecionado(idx)}
                  onKeyDown={(e) => selecionarComTeclado(e, () => setIndiceSelecionado(idx))}
                />

                {isAtiva && (
                  <rect
                    data-testid={`selecao-${serie.id_metrica}`}
                    x={x - 4}
                    y={Math.min(yCursor, padTop + plotH - 4) - 4}
                    width={barW + 8}
                    height={padTop + plotH - Math.min(yCursor, padTop + plotH - 4) + 4}
                    rx="4"
                    className="fill-primary/10 stroke-primary/40"
                    strokeWidth="1"
                    pointerEvents="none"
                  />
                )}
              </g>
            );
          })}
        </svg>

        {janelaAtiva && (
          <div className="mt-2 px-3 py-2 rounded-xl bg-popover text-popover-foreground border border-border shadow-xs flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
            <span className="font-mono text-muted-foreground">
              {formatarMinSeg(janelaAtiva.inicioSegundos)}–{formatarMinSeg(janelaAtiva.fimSegundos)}
            </span>
            <div className="flex flex-wrap items-center gap-2.5">
              {categorias.map((cat, idx) => (
                <span key={cat} className="inline-flex items-center gap-1">
                  <span
                    className="h-2 w-2 rounded-xs inline-block"
                    style={{ backgroundColor: CORES_EMPILHADAS[idx % CORES_EMPILHADAS.length] }}
                    aria-hidden="true"
                  />
                  <span>{cat}:</span>
                  <strong className="text-foreground">{janelaAtiva.contagens[cat] ?? 0}</strong>
                </span>
              ))}
              <span className="text-muted-foreground">• Total: {janelaAtiva.total}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
});

/**
 * Grade responsiva de gráficos intra-sessão (linha, barras numéricas e barras
 * categóricas empilhadas) orientada exclusivamente pelas séries derivadas do manifesto.
 */
export function GraficosSessaoAtual({
  series,
  nomesMetricas,
  unidadesMetricas,
  isLoading = false,
  titulo,
  subtitulo,
  className = "",
}: GraficosSessaoAtualProps) {
  if (isLoading) {
    return (
      <div
        data-testid="graficos-sessao-skeleton"
        className={`grid grid-cols-1 lg:grid-cols-2 gap-4 ${className}`}
      >
        {[0, 1].map((idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-border bg-card p-5 shadow-xs flex flex-col gap-4 h-64"
          >
            <div className="flex items-center justify-between">
              <Skeleton className="h-4 w-40 rounded-md" />
              <Skeleton className="h-5 w-24 rounded-full" />
            </div>
            <Skeleton className="flex-1 w-full rounded-xl" />
            <div className="flex justify-between">
              <Skeleton className="h-3 w-16 rounded-md" />
              <Skeleton className="h-3 w-16 rounded-md" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  const possuiAlgumDado = series.some(serieTemDados);

  if (series.length === 0 || !possuiAlgumDado) {
    return (
      <div
        data-testid="graficos-sessao-empty"
        className={`rounded-2xl border border-dashed border-border/80 bg-muted/15 p-8 text-center flex flex-col items-center justify-center gap-2 min-h-48 ${className}`}
      >
        <div className="p-2.5 rounded-full bg-primary/10 text-primary">
          <Clock className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 className="text-sm font-semibold text-foreground">
          Aguardando dados do jogo
        </h3>
        <p className="text-xs text-muted-foreground max-w-md">
          Os gráficos das métricas aparecem aqui assim que houver eventos de telemetria registrados nesta sessão.
        </p>
      </div>
    );
  }

  return (
    <div data-testid="graficos-sessao-atual" className={`space-y-4 ${className}`}>
      {(titulo || subtitulo) && (
        <div>
          {titulo && (
            <h3 className="text-base font-bold text-foreground tracking-tight">
              {titulo}
            </h3>
          )}
          {subtitulo && (
            <p className="text-xs text-muted-foreground mt-0.5">{subtitulo}</p>
          )}
        </div>
      )}

      <div
        className={`grid grid-cols-1 ${
          series.length > 1 ? "lg:grid-cols-2" : ""
        } gap-4`}
      >
        {series.map((serie) => {
          const nome = resolverNomeMetrica(serie, nomesMetricas);
          const unidadeCurta = resolverUnidadeCurta(serie, unidadesMetricas);

          if (serie.tipo === "linha") {
            return (
              <CartaoLinha
                key={serie.id_metrica}
                serie={serie}
                nome={nome}
                unidadeCurta={unidadeCurta}
              />
            );
          }

          if (serie.modoBarras === "categorica") {
            return (
              <CartaoBarrasEmpilhadas
                key={serie.id_metrica}
                serie={serie}
                nome={nome}
              />
            );
          }

          return (
            <CartaoBarrasNumericas
              key={serie.id_metrica}
              serie={serie}
              nome={nome}
              unidadeCurta={unidadeCurta}
            />
          );
        })}
      </div>
    </div>
  );
}
