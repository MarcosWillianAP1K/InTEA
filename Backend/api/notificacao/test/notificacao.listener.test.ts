import { describe, it, expect, vi, beforeAll } from 'vitest';

vi.mock('../../../core/supabase/supabase.client.js', () => ({
  supabase: {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { nome: 'Lucas' } }) }) }),
    }),
  },
}));

const criar = vi.hoisted(() =>
  vi.fn(async (dto: { terapeuta_id: string; tipo: string; mensagem: string }) => ({
    id: 'n1',
    lida: false,
    created_at: '2026-12-02T00:00:00Z',
    sessao_id: null,
    paciente_id: null,
    titulo: '',
    ...dto,
  })),
);
vi.mock('../models/notificacao.model.js', () => ({ NotificacaoModel: { criar } }));

import { eventBus } from '../../../core/events/event-bus.js';
import { inicializarNotificacaoListeners } from '../listeners/notificacao.listener.js';
import type { Sessao } from '../../sessao/models/sessao.model.js';

const espera = () => new Promise((r) => setTimeout(r, 10));

describe('notificacao.listener', () => {
  beforeAll(() => inicializarNotificacaoListeners());

  it('sessão finalizada gera notificação para o terapeuta e empurra ao vivo', async () => {
    const criada = vi.fn();
    eventBus.ouvir('notificacao:criada', criada);
    const sessao = { id: 's1', paciente_id: 'p1' } as Sessao;

    eventBus.emitir('sessao:finalizada', {
      sessao, terapeutaId: 't1', ip: null, userAgent: null, temAnotacoes: false,
    });
    await espera();

    expect(criar).toHaveBeenCalledWith(
      expect.objectContaining({ terapeuta_id: 't1', tipo: 'sessao_finalizada', mensagem: expect.stringContaining('Lucas') }),
    );
    expect(criada).toHaveBeenCalledOnce();
  });

  it('sessão que muda para outro status que não em_andamento não notifica', async () => {
    criar.mockClear();
    eventBus.emitir('sessao:status_atualizado', {
      sessao: { id: 's1', terapeuta_id: 't1', status_sessao: 'pausada' } as Sessao,
      statusAnterior: 'em_andamento',
    });
    await espera();
    expect(criar).not.toHaveBeenCalled();
  });

  it('troca de senha notifica o próprio terapeuta', async () => {
    criar.mockClear();
    eventBus.emitir('auditoria:evento', {
      entidade: 'autenticacao', acao: 'senha_alterada', origem: 'terapeuta_web', terapeutaId: 't1',
    });
    await espera();
    expect(criar).toHaveBeenCalledWith(expect.objectContaining({ terapeuta_id: 't1', tipo: 'perfil_atualizado' }));
  });
});
