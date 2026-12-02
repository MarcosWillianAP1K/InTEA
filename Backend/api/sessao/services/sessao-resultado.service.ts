// ==============================================================================
// InTEA: Serviço de Consolidação dos Resultados da Sessão (Sprint 10 - Card 1.2)
// ==============================================================================
// Contrato 4 e TypeScript Estrito: Sem 'any'
// ==============================================================================

import { supabase } from '../../../core/supabase/supabase.client.js';
import { SessaoModel, STATUS_SESSAO, MODO_SESSAO, Sessao } from '../models/sessao.model.js';
import { RelatorioSessaoModel, RelatorioIAContrato } from '../models/relatorio.model.js';
import { AnotacaoClinicaModel } from '../../anotacao/models/anotacao.model.js';
import { SessaoIaAnaliseService } from './sessao-ia-analise.service.js';
import { TelemetriaModel, TelemetriaEvento } from '../../telemetria/models/telemetria.model.js';
import {
  TelemetriaAgregacaoService,
  TelemetriaConsolidada,
  classificarAcerto,
} from '../../telemetria/services/telemetria-agregacao.service.js';
import { ManifestoJogo } from '../../jogos/models/jogo.model.js';
import { validarUUID } from '../../../core/utils/validators.js';

function normalizarNivelEstresseNumerico(valor: unknown): number {
  if (typeof valor === 'number' && Number.isFinite(valor)) {
    return valor;
  }
  if (typeof valor === 'string') {
    const normalizado = valor.trim().toLowerCase();
    if (normalizado === 'baixo') return 1;
    if (normalizado === 'medio' || normalizado === 'médio') return 3;
    if (normalizado === 'alto') return 5;
    if (normalizado !== '') {
      const convertido = Number(normalizado);
      if (Number.isFinite(convertido)) {
        return convertido;
      }
    }
  }
  return 1;
}

function extrairGatilhosDda(
  contextoDda: Record<string, unknown> | null | undefined,
  gatilhosClinicos: unknown
): string[] {
  if (Array.isArray(contextoDda?.gatilhos_sensoriais_evitar)) {
    return contextoDda.gatilhos_sensoriais_evitar as string[];
  }
  if (Array.isArray(contextoDda?.gatilhos_a_evitar)) {
    return contextoDda.gatilhos_a_evitar as string[];
  }
  if (Array.isArray(gatilhosClinicos)) {
    return gatilhosClinicos as string[];
  }
  return [];
}

// ==============================================================================
// TIPAGENS ESTRITAS (Zero 'any')
// ==============================================================================

export interface SessaoResultadoJogo {
  id: string;
  nome: string;
  titulo?: string;
  versao: string;
  descricao?: string | null;
  manifesto_json?: unknown;
}

export interface SessaoResultadoTerapeuta {
  id: string;
  nome: string;
  registro_profissional?: string | null;
  crefito?: string | null;
  especialidade?: string | null;
}

export interface SessaoResultadoPaciente {
  id: string;
  nome: string;
  data_nascimento?: string | null;
  cpf?: string | null;
  idade_anos?: number;
  diagnostico?: string;
  gatilhos_evitar?: string[];
  nivel_estresse_inicial?: number;
}

export interface SessaoResultadoAnotacaoItem {
  id: string;
  terapeuta_id: string;
  conteudo: string;
  created_at: string;
}

export interface MetricasCardsResultado {
  pontuacao_geral: number;
  taxa_conclusao: number;
  total_toques: number;
  total_acertos: number;
  total_erros: number;
  taxa_precisao_percentual: number;
  tempo_medio_resposta_ms: number;
  estabilidade_foco: number;
  intervencoes_dda: number;
}

export interface GraficoEvolutivoTentativa {
  tentativa: number;
  segundo: number;
  tempoFormatado: string;
  tempo_resposta_segundos: number;
  acerto: boolean;
  data_hora?: string;
  id_metrica?: string;
  intervencaoDda?: {
    tipoIntervencao: string;
    momentoFormatado: string;
  } | null;
}

/** Evento bruto enxuto, para o front montar os gráficos da sessão segundo o manifesto. */
export interface EventoGraficoSessao {
  data_hora: string;
  id_metrica: string;
  valor: number | string;
}

export interface TelemetriaSessaoResultado {
  inicio: string;
  eventos: EventoGraficoSessao[];
}

function mapearTelemetriaSessao(eventos: TelemetriaEvento[], inicio: string): TelemetriaSessaoResultado {
  const enxutos: EventoGraficoSessao[] = [];
  for (const evt of eventos || []) {
    const idMetrica = evt.dados?.id_metrica;
    const valor = evt.dados?.valor;
    if (typeof idMetrica !== 'string' || !idMetrica) continue;
    if (typeof valor !== 'number' && typeof valor !== 'string') continue;
    enxutos.push({ data_hora: evt.data_hora, id_metrica: idMetrica, valor });
  }
  return { inicio, eventos: enxutos };
}

export interface GraficoEvolutivoResultado {
  tipo: 'intra_sessao';
  tempo_medio_referencia: number;
  tentativas: GraficoEvolutivoTentativa[];
}

export interface CabecalhoResultadoConsolidado {
  paciente: {
    id: string;
    nome: string;
    data_nascimento?: string | null;
    idade_anos: number;
    diagnostico: string;
    gatilhos_evitar: string[];
    nivel_estresse_inicial: number;
  } | null;
  terapeuta: {
    id: string;
    nome: string;
    registro_profissional: string;
    crefito?: string | null;
    especialidade?: string | null;
  } | null;
  jogo: {
    id: string;
    nome: string;
    titulo: string;
    versao: string;
    descricao?: string | null;
  } | null;
}

export interface SessaoResultadoConsolidado {
  // 1. Objeto sessao canônico
  sessao: {
    id: string;
    session_token: string;
    modo_sessao: 'sessao_clinica' | 'modo_livre';
    status_sessao: string;
    data_hora_inicio: string;
    data_hora_fim: string | null;
    duracao_segundos: number;
    duracao_formatada?: string;
    dispositivo_info?: Record<string, unknown> | null;
  };

  // 2. Categorias canônicas sem propriedades primitivas soltas na raiz
  jogo: SessaoResultadoJogo | null;
  terapeuta: SessaoResultadoTerapeuta | null;
  paciente: SessaoResultadoPaciente | null;
  relatorio: {
    conteudo: string | null;
    dados_ia_json: RelatorioIAContrato;
  } | null;
  anotacoes: SessaoResultadoAnotacaoItem[];

  // 3. Blocos consolidados ricos (Contrato 4 e Laudo pós, sessão)
  cabecalho: CabecalhoResultadoConsolidado;
  metricas_consolidadas: MetricasCardsResultado;
  insights_ia: RelatorioIAContrato | null;
  historico_evolutivo: GraficoEvolutivoResultado;
  telemetria_sessao: TelemetriaSessaoResultado;

  // Aliases para retrocompatibilidade opcional durante testes/transição
  metricas_cards?: MetricasCardsResultado;
  grafico_evolutivo?: GraficoEvolutivoResultado;
}

export interface RespostaResultadoService {
  sucesso: boolean;
  status: number;
  dados?: SessaoResultadoConsolidado;
  erro?: string;
}

// ==============================================================================
// FUNÇÕES AUXILIARES DE FORMATAÇÃO E ESTATÍSTICA (Puras e Determinísticas)
// ==============================================================================

/**
 * Calculates a patient's age in completed years based on an ISO birth date string.
 *
 * @param dataNascimento - Patient birth date in ISO 8601 format.
 * @returns Age in full completed years, or 0 if date is null or invalid.
 */
export function calcularIdadeAnos(dataNascimento?: string | null): number {
  if (!dataNascimento) return 0;
  const nascimento = new Date(dataNascimento);
  if (Number.isNaN(nascimento.getTime())) return 0;
  const hoje = new Date();
  let idade = hoje.getFullYear() - nascimento.getFullYear();
  const m = hoje.getMonth() - nascimento.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < nascimento.getDate())) {
    idade--;
  }
  return Math.max(0, idade);
}

/**
 * Formats a duration in seconds into a human-readable minutes and seconds string.
 *
 * @param segundos - Elapsed duration in seconds.
 * @returns Formatted duration string (e.g., '15 min 30s' or '45s').
 */
export function formatarDuracao(segundos: number): string {
  if (!segundos || segundos <= 0) return '0 min';
  const minutos = Math.floor(segundos / 60);
  const segRestantes = segundos % 60;
  if (minutos === 0) return `${segRestantes}s`;
  if (segRestantes === 0) return `${minutos} min`;
  return `${minutos} min ${segRestantes}s`;
}

/**
 * Formats a duration in seconds into standard MM:SS clinical stopwatch representation.
 *
 * @param segundos - Elapsed duration in seconds.
 * @returns Formatted MM:SS time string.
 */
function formatarMinutosSegundos(segundos: number): string {
  const m = Math.floor(segundos / 60);
  const s = segundos % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Compiles consolidated telemetry metrics and AI report data into summary card items.
 *
 * @param telemetria - Consolidated session telemetry object.
 * @param relatorio - Clinical session report record containing AI analysis payload.
 * @returns Structured performance metrics ready for top-level UI cards.
 */
function compilarMetricasCards(
  telemetria: TelemetriaConsolidada,
  relatorio: { dados_ia_json: RelatorioIAContrato } | null
): MetricasCardsResultado {
  const precisao = telemetria?.precisao || {
    total_toques: 0,
    total_acertos: 0,
    total_erros: 0,
    taxa_precisao_percentual: 0,
  };
  const tempoResp = telemetria?.tempo_resposta || { media: 0, unidade: 'segundos' };
  const estabilidade = telemetria?.estabilidade_atencao?.indice_estabilidade ?? 0;

  let tempoMedioMs = 0;
  if (tempoResp.media > 0) {
    tempoMedioMs =
      tempoResp.unidade === 'segundos' || tempoResp.media < 50
        ? Math.round(tempoResp.media * 1000)
        : Math.round(tempoResp.media);
  }

  const taxaConclusao =
    relatorio?.dados_ia_json?.resumo?.taxa_conclusao ?? (precisao.total_toques > 0 ? 100 : 0);
  const intervencoesDda = relatorio?.dados_ia_json?.resumo?.intervencoes_dda ?? 0;

  // Pontuação calculada determinística baseada na acurácia clínica
  const pontuacaoGeral = precisao.total_acertos * 10 + Math.round(precisao.taxa_precisao_percentual * 2);

  return {
    pontuacao_geral: pontuacaoGeral,
    taxa_conclusao: taxaConclusao,
    total_toques: precisao.total_toques,
    total_acertos: precisao.total_acertos,
    total_erros: precisao.total_erros,
    taxa_precisao_percentual: precisao.taxa_precisao_percentual,
    tempo_medio_resposta_ms: tempoMedioMs,
    estabilidade_foco: estabilidade,
    intervencoes_dda: intervencoesDda,
  };
}

/**
 * Extracts and maps raw telemetry trial events into chronological points for the evolutionary chart.
 *
 * @param eventos - Array of telemetry events recorded during the game session.
 * @param sessaoInicio - ISO timestamp marking the beginning of the session.
 * @param tempoMedioRef - Baseline average reaction time in milliseconds for reference.
 * @returns Array of chart attempts containing reaction time, correctness, and timestamps.
 */
function extrairTentativasGrafico(
  eventos: TelemetriaEvento[],
  sessaoInicio: string,
  tempoMedioRef: number
): GraficoEvolutivoTentativa[] {
  if (!eventos || eventos.length === 0) {
    return [];
  }

  const inicioMs = sessaoInicio
    ? new Date(sessaoInicio).getTime()
    : new Date(eventos[0].data_hora).getTime();

  // Mapear momentos de modulação DDA para enriquecer os pontos de tentativa
  const ddaMap = new Map<number, { tipoIntervencao: string; momentoFormatado: string }>();
  for (const evt of eventos) {
    const tipo = evt.tipo_evento?.toLowerCase() || '';
    const idMetrica = evt.dados?.id_metrica || '';
    if (tipo === 'modulacao_dda' || idMetrica === 'dda' || tipo === 'intervencao_dda') {
      const seg = Math.max(0, Math.round((new Date(evt.data_hora).getTime() - inicioMs) / 1000));
      const dadosRaw = evt.dados as Record<string, unknown> | undefined;
      const acao = dadosRaw?.acao ? String(dadosRaw.acao).replace(/_/g, ' ') : undefined;
      ddaMap.set(seg, {
        tipoIntervencao: String(evt.dados?.valor || acao || 'Ajuste de Dificuldade (DDA)'),
        momentoFormatado: formatarMinutosSegundos(seg),
      });
    }
  }

  const tentativas: GraficoEvolutivoTentativa[] = [];
  let index = 1;

  for (const evt of eventos) {
    const idMetrica = evt.dados?.id_metrica || '';
    const valor = evt.dados?.valor;

    const classificacao = classificarAcerto(evt);
    const isAcerto = classificacao === 'acerto';
    const isErro = classificacao === 'erro';
    const isTempo = typeof valor === 'number' && (idMetrica === 'tempo_resposta' || idMetrica === 'tempo_reacao');

    if (isAcerto || isErro || isTempo) {
      const segundo = Math.max(0, Math.round((new Date(evt.data_hora).getTime() - inicioMs) / 1000));
      let tempoResposta = isTempo ? Number((valor as number).toFixed(2)) : tempoMedioRef;
      if (tempoResposta > 100) {
        tempoResposta = Number((tempoResposta / 1000).toFixed(2));
      }

      let ddaProxima: { tipoIntervencao: string; momentoFormatado: string } | null = null;
      for (const [ddaSeg, ddaInfo] of ddaMap.entries()) {
        if (Math.abs(ddaSeg - segundo) <= 5) {
          ddaProxima = ddaInfo;
          break;
        }
      }

      tentativas.push({
        tentativa: index++,
        segundo,
        tempoFormatado: formatarMinutosSegundos(segundo),
        tempo_resposta_segundos: tempoResposta > 0 ? tempoResposta : tempoMedioRef,
        acerto: isAcerto || !isErro,
        data_hora: evt.data_hora,
        id_metrica: idMetrica || 'tempo_resposta',
        intervencaoDda: ddaProxima,
      });
    }
  }

  return tentativas;
}

// ==============================================================================
// CLASSE PRINCIPAL: SessaoResultadoService
// ==============================================================================

export class SessaoResultadoService {
  /**
   * Consolidates clinical and analytical result data for a finalized session.
   * Validates institutional permissions and suppresses clinical data for free-mode sessions.
   *
   * @param sessaoId - UUID of the session to retrieve.
   * @param terapeutaId - UUID of the requesting therapist.
   * @param isSuperAdmin - Whether the requesting user has super-admin privileges.
   * @returns Service response containing consolidated session results or an error payload.
   */
  static async obterResultadoConsolidado(
    sessaoId: string,
    terapeutaId: string,
    isSuperAdmin = false
  ): Promise<RespostaResultadoService> {
    try {
      // 1. Validação de sintaxe do identificador único (UUID)
      if (!sessaoId || !validarUUID(sessaoId)) {
        return {
          sucesso: false,
          status: 400,
          erro: 'O identificador da sessão informado deve ser um UUID válido.',
        };
      }

      // 2. Busca da sessão no banco de dados
      const sessao = await SessaoModel.buscarPorId(sessaoId);
      if (!sessao) {
        return {
          sucesso: false,
          status: 404,
          erro: 'Sessão clínica não encontrada.',
        };
      }

      // 3. Validação da Máquina de Estados (FSM)
      // Apenas sessões finalizadas possuem consolidação de resultados
      if (sessao.status_sessao !== STATUS_SESSAO.FINALIZADA) {
        return {
          sucesso: false,
          status: 400,
          erro: `A consulta consolidada de resultados só está disponível para sessões finalizadas. Status atual: '${sessao.status_sessao}'.`,
        };
      }

      // 4. Verificação de Visibilidade e Vínculo Institucional
      if (sessao.modo_sessao === MODO_SESSAO.SESSAO_CLINICA && sessao.paciente_id) {
        if (!isSuperAdmin) {
          // Consulta o perfil do terapeuta requisitante
          const { data: terapeutaReq, error: errTerapeuta } = await supabase
            .from('terapeuta')
            .select('id, clinica_id, is_super_admin, status_ativo')
            .eq('id', terapeutaId)
            .maybeSingle();

          if (errTerapeuta || !terapeutaReq) {
            return {
              sucesso: false,
              status: 403,
              erro: 'Acesso negado: perfil de terapeuta associado ao token não encontrado.',
            };
          }

          if (!terapeutaReq.is_super_admin) {
            if (!terapeutaReq.status_ativo) {
              return {
                sucesso: false,
                status: 403,
                erro: 'Acesso negado: a conta do terapeuta encontra-se inativa.',
              };
            }

            // Consulta paciente para verificar clínica
            const { data: paciente, error: errPaciente } = await supabase
              .from('paciente')
              .select('id, clinica_id, status_ativo')
              .eq('id', sessao.paciente_id)
              .maybeSingle();

            if (errPaciente || !paciente) {
              return {
                sucesso: false,
                status: 404,
                erro: 'Paciente vinculado à sessão não encontrado.',
              };
            }

            // Bloqueio institucional entre clínicas distintas
            if (paciente.clinica_id && terapeutaReq.clinica_id && paciente.clinica_id !== terapeutaReq.clinica_id) {
              return {
                sucesso: false,
                status: 403,
                erro: 'Acesso negado: o terapeuta pertence a uma instituição clínica diferente da do paciente.',
              };
            }

            // Verificação de vínculo ativo na tabela terapeuta_paciente
            const { data: vinculo, error: errVinculo } = await supabase
              .from('terapeuta_paciente')
              .select('paciente_id')
              .eq('terapeuta_id', terapeutaReq.id)
              .eq('paciente_id', sessao.paciente_id)
              .maybeSingle();

            if (errVinculo || !vinculo) {
              return {
                sucesso: false,
                status: 403,
                erro: 'Acesso negado: o terapeuta não possui vínculo ativo com este paciente.',
              };
            }
          }
        }
      }

      // 5. Cálculo determinístico da duração da sessão em segundos
      let duracaoSegundos = 0;
      if (sessao.data_hora_inicio && sessao.data_hora_fim) {
        const inicioMs = new Date(sessao.data_hora_inicio).getTime();
        const fimMs = new Date(sessao.data_hora_fim).getTime();
        duracaoSegundos = Math.max(0, Math.floor((fimMs - inicioMs) / 1000));
      }

      const duracaoFormatada = formatarDuracao(duracaoSegundos);

      // 6. Tratamento de Sessão em Modo Livre (Sem Persistência em Prontuário / Sem Dados Clínicos)
      if (sessao.modo_sessao === MODO_SESSAO.MODO_LIVRE || !sessao.paciente_id) {
        const [jogoRes, terapeutaRes, eventosLivre] = await Promise.all([
          supabase.from('jogo').select('id, nome, versao, descricao, manifesto_json').eq('id', sessao.jogo_id).maybeSingle(),
          supabase.from('terapeuta').select('id, nome, crefito, registro_profissional, especialidade').eq('id', sessao.terapeuta_id).maybeSingle(),
          TelemetriaModel.buscarPorSessaoId(sessao.id).catch(() => []),
        ]);

        const telemetriaLivre = TelemetriaAgregacaoService.agregarEventos(
          eventosLivre,
          (jogoRes?.data as { manifesto_json?: ManifestoJogo } | null)?.manifesto_json || null
        );

        const metricasLivre = compilarMetricasCards(telemetriaLivre, null);
        const tentativasLivre = extrairTentativasGrafico(eventosLivre, sessao.data_hora_inicio, telemetriaLivre.tempo_resposta.media);

        const jogoLivre = jogoRes.data as SessaoResultadoJogo | null;
        const terapeutaLivre = terapeutaRes.data as SessaoResultadoTerapeuta | null;

        return {
          sucesso: true,
          status: 200,
          dados: {
            sessao: {
              id: sessao.id,
              session_token: sessao.session_token,
              modo_sessao: 'modo_livre',
              status_sessao: sessao.status_sessao,
              data_hora_inicio: sessao.data_hora_inicio,
              data_hora_fim: sessao.data_hora_fim,
              duracao_segundos: duracaoSegundos,
              duracao_formatada: duracaoFormatada,
              dispositivo_info: (sessao.dispositivo_info as Record<string, unknown>) || null,
            },
            jogo: jogoLivre ? { ...jogoLivre, titulo: jogoLivre.nome } : null,
            terapeuta: terapeutaLivre,
            paciente: null, // Modo Livre: sem dados clínicos
            relatorio: null, // Modo Livre: sem dados clínicos
            anotacoes: [], // Modo Livre: sem dados clínicos
            cabecalho: {
              paciente: null, // Modo Livre: sem dados clínicos
              terapeuta: terapeutaLivre ? {
                id: terapeutaLivre.id,
                nome: terapeutaLivre.nome,
                registro_profissional: terapeutaLivre.registro_profissional || terapeutaLivre.crefito || 'CREFITO/CRP não informado',
                crefito: terapeutaLivre.crefito || null,
                especialidade: terapeutaLivre.especialidade || null,
              } : null,
              jogo: jogoLivre ? {
                id: jogoLivre.id,
                nome: jogoLivre.nome,
                titulo: jogoLivre.nome,
                versao: jogoLivre.versao,
                descricao: jogoLivre.descricao || null,
              } : null,
            },
            metricas_consolidadas: metricasLivre,
            metricas_cards: metricasLivre,
            insights_ia: null, // Modo Livre: sem dados clínicos
            historico_evolutivo: {
              tipo: 'intra_sessao',
              tempo_medio_referencia: telemetriaLivre.tempo_resposta.media,
              tentativas: tentativasLivre,
            },
            grafico_evolutivo: {
              tipo: 'intra_sessao',
              tempo_medio_referencia: telemetriaLivre.tempo_resposta.media,
              tentativas: tentativasLivre,
            },
            telemetria_sessao: mapearTelemetriaSessao(eventosLivre, sessao.data_hora_inicio),
          },
        };
      }

      // 7. Consolidação de Sessão Clínica: Busca concorrente e paralela das entidades
      const [relatorioRes, jogoRes, terapeutaRes, pacienteRes, anotacoesRes, dadosClinicosRes, eventos] = await Promise.all([
        RelatorioSessaoModel.buscarPorSessaoId(sessao.id),
        supabase.from('jogo').select('id, nome, versao, descricao, manifesto_json').eq('id', sessao.jogo_id).maybeSingle(),
        supabase.from('terapeuta').select('id, nome, crefito, registro_profissional, especialidade').eq('id', sessao.terapeuta_id).maybeSingle(),
        supabase.from('paciente').select('id, nome, data_nascimento, cpf').eq('id', sessao.paciente_id).maybeSingle(),
        AnotacaoClinicaModel.listarPorSessao(sessao.id),
        (async () => {
          try {
            const q = supabase.from('dados_clinicos');
            if (q && typeof (q as { select?: unknown }).select === 'function') {
              const res = await q.select('diagnostico_base, gatilhos_sensoriais').eq('paciente_id', sessao.paciente_id).maybeSingle();
              return res?.data || null;
            }
          } catch {
            // Ignora falhas de mock em testes unitários antigos
          }
          return null;
        })(),
        TelemetriaModel.buscarPorSessaoId(sessao.id).catch(() => []),
      ]);

      // Processamento e Agregação de Telemetria
      const telemetriaConsolidada = TelemetriaAgregacaoService.agregarEventos(
        eventos,
        (jogoRes?.data as { manifesto_json?: ManifestoJogo } | null)?.manifesto_json || null
      );

      // Montagem do bloco de relatório (Contrato 4)
      let relatorioConsolidado: { conteudo: string | null; dados_ia_json: RelatorioIAContrato } | null = null;

      if (relatorioRes && relatorioRes.dados_ia_json) {
        relatorioConsolidado = {
          conteudo: relatorioRes.conteudo,
          dados_ia_json: relatorioRes.dados_ia_json,
        };
      } else {
        // Sem relatório gravado: síntese a partir da telemetria real (nunca valores fixos)
        const relatorioEfetivo = SessaoIaAnaliseService.sintetizarRelatorio(
          sessao,
          telemetriaConsolidada,
          await SessaoIaAnaliseService.contarIntervencoesRegistradas(sessao.id)
        );

        if (relatorioEfetivo) {
          relatorioConsolidado = {
            conteudo: null,
            dados_ia_json: relatorioEfetivo,
          };
        }
      }

      // Montagem do bloco de anotações
      const anotacoesMapeadas: SessaoResultadoAnotacaoItem[] = (anotacoesRes || []).map((a) => ({
        id: a.id,
        terapeuta_id: a.terapeuta_id,
        conteudo: a.conteudo,
        created_at: a.created_at,
      }));

      // Extração de Diagnóstico e Gatilhos (e 3FN)
      const diagnosticoBase =
        dadosClinicosRes?.diagnostico_base || 'Não informado';
      const gatilhosDda = extrairGatilhosDda(
        sessao.contexto_dda_json,
        dadosClinicosRes?.gatilhos_sensoriais
      );
      const nivelEstresse = normalizarNivelEstresseNumerico(
        sessao.contexto_dda_json?.nivel_estresse_inicial ?? sessao.contexto_dda_json?.estresse_inicial ?? 1
      );

      const pacienteRaw = pacienteRes.data as SessaoResultadoPaciente | null;
      const idadeAnos = calcularIdadeAnos(pacienteRaw?.data_nascimento);

      const pacienteEnriquecido: SessaoResultadoPaciente | null = pacienteRaw
        ? {
          ...pacienteRaw,
          idade_anos: idadeAnos,
          diagnostico: diagnosticoBase,
          gatilhos_evitar: gatilhosDda,
          nivel_estresse_inicial: nivelEstresse,
        }
        : null;

      const jogoData = jogoRes.data as SessaoResultadoJogo | null;
      const terapeutaData = terapeutaRes.data as SessaoResultadoTerapeuta | null;

      // Métricas e Gráfico Intra-Sessão
      const metricasCards = compilarMetricasCards(telemetriaConsolidada, relatorioConsolidado);
      const tentativas = extrairTentativasGrafico(
        eventos,
        sessao.data_hora_inicio,
        telemetriaConsolidada.tempo_resposta.media
      );

      return {
        sucesso: true,
        status: 200,
        dados: {
          sessao: {
            id: sessao.id,
            session_token: sessao.session_token,
            modo_sessao: 'sessao_clinica',
            status_sessao: sessao.status_sessao,
            data_hora_inicio: sessao.data_hora_inicio,
            data_hora_fim: sessao.data_hora_fim,
            duracao_segundos: duracaoSegundos,
            duracao_formatada: duracaoFormatada,
            dispositivo_info: (sessao.dispositivo_info as Record<string, unknown>) || null,
          },
          jogo: jogoData ? { ...jogoData, titulo: jogoData.nome } : null,
          terapeuta: terapeutaData,
          paciente: pacienteEnriquecido,
          relatorio: relatorioConsolidado,
          anotacoes: anotacoesMapeadas,
          cabecalho: {
            paciente: pacienteEnriquecido
              ? {
                id: pacienteEnriquecido.id,
                nome: pacienteEnriquecido.nome,
                data_nascimento: pacienteEnriquecido.data_nascimento || null,
                idade_anos: idadeAnos,
                diagnostico: diagnosticoBase,
                gatilhos_evitar: gatilhosDda,
                nivel_estresse_inicial: nivelEstresse,
              }
              : null,
            terapeuta: terapeutaData
              ? {
                id: terapeutaData.id,
                nome: terapeutaData.nome,
                registro_profissional:
                  terapeutaData.registro_profissional ||
                  terapeutaData.crefito ||
                  'CREFITO/CRP não informado',
                crefito: terapeutaData.crefito || null,
                especialidade: terapeutaData.especialidade || null,
              }
              : null,
            jogo: jogoData
              ? {
                id: jogoData.id,
                nome: jogoData.nome,
                titulo: jogoData.nome,
                versao: jogoData.versao,
                descricao: jogoData.descricao || null,
              }
              : null,
          },
          metricas_consolidadas: metricasCards,
          metricas_cards: metricasCards,
          insights_ia: relatorioConsolidado?.dados_ia_json || null,
          historico_evolutivo: {
            tipo: 'intra_sessao',
            tempo_medio_referencia: telemetriaConsolidada.tempo_resposta.media,
            tentativas,
          },
          grafico_evolutivo: {
            tipo: 'intra_sessao',
            tempo_medio_referencia: telemetriaConsolidada.tempo_resposta.media,
            tentativas,
          },
          telemetria_sessao: mapearTelemetriaSessao(eventos, sessao.data_hora_inicio),
        },
      };
    } catch (error) {
      console.error('[SessaoResultadoService.obterResultadoConsolidado] Erro inesperado:', error);
      return {
        sucesso: false,
        status: 500,
        erro: 'Erro interno ao consultar resultado consolidado da sessão.',
      };
    }
  }
}
