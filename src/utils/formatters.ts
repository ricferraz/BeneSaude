import {
  Dependent,
  Plan,
  PixKeyType,
  CompanySettings,
  Invoice,
  InvoiceStatus,
  Client,
  ClientStatus,
  User,
  UserPermissions,
  AuditModule,
  AuditAction,
  MedicalGuide,
  PaymentMethod,
  CashReceiptItem,
  CashClosingBreakdown,
  CashClosing,
  MonthlyEmployeeCashSummary,
} from '../types';
import {
  calculateCrc16,
  formatPixKey,
  getClientCode,
  generateBoletoCode,
  buildOfficialPixPayload,
} from './pixOfficial';

export {
  calculateCrc16,
  formatPixKey,
  getClientCode,
  generateBoletoCode,
  buildOfficialPixPayload,
};

/**
 * Utilitários de formatação e máscaras para BeneSaúde Card
 */

export const formatCurrency = (val: number): string => {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(val);
};

export const formatCPF = (cpf: string): string => {
  const clean = cpf.replace(/\D/g, '');
  if (clean.length <= 11) {
    return clean
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  }
  return cpf;
};

export const formatPhone = (phone: string): string => {
  const clean = phone.replace(/\D/g, '');
  if (clean.length === 11) {
    return clean.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
  } else if (clean.length === 10) {
    return clean.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
  }
  return phone;
};

export const formatCEP = (cep: string): string => {
  const clean = cep.replace(/\D/g, '');
  return clean.replace(/(\d{5})(\d{3})/, '$1-$2');
};

/**
 * Normaliza qualquer data ou datetime (ISO ou BR) para o formato padrão ISO YYYY-MM-DD
 * Útil para filtros de período (startDate <= date <= endDate) e ordenação cronológica segura
 */
export const normalizeDateToIso = (dateInput?: string | Date | null): string => {
  if (!dateInput) return '';
  if (dateInput instanceof Date) {
    if (isNaN(dateInput.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${dateInput.getFullYear()}-${pad(dateInput.getMonth() + 1)}-${pad(dateInput.getDate())}`;
  }

  const str = String(dateInput).trim();
  if (!str || str === '-') return '';

  // Caso 1: Padrão brasileiro DD/MM/AAAA [HH:mm[:ss]]
  const brMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (brMatch) {
    let d = parseInt(brMatch[1], 10);
    let m = parseInt(brMatch[2], 10);
    const y = brMatch[3];
    // Se o mês for > 12 e o dia <= 12 (formato americano MM/DD/YYYY acidental), inverte com segurança
    if (m > 12 && d <= 12) {
      const temp = d;
      d = m;
      m = temp;
    }
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${y}-${pad(m)}-${pad(d)}`;
  }

  // Caso 2: Padrão ISO YYYY-MM-DD [THH:mm[:ss]]
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  return '';
};

/**
 * Formata qualquer formato de data (ISO YYYY-MM-DD, ISO datetime ou BR) exclusivamente no padrão brasileiro DD/MM/AAAA
 * NUNCA inverte dia e mês.
 */
export const formatDateBR = (dateInput?: string | Date | null): string => {
  if (!dateInput) return '-';
  if (dateInput instanceof Date) {
    if (isNaN(dateInput.getTime())) return '-';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(dateInput.getDate())}/${pad(dateInput.getMonth() + 1)}/${dateInput.getFullYear()}`;
  }

  const str = String(dateInput).trim();
  if (!str || str === '-') return '-';

  // 1. Padrão brasileiro já existente: DD/MM/AAAA
  const brMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (brMatch) {
    let d = parseInt(brMatch[1], 10);
    let m = parseInt(brMatch[2], 10);
    const y = brMatch[3];
    if (m > 12 && d <= 12) {
      const temp = d;
      d = m;
      m = temp;
    }
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d)}/${pad(m)}/${y}`;
  }

  // 2. Padrão ISO YYYY-MM-DD
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    return `${d}/${m}/${y}`;
  }

  return str;
};

export const generateCardNumber = (prefix: string = '5040'): string => {
  const part1 = prefix;
  const part2 = Math.floor(1000 + Math.random() * 9000);
  const part3 = Math.floor(1000 + Math.random() * 9000);
  const part4 = Math.floor(1000 + Math.random() * 9000);
  return `${part1} ${part2} ${part3} ${part4}`;
};

/**
 * Gera código Pix Estático 100% válido conforme padrão BR Code do Banco Central com CRC-16
 */
export const generatePixCode = (
  invoiceId: string,
  amount: number,
  clientOrCode?: any,
  settings?: { pixKey?: string; pixKeyType?: PixKeyType; companyName?: string; address?: { city?: string } },
  customBoletoCode?: string
): string => {
  const boletoCode = customBoletoCode || generateBoletoCode(clientOrCode || '1001', invoiceId);
  const pixKey = settings?.pixKey || 'financeiro@benesaudecard.com.br';
  const pixKeyType = settings?.pixKeyType || (pixKey.includes('@') ? 'email' : 'cnpj');
  const merchantName = settings?.companyName || 'BENESAUDE BENEFICIOS';
  const merchantCity = settings?.address?.city || 'SAO PAULO';

  return buildOfficialPixPayload({
    pixKey,
    pixKeyType,
    merchantName,
    merchantCity,
    amount,
    txid: boletoCode,
    identBoleto: boletoCode,
  });
};

export interface WhatsAppMessageParams {
  clientName: string;
  systemName?: string;
  planName?: string;
  amount: number;
  dueDate: string;
  pixCode: string;
  boletoCode?: string;
}

export const formatWhatsAppBillingMessage = (
  customTemplate: string | undefined,
  params: WhatsAppMessageParams
): string => {
  const formattedDueDate = formatDateBR(params.dueDate);
  const formattedAmount = formatCurrency(params.amount);
  const systemName = params.systemName || 'BeneSaúde Card';
  const planName = params.planName || 'Plano de Benefícios';
  const boletoCode = params.boletoCode || '';

  if (customTemplate && customTemplate.trim()) {
    return customTemplate
      .replace(/{cliente}/gi, params.clientName)
      .replace(/{cartao}/gi, systemName)
      .replace(/{sistema}/gi, systemName)
      .replace(/{plano}/gi, planName)
      .replace(/{valor}/gi, formattedAmount)
      .replace(/{vencimento}/gi, formattedDueDate)
      .replace(/{pix}/gi, params.pixCode)
      .replace(/{chave_pix}/gi, params.pixCode)
      .replace(/{identificador}/gi, boletoCode)
      .replace(/{boleto}/gi, boletoCode)
      .replace(/{codigo_boleto}/gi, boletoCode);
  }

  const boletoIdentificadorLine = boletoCode
    ? `\n📄 *Identificador do Boleto:* \`${boletoCode}\`\n`
    : '';

  return `Olá, *${params.clientName}*! Tudo bem? 🩺

Identificamos que a mensalidade do seu plano *${planName}* (*${systemName}*) com vencimento em *${formattedDueDate}* no valor de *${formattedAmount}* está pendente.${boletoIdentificadorLine}
Para manter seu cartão e de seus dependentes ativos com descontos liberados em consultas, exames e farmácias credenciadas, você pode pagar facilmente via Pix Copia e Cola:

📋 *Código Pix Copia e Cola:*
\`${params.pixCode}\`

Se já efetuou o pagamento, por favor desconsidere esta mensagem ou nos envie o comprovante por aqui.

Atenciosamente,
Equipe *${systemName}*`;
};

export const createWhatsAppBillingUrl = (
  phone: string,
  clientName: string,
  amount: number,
  dueDate: string,
  pixCode: string,
  customTemplate?: string,
  systemName?: string,
  planName?: string,
  boletoCode?: string
): string => {
  const cleanPhone = phone.replace(/\D/g, '');
  const message = formatWhatsAppBillingMessage(customTemplate, {
    clientName,
    systemName,
    planName,
    amount,
    dueDate,
    pixCode,
    boletoCode,
  });

  return `https://wa.me/55${cleanPhone}?text=${encodeURIComponent(message)}`;
};

/**
 * Regra de Negócio BeneSaúde: Todos os dependentes são 100% isentos em qualquer plano.
 * O valor adicional por dependente é sempre R$ 0,00.
 */
export const calculateDependentsBilling = (
  dependents: Dependent[] = [],
  _plan?: Plan
): {
  totalCount: number;
  chargeableCount: number;
  exemptCount: number;
  totalDependentsAmount: number;
} => {
  const totalCount = dependents ? dependents.length : 0;
  return {
    totalCount,
    chargeableCount: 0,
    exemptCount: totalCount,
    totalDependentsAmount: 0,
  };
};

export interface DependentAgeStatus {
  age: number;
  birthDateFormatted: string;
  limitDate: string;
  limitDateIso: string;
  daysRemaining: number;
  isPcd: boolean;
  hasAgeLimit: boolean;
  status: 'unrestricted_exempt' | 'pcd_unlimited' | 'expired' | 'warning_90' | 'active';
  label: string;
  badgeClass: string;
}

/**
 * Calcula a situação de isenção e limite etário de dependente:
 * - Parentesco diferente de 'child' (Filho(a)): isenção completa e irrestrita (sem limite de idade).
 * - Parentesco 'child' (Filho(a)) + PCD: permanência vitalícia sem limite de idade.
 * - Parentesco 'child' (Filho(a)) não-PCD: isento até completar 21 anos (alerta <= 90 dias).
 */
export const calculateDependentAgeStatus = (
  birthDate: string,
  isPcd: boolean = false,
  relationship?: string
): DependentAgeStatus => {
  const isChildRelationship = !relationship || relationship === 'child';

  if (!birthDate) {
    if (!isChildRelationship) {
      return {
        age: 0,
        birthDateFormatted: '-',
        limitDate: 'Isenção Irrestrita',
        limitDateIso: '',
        daysRemaining: 999999,
        isPcd: Boolean(isPcd),
        hasAgeLimit: false,
        status: 'unrestricted_exempt',
        label: 'Isenção Irrestrita (Sem Limite)',
        badgeClass: 'bg-teal-50 text-teal-800 border-teal-200 font-semibold',
      };
    }

    return {
      age: 0,
      birthDateFormatted: '-',
      limitDate: isPcd ? 'Sem limite (PCD)' : '-',
      limitDateIso: '',
      daysRemaining: 999999,
      isPcd: Boolean(isPcd),
      hasAgeLimit: !isPcd,
      status: isPcd ? 'pcd_unlimited' : 'active',
      label: isPcd ? 'PCD (Permanência Ilimitada)' : 'Regular',
      badgeClass: isPcd ? 'bg-sky-50 text-sky-700 border-sky-200' : 'bg-slate-50 text-slate-700 border-slate-200',
    };
  }

  let y = 2000, m = 1, d = 1;
  if (birthDate.includes('-')) {
    const parts = birthDate.split('-');
    y = parseInt(parts[0], 10) || 2000;
    m = parseInt(parts[1], 10) || 1;
    d = parseInt(parts[2], 10) || 1;
  } else if (birthDate.includes('/')) {
    const parts = birthDate.split('/');
    d = parseInt(parts[0], 10) || 1;
    m = parseInt(parts[1], 10) || 1;
    y = parseInt(parts[2], 10) || 2000;
  }

  if (m > 12 && d <= 12) {
    const temp = d;
    d = m;
    m = temp;
  }

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  let age = now.getFullYear() - y;
  const monthDiff = now.getMonth() - (m - 1);
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < d)) {
    age--;
  }

  const pad = (n: number) => String(n).padStart(2, '0');
  const birthDateFormatted = `${pad(d)}/${pad(m)}/${y}`;

  // Regra de negócio: parentesco diferente de 'Filho(a)' possui isenção completa e irrestrita
  if (!isChildRelationship) {
    return {
      age,
      birthDateFormatted,
      limitDate: 'Isenção Irrestrita',
      limitDateIso: '',
      daysRemaining: 999999,
      isPcd: Boolean(isPcd),
      hasAgeLimit: false,
      status: 'unrestricted_exempt',
      label: 'Isenção Irrestrita (Sem Limite)',
      badgeClass: 'bg-teal-50 text-teal-800 border-teal-200 font-semibold',
    };
  }

  const limitYear = y + 21;
  const limitDateObj = new Date(limitYear, m - 1, d);
  const limitDate = `${pad(d)}/${pad(m)}/${limitYear}`;
  const limitDateIso = `${limitYear}-${pad(m)}-${pad(d)}`;

  if (isPcd) {
    return {
      age,
      birthDateFormatted,
      limitDate: 'Sem limite (PCD)',
      limitDateIso: '',
      daysRemaining: 999999,
      isPcd: true,
      hasAgeLimit: false,
      status: 'pcd_unlimited',
      label: 'PCD • Permanência Ilimitada',
      badgeClass: 'bg-sky-50 text-sky-800 border-sky-200 font-bold',
    };
  }

  const diffTime = limitDateObj.getTime() - today.getTime();
  const daysRemaining = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

  if (daysRemaining < 0) {
    const daysAgo = Math.abs(daysRemaining);
    return {
      age,
      birthDateFormatted,
      limitDate,
      limitDateIso,
      daysRemaining,
      isPcd: false,
      hasAgeLimit: true,
      status: 'expired',
      label: daysAgo === 0 ? 'Completou 21 anos hoje' : `21 anos atingidos há ${daysAgo} dia(s)`,
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 font-bold',
    };
  }

  if (daysRemaining <= 90) {
    return {
      age,
      birthDateFormatted,
      limitDate,
      limitDateIso,
      daysRemaining,
      isPcd: false,
      hasAgeLimit: true,
      status: 'warning_90',
      label: daysRemaining === 0 ? 'Completa 21 anos hoje' : `Faltam ${daysRemaining} dia(s) para 21 anos`,
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 font-bold',
    };
  }

  return {
    age,
    birthDateFormatted,
    limitDate,
    limitDateIso,
    daysRemaining,
    isPcd: false,
    hasAgeLimit: true,
    status: 'active',
    label: `${age} anos (Ativo)`,
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  };
};

export interface CompetenceOption {
  code: string; // ex: '10/2026'
  label: string; // ex: 'Outubro/2026'
  shortLabel: string; // ex: 'Out/26'
  month: number;
  year: number;
  isCurrentYear: boolean;
}

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

const SHORT_MONTH_NAMES = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'
];

export interface CurrentAndNextYearCompetences {
  currentYear: number;
  nextYear: number;
  currentMonth: number;
  currentYearCompetences: CompetenceOption[];
  nextYearCompetences: CompetenceOption[];
  allCompetences: CompetenceOption[];
}

/**
 * Gera lista de competências futuras para carnês e seleção
 */
export const generateFutureCompetences = (
  startYear?: number,
  startMonth?: number,
  count: number = 12
): CompetenceOption[] => {
  const todayIso = getCurrentDateIsoBR();
  const [isoYear, isoMonth] = todayIso.split('-').map((n) => parseInt(n, 10));
  const resolvedStartYear = Number.isFinite(startYear) ? (startYear as number) : isoYear;
  const resolvedStartMonth = Number.isFinite(startMonth) ? (startMonth as number) : isoMonth;

  const list: CompetenceOption[] = [];
  let m = resolvedStartMonth;
  let y = resolvedStartYear;

  for (let i = 0; i < count; i++) {
    const code = `${String(m).padStart(2, '0')}/${y}`;
    const label = `${MONTH_NAMES[m - 1]}/${y}`;
    const shortLabel = `${SHORT_MONTH_NAMES[m - 1]}/${String(y).slice(-2)}`;
    list.push({
      code,
      label,
      shortLabel,
      month: m,
      year: y,
      isCurrentYear: y === resolvedStartYear,
    });

    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }

  return list;
};

/**
 * Gera dinamicamente (com base na data real do sistema no fuso Brasil) os meses
 * restantes do ano atual e as 12 mensalidades completas (Jan–Dez) do ano subsequente.
 */
export const generateCurrentAndNextYearCompetences = (
  referenceDateIso?: string
): CurrentAndNextYearCompetences => {
  const todayIso = referenceDateIso || getCurrentDateIsoBR();
  const [currentYear, currentMonth] = todayIso.split('-').map((n) => parseInt(n, 10));
  const nextYear = currentYear + 1;
  const remainingCurrentYearCount = Math.max(1, 12 - currentMonth + 1);

  const currentYearCompetences = generateFutureCompetences(
    currentYear,
    currentMonth,
    remainingCurrentYearCount
  );
  const nextYearCompetences = generateFutureCompetences(nextYear, 1, 12).map((comp) => ({
    ...comp,
    isCurrentYear: false,
  }));

  return {
    currentYear,
    nextYear,
    currentMonth,
    currentYearCompetences,
    nextYearCompetences,
    allCompetences: [...currentYearCompetences, ...nextYearCompetences],
  };
};

/**
 * Constrói uma fatura a vencer com base no plano atual, dependentes e dia de vencimento do cliente
 */
export const buildInvoiceForCompetence = (
  client: { id: string; name: string; cpf: string; phone: string; dueDay: number; dependents: Dependent[]; clientCode?: string },
  plan: Plan,
  competenceCode: string,
  settings?: CompanySettings
): Invoice => {
  const [mStr, yStr] = competenceCode.split('/');
  const month = parseInt(mStr, 10);
  const year = parseInt(yStr, 10);

  const billing = calculateDependentsBilling(client.dependents, plan);
  const totalAmount = plan.basePrice + billing.totalDependentsAmount;

  // Garantir dia válido para o mês (ex: fevereiro 28 dias)
  const daysInMonth = new Date(year, month, 0).getDate();
  const safeDueDay = Math.min(client.dueDay || 10, daysInMonth);
  const dueDate = `${year}-${String(month).padStart(2, '0')}-${String(safeDueDay).padStart(2, '0')}`;

  const invoiceId = `inv_${client.id}_${year}${String(month).padStart(2, '0')}`;
  const clientCode = getClientCode(client as any);
  const boletoCode = generateBoletoCode(clientCode, month);

  return {
    id: invoiceId,
    boletoCode,
    clientId: client.id,
    clientName: client.name,
    clientCpf: client.cpf,
    clientPhone: client.phone,
    referenceMonth: competenceCode,
    dueDate,
    baseAmount: plan.basePrice,
    dependentsCount: billing.totalCount,
    chargeableDependentsCount: billing.chargeableCount,
    exemptDependentsCount: billing.exemptCount,
    dependentsAmount: billing.totalDependentsAmount,
    totalAmount,
    status: 'pending' as const,
    pixCode: generatePixCode(invoiceId, totalAmount, clientCode, settings, boletoCode),
  };
};

/**
 * Retorna data e hora atual no padrão brasileiro (DD/MM/AAAA HH:mm:ss) no fuso GMT-3 (Horário de Brasília)
 */
export const getCurrentDateTimeBR = (): string => {
  const now = new Date();
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(now);
};

/**
 * Retorna a data atual no formato DD/MM/AAAA no fuso horário do Brasil
 */
export const getCurrentDateBR = (): string => {
  const now = new Date();
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(now);
};

/**
 * Retorna a data atual no formato ISO YYYY-MM-DD considerando o horário de Brasília (America/Sao_Paulo)
 */
export const getCurrentDateIsoBR = (): string => {
  return normalizeDateToIso(getCurrentDateBR());
};

/**
 * Regra Única de Inadimplência:
 * Uma fatura é considerada vencida/em atraso automaticamente sempre que:
 * 1) Não estiver paga nem cancelada (status !== 'paid' && status !== 'cancelled')
 * 2) Possuir data de vencimento anterior ao dia atual no horário de Brasília (dueDate < hojeBR)
 */
export const isInvoiceOverdue = (
  inv?: Pick<Invoice, 'status' | 'dueDate'> | null,
  referenceDateIso?: string
): boolean => {
  if (!inv) return false;
  if (inv.status === 'paid' || inv.status === 'cancelled') return false;
  const dueIso = normalizeDateToIso(inv.dueDate);
  if (!dueIso) return false;
  const todayIso = referenceDateIso || getCurrentDateIsoBR();
  return dueIso < todayIso;
};

/**
 * Retorna verdadeiro quando a fatura está em aberto dentro do prazo (vencimento >= hojeBR)
 */
export const isInvoicePendingOnTime = (
  inv?: Pick<Invoice, 'status' | 'dueDate'> | null,
  referenceDateIso?: string
): boolean => {
  if (!inv) return false;
  if (inv.status === 'paid' || inv.status === 'cancelled') return false;
  return !isInvoiceOverdue(inv, referenceDateIso);
};

/**
 * Retorna o status efetivo normalizado de uma fatura com base no pagamento e no vencimento em Brasília
 */
export const getEffectiveInvoiceStatus = (
  inv: Pick<Invoice, 'status' | 'dueDate'>,
  referenceDateIso?: string
): InvoiceStatus => {
  if (inv.status === 'paid') return 'paid';
  if (inv.status === 'cancelled') return 'cancelled';
  return isInvoiceOverdue(inv, referenceDateIso) ? 'overdue' : 'pending';
};

/**
 * Calcula o status efetivo de um cliente titular com base em suas faturas vencidas reais.
 * Preserva contratos cancelados ('cancelled'), mantém particulares como 'active'
 * e sincroniza 'overdue' / 'active' conforme a existência real de faturas vencidas.
 */
export const getEffectiveClientStatus = (
  client: Pick<Client, 'id' | 'status' | 'clientType'>,
  invoices: Pick<Invoice, 'clientId' | 'status' | 'dueDate'>[],
  referenceDateIso?: string
): ClientStatus => {
  if (client.status === 'cancelled') return 'cancelled';
  if (client.clientType === 'particular') return 'active';
  const hasOverdueInvoice = invoices.some(
    (inv) => inv.clientId === client.id && isInvoiceOverdue(inv, referenceDateIso)
  );
  if (hasOverdueInvoice) return 'overdue';
  if (client.status === 'blocked') return 'blocked';
  return 'active';
};

/**
 * Sincroniza arrays de clientes e faturas para que ambos reflitam o mesmo status efetivo
 */
export const syncClientsAndInvoicesStatus = <
  TClient extends Pick<Client, 'id' | 'status' | 'clientType'>,
  TInvoice extends Pick<Invoice, 'clientId' | 'status' | 'dueDate'>
>(
  clients: TClient[],
  invoices: TInvoice[],
  referenceDateIso?: string
): { clients: TClient[]; invoices: TInvoice[] } => {
  const todayIso = referenceDateIso || getCurrentDateIsoBR();

  const syncedInvoices = invoices.map((inv) => {
    const effectiveStatus = getEffectiveInvoiceStatus(inv, todayIso);
    return inv.status === effectiveStatus ? inv : { ...inv, status: effectiveStatus };
  });

  const syncedClients = clients.map((client) => {
    const effectiveStatus = getEffectiveClientStatus(client, syncedInvoices, todayIso);
    return client.status === effectiveStatus ? client : { ...client, status: effectiveStatus };
  });

  return { clients: syncedClients, invoices: syncedInvoices };
};

/**
 * Resumo unificado de inadimplência ativa (exclui clientes cancelados)
 */
export const calculateOverdueSummary = (
  clients: Pick<Client, 'id' | 'status' | 'clientType'>[],
  invoices: Invoice[],
  referenceDateIso?: string
): {
  overdueInvoices: Invoice[];
  overdueCount: number;
  totalOverdueAmount: number;
  overdueClientIds: Set<string>;
  distinctClientsCount: number;
} => {
  const todayIso = referenceDateIso || getCurrentDateIsoBR();
  const excludedClientIds = new Set(
    clients.filter((c) => c.status === 'cancelled' || c.clientType === 'particular').map((c) => c.id)
  );

  const overdueInvoices = invoices.filter(
    (inv) => !excludedClientIds.has(inv.clientId) && isInvoiceOverdue(inv, todayIso)
  );

  const totalOverdueAmount = overdueInvoices.reduce((acc, inv) => acc + (inv.totalAmount || 0), 0);
  const overdueClientIds = new Set(overdueInvoices.map((inv) => inv.clientId));

  return {
    overdueInvoices,
    overdueCount: overdueInvoices.length,
    totalOverdueAmount,
    overdueClientIds,
    distinctClientsCount: overdueClientIds.size,
  };
};

/**
 * Formata qualquer data e hora (ISO, timestamp ou BR) exclusivamente no padrão brasileiro DD/MM/AAAA HH:mm:ss (ou HH:mm)
 * NUNCA inverte dia e mês.
 */
export const formatDateTimeBR = (
  dateInput?: string | Date | null,
  includeSeconds: boolean = true
): string => {
  if (!dateInput) return '-';
  const pad = (n: number) => String(n).padStart(2, '0');

  // Objeto Date nativo
  if (dateInput instanceof Date) {
    if (isNaN(dateInput.getTime())) return '-';
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: includeSeconds ? '2-digit' : undefined,
      hour12: false,
    }).format(dateInput).replace(',', '');
  }

  const str = String(dateInput).trim();
  if (!str || str === '-') return '-';

  // 1. String no padrão brasileiro: DD/MM/AAAA [HH:mm[:ss]]
  const brMatch = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,T]+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (brMatch) {
    let d = parseInt(brMatch[1], 10);
    let m = parseInt(brMatch[2], 10);
    const y = brMatch[3];
    // Prevenção de formato americano inverso
    if (m > 12 && d <= 12) {
      const temp = d;
      d = m;
      m = temp;
    }
    const hasTime = brMatch[4] !== undefined && brMatch[5] !== undefined;
    if (hasTime) {
      const h = brMatch[4].padStart(2, '0');
      const min = brMatch[5].padStart(2, '0');
      const sec = (brMatch[6] || '00').padStart(2, '0');
      return includeSeconds
        ? `${pad(d)}/${pad(m)}/${y} ${h}:${min}:${sec}`
        : `${pad(d)}/${pad(m)}/${y} ${h}:${min}`;
    }
    return `${pad(d)}/${pad(m)}/${y}`;
  }

  // 2. String ISO com UTC 'Z' ou offset de fuso horário
  if (str.includes('Z') || /[+-]\d{2}:\d{2}$/.test(str)) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      return new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: includeSeconds ? '2-digit' : undefined,
        hour12: false,
      }).format(d).replace(',', '');
    }
  }

  // 3. String ISO local: YYYY-MM-DD [T ou espaço] HH:mm[:ss]
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    const hasTime = isoMatch[4] !== undefined && isoMatch[5] !== undefined;
    if (hasTime) {
      const h = isoMatch[4].padStart(2, '0');
      const min = isoMatch[5].padStart(2, '0');
      const sec = (isoMatch[6] || '00').padStart(2, '0');
      return includeSeconds
        ? `${d}/${m}/${y} ${h}:${min}:${sec}`
        : `${d}/${m}/${y} ${h}:${min}`;
    }
    return `${d}/${m}/${y}`;
  }

  return str;
};

/**
 * Retorna valor no formato YYYY-MM-DDTHH:mm para input type="datetime-local"
 */
export const getLocalDateTimeInputValue = (date: Date = new Date()): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
};

/**
 * Converte valor de input datetime-local (YYYY-MM-DDTHH:mm) para padrão BR (DD/MM/AAAA HH:mm:ss)
 */
export const formatInputDateTimeToBR = (val: string): string => {
  if (!val) return getCurrentDateTimeBR();
  if (val.includes('T')) {
    const [datePart, timePart] = val.split('T');
    const [y, m, d] = datePart.split('-');
    const parts = timePart.split(':');
    const hour = parts[0] || '00';
    const min = parts[1] || '00';
    const sec = parts[2] || '00';
    return `${d}/${m}/${y} ${hour}:${min}:${sec}`;
  }
  return val;
};

const GUIDE_STANDARD_REGEX = /^G([CP])-(\d{4})-(\d{6})$/;

/**
 * Extrai o ano oficial (4 dígitos) da data de emissão da guia ou retorna o ano atual de Brasília (GMT-3)
 */
export const getGuideYearBR = (issuedAt?: string | null): number => {
  if (issuedAt) {
    const raw = String(issuedAt).trim();
    const brMatch = raw.match(/^\d{2}\/\d{2}\/(\d{4})/);
    if (brMatch) return parseInt(brMatch[1], 10);
    const isoMatch = raw.match(/^(\d{4})-\d{2}-\d{2}/);
    if (isoMatch) return parseInt(isoMatch[1], 10);
  }
  return parseInt(getCurrentDateIsoBR().slice(0, 4), 10) || new Date().getFullYear();
};

/**
 * Extrai o sequencial numérico (6 dígitos) de uma guia no novo padrão (GC/GP-AAAA-000000) para um ano específico.
 * Guias legadas (ex: GUA-...) ou de outros anos retornam 0 para não interferir na sequência anual.
 */
export const extractGuideSequenceForYear = (
  guideNumber: string | null | undefined,
  targetYear: number
): number => {
  if (!guideNumber) return 0;
  const match = String(guideNumber).trim().toUpperCase().match(GUIDE_STANDARD_REGEX);
  if (!match) return 0;
  const parsedYear = parseInt(match[2], 10);
  if (parsedYear !== targetYear) return 0;
  const seq = parseInt(match[3], 10);
  return Number.isFinite(seq) ? seq : 0;
};

/**
 * Formata o código oficial da Guia de Atendimento no padrão GC/GP-AAAA-000000
 * Ex.: GC-2026-000001 (Conveniado) | GP-2026-000002 (Particular)
 */
export const formatGuideNumber = (
  isMember: boolean,
  year: number,
  sequence: number
): string => {
  const typeLetter = isMember ? 'C' : 'P';
  const safeSeq = Math.max(1, Math.floor(sequence));
  return `G${typeLetter}-${year}-${String(safeSeq).padStart(6, '0')}`;
};

export interface GenerateGuideNumberOptions {
  isMember?: boolean;
  existingGuides?: Array<{ guideNumber?: string | null }>;
  year?: number;
  issuedAt?: string | null;
  sequence?: number;
}

/**
 * Gera código oficial sequencial para a Guia de Atendimento:
 * - G (fixo) + C (Conveniado) ou P (Particular)
 * - Ano de emissão (4 dígitos, fuso de Brasília)
 * - Sequencial anual de 6 dígitos compartilhado entre GC e GP (reinicia em 000001 a cada ano)
 */
export const generateGuideNumber = (
  options?: GenerateGuideNumberOptions | boolean
): string => {
  const normalized: GenerateGuideNumberOptions =
    typeof options === 'boolean' ? { isMember: options } : options || {};

  const isMember = normalized.isMember !== false;
  const targetYear = normalized.year || getGuideYearBR(normalized.issuedAt);

  let nextSeq: number;
  if (typeof normalized.sequence === 'number' && Number.isFinite(normalized.sequence)) {
    nextSeq = Math.max(1, Math.floor(normalized.sequence));
  } else {
    const existing = normalized.existingGuides || [];
    const maxSeq = existing.reduce(
      (max, g) => Math.max(max, extractGuideSequenceForYear(g?.guideNumber, targetYear)),
      0
    );
    nextSeq = maxSeq + 1;
  }

  return formatGuideNumber(isMember, targetYear, nextSeq);
};

/**
 * Formata o número do recibo vinculado a uma guia:
 * - Novo padrão: mantém o código completo da guia (ex: REC-GC-2026-000001, REC-GP-2026-000002)
 * - Padrão legado (GUA-...): mantém compatibilidade retroativa (ex: REC-2026-000101)
 */
export const formatGuideReceiptNumber = (guideNumber?: string | null): string => {
  const trimmed = String(guideNumber || '').trim();
  if (!trimmed) return 'REC-000000';
  if (/^GUA-/i.test(trimmed)) {
    return `REC-${trimmed.replace(/^GUA-/i, '')}`;
  }
  return `REC-${trimmed}`;
};

/**
 * Tradução padronizada para o português brasileiro de graus de parentesco
 */
export const formatRelationshipBR = (rel?: string | null): string => {
  if (!rel) return 'Dependente';
  const r = rel.toLowerCase().trim();
  switch (r) {
    case 'spouse':
    case 'conjuge':
    case 'cônjuge':
      return 'Cônjuge';
    case 'child':
    case 'filho':
    case 'filha':
    case 'filho(a)':
      return 'Filho(a)';
    case 'parent':
    case 'pai':
    case 'mae':
    case 'mãe':
    case 'pai / mãe':
    case 'pai/mãe':
      return 'Pai / Mãe';
    case 'other':
    case 'outro':
    case 'outra':
      return 'Outro';
    default:
      return rel;
  }
};

/**
 * Tradução padronizada para o português brasileiro de categorias de serviços e especialidades
 */
export const formatCategoryBR = (cat?: string | null): string => {
  if (!cat) return 'Geral';
  const c = cat.toLowerCase().trim();
  switch (c) {
    case 'consultation':
    case 'consulta':
    case 'consulta médica':
      return 'Consulta Médica';
    case 'exam':
    case 'exame':
    case 'exame diagnóstico':
      return 'Exame Diagnóstico';
    case 'pharmacy':
    case 'farmacia':
    case 'farmácia':
    case 'farmácia & medicamentos':
    case 'medicamentos':
      return 'Farmácia & Medicamentos';
    case 'dental':
    case 'odontologia':
    case 'odonto':
      return 'Odontologia';
    default:
      return cat;
  }
};

export interface MonthlyAdhesionChurnPoint {
  monthKey: string;          // YYYY-MM
  shortLabel: string;        // Ex: Nov/26
  fullMonthLabel: string;    // Ex: Novembro de 2026
  newAdhesions: number;
  cancellations: number;
  netGrowth: number;
  startingActiveBase: number;
  endingActiveBase: number;
  churnRate: number;         // Percentual com 1 casa decimal (ex: 12.5)
}

export interface MonthlyAdhesionsChurnSeriesResult {
  points: MonthlyAdhesionChurnPoint[];
  totalAdhesions: number;
  totalCancellations: number;
  totalNetGrowth: number;
  averageChurnRate: number;
  totalConveniadosCount: number;
  legacyCancelledWithoutDate: number;
}

/**
 * Calcula a série temporal mensal (6 ou 12 meses) de novas adesões e churn rate
 * considerando exclusivamente clientes conveniados (clientType !== 'particular').
 */
export const calculateMonthlyAdhesionsAndChurn = (
  clients: Client[],
  monthsCount: 6 | 12 = 6,
  referenceDateIso?: string
): MonthlyAdhesionsChurnSeriesResult => {
  const todayIso = referenceDateIso || getCurrentDateIsoBR();
  const [refYearStr, refMonthStr] = todayIso.split('-');
  const refYear = parseInt(refYearStr, 10) || new Date().getFullYear();
  const refMonth = parseInt(refMonthStr, 10) || (new Date().getMonth() + 1);

  const conveniados = clients.filter((c) => c.clientType !== 'particular');

  const normalizedConveniados = conveniados.map((c) => {
    const adhesionIso = normalizeDateToIso(c.membershipDate || c.createdAt);
    const cancelledIso = c.status === 'cancelled' ? normalizeDateToIso(c.cancelledAt) : '';
    return {
      status: c.status,
      adhesionMonth: adhesionIso ? adhesionIso.slice(0, 7) : '',
      cancelledMonth: cancelledIso ? cancelledIso.slice(0, 7) : '',
    };
  });

  const legacyCancelledWithoutDate = normalizedConveniados.filter(
    (c) => c.status === 'cancelled' && !c.cancelledMonth
  ).length;

  const points: MonthlyAdhesionChurnPoint[] = [];

  for (let offset = monthsCount - 1; offset >= 0; offset--) {
    let targetMonth = refMonth - offset;
    let targetYear = refYear;
    while (targetMonth <= 0) {
      targetMonth += 12;
      targetYear -= 1;
    }

    const monthKey = `${targetYear}-${String(targetMonth).padStart(2, '0')}`;
    const shortLabel = `${SHORT_MONTH_NAMES[targetMonth - 1]}/${String(targetYear).slice(-2)}`;
    const fullMonthLabel = `${MONTH_NAMES[targetMonth - 1]} de ${targetYear}`;

    let newAdhesions = 0;
    let cancellations = 0;
    let startingActiveBase = 0;

    for (const item of normalizedConveniados) {
      if (item.adhesionMonth === monthKey) {
        newAdhesions += 1;
      }

      if (item.status === 'cancelled' && item.cancelledMonth === monthKey) {
        cancellations += 1;
      }

      // Base ativa no início do mês M: aderiu antes de M e não foi cancelado antes de M
      const joinedBeforeMonth = Boolean(item.adhesionMonth && item.adhesionMonth < monthKey);
      const isLegacyCancelledUnattributed = item.status === 'cancelled' && !item.cancelledMonth;
      const cancelledBeforeMonth = Boolean(item.cancelledMonth && item.cancelledMonth < monthKey);

      if (joinedBeforeMonth && !isLegacyCancelledUnattributed && !cancelledBeforeMonth) {
        startingActiveBase += 1;
      }
    }

    const denominator = startingActiveBase > 0 ? startingActiveBase : newAdhesions;
    const rawChurn = denominator > 0 ? (cancellations / denominator) * 100 : 0;
    const churnRate = Number(rawChurn.toFixed(1));
    const netGrowth = newAdhesions - cancellations;
    const endingActiveBase = Math.max(0, startingActiveBase + netGrowth);

    points.push({
      monthKey,
      shortLabel,
      fullMonthLabel,
      newAdhesions,
      cancellations,
      netGrowth,
      startingActiveBase,
      endingActiveBase,
      churnRate,
    });
  }

  const totalAdhesions = points.reduce((acc, p) => acc + p.newAdhesions, 0);
  const totalCancellations = points.reduce((acc, p) => acc + p.cancellations, 0);
  const totalNetGrowth = totalAdhesions - totalCancellations;
  const averageChurnRate =
    points.length > 0
      ? Number((points.reduce((acc, p) => acc + p.churnRate, 0) / points.length).toFixed(1))
      : 0;

  return {
    points,
    totalAdhesions,
    totalCancellations,
    totalNetGrowth,
    averageChurnRate,
    totalConveniadosCount: conveniados.length,
    legacyCancelledWithoutDate,
  };
};

/**
 * Valida se o operador logado possui permissão explícita para visualizar o widget de Adesões & Churn no Dashboard Gerencial.
 * Respeita 100% as permissões granulares configuradas por usuário (independente do rótulo do Perfil base).
 */
export const canViewDashboardAdhesionsChurnWidget = (
  user?: PermissionSubject
): boolean => {
  if (!user || user.active === false) return false;
  if (user.role === 'developer') return true;
  if (user.permissions && typeof user.permissions.dashboardAdhesionsChurnView === 'boolean') {
    return user.permissions.dashboardAdhesionsChurnView;
  }
  // Fallback apenas para sessões antigas salvas antes da criação desta flag granular
  return user.role === 'admin' || user.role === 'supervisor';
};

/**
 * Valida se o operador possui permissão granular para visualizar os Logs de Auditoria
 * no painel Sistema e no menu Relatórios (respeita 100% as seleções módulo a módulo).
 */
export const canViewAuditLogs = (
  user?: PermissionSubject
): boolean => {
  if (!user || user.active === false) return false;
  if (user.role === 'developer') return true;
  if (user.permissions && typeof user.permissions.auditLogsView === 'boolean') {
    return user.permissions.auditLogsView;
  }
  // Fallback apenas para sessões legadas antes da existência do campo auditLogsView
  return user.role === 'admin';
};

export const formatAuditModuleBR = (mod: AuditModule | string): string => {
  switch (mod) {
    case 'auth':
      return 'Autenticação & Acessos';
    case 'clients':
      return 'Clientes & Contratos';
    case 'billing':
      return 'Faturamento & Baixas';
    case 'guides':
      return 'Guias Médicas';
    case 'plans':
      return 'Planos Comerciais';
    case 'partners':
      return 'Parceiros Credenciados';
    case 'users':
      return 'Usuários & Permissões';
    case 'settings':
      return 'Configurações Empresa';
    case 'database':
      return 'Banco de Dados & Sistema';
    case 'audit':
      return 'Auditoria';
    default:
      return String(mod || '-');
  }
};

export const formatAuditActionBR = (action: AuditAction | string): string => {
  switch (action) {
    case 'login':
      return 'Login Realizado';
    case 'login_failed':
      return 'Falha de Login';
    case 'login_blocked':
      return 'Acesso Bloqueado';
    case 'supervisor_verify':
      return 'Validação Supervisor';
    case 'supervisor_bruteforce_lockout':
      return 'Bloqueio Força Bruta (Guia)';
    case 'create':
      return 'Cadastro';
    case 'update':
      return 'Alteração';
    case 'delete':
      return 'Exclusão';
    case 'settle':
      return 'Pagamento / Baixa';
    case 'cancel':
      return 'Cancelamento';
    case 'reactivate':
      return 'Reativação';
    case 'migrate':
      return 'Migração de Tipo';
    case 'authorize_override':
      return 'Autorização Exceção';
    case 'auto_status':
      return 'Status Automático';
    case 'seed':
      return 'Carga Inicial (Seed)';
    case 'db_config':
      return 'Configuração de Banco';
    case 'prune':
      return 'Limpeza de Logs';
    default:
      return String(action || '-');
  }
};

const AUDIT_FIELD_LABELS_PT: Record<string, string> = {
  name: 'Nome',
  username: 'Login',
  role: 'Perfil Base',
  active: 'Ativo',
  email: 'E-mail',
  phone: 'Telefone',
  whatsapp: 'WhatsApp',
  cpf: 'CPF',
  rg: 'RG',
  birthDate: 'Nascimento',
  clientCode: 'Código Cliente',
  clientType: 'Tipo de Cliente',
  membershipDate: 'Data de Adesão',
  cancelledAt: 'Data de Cancelamento',
  reactivatedAt: 'Data de Reativação',
  planId: 'Plano Vinculado',
  dueDay: 'Dia de Vencimento',
  status: 'Situação',
  cardNumber: 'Cartão',
  address: 'Endereço',
  dependents: 'Dependentes',
  dependentsCount: 'Qtd. Dependentes',
  basePrice: 'Mensalidade Base',
  description: 'Descrição',
  popular: 'Destaque Popular',
  totalAmount: 'Valor Total',
  paymentMethod: 'Forma de Pagamento',
  paymentStatus: 'Status Pagamento',
  paidAt: 'Data/Hora da Baixa',
  receivedByUserName: 'Operador Recebedor',
  dueDate: 'Vencimento',
  referenceMonth: 'Competência',
  boletoCode: 'Identificador Boleto',
  guideNumber: 'Número da Guia',
  partnerName: 'Parceiro',
  specialtyName: 'Especialidade/Serviço',
  chargedAmount: 'Valor Cobrado',
  authorizedByUserName: 'Supervisor Autorizador',
  overrideJustification: 'Justificativa Exceção',
  discountPercentage: 'Desconto (%)',
  category: 'Categoria',
  city: 'Cidade',
  specialties: 'Especialidades/Preços',
  portalAccessEnabled: 'Acesso ao Portal Externo',
  portalUsername: 'Login do Portal Externo',
  systemName: 'Nome do Sistema',
  appShortName: 'Nome Curto do App',
  companyName: 'Razão Social',
  tradeName: 'Nome Fantasia',
  appIconUrl: 'Ícone do Aplicativo',
  appIcons: 'Ícones PWA Gerados',
  cnpj: 'CNPJ',
  pixKeyType: 'Tipo Chave Pix',
  pixKey: 'Chave Pix',
  whatsappBillingTemplate: 'Modelo Mensagem WhatsApp',
  permissions: 'Permissões Granulares',
  deletedCount: 'Registros Removidos',
  cutoffDate: 'Data Limite Corte',
  lastLoginAt: 'Último Login',
  authOutcome: 'Resultado do Acesso',
  reasonCode: 'Código do Motivo',
  targetUsername: 'Usuário Informado',
  remainingAttempts: 'Tentativas Restantes',
  lockedOut: 'Bloqueio Temporário',
  lockoutSeconds: 'Segundos de Bloqueio',
  supervisorUsername: 'Login do Supervisor',
  supervisorName: 'Nome do Supervisor',
  origin: 'Origem da Alteração',
  triggerSource: 'Origem da Execução',
  insertedCounts: 'Registros Inseridos',
  updatedPartnerSpecialties: 'Parceiros Atualizados',
  devUserRestored: 'Usuário DEV Restaurado',
  host: 'Servidor (Host)',
  port: 'Porta',
  database: 'Banco de Dados',
  ssl: 'Conexão SSL',
  envPersisted: 'Arquivo .env Gravado',
};

const SENSITIVE_AUDIT_KEYS = new Set([
  'password',
  'portalPassword',
  'portalPasswordHash',
  'token',
  'pixCode',
  'avatarUrl',
  'connectionString',
  'PGPASSWORD',
  'databaseUrl',
]);

const IGNORED_AUDIT_KEYS = new Set([
  'passwordHashUpgraded',
  'migratedPasswordUsers',
]);

export const sanitizeAuditSnapshot = (data: any): Record<string, any> | null => {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const sanitized: Record<string, any> = {};
  for (const [key, val] of Object.entries(data)) {
    if (SENSITIVE_AUDIT_KEYS.has(key) || IGNORED_AUDIT_KEYS.has(key)) continue;
    if (key === 'logoUrl') {
      sanitized[key] = val ? '[Logotipo Configurado]' : '';
      continue;
    }
    if (key === 'appIconUrl') {
      sanitized[key] = val ? '[Ícone do App Configurado]' : '';
      continue;
    }
    if (key === 'appIcons') {
      sanitized[key] = val && typeof val === 'object' && (val as any).version
        ? `[Ícones PWA v${(val as any).version}]`
        : '';
      continue;
    }
    if (key === 'dependents' && Array.isArray(val)) {
      sanitized[key] = val.map((d: any) => d?.name || d?.id).filter(Boolean);
      continue;
    }
    if (key === 'specialties' && Array.isArray(val)) {
      sanitized[key] = `${val.length} especialidade(s)`;
      continue;
    }
    if (key === 'items' && Array.isArray(val)) {
      sanitized[key] = val.map((it: any) => it?.name || it?.id).filter(Boolean);
      continue;
    }
    sanitized[key] = val;
  }
  return sanitized;
};

export interface AuditDiffItem {
  fieldKey: string;
  fieldLabel: string;
  beforeValue: string;
  afterValue: string;
}

const formatAuditScalar = (val: any): string => {
  if (val === undefined || val === null || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'Sim' : 'Não';
  if (typeof val === 'number') return String(val);
  if (Array.isArray(val)) {
    return val.length === 0 ? 'Nenhum' : val.map((v) => (typeof v === 'object' ? JSON.stringify(v) : String(v))).join(', ');
  }
  if (typeof val === 'object') {
    const entries = Object.entries(val).map(([k, v]) => `${AUDIT_FIELD_LABELS_PT[k] || k}: ${typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : String(v ?? '—')}`);
    return entries.join(' · ');
  }
  return String(val);
};

export const computeAuditDiffItems = (
  beforeData?: Record<string, any> | null,
  afterData?: Record<string, any> | null
): AuditDiffItem[] => {
  const before = beforeData && typeof beforeData === 'object' ? beforeData : {};
  const after = afterData && typeof afterData === 'object' ? afterData : {};
  const allKeys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)]));

  const diffs: AuditDiffItem[] = [];
  for (const key of allKeys) {
    if (SENSITIVE_AUDIT_KEYS.has(key) || IGNORED_AUDIT_KEYS.has(key)) continue;
    const rawBefore = before[key];
    const rawAfter = after[key];
    const strBefore = JSON.stringify(rawBefore ?? null);
    const strAfter = JSON.stringify(rawAfter ?? null);
    if (strBefore !== strAfter) {
      diffs.push({
        fieldKey: key,
        fieldLabel: AUDIT_FIELD_LABELS_PT[key] || key,
        beforeValue: formatAuditScalar(rawBefore),
        afterValue: formatAuditScalar(rawAfter),
      });
    }
  }
  return diffs;
};

export const ALL_USER_PERMISSION_KEYS: Array<keyof UserPermissions> = [
  'dashboardView',
  'dashboardAdhesionsChurnView',
  'clientsView',
  'clientsCreateEdit',
  'clientsDelete',
  'billingView',
  'billingGenerate',
  'billingSettle',
  'cashClosingGeneralView',
  'guidesView',
  'guidesCreate',
  'guidesAuthorizeOverdue',
  'cardsView',
  'reportsView',
  'auditLogsView',
  'partnersManage',
  'plansManage',
  'systemSettings',
  'usersManage',
];

type PermissionSubject = {
  role?: string | null;
  active?: boolean | null;
  permissions?: Partial<UserPermissions> | null;
} | null | undefined;

/**
 * Valida se o operador está ativo e possui uma permissão granular específica marcada como true.
 * O perfil 'developer' mantém acesso integral para depuração e administração técnica.
 */
export const hasUserPermission = (
  user: PermissionSubject,
  permKey: keyof UserPermissions
): boolean => {
  if (!user || user.active === false) return false;
  if (user.role === 'developer') return true;
  return user.permissions?.[permKey] === true;
};

/**
 * Valida se o operador está ativo e possui ao menos uma permissão marcada no sistema.
 */
export const hasAnyUserPermission = (user: PermissionSubject): boolean => {
  if (!user || user.active === false) return false;
  if (user.role === 'developer') return true;
  if (!user.permissions) return false;
  return ALL_USER_PERMISSION_KEYS.some((key) => user.permissions?.[key] === true);
};

export const canViewDashboard = (user: PermissionSubject): boolean =>
  hasUserPermission(user, 'dashboardView');

export const canViewClients = (user: PermissionSubject): boolean =>
  hasUserPermission(user, 'clientsView');

export const canCreateEditClients = (user: PermissionSubject): boolean =>
  hasUserPermission(user, 'clientsCreateEdit');

export const canDeleteClients = (user: PermissionSubject): boolean =>
  hasUserPermission(user, 'clientsDelete');

export const canViewBilling = (user: PermissionSubject): boolean =>
  hasUserPermission(user, 'billingView');

export const canGenerateBilling = (user: PermissionSubject): boolean =>
  hasUserPermission(user, 'billingGenerate');

export const canViewGuides = (user: PermissionSubject): boolean =>
  hasUserPermission(user, 'guidesView');

export const canCreateGuides = (user: PermissionSubject): boolean =>
  hasUserPermission(user, 'guidesCreate');

export const canAccessGuidesModule = (user: PermissionSubject): boolean =>
  canViewGuides(user) || canCreateGuides(user);

export const canViewCards = (user: PermissionSubject): boolean =>
  hasUserPermission(user, 'cardsView');

export const canViewReports = (user: PermissionSubject): boolean =>
  hasUserPermission(user, 'reportsView');

export const canManageUsers = (user: PermissionSubject): boolean =>
  hasUserPermission(user, 'usersManage');

export const canManagePlans = (user: PermissionSubject): boolean =>
  hasUserPermission(user, 'plansManage');

export const canManagePartners = (user: PermissionSubject): boolean =>
  hasUserPermission(user, 'partnersManage');

export const canAccessRegistrationsModule = (user: PermissionSubject): boolean =>
  canManageUsers(user) || canManagePlans(user) || canManagePartners(user);

export const canAccessSystemModule = (user: PermissionSubject): boolean => {
  if (!user || user.active === false) return false;
  if (user.role === 'developer') return true;
  return Boolean(
    hasUserPermission(user, 'systemSettings') ||
    canViewAuditLogs(user)
  );
};

/**
 * Valida se o operador possui permissão granular para visualizar o fechamento de caixa geral
 * (todos os funcionários) e o fechamento mensal completo.
 */
export const canViewCashClosingGeneral = (
  user?: PermissionSubject
): boolean => {
  if (!user || user.active === false) return false;
  if (user.role === 'developer') return true;
  if (user.permissions && typeof user.permissions.cashClosingGeneralView === 'boolean') {
    return user.permissions.cashClosingGeneralView;
  }
  return user.role === 'admin';
};

/**
 * Valida se o operador pode acessar o menu exclusivo de Fechamento de Caixa
 * (possui permissão "Dar Baixa de Pagamentos" OU permissão separada "Visualizar fechamento geral").
 */
export const canAccessCashClosing = (
  user?: PermissionSubject
): boolean => {
  if (!user || user.active === false) return false;
  return Boolean(
    user.role === 'developer' ||
    user.permissions?.billingSettle === true ||
    canViewCashClosingGeneral(user)
  );
};

export const canAccessBillingModule = (user: PermissionSubject): boolean =>
  canViewBilling(user) || canGenerateBilling(user);

/**
 * Regra única de delegação de recebimento:
 * Apenas Administrador ('admin') e Programador/DEV ('developer') podem selecionar
 * outro funcionário responsável no momento da baixa de pagamentos.
 */
export const canDelegatePaymentOperator = (
  user?: { role?: string | null; active?: boolean | null } | null
): boolean => {
  if (!user || user.active === false) return false;
  return user.role === 'admin' || user.role === 'developer';
};

/**
 * Valida se o operador possui permissão para registrar baixas de pagamento.
 */
export const canSettlePayments = (
  user?: PermissionSubject,
  options?: { allowGuideFallback?: boolean }
): boolean => {
  if (!user || user.active === false) return false;
  if (user.role === 'developer') return true;
  if (user.permissions?.billingSettle === true) return true;
  if (options?.allowGuideFallback && user.permissions?.guidesCreate === true) {
    return true;
  }
  return false;
};

export type AppTabId =
  | 'dashboard'
  | 'clients'
  | 'guides_issue'
  | 'guides_history'
  | 'billing_invoices'
  | 'billing_boletos'
  | 'cards'
  | 'reports'
  | 'cash_closing'
  | 'registrations_users'
  | 'registrations_plans'
  | 'registrations_partners'
  | 'system';

export const getPermittedTabs = (user: PermissionSubject): AppTabId[] => {
  if (!user || user.active === false) return [];
  const tabs: AppTabId[] = [];
  if (canViewClients(user)) tabs.push('clients');
  if (canCreateGuides(user)) tabs.push('guides_issue');
  if (canViewGuides(user)) tabs.push('guides_history');
  if (canViewBilling(user)) tabs.push('billing_invoices');
  if (canGenerateBilling(user)) tabs.push('billing_boletos');
  if (canViewCards(user)) tabs.push('cards');
  if (canViewDashboard(user)) tabs.push('dashboard');
  if (canViewReports(user)) tabs.push('reports');
  if (canAccessCashClosing(user)) tabs.push('cash_closing');
  if (canManageUsers(user)) tabs.push('registrations_users');
  if (canManagePlans(user)) tabs.push('registrations_plans');
  if (canManagePartners(user)) tabs.push('registrations_partners');
  if (canAccessSystemModule(user)) tabs.push('system');
  return tabs;
};

export const getFirstPermittedTab = (user: PermissionSubject): AppTabId | null => {
  const tabs = getPermittedTabs(user);
  return tabs.length > 0 ? tabs[0] : null;
};

/**
 * Resolve destinos de navegação (incluindo atalhos legados como 'billing', 'guides' ou 'cadastros')
 * para a aba concreta permitida ao operador.
 */
export const resolveNavigationTab = (
  target: string,
  user: PermissionSubject
): AppTabId | null => {
  const permitted = getPermittedTabs(user);
  if (permitted.length === 0) return null;

  if (permitted.includes(target as AppTabId)) {
    return target as AppTabId;
  }

  if (target === 'guides') {
    if (permitted.includes('guides_issue')) return 'guides_issue';
    if (permitted.includes('guides_history')) return 'guides_history';
  }

  if (target === 'billing') {
    if (permitted.includes('billing_invoices')) return 'billing_invoices';
    if (permitted.includes('billing_boletos')) return 'billing_boletos';
  }

  if (target === 'registrations') {
    if (permitted.includes('registrations_users')) return 'registrations_users';
    if (permitted.includes('registrations_plans')) return 'registrations_plans';
    if (permitted.includes('registrations_partners')) return 'registrations_partners';
  }

  if (target === 'cadastros') {
    if (permitted.includes('system')) return 'system';
  }

  return null;
};

export const formatUserRoleLabelBR = (role?: string | null): string => {
  switch (role) {
    case 'developer':
      return 'Programador (DEV)';
    case 'admin':
      return 'Administrador';
    case 'supervisor':
      return 'Supervisor';
    case 'attendant':
      return 'Atendente';
    default:
      return String(role || 'Operador');
  }
};

export const formatPaymentMethodBR = (method?: PaymentMethod | string): string => {
  switch (method) {
    case 'pix':
      return 'Pix';
    case 'cash':
      return 'Dinheiro';
    case 'credit_card':
      return 'Cartão';
    case 'boleto':
      return 'Boleto';
    default:
      return String(method || 'Pix');
  }
};

export const formatPaymentMethodLabel = (method?: PaymentMethod | string): string => {
  switch (method) {
    case 'pix':
      return 'Pix';
    case 'cash':
      return 'Dinheiro';
    case 'credit_card':
      return 'Cartão de Débito / Crédito';
    case 'boleto':
      return 'Boleto Bancário';
    default:
      return String(method || 'Pix');
  }
};

const extractSortTimestampKey = (paidAtBr: string, paidDateIso: string): string => {
  const timeMatch = String(paidAtBr || '').match(/(\d{2}):(\d{2})(?::(\d{2}))?/);
  const timePart = timeMatch
    ? `${timeMatch[1]}:${timeMatch[2]}:${timeMatch[3] || '00'}`
    : '00:00:00';
  return `${paidDateIso || '0000-00-00'} ${timePart}`;
};

/**
 * Consolida recebimentos pagos de Faturas (mensalidades/avulsas) e Guias Médicas
 * evitando duplicidade quando uma Guia possui uma Fatura espelho vinculada (guideId).
 */
export const extractDeduplicatedCashReceipts = (
  invoices: Invoice[] = [],
  guides: MedicalGuide[] = []
): CashReceiptItem[] => {
  const paidGuides = guides.filter((g) => g.paymentStatus === 'paid');
  const paidGuideIds = new Set(paidGuides.map((g) => g.id));

  const items: CashReceiptItem[] = [];

  for (const g of paidGuides) {
    const rawDate = g.paidAt || g.issuedAt;
    const paidDateIso = normalizeDateToIso(rawDate);
    const paidAt = formatDateTimeBR(rawDate);
    items.push({
      id: `guide_${g.id}`,
      origin: 'guide',
      documentCode: g.guideNumber,
      clientId: g.clientId,
      clientName: g.clientName,
      patientName: g.patientName,
      description: `${g.specialtyName} · ${g.partnerName}`,
      paymentMethod: (g.paymentMethod || 'pix') as PaymentMethod,
      paidAt,
      paidDateIso,
      amount: Number(g.chargedAmount || 0),
      operatorUserId: g.receivedByUserId || 'sem_operador',
      operatorName: g.receivedByUserName || 'Operador não identificado',
    });
  }

  for (const inv of invoices) {
    if (inv.status !== 'paid') continue;
    // Evita contagem dupla caso a Guia correspondente já esteja computada
    if (inv.guideId && paidGuideIds.has(inv.guideId)) continue;

    const rawDate = inv.paidAt || inv.dueDate;
    const paidDateIso = normalizeDateToIso(rawDate);
    const paidAt = formatDateTimeBR(rawDate);
    const isGuideOrigin = Boolean(inv.guideId);

    items.push({
      id: `inv_${inv.id}`,
      origin: isGuideOrigin ? 'guide' : 'invoice',
      documentCode: inv.boletoCode || inv.id,
      clientId: inv.clientId,
      clientName: inv.clientName,
      description: isGuideOrigin ? inv.referenceMonth : `Mensalidade Ref. ${inv.referenceMonth}`,
      paymentMethod: (inv.paymentMethod || 'pix') as PaymentMethod,
      paidAt,
      paidDateIso,
      amount: Number(inv.totalAmount || 0),
      operatorUserId: inv.receivedByUserId || 'sem_operador',
      operatorName: inv.receivedByUserName || 'Operador não identificado',
    });
  }

  return items.sort((a, b) => {
    const ka = extractSortTimestampKey(a.paidAt, a.paidDateIso);
    const kb = extractSortTimestampKey(b.paidAt, b.paidDateIso);
    return kb.localeCompare(ka);
  });
};

export const computeCashClosingBreakdown = (
  items: CashReceiptItem[] = []
): CashClosingBreakdown => {
  let totalAmount = 0;
  let totalPix = 0;
  let totalCash = 0;
  let totalCreditCard = 0;
  let totalBoleto = 0;
  let invoicesTotal = 0;
  let guidesTotal = 0;
  let invoicesCount = 0;
  let guidesCount = 0;

  for (const item of items) {
    const amt = Number(item.amount || 0);
    totalAmount += amt;

    if (item.paymentMethod === 'pix') totalPix += amt;
    else if (item.paymentMethod === 'cash') totalCash += amt;
    else if (item.paymentMethod === 'credit_card') totalCreditCard += amt;
    else if (item.paymentMethod === 'boleto') totalBoleto += amt;
    else totalPix += amt;

    if (item.origin === 'guide') {
      guidesTotal += amt;
      guidesCount += 1;
    } else {
      invoicesTotal += amt;
      invoicesCount += 1;
    }
  }

  return {
    totalAmount: Number(totalAmount.toFixed(2)),
    transactionsCount: items.length,
    totalPix: Number(totalPix.toFixed(2)),
    totalCash: Number(totalCash.toFixed(2)),
    totalCreditCard: Number(totalCreditCard.toFixed(2)),
    totalBoleto: Number(totalBoleto.toFixed(2)),
    invoicesTotal: Number(invoicesTotal.toFixed(2)),
    guidesTotal: Number(guidesTotal.toFixed(2)),
    invoicesCount,
    guidesCount,
  };
};

export const computeMonthlyEmployeeSummary = (
  monthlyItems: CashReceiptItem[] = [],
  monthlyClosings: CashClosing[] = [],
  users: User[] = []
): MonthlyEmployeeCashSummary[] => {
  const userMap = new Map<string, User>(users.map((u) => [u.id, u]));
  const itemsByOp = new Map<string, CashReceiptItem[]>();
  const closedDatesByOp = new Map<string, Set<string>>();
  const fallbackNames = new Map<string, { name: string; username: string }>();

  for (const item of monthlyItems) {
    const opId = item.operatorUserId || 'sem_operador';
    if (!itemsByOp.has(opId)) itemsByOp.set(opId, []);
    itemsByOp.get(opId)!.push(item);
    if (!fallbackNames.has(opId)) {
      const u = userMap.get(opId);
      fallbackNames.set(opId, {
        name: u?.name || item.operatorName || 'Operador não identificado',
        username: u?.username || opId,
      });
    }
  }

  for (const closing of monthlyClosings) {
    const opId = closing.operatorUserId || 'sem_operador';
    if (!closedDatesByOp.has(opId)) closedDatesByOp.set(opId, new Set());
    if (closing.closingDate) closedDatesByOp.get(opId)!.add(closing.closingDate);
    if (!fallbackNames.has(opId)) {
      const u = userMap.get(opId);
      fallbackNames.set(opId, {
        name: u?.name || closing.operatorName,
        username: u?.username || closing.operatorUsername,
      });
    }
  }

  const allOperatorIds = Array.from(new Set([...itemsByOp.keys(), ...closedDatesByOp.keys()]));

  const summaries: MonthlyEmployeeCashSummary[] = allOperatorIds.map((opId) => {
    const opItems = itemsByOp.get(opId) || [];
    const breakdown = computeCashClosingBreakdown(opItems);
    const meta = fallbackNames.get(opId) || { name: opId, username: opId };
    return {
      operatorUserId: opId,
      operatorName: meta.name,
      operatorUsername: meta.username,
      closedDaysCount: closedDatesByOp.get(opId)?.size || 0,
      ...breakdown,
    };
  });

  return summaries.sort((a, b) => {
    if (b.totalAmount !== a.totalAmount) return b.totalAmount - a.totalAmount;
    return a.operatorName.localeCompare(b.operatorName, 'pt-BR');
  });
};

export interface MonthlyReceivedRevenuePoint {
  monthKey: string;              // YYYY-MM
  shortLabel: string;            // Ex: Nov/26
  fullMonthLabel: string;        // Ex: Novembro de 2026
  mensalidadesAmount: number;    // Faturas pagas de mensalidades/planos
  guidesAmount: number;          // Faturas pagas vinculadas a guias médicas (guideId)
  totalAmount: number;           // Receita total recebida no mês
  mensalidadesCount: number;
  guidesCount: number;
  paidCount: number;
  variationPercent: number | null; // Variação % comparada ao mês anterior
}

export interface MonthlyReceivedRevenueSeriesResult {
  points: MonthlyReceivedRevenuePoint[];
  totalReceivedAmount: number;
  totalMensalidadesAmount: number;
  totalGuidesAmount: number;
  averageMonthlyAmount: number;
  totalPaidCount: number;
  fallbackDueDateCount: number;
}

/**
 * Calcula a série comparativa dos últimos 6 meses de receitas recebidas,
 * filtrando exclusivamente faturas com status 'paid' e agrupando pela data da baixa (paidAt).
 * Separa mensalidades de convênio vs. guias de atendimento (guideId).
 */
export const calculateMonthlyReceivedRevenueSeries = (
  invoices: Invoice[] = [],
  monthsCount: number = 6,
  referenceDateIso?: string
): MonthlyReceivedRevenueSeriesResult => {
  const todayIso = referenceDateIso || getCurrentDateIsoBR();
  const [refYearStr, refMonthStr] = todayIso.split('-');
  const refYear = parseInt(refYearStr, 10) || new Date().getFullYear();
  const refMonth = parseInt(refMonthStr, 10) || (new Date().getMonth() + 1);

  const buckets = new Map<
    string,
    {
      mensalidadesAmount: number;
      guidesAmount: number;
      mensalidadesCount: number;
      guidesCount: number;
    }
  >();

  const monthOrder: Array<{
    monthKey: string;
    shortLabel: string;
    fullMonthLabel: string;
  }> = [];

  for (let offset = monthsCount - 1; offset >= 0; offset--) {
    let targetMonth = refMonth - offset;
    let targetYear = refYear;
    while (targetMonth <= 0) {
      targetMonth += 12;
      targetYear -= 1;
    }

    const monthKey = `${targetYear}-${String(targetMonth).padStart(2, '0')}`;
    const shortLabel = `${SHORT_MONTH_NAMES[targetMonth - 1]}/${String(targetYear).slice(-2)}`;
    const fullMonthLabel = `${MONTH_NAMES[targetMonth - 1]} de ${targetYear}`;

    monthOrder.push({ monthKey, shortLabel, fullMonthLabel });
    buckets.set(monthKey, {
      mensalidadesAmount: 0,
      guidesAmount: 0,
      mensalidadesCount: 0,
      guidesCount: 0,
    });
  }

  let fallbackDueDateCount = 0;

  for (const inv of invoices) {
    // Filtro rigoroso: apenas faturas com status 'paid'
    if (!inv || inv.status !== 'paid') continue;

    const paidIso = normalizeDateToIso(inv.paidAt);
    const effectiveIso = paidIso || normalizeDateToIso(inv.dueDate);
    if (!effectiveIso) continue;

    const monthKey = effectiveIso.slice(0, 7);
    const bucket = buckets.get(monthKey);
    if (!bucket) continue;

    if (!paidIso) {
      fallbackDueDateCount += 1;
    }

    const amount = Number(inv.totalAmount || 0);
    const isGuideOrigin = Boolean(inv.guideId || (inv.id && inv.id.startsWith('inv_gui_')));

    if (isGuideOrigin) {
      bucket.guidesAmount += amount;
      bucket.guidesCount += 1;
    } else {
      bucket.mensalidadesAmount += amount;
      bucket.mensalidadesCount += 1;
    }
  }

  const points: MonthlyReceivedRevenuePoint[] = monthOrder.map((meta, idx) => {
    const b = buckets.get(meta.monthKey)!;
    const mensalidadesAmount = Number(b.mensalidadesAmount.toFixed(2));
    const guidesAmount = Number(b.guidesAmount.toFixed(2));
    const totalAmount = Number((mensalidadesAmount + guidesAmount).toFixed(2));
    const paidCount = b.mensalidadesCount + b.guidesCount;

    let variationPercent: number | null = null;
    if (idx > 0) {
      const prevMeta = monthOrder[idx - 1];
      const prevBucket = buckets.get(prevMeta.monthKey)!;
      const prevTotal = Number((prevBucket.mensalidadesAmount + prevBucket.guidesAmount).toFixed(2));
      if (prevTotal > 0) {
        variationPercent = Number((((totalAmount - prevTotal) / prevTotal) * 100).toFixed(1));
      }
    }

    return {
      monthKey: meta.monthKey,
      shortLabel: meta.shortLabel,
      fullMonthLabel: meta.fullMonthLabel,
      mensalidadesAmount,
      guidesAmount,
      totalAmount,
      mensalidadesCount: b.mensalidadesCount,
      guidesCount: b.guidesCount,
      paidCount,
      variationPercent,
    };
  });

  const totalMensalidadesAmount = Number(
    points.reduce((acc, p) => acc + p.mensalidadesAmount, 0).toFixed(2)
  );
  const totalGuidesAmount = Number(
    points.reduce((acc, p) => acc + p.guidesAmount, 0).toFixed(2)
  );
  const totalReceivedAmount = Number((totalMensalidadesAmount + totalGuidesAmount).toFixed(2));
  const totalPaidCount = points.reduce((acc, p) => acc + p.paidCount, 0);
  const averageMonthlyAmount =
    points.length > 0 ? Number((totalReceivedAmount / points.length).toFixed(2)) : 0;

  return {
    points,
    totalReceivedAmount,
    totalMensalidadesAmount,
    totalGuidesAmount,
    averageMonthlyAmount,
    totalPaidCount,
    fallbackDueDateCount,
  };
};
