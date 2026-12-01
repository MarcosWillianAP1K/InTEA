/**
 * ============================================================================
 * REST SERVICE FOR GAMES DOMAIN
 * TypeScript Estrito: Sem uso de `any`
 * ============================================================================
 */

import { http, withFallback, ENDPOINTS } from "@/core/api";
import type {
  Jogo,
  ManifestoJogo,
  MetricaSuportada,
  TipoMetrica,
  JogoFiltroDTO,
  FiltrosJogos,
  JogoRespostaApi,
  JogosListaRespostaApi,
  ManifestoRespostaApi,
} from "../types/jogos.types";
import {
  JOGOS_MOCK,
  listarJogosMock,
  buscarJogoMockPorId,
  obterManifestoJogoMock,
} from "../types/bdmock";
import { formatarObjetivoClinico } from "../utils/formatarObjetivoClinico";

export { JOGOS_MOCK };

/**
 * Serializes game catalog search and pagination filters into HTTP query parameters.
 *
 * @param filtros - Search query, clinical target, or pagination criteria for games.
 * @returns Serialized key-value query parameter record, or undefined if empty.
 */
function serializarFiltros(
  filtros?: JogoFiltroDTO | FiltrosJogos,
): Record<string, string> | undefined {
  if (!filtros) return undefined;

  const params: Record<string, string> = {};
  if (filtros.busca) params.busca = filtros.busca;
  if (filtros.objetivo && filtros.objetivo !== 'todos' && filtros.objetivo !== 'all') {
    params.objetivo = filtros.objetivo;
  }
  if (filtros.status && filtros.status !== 'todos' && filtros.status !== 'all') {
    params.status = filtros.status;
  }
  if (filtros.page !== undefined) params.page = String(filtros.page);
  if (filtros.limit !== undefined) params.limit = String(filtros.limit);

  return Object.keys(params).length > 0 ? params : undefined;
}

/**
 * Normalizes PostgreSQL fields into canonical game object format.
 */
interface RawJogoPayload extends Partial<Jogo> {
  id: string;
  publico_alvo?: string;
  status_ativo?: boolean;
  metricas_suportadas?: Array<{
    id_metrica: string;
    tipo_metrica?: string;
    tipo?: string;
    nome?: string;
    descricao?: string;
    unidade?: string;
    valores?: string[];
  }>;
  manifesto_json?: Jogo["manifesto_json"];
}

function normalizarManifesto(manifesto: ManifestoJogo): ManifestoJogo {
  if (manifesto.metricasSuportadas) {
    return manifesto;
  }

  const metricasSuportadas: MetricaSuportada[] = (manifesto.metricas_suportadas ?? []).map((m) => ({
    id_metrica: m.id_metrica,
    nome: m.nome || m.id_metrica,
    tipo: (m.tipo_metrica || m.tipo || "numerica") as TipoMetrica,
    tipo_metrica: m.tipo_metrica || m.tipo,
    unidade: m.unidade,
    valores: m.valores,
    descricao: m.descricao || m.nome || m.id_metrica,
  }));

  return {
    ...manifesto,
    metricasSuportadas,
  };
}

function normalizarJogoSeNecessario(jogo: RawJogoPayload): Jogo {
  if (!jogo) return jogo;

  // Se já possui os campos canônicos preenchidos (formato mock/frontend), preserva o objeto original intacto
  if (jogo.titulo && jogo.descricaoClinica && jogo.manifesto) {
    return jogo as Jogo;
  }

  const raw = jogo;

  const titulo = raw.titulo || raw.nome || "Jogo Terapêutico";
  const versao = raw.versao || "1.0.0";
  const descricaoClinica = raw.descricaoClinica || raw.descricao || "";
  const objetivoCodigo =
    raw.objetivo_clinico ||
    raw.manifesto_json?.objetivo_clinico ||
    raw.objetivoTerapeutico ||
    raw.publico_alvo ||
    null;
  const objetivoTerapeutico = objetivoCodigo || "";

  const metricasRaw =
    raw.metricas_suportadas ||
    raw.manifesto_json?.metricas_suportadas ||
    [];

  const metricasSuportadas: MetricaSuportada[] = metricasRaw.map((m: { id_metrica: string; tipo_metrica?: string; tipo?: string; nome?: string; descricao?: string }) => ({
    id_metrica: m.id_metrica,
    nome: m.nome || m.id_metrica,
    tipo: (m.tipo_metrica || m.tipo) as TipoMetrica,
    tipo_metrica: m.tipo_metrica || m.tipo,
    descricao: m.descricao || m.nome || m.id_metrica,
  }));

  const objetivosClinicos =
    raw.manifesto?.objetivos_clinicos ?? raw.manifesto_json?.objetivos_clinicos;
  const gatilhosSuportados =
    raw.manifesto?.gatilhos_suportados ?? raw.manifesto_json?.gatilhos_suportados;

  const manifesto: ManifestoJogo = raw.manifesto
    ? {
        ...normalizarManifesto(raw.manifesto),
        ...(objetivosClinicos !== undefined ? { objetivos_clinicos: objetivosClinicos } : {}),
        ...(gatilhosSuportados !== undefined ? { gatilhos_suportados: gatilhosSuportados } : {}),
      }
    : {
        id_jogo: raw.manifesto_json?.id_jogo || String(raw.id),
        nome: titulo,
        versao,
        descricaoClinica,
        objetivoTerapeutico,
        objetivo_clinico: objetivoCodigo ?? undefined,
        ...(objetivosClinicos !== undefined ? { objetivos_clinicos: objetivosClinicos } : {}),
        ...(gatilhosSuportados !== undefined ? { gatilhos_suportados: gatilhosSuportados } : {}),
        metricasSuportadas,
        ...(raw.manifesto_json?.metricas_suportadas
          ? { metricas_suportadas: raw.manifesto_json.metricas_suportadas }
          : {}),
      };

  return {
    ...jogo,
    id: raw.id,
    titulo,
    versao,
    descricaoClinica,
    objetivoTerapeutico,
    objetivo_clinico: objetivoCodigo,
    bannerUrl: raw.bannerUrl || "",
    status_jogo: raw.status_ativo === false ? "desativado" : (raw.status_jogo || "ativo"),
    manifesto,
  };
}

export const jogosService = {
  /**
   * Lists all available therapeutic games applying search and objective filters.
   */
  listar: async (
    filtros?: JogoFiltroDTO | FiltrosJogos,
    options?: { signal?: AbortSignal },
  ): Promise<Jogo[]> => {
    return await withFallback(
      async () => {
        const params = serializarFiltros(filtros);
        const resposta = await http.get<
          JogosListaRespostaApi | Jogo[]
        >(ENDPOINTS.JOGOS.BASE, {
          params,
          ...(options?.signal ? { signal: options.signal } : {}),
        });

        let lista: Jogo[] = [];
        if (Array.isArray(resposta)) {
          lista = resposta;
        } else if ("data" in resposta && resposta.data) {
          if (Array.isArray(resposta.data)) {
            lista = resposta.data;
          } else if (
            typeof resposta.data === "object" &&
            "jogos" in (resposta.data as Record<string, unknown>) &&
            Array.isArray((resposta.data as { jogos?: Jogo[] }).jogos)
          ) {
            lista = (resposta.data as { jogos: Jogo[] }).jogos;
          }
        }
        let normalizados = lista.map(normalizarJogoSeNecessario);

        if (filtros?.busca && filtros.busca.trim()) {
          const termo = filtros.busca.trim().toLowerCase();
          normalizados = normalizados.filter(
            (j) =>
              j.titulo?.toLowerCase().includes(termo) ||
              j.descricaoClinica?.toLowerCase().includes(termo) ||
              j.objetivoTerapeutico?.toLowerCase().includes(termo) ||
              j.objetivo_clinico?.toLowerCase().includes(termo) ||
              formatarObjetivoClinico(
                j.objetivo_clinico || j.manifesto?.objetivo_clinico || j.objetivoTerapeutico,
              )
                .toLowerCase()
                .includes(termo),
          );
        }

        return normalizados;
      },
      () => listarJogosMock(filtros),
    );
  },

  /**
   * Retrieves detailed game information by ID or canonical slug.
   */
  buscarPorId: async (id: string): Promise<Jogo | null> => {
    if (!id || !id.trim()) return null;

    return await withFallback(
      async () => {
        const resposta = await http.get<JogoRespostaApi | Jogo>(
          ENDPOINTS.JOGOS.BY_ID(id),
        );
        if ("data" in resposta && resposta.data) {
          const payloadData = resposta.data;
          const jogo =
            "jogo" in payloadData && payloadData.jogo
              ? payloadData.jogo
              : (payloadData as Jogo);
          return normalizarJogoSeNecessario(jogo);
        }
        return resposta ? normalizarJogoSeNecessario(resposta as Jogo) : null;
      },
      () => buscarJogoMockPorId(id),
    );
  },

  /**
   * Retrieves technical and clinical manifest with strictly typed metrics.
   */
  obterManifesto: async (id: string): Promise<ManifestoJogo | null> => {
    if (!id || !id.trim()) return null;

    return await withFallback(
      async () => {
        const resposta = await http.get<
          JogoRespostaApi | ManifestoRespostaApi | ManifestoJogo | Jogo
        >(ENDPOINTS.JOGOS.BY_ID(id));

        if (resposta && "data" in resposta && resposta.data) {
          const d = resposta.data;
          if ("manifesto" in d && d.manifesto) {
            return normalizarManifesto(d.manifesto);
          }
          if ("jogo" in d && d.jogo) {
            return normalizarJogoSeNecessario(d.jogo).manifesto ?? null;
          }
          if ("manifesto_json" in d && d.manifesto_json) {
            return normalizarJogoSeNecessario(d as Jogo).manifesto ?? null;
          }
          if ("metricasSuportadas" in d || "metricas_suportadas" in d) {
            return normalizarManifesto(d as ManifestoJogo);
          }
          return normalizarJogoSeNecessario(d as Jogo).manifesto ?? null;
        }
        if (resposta && ("metricasSuportadas" in resposta || "metricas_suportadas" in resposta)) {
          return normalizarManifesto(resposta as ManifestoJogo);
        }
        return resposta
          ? normalizarJogoSeNecessario(resposta as Jogo).manifesto ?? null
          : null;
      },
      () => obterManifestoJogoMock(id),
    );
  },
};

export default jogosService;
