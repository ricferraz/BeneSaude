import {
  CompanySettings,
  Plan,
  Partner,
  Client,
  Dependent,
  Invoice,
  BenefitUsage,
  User,
  MedicalGuide,
} from '../types';

export interface DatabaseDumpData {
  settings?: CompanySettings;
  plans?: Plan[];
  partners?: Partner[];
  clients?: Client[];
  dependents?: Dependent[];
  invoices?: Invoice[];
  usages?: BenefitUsage[];
  users?: User[];
  guides?: MedicalGuide[];
  generatedAt?: string;
  sourceHost?: string;
  databaseName?: string;
}

function escapeSqlString(str: string): string {
  return str.replace(/'/g, "''");
}

function sqlVal(val: any): string {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (typeof val === 'number') return isNaN(val) ? '0' : String(val);
  if (typeof val === 'object') {
    return `'${escapeSqlString(JSON.stringify(val))}'::jsonb`;
  }
  return `'${escapeSqlString(String(val))}'`;
}

/**
 * Gera um script SQL completo e executável (DDL + DML) com todos os dados
 * para restauração direta em qualquer instância PostgreSQL (local ou em nuvem).
 */
export function generateSqlDump(data: DatabaseDumpData): string {
  const timestamp = data.generatedAt || new Date().toISOString();
  const host = data.sourceHost || 'Cloud PostgreSQL (Host em Nuvem)';
  const dbName = data.databaseName || 'benesaude';

  // Coleta dependentes planos se vierem aninhados nos clientes
  const allDependents: Dependent[] = [...(data.dependents || [])];
  if (allDependents.length === 0 && data.clients) {
    data.clients.forEach((c) => {
      if (c.dependents && c.dependents.length > 0) {
        c.dependents.forEach((d) => {
          if (!allDependents.some((existing) => existing.id === d.id)) {
            allDependents.push({ ...d, clientId: c.id });
          }
        });
      }
    });
  }

  const lines: string[] = [];

  // Cabeçalho do Dump
  lines.push('-- ============================================================================');
  lines.push('-- BeneSaúde Benefícios - PostgreSQL Database Dump');
  lines.push(`-- Gerado em: ${timestamp}`);
  lines.push(`-- Host de Origem: ${host}`);
  lines.push(`-- Banco Alvo: ${dbName}`);
  lines.push('-- Compatibilidade: PostgreSQL 12, 13, 14, 15, 16, 17+');
  lines.push('-- ============================================================================');
  lines.push('');
  lines.push('SET statement_timeout = 0;');
  lines.push('SET lock_timeout = 0;');
  lines.push("SET client_encoding = 'UTF8';");
  lines.push('SET standard_conforming_strings = on;');
  lines.push('SET check_function_bodies = false;');
  lines.push('SET client_min_messages = warning;');
  lines.push('SET row_security = off;');
  lines.push('');

  // 1. DDL DE CRIAÇÃO DAS TABELAS
  lines.push('-- ----------------------------------------------------------------------------');
  lines.push('-- 1. ESTRUTURA DO BANCO (DDL)');
  lines.push('-- ----------------------------------------------------------------------------');
  lines.push('');

  lines.push(`CREATE TABLE IF NOT EXISTS company_settings (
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
);`);
  lines.push('');

  lines.push(`CREATE TABLE IF NOT EXISTS plans (
  id VARCHAR(64) PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  base_price DOUBLE PRECISION NOT NULL,
  price_per_dependent DOUBLE PRECISION NOT NULL DEFAULT 0,
  included_dependents_count INTEGER NOT NULL DEFAULT 999,
  popular BOOLEAN DEFAULT FALSE,
  active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);`);
  lines.push('');

  lines.push(`CREATE TABLE IF NOT EXISTS users (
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
);`);
  lines.push('');

  lines.push(`CREATE TABLE IF NOT EXISTS partners (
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
  portal_access_enabled BOOLEAN DEFAULT FALSE,
  portal_username VARCHAR(64),
  portal_password_hash TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);`);
  lines.push('');

  lines.push(`CREATE TABLE IF NOT EXISTS clients (
  id VARCHAR(64) PRIMARY KEY,
  client_code VARCHAR(64) NOT NULL,
  client_type VARCHAR(32) DEFAULT 'conveniado',
  membership_date VARCHAR(40),
  cancelled_at VARCHAR(40),
  reactivated_at VARCHAR(40),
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
);`);
  lines.push('');

  lines.push(`CREATE TABLE IF NOT EXISTS dependents (
  id VARCHAR(64) PRIMARY KEY,
  client_id VARCHAR(64) NOT NULL,
  name TEXT NOT NULL,
  cpf VARCHAR(32) NOT NULL,
  relationship VARCHAR(50) NOT NULL,
  birth_date VARCHAR(35) NOT NULL,
  card_number VARCHAR(64) NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  is_exempt BOOLEAN DEFAULT TRUE,
  exemption_reason TEXT,
  is_pcd BOOLEAN DEFAULT FALSE,
  promoted_to_client_id VARCHAR(64)
);`);
  lines.push('');

  lines.push(`CREATE TABLE IF NOT EXISTS invoices (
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
);`);
  lines.push('');

  lines.push(`CREATE TABLE IF NOT EXISTS medical_guides (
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
);`);
  lines.push('');

  lines.push(`CREATE TABLE IF NOT EXISTS benefit_usages (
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
);`);
  lines.push('');

  // Índices
  lines.push('-- Índices de Performance');
  lines.push('CREATE INDEX IF NOT EXISTS idx_clients_cpf ON clients (cpf);');
  lines.push('CREATE INDEX IF NOT EXISTS idx_clients_code ON clients (client_code);');
  lines.push('CREATE INDEX IF NOT EXISTS idx_invoices_client ON invoices (client_id);');
  lines.push('CREATE INDEX IF NOT EXISTS idx_invoices_boleto ON invoices (boleto_code);');
  lines.push('CREATE INDEX IF NOT EXISTS idx_dependents_client ON dependents (client_id);');
  lines.push('CREATE INDEX IF NOT EXISTS idx_guides_number ON medical_guides (guide_number);');
  lines.push('CREATE INDEX IF NOT EXISTS idx_guides_client ON medical_guides (client_id);');
  lines.push('CREATE INDEX IF NOT EXISTS idx_users_username ON users (username);');
  lines.push('');

  // 2. DML (INSERÇÃO DOS DADOS)
  lines.push('-- ----------------------------------------------------------------------------');
  lines.push('-- 2. DADOS DAS TABELAS (DML)');
  lines.push('-- ----------------------------------------------------------------------------');
  lines.push('');

  // Company Settings
  if (data.settings) {
    const s = data.settings;
    lines.push('-- Tabela: company_settings');
    lines.push(`INSERT INTO company_settings (id, system_name, app_short_name, company_name, trade_name, cnpj, phone, whatsapp, email, pix_key_type, pix_key, address, logo_url, app_icon_url, app_icons, whatsapp_billing_template)
VALUES ('default', ${sqlVal(s.systemName)}, ${sqlVal(s.appShortName || '')}, ${sqlVal(s.companyName)}, ${sqlVal(s.tradeName || s.systemName)}, ${sqlVal(s.cnpj)}, ${sqlVal(s.phone)}, ${sqlVal(s.whatsapp)}, ${sqlVal(s.email)}, ${sqlVal(s.pixKeyType || 'email')}, ${sqlVal(s.pixKey)}, ${sqlVal(s.address)}, ${sqlVal(s.logoUrl || '')}, ${sqlVal(s.appIconUrl || '')}, ${sqlVal(s.appIcons || null)}, ${sqlVal(s.whatsappBillingTemplate || '')})
ON CONFLICT (id) DO UPDATE SET
  system_name = EXCLUDED.system_name,
  app_short_name = EXCLUDED.app_short_name,
  company_name = EXCLUDED.company_name,
  trade_name = EXCLUDED.trade_name,
  cnpj = EXCLUDED.cnpj,
  phone = EXCLUDED.phone,
  whatsapp = EXCLUDED.whatsapp,
  email = EXCLUDED.email,
  pix_key_type = EXCLUDED.pix_key_type,
  pix_key = EXCLUDED.pix_key,
  address = EXCLUDED.address,
  logo_url = EXCLUDED.logo_url,
  app_icon_url = EXCLUDED.app_icon_url,
  app_icons = EXCLUDED.app_icons,
  whatsapp_billing_template = EXCLUDED.whatsapp_billing_template,
  updated_at = NOW();`);
    lines.push('');
  }

  // Plans
  if (data.plans && data.plans.length > 0) {
    lines.push(`-- Tabela: plans (${data.plans.length} registros)`);
    data.plans.forEach((p) => {
      lines.push(`INSERT INTO plans (id, name, description, base_price, price_per_dependent, included_dependents_count, popular, active)
VALUES (${sqlVal(p.id)}, ${sqlVal(p.name)}, ${sqlVal(p.description || '')}, ${sqlVal(p.basePrice)}, ${sqlVal(p.pricePerDependent || 0)}, ${sqlVal(p.includedDependentsCount ?? 999)}, ${sqlVal(p.popular ?? false)}, ${sqlVal(p.active ?? true)})
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  base_price = EXCLUDED.base_price,
  price_per_dependent = EXCLUDED.price_per_dependent,
  included_dependents_count = EXCLUDED.included_dependents_count,
  popular = EXCLUDED.popular,
  active = EXCLUDED.active;`);
    });
    lines.push('');
  }

  // Users
  if (data.users && data.users.length > 0) {
    lines.push(`-- Tabela: users (${data.users.length} registros)`);
    data.users.forEach((u) => {
      lines.push(`INSERT INTO users (id, name, username, password, role, email, phone, active, avatar_url, permissions, last_login_at)
VALUES (${sqlVal(u.id)}, ${sqlVal(u.name)}, ${sqlVal(u.username)}, ${sqlVal(u.password || '123456')}, ${sqlVal(u.role)}, ${sqlVal(u.email || '')}, ${sqlVal(u.phone || '')}, ${sqlVal(u.active ?? true)}, ${sqlVal(u.avatarUrl || '')}, ${sqlVal(u.permissions)}, ${sqlVal(u.lastLoginAt || null)})
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  username = EXCLUDED.username,
  password = EXCLUDED.password,
  role = EXCLUDED.role,
  email = EXCLUDED.email,
  phone = EXCLUDED.phone,
  active = EXCLUDED.active,
  avatar_url = EXCLUDED.avatar_url,
  permissions = EXCLUDED.permissions;`);
    });
    lines.push('');
  }

  // Partners
  if (data.partners && data.partners.length > 0) {
    lines.push(`-- Tabela: partners (${data.partners.length} registros)`);
    data.partners.forEach((p: any) => {
      lines.push(`INSERT INTO partners (id, name, category, discount_percentage, phone, email, address, city, notes, active, specialties, portal_access_enabled, portal_username, portal_password_hash)
VALUES (${sqlVal(p.id)}, ${sqlVal(p.name)}, ${sqlVal(p.category)}, ${sqlVal(p.discountPercentage)}, ${sqlVal(p.phone || '')}, ${sqlVal(p.email || '')}, ${sqlVal(p.address)}, ${sqlVal(p.city)}, ${sqlVal(p.notes || '')}, ${sqlVal(p.active ?? true)}, ${sqlVal(p.specialties || [])}, ${sqlVal(p.portalAccessEnabled ?? false)}, ${sqlVal(p.portalUsername || null)}, ${sqlVal(p.portalPasswordHash || null)})
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  discount_percentage = EXCLUDED.discount_percentage,
  phone = EXCLUDED.phone,
  email = EXCLUDED.email,
  address = EXCLUDED.address,
  city = EXCLUDED.city,
  notes = EXCLUDED.notes,
  active = EXCLUDED.active,
  specialties = EXCLUDED.specialties,
  portal_access_enabled = EXCLUDED.portal_access_enabled,
  portal_username = EXCLUDED.portal_username,
  portal_password_hash = COALESCE(EXCLUDED.portal_password_hash, partners.portal_password_hash);`);
    });
    lines.push('');
  }

  // Clients
  if (data.clients && data.clients.length > 0) {
    lines.push(`-- Tabela: clients (${data.clients.length} registros)`);
    data.clients.forEach((c) => {
      lines.push(`INSERT INTO clients (id, client_code, client_type, membership_date, cancelled_at, reactivated_at, name, cpf, rg, birth_date, email, phone, address, plan_id, due_day, status, card_number, created_at)
VALUES (${sqlVal(c.id)}, ${sqlVal(c.clientCode || c.id.slice(0, 6))}, ${sqlVal(c.clientType || 'conveniado')}, ${sqlVal(c.membershipDate || null)}, ${sqlVal(c.cancelledAt || null)}, ${sqlVal(c.reactivatedAt || null)}, ${sqlVal(c.name)}, ${sqlVal(c.cpf)}, ${sqlVal(c.rg || '')}, ${sqlVal(c.birthDate)}, ${sqlVal(c.email)}, ${sqlVal(c.phone)}, ${sqlVal(c.address)}, ${sqlVal(c.planId || '')}, ${sqlVal(c.dueDay || 10)}, ${sqlVal(c.status || 'active')}, ${sqlVal(c.cardNumber || '')}, ${sqlVal(c.createdAt || timestamp)})
ON CONFLICT (id) DO UPDATE SET
  client_code = EXCLUDED.client_code,
  client_type = EXCLUDED.client_type,
  membership_date = EXCLUDED.membership_date,
  cancelled_at = EXCLUDED.cancelled_at,
  reactivated_at = EXCLUDED.reactivated_at,
  name = EXCLUDED.name,
  cpf = EXCLUDED.cpf,
  rg = EXCLUDED.rg,
  birth_date = EXCLUDED.birth_date,
  email = EXCLUDED.email,
  phone = EXCLUDED.phone,
  address = EXCLUDED.address,
  plan_id = EXCLUDED.plan_id,
  due_day = EXCLUDED.due_day,
  status = EXCLUDED.status,
  card_number = EXCLUDED.card_number;`);
    });
    lines.push('');
  }

  // Dependents
  if (allDependents.length > 0) {
    lines.push(`-- Tabela: dependents (${allDependents.length} registros)`);
    allDependents.forEach((d) => {
      lines.push(`INSERT INTO dependents (id, client_id, name, cpf, relationship, birth_date, card_number, created_at, is_exempt, exemption_reason, is_pcd, promoted_to_client_id)
VALUES (${sqlVal(d.id)}, ${sqlVal(d.clientId)}, ${sqlVal(d.name)}, ${sqlVal(d.cpf)}, ${sqlVal(d.relationship)}, ${sqlVal(d.birthDate)}, ${sqlVal(d.cardNumber || '')}, ${sqlVal(d.createdAt || timestamp)}, ${sqlVal(d.isExempt ?? true)}, ${sqlVal(d.exemptionReason || null)}, ${sqlVal(d.isPcd ?? false)}, ${sqlVal(d.promotedToClientId || null)})
ON CONFLICT (id) DO UPDATE SET
  client_id = EXCLUDED.client_id,
  name = EXCLUDED.name,
  cpf = EXCLUDED.cpf,
  relationship = EXCLUDED.relationship,
  birth_date = EXCLUDED.birth_date,
  card_number = EXCLUDED.card_number,
  is_exempt = EXCLUDED.is_exempt,
  exemption_reason = EXCLUDED.exemption_reason,
  is_pcd = EXCLUDED.is_pcd,
  promoted_to_client_id = EXCLUDED.promoted_to_client_id;`);
    });
    lines.push('');
  }

  // Invoices
  if (data.invoices && data.invoices.length > 0) {
    lines.push(`-- Tabela: invoices (${data.invoices.length} registros)`);
    data.invoices.forEach((inv) => {
      lines.push(`INSERT INTO invoices (id, boleto_code, client_id, client_name, client_cpf, client_phone, reference_month, due_date, base_amount, dependents_count, chargeable_dependents_count, exempt_dependents_count, dependents_amount, total_amount, status, payment_method, paid_at, pix_code, guide_id, received_by_user_id, received_by_user_name)
VALUES (${sqlVal(inv.id)}, ${sqlVal(inv.boletoCode)}, ${sqlVal(inv.clientId)}, ${sqlVal(inv.clientName)}, ${sqlVal(inv.clientCpf || '')}, ${sqlVal(inv.clientPhone || '')}, ${sqlVal(inv.referenceMonth)}, ${sqlVal(inv.dueDate)}, ${sqlVal(inv.baseAmount)}, ${sqlVal(inv.dependentsCount || 0)}, ${sqlVal(inv.chargeableDependentsCount || 0)}, ${sqlVal(inv.exemptDependentsCount || 0)}, ${sqlVal(inv.dependentsAmount || 0)}, ${sqlVal(inv.totalAmount)}, ${sqlVal(inv.status)}, ${sqlVal(inv.paymentMethod || null)}, ${sqlVal(inv.paidAt || null)}, ${sqlVal(inv.pixCode || null)}, ${sqlVal(inv.guideId || null)}, ${sqlVal(inv.receivedByUserId || null)}, ${sqlVal(inv.receivedByUserName || null)})
ON CONFLICT (id) DO UPDATE SET
  status = EXCLUDED.status,
  payment_method = EXCLUDED.payment_method,
  paid_at = EXCLUDED.paid_at,
  pix_code = EXCLUDED.pix_code,
  guide_id = EXCLUDED.guide_id,
  received_by_user_id = EXCLUDED.received_by_user_id,
  received_by_user_name = EXCLUDED.received_by_user_name;`);
    });
    lines.push('');
  }

  // Medical Guides
  if (data.guides && data.guides.length > 0) {
    lines.push(`-- Tabela: medical_guides (${data.guides.length} registros)`);
    data.guides.forEach((g) => {
      lines.push(`INSERT INTO medical_guides (id, guide_number, client_id, client_name, patient_name, patient_role, patient_cpf, card_number, is_member, partner_id, partner_name, partner_address, partner_phone, specialty_id, specialty_name, category, cost_price, private_price, charged_amount, savings, items, invoice_id, payment_status, payment_method, issued_at, valid_until, has_overdue_alert, authorized_by_user_id, authorized_by_user_name, authorized_at, override_justification, received_by_user_id, received_by_user_name, paid_at, status, notes)
VALUES (${sqlVal(g.id)}, ${sqlVal(g.guideNumber)}, ${sqlVal(g.clientId)}, ${sqlVal(g.clientName)}, ${sqlVal(g.patientName)}, ${sqlVal(g.patientRole || 'Titular')}, ${sqlVal(g.patientCpf || '')}, ${sqlVal(g.cardNumber || '')}, ${sqlVal(g.isMember ?? true)}, ${sqlVal(g.partnerId)}, ${sqlVal(g.partnerName)}, ${sqlVal(g.partnerAddress || '')}, ${sqlVal(g.partnerPhone || '')}, ${sqlVal(g.specialtyId)}, ${sqlVal(g.specialtyName)}, ${sqlVal(g.category || 'consultation')}, ${sqlVal(g.costPrice || 0)}, ${sqlVal(g.privatePrice || 0)}, ${sqlVal(g.chargedAmount || 0)}, ${sqlVal(g.savings || 0)}, ${sqlVal(g.items || [])}, ${sqlVal(g.invoiceId || null)}, ${sqlVal(g.paymentStatus || 'pending')}, ${sqlVal(g.paymentMethod || null)}, ${sqlVal(g.issuedAt)}, ${sqlVal(g.validUntil)}, ${sqlVal(g.hasOverdueAlert ?? false)}, ${sqlVal(g.authorizedByUserId || null)}, ${sqlVal(g.authorizedByUserName || null)}, ${sqlVal(g.authorizedAt || null)}, ${sqlVal(g.overrideJustification || null)}, ${sqlVal(g.receivedByUserId || null)}, ${sqlVal(g.receivedByUserName || null)}, ${sqlVal(g.paidAt || null)}, ${sqlVal(g.status || 'active')}, ${sqlVal(g.notes || null)})
ON CONFLICT (id) DO UPDATE SET
  payment_status = EXCLUDED.payment_status,
  payment_method = EXCLUDED.payment_method,
  paid_at = EXCLUDED.paid_at,
  received_by_user_id = EXCLUDED.received_by_user_id,
  received_by_user_name = EXCLUDED.received_by_user_name,
  status = EXCLUDED.status;`);
    });
    lines.push('');
  }

  // Benefit Usages
  if (data.usages && data.usages.length > 0) {
    lines.push(`-- Tabela: benefit_usages (${data.usages.length} registros)`);
    data.usages.forEach((u) => {
      lines.push(`INSERT INTO benefit_usages (id, client_id, client_name, patient_name, patient_role, partner_name, category, service_name, date, standard_price, benefit_price, savings)
VALUES (${sqlVal(u.id)}, ${sqlVal(u.clientId)}, ${sqlVal(u.clientName)}, ${sqlVal(u.patientName)}, ${sqlVal(u.patientRole || 'Titular')}, ${sqlVal(u.partnerName)}, ${sqlVal(u.category)}, ${sqlVal(u.serviceName)}, ${sqlVal(u.date)}, ${sqlVal(u.standardPrice)}, ${sqlVal(u.benefitPrice)}, ${sqlVal(u.savings)})
ON CONFLICT (id) DO NOTHING;`);
    });
    lines.push('');
  }

  // Rodapé e instruções de restauração local
  lines.push('-- ============================================================================');
  lines.push('-- RESUMO DO DUMP:');
  lines.push(`-- • Clientes: ${data.clients?.length || 0}`);
  lines.push(`-- • Dependentes: ${allDependents.length}`);
  lines.push(`-- • Faturas / Cobranças: ${data.invoices?.length || 0}`);
  lines.push(`-- • Guias Médicas: ${data.guides?.length || 0}`);
  lines.push(`-- • Parceiros Credenciados: ${data.partners?.length || 0}`);
  lines.push(`-- • Planos: ${data.plans?.length || 0}`);
  lines.push(`-- • Usuários: ${data.users?.length || 0}`);
  lines.push('-- ============================================================================');
  lines.push('-- INSTRUÇÕES DE RESTAURAÇÃO NO SEU COMPUTADOR LOCAL:');
  lines.push('-- 1. Abra o Terminal / CMD no seu PC');
  lines.push(`-- 2. Crie o banco se ainda não existir: createdb -U postgres ${dbName}`);
  lines.push(`-- 3. Execute o comando: psql -h localhost -U postgres -d ${dbName} -f <arquivo_do_dump>.sql`);
  lines.push('-- ============================================================================');
  lines.push('');

  return lines.join('\n');
}

/**
 * Gera um backup estruturado em JSON com todos os dados do sistema
 */
export function generateJsonDump(data: DatabaseDumpData): string {
  const timestamp = data.generatedAt || new Date().toISOString();
  return JSON.stringify(
    {
      app: 'BeneSaúde Benefícios & Saúde Familiar',
      version: '2.0.0',
      exportedAt: timestamp,
      sourceHost: data.sourceHost || 'Cloud PostgreSQL',
      tables: {
        settings: data.settings,
        plans: data.plans || [],
        partners: data.partners || [],
        clients: data.clients || [],
        dependents: data.dependents || [],
        invoices: data.invoices || [],
        guides: data.guides || [],
        usages: data.usages || [],
        users: data.users || [],
      },
      counts: {
        plans: data.plans?.length || 0,
        partners: data.partners?.length || 0,
        clients: data.clients?.length || 0,
        dependents: data.dependents?.length || 0,
        invoices: data.invoices?.length || 0,
        guides: data.guides?.length || 0,
        usages: data.usages?.length || 0,
        users: data.users?.length || 0,
      },
    },
    null,
    2
  );
}
