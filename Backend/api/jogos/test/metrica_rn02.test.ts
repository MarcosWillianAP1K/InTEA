import { describe, it, expect } from 'vitest';
import { MetricaValidator } from '../validators/metrica.validator.js';
import { ManifestoValidator } from '../validators/manifesto.validator.js';
import { JogoController } from '../controllers/jogo.controller.js';
import { ManifestoJogo, MetricaManifesto } from '../models/jogo.model.js';
import { Request, Response } from 'express';

describe('Validação Estrita de Tipagem de Métricas (RN02 / RNF04)', () => {
  const manifestoTeste: ManifestoJogo = {
    id_jogo: 'jogo-teste-tipagem',
    nome: 'Jogo Teste de Tipagem',
    versao: '1.0.0',
    metricas_suportadas: [
      {
        id_metrica: 'tempo_reacao',
        tipo_metrica: 'numerica', agregacao: 'media',
        unidade: 'segundos'
      },
      {
        id_metrica: 'estado_emocional',
        tipo_metrica: 'categorica', agregacao: 'contagem_por_valor',
        valores: ['calmo', 'agitado', 'frustrado']
      }
    ]
  };

  describe('Critério 1: Sem conversão/fallback automático para categórica', () => {
    it('não deve converter automaticamente métrica sem tipo em categórica', () => {
      const metricaSemTipo = {
        id_metrica: 'metrica_sem_tipo'
      };

      const validacao = MetricaValidator.validarTipagemEstrita(metricaSemTipo);
      expect(validacao.valido).toBe(false);
      expect(validacao.erro).toContain('RN02');
      expect(validacao.erro).toContain('proibido fallback automático');
    });

    it('deve rejeitar tipos desconhecidos como boolean, texto livre ou customizado', () => {
      const metricaTipoInvalido = {
        id_metrica: 'metrica_booleana',
        tipo_metrica: 'booleana'
      };

      const validacao = MetricaValidator.validarTipagemEstrita(metricaTipoInvalido);
      expect(validacao.valido).toBe(false);
      expect(validacao.erro).toContain("tipo inválido 'booleana'");
    });
  });

  describe('Critério 2: Métricas sem tipo são rejeitadas na validação do manifesto', () => {
    it('deve rejeitar manifesto contendo métrica sem tipo_metrica', () => {
      const manifestoComMetricaSemTipo = {
        ...manifestoTeste,
        metricas_suportadas: [
          { id_metrica: 'tempo_reacao', tipo_metrica: 'numerica', agregacao: 'media' },
          { id_metrica: 'metrica_indefinida' } // Sem tipo!
        ]
      };

      const resultado = ManifestoValidator.validar(manifestoComMetricaSemTipo);
      expect(resultado.valido).toBe(false);
      expect(resultado.erros.some(e => e.includes('RN02: proibido fallback automático'))).toBe(true);
    });

    it('deve rejeitar manifesto contendo métrica com tipo_metrica nulo ou vazio', () => {
      const manifestoComMetricaVazia = {
        ...manifestoTeste,
        metricas_suportadas: [
          { id_metrica: 'metrica_nula', tipo_metrica: null as unknown as string }
        ]
      };

      const resultado = ManifestoValidator.validar(manifestoComMetricaVazia);
      expect(resultado.valido).toBe(false);
    });
  });

  describe('Critério 3: Telemetrias de métricas sem tipo não são gravadas no prontuário', () => {
    it('deve bloquear gravação no prontuário se a métrica não for homologada no manifesto', () => {
      const telemetriaNaoDeclarada = {
        token_sessao: 'sessao-123',
        data_hora: '2026-09-21T10:00:00Z',
        tipo_evento: 'interacao_paciente',
        dados: {
          id_metrica: 'metrica_fantasma_nao_declarada',
          valor: 10
        }
      };

      const resultado = MetricaValidator.validarGravacaoProntuario(telemetriaNaoDeclarada, manifestoTeste);
      expect(resultado.podeGravar).toBe(false);
      expect(resultado.erro).toContain('não encontrada no manifesto do jogo');
    });

    it('deve bloquear gravação se a métrica no manifesto estiver sem tipo válido', () => {
      const manifestoIncompleto: ManifestoJogo = {
        ...manifestoTeste,
        metricas_suportadas: [
          { id_metrica: 'metrica_corrompida', tipo_metrica: '' as unknown as string }
        ]
      };

      const telemetria = {
        token_sessao: 'sessao-123',
        data_hora: '2026-09-21T10:00:00Z',
        tipo_evento: 'interacao_paciente',
        dados: {
          id_metrica: 'metrica_corrompida',
          valor: 'qualquer'
        }
      };

      const resultado = MetricaValidator.validarGravacaoProntuario(telemetria, manifestoIncompleto);
      expect(resultado.podeGravar).toBe(false);
      expect(resultado.erro).toContain('Violação da RN02');
    });

    it('deve bloquear gravação se métrica numérica receber string como valor', () => {
      const telemetriaValorIncorreto = {
        token_sessao: 'sessao-123',
        data_hora: '2026-09-21T10:00:00Z',
        tipo_evento: 'interacao_paciente',
        dados: {
          id_metrica: 'tempo_reacao',
          valor: 'rapido' // Deveria ser number
        }
      };

      const resultado = MetricaValidator.validarGravacaoProntuario(telemetriaValorIncorreto, manifestoTeste);
      expect(resultado.podeGravar).toBe(false);
      expect(resultado.erro).toContain('recebeu valor não numérico');
    });

    it('deve bloquear gravação se métrica categórica receber valor fora do domínio homologado', () => {
      const telemetriaValorInvalido = {
        token_sessao: 'sessao-123',
        data_hora: '2026-09-21T10:00:00Z',
        tipo_evento: 'interacao_paciente',
        dados: {
          id_metrica: 'estado_emocional',
          valor: 'eufórico' // Não está em ['calmo', 'agitado', 'frustrado']
        }
      };

      const resultado = MetricaValidator.validarGravacaoProntuario(telemetriaValorInvalido, manifestoTeste);
      expect(resultado.podeGravar).toBe(false);
      expect(resultado.erro).toContain('não pertence ao domínio permitido');
    });

    it('deve autorizar a gravação no prontuário quando a métrica for válida e o valor compatível', () => {
      const telemetriaValida = {
        token_sessao: 'sessao-123',
        data_hora: '2026-09-21T10:00:00Z',
        tipo_evento: 'interacao_paciente',
        dados: {
          id_metrica: 'tempo_reacao',
          valor: 2.35
        }
      };

      const resultado = MetricaValidator.validarGravacaoProntuario(telemetriaValida, manifestoTeste);
      expect(resultado.podeGravar).toBe(true);
      expect(resultado.tipoDetectado).toBe('numerica');
    });
  });

  describe('Endpoint POST /api/jogos/:id/validar-telemetria', () => {
    it('deve retornar 200 OK com payload estruturado no Envelope Pattern para telemetria válida', async () => {
      let statusCode = 200;
      let responseJson: Record<string, any> = {};

      const req = {
        params: { id: '1' }, // Aventura das Cores
        body: {
          token_sessao: 'tok-123',
          data_hora: '2026-09-21T10:00:00Z',
          tipo_evento: 'interacao_paciente',
          dados: {
            id_metrica: 'tempo_resposta',
            valor: 1.5
          }
        }
      } as unknown as Request;

      const res = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(data: Record<string, any>) {
          responseJson = data;
          return this;
        }
      } as unknown as Response;

      await JogoController.validarTelemetria(req, res);

      expect(statusCode).toBe(200);
      expect(responseJson).toHaveProperty('data');
      expect(responseJson).toHaveProperty('message');
      expect(responseJson.data.validacao.pode_gravar).toBe(true);
      expect(responseJson.data.validacao.tipo_detectado).toBe('numerica');
      expect(responseJson.data.metrica.id_metrica).toBe('tempo_resposta');
    });

    it('deve retornar 422 Unprocessable Entity com regraViolada: RN02 para telemetria incompatível', async () => {
      let statusCode = 200;
      let responseJson: Record<string, any> = {};

      const req = {
        params: { id: '1' },
        body: {
          token_sessao: 'tok-123',
          data_hora: '2026-09-21T10:00:00Z',
          tipo_evento: 'interacao_paciente',
          dados: {
            id_metrica: 'nivel_frustracao',
            valor: 'desconhecido_fora_do_dominio'
          }
        }
      } as unknown as Request;

      const res = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(data: Record<string, any>) {
          responseJson = data;
          return this;
        }
      } as unknown as Response;

      await JogoController.validarTelemetria(req, res);

      expect(statusCode).toBe(422);
      expect(responseJson.error).toBeDefined();
      expect(responseJson.regraViolada).toContain('RN02');
    });
  });
});
