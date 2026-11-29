-- ==============================================================================
-- InTEA: Migration 026 - Hardening de RLS e Segurança Pós-Auditoria (017–025)
-- ==============================================================================
-- Escopo:
-- 1. Impedir auto-vínculo arbitrário em public.terapeuta_paciente para pacientes
--    que já possuem equipe vinculada (exigir vínculo prévio ou SuperAdmin).
-- 2. Fixar search_path e restringir EXECUTE de refresh_vw_resumo_longitudinal_paciente
--    exclusivamente ao papel service_role.
-- 3. Restringir UPDATE em public.sessao ao condutor (terapeuta_id = auth.uid())
--    ou SuperAdmin, mantendo leitura compartilhada pela equipe (RN04).
-- 4. Ler clinica_id de raw_app_meta_data em public.handle_new_user() evitando
--    spoofing de clínica no signup público.
-- 5. Restringir DELETE de objetos no bucket 'laudos' ao SuperAdmin ou ao autor
--    de laudo clínico do paciente correspondente.
-- ==============================================================================

-- 1. Prevenção de auto-vínculo indevido em pacientes com equipe existente
DROP POLICY IF EXISTS "terapeuta_paciente_insert_equipe_mesma_clinica" ON public.terapeuta_paciente;
CREATE POLICY "terapeuta_paciente_insert_equipe_mesma_clinica" ON public.terapeuta_paciente
    FOR INSERT TO authenticated
    WITH CHECK (
        public.rls_is_super_admin()
        OR (
            EXISTS (
                SELECT 1
                FROM public.paciente p
                JOIN public.terapeuta t_alvo ON t_alvo.id = terapeuta_paciente.terapeuta_id
                WHERE p.id = terapeuta_paciente.paciente_id
                  AND p.clinica_id = public.rls_clinica_usuario()
                  AND t_alvo.clinica_id = p.clinica_id
                  AND t_alvo.status_ativo = TRUE
            )
            AND (
                public.rls_tem_vinculo_paciente(terapeuta_paciente.paciente_id)
                OR (
                    terapeuta_paciente.terapeuta_id = auth.uid()
                    AND NOT EXISTS (
                        SELECT 1
                        FROM public.terapeuta_paciente tp0
                        WHERE tp0.paciente_id = terapeuta_paciente.paciente_id
                    )
                )
            )
        )
    );

-- 2. Restrição de refresh_vw_resumo_longitudinal_paciente a service_role com search_path fixo
CREATE OR REPLACE FUNCTION public.refresh_vw_resumo_longitudinal_paciente()
RETURNS VOID AS $$
BEGIN
    REFRESH MATERIALIZED VIEW CONCURRENTLY public.vw_resumo_longitudinal_paciente;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.refresh_vw_resumo_longitudinal_paciente() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_vw_resumo_longitudinal_paciente() TO service_role;

-- 3. Restrição de UPDATE em public.sessao ao condutor ou SuperAdmin
DROP POLICY IF EXISTS "sessao_update_equipe_ou_autor" ON public.sessao;
CREATE POLICY "sessao_update_equipe_ou_autor" ON public.sessao
    FOR UPDATE TO authenticated
    USING (public.rls_is_super_admin() OR terapeuta_id = auth.uid())
    WITH CHECK (public.rls_is_super_admin() OR terapeuta_id = auth.uid());

-- 4. Blindagem de clinica_id em handle_new_user() via raw_app_meta_data
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.terapeuta (
    id,
    nome,
    email,
    telefone,
    crefito,
    registro_profissional,
    tempo_experiencia_anos,
    especialidade,
    clinica_id,
    is_super_admin,
    status_ativo
  )
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'nome', 'Novo Terapeuta'),
    NEW.email,
    NEW.raw_user_meta_data->>'telefone',
    COALESCE(NEW.raw_user_meta_data->>'crefito', NEW.raw_user_meta_data->>'registro_profissional'),
    COALESCE(NEW.raw_user_meta_data->>'registro_profissional', NEW.raw_user_meta_data->>'crefito'),
    COALESCE((NEW.raw_user_meta_data->>'tempo_experiencia_anos')::INTEGER, 0),
    NEW.raw_user_meta_data->>'especialidade',
    NULLIF(NEW.raw_app_meta_data->>'clinica_id', '')::UUID,
    COALESCE((NEW.raw_app_meta_data->>'is_super_admin')::BOOLEAN, FALSE),
    TRUE
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 5. Restrição de DELETE no bucket privado 'laudos' ao autor do laudo ou SuperAdmin
DROP POLICY IF EXISTS "Exclusao de laudos no Storage" ON storage.objects;
CREATE POLICY "Exclusao de laudos no Storage" ON storage.objects
    FOR DELETE TO authenticated
    USING (
        bucket_id = 'laudos'
        AND (
            public.rls_is_super_admin()
            OR (
                (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                AND EXISTS (
                    SELECT 1
                    FROM public.laudo_clinico lc
                    WHERE lc.terapeuta_id = auth.uid()
                      AND lc.paciente_id = ((storage.foldername(name))[1])::uuid
                )
            )
        )
    );
