import { Response, NextFunction } from 'express';
import { supabase } from '../../../core/supabase/supabase.client.js';
import { SessoesAtivasService } from '../../../core/auth/sessoes-ativas.service.js';
import { AuthenticatedRequest } from '../../../core/middlewares/auth.middleware.js';
import { SessaoModel, STATUS_SESSAO } from '../../sessao/models/sessao.model.js';

const STATUS_SESSAO_ENCERRADA: readonly string[] = [
  STATUS_SESSAO.FINALIZADA,
  STATUS_SESSAO.CANCELADA,
  STATUS_SESSAO.EXPIRADA,
];

function extrairHeaderString(valor: string | string[] | undefined): string | null {
  if (typeof valor === 'string') {
    const limpo = valor.trim();
    return limpo.length > 0 ? limpo : null;
  }
  if (Array.isArray(valor) && valor.length > 0 && typeof valor[0] === 'string') {
    const limpo = valor[0].trim();
    return limpo.length > 0 ? limpo : null;
  }
  return null;
}

/**
 * Authenticates telemetry ingestion requests via therapist JWT Bearer token
 * or the paired game credential (`session-token` + `device-token`, or the `x-` variants).
 */
export async function telemetriaAuthMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = extrairHeaderString(req.headers.authorization);
    const sessionTokenHeader =
      extrairHeaderString(req.headers['session-token']) ??
      extrairHeaderString(req.headers['x-session-token']);

    if (!authHeader && !sessionTokenHeader) {
      res.status(401).json({
        error: 'Acesso não autorizado. Forneça Authorization: Bearer <token> ou cabeçalho session-token válido.',
      });
      return;
    }

    if (authHeader) {
      if (!authHeader.startsWith('Bearer ')) {
        res.status(401).json({
          error: 'Acesso não autorizado. Forneça um token no cabeçalho Authorization: Bearer <token>.',
        });
        return;
      }

      const token = authHeader.slice('Bearer '.length).trim();
      if (!token) {
        res.status(401).json({ error: 'Token JWT não informado após Bearer.' });
        return;
      }

      const { data: { user }, error } = await supabase.auth.getUser(token);
      if (error || !user) {
        res.status(401).json({
          error: 'Token JWT inválido ou expirado.',
          detalhes: error?.message,
        });
        return;
      }

      const tokenRevogado = await SessoesAtivasService.isTokenRevogado(token);
      if (tokenRevogado) {
        res.status(401).json({
          error: 'Sessão revogada remotamente. Faça login novamente.',
        });
        return;
      }

      req.user = user;
      next();
      return;
    }

    if (!sessionTokenHeader) {
      res.status(401).json({
        error: 'Acesso não autorizado. Forneça Authorization: Bearer <token> ou cabeçalho session-token válido.',
      });
      return;
    }

    const sessao = await SessaoModel.buscarPorToken(sessionTokenHeader);
    if (!sessao) {
      res.status(401).json({ error: 'Credencial de sessão inválida.' });
      return;
    }

    if (STATUS_SESSAO_ENCERRADA.includes(sessao.status_sessao)) {
      res.status(401).json({ error: 'Credencial de sessão encerrada.' });
      return;
    }

    // O PIN só identifica a sessão; a prova de que é o tablet pareado é o device_token.
    const deviceToken =
      extrairHeaderString(req.headers['device-token']) ??
      extrairHeaderString(req.headers['x-device-token']);
    if (!deviceToken || !(await SessaoModel.validarDeviceToken(sessao.id, deviceToken))) {
      res.status(401).json({ error: 'device_token ausente ou inválido para esta sessão.' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const sessaoIdBody = typeof body.sessao_id === 'string' ? body.sessao_id.trim() : '';
    const tokenSessaoBody = typeof body.token_sessao === 'string' ? body.token_sessao.trim() : '';

    if (sessaoIdBody && sessaoIdBody !== sessao.id) {
      res.status(403).json({ error: 'Credencial não corresponde à sessão informada.' });
      return;
    }

    if (tokenSessaoBody && tokenSessaoBody.toUpperCase() !== sessao.session_token.toUpperCase()) {
      res.status(403).json({ error: 'Credencial não corresponde à sessão informada.' });
      return;
    }

    req.contextoSessao = sessao;
    next();
  } catch (error: unknown) {
    console.error('[telemetriaAuthMiddleware]', error);
    res.status(500).json({ error: 'Erro interno ao validar credencial de telemetria.' });
  }
}
