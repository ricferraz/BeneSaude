-- ==============================================================================
-- BENESAÚDE CARD - SCRIPT DE HARDENING DE SEGURANÇA POSTGRESQL & SUPABASE (RLS)
-- ==============================================================================
-- Este script corrige definitivamente as vulnerabilidades de segurança do Supabase:
-- 1. CORREÇÃO DA FUNÇÃO rls_auto_enable() (SECURITY DEFINER exposta para anon/authenticated)
-- 2. BLOQUEIO DE SEARCH_PATH HIJACKING (search_path fixo e isolamento de rotinas)
-- 3. ISOLAMENTO EM SCHEMA PRIVADO 'internal' (não exposto via PostgREST /rest/v1/rpc/)
-- 4. ATIVAÇÃO E FORÇAMENTO DE ROW-LEVEL SECURITY (RLS) EM TODAS AS TABELAS PÚBLICAS
-- 5. REVOGAÇÃO DE PRIVILÉGIOS PÚBLICOS PADRÃO (ALTER DEFAULT PRIVILEGES)
--
-- Instruções de uso:
-- Pode ser executado diretamente no SQL Editor do painel Supabase
-- ou é servido pelo backend Express na rota /api/rls-script.
-- ==============================================================================

BEGIN;

-- ------------------------------------------------------------------------------
-- PARTE 1: CRIAÇÃO DO SCHEMA PRIVADO 'internal'
-- ------------------------------------------------------------------------------
-- O PostgREST do Supabase por padrão expõe apenas o schema 'public'.
-- Rotinas administrativas em schemas como 'internal' NUNCA viram endpoints RPC.
CREATE SCHEMA IF NOT EXISTS internal;
REVOKE ALL ON SCHEMA internal FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON SCHEMA internal FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON SCHEMA internal FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON SCHEMA internal TO service_role;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres') THEN
    GRANT ALL ON SCHEMA internal TO postgres;
  END IF;
END
$$;

-- ------------------------------------------------------------------------------
-- PARTE 2: CORREÇÃO E ISOLAMENTO DA FUNÇÃO rls_auto_enable()
-- ------------------------------------------------------------------------------
-- Passo 2.1: Revoga permissão de execução de qualquer role pública em public.rls_auto_enable
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN (
    SELECT p.oid::regprocedure AS func_signature
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE p.proname = 'rls_auto_enable'
      AND n.nspname = 'public'
  ) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC;', r.func_signature);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon;', r.func_signature);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated;', r.func_signature);
    END IF;
    -- Ajusta search_path para evitar hijacking
    EXECUTE format('ALTER FUNCTION %s SET search_path = '''';', r.func_signature);
    -- Move para o schema privado internal
    EXECUTE format('ALTER FUNCTION %s SET SCHEMA internal;', r.func_signature);
    RAISE NOTICE 'Função % migrada com sucesso para o schema internal.', r.func_signature;
  END LOOP;
END
$$;

-- Passo 2.2: Se a função já reside em internal (ou foi criada lá), reforça o hardening
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN (
    SELECT p.oid::regprocedure AS func_signature
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE p.proname = 'rls_auto_enable'
      AND n.nspname = 'internal'
  ) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC;', r.func_signature);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon;', r.func_signature);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated;', r.func_signature);
    END IF;
    EXECUTE format('ALTER FUNCTION %s SET search_path = '''';', r.func_signature);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO postgres;', r.func_signature);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role;', r.func_signature);
    END IF;
  END LOOP;
END
$$;

-- Passo 2.3: Garante uma versão canônica e segura de internal.rls_auto_enable() caso seja usada como trigger
CREATE OR REPLACE FUNCTION internal.rls_auto_enable()
RETURNS event_trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  cmd RECORD;
BEGIN
  FOR cmd IN
    SELECT objid::regclass AS table_name
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS')
      AND schema_name = 'public'
  LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY; ALTER TABLE %s FORCE ROW LEVEL SECURITY;', cmd.table_name, cmd.table_name);
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION internal.rls_auto_enable() FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON FUNCTION internal.rls_auto_enable() FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON FUNCTION internal.rls_auto_enable() FROM authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres') THEN
    GRANT EXECUTE ON FUNCTION internal.rls_auto_enable() TO postgres;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT EXECUTE ON FUNCTION internal.rls_auto_enable() TO service_role;
  END IF;
END
$$;

-- ------------------------------------------------------------------------------
-- PARTE 3: REVOGAÇÃO DE PRIVILÉGIOS PADRÃO EM NOVAS ROTINAS (SCHEMA public)
-- ------------------------------------------------------------------------------
-- Previne que futuras funções criadas no schema public recebam EXECUTE automático de PUBLIC/anon
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON ROUTINES FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON ROUTINES FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON ROUTINES FROM authenticated;
  END IF;
END
$$;

-- ------------------------------------------------------------------------------
-- PARTE 4: ATIVAÇÃO E FORÇAMENTO DE ROW-LEVEL SECURITY (RLS) EM TODAS AS TABELAS
-- ------------------------------------------------------------------------------
ALTER TABLE IF EXISTS users ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS dependents ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS medical_guides ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS benefit_usages ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS cash_closings ENABLE ROW LEVEL SECURITY;

ALTER TABLE IF EXISTS users FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS company_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS plans FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS partners FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS clients FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS dependents FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS invoices FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS medical_guides FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS benefit_usages FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS audit_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS cash_closings FORCE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- PARTE 5: REVOGAÇÃO DE PERMISSÕES PÚBLICAS DO POSTGREST (ROLES anon E authenticated)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
    REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM anon;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;
    REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated;
    REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM authenticated;
  END IF;
END
$$;

-- ------------------------------------------------------------------------------
-- PARTE 6: ACESSO EXCLUSIVO AO SERVICE_ROLE E AO POSTGRES (CONEXÃO DO BACKEND)
-- ------------------------------------------------------------------------------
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

-- ------------------------------------------------------------------------------
-- PARTE 7: POLÍTICAS DE RLS EXPLÍCITAS POR TABELA (IDEMPOTENTES)
-- ------------------------------------------------------------------------------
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

-- TABELA: audit_logs (Trilha de auditoria e alterações do sistema)
DROP POLICY IF EXISTS "service_role_full_access_audit_logs" ON audit_logs;
CREATE POLICY "service_role_full_access_audit_logs" ON audit_logs
  FOR ALL
  TO public
  USING (current_user IN ('postgres', 'service_role'))
  WITH CHECK (current_user IN ('postgres', 'service_role'));

-- TABELA: cash_closings (Fechamentos de caixa diário e consolidado)
DROP POLICY IF EXISTS "service_role_full_access_cash_closings" ON cash_closings;
CREATE POLICY "service_role_full_access_cash_closings" ON cash_closings
  FOR ALL
  TO public
  USING (current_user IN ('postgres', 'service_role'))
  WITH CHECK (current_user IN ('postgres', 'service_role'));

COMMIT;

-- ==============================================================================
-- AUDITORIA & VERIFICAÇÃO PÓS-EXECUÇÃO
-- ==============================================================================
-- Execute esta consulta no SQL Editor para confirmar que o alerta foi 100% resolvido.
-- O resultado deve ser ZERO linhas para o schema 'public'.
--
-- SELECT 
--   p.proname AS funcao,
--   n.nspname AS schema,
--   p.prosecdef AS security_definer,
--   pg_get_userbyid(p.proowner) AS dono
-- FROM pg_proc p
-- JOIN pg_namespace n ON n.oid = p.pronamespace
-- WHERE p.proname = 'rls_auto_enable'
--   AND n.nspname = 'public';
