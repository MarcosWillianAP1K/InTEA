/**
 * ============================================================================
 * REST SERVICE FOR PATIENT DOMAIN
 * ============================================================================
 */

import { http, withFallback, ENDPOINTS } from "@/core/api";
import type {
  Paciente,
  TerapeutaPaciente,
  EspecialistaVinculado,
  CriarPacienteDTO,
  AtualizarPacienteDTO,
  FiltroPacienteDTO,
  VincularTerapeutaDTO,
  PacienteRespostaApi,
  EstadoConsentimento,
  PacientesListaRespostaApi,
  HistoricoRespostaApi,
  HistoricoGeralRespostaApi,
  HistoricoJogoRespostaApi,
} from "../types/paciente.types";
import type {
  FiltrosHistorico,
  RespostaHistoricoPaciente,
  MetricasEngajamentoGeral,
  ResumoJogoPaciente,
  HistoricoJogoDetalhado,
  MetricaManifestoJogo,
  SessaoHistoricoItem,
  SerieMetricaJogo,
} from "../types/historico.types";
import {
  listarPacientesMock,
  buscarPacienteMockPorId,
  criarPacienteMock,
  atualizarPacienteMock,
  inativarPacienteMock,
  reativarPacienteMock,
  listarTerapeutasPacienteMock,
  listarEspecialistasVinculadosMock,
  vincularTerapeutaMock,
  desvincularTerapeutaMock,
  buscarHistoricoPacienteMock,
  buscarHistoricoGeralMock,
  buscarHistoricoJogoMock,
} from "../types/bdmock";

/**
 * Converts filter DTO into HTTP query parameter record.
 */
function serializarFiltros(
  filtros?: FiltroPacienteDTO,
): Record<string, string> | undefined {
  if (!filtros) return undefined;

  const params: Record<string, string> = {};
  if (filtros.nome) params.nome = filtros.nome;
  if (filtros.idadeMin !== undefined) params.idadeMin = String(filtros.idadeMin);
  if (filtros.idadeMax !== undefined) params.idadeMax = String(filtros.idadeMax);
  if (filtros.incluirInativos !== undefined) {
    params.incluirInativos = String(filtros.incluirInativos);
  }
  if (filtros.all !== undefined) params.all = String(filtros.all);
  if (filtros.page !== undefined) params.page = String(filtros.page);
  if (filtros.limit !== undefined) params.limit = String(filtros.limit);

  return Object.keys(params).length > 0 ? params : undefined;
}

function montarBodyBuscaCpf(filtros: FiltroPacienteDTO): Record<string, unknown> {
  const body: Record<string, unknown> = { cpf: filtros.cpf?.trim() };
  if (filtros.nome) body.nome = filtros.nome;
  if (filtros.idadeMin !== undefined) body.idadeMin = filtros.idadeMin;
  if (filtros.idadeMax !== undefined) body.idadeMax = filtros.idadeMax;
  if (filtros.incluirInativos !== undefined) {
    body.incluirInativos = filtros.incluirInativos;
  }
  if (filtros.all !== undefined) body.all = filtros.all;
  if (filtros.page !== undefined) body.page = filtros.page;
  if (filtros.limit !== undefined) body.limit = filtros.limit;
  return body;
}

function normalizarDataInicioIso(data?: string): string | undefined {
  if (!data) return undefined;
  return data.includes("T") ? data : `${data}T00:00:00.000Z`;
}

function normalizarDataFimIso(data?: string): string | undefined {
  if (!data) return undefined;
  return data.includes("T") ? data : `${data}T23:59:59.999Z`;
}

function resolverPeriodoParaDatas(periodo: string): { dataInicio?: string; dataFim?: string } {
  const agora = new Date();
  const formatISO = (d: Date) => d.toISOString().split("T")[0];

  switch (periodo) {
    case "7d": {
      const inicio = new Date(agora);
      inicio.setDate(agora.getDate() - 7);
      return {
        dataInicio: normalizarDataInicioIso(formatISO(inicio)),
        dataFim: normalizarDataFimIso(formatISO(agora)),
      };
    }
    case "30d": {
      const inicio = new Date(agora);
      inicio.setDate(agora.getDate() - 30);
      return {
        dataInicio: normalizarDataInicioIso(formatISO(inicio)),
        dataFim: normalizarDataFimIso(formatISO(agora)),
      };
    }
    case "3m": {
      const inicio = new Date(agora);
      inicio.setMonth(agora.getMonth() - 3);
      return {
        dataInicio: normalizarDataInicioIso(formatISO(inicio)),
        dataFim: normalizarDataFimIso(formatISO(agora)),
      };
    }
    case "todos":
    case "personalizado":
    default:
      return {};
  }
}

/**
 * Converts clinical history filter DTO into HTTP query parameter record.
 */
function serializarFiltrosHistorico(
  filtros?: FiltrosHistorico,
): Record<string, string> | undefined {
  if (!filtros) return undefined;
  const params: Record<string, string> = {};

  if (filtros.periodo && filtros.periodo !== "personalizado" && filtros.periodo !== "todos") {
    const { dataInicio, dataFim } = resolverPeriodoParaDatas(filtros.periodo);
    if (dataInicio) params.dataInicio = dataInicio;
    if (dataFim) params.dataFim = dataFim;
  } else {
    const inicioNorm = normalizarDataInicioIso(filtros.dataInicio);
    const fimNorm = normalizarDataFimIso(filtros.dataFim);
    if (inicioNorm) params.dataInicio = inicioNorm;
    if (fimNorm) params.dataFim = fimNorm;
  }

  if (filtros.jogoId) params.jogoId = filtros.jogoId;
  if (filtros.sessaoId) params.sessaoId = filtros.sessaoId;
  if (filtros.page !== undefined) params.page = String(filtros.page);
  if (filtros.limit !== undefined) params.limit = String(filtros.limit);
  return Object.keys(params).length > 0 ? params : undefined;
}

/**
 * Extracts and normalizes patient data along with relational fields from an API response envelope.
 *
 * @param resposta - Raw API response payload or direct patient entity.
 * @returns Consolidated Patient object with populated relationships, or null if invalid.
 */
function extrairPaciente(resposta: PacienteRespostaApi | Paciente | null | undefined): Paciente | null {
  if (!resposta) return null;
  if ("id" in resposta && typeof (resposta as Paciente).id === "string") {
    return resposta as Paciente;
  }
  if ("data" in resposta && resposta.data) {
    const d = resposta.data;
    if ("paciente" in d && d.paciente) {
      const p: Paciente = { ...d.paciente };
      const responsaveisRaw =
        ("responsaveis" in d && d.responsaveis) ||
        (p.responsaveis && p.responsaveis.length > 0 ? p.responsaveis : undefined) ||
        ("responsavel" in d && d.responsavel ? [d.responsavel] : undefined);

      if (responsaveisRaw) {
        p.responsaveis = responsaveisRaw.map((r) => ({
          id: r.id,
          nome: r.nome,
          cpf: r.cpf ?? null,
          data_nascimento: r.data_nascimento ?? null,
          telefone: r.telefone,
          email: r.email ?? null,
          parentesco: r.parentesco ?? null,
          cep: r.cep ?? null,
          cidade: r.cidade ?? null,
          estado: r.estado ?? null,
          endereco: r.endereco ?? null,
          bairro: r.bairro ?? null,
          numero: r.numero ?? null,
          complemento: r.complemento ?? null,
          created_at: r.created_at,
          updated_at: r.updated_at,
        }));
      }
      if ("dados_clinicos" in d && d.dados_clinicos && !p.dados_clinicos) {
        p.dados_clinicos = d.dados_clinicos;
      }
      if ("gatilhos" in d && d.gatilhos && (!p.gatilhos || p.gatilhos.length === 0)) {
        p.gatilhos = d.gatilhos;
      }
      if ("laudos" in d && d.laudos && (!p.laudos || p.laudos.length === 0)) {
        p.laudos = d.laudos;
      }
      if ("terapeuta_responsavel_id" in d && d.terapeuta_responsavel_id && !p.terapeuta_responsavel_id) {
        p.terapeuta_responsavel_id = d.terapeuta_responsavel_id;
      }
      return p;
    }
    if ("id" in d && typeof (d as Paciente).id === "string") {
      return d as Paciente;
    }
  }
  return null;
}

function extrairStatusErro(erro: unknown): number | undefined {
  if (!erro || typeof erro !== "object") return undefined;
  const errObj = erro as {
    status?: number;
    statusCode?: number;
    response?: { status?: number };
  };
  return errObj.status ?? errObj.statusCode ?? errObj.response?.status;
}

function criarErroSemantico(mensagem: string, status: number): Error & { status: number } {
  const err = new Error(mensagem) as Error & { status: number };
  err.status = status;
  return err;
}

function normalizarEspecialistaVinculado(
  item: TerapeutaPaciente | EspecialistaVinculado,
  index?: number,
): EspecialistaVinculado {
  if ("terapeuta_id" in item) {
    const t = item.terapeuta;
    const papelEquipe = item.papel_equipe ?? "Equipe Multidisciplinar";
    const ehResponsavel =
      item.eh_responsavel ??
      t?.eh_responsavel ??
      (papelEquipe === "Especialista Responsável" || index === 0);
    return {
      id: t?.id ?? item.terapeuta_id,
      nome: t?.nome ?? "Especialista da Equipe",
      email: t?.email ?? null,
      telefone: t?.telefone ?? null,
      crp: t?.crp ?? null,
      crefito: t?.crefito ?? null,
      registro_profissional: t?.registro_profissional ?? t?.crefito ?? t?.crp ?? null,
      especialidade: t?.especialidade ?? "Equipe Multidisciplinar",
      papel_equipe: papelEquipe,
      eh_responsavel: ehResponsavel,
      created_at: item.created_at,
      status_ativo: t?.status_ativo ?? true,
    };
  }
  const papelEquipe = item.papel_equipe ?? "Equipe Multidisciplinar";
  const ehResponsavel =
    item.eh_responsavel ??
    (papelEquipe === "Especialista Responsável" || index === 0);
  return {
    id: item.id,
    nome: item.nome,
    email: item.email ?? null,
    telefone: item.telefone ?? null,
    crp: item.crp ?? null,
    crefito: item.crefito ?? null,
    registro_profissional:
      item.registro_profissional ?? item.crefito ?? item.crp ?? null,
    especialidade: item.especialidade ?? "Equipe Multidisciplinar",
    papel_equipe: papelEquipe,
    eh_responsavel: ehResponsavel,
    created_at: item.created_at,
    status_ativo: item.status_ativo ?? true,
  };
}

export const pacienteService = {
  /**
   * Lists registered patients applying search, age, and pagination filters.
   */
  listar: async (
    filtros?: FiltroPacienteDTO,
    options?: { signal?: AbortSignal },
  ): Promise<Paciente[]> => {
    return await withFallback(
      async () => {
        let resposta: PacientesListaRespostaApi | Paciente[];

        if (filtros?.cpf && filtros.cpf.trim()) {
          const body = montarBodyBuscaCpf(filtros);
          resposta = await http.post<PacientesListaRespostaApi | Paciente[]>(
            ENDPOINTS.PACIENTE.BUSCAR,
            body,
            ...(options?.signal ? [{ signal: options.signal }] : []),
          );
        } else {
          const params = serializarFiltros(filtros);
          resposta = await http.get<PacientesListaRespostaApi | Paciente[]>(
            ENDPOINTS.PACIENTE.BASE,
            {
              params,
              ...(options?.signal ? { signal: options.signal } : {}),
            },
          );
        }

        if (Array.isArray(resposta)) {
          return resposta;
        }
        if (resposta && "data" in resposta && resposta.data) {
          if (Array.isArray(resposta.data)) {
            return resposta.data;
          }
          if ("pacientes" in resposta.data && Array.isArray(resposta.data.pacientes)) {
            return resposta.data.pacientes;
          }
        }
        return [];
      },
      () => listarPacientesMock(filtros),
    );
  },

  /**
   * Retrieves full record and patient profile by UUID.
   */
  buscarPorId: async (
    id: string,
    options?: { signal?: AbortSignal },
  ): Promise<Paciente | null> => {
    if (!id || !id.trim()) return null;

    return await withFallback(
      async () => {
        const resposta = await http.get<PacienteRespostaApi | Paciente>(
          ENDPOINTS.PACIENTE.BY_ID(id),
          ...(options?.signal ? [{ signal: options.signal }] : []),
        );
        return extrairPaciente(resposta);
      },
      () => buscarPacienteMockPorId(id),
    );
  },

  /**
   * Registers a new patient along with primary guardian.
   */
  criar: async (dto: CriarPacienteDTO): Promise<Paciente> => {
    return await withFallback(
      async () => {
        const resposta = await http.post<PacienteRespostaApi | Paciente>(
          ENDPOINTS.PACIENTE.BASE,
          dto,
        );
        const p = extrairPaciente(resposta);
        if (!p) {
          throw new Error("Falha ao instanciar paciente retornado pela API.");
        }
        return p;
      },
      () => criarPacienteMock(dto),
    );
  },

  /**
   * Updates demographic and clinical profile data of patient.
   */
  atualizar: async (
    id: string,
    dto: AtualizarPacienteDTO,
  ): Promise<Paciente | null> => {
    if (!id || !id.trim()) return null;

    return await withFallback(
      async () => {
        const resposta = await http.put<PacienteRespostaApi | Paciente>(
          ENDPOINTS.PACIENTE.BY_ID(id),
          dto,
        );
        return extrairPaciente(resposta);
      },
      () => atualizarPacienteMock(id, dto),
    );
  },

  /**
   * Deactivates patient preserving clinical medical record (Soft Delete).
   */
  inativar: async (id: string): Promise<Paciente | null> => {
    if (!id || !id.trim()) return null;

    return await withFallback(
      async () => {
        const resposta = await http.delete<PacienteRespostaApi | Paciente>(
          ENDPOINTS.PACIENTE.BY_ID(id),
        );
        return extrairPaciente(resposta);
      },
      () => inativarPacienteMock(id),
    );
  },

  /**
   * Reactivates a previously deactivated patient.
   */
  reativar: async (id: string): Promise<Paciente | null> => {
    if (!id || !id.trim()) return null;

    return await withFallback(
      async () => {
        const resposta = await http.patch<PacienteRespostaApi | Paciente>(
          ENDPOINTS.PACIENTE.REATIVAR(id),
        );
        return extrairPaciente(resposta);
      },
      () => reativarPacienteMock(id),
    );
  },

  /**
   * Fetches the current parental consent (TCLE) state for a patient.
   */
  obterConsentimento: async (id: string): Promise<EstadoConsentimento> => {
    if (!id || !id.trim()) return { vigente: false, registrado_em: null };

    return await withFallback(
      async () => {
        const resposta = await http.get<{
          data?: {
            vigente?: boolean;
            ultimo_consentimento?: { created_at?: string } | null;
          };
        }>(ENDPOINTS.PACIENTE.CONSENTIMENTO(id));
        return {
          vigente: Boolean(resposta.data?.vigente),
          registrado_em: resposta.data?.ultimo_consentimento?.created_at ?? null,
        };
      },
      () => ({ vigente: false, registrado_em: null }),
    );
  },

  /**
   * Records parental consent (TCLE) as a new immutable entry in the consent trail.
   */
  registrarConsentimento: async (id: string): Promise<EstadoConsentimento> => {
    return await withFallback(
      async () => {
        const resposta = await http.post<{ data?: { created_at?: string } }>(
          ENDPOINTS.PACIENTE.CONSENTIMENTO(id),
          { consentimento_concedido: true },
        );
        return {
          vigente: true,
          registrado_em: resposta.data?.created_at ?? new Date().toISOString(),
        };
      },
      () => ({ vigente: true, registrado_em: new Date().toISOString() }),
    );
  },

  /**
   * Lists multidisciplinary team therapists associated with patient.
   */
  listarTerapeutas: async (id: string): Promise<TerapeutaPaciente[]> => {
    if (!id || !id.trim()) return [];

    return await withFallback(
      async () => {
        const resposta = await http.get<
          | { data: TerapeutaPaciente[] | { terapeutas: TerapeutaPaciente[] } }
          | TerapeutaPaciente[]
        >(ENDPOINTS.PACIENTE.TERAPEUTAS(id));

        if (Array.isArray(resposta)) {
          return resposta;
        }
        if (resposta && "data" in resposta && resposta.data) {
          if (Array.isArray(resposta.data)) {
            return resposta.data;
          }
          if ("terapeutas" in resposta.data && Array.isArray(resposta.data.terapeutas)) {
            return resposta.data.terapeutas;
          }
        }
        return [];
      },
      () => listarTerapeutasPacienteMock(id),
    );
  },

  /**
   * Lists normalized multidisciplinary specialists linked to patient.
   */
  listarTerapeutasVinculados: async (
    pacienteId: string,
    options?: { signal?: AbortSignal },
  ): Promise<EspecialistaVinculado[]> => {
    if (!pacienteId || !pacienteId.trim()) return [];

    let erroSemantico: (Error & { status: number }) | null = null;

    const resultado = await withFallback(
      async () => {
        try {
          const resposta = await http.get<
            | {
                data:
                  | Array<TerapeutaPaciente | EspecialistaVinculado>
                  | { terapeutas: Array<TerapeutaPaciente | EspecialistaVinculado> };
              }
            | Array<TerapeutaPaciente | EspecialistaVinculado>
          >(
            ENDPOINTS.PACIENTE.TERAPEUTAS(pacienteId),
            ...(options?.signal ? [{ signal: options.signal }] : []),
          );

          let listaBruta: Array<TerapeutaPaciente | EspecialistaVinculado> = [];
          if (Array.isArray(resposta)) {
            listaBruta = resposta;
          } else if (resposta && "data" in resposta && resposta.data) {
            if (Array.isArray(resposta.data)) {
              listaBruta = resposta.data;
            } else if (
              "terapeutas" in resposta.data &&
              Array.isArray(resposta.data.terapeutas)
            ) {
              listaBruta = resposta.data.terapeutas;
            }
          }

          return listaBruta.map(normalizarEspecialistaVinculado);
        } catch (err) {
          const status = extrairStatusErro(err);
          if (status === 403) {
            erroSemantico = criarErroSemantico(
              err instanceof Error && err.message
                ? err.message
                : "Acesso negado (403): você não possui vínculo ativo na clínica deste paciente.",
              403,
            );
          }
          throw err;
        }
      },
      async () => {
        if (erroSemantico) throw erroSemantico;
        return await listarEspecialistasVinculadosMock(pacienteId);
      },
    );

    return resultado;
  },

  /**
   * Associates a therapist from same clinic with patient.
   */
  vincularTerapeuta: async (
    pacienteId: string,
    terapeutaIdOrDto: string | VincularTerapeutaDTO,
  ): Promise<{ message: string }> => {
    const terapeutaId =
      typeof terapeutaIdOrDto === "string"
        ? terapeutaIdOrDto
        : terapeutaIdOrDto.terapeuta_id;
    const payload: VincularTerapeutaDTO = { terapeuta_id: terapeutaId };

    let erroSemantico: (Error & { status: number }) | null = null;

    return await withFallback(
      async () => {
        try {
          return await http.post<{ message: string }>(
            ENDPOINTS.PACIENTE.TERAPEUTAS(pacienteId),
            payload,
          );
        } catch (err) {
          const status = extrairStatusErro(err);
          if (status === 403) {
            erroSemantico = criarErroSemantico(
              err instanceof Error && err.message
                ? err.message
                : "Acesso negado (403): não é permitido vincular especialistas de outra clínica.",
              403,
            );
          } else if (status === 409) {
            erroSemantico = criarErroSemantico(
              err instanceof Error && err.message
                ? err.message
                : "Conflito (409): este especialista já integra a Equipe Multidisciplinar do paciente.",
              409,
            );
          }
          throw err;
        }
      },
      async () => {
        if (erroSemantico) throw erroSemantico;
        return await vincularTerapeutaMock(pacienteId, terapeutaId);
      },
    );
  },

  /**
   * Unlinks a therapist from patient.
   */
  buscarHistorico: async (
    pacienteId: string,
    filtros?: FiltrosHistorico,
  ): Promise<RespostaHistoricoPaciente> => {
    return await withFallback(
      async () => {
        const params = serializarFiltrosHistorico(filtros);
        if (params && params.jogoId) {
          delete params.jogoId;
        }
        const resposta = await http.get<
          | HistoricoRespostaApi
          | RespostaHistoricoPaciente
          | {
              data?: {
                engajamento?: MetricasEngajamentoGeral;
                jogos?: ResumoJogoPaciente[];
                meta?: unknown;
              };
              engajamento?: MetricasEngajamentoGeral;
              jogos?: ResumoJogoPaciente[];
            }
        >(ENDPOINTS.PACIENTE.HISTORICO(pacienteId), { params });

        if (resposta && "data" in resposta && resposta.data) {
          const d = resposta.data as
            | RespostaHistoricoPaciente
            | {
                engajamento?: MetricasEngajamentoGeral;
                jogos?: ResumoJogoPaciente[];
              };
          if ("engajamento_geral" in d) {
            return d as RespostaHistoricoPaciente;
          }
          if ("engajamento" in d && d.engajamento) {
            return {
              paciente_id: pacienteId,
              engajamento_geral: d.engajamento,
              historico_por_jogo: {
                tipo: "catalogo",
                jogos: d.jogos || [],
              },
            };
          }
        }
        if (resposta && "engajamento_geral" in resposta) {
          return resposta as RespostaHistoricoPaciente;
        }
        if (resposta && "engajamento" in resposta && resposta.engajamento) {
          return {
            paciente_id: pacienteId,
            engajamento_geral: resposta.engajamento,
            historico_por_jogo: {
              tipo: "catalogo",
              jogos: resposta.jogos || [],
            },
          };
        }

        throw new Error("Payload de historico longitudinal retornado em formato incompativel.");
      },
      () => buscarHistoricoPacienteMock(pacienteId, filtros),
    );
  },

  /**
   * Queries general patient engagement history and game catalog metrics.
   * Longitudinal Record: Supports temporal range filters, metric aggregates, and fallback to mock data.
   *
   * @param pacienteId - UUID of the target patient
   * @param filtros - Optional date range query filters
   * @returns Consolidated engagement history and game summary
   */
  buscarHistoricoGeral: async (
    pacienteId: string,
    filtros?: FiltrosHistorico,
    options?: { signal?: AbortSignal },
  ): Promise<{
    engajamento: MetricasEngajamentoGeral;
    jogos: ResumoJogoPaciente[];
    meta?: unknown;
  }> => {
    return await withFallback(
      async () => {
        const params = serializarFiltrosHistorico(filtros);
        if (params && params.jogoId) {
          delete params.jogoId;
        }
        const resposta = await http.get<HistoricoGeralRespostaApi | {
          engajamento: MetricasEngajamentoGeral;
          jogos: ResumoJogoPaciente[];
          meta?: unknown;
        }>(
          ENDPOINTS.PACIENTE.HISTORICO(pacienteId),
          {
            params,
            ...(options?.signal ? { signal: options.signal } : {}),
          },
        );

        if (resposta && "data" in resposta && resposta.data) {
          const d = resposta.data;
          if ("engajamento" in d && "jogos" in d) {
            return d;
          }
        }
        if (resposta && "engajamento" in resposta && "jogos" in resposta) {
          return resposta;
        }

        throw new Error("Payload de histórico geral retornado em formato incompatível pela API.");
      },
      () => buscarHistoricoGeralMock(pacienteId, filtros),
    );
  },

  /**
   * Queries metric time series and session history for a specific game played by the patient.
   * Metric Evolution: Retrieves typed metrics from game manifest and maps trend series over time.
   *
   * @param pacienteId - UUID of the target patient
   * @param jogoId - UUID of the selected therapeutic game
   * @param filtros - Optional date range query filters
   * @returns Detailed game performance metrics and session time series
   */
  buscarHistoricoJogo: async (
    pacienteId: string,
    jogoId: string,
    filtros?: FiltrosHistorico,
    options?: { signal?: AbortSignal },
  ): Promise<HistoricoJogoDetalhado> => {
    return await withFallback(
      async () => {
        const params = serializarFiltrosHistorico(filtros);
        if (params && params.jogoId) {
          delete params.jogoId;
        }
        const resposta = await http.get<HistoricoJogoRespostaApi | HistoricoJogoDetalhado>(
          ENDPOINTS.PACIENTE.HISTORICO_JOGO(pacienteId, jogoId),
          {
            params,
            ...(options?.signal ? { signal: options.signal } : {}),
          },
        );

        if (resposta && "data" in resposta && resposta.data && typeof resposta.data === "object") {
          const d = resposta.data;
          if ("series_temporais" in d && "sessoes" in d) {
            const jogoRaw = d.jogo as
              | (HistoricoJogoDetalhado["jogo"] & {
                  metricas_suportadas?: MetricaManifestoJogo[];
                })
              | undefined;
            const metricasDeclaradas: MetricaManifestoJogo[] =
              "metricas_declaradas" in d && Array.isArray(d.metricas_declaradas)
                ? d.metricas_declaradas
                : [];
            return {
              tipo: "detalhado",
              jogo: {
                id: jogoRaw?.id ?? jogoId,
                nome: jogoRaw?.nome ?? "Jogo Terapêutico",
                versao: jogoRaw?.versao ?? "1.0.0",
                metricas_suportadas:
                  jogoRaw?.metricas_suportadas ?? metricasDeclaradas,
              },
              sessoes: (d.sessoes || []) as SessaoHistoricoItem[],
              series_temporais: (d.series_temporais || []) as SerieMetricaJogo[],
            };
          }
        }
        if (resposta && "tipo" in (resposta as HistoricoJogoDetalhado) && (resposta as HistoricoJogoDetalhado).tipo === "detalhado") {
          return resposta as HistoricoJogoDetalhado;
        }

        throw new Error("Payload de histórico do jogo retornado em formato incompatível pela API.");
      },
      () => buscarHistoricoJogoMock(pacienteId, jogoId, filtros),
    );
  },

  desvincularTerapeuta: async (
    pacienteId: string,
    terapeutaId: string,
  ): Promise<{ message: string }> => {
    let erroSemantico: (Error & { status: number }) | null = null;

    return await withFallback(
      async () => {
        try {
          return await http.delete<{ message: string }>(
            ENDPOINTS.PACIENTE.TERAPEUTA_BY_ID(pacienteId, terapeutaId),
          );
        } catch (err) {
          const status = extrairStatusErro(err);
          if (status === 409) {
            erroSemantico = criarErroSemantico(
              err instanceof Error && err.message
                ? err.message
                : "Não é possível remover o único especialista vinculado ao paciente. O prontuário exige ao menos 1 responsável ativo.",
              409,
            );
          } else if (status === 403) {
            erroSemantico = criarErroSemantico(
              err instanceof Error && err.message
                ? err.message
                : "Acesso negado (403): você não possui permissão para desvincular especialistas deste paciente.",
              403,
            );
          }
          throw err;
        }
      },
      async () => {
        if (erroSemantico) throw erroSemantico;
        return await desvincularTerapeutaMock(pacienteId, terapeutaId);
      },
    );
  },
};

export default pacienteService;
