import type {
  AgregacaoMetrica,
  MetricaManifesto,
} from "@/features/jogos/types/jogos.types";

export const JANELA_BARRAS_PADRAO_SEGUNDOS = 60;
const JANELA_MIN_SEGUNDOS = 10;
const JANELA_MAX_SEGUNDOS = 3600;

export interface EventoBrutoSessao {
  data_hora: string;
  id_metrica: string;
  valor: number | string | boolean;
}

export interface PontoLinhaSessao {
  segundo: number;
  valor: number;
  data_hora: string;
}

export interface JanelaBarraNumerica {
  indice: number;
  inicioSegundos: number;
  fimSegundos: number;
  valor: number;
  contagem: number;
}

export interface JanelaBarraCategorica {
  indice: number;
  inicioSegundos: number;
  fimSegundos: number;
  contagens: Record<string, number>;
  total: number;
}

export interface SerieSessaoLinha {
  id_metrica: string;
  nome?: string;
  unidade?: string;
  tipo_metrica: "numerica";
  agregacao?: AgregacaoMetrica;
  tipo: "linha";
  pontos: PontoLinhaSessao[];
}

export interface SerieSessaoBarrasNumerica {
  id_metrica: string;
  nome?: string;
  unidade?: string;
  tipo_metrica: "numerica";
  agregacao?: AgregacaoMetrica;
  tipo: "barras";
  modoBarras: "numerica";
  janela_segundos: number;
  janelas: JanelaBarraNumerica[];
}

export interface SerieSessaoBarrasCategorica {
  id_metrica: string;
  nome?: string;
  unidade?: string;
  tipo_metrica: "categorica";
  agregacao?: AgregacaoMetrica;
  valor_alvo?: string;
  valores: string[];
  tipo: "barras";
  modoBarras: "categorica";
  janela_segundos: number;
  janelas: JanelaBarraCategorica[];
}

export type SerieSessao =
  | SerieSessaoLinha
  | SerieSessaoBarrasNumerica
  | SerieSessaoBarrasCategorica;

interface EventoParseado {
  tsMs: number;
  ordemOriginal: number;
  data_hora: string;
  valor: number | string;
}

function resolverJanelaValida(valor: unknown): number | null {
  if (
    typeof valor === "number" &&
    Number.isInteger(valor) &&
    valor >= JANELA_MIN_SEGUNDOS &&
    valor <= JANELA_MAX_SEGUNDOS
  ) {
    return valor;
  }
  return null;
}

function parseTimestampMs(iso: string | null | undefined): number | null {
  if (typeof iso !== "string" || iso.trim().length === 0) {
    return null;
  }
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Formata um total de segundos no formato mm:ss para exibição no eixo X.
 */
export function formatarMinSeg(totalSegundos: number): string {
  const seg = Math.max(0, Math.floor(totalSegundos));
  const min = Math.floor(seg / 60);
  const resto = seg % 60;
  return `${String(min).padStart(2, "0")}:${String(resto).padStart(2, "0")}`;
}

/**
 * Monta as séries intra-sessão guiadas pelo manifesto do jogo.
 *
 * - Respeita `grafico_sessao` por métrica (`linha` ou `barras` com `janela_segundos`).
 * - Sem `grafico_sessao`: numérica -> linha; categórica -> barras de 60 s.
 * - Ignora eventos fora do manifesto ou com tipo/domínio incompatível (RN02).
 * - Eventos anteriores ao início caem na posição/janela 0.
 * - Preenche janelas vazias intermediárias com zero para manter o eixo temporal contínuo.
 */
export function montarSeriesSessao(
  eventos: ReadonlyArray<EventoBrutoSessao> | null | undefined,
  metricasManifesto: ReadonlyArray<MetricaManifesto> | null | undefined,
  inicioIso?: string | null,
): SerieSessao[] {
  if (!Array.isArray(metricasManifesto) || metricasManifesto.length === 0) {
    return [];
  }

  const metricasValidas = new Map<
    string,
    { metrica: MetricaManifesto; tipoCanonica: "numerica" | "categorica" }
  >();
  const ordemMetricas: string[] = [];

  for (const metrica of metricasManifesto) {
    const idChave = metrica.id_metrica?.trim().toLowerCase();
    const tipoNorm = metrica.tipo_metrica?.trim().toLowerCase();
    if (!idChave) continue;
    if (tipoNorm !== "numerica" && tipoNorm !== "categorica") continue;
    if (metricasValidas.has(idChave)) continue;

    metricasValidas.set(idChave, { metrica, tipoCanonica: tipoNorm });
    ordemMetricas.push(idChave);
  }

  if (ordemMetricas.length === 0) {
    return [];
  }

  const eventosPorMetrica = new Map<string, EventoParseado[]>();
  for (const chave of ordemMetricas) {
    eventosPorMetrica.set(chave, []);
  }

  let menorTsValido: number | null = null;
  const listaEventos = Array.isArray(eventos) ? eventos : [];

  for (let i = 0; i < listaEventos.length; i++) {
    const ev = listaEventos[i];
    if (!ev || typeof ev.id_metrica !== "string") continue;

    const chave = ev.id_metrica.trim().toLowerCase();
    const definicao = metricasValidas.get(chave);
    if (!definicao) continue;

    const tsMs = parseTimestampMs(ev.data_hora);
    if (tsMs === null) continue;

    if (definicao.tipoCanonica === "numerica") {
      if (typeof ev.valor !== "number" || !Number.isFinite(ev.valor)) continue;
      eventosPorMetrica.get(chave)?.push({
        tsMs,
        ordemOriginal: i,
        data_hora: ev.data_hora,
        valor: ev.valor,
      });
    } else {
      if (typeof ev.valor !== "string") continue;
      const valoresPermitidos = definicao.metrica.valores;
      if (
        Array.isArray(valoresPermitidos) &&
        valoresPermitidos.length > 0 &&
        !valoresPermitidos.includes(ev.valor)
      ) {
        continue;
      }
      eventosPorMetrica.get(chave)?.push({
        tsMs,
        ordemOriginal: i,
        data_hora: ev.data_hora,
        valor: ev.valor,
      });
    }

    if (menorTsValido === null || tsMs < menorTsValido) {
      menorTsValido = tsMs;
    }
  }

  const inicioMs = parseTimestampMs(inicioIso) ?? menorTsValido ?? 0;

  const series: SerieSessao[] = [];

  for (const chave of ordemMetricas) {
    const { metrica, tipoCanonica } = metricasValidas.get(chave)!;
    const eventosMetrica = eventosPorMetrica.get(chave) ?? [];

    eventosMetrica.sort((a, b) =>
      a.tsMs !== b.tsMs ? a.tsMs - b.tsMs : a.ordemOriginal - b.ordemOriginal,
    );

    if (tipoCanonica === "numerica") {
      const configGrafico = metrica.grafico_sessao;
      const janelaConfigurada =
        configGrafico?.tipo === "barras"
          ? resolverJanelaValida(configGrafico.janela_segundos)
          : null;

      if (configGrafico?.tipo === "barras" && janelaConfigurada !== null) {
        const buckets = new Map<number, number[]>();
        let primeiraJanela = Infinity;
        let ultimaJanela = -Infinity;

        for (const ev of eventosMetrica) {
          const deltaSeg = (ev.tsMs - inicioMs) / 1000;
          const idx =
            deltaSeg <= 0 ? 0 : Math.floor(deltaSeg / janelaConfigurada);
          const lista = buckets.get(idx);
          const valorNum = ev.valor as number;
          if (lista) {
            lista.push(valorNum);
          } else {
            buckets.set(idx, [valorNum]);
          }
          if (idx < primeiraJanela) primeiraJanela = idx;
          if (idx > ultimaJanela) ultimaJanela = idx;
        }

        const janelas: JanelaBarraNumerica[] = [];
        if (buckets.size > 0) {
          for (let k = primeiraJanela; k <= ultimaJanela; k++) {
            const valoresJanela = buckets.get(k);
            let valorAgregado = 0;
            let contagem = 0;

            if (valoresJanela && valoresJanela.length > 0) {
              contagem = valoresJanela.length;
              if (metrica.agregacao === "soma") {
                valorAgregado = valoresJanela.reduce((acc, v) => acc + v, 0);
              } else if (metrica.agregacao === "ultimo") {
                valorAgregado = valoresJanela[valoresJanela.length - 1];
              } else {
                const soma = valoresJanela.reduce((acc, v) => acc + v, 0);
                valorAgregado = soma / contagem;
              }
            }

            janelas.push({
              indice: k,
              inicioSegundos: k * janelaConfigurada,
              fimSegundos: (k + 1) * janelaConfigurada,
              valor: valorAgregado,
              contagem,
            });
          }
        }

        series.push({
          id_metrica: metrica.id_metrica,
          nome: metrica.nome,
          unidade: metrica.unidade,
          tipo_metrica: "numerica",
          agregacao: metrica.agregacao,
          tipo: "barras",
          modoBarras: "numerica",
          janela_segundos: janelaConfigurada,
          janelas,
        });
      } else {
        const pontos: PontoLinhaSessao[] = eventosMetrica.map((ev) => ({
          segundo: Math.max(0, (ev.tsMs - inicioMs) / 1000),
          valor: ev.valor as number,
          data_hora: ev.data_hora,
        }));

        series.push({
          id_metrica: metrica.id_metrica,
          nome: metrica.nome,
          unidade: metrica.unidade,
          tipo_metrica: "numerica",
          agregacao: metrica.agregacao,
          tipo: "linha",
          pontos,
        });
      }
    } else {
      const janelaSegundos =
        metrica.grafico_sessao?.tipo === "barras"
          ? resolverJanelaValida(metrica.grafico_sessao.janela_segundos) ??
            JANELA_BARRAS_PADRAO_SEGUNDOS
          : JANELA_BARRAS_PADRAO_SEGUNDOS;

      const valoresOrdenados =
        Array.isArray(metrica.valores) && metrica.valores.length > 0
          ? [...metrica.valores]
          : Array.from(new Set(eventosMetrica.map((ev) => ev.valor as string)));

      const buckets = new Map<number, Record<string, number>>();
      let primeiraJanela = Infinity;
      let ultimaJanela = -Infinity;

      for (const ev of eventosMetrica) {
        const deltaSeg = (ev.tsMs - inicioMs) / 1000;
        const idx = deltaSeg <= 0 ? 0 : Math.floor(deltaSeg / janelaSegundos);
        let contagens = buckets.get(idx);
        if (!contagens) {
          contagens = {};
          for (const cat of valoresOrdenados) {
            contagens[cat] = 0;
          }
          buckets.set(idx, contagens);
        }
        const catVal = ev.valor as string;
        contagens[catVal] = (contagens[catVal] ?? 0) + 1;

        if (idx < primeiraJanela) primeiraJanela = idx;
        if (idx > ultimaJanela) ultimaJanela = idx;
      }

      const janelas: JanelaBarraCategorica[] = [];
      if (buckets.size > 0) {
        for (let k = primeiraJanela; k <= ultimaJanela; k++) {
          const existente = buckets.get(k);
          const contagens: Record<string, number> = {};
          let total = 0;
          for (const cat of valoresOrdenados) {
            const qtd = existente?.[cat] ?? 0;
            contagens[cat] = qtd;
            total += qtd;
          }

          janelas.push({
            indice: k,
            inicioSegundos: k * janelaSegundos,
            fimSegundos: (k + 1) * janelaSegundos,
            contagens,
            total,
          });
        }
      }

      series.push({
        id_metrica: metrica.id_metrica,
        nome: metrica.nome,
        unidade: metrica.unidade,
        tipo_metrica: "categorica",
        agregacao: metrica.agregacao,
        valor_alvo: metrica.valor_alvo,
        valores: valoresOrdenados,
        tipo: "barras",
        modoBarras: "categorica",
        janela_segundos: janelaSegundos,
        janelas,
      });
    }
  }

  return series;
}
