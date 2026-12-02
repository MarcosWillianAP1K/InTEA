-- ==============================================================================
-- InTEA: Migration 032 - Notificações do terapeuta
-- ==============================================================================
-- Uma linha por aviso entregue a um terapeuta (sessão, relatório, perfil, alertas
-- do jogo/agente). Não é prontuário: pode ser limpa no futuro sem afetar o histórico
-- clínico. Escrita e leitura passam pelo backend (service role).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.notificacao (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    terapeuta_id UUID NOT NULL REFERENCES public.terapeuta(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL,
    titulo TEXT NOT NULL,
    mensagem TEXT NOT NULL,
    sessao_id UUID REFERENCES public.sessao(id) ON DELETE SET NULL,
    paciente_id UUID REFERENCES public.paciente(id) ON DELETE SET NULL,
    lida BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT TIMEZONE('utc', NOW())
);

CREATE INDEX IF NOT EXISTS idx_notificacao_terapeuta_recentes
    ON public.notificacao (terapeuta_id, created_at DESC);

ALTER TABLE public.notificacao ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notificacao_select_proprio" ON public.notificacao;
CREATE POLICY "notificacao_select_proprio" ON public.notificacao
    FOR SELECT TO authenticated
    USING (terapeuta_id = auth.uid());
