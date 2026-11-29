// Protocolo do jogo (Fase 2): pareamento de uso único com device_token e lote idempotente.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Response } from 'express';
import { SessaoController } from '../controllers/sessao.controller.js';
import { SessaoModel, STATUS_SESSAO, MODO_SESSAO, type Sessao } from '../models/sessao.model.js';
import type { AuthenticatedRequest } from '../../../core/middlewares/auth.middleware.js';
import { gerarDeviceToken, hashDeviceToken, deviceTokenConfere } from '../../../core/auth/device-token.js';
import { TelemetriaService } from '../../telemetria/services/telemetria.service.js';
import { TelemetriaModel } from '../../telemetria/models/telemetria.model.js';
import { JogoModel } from '../../jogos/models/jogo.model.js';
import { supabase } from '../../../core/supabase/supabase.client.js';

const sessaoBase = {
  id: '44444444-4444-4444-a444-444444444444',
  session_token: '4M5S-8U7B',
  status_sessao: STATUS_SESSAO.AGUARDANDO_PAREAMENTO,
  modo_sessao: MODO_SESSAO.SESSAO_CLINICA,
  paciente_id: '22222222-2222-4222-a222-222222222222',
  terapeuta_id: '11111111-1111-4111-a111-111111111111',
  jogo_id: '33333333-3333-4333-a333-333333333333',
  jogo: { id: '33333333-3333-4333-a333-333333333333', nome: 'Toque no Alvo', versao: '1.0.0', codigo: 'toque-alvo' },
  expira_em: new Date(Date.now() + 10 * 60000).toISOString(),
  contexto_dda_json: {
    nivel_estresse_inicial: 'baixo',
    gatilhos_sensoriais_evitar: ['luz_piscante'],
    objetivo_clinico: 'foco_atencional',
  },
} as unknown as Sessao;

type RespostaJson = { data?: Record<string, Record<string, unknown>>; error?: string };

function criarMocks(body: Record<string, unknown>) {
  let statusCode = 200;
  let jsonData: RespostaJson | null = null;
  const mockReq = { body, params: {}, headers: {}, ip: '127.0.0.1' } as unknown as AuthenticatedRequest;
  const mockRes = {
    status(code: number) { statusCode = code; return mockRes; },
    json(data: RespostaJson) { jsonData = data; return mockRes; },
  } as unknown as Response;
  return { mockReq, mockRes, getStatus: () => statusCode, getJson: () => jsonData };
}

describe('device_token', () => {
  it('confere só o token que gerou o hash', () => {
    const token = gerarDeviceToken();
    expect(token.length).toBeGreaterThanOrEqual(43);
    expect(deviceTokenConfere(token, hashDeviceToken(token))).toBe(true);
    expect(deviceTokenConfere(`${token}x`, hashDeviceToken(token))).toBe(false);
    expect(deviceTokenConfere(token, 'abc')).toBe(false);
  });
});

describe('POST /api/sessao/parear (Fase 2)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(SessaoModel, 'buscarPorToken').mockResolvedValue(sessaoBase);
  });

  it('entrega device_token, grava só o hash e não devolve IDs de paciente e terapeuta', async () => {
    const spyParear = vi.spyOn(SessaoModel, 'parearDispositivo').mockResolvedValue({
      ...sessaoBase,
      status_sessao: STATUS_SESSAO.EM_ANDAMENTO,
    } as Sessao);

    const { mockReq, mockRes, getStatus, getJson } = criarMocks({ session_token: '4M5S-8U7B', jogo_id: 'toque-alvo' });
    await SessaoController.parear(mockReq, mockRes);

    expect(getStatus()).toBe(200);
    const data = getJson()?.data ?? {};
    const deviceToken = data.conexao?.device_token as string;
    expect(typeof deviceToken).toBe('string');
    expect(spyParear).toHaveBeenCalledWith(sessaoBase.id, hashDeviceToken(deviceToken), undefined);
    expect(data.sessao).not.toHaveProperty('paciente_id');
    expect(data.sessao).not.toHaveProperty('terapeuta_id');
    expect(data.contexto_pre_sessao).not.toHaveProperty('id_paciente');
    expect(data.contexto_pre_sessao).not.toHaveProperty('id_terapeuta');
  });

  it('recusa com 409 quando outro /parear já consumiu o PIN', async () => {
    vi.spyOn(SessaoModel, 'parearDispositivo').mockResolvedValue(null);
    const { mockReq, mockRes, getStatus } = criarMocks({ session_token: '4M5S-8U7B' });
    await SessaoController.parear(mockReq, mockRes);
    expect(getStatus()).toBe(409);
  });

  it('recusa com 409 jogo que não é o da sessão', async () => {
    const { mockReq, mockRes, getStatus } = criarMocks({ session_token: '4M5S-8U7B', jogo_id: 'outro-jogo' });
    await SessaoController.parear(mockReq, mockRes);
    expect(getStatus()).toBe(409);
  });
});

describe('TelemetriaService.persistirLoteIdempotente', () => {
  const sessaoAtiva = { ...sessaoBase, status_sessao: STATUS_SESSAO.EM_ANDAMENTO } as Sessao;
  const evento = (id_evento: string) => ({ id_evento, tipo_evento: 'acerto', dados: { id_metrica: 'acertos', valor: 1 } });

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(SessaoModel, 'buscarPorToken').mockResolvedValue(sessaoAtiva);
    vi.spyOn(JogoModel, 'buscarPorId').mockResolvedValue(undefined);
  });

  it('aceita e recusa evento por evento (RN02)', async () => {
    vi.spyOn(TelemetriaService, 'validarEventoRN02').mockImplementation((e) =>
      (e.dados.valor === 'x' ? { valido: false, motivo: 'fora do domínio (RN02)' } : { valido: true }));
    const spyGravar = vi.spyOn(TelemetriaModel, 'registrarLoteIdempotente').mockResolvedValue();

    const r = await TelemetriaService.persistirLoteIdempotente('4M5S-8U7B', [
      evento('a'),
      { id_evento: 'b', tipo_evento: 'acerto', dados: { id_metrica: 'acertos', valor: 'x' } },
    ]);

    expect(r.aceitos).toEqual(['a']);
    expect(r.recusados).toEqual([expect.objectContaining({ id_evento: 'b', codigo: 'RN02_VIOLACAO' })]);
    expect(spyGravar).toHaveBeenCalledWith([expect.objectContaining({ sessao_id: sessaoAtiva.id, id_evento: 'a' })]);
  });

  it('devolve ERRO_PERSISTENCIA para o jogo reenviar quando o banco falha', async () => {
    vi.spyOn(TelemetriaService, 'validarEventoRN02').mockReturnValue({ valido: true });
    vi.spyOn(TelemetriaModel, 'registrarLoteIdempotente').mockRejectedValue(new Error('timeout'));

    const r = await TelemetriaService.persistirLoteIdempotente('4M5S-8U7B', [evento('a')]);
    expect(r.aceitos).toEqual([]);
    expect(r.recusados).toEqual([expect.objectContaining({ id_evento: 'a', codigo: 'ERRO_PERSISTENCIA' })]);
  });

  it('modo livre aceita sem gravar (RN01)', async () => {
    vi.spyOn(SessaoModel, 'buscarPorToken').mockResolvedValue({ ...sessaoAtiva, modo_sessao: MODO_SESSAO.MODO_LIVRE, paciente_id: null } as Sessao);
    const spyGravar = vi.spyOn(TelemetriaModel, 'registrarLoteIdempotente');
    const r = await TelemetriaService.persistirLoteIdempotente('4M5S-8U7B', [evento('a')]);
    expect(r).toEqual({ aceitos: ['a'], recusados: [] });
    expect(spyGravar).not.toHaveBeenCalled();
  });

  it('grava com ON CONFLICT DO NOTHING em (sessao_id, id_evento), então reenvio não duplica', async () => {
    const upsert = vi.fn().mockResolvedValue({ error: null });
    vi.spyOn(supabase, 'from').mockReturnValue({ upsert } as unknown as ReturnType<typeof supabase.from>);
    await TelemetriaModel.registrarLoteIdempotente([
      { sessao_id: sessaoAtiva.id, id_evento: 'a', tipo_evento: 'acerto', dados: { id_metrica: 'acertos', valor: 1 }, data_hora: '2026-11-29T00:00:00Z' },
    ]);
    expect(upsert).toHaveBeenCalledWith(expect.any(Array), { onConflict: 'sessao_id,id_evento', ignoreDuplicates: true });
  });
});
