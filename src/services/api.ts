import {
  Client,
  Invoice,
  BenefitUsage,
  Plan,
  Partner,
  CompanySettings,
  User,
  MedicalGuide,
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
    const res = await fetch('/api/bootstrap');
    if (res.ok) {
      const data: BootstrapData = await res.json();
      if (data && data.clients && data.clients.length > 0) {
        persistAllData(
          data.clients,
          data.invoices,
          data.usages,
          data.plans,
          data.partners,
          data.settings,
          data.users,
          data.guides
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

/**
 * Autenticação de Usuário
 */
export async function loginApi(username: string, password: string): Promise<{ success: boolean; user?: User; message?: string }> {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, message: 'Falha de comunicação com o servidor.' };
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, message: 'Falha ao validar supervisor.' };
  }
}

/**
 * Cria ou atualiza um usuário no sistema (RBAC)
 */
export async function saveUserApi(user: User, isNew: boolean): Promise<boolean> {
  try {
    const url = isNew ? '/api/users' : `/api/users/${user.id}`;
    const method = isNew ? 'POST' : 'PUT';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(user),
    });
    return res.ok;
  } catch (err) {
    console.warn('Falha na sincronização do usuário com PostgreSQL:', err);
    return false;
  }
}

export async function deleteUserApi(userId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/users/${userId}`, { method: 'DELETE' });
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
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invoices }),
    });
    return res.ok;
  } catch (err) {
    console.warn('Falha ao salvar lote de faturas no PostgreSQL:', err);
    return false;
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
  }
): Promise<boolean> {
  try {
    const res = await fetch(`/api/invoices/${invoiceId}/settle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return res.ok;
  } catch (err) {
    console.warn('Falha ao registrar baixa da fatura no PostgreSQL:', err);
    return false;
  }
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
      headers: { 'Content-Type': 'application/json' },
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
    const res = await fetch(`/api/partners/${partnerId}`, { method: 'DELETE' });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Cria uma Guia de Atendimento e opcionalmente sua fatura vinculada
 */
export async function saveMedicalGuideApi(
  guide: MedicalGuide,
  invoice?: Invoice
): Promise<{ success: boolean; error?: string }> {
  try {
    const res = await fetch('/api/guides', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ guide, invoice }),
    });
    return await res.json();
  } catch (err: any) {
    return { success: false, error: err.message || String(err) };
  }
}

export async function updateMedicalGuideApi(guide: MedicalGuide): Promise<boolean> {
  try {
    const res = await fetch(`/api/guides/${guide.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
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
      headers: { 'Content-Type': 'application/json' },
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
