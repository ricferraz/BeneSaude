-- ==============================================================================
-- BENESAÚDE CARD - SCRIPT DE HARDENING DE SEGURANÇA POSTGRESQL & SUPABASE (RLS)
-- ==============================================================================
-- Este script corrige definitivamente as vulnerabilidades de segurança:
-- 1. rls_disabled_in_public (Row-Level Security desativado em tabelas públicas)
-- 2. sensitive_columns_exposed (Colunas sensíveis expostas via API PostgREST)
--
-- Instruções de uso:
-- Pode ser executado diretamente no SQL Editor do painel Supabase
-- ou é aplicado automaticamente pelo backend Express na inicialização.
-- ==============================================================================

BEGIN;

-- 1. ATIVAR ROW-LEVEL SECURITY (RLS) EM TODAS AS TABELAS DO SISTEMA
ALTER TABLE IF EXISTS users ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS dependents ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS medical_guides ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS benefit_usages ENABLE ROW LEVEL SECURITY;

-- 2. FORÇAR RLS MESMO PARA DONOS DE TABELA (EXCETO SUPERUSER/SERVICE_ROLE)
ALTER TABLE IF EXISTS users FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS company_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS plans FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS partners FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS clients FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS dependents FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS invoices FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS medical_guides FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS benefit_usages FORCE ROW LEVEL SECURITY;

-- 3. REVOGAR PERMISSÕES PÚBLICAS DO POSTGREST (ROLES anon E authenticated)
DO $$
BEGIN
  -- Revoga de 'anon' (requisições públicas sem login Supabase)
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
    REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM anon;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON ROUTINES FROM anon;
  END IF;

  -- Revoga de 'authenticated' (tokens JWT do Supabase Auth)
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated;
    REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON ROUTINES FROM authenticated;
  END IF;
END
$$;

-- 4. CONCEDER ACESSO EXCLUSIVO AO SERVICE_ROLE E AO POSTGRES (CONEXÃO DO BACKEND)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
    GRANT ALL ON ALL ROUTINES IN SCHEMA public TO service_role;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres') THEN
    GRANT ALL ON ALL TABLES IN SCHEMA public TO postgres;
    GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO postgres;
    GRANT ALL ON ALL ROUTINES IN SCHEMA public TO postgres;
  END IF;
END
$$;

-- 5. POLÍTICAS DE RLS EXPLÍCITAS POR TABELA (IDEMPOTENTES)

-- TABELA: users (Credenciais, perfis e hashes scrypt)
DROP POLICY IF EXISTS "service_role_full_access_users" ON users;
CREATE POLICY "service_role_full_access_users" ON users
  FOR ALL
  TO public
  USING (current_user IN ('postgres', 'service_role'))
  WITH CHECK (current_user IN ('postgres', 'service_role'));

-- TABELA: company_settings (Chaves Pix e dados da empresa)
DROP POLICY IF EXISTS "service_role_full_access_settings" ON company_settings;
CREATE POLICY "service_role_full_access_settings" ON company_settings
  FOR ALL
  TO public
  USING (current_user IN ('postgres', 'service_role'))
  WITH CHECK (current_user IN ('postgres', 'service_role'));

-- TABELA: plans (Planos de benefícios)
DROP POLICY IF EXISTS "service_role_full_access_plans" ON plans;
CREATE POLICY "service_role_full_access_plans" ON plans
  FOR ALL
  TO public
  USING (current_user IN ('postgres', 'service_role'))
  WITH CHECK (current_user IN ('postgres', 'service_role'));

-- TABELA: partners (Clínicas e especialidades parceiras)
DROP POLICY IF EXISTS "service_role_full_access_partners" ON partners;
CREATE POLICY "service_role_full_access_partners" ON partners
  FOR ALL
  TO public
  USING (current_user IN ('postgres', 'service_role'))
  WITH CHECK (current_user IN ('postgres', 'service_role'));

-- TABELA: clients (Titulares e dados de identificação/CPF)
DROP POLICY IF EXISTS "service_role_full_access_clients" ON clients;
CREATE POLICY "service_role_full_access_clients" ON clients
  FOR ALL
  TO public
  USING (current_user IN ('postgres', 'service_role'))
  WITH CHECK (current_user IN ('postgres', 'service_role'));

-- TABELA: dependents (Dependentes da família)
DROP POLICY IF EXISTS "service_role_full_access_dependents" ON dependents;
CREATE POLICY "service_role_full_access_dependents" ON dependents
  FOR ALL
  TO public
  USING (current_user IN ('postgres', 'service_role'))
  WITH CHECK (current_user IN ('postgres', 'service_role'));

-- TABELA: invoices (Faturas, mensalidades e códigos Pix)
DROP POLICY IF EXISTS "service_role_full_access_invoices" ON invoices;
CREATE POLICY "service_role_full_access_invoices" ON invoices
  FOR ALL
  TO public
  USING (current_user IN ('postgres', 'service_role'))
  WITH CHECK (current_user IN ('postgres', 'service_role'));

-- TABELA: medical_guides (Guias de atendimento médico e valores)
DROP POLICY IF EXISTS "service_role_full_access_guides" ON medical_guides;
CREATE POLICY "service_role_full_access_guides" ON medical_guides
  FOR ALL
  TO public
  USING (current_user IN ('postgres', 'service_role'))
  WITH CHECK (current_user IN ('postgres', 'service_role'));

-- TABELA: benefit_usages (Registros de utilização de benefícios)
DROP POLICY IF EXISTS "service_role_full_access_usages" ON benefit_usages;
CREATE POLICY "service_role_full_access_usages" ON benefit_usages
  FOR ALL
  TO public
  USING (current_user IN ('postgres', 'service_role'))
  WITH CHECK (current_user IN ('postgres', 'service_role'));

COMMIT;
