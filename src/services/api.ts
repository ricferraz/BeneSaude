import {
  Client,
  Invoice,
  Plan,
  Partner,
  CompanySettings,
  User,
  MedicalGuide,
  AuditLog,
  CashClosing,
  CashReceiptItem,
} from '../types';

type DbUnavailableListener = (reason: string) => void;
const dbUnavailableListeners = new Set<DbUnavailableListener>();

export function subscribeDbUnavailable(listener: DbUnavailableListener): () => void {
  dbUnavailableListeners.add(listener);
  return () => {
    dbUnavailableListeners.delete(listener);
  };
}

export function notifyDbUnavailable(reason: string) {
  dbUnavailableListeners.forEach((listener) => {
    try {
      listener(reason);
    } catch {
      // ignora erro isolado de listener
    }
  });
}

const DEFAULT_DB_UNAVAILABLE_MSG =
  'Banco de dados PostgreSQL indisponível no momento. Verifique a conexão e tente novamente.';

function isDbUnavailableResponse(status: number, data: any, isStaticHostingNoBackend: boolean): boolean {
  if (isStaticHostingNoBackend) return true;
  if (status === 503) return true;
  if (data && typeof data === 'object' && data.code === 'DB_UNAVAILABLE') return true;
  return false;
}

export interface ApiMutationResult {
  ok: boolean;
  error?: string;
  dbUnavailable?: boolean;
}

export interface DatabaseStatus {
  connected: boolean;
  configured?: boolean;
  status?: string;
  isStaticHosting?: boolean;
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
  plans: Plan[];
  partners: Partner[];
  settings: CompanySettings;
  users: User[];
  guides: MedicalGuide[];
}

export const API_BASE_URL =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
    ? String(import.meta.env.VITE_API_BASE_URL).trim().replace(/\/+$/, '')
    : '';

export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
}

const STATIC_HOSTING_HINT =
  'O Cloudflare Pages/Workers publica apenas os arquivos estáticos do Vite (pasta dist) e não executa o servidor backend Node.js/Express (server.ts) nem conexões TCP com PostgreSQL. Para conectar ao Supabase/PostgreSQL: implante o projeto em um servidor Node.js ("npm start" ou "npx tsx server.ts", como Render, Railway, Fly.io, Cloud Run ou VPS) com DATABASE_URL configurada, ou defina a variável VITE_API_BASE_URL no build do Cloudflare Pages apontando para a URL do seu backend Express.';

interface SafeJsonParseResult<T = any> {
  ok: boolean;
  status: number;
  data: T | null;
  rawText: string;
  isHtmlOrEmpty: boolean;
  isStaticHostingNoBackend: boolean;
}

async function safeParseJsonResponse<T = any>(res: Response): Promise<SafeJsonParseResult<T>> {
  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    rawText = '';
  }

  const trimmed = rawText.trim();
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const looksLikeHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!') ||
    trimmed.toLowerCase().startsWith('<html');

  let data: T | null = null;
  if (trimmed && !looksLikeHtml) {
    try {
      data = JSON.parse(trimmed) as T;
    } catch {
      data = null;
    }
  }

  const isHtmlOrEmpty = !trimmed || looksLikeHtml || data === null;
  const isStaticHostingNoBackend =
    isHtmlOrEmpty && (res.status === 404 || res.status === 405 || res.status === 501 || res.ok);

  return {
    ok: res.ok,
    status: res.status,
    data,
    rawText: trimmed,
    isHtmlOrEmpty,
    isStaticHostingNoBackend,
  };
}

/**
 * Consulta o status público mínimo de conexão com o banco de dados PostgreSQL
 */
export async function fetchDatabaseStatus(): Promise<DatabaseStatus> {
  try {
    const res = await fetch(buildApiUrl('/api/status'));
    const parsed = await safeParseJsonResponse<DatabaseStatus>(res);
    if (parsed.isStaticHostingNoBackend || !parsed.data || !parsed.ok) {
      return {
        connected: false,
        configured: false,
        status: 'unavailable',
        isStaticHosting: parsed.isStaticHostingNoBackend,
        message: parsed.isStaticHostingNoBackend
          ? 'Backend Node.js/Express (server.ts) não encontrado neste domínio.'
          : 'Não foi possível se comunicar com o backend Express.',
        error: parsed.isStaticHostingNoBackend
          ? `HTTP ${res.status} sem resposta JSON da API (/api/status).`
          : `HTTP ${res.status}`,
        hint: parsed.isStaticHostingNoBackend ? STATIC_HOSTING_HINT : undefined,
      };
    }
    return {
      ...parsed.data,
      connected: Boolean(parsed.data.connected),
      configured: parsed.data.configured ?? Boolean(parsed.data.connected),
    };
  } catch (err: any) {
    return {
      connected: false,
      configured: false,
      status: 'unavailable',
      message: 'Não foi possível se comunicar com o backend Express.',
      error: err.message || String(err),
    };
  }
}

/**
 * Consulta o diagnóstico técnico completo do PostgreSQL (rota restrita a administrador autenticado)
 */
export async function fetchAdminDatabaseStatus(): Promise<DatabaseStatus> {
  const token = getAuthToken();
  if (!token) {
    return fetchDatabaseStatus();
  }
  try {
    const res = await fetch(buildApiUrl('/api/admin/db-status'), {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    const parsed = await safeParseJsonResponse<DatabaseStatus>(res);
    if (res.status === 401 || res.status === 403) {
      return fetchDatabaseStatus();
    }
    if (parsed.isStaticHostingNoBackend || !parsed.data || !parsed.ok) {
      return fetchDatabaseStatus();
    }
    return parsed.data;
  } catch {
    return fetchDatabaseStatus();
  }
}

export interface InitialSetupStatus {
  needsSetup: boolean;
  dbConnected: boolean;
}

export async function fetchInitialSetupStatus(): Promise<InitialSetupStatus> {
  try {
    const res = await fetch(buildApiUrl('/api/auth/setup-status'));
    const parsed = await safeParseJsonResponse<InitialSetupStatus>(res);
    if (parsed.ok && parsed.data) {
      return {
        needsSetup: Boolean(parsed.data.needsSetup),
        dbConnected: Boolean(parsed.data.dbConnected),
      };
    }
    return { needsSetup: false, dbConnected: false };
  } catch {
    return { needsSetup: false, dbConnected: false };
  }
}

export interface SetupInitialAdminPayload {
  name: string;
  username: string;
  password: string;
  email?: string;
  systemName?: string;
  companyName?: string;
}

export interface SetupInitialAdminResponse {
  success: boolean;
  user?: User;
  token?: string;
  settings?: CompanySettings;
  message?: string;
  alreadyInitialized?: boolean;
}

export async function setupInitialAdminApi(
  payload: SetupInitialAdminPayload
): Promise<SetupInitialAdminResponse> {
  try {
    const res = await fetch(buildApiUrl('/api/auth/setup-admin'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const parsed = await safeParseJsonResponse<any>(res);
    const data = parsed.data || {};
    if (res.status === 409) {
      return {
        success: false,
        alreadyInitialized: true,
        message: data.message || 'O sistema já possui um administrador cadastrado.',
      };
    }
    if (!res.ok || !data.success || !data.user) {
      return {
        success: false,
        message: data.message || data.error || 'Não foi possível criar o administrador inicial.',
      };
    }
    if (data.token) {
      setAuthToken(data.token, true);
    }
    return {
      success: true,
      user: data.user,
      token: data.token,
      settings: data.settings,
    };
  } catch {
    return {
      success: false,
      message: 'Falha de comunicação com o servidor ao configurar o administrador inicial.',
    };
  }
}

export interface LoadInitialDataResult {
  ok: boolean;
  data?: BootstrapData;
  dbUnavailable?: boolean;
  error?: string;
}

/**
 * Carrega todos os dados iniciais exclusivamente do PostgreSQL (sem fallback offline)
 */
export async function loadInitialData(): Promise<LoadInitialDataResult> {
  try {
    const token = getAuthToken();
    const res = await fetch(buildApiUrl('/api/bootstrap'), {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    const parsed = await safeParseJsonResponse<BootstrapData & { error?: string; message?: string; code?: string }>(res);

    if (isDbUnavailableResponse(res.status, parsed.data, parsed.isStaticHostingNoBackend)) {
      const reason =
        parsed.data?.error ||
        parsed.data?.message ||
        (parsed.isStaticHostingNoBackend
          ? 'Backend Node.js/Express indisponível neste endereço.'
          : DEFAULT_DB_UNAVAILABLE_MSG);
      notifyDbUnavailable(reason);
      return { ok: false, dbUnavailable: true, error: reason };
    }

    if (parsed.ok && parsed.data && parsed.data.isPostgres) {
      return { ok: true, data: parsed.data };
    }

    const reason =
      parsed.data?.error ||
      parsed.data?.message ||
      `Falha ao carregar dados do banco de dados (HTTP ${res.status}).`;
    return { ok: false, dbUnavailable: true, error: reason };
  } catch (err: any) {
    const reason = err?.message || 'Não foi possível se conectar ao servidor PostgreSQL.';
    notifyDbUnavailable(reason);
    return { ok: false, dbUnavailable: true, error: reason };
  }
}

export interface LoginApiResponse {
  success: boolean;
  user?: User;
  token?: string;
  code?: string;
  message?: string;
  error?: string;
  isNetworkError?: boolean;
  dbUnavailable?: boolean;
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
    const res = await fetch(buildApiUrl('/api/auth/login'), {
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
      if (res.status === 503) {
        notifyDbUnavailable(DEFAULT_DB_UNAVAILABLE_MSG);
        return {
          success: false,
          dbUnavailable: true,
          message: DEFAULT_DB_UNAVAILABLE_MSG,
        };
      }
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
      notifyDbUnavailable('Falha de comunicação com o servidor de autenticação.');
      return {
        success: false,
        isNetworkError: true,
        dbUnavailable: true,
        message: 'Falha de comunicação com o servidor de autenticação.',
      };
    }

    if (res.status === 503 || parsed.code === 'DB_UNAVAILABLE') {
      const msg = parsed.message || parsed.error || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return {
        success: false,
        code: 'DB_UNAVAILABLE',
        dbUnavailable: true,
        message: msg,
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
    notifyDbUnavailable('Sem conexão com o servidor de autenticação.');
    return {
      success: false,
      isNetworkError: true,
      dbUnavailable: true,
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
  dbUnavailable?: boolean;
  code?: string;
  message?: string;
}> {
  const token = getAuthToken();
  if (!token) {
    return { success: false };
  }
  try {
    const res = await fetch(buildApiUrl('/api/auth/me'), {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { success: false, dbUnavailable: true, message: msg };
    }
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
    notifyDbUnavailable('Sem conexão com o servidor PostgreSQL.');
    return { success: false, dbUnavailable: true };
  }
}

export interface OverdueApprover {
  id: string;
  name: string;
  username: string;
  role: string;
}

/**
 * Lista somente os usuários ativos com a permissão granular guidesAuthorizeOverdue habilitada no PostgreSQL.
 * Retorna apenas os campos mínimos necessários para o seletor de aprovação.
 */
export async function fetchOverdueApproversApi(): Promise<{
  success: boolean;
  approvers: OverdueApprover[];
  remainingAttempts?: number;
  maxAttempts?: number;
  error?: string;
  dbUnavailable?: boolean;
}> {
  try {
    const res = await fetch(buildApiUrl('/api/auth/overdue-approvers'), {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { success: false, approvers: [], dbUnavailable: true, error: msg };
    }
    if (!res.ok) {
      return {
        success: false,
        approvers: [],
        error: data.error || data.message || `Não foi possível consultar aprovadores (HTTP ${res.status}).`,
      };
    }
    return {
      success: true,
      approvers: Array.isArray(data.approvers) ? data.approvers : [],
      remainingAttempts:
        typeof data.remainingAttempts === 'number' ? data.remainingAttempts : undefined,
      maxAttempts: typeof data.maxAttempts === 'number' ? data.maxAttempts : undefined,
    };
  } catch (err: any) {
    const msg = err?.message || 'Sem conexão com o servidor ao consultar aprovadores autorizados.';
    notifyDbUnavailable(msg);
    return {
      success: false,
      approvers: [],
      dbUnavailable: true,
      error: msg,
    };
  }
}

/**
 * Validação de Senha de Supervisor para Autorização de Guias
 */
export async function verifySupervisorApi(
  username: string,
  password: string
): Promise<{
  success: boolean;
  supervisor?: { id: string; name: string; role: string };
  message?: string;
  remainingAttempts?: number;
  maxAttempts?: number;
  operatorBlocked?: boolean;
  revoked?: boolean;
  code?: string;
  dbUnavailable?: boolean;
}> {
  try {
    const res = await fetch(buildApiUrl('/api/auth/verify-supervisor'), {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ username, password }),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.message || data.error || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { success: false, dbUnavailable: true, message: msg };
    }
    if (!parsed.data) {
      return {
        success: false,
        message: 'Falha ao validar supervisor no servidor.',
      };
    }
    return parsed.data;
  } catch {
    notifyDbUnavailable('Sem conexão com o servidor para validar supervisor.');
    return { success: false, dbUnavailable: true, message: 'Sem conexão com o servidor para validar supervisor.' };
  }
}

/**
 * Cria ou atualiza um usuário no sistema (RBAC protegido por Bearer Token)
 */
export async function saveUserApi(
  user: User,
  isNew: boolean,
  requesterRole?: string
): Promise<{ success: boolean; message?: string; dbUnavailable?: boolean }> {
  try {
    const url = buildApiUrl(isNew ? '/api/users' : `/api/users/${user.id}`);
    const method = isNew ? 'POST' : 'PUT';
    const res = await fetch(url, {
      method,
      headers: getAuthHeaders(requesterRole),
      body: JSON.stringify(user),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { success: false, dbUnavailable: true, message: msg };
    }
    if (!res.ok) {
      return { success: false, message: data.error || data.message || 'Erro ao salvar usuário no servidor.' };
    }
    return { success: true };
  } catch (err: any) {
    const msg = err?.message || 'Sem conexão com o servidor ao salvar usuário.';
    notifyDbUnavailable(msg);
    return { success: false, dbUnavailable: true, message: msg };
  }
}

export async function deleteUserApi(userId: string, requesterRole?: string): Promise<ApiMutationResult> {
  try {
    const res = await fetch(buildApiUrl(`/api/users/${userId}`), {
      method: 'DELETE',
      headers: getAuthHeaders(requesterRole),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { ok: false, dbUnavailable: true, error: msg };
    }
    if (!res.ok) {
      return { ok: false, error: data.error || data.message || 'Não foi possível excluir o usuário.' };
    }
    return { ok: true };
  } catch (err: any) {
    const msg = err?.message || 'Sem conexão com o servidor ao excluir usuário.';
    notifyDbUnavailable(msg);
    return { ok: false, dbUnavailable: true, error: msg };
  }
}

/**
 * Cria ou atualiza um cliente no PostgreSQL (aguarda confirmação do banco)
 */
export async function saveClientApi(client: Client, isNew: boolean): Promise<ApiMutationResult> {
  try {
    const url = buildApiUrl(isNew ? '/api/clients' : `/api/clients/${client.id}`);
    const method = isNew ? 'POST' : 'PUT';
    const res = await fetch(url, {
      method,
      headers: getAuthHeaders(),
      body: JSON.stringify(client),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { ok: false, dbUnavailable: true, error: msg };
    }
    if (!res.ok) {
      return { ok: false, error: data.error || data.message || 'Não foi possível salvar o cliente no banco de dados.' };
    }
    return { ok: true };
  } catch (err: any) {
    const msg = err?.message || 'Sem conexão com o servidor ao salvar o cliente.';
    notifyDbUnavailable(msg);
    return { ok: false, dbUnavailable: true, error: msg };
  }
}

/**
 * Exclui um cliente e seus dependentes no PostgreSQL (aguarda confirmação do banco)
 */
export async function deleteClientApi(clientId: string): Promise<ApiMutationResult> {
  try {
    const res = await fetch(buildApiUrl(`/api/clients/${clientId}`), {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { ok: false, dbUnavailable: true, error: msg };
    }
    if (!res.ok) {
      return { ok: false, error: data.error || data.message || 'Não foi possível excluir o cliente no banco de dados.' };
    }
    return { ok: true };
  } catch (err: any) {
    const msg = err?.message || 'Sem conexão com o servidor ao excluir o cliente.';
    notifyDbUnavailable(msg);
    return { ok: false, dbUnavailable: true, error: msg };
  }
}

/**
 * Cria ou atualiza uma fatura individual no PostgreSQL (aguarda confirmação do banco)
 */
export async function saveInvoiceApi(invoice: Invoice, isNew: boolean = false): Promise<ApiMutationResult> {
  try {
    const url = buildApiUrl(isNew ? '/api/invoices' : `/api/invoices/${invoice.id}`);
    const method = isNew ? 'POST' : 'PUT';
    const res = await fetch(url, {
      method,
      headers: getAuthHeaders(),
      body: JSON.stringify(invoice),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { ok: false, dbUnavailable: true, error: msg };
    }
    if (!res.ok) {
      return { ok: false, error: data.error || data.message || 'Não foi possível salvar a fatura no banco de dados.' };
    }
    return { ok: true };
  } catch (err: any) {
    const msg = err?.message || 'Sem conexão com o servidor ao salvar a fatura.';
    notifyDbUnavailable(msg);
    return { ok: false, dbUnavailable: true, error: msg };
  }
}

/**
 * Insere lote de faturas de mensalidades no PostgreSQL (aguarda confirmação do banco)
 */
export async function saveInvoicesBatchApi(invoices: Invoice[]): Promise<ApiMutationResult> {
  try {
    const res = await fetch(buildApiUrl('/api/invoices/batch'), {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ invoices }),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { ok: false, dbUnavailable: true, error: msg };
    }
    if (!res.ok) {
      return { ok: false, error: data.error || data.message || 'Não foi possível gravar o lote de cobranças no banco de dados.' };
    }
    return { ok: true };
  } catch (err: any) {
    const msg = err?.message || 'Sem conexão com o servidor ao gerar cobranças.';
    notifyDbUnavailable(msg);
    return { ok: false, dbUnavailable: true, error: msg };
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
  dbUnavailable?: boolean;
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
    const res = await fetch(buildApiUrl('/api/payments/settle'), {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return {
        success: false,
        dbUnavailable: true,
        error: msg,
      };
    }
    if (!res.ok) {
      return {
        success: false,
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
    const msg = err?.message || 'Sem conexão com o servidor ao registrar baixa.';
    notifyDbUnavailable(msg);
    return {
      success: false,
      dbUnavailable: true,
      error: msg,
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
 * Cria ou atualiza um parceiro credenciado com tabela de especialidades e credenciais do portal externo
 */
export async function savePartnerApi(
  partner: Partner,
  isNew: boolean
): Promise<{ ok: boolean; partner?: Partner; error?: string; dbUnavailable?: boolean }> {
  try {
    const url = buildApiUrl(isNew ? '/api/partners' : `/api/partners/${partner.id}`);
    const method = isNew ? 'POST' : 'PUT';
    const res = await fetch(url, {
      method,
      headers: getAuthHeaders(),
      body: JSON.stringify(partner),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { ok: false, dbUnavailable: true, error: msg };
    }
    if (!res.ok) {
      return {
        ok: false,
        error: data.error || data.message || `Não foi possível salvar o parceiro (HTTP ${res.status}).`,
      };
    }
    return {
      ok: true,
      partner: data.partner || partner,
    };
  } catch (err: any) {
    const msg = err?.message || 'Sem conexão com o servidor ao salvar o parceiro.';
    notifyDbUnavailable(msg);
    return {
      ok: false,
      dbUnavailable: true,
      error: msg,
    };
  }
}

export async function deletePartnerApi(partnerId: string): Promise<ApiMutationResult> {
  try {
    const res = await fetch(buildApiUrl(`/api/partners/${partnerId}`), {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { ok: false, dbUnavailable: true, error: msg };
    }
    if (!res.ok) {
      return { ok: false, error: data.error || data.message || 'Não foi possível excluir o parceiro.' };
    }
    return { ok: true };
  } catch (err: any) {
    const msg = err?.message || 'Sem conexão com o servidor ao excluir o parceiro.';
    notifyDbUnavailable(msg);
    return { ok: false, dbUnavailable: true, error: msg };
  }
}

/**
 * Cria ou atualiza um plano de benefícios no PostgreSQL (aguarda confirmação do banco)
 */
export async function savePlanApi(plan: Plan, isNew: boolean): Promise<ApiMutationResult> {
  try {
    const url = buildApiUrl(isNew ? '/api/plans' : `/api/plans/${plan.id}`);
    const method = isNew ? 'POST' : 'PUT';
    const res = await fetch(url, {
      method,
      headers: getAuthHeaders(),
      body: JSON.stringify(plan),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { ok: false, dbUnavailable: true, error: msg };
    }
    if (!res.ok) {
      return { ok: false, error: data.error || data.message || 'Não foi possível salvar o plano no banco de dados.' };
    }
    return { ok: true };
  } catch (err: any) {
    const msg = err?.message || 'Sem conexão com o servidor ao salvar o plano.';
    notifyDbUnavailable(msg);
    return { ok: false, dbUnavailable: true, error: msg };
  }
}

/**
 * Exclui um plano de benefícios no PostgreSQL (aguarda confirmação do banco)
 */
export async function deletePlanApi(planId: string): Promise<ApiMutationResult> {
  try {
    const res = await fetch(buildApiUrl(`/api/plans/${planId}`), {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { ok: false, dbUnavailable: true, error: msg };
    }
    if (!res.ok) {
      return { ok: false, error: data.error || data.message || 'Não foi possível excluir o plano no banco de dados.' };
    }
    return { ok: true };
  } catch (err: any) {
    const msg = err?.message || 'Sem conexão com o servidor ao excluir o plano.';
    notifyDbUnavailable(msg);
    return { ok: false, dbUnavailable: true, error: msg };
  }
}

/**
 * Cria uma Guia de Atendimento e opcionalmente sua fatura vinculada
 */
export interface SaveMedicalGuideResult {
  success: boolean;
  dbUnavailable?: boolean;
  error?: string;
  guide?: MedicalGuide;
  invoice?: Invoice;
}

export async function saveMedicalGuideApi(
  guide: MedicalGuide,
  invoice?: Invoice
): Promise<SaveMedicalGuideResult> {
  try {
    const res = await fetch(buildApiUrl('/api/guides'), {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ guide, invoice }),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return {
        success: false,
        dbUnavailable: true,
        error: msg,
      };
    }
    if (!res.ok || data?.success === false) {
      return {
        success: false,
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
    const msg = err?.message || 'Sem conexão com o servidor ao emitir a guia médica.';
    notifyDbUnavailable(msg);
    return {
      success: false,
      dbUnavailable: true,
      error: msg,
    };
  }
}

export async function updateMedicalGuideApi(guide: MedicalGuide): Promise<ApiMutationResult> {
  try {
    const res = await fetch(buildApiUrl(`/api/guides/${guide.id}`), {
      method: 'PUT',
      headers: getAuthHeaders(),
      body: JSON.stringify(guide),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { ok: false, dbUnavailable: true, error: msg };
    }
    if (!res.ok) {
      return { ok: false, error: data.error || data.message || 'Não foi possível atualizar a guia médica.' };
    }
    return { ok: true };
  } catch (err: any) {
    const msg = err?.message || 'Sem conexão com o servidor ao atualizar a guia médica.';
    notifyDbUnavailable(msg);
    return { ok: false, dbUnavailable: true, error: msg };
  }
}

/**
 * Atualiza configurações da empresa no PostgreSQL (aguarda confirmação do banco)
 */
export async function saveSettingsApi(settings: CompanySettings): Promise<ApiMutationResult> {
  try {
    const res = await fetch(buildApiUrl('/api/settings'), {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(settings),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { ok: false, dbUnavailable: true, error: msg };
    }
    if (!res.ok) {
      return { ok: false, error: data.error || data.message || 'Não foi possível salvar as configurações no banco de dados.' };
    }
    return { ok: true };
  } catch (err: any) {
    const msg = err?.message || 'Sem conexão com o servidor ao salvar configurações.';
    notifyDbUnavailable(msg);
    return { ok: false, dbUnavailable: true, error: msg };
  }
}

/**
 * Executa o seed dos dados iniciais
 */
export async function triggerDatabaseSeedApi(): Promise<{ success: boolean; message: string; counts?: any }> {
  try {
    const res = await fetch(buildApiUrl('/api/seed'), {
      method: 'POST',
      headers: getAuthHeaders(),
    });
    const parsed = await safeParseJsonResponse(res);
    if (parsed.isStaticHostingNoBackend || !parsed.data) {
      return {
        success: false,
        message: parsed.isStaticHostingNoBackend
          ? 'Backend Node.js/Express não está ativo neste domínio (hospedagem estática). Implante o servidor server.ts em Node.js ou configure VITE_API_BASE_URL.'
          : `Resposta inválida do servidor (HTTP ${res.status}).`,
      };
    }
    return parsed.data;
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
}): Promise<{
  success: boolean;
  message: string;
  version?: string;
  serverTime?: string;
  error?: string;
  hint?: string;
  isLocalhost?: boolean;
  isStaticHosting?: boolean;
}> {
  try {
    const res = await fetch(buildApiUrl('/api/test-connection'), {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(params || {}),
    });
    const parsed = await safeParseJsonResponse(res);

    if (parsed.isStaticHostingNoBackend || !parsed.data) {
      return {
        success: false,
        isStaticHosting: true,
        message: 'Backend Node.js/Express não está em execução neste endereço.',
        error: `O servidor retornou HTTP ${res.status} sem resposta JSON para POST /api/test-connection.`,
        hint: STATIC_HOSTING_HINT,
      };
    }

    return parsed.data;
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
}): Promise<{
  success: boolean;
  message: string;
  error?: string;
  hint?: string;
  isStaticHosting?: boolean;
  config?: any;
}> {
  try {
    const res = await fetch(buildApiUrl('/api/save-db-config'), {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(params),
    });
    const parsed = await safeParseJsonResponse(res);

    if (parsed.isStaticHostingNoBackend || !parsed.data) {
      return {
        success: false,
        isStaticHosting: true,
        message: 'Backend Node.js/Express não está em execução neste endereço.',
        error: `O servidor retornou HTTP ${res.status} sem resposta JSON para POST /api/save-db-config.`,
        hint: STATIC_HOSTING_HINT,
      };
    }

    return parsed.data;
  } catch (err: any) {
    return {
      success: false,
      message: 'Falha ao salvar configuração no servidor.',
      error: err.message || String(err),
    };
  }
}

export async function fetchRlsScriptApi(): Promise<string> {
  const token = getAuthToken();
  const res = await fetch(buildApiUrl('/api/rls-script'), {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  const text = await res.text();
  const trimmed = text.trim();
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!res.ok || contentType.includes('text/html') || trimmed.startsWith('<!') || trimmed.toLowerCase().startsWith('<html')) {
    throw new Error('Backend Express indisponível ou acesso não autorizado para /api/rls-script.');
  }
  return text;
}

/**
 * Realiza o download do Dump Completo do Banco de Dados (.sql ou .json) diretamente do PostgreSQL.
 */
export async function downloadDatabaseDumpApi(
  format: 'sql' | 'json' = 'sql'
): Promise<{ success: boolean; filename: string; sizeBytes?: number; error?: string }> {
  const filenameDate = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = format === 'sql' ? `dump_benesaude_${filenameDate}.sql` : `backup_benesaude_${filenameDate}.json`;

  try {
    const token = getAuthToken();
    const res = await fetch(buildApiUrl(`/api/db/dump-${format}`), {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && !contentType.includes('text/html')) {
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

    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { success: false, filename, error: msg };
    }
    return {
      success: false,
      filename,
      error: data.error || data.message || `Não foi possível gerar o dump no PostgreSQL (HTTP ${res.status}).`,
    };
  } catch (err: any) {
    const msg = err?.message || 'Sem conexão com o servidor PostgreSQL para gerar o dump.';
    notifyDbUnavailable(msg);
    return { success: false, filename, error: msg };
  }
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
    const res = await fetch(buildApiUrl(`/api/audit-logs${qs ? `?${qs}` : ''}`), {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { success: false, logs: [], total: 0, error: msg };
    }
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
    const msg = err?.message || 'Falha de comunicação ao consultar logs de auditoria.';
    notifyDbUnavailable(msg);
    return {
      success: false,
      logs: [],
      total: 0,
      error: msg,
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
    const res = await fetch(buildApiUrl('/api/audit-logs/prune'), {
      method: 'DELETE',
      headers: getAuthHeaders(),
      body: JSON.stringify({ olderThanDays }),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { success: false, deletedCount: 0, error: msg };
    }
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
    const msg = err?.message || 'Falha de comunicação ao limpar logs de auditoria.';
    notifyDbUnavailable(msg);
    return {
      success: false,
      deletedCount: 0,
      error: msg,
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
    const res = await fetch(buildApiUrl(`/api/cash-closings${qs ? `?${qs}` : ''}`), {
      method: 'GET',
      headers: getAuthHeaders(),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { success: false, closings: [], error: msg };
    }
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
    const msg = err?.message || 'Falha de comunicação ao consultar fechamentos de caixa.';
    notifyDbUnavailable(msg);
    return {
      success: false,
      closings: [],
      error: msg,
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
    const res = await fetch(buildApiUrl('/api/cash-closings'), {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const parsed = await safeParseJsonResponse(res);
    const data: any = parsed.data || {};
    if (isDbUnavailableResponse(res.status, data, parsed.isStaticHostingNoBackend)) {
      const msg = data.error || data.message || DEFAULT_DB_UNAVAILABLE_MSG;
      notifyDbUnavailable(msg);
      return { success: false, error: msg };
    }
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
    const msg = err?.message || 'Falha de comunicação ao registrar fechamento de caixa.';
    notifyDbUnavailable(msg);
    return {
      success: false,
      error: msg,
    };
  }
}

/**
 * Busca o script SQL de criação da role de mínimo privilégio para o Portal Externo de Parceiros
 */
export async function fetchPartnerLookupScriptApi(): Promise<string> {
  try {
    const res = await fetch(buildApiUrl('/api/partner-lookup-script'), {
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      return await res.text();
    }
    return '-- Não foi possível carregar o script SQL de consulta externa.';
  } catch {
    return '-- Erro de conexão ao buscar script SQL de consulta externa.';
  }
}



