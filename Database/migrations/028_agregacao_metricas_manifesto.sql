-- ==============================================================================
-- InTEA: Migration 028 - Agregação declarada por métrica no manifesto do jogo
-- ==============================================================================
-- Cada item de manifesto_json->'metricas_suportadas' passa a ter "agregacao"
-- (media | soma | ultimo | contagem_por_valor) e, opcionalmente, "valor_alvo".
-- O ManifestoValidator exige o campo; esta migration preenche os jogos já gravados.
--
-- Regra: métricas conhecidas do catálogo recebem a agregação clínica correta;
-- as demais ficam com a regra que o backend aplicava até aqui
-- (numérica = media, categórica = contagem_por_valor). Itens que já têm
-- "agregacao" não são alterados, então a migration pode rodar mais de uma vez.
-- ==============================================================================

UPDATE public.jogo AS j
SET manifesto_json = jsonb_set(
        j.manifesto_json,
        '{metricas_suportadas}',
        (
            SELECT COALESCE(jsonb_agg(
                CASE
                    WHEN m.item ? 'agregacao' THEN m.item
                    ELSE m.item
                        || jsonb_build_object(
                            'agregacao',
                            CASE
                                WHEN m.item->>'id_metrica' IN ('toques_fora_alvo', 'tempo_ocioso') THEN 'soma'
                                WHEN m.item->>'id_metrica' IN ('itens_coletados', 'conclusao_etapas') THEN 'ultimo'
                                WHEN m.item->>'tipo_metrica' = 'categorica' THEN 'contagem_por_valor'
                                ELSE 'media'
                            END
                        )
                        || CASE
                            WHEN m.item->>'id_metrica' = 'acerto'
                                 AND (m.item->'valores') ? 'sim'
                                THEN jsonb_build_object('valor_alvo', 'sim')
                            ELSE '{}'::jsonb
                        END
                END
                ORDER BY m.ordem
            ), '[]'::jsonb)
            FROM jsonb_array_elements(j.manifesto_json->'metricas_suportadas') WITH ORDINALITY AS m(item, ordem)
        ),
        false
    ),
    updated_at = TIMEZONE('utc', NOW())
WHERE jsonb_typeof(j.manifesto_json->'metricas_suportadas') = 'array'
  AND EXISTS (
      SELECT 1
      FROM jsonb_array_elements(j.manifesto_json->'metricas_suportadas') AS x(item)
      WHERE NOT (x.item ? 'agregacao')
  );
