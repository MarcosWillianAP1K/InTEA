import { Router } from 'express';
import { authRoutes } from './auth/routes/auth.routes.js';
import { jogosRoutes } from './jogos/routes/jogo.routes.js';
import { pacienteRoutes } from './paciente/routes/paciente.routes.js';
import { sessaoRoutes } from './sessao/routes/sessao.routes.js';
import { telemetriaRoutes } from './telemetria/routes/telemetria.routes.js';
import { terapeutaRoutes } from './terapeuta/routes/terapeuta.routes.js';
import { auditoriaRoutes } from './auditoria/routes/auditoria.routes.js';
import { anotacaoRoutes } from './anotacao/routes/anotacao.routes.js';
import { adminRoutes } from './admin/routes/admin.routes.js';
import { inicializarAuditoriaListeners } from './auditoria/listeners/auditoria.listener.js';
import { inicializarNotificacaoListeners } from './notificacao/listeners/notificacao.listener.js';
import { notificacaoRoutes } from './notificacao/routes/notificacao.routes.js';

// Inicializa listeners orientados a eventos para auditoria assíncrona
inicializarAuditoriaListeners();
inicializarNotificacaoListeners();

export const apiRouter = Router();

// Registra rotas das features da API
apiRouter.use('/auth', authRoutes);
apiRouter.use('/paciente', pacienteRoutes);
apiRouter.use('/terapeuta', terapeutaRoutes);
apiRouter.use('/sessao', sessaoRoutes);
apiRouter.use('/telemetria', telemetriaRoutes);
apiRouter.use('/auditoria', auditoriaRoutes);
apiRouter.use('/admin', adminRoutes);
apiRouter.use('/anotacao', anotacaoRoutes);
apiRouter.use('/jogos', jogosRoutes);
apiRouter.use('/notificacao', notificacaoRoutes);
