import http from 'node:http';
import express from 'express';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { telemetriaRoutes } from '../routes/telemetria.routes.js';
import { TelemetriaService } from '../services/telemetria.service.js';
import { SessaoModel, MODO_SESSAO, STATUS_SESSAO, type Sessao } from '../../sessao/models/sessao.model.js';
import { supabase } from '../../../core/supabase/supabase.client.js';
import { SessoesAtivasService } from '../../../core/auth/sessoes-ativas.service.js';
import { resetarRateLimits } from '../../../core/middlewares/rate-limit.middleware.js';

function criarAppTeste() {
  const app = express();
  app.use(express.json());
  app.use('/api/telemetria', telemetriaRoutes);
  return app;
}

async function iniciarServidorTeste() {
  const app = criarAppTeste();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Endereço inválido do servidor de teste');
  }
  return {
    server,
    baseUrl: `http://127.0.0.1:${addr.port}`,
  };
}

describe('Telemetria HTTP — Autenticação e Rate Limiting', () => {
  let server: http.Server | null = null;
  let baseUrl = '';

  const sessaoAtiva: Sessao = {
    id: '11111111-1111-4111-a111-111111111111',
    terapeuta_id: '22222222-2222-4222-a222-222222222222',
    paciente_id: '33333333-3333-4333-a333-333333333333',
    jogo_id: '44444444-4444-4444-a444-444444444444',
    session_token: 'ABCD-2345',
    modo_sessao: MODO_SESSAO.SESSAO_CLINICA,
    contexto_dda_json: {},
    status_sessao: STATUS_SESSAO.EM_ANDAMENTO,
    data_hora_inicio: new Date().toISOString(),
    expira_em: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    data_hora_fim: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.spyOn(SessaoModel, 'validarDeviceToken').mockImplementation(async (_sessaoId: string, t: string) => t === 'device-token-teste');
    resetarRateLimits();
    const srv = await iniciarServidorTeste();
    server = srv.server;
    baseUrl = srv.baseUrl;
  });

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server?.close(() => resolve()));
      server = null;
    }
  });

  it('POST /api/telemetria sem credencial deve devolver 401', async () => {
    const res = await fetch(`${baseUrl}/api/telemetria`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessao_id: sessaoAtiva.id,
        tipo_evento: 'interacao_paciente',
        dados: { id_metrica: 'tempo_resposta', valor: 1.5 },
      }),
    });

    expect(res.status).toBe(401);
  });

  it('POST /api/telemetria/lote sem credencial deve devolver 401', async () => {
    const res = await fetch(`${baseUrl}/api/telemetria/lote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessao_id: sessaoAtiva.id,
        eventos: [
          {
            tipo_evento: 'interacao_paciente',
            dados: { id_metrica: 'tempo_resposta', valor: 1.5 },
          },
        ],
      }),
    });

    expect(res.status).toBe(401);
  });

  it('POST /api/telemetria com session-token inexistente, device-token errado ou sessão finalizada deve devolver 401', async () => {
    vi.spyOn(SessaoModel, 'buscarPorToken').mockResolvedValueOnce(null);
    const resInvalido = await fetch(`${baseUrl}/api/telemetria`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'session-token': 'XXXX-9999',
      },
      body: JSON.stringify({
        token_sessao: 'XXXX-9999',
        tipo_evento: 'interacao',
        dados: { id_metrica: 'tempo_resposta', valor: 1.2 },
      }),
    });
    expect(resInvalido.status).toBe(401);

    // Saber o PIN não basta: sem o device_token do /parear a gravação é recusada
    vi.spyOn(SessaoModel, 'buscarPorToken').mockResolvedValueOnce(sessaoAtiva);
    const resExpirado = await fetch(`${baseUrl}/api/telemetria`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'session-token': sessaoAtiva.session_token,
        'device-token': 'token-de-outro-dispositivo',
      },
      body: JSON.stringify({
        token_sessao: sessaoAtiva.session_token,
        tipo_evento: 'interacao',
        dados: { id_metrica: 'tempo_resposta', valor: 1.2 },
      }),
    });
    expect(resExpirado.status).toBe(401);

    vi.spyOn(SessaoModel, 'buscarPorToken').mockResolvedValueOnce({
      ...sessaoAtiva,
      status_sessao: STATUS_SESSAO.FINALIZADA,
    });
    const resFinalizado = await fetch(`${baseUrl}/api/telemetria`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-session-token': sessaoAtiva.session_token,
        'device-token': 'device-token-teste',
      },
      body: JSON.stringify({
        token_sessao: sessaoAtiva.session_token,
        tipo_evento: 'interacao',
        dados: { id_metrica: 'tempo_resposta', valor: 1.2 },
      }),
    });
    expect(resFinalizado.status).toBe(401);
  });

  it('POST /api/telemetria com session-token da sessão A tentando enviar para sessão B deve devolver 403', async () => {
    vi.spyOn(SessaoModel, 'buscarPorToken').mockResolvedValue(sessaoAtiva);

    const res = await fetch(`${baseUrl}/api/telemetria`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'session-token': sessaoAtiva.session_token,
        'device-token': 'device-token-teste',
      },
      body: JSON.stringify({
        sessao_id: '99999999-9999-4999-a999-999999999999',
        tipo_evento: 'interacao',
        dados: { id_metrica: 'tempo_resposta', valor: 1.2 },
      }),
    });

    expect(res.status).toBe(403);
  });

  it('POST /api/telemetria com session-token válido passa pelo middleware e registra telemetria', async () => {
    vi.spyOn(SessaoModel, 'buscarPorToken').mockResolvedValue(sessaoAtiva);
    vi.spyOn(TelemetriaService, 'persistirEvento').mockResolvedValue({
      persistido: true,
      dados: {
        id: 'evt-1',
        sessao_id: sessaoAtiva.id,
        tipo_evento: 'interacao_paciente',
        dados: { id_metrica: 'tempo_resposta', valor: 1.4 },
        data_hora: new Date().toISOString(),
      },
    });

    const res = await fetch(`${baseUrl}/api/telemetria`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'session-token': sessaoAtiva.session_token,
        'device-token': 'device-token-teste',
      },
      body: JSON.stringify({
        sessao_id: sessaoAtiva.id,
        tipo_evento: 'interacao_paciente',
        dados: { id_metrica: 'tempo_resposta', valor: 1.4 },
      }),
    });

    expect(res.status).toBe(201);
  });

  it('POST /api/telemetria/lote com JWT inválido ou revogado deve devolver 401', async () => {
    vi.spyOn(supabase.auth, 'getUser').mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'JWT expirado' } as unknown as import('@supabase/supabase-js').AuthError,
    });

    const resInvalido = await fetch(`${baseUrl}/api/telemetria/lote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer jwt-expirado',
      },
      body: JSON.stringify({
        sessao_id: sessaoAtiva.id,
        eventos: [{ tipo_evento: 'interacao', dados: { id_metrica: 'tempo_resposta', valor: 1 } }],
      }),
    });
    expect(resInvalido.status).toBe(401);

    vi.spyOn(supabase.auth, 'getUser').mockResolvedValueOnce({
      data: {
        user: {
          id: sessaoAtiva.terapeuta_id,
          email: 'terapeuta@intea.com.br',
        } as unknown as import('@supabase/supabase-js').User,
      },
      error: null,
    });
    vi.spyOn(SessoesAtivasService, 'isTokenRevogado').mockResolvedValueOnce(true);

    const resRevogado = await fetch(`${baseUrl}/api/telemetria/lote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer jwt-revogado',
      },
      body: JSON.stringify({
        sessao_id: sessaoAtiva.id,
        eventos: [{ tipo_evento: 'interacao', dados: { id_metrica: 'tempo_resposta', valor: 1 } }],
      }),
    });
    expect(resRevogado.status).toBe(401);
  });

  it('POST /api/telemetria/lote com JWT válido passa pelo middleware e registra lote', async () => {
    vi.spyOn(supabase.auth, 'getUser').mockResolvedValue({
      data: {
        user: {
          id: sessaoAtiva.terapeuta_id,
          email: 'terapeuta@intea.com.br',
        } as unknown as import('@supabase/supabase-js').User,
      },
      error: null,
    });
    vi.spyOn(SessoesAtivasService, 'isTokenRevogado').mockResolvedValue(false);
    vi.spyOn(TelemetriaService, 'persistirLote').mockResolvedValue({
      persistido: true,
      total: 1,
      dados: [
        {
          id: 'evt-lote-1',
          sessao_id: sessaoAtiva.id,
          tipo_evento: 'interacao_paciente',
          dados: { id_metrica: 'tempo_resposta', valor: 2.1 },
          data_hora: new Date().toISOString(),
        },
      ],
    });

    const res = await fetch(`${baseUrl}/api/telemetria/lote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer jwt-valido-teste',
      },
      body: JSON.stringify({
        sessao_id: sessaoAtiva.id,
        eventos: [
          {
            tipo_evento: 'interacao_paciente',
            dados: { id_metrica: 'tempo_resposta', valor: 2.1 },
          },
        ],
      }),
    });

    expect(res.status).toBe(201);
  });

  it('deve bloquear com HTTP 429 e Retry-After ao exceder o limite de 120 requisições/minuto em POST /api/telemetria', async () => {
    vi.spyOn(SessaoModel, 'buscarPorToken').mockResolvedValue(sessaoAtiva);
    vi.spyOn(TelemetriaService, 'persistirEvento').mockResolvedValue({
      persistido: true,
      dados: {
        id: 'evt-rl',
        sessao_id: sessaoAtiva.id,
        tipo_evento: 'interacao_paciente',
        dados: { id_metrica: 'tempo_resposta', valor: 1.0 },
        data_hora: new Date().toISOString(),
      },
    });

    let ultimoStatus = 0;
    for (let i = 0; i < 120; i++) {
      const res = await fetch(`${baseUrl}/api/telemetria`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'session-token': sessaoAtiva.session_token,
          'device-token': 'device-token-teste',
        },
        body: JSON.stringify({
          sessao_id: sessaoAtiva.id,
          tipo_evento: 'interacao_paciente',
          dados: { id_metrica: 'tempo_resposta', valor: 1.0 },
        }),
      });
      ultimoStatus = res.status;
    }
    expect(ultimoStatus).toBe(201);

    const resBloqueada = await fetch(`${baseUrl}/api/telemetria`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'session-token': sessaoAtiva.session_token,
        'device-token': 'device-token-teste',
      },
      body: JSON.stringify({
        sessao_id: sessaoAtiva.id,
        tipo_evento: 'interacao_paciente',
        dados: { id_metrica: 'tempo_resposta', valor: 1.0 },
      }),
    });

    expect(resBloqueada.status).toBe(429);
    expect(resBloqueada.headers.get('retry-after')).toBeTruthy();
  });
});
