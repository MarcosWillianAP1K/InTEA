// ==============================================================================
// InTEA: Serviço de Histórico Clínico e Séries por Jogo (Sprint 11)
// ==============================================================================
// - Prontuário Longitudinal (Separação: Histórico Geral vs Séries por Jogo)
// - Filtros e Paginação (sessaoId, dataInicio, dataFim, page, limit)
// - Segurança e Identidade Clínica
// - Expurgo de Sessões em Modo Livre (paciente_id = NULL)
// - Tipagem Estrita no Manifesto do Jogo (Rejeição 422 para métrica sem tipo)
// - Isolamento Institucional por Vínculo
// - Inalterabilidade do Histórico Clínico (Soft Delete de Relatórios)
// ==============================================================================

import {
  HistoricoSessaoModel,
  MetricasEngajamentoGeral,
  ResumoJogoPaciente,
  SessaoHistoricoItem,
} from '../models/historico.model.js';
import { AgregacaoMetrica, JogoModel, MetricaManifesto } from '../../jogos/models/jogo.model.js';
import { SessaoModel } from '../../sessao/models/sessao.model.js';
import { TelemetriaModel } from '../../telemetria/models/telemetria.model.js';
import {
  agregarMetricaCategorica,
  agregarMetricaNumerica,
  resolverAgregacao,
} from '../../telemetria/services/telemetria-agregacao.service.js';
import { PacienteServiceError } from './paciente.service.js';
import { validarUUID } from '../../../core/utils/validators.js';
import { supabase } from '../../../core/supabase/supabase.client.js';
import { historicoCache } from '../../../core/cache/historico.cache.js';

export const TIPOS_METRICA_VALIDOS = ['numerica', 'categorica', 'ordinal', 'booleana'] as const;

const MAPA_NOMES_METRICAS: Record<string, string> = {
  tempo_resposta: 'Tempo de Resposta',
  tempo_reacao: 'Tempo de Reação',
  tempo_reacao_ms: 'Tempo de Reação',
  nivel_frustracao: 'Nível de Frustração',
  tempo_fixacao: 'Tempo de Fixação Visual',
  estabilidade_toque: 'Estabilidade de Toque',
  precisao_auditiva: 'Precisão Auditiva',
  tolerancia_sonora: 'Tolerância Sonora',
  precisao: 'Taxa de Precisão',
  estabilidade_atencao: 'Estabilidade de Atenção',
  estabilidade_emocional: 'Estabilidade Emocional',
  nivel_atencao: 'Nível de Atenção',
  estagio_desafio: 'Estágio do Desafio',
  concluiu_sem_ajuda: 'Conclusão sem Ajuda',
};

/**
 * Resolves a human-readable display label for a game telemetry metric identifier.
 *
 * @param idMetrica - Canonical metric identifier from telemetry or game manifest.
 * @param nomeDeclarado - Optional explicit display label declared in the game manifest.
 * @returns Human-readable metric title in Brazilian Portuguese.
 */
function obterNomeLegivelMetrica(idMetrica: string, nomeDeclarado?: string): string {
  if (nomeDeclarado && nomeDeclarado.trim().length > 0) {
    return nomeDeclarado.trim();
  }
  const chave = idMetrica.trim().toLowerCase();
  if (MAPA_NOMES_METRICAS[chave]) {
    return MAPA_NOMES_METRICAS[chave];
  }
  return idMetrica
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letra) => letra.toUpperCase());
}

export interface FiltrosHistoricoGeralInput {
  dataInicio?: string;
  dataFim?: string;
}

export interface FiltrosHistoricoJogoInput {
  sessaoId?: string;
  dataInicio?: string;
  dataFim?: string;
  page?: number;
  limit?: number;
}

export interface FiltrosHistoricoInput extends FiltrosHistoricoGeralInput, FiltrosHistoricoJogoInput {
  jogoId?: string;
}

export interface PontoSerieMetrica {
  sessao_id: string;
  data_hora: string;
  rotulo?: string;
  valor: string | number | boolean | null;
  tendencia?: string | null;
}

export interface SerieMetricaJogo {
  id_metrica: string;
  nome_metrica?: string;
  tipo_metrica: string;
  unidade?: string;
  valores?: string[];
  /** Como cada ponto foi calculado; em contagem_por_valor com valor_alvo o ponto é o % do alvo. */
  agregacao: AgregacaoMetrica;
  valor_alvo?: string;
  pontos: PontoSerieMetrica[];
}

/**
 * Formatted response for General Patient Engagement History.
 * Clean and simplified data for profile cards.
 */
export interface RespostaHistoricoGeral {
  engajamento: MetricasEngajamentoGeral;
  jogos: ResumoJogoPaciente[];
  meta: {
    paciente_id: string;
    filtros?: FiltrosHistoricoGeralInput;
  };
}

/**
 * Formatted response for Specific Game History.
 * Time series of approved metrics from game manifest.
 */
export interface RespostaHistoricoJogo {
  jogo: {
    id: string | number;
    nome: string;
    versao: string;
  };
  metricas_declaradas: MetricaManifesto[];
  series_temporais: SerieMetricaJogo[];
  sessoes: SessaoHistoricoItem[];
  meta: {
    paciente_id: string;
    jogo_id: string;
    sessao_referencia_id: string | null;
    paginacao: {
      page: number;
      limit: number;
      total_registros: number;
    };
  };
}

export interface RespostaHistoricoPaciente {
  paciente_id: string;
  engajamento_geral: MetricasEngajamentoGeral;
  historico_por_jogo:
    | {
        tipo: 'detalhado';
        jogo: {
          id: string | number;
          nome: string;
          versao: string;
          metricas_suportadas: MetricaManifesto[];
        };
        sessoes: SessaoHistoricoItem[];
        series_temporais: SerieMetricaJogo[];
        paginacao: {
          page: number;
          limit: number;
          total_registros: number;
        };
      }
    | {
        tipo: 'catalogo';
        jogos: ResumoJogoPaciente[];
      };
}

export class PacienteHistoricoService {
  /**
   * Validates filter parameters and dates to guarantee temporal consistency.
   */
  static validarFiltros(filtros: FiltrosHistoricoInput): void {
    if (filtros.dataInicio && filtros.dataFim) {
      const inicio = new Date(filtros.dataInicio).getTime();
      const fim = new Date(filtros.dataFim).getTime();

      if (isNaN(inicio) || isNaN(fim)) {
        throw new PacienteServiceError('Formato de data inválido nos filtros de período.', 400);
      }

      if (inicio > fim) {
        throw new PacienteServiceError('A data inicial não pode ser posterior à data final.', 400);
      }
    }

    if (filtros.page !== undefined && (isNaN(filtros.page) || filtros.page < 1)) {
      throw new PacienteServiceError(
        'O parâmetro page deve ser um número inteiro maior ou igual a 1.',
        400
      );
    }

    if (filtros.limit !== undefined && (isNaN(filtros.limit) || filtros.limit < 1)) {
      throw new PacienteServiceError(
        'O parâmetro limit deve ser um número inteiro maior ou igual a 1.',
        400
      );
    }

    if (filtros.jogoId && !validarUUID(filtros.jogoId)) {
      throw new PacienteServiceError('O identificador do jogo deve ser um UUID válido.', 400);
    }

    if (filtros.sessaoId && !validarUUID(filtros.sessaoId)) {
      throw new PacienteServiceError('O identificador da sessão deve ser um UUID válido.', 400);
    }
  }

  /**
   * Checks whether the longitudinal materialized view can be queried in the current environment.
   *
   * @returns `true` if Supabase is configured or mocked for view queries, `false` otherwise.
   */
  private static podeConsultarViewMaterializada(): boolean {
    const url = process.env.SUPABASE_URL;
    const urlValida = typeof url === 'string' && url.trim().length > 0 && !url.includes('placeholder');
    if (urlValida) {
      return true;
    }
    const fromUnknown: unknown = supabase.from;
    if (typeof fromUnknown === 'function') {
      const mockCandidate = fromUnknown as unknown as Record<string, unknown>;
      if (mockCandidate._isMockFunction === true || typeof mockCandidate.getMockImplementation === 'function') {
        return true;
      }
    }
    return false;
  }

  /**
   * Route 1: General Patient History (universal engagement metrics and game catalog).
   * Returns clean, streamlined data for patient profile cards.
   * Leverages in-memory HistoricoCache (300s TTL) and PostgreSQL Materialized View
   * `vw_resumo_longitudinal_paciente` to ensure sub-50ms SLA.
   *
   * @param pacienteId - UUID of the patient.
   * @param filtros - Optional time range filters.
   */
  static async buscarHistoricoGeral(
    pacienteId: string,
    filtros: FiltrosHistoricoGeralInput = {}
  ): Promise<RespostaHistoricoGeral> {
    if (!pacienteId || !validarUUID(pacienteId)) {
      throw new PacienteServiceError('Identificador do paciente inválido ou ausente.', 400);
    }

    this.validarFiltros(filtros);

    const temFiltroTemporal = Boolean(filtros.dataInicio || filtros.dataFim);

    // 1. Consulta via Cache em Memória quando não há filtros temporais específicos (sub, 50ms)
    if (!temFiltroTemporal) {
      const emCache = historicoCache.get<RespostaHistoricoGeral>(pacienteId);
      if (emCache) {
        return emCache;
      }

      // 2. Tenta recuperar da View Materializada otimizada (vw_resumo_longitudinal_paciente)
      if (this.podeConsultarViewMaterializada()) {
        try {
          const consultaPromise = supabase
            .from('vw_resumo_longitudinal_paciente')
            .select('*')
            .eq('paciente_id', pacienteId)
            .maybeSingle();

          const timeoutPromise = new Promise<{ data: null; error: Error }>((resolve) =>
            setTimeout(() => resolve({ data: null, error: new Error('Timeout consulta view') }), 250)
          );

          const { data, error } = await Promise.race([consultaPromise, timeoutPromise]);

          if (!error && data) {
            const engajamentoView: MetricasEngajamentoGeral = {
              total_sessoes: Number(data.total_sessoes) || 0,
              total_iniciadas: Number(data.total_iniciadas) || 0,
              sessoes_finalizadas: Number(data.sessoes_finalizadas) || 0,
              sessoes_interrompidas: Number(data.sessoes_interrompidas) || 0,
              taxa_conclusao_porcentagem: Number(data.taxa_conclusao_porcentagem) || 0,
              taxa_conclusao: Number(data.taxa_conclusao) || 0,
              tempo_total_segundos: Number(data.tempo_total_segundos) || 0,
              tempo_medio_segundos: Number(data.tempo_medio_segundos) || 0,
            };
            const jogosView = (Array.isArray(data.jogos_resumo) ? data.jogos_resumo : []) as ResumoJogoPaciente[];

            const respostaView: RespostaHistoricoGeral = {
              engajamento: engajamentoView,
              jogos: jogosView,
              meta: {
                paciente_id: pacienteId,
              },
            };

            historicoCache.set(pacienteId, respostaView);
            return respostaView;
          }
        } catch {
          // Fallback resiliente para consulta dinâmica abaixo caso a view não esteja disponível
        }
      }
    }

    // 3. Fallback ou cálculo com filtros temporais via modelo tradicional
    const engajamento = await HistoricoSessaoModel.buscarMetricasEngajamentoGeral(pacienteId, {
      dataInicio: filtros.dataInicio,
      dataFim: filtros.dataFim,
    });

    if (!engajamento) {
      throw new PacienteServiceError('Falha ao processar métricas de engajamento do paciente.', 500);
    }

    const jogos = await HistoricoSessaoModel.listarJogosDoPaciente(pacienteId);
    if (!jogos) {
      throw new PacienteServiceError('Falha ao listar catálogo de jogos do paciente.', 500);
    }

    const resposta: RespostaHistoricoGeral = {
      engajamento,
      jogos,
      meta: {
        paciente_id: pacienteId,
        filtros: Object.keys(filtros).length > 0 ? filtros : undefined,
      },
    };

    if (!temFiltroTemporal) {
      historicoCache.set(pacienteId, resposta);
    }

    return resposta;
  }

  /**
   * Invalidates the in-memory cache of consolidated patient metrics (triggered after session closure).
   *
   * @param pacienteId - UUID of the patient whose history cache should be cleared.
   */
  static async invalidarCache(pacienteId: string): Promise<void> {
    await historicoCache.invalidarAssincrono(pacienteId);
  }

  /**
   * Route 2: Specific Game History.
   * Retrieves typed metrics from game manifest and plots evolutionary time series.
   * When `sessaoId` is provided, history is strictly bounded up to that session date.
   *
   * @param pacienteId - UUID of the patient.
   * @param jogoId - UUID of the therapeutic game.
   * @param filtros - Optional filters for reference session, dates, and pagination.
   */
  static async buscarHistoricoJogo(
    pacienteId: string,
    jogoId: string,
    filtros: FiltrosHistoricoJogoInput = {}
  ): Promise<RespostaHistoricoJogo> {
    if (!pacienteId || !validarUUID(pacienteId)) {
      throw new PacienteServiceError('Identificador do paciente inválido ou ausente.', 400);
    }

    if (!jogoId || !validarUUID(jogoId)) {
      throw new PacienteServiceError('Identificador do jogo deve ser um UUID válido.', 400);
    }

    this.validarFiltros(filtros);

    // Se uma sessão de referência foi informada, valida e limita o histórico até a data dela
    let dataFimEfetiva = filtros.dataFim;
    if (filtros.sessaoId) {
      const sessaoRef = await SessaoModel.buscarPorId(filtros.sessaoId);
      if (!sessaoRef) {
        throw new PacienteServiceError('Sessão de referência informada não encontrada.', 404);
      }
      if (sessaoRef.paciente_id !== pacienteId) {
        throw new PacienteServiceError('A sessão informada não pertence ao paciente especificado.', 400);
      }
      if (sessaoRef.jogo_id !== jogoId) {
        throw new PacienteServiceError('A sessão informada não pertence ao jogo especificado.', 400);
      }

      if (sessaoRef.status_sessao !== 'finalizada') {
        throw new PacienteServiceError(
          'A sessão de referência informada não foi finalizada. Apenas sessões clínicas concluídas podem ser usadas como ponto de corte temporal.',
          400
        );
      }

      dataFimEfetiva = sessaoRef.data_hora_fim!;
    }

    const jogo = await JogoModel.buscarPorId(jogoId);
    if (!jogo) {
      throw new PacienteServiceError('Jogo terapêutico não encontrado no catálogo.', 404);
    }

    // Validação Estrita de Tipagem no Manifesto (Fallback de Métrica Proibido)
    const manifesto = jogo.manifesto_json;
    const metricasSuportadas = manifesto?.metricas_suportadas;

    if (!manifesto || !Array.isArray(metricasSuportadas) || metricasSuportadas.length === 0) {
      throw new PacienteServiceError(
        `Violação da RN02: O jogo '${jogo.nome}' não possui métricas clínicas homologadas em seu manifesto.`,
        422,
        {
          regraViolada: 'RN02 - Fallback de Métrica Proibido',
          jogo_id: jogo.id,
          motivo: 'Manifesto sem métricas homologadas',
        }
      );
    }

    for (const metrica of metricasSuportadas) {
      const tipoDeclarado = metrica.tipo_metrica ? String(metrica.tipo_metrica).trim().toLowerCase() : '';
      if (!tipoDeclarado || !(TIPOS_METRICA_VALIDOS as readonly string[]).includes(tipoDeclarado)) {
        throw new PacienteServiceError(
          `Violação da RN02: A métrica '${metrica.id_metrica || 'desconhecida'}' do jogo '${jogo.nome}' não possui tipo clínico válido declarado no manifesto. É estritamente proibido fallback automático.`,
          422,
          {
            regraViolada: 'RN02 - Fallback de Métrica Proibido',
            id_metrica: metrica.id_metrica || 'desconhecida',
            tipo_declarado: metrica.tipo_metrica || null,
            tipos_permitidos: TIPOS_METRICA_VALIDOS,
          }
        );
      }
    }

    // Paginação e busca de sessões finalizadas com relatórios clínicos ativos
    const page = filtros.page || 1;
    const limit = filtros.limit || 20;
    const offset = (page - 1) * limit;

    const [sessoes, totalRegistros] = await Promise.all([
      HistoricoSessaoModel.buscarHistoricoPorJogo(
        pacienteId,
        jogoId,
        limit,
        offset,
        {
          dataInicio: filtros.dataInicio,
          dataFim: dataFimEfetiva,
        }
      ),
      HistoricoSessaoModel.contarHistoricoPorJogo(
        pacienteId,
        jogoId,
        {
          dataInicio: filtros.dataInicio,
          dataFim: dataFimEfetiva,
        }
      ),
    ]);

    if (!sessoes) {
      throw new PacienteServiceError('Falha ao consultar histórico de sessões do jogo.', 500);
    }

    // Caso alguma sessão possua dados_ia_json sem metricas_agregadas (ex.: formato metricas_consolidadas),
    // consulta os eventos de telemetria correspondentes para extrair os valores reais da sessão
    const telemetriaPorSessao = new Map<string, Awaited<ReturnType<typeof TelemetriaModel.buscarPorSessaoId>>>();
    for (const sessao of sessoes) {
      const dadosIA = sessao.dados_ia_json as {
        metricas_agregadas?: unknown[];
        metricas_consolidadas?: Record<string, unknown>;
      };
      if (dadosIA && !Array.isArray(dadosIA.metricas_agregadas) && dadosIA.metricas_consolidadas) {
        try {
          const evts = await TelemetriaModel.buscarPorSessaoId(sessao.sessao_id);
          if (Array.isArray(evts) && evts.length > 0) {
            telemetriaPorSessao.set(sessao.sessao_id, evts);
          }
        } catch {
          // Falha silenciosa caso telemetria não esteja disponível
        }
      }
    }

    // Ordena sessões cronologicamente para o gráfico (da mais antiga para a mais recente)
    const sessoesCronologicas = [...sessoes].sort(
      (a, b) => new Date(a.data_hora_fim).getTime() - new Date(b.data_hora_fim).getTime()
    );

    // Construção das séries temporais por métrica declarada
    const seriesTemporais: SerieMetricaJogo[] = metricasSuportadas.map((metrica) => {
      const metricaRaw = metrica as MetricaManifesto & { nome_metrica?: string };
      const nomeMetrica = obterNomeLegivelMetrica(metrica.id_metrica, metricaRaw.nome_metrica);

      const pontos: PontoSerieMetrica[] = sessoesCronologicas.map((sessao) => {
        let valorPonto: string | number | boolean | null = null;
        let tendenciaPonto: string | null = null;

        const dadosIA = sessao.dados_ia_json as {
          metricas_agregadas?: Array<{
            id_metrica: string;
            valor_dominante: string | number;
            tendencia?: string;
          }>;
          metricas_consolidadas?: Record<string, unknown>;
        };

        if (dadosIA && Array.isArray(dadosIA.metricas_agregadas)) {
          const metricaEncontrada = dadosIA.metricas_agregadas.find(
            (m) => m.id_metrica === metrica.id_metrica
          );
          if (metricaEncontrada) {
            valorPonto = metricaEncontrada.valor_dominante;
            tendenciaPonto = metricaEncontrada.tendencia || null;
          }
        }

        // Extração de telemetria real da sessão caso metricas_agregadas não esteja presente no JSON
        if (valorPonto === null) {
          const evts = telemetriaPorSessao.get(sessao.sessao_id);
          if (evts && evts.length > 0) {
            const evtsMetrica = evts.filter(
              (e) => e.dados?.id_metrica === metrica.id_metrica && e.dados?.valor !== undefined
            );
            if (evtsMetrica.length > 0) {
              const cronologicos = [...evtsMetrica].sort(
                (a, b) => new Date(a.data_hora || 0).getTime() - new Date(b.data_hora || 0).getTime()
              );
              if (metrica.tipo_metrica === 'numerica') {
                const nums = cronologicos
                  .map((e) => Number(e.dados.valor))
                  .filter((n) => !Number.isNaN(n));
                if (nums.length > 0) {
                  valorPonto = agregarMetricaNumerica(metrica.id_metrica, nums, metrica).valor_principal;
                }
              } else {
                const textos = cronologicos.map((e) => String(e.dados.valor));
                valorPonto = agregarMetricaCategorica(metrica.id_metrica, textos, metrica).valor_principal;
              }
            }
          }
        }

        // Fallback para campos equivalentes em metricas_consolidadas do relatório da sessão
        if (valorPonto === null && dadosIA?.metricas_consolidadas) {
          const mc = dadosIA.metricas_consolidadas;
          if (metrica.id_metrica === 'tempo_resposta' || metrica.id_metrica === 'tempo_reacao') {
            if (typeof mc.tempo_resposta_medio_segundos === 'number') {
              valorPonto = mc.tempo_resposta_medio_segundos;
            }
          } else if (metrica.id_metrica === 'precisao' || metrica.id_metrica === 'precisao_auditiva') {
            if (typeof mc.precisao_acertos_percentual === 'number') {
              valorPonto = mc.precisao_acertos_percentual;
            }
          }
        }

        return {
          sessao_id: sessao.sessao_id,
          data_hora: sessao.data_hora_fim,
          valor: valorPonto,
          tendencia: tendenciaPonto,
        };
      });

      return {
        id_metrica: metrica.id_metrica,
        nome_metrica: nomeMetrica,
        tipo_metrica: metrica.tipo_metrica,
        unidade: metrica.unidade,
        valores: metrica.valores,
        agregacao: resolverAgregacao(metrica, metrica.tipo_metrica === 'numerica' ? 'numerica' : 'categorica'),
        ...(metrica.valor_alvo !== undefined ? { valor_alvo: metrica.valor_alvo } : {}),
        pontos,
      };
    });

    return {
      jogo: {
        id: jogo.id,
        nome: jogo.nome,
        versao: jogo.versao,
      },
      metricas_declaradas: metricasSuportadas,
      series_temporais: seriesTemporais,
      sessoes,
      meta: {
        paciente_id: pacienteId,
        jogo_id: jogoId,
        sessao_referencia_id: filtros.sessaoId || null,
        paginacao: {
          page,
          limit,
          total_registros: totalRegistros,
        },
      },
    };
  }

  /**
   * Backward compatibility method for legacy history queries.
   */
  static async buscarHistoricoPaciente(
    pacienteId: string,
    filtros: FiltrosHistoricoInput = {}
  ): Promise<RespostaHistoricoPaciente> {
    if (filtros.jogoId) {
      const detalheJogo = await this.buscarHistoricoJogo(pacienteId, filtros.jogoId, filtros);
      const engajamento = await HistoricoSessaoModel.buscarMetricasEngajamentoGeral(pacienteId, {
        dataInicio: filtros.dataInicio,
        dataFim: filtros.dataFim,
      });

      return {
        paciente_id: pacienteId,
        engajamento_geral: engajamento || {
          total_sessoes: 0,
          total_iniciadas: 0,
          sessoes_finalizadas: 0,
          sessoes_interrompidas: 0,
          taxa_conclusao_porcentagem: 0,
          taxa_conclusao: 0,
          tempo_total_segundos: 0,
          tempo_medio_segundos: 0,
        },
        historico_por_jogo: {
          tipo: 'detalhado',
          jogo: {
            id: detalheJogo.jogo.id,
            nome: detalheJogo.jogo.nome,
            versao: detalheJogo.jogo.versao,
            metricas_suportadas: detalheJogo.metricas_declaradas,
          },
          sessoes: detalheJogo.sessoes,
          series_temporais: detalheJogo.series_temporais,
          paginacao: detalheJogo.meta.paginacao,
        },
      };
    }

    const geral = await this.buscarHistoricoGeral(pacienteId, filtros);
    return {
      paciente_id: pacienteId,
      engajamento_geral: geral.engajamento,
      historico_por_jogo: {
        tipo: 'catalogo',
        jogos: geral.jogos,
      },
    };
  }
}
