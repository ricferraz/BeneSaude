-- ============================================================================
-- SCRIPT DE MENOR PRIVILÉGIO: ROLE SOMENTE LEITURA PARA O PORTAL DE PARCEIROS
-- ============================================================================
-- Este script cria/atualiza o usuário PostgreSQL "consulta_parceiro" com o
-- mínimo absoluto de permissões:
--   - ZERO acesso direto (SELECT/INSERT/UPDATE/DELETE) a qualquer tabela
--   - EXECUTE apenas nas 2 funções restritas:
--       1) public.autenticar_parceiro_portal(TEXT)
--       2) public.consultar_status_beneficiario(TEXT)
--   - SELECT apenas na view mínima de identidade visual:
--       3) public.portal_consulta_identidade
--
-- IMPORTANTE:
--   1. Substitua 'TROQUE_POR_UMA_SENHA_FORTE_AQUI' antes de executar.
--   2. Execute este script no SQL Editor do Supabase ou psql como postgres.
--   3. Configure a variável PARTNER_LOOKUP_DATABASE_URL no servidor com este usuário.
-- ============================================================================

BEGIN;

-- 1. Criar role de login restrita caso ainda não exista
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'consulta_parceiro') THEN
    CREATE ROLE consulta_parceiro
      LOGIN
      PASSWORD 'TROQUE_POR_UMA_SENHA_FORTE_AQUI'
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOREPLICATION;
  ELSE
    ALTER ROLE consulta_parceiro
      WITH LOGIN
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOINHERIT
      NOREPLICATION;
  END IF;
END
$$;

-- 2. Garantir visão mínima de identidade visual (somente nome e ícone do sistema)
CREATE OR REPLACE VIEW public.portal_consulta_identidade AS
SELECT
  system_name,
  app_short_name,
  logo_url,
  app_icon_url,
  app_icons
FROM public.company_settings
LIMIT 1;

-- 3. Função restrita de autenticação individual de parceiros (somente leitura)
CREATE OR REPLACE FUNCTION public.autenticar_parceiro_portal(p_username TEXT)
RETURNS TABLE (
  partner_id VARCHAR(64),
  partner_name TEXT,
  portal_username VARCHAR(64),
  portal_password_hash TEXT,
  active BOOLEAN,
  portal_access_enabled BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user TEXT;
BEGIN
  v_user := LOWER(TRIM(COALESCE(p_username, '')));
  IF length(v_user) < 3 OR length(v_user) > 64 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.name,
    p.portal_username,
    p.portal_password_hash,
    COALESCE(p.active, TRUE),
    COALESCE(p.portal_access_enabled, FALSE)
  FROM public.partners p
  WHERE LOWER(TRIM(COALESCE(p.portal_username, ''))) = v_user
  LIMIT 1;
END;
$$;

-- 4. Função restrita de consulta de status por termo completo (Titular ou Dependente)
CREATE OR REPLACE FUNCTION public.consultar_status_beneficiario(p_termo TEXT)
RETURNS TABLE (
  beneficiary_name TEXT,
  beneficiary_type TEXT,
  external_status TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_raw TEXT;
  v_digits TEXT;
  v_is_cpf BOOLEAN;
  v_card TEXT;
  v_norm_name TEXT;
  v_has_full_name BOOLEAN;
  v_today_br TEXT;
  v_client_id VARCHAR(64);
  v_client_status VARCHAR(32);
  v_client_type VARCHAR(32);
  v_found_name TEXT;
  v_found_type TEXT;
  v_has_overdue BOOLEAN;
  v_external_status TEXT;
BEGIN
  v_raw := TRIM(COALESCE(p_termo, ''));
  IF length(v_raw) < 3 OR length(v_raw) > 120 THEN
    RETURN;
  END IF;

  v_digits := regexp_replace(v_raw, '\D', '', 'g');
  v_is_cpf := (length(v_digits) = 11 AND v_raw ~ '^[0-9.\-\s]+$');
  v_card := UPPER(regexp_replace(v_raw, '\s+', '', 'g'));
  v_norm_name := LOWER(
    TRIM(
      regexp_replace(
        translate(
          v_raw,
          'ÁÀÂÃÄÅáàâãäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
          'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn'
        ),
        '\s+',
        ' ',
        'g'
      )
    )
  );
  v_has_full_name := (v_norm_name LIKE '% %' AND length(v_norm_name) >= 5 AND NOT v_is_cpf);
  v_today_br := to_char(timezone('America/Sao_Paulo', NOW()), 'YYYY-MM-DD');

  -- 4.1 Busca exata em Titulares (clients)
  SELECT
    c.id,
    c.name,
    COALESCE(c.status, 'active'),
    COALESCE(c.client_type, 'conveniado')
  INTO
    v_client_id,
    v_found_name,
    v_client_status,
    v_client_type
  FROM public.clients c
  WHERE
    (v_is_cpf AND regexp_replace(COALESCE(c.cpf, ''), '\D', '', 'g') = v_digits)
    OR (
      length(v_card) >= 4
      AND UPPER(regexp_replace(COALESCE(c.card_number, ''), '\s+', '', 'g')) = v_card
    )
    OR (
      v_has_full_name
      AND LOWER(
        TRIM(
          regexp_replace(
            translate(
              COALESCE(c.name, ''),
              'ÁÀÂÃÄÅáàâãäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
              'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn'
            ),
            '\s+',
            ' ',
            'g'
          )
        )
      ) = v_norm_name
    )
  ORDER BY
    CASE
      WHEN COALESCE(c.status, '') = 'active' THEN 0
      WHEN COALESCE(c.status, '') = 'overdue' THEN 1
      ELSE 2
    END
  LIMIT 1;

  IF v_client_id IS NOT NULL THEN
    v_found_type := 'Titular';
  ELSE
    -- 4.2 Busca exata em Dependentes (ignora dependentes já promovidos para titular individual)
    SELECT
      c.id,
      d.name,
      COALESCE(c.status, 'active'),
      COALESCE(c.client_type, 'conveniado')
    INTO
      v_client_id,
      v_found_name,
      v_client_status,
      v_client_type
    FROM public.dependents d
    INNER JOIN public.clients c ON c.id = d.client_id
    WHERE
      COALESCE(d.promoted_to_client_id, '') = ''
      AND (
        (v_is_cpf AND regexp_replace(COALESCE(d.cpf, ''), '\D', '', 'g') = v_digits)
        OR (
          length(v_card) >= 4
          AND UPPER(regexp_replace(COALESCE(d.card_number, ''), '\s+', '', 'g')) = v_card
        )
        OR (
          v_has_full_name
          AND LOWER(
            TRIM(
              regexp_replace(
                translate(
                  COALESCE(d.name, ''),
                  'ÁÀÂÃÄÅáàâãäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
                  'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn'
                ),
                '\s+',
                ' ',
                'g'
              )
            )
          ) = v_norm_name
        )
      )
    ORDER BY
      CASE
        WHEN COALESCE(c.status, '') = 'active' THEN 0
        WHEN COALESCE(c.status, '') = 'overdue' THEN 1
        ELSE 2
      END
    LIMIT 1;

    IF v_client_id IS NOT NULL THEN
      v_found_type := 'Dependente';
    END IF;
  END IF;

  IF v_client_id IS NULL THEN
    RETURN;
  END IF;

  -- 4.3 Avalia faturas vencidas no horário de Brasília (GMT-3)
  SELECT EXISTS (
    SELECT 1
    FROM public.invoices i
    WHERE i.client_id = v_client_id
      AND COALESCE(i.status, '') NOT IN ('paid', 'cancelled')
      AND (
        CASE
          WHEN i.due_date ~ '^\d{4}-\d{2}-\d{2}' THEN left(i.due_date, 10)
          WHEN i.due_date ~ '^\d{2}/\d{2}/\d{4}' THEN
            substring(i.due_date from 7 for 4) || '-' ||
            substring(i.due_date from 4 for 2) || '-' ||
            substring(i.due_date from 1 for 2)
          ELSE NULL
        END
      ) < v_today_br
  )
  INTO v_has_overdue;

  -- 4.4 Regra oficial de classificação para o parceiro externo:
  --     • Adimplentes ativos -> 'active' (Ativo)
  --     • Inadimplentes -> 'blocked' (Bloqueado)
  --     • Todos os demais (cancelados, bloqueio administrativo manual, particulares) -> 'suspended_cancelled'
  IF v_client_status = 'cancelled' OR v_client_type = 'particular' THEN
    v_external_status := 'suspended_cancelled';
  ELSIF v_has_overdue OR v_client_status = 'overdue' THEN
    v_external_status := 'blocked';
  ELSIF v_client_status = 'active' THEN
    v_external_status := 'active';
  ELSE
    v_external_status := 'suspended_cancelled';
  END IF;

  RETURN QUERY SELECT v_found_name, v_found_type, v_external_status;
END;
$$;

-- 5. Revogar TODOS os privilégios diretos de tabelas/sequências/funções da role restrita e de PUBLIC/anon/authenticated
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM consulta_parceiro;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM consulta_parceiro;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM consulta_parceiro;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM consulta_parceiro;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM consulta_parceiro;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM consulta_parceiro;

REVOKE ALL ON TABLE public.portal_consulta_identidade FROM PUBLIC;
REVOKE ALL ON FUNCTION public.autenticar_parceiro_portal(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.consultar_status_beneficiario(TEXT) FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE public.portal_consulta_identidade FROM anon;
    REVOKE ALL ON FUNCTION public.autenticar_parceiro_portal(TEXT) FROM anon;
    REVOKE ALL ON FUNCTION public.consultar_status_beneficiario(TEXT) FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE public.portal_consulta_identidade FROM authenticated;
    REVOKE ALL ON FUNCTION public.autenticar_parceiro_portal(TEXT) FROM authenticated;
    REVOKE ALL ON FUNCTION public.consultar_status_beneficiario(TEXT) FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT SELECT ON TABLE public.portal_consulta_identidade TO service_role;
    GRANT EXECUTE ON FUNCTION public.autenticar_parceiro_portal(TEXT) TO service_role;
    GRANT EXECUTE ON FUNCTION public.consultar_status_beneficiario(TEXT) TO service_role;
  END IF;
END
$$;

-- 6. Conceder SOMENTE o mínimo necessário à role consulta_parceiro
GRANT USAGE ON SCHEMA public TO consulta_parceiro;
GRANT SELECT ON TABLE public.portal_consulta_identidade TO consulta_parceiro;
GRANT EXECUTE ON FUNCTION public.autenticar_parceiro_portal(TEXT) TO consulta_parceiro;
GRANT EXECUTE ON FUNCTION public.consultar_status_beneficiario(TEXT) TO consulta_parceiro;

COMMIT;

-- ============================================================================
-- VERIFICAÇÃO DE SEGURANÇA (execute após o script acima):
-- Deve retornar FALSE para todas as tabelas e TRUE apenas para as 2 funções e 1 view:
-- ============================================================================
-- SELECT
--   has_table_privilege('consulta_parceiro', 'public.clients', 'SELECT') AS le_clients,
--   has_table_privilege('consulta_parceiro', 'public.invoices', 'SELECT') AS le_invoices,
--   has_table_privilege('consulta_parceiro', 'public.users', 'SELECT') AS le_users,
--   has_table_privilege('consulta_parceiro', 'public.partners', 'SELECT') AS le_partners,
--   has_table_privilege('consulta_parceiro', 'public.portal_consulta_identidade', 'SELECT') AS le_identidade,
--   has_function_privilege('consulta_parceiro', 'public.autenticar_parceiro_portal(text)', 'EXECUTE') AS exec_auth,
--   has_function_privilege('consulta_parceiro', 'public.consultar_status_beneficiario(text)', 'EXECUTE') AS exec_consulta;
