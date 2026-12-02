import { supabase } from '../../../core/supabase/supabase.client.js';

export interface Notificacao {
  id: string;
  terapeuta_id: string;
  tipo: string;
  titulo: string;
  mensagem: string;
  sessao_id: string | null;
  paciente_id: string | null;
  lida: boolean;
  created_at: string;
}

export interface CriarNotificacaoDTO {
  terapeuta_id: string;
  tipo: string;
  titulo: string;
  mensagem: string;
  sessao_id?: string | null;
  paciente_id?: string | null;
}

const LIMITE_LISTAGEM = 50;

export class NotificacaoModel {
  static async criar(dto: CriarNotificacaoDTO): Promise<Notificacao | null> {
    const { data, error } = await supabase
      .from('notificacao')
      .insert({
        terapeuta_id: dto.terapeuta_id,
        tipo: dto.tipo,
        titulo: dto.titulo,
        mensagem: dto.mensagem,
        sessao_id: dto.sessao_id ?? null,
        paciente_id: dto.paciente_id ?? null,
      })
      .select('*')
      .single();
    if (error || !data) {
      console.error('[NotificacaoModel] Erro ao criar notificação:', error);
      return null;
    }
    return data as Notificacao;
  }

  static async listar(terapeutaId: string): Promise<Notificacao[]> {
    const { data, error } = await supabase
      .from('notificacao')
      .select('*')
      .eq('terapeuta_id', terapeutaId)
      .order('created_at', { ascending: false })
      .limit(LIMITE_LISTAGEM);
    if (error) {
      console.error('[NotificacaoModel] Erro ao listar notificações:', error);
      return [];
    }
    return (data ?? []) as Notificacao[];
  }

  /** Atualiza uma notificação do próprio terapeuta; retorna false se não existe ou é de outro. */
  static async marcarLida(id: string, terapeutaId: string, lida: boolean): Promise<boolean> {
    const { data, error } = await supabase
      .from('notificacao')
      .update({ lida })
      .eq('id', id)
      .eq('terapeuta_id', terapeutaId)
      .select('id');
    if (error) {
      console.error('[NotificacaoModel] Erro ao atualizar notificação:', error);
      return false;
    }
    return (data ?? []).length > 0;
  }

  static async marcarTodasLidas(terapeutaId: string): Promise<void> {
    const { error } = await supabase
      .from('notificacao')
      .update({ lida: true })
      .eq('terapeuta_id', terapeutaId)
      .eq('lida', false);
    if (error) {
      console.error('[NotificacaoModel] Erro ao marcar notificações como lidas:', error);
    }
  }
}
