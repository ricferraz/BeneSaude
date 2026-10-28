import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema';
import dotenv from 'dotenv';

dotenv.config({ path: ['.env', '.env.local', '.env.example'] });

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

export function initializePool(url: string) {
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

  const isRemote =
    process.env.PGSSL === 'true' ||
    databaseUrl.includes('sslmode=require') ||
    databaseUrl.includes('supabase.co') ||
    databaseUrl.includes('neon.tech') ||
    (!databaseUrl.includes('localhost') && !databaseUrl.includes('127.0.0.1'));

  try {
    pool = new Pool({
      connectionString: databaseUrl,
      ssl: isRemote ? { rejectUnauthorized: false } : undefined,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 7000,
    });

    pool.on('error', (err) => {
      console.warn('Alerta no pool do PostgreSQL:', err.message);
    });

    dbInstance = drizzle(pool, { schema });
  } catch (err) {
    console.warn('Falha ao inicializar conexão com PostgreSQL:', err);
  }
}

// Inicialização inicial com o .env carregado
if (isDatabaseConfigured) {
  initializePool(databaseUrl);
}

export const getDb = () => dbInstance;
export const getPool = () => pool;

export function getCurrentDbConfig() {
  return {
    host: process.env.PGHOST || (databaseUrl ? new URL(databaseUrl.replace(/^postgresql:\/\//, 'http://')).hostname : ''),
    port: process.env.PGPORT || (databaseUrl ? new URL(databaseUrl.replace(/^postgresql:\/\//, 'http://')).port || '5432' : '5432'),
    user: process.env.PGUSER || (databaseUrl ? new URL(databaseUrl.replace(/^postgresql:\/\//, 'http://')).username : 'postgres'),
    database: process.env.PGDATABASE || (databaseUrl ? new URL(databaseUrl.replace(/^postgresql:\/\//, 'http://')).pathname.replace(/^\//, '') : 'benesaude'),
    hasPassword: Boolean(process.env.PGPASSWORD || (databaseUrl && new URL(databaseUrl.replace(/^postgresql:\/\//, 'http://')).password)),
    ssl: process.env.PGSSL === 'true' || Boolean(databaseUrl && databaseUrl.includes('sslmode=require')),
    databaseUrlMasked: databaseUrl ? databaseUrl.replace(/:([^@]+)@/, ':*****@') : '',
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
        client_code VARCHAR(32) NOT NULL,
        name TEXT NOT NULL,
        cpf VARCHAR(25) NOT NULL,
        rg VARCHAR(25) DEFAULT '',
        birth_date VARCHAR(15) NOT NULL,
        email TEXT NOT NULL,
        phone VARCHAR(30) NOT NULL,
        address JSONB NOT NULL,
        plan_id VARCHAR(64) NOT NULL,
        due_day INTEGER NOT NULL DEFAULT 10,
        status VARCHAR(20) NOT NULL DEFAULT 'active',
        card_number VARCHAR(40) NOT NULL,
        created_at VARCHAR(30) NOT NULL
      );

      CREATE TABLE IF NOT EXISTS dependents (
        id VARCHAR(64) PRIMARY KEY,
        client_id VARCHAR(64) NOT NULL,
        name TEXT NOT NULL,
        cpf VARCHAR(25) NOT NULL,
        relationship VARCHAR(30) NOT NULL,
        birth_date VARCHAR(15) NOT NULL,
        card_number VARCHAR(40) NOT NULL,
        created_at VARCHAR(30) NOT NULL,
        is_exempt BOOLEAN DEFAULT FALSE,
        exemption_reason TEXT
      );

      CREATE TABLE IF NOT EXISTS invoices (
        id VARCHAR(64) PRIMARY KEY,
        boleto_code VARCHAR(32) NOT NULL,
        client_id VARCHAR(64) NOT NULL,
        client_name TEXT NOT NULL,
        client_cpf VARCHAR(25) NOT NULL,
        client_phone VARCHAR(30) NOT NULL,
        reference_month VARCHAR(25) NOT NULL,
        due_date VARCHAR(15) NOT NULL,
        base_amount DOUBLE PRECISION NOT NULL,
        dependents_count INTEGER NOT NULL DEFAULT 0,
        chargeable_dependents_count INTEGER DEFAULT 0,
        exempt_dependents_count INTEGER DEFAULT 0,
        dependents_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
        total_amount DOUBLE PRECISION NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'pending',
        payment_method VARCHAR(30),
        paid_at VARCHAR(35),
        pix_code TEXT,
        guide_id VARCHAR(64),
        received_by_user_id VARCHAR(64),
        received_by_user_name TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS medical_guides (
        id VARCHAR(64) PRIMARY KEY,
        guide_number VARCHAR(32) NOT NULL UNIQUE,
        client_id VARCHAR(64) NOT NULL,
        client_name TEXT NOT NULL,
        patient_name TEXT NOT NULL,
        patient_role VARCHAR(20) NOT NULL DEFAULT 'Titular',
        patient_cpf VARCHAR(25) NOT NULL,
        card_number VARCHAR(40) NOT NULL,
        is_member BOOLEAN NOT NULL DEFAULT TRUE,
        partner_id VARCHAR(64) NOT NULL,
        partner_name TEXT NOT NULL,
        partner_address TEXT,
        partner_phone VARCHAR(30),
        specialty_id VARCHAR(64) NOT NULL,
        specialty_name TEXT NOT NULL,
        category VARCHAR(30) NOT NULL DEFAULT 'consultation',
        cost_price DOUBLE PRECISION NOT NULL DEFAULT 0,
        private_price DOUBLE PRECISION NOT NULL DEFAULT 0,
        charged_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
        savings DOUBLE PRECISION NOT NULL DEFAULT 0,
        invoice_id VARCHAR(64),
        payment_status VARCHAR(20) NOT NULL DEFAULT 'pending',
        payment_method VARCHAR(30),
        issued_at VARCHAR(35) NOT NULL,
        valid_until VARCHAR(35) NOT NULL,
        has_overdue_alert BOOLEAN DEFAULT FALSE,
        authorized_by_user_id VARCHAR(64),
        authorized_by_user_name TEXT,
        authorized_at VARCHAR(35),
        override_justification TEXT,
        received_by_user_id VARCHAR(64),
        received_by_user_name TEXT,
        paid_at VARCHAR(35),
        status VARCHAR(20) NOT NULL DEFAULT 'active',
        notes TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS benefit_usages (
        id VARCHAR(64) PRIMARY KEY,
        client_id VARCHAR(64) NOT NULL,
        client_name TEXT NOT NULL,
        patient_name TEXT NOT NULL,
        patient_role VARCHAR(20) NOT NULL DEFAULT 'Titular',
        partner_name TEXT NOT NULL,
        category VARCHAR(30) NOT NULL,
        service_name TEXT NOT NULL,
        date VARCHAR(15) NOT NULL,
        standard_price DOUBLE PRECISION NOT NULL,
        benefit_price DOUBLE PRECISION NOT NULL,
        savings DOUBLE PRECISION NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      -- Migrações seguras para tabelas existentes
      ALTER TABLE clients ADD COLUMN IF NOT EXISTS client_type VARCHAR(20) DEFAULT 'conveniado';
      ALTER TABLE clients ADD COLUMN IF NOT EXISTS membership_date VARCHAR(30);
      ALTER TABLE partners ADD COLUMN IF NOT EXISTS specialties JSONB DEFAULT '[]';
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS guide_id VARCHAR(64);
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS received_by_user_id VARCHAR(64);
      ALTER TABLE invoices ADD COLUMN IF NOT EXISTS received_by_user_name TEXT;

      CREATE INDEX IF NOT EXISTS idx_clients_cpf ON clients (cpf);
      CREATE INDEX IF NOT EXISTS idx_clients_code ON clients (client_code);
      CREATE INDEX IF NOT EXISTS idx_invoices_client ON invoices (client_id);
      CREATE INDEX IF NOT EXISTS idx_invoices_boleto ON invoices (boleto_code);
      CREATE INDEX IF NOT EXISTS idx_dependents_client ON dependents (client_id);
      CREATE INDEX IF NOT EXISTS idx_guides_number ON medical_guides (guide_number);
      CREATE INDEX IF NOT EXISTS idx_guides_client ON medical_guides (client_id);
      CREATE INDEX IF NOT EXISTS idx_users_username ON users (username);
    `);
    return true;
  } catch (err) {
    console.error('Erro ao verificar/criar tabelas no PostgreSQL:', err);
    return false;
  } finally {
    client.release();
  }
}
