/**
 * ============================================================================
 * SERVIÇO REST DO DOMÍNIO ANOTAÇÕES CLÍNICAS (anotacao.service.ts)
 * Consome os endpoints centralizados ENDPOINTS.ANOTACAO via http-client
 * com fallback resiliente para bdmock.ts em caso de indisponibilidade.
 * TypeScript Estrito: Sem uso de `any`
 * ============================================================================
 */

import { http, withFallback, ENDPOINTS } from "@/core/api";
import type {
  AnotacaoClinica,
  CriarAnotacaoDTO,
  AtualizarAnotacaoDTO,
  FiltroAnotacaoDTO,
  AnotacaoRespostaApi,
  AnotacoesListaRespostaApi,
} from "../types/anotacao.types";
import {
  listarAnotacoesMock,
  buscarAnotacaoMockPorId,
  criarAnotacaoMock,
  atualizarAnotacaoMock,
  softDeleteAnotacaoMock,
  reativarAnotacaoMock,
  deletarHardAnotacaoMock,
} from "../types/bdmock";

/**
 * Serializes clinical annotation search filters into HTTP query parameters.
 *
 * @param filtros - Optional filter criteria for querying clinical notes.
 * @returns Serialized key-value query parameter record, or undefined if no filters are present.
 */
function serializarFiltros(
  filtros?: FiltroAnotacaoDTO,
): Record<string, string> | undefined {
  if (!filtros) return undefined;

  const params: Record<string, string> = {};
  if (filtros.sessao_id) params.sessao_id = filtros.sessao_id;
  if (filtros.terapeutaId) params.terapeutaId = filtros.terapeutaId;
  if (filtros.busca) params.busca = filtros.busca;
  if (filtros.dataInicio) params.dataInicio = filtros.dataInicio;
  if (filtros.dataFim) params.dataFim = filtros.dataFim;
  if (filtros.incluirInativos !== undefined) {
    params.incluirInativos = String(filtros.incluirInativos);
  }
  if (filtros.somenteSemSessao !== undefined) {
    params.somenteSemSessao = String(filtros.somenteSemSessao);
  }
  if (filtros.page !== undefined) params.page = String(filtros.page);
  if (filtros.limit !== undefined) params.limit = String(filtros.limit);

  return Object.keys(params).length > 0 ? params : undefined;
}

/**
 * Normalizes a raw clinical annotation object ensuring strictly defined soft-delete boolean flags.
 *
 * @param raw - Raw candidate clinical note object.
 * @returns Validated AnotacaoClinica entity, or null if invalid or malformed.
 */
function normalizarAnotacao(raw: unknown): AnotacaoClinica | null {
  if (!raw || typeof raw !== "object") return null;
  const a = raw as Partial<AnotacaoClinica>;
  if (!a.id || typeof a.id !== "string") return null;

  const soft_delete = Boolean(a.soft_delete);
  const status_ativo =
    typeof a.status_ativo === "boolean" ? a.status_ativo : !soft_delete;

  return {
    id: a.id,
    terapeuta_id: typeof a.terapeuta_id === "string" ? a.terapeuta_id : "",
    paciente_id: typeof a.paciente_id === "string" ? a.paciente_id : "",
    sessao_id: typeof a.sessao_id === "string" ? a.sessao_id : null,
    conteudo: typeof a.conteudo === "string" ? a.conteudo : "",
    soft_delete,
    status_ativo,
    terapeuta_nome: a.terapeuta_nome,
    paciente_nome: a.paciente_nome,
    created_at: a.created_at,
    updated_at: a.updated_at,
    autor: a.autor,
  };
}

/**
 * Extracts and normalizes a single clinical annotation entity from various API response shapes.
 *
 * @param resposta - Raw HTTP API response or direct annotation entity.
 * @returns Normalized clinical annotation entity, or null if invalid or absent.
 */
function extrairAnotacao(
  resposta: AnotacaoRespostaApi | AnotacaoClinica | { data?: unknown } | null | undefined,
): AnotacaoClinica | null {
  if (!resposta) return null;
  if ("data" in resposta && resposta.data) {
    const d = resposta.data as Record<string, unknown>;
    if ("anotacao" in d && d.anotacao) {
      return normalizarAnotacao(d.anotacao);
    }
    return normalizarAnotacao(resposta.data);
  }
  return normalizarAnotacao(resposta);
}

/**
 * Extracts an array of clinical annotations from varied API response envelopes.
 *
 * @param resposta - Raw response payload or direct array of clinical annotations.
 * @returns Clean array of clinical annotation entities.
 */
function extrairListaAnotacoes(
  resposta: AnotacoesListaRespostaApi | AnotacaoClinica[] | { data?: unknown } | null | undefined,
): AnotacaoClinica[] {
  if (!resposta) return [];
  let lista: unknown[] = [];
  if (Array.isArray(resposta)) {
    lista = resposta;
  } else if ("data" in resposta && resposta.data) {
    if (Array.isArray(resposta.data)) {
      lista = resposta.data;
    } else {
      const d = resposta.data as Record<string, unknown>;
      if (Array.isArray(d.anotacoes)) {
        lista = d.anotacoes;
      }
    }
  }
  return lista
    .map(normalizarAnotacao)
    .filter((a): a is AnotacaoClinica => a !== null);
}

export const anotacaoService = {
  /**
   * Lists clinical annotations for a patient.
   */
  listarPorPaciente: async (
    pacienteId: string,
    filtro?: FiltroAnotacaoDTO,
  ): Promise<AnotacaoClinica[]> => {
    if (!pacienteId || !pacienteId.trim()) return [];

    return await withFallback(
      async () => {
        const params = serializarFiltros(filtro);
        const resposta = await http.get<
          AnotacoesListaRespostaApi | AnotacaoClinica[]
        >(ENDPOINTS.ANOTACAO.POR_PACIENTE(pacienteId), { params });

        return extrairListaAnotacoes(resposta);
      },
      () => listarAnotacoesMock({ paciente_id: pacienteId, ...filtro }),
    );
  },

  /**
   * Lists clinical annotations linked to an active or concluded session.
   */
  listarPorSessao: async (sessaoId: string): Promise<AnotacaoClinica[]> => {
    if (!sessaoId || !sessaoId.trim()) return [];

    return await withFallback(
      async () => {
        const resposta = await http.get<
          AnotacoesListaRespostaApi | AnotacaoClinica[]
        >(ENDPOINTS.ANOTACAO.POR_SESSAO(sessaoId));

        return extrairListaAnotacoes(resposta);
      },
      () => listarAnotacoesMock({ sessao_id: sessaoId }),
    );
  },

  /**
   * Retrieves a clinical annotation by UUID.
   */
  buscarPorId: async (id: string): Promise<AnotacaoClinica | null> => {
    if (!id || !id.trim()) return null;

    return await withFallback(
      async () => {
        const resposta = await http.get<
          AnotacaoRespostaApi | AnotacaoClinica
        >(ENDPOINTS.ANOTACAO.BY_ID(id));

        return extrairAnotacao(resposta);
      },
      () => buscarAnotacaoMockPorId(id),
    );
  },

  /**
   * Creates new clinical note in medical record or linked to session.
   */
  criar: async (dto: CriarAnotacaoDTO): Promise<AnotacaoClinica> => {
    return await withFallback(
      async () => {
        const resposta = await http.post<
          AnotacaoRespostaApi | AnotacaoClinica
        >(ENDPOINTS.ANOTACAO.BASE, dto);

        return extrairAnotacao(resposta) as AnotacaoClinica;
      },
      () => criarAnotacaoMock(dto),
    );
  },

  /**
   * Updates textual content of clinical note.
   */
  atualizar: async (
    id: string,
    dto: AtualizarAnotacaoDTO,
  ): Promise<AnotacaoClinica | null> => {
    if (!id || !id.trim()) return null;

    return await withFallback(
      async () => {
        const resposta = await http.patch<
          AnotacaoRespostaApi | AnotacaoClinica
        >(ENDPOINTS.ANOTACAO.BY_ID(id), dto);

        return extrairAnotacao(resposta);
      },
      () => atualizarAnotacaoMock(id, dto),
    );
  },

  /**
   * Inactivates clinical note applying soft delete.
   */
  inativar: async (id: string): Promise<AnotacaoClinica | null> => {
    if (!id || !id.trim()) return null;

    return await withFallback(
      async () => {
        const resposta = await http.delete<
          AnotacaoRespostaApi | AnotacaoClinica
        >(ENDPOINTS.ANOTACAO.BY_ID(id));

        return extrairAnotacao(resposta);
      },
      () => softDeleteAnotacaoMock(id),
    );
  },

  /**
   * Reactivates previously inactivated clinical note.
   */
  reativar: async (id: string): Promise<AnotacaoClinica | null> => {
    if (!id || !id.trim()) return null;

    return await withFallback(
      async () => {
        const resposta = await http.patch<
          AnotacaoRespostaApi | AnotacaoClinica
        >(ENDPOINTS.ANOTACAO.REATIVAR(id));

        return extrairAnotacao(resposta);
      },
      () => reativarAnotacaoMock(id),
    );
  },

  /**
   * Permanent physical deletion (exclusive for SuperAdmin and testing).
   */
  deletarHard: async (id: string): Promise<boolean> => {
    if (!id || !id.trim()) return false;

    return await withFallback(
      async () => {
        await http.delete(ENDPOINTS.ANOTACAO.HARD_DELETE(id));
        return true;
      },
      () => deletarHardAnotacaoMock(id),
    );
  },
};

export default anotacaoService;
