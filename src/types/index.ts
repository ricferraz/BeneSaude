export type ClientStatus = 'active' | 'overdue' | 'blocked' | 'cancelled';
export type InvoiceStatus = 'paid' | 'pending' | 'overdue' | 'cancelled';
export type PaymentMethod = 'pix' | 'credit_card' | 'boleto' | 'cash';
export type BenefitCategory = 'consultation' | 'exam' | 'pharmacy' | 'dental';
export type Relationship = 'spouse' | 'child' | 'parent' | 'other';

/**
 * Perfis e Permissões Granulares de Acesso (RBAC)
 */
export type UserRole = 'admin' | 'supervisor' | 'attendant' | 'developer';

export interface UserPermissions {
  dashboardView: boolean;               // Visualizar Dashboard Gerencial e métricas
  dashboardAdhesionsChurnView: boolean; // Visualizar widget de adesões e churn no Dashboard Gerencial
  clientsView: boolean;                 // Ver lista de clientes e dependentes
  clientsCreateEdit: boolean;           // Cadastrar e editar clientes
  clientsDelete: boolean;               // Excluir clientes
  billingView: boolean;                 // Ver faturamento e cobranças
  billingGenerate: boolean;             // Gerar novas cobranças e lotes
  billingSettle: boolean;               // Dar baixa manual de pagamentos recebidos
  cashClosingGeneralView: boolean;      // Visualizar fechamento geral diário e fechamento mensal de todos os funcionários
  guidesView: boolean;                  // Visualizar guias emitidas e histórico
  guidesCreate: boolean;                // Emitir guias de atendimento
  guidesAuthorizeOverdue: boolean;      // Autorizar emissão com senha para inadimplentes
  cardsView: boolean;                   // Visualizar e imprimir carteirinhas
  reportsView: boolean;                 // Visualizar relatórios gerenciais e analíticos
  auditLogsView: boolean;               // Visualizar histórico de auditoria (Sistema e Relatórios)
  partnersManage: boolean;              // Cadastrar e gerenciar parceiros e tabelas de preço
  plansManage: boolean;                 // Gerenciar planos e valores
  systemSettings: boolean;              // Configurações da empresa, logotipo e banco
  usersManage: boolean;                 // Criar e gerenciar usuários e permissões
}

export interface User {
  id: string;
  name: string;
  username: string;
  password?: string;
  role: UserRole;
  email?: string;
  phone?: string;
  active: boolean;
  avatarUrl?: string;
  createdAt: string;
  lastLoginAt?: string;
  permissions: UserPermissions;
  token?: string;
}

export const DEFAULT_DEVELOPER_PERMISSIONS: UserPermissions = {
  dashboardView: true,
  dashboardAdhesionsChurnView: true,
  clientsView: true,
  clientsCreateEdit: true,
  clientsDelete: true,
  billingView: true,
  billingGenerate: true,
  billingSettle: true,
  cashClosingGeneralView: true,
  guidesView: true,
  guidesCreate: true,
  guidesAuthorizeOverdue: true,
  cardsView: true,
  reportsView: true,
  auditLogsView: true,
  partnersManage: true,
  plansManage: true,
  systemSettings: true,
  usersManage: true,
};

export const DEFAULT_ADMIN_PERMISSIONS: UserPermissions = {
  dashboardView: true,
  dashboardAdhesionsChurnView: true,
  clientsView: true,
  clientsCreateEdit: true,
  clientsDelete: true,
  billingView: true,
  billingGenerate: true,
  billingSettle: true,
  cashClosingGeneralView: true,
  guidesView: true,
  guidesCreate: true,
  guidesAuthorizeOverdue: true,
  cardsView: true,
  reportsView: true,
  auditLogsView: true,
  partnersManage: true,
  plansManage: true,
  systemSettings: true,
  usersManage: true,
};

export const DEFAULT_SUPERVISOR_PERMISSIONS: UserPermissions = {
  dashboardView: true,
  dashboardAdhesionsChurnView: true,
  clientsView: true,
  clientsCreateEdit: true,
  clientsDelete: false,
  billingView: true,
  billingGenerate: true,
  billingSettle: true,
  cashClosingGeneralView: false,
  guidesView: true,
  guidesCreate: true,
  guidesAuthorizeOverdue: true, // Supervisor tem poder de liberação com sua senha pessoal
  cardsView: true,
  reportsView: true,
  auditLogsView: false,
  partnersManage: true,
  plansManage: false,
  systemSettings: false,
  usersManage: false,
};

export const DEFAULT_ATTENDANT_PERMISSIONS: UserPermissions = {
  dashboardView: true,
  dashboardAdhesionsChurnView: false,
  clientsView: true,
  clientsCreateEdit: true,
  clientsDelete: false,
  billingView: true,
  billingGenerate: false,
  billingSettle: true,
  cashClosingGeneralView: false,
  guidesView: true,
  guidesCreate: true,
  guidesAuthorizeOverdue: false, // Atendente necessita de liberação de supervisor
  cardsView: true,
  reportsView: false,
  auditLogsView: false,
  partnersManage: false,
  plansManage: false,
  systemSettings: false,
  usersManage: false,
};

export interface Plan {
  id: string;
  name: string;
  description: string;
  basePrice: number;
  pricePerDependent: number;
  includedDependentsCount: number; // Quantidade de dependentes 100% inclusos/isentos no plano sem custo adicional
  popular?: boolean;
  active?: boolean;
}

export interface Dependent {
  id: string;
  clientId: string;
  name: string;
  cpf: string;
  relationship: Relationship;
  birthDate: string;
  cardNumber: string;
  createdAt: string;
  isPcd?: boolean; // Pessoa com Deficiência: permanência contínua e isenta sem limite de 21 anos
  promotedToClientId?: string; // ID do novo cliente titular caso tenha sido migrado para plano individual
  isExempt?: boolean; // Isenção universal (mantido opcional para compatibilidade)
  exemptionReason?: string;
}

export interface Address {
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
  cep: string;
}

export type PixKeyType = 'cnpj' | 'cpf' | 'phone' | 'email' | 'random';
export type ClientType = 'conveniado' | 'particular';

export interface Client {
  id: string;
  clientCode?: string; // Código numérico estável do cliente, ex: "1001"
  clientType?: ClientType; // 'conveniado' (padrão) ou 'particular' (avulso)
  membershipDate?: string; // Data de adesão do convênio (ex: "24/10/2026")
  cancelledAt?: string; // Data de cancelamento do contrato no padrão BR (DD/MM/AAAA)
  reactivatedAt?: string; // Data da última reativação do contrato no padrão BR (DD/MM/AAAA)
  name: string;
  cpf: string;
  rg: string;
  birthDate: string;
  email: string;
  phone: string;
  address: Address;
  planId: string;
  dueDay: number; // ex: 5, 10, 15, 20, 25, 28
  status: ClientStatus;
  cardNumber: string;
  createdAt: string;
  dependents: Dependent[];
}

export interface Invoice {
  id: string;
  boletoCode?: string; // Identificador único: ex BOL1001-0001
  clientId: string;
  clientName: string;
  clientCpf: string;
  clientPhone: string;
  referenceMonth: string; // ex: "10/2026" ou "Guia GC-2026-000001"
  dueDate: string; // YYYY-MM-DD
  baseAmount: number;
  dependentsCount: number;
  chargeableDependentsCount?: number;
  exemptDependentsCount?: number;
  dependentsAmount: number;
  totalAmount: number;
  status: InvoiceStatus;
  paymentMethod?: PaymentMethod;
  paidAt?: string; // Data e hora da baixa no padrão BR (DD/MM/YYYY HH:mm:ss GMT-3)
  pixCode?: string;
  guideId?: string; // Vínculo com a Guia de Atendimento quando gerada
  receivedByUserId?: string; // ID do funcionário que recebeu / deu baixa
  receivedByUserName?: string; // Nome do funcionário que recebeu / deu baixa
}

export interface BenefitUsage {
  id: string;
  clientId: string;
  clientName: string;
  patientName: string; // Titular ou Dependente
  patientRole: 'Titular' | 'Dependente';
  partnerName: string;
  category: BenefitCategory;
  serviceName: string;
  date: string; // YYYY-MM-DD
  standardPrice: number; // Preço particular balcão
  benefitPrice: number; // Preço com cartão BeneSaúde
  savings: number; // Economia = standardPrice - benefitPrice
}

/**
 * Especialidade / Procedimento com Tabela Tríplice de Preço:
 * Custo (pago ao médico), Particular (avulso) e Conveniado (com desconto do plano)
 */
export interface PartnerSpecialtyPrice {
  id: string;
  name: string; // ex: Cardiologia, Pediatria, Exame de Sangue, Ultrassom
  category: BenefitCategory;
  costPrice: number;       // Custo: valor repassado ao médico/clínica parceira
  privatePrice: number;    // Particular: valor particular avulso para quem não é conveniado
  memberPrice: number;     // Conveniado: valor para clientes associados ativos do plano
}

export interface Partner {
  id: string;
  name: string;
  category: BenefitCategory;
  discountPercentage: number;
  phone?: string;
  email?: string;
  address: string;
  city: string;
  notes?: string;
  active?: boolean;
  specialties?: PartnerSpecialtyPrice[]; // Lista de especialidades com tabela de preços
  portalAccessEnabled?: boolean; // Habilita acesso individual ao portal externo de consulta
  portalUsername?: string;       // Login único do parceiro no portal externo
  portalPassword?: string;       // Apenas para envio na criação/edição (nunca retornado pela API)
  hasPortalPassword?: boolean;   // Indica se o parceiro já possui senha cadastrada
}

export type ExternalBenefitStatus = 'active' | 'blocked' | 'suspended_cancelled';

export interface PartnerPortalSession {
  token: string;
  partner: {
    id: string;
    name: string;
    username: string;
  };
}

export interface PartnerLookupResponse {
  found: boolean;
  beneficiaryName?: string;
  beneficiaryType?: 'Titular' | 'Dependente';
  status?: ExternalBenefitStatus;
  checkedAt: string;
}

export interface MedicalGuideItem {
  id: string;
  name: string;
  category: BenefitCategory;
  costPrice: number;
  privatePrice: number;
  memberPrice: number;
}

/**
 * Guia de Autorização de Atendimento Médico
 */
export interface MedicalGuide {
  id: string;
  guideNumber: string; // ex: GC-2026-000001 (conveniado) ou GP-2026-000002 (particular)
  clientId: string;
  clientName: string;
  patientName: string; // Titular ou dependente atendido
  patientRole: 'Titular' | 'Dependente' | 'Particular';
  patientCpf: string;
  cardNumber: string;
  isMember: boolean; // True para conveniado do plano, False para particular avulso
  partnerId: string;
  partnerName: string;
  partnerAddress?: string;
  partnerPhone?: string;
  specialtyId: string;
  specialtyName: string;
  category: BenefitCategory;
  costPrice: number;       // Valor de Custo total (sigiloso gerencial)
  privatePrice: number;    // Valor Particular de referência total
  chargedAmount: number;   // Valor Cobrado (Conveniado ou Particular) total
  savings: number;         // Economia gerada (privatePrice - chargedAmount)
  items?: MedicalGuideItem[]; // Lista de exames e procedimentos autorizados nesta guia
  invoiceId?: string;      // ID da fatura vinculada gerada no módulo Financeiro
  paymentStatus: 'pending' | 'paid' | 'cancelled';
  paymentMethod?: PaymentMethod;
  issuedAt: string;        // Data/Hora da emissão no padrão BR GMT-3
  validUntil: string;      // Validade da guia (ex: 30 dias)
  hasOverdueAlert?: boolean; // Se o cliente estava em atraso no momento da emissão
  authorizedByUserId?: string; // ID do supervisor que liberou
  authorizedByUserName?: string; // Nome do supervisor que liberou
  authorizedAt?: string;   // Data/Hora da liberação do supervisor (GMT-3)
  overrideJustification?: string; // Justificativa sigilosa gravada no histórico gerencial (não sai na guia do cliente)
  receivedByUserId?: string;   // Operador que recebeu o pagamento
  receivedByUserName?: string; // Nome do operador que recebeu
  paidAt?: string;             // Data/Hora da baixa (GMT-3)
  status: 'active' | 'used' | 'cancelled';
  notes?: string;
}

export interface AppBrandIcons {
  version: string;          // Hash curto para cache-busting (?v=...)
  faviconPng?: string;      // PNG 64x64 para aba do navegador
  appleTouchPng?: string;   // PNG 180x180 para Tela de Início iOS
  icon192Png?: string;      // PNG 192x192 para manifest PWA (any)
  icon512Png?: string;      // PNG 512x512 para manifest PWA (any)
  maskable512Png?: string;  // PNG 512x512 com margem de segurança (maskable)
}

export interface CompanySettings {
  systemName: string;
  appShortName?: string;    // Nome curto opcional para tela inicial / atalho do app instalado
  companyName: string;
  tradeName?: string;
  cnpj: string;
  phone: string;
  whatsapp: string;
  email: string;
  pixKeyType?: PixKeyType; // Tipo explícito para não confundir CPF e Telefone (11 dígitos)
  pixKey: string;
  address: {
    street: string;
    number: string;
    complement?: string;
    neighborhood: string;
    city: string;
    state: string;
    cep: string;
  };
  logoUrl?: string;
  appIconUrl?: string;      // Ícone específico opcional para aba e app instalado (fallback para logoUrl)
  appIcons?: AppBrandIcons | null; // Variantes PNG quadradas geradas automaticamente
  whatsappBillingTemplate?: string;
}

export type AuditModule =
  | 'auth'
  | 'clients'
  | 'billing'
  | 'guides'
  | 'plans'
  | 'partners'
  | 'users'
  | 'settings'
  | 'database'
  | 'audit';

export type AuditAction =
  | 'login'
  | 'login_failed'
  | 'login_blocked'
  | 'supervisor_verify'
  | 'create'
  | 'update'
  | 'delete'
  | 'settle'
  | 'cancel'
  | 'reactivate'
  | 'migrate'
  | 'authorize_override'
  | 'auto_status'
  | 'seed'
  | 'db_config'
  | 'security_upgrade'
  | 'prune';

export interface AuditLog {
  id: string;
  createdAt: string;      // DD/MM/AAAA HH:mm:ss (Brasília GMT-3)
  createdAtIso: string;   // ISO UTC para ordenação cronológica e filtros
  actorUserId: string;
  actorName: string;
  actorUsername: string;
  actorRole: string;
  module: AuditModule;
  action: AuditAction;
  entityId: string;
  entityLabel: string;
  summary: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  beforeData?: Record<string, any> | null;
  afterData?: Record<string, any> | null;
  changedFields?: string[];
}

export type CashReceiptOrigin = 'invoice' | 'guide';

export interface CashReceiptItem {
  id: string;
  origin: CashReceiptOrigin;
  documentCode: string;
  clientId: string;
  clientName: string;
  patientName?: string;
  description: string;
  paymentMethod: PaymentMethod;
  paidAt: string;       // DD/MM/AAAA HH:mm:ss
  paidDateIso: string;  // YYYY-MM-DD
  amount: number;
  operatorUserId: string;
  operatorName: string;
}

export interface CashClosingBreakdown {
  totalAmount: number;
  transactionsCount: number;
  totalPix: number;
  totalCash: number;
  totalCreditCard: number;
  totalBoleto: number;
  invoicesTotal: number;
  guidesTotal: number;
  invoicesCount: number;
  guidesCount: number;
}

export interface CashClosing extends CashClosingBreakdown {
  id: string;
  closingDate: string;      // YYYY-MM-DD
  closingDateBR: string;    // DD/MM/AAAA
  operatorUserId: string;
  operatorName: string;
  operatorUsername: string;
  notes?: string;
  closedAt: string;         // DD/MM/AAAA HH:mm:ss
  closedAtIso: string;      // ISO UTC
  closedByUserId: string;
  closedByUserName: string;
  itemsSnapshot: CashReceiptItem[];
}

export interface MonthlyEmployeeCashSummary extends CashClosingBreakdown {
  operatorUserId: string;
  operatorName: string;
  operatorUsername: string;
  closedDaysCount: number;
}

