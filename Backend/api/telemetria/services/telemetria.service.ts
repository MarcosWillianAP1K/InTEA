// ==============================================================================
// InTEA: Serviço de Ingestão e Processamento de Telemetria (Sprint 9)
// ==============================================================================
//
// Responsável: Marcos Willian (@MarcosWillianAP1K)
//
// Regras Clínicas:
// - Se a sessão for 'modo_livre' ou não tiver
//   paciente vinculado, a persistência no banco é suprimida automaticamente.
// - Toda métrica deve ter tipo_metrica
//   declarado no manifesto do jogo e ser compatível com seu domínio. Rejeita com 422.
// - Sessões Clínicas gravam telemetria na tabela 'telemetria_evento'.
// ==============================================================================

import {
  TelemetriaModel,
  TelemetriaEvento,
  MAX_TIPO_EVENTO_LENGTH,
  RecusaEventoTelemetria,
  ResultadoLoteTelemetria,
} from '../models/telemetria.model.js';
import { SessaoModel, MODO_SESSAO, STATUS_SESSAO, Sessao } from '../../sessao/models/sessao.model.js';
import { JogoModel, ManifestoJogo } from '../../jogos/models/jogo.model.js';
import { MetricaValidator } from '../../jogos/validators/metrica.validator.js';
import { validarUUID } from '../../../core/utils/validators.js';

export interface ResultadoPersistenciaTelemetria {
  persistido: boolean;
  motivo?: string;
  total?: number;
  dados?: TelemetriaEvento | TelemetriaEvento[];
  violacaoRN02?: boolean;
}

export type EntradaTelemetriaEvento = Omit<TelemetriaEvento, 'sessao_id' | 'data_hora'> & {
  sessao_id?: string;
  data_hora?: string;
};

export class TelemetriaService {
  private static readonly SESSAO_CACHE_TTL_MS = 5000;
  private static readonly JOGO_CACHE_TTL_MS = 60000;
  private static sessaoCache: Map<string, { valor: Sessao; expiraEm: number }> = new Map();
  private static jogoCache: Map<
    string,
    { valor: { manifesto_json?: ManifestoJogo | null } | null; expiraEm: number }
  > = new Map();

  /**
   * Checks whether in-memory caching is enabled (disabled under test runners).
   *
   * @returns `true` outside test environments, `false` when running under Vitest or `NODE_ENV=test`.
   */
  private static isCacheHabilitado(): boolean {
    return process.env.NODE_ENV !== 'test' && !process.env.VITEST;
  }

  /**
   * Clears the in-memory cache of active sessions and game manifests.
   */
  static limparCache(): void {
    this.sessaoCache.clear();
    this.jogoCache.clear();
  }

  /**
   * Resolves a game record by ID using the short-lived in-memory manifest cache when enabled.
   *
   * @param jogoId - UUID of the therapeutic game.
   * @returns Game object containing `manifesto_json`, or `null` if not found.
   */
  private static async resolverJogoComCache(
    jogoId: string
  ): Promise<{ manifesto_json?: ManifestoJogo | null } | null> {
    if (this.isCacheHabilitado()) {
      const emCache = this.jogoCache.get(jogoId);
      if (emCache && emCache.expiraEm > Date.now()) {
        return emCache.valor;
      }
    }

    const jogo = await JogoModel.buscarPorId(jogoId);
    if (this.isCacheHabilitado() && jogo) {
      this.jogoCache.set(jogoId, {
        valor: jogo,
        expiraEm: Date.now() + this.JOGO_CACHE_TTL_MS,
      });
    }
    return jogo ?? null;
  }

  /**
   * Resolves a session entity from its UUID or pairing PIN token.
   *
   * @param identificador - Session UUID or pairing token.
   * @returns Resolved session record or null if not found.
   */
  private static async resolverSessao(identificador: string): Promise<Sessao | null> {
    if (!identificador || typeof identificador !== 'string') return null;
    const idLimpo = identificador.trim();

    if (this.isCacheHabilitado()) {
      const emCache = this.sessaoCache.get(idLimpo);
      if (emCache && emCache.expiraEm > Date.now()) {
        return emCache.valor;
      }
    }

    const sessao = validarUUID(idLimpo)
      ? await SessaoModel.buscarPorId(idLimpo)
      : await SessaoModel.buscarPorToken(idLimpo);

    if (this.isCacheHabilitado() && sessao && sessao.status_sessao === STATUS_SESSAO.EM_ANDAMENTO) {
      this.sessaoCache.set(idLimpo, {
        valor: sessao,
        expiraEm: Date.now() + this.SESSAO_CACHE_TTL_MS,
      });
    }

    return sessao;
  }

  /**
   * Validates strict compliance of an event with the game clinical manifest according to the game clinical manifest.
   * Forbids automatic fallback and requires compatible metric types (number or domain category).
   *
   * @param evento - Received telemetry event.
   * @param manifesto - Clinical manifest of active game in session.
   * @returns Validation result indicating validity or violation cause.
   */
  static validarEventoRN02(
    evento: EntradaTelemetriaEvento,
    manifesto: ManifestoJogo | null
  ): { valido: boolean; motivo?: string } {
    if (!manifesto || !Array.isArray(manifesto.metricas_suportadas) || manifesto.metricas_suportadas.length === 0) {
      return {
        valido: false,
        motivo: 'Jogo sem manifesto clínico homologado (RN02 - proibido fallback).',
      };
    }

    const resultado = MetricaValidator.validarGravacaoProntuario(evento, manifesto);
    if (!resultado.podeGravar) {
      const erroBase = resultado.erro || 'Métrica incompatível com o manifesto do jogo.';
      return {
        valido: false,
        motivo: erroBase.includes('RN02') ? erroBase : `${erroBase} (RN02)`,
      };
    }

    return { valido: true };
  }

  /**
   * Persists an individual clinical telemetry event adhering to free-mode and manifest typing rules.
   *
   * @param sessaoIdentificador - Session UUID or pairing code.
   * @param evento - Telemetry event data payload.
   * @returns Telemetry persistence result status and data.
   */
  static async persistirEvento(
    sessaoIdentificador: string,
    evento: EntradaTelemetriaEvento
  ): Promise<ResultadoPersistenciaTelemetria> {
    const tipoEventoLimpo = typeof evento.tipo_evento === 'string' ? evento.tipo_evento.trim() : '';
    if (!tipoEventoLimpo || tipoEventoLimpo.length > MAX_TIPO_EVENTO_LENGTH) {
      return {
        persistido: false,
        motivo: `tipo_evento_invalido: deve conter entre 1 e ${MAX_TIPO_EVENTO_LENGTH} caracteres`,
      };
    }

    const sessao = await this.resolverSessao(sessaoIdentificador || evento.sessao_id || '');

    if (!sessao) {
      return {
        persistido: false,
        motivo: 'Sessão não encontrada para associação de telemetria',
      };
    }

    // Guarda de máquina de estados: telemetria só pode ser injetada em sessão ativa
    if (sessao.status_sessao !== STATUS_SESSAO.EM_ANDAMENTO) {
      return {
        persistido: false,
        motivo: `sessao_inativa: a sessão está no status '${sessao.status_sessao}'`,
      };
    }

    // Modo livre não grava telemetria em prontuário
    if (sessao.modo_sessao === MODO_SESSAO.MODO_LIVRE || !sessao.paciente_id) {
      return {
        persistido: false,
        motivo: 'modo_livre_sem_persistencia (RN01)',
      };
    }

    // Validação estrita contra o manifesto clínico do jogo (RN02 sem exceção)
    const jogo = sessao.jogo_id ? await this.resolverJogoComCache(sessao.jogo_id) : null;
    const validacao = this.validarEventoRN02(evento, jogo?.manifesto_json ?? null);
    if (!validacao.valido) {
      return {
        persistido: false,
        motivo: validacao.motivo,
        violacaoRN02: true,
      };
    }

    const eventoCompleto: TelemetriaEvento = {
      sessao_id: sessao.id,
      tipo_evento: tipoEventoLimpo,
      dados: evento.dados,
      data_hora: evento.data_hora || new Date().toISOString(),
    };

    const resultado = await TelemetriaModel.registrarEvento(eventoCompleto);

    return {
      persistido: Boolean(resultado),
      dados: resultado || undefined,
    };
  }

  /**
   * Persists a batch array of telemetry events adhering to free-mode and manifest typing rules.
   *
   * @param sessaoIdentificador - Session UUID or pairing code.
   * @param eventos - Array of telemetry events to ingest.
   * @returns Batch persistence result status and processed count.
   */
  static async persistirLote(
    sessaoIdentificador: string,
    eventos: EntradaTelemetriaEvento[]
  ): Promise<ResultadoPersistenciaTelemetria> {
    if (!eventos || eventos.length === 0) {
      return { persistido: true, total: 0 };
    }

    for (const evt of eventos) {
      const tipoEventoLimpo = typeof evt.tipo_evento === 'string' ? evt.tipo_evento.trim() : '';
      if (!tipoEventoLimpo || tipoEventoLimpo.length > MAX_TIPO_EVENTO_LENGTH) {
        return {
          persistido: false,
          motivo: `tipo_evento_invalido: deve conter entre 1 e ${MAX_TIPO_EVENTO_LENGTH} caracteres`,
          total: eventos.length,
        };
      }
    }

    const sessao = await this.resolverSessao(sessaoIdentificador || eventos[0]?.sessao_id || '');

    if (!sessao) {
      return {
        persistido: false,
        motivo: 'Sessão não encontrada para associação de telemetria em lote',
      };
    }

    // Guarda de máquina de estados: telemetria só pode ser injetada em sessão ativa
    if (sessao.status_sessao !== STATUS_SESSAO.EM_ANDAMENTO) {
      return {
        persistido: false,
        motivo: `sessao_inativa: a sessão está no status '${sessao.status_sessao}'`,
        total: eventos.length,
      };
    }

    // Modo livre não grava telemetria em prontuário
    if (sessao.modo_sessao === MODO_SESSAO.MODO_LIVRE || !sessao.paciente_id) {
      return {
        persistido: false,
        motivo: 'modo_livre_sem_persistencia (RN01)',
        total: eventos.length,
      };
    }

    // Validação estrita do lote contra o manifesto clínico do jogo (RN02 sem exceção)
    const jogo = sessao.jogo_id ? await this.resolverJogoComCache(sessao.jogo_id) : null;
    const manifesto = jogo?.manifesto_json ?? null;
    for (const evt of eventos) {
      const validacao = this.validarEventoRN02(evt, manifesto);
      if (!validacao.valido) {
        return {
          persistido: false,
          motivo: validacao.motivo,
          violacaoRN02: true,
          total: eventos.length,
        };
      }
    }

    const eventosFormatados: TelemetriaEvento[] = eventos.map((e) => ({
      sessao_id: sessao.id,
      tipo_evento: e.tipo_evento.trim(),
      dados: e.dados,
      data_hora: e.data_hora || new Date().toISOString(),
    }));

    const resultado = await TelemetriaModel.registrarLote(eventosFormatados);

    return {
      persistido: Boolean(resultado && resultado.length > 0),
      total: resultado ? resultado.length : 0,
      dados: resultado || undefined,
    };
  }

  /**
   * Lote do jogo com idempotência por id_evento: cada evento é aceito ou recusado
   * sozinho, e um reenvio do mesmo id_evento não duplica a linha no banco.
   */
  static async persistirLoteIdempotente(
    sessaoIdentificador: string,
    eventos: Array<EntradaTelemetriaEvento & { id_evento: string }>
  ): Promise<ResultadoLoteTelemetria> {
    const recusarTodos = (codigo: string, motivo: string): ResultadoLoteTelemetria => ({
      aceitos: [],
      recusados: eventos.map((e) => ({ id_evento: e.id_evento, codigo, motivo })),
    });
    if (eventos.length === 0) return { aceitos: [], recusados: [] };

    const sessao = await this.resolverSessao(sessaoIdentificador);
    if (!sessao) return recusarTodos('SESSAO_NAO_ENCONTRADA', 'Sessão não encontrada.');

    // 'pausada' entra porque o jogo pode descarregar o buffer logo depois do comando de pausa
    const statusAceitos: string[] = [STATUS_SESSAO.EM_ANDAMENTO, STATUS_SESSAO.PAUSADA];
    if (!statusAceitos.includes(sessao.status_sessao)) {
      return recusarTodos('SESSAO_INATIVA', `A sessão está no status '${sessao.status_sessao}'.`);
    }

    // RN01: modo livre recebe e descarta
    if (sessao.modo_sessao === MODO_SESSAO.MODO_LIVRE || !sessao.paciente_id) {
      return { aceitos: eventos.map((e) => e.id_evento), recusados: [] };
    }

    const jogo = sessao.jogo_id ? await this.resolverJogoComCache(sessao.jogo_id) : null;
    const manifesto = jogo?.manifesto_json ?? null;
    const recusados: RecusaEventoTelemetria[] = [];
    const validos = eventos.filter((evt) => {
      const validacao = this.validarEventoRN02(evt, manifesto);
      if (!validacao.valido) {
        recusados.push({ id_evento: evt.id_evento, codigo: 'RN02_VIOLACAO', motivo: validacao.motivo || 'Métrica incompatível com o manifesto (RN02).' });
      }
      return validacao.valido;
    });

    try {
      await TelemetriaModel.registrarLoteIdempotente(
        validos.map((e) => ({
          sessao_id: sessao.id,
          id_evento: e.id_evento,
          tipo_evento: e.tipo_evento.trim(),
          dados: e.dados,
          data_hora: e.data_hora || new Date().toISOString(),
        }))
      );
    } catch (erro) {
      console.error('[TelemetriaService] Falha ao gravar lote idempotente:', erro);
      const motivo = 'Falha ao gravar; reenvie o evento com o mesmo id_evento.';
      return {
        aceitos: [],
        recusados: [...recusados, ...validos.map((e) => ({ id_evento: e.id_evento, codigo: 'ERRO_PERSISTENCIA', motivo }))],
      };
    }

    return { aceitos: validos.map((e) => e.id_evento), recusados };
  }

  /**
   * Lists telemetry events for a session with optional metric filter and pagination.
   *
   * @param sessaoId - UUID of the session.
   * @param idMetrica - Optional metric identifier to filter by.
   * @param limite - Optional page size limit.
   * @param pagina - 1-indexed page number (defaults to 1).
   * @returns Array of telemetry event records.
   */
  static async listarPorSessao(
    sessaoId: string,
    idMetrica?: string,
    limite?: number,
    pagina: number = 1
  ): Promise<TelemetriaEvento[]> {
    return TelemetriaModel.buscarPorSessaoId(sessaoId, idMetrica, limite, pagina);
  }
}
