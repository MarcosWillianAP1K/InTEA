-- ==============================================================================
-- InTEA: Migration 030 - CPF com tamanho para o valor cifrado
-- ==============================================================================
-- O CPF de paciente e de responsável é gravado cifrado (AES-256-GCM, ~80-120
-- caracteres). A migration 014 ampliou só responsavel.cpf; paciente.cpf nasceu
-- VARCHAR(14) na 001 e nenhuma migration o ampliou, enquanto o database.sql já
-- declarava 255. Esta migration deixa as duas colunas em VARCHAR(255) quando
-- ainda estiverem menores, então pode rodar mais de uma vez.
-- ==============================================================================

DO $$
DECLARE
    tabela TEXT;
BEGIN
    FOREACH tabela IN ARRAY ARRAY['paciente', 'responsavel'] LOOP
        IF EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = tabela
              AND column_name = 'cpf'
              AND character_maximum_length < 255
        ) THEN
            EXECUTE format('ALTER TABLE public.%I ALTER COLUMN cpf TYPE VARCHAR(255)', tabela);
        END IF;
    END LOOP;
END $$;

-- Conferência: as duas linhas devem mostrar 255
SELECT table_name, character_maximum_length
FROM information_schema.columns
WHERE table_schema = 'public' AND column_name = 'cpf' AND table_name IN ('paciente', 'responsavel');
