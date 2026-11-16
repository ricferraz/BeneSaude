import {
  Client,
  Invoice,
  BenefitUsage,
  Plan,
  Partner,
  CompanySettings,
  User,
  MedicalGuide,
  AuditLog,
  CashClosing,
  CashReceiptItem,
} from '../types';
import { loadStoredData, persistAllData } from '../data/mockData';

export interface DatabaseStatus {
  connected: boolean;
  configured: boolean;
  serverTime?: string;
  version?: string;
  error?: string;
  message?: string;
  hint?: string;
  config?: {
    host: string;
    port: string;
    user: string;
    database: string;
    hasPassword: boolean;
    ssl: boolean;
    databaseUrlMasked: string;
  };
  stats?: {
    clients: number;
    invoices: number;
  };
  security?: {
    rlsEnabled: boolean;
    securedTables: string[];
    totalTables: number;
    status: string;
  };
}

export interface BootstrapData {
  isPostgres: boolean;
  clients: Client[];
  invoices: Invoice[];
  usages: BenefitUsage[];
  plans: Plan[];
  partners: Partner[];
  settings: CompanySettings;
  users: User[];
  guides: MedicalGuide[];
}

/**
 * Consulta o status atual de conexão com o banco de dados PostgreSQL
 */
export async function fetchDatabaseStatus(): Promise<DatabaseStatus> {
  try {
    const res = await fetch('/api/status');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err: any) {
    return {
      connected: false,
      configured: false,
      message: 'Não foi possível se comunicar com o backend Express.',
      error: err.message || String(err),
    };
  }
}

/**
 * Carrega todos os dados iniciais do PostgreSQL com fallback automático para localStorage
 */
export async function loadInitialData(): Promise<BootstrapData> {
  try {
    const token = getAuthToken();
    const res = await fetch('/api/bootstrap', {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (res.ok) {
      const data: BootstrapData = await res.json();
      if (data && (data.isPostgres || (data.clients && data.clients.length > 0))) {
        persistAllData(
          data.clients || [],
          data.invoices || [],
          data.usages || [],
          data.plans || [],
          data.partners || [],
          data.settings,
          data.users || [],
          data.guides || []
        );
        return data;
      }
    }
  } catch (err) {
    console.warn('Backend indisponível, carregando via cache local:', err);
  }

  // Fallback transparente
  const fallback = loadStoredData();
  return {
    isPostgres: false,
    clients: fallback.clients,
    invoices: fallback.invoices,
    usages: fallback.usages,
    plans: fallback.plans,
    partners: fallback.partners,
    settings: fallback.settings,
    users: fallback.users || [],
    guides: fallback.guides || [],
  };
}

export interface LoginApiResponse {
  success: boolean;
  user?: User;
  token?: string;
  code?: string;
  message?: string;
  error?: string;
  isNetworkError?: boolean;
  lockedOut?: boolean;
  lockoutSeconds?: number;
  remainingAttempts?: number;
}

// Armazenamento em memória e persistência do token de sessão criptográfico
let memoryAuthToken: string | null =
  (typeof window !== 'undefined'
    ? localStorage.getItem('benesaude_auth_token') || sessionStorage.getItem('benesaude_auth_token')
    : null);

export function setAuthToken(token: string | null, rememberMe: boolean = true) {
  memoryAuthToken = token;
  if (typeof window === 'undefined') return;
  if (token) {
    if (rememberMe) {
      localStorage.setItem('benesaude_auth_token', token);
    } else {
      sessionStorage.setItem('benesaude_auth_token', token);
    }
  } else {
    localStorage.removeItem('benesaude_auth_token');
    sessionStorage.removeItem('benesaude_auth_token');
  }
}

export function getAuthToken(): string | null {
  if (memoryAuthToken) return memoryAuthToken;
  if (typeof window !== 'undefined') {
    return localStorage.getItem('benesaude_auth_token') || sessionStorage.getItem('benesaude_auth_token');
  }
  return null;
}

/**
 * Retorna os headers de requisição incluindo o Bearer Token assinado contra acesso lateral (OWASP A01)
 */
export function getAuthHeaders(requesterRole?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const token = getAuthToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (requesterRole) {
    headers['x-user-role'] = requesterRole;
  }
  return headers;
}

/**
 * Autenticação de Usuário com Proteção contra Força Bruta e Emissão de Token Seguro
 */
export async function loginApi(
  username: string,
  password: string,
  rememberMe: boolean = true
): Promise<LoginApiResponse> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const rawText = await res.text();
    let parsed: any = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsed = null;
    }

    if (!parsed || typeof parsed !== 'object') {
      if (res.status === 403) {
        return {
          success: false,
          code: 'FORBIDDEN',
          message: 'Usuário inativo ou sem permissão de acesso. Contate o administrador do sistema.',
        };
      }
      if (res.status === 401) {
        return {
          success: false,
          message: 'Usuário ou senha incorretos.',
        };
      }
      return {
        success: false,
        isNetworkError: true,
        message: 'Falha de comunicação com o servidor de autenticação.',
      };
    }

    const normalizedMessage =
      parsed.message ||
      parsed.error ||
      (!res.ok
        ? res.status === 403
          ? 'Usuário inativo ou sem permissão de acesso. Contate o administrador do sistema.'
          : 'Usuário ou senha incorretos.'
        : undefined);

    const result: LoginApiResponse = {
      ...parsed,
      success: Boolean(parsed.success && res.ok),
      message: normalizedMessage,
    };

    if (result.success && result.token) {
      setAuthToken(result.token, rememberMe);
    }
    return result;
  } catch {
    return {
      success: false,
      isNetworkError: true,
      message: 'Falha de comunicação com o servidor de autenticação.',
    };
  }
}

/**
 * Consulta o estado atualizado (ativo e permissões ao vivo) da sessão autenticada no servidor.
 */
export async function fetchCurrentSessionUserApi(): Promise<{
  success: boolean;
  user?: User;
  revoked?: boolean;
  code?: string;
  message?: string;
}> {
  const token = getAuthToken();
  if (!token) {
    return { success: false };
  }
  try {
    const res = await fetch('/api/auth/me', {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 || res.status === 403) {
      return {
        success: false,
        revoked: true,
        code: data.code,
        message: data.error || data.message || 'Sessão encerrada pelo administrador.',
      };
    }
    if (!res.ok || !data.user) {
      return { success: false };
    }
    return {
      success: true,
      user: data.user,
    };
  } catch {
    return { success: false };
  }
}

/**
 * Validação de Senha de Supervisor para Autorização de Guias
 */
export async function verifySupervisorApi(
  username: string,
  password: string
): Promise<{ success: boolean; supervisor?: { id: string; name: string; role: string }; message?: string }> {
  try {
    const res = await fetch('/api/auth/verify-supervisor', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ username, password }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, message: 'Falha ao validar supervisor.' };
  }
}

/**
 * Cria ou atualiza um usuário no sistema (RBAC protegido por Bearer Token)
 */
export async function saveUserApi(
  user: User,
  isNew: boolean,
  requesterRole?: string
): Promise<{ success: boolean; message?: string }> {
  try {
    const url = isNew ? '/api/users' : `/api/users/${user.id}`;
    const method = isNew ? 'POST' : 'PUT';
    const res = await fetch(url, {
      method,
      headers: getAuthHeaders(requesterRole),
      body: JSON.stringify(user),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, message: data.error || data.message || 'Erro ao salvar usuário no servidor.' };
    }
    return { success: true };
  } catch (err: any) {
    console.warn('Falha na sincronização do usuário com PostgreSQL:', err);
    return { success: false, message: err.message || 'Erro de comunicação ao salvar usuário.' };
  }
}

export async function deleteUserApi(userId: string, requesterRole?: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/users/${userId}`, {
      method: 'DELETE',
      headers: getAuthHeaders(requesterRole),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Cria ou atualiza um cliente no PostgreSQL
 */
export async function saveClientApi(client: Client, isNew: boolean): Promise<boolean> {
  try {
    const url = isNew ? '/api/clients' : `/api/clients/${client.id}`;
    const method = isNew ? 'POST' : 'PUT';
    const res = await fetch(url, {
      method,
      headers: getAuthHeaders(),
      body: JSON.stringify(client),
    });
    return res.ok;
  } catch (err) {
    console.warn('Falha na sincronização do cliente com PostgreSQL:', err);
    return false;
  }
}

/**
 * Exclui um cliente e seus dependentes no PostgreSQL
 */
export async function deleteClientApi(clientId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/clients/${clientId}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    return res.ok;
  } catch (err) {
    console.warn('Falha ao excluir cliente no PostgreSQL:', err);
    return false;
  }
}

/**
 * Cria ou atualiza uma fatura individual no PostgreSQL
 */
export async function saveInvoiceApi(invoice: Invoice, isNew: boolean = false): Promise<boolean> {
  try {
    const url = isNew ? '/api/invoices' : `/api/invoices/${invoice.id}`;
    const method = isNew ? 'POST' : 'PUT';
    const res = await fetch(url, {
      method,
      headers: getAuthHeaders(),
      body: JSON.stringify(invoice),
    });
    return res.ok;
  } catch (err) {
    console.warn('Falha ao salvar fatura no PostgreSQL:', err);
    return false;
  }
}

/**
 * Insere lote de faturas de mensalidades no PostgreSQL
 */
export async function saveInvoicesBatchApi(invoices: Invoice[]): Promise<boolean> {
  try {
    const res = await fetch('/api/invoices/batch', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ invoices }),
    });
    return res.ok;
  } catch (err) {
    console.warn('Falha ao salvar lote de faturas no PostgreSQL:', err);
    return false;
  }
}

export interface SettlePaymentPayload {
  invoiceId?: string;
  guideId?: string;
  paidAt: string;
  paymentMethod: string;
  receivedByUserId?: string;
  receivedByUserName?: string;
  invoiceSnapshot?: Invoice;
  guideSnapshot?: MedicalGuide;
}

export interface SettlePaymentResult {
  success: boolean;
  isNetworkError?: boolean;
  error?: string;
  invoice?: Invoice | null;
  guide?: MedicalGuide | null;
  paidAt?: string;
  paymentMethod?: string;
  receivedByUserId?: string;
  receivedByUserName?: string;
  clientStatus?: string | null;
}

/**
 * Serviço centralizado e atômico para baixa de pagamentos (Faturas e Guias Médicas vinculadas)
 */
export async function settlePaymentApi(payload: SettlePaymentPayload): Promise<SettlePaymentResult> {
  try {
    const res = await fetch('/api/payments/settle', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        isNetworkError: false,
        error: data.error || data.message || `Erro HTTP ${res.status} ao registrar baixa.`,
      };
    }
    return {
      success: true,
      invoice: data.invoice ?? null,
      guide: data.guide ?? null,
      paidAt: data.paidAt,
      paymentMethod: data.paymentMethod,
      receivedByUserId: data.receivedByUserId,
      receivedByUserName: data.receivedByUserName,
      clientStatus: data.clientStatus ?? null,
    };
  } catch (err: any) {
    console.warn('Falha de rede ao registrar baixa unificada no PostgreSQL:', err);
    return {
      success: false,
      isNetworkError: true,
      error: err?.message || 'Sem conexão com o servidor.',
    };
  }
}

/**
 * Registra a baixa de pagamento da fatura com identificação do operador e timestamp GMT-3
 */
export async function settleInvoiceApi(
  invoiceId: string,
  data: {
    paidAt: string;
    paymentMethod: string;
    receivedByUserId?: string;
    receivedByUserName?: string;
    invoiceSnapshot?: Invoice;
    guideSnapshot?: MedicalGuide;
  }
): Promise<boolean> {
  const result = await settlePaymentApi({
    invoiceId,
    guideId: data.guideSnapshot?.id || data.invoiceSnapshot?.guideId,
    paidAt: data.paidAt,
    paymentMethod: data.paymentMethod,
    receivedByUserId: data.receivedByUserId,
    receivedByUserName: data.receivedByUserName,
    invoiceSnapshot: data.invoiceSnapshot,
    guideSnapshot: data.guideSnapshot,
  });
  return result.success;
}

/**
 * Cria ou atualiza um parceiro credenciado com tabela de especialidades
 */
export async function savePartnerApi(partner: Partner, isNew: boolean): Promise<boolean> {
  try {
    const url = isNew ? '/api/partners' : `/api/partners/${partner.id}`;
    const method = isNew ? 'POST' : 'PUT';
    const res = await fetch(url, {
      method,
      headers: getAuthHeaders(),
      body: JSON.stringify(partner),
    });
    return res.ok;
  } catch (err) {
    console.warn('Falha ao salvar parceiro no PostgreSQL:', err);
    return false;
  }
}

export async function deletePartnerApi(partnerId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/partners/${partnerId}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Cria ou atualiza um plano de benefícios no PostgreSQL
 */
export async function savePlanApi(plan: Plan, isNew: boolean): Promise<boolean> {
  try {
    const url = isNew ? '/api/plans' : `/api/plans/${plan.id}`;
    const method = isNew ? 'POST' : 'PUT';
    const res = await fetch(url, {
      method,
      headers: getAuthHeaders(),
      body: JSON.stringify(plan),
    });
    return res.ok;
  } catch (err) {
    console.warn('Falha ao salvar plano no PostgreSQL:', err);
    return false;
  }
}

/**
 * Exclui um plano de benefícios no PostgreSQL
 */
export async function deletePlanApi(planId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/plans/${planId}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    return res.ok;
  } catch (err) {
    console.warn('Falha ao excluir plano no PostgreSQL:', err);
    return false;
  }
}

/**
 * Cria uma Guia de Atendimento e opcionalmente sua fatura vinculada
 */
export interface SaveMedicalGuideResult {
  success: boolean;
  isNetworkError?: boolean;
  error?: string;
  guide?: MedicalGuide;
  invoice?: Invoice;
}

export async function saveMedicalGuideApi(
  guide: MedicalGuide,
  invoice?: Invoice
): Promise<SaveMedicalGuideResult> {
  try {
    const res = await fetch('/api/guides', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ guide, invoice }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data?.success === false) {
      return {
        success: false,
        isNetworkError: false,
        error:
          data?.error ||
          data?.message ||
          `Erro HTTP ${res.status} ao emitir a guia médica no servidor.`,
      };
    }
    return {
      success: true,
      guide: data?.guide || guide,
      invoice: data?.invoice || invoice,
    };
  } catch (err: any) {
    console.warn('Falha de rede ao salvar guia médica no PostgreSQL:', err);
    return {
      success: false,
      isNetworkError: true,
      error: err?.message || 'Sem conexão com o servidor.',
    };
  }
}

export async function updateMedicalGuideApi(guide: MedicalGuide): Promise<boolean> {
  try {
    const res = await fetch(`/api/guides/${guide.id}`, {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(guide),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Atualiza configurações da empresa no PostgreSQL
 */
export async function saveSettingsApi(settings: CompanySettings): Promise<boolean> {
  try {
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(settings),
    });
    return res.ok;
  } catch (err) {
    console.warn('Falha ao salvar configurações no PostgreSQL:', err);
    return false;
  }
}

/**
 * Executa o seed dos dados iniciais
 */
export async function triggerDatabaseSeedApi(): Promise<{ success: boolean; message: string; counts?: any }> {
  try {
    const res = await fetch('/api/seed', { method: 'POST' });
    return await res.json();
  } catch (err: any) {
    return {
      success: false,
      message: err.message || 'Falha ao solicitar seed.',
    };
  }
}

/**
 * Testa parâmetros de conexão com o PostgreSQL
 */
export async function testDatabaseConnectionApi(params?: {
  host?: string;
  port?: string;
  user?: string;
  password?: string;
  database?: string;
  ssl?: boolean;
  connectionString?: string;
}): Promise<{ success: boolean; message: string; version?: string; serverTime?: string; error?: string; hint?: string; isLocalhost?: boolean }> {
  try {
    const res = await fetch('/api/test-connection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params || {}),
    });
    return await res.json();
  } catch (err: any) {
    return {
      success: false,
      message: 'Falha ao requisitar teste de conexão ao servidor.',
      error: err.message || String(err),
    };
  }
}

/**
 * Salva e aplica nova configuração de PostgreSQL no servidor
 */
export async function saveDatabaseConfigApi(params: {
  host?: string;
  port?: string;
  user?: string;
  password?: string;
  database?: string;
  ssl?: boolean;
  connectionString?: string;
}): Promise<{ success: boolean; message: string; error?: string; config?: any }> {
  try {
    const res = await fetch('/api/save-db-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    return await res.json();
  } catch (err: any) {
    return {
      success: false,
      message: 'Falha ao salvar configuração no servidor.',
      error: err.message || String(err),
    };
  }
}

/**
 * Realiza o download do Dump Completo do Banco de Dados (.sql ou .json)
 * Baixa do host na nuvem para o PC local do operador/programador.
 */
export async function downloadDatabaseDumpApi(
  format: 'sql' | 'json' = 'sql',
  fallbackData?: any
): Promise<{ success: boolean; filename: string; sizeBytes?: number; error?: string }> {
  const filenameDate = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = format === 'sql' ? `dump_benesaude_${filenameDate}.sql` : `backup_benesaude_${filenameDate}.json`;

  try {
    const res = await fetch(`/api/db/dump-${format}`);
    if (res.ok) {
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      return { success: true, filename, sizeBytes: blob.size };
    }
  } catch (err) {
    console.warn('Falha no download via API, usando fallback local:', err);
  }

  // Fallback se o servidor estiver operando isolado
  if (fallbackData) {
    const { generateSqlDump, generateJsonDump } = await import('../utils/dbDump');
    const content = format === 'sql' ? generateSqlDump(fallbackData) : generateJsonDump(fallbackData);
    const mimeType = format === 'sql' ? 'application/sql;charset=utf-8' : 'application/json;charset=utf-8';
    const blob = new Blob([content], { type: mimeType });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
    return { success: true, filename, sizeBytes: blob.size };
  }

  return { success: false, filename, error: 'Falha ao gerar e transferir dump.' };
}

/**
 * Consulta os logs de auditoria no servidor (protegido por Bearer Token + permissão granular auditLogsView)
 */
export async function fetchAuditLogsApi(filters?: {
  module?: string;
  action?: string;
  actorUserId?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
  limit?: number;
}): Promise<{ success: boolean; logs: AuditLog[]; total: number; error?: string }> {
  try {
    const params = new URLSearchParams();
    if (filters?.module && filters.module !== 'all') params.set('module', filters.module);
    if (filters?.action && filters.action !== 'all') params.set('action', filters.action);
    if (filters?.actorUserId && filters.actorUserId !== 'all') params.set('actorUserId', filters.actorUserId);
    if (filters?.startDate) params.set('startDate', filters.startDate);
    if (filters?.endDate) params.set('endDate', filters.endDate);
    if (filters?.search) params.set('search', filters.search);
    if (filters?.limit) params.set('limit', String(filters.limit));

    const qs = params.toString();
    const res = await fetch(`/api/audit-logs${qs ? `?${qs}` : ''}`, {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        logs: [],
        total: 0,
        error: data.error || data.message || `Erro HTTP ${res.status} ao consultar logs.`,
      };
    }
    return {
      success: true,
      logs: Array.isArray(data.logs) ? data.logs : [],
      total: Number(data.total ?? data.logs?.length ?? 0),
    };
  } catch (err: any) {
    return {
      success: false,
      logs: [],
      total: 0,
      error: err.message || 'Falha de comunicação ao consultar logs de auditoria.',
    };
  }
}

/**
 * Remove logs de auditoria antigos (exclusivo DEV)
 */
export async function pruneAuditLogsApi(
  olderThanDays: number
): Promise<{ success: boolean; deletedCount: number; message?: string; error?: string }> {
  try {
    const res = await fetch('/api/audit-logs/prune', {
      method: 'DELETE',
      headers: getAuthHeaders(),
      body: JSON.stringify({ olderThanDays }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        deletedCount: 0,
        error: data.error || data.message || 'Não foi possível limpar os logs antigos.',
      };
    }
    return {
      success: true,
      deletedCount: Number(data.deletedCount || 0),
      message: data.message,
    };
  } catch (err: any) {
    return {
      success: false,
      deletedCount: 0,
      error: err.message || 'Falha de comunicação ao limpar logs de auditoria.',
    };
  }
}

/**
 * Consulta fechamentos de caixa diário (respeita RBAC granular no backend)
 */
export async function fetchCashClosingsApi(filters?: {
  date?: string;
  month?: string;
  operatorUserId?: string;
}): Promise<{ success: boolean; closings: CashClosing[]; hasGeneralAccess?: boolean; error?: string }> {
  try {
    const params = new URLSearchParams();
    if (filters?.date) params.set('date', filters.date);
    if (filters?.month) params.set('month', filters.month);
    if (filters?.operatorUserId && filters.operatorUserId !== 'all') {
      params.set('operatorUserId', filters.operatorUserId);
    }

    const qs = params.toString();
    const res = await fetch(`/api/cash-closings${qs ? `?${qs}` : ''}`, {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        closings: [],
        error: data.error || data.message || `Erro HTTP ${res.status} ao consultar fechamentos de caixa.`,
      };
    }
    return {
      success: true,
      closings: Array.isArray(data.closings) ? data.closings : [],
      hasGeneralAccess: Boolean(data.hasGeneralAccess),
    };
  } catch (err: any) {
    return {
      success: false,
      closings: [],
      error: err.message || 'Falha de comunicação ao consultar fechamentos de caixa.',
    };
  }
}

/**
 * Registra um fechamento de caixa diário no servidor (PostgreSQL + Trilha de Auditoria)
 */
export async function createCashClosingApi(payload: {
  closingDate: string;
  operatorUserId: string;
  operatorName: string;
  operatorUsername?: string;
  notes?: string;
  itemsSnapshot: CashReceiptItem[];
}): Promise<{ success: boolean; closing?: CashClosing; error?: string }> {
  try {
    const res = await fetch('/api/cash-closings', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        success: false,
        error: data.error || data.message || `Erro HTTP ${res.status} ao registrar fechamento de caixa.`,
      };
    }
    return {
      success: true,
      closing: data.closing,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || 'Falha de comunicação ao registrar fechamento de caixa.',
    };
  }
}



