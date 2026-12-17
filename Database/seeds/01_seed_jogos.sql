-- ==============================================================================
-- PROJETO InTEA: SEED DE JOGOS TERAPÊUTICOS (CARD 2.4 - SPRINT 7)
-- Popula os 3 jogos de demonstração clínica de forma idempotente com UUIDs fixos
-- ==============================================================================

-- Jogo 1: Aventura das Cores
INSERT INTO public.jogo (id, nome, descricao, versao, status_jogo, manifesto_json)
VALUES (
    '11111111-1111-4111-8111-111111111111',
    'Aventura das Cores',
    'Estimula atenção compartilhada e reconhecimento facial através de interação cromática e emparelhamento de cores.',
    '1.2.0',
    'em_breve',
    '{
        "id_jogo": "aventura-das-cores",
        "nome": "Aventura das Cores",
        "versao": "1.2.0",
        "objetivo_clinico": "foco_atencional",
        "objetivos_clinicos": ["foco_atencional"],
        "gatilhos_suportados": [],
        "metricas_suportadas": [
            {
                "id_metrica": "tempo_resposta",
                "tipo_metrica": "numerica",
                "unidade": "segundos", "agregacao": "media"
            },
            {
                "id_metrica": "nivel_frustracao",
                "tipo_metrica": "categorica",
                "valores": ["baixo", "medio", "alto"], "agregacao": "contagem_por_valor"
            }
        ]
    }'::jsonb
)
ON CONFLICT (id) DO UPDATE 
SET 
    nome = EXCLUDED.nome,
    descricao = EXCLUDED.descricao,
    versao = EXCLUDED.versao,
    status_jogo = EXCLUDED.status_jogo,
    manifesto_json = EXCLUDED.manifesto_json,
    updated_at = TIMEZONE('utc', NOW());

-- Jogo 2: Formas Calmas
INSERT INTO public.jogo (id, nome, descricao, versao, status_jogo, manifesto_json)
VALUES (
    '22222222-2222-4222-8222-222222222222',
    'Formas Calmas',
    'Foco em pareamento visual e regulação sensorial em ambiente desacelerado.',
    '2.0.0',
    'em_breve',
    '{
        "id_jogo": "formas-calmas",
        "nome": "Formas Calmas",
        "versao": "2.0.0",
        "objetivo_clinico": "regulacao_emocional",
        "objetivos_clinicos": ["regulacao_emocional"],
        "gatilhos_suportados": [],
        "metricas_suportadas": [
            {
                "id_metrica": "tempo_fixacao",
                "tipo_metrica": "numerica",
                "unidade": "segundos", "agregacao": "media"
            },
            {
                "id_metrica": "estabilidade_toque",
                "tipo_metrica": "categorica",
                "valores": ["estavel", "instavel"], "agregacao": "contagem_por_valor"
            }
        ]
    }'::jsonb
)
ON CONFLICT (id) DO UPDATE 
SET 
    nome = EXCLUDED.nome,
    descricao = EXCLUDED.descricao,
    versao = EXCLUDED.versao,
    status_jogo = EXCLUDED.status_jogo,
    manifesto_json = EXCLUDED.manifesto_json,
    updated_at = TIMEZONE('utc', NOW());

-- Jogo 3: Som dos Animais
INSERT INTO public.jogo (id, nome, descricao, versao, status_jogo, manifesto_json)
VALUES (
    '33333333-3333-4333-8333-333333333333',
    'Som dos Animais',
    'Associação auditivo-visual para desenvolvimento de linguagem e reconhecimento sonoro.',
    '1.0.0',
    'em_breve',
    '{
        "id_jogo": "som-dos-animais",
        "nome": "Som dos Animais",
        "versao": "1.0.0",
        "objetivo_clinico": "desenvolvimento_linguagem",
        "objetivos_clinicos": ["desenvolvimento_linguagem"],
        "gatilhos_suportados": [],
        "metricas_suportadas": [
            {
                "id_metrica": "precisao_auditiva",
                "tipo_metrica": "numerica",
                "unidade": "percentual", "agregacao": "media"
            },
            {
                "id_metrica": "tolerancia_sonora",
                "tipo_metrica": "categorica",
                "valores": ["baixa", "moderada", "boa"], "agregacao": "contagem_por_valor"
            }
        ]
    }'::jsonb
)
ON CONFLICT (id) DO UPDATE 
SET 
    nome = EXCLUDED.nome,
    descricao = EXCLUDED.descricao,
    versao = EXCLUDED.versao,
    status_jogo = EXCLUDED.status_jogo,
    manifesto_json = EXCLUDED.manifesto_json,
    updated_at = TIMEZONE('utc', NOW());

-- Jogo 4: Visita ao Dentista (Atividades de Vida Diária - AVD / Simulação de Rotina)
INSERT INTO public.jogo (id, nome, descricao, versao, status_jogo, manifesto_json)
VALUES (
    '44444444-4444-4444-8444-444444444444',
    'Visita ao Dentista',
    'Simulação de rotina prática para dessensibilização sensorial odontológica, estimulando previsibilidade e autorregulação em consultas reais.',
    '1.0.0',
    'em_breve',
    '{
        "id_jogo": "visita-ao-dentista",
        "nome": "Visita ao Dentista",
        "versao": "1.0.0",
        "objetivo_clinico": "simulacao_rotina",
        "objetivos_clinicos": ["simulacao_rotina"],
        "gatilhos_suportados": [],
        "foco_pedagogico": "atividades_vida_diaria",
        "cooperativo": true,
        "adaptativo": true,
        "mecanicas": ["dessensibilizacao_sistematica", "estimulo_positivo", "adaptativo"],
        "metricas_suportadas": [
            {
                "id_metrica": "tempo_tolerancia",
                "tipo_metrica": "numerica",
                "unidade": "segundos", "agregacao": "media"
            },
            {
                "id_metrica": "nivel_ansiedade",
                "tipo_metrica": "categorica",
                "valores": ["baixo", "moderado", "alto"], "agregacao": "contagem_por_valor"
            },
            {
                "id_metrica": "conclusao_etapas",
                "tipo_metrica": "numerica",
                "unidade": "etapas", "agregacao": "ultimo"
            }
        ]
    }'::jsonb
)
ON CONFLICT (id) DO UPDATE 
SET 
    nome = EXCLUDED.nome,
    descricao = EXCLUDED.descricao,
    versao = EXCLUDED.versao,
    status_jogo = EXCLUDED.status_jogo,
    manifesto_json = EXCLUDED.manifesto_json,
    updated_at = TIMEZONE('utc', NOW());

-- Jogo 5: Ida ao Supermercado / Atacadão (Atividades de Vida Diária - AVD / Simulação de Rotina)
INSERT INTO public.jogo (id, nome, descricao, versao, status_jogo, manifesto_json)
VALUES (
    '55555555-5555-4555-8555-555555555555',
    'Ida ao Supermercado / Atacadão',
    'Treino prático de compras e interação em ambientes de grande porte, promovendo autonomia, planejamento de lista e tolerância a estímulos cotidianos.',
    '1.0.0',
    'em_breve',
    '{
        "id_jogo": "ida-ao-supermercado",
        "nome": "Ida ao Supermercado / Atacadão",
        "versao": "1.0.0",
        "objetivo_clinico": "simulacao_rotina",
        "objetivos_clinicos": ["simulacao_rotina"],
        "gatilhos_suportados": [],
        "foco_pedagogico": "atividades_vida_diaria",
        "cooperativo": true,
        "adaptativo": true,
        "mecanicas": ["planejamento_executivo", "estimulo_positivo", "adaptativo"],
        "metricas_suportadas": [
            {
                "id_metrica": "itens_coletados",
                "tipo_metrica": "numerica",
                "unidade": "itens", "agregacao": "ultimo"
            },
            {
                "id_metrica": "tolerancia_estimulos",
                "tipo_metrica": "categorica",
                "valores": ["baixa", "moderada", "alta"], "agregacao": "contagem_por_valor"
            },
            {
                "id_metrica": "tempo_fila_espera",
                "tipo_metrica": "numerica",
                "unidade": "segundos", "agregacao": "media"
            }
        ]
    }'::jsonb
),
-- Jogo 6: Toque no Alvo (prova de conceito do TCC; mesmo manifesto do ScriptJogoTeste-InTEA e do jogo Unity)
(
    '66666666-6666-4666-8666-666666666666',
    'Toque no Alvo',
    'Alvos aparecem na tela e o paciente toca neles. Mede tempo de resposta, acertos e ociosidade para o ajuste dinâmico de dificuldade.',
    '0.1.0',
    'ativo',
    '{
        "id_jogo": "toque-alvo-01",
        "nome": "Toque no Alvo",
        "versao": "0.1.0",
        "descricao": "Alvos aparecem na tela e o paciente toca neles. Cada toque gera acerto ou erro e o tempo de resposta; o jogo também mede toques fora do alvo e tempo sem tocar a tela.",
        "objetivo_clinico": "foco_atencional",
        "objetivos_clinicos": ["foco_atencional", "coordenacao_motora"],
        "gatilhos_suportados": ["som_alto", "luz_piscante"],
        "metricas_suportadas": [
            {"id_metrica": "tempo_resposta", "tipo_metrica": "numerica", "unidade": "segundos", "agregacao": "media", "descricao": "Tempo entre o alvo aparecer e o paciente tocar nele.", "papel_dda": "tempo_reacao", "grafico_sessao": {"tipo": "linha"}},
            {"id_metrica": "acerto", "tipo_metrica": "categorica", "valores": ["sim", "nao"], "agregacao": "contagem_por_valor", "valor_alvo": "sim", "descricao": "Se o toque acertou o alvo antes de ele sumir.", "papel_dda": "desempenho", "grafico_sessao": {"tipo": "barras", "janela_segundos": 60}},
            {"id_metrica": "toques_fora_alvo", "tipo_metrica": "numerica", "unidade": "contagem_por_janela", "agregacao": "soma", "descricao": "Toques na tela que não caíram em nenhum alvo.", "papel_dda": "erro_execucao", "grafico_sessao": {"tipo": "barras", "janela_segundos": 60}},
            {"id_metrica": "tempo_ocioso", "tipo_metrica": "numerica", "unidade": "segundos", "agregacao": "soma", "descricao": "Tempo seguido sem nenhum toque na tela.", "papel_dda": "ociosidade", "grafico_sessao": {"tipo": "barras", "janela_segundos": 60}}
        ],
        "parametros_ajustaveis": [
            {"id": "intervalo_spawn_s", "descricao": "Tempo entre o surgimento de um alvo e o próximo.", "tipo": "numero", "unidade": "segundos", "min": 0.8, "max": 4.0, "passo_maximo": 0.5, "padrao": 2.0, "aumentar_dificulta": false, "gatilhos": ["luz_piscante"]},
            {"id": "tamanho_alvo", "descricao": "Escala do alvo na tela (1.0 é o tamanho normal).", "tipo": "numero", "unidade": "escala", "min": 0.6, "max": 1.6, "passo_maximo": 0.2, "padrao": 1.0, "aumentar_dificulta": false, "gatilhos": ["luz_piscante"]},
            {"id": "max_alvos_simultaneos", "descricao": "Quantos alvos podem estar na tela ao mesmo tempo.", "tipo": "inteiro", "unidade": "alvos", "min": 1, "max": 4, "passo_maximo": 1, "padrao": 2, "aumentar_dificulta": true, "gatilhos": ["luz_piscante"]},
            {"id": "som_ativo", "descricao": "Efeitos sonoros de acerto e erro.", "tipo": "booleano", "padrao": true, "aumentar_dificulta": true, "gatilhos": ["som_alto"]}
        ]
    }'::jsonb
)
ON CONFLICT (id) DO UPDATE
SET 
    nome = EXCLUDED.nome,
    descricao = EXCLUDED.descricao,
    versao = EXCLUDED.versao,
    status_jogo = EXCLUDED.status_jogo,
    manifesto_json = EXCLUDED.manifesto_json,
    updated_at = TIMEZONE('utc', NOW());

