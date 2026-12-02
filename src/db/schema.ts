import {
  pgTable,
  text,
  varchar,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  jsonb,
} from 'drizzle-orm/pg-core';
import { Address, AppBrandIcons, PartnerSpecialtyPrice, UserPermissions, MedicalGuideItem, CashReceiptItem } from '../types';

/**
 * Usuários e Permissões de Acesso (RBAC)
 */
export const usersTable = pgTable('users', {
  id: varchar('id', { length: 64 }).primaryKey(),
  name: text('name').notNull(),
  username: varchar('username', { length: 64 }).notNull().unique(),
  password: text('password').notNull(),
  role: varchar('role', { length: 20 }).notNull().default('attendant'),
  email: text('email'),
  phone: varchar('phone', { length: 30 }),
  active: boolean('active').default(true),
  avatarUrl: text('avatar_url').default(''),
  permissions: jsonb('permissions').$type<UserPermissions>().notNull(),
  lastLoginAt: varchar('last_login_at', { length: 30 }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

/**
 * Configurações da Empresa e Dados Oficiais do Pix
 */
export const companySettingsTable = pgTable('company_settings', {
  id: varchar('id', { length: 64 }).primaryKey().default('default'),
  systemName: text('system_name').notNull().default('BeneSaúde Card'),
  appShortName: varchar('app_short_name', { length: 40 }).default(''),
  companyName: text('company_name').notNull(),
  tradeName: text('trade_name'),
  cnpj: varchar('cnpj', { length: 25 }).notNull(),
  phone: varchar('phone', { length: 30 }).notNull(),
  whatsapp: varchar('whatsapp', { length: 30 }).notNull(),
  email: text('email').notNull(),
  pixKeyType: varchar('pix_key_type', { length: 20 }).default('email'),
  pixKey: text('pix_key').notNull(),
  address: jsonb('address').$type<Address>().notNull(),
  logoUrl: text('logo_url').default(''),
  appIconUrl: text('app_icon_url').default(''),
  appIcons: jsonb('app_icons').$type<AppBrandIcons | null>(),
  whatsappBillingTemplate: text('whatsapp_billing_template'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

/**
 * Planos de Benefícios
 */
export const plansTable = pgTable('plans', {
  id: varchar('id', { length: 64 }).primaryKey(),
  name: text('name').notNull(),
  description: text('description').default(''),
  basePrice: doublePrecision('base_price').notNull(),
  pricePerDependent: doublePrecision('price_per_dependent').notNull(),
  includedDependentsCount: integer('included_dependents_count').notNull().default(0),
  popular: boolean('popular').default(false),
  active: boolean('active').default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

/**
 * Parceiros Credenciados (Clínicas, Médicos, Hospitais, Farmácias)
 * com tabela de múltiplas especialidades (Custo, Particular e Conveniado)
 */
export const partnersTable = pgTable('partners', {
  id: varchar('id', { length: 64 }).primaryKey(),
  name: text('name').notNull(),
  category: varchar('category', { length: 30 }).notNull(),
  discountPercentage: doublePrecision('discount_percentage').notNull(),
  phone: varchar('phone', { length: 30 }),
  email: text('email'),
  address: text('address').notNull(),
  city: text('city').notNull(),
  notes: text('notes'),
  active: boolean('active').default(true),
  specialties: jsonb('specialties').$type<PartnerSpecialtyPrice[]>().default([]),
  portalAccessEnabled: boolean('portal_access_enabled').default(false),
  portalUsername: varchar('portal_username', { length: 64 }),
  portalPasswordHash: text('portal_password_hash'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

/**
 * Clientes Titulares
 */
export const clientsTable = pgTable('clients', {
  id: varchar('id', { length: 64 }).primaryKey(),
  clientCode: varchar('client_code', { length: 64 }).notNull(),
  clientType: varchar('client_type', { length: 32 }).default('conveniado'),
  membershipDate: varchar('membership_date', { length: 40 }),
  cancelledAt: varchar('cancelled_at', { length: 40 }),
  reactivatedAt: varchar('reactivated_at', { length: 40 }),
  name: text('name').notNull(),
  cpf: varchar('cpf', { length: 32 }).notNull(),
  rg: varchar('rg', { length: 32 }).default(''),
  birthDate: varchar('birth_date', { length: 35 }).notNull(),
  email: text('email').notNull(),
  phone: varchar('phone', { length: 40 }).notNull(),
  address: jsonb('address').$type<Address>().notNull(),
  planId: varchar('plan_id', { length: 64 }).notNull(),
  dueDay: integer('due_day').notNull().default(10),
  status: varchar('status', { length: 32 }).notNull().default('active'),
  cardNumber: varchar('card_number', { length: 64 }).notNull(),
  createdAt: varchar('created_at', { length: 40 }).notNull(),
});

/**
 * Dependentes Vinculados aos Clientes
 */
export const dependentsTable = pgTable('dependents', {
  id: varchar('id', { length: 64 }).primaryKey(),
  clientId: varchar('client_id', { length: 64 }).notNull(),
  name: text('name').notNull(),
  cpf: varchar('cpf', { length: 32 }).notNull(),
  relationship: varchar('relationship', { length: 50 }).notNull(),
  birthDate: varchar('birth_date', { length: 35 }).notNull(),
  cardNumber: varchar('card_number', { length: 64 }).notNull(),
  createdAt: varchar('created_at', { length: 40 }).notNull(),
  isPcd: boolean('is_pcd').default(false),
  promotedToClientId: varchar('promoted_to_client_id', { length: 64 }),
  isExempt: boolean('is_exempt').default(true),
  exemptionReason: text('exemption_reason'),
});

/**
 * Faturas e Boletos com Registro de Auditoria do Recebimento
 */
export const invoicesTable = pgTable('invoices', {
  id: varchar('id', { length: 64 }).primaryKey(),
  boletoCode: varchar('boleto_code', { length: 64 }).notNull(),
  clientId: varchar('client_id', { length: 64 }).notNull(),
  clientName: text('client_name').notNull(),
  clientCpf: varchar('client_cpf', { length: 32 }).notNull(),
  clientPhone: varchar('client_phone', { length: 40 }).notNull(),
  referenceMonth: varchar('reference_month', { length: 100 }).notNull(),
  dueDate: varchar('due_date', { length: 35 }).notNull(),
  baseAmount: doublePrecision('base_amount').notNull(),
  dependentsCount: integer('dependents_count').notNull().default(0),
  chargeableDependentsCount: integer('chargeable_dependents_count').default(0),
  exemptDependentsCount: integer('exempt_dependents_count').default(0),
  dependentsAmount: doublePrecision('dependents_amount').notNull().default(0),
  totalAmount: doublePrecision('total_amount').notNull(),
  status: varchar('status', { length: 32 }).notNull().default('pending'),
  paymentMethod: varchar('payment_method', { length: 40 }),
  paidAt: varchar('paid_at', { length: 50 }),
  pixCode: text('pix_code'),
  guideId: varchar('guide_id', { length: 64 }),
  receivedByUserId: varchar('received_by_user_id', { length: 64 }),
  receivedByUserName: text('received_by_user_name'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

/**
 * Guias de Autorização de Atendimento Médico
 */
export const medicalGuidesTable = pgTable('medical_guides', {
  id: varchar('id', { length: 64 }).primaryKey(),
  guideNumber: varchar('guide_number', { length: 64 }).notNull().unique(),
  clientId: varchar('client_id', { length: 64 }).notNull(),
  clientName: text('client_name').notNull(),
  patientName: text('patient_name').notNull(),
  patientRole: varchar('patient_role', { length: 40 }).notNull().default('Titular'),
  patientCpf: varchar('patient_cpf', { length: 32 }).notNull(),
  cardNumber: varchar('card_number', { length: 64 }).notNull(),
  isMember: boolean('is_member').notNull().default(true),
  partnerId: varchar('partner_id', { length: 64 }).notNull(),
  partnerName: text('partner_name').notNull(),
  partnerAddress: text('partner_address'),
  partnerPhone: varchar('partner_phone', { length: 40 }),
  specialtyId: text('specialty_id').notNull(),
  specialtyName: text('specialty_name').notNull(),
  category: varchar('category', { length: 64 }).notNull().default('consultation'),
  costPrice: doublePrecision('cost_price').notNull().default(0),
  privatePrice: doublePrecision('private_price').notNull().default(0),
  chargedAmount: doublePrecision('charged_amount').notNull().default(0),
  savings: doublePrecision('savings').notNull().default(0),
  items: jsonb('items').$type<MedicalGuideItem[]>(),
  invoiceId: varchar('invoice_id', { length: 64 }),
  paymentStatus: varchar('payment_status', { length: 32 }).notNull().default('pending'),
  paymentMethod: varchar('payment_method', { length: 40 }),
  issuedAt: varchar('issued_at', { length: 50 }).notNull(),
  validUntil: varchar('valid_until', { length: 50 }).notNull(),
  hasOverdueAlert: boolean('has_overdue_alert').default(false),
  authorizedByUserId: varchar('authorized_by_user_id', { length: 64 }),
  authorizedByUserName: text('authorized_by_user_name'),
  authorizedAt: varchar('authorized_at', { length: 50 }),
  overrideJustification: text('override_justification'),
  receivedByUserId: varchar('received_by_user_id', { length: 64 }),
  receivedByUserName: text('received_by_user_name'),
  paidAt: varchar('paid_at', { length: 50 }),
  status: varchar('status', { length: 32 }).notNull().default('active'),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

/**
 * Histórico de Uso de Benefícios
 */
export const benefitUsagesTable = pgTable('benefit_usages', {
  id: varchar('id', { length: 64 }).primaryKey(),
  clientId: varchar('client_id', { length: 64 }).notNull(),
  clientName: text('client_name').notNull(),
  patientName: text('patient_name').notNull(),
  patientRole: varchar('patient_role', { length: 40 }).notNull().default('Titular'),
  partnerName: text('partner_name').notNull(),
  category: varchar('category', { length: 64 }).notNull(),
  serviceName: text('service_name').notNull(),
  date: varchar('date', { length: 35 }).notNull(),
  standardPrice: doublePrecision('standard_price').notNull(),
  benefitPrice: doublePrecision('benefit_price').notNull(),
  savings: doublePrecision('savings').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

/**
 * Logs de Auditoria de Movimentações do Sistema
 */
export const auditLogsTable = pgTable('audit_logs', {
  id: varchar('id', { length: 64 }).primaryKey(),
  createdAt: varchar('created_at', { length: 50 }).notNull(),
  createdAtIso: timestamp('created_at_iso', { withTimezone: true }).defaultNow().notNull(),
  actorUserId: varchar('actor_user_id', { length: 64 }).notNull(),
  actorName: text('actor_name').notNull(),
  actorUsername: varchar('actor_username', { length: 64 }).notNull(),
  actorRole: varchar('actor_role', { length: 40 }).notNull(),
  module: varchar('module', { length: 50 }).notNull(),
  action: varchar('action', { length: 50 }).notNull(),
  entityId: varchar('entity_id', { length: 64 }).notNull(),
  entityLabel: text('entity_label').notNull(),
  summary: text('summary').notNull(),
  ipAddress: varchar('ip_address', { length: 64 }),
  userAgent: text('user_agent'),
  beforeData: jsonb('before_data').$type<Record<string, any> | null>(),
  afterData: jsonb('after_data').$type<Record<string, any> | null>(),
  changedFields: jsonb('changed_fields').$type<string[]>().default([]),
});

/**
 * Fechamentos de Caixa Diário (Consolidado por Operador/Dia)
 */
export const cashClosingsTable = pgTable('cash_closings', {
  id: varchar('id', { length: 64 }).primaryKey(),
  closingDate: varchar('closing_date', { length: 35 }).notNull(),
  closingDateBR: varchar('closing_date_br', { length: 35 }).notNull(),
  operatorUserId: varchar('operator_user_id', { length: 64 }).notNull(),
  operatorName: text('operator_name').notNull(),
  operatorUsername: varchar('operator_username', { length: 64 }).notNull(),
  totalAmount: doublePrecision('total_amount').notNull().default(0),
  transactionsCount: integer('transactions_count').notNull().default(0),
  totalPix: doublePrecision('total_pix').notNull().default(0),
  totalCash: doublePrecision('total_cash').notNull().default(0),
  totalCreditCard: doublePrecision('total_credit_card').notNull().default(0),
  totalBoleto: doublePrecision('total_boleto').notNull().default(0),
  invoicesTotal: doublePrecision('invoices_total').notNull().default(0),
  guidesTotal: doublePrecision('guides_total').notNull().default(0),
  invoicesCount: integer('invoices_count').notNull().default(0),
  guidesCount: integer('guides_count').notNull().default(0),
  notes: text('notes').default(''),
  closedAt: varchar('closed_at', { length: 50 }).notNull(),
  closedAtIso: timestamp('closed_at_iso', { withTimezone: true }).defaultNow().notNull(),
  closedByUserId: varchar('closed_by_user_id', { length: 64 }).notNull(),
  closedByUserName: text('closed_by_user_name').notNull(),
  itemsSnapshot: jsonb('items_snapshot').$type<CashReceiptItem[]>().default([]),
});

