/**
 * ============================================================================
 * REST SERVICE FOR SETTINGS DOMAIN
 * Consumes user preference endpoints with resilient fallback to bdmock.ts.
 * ============================================================================
 */

import { http, withFallback, ENDPOINTS } from "@/core/api";
import { USE_MOCK_DATA } from "@/core/api/http-client";
import type {
  ConfiguracoesUsuario,
  AtualizarConfiguracoesDTO,
  ConfiguracoesRespostaApi,
} from "../types/settings.types";
import {
  MOCK_CONFIGURACOES_PADRAO,
  obterConfiguracoesMock,
  atualizarConfiguracoesMock,
  resetarConfiguracoesMock,
} from "../types/bdmock";

export const UI_PREFERENCES_STORAGE_KEY = "intea:ui-preferences";

function mesclarPreferenciasLocais(
  atual: ConfiguracoesUsuario,
  dados?: AtualizarConfiguracoesDTO,
): ConfiguracoesUsuario {
  if (!dados) return atual;
  return {
    ...atual,
    settings: dados.settings
      ? { ...atual.settings, ...dados.settings }
      : atual.settings,
    notificacoes: dados.notificacoes
      ? { ...atual.notificacoes, ...dados.notificacoes }
      : atual.notificacoes,
    acessibilidade: dados.acessibilidade
      ? { ...atual.acessibilidade, ...dados.acessibilidade }
      : atual.acessibilidade,
    atualizadoEm: new Date().toISOString(),
  };
}

function lerPreferenciasLocais(usuarioId?: string): ConfiguracoesUsuario {
  const base: ConfiguracoesUsuario = {
    ...MOCK_CONFIGURACOES_PADRAO,
    usuarioId: usuarioId || MOCK_CONFIGURACOES_PADRAO.usuarioId,
  };
  if (typeof window === "undefined") return base;
  try {
    const raw = window.localStorage.getItem(UI_PREFERENCES_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<ConfiguracoesUsuario>;
    return mesclarPreferenciasLocais(base, parsed);
  } catch {
    return base;
  }
}

function salvarPreferenciasLocais(config: ConfiguracoesUsuario): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      UI_PREFERENCES_STORAGE_KEY,
      JSON.stringify(config),
    );
  } catch {
    // Falha silenciosa caso localStorage esteja indisponível
  }
}

export const configuracoesService = {
  /**
   * Retrieves settings and preferences for authenticated user.
   */
  obter: async (usuarioId?: string): Promise<ConfiguracoesUsuario> => {
    if (!USE_MOCK_DATA && import.meta.env.MODE !== "test") {
      return lerPreferenciasLocais(usuarioId);
    }

    return await withFallback(
      async () => {
        const url = usuarioId
          ? ENDPOINTS.SETTINGS.USUARIO(usuarioId)
          : ENDPOINTS.SETTINGS.BASE;
        const resposta = await http.get<
          ConfiguracoesRespostaApi | ConfiguracoesUsuario
        >(url);

        if ("data" in resposta && resposta.data) {
          return resposta.data;
        }
        return resposta as ConfiguracoesUsuario;
      },
      () => obterConfiguracoesMock(usuarioId),
    );
  },

  /**
   * Updates theme, language, notification, and accessibility settings.
   */
  atualizar: async (
    usuarioId: string,
    dados: AtualizarConfiguracoesDTO,
  ): Promise<ConfiguracoesUsuario> => {
    if (!USE_MOCK_DATA && import.meta.env.MODE !== "test") {
      const atualizada = mesclarPreferenciasLocais(
        lerPreferenciasLocais(usuarioId),
        dados,
      );
      salvarPreferenciasLocais(atualizada);
      return atualizada;
    }

    return await withFallback(
      async () => {
        const resposta = await http.put<
          ConfiguracoesRespostaApi | ConfiguracoesUsuario
        >(ENDPOINTS.SETTINGS.USUARIO(usuarioId), dados);

        if ("data" in resposta && resposta.data) {
          return resposta.data;
        }
        return resposta as ConfiguracoesUsuario;
      },
      () => atualizarConfiguracoesMock(usuarioId, dados),
    );
  },

  /**
   * Restores all user preferences to default values.
   */
  resetar: async (usuarioId: string): Promise<ConfiguracoesUsuario> => {
    if (!USE_MOCK_DATA && import.meta.env.MODE !== "test") {
      const padrao: ConfiguracoesUsuario = {
        ...MOCK_CONFIGURACOES_PADRAO,
        usuarioId: usuarioId || MOCK_CONFIGURACOES_PADRAO.usuarioId,
        atualizadoEm: new Date().toISOString(),
      };
      salvarPreferenciasLocais(padrao);
      return padrao;
    }

    return await withFallback(
      async () => {
        const resposta = await http.post<
          ConfiguracoesRespostaApi | ConfiguracoesUsuario
        >(`${ENDPOINTS.SETTINGS.USUARIO(usuarioId)}/reset`);

        if ("data" in resposta && resposta.data) {
          return resposta.data;
        }
        return resposta as ConfiguracoesUsuario;
      },
      () => resetarConfiguracoesMock(usuarioId),
    );
  },
};

export const settingsService = configuracoesService;
export default configuracoesService;
