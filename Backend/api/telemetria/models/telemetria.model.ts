import { supabase } from '../../../core/supabase/supabase.client.js';

export const MAX_TIPO_EVENTO_LENGTH = 50;

/**
 * Canonical Clinical Telemetry interface (Contract 3 - telemetria.json).
 * `sessao_id` and `data_hora` are strictly required to guarantee session linkage and temporal traceability.
 */
export interface TelemetriaEvento {
  id?: string;
  sessao_id: string;
  tipo_evento: string;
  dados: {
    id_metrica: string;
    valor: unknown;
  };
  data_hora: string;
  id_evento?: string;
}

/** Resposta do lote de telemetria: o jogo reenvia só o que voltou com ERRO_PERSISTENCIA. */
export interface RecusaEventoTelemetria {
  id_evento: string;
  codigo: string;
  motivo: string;
}

export interface ResultadoLoteTelemetria {
  aceitos: string[];
  recusados: RecusaEventoTelemetria[];
}

export class TelemetriaModel {
  /**
   * Persists a single clinical telemetry event associated with a session.
   */
  static async registrarEvento(evento: TelemetriaEvento): Promise<TelemetriaEvento | null> {
    try {
      if (!evento.sessao_id || !evento.data_hora) {
        console.error('[TelemetriaModel] sessao_id e data_hora são obrigatórios para registrar telemetria');
        return null;
      }

      const { data, error } = await supabase
        .from('telemetria_evento')
        .insert({
          sessao_id: evento.sessao_id,
          tipo_evento: evento.tipo_evento,
          dados: evento.dados,
          data_hora: evento.data_hora,
        })
        .select('*')
        .single();

      if (error || !data) {
        console.error('[TelemetriaModel] Erro ao registrar telemetria:', error);
        return null;
      }

      return data as TelemetriaEvento;
    } catch (err) {
      console.error('[TelemetriaModel] Exceção ao registrar telemetria:', err);
      return null;
    }
  }

  /**
   * Persists a batch of telemetry events for high-throughput WebSocket streams.
   */
  static async registrarLote(eventos: TelemetriaEvento[]): Promise<TelemetriaEvento[] | null> {
    try {
      if (!eventos || eventos.length === 0) return [];

      const registrosValidos = eventos.filter((e) => e.sessao_id && e.data_hora);
      if (registrosValidos.length !== eventos.length) {
        console.error('[TelemetriaModel] Lote rejeitado: todos os eventos devem possuir sessao_id e data_hora');
        return null;
      }

      const { data, error } = await supabase
        .from('telemetria_evento')
        .insert(registrosValidos.map((e) => ({
          sessao_id: e.sessao_id,
          tipo_evento: e.tipo_evento,
          dados: e.dados,
          data_hora: e.data_hora,
        })))
        .select('*');

      if (error || !data) {
        console.error('[TelemetriaModel] Erro ao registrar lote de telemetria:', error);
        return null;
      }

      return data as TelemetriaEvento[];
    } catch (err) {
      console.error('[TelemetriaModel] Exceção ao registrar lote de telemetria:', err);
      return null;
    }
  }

  /**
   * Grava o lote ignorando eventos já gravados (mesmo sessao_id + id_evento).
   * Lança erro se o banco falhar, para o chamador avisar o jogo.
   */
  static async registrarLoteIdempotente(eventos: Array<TelemetriaEvento & { id_evento: string }>): Promise<void> {
    if (eventos.length === 0) return;
    const { error } = await supabase
      .from('telemetria_evento')
      .upsert(
        eventos.map((e) => ({
          sessao_id: e.sessao_id,
          id_evento: e.id_evento,
          tipo_evento: e.tipo_evento,
          dados: e.dados,
          data_hora: e.data_hora,
        })),
        { onConflict: 'sessao_id,id_evento', ignoreDuplicates: true }
      );
    if (error) throw new Error(`Falha ao gravar lote de telemetria: ${error.message}`);
  }

  /**
   * Retrieves full chronological history of session telemetry events with optional metric filter. and pagination
   */
  static async buscarPorSessaoId(
    sessaoId: string,
    idMetrica?: string,
    limite?: number,
    pagina: number = 1
  ): Promise<TelemetriaEvento[]> {
    try {
      if (!sessaoId) return [];

      let query = supabase
        .from('telemetria_evento')
        .select('*')
        .eq('sessao_id', sessaoId)
        .order('data_hora', { ascending: true });

      if (idMetrica) {
        query = query.filter('dados->>id_metrica', 'eq', idMetrica);
      }

      if (limite && limite > 0) {
        const paginaNormalizada = Math.max(1, pagina);
        const offset = (paginaNormalizada - 1) * limite;
        query = query.range(offset, offset + limite - 1);
      }

      const { data, error } = await query;

      if (error || !data) return [];
      return data as TelemetriaEvento[];
    } catch (err) {
      console.error('[TelemetriaModel] Erro ao buscar telemetria da sessão:', err);
      return [];
    }
  }
}