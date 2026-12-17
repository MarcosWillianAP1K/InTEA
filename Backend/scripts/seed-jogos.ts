/**
 * CARD 2.4 — BD: Seed com 3 Jogos de Exemplo
 *
 * Script idempotente: verifica se cada jogo já existe antes de inserir,
 * evitando duplicatas mesmo que seja executado múltiplas vezes.
 *
 * Execução:
 *   npx tsx scripts/seed-jogos.ts
 */

import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL || '';
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '';

if (!supabaseUrl || supabaseUrl.includes('placeholder') || supabaseUrl.includes('your-project')) {
  console.error('[Seed] SUPABASE_URL não configurada no .env. Configure antes de rodar o seed.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

const JOGOS_SEED = [
  {
    nome: 'Aventura das Cores',
    descricao: 'Estimula atenção compartilhada e reconhecimento facial através de interação cromática e emparelhamento de cores.',
    versao: '1.2.0',
    status_jogo: 'em_breve',
    manifesto_json: {
      id_jogo: 'aventura-das-cores',
      nome: 'Aventura das Cores',
      versao: '1.2.0',
      objetivo_clinico: 'foco_atencional',
      objetivos_clinicos: ['foco_atencional'],
      gatilhos_suportados: [],
      metricas_suportadas: [
        { id_metrica: 'tempo_resposta', tipo_metrica: 'numerica', unidade: 'segundos', agregacao: 'media' },
        { id_metrica: 'nivel_frustracao', tipo_metrica: 'categorica', valores: ['baixo', 'medio', 'alto'], agregacao: 'contagem_por_valor' }
      ]
    }
  },
  {
    nome: 'Formas Calmas',
    descricao: 'Foco em pareamento visual e regulação sensorial em ambiente desacelerado.',
    versao: '2.0.0',
    status_jogo: 'em_breve',
    manifesto_json: {
      id_jogo: 'formas-calmas',
      nome: 'Formas Calmas',
      versao: '2.0.0',
      objetivo_clinico: 'regulacao_emocional',
      objetivos_clinicos: ['regulacao_emocional'],
      gatilhos_suportados: [],
      metricas_suportadas: [
        { id_metrica: 'tempo_fixacao', tipo_metrica: 'numerica', unidade: 'segundos', agregacao: 'media' },
        { id_metrica: 'estabilidade_toque', tipo_metrica: 'categorica', valores: ['estavel', 'instavel'], agregacao: 'contagem_por_valor' }
      ]
    }
  },
  {
    nome: 'Som dos Animais',
    descricao: 'Associação auditivo-visual para desenvolvimento de linguagem e reconhecimento sonoro.',
    versao: '1.0.0',
    status_jogo: 'em_breve',
    manifesto_json: {
      id_jogo: 'som-dos-animais',
      nome: 'Som dos Animais',
      versao: '1.0.0',
      objetivo_clinico: 'desenvolvimento_linguagem',
      objetivos_clinicos: ['desenvolvimento_linguagem'],
      gatilhos_suportados: [],
      metricas_suportadas: [
        { id_metrica: 'precisao_auditiva', tipo_metrica: 'numerica', unidade: 'percentual', agregacao: 'media' },
        { id_metrica: 'tolerancia_sonora', tipo_metrica: 'categorica', valores: ['baixa', 'moderada', 'boa'], agregacao: 'contagem_por_valor' }
      ]
    }
  },
  {
    nome: 'Visita ao Dentista',
    descricao: 'Simulação de rotina prática para dessensibilização sensorial odontológica, estimulando previsibilidade e autorregulação em consultas reais.',
    versao: '1.0.0',
    status_jogo: 'em_breve',
    manifesto_json: {
      id_jogo: 'visita-ao-dentista',
      nome: 'Visita ao Dentista',
      versao: '1.0.0',
      objetivo_clinico: 'simulacao_rotina',
      objetivos_clinicos: ['simulacao_rotina'],
      gatilhos_suportados: [],
      foco_pedagogico: 'atividades_vida_diaria',
      cooperativo: true,
      adaptativo: true,
      mecanicas: ['dessensibilizacao_sistematica', 'estimulo_positivo', 'adaptativo'],
      metricas_suportadas: [
        { id_metrica: 'tempo_tolerancia', tipo_metrica: 'numerica', unidade: 'segundos', agregacao: 'media' },
        { id_metrica: 'nivel_ansiedade', tipo_metrica: 'categorica', valores: ['baixo', 'moderado', 'alto'], agregacao: 'contagem_por_valor' },
        { id_metrica: 'conclusao_etapas', tipo_metrica: 'numerica', unidade: 'etapas', agregacao: 'ultimo' }
      ]
    }
  },
  {
    nome: 'Ida ao Supermercado / Atacadão',
    descricao: 'Treino prático de compras e interação em ambientes de grande porte, promovendo autonomia, planejamento de lista e tolerância a estímulos cotidianos.',
    versao: '1.0.0',
    status_jogo: 'em_breve',
    manifesto_json: {
      id_jogo: 'ida-ao-supermercado',
      nome: 'Ida ao Supermercado / Atacadão',
      versao: '1.0.0',
      objetivo_clinico: 'simulacao_rotina',
      objetivos_clinicos: ['simulacao_rotina'],
      gatilhos_suportados: [],
      foco_pedagogico: 'atividades_vida_diaria',
      cooperativo: true,
      adaptativo: true,
      mecanicas: ['planejamento_executivo', 'estimulo_positivo', 'adaptativo'],
      metricas_suportadas: [
        { id_metrica: 'itens_coletados', tipo_metrica: 'numerica', unidade: 'itens', agregacao: 'ultimo' },
        { id_metrica: 'tolerancia_estimulos', tipo_metrica: 'categorica', valores: ['baixa', 'moderada', 'alta'], agregacao: 'contagem_por_valor' },
        { id_metrica: 'tempo_fila_espera', tipo_metrica: 'numerica', unidade: 'segundos', agregacao: 'media' }
      ]
    }
  },
  {
    nome: 'Toque no Alvo',
    descricao: 'Alvos aparecem na tela e o paciente toca neles. Mede tempo de resposta, acertos e ociosidade para o ajuste dinâmico de dificuldade.',
    versao: '0.1.0',
    manifesto_json: {
      id_jogo: 'toque-alvo-01',
      nome: 'Toque no Alvo',
      versao: '0.1.0',
      descricao: 'Alvos aparecem na tela e o paciente toca neles. Cada toque gera acerto ou erro e o tempo de resposta; o jogo também mede toques fora do alvo e tempo sem tocar a tela.',
      objetivo_clinico: 'foco_atencional',
      objetivos_clinicos: ['foco_atencional', 'coordenacao_motora'],
      gatilhos_suportados: ['som_alto', 'luz_piscante'],
      metricas_suportadas: [
        { id_metrica: 'tempo_resposta', tipo_metrica: 'numerica', unidade: 'segundos', agregacao: 'media', descricao: 'Tempo entre o alvo aparecer e o paciente tocar nele.', papel_dda: 'tempo_reacao', grafico_sessao: { tipo: 'linha' } },
        { id_metrica: 'acerto', tipo_metrica: 'categorica', valores: ['sim', 'nao'], agregacao: 'contagem_por_valor', valor_alvo: 'sim', descricao: 'Se o toque acertou o alvo antes de ele sumir.', papel_dda: 'desempenho', grafico_sessao: { tipo: 'barras', janela_segundos: 60 } },
        { id_metrica: 'toques_fora_alvo', tipo_metrica: 'numerica', unidade: 'contagem_por_janela', agregacao: 'soma', descricao: 'Toques na tela que não caíram em nenhum alvo.', papel_dda: 'erro_execucao', grafico_sessao: { tipo: 'barras', janela_segundos: 60 } },
        { id_metrica: 'tempo_ocioso', tipo_metrica: 'numerica', unidade: 'segundos', agregacao: 'soma', descricao: 'Tempo seguido sem nenhum toque na tela.', papel_dda: 'ociosidade', grafico_sessao: { tipo: 'barras', janela_segundos: 60 } }
      ],
      parametros_ajustaveis: [
        { id: 'intervalo_spawn_s', descricao: 'Tempo entre o surgimento de um alvo e o próximo.', tipo: 'numero', unidade: 'segundos', min: 0.8, max: 4.0, passo_maximo: 0.5, padrao: 2.0, aumentar_dificulta: false, gatilhos: ['luz_piscante'] },
        { id: 'tamanho_alvo', descricao: 'Escala do alvo na tela (1.0 é o tamanho normal).', tipo: 'numero', unidade: 'escala', min: 0.6, max: 1.6, passo_maximo: 0.2, padrao: 1.0, aumentar_dificulta: false, gatilhos: ['luz_piscante'] },
        { id: 'max_alvos_simultaneos', descricao: 'Quantos alvos podem estar na tela ao mesmo tempo.', tipo: 'inteiro', unidade: 'alvos', min: 1, max: 4, passo_maximo: 1, padrao: 2, aumentar_dificulta: true, gatilhos: ['luz_piscante'] },
        { id: 'som_ativo', descricao: 'Efeitos sonoros de acerto e erro.', tipo: 'booleano', padrao: true, aumentar_dificulta: true, gatilhos: ['som_alto'] }
      ]
    }
  }
];

/**
 * Executes idempotent seeding of sample therapeutic games into the database.
 * Checks existing entries before insertion to prevent duplication.
 *
 * @returns Resolves when database seeding completes.
 * @throws {Error} If database interaction or network connection fails unexpectedly.
 */
async function runSeed() {
  console.log('[Seed] Iniciando seed dos jogos terapêuticos...\n');
  let inseridos = 0;
  let ignorados = 0;

  for (const jogo of JOGOS_SEED) {
    // Verifica se o jogo já existe (idempotência)
    const { data: existente } = await supabase
      .from('jogo')
      .select('id, nome')
      .eq('nome', jogo.nome)
      .maybeSingle();

    if (existente) {
      console.log(`[Seed] Jogo "${jogo.nome}" já existe (id: ${existente.id}). Ignorado.`);
      ignorados++;
      continue;
    }

    const { data, error } = await supabase
      .from('jogo')
      .insert(jogo)
      .select('id, nome, versao')
      .single();

    if (error) {
      console.error(`[Seed] Erro ao inserir "${jogo.nome}":`, error.message);
    } else {
      console.log(`[Seed] Jogo "${data.nome}" inserido com sucesso (id: ${data.id}, v${data.versao}).`);
      inseridos++;
    }
  }

  console.log(`\n[Seed] Concluído: ${inseridos} inserido(s), ${ignorados} ignorado(s) (já existente).`);
}

runSeed().catch(err => {
  console.error('[Seed] Falha inesperada no seed:', err);
  process.exit(1);
});
