-- ==============================================================================
-- InTEA: Migration 027 - Protocolo do jogo (Fase 2)
-- ==============================================================================
-- Escopo:
-- 1. sessao_credencial_dispositivo: hash SHA-256 do device_token entregue no /parear.
--    Fica fora de public.sessao para não sair junto nos SELECT * que a API devolve.
-- 2. sessao.dda_travado: o terapeuta trava o ajuste automático de dificuldade.
-- 3. jogo.codigo: identificador do jogo, derivado de manifesto_json->>'id_jogo'.
-- 4. telemetria_evento.id_evento: chave de idempotência enviada pelo jogo.
-- 5. parear_sessao_dispositivo(): pareamento atômico e de uso único.
-- ==============================================================================

-- 1. Credencial do dispositivo pareado (só o backend lê: RLS ligada e sem policies)
CREATE TABLE IF NOT EXISTS public.sessao_credencial_dispositivo (
    sessao_id UUID PRIMARY KEY REFERENCES public.sessao(id) ON DELETE RESTRICT,
    token_hash CHAR(64) NOT NULL,
    criado_em TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL
);
ALTER TABLE public.sessao_credencial_dispositivo ENABLE ROW LEVEL SECURITY;

-- 2. Trava do DDA automático
ALTER TABLE public.sessao ADD COLUMN IF NOT EXISTS dda_travado BOOLEAN NOT NULL DEFAULT false;

-- 3. Código do jogo, sempre igual ao id_jogo do manifesto
ALTER TABLE public.jogo ADD COLUMN IF NOT EXISTS codigo VARCHAR(100)
    GENERATED ALWAYS AS (NULLIF(TRIM(manifesto_json->>'id_jogo'), '')) STORED;
CREATE UNIQUE INDEX IF NOT EXISTS uq_jogo_codigo ON public.jogo(codigo);

-- 4. Idempotência da telemetria (NULLs continuam permitidos para eventos antigos)
ALTER TABLE public.telemetria_evento ADD COLUMN IF NOT EXISTS id_evento VARCHAR(64);
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'uq_telemetria_sessao_id_evento'
    ) THEN
        ALTER TABLE public.telemetria_evento
            ADD CONSTRAINT uq_telemetria_sessao_id_evento UNIQUE (sessao_id, id_evento);
    END IF;
END $$;

-- 5. Pareamento: só passa se a sessão ainda aguarda pareamento (PIN de uso único)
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
       SET status_sessao = 'em_andamento',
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

REVOKE ALL ON FUNCTION public.parear_sessao_dispositivo(UUID, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.parear_sessao_dispositivo(UUID, TEXT, JSONB) TO service_role;
