import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { ManifestoValidator } from '../validators/manifesto.validator.js';

const contrato = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), '../docs/ModelosDeContratos/manifestoGame.json'), 'utf-8')
) as Record<string, unknown>;

/** Cópia do contrato com `mudar` aplicado, para testar um defeito por vez. */
function manifestoCom(mudar: (m: Record<string, any>) => void): Record<string, unknown> {
  const m = structuredClone(contrato) as Record<string, any>;
  mudar(m);
  return m;
}

function erros(m: unknown): string[] {
  return ManifestoValidator.validar(m).erros;
}

describe('Manifesto v2: descrição, papel_dda e parametros_ajustaveis', () => {
  it('o manifesto do contrato (Toque no Alvo) é válido', () => {
    expect(erros(contrato)).toEqual([]);
  });

  it('os campos v2 são opcionais', () => {
    const m = manifestoCom(m => {
      delete m.descricao;
      delete m.parametros_ajustaveis;
      for (const metrica of m.metricas_suportadas) {
        delete metrica.papel_dda;
        delete metrica.descricao;
      }
    });
    expect(erros(m)).toEqual([]);
  });

  describe('papel_dda', () => {
    it('recusa papel desconhecido', () => {
      const m = manifestoCom(m => { m.metricas_suportadas[0].papel_dda = 'velocidade'; });
      expect(erros(m).join()).toContain("'papel_dda' inválido");
    });

    it('desempenho exige categórica com valor_alvo', () => {
      const m = manifestoCom(m => {
        m.metricas_suportadas[0].papel_dda = 'desempenho';
        m.metricas_suportadas[1].papel_dda = 'tempo_reacao';
      });
      const texto = erros(m).join();
      expect(texto).toContain("papel 'desempenho' exige métrica categórica");
      expect(texto).toContain("papel 'tempo_reacao' exige métrica numérica");
    });

    it('cada papel aparece uma vez só', () => {
      const m = manifestoCom(m => { m.metricas_suportadas[2].papel_dda = 'ociosidade'; });
      expect(erros(m).join()).toContain("o papel 'ociosidade' já foi usado");
    });
  });

  describe('parametros_ajustaveis', () => {
    it('recusa limites invertidos, passo maior que a faixa e padrão fora', () => {
      const m = manifestoCom(m => {
        m.parametros_ajustaveis[0].min = 5;
        m.parametros_ajustaveis[1].passo_maximo = 3;
        m.parametros_ajustaveis[2].padrao = 9;
      });
      const texto = erros(m).join();
      expect(texto).toContain("'intervalo_spawn_s': 'min' e 'max' são obrigatórios");
      expect(texto).toContain("'tamanho_alvo': 'passo_maximo'");
      expect(texto).toContain("'max_alvos_simultaneos': 'padrao' deve estar entre");
    });

    it('inteiro não aceita valores quebrados', () => {
      const m = manifestoCom(m => { m.parametros_ajustaveis[2].passo_maximo = 0.5; });
      expect(erros(m).join()).toContain("Parâmetro inteiro 'max_alvos_simultaneos'");
    });

    it('booleano não aceita limites', () => {
      const m = manifestoCom(m => { m.parametros_ajustaveis[3].min = 0; });
      expect(erros(m).join()).toContain("Parâmetro booleano 'som_ativo': não aceita");
    });

    it('gatilho do parâmetro precisa estar em gatilhos_suportados', () => {
      const m = manifestoCom(m => { m.gatilhos_suportados = ['luz_piscante']; });
      expect(erros(m).join()).toContain("'som_ativo': 'gatilhos' deve conter só códigos");
    });

    it('recusa id repetido, sem descrição ou sem aumentar_dificulta', () => {
      const m = manifestoCom(m => {
        m.parametros_ajustaveis[1].id = 'intervalo_spawn_s';
        delete m.parametros_ajustaveis[2].descricao;
        delete m.parametros_ajustaveis[3].aumentar_dificulta;
      });
      const texto = erros(m).join();
      expect(texto).toContain("'intervalo_spawn_s': 'id' repetido");
      expect(texto).toContain("'max_alvos_simultaneos': 'descricao' é obrigatória");
      expect(texto).toContain("'som_ativo': 'aumentar_dificulta' é obrigatório");
    });

    it('recusa tipo desconhecido e lista que não é array', () => {
      expect(erros(manifestoCom(m => { m.parametros_ajustaveis[0].tipo = 'texto'; })).join()).toContain("'tipo' deve ser");
      expect(erros(manifestoCom(m => { m.parametros_ajustaveis = {}; })).join()).toContain("deve ser um array");
    });
  });
});

describe('Manifesto v2: cópias do Toque no Alvo iguais ao contrato', () => {
  const semNotas = Object.fromEntries(Object.entries(contrato).filter(([k]) => !k.startsWith('_')));
  const lerJson = (arquivo: string): unknown => {
    const sql = fs.readFileSync(path.resolve(process.cwd(), arquivo), 'utf-8');
    const ini = sql.indexOf('\'{\n', sql.indexOf('toque-alvo-01') - 200);
    return JSON.parse(sql.slice(ini + 1, sql.indexOf("}'::jsonb", ini) + 1));
  };

  it('seed SQL', () => {
    expect(lerJson('../Database/seeds/01_seed_jogos.sql')).toEqual(semNotas);
  });

  it('migration 033', () => {
    expect(lerJson('../Database/migrations/033_manifesto_v2_toque_alvo.sql')).toEqual(semNotas);
  });
});
