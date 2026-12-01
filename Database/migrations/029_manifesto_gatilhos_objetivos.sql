-- ==============================================================================
-- InTEA: Migration 029 - Gatilhos e objetivos declarados pelo jogo no manifesto
-- ==============================================================================
-- manifesto_json ganha:
--   "objetivos_clinicos":  códigos de objetivo que o jogo atende (o terapeuta escolhe entre eles);
--   "gatilhos_suportados": códigos de gatilho sensorial que o jogo sabe suprimir.
-- O ManifestoValidator exige os dois no cadastro; esta migration preenche os jogos já gravados.
--
-- Regras:
--   * objetivos_clinicos = [objetivo_clinico] (o principal que o jogo já declarava);
--   * gatilhos_suportados = [] (nenhum jogo declarava; o terapeuta só verá os do jogo);
--   * Toque no Alvo (id_jogo 'toque-alvo-01'): objetivos foco_atencional e coordenacao_motora,
--     gatilhos som_alto e luz_piscante;
--   * só o Toque no Alvo fica 'ativo'; os jogos ainda não implementados vão para 'em_breve'.
-- Itens que já têm os campos não são sobrescritos, então a migration pode rodar mais de uma vez.
-- ==============================================================================

UPDATE public.jogo
SET manifesto_json = manifesto_json
        || jsonb_build_object(
            'objetivos_clinicos',
            CASE
                WHEN manifesto_json->>'id_jogo' = 'toque-alvo-01'
                    THEN '["foco_atencional", "coordenacao_motora"]'::jsonb
                WHEN COALESCE(manifesto_json->>'objetivo_clinico', '') <> ''
                    THEN jsonb_build_array(manifesto_json->>'objetivo_clinico')
                ELSE '["foco_atencional"]'::jsonb
            END
        ),
    updated_at = TIMEZONE('utc', NOW())
WHERE NOT (manifesto_json ? 'objetivos_clinicos');

UPDATE public.jogo
SET manifesto_json = manifesto_json
        || jsonb_build_object(
            'gatilhos_suportados',
            CASE
                WHEN manifesto_json->>'id_jogo' = 'toque-alvo-01'
                    THEN '["som_alto", "luz_piscante"]'::jsonb
                ELSE '[]'::jsonb
            END
        ),
    updated_at = TIMEZONE('utc', NOW())
WHERE NOT (manifesto_json ? 'gatilhos_suportados');

UPDATE public.jogo
SET status_jogo = 'em_breve',
    updated_at = TIMEZONE('utc', NOW())
WHERE COALESCE(manifesto_json->>'id_jogo', '') <> 'toque-alvo-01'
  AND status_jogo = 'ativo';
