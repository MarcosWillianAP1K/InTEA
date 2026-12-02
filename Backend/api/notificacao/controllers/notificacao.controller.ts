import type { Request, Response } from 'express';
import { NotificacaoModel } from '../models/notificacao.model.js';
import type { AuthenticatedRequest } from '../../../core/middlewares/auth.middleware.js';
import { validarUUID } from '../../../core/utils/validators.js';

export class NotificacaoController {
  /** GET /api/notificacao: últimas notificações do terapeuta autenticado. */
  static async listar(req: Request, res: Response): Promise<void> {
    const usuarioId = (req as AuthenticatedRequest).user?.id;
    if (!usuarioId) {
      res.status(401).json({ error: 'Não autenticado' });
      return;
    }
    const notificacoes = await NotificacaoModel.listar(usuarioId);
    res.status(200).json({
      data: { notificacoes },
      message: 'Notificações recuperadas com sucesso.',
    });
  }

  /** PATCH /api/notificacao/:id/lida: corpo opcional `{ lida: boolean }` (padrão true). */
  static async marcarLida(req: Request, res: Response): Promise<void> {
    const usuarioId = (req as AuthenticatedRequest).user?.id;
    if (!usuarioId) {
      res.status(401).json({ error: 'Não autenticado' });
      return;
    }
    const id = String(req.params.id);
    if (!validarUUID(id)) {
      res.status(400).json({ error: 'Identificador de notificação inválido' });
      return;
    }
    const lida = req.body?.lida !== false;
    const atualizada = await NotificacaoModel.marcarLida(id, usuarioId, lida);
    if (!atualizada) {
      res.status(404).json({ error: 'Notificação não encontrada' });
      return;
    }
    res.status(200).json({
      data: { notificacao: { id, lida } },
      message: 'Notificação atualizada com sucesso.',
    });
  }

  /** PATCH /api/notificacao/lidas: marca todas como lidas. */
  static async marcarTodasLidas(req: Request, res: Response): Promise<void> {
    const usuarioId = (req as AuthenticatedRequest).user?.id;
    if (!usuarioId) {
      res.status(401).json({ error: 'Não autenticado' });
      return;
    }
    await NotificacaoModel.marcarTodasLidas(usuarioId);
    res.status(200).json({ data: null, message: 'Notificações marcadas como lidas.' });
  }
}
