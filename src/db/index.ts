import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema';
import dotenv from 'dotenv';

const isProductionEnv = process.env.NODE_ENV === 'production';
dotenv.config({
  path: isProductionEnv ? ['.env', '.env.local'] : ['.env', '.env.local', '.env.example'],
});

const { Pool } = pg;

export let databaseUrl =
  (process.env.PGHOST && process.env.PGHOST !== 'localhost'
    ? `postgresql://${process.env.PGUSER || 'postgres'}:${encodeURIComponent(process.env.PGPASSWORD || '')}@${process.env.PGHOST}:${process.env.PGPORT || 5432}/${process.env.PGDATABASE || 'postgres'}`
    : process.env.DATABASE_URL) ||
  (process.env.PGHOST
    ? `postgresql://${process.env.PGUSER || 'postgres'}:${encodeURIComponent(process.env.PGPASSWORD || '')}@${process.env.PGHOST}:${process.env.PGPORT || 5432}/${process.env.PGDATABASE || 'postgres'}`
    : '');

export let isDatabaseConfigured = Boolean(databaseUrl && databaseUrl.trim().length > 0);

let pool: pg.Pool | null = null;
let dbInstance: ReturnType<typeof drizzle<typeof schema>> | null = null;

/**
 * Normaliza parâmetros de conexão do PostgreSQL para evitar conflito do sslmode=require
 * com cadeias de certificado autoassinadas em poolers gerenciados (ex.: Supabase/Neon).
 */
export function buildPgPoolConfig(
  rawUrl: string,
  explicitSsl?: boolean,
  options?: { max?: number; idleTimeoutMillis?: number; connectionTimeoutMillis?: number }
): pg.PoolConfig {
  const trimmed = rawUrl.trim();
  let cleanConnectionString = trimmed;
  let sslModeParam = '';
  let hostname = '';

  try {
    const parsed = new URL(trimmed);
    hostname = (parsed.hostname || '').toLowerCase();
    sslModeParam = (parsed.searchParams.get('sslmode') || '').toLowerCase();

    const isLocalHost =
      hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
    const explicitDisable = sslModeParam === 'disable' || explicitSsl === false;
    const shouldUseSsl =
      !explicitDisable &&
      (explicitSsl === true ||
        process.env.PGSSL === 'true' ||
        sslModeParam === 'require' ||
        sslModeParam === 'prefer' ||
        sslModeParam === 'verify-ca' ||
        sslModeParam === 'verify-full' ||
        hostname.includes('supabase.co') ||
        hostname.includes('supabase.com') ||
        hostname.includes('neon.tech') ||
        !isLocalHost);

    if (shouldUseSsl && parsed.searchParams.has('sslmode')) {
      parsed.searchParams.delete('sslmode');
      cleanConnectionString = parsed.toString();
    }

    return {
      connectionString: cleanConnectionString,
      ssl: shouldUseSsl ? { rejectUnauthorized: false } : undefined,
      max: options?.max ?? 10,
      idleTimeoutMillis: options?.idleTimeoutMillis ?? 30000,
      connectionTimeoutMillis: options?.connectionTimeoutMillis ?? 7000,
    };
  } catch {
    const isRemote =
      explicitSsl === true ||
      process.env.PGSSL === 'true' ||
      trimmed.includes('sslmode=require') ||
      trimmed.includes('supabase.co') ||
      trimmed.includes('supabase.com') ||
      trimmed.includes('neon.tech') ||
      (!trimmed.includes('localhost') && !trimmed.includes('127.0.0.1'));

    return {
      connectionString: trimmed,
      ssl: isRemote && explicitSsl !== false ? { rejectUnauthorized: false } : undefined,
      max: options?.max ?? 10,
      idleTimeoutMillis: options?.idleTimeoutMillis ?? 30000,
      connectionTimeoutMillis: options?.connectionTimeoutMillis ?? 7000,
    };
  }
}

export function initializePool(url: string, explicitSsl?: boolean) {
  if (pool) {
    try {
      pool.end();
    } catch (_) {}
  }

  databaseUrl = url;
  isDatabaseConfigured = Boolean(url && url.trim().length > 0);

  if (!isDatabaseConfigured) {
    pool = null;
    dbInstance = null;
    return;
  }

  try {
    pool = new Pool(buildPgPoolConfig(databaseUrl, explicitSsl));

    pool.on('error', (err) => {
      console.warn('Alerta no pool do PostgreSQL:', err.message);
    });

    dbInstance = drizzle(pool, { schema });
  } catch (err) {
    console.warn('Falha ao inicializar conexão com PostgreSQL:', err);
  }
}

// Inicialização inicial com as variáveis de ambiente carregadas
if (isDatabaseConfigured) {
  initializePool(databaseUrl);
}

export const getDb = () => dbInstance;
export const getPool = () => pool;

export function getCurrentDbConfig() {
  let parsedUrl: URL | null = null;
  if (databaseUrl) {
    try {
      parsedUrl = new URL(databaseUrl.replace(/^postgres(ql)?:\/\//i, 'http://'));
    } catch {
      parsedUrl = null;
    }
  }

  return {
    host: process.env.PGHOST || parsedUrl?.hostname || '',
    port: process.env.PGPORT || parsedUrl?.port || '5432',
    user: process.env.PGUSER || decodeURIComponent(parsedUrl?.username || '') || 'postgres',
    database: process.env.PGDATABASE || (parsedUrl?.pathname || '').replace(/^\//, '') || '',
    hasPassword: Boolean(process.env.PGPASSWORD || parsedUrl?.password),
    ssl:
      process.env.PGSSL === 'true' ||
      Boolean(databaseUrl && /sslmode=(require|prefer|verify)/i.test(databaseUrl)) ||
      Boolean(parsedUrl && parsedUrl.hostname !== 'localhost' && parsedUrl.hostname !== '127.0.0.1'),
    databaseUrlMasked: databaseUrl
      ? databaseUrl.replace(/\/\/([^:@/]+):([^@]+)@/, '//$1:*****@')
      : '',
  };
}

/**
 * Criação automática e segura de tabelas (DDL) se ainda não existirem na instância PostgreSQL
 */
export async function ensureDatabaseTables(): Promise<boolean> {
  if (!pool) return false;
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS company_settings (
        id VARCHAR(64) PRIMARY KEY DEFAULT 'default',
        system_name TEXT NOT NULL DEFAULT 'BeneSaúde Card',
        app_short_name VARCHAR(40) DEFAULT '',
        company_name TEXT NOT NULL,
        trade_name TEXT,
        cnpj VARCHAR(25) NOT NULL,
        phone VARCHAR(30) NOT NULL,
        whatsapp VARCHAR(30) NOT NULL,
        email TEXT NOT NULL,
        pix_key_type VARCHAR(20) DEFAULT 'email',
        pix_key TEXT NOT NULL,
        address JSONB NOT NULL,
        logo_url TEXT DEFAULT '',
        app_icon_url TEXT DEFAULT '',
        app_icons JSONB,
        whatsapp_billing_template TEXT,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS plans (
        id VARCHAR(64) PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT DEFAULT '',
        base_price DOUBLE PRECISION NOT NULL,
        price_per_dependent DOUBLE PRECISION NOT NULL,
        included_dependents_count INTEGER NOT NULL DEFAULT 0,
        popular BOOLEAN DEFAULT FALSE,
        active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS users (
        id VARCHAR(64) PRIMARY KEY,
        name TEXT NOT NULL,
        username VARCHAR(64) NOT NULL UNIQUE,
        password TEXT NOT NULL,
        role VARCHAR(20) NOT NULL DEFAULT 'attendant',
        email TEXT,
        phone VARCHAR(30),
        active BOOLEAN DEFAULT TRUE,
        avatar_url TEXT DEFAULT '',
        permissions JSONB NOT NULL,
        last_login_at VARCHAR(30),
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS partners (
        id VARCHAR(64) PRIMARY KEY,
        name TEXT NOT NULL,
        category VARCHAR(30) NOT NULL,
        discount_percentage DOUBLE PRECISION NOT NULL,
        phone VARCHAR(30),
        email TEXT,
        address TEXT NOT NULL,
        city TEXT NOT NULL,
        notes TEXT,
        active BOOLEAN DEFAULT TRUE,
        specialties JSONB DEFAULT '[]',
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS clients (
        id VARCHAR(64) PRIMARY KEY,
        client_code VARCHAR(64) NOT NULL,
        name TEXT NOT NULL,
        cpf VARCHAR(32) NOT NULL,
        rg VARCHAR(32) DEFAULT '',
        birth_date VARCHAR(35) NOT NULL,
        email TEXT NOT NULL,
        phone VARCHAR(40) NOT NULL,
        address JSONB NOT NULL,
        plan_id VARCHAR(64) NOT NULL,
        due_day INTEGER NOT NULL DEFAULT 10,
        status VARCHAR(32) NOT NULL DEFAULT 'active',
        card_number VARCHAR(64) NOT NULL,
        created_at VARCHAR(40) NOT NULL
      );

      CREATE TABLE IF NOT EXISTS dependents (
        id VARCHAR(64) PRIMARY KEY,
        client_id VARCHAR(64) NOT NULL,
        name TEXT NOT NULL,
        cpf VARCHAR(32) NOT NULL,
        relationship VARCHAR(50) NOT NULL,
        birth_date VARCHAR(35) NOT NULL,
        card_number VARCHAR(64) NOT NULL,
        created_at VARCHAR(40) NOT NULL,
        is_exempt BOOLEAN DEFAULT FALSE,
        exemption_reason TEXT
      );

      CREATE TABLE IF NOT EXISTS invoices (
        id VARCHAR(64) PRIMARY KEY,
        boleto_code VARCHAR(64) NOT NULL,
        client_id VARCHAR(64) NOT NULL,
        client_name TEXT NOT NULL,
        client_cpf VARCHAR(32) NOT NULL,
        client_phone VARCHAR(40) NOT NULL,
        reference_month VARCHAR(100) NOT NULL,
        due_date VARCHAR(35) NOT NULL,
        base_amount DOUBLE PRECISION NOT NULL,
        dependents_count INTEGER NOT NULL DEFAULT 0,
        chargeable_dependents_count INTEGER DEFAULT 0,
        exempt_dependents_count INTEGER DEFAULT 0,
        dependents_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
        total_amount DOUBLE PRECISION NOT NULL,
        status VARCHAR(32) NOT NULL DEFAULT 'pending',
        payment_method VARCHAR(40),
        paid_at VARCHAR(50),
        pix_code TEXT,
        guide_id VARCHAR(64),
        received_by_user_id VARCHAR(64),
        received_by_user_name TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS medical_guides (
        id VARCHAR(64) PRIMARY KEY,
        guide_number VARCHAR(64) NOT NULL UNIQUE,
        client_id VARCHAR(64) NOT NULL,
        client_name TEXT NOT NULL,
        patient_name TEXT NOT NULL,
        patient_role VARCHAR(40) NOT NULL DEFAULT 'Titular',
        patient_cpf VARCHAR(32) NOT NULL,
        card_number VARCHAR(64) NOT NULL,
        is_member BOOLEAN NOT NULL DEFAULT TRUE,
        partner_id VARCHAR(64) NOT NULL,
        partner_name TEXT NOT NULL,
        partner_address TEXT,
        partner_phone VARCHAR(40),
        specialty_id TEXT NOT NULL,
        specialty_name TEXT NOT NULL,
        category VARCHAR(64) NOT NULL DEFAULT 'consultation',
        cost_price DOUBLE PRECISION NOT NULL DEFAULT 0,
        private_price DOUBLE PRECISION NOT NULL DEFAULT 0,
        charged_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
        savings DOUBLE PRECISION NOT NULL DEFAULT 0,
        items JSONB DEFAULT '[]',
        invoice_id VARCHAR(64),
        payment_status VARCHAR(32) NOT NULL DEFAULT 'pending',
        payment_method VARCHAR(40),
        issued_at VARCHAR(50) NOT NULL,
        valid_until VARCHAR(50) NOT NULL,
        has_overdue_alert BOOLEAN DEFAULT FALSE,
        authorized_by_user_id VARCHAR(64),
        authorized_by_user_name TEXT,
        authorized_at VARCHAR(50),
        override_justification TEXT,
        received_by_user_id VARCHAR(64),
        received_by_user_name TEXT,
        paid_at VARCHAR(50),
        status VARCHAR(32) NOT NULL DEFAULT 'active',
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS benefit_usages (
        id VARCHAR(64) PRIMARY KEY,
        client_id VARCHAR(64) NOT NULL,
        client_name TEXT NOT NULL,
        patient_name TEXT NOT NULL,
        patient_role VARCHAR(40) NOT NULL DEFAULT 'Titular',
        partner_name TEXT NOT NULL,
        category VARCHAR(64) NOT NULL,
        service_name TEXT NOT NULL,
        date VARCHAR(35) NOT NULL,
        standard_price DOUBLE PRECISION NOT NULL,
        benefit_price DOUBLE PRECISION NOT NULL,
        savings DOUBLE PRECISION NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id VARCHAR(64) PRIMARY KEY,
        created_at VARCHAR(50) NOT NULL,
        created_at_iso TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        actor_user_id VARCHAR(64) NOT NULL,
        actor_name TEXT NOT NULL,
        actor_username VARCHAR(64) NOT NULL,
        actor_role VARCHAR(40) NOT NULL,
        module VARCHAR(50) NOT NULL,
        action VARCHAR(50) NOT NULL,
        entity_id VARCHAR(64) NOT NULL,
        entity_label TEXT NOT NULL,
        summary TEXT NOT NULL,
        ip_address VARCHAR(64),
        user_agent TEXT,
        before_data JSONB,
        after_data JSONB,
        changed_fields JSONB DEFAULT '[]'
      );

      CREATE TABLE IF NOT EXISTS cash_closings (
        id VARCHAR(64) PRIMARY KEY,
        closing_date VARCHAR(35) NOT NULL,
        closing_date_br VARCHAR(35) NOT NULL,
        operator_user_id VARCHAR(64) NOT NULL,
        operator_name TEXT NOT NULL,
        operator_username VARCHAR(64) NOT NULL,
        total_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
        transactions_count INTEGER NOT NULL DEFAULT 0,
        total_pix DOUBLE PRECISION NOT NULL DEFAULT 0,
        total_cash DOUBLE PRECISION NOT NULL DEFAULT 0,
        total_credit_card DOUBLE PRECISION NOT NULL DEFAULT 0,
        total_boleto DOUBLE PRECISION NOT NULL DEFAULT 0,
        invoices_total DOUBLE PRECISION NOT NULL DEFAULT 0,
        guides_total DOUBLE PRECISION NOT NULL DEFAULT 0,
        invoices_count INTEGER NOT NULL DEFAULT 0,
        guides_count INTEGER NOT NULL DEFAULT 0,
        notes TEXT DEFAULT '',
        closed_at VARCHAR(50) NOT NULL,
        closed_at_iso TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        closed_by_user_id VARCHAR(64) NOT NULL,
        closed_by_user_name TEXT NOT NULL,
        items_snapshot JSONB DEFAULT '[]'
      );

      -- Migrações seguras para tabelas existentes
      ALTER TABLE clients ADD COLUMN IF NOT EXISTS client_type VARCHAR(32) DEFAULT 'conveniado';
      ALTER TABLE clients ADD COLUMN IF NOT EXISTS membership_date VARCHAR(40);
      ALTER TABLE clients ADD COLUMN IF NOT EXISTS cancelled_at VARCHAR(40);
      ALTER TABLE clients ADD COLUMN IF NOT EXISTS reactivated_at VARCHAR(40);
      ALTER TABLE partners ADD COLUMN IF NOT EXISTS specialties JSONB DEFAULT '[]';
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS guide_id VARCHAR(64);
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS received_by_user_id VARCHAR(64);
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS received_by_user_name TEXT;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS chargeable_dependents_count INTEGER DEFAULT 0;
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS exempt_dependents_count INTEGER DEFAULT 0;
      ALTER TABLE medical_guides ADD COLUMN IF NOT EXISTS items JSONB DEFAULT '[]';
      ALTER TABLE medical_guides ADD COLUMN IF NOT EXISTS authorized_by_user_id VARCHAR(64);
      ALTER TABLE medical_guides ADD COLUMN IF NOT EXISTS authorized_by_user_name TEXT;
      ALTER TABLE medical_guides ADD COLUMN IF NOT EXISTS authorized_at VARCHAR(50);
      ALTER TABLE medical_guides ADD COLUMN IF NOT EXISTS override_justification TEXT;
      ALTER TABLE medical_guides ADD COLUMN IF NOT EXISTS received_by_user_id VARCHAR(64);
      ALTER TABLE medical_guides ADD COLUMN IF NOT EXISTS received_by_user_name TEXT;
      ALTER TABLE medical_guides ADD COLUMN IF NOT EXISTS paid_at VARCHAR(50);
      ALTER TABLE dependents ADD COLUMN IF NOT EXISTS is_exempt BOOLEAN DEFAULT FALSE;
      ALTER TABLE dependents ADD COLUMN IF NOT EXISTS exemption_reason TEXT;
      ALTER TABLE dependents ADD COLUMN IF NOT EXISTS is_pcd BOOLEAN DEFAULT FALSE;
      ALTER TABLE dependents ADD COLUMN IF NOT EXISTS promoted_to_client_id VARCHAR(64);
      ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS ip_address VARCHAR(64);
      ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS user_agent TEXT;
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS app_short_name VARCHAR(40) DEFAULT '';
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS app_icon_url TEXT DEFAULT '';
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS app_icons JSONB;

      -- Ampliação automática e idempotente de colunas VARCHAR legadas (previne erro "value too long for type character varying(15)")
      DO $$
      DECLARE
        col_rec RECORD;
      BEGIN
        FOR col_rec IN
          SELECT * FROM (VALUES
            ('clients', 'id', 64),
            ('clients', 'client_code', 64),
            ('clients', 'client_type', 32),
            ('clients', 'membership_date', 40),
            ('clients', 'cancelled_at', 40),
            ('clients', 'reactivated_at', 40),
            ('clients', 'cpf', 32),
            ('clients', 'rg', 32),
            ('clients', 'birth_date', 35),
            ('clients', 'phone', 40),
            ('clients', 'plan_id', 64),
            ('clients', 'status', 32),
            ('clients', 'card_number', 64),
            ('clients', 'created_at', 40),
            ('dependents', 'id', 64),
            ('dependents', 'client_id', 64),
            ('dependents', 'cpf', 32),
            ('dependents', 'relationship', 50),
            ('dependents', 'birth_date', 35),
            ('dependents', 'card_number', 64),
            ('dependents', 'created_at', 40),
            ('dependents', 'promoted_to_client_id', 64),
            ('invoices', 'id', 64),
            ('invoices', 'boleto_code', 64),
            ('invoices', 'client_id', 64),
            ('invoices', 'client_cpf', 32),
            ('invoices', 'client_phone', 40),
            ('invoices', 'reference_month', 100),
            ('invoices', 'due_date', 35),
            ('invoices', 'status', 32),
            ('invoices', 'payment_method', 40),
            ('invoices', 'paid_at', 50),
            ('invoices', 'guide_id', 64),
            ('invoices', 'received_by_user_id', 64),
            ('medical_guides', 'id', 64),
            ('medical_guides', 'guide_number', 64),
            ('medical_guides', 'client_id', 64),
            ('medical_guides', 'patient_role', 40),
            ('medical_guides', 'patient_cpf', 32),
            ('medical_guides', 'card_number', 64),
            ('medical_guides', 'partner_id', 64),
            ('medical_guides', 'partner_phone', 40),
            ('medical_guides', 'category', 64),
            ('medical_guides', 'invoice_id', 64),
            ('medical_guides', 'payment_status', 32),
            ('medical_guides', 'payment_method', 40),
            ('medical_guides', 'issued_at', 50),
            ('medical_guides', 'valid_until', 50),
            ('medical_guides', 'authorized_by_user_id', 64),
            ('medical_guides', 'authorized_at', 50),
            ('medical_guides', 'received_by_user_id', 64),
            ('medical_guides', 'paid_at', 50),
            ('medical_guides', 'status', 32),
            ('benefit_usages', 'id', 64),
            ('benefit_usages', 'client_id', 64),
            ('benefit_usages', 'patient_role', 40),
            ('benefit_usages', 'category', 64),
            ('benefit_usages', 'date', 35),
            ('audit_logs', 'id', 64),
            ('audit_logs', 'created_at', 50),
            ('audit_logs', 'actor_user_id', 64),
            ('audit_logs', 'actor_username', 64),
            ('audit_logs', 'actor_role', 40),
            ('audit_logs', 'module', 50),
            ('audit_logs', 'action', 50),
            ('audit_logs', 'entity_id', 64),
            ('audit_logs', 'ip_address', 64),
            ('cash_closings', 'id', 64),
            ('cash_closings', 'closing_date', 35),
            ('cash_closings', 'closing_date_br', 35),
            ('cash_closings', 'operator_user_id', 64),
            ('cash_closings', 'operator_username', 64),
            ('cash_closings', 'closed_by_user_id', 64),
            ('cash_closings', 'closed_at', 50)
          ) AS t(tbl_name, col_name, target_len)
        LOOP
          IF EXISTS (
            SELECT 1
            FROM information_schema.columns
            WHERE table_schema = 'public'
              AND table_name = col_rec.tbl_name
              AND column_name = col_rec.col_name
              AND data_type = 'character varying'
              AND character_maximum_length IS NOT NULL
              AND character_maximum_length < col_rec.target_len
          ) THEN
            EXECUTE format(
              'ALTER TABLE %I ALTER COLUMN %I TYPE VARCHAR(%s)',
              col_rec.tbl_name,
              col_rec.col_name,
              col_rec.target_len
            );
          END IF;
        END LOOP;

        IF EXISTS (
          SELECT 1
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'medical_guides'
            AND column_name = 'specialty_id'
            AND data_type = 'character varying'
        ) THEN
          ALTER TABLE medical_guides ALTER COLUMN specialty_id TYPE TEXT;
        END IF;
      EXCEPTION WHEN OTHERS THEN
        RAISE NOTICE 'Aviso na migração automática de largura de colunas: %', SQLERRM;
      END
      $$;

      CREATE INDEX IF NOT EXISTS idx_clients_cpf ON clients (cpf);
      CREATE INDEX IF NOT EXISTS idx_clients_code ON clients (client_code);
      CREATE INDEX IF NOT EXISTS idx_invoices_client ON invoices (client_id);
      CREATE INDEX IF NOT EXISTS idx_invoices_boleto ON invoices (boleto_code);
      CREATE INDEX IF NOT EXISTS idx_dependents_client ON dependents (client_id);
      CREATE INDEX IF NOT EXISTS idx_guides_number ON medical_guides (guide_number);
      CREATE INDEX IF NOT EXISTS idx_guides_client ON medical_guides (client_id);
      CREATE INDEX IF NOT EXISTS idx_users_username ON users (username);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created_iso ON audit_logs (created_at_iso DESC);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_module ON audit_logs (module);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs (action);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs (actor_user_id);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_ip ON audit_logs (ip_address);
      CREATE INDEX IF NOT EXISTS idx_cash_closings_date ON cash_closings (closing_date DESC);
      CREATE INDEX IF NOT EXISTS idx_cash_closings_operator ON cash_closings (operator_user_id);

      -- =====================================================================
      -- Hardening de Segurança (Supabase RLS & Proteção de Dados Sensíveis)
      -- =====================================================================
      -- 1. Habilitar e forçar Row Level Security em todas as tabelas públicas
      ALTER TABLE users ENABLE ROW LEVEL SECURITY;
      ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
      ALTER TABLE dependents ENABLE ROW LEVEL SECURITY;
      ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
      ALTER TABLE medical_guides ENABLE ROW LEVEL SECURITY;
      ALTER TABLE partners ENABLE ROW LEVEL SECURITY;
      ALTER TABLE plans ENABLE ROW LEVEL SECURITY;
      ALTER TABLE benefit_usages ENABLE ROW LEVEL SECURITY;
      ALTER TABLE company_settings ENABLE ROW LEVEL SECURITY;
      ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
      ALTER TABLE cash_closings ENABLE ROW LEVEL SECURITY;

      ALTER TABLE users FORCE ROW LEVEL SECURITY;
      ALTER TABLE clients FORCE ROW LEVEL SECURITY;
      ALTER TABLE dependents FORCE ROW LEVEL SECURITY;
      ALTER TABLE invoices FORCE ROW LEVEL SECURITY;
      ALTER TABLE medical_guides FORCE ROW LEVEL SECURITY;
      ALTER TABLE partners FORCE ROW LEVEL SECURITY;
      ALTER TABLE plans FORCE ROW LEVEL SECURITY;
      ALTER TABLE benefit_usages FORCE ROW LEVEL SECURITY;
      ALTER TABLE company_settings FORCE ROW LEVEL SECURITY;
      ALTER TABLE audit_logs FORCE ROW LEVEL SECURITY;
      ALTER TABLE cash_closings FORCE ROW LEVEL SECURITY;

      -- 2. Revogar privilégios das roles públicas do PostgREST (anon e authenticated)
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
          REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
          REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;
          REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM anon;
        END IF;
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
          REVOKE ALL ON ALL TABLES IN SCHEMA public FROM authenticated;
          REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM authenticated;
          REVOKE ALL ON ALL ROUTINES IN SCHEMA public FROM authenticated;
        END IF;
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
          GRANT ALL ON ALL TABLES IN SCHEMA public TO service_role;
          GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
        END IF;
      END
      $$;

      -- 3. Políticas RLS explícitas permitindo acesso apenas ao backend/service_role
      DROP POLICY IF EXISTS "service_role_full_access_users" ON users;
      CREATE POLICY "service_role_full_access_users" ON users
        FOR ALL TO public
        USING (current_user IN ('postgres', 'service_role'))
        WITH CHECK (current_user IN ('postgres', 'service_role'));

      DROP POLICY IF EXISTS "service_role_full_access_clients" ON clients;
      CREATE POLICY "service_role_full_access_clients" ON clients
        FOR ALL TO public
        USING (current_user IN ('postgres', 'service_role'))
        WITH CHECK (current_user IN ('postgres', 'service_role'));

      DROP POLICY IF EXISTS "service_role_full_access_dependents" ON dependents;
      CREATE POLICY "service_role_full_access_dependents" ON dependents
        FOR ALL TO public
        USING (current_user IN ('postgres', 'service_role'))
        WITH CHECK (current_user IN ('postgres', 'service_role'));

      DROP POLICY IF EXISTS "service_role_full_access_invoices" ON invoices;
      CREATE POLICY "service_role_full_access_invoices" ON invoices
        FOR ALL TO public
        USING (current_user IN ('postgres', 'service_role'))
        WITH CHECK (current_user IN ('postgres', 'service_role'));

      DROP POLICY IF EXISTS "service_role_full_access_guides" ON medical_guides;
      CREATE POLICY "service_role_full_access_guides" ON medical_guides
        FOR ALL TO public
        USING (current_user IN ('postgres', 'service_role'))
        WITH CHECK (current_user IN ('postgres', 'service_role'));

      DROP POLICY IF EXISTS "service_role_full_access_partners" ON partners;
      CREATE POLICY "service_role_full_access_partners" ON partners
        FOR ALL TO public
        USING (current_user IN ('postgres', 'service_role'))
        WITH CHECK (current_user IN ('postgres', 'service_role'));

      DROP POLICY IF EXISTS "service_role_full_access_plans" ON plans;
      CREATE POLICY "service_role_full_access_plans" ON plans
        FOR ALL TO public
        USING (current_user IN ('postgres', 'service_role'))
        WITH CHECK (current_user IN ('postgres', 'service_role'));

      DROP POLICY IF EXISTS "service_role_full_access_usages" ON benefit_usages;
      CREATE POLICY "service_role_full_access_usages" ON benefit_usages
        FOR ALL TO public
        USING (current_user IN ('postgres', 'service_role'))
        WITH CHECK (current_user IN ('postgres', 'service_role'));

      DROP POLICY IF EXISTS "service_role_full_access_settings" ON company_settings;
      CREATE POLICY "service_role_full_access_settings" ON company_settings
        FOR ALL TO public
        USING (current_user IN ('postgres', 'service_role'))
        WITH CHECK (current_user IN ('postgres', 'service_role'));

      DROP POLICY IF EXISTS "service_role_full_access_audit_logs" ON audit_logs;
      CREATE POLICY "service_role_full_access_audit_logs" ON audit_logs
        FOR ALL TO public
        USING (current_user IN ('postgres', 'service_role'))
        WITH CHECK (current_user IN ('postgres', 'service_role'));

      DROP POLICY IF EXISTS "service_role_full_access_cash_closings" ON cash_closings;
      CREATE POLICY "service_role_full_access_cash_closings" ON cash_closings
        FOR ALL TO public
        USING (current_user IN ('postgres', 'service_role'))
        WITH CHECK (current_user IN ('postgres', 'service_role'));
    `);
    return true;
  } catch (err) {
    console.error('Erro ao verificar/criar tabelas no PostgreSQL:', err);
    return false;
  } finally {
    client.release();
  }
}

/**
 * Verifica o status de ativação do Row-Level Security (RLS) nas tabelas públicas.
 */
export async function checkRlsStatus(): Promise<{ enabled: boolean; securedTables: string[]; totalTables: number }> {
  if (!pool) return { enabled: false, securedTables: [], totalTables: 0 };
  try {
    const client = await pool.connect();
    try {
      const res = await client.query(`
        SELECT tablename, rowsecurity 
        FROM pg_tables 
        WHERE schemaname = 'public'
      `);
      const securedTables = res.rows.filter((r) => r.rowsecurity === true).map((r) => r.tablename);
      const totalTables = res.rows.length;
      return {
        enabled: totalTables > 0 && securedTables.length === totalTables,
        securedTables,
        totalTables,
      };
    } finally {
      client.release();
    }
  } catch (err) {
    console.warn('Erro ao consultar status do RLS:', err);
    return { enabled: false, securedTables: [], totalTables: 0 };
  }
}

