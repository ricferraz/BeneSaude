import { Dependent, Plan, PixKeyType, CompanySettings, Invoice } from '../types';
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

export const formatDateBR = (isoDate: string): string => {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return isoDate;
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
  status: 'pcd_unlimited' | 'expired' | 'warning_90' | 'active';
  label: string;
  badgeClass: string;
}

/**
 * Calcula a situação de limite de 21 anos de dependente e condição PCD
 */
export const calculateDependentAgeStatus = (birthDate: string, isPcd: boolean = false): DependentAgeStatus => {
  if (!birthDate) {
    return {
      age: 0,
      birthDateFormatted: '-',
      limitDate: '-',
      limitDateIso: '',
      daysRemaining: 999999,
      isPcd: Boolean(isPcd),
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

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  let age = now.getFullYear() - y;
  const monthDiff = now.getMonth() - (m - 1);
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < d)) {
    age--;
  }

  const limitYear = y + 21;
  const limitDateObj = new Date(limitYear, m - 1, d);
  const pad = (n: number) => String(n).padStart(2, '0');
  const limitDate = `${pad(d)}/${pad(m)}/${limitYear}`;
  const limitDateIso = `${limitYear}-${pad(m)}-${pad(d)}`;
  const birthDateFormatted = `${pad(d)}/${pad(m)}/${y}`;

  if (isPcd) {
    return {
      age,
      birthDateFormatted,
      limitDate: 'Sem limite (PCD)',
      limitDateIso: '',
      daysRemaining: 999999,
      isPcd: true,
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

/**
 * Gera lista de competências futuras para carnês e seleção
 */
export const generateFutureCompetences = (
  startYear: number = 2026,
  startMonth: number = 10,
  count: number = 12
): CompetenceOption[] => {
  const list: CompetenceOption[] = [];
  let m = startMonth;
  let y = startYear;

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
      isCurrentYear: y === startYear,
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
 * Formata qualquer data/timestamp ISO para o padrão brasileiro GMT-3
 */
export const formatDateTimeBR = (dateInput?: string | Date | null): string => {
  if (!dateInput) return '-';
  try {
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
    if (isNaN(d.getTime())) {
      // Se já for uma string no formato BR
      return String(dateInput);
    }
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return String(dateInput);
  }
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

/**
 * Gera código oficial para a Guia de Atendimento (ex: GUA-2026-000101)
 */
export const generateGuideNumber = (seed?: number | string): string => {
  const year = new Date().getFullYear();
  const num = seed ? String(seed).slice(-6) : Math.floor(100000 + Math.random() * 900000);
  return `GUA-${year}-${String(num).padStart(6, '0')}`;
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


