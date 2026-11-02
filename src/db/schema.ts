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
import { Address, PartnerSpecialtyPrice, UserPermissions, MedicalGuideItem } from '../types';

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
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

/**
 * Clientes Titulares
 */
export const clientsTable = pgTable('clients', {
  id: varchar('id', { length: 64 }).primaryKey(),
  clientCode: varchar('client_code', { length: 32 }).notNull(),
  clientType: varchar('client_type', { length: 20 }).default('conveniado'),
  membershipDate: varchar('membership_date', { length: 30 }),
  name: text('name').notNull(),
  cpf: varchar('cpf', { length: 25 }).notNull(),
  rg: varchar('rg', { length: 25 }).default(''),
  birthDate: varchar('birth_date', { length: 15 }).notNull(),
  email: text('email').notNull(),
  phone: varchar('phone', { length: 30 }).notNull(),
  address: jsonb('address').$type<Address>().notNull(),
  planId: varchar('plan_id', { length: 64 }).notNull(),
  dueDay: integer('due_day').notNull().default(10),
  status: varchar('status', { length: 20 }).notNull().default('active'),
  cardNumber: varchar('card_number', { length: 40 }).notNull(),
  createdAt: varchar('created_at', { length: 30 }).notNull(),
});

/**
 * Dependentes Vinculados aos Clientes
 */
export const dependentsTable = pgTable('dependents', {
  id: varchar('id', { length: 64 }).primaryKey(),
  clientId: varchar('client_id', { length: 64 }).notNull(),
  name: text('name').notNull(),
  cpf: varchar('cpf', { length: 25 }).notNull(),
  relationship: varchar('relationship', { length: 30 }).notNull(),
  birthDate: varchar('birth_date', { length: 15 }).notNull(),
  cardNumber: varchar('card_number', { length: 40 }).notNull(),
  createdAt: varchar('created_at', { length: 30 }).notNull(),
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
  boletoCode: varchar('boleto_code', { length: 32 }).notNull(),
  clientId: varchar('client_id', { length: 64 }).notNull(),
  clientName: text('client_name').notNull(),
  clientCpf: varchar('client_cpf', { length: 25 }).notNull(),
  clientPhone: varchar('client_phone', { length: 30 }).notNull(),
  referenceMonth: varchar('reference_month', { length: 25 }).notNull(),
  dueDate: varchar('due_date', { length: 15 }).notNull(),
  baseAmount: doublePrecision('base_amount').notNull(),
  dependentsCount: integer('dependents_count').notNull().default(0),
  chargeableDependentsCount: integer('chargeable_dependents_count').default(0),
  exemptDependentsCount: integer('exempt_dependents_count').default(0),
  dependentsAmount: doublePrecision('dependents_amount').notNull().default(0),
  totalAmount: doublePrecision('total_amount').notNull(),
  status: varchar('status', { length: 20 }).notNull().default('pending'),
  paymentMethod: varchar('payment_method', { length: 30 }),
  paidAt: varchar('paid_at', { length: 35 }),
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
  guideNumber: varchar('guide_number', { length: 32 }).notNull().unique(),
  clientId: varchar('client_id', { length: 64 }).notNull(),
  clientName: text('client_name').notNull(),
  patientName: text('patient_name').notNull(),
  patientRole: varchar('patient_role', { length: 20 }).notNull().default('Titular'),
  patientCpf: varchar('patient_cpf', { length: 25 }).notNull(),
  cardNumber: varchar('card_number', { length: 40 }).notNull(),
  isMember: boolean('is_member').notNull().default(true),
  partnerId: varchar('partner_id', { length: 64 }).notNull(),
  partnerName: text('partner_name').notNull(),
  partnerAddress: text('partner_address'),
  partnerPhone: varchar('partner_phone', { length: 30 }),
  specialtyId: varchar('specialty_id', { length: 64 }).notNull(),
  specialtyName: text('specialty_name').notNull(),
  category: varchar('category', { length: 30 }).notNull().default('consultation'),
  costPrice: doublePrecision('cost_price').notNull().default(0),
  privatePrice: doublePrecision('private_price').notNull().default(0),
  chargedAmount: doublePrecision('charged_amount').notNull().default(0),
  savings: doublePrecision('savings').notNull().default(0),
  items: jsonb('items').$type<MedicalGuideItem[]>(),
  invoiceId: varchar('invoice_id', { length: 64 }),
  paymentStatus: varchar('payment_status', { length: 20 }).notNull().default('pending'),
  paymentMethod: varchar('payment_method', { length: 30 }),
  issuedAt: varchar('issued_at', { length: 35 }).notNull(),
  validUntil: varchar('valid_until', { length: 35 }).notNull(),
  hasOverdueAlert: boolean('has_overdue_alert').default(false),
  authorizedByUserId: varchar('authorized_by_user_id', { length: 64 }),
  authorizedByUserName: text('authorized_by_user_name'),
  authorizedAt: varchar('authorized_at', { length: 35 }),
  overrideJustification: text('override_justification'),
  receivedByUserId: varchar('received_by_user_id', { length: 64 }),
  receivedByUserName: text('received_by_user_name'),
  paidAt: varchar('paid_at', { length: 35 }),
  status: varchar('status', { length: 20 }).notNull().default('active'),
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
  patientRole: varchar('patient_role', { length: 20 }).notNull().default('Titular'),
  partnerName: text('partner_name').notNull(),
  category: varchar('category', { length: 30 }).notNull(),
  serviceName: text('service_name').notNull(),
  date: varchar('date', { length: 15 }).notNull(),
  standardPrice: doublePrecision('standard_price').notNull(),
  benefitPrice: doublePrecision('benefit_price').notNull(),
  savings: doublePrecision('savings').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});
