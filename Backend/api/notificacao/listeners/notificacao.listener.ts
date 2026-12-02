// Traduz eventos de domínio em notificações para o terapeuta. Os controllers só
// emitem o evento; texto e destinatário são decididos aqui.

import { eventBus } from '../../../core/events/event-bus.js';
import { supabase } from '../../../core/supabase/supabase.client.js';
import { NotificacaoModel } from '../models/notificacao.model.js';
import { STATUS_SESSAO } from '../../sessao/models/sessao.model.js';

let registrado = false;

async function nomeDoPaciente(pacienteId?: string | null): Promise<string> {
  if (!pacienteId) return 'o paciente';
  const { data } = await supabase.from('paciente').select('nome').eq('id', pacienteId).maybeSingle();
  return (data as { nome?: string } | null)?.nome ?? 'o paciente';
}

export function inicializarNotificacaoListeners(): void {
  if (registrado) return;
  registrado = true;

  // Ponto único de gravação: persiste e avisa o gateway para empurrar ao vivo.
  eventBus.ouvir('notificacao:criar', async (dados) => {
    try {
      const notificacao = await NotificacaoModel.criar({
        terapeuta_id: dados.terapeutaId,
        tipo: dados.tipo,
        titulo: dados.titulo,
        mensagem: dados.mensagem,
        sessao_id: dados.sessaoId,
        paciente_id: dados.pacienteId,
      });
      if (notificacao) eventBus.emitir('notificacao:criada', { notificacao });
    } catch (err) {
      console.error('[NotificacaoListener] Falha ao criar notificação:', err);
    }
  });

  eventBus.ouvir('sessao:status_atualizado', async ({ sessao }) => {
    if (sessao.status_sessao !== STATUS_SESSAO.EM_ANDAMENTO || !sessao.terapeuta_id) return;
    const paciente = await nomeDoPaciente(sessao.paciente_id);
    eventBus.emitir('notificacao:criar', {
      terapeutaId: sessao.terapeuta_id,
      tipo: 'sessao_em_andamento',
      titulo: 'Sessão em andamento',
      mensagem: `A sessão com ${paciente} foi iniciada.`,
      sessaoId: sessao.id,
      pacienteId: sessao.paciente_id,
    });
  });

  eventBus.ouvir('sessao:finalizada', async ({ sessao, terapeutaId }) => {
    const paciente = await nomeDoPaciente(sessao.paciente_id);
    eventBus.emitir('notificacao:criar', {
      terapeutaId,
      tipo: 'sessao_finalizada',
      titulo: 'Sessão finalizada',
      mensagem: `A sessão com ${paciente} foi finalizada.`,
      sessaoId: sessao.id,
      pacienteId: sessao.paciente_id,
    });
  });

  eventBus.ouvir('relatorio:gerado', async ({ sessaoId, pacienteId, terapeutaId }) => {
    const paciente = await nomeDoPaciente(pacienteId);
    eventBus.emitir('notificacao:criar', {
      terapeutaId,
      tipo: 'relatorio_pronto',
      titulo: 'Relatório pronto',
      mensagem: `O relatório da sessão com ${paciente} está disponível para revisão.`,
      sessaoId,
      pacienteId,
    });
  });

  // Troca de dados pessoais: perfil atualizado e senha alterada pelo próprio usuário.
  eventBus.ouvir('auditoria:evento', async (dados) => {
    if (dados.acao === 'terapeuta_atualizado') {
      const alvo = dados.recursoId ?? dados.terapeutaId;
      if (!alvo) return;
      eventBus.emitir('notificacao:criar', {
        terapeutaId: alvo,
        tipo: 'perfil_atualizado',
        titulo: 'Dados do perfil alterados',
        mensagem: 'Suas informações profissionais foram atualizadas.',
      });
    } else if (dados.acao === 'senha_alterada' && dados.terapeutaId) {
      eventBus.emitir('notificacao:criar', {
        terapeutaId: dados.terapeutaId,
        tipo: 'perfil_atualizado',
        titulo: 'Senha alterada',
        mensagem: 'A senha da sua conta foi alterada. Se não foi você, redefina-a agora.',
      });
    }
  });
}

inicializarNotificacaoListeners();
