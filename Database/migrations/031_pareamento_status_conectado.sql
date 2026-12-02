-- ==============================================================================
-- InTEA: Migration 031 - Pareamento deixa a sessão em 'conectado'
-- ==============================================================================
-- Antes, parear_sessao_dispositivo() levava a sessão direto para 'em_andamento'
-- e o jogo começava a partida no mesmo instante. Agora o pareamento só conecta
-- o aparelho; a partida começa quando o terapeuta clica em "Iniciar" no painel
-- (PATCH /api/sessao/:id/status com 'em_andamento').
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.parear_sessao_dispositivo(
    p_sessao_id UUID,
    p_token_hash TEXT,
    p_dispositivo_info JSONB
)
RETURNS SETOF public.sessao
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_sessao public.sessao;
BEGIN
    UPDATE public.sessao
       SET status_sessao = 'conectado',
           dispositivo_info = COALESCE(p_dispositivo_info, '{}'::jsonb)
     WHERE id = p_sessao_id
       AND status_sessao = 'aguardando_pareamento'
    RETURNING * INTO v_sessao;

    IF NOT FOUND THEN
        RETURN;
    END IF;

    INSERT INTO public.sessao_credencial_dispositivo (sessao_id, token_hash)
    VALUES (p_sessao_id, p_token_hash);

    RETURN NEXT v_sessao;
END;
$$;
