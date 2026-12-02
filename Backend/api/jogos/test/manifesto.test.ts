import { describe, it, expect } from 'vitest';
import { ManifestoValidator } from '../validators/manifesto.validator.js';
import { JogoController } from '../controllers/jogo.controller.js';
import { Request, Response } from 'express';

describe('Leitura e Validação do Manifesto de Jogos (RNF02)', () => {
  const manifestoValido = {
    id_jogo: 'game-core-01',
    nome: 'Aventura Cognitiva',
    versao: '1.0.0',
    objetivos_clinicos: ['foco_atencional'],
    gatilhos_suportados: ['som_alto'],
    metricas_suportadas: [
      {
        id_metrica: 'tempo_resposta',
        tipo_metrica: 'numerica', agregacao: 'media',
        unidade: 'segundos'
      },
      {
        id_metrica: 'nivel_frustracao',
        tipo_metrica: 'categorica', agregacao: 'contagem_por_valor',
        valores: ['baixo', 'medio', 'alto']
      }
    ]
  };

  describe('ManifestoValidator: Regras do Schema Contrato 1', () => {
    it('deve aprovar um manifesto em total conformidade com o contrato', () => {
      const resultado = ManifestoValidator.validar(manifestoValido);
      expect(resultado.valido).toBe(true);
      expect(resultado.erros).toHaveLength(0);
      expect(resultado.manifestoValido).toBeDefined();
      expect(resultado.manifestoValido?.id_jogo).toBe('game-core-01');
    });

    it('deve validar grafico_sessao (linha só numérica; barras exige janela_segundos)', () => {
      const comGraficos = (tr: object, nf: object) => ManifestoValidator.validar({
        ...manifestoValido,
        metricas_suportadas: [
          { ...manifestoValido.metricas_suportadas[0], grafico_sessao: tr },
          { ...manifestoValido.metricas_suportadas[1], grafico_sessao: nf },
        ],
      });
      expect(comGraficos({ tipo: 'linha' }, { tipo: 'barras', janela_segundos: 60 }).valido).toBe(true);
      expect(comGraficos({ tipo: 'barras', janela_segundos: 30 }, { tipo: 'barras', janela_segundos: 10 }).valido).toBe(true);

      const linhaCategorica = comGraficos({ tipo: 'linha' }, { tipo: 'linha' });
      expect(linhaCategorica.valido).toBe(false);
      expect(linhaCategorica.erros.join(' ')).toContain('nivel_frustracao');

      expect(comGraficos({ tipo: 'barras' }, { tipo: 'barras', janela_segundos: 60 }).valido).toBe(false);
      expect(comGraficos({ tipo: 'barras', janela_segundos: 5 }, { tipo: 'barras', janela_segundos: 60 }).valido).toBe(false);
      expect(comGraficos({ tipo: 'linha', janela_segundos: 60 }, { tipo: 'barras', janela_segundos: 60 }).valido).toBe(false);
      expect(comGraficos({ tipo: 'pizza' }, { tipo: 'barras', janela_segundos: 60 }).valido).toBe(false);
    });

    it('deve exigir objetivos_clinicos e gatilhos_suportados com códigos do catálogo', () => {
      const semCampos = ManifestoValidator.validar({
        ...manifestoValido, objetivos_clinicos: undefined, gatilhos_suportados: undefined,
      });
      expect(semCampos.valido).toBe(false);
      expect(semCampos.erros.some((e) => e.includes("'objetivos_clinicos'"))).toBe(true);
      expect(semCampos.erros.some((e) => e.includes("'gatilhos_suportados'"))).toBe(true);

      const desconhecidos = ManifestoValidator.validar({
        ...manifestoValido, objetivos_clinicos: ['voar'], gatilhos_suportados: ['cheiro_forte'],
      });
      expect(desconhecidos.valido).toBe(false);
      expect(desconhecidos.erros.some((e) => e.includes('voar'))).toBe(true);
      expect(desconhecidos.erros.some((e) => e.includes('cheiro_forte'))).toBe(true);

      expect(ManifestoValidator.validar({ ...manifestoValido, gatilhos_suportados: [] }).valido).toBe(true);
    });

    it('deve rejeitar objetivo_clinico principal fora de objetivos_clinicos', () => {
      const resultado = ManifestoValidator.validar({ ...manifestoValido, objetivo_clinico: 'regulacao_emocional' });
      expect(resultado.valido).toBe(false);
      expect(resultado.erros.some((e) => e.includes("'objetivo_clinico' principal"))).toBe(true);
    });

    it('deve rejeitar se o manifesto não for um objeto JSON válido', () => {
      expect(ManifestoValidator.validar(null).valido).toBe(false);
      expect(ManifestoValidator.validar(undefined).valido).toBe(false);
      expect(ManifestoValidator.validar('string').valido).toBe(false);
      expect(ManifestoValidator.validar([1, 2, 3]).valido).toBe(false);
    });

    it('deve rejeitar quando campos obrigatórios raiz estiverem ausentes ou vazios', () => {
      const semId = { ...manifestoValido, id_jogo: '' };
      const resId = ManifestoValidator.validar(semId);
      expect(resId.valido).toBe(false);
      expect(resId.erros.some(e => e.includes('id_jogo'))).toBe(true);

      const semNome = { ...manifestoValido, nome: '   ' };
      const resNome = ManifestoValidator.validar(semNome);
      expect(resNome.valido).toBe(false);
      expect(resNome.erros.some(e => e.includes('nome'))).toBe(true);

      const semVersao = { ...manifestoValido, versao: undefined };
      const resVersao = ManifestoValidator.validar(semVersao);
      expect(resVersao.valido).toBe(false);
      expect(resVersao.erros.some(e => e.includes('versao'))).toBe(true);
    });

    it('deve rejeitar quando metricas_suportadas for nulo, não for array ou for vazio', () => {
      const resVazio = ManifestoValidator.validar({ ...manifestoValido, metricas_suportadas: [] });
      expect(resVazio.valido).toBe(false);
      expect(resVazio.erros.some(e => e.includes('pelo menos uma métrica'))).toBe(true);

      const resNaoArray = ManifestoValidator.validar({ ...manifestoValido, metricas_suportadas: 'invalido' });
      expect(resNaoArray.valido).toBe(false);
      expect(resNaoArray.erros.some(e => e.includes('deve ser um array'))).toBe(true);
    });

    it('deve validar detalhadamente cada item do array de métricas', () => {
      const metricaSemId = {
        ...manifestoValido,
        metricas_suportadas: [{ tipo_metrica: 'numerica', agregacao: 'media', unidade: 'segundos' }]
      };
      const resSemId = ManifestoValidator.validar(metricaSemId);
      expect(resSemId.valido).toBe(false);
      expect(resSemId.erros.some(e => e.includes('id_metrica'))).toBe(true);

      const metricaTipoInvalido = {
        ...manifestoValido,
        metricas_suportadas: [{ id_metrica: 'teste', tipo_metrica: 'qualquer_coisa' }]
      };
      const resTipoInvalido = ManifestoValidator.validar(metricaTipoInvalido);
      expect(resTipoInvalido.valido).toBe(false);
      expect(resTipoInvalido.erros.some(e => e.includes('tipo \'qualquer_coisa\' inválido'))).toBe(true);

      const categoricaSemValores = {
        ...manifestoValido,
        metricas_suportadas: [{ id_metrica: 'cat1', tipo_metrica: 'categorica', agregacao: 'contagem_por_valor' }]
      };
      const resCatSemValores = ManifestoValidator.validar(categoricaSemValores);
      expect(resCatSemValores.valido).toBe(false);
      expect(resCatSemValores.erros.some(e => e.includes('valores'))).toBe(true);
    });

    it('deve acumular múltiplos erros simultaneamente para relatório detalhado', () => {
      const manifestoCorrompido = {
        id_jogo: '',
        nome: '',
        versao: '',
        metricas_suportadas: [
          { id_metrica: '', tipo_metrica: 'invalido' }
        ]
      };
      const resultado = ManifestoValidator.validar(manifestoCorrompido);
      expect(resultado.valido).toBe(false);
      expect(resultado.erros.length).toBeGreaterThanOrEqual(4);
    });
  });

  describe('JogoController: Endpoints de Validação e Leitura de Manifesto', () => {
    it('validarManifesto: deve responder 200 OK no Envelope Pattern para payload válido', async () => {
      let statusCode = 200;
      let responseJson: Record<string, any> = {};

      const req = {
        body: manifestoValido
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

      await JogoController.validarManifesto(req, res);

      expect(statusCode).toBe(200);
      expect(responseJson).toHaveProperty('data');
      expect(responseJson).toHaveProperty('message');
      expect(responseJson.data.validacao.valido).toBe(true);
      expect(responseJson.data.manifesto.id_jogo).toBe('game-core-01');
    });

    it('validarManifesto: deve responder 400 Bad Request com lista detalhada de erros para payload incompleto', async () => {
      let statusCode = 200;
      let responseJson: Record<string, any> = {};

      const req = {
        body: { id_jogo: 'incompleto' }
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

      await JogoController.validarManifesto(req, res);

      expect(statusCode).toBe(400);
      expect(responseJson.error).toBe('Manifesto do jogo inválido');
      expect(Array.isArray(responseJson.erros)).toBe(true);
      expect(responseJson.erros.length).toBeGreaterThan(0);
    });

    it('validarManifesto: deve responder 422 Unprocessable Entity quando métricas violarem tipagem estrita RN02', async () => {
      let statusCode = 200;
      let responseJson: Record<string, any> = {};

      const req = {
        body: {
          ...manifestoValido,
          metricas_suportadas: [
            { id_metrica: 'metrica_sem_tipo' }
          ]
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

      await JogoController.validarManifesto(req, res);

      expect(statusCode).toBe(422);
      expect(responseJson.error).toContain('RN02');
      expect(responseJson.regraViolada).toBe('RN02 - Fallback de Métrica Proibido');
      expect(Array.isArray(responseJson.erros)).toBe(true);
    });

    it('buscarPorId: deve retornar o manifesto do jogo e status de validação 200 no Envelope Pattern', async () => {
      let statusCode = 200;
      let responseJson: Record<string, any> = {};

      const req = {
        params: { id: '1' }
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

      await JogoController.buscarPorId(req, res);

      expect(statusCode).toBe(200);
      expect(responseJson.data).toBeDefined();
      expect(responseJson.data.jogo).toBeDefined();
      expect(responseJson.data.manifesto).toBeDefined();
      expect(responseJson.data.manifesto.validacao.valido).toBe(true);
      expect(responseJson.data.manifesto.validacao.erros).toHaveLength(0);
      expect(responseJson.message).toBeDefined();
    });

    it('buscarPorId: deve responder 404 quando o jogo não existe', async () => {
      let statusCode = 200;
      let responseJson: Record<string, any> = {};

      const req = {
        params: { id: '99999' }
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

      await JogoController.buscarPorId(req, res);

      expect(statusCode).toBe(404);
      expect(responseJson.error).toBe('Jogo não encontrado');
    });
  });
});
