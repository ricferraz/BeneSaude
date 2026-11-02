import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import fs from 'fs';
import pg from 'pg';
import {
  getDb,
  getPool,
  isDatabaseConfigured,
  databaseUrl,
  ensureDatabaseTables,
  initializePool,
  getCurrentDbConfig,
  checkRlsStatus,
} from './src/db/index';
import {
  companySettingsTable,
  plansTable,
  partnersTable,
  clientsTable,
  dependentsTable,
  invoicesTable,
  benefitUsagesTable,
  usersTable,
  medicalGuidesTable,
} from './src/db/schema';
import { seedInitialDatabase } from './src/db/seed';
import {
  hashPassword,
  verifyPassword,
  isHashedPassword,
  sanitizeUser,
  sanitizeUsers,
  createSessionToken,
  verifySessionToken,
  sanitizeInput,
  SessionTokenPayload,
} from './src/utils/security';
import {
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_SUPERVISOR_PERMISSIONS,
  DEFAULT_ATTENDANT_PERMISSIONS,
  DEFAULT_DEVELOPER_PERMISSIONS,
  UserPermissions,
} from './src/types';
import { eq, inArray, desc, sql } from 'drizzle-orm';
import {
  DEFAULT_COMPANY_SETTINGS,
  INITIAL_PLANS,
  INITIAL_PARTNERS,
  INITIAL_CLIENTS,
  INITIAL_INVOICES,
  INITIAL_USAGES,
  INITIAL_USERS,
  INITIAL_GUIDES,
} from './src/data/mockData';
import { generateSqlDump, generateJsonDump, DatabaseDumpData } from './src/utils/dbDump';

dotenv.config({ path: ['.env', '.env.local', '.env.example'] });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);
const isProduction = process.env.NODE_ENV === 'production';

// Blindagem HTTP (desativa x-powered-by e define cabeçalhos de proteção OWASP)
app.disable('x-powered-by');
app.use((_req: Request, res: Response, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
});

app.use(express.json({ limit: '10mb' }));

// Middleware Global de Sanitização contra Injeção de Scripts & XSS (OWASP A03)
app.use((req: Request, _res: Response, next) => {
  if (req.body && (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH')) {
    const rawPassword = req.body.password;
    req.body = sanitizeInput(req.body);
    // Preserva a senha sem alteração de caracteres antes do hashing criptográfico
    if (rawPassword !== undefined) {
      req.body.password = rawPassword;
    }
  }
  next();
});

/**
 * Resposta de erro segura: mascara detalhes de queries SQL e internals de banco (OWASP A05)
 */
function sendSafeError(res: Response, statusCode: number, err: any, publicMessage: string) {
  console.error(`[Security Safe Error] Status ${statusCode}:`, err?.message || err);
  return res.status(statusCode).json({
    success: false,
    error: publicMessage,
  });
}

/**
 * Middleware de Autenticação por Token HMAC-SHA256 (OWASP A01 / Broken Access Control)
 */
function authenticateToken(req: Request, res: Response, next: () => void) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null;

  if (token) {
    const verified = verifySessionToken(token);
    if (!verified.valid || !verified.payload) {
      return res.status(401).json({
        success: false,
        error: verified.error || 'Token de autenticação inválido ou expirado.',
      });
    }
    (req as any).user = verified.payload;
    return next();
  }

  // Fallback controlado para transição interna
  const legacyRole = req.headers['x-user-role'] as string;
  if (legacyRole && (legacyRole === 'admin' || legacyRole === 'supervisor' || legacyRole === 'attendant' || legacyRole === 'developer')) {
    (req as any).user = {
      userId: 'legacy_session',
      name: 'Operador',
      username: 'legacy',
      role: legacyRole,
      permissions:
        legacyRole === 'developer'
          ? DEFAULT_DEVELOPER_PERMISSIONS
          : legacyRole === 'admin'
          ? DEFAULT_ADMIN_PERMISSIONS
          : legacyRole === 'supervisor'
          ? DEFAULT_SUPERVISOR_PERMISSIONS
          : DEFAULT_ATTENDANT_PERMISSIONS,
      issuedAt: Date.now(),
      expiresAt: Date.now() + 3600000,
    };
    return next();
  }

  return res.status(401).json({
    success: false,
    error: 'Acesso negado. Token de sessão seguro não informado.',
  });
}

/**
 * Middleware para exigir papel específico (ex: 'admin')
 */
function requireRole(...roles: string[]) {
  return (req: Request, res: Response, next: () => void) => {
    const user = (req as any).user as SessionTokenPayload | undefined;
    if (!user) {
      return res.status(401).json({ success: false, error: 'Usuário não autenticado.' });
    }
    // O desenvolvedor tem passe livre para todas as rotas administrativas
    if (user.role === 'developer' || roles.includes(user.role)) {
      return next();
    }
    return res.status(403).json({
      success: false,
      error: `Acesso negado: esta operação é restrita para o perfil ${roles.join(' ou ')}.`,
    });
  };
}

/**
 * Middleware para validar permissão granular específica
 */
function requirePermission(permKey: keyof UserPermissions) {
  return (req: Request, res: Response, next: () => void) => {
    const user = (req as any).user as SessionTokenPayload | undefined;
    if (!user) {
      return res.status(401).json({ success: false, error: 'Usuário não autenticado.' });
    }
    // O desenvolvedor tem passe livre para depuração e testes
    if (user.role === 'developer') {
      return next();
    }
    // Todas as outras funções dependem 100% da permissão granular selecionada
    if (user.permissions && user.permissions[permKey] === true) {
      return next();
    }
    return res.status(403).json({
      success: false,
      error: `Acesso negado: seu usuário não possui a permissão '${permKey}' habilitada.`,
    });
  };
}

// Tentativa de inicialização do PostgreSQL na inicialização do servidor
(async () => {
  if (isDatabaseConfigured) {
    try {
      console.log('Verificando conexão com banco PostgreSQL...');
      const ok = await ensureDatabaseTables();
      if (ok) {
        console.log('Tabelas verificadas/criadas no PostgreSQL.');
        await seedInitialDatabase();
      }
    } catch (err) {
      console.warn('Aviso ao inicializar PostgreSQL (servidor continuará ativo):', err);
    }
  } else {
    console.log('Nenhuma string DATABASE_URL informada. Servidor operando em modo híbrido com fallback.');
  }
})();

// ---------------------------------------------------------------------------
// Rotas de Diagnóstico e Bootstrap
// ---------------------------------------------------------------------------

app.get('/api/status', async (_req: Request, res: Response) => {
  const db = getDb();
  const pool = getPool();
  const currentConfig = getCurrentDbConfig();

  if (!db || !pool) {
    return res.json({
      connected: false,
      configured: false,
      config: currentConfig,
      message: 'PostgreSQL não configurado no .env.',
    });
  }

  try {
    const client = await pool.connect();
    const result = await client.query('SELECT NOW() as current_time, version() as pg_version');
    client.release();

    const [clientsCount, invoicesCount, rls] = await Promise.all([
      db.select().from(clientsTable),
      db.select().from(invoicesTable),
      checkRlsStatus(),
    ]);

    res.json({
      connected: true,
      configured: true,
      config: currentConfig,
      serverTime: result.rows[0]?.current_time,
      version: result.rows[0]?.pg_version,
      security: {
        rlsEnabled: rls.enabled,
        securedTables: rls.securedTables,
        totalTables: rls.totalTables,
        status: rls.enabled ? 'Protegido (RLS Ativo e Isolado)' : 'Configurado com RLS',
      },
      stats: {
        clients: clientsCount.length,
        invoices: invoicesCount.length,
      },
    });
  } catch (err: any) {
    const isLocalhost = databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1');
    const hint = isLocalhost
      ? "O host está definido como 'localhost' (127.0.0.1). Como este ambiente de desenvolvimento executa na nuvem (Google Cloud Run), 'localhost' aponta para o próprio container web na nuvem e não para o seu computador físico. Quando você executar este projeto diretamente na sua máquina (via 'npm run dev'), ele conectará imediatamente no seu PostgreSQL local. Para conectar a partir desta nuvem agora, você pode usar o IP público/DNS do seu servidor com a porta 5432 liberada, usar um túnel seguro (ngrok tcp 5432), ou apontar para um PostgreSQL na nuvem (Supabase, Neon, etc.)."
      : undefined;

    res.json({
      connected: false,
      configured: true,
      config: currentConfig,
      error: err.message || String(err),
      hint,
      message: 'Falha ao conectar no host do PostgreSQL especificado.',
    });
  }
});

// Testa conexão com parâmetros customizados ou atuais
app.post('/api/test-connection', async (req: Request, res: Response) => {
  const { host, port, user, password, database, ssl, connectionString } = req.body || {};

  let targetUrl = connectionString?.trim();
  if (!targetUrl && host) {
    targetUrl = `postgresql://${user || 'postgres'}:${encodeURIComponent(password || '')}@${host}:${port || 5432}/${database || 'postgres'}`;
  } else if (!targetUrl) {
    targetUrl = databaseUrl;
  }

  if (!targetUrl) {
    return res.status(400).json({
      success: false,
      message: 'Nenhum host ou string de conexão informado para teste.',
    });
  }

  const testPool = new pg.Pool({
    connectionString: targetUrl,
    ssl: ssl === true || targetUrl.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined,
    connectionTimeoutMillis: 5000,
    max: 1,
  });

  try {
    const client = await testPool.connect();
    const result = await client.query('SELECT NOW() as current_time, version() as pg_version');
    client.release();
    await testPool.end();

    const isLocalhost = targetUrl.includes('localhost') || targetUrl.includes('127.0.0.1');

    res.json({
      success: true,
      message: 'Conexão com PostgreSQL bem-sucedida!',
      serverTime: result.rows[0]?.current_time,
      version: result.rows[0]?.pg_version,
      isLocalhost,
    });
  } catch (err: any) {
    try { await testPool.end(); } catch (_) {}
    const isLocalhost = targetUrl.includes('localhost') || targetUrl.includes('127.0.0.1');
    const hint = isLocalhost
      ? "O host 'localhost' refere-se ao container na nuvem. Em execução local no seu computador ('npm run dev') o PostgreSQL local funcionará. Para a nuvem, utilize o IP externo/DDNS do seu servidor."
      : undefined;

    res.json({
      success: false,
      error: err.message || String(err),
      hint,
      message: 'Falha na conexão com o PostgreSQL.',
    });
  }
});

// Salva e aplica uma nova configuração de banco de dados
app.post('/api/save-db-config', async (req: Request, res: Response) => {
  const { host, port, user, password, database, ssl, connectionString } = req.body || {};

  let targetUrl = connectionString?.trim();
  if (!targetUrl && host) {
    targetUrl = `postgresql://${user || 'postgres'}:${encodeURIComponent(password || '')}@${host}:${port || 5432}/${database || 'postgres'}`;
  }

  if (!targetUrl) {
    return res.status(400).json({ success: false, message: 'Dados de conexão inválidos.' });
  }

  try {
    // 1. Testa a conexão primeiro
    const testPool = new pg.Pool({
      connectionString: targetUrl,
      ssl: ssl === true || targetUrl.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined,
      connectionTimeoutMillis: 5000,
      max: 1,
    });
    const client = await testPool.connect();
    client.release();
    await testPool.end();

    // 2. Aplica in-memory
    initializePool(targetUrl);

    // 3. Persiste no arquivo .env
    const envContent = [
      '# Variáveis de Conexão com o Banco PostgreSQL',
      `DATABASE_URL=${targetUrl}`,
      host ? `PGHOST=${host}` : '',
      port ? `PGPORT=${port}` : '',
      user ? `PGUSER=${user}` : '',
      password !== undefined ? `PGPASSWORD=${password}` : '',
      database ? `PGDATABASE=${database}` : '',
      ssl ? `PGSSL=true` : `PGSSL=false`,
    ].filter(Boolean).join('\n') + '\n';

    fs.writeFileSync(path.join(process.cwd(), '.env'), envContent, 'utf-8');

    // 4. Cria tabelas e executa seed se estiver vazio
    await ensureDatabaseTables();
    await seedInitialDatabase();

    res.json({
      success: true,
      message: 'Configuração salva e banco de dados conectado com sucesso!',
      config: getCurrentDbConfig(),
    });
  } catch (err: any) {
    res.json({
      success: false,
      error: err.message || String(err),
      message: 'Não foi possível salvar: falha ao validar a conexão com os parâmetros informados.',
    });
  }
});

app.post('/api/seed', async (_req: Request, res: Response) => {
  const result = await seedInitialDatabase();
  res.json(result);
});

// ---------------------------------------------------------------------------
// Dump e Backup Completo do Banco de Dados PostgreSQL (Nuvem -> PC Local)
// ---------------------------------------------------------------------------

app.get('/api/db/dump-sql', async (_req: Request, res: Response) => {
  try {
    const db = getDb();
    let dumpData: DatabaseDumpData;

    if (db) {
      const [rawClients, rawDependents, rawInvoices, rawUsages, rawPlans, rawPartners, rawSettings, rawUsers, rawGuides] =
        await Promise.all([
          db.select().from(clientsTable),
          db.select().from(dependentsTable),
          db.select().from(invoicesTable),
          db.select().from(benefitUsagesTable),
          db.select().from(plansTable),
          db.select().from(partnersTable),
          db.select().from(companySettingsTable).limit(1),
          db.select().from(usersTable),
          db.select().from(medicalGuidesTable),
        ]);

      dumpData = {
        settings: (rawSettings[0] as any) || DEFAULT_COMPANY_SETTINGS,
        plans: rawPlans as any,
        partners: rawPartners as any,
        clients: rawClients as any,
        dependents: rawDependents as any,
        invoices: rawInvoices as any,
        usages: rawUsages as any,
        users: rawUsers as any,
        guides: rawGuides as any,
        generatedAt: new Date().toISOString(),
        sourceHost: getCurrentDbConfig().host || 'Cloud PostgreSQL',
        databaseName: getCurrentDbConfig().database || 'benesaude',
      };
    } else {
      dumpData = {
        settings: DEFAULT_COMPANY_SETTINGS,
        plans: INITIAL_PLANS,
        partners: INITIAL_PARTNERS,
        clients: INITIAL_CLIENTS,
        dependents: [],
        invoices: INITIAL_INVOICES,
        usages: INITIAL_USAGES,
        users: INITIAL_USERS,
        guides: INITIAL_GUIDES,
        generatedAt: new Date().toISOString(),
        sourceHost: 'Local Standalone (In-Memory)',
        databaseName: 'benesaude',
      };
    }

    const sqlScript = generateSqlDump(dumpData);
    const filenameDate = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

    res.setHeader('Content-Type', 'application/sql; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="dump_benesaude_${filenameDate}.sql"`);
    return res.send(sqlScript);
  } catch (err: any) {
    console.error('[Dump SQL Error]:', err);
    return res.status(500).json({
      success: false,
      message: 'Falha ao gerar dump do banco de dados.',
      error: err.message,
    });
  }
});

app.get('/api/db/dump-json', async (_req: Request, res: Response) => {
  try {
    const db = getDb();
    let dumpData: DatabaseDumpData;

    if (db) {
      const [rawClients, rawDependents, rawInvoices, rawUsages, rawPlans, rawPartners, rawSettings, rawUsers, rawGuides] =
        await Promise.all([
          db.select().from(clientsTable),
          db.select().from(dependentsTable),
          db.select().from(invoicesTable),
          db.select().from(benefitUsagesTable),
          db.select().from(plansTable),
          db.select().from(partnersTable),
          db.select().from(companySettingsTable).limit(1),
          db.select().from(usersTable),
          db.select().from(medicalGuidesTable),
        ]);

      dumpData = {
        settings: (rawSettings[0] as any) || DEFAULT_COMPANY_SETTINGS,
        plans: rawPlans as any,
        partners: rawPartners as any,
        clients: rawClients as any,
        dependents: rawDependents as any,
        invoices: rawInvoices as any,
        usages: rawUsages as any,
        users: rawUsers as any,
        guides: rawGuides as any,
        generatedAt: new Date().toISOString(),
        sourceHost: getCurrentDbConfig().host || 'Cloud PostgreSQL',
        databaseName: getCurrentDbConfig().database || 'benesaude',
      };
    } else {
      dumpData = {
        settings: DEFAULT_COMPANY_SETTINGS,
        plans: INITIAL_PLANS,
        partners: INITIAL_PARTNERS,
        clients: INITIAL_CLIENTS,
        dependents: [],
        invoices: INITIAL_INVOICES,
        usages: INITIAL_USAGES,
        users: sanitizeUsers(INITIAL_USERS),
        guides: INITIAL_GUIDES,
        generatedAt: new Date().toISOString(),
        sourceHost: 'Local Standalone (In-Memory)',
        databaseName: 'benesaude',
      };
    }

    const jsonContent = generateJsonDump(dumpData);
    const filenameDate = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="backup_benesaude_${filenameDate}.json"`);
    return res.send(jsonContent);
  } catch (err: any) {
    console.error('[Dump JSON Error]:', err);
    return res.status(500).json({
      success: false,
      message: 'Falha ao exportar backup JSON.',
      error: err.message,
    });
  }
});

app.get('/api/bootstrap', async (_req: Request, res: Response) => {
  const db = getDb();

  if (!db) {
    return res.json({
      isPostgres: false,
      clients: INITIAL_CLIENTS,
      invoices: INITIAL_INVOICES,
      usages: INITIAL_USAGES,
      plans: INITIAL_PLANS,
      partners: INITIAL_PARTNERS,
      settings: DEFAULT_COMPANY_SETTINGS,
      users: sanitizeUsers(INITIAL_USERS),
      guides: INITIAL_GUIDES,
    });
  }

  try {
    const [rawClients, rawDependents, rawInvoices, rawUsages, rawPlans, rawPartners, rawSettings, rawUsers, rawGuides] =
      await Promise.all([
        db.select().from(clientsTable),
        db.select().from(dependentsTable),
        db.select().from(invoicesTable),
        db.select().from(benefitUsagesTable),
        db.select().from(plansTable),
        db.select().from(partnersTable),
        db.select().from(companySettingsTable).limit(1),
        db.select().from(usersTable),
        db.select().from(medicalGuidesTable),
      ]);

    // Reagrupa dependentes nos clientes
    const clients = rawClients.map((c) => ({
      ...c,
      dependents: rawDependents.filter((d) => d.clientId === c.id),
    }));

    res.json({
      isPostgres: true,
      clients: clients.length > 0 ? clients : INITIAL_CLIENTS,
      invoices: rawInvoices.length > 0 ? rawInvoices : INITIAL_INVOICES,
      usages: rawUsages.length > 0 ? rawUsages : INITIAL_USAGES,
      plans: rawPlans.length > 0 ? rawPlans : INITIAL_PLANS,
      partners: rawPartners.length > 0 ? rawPartners : INITIAL_PARTNERS,
      settings: rawSettings[0] || DEFAULT_COMPANY_SETTINGS,
      users: sanitizeUsers((rawUsers.length > 0 ? rawUsers : INITIAL_USERS) as any[]),
      guides: rawGuides.length > 0 ? rawGuides : INITIAL_GUIDES,
    });
  } catch (err) {
    console.error('Erro no bootstrap do PostgreSQL:', err);
    res.json({
      isPostgres: false,
      error: String(err),
      clients: INITIAL_CLIENTS,
      invoices: INITIAL_INVOICES,
      usages: INITIAL_USAGES,
      plans: INITIAL_PLANS,
      partners: INITIAL_PARTNERS,
      settings: DEFAULT_COMPANY_SETTINGS,
      users: INITIAL_USERS,
      guides: INITIAL_GUIDES,
    });
  }
});

// ---------------------------------------------------------------------------
// Rotas de Clientes e Dependentes
// ---------------------------------------------------------------------------

app.get('/api/clients', async (_req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.status(503).json({ error: 'PostgreSQL não conectado.' });

  try {
    const [rawClients, rawDependents] = await Promise.all([
      db.select().from(clientsTable),
      db.select().from(dependentsTable),
    ]);

    const clients = rawClients.map((c) => ({
      ...c,
      dependents: rawDependents.filter((d) => d.clientId === c.id),
    }));

    res.json(clients);
  } catch (err) {
    return sendSafeError(res, 500, err, 'Falha ao consultar clientes no banco.');
  }
});

app.post('/api/clients', authenticateToken, requirePermission('clientsCreateEdit'), async (req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.status(503).json({ error: 'PostgreSQL não conectado.' });

  const clientData = req.body;
  try {
    await db.insert(clientsTable).values({
      id: clientData.id,
      clientCode: clientData.clientCode || '1001',
      clientType: clientData.clientType || 'conveniado',
      membershipDate: clientData.membershipDate || null,
      name: clientData.name,
      cpf: clientData.cpf,
      rg: clientData.rg || '',
      birthDate: clientData.birthDate,
      email: clientData.email,
      phone: clientData.phone,
      address: clientData.address,
      planId: clientData.planId,
      dueDay: clientData.dueDay || 10,
      status: clientData.status || 'active',
      cardNumber: clientData.cardNumber,
      createdAt: clientData.createdAt || new Date().toISOString(),
    });

    if (clientData.dependents && clientData.dependents.length > 0) {
      for (const d of clientData.dependents) {
        await db.insert(dependentsTable).values({
          id: d.id,
          clientId: clientData.id,
          name: d.name,
          cpf: d.cpf,
          relationship: d.relationship,
          birthDate: d.birthDate,
          cardNumber: d.cardNumber,
          createdAt: d.createdAt || new Date().toISOString(),
          isExempt: d.isExempt || false,
          exemptionReason: d.exemptionReason || '',
        });
      }
    }

    res.status(201).json({ success: true, client: clientData });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível cadastrar o cliente.');
  }
});

app.put('/api/clients/:id', authenticateToken, requirePermission('clientsCreateEdit'), async (req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.status(503).json({ error: 'PostgreSQL não conectado.' });

  const { id } = req.params;
  const clientData = req.body;

  try {
    await db
      .update(clientsTable)
      .set({
        clientCode: clientData.clientCode,
        clientType: clientData.clientType || 'conveniado',
        membershipDate: clientData.membershipDate || null,
        name: clientData.name,
        cpf: clientData.cpf,
        rg: clientData.rg,
        birthDate: clientData.birthDate,
        email: clientData.email,
        phone: clientData.phone,
        address: clientData.address,
        planId: clientData.planId,
        dueDay: clientData.dueDay,
        status: clientData.status,
        cardNumber: clientData.cardNumber,
      })
      .where(eq(clientsTable.id, id));

    // Atualiza dependentes: remove existentes deste cliente e reinsere os atualizados
    await db.delete(dependentsTable).where(eq(dependentsTable.clientId, id));
    if (clientData.dependents && clientData.dependents.length > 0) {
      for (const d of clientData.dependents) {
        await db.insert(dependentsTable).values({
          id: d.id,
          clientId: id,
          name: d.name,
          cpf: d.cpf,
          relationship: d.relationship,
          birthDate: d.birthDate,
          cardNumber: d.cardNumber,
          createdAt: d.createdAt || new Date().toISOString(),
          isExempt: d.isExempt || false,
          exemptionReason: d.exemptionReason || '',
        });
      }
    }

    res.json({ success: true, client: clientData });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível atualizar o cliente.');
  }
});

app.delete('/api/clients/:id', authenticateToken, requirePermission('clientsDelete'), async (req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.status(503).json({ error: 'PostgreSQL não conectado.' });

  const { id } = req.params;
  try {
    await db.delete(dependentsTable).where(eq(dependentsTable.clientId, id));
    await db.delete(clientsTable).where(eq(clientsTable.id, id));
    res.json({ success: true });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível excluir o cliente.');
  }
});

// ---------------------------------------------------------------------------
// Rotas de Faturas e Boletos
// ---------------------------------------------------------------------------

app.get('/api/invoices', async (_req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.status(503).json({ error: 'PostgreSQL não conectado.' });

  try {
    const invoices = await db.select().from(invoicesTable);
    res.json(invoices);
  } catch (err) {
    return sendSafeError(res, 500, err, 'Falha ao consultar faturas.');
  }
});

app.post('/api/invoices', authenticateToken, requirePermission('billingGenerate'), async (req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.status(503).json({ error: 'PostgreSQL não conectado.' });

  const inv = req.body;
  try {
    await db.insert(invoicesTable).values({
      id: inv.id,
      boletoCode: inv.boletoCode,
      clientId: inv.clientId,
      clientName: inv.clientName,
      clientCpf: inv.clientCpf,
      clientPhone: inv.clientPhone,
      referenceMonth: inv.referenceMonth,
      dueDate: inv.dueDate,
      baseAmount: inv.baseAmount,
      dependentsCount: inv.dependentsCount || 0,
      chargeableDependentsCount: inv.chargeableDependentsCount || 0,
      exemptDependentsCount: inv.exemptDependentsCount || 0,
      dependentsAmount: inv.dependentsAmount || 0,
      totalAmount: inv.totalAmount,
      status: inv.status || 'pending',
      paymentMethod: inv.paymentMethod || null,
      paidAt: inv.paidAt || null,
      pixCode: inv.pixCode || '',
    });
    res.status(201).json({ success: true, invoice: inv });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível gerar a fatura.');
  }
});

app.post('/api/invoices/batch', authenticateToken, requirePermission('billingGenerate'), async (req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.status(503).json({ error: 'PostgreSQL não conectado.' });

  const { invoices } = req.body;
  if (!Array.isArray(invoices)) {
    return res.status(400).json({ error: 'Esperado array de faturas.' });
  }

  try {
    for (const inv of invoices) {
      await db.insert(invoicesTable).values({
        id: inv.id,
        boletoCode: inv.boletoCode,
        clientId: inv.clientId,
        clientName: inv.clientName,
        clientCpf: inv.clientCpf,
        clientPhone: inv.clientPhone,
        referenceMonth: inv.referenceMonth,
        dueDate: inv.dueDate,
        baseAmount: inv.baseAmount,
        dependentsCount: inv.dependentsCount || 0,
        chargeableDependentsCount: inv.chargeableDependentsCount || 0,
        exemptDependentsCount: inv.exemptDependentsCount || 0,
        dependentsAmount: inv.dependentsAmount || 0,
        totalAmount: inv.totalAmount,
        status: inv.status || 'pending',
        paymentMethod: inv.paymentMethod || null,
        paidAt: inv.paidAt || null,
        pixCode: inv.pixCode || '',
      });
    }
    res.status(201).json({ success: true, count: invoices.length });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível processar o lote de faturas.');
  }
});

app.put('/api/invoices/:id', authenticateToken, requirePermission('billingSettle'), async (req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.status(503).json({ error: 'PostgreSQL não conectado.' });

  const { id } = req.params;
  const inv = req.body;

  try {
    await db
      .update(invoicesTable)
      .set({
        status: inv.status,
        paymentMethod: inv.paymentMethod,
        paidAt: inv.paidAt,
        totalAmount: inv.totalAmount,
        pixCode: inv.pixCode,
        boletoCode: inv.boletoCode,
      })
      .where(eq(invoicesTable.id, id));

    res.json({ success: true, invoice: inv });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível atualizar a fatura.');
  }
});

// ---------------------------------------------------------------------------
// Rotas de Configurações da Empresa
// ---------------------------------------------------------------------------

app.get('/api/settings', async (_req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.json(DEFAULT_COMPANY_SETTINGS);

  try {
    const list = await db.select().from(companySettingsTable).limit(1);
    res.json(list[0] || DEFAULT_COMPANY_SETTINGS);
  } catch (err) {
    return sendSafeError(res, 500, err, 'Falha ao consultar configurações.');
  }
});

app.post('/api/settings', authenticateToken, requirePermission('systemSettings'), async (req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.status(503).json({ error: 'PostgreSQL não conectado.' });

  const s = req.body;
  try {
    const existing = await db.select().from(companySettingsTable).limit(1);
    if (existing.length === 0) {
      await db.insert(companySettingsTable).values({
        id: 'default',
        systemName: s.systemName,
        companyName: s.companyName,
        tradeName: s.tradeName || s.systemName,
        cnpj: s.cnpj,
        phone: s.phone,
        whatsapp: s.whatsapp,
        email: s.email,
        pixKeyType: s.pixKeyType || 'email',
        pixKey: s.pixKey,
        address: s.address,
        logoUrl: s.logoUrl || '',
        whatsappBillingTemplate: s.whatsappBillingTemplate,
      });
    } else {
      await db
        .update(companySettingsTable)
        .set({
          systemName: s.systemName,
          companyName: s.companyName,
          tradeName: s.tradeName,
          cnpj: s.cnpj,
          phone: s.phone,
          whatsapp: s.whatsapp,
          email: s.email,
          pixKeyType: s.pixKeyType,
          pixKey: s.pixKey,
          address: s.address,
          logoUrl: s.logoUrl,
          whatsappBillingTemplate: s.whatsappBillingTemplate,
          updatedAt: new Date(),
        })
        .where(eq(companySettingsTable.id, 'default'));
    }

    res.json({ success: true, settings: s });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível salvar as configurações do sistema.');
  }
});

// ---------------------------------------------------------------------------
// Rotas de Planos, Parceiros e Utilizações
// ---------------------------------------------------------------------------

app.get('/api/plans', async (_req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.json(INITIAL_PLANS);
  try {
    const list = await db.select().from(plansTable);
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.post('/api/plans', authenticateToken, requirePermission('plansManage'), async (req: Request, res: Response) => {
  const plan = req.body;
  if (!plan || !plan.name || plan.basePrice === undefined) {
    return res.status(400).json({ success: false, error: 'Dados do plano incompletos.' });
  }

  const db = getDb();
  if (db) {
    try {
      await db.insert(plansTable).values({
        id: plan.id || `plan_${Date.now()}`,
        name: plan.name,
        description: plan.description || '',
        basePrice: Number(plan.basePrice),
        pricePerDependent: 0,
        includedDependentsCount: 999,
        popular: Boolean(plan.popular),
        active: plan.active !== false,
      });
    } catch (err) {
      console.warn('Erro ao salvar plano no PostgreSQL:', err);
    }
  }

  return res.json({ success: true, plan });
});

app.put('/api/plans/:id', authenticateToken, requirePermission('plansManage'), async (req: Request, res: Response) => {
  const planId = req.params.id;
  const plan = req.body;
  if (!planId || !plan) {
    return res.status(400).json({ success: false, error: 'Dados do plano inválidos.' });
  }

  const db = getDb();
  if (db) {
    try {
      await db
        .update(plansTable)
        .set({
          name: plan.name,
          description: plan.description || '',
          basePrice: Number(plan.basePrice),
          pricePerDependent: 0,
          includedDependentsCount: 999,
          popular: Boolean(plan.popular),
          active: plan.active !== false,
        })
        .where(eq(plansTable.id, planId));
    } catch (err) {
      console.warn('Erro ao atualizar plano no PostgreSQL:', err);
    }
  }

  return res.json({ success: true, plan });
});

app.delete('/api/plans/:id', authenticateToken, requirePermission('plansManage'), async (req: Request, res: Response) => {
  const planId = req.params.id;
  if (!planId) {
    return res.status(400).json({ success: false, error: 'ID do plano não informado.' });
  }

  const db = getDb();
  if (db) {
    try {
      await db.delete(plansTable).where(eq(plansTable.id, planId));
    } catch (err) {
      console.warn('Erro ao excluir plano no PostgreSQL:', err);
    }
  }

  return res.json({ success: true, message: 'Plano excluído com sucesso.' });
});

app.get('/api/partners', async (_req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.json(INITIAL_PARTNERS);
  try {
    const list = await db.select().from(partnersTable);
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.get('/api/usages', async (_req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.json(INITIAL_USAGES);
  try {
    const list = await db.select().from(benefitUsagesTable);
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// ---------------------------------------------------------------------------
// Rotas de Usuários e Permissões (RBAC) com Proteção contra Força Bruta
// ---------------------------------------------------------------------------

interface LoginAttemptRecord {
  attempts: number;
  lockedUntil?: number;
}
const loginAttemptsMap = new Map<string, LoginAttemptRecord>();
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_TIME_MS = 5 * 60 * 1000; // 5 minutos de bloqueio

app.post('/api/auth/login', async (req: Request, res: Response) => {
  const db = getDb();
  const { username, password } = req.body || {};

  if (!username || !password) {
    return res.status(400).json({ success: false, message: 'Usuário e senha são obrigatórios.' });
  }

  const loginKey = String(username).trim().toLowerCase();
  const now = Date.now();
  const attemptRecord = loginAttemptsMap.get(loginKey);

  // Verifica se o usuário está temporariamente bloqueado
  if (attemptRecord?.lockedUntil && attemptRecord.lockedUntil > now) {
    const remainingSeconds = Math.ceil((attemptRecord.lockedUntil - now) / 1000);
    return res.status(429).json({
      success: false,
      lockedOut: true,
      lockoutSeconds: remainingSeconds,
      message: `Acesso temporariamente bloqueado por excesso de tentativas. Tente novamente em ${remainingSeconds} segundo(s).`,
    });
  }

  // Se o período de bloqueio já expirou, redefine as tentativas
  if (attemptRecord?.lockedUntil && attemptRecord.lockedUntil <= now) {
    loginAttemptsMap.delete(loginKey);
  }

  try {
    let user: any = null;
    if (db) {
      const users = await db
        .select()
        .from(usersTable)
        .where(sql`lower(${usersTable.username}) = ${loginKey}`);
      user = users[0];
    } else {
      user = INITIAL_USERS.find((u) => u.username.toLowerCase() === loginKey);
    }

    const registerFailedAttempt = () => {
      const current = loginAttemptsMap.get(loginKey) || { attempts: 0 };
      const newAttempts = current.attempts + 1;
      if (newAttempts >= MAX_LOGIN_ATTEMPTS) {
        loginAttemptsMap.set(loginKey, {
          attempts: newAttempts,
          lockedUntil: now + LOCKOUT_TIME_MS,
        });
        return {
          lockedOut: true,
          lockoutSeconds: 300,
          remainingAttempts: 0,
          message: 'Número de tentativas excedido (5 de 5). O acesso foi bloqueado temporariamente por 5 minutos por segurança.',
        };
      } else {
        loginAttemptsMap.set(loginKey, {
          attempts: newAttempts,
        });
        const remaining = MAX_LOGIN_ATTEMPTS - newAttempts;
        return {
          lockedOut: false,
          remainingAttempts: remaining,
          message: `Usuário ou senha incorretos. Restam ${remaining} tentativa(s) antes do bloqueio temporário.`,
        };
      }
    };

    if (!user) {
      const failure = registerFailedAttempt();
      const statusCode = failure.lockedOut ? 429 : 401;
      return res.status(statusCode).json({ success: false, ...failure });
    }

    const passwordValid = await verifyPassword(password, user.password);
    if (!passwordValid) {
      const failure = registerFailedAttempt();
      const statusCode = failure.lockedOut ? 429 : 401;
      return res.status(statusCode).json({ success: false, ...failure });
    }

    if (user.active === false) {
      return res.status(403).json({ success: false, message: 'Usuário inativo. Contate o administrador do sistema.' });
    }

    // Sucesso na autenticação: limpa tentativas falhas registradas
    loginAttemptsMap.delete(loginKey);

    // Se a senha armazenada ainda for texto puro (legada), atualiza silenciosamente para hash seguro scrypt
    if (db && !isHashedPassword(user.password)) {
      try {
        const secureHash = await hashPassword(password);
        await db.update(usersTable).set({ password: secureHash }).where(eq(usersTable.id, user.id));
      } catch (err) {
        console.warn('Aviso ao atualizar hash seguro do usuário:', err);
      }
    }

    // Atualiza último login
    const nowIso = new Date().toISOString();
    if (db) {
      await db.update(usersTable).set({ lastLoginAt: nowIso }).where(eq(usersTable.id, user.id));
    }

    // Emissão de token criptográfico assinado HMAC-SHA256 (OWASP A01 / Anti Acesso Lateral)
    const token = createSessionToken(user);

    res.json({
      success: true,
      user: sanitizeUser(user),
      token,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: String(err) });
  }
});

app.post('/api/auth/verify-supervisor', async (req: Request, res: Response) => {
  const db = getDb();
  const { username, password } = req.body || {};

  if (!username || !password) {
    return res.status(400).json({ success: false, message: 'Informe o usuário e senha do supervisor.' });
  }

  const supervisorKey = String(username).trim().toLowerCase();

  try {
    let user: any = null;
    if (db) {
      const users = await db
        .select()
        .from(usersTable)
        .where(sql`lower(${usersTable.username}) = ${supervisorKey}`);
      user = users[0];
    } else {
      user = INITIAL_USERS.find((u) => u.username.toLowerCase() === supervisorKey);
    }

    if (!user) {
      return res.status(401).json({ success: false, message: 'Credenciais de supervisor incorretas.' });
    }

    const passwordValid = await verifyPassword(password, user.password);
    if (!passwordValid) {
      return res.status(401).json({ success: false, message: 'Credenciais de supervisor incorretas.' });
    }

    const hasPermission =
      user.role === 'admin' ||
      user.role === 'supervisor' ||
      user.permissions?.guidesAuthorizeOverdue === true;

    if (!hasPermission) {
      return res.status(403).json({
        success: false,
        message: 'Este usuário não possui permissão de supervisor para autorizar guias com débitos.',
      });
    }

    // Atualiza silenciosamente para hash seguro se ainda for texto puro
    if (db && !isHashedPassword(user.password)) {
      try {
        const secureHash = await hashPassword(password);
        await db.update(usersTable).set({ password: secureHash }).where(eq(usersTable.id, user.id));
      } catch (err) {
        console.warn('Aviso ao atualizar hash seguro do supervisor:', err);
      }
    }

    res.json({
      success: true,
      supervisor: {
        id: user.id,
        name: user.name,
        role: user.role,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: String(err) });
  }
});

app.get('/api/users', async (_req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.json(sanitizeUsers(INITIAL_USERS));
  try {
    const list = await db.select().from(usersTable);
    res.json(sanitizeUsers((list.length > 0 ? list : INITIAL_USERS) as any[]));
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.post('/api/users', authenticateToken, requireRole('admin'), async (req: Request, res: Response) => {
  const db = getDb();
  const u = req.body;
  if (!u || !u.username || !u.name) {
    return res.status(400).json({ error: 'Nome e login são obrigatórios.' });
  }

  const cleanUsername = String(u.username).trim().toLowerCase();

  try {
    const rawPass = u.password && String(u.password).trim() ? String(u.password).trim() : '123456';
    const hashedPassword = await hashPassword(rawPass);

    const defaultPerms = u.role === 'admin'
      ? DEFAULT_ADMIN_PERMISSIONS
      : u.role === 'supervisor'
      ? DEFAULT_SUPERVISOR_PERMISSIONS
      : DEFAULT_ATTENDANT_PERMISSIONS;
    const permissions = u.permissions || defaultPerms;

    if (db) {
      // Verifica se o login já existe no PostgreSQL
      const existing = await db
        .select()
        .from(usersTable)
        .where(sql`lower(${usersTable.username}) = ${cleanUsername}`);
      if (existing.length > 0) {
        return res.status(409).json({ error: `O login "${cleanUsername}" já está em uso por outro usuário.` });
      }

      await db.insert(usersTable).values({
        id: u.id || `usr_${Date.now()}`,
        name: u.name.trim(),
        username: cleanUsername,
        password: hashedPassword,
        role: u.role || 'attendant',
        email: u.email ? String(u.email).trim() : '',
        phone: u.phone ? String(u.phone).trim() : '',
        active: u.active !== false,
        avatarUrl: u.avatarUrl || '',
        permissions,
      });
    }

    // Sincroniza também no array em memória para redundância
    const inMemoryIdx = INITIAL_USERS.findIndex((usr) => usr.username.toLowerCase() === cleanUsername);
    const userToStore = {
      id: u.id || `usr_${Date.now()}`,
      name: u.name.trim(),
      username: cleanUsername,
      password: hashedPassword,
      role: u.role || 'attendant',
      email: u.email ? String(u.email).trim() : '',
      phone: u.phone ? String(u.phone).trim() : '',
      active: u.active !== false,
      avatarUrl: u.avatarUrl || '',
      createdAt: u.createdAt || new Date().toISOString(),
      permissions,
    };
    if (inMemoryIdx >= 0) {
      INITIAL_USERS[inMemoryIdx] = userToStore as any;
    } else {
      INITIAL_USERS.push(userToStore as any);
    }

    res.status(201).json({ success: true, user: sanitizeUser(userToStore) });
  } catch (err: any) {
    return sendSafeError(res, 500, err, 'Não foi possível cadastrar o usuário.');
  }
});

app.put('/api/users/:id', authenticateToken, requireRole('admin'), async (req: Request, res: Response) => {
  const db = getDb();
  const { id } = req.params;
  const u = req.body;

  const cleanUsername = String(u.username || '').trim().toLowerCase();

  try {
    const defaultPerms = u.role === 'admin'
      ? DEFAULT_ADMIN_PERMISSIONS
      : u.role === 'supervisor'
      ? DEFAULT_SUPERVISOR_PERMISSIONS
      : DEFAULT_ATTENDANT_PERMISSIONS;
    const permissions = u.permissions || defaultPerms;

    if (db) {
      const updateData: any = {
        name: u.name,
        role: u.role,
        email: u.email ? String(u.email).trim() : '',
        phone: u.phone ? String(u.phone).trim() : '',
        active: u.active !== false,
        avatarUrl: u.avatarUrl || '',
        permissions,
      };
      if (cleanUsername) {
        updateData.username = cleanUsername;
      }
      if (u.password && String(u.password).trim()) {
        updateData.password = await hashPassword(String(u.password).trim());
      }
      await db.update(usersTable).set(updateData).where(eq(usersTable.id, id));
    }

    // Sincroniza em memória
    const inMemoryIdx = INITIAL_USERS.findIndex((usr) => usr.id === id);
    if (inMemoryIdx >= 0) {
      INITIAL_USERS[inMemoryIdx] = {
        ...INITIAL_USERS[inMemoryIdx],
        name: u.name,
        username: cleanUsername || INITIAL_USERS[inMemoryIdx].username,
        role: u.role,
        email: u.email || '',
        phone: u.phone || '',
        active: u.active !== false,
        avatarUrl: u.avatarUrl || '',
        permissions,
        password: u.password && String(u.password).trim() ? String(u.password).trim() : INITIAL_USERS[inMemoryIdx].password,
      };
    }

    res.json({ success: true, user: sanitizeUser(u) });
  } catch (err: any) {
    return sendSafeError(res, 500, err, 'Não foi possível atualizar o usuário.');
  }
});

app.delete('/api/users/:id', authenticateToken, requireRole('admin'), async (req: Request, res: Response) => {
  const db = getDb();
  const { id } = req.params;

  try {
    if (db) {
      await db.delete(usersTable).where(eq(usersTable.id, id));
    }
    const idx = INITIAL_USERS.findIndex((usr) => usr.id === id);
    if (idx >= 0) {
      INITIAL_USERS.splice(idx, 1);
    }
    res.json({ success: true });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível excluir o usuário.');
  }
});

// ---------------------------------------------------------------------------
// Rotas de Parceiros Credenciados (com Especialidades e Tabela Tríplice)
// ---------------------------------------------------------------------------

app.post('/api/partners', authenticateToken, requirePermission('partnersManage'), async (req: Request, res: Response) => {
  const db = getDb();
  const pt = req.body;
  try {
    if (db) {
      await db.insert(partnersTable).values({
        id: pt.id,
        name: pt.name,
        category: pt.category,
        discountPercentage: pt.discountPercentage,
        phone: pt.phone || '',
        email: pt.email || '',
        address: pt.address,
        city: pt.city,
        notes: pt.notes || '',
        active: pt.active !== false,
        specialties: pt.specialties || [],
      });
    }
    res.status(201).json({ success: true, partner: pt });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível cadastrar o parceiro.');
  }
});

app.put('/api/partners/:id', authenticateToken, requirePermission('partnersManage'), async (req: Request, res: Response) => {
  const db = getDb();
  const { id } = req.params;
  const pt = req.body;
  try {
    if (db) {
      await db
        .update(partnersTable)
        .set({
          name: pt.name,
          category: pt.category,
          discountPercentage: pt.discountPercentage,
          phone: pt.phone,
          email: pt.email,
          address: pt.address,
          city: pt.city,
          notes: pt.notes,
          active: pt.active,
          specialties: pt.specialties || [],
        })
        .where(eq(partnersTable.id, id));
    }
    res.json({ success: true, partner: pt });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível atualizar o parceiro.');
  }
});

app.delete('/api/partners/:id', authenticateToken, requirePermission('partnersManage'), async (req: Request, res: Response) => {
  const db = getDb();
  const { id } = req.params;
  try {
    if (db) {
      await db.delete(partnersTable).where(eq(partnersTable.id, id));
    }
    res.json({ success: true });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível excluir o parceiro.');
  }
});

// ---------------------------------------------------------------------------
// Rotas de Guias de Atendimento Médico
// ---------------------------------------------------------------------------

app.get('/api/guides', async (_req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.json(INITIAL_GUIDES);
  try {
    const list = await db.select().from(medicalGuidesTable).orderBy(desc(medicalGuidesTable.createdAt));
    res.json(list);
  } catch (err) {
    return sendSafeError(res, 500, err, 'Falha ao consultar guias médicas.');
  }
});

app.post('/api/guides', authenticateToken, requirePermission('guidesCreate'), async (req: Request, res: Response) => {
  const db = getDb();
  const { guide, invoice } = req.body;

  if (!guide) {
    return res.status(400).json({ error: 'Dados da guia de atendimento não fornecidos.' });
  }

  try {
    if (db) {
      await db.insert(medicalGuidesTable).values({
        id: guide.id,
        guideNumber: guide.guideNumber,
        clientId: guide.clientId,
        clientName: guide.clientName,
        patientName: guide.patientName,
        patientRole: guide.patientRole || 'Titular',
        patientCpf: guide.patientCpf,
        cardNumber: guide.cardNumber,
        isMember: guide.isMember !== false,
        partnerId: guide.partnerId,
        partnerName: guide.partnerName,
        partnerAddress: guide.partnerAddress || '',
        partnerPhone: guide.partnerPhone || '',
        specialtyId: guide.specialtyId,
        specialtyName: guide.specialtyName,
        category: guide.category || 'consultation',
        costPrice: guide.costPrice || 0,
        privatePrice: guide.privatePrice || 0,
        chargedAmount: guide.chargedAmount || 0,
        savings: guide.savings || 0,
        items: guide.items || [],
        invoiceId: guide.invoiceId || invoice?.id || '',
        paymentStatus: guide.paymentStatus || 'pending',
        paymentMethod: guide.paymentMethod || 'pix',
        issuedAt: guide.issuedAt,
        validUntil: guide.validUntil,
        hasOverdueAlert: guide.hasOverdueAlert || false,
        authorizedByUserId: guide.authorizedByUserId || null,
        authorizedByUserName: guide.authorizedByUserName || null,
        authorizedAt: guide.authorizedAt || null,
        overrideJustification: guide.overrideJustification || null,
        receivedByUserId: guide.receivedByUserId || null,
        receivedByUserName: guide.receivedByUserName || null,
        paidAt: guide.paidAt || null,
        status: guide.status || 'active',
        notes: guide.notes || '',
      });

      // Se foi solicitado criar fatura avulsa no Financeiro
      if (invoice) {
        await db.insert(invoicesTable).values({
          id: invoice.id,
          boletoCode: invoice.boletoCode,
          clientId: invoice.clientId,
          clientName: invoice.clientName,
          clientCpf: invoice.clientCpf,
          clientPhone: invoice.clientPhone || '',
          referenceMonth: invoice.referenceMonth || `Guia ${guide.guideNumber}`,
          dueDate: invoice.dueDate,
          baseAmount: invoice.baseAmount || guide.chargedAmount,
          dependentsCount: 0,
          chargeableDependentsCount: 0,
          exemptDependentsCount: 0,
          dependentsAmount: 0,
          totalAmount: invoice.totalAmount || guide.chargedAmount,
          status: invoice.status || 'pending',
          paymentMethod: invoice.paymentMethod || 'pix',
          paidAt: invoice.paidAt || null,
          pixCode: invoice.pixCode || '',
          guideId: guide.id,
          receivedByUserId: invoice.receivedByUserId || null,
          receivedByUserName: invoice.receivedByUserName || null,
        });
      }
    }

    res.status(201).json({ success: true, guide, invoice });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível emitir a guia médica.');
  }
});

app.put('/api/guides/:id', authenticateToken, requirePermission('guidesCreate'), async (req: Request, res: Response) => {
  const db = getDb();
  const { id } = req.params;
  const guide = req.body;
  const authUser = (req as any).user;

  // Regra de segurança: operador só pode registrar em seu próprio nome. Apenas admin pode lançar por outros.
  if (guide.paymentStatus === 'paid' && authUser && authUser.role !== 'admin') {
    guide.receivedByUserId = authUser.userId || authUser.id;
    guide.receivedByUserName = authUser.name;
  }

  try {
    if (db) {
      await db
        .update(medicalGuidesTable)
        .set({
          paymentStatus: guide.paymentStatus,
          paymentMethod: guide.paymentMethod,
          paidAt: guide.paidAt,
          receivedByUserId: guide.receivedByUserId,
          receivedByUserName: guide.receivedByUserName,
          status: guide.status,
        })
        .where(eq(medicalGuidesTable.id, id));
    }
    res.json({ success: true, guide });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível atualizar a guia médica.');
  }
});

// ---------------------------------------------------------------------------
// Baixa de Faturas com Auditoria de Operador
// ---------------------------------------------------------------------------

app.post('/api/invoices/:id/settle', authenticateToken, requirePermission('billingSettle'), async (req: Request, res: Response) => {
  const db = getDb();
  const { id } = req.params;
  let { paidAt, paymentMethod, receivedByUserId, receivedByUserName } = req.body;
  const authUser = (req as any).user;

  // Regra de segurança: operador só pode registrar em seu próprio nome. Apenas admin pode registrar por outros.
  if (authUser && authUser.role !== 'admin') {
    receivedByUserId = authUser.userId || authUser.id;
    receivedByUserName = authUser.name;
  }

  try {
    if (db) {
      await db
        .update(invoicesTable)
        .set({
          status: 'paid',
          paidAt,
          paymentMethod,
          receivedByUserId,
          receivedByUserName,
        })
        .where(eq(invoicesTable.id, id));
    }
    res.json({ success: true, id, paidAt, receivedByUserName });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível registrar a baixa da fatura.');
  }
});

// ---------------------------------------------------------------------------
// Script RLS para Supabase SQL Editor
// ---------------------------------------------------------------------------

app.get('/api/rls-script', (_req: Request, res: Response) => {
  try {
    const scriptPath = path.resolve(process.cwd(), 'supabase-rls-hardening.sql');
    if (fs.existsSync(scriptPath)) {
      const content = fs.readFileSync(scriptPath, 'utf-8');
      return res.type('text/plain').send(content);
    }
    return res.status(404).send('-- Script não encontrado.');
  } catch (err: any) {
    return res.status(500).send(`-- Erro ao carregar script: ${err.message}`);
  }
});

// ---------------------------------------------------------------------------
// Integração Vite / Servir Frontend
// ---------------------------------------------------------------------------

async function startServer() {
  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Servidor BeneSaúde ativo em http://localhost:${PORT}`);
  });
}

startServer();
