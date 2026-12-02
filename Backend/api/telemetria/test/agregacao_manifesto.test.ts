import { describe, it, expect } from 'vitest';
import { ManifestoValidator } from '../../jogos/validators/manifesto.validator.js';
import { ManifestoJogo } from '../../jogos/models/jogo.model.js';
import { TelemetriaEvento } from '../models/telemetria.model.js';
import {
  TelemetriaAgregacaoService,
  MetricaCategoricaAgregada,
  MetricaNumericaAgregada,
  resolverAgregacao,
} from '../services/telemetria-agregacao.service.js';

const manifestoToqueNoAlvo: ManifestoJogo = {
  id_jogo: 'toque-alvo-01',
  nome: 'Toque no Alvo',
  versao: '0.1.0',
  objetivos_clinicos: ['foco_atencional', 'coordenacao_motora'],
  gatilhos_suportados: ['som_alto', 'luz_piscante'],
  metricas_suportadas: [
    { id_metrica: 'tempo_resposta', tipo_metrica: 'numerica', unidade: 'segundos', agregacao: 'media' },
    { id_metrica: 'acerto', tipo_metrica: 'categorica', valores: ['sim', 'nao'], agregacao: 'contagem_por_valor', valor_alvo: 'sim' },
    { id_metrica: 'toques_fora_alvo', tipo_metrica: 'numerica', unidade: 'contagem_por_janela', agregacao: 'soma' },
  ],
};

function evento(segundo: number, idMetrica: string, valor: number | string): TelemetriaEvento {
  return {
    sessao_id: '11111111-1111-4111-8111-111111111111',
    tipo_evento: idMetrica === 'toques_fora_alvo' ? 'resumo_janela' : 'interacao_paciente',
    dados: { id_metrica: idMetrica, valor },
    data_hora: new Date(Date.UTC(2026, 10, 30, 12, 0, segundo)).toISOString(),
  };
}

describe('Agregação declarada no manifesto', () => {
  describe('ManifestoValidator', () => {
    const base = { id_jogo: 'j', nome: 'J', versao: '1.0.0' };

    it('aceita o manifesto do Toque no Alvo', () => {
      expect(ManifestoValidator.validar(manifestoToqueNoAlvo).erros).toEqual([]);
    });

    it('recusa métrica sem agregacao (sem regra implícita por tipo)', () => {
      const r = ManifestoValidator.validar({
        ...base,
        metricas_suportadas: [{ id_metrica: 'tempo', tipo_metrica: 'numerica' }],
      });
      expect(r.valido).toBe(false);
      expect(r.erros.some((e) => e.includes("'agregacao' é obrigatória"))).toBe(true);
    });

    it('recusa agregação incompatível com o tipo', () => {
      const r = ManifestoValidator.validar({
        ...base,
        metricas_suportadas: [
          { id_metrica: 'humor', tipo_metrica: 'categorica', valores: ['bom', 'ruim'], agregacao: 'media' },
          { id_metrica: 'tempo', tipo_metrica: 'numerica', agregacao: 'contagem_por_valor' },
        ],
      });
      expect(r.valido).toBe(false);
      expect(r.erros.filter((e) => e.includes('incompatível'))).toHaveLength(2);
    });

    it('recusa valor_alvo fora dos valores ou fora de contagem_por_valor', () => {
      const r = ManifestoValidator.validar({
        ...base,
        metricas_suportadas: [
          { id_metrica: 'acerto', tipo_metrica: 'categorica', valores: ['sim', 'nao'], agregacao: 'contagem_por_valor', valor_alvo: 'talvez' },
          { id_metrica: 'humor', tipo_metrica: 'categorica', valores: ['bom', 'ruim'], agregacao: 'ultimo', valor_alvo: 'bom' },
        ],
      });
      expect(r.valido).toBe(false);
      expect(r.erros.some((e) => e.includes("deve ser um dos itens de 'valores'"))).toBe(true);
      expect(r.erros.some((e) => e.includes("só é aceito com agregação 'contagem_por_valor'"))).toBe(true);
    });
  });

  describe('TelemetriaAgregacaoService.agregarEventos', () => {
    const eventos: TelemetriaEvento[] = [
      evento(1, 'tempo_resposta', 1.0),
      evento(2, 'acerto', 'sim'),
      evento(3, 'tempo_resposta', 2.0),
      evento(4, 'acerto', 'nao'),
      evento(5, 'acerto', 'sim'),
      evento(6, 'acerto', 'sim'),
      evento(10, 'toques_fora_alvo', 3),
      evento(20, 'toques_fora_alvo', 5),
    ];
    const consolidada = TelemetriaAgregacaoService.agregarEventos(eventos, manifestoToqueNoAlvo);
    const porId = (id: string) => consolidada.metricas_agregadas.find((m) => m.id_metrica === id);

    it('média para tempo_resposta', () => {
      const m = porId('tempo_resposta') as MetricaNumericaAgregada;
      expect(m.agregacao).toBe('media');
      expect(m.valor_principal).toBe(1.5);
    });

    it('soma das janelas para toques_fora_alvo (não a média por janela)', () => {
      const m = porId('toques_fora_alvo') as MetricaNumericaAgregada;
      expect(m.agregacao).toBe('soma');
      expect(m.valor_principal).toBe(8);
      expect(m.media).toBe(4);
    });

    it('contagem e % do valor_alvo para acerto', () => {
      const m = porId('acerto') as MetricaCategoricaAgregada;
      expect(m.agregacao).toBe('contagem_por_valor');
      expect(m.distribuicao).toEqual({ sim: 3, nao: 1 });
      expect(m.percentual_alvo).toBe(75);
      expect(m.valor_principal).toBe(75);
    });

    it('ultimo devolve o valor mais recente', () => {
      const manifesto: ManifestoJogo = {
        ...manifestoToqueNoAlvo,
        metricas_suportadas: [{ id_metrica: 'tempo_resposta', tipo_metrica: 'numerica', agregacao: 'ultimo' }],
      };
      const r = TelemetriaAgregacaoService.agregarEventos(
        [evento(1, 'tempo_resposta', 4), evento(2, 'tempo_resposta', 9)],
        manifesto
      );
      expect((r.metricas_agregadas[0] as MetricaNumericaAgregada).valor_principal).toBe(9);
    });
  });

  it('resolverAgregacao: manifesto antigo sem o campo segue a regra anterior por tipo', () => {
    expect(resolverAgregacao(undefined, 'numerica')).toBe('media');
    expect(resolverAgregacao({}, 'categorica')).toBe('contagem_por_valor');
    expect(resolverAgregacao({ agregacao: 'media' }, 'categorica')).toBe('contagem_por_valor');
  });
});
