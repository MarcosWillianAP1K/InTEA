// ==============================================================================
// InTEA: Barramento Central de Eventos de Domínio (Event-Driven Architecture)
// ==============================================================================
// Desacopla features centrais (Sessão, Telemetria) de efeitos colaterais
// transversais (Auditoria, Notificações, Cache, Webhooks).
// ==============================================================================

import { EventEmitter } from 'node:events';
import type { Sessao } from '../../api/sessao/models/sessao.model.js';

/**
 * Formal, strictly typed domain event catalog for the InTEA ecosystem.
 */
export type EntidadeAuditoria =
  | 'autenticacao'
  | 'terapeuta'
  | 'paciente'
  | 'vinculo'
  | 'sessao'
  | 'anotacao'
  | 'clinica'
  | 'jogo'
  | 'exportacao'
  | string;

export interface AuditoriaEventoPayload {
  entidade: EntidadeAuditoria;
  acao: string;
  origem: string;
  terapeutaId?: string | null;
  pacienteId?: string | null;
  sessaoId?: string | null;
  clinicaId?: string | null;
  recursoId?: string | null;
  descricao?: string | null;
  detalhes?: Record<string, unknown>;
  ip?: string | null;
  userAgent?: string | null;
}

export interface EventosDoSistema {
  'sessao:finalizada': {
    sessao: Sessao;
    terapeutaId: string;
    ip: string | null;
    userAgent: string | null;
    temAnotacoes: boolean;
  };
  'sessao:cancelada': {
    sessao: Sessao;
    terapeutaId: string;
    statusAnterior: string;
    ip: string | null;
    userAgent: string | null;
  };
  'sessao:status_atualizado': {
    sessao: Sessao;
    statusAnterior: string;
  };
  'sessao:pareada': {
    sessao: Sessao;
    terapeutaId: string;
    ip: string | null;
    userAgent: string | null;
  };
  'vinculo:criado': {
    pacienteId: string;
    terapeutaAutorId: string;
    terapeutaAlvoId: string;
    ip: string | null;
    userAgent: string | null;
  };
  'vinculo:removido': {
    pacienteId: string;
    terapeutaAutorId: string;
    terapeutaAlvoId: string;
    ip: string | null;
    userAgent: string | null;
  };
  'auditoria:evento': AuditoriaEventoPayload;
  'relatorio:gerado': {
    sessaoId: string;
    pacienteId: string;
    terapeutaId: string;
  };
  /** Pedido para criar uma notificação (listeners de domínio, jogo ou agente). */
  'notificacao:criar': {
    terapeutaId: string;
    tipo: string;
    titulo: string;
    mensagem: string;
    sessaoId?: string | null;
    pacienteId?: string | null;
  };
  /** Notificação já gravada; o gateway empurra para o terapeuta conectado. */
  'notificacao:criada': {
    notificacao: {
      id: string;
      terapeuta_id: string;
      tipo: string;
      titulo: string;
      mensagem: string;
      sessao_id: string | null;
      paciente_id: string | null;
      lida: boolean;
      created_at: string;
    };
  };
}

export class InTeaEventBus extends EventEmitter {
  constructor() {
    super();
    // Permite ouvintes simultâneos sem avisos de warning do Node em testes/concorrência
    this.setMaxListeners(50);
  }

  /**
   * Emits a typed domain event to all registered listeners (fire-and-forget).
   *
   * @param evento - The domain event name.
   * @param dados - Typed event payload.
   * @returns True if the event had listeners, false otherwise.
   */
  emitir<K extends keyof EventosDoSistema>(evento: K, dados: EventosDoSistema[K]): boolean {
    return this.emit(evento, dados);
  }

  /**
   * Emits a typed domain event and awaits completion of all asynchronous listeners.
   * Does not propagate listener errors to preserve emitter resilience.
   *
   * @param evento - The domain event name.
   * @param dados - Typed event payload.
   * @returns Resolves when all listeners have finished executing.
   */
  async emitirAsync<K extends keyof EventosDoSistema>(evento: K, dados: EventosDoSistema[K]): Promise<void> {
    const ouvintes = this.listeners(evento);
    await Promise.all(
      ouvintes.map(ouvinte => {
        try {
          return Promise.resolve(ouvinte(dados));
        } catch {
          return Promise.resolve();
        }
      })
    );
  }

  /**
   * Registers a listener callback for a specific typed domain event.
   *
   * @param evento - The domain event name.
   * @param ouvinte - Callback function handling the event data.
   * @returns EventBus instance for chaining.
   */
  ouvir<K extends keyof EventosDoSistema>(
    evento: K,
    ouvinte: (dados: EventosDoSistema[K]) => void | Promise<void>
  ): this {
    return this.on(evento, ouvinte);
  }

  /**
   * Removes a previously registered listener callback for a domain event.
   *
   * @param evento - The domain event name.
   * @param ouvinte - Callback function to unregister.
   * @returns EventBus instance for chaining.
   */
  removerOuvinte<K extends keyof EventosDoSistema>(
    evento: K,
    ouvinte: (dados: EventosDoSistema[K]) => void | Promise<void>
  ): this {
    return this.off(evento, ouvinte);
  }
}

/**
 * Global singleton instance of the application Domain Event Bus.
 */
export const eventBus = new InTeaEventBus();
