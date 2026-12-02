import { Router } from 'express';
import { NotificacaoController } from '../controllers/notificacao.controller.js';
import { authMiddleware } from '../../../core/middlewares/auth.middleware.js';

export const notificacaoRoutes = Router();

notificacaoRoutes.use(authMiddleware);
notificacaoRoutes.get('/', NotificacaoController.listar);
// '/lidas' vem antes de '/:id/lida' para não ser lida como id
notificacaoRoutes.patch('/lidas', NotificacaoController.marcarTodasLidas);
notificacaoRoutes.patch('/:id/lida', NotificacaoController.marcarLida);
