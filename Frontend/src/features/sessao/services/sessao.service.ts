// ============================================================================
// SERVIÇO REST DO DOMÍNIO SESSÃO (sessao.service.ts)
// Consome os endpoints centralizados ENDPOINTS.SESSAO via http-client
// com fallback resiliente para bdmock.ts em caso de indisponibilidade.
// TypeScript Estrito: Sem uso de `any`
// ============================================================================

import { http, withFallback, ENDPOINTS } from "@/core/api";
import { tokenStorage } from "@/core/auth/token-storage";
import {
  USE_MOCK_DATA,
  renovarAccessToken,
  tratarFalhaAutenticacao,
} from "@/core/api/http-client";
import type { ManifestoJogo } from "@/features/jogos/types/jogos.types";
import type {
  Sessao,
  IniciarSessaoDTO,
  FinalizarSessaoDTO,
  StatusSessao,
  StatusSessaoDTO,
  ResultadoSessao,
  RelatorioIAResultado,
  MetricasConsolidadas,
  HistoricoEvolutivoResultado,
  TentativaGraficoResultado,
  TelemetriaSessaoResultado,
  EventoTelemetriaSessao,
  FinalizarSessaoResposta,
  BuscarResultadoResposta,
  SalvarAnotacaoPayload,
  SalvarAnotacaoResposta,
  AnotacaoClinicaResultado,
  FiltroSessaoDTO,
  RespostaListagemSessao,
  ContextoSugeridoDTO,
} from "../types/sessao.types";
import {
  iniciarSessaoMock,
  buscarSessaoMockPorId,
  buscarSessaoMockPorToken,
  consultarStatusMock,
  atualizarStatusSessaoMock,
  finalizarSessaoMock,
  cancelarSessaoMock,
  obterResultadoSessaoMock,
  exportarRelatorioSessaoMock,
  listarSessoesMock,
} from "../types/bdmock";

const API_BASE_URL =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ||
  "http://localhost:3000/api";

/**
 * Retrieves the stored JWT access token and constructs HTTP authorization headers for session requests.
 *
 * @returns Headers dictionary populated with Bearer token authentication if present.
 */
function obterAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  const token = tokenStorage.getAccessToken();

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  return headers;
}

/**
 * fetch autenticado que renova o access token ao receber 401 e repete a
 * requisição uma vez com o token novo. Se a renovação falhar, encerra a
 * sessão local e devolve a resposta 401 original.
 */
async function fetchAutenticado(
  url: string,
  init: Omit<RequestInit, "headers">,
): Promise<Response> {
  const resposta = await fetch(url, { ...init, headers: obterAuthHeaders() });
  if (resposta.status !== 401) return resposta;

  try {
    await renovarAccessToken();
  } catch {
    tratarFalhaAutenticacao();
    return resposta;
  }
  return fetch(url, { ...init, headers: obterAuthHeaders() });
}

function ehSessaoObjeto(valor: unknown): valor is Sessao {
  return (
    typeof valor === "object" &&
    valor !== null &&
    "id" in valor &&
    typeof valor.id === "string"
  );
}

function extrairSessaoResposta(
  resposta:
    | { data?: { sessao?: Sessao } | Sessao }
    | Sessao
    | null
    | undefined,
): Sessao | null {
  const bruto: unknown = resposta;
  if (!bruto || typeof bruto !== "object") return null;
  if ("data" in bruto && bruto.data && typeof bruto.data === "object") {
    const dataObj = bruto.data;
    if ("sessao" in dataObj && ehSessaoObjeto(dataObj.sessao)) {
      return dataObj.sessao;
    }
    return ehSessaoObjeto(dataObj) ? dataObj : null;
  }
  return ehSessaoObjeto(bruto) ? bruto : null;
}

/**
 * Normalizes consolidated outcome payload from backend (GET /api/sessao/:id/resultado) into UI ResultadoSessao interface.
 */
export function normalizarResultadoSessao(raw: unknown): ResultadoSessao {
  if (!raw || typeof raw !== "object") {
    return raw as ResultadoSessao;
  }

  const r = raw as Record<string, unknown>;
  const sessaoObj = (r.sessao && typeof r.sessao === "object" ? r.sessao : r) as Record<string, unknown>;
  const jogoObj = (r.jogo && typeof r.jogo === "object" ? r.jogo : null) as Record<string, unknown> | null;
  const pacienteObj = (r.paciente && typeof r.paciente === "object" ? r.paciente : null) as Record<string, unknown> | null;
  const terapeutaObj = (r.terapeuta && typeof r.terapeuta === "object" ? r.terapeuta : null) as Record<string, unknown> | null;
  const relatorioObj = (r.relatorio && typeof r.relatorio === "object" ? r.relatorio : {}) as Record<string, unknown>;
  const iaJsonRaw =
    r.dados_ia && typeof r.dados_ia === "object"
      ? r.dados_ia
      : r.insights_ia && typeof r.insights_ia === "object"
        ? r.insights_ia
        : relatorioObj.dados_ia_json && typeof relatorioObj.dados_ia_json === "object"
          ? relatorioObj.dados_ia_json
          : null;
  const iaJson = (iaJsonRaw || {}) as Record<string, unknown>;

  const rawMetricasConsolidadas =
    r.metricas_consolidadas && typeof r.metricas_consolidadas === "object"
      ? (r.metricas_consolidadas as Record<string, unknown>)
      : r.metricas_cards && typeof r.metricas_cards === "object"
        ? (r.metricas_cards as Record<string, unknown>)
        : null;

  const numeroOuNulo = (val: unknown): number | null => {
    if (typeof val === "number" && Number.isFinite(val)) return val;
    if (typeof val === "string" && val.trim() !== "") {
      const parsed = Number(val);
      return Number.isFinite(parsed) ? parsed : null;
    }
    return null;
  };

  const id = String(sessaoObj.id || r.id || "");
  const sessionToken = String(sessaoObj.session_token || r.session_token || "");
  const statusSessao = (sessaoObj.status_sessao || r.status_sessao || "finalizada") as StatusSessao;
  const dataHoraInicio = (sessaoObj.data_hora_inicio || r.data_hora_inicio) as string | undefined;
  const dataHoraFim = (sessaoObj.data_hora_fim || r.data_hora_fim) as string | null | undefined;
  const duracaoSegundos =
    numeroOuNulo(sessaoObj.duracao_segundos) ??
    numeroOuNulo(r.duracao_segundos) ??
    numeroOuNulo(rawMetricasConsolidadas?.duracao_segundos) ??
    0;
  const isModoLivre = sessaoObj.modo_sessao === "modo_livre" || Boolean(r.is_modo_livre) || !pacienteObj;

  const paciente = pacienteObj
    ? {
        id: String(pacienteObj.id),
        nome: String(pacienteObj.nome || "Paciente"),
        data_nascimento: pacienteObj.data_nascimento ? String(pacienteObj.data_nascimento) : undefined,
        diagnostico: pacienteObj.diagnostico ? String(pacienteObj.diagnostico) : undefined,
      }
    : null;

  const manifestoJsonJogo =
    jogoObj?.manifesto_json && typeof jogoObj.manifesto_json === "object"
      ? (jogoObj.manifesto_json as ManifestoJogo)
      : jogoObj?.manifesto && typeof jogoObj.manifesto === "object"
        ? (jogoObj.manifesto as ManifestoJogo)
        : null;

  const jogo = jogoObj
    ? {
        id: String(jogoObj.id),
        titulo: String(jogoObj.titulo || jogoObj.nome || "Jogo Terapêutico"),
        nome: jogoObj.nome ? String(jogoObj.nome) : undefined,
        versao: jogoObj.versao ? String(jogoObj.versao) : undefined,
        categoria: jogoObj.categoria ? String(jogoObj.categoria) : undefined,
        ...(manifestoJsonJogo ? { manifesto_json: manifestoJsonJogo } : {}),
      }
    : null;

  const terapeuta = terapeutaObj
    ? {
        id: String(terapeutaObj.id),
        nome: String(terapeutaObj.nome || "Terapeuta Responsável"),
        registro_profissional: terapeutaObj.registro_profissional
          ? String(terapeutaObj.registro_profissional)
          : terapeutaObj.crefito
            ? String(terapeutaObj.crefito)
            : undefined,
        crefito: terapeutaObj.crefito ? String(terapeutaObj.crefito) : null,
      }
    : null;

  const iaResumo = (iaJson.resumo && typeof iaJson.resumo === "object" ? iaJson.resumo : {}) as Record<string, unknown>;
  const taxaConclusao =
    numeroOuNulo(rawMetricasConsolidadas?.taxa_conclusao) ??
    numeroOuNulo(iaResumo.taxa_conclusao) ??
    numeroOuNulo(iaJson.taxa_conclusao_percentual);

  const intervencoesDda =
    numeroOuNulo(rawMetricasConsolidadas?.intervencoes_dda) ??
    numeroOuNulo(iaResumo.intervencoes_dda) ??
    numeroOuNulo(iaJson.intervencoes_dda) ??
    0;

  const conteudoRelatorio =
    typeof relatorioObj.conteudo === "string" && relatorioObj.conteudo.trim().length > 0
      ? relatorioObj.conteudo.trim()
      : null;

  const analisesIa: string[] = Array.isArray(iaJson.analises_ia)
    ? (iaJson.analises_ia as string[])
    : Array.isArray(iaJson.sugestoes_proxima_sessao)
      ? [
          ...(conteudoRelatorio ? [conteudoRelatorio] : []),
          ...(iaJson.sugestoes_proxima_sessao as string[]),
        ]
      : conteudoRelatorio
        ? [conteudoRelatorio]
        : [];

  const metricasConsolidadasIa = (iaJson.metricas_consolidadas && typeof iaJson.metricas_consolidadas === "object"
    ? iaJson.metricas_consolidadas
    : {}) as Record<string, unknown>;

  let metricasAgregadas: Array<{ id_metrica: string; valor_dominante: string | number; tendencia: "crescente" | "decrescente" | "estavel" }> = [];

  if (Array.isArray(iaJson.metricas_agregadas) && iaJson.metricas_agregadas.length > 0) {
    metricasAgregadas = iaJson.metricas_agregadas as Array<{
      id_metrica: string;
      valor_dominante: string | number;
      tendencia: "crescente" | "decrescente" | "estavel";
    }>;
  } else {
    if (metricasConsolidadasIa.tempo_resposta_medio_segundos !== undefined) {
      metricasAgregadas.push({
        id_metrica: "tempo_resposta",
        valor_dominante: `${metricasConsolidadasIa.tempo_resposta_medio_segundos}s`,
        tendencia: "crescente",
      });
    }
    if (metricasConsolidadasIa.precisao_acertos_percentual !== undefined) {
      metricasAgregadas.push({
        id_metrica: "precisao",
        valor_dominante: `${metricasConsolidadasIa.precisao_acertos_percentual}%`,
        tendencia: "estavel",
      });
    }
    if (iaJson.estabilidade_emocional_score !== undefined) {
      metricasAgregadas.push({
        id_metrica: "estabilidade_emocional",
        valor_dominante: `${iaJson.estabilidade_emocional_score}/10`,
        tendencia: "estavel",
      });
    }
  }

  const dadosIa: RelatorioIAResultado | null =
    iaJsonRaw !== null || conteudoRelatorio !== null
      ? {
          token_sessao: sessionToken,
          duracao_segundos: duracaoSegundos,
          resumo: {
            taxa_conclusao: taxaConclusao,
            intervencoes_dda: intervencoesDda,
          },
          analises_ia: analisesIa,
          metricas_agregadas: metricasAgregadas,
        }
      : null;

  const metricasConsolidadas: MetricasConsolidadas = {
    duracao_segundos: numeroOuNulo(rawMetricasConsolidadas?.duracao_segundos) ?? duracaoSegundos,
    taxa_conclusao: taxaConclusao,
    intervencoes_dda: intervencoesDda,
    pontuacao_geral: numeroOuNulo(rawMetricasConsolidadas?.pontuacao_geral),
    estabilidade_foco: numeroOuNulo(rawMetricasConsolidadas?.estabilidade_foco),
    taxa_precisao_percentual: numeroOuNulo(rawMetricasConsolidadas?.taxa_precisao_percentual),
    tempo_medio_resposta_ms: numeroOuNulo(rawMetricasConsolidadas?.tempo_medio_resposta_ms),
    total_acertos: numeroOuNulo(rawMetricasConsolidadas?.total_acertos),
    total_erros: numeroOuNulo(rawMetricasConsolidadas?.total_erros),
  };

  // Preservar historico_evolutivo retornado pelo backend (GET /api/sessao/:id/resultado)
  const rawHistorico = (r.historico_evolutivo || r.grafico_evolutivo) as Record<string, unknown> | undefined;
  const historicoEvolutivo: HistoricoEvolutivoResultado | null =
    rawHistorico && typeof rawHistorico === "object"
      ? {
          tipo: rawHistorico.tipo ? String(rawHistorico.tipo) : undefined,
          tempo_medio_referencia:
            rawHistorico.tempo_medio_referencia !== undefined
              ? Number(rawHistorico.tempo_medio_referencia)
              : undefined,
          tentativas: Array.isArray(rawHistorico.tentativas)
            ? (rawHistorico.tentativas as TentativaGraficoResultado[])
            : [],
        }
      : null;

  const rawTelemetriaSessao =
    r.telemetria_sessao && typeof r.telemetria_sessao === "object"
      ? (r.telemetria_sessao as Record<string, unknown>)
      : null;

  const telemetriaSessao: TelemetriaSessaoResultado | null = rawTelemetriaSessao
    ? {
        inicio:
          typeof rawTelemetriaSessao.inicio === "string"
            ? rawTelemetriaSessao.inicio
            : dataHoraInicio ?? null,
        eventos: Array.isArray(rawTelemetriaSessao.eventos)
          ? (rawTelemetriaSessao.eventos as Array<Record<string, unknown>>)
              .filter(
                (ev) =>
                  Boolean(ev) &&
                  typeof ev === "object" &&
                  typeof ev.data_hora === "string" &&
                  typeof ev.id_metrica === "string" &&
                  ((typeof ev.valor === "number" && Number.isFinite(ev.valor)) ||
                    typeof ev.valor === "string"),
              )
              .map(
                (ev): EventoTelemetriaSessao => ({
                  data_hora: ev.data_hora as string,
                  id_metrica: ev.id_metrica as string,
                  valor: ev.valor as number | string,
                }),
              )
          : [],
      }
    : null;

  const rawAnotacoes = Array.isArray(r.anotacoes) ? (r.anotacoes as Array<Record<string, unknown>>) : [];
  const anotacoes: AnotacaoClinicaResultado[] = rawAnotacoes.map((a) => ({
    id: String(a.id || `anot-${Date.now()}`),
    conteudo: String(a.conteudo || ""),
    terapeuta_id: String(a.terapeuta_id || terapeuta?.id || ""),
    terapeuta_nome: String(a.terapeuta_nome || terapeuta?.nome || "Terapeuta Responsável"),
    registro_profissional: String(
      a.registro_profissional || terapeuta?.registro_profissional || ""
    ),
    sessao_id: id,
    paciente_id: paciente?.id,
    created_at: String(a.created_at || new Date().toISOString()),
    updated_at: String(a.updated_at || a.created_at || new Date().toISOString()),
  }));

  return {
    id,
    session_token: sessionToken,
    status_sessao: statusSessao,
    data_hora_inicio: dataHoraInicio,
    data_hora_fim: dataHoraFim,
    duracao_segundos: duracaoSegundos,
    is_modo_livre: isModoLivre,
    paciente,
    jogo,
    terapeuta,
    metricas_consolidadas: metricasConsolidadas,
    dados_ia: dadosIa,
    historico_evolutivo: historicoEvolutivo,
    ...(telemetriaSessao ? { telemetria_sessao: telemetriaSessao } : {}),
    anotacoes,
  };
}

export const sessaoService = {
  /**
   * Generates or fetches a unique random pairing PIN code without persisting any session.
   */
  gerarCodigoPareamento: async (): Promise<string> => {
    return await withFallback(
      async () => {
        const resposta = await http.get<{
          data?: {
            token_pareamento?: { codigo?: string };
          };
        }>(ENDPOINTS.SESSAO.CODIGO_PAREAMENTO);
        return (
          resposta?.data?.token_pareamento?.codigo ||
          `${Math.floor(100 + Math.random() * 900)}-${Math.floor(100 + Math.random() * 900)}`
        );
      },
      () =>
        `${Math.floor(100 + Math.random() * 900)}-${Math.floor(100 + Math.random() * 900)}`
    );
  },
  /**
   * Starts a new clinical session or free play session.
   */
  iniciarSessao: async (dto: IniciarSessaoDTO): Promise<Sessao> => {
    return await withFallback(
      async () => {
        interface TokenPareamentoPayload {
          token?: string;
          codigo?: string;
          expira_em?: string;
        }
        const resposta = await http.post<
          | {
              data:
                | ({
                    sessao?: Sessao;
                    token_pareamento?: TokenPareamentoPayload;
                  } & Partial<Sessao>)
                | Sessao;
            }
          | Sessao
        >(ENDPOINTS.SESSAO.INICIAR, dto);

        let dados: Sessao;
        let tokenPareamento: TokenPareamentoPayload | undefined;

        if ("data" in resposta && resposta.data) {
          const dataObj = resposta.data as {
            sessao?: Sessao;
            token_pareamento?: TokenPareamentoPayload;
          } & Sessao;
          tokenPareamento = dataObj.token_pareamento;
          dados = dataObj.sessao || dataObj;
        } else {
          dados = resposta as Sessao;
        }

        const idNormalizado =
          dados.id ||
          (typeof dados.session_id === "string" ? dados.session_id : undefined);
        const tokenNormalizado =
          dados.session_token ||
          tokenPareamento?.token ||
          tokenPareamento?.codigo;
        const expiraEmNormalizado =
          (typeof dados.expira_em === "string" ? dados.expira_em : undefined) ||
          tokenPareamento?.expira_em;

        dados = {
          ...dados,
          ...(idNormalizado ? { id: idNormalizado } : {}),
          ...(tokenNormalizado ? { session_token: tokenNormalizado } : {}),
          ...(expiraEmNormalizado ? { expira_em: expiraEmNormalizado } : {}),
        };

        return dados;
      },
      () => iniciarSessaoMock(dto),
    );
  },

  /**
   * Retrieves session by UUID.
   */
  buscarPorId: async (id: string): Promise<Sessao | null> => {
    if (!id || !id.trim()) return null;

    return await withFallback(
      async () => {
        const resposta = await http.get<{ data: { sessao?: Sessao } | Sessao } | Sessao>(
          ENDPOINTS.SESSAO.BY_ID(id),
        );
        return extrairSessaoResposta(resposta);
      },
      () => buscarSessaoMockPorId(id),
    );
  },

  /**
   * Retrieves a session by pairing session_token.
   */
  buscarPorToken: async (token: string): Promise<Sessao | null> => {
    if (!token || !token.trim()) return null;

    return await withFallback(
      async () => {
        const resposta = await http.get<{ data: { sessao?: Sessao } | Sessao } | Sessao>(
          ENDPOINTS.SESSAO.BY_TOKEN(token),
        );
        return extrairSessaoResposta(resposta);
      },
      () => buscarSessaoMockPorToken(token),
    );
  },

  /**
   * Retrieves suggested clinical pre-session DDA context.
   */
  obterContextoSugerido: async (
    pacienteId: string,
  ): Promise<ContextoSugeridoDTO | null> => {
    if (!pacienteId || !pacienteId.trim()) return null;

    return await withFallback(
      async () => {
        interface RawSugestaoEnvelope {
          sugestao_contexto?: {
            nivel_estresse_sugerido?: "baixo" | "medio" | "alto" | string;
            gatilhos_sensoriais_cadastrados?: string[];
            objetivo_clinico_sugerido?: string;
            origem?: "anamnese_padrao" | "ultima_sessao" | string;
          };
          contexto_sugerido?: ContextoSugeridoDTO;
        }

        const resposta = await http.get<
          | {
              data: RawSugestaoEnvelope | ContextoSugeridoDTO;
            }
          | ContextoSugeridoDTO
        >(ENDPOINTS.SESSAO.CONTEXTO_SUGERIDO(pacienteId));

        if ("data" in resposta && resposta.data) {
          const raw = resposta.data as RawSugestaoEnvelope & Partial<ContextoSugeridoDTO>;
          if (raw.contexto_sugerido) {
            return raw.contexto_sugerido;
          }
          if (raw.sugestao_contexto) {
            const sc = raw.sugestao_contexto;
            const estresseNum =
              sc.nivel_estresse_sugerido === "alto"
                ? 5
                : sc.nivel_estresse_sugerido === "medio"
                  ? 3
                  : 1;
            return {
              origem: sc.origem === "ultima_sessao" ? "ultima_sessao" : "anamnese",
              estresse_inicial: estresseNum,
              nivel_estresse_autorrelatado:
                (sc.nivel_estresse_sugerido as "baixo" | "medio" | "alto") || "baixo",
              gatilhos_a_evitar:
                sc.gatilhos_sensoriais_cadastrados || ["som_alto", "luz_piscante"],
              objetivo_terapeutico: sc.objetivo_clinico_sugerido || "foco_atencional",
            };
          }
          return raw as ContextoSugeridoDTO;
        }
        return "origem" in resposta ? (resposta as ContextoSugeridoDTO) : null;
      },
      () => ({
        origem: "anamnese" as const,
        estresse_inicial: 1,
        nivel_estresse_autorrelatado: "baixo" as const,
        gatilhos_a_evitar: ["som_alto", "luz_piscante"],
        objetivo_terapeutico: "foco_atencional",
      }),
    );
  },

  /**
   * Queries tablet or VR connection status via pairing PIN/Token.
   */
  consultarStatusPorPin: async (
    tokenOuPin: string,
  ): Promise<StatusSessaoDTO | null> => {
    if (!tokenOuPin || !tokenOuPin.trim()) return null;

    return await withFallback(
      async () => {
        interface RawStatusEnvelope {
          sessao?: Record<string, unknown>;
          dispositivo?: {
            info?: StatusSessaoDTO["dispositivo_info"];
            presenca?: StatusSessaoDTO["presenca_dispositivo"];
          };
          presenca_dispositivo?: StatusSessaoDTO["presenca_dispositivo"];
        }
        const resposta = await http.get<
          { data: (RawStatusEnvelope & Partial<StatusSessaoDTO>) | StatusSessaoDTO } | StatusSessaoDTO
        >(ENDPOINTS.SESSAO.STATUS_BY_TOKEN(tokenOuPin));

        if ("data" in resposta && resposta.data) {
          const dataObj = resposta.data as RawStatusEnvelope & StatusSessaoDTO;
          if (dataObj.sessao && typeof dataObj.sessao === "object") {
            const sessao = dataObj.sessao;
            const disp = dataObj.dispositivo;
            return {
              id: String(sessao.id || ""),
              session_token: String(sessao.session_token || tokenOuPin),
              status_sessao: (sessao.status_sessao ||
                "aguardando_pareamento") as StatusSessao,
              modo_sessao: (sessao.modo_sessao || "sessao_clinica") as
                | "sessao_clinica"
                | "modo_livre",
              dispositivo_conectado: Boolean(
                sessao.dispositivo_conectado ?? disp?.presenca?.conectado,
              ),
              dispositivo_info:
                (sessao.dispositivo_info as StatusSessaoDTO["dispositivo_info"]) ??
                disp?.info ??
                null,
              expirado: Boolean(sessao.expirado ?? false),
              presenca_dispositivo:
                dataObj.presenca_dispositivo ?? disp?.presenca,
            };
          }
          return dataObj;
        }
        return (resposta as StatusSessaoDTO) ?? null;
      },
      () => consultarStatusMock(tokenOuPin),
    );
  },

  /**
   * Updates operational status of session (FSM).
   */
  atualizarStatus: async (
    id: string,
    status: string,
  ): Promise<Sessao | null> => {
    if (!id || !id.trim()) return null;

    return await withFallback(
      async () => {
        const resposta = await http.patch<{ data: { sessao?: Sessao } | Sessao } | Sessao>(
          ENDPOINTS.SESSAO.STATUS(id),
          { status },
        );
        return extrairSessaoResposta(resposta);
      },
      () => atualizarStatusSessaoMock(id, status),
    );
  },

  /**
   * Finalizes clinical session and synthesizes AI outcome report.
   */
  finalizarSessao: async (
    id: string,
    dto?: FinalizarSessaoDTO | string,
  ): Promise<ResultadoSessao> => {
    const payload =
      typeof dto === "string"
        ? { anotacoes_clinicas: dto }
        : dto || { anotacoes_clinicas: "" };

    return await withFallback(
      async () => {
        const resposta = await http.patch<
          { data: ResultadoSessao } | ResultadoSessao
        >(ENDPOINTS.SESSAO.FINALIZAR(id), payload);

        if ("data" in resposta && resposta.data) {
          return normalizarResultadoSessao(resposta.data);
        }
        return normalizarResultadoSessao(resposta);
      },
      () => finalizarSessaoMock(id, dto),
    );
  },

  /**
   * Cancels in-progress clinical session.
   */
  cancelarSessao: async (
    id: string,
    motivo?: string,
  ): Promise<{ sucesso: boolean; message?: string }> => {
    if (!id || !id.trim()) return { sucesso: false, message: "ID ausente" };

    return await withFallback(
      async () => {
        return await http.delete<{ sucesso: boolean; message?: string }>(
          ENDPOINTS.SESSAO.CANCELAR(id),
          { data: { motivo } },
        );
      },
      async () => {
        await cancelarSessaoMock(id, motivo);
        return { sucesso: true, message: "Sessão cancelada em modo mock" };
      },
    );
  },

  /**
   * Retrieves consolidated post-intervention session outcomes.
   */
  obterResultado: async (id: string): Promise<ResultadoSessao | null> => {
    if (!id || !id.trim()) return null;

    return await withFallback(
      async () => {
        const resposta = await http.get<
          { data: ResultadoSessao } | ResultadoSessao
        >(ENDPOINTS.SESSAO.RESULTADO(id));

        if ("data" in resposta && resposta.data) {
          return normalizarResultadoSessao(resposta.data);
        }
        return resposta ? normalizarResultadoSessao(resposta) : null;
      },
      () => obterResultadoSessaoMock(id),
    );
  },

  /**
   * Exports structured clinical session data.
   */
  exportarRelatorio: async (
    id: string,
  ): Promise<{ sucesso: boolean; data?: unknown; error?: string }> => {
    if (!id || !id.trim()) {
      return { sucesso: false, error: "Identificador de sessão ausente" };
    }

    try {
      const url = `${API_BASE_URL}/sessao/${encodeURIComponent(id.trim())}/exportar`;
      const response = await fetchAutenticado(url, {
        method: "GET",
        });

      if (!response.ok) {
        const errorJson = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        return {
          sucesso: false,
          error:
            errorJson?.error ||
            `Falha ao exportar relatório clínico (status ${response.status})`,
        };
      }

      const resultado = (await response.json()) as { data?: unknown };
      return {
        sucesso: true,
        data: resultado.data,
      };
    } catch (err: unknown) {
      if (USE_MOCK_DATA || import.meta.env.MODE === "test") {
        const dadosMock = await exportarRelatorioSessaoMock(id);
        return {
          sucesso: true,
          data: dadosMock,
        };
      }
      return {
        sucesso: false,
        error:
          err instanceof Error
            ? err.message
            : "Erro ao conectar com a API para exportar relatório",
      };
    }
  },

  // ==========================================================================
  // MÉTODOS DE COMPATIBILIDADE RETROATIVA (UI & Testes Existentes)
  // ==========================================================================

  /**
   * Finalizes session matching contract expected by Cockpit test suites.
   */
  finalizar: async (
    identificadorSessao: string,
    anotacoes?: string,
  ): Promise<FinalizarSessaoResposta> => {
    if (!identificadorSessao || !identificadorSessao.trim()) {
      return { sucesso: false, error: "Identificador de sessão ausente" };
    }

    try {
      const url = `${API_BASE_URL}/sessao/${encodeURIComponent(identificadorSessao.trim())}/finalizar`;
      const response = await fetchAutenticado(url, {
        method: "PATCH",
        body: JSON.stringify({
          anotacoes_clinicas: anotacoes || "",
        }),
      });

      if (!response.ok) {
        const errorJson = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        return {
          sucesso: false,
          error:
            errorJson?.error ||
            `Falha ao finalizar sessão (status ${response.status})`,
        };
      }

      const resultado = (await response.json()) as {
        data?: FinalizarSessaoResposta["data"];
      };
      return {
        sucesso: true,
        data: resultado.data,
      };
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Erro desconhecido ao conectar com a API";
      return {
        sucesso: false,
        error: msg,
      };
    }
  },

  /**
   * Fetches consolidated session outcome formatted as `BuscarResultadoResposta`.
   * Result Visualization: Combines session metadata, telemetry summaries, AI analysis, and clinical notes.
   *
   * @param id - UUID of the completed session
   * @returns Consolidated session outcome payload
   */
  buscarResultado: async (
    identificadorSessao: string,
  ): Promise<BuscarResultadoResposta> => {
    if (!identificadorSessao || !identificadorSessao.trim()) {
      return { sucesso: false, error: "Identificador de sessão ausente" };
    }

    try {
      const url = `${API_BASE_URL}/sessao/${encodeURIComponent(identificadorSessao.trim())}/resultado`;
      const response = await fetchAutenticado(url, {
        method: "GET",
        });

      if (!response.ok) {
        const errorJson = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        return {
          sucesso: false,
          status: response.status,
          error:
            errorJson?.error ||
            `Falha ao consultar resultado da sessão (status ${response.status})`,
        };
      }

      const resultado = (await response.json()) as {
        data?: unknown;
      };
      return {
        sucesso: true,
        data: normalizarResultadoSessao(resultado.data),
      };
    } catch (err: unknown) {
      if (USE_MOCK_DATA || import.meta.env.MODE === "test") {
        const dadosMock = await obterResultadoSessaoMock(identificadorSessao);
        if (dadosMock) {
          return {
            sucesso: true,
            data: normalizarResultadoSessao(dadosMock),
          };
        }
      }
      return {
        sucesso: false,
        error:
          err instanceof Error
            ? err.message
            : "Erro desconhecido ao buscar resultado",
      };
    }
  },

  /**
   * Saves clinical annotation matching contract consumed by BlocoAnotacoesClinicas.
   */
  salvarAnotacao: async (
    payload: SalvarAnotacaoPayload,
  ): Promise<SalvarAnotacaoResposta> => {
    if (!payload.conteudo || !payload.conteudo.trim()) {
      return {
        sucesso: false,
        error: "Conteúdo da anotação não pode ser vazio",
      };
    }

    try {
      const isEdicao = Boolean(payload.anotacaoId);
      const url = isEdicao
        ? `${API_BASE_URL}/anotacao/${encodeURIComponent(payload.anotacaoId!)}`
        : `${API_BASE_URL}/anotacao`;

      const method = isEdicao ? "PATCH" : "POST";
      const bodyPayload = isEdicao
        ? { conteudo: payload.conteudo.trim() }
        : {
            sessao_id: payload.sessaoId,
            paciente_id: payload.pacienteId,
            conteudo: payload.conteudo.trim(),
          };

      const response = await fetchAutenticado(url, {
        method,
        body: JSON.stringify(bodyPayload),
      });

      if (!response.ok) {
        const errorJson = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        return {
          sucesso: false,
          error:
            errorJson?.error ||
            `Falha ao salvar anotação clínica (status ${response.status})`,
        };
      }

      const resultado = (await response.json()) as {
        data?: AnotacaoClinicaResultado | { anotacao?: AnotacaoClinicaResultado };
      };
      const anotacao = (resultado.data && typeof resultado.data === "object" && "anotacao" in resultado.data)
        ? (resultado.data as { anotacao: AnotacaoClinicaResultado }).anotacao
        : (resultado.data as AnotacaoClinicaResultado);
      return {
        sucesso: true,
        data: anotacao,
      };
    } catch (err: unknown) {
      if (USE_MOCK_DATA || import.meta.env.MODE === "test") {
        return {
          sucesso: true,
          data: {
            id: payload.anotacaoId || `anot-mock-${Date.now()}`,
            conteudo: payload.conteudo.trim(),
            terapeuta_id: "a9849163-613f-4492-90cf-89985902d16e",
            sessao_id: payload.sessaoId,
            paciente_id: payload.pacienteId,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          },
        };
      }
      return {
        sucesso: false,
        error:
          err instanceof Error
            ? err.message
            : "Erro ao conectar com a API para salvar anotação clínica",
      };
    }
  },

  /**
   * Lists sessions supporting status, date, patient, game, and pagination filters.
   */
  listar: async (
    filtros?: FiltroSessaoDTO,
    options?: { signal?: AbortSignal },
  ): Promise<RespostaListagemSessao<Sessao>> => {
    return await withFallback(
      async () => {
        const params: Record<string, string> = {};
        if (filtros?.all !== undefined) params.all = String(filtros.all);
        if (filtros?.status) params.status = filtros.status;
        if (filtros?.data) params.data = filtros.data;
        if (filtros?.dataInicio) params.dataInicio = filtros.dataInicio;
        if (filtros?.dataFim) params.dataFim = filtros.dataFim;
        if (filtros?.pacienteId) params.pacienteId = filtros.pacienteId;
        if (filtros?.jogoId) params.jogoId = filtros.jogoId;
        if (filtros?.modo) params.modo = filtros.modo;
        if (filtros?.page !== undefined) params.page = String(filtros.page);
        if (filtros?.limit !== undefined) params.limit = String(filtros.limit);

        interface RawListarResponse {
          data?:
            | Sessao[]
            | {
                sessoes?: Sessao[];
                meta?: RespostaListagemSessao<Sessao>["meta"];
              };
          meta?: RespostaListagemSessao<Sessao>["meta"];
          message?: string;
        }

        const resposta = await http.get<RawListarResponse>(
          ENDPOINTS.SESSAO.BASE,
          {
            params,
            ...(options?.signal ? { signal: options.signal } : {}),
          },
        );

        const rawData = resposta.data;
        const sessoesArray: Sessao[] = Array.isArray(rawData)
          ? rawData
          : rawData && typeof rawData === "object" && Array.isArray(rawData.sessoes)
            ? rawData.sessoes
            : [];

        const metaObj: RespostaListagemSessao<Sessao>["meta"] =
          resposta.meta ||
          (rawData && !Array.isArray(rawData) && rawData.meta
            ? rawData.meta
            : {
                total: sessoesArray.length,
                page: filtros?.page ?? 1,
                limit: filtros?.limit ?? (sessoesArray.length || 10),
                totalPages: 1,
              });

        return {
          data: sessoesArray,
          meta: metaObj,
          message: resposta.message,
        };
      },
      () => listarSessoesMock(filtros),
    );
  },
};

export * from "../types/sessao.types";
export default sessaoService;
