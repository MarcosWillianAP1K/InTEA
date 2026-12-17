-- ==============================================================================
-- InTEA: Migration 033 - Manifesto v2 do Toque no Alvo
-- ==============================================================================
-- O manifesto ganha campos opcionais para o ajuste dinâmico de dificuldade (DDA)
-- deixar de depender do jogo: "descricao", "metricas_suportadas[].descricao",
-- "metricas_suportadas[].papel_dda" e "parametros_ajustaveis"
-- (contrato em docs/ModelosDeContratos/manifestoGame.json).
-- Só o Toque no Alvo é atualizado; os jogos 'em_breve' seguem sem DDA.
-- Só troca o manifesto se ele ainda não tiver parametros_ajustaveis, então pode rodar mais de uma vez.
-- ==============================================================================

UPDATE public.jogo
SET manifesto_json = '{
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
}'::jsonb,
    updated_at = TIMEZONE('utc', NOW())
WHERE manifesto_json->>'id_jogo' = 'toque-alvo-01'
  AND NOT (manifesto_json ? 'parametros_ajustaveis');
