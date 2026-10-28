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
import { eq, inArray, desc } from 'drizzle-orm';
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

dotenv.config({ path: ['.env', '.env.local', '.env.example'] });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);
const isProduction = process.env.NODE_ENV === 'production';

app.use(express.json({ limit: '10mb' }));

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

    const [clientsCount, invoicesCount] = await Promise.all([
      db.select().from(clientsTable),
      db.select().from(invoicesTable),
    ]);

    res.json({
      connected: true,
      configured: true,
      config: currentConfig,
      serverTime: result.rows[0]?.current_time,
      version: result.rows[0]?.pg_version,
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
      users: INITIAL_USERS,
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
      users: rawUsers.length > 0 ? rawUsers : INITIAL_USERS,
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
    res.status(500).json({ error: String(err) });
  }
});

app.post('/api/clients', async (req: Request, res: Response) => {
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
    res.status(500).json({ error: String(err) });
  }
});

app.put('/api/clients/:id', async (req: Request, res: Response) => {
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
    res.status(500).json({ error: String(err) });
  }
});

app.delete('/api/clients/:id', async (req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.status(503).json({ error: 'PostgreSQL não conectado.' });

  const { id } = req.params;
  try {
    await db.delete(dependentsTable).where(eq(dependentsTable.clientId, id));
    await db.delete(clientsTable).where(eq(clientsTable.id, id));
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: String(err) });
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
    res.status(500).json({ error: String(err) });
  }
});

app.post('/api/invoices', async (req: Request, res: Response) => {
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
    res.status(500).json({ error: String(err) });
  }
});

app.post('/api/invoices/batch', async (req: Request, res: Response) => {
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
    res.status(500).json({ error: String(err) });
  }
});

app.put('/api/invoices/:id', async (req: Request, res: Response) => {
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
    res.status(500).json({ error: String(err) });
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
    res.status(500).json({ error: String(err) });
  }
});

app.post('/api/settings', async (req: Request, res: Response) => {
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
    res.status(500).json({ error: String(err) });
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
// Rotas de Usuários e Permissões (RBAC)
// ---------------------------------------------------------------------------

app.post('/api/auth/login', async (req: Request, res: Response) => {
  const db = getDb();
  const { username, password } = req.body || {};

  if (!username || !password) {
    return res.status(400).json({ success: false, message: 'Usuário e senha são obrigatórios.' });
  }

  try {
    let user: any = null;
    if (db) {
      const users = await db.select().from(usersTable).where(eq(usersTable.username, username.trim()));
      user = users[0];
    } else {
      user = INITIAL_USERS.find((u) => u.username.toLowerCase() === username.trim().toLowerCase());
    }

    if (!user || user.password !== password) {
      return res.status(401).json({ success: false, message: 'Usuário ou senha incorretos.' });
    }

    if (user.active === false) {
      return res.status(403).json({ success: false, message: 'Usuário inativo. Contate o administrador.' });
    }

    // Atualiza último login
    const nowIso = new Date().toISOString();
    if (db) {
      await db.update(usersTable).set({ lastLoginAt: nowIso }).where(eq(usersTable.id, user.id));
    }

    const { password: _, ...userSafe } = user;
    res.json({ success: true, user: userSafe });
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

  try {
    let user: any = null;
    if (db) {
      const users = await db.select().from(usersTable).where(eq(usersTable.username, username.trim()));
      user = users[0];
    } else {
      user = INITIAL_USERS.find((u) => u.username.toLowerCase() === username.trim().toLowerCase());
    }

    if (!user || user.password !== password) {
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
  if (!db) return res.json(INITIAL_USERS);
  try {
    const list = await db.select().from(usersTable);
    res.json(list.length > 0 ? list : INITIAL_USERS);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.post('/api/users', async (req: Request, res: Response) => {
  const db = getDb();
  const u = req.body;
  if (!u || !u.username || !u.name) {
    return res.status(400).json({ error: 'Nome e login são obrigatórios.' });
  }

  try {
    if (db) {
      await db.insert(usersTable).values({
        id: u.id,
        name: u.name,
        username: u.username,
        password: u.password || '123456',
        role: u.role || 'attendant',
        email: u.email || '',
        phone: u.phone || '',
        active: u.active !== false,
        avatarUrl: u.avatarUrl || '',
        permissions: u.permissions,
      });
    }
    res.status(201).json({ success: true, user: u });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.put('/api/users/:id', async (req: Request, res: Response) => {
  const db = getDb();
  const { id } = req.params;
  const u = req.body;

  try {
    if (db) {
      const updateData: any = {
        name: u.name,
        username: u.username,
        role: u.role,
        email: u.email,
        phone: u.phone,
        active: u.active,
        avatarUrl: u.avatarUrl,
        permissions: u.permissions,
      };
      if (u.password && u.password.trim()) {
        updateData.password = u.password;
      }
      await db.update(usersTable).set(updateData).where(eq(usersTable.id, id));
    }
    res.json({ success: true, user: u });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

app.delete('/api/users/:id', async (req: Request, res: Response) => {
  const db = getDb();
  const { id } = req.params;
  try {
    if (db) {
      await db.delete(usersTable).where(eq(usersTable.id, id));
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// ---------------------------------------------------------------------------
// Rotas de Parceiros Credenciados (com Especialidades e Tabela Tríplice)
// ---------------------------------------------------------------------------

app.post('/api/partners', async (req: Request, res: Response) => {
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
    res.status(500).json({ error: String(err) });
  }
});

app.put('/api/partners/:id', async (req: Request, res: Response) => {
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
    res.status(500).json({ error: String(err) });
  }
});

app.delete('/api/partners/:id', async (req: Request, res: Response) => {
  const db = getDb();
  const { id } = req.params;
  try {
    if (db) {
      await db.delete(partnersTable).where(eq(partnersTable.id, id));
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: String(err) });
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
    res.status(500).json({ error: String(err) });
  }
});

app.post('/api/guides', async (req: Request, res: Response) => {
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
    res.status(500).json({ error: String(err) });
  }
});

app.put('/api/guides/:id', async (req: Request, res: Response) => {
  const db = getDb();
  const { id } = req.params;
  const guide = req.body;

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
    res.status(500).json({ error: String(err) });
  }
});

// ---------------------------------------------------------------------------
// Baixa de Faturas com Auditoria de Operador
// ---------------------------------------------------------------------------

app.post('/api/invoices/:id/settle', async (req: Request, res: Response) => {
  const db = getDb();
  const { id } = req.params;
  const { paidAt, paymentMethod, receivedByUserId, receivedByUserName } = req.body;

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
    res.status(500).json({ error: String(err) });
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
