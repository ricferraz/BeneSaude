import express, { Request, Response } from 'express';
import crypto from 'crypto';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import fs from 'fs';
import pg from 'pg';
import {
  getDb,
  getPool,
  getPartnerLookupPool,
  isPartnerLookupPoolDedicated,
  isDatabaseConfigured,
  databaseUrl,
  ensureDatabaseTables,
  initializePool,
  buildPgPoolConfig,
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
  auditLogsTable,
  cashClosingsTable,
} from './src/db/schema';
import { seedInitialDatabase, SeedExecutionResult } from './src/db/seed';
import {
  hashPassword,
  verifyPassword,
  isHashedPassword,
  sanitizeUser,
  sanitizeUsers,
  sanitizePartner,
  sanitizePartners,
  createSessionToken,
  verifySessionToken,
  createPartnerSessionToken,
  verifyPartnerSessionToken,
  sanitizeInput,
  SessionTokenPayload,
  PartnerSessionTokenPayload,
} from './src/utils/security';
import {
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_SUPERVISOR_PERMISSIONS,
  DEFAULT_ATTENDANT_PERMISSIONS,
  DEFAULT_DEVELOPER_PERMISSIONS,
  UserPermissions,
  AuditLog,
  AuditModule,
  AuditAction,
  CashClosing,
  CashReceiptItem,
  AppBrandIcons,
} from './src/types';
import { deriveAppShortName, isSafeImageSource } from './src/utils/branding';
import { eq, inArray, desc, sql, lt } from 'drizzle-orm';
import {
  DEFAULT_COMPANY_SETTINGS,
  EMPTY_PRODUCTION_COMPANY_SETTINGS,
  DEFAULT_WHATSAPP_BILLING_TEMPLATE,
  INITIAL_PLANS,
  INITIAL_PARTNERS,
  INITIAL_CLIENTS,
  INITIAL_INVOICES,
  INITIAL_USAGES,
  INITIAL_USERS,
  INITIAL_GUIDES,
} from './src/data/mockData';
import { generateSqlDump, generateJsonDump, DatabaseDumpData } from './src/utils/dbDump';
import {
  syncClientsAndInvoicesStatus,
  getEffectiveClientStatus,
  getCurrentDateIsoBR,
  getCurrentDateTimeBR,
  sanitizeAuditSnapshot,
  computeAuditDiffItems,
  canViewAuditLogs,
  canViewCashClosingGeneral,
  canDelegatePaymentOperator,
  hasUserPermission,
  hasAnyUserPermission,
  computeCashClosingBreakdown,
  formatDateBR,
  formatDateTimeBR,
  normalizeDateToIso,
  getGuideYearBR,
  extractGuideSequenceForYear,
  formatGuideNumber,
  generateGuideNumber,
} from './src/utils/formatters';

dotenv.config({
  path: process.env.NODE_ENV === 'production' ? ['.env', '.env.local'] : ['.env', '.env.local', '.env.example'],
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);
const isProduction = process.env.NODE_ENV === 'production';

// Configuração de isolamento para o Portal Externo de Consulta de Parceiros
const isPartnerLookupOnlyMode = process.env.PORTAL_MODE === 'partner_lookup';
const configuredPartnerPortalHosts = (process.env.PARTNER_PORTAL_HOSTS || '')
  .split(',')
  .map((host) => host.trim().toLowerCase().replace(/:\d+$/, ''))
  .filter(Boolean);

function extractRequestHostname(req: Request): string {
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return rawHost.replace(/:\d+$/, '');
}

function isPartnerPortalHostRequest(req: Request): boolean {
  if (isPartnerLookupOnlyMode) return true;
  if (configuredPartnerPortalHosts.length === 0) return false;
  const hostname = extractRequestHostname(req);
  return Boolean(hostname && configuredPartnerPortalHosts.includes(hostname));
}

function isPartnerPortalPathRequest(req: Request): boolean {
  return req.path === '/consulta' || req.path.startsWith('/consulta/');
}

// Confia em cabeçalhos de proxy reverso (Cloudflare, Nginx, Render) para leitura correta de req.ip
app.set('trust proxy', true);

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

// Suporte a CORS configurável via ALLOWED_ORIGINS (ex.: frontend no Cloudflare Pages -> backend Node.js)
const configuredOrigins = [
  ...(process.env.ALLOWED_ORIGINS || '').split(','),
  process.env.APP_URL || '',
]
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

function isOriginAllowed(origin: string): boolean {
  if (configuredOrigins.includes('*')) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (configuredOrigins.includes(normalized)) return true;
  return configuredOrigins.some((pattern) => {
    if (!pattern.includes('*')) return false;
    const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    return new RegExp(`^${escaped}$`, 'i').test(normalized);
  });
}

app.use((req: Request, res: Response, next) => {
  const origin = req.headers.origin;
  if (origin && isOriginAllowed(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-user-role');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
  }
  next();
});

app.use(express.json({ limit: '10mb' }));

// Middleware Global de Sanitização contra Injeção de Scripts & XSS (OWASP A03)
app.use((req: Request, _res: Response, next) => {
  if (req.body && (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH')) {
    const rawPassword = req.body.password;
    const rawPortalPassword = req.body.portalPassword;
    req.body = sanitizeInput(req.body);
    // Preserva senhas sem alteração de caracteres antes do hashing criptográfico
    if (rawPassword !== undefined) {
      req.body.password = rawPassword;
    }
    if (rawPortalPassword !== undefined) {
      req.body.portalPassword = rawPortalPassword;
    }
  }
  next();
});

// Gate de Isolamento: em subdomínio dedicado ou PORTAL_MODE=partner_lookup, bloqueia todas as APIs administrativas
app.use((req: Request, res: Response, next) => {
  if (!isPartnerPortalHostRequest(req)) {
    return next();
  }
  if (req.path.startsWith('/api/')) {
    const isAllowedPartnerPortalApi =
      req.path === '/api/status' ||
      req.path.startsWith('/api/partner-portal/') ||
      req.path.startsWith('/api/brand/icon/');
    if (!isAllowedPartnerPortalApi) {
      return res.status(404).json({ error: 'Recurso não disponível neste portal.' });
    }
  }
  next();
});

/**
 * Resposta de erro segura: mascara detalhes de queries SQL e internals de banco (OWASP A05)
 */
function isPgStringTruncationError(err: any): boolean {
  const code = err?.code || err?.cause?.code;
  return code === '22001';
}

function sendSafeError(res: Response, statusCode: number, err: any, publicMessage: string) {
  const pgErr = err?.cause && typeof err.cause === 'object' ? err.cause : err;
  console.error(`[Security Safe Error] Status ${statusCode}:`, {
    code: pgErr?.code || err?.code,
    table: pgErr?.table || err?.table,
    column: pgErr?.column || err?.column,
    constraint: pgErr?.constraint || err?.constraint,
    detail: pgErr?.detail || err?.detail,
    message: err?.message || pgErr?.message || err,
  });
  return res.status(statusCode).json({
    success: false,
    error: publicMessage,
  });
}

async function syncClientStatusInDb(
  dbOrTx: any,
  clientId?: string | null,
  auditCtx?: { req?: Request | null; reason?: string }
) {
  if (!dbOrTx || !clientId) return null;
  try {
    const [clientRows, clientInvoices] = await Promise.all([
      dbOrTx.select().from(clientsTable).where(eq(clientsTable.id, clientId)),
      dbOrTx.select().from(invoicesTable).where(eq(invoicesTable.clientId, clientId)),
    ]);
    const clientRow = clientRows[0];
    if (!clientRow) return null;
    const effectiveStatus = getEffectiveClientStatus(
      {
        id: clientRow.id,
        status: (clientRow.status || 'active') as any,
        clientType: (clientRow.clientType || 'conveniado') as any,
      },
      clientInvoices.map((inv: any) => ({
        clientId: inv.clientId,
        status: (inv.status || 'pending') as any,
        dueDate: inv.dueDate,
      })),
      getCurrentDateIsoBR()
    );
    if (clientRow.status !== effectiveStatus) {
      await dbOrTx.update(clientsTable).set({ status: effectiveStatus }).where(eq(clientsTable.id, clientId));
      const reasonText = auditCtx?.reason || 'Sincronização Automática de Inadimplência';
      await recordAuditLog(dbOrTx, auditCtx?.req || null, {
        module: 'clients',
        action: 'auto_status',
        entityId: clientRow.id,
        entityLabel: `${clientRow.name} (${clientRow.clientCode || 'S/N'})`,
        summary: `Atualização automática de status de ${clientRow.name}: ${clientRow.status} → ${effectiveStatus} (${reasonText})`,
        beforeData: { status: clientRow.status },
        afterData: { status: effectiveStatus, origin: reasonText },
        actor: auditCtx?.req && (auditCtx.req as any).user
          ? undefined
          : {
              userId: 'system',
              name: 'Sistema (Automático)',
              username: 'system',
              role: 'system',
            },
      });
    }
    return effectiveStatus;
  } catch (err) {
    console.warn('Aviso ao sincronizar status do cliente no PostgreSQL:', err);
    return null;
  }
}

/**
 * Middleware de Autenticação por Token HMAC-SHA256 com validação ao vivo no banco (OWASP A01 / RBAC)
 */
async function authenticateToken(req: Request, res: Response, next: () => void) {
  const db = getDb();
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null;

  if (token) {
    const verified = verifySessionToken(token);
    if (!verified.valid || !verified.payload) {
      return res.status(401).json({
        success: false,
        revoked: true,
        code: 'SESSION_INVALID',
        error: verified.error || 'Token de autenticação inválido ou expirado.',
      });
    }

    const liveUser = await resolveEffectiveSessionUser(db, verified.payload);
    if (!liveUser || liveUser.notFound) {
      return res.status(401).json({
        success: false,
        revoked: true,
        code: 'SESSION_INVALID',
        error: 'Usuário da sessão não encontrado. Faça login novamente.',
      });
    }

    if (liveUser.active === false) {
      return res.status(403).json({
        success: false,
        revoked: true,
        code: 'USER_INACTIVE',
        error: 'Usuário inativo. Contate o administrador do sistema.',
      });
    }

    if (!hasAnyUserPermission(liveUser)) {
      return res.status(403).json({
        success: false,
        revoked: true,
        code: 'NO_PERMISSIONS',
        error: 'Seu usuário não possui nenhuma permissão de acesso configurada. Contate o administrador.',
      });
    }

    (req as any).user = {
      ...verified.payload,
      userId: liveUser.userId,
      name: liveUser.name,
      username: liveUser.username,
      role: liveUser.role,
      permissions: liveUser.permissions,
      active: liveUser.active,
    };
    return next();
  }

  // Fallback controlado apenas em desenvolvimento sem banco PostgreSQL conectado
  if (!db && !isProduction) {
    const legacyRole = req.headers['x-user-role'] as string;
    if (legacyRole && (legacyRole === 'admin' || legacyRole === 'supervisor' || legacyRole === 'attendant' || legacyRole === 'developer')) {
      (req as any).user = {
        userId: 'legacy_session',
        name: 'Operador',
        username: 'legacy',
        role: legacyRole,
        active: true,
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
  }

  return res.status(401).json({
    success: false,
    revoked: true,
    code: 'SESSION_MISSING',
    error: 'Acesso negado. Token de sessão seguro não informado.',
  });
}

/**
 * Middleware para exigir papel específico (ex: 'admin')
 */
function requireRole(...roles: string[]) {
  return (req: Request, res: Response, next: () => void) => {
    const user = (req as any).user as (SessionTokenPayload & { active?: boolean }) | undefined;
    if (!user) {
      return res.status(401).json({ success: false, error: 'Usuário não autenticado.' });
    }
    if (user.active === false) {
      return res.status(403).json({ success: false, revoked: true, code: 'USER_INACTIVE', error: 'Usuário inativo.' });
    }
    // O desenvolvedor tem passe livre para todas as rotas administrativas
    if (user.role === 'developer' || roles.includes(user.role)) {
      return next();
    }
    return res.status(403).json({
      success: false,
      code: 'PERMISSION_DENIED',
      error: `Acesso negado: esta operação é restrita para o perfil ${roles.join(' ou ')}.`,
    });
  };
}

/**
 * Middleware estrito para rotas técnicas de administração do banco de dados
 */
function requireDeveloperOnly(req: Request, res: Response, next: () => void) {
  const user = (req as any).user as (SessionTokenPayload & { active?: boolean }) | undefined;
  if (!user) {
    return res.status(401).json({ success: false, error: 'Usuário não autenticado.' });
  }
  if (user.active === false) {
    return res.status(403).json({ success: false, revoked: true, code: 'USER_INACTIVE', error: 'Usuário inativo.' });
  }
  if (user.role === 'developer') {
    return next();
  }
  return res.status(403).json({
    success: false,
    code: 'PERMISSION_DENIED',
    error: 'Acesso negado: operação restrita ao administrador técnico do sistema.',
  });
}

/**
 * Middleware para validar permissão granular específica
 */
function requirePermission(permKey: keyof UserPermissions) {
  return (req: Request, res: Response, next: () => void) => {
    const user = (req as any).user as (SessionTokenPayload & { active?: boolean }) | undefined;
    if (!user) {
      return res.status(401).json({ success: false, error: 'Usuário não autenticado.' });
    }
    if (user.active === false) {
      return res.status(403).json({
        success: false,
        revoked: true,
        code: 'USER_INACTIVE',
        error: 'Usuário inativo. Contate o administrador do sistema.',
      });
    }
    if (hasUserPermission(user, permKey)) {
      return next();
    }
    return res.status(403).json({
      success: false,
      code: 'PERMISSION_DENIED',
      error: `Acesso negado: seu usuário não possui a permissão '${permKey}' habilitada.`,
    });
  };
}

/**
 * Middleware para validar ao menos uma permissão granular dentre as informadas
 */
function requireAnyPermission(...permKeys: Array<keyof UserPermissions>) {
  return (req: Request, res: Response, next: () => void) => {
    const user = (req as any).user as (SessionTokenPayload & { active?: boolean }) | undefined;
    if (!user) {
      return res.status(401).json({ success: false, error: 'Usuário não autenticado.' });
    }
    if (user.active === false) {
      return res.status(403).json({
        success: false,
        revoked: true,
        code: 'USER_INACTIVE',
        error: 'Usuário inativo. Contate o administrador do sistema.',
      });
    }
    if (user.role === 'developer' || permKeys.some((k) => hasUserPermission(user, k))) {
      return next();
    }
    return res.status(403).json({
      success: false,
      code: 'PERMISSION_DENIED',
      error: 'Acesso negado: seu usuário não possui permissão para acessar este recurso.',
    });
  };
}

// Armazenamento em memória para redundância quando operando sem PostgreSQL ativo
const IN_MEMORY_AUDIT_LOGS: AuditLog[] = [];
const IN_MEMORY_CASH_CLOSINGS: CashClosing[] = [];

function extractRequestMetadata(req?: Request | null): {
  ipAddress: string | null;
  userAgent: string | null;
} {
  if (!req) {
    return {
      ipAddress: 'interno',
      userAgent: 'Rotina Automática do Servidor',
    };
  }

  const cfIp = req.headers['cf-connecting-ip'];
  const forwarded = req.headers['x-forwarded-for'];
  const realIp = req.headers['x-real-ip'];

  let rawIp = '';
  if (typeof cfIp === 'string' && cfIp.trim()) {
    rawIp = cfIp.trim();
  } else if (typeof forwarded === 'string' && forwarded.trim()) {
    rawIp = forwarded.split(',')[0].trim();
  } else if (Array.isArray(forwarded) && forwarded[0]) {
    rawIp = String(forwarded[0]).split(',')[0].trim();
  } else if (typeof realIp === 'string' && realIp.trim()) {
    rawIp = realIp.trim();
  } else if (req.ip) {
    rawIp = String(req.ip).trim();
  } else if (req.socket?.remoteAddress) {
    rawIp = String(req.socket.remoteAddress).trim();
  }

  if (rawIp.startsWith('::ffff:')) {
    rawIp = rawIp.slice(7);
  }
  if (rawIp === '::1') {
    rawIp = '127.0.0.1';
  }

  const rawUa = typeof req.headers['user-agent'] === 'string'
    ? req.headers['user-agent'].replace(/[\r\n\t]+/g, ' ').trim()
    : '';

  return {
    ipAddress: rawIp ? rawIp.slice(0, 64) : null,
    userAgent: rawUa ? rawUa.slice(0, 512) : null,
  };
}

async function attachOptionalSessionUser(req: Request, db: ReturnType<typeof getDb>) {
  if ((req as any).user) return (req as any).user as SessionTokenPayload;
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null;
  if (!token) return null;
  const verified = verifySessionToken(token);
  if (!verified.valid || !verified.payload) return null;
  const resolved = await resolveEffectiveSessionUser(db, verified.payload);
  if (resolved && !resolved.notFound && resolved.active !== false) {
    (req as any).user = {
      ...verified.payload,
      userId: resolved.userId,
      name: resolved.name,
      username: resolved.username,
      role: resolved.role,
      permissions: resolved.permissions,
    };
    return (req as any).user;
  }
  return null;
}

async function recordAuditLog(
  dbOrTx: any,
  req: Request | null | undefined,
  params: {
    module: AuditModule;
    action: AuditAction;
    entityId: string;
    entityLabel: string;
    summary: string;
    beforeData?: any;
    afterData?: any;
    actor?: {
      userId: string;
      name: string;
      username: string;
      role: string;
    } | null;
    ipAddress?: string | null;
    userAgent?: string | null;
  }
) {
  try {
    const authUser = (req as any)?.user as SessionTokenPayload | undefined;
    const actorInfo = params.actor || (authUser
      ? {
          userId: authUser.userId,
          name: authUser.name,
          username: authUser.username,
          role: authUser.role,
        }
      : {
          userId: 'system',
          name: 'Sistema',
          username: 'system',
          role: 'system',
        });

    const netMeta = extractRequestMetadata(req);
    const finalIp = (params.ipAddress !== undefined ? params.ipAddress : netMeta.ipAddress)?.slice(0, 64) || null;
    const finalUa = (params.userAgent !== undefined ? params.userAgent : netMeta.userAgent)?.slice(0, 512) || null;

    const nowDate = new Date();
    const createdAt = getCurrentDateTimeBR().slice(0, 50);
    const createdAtIso = nowDate.toISOString();
    const sanitizedBefore = sanitizeAuditSnapshot(params.beforeData);
    const sanitizedAfter = sanitizeAuditSnapshot(params.afterData);
    const changedFields = computeAuditDiffItems(sanitizedBefore, sanitizedAfter).map((d) => d.fieldLabel);

    const logEntry: AuditLog = {
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`.slice(0, 64),
      createdAt,
      createdAtIso,
      actorUserId: String(actorInfo.userId || 'system').slice(0, 64),
      actorName: String(actorInfo.name || 'Sistema'),
      actorUsername: String(actorInfo.username || 'system').slice(0, 64),
      actorRole: String(actorInfo.role || 'system').slice(0, 40),
      module: String(params.module).slice(0, 50) as AuditModule,
      action: String(params.action).slice(0, 50) as AuditAction,
      entityId: String(params.entityId || '').slice(0, 64),
      entityLabel: String(params.entityLabel || ''),
      summary: params.summary,
      ipAddress: finalIp,
      userAgent: finalUa,
      beforeData: sanitizedBefore,
      afterData: sanitizedAfter,
      changedFields,
    };

    if (dbOrTx) {
      await dbOrTx.insert(auditLogsTable).values({
        id: logEntry.id,
        createdAt: logEntry.createdAt,
        createdAtIso: nowDate,
        actorUserId: logEntry.actorUserId,
        actorName: logEntry.actorName,
        actorUsername: logEntry.actorUsername,
        actorRole: logEntry.actorRole,
        module: logEntry.module,
        action: logEntry.action,
        entityId: logEntry.entityId,
        entityLabel: logEntry.entityLabel,
        summary: logEntry.summary,
        ipAddress: logEntry.ipAddress,
        userAgent: logEntry.userAgent,
        beforeData: logEntry.beforeData,
        afterData: logEntry.afterData,
        changedFields: logEntry.changedFields || [],
      });
    } else {
      IN_MEMORY_AUDIT_LOGS.unshift(logEntry);
      if (IN_MEMORY_AUDIT_LOGS.length > 2000) {
        IN_MEMORY_AUDIT_LOGS.length = 2000;
      }
    }
  } catch (err) {
    console.warn('Aviso ao registrar log de auditoria:', err);
  }
}

async function auditSeedOutcome(
  db: ReturnType<typeof getDb>,
  req: Request | null,
  seedResult: SeedExecutionResult,
  triggerSource: 'startup' | 'manual_api' | 'db_config'
) {
  if (!seedResult.success || !seedResult.hasMutations) return;

  const inserted = seedResult.insertedCounts || {};
  const nonZeroEntries = Object.entries(inserted).filter(([, count]) => Number(count) > 0);
  const totalInserted = nonZeroEntries.reduce((acc, [, count]) => acc + Number(count), 0);

  if (totalInserted > 0 || seedResult.devUserRestored || (seedResult.updatedPartnerSpecialties || 0) > 0) {
    const detailsText = nonZeroEntries.map(([k, v]) => `${k}: ${v}`).join(', ');
    await recordAuditLog(db, req, {
      module: 'database',
      action: 'seed',
      entityId: `seed_${triggerSource}`,
      entityLabel: 'Carga Inicial do Banco (Seed)',
      summary:
        totalInserted > 0
          ? `Carga inicial (seed) inseriu ${totalInserted} registro(s) no banco (${detailsText})`
          : `Rotina automática de seed atualizou cadastros iniciais do banco`,
      beforeData: null,
      afterData: {
        triggerSource,
        insertedCounts: inserted,
        updatedPartnerSpecialties: seedResult.updatedPartnerSpecialties || 0,
        devUserRestored: Boolean(seedResult.devUserRestored),
      },
      actor: req && (req as any).user
        ? undefined
        : {
            userId: 'system',
            name: 'Sistema (Automático)',
            username: 'system',
            role: 'system',
          },
    });
  }

  if (seedResult.migratedPasswordUsers && seedResult.migratedPasswordUsers.length > 0) {
    await recordAuditLog(db, req, {
      module: 'users',
      action: 'security_upgrade',
      entityId: 'seed_password_migration',
      entityLabel: `${seedResult.migratedPasswordUsers.length} usuário(s) migrado(s)`,
      summary: `Migração automática de senhas legadas para hash criptográfico scrypt (${seedResult.migratedPasswordUsers.join(', ')})`,
      beforeData: { status: 'Texto Puro (Legado)' },
      afterData: {
        status: 'Hash Seguro (scrypt)',
        migratedPasswordUsers: seedResult.migratedPasswordUsers,
        triggerSource,
      },
      actor: req && (req as any).user
        ? undefined
        : {
            userId: 'system',
            name: 'Sistema (Automático)',
            username: 'system',
            role: 'system',
          },
    });
  }
}

// Tentativa de inicialização do PostgreSQL na inicialização do servidor
(async () => {
  if (isPartnerLookupOnlyMode && !isDatabaseConfigured) {
    console.log(
      isPartnerLookupPoolDedicated
        ? 'Modo PORTAL_MODE=partner_lookup ativo com conexão dedicada somente leitura (sem DDL).'
        : 'Aviso: PORTAL_MODE=partner_lookup ativo sem PARTNER_LOOKUP_DATABASE_URL configurada.'
    );
    return;
  }

  if (isDatabaseConfigured) {
    try {
      console.log('Verificando conexão com banco PostgreSQL...');
      const ok = await ensureDatabaseTables();
      if (ok) {
        console.log('Tabelas verificadas/criadas no PostgreSQL.');
        if (!isProduction) {
          const seedResult = await seedInitialDatabase();
          await auditSeedOutcome(getDb(), null, seedResult, 'startup');
        } else {
          console.log('Modo produção ativo: banco inicializado limpo, sem carga automática de dados fictícios.');
        }
      }
    } catch (err) {
      console.warn('Aviso ao inicializar PostgreSQL (servidor continuará ativo):', err);
    }
  } else {
    console.log(
      isProduction
        ? 'Aviso: nenhuma string DATABASE_URL informada em produção.'
        : 'Nenhuma string DATABASE_URL informada. Servidor operando em modo híbrido com fallback.'
    );
  }
})();

// ---------------------------------------------------------------------------
// Rotas de Diagnóstico e Bootstrap
// ---------------------------------------------------------------------------

// Healthcheck público mínimo: não expõe host, porta, credenciais, versão, estatísticas ou erros internos
app.get('/api/status', async (_req: Request, res: Response) => {
  const pool = getPool() || getPartnerLookupPool();

  if (!pool) {
    return res.json({
      connected: false,
      status: 'unavailable',
    });
  }

  try {
    const client = await pool.connect();
    await client.query('SELECT 1');
    client.release();

    return res.json({
      connected: true,
      status: 'ok',
    });
  } catch (err: any) {
    console.warn('[Status Check] PostgreSQL indisponível:', err?.code || err?.message || 'connection_error');
    return res.json({
      connected: false,
      status: 'unavailable',
    });
  }
});

// Diagnóstico técnico detalhado do PostgreSQL restrito ao administrador técnico autenticado
app.get('/api/admin/db-status', authenticateToken, requireDeveloperOnly, async (_req: Request, res: Response) => {
  const db = getDb();
  const pool = getPool();
  const currentConfig = getCurrentDbConfig();

  if (!db || !pool) {
    return res.json({
      connected: false,
      configured: false,
      config: currentConfig,
      message: 'PostgreSQL não configurado nas variáveis de ambiente.',
    });
  }

  try {
    const client = await pool.connect();
    const result = await client.query('SELECT NOW() as current_time, version() as pg_version');
    client.release();

    const [clientsCountRes, invoicesCountRes, rls] = await Promise.all([
      pool.query('SELECT COUNT(*)::int AS count FROM clients'),
      pool.query('SELECT COUNT(*)::int AS count FROM invoices'),
      checkRlsStatus(),
    ]);

    return res.json({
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
        clients: Number(clientsCountRes.rows[0]?.count || 0),
        invoices: Number(invoicesCountRes.rows[0]?.count || 0),
      },
    });
  } catch (err: any) {
    const isLocalhost = databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1');
    const hint = isLocalhost
      ? "O host está definido como 'localhost' (127.0.0.1). Para ambientes em nuvem, utilize o host externo/pooler do servidor PostgreSQL."
      : undefined;

    return res.json({
      connected: false,
      configured: true,
      config: currentConfig,
      error: err?.message || 'Falha ao conectar no PostgreSQL.',
      hint,
      message: 'Falha ao conectar no host do PostgreSQL especificado.',
    });
  }
});

// Testa conexão com parâmetros customizados ou atuais (restrito ao administrador técnico)
app.post('/api/test-connection', authenticateToken, requireDeveloperOnly, async (req: Request, res: Response) => {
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

  const testPool = new pg.Pool(
    buildPgPoolConfig(targetUrl, typeof ssl === 'boolean' ? ssl : undefined, {
      connectionTimeoutMillis: 5000,
      max: 1,
    })
  );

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
      ? "O host 'localhost' refere-se ao próprio servidor onde a aplicação executa. Para banco remoto, utilize o host/IP externo."
      : undefined;

    res.json({
      success: false,
      error: err.message || String(err),
      hint,
      message: 'Falha na conexão com o PostgreSQL.',
    });
  }
});

// Salva e aplica uma nova configuração de banco de dados (restrito ao administrador técnico)
app.post('/api/save-db-config', authenticateToken, requireDeveloperOnly, async (req: Request, res: Response) => {
  const { host, port, user, password, database, ssl, connectionString } = req.body || {};

  let targetUrl = connectionString?.trim();
  if (!targetUrl && host) {
    targetUrl = `postgresql://${user || 'postgres'}:${encodeURIComponent(password || '')}@${host}:${port || 5432}/${database || 'postgres'}`;
  }

  if (!targetUrl) {
    return res.status(400).json({ success: false, message: 'Dados de conexão inválidos.' });
  }

  const previousConfig = getCurrentDbConfig();

  try {
    // 1. Testa a conexão primeiro
    const testPool = new pg.Pool(
      buildPgPoolConfig(targetUrl, typeof ssl === 'boolean' ? ssl : undefined, {
        connectionTimeoutMillis: 5000,
        max: 1,
      })
    );
    const client = await testPool.connect();
    client.release();
    await testPool.end();

    // 2. Aplica in-memory
    initializePool(targetUrl, typeof ssl === 'boolean' ? ssl : undefined);

    // 3. Persiste no arquivo .env quando o sistema de arquivos permitir escrita
    let envPersisted = false;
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

    try {
      fs.writeFileSync(path.join(process.cwd(), '.env'), envContent, 'utf-8');
      envPersisted = true;
    } catch (fsErr: any) {
      console.warn('Aviso: não foi possível gravar .env em disco (ambiente cloud/read-only):', fsErr?.message || fsErr);
    }

    // 4. Cria tabelas e executa seed apenas fora de produção
    await ensureDatabaseTables();
    const newDb = getDb();
    let seedResult: SeedExecutionResult | null = null;
    if (!isProduction) {
      seedResult = await seedInitialDatabase();
    }
    const appliedConfig = getCurrentDbConfig();

    await recordAuditLog(newDb, req, {
      module: 'database',
      action: 'db_config',
      entityId: 'postgres_connection',
      entityLabel: `${appliedConfig.host || 'PostgreSQL'}/${appliedConfig.database || 'postgres'}`,
      summary: `Reconfigurou conexão PostgreSQL para ${appliedConfig.host || 'host informado'}:${appliedConfig.port}/${appliedConfig.database}${envPersisted ? ' (salvo em .env)' : ' (aplicado em memória)'}`,
      beforeData: previousConfig?.host
        ? {
            host: previousConfig.host,
            port: previousConfig.port,
            database: previousConfig.database,
            ssl: previousConfig.ssl,
          }
        : null,
      afterData: {
        host: appliedConfig.host,
        port: appliedConfig.port,
        database: appliedConfig.database,
        ssl: appliedConfig.ssl,
        envPersisted,
      },
    });
    if (seedResult) {
      await auditSeedOutcome(newDb, req, seedResult, 'db_config');
    }

    res.json({
      success: true,
      envPersisted,
      message: envPersisted
        ? 'Configuração salva e banco de dados conectado com sucesso!'
        : 'Banco de dados conectado em memória! (Sistema de arquivos somente leitura: defina DATABASE_URL nas variáveis de ambiente do servidor para manter após reiniciar.)',
      config: appliedConfig,
    });
  } catch (err: any) {
    res.json({
      success: false,
      error: err.message || String(err),
      message: 'Não foi possível salvar: falha ao validar a conexão com os parâmetros informados.',
    });
  }
});

app.post('/api/seed', authenticateToken, requireDeveloperOnly, async (req: Request, res: Response) => {
  if (isProduction) {
    return res.status(403).json({
      success: false,
      message: 'A carga de dados de demonstração está bloqueada em ambiente de produção.',
    });
  }
  const result = await seedInitialDatabase();
  invalidateBrandingCache();
  await auditSeedOutcome(getDb(), req, result, 'manual_api');
  res.json(result);
});

// ---------------------------------------------------------------------------
// Dump e Backup Completo do Banco de Dados PostgreSQL (Nuvem -> PC Local)
// ---------------------------------------------------------------------------

app.get('/api/db/dump-sql', authenticateToken, requireDeveloperOnly, async (_req: Request, res: Response) => {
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
        settings: (rawSettings[0] as any) || (isProduction ? EMPTY_PRODUCTION_COMPANY_SETTINGS : DEFAULT_COMPANY_SETTINGS),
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
        databaseName: getCurrentDbConfig().database || 'postgres',
      };
    } else if (isProduction) {
      return res.status(503).json({
        success: false,
        message: 'Banco de dados PostgreSQL não conectado.',
      });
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
    return sendSafeError(res, 500, err, 'Falha ao gerar dump do banco de dados.');
  }
});

app.get('/api/db/dump-json', authenticateToken, requireDeveloperOnly, async (_req: Request, res: Response) => {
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
        settings: (rawSettings[0] as any) || (isProduction ? EMPTY_PRODUCTION_COMPANY_SETTINGS : DEFAULT_COMPANY_SETTINGS),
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
        databaseName: getCurrentDbConfig().database || 'postgres',
      };
    } else if (isProduction) {
      return res.status(503).json({
        success: false,
        message: 'Banco de dados PostgreSQL não conectado.',
      });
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
    return sendSafeError(res, 500, err, 'Falha ao exportar backup JSON.');
  }
});

app.get('/api/bootstrap', async (req: Request, res: Response) => {
  const db = getDb();
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.substring(7) : null;
  let sessionUser: { userId: string; name: string; username: string; role: string; permissions?: UserPermissions; active: boolean; notFound?: boolean } | null = null;

  if (token) {
    const verified = verifySessionToken(token);
    if (verified.valid && verified.payload) {
      const resolved = await resolveEffectiveSessionUser(db, verified.payload);
      if (resolved && !resolved.notFound && resolved.active !== false && hasAnyUserPermission(resolved)) {
        sessionUser = resolved;
      }
    }
  }

  const canReadClients = Boolean(
    sessionUser &&
      (sessionUser.role === 'developer' ||
        hasUserPermission(sessionUser, 'dashboardView') ||
        hasUserPermission(sessionUser, 'clientsView') ||
        hasUserPermission(sessionUser, 'billingView') ||
        hasUserPermission(sessionUser, 'billingGenerate') ||
        hasUserPermission(sessionUser, 'billingSettle') ||
        hasUserPermission(sessionUser, 'guidesView') ||
        hasUserPermission(sessionUser, 'guidesCreate') ||
        hasUserPermission(sessionUser, 'cardsView') ||
        hasUserPermission(sessionUser, 'reportsView'))
  );
  const canReadInvoices = Boolean(
    sessionUser &&
      (sessionUser.role === 'developer' ||
        hasUserPermission(sessionUser, 'dashboardView') ||
        hasUserPermission(sessionUser, 'clientsView') ||
        hasUserPermission(sessionUser, 'billingView') ||
        hasUserPermission(sessionUser, 'billingGenerate') ||
        hasUserPermission(sessionUser, 'billingSettle') ||
        hasUserPermission(sessionUser, 'cashClosingGeneralView') ||
        hasUserPermission(sessionUser, 'guidesCreate') ||
        hasUserPermission(sessionUser, 'reportsView'))
  );
  const canReadGuides = Boolean(
    sessionUser &&
      (sessionUser.role === 'developer' ||
        hasUserPermission(sessionUser, 'guidesView') ||
        hasUserPermission(sessionUser, 'guidesCreate') ||
        hasUserPermission(sessionUser, 'billingView') ||
        hasUserPermission(sessionUser, 'billingSettle') ||
        hasUserPermission(sessionUser, 'cashClosingGeneralView') ||
        hasUserPermission(sessionUser, 'reportsView'))
  );
  const canReadPlans = Boolean(
    sessionUser &&
      (sessionUser.role === 'developer' ||
        hasUserPermission(sessionUser, 'dashboardView') ||
        hasUserPermission(sessionUser, 'clientsView') ||
        hasUserPermission(sessionUser, 'billingView') ||
        hasUserPermission(sessionUser, 'billingGenerate') ||
        hasUserPermission(sessionUser, 'cardsView') ||
        hasUserPermission(sessionUser, 'plansManage') ||
        hasUserPermission(sessionUser, 'reportsView'))
  );
  const canReadPartners = Boolean(
    sessionUser &&
      (sessionUser.role === 'developer' ||
        hasUserPermission(sessionUser, 'dashboardView') ||
        hasUserPermission(sessionUser, 'guidesView') ||
        hasUserPermission(sessionUser, 'guidesCreate') ||
        hasUserPermission(sessionUser, 'partnersManage') ||
        hasUserPermission(sessionUser, 'reportsView'))
  );
  const canReadAllUsers = Boolean(
    sessionUser &&
      (sessionUser.role === 'developer' ||
        sessionUser.role === 'admin' ||
        hasUserPermission(sessionUser, 'usersManage') ||
        hasUserPermission(sessionUser, 'cashClosingGeneralView'))
  );

  const defaultSettings = isProduction ? EMPTY_PRODUCTION_COMPANY_SETTINGS : DEFAULT_COMPANY_SETTINGS;

  if (!db) {
    if (isProduction || !sessionUser) {
      return res.json({
        isPostgres: false,
        clients: [],
        invoices: [],
        usages: [],
        plans: [],
        partners: [],
        settings: defaultSettings,
        users: [],
        guides: [],
      });
    }
    const syncedFallback = syncClientsAndInvoicesStatus(INITIAL_CLIENTS, INITIAL_INVOICES);
    const sanitizedFallbackUsers = sanitizeUsers(INITIAL_USERS);
    return res.json({
      isPostgres: false,
      clients: canReadClients ? syncedFallback.clients : [],
      invoices: canReadInvoices ? syncedFallback.invoices : [],
      usages: canReadClients ? INITIAL_USAGES : [],
      plans: canReadPlans ? INITIAL_PLANS : [],
      partners: canReadPartners ? INITIAL_PARTNERS : [],
      settings: defaultSettings,
      users: canReadAllUsers
        ? sanitizedFallbackUsers
        : sanitizedFallbackUsers.filter((u) => u.id === sessionUser!.userId),
      guides: canReadGuides ? INITIAL_GUIDES : [],
    });
  }

  try {
    const rawSettings = await db.select().from(companySettingsTable).limit(1);

    // Sem sessão válida/ativa/autorizada: retorna apenas configurações públicas da tela de login
    if (!sessionUser) {
      return res.json({
        isPostgres: true,
        clients: [],
        invoices: [],
        usages: [],
        plans: [],
        partners: [],
        settings: rawSettings[0] || defaultSettings,
        users: [],
        guides: [],
      });
    }

    const [rawClients, rawDependents, rawInvoices, rawUsages, rawPlans, rawPartners, rawUsers, rawGuides] =
      await Promise.all([
        canReadClients ? db.select().from(clientsTable) : Promise.resolve([]),
        canReadClients ? db.select().from(dependentsTable) : Promise.resolve([]),
        canReadInvoices ? db.select().from(invoicesTable) : Promise.resolve([]),
        canReadClients ? db.select().from(benefitUsagesTable) : Promise.resolve([]),
        canReadPlans ? db.select().from(plansTable) : Promise.resolve([]),
        canReadPartners ? db.select().from(partnersTable) : Promise.resolve([]),
        db.select().from(usersTable),
        canReadGuides ? db.select().from(medicalGuidesTable) : Promise.resolve([]),
      ]);

    const clients = rawClients.map((c) => ({
      ...c,
      dependents: rawDependents.filter((d) => d.clientId === c.id),
    }));

    const syncedData = syncClientsAndInvoicesStatus(clients as any[], rawInvoices as any[]);

    // Persiste eventuais status de cliente divergentes no PostgreSQL com trilha de auditoria automática
    if (clients.length > 0) {
      const stalePairs = syncedData.clients
        .map((sc, idx) => ({ sc, prev: clients[idx] }))
        .filter(({ sc, prev }) => prev && sc.status !== prev.status);
      if (stalePairs.length > 0) {
        Promise.all(
          stalePairs.map(async ({ sc, prev }) => {
            await db.update(clientsTable).set({ status: sc.status }).where(eq(clientsTable.id, sc.id));
            await recordAuditLog(db, req, {
              module: 'clients',
              action: 'auto_status',
              entityId: sc.id,
              entityLabel: `${sc.name} (${sc.clientCode || 'S/N'})`,
              summary: `Atualização automática de status de ${sc.name}: ${prev.status} → ${sc.status} (Verificação no Carregamento)`,
              beforeData: { status: prev.status },
              afterData: { status: sc.status, origin: 'Sincronização Automática no Bootstrap' },
              actor: {
                userId: 'system',
                name: 'Sistema (Automático)',
                username: 'system',
                role: 'system',
              },
            });
          })
        ).catch((err) => console.warn('Aviso ao sincronizar status no bootstrap:', err));
      }
    }

    const sanitizedDbUsers = sanitizeUsers(rawUsers as any[]);

    res.json({
      isPostgres: true,
      clients: canReadClients ? syncedData.clients : [],
      invoices: canReadInvoices ? syncedData.invoices : [],
      usages: canReadClients ? rawUsages : [],
      plans: canReadPlans ? rawPlans : [],
      partners: canReadPartners ? sanitizePartners(rawPartners as any[]) : [],
      settings: rawSettings[0] || defaultSettings,
      users: canReadAllUsers
        ? sanitizedDbUsers
        : sanitizedDbUsers.filter((u) => u.id === sessionUser!.userId),
      guides: canReadGuides ? rawGuides : [],
    });
  } catch (err) {
    console.error('Erro no bootstrap do PostgreSQL:', err);
    return sendSafeError(res, 500, err, 'Falha ao carregar dados iniciais do servidor.');
  }
});

// ---------------------------------------------------------------------------
// Rotas de Clientes e Dependentes
// ---------------------------------------------------------------------------

app.get(
  '/api/clients',
  authenticateToken,
  requirePermission('clientsView'),
  async (_req: Request, res: Response) => {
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
  }
);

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
      cancelledAt: clientData.cancelledAt || null,
      reactivatedAt: clientData.reactivatedAt || null,
      name: clientData.name,
      cpf: clientData.cpf,
      rg: clientData.rg || '',
      birthDate: clientData.birthDate,
      email: String(clientData.email ?? '').trim(),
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

    await recordAuditLog(db, req, {
      module: 'clients',
      action: 'create',
      entityId: clientData.id,
      entityLabel: `${clientData.name} (${clientData.clientCode || 'S/N'})`,
      summary: `Cadastrou cliente ${clientData.clientType === 'particular' ? 'particular' : 'conveniado'}: ${clientData.name}`,
      beforeData: null,
      afterData: clientData,
    });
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
    const [existingRows, existingDeps] = await Promise.all([
      db.select().from(clientsTable).where(eq(clientsTable.id, id)),
      db.select().from(dependentsTable).where(eq(dependentsTable.clientId, id)),
    ]);
    const beforeClient = existingRows[0]
      ? { ...existingRows[0], dependents: existingDeps }
      : null;

    await db
      .update(clientsTable)
      .set({
        clientCode: clientData.clientCode,
        clientType: clientData.clientType || 'conveniado',
        membershipDate: clientData.membershipDate || null,
        cancelledAt: clientData.cancelledAt || null,
        reactivatedAt: clientData.reactivatedAt || null,
        name: clientData.name,
        cpf: clientData.cpf,
        rg: clientData.rg,
        birthDate: clientData.birthDate,
        email: String(clientData.email ?? '').trim(),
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

    let action: AuditAction = 'update';
    let summary = `Atualizou cadastro do cliente ${clientData.name}`;
    if (beforeClient && beforeClient.status !== 'cancelled' && clientData.status === 'cancelled') {
      action = 'cancel';
      summary = `Cancelou assinatura do cliente ${clientData.name}`;
    } else if (beforeClient && beforeClient.status === 'cancelled' && clientData.status !== 'cancelled') {
      action = 'reactivate';
      summary = `Reativou assinatura do cliente ${clientData.name}`;
    } else if (beforeClient && beforeClient.clientType === 'particular' && clientData.clientType === 'conveniado') {
      action = 'migrate';
      summary = `Migrou cliente particular para conveniado: ${clientData.name}`;
    }

    await recordAuditLog(db, req, {
      module: 'clients',
      action,
      entityId: id,
      entityLabel: `${clientData.name} (${clientData.clientCode || 'S/N'})`,
      summary,
      beforeData: beforeClient,
      afterData: clientData,
    });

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
    const [existingRows, existingDeps] = await Promise.all([
      db.select().from(clientsTable).where(eq(clientsTable.id, id)),
      db.select().from(dependentsTable).where(eq(dependentsTable.clientId, id)),
    ]);
    const beforeClient = existingRows[0]
      ? { ...existingRows[0], dependents: existingDeps }
      : null;

    await db.delete(dependentsTable).where(eq(dependentsTable.clientId, id));
    await db.delete(clientsTable).where(eq(clientsTable.id, id));

    await recordAuditLog(db, req, {
      module: 'clients',
      action: 'delete',
      entityId: id,
      entityLabel: beforeClient ? `${beforeClient.name} (${beforeClient.clientCode || 'S/N'})` : id,
      summary: `Excluiu permanentemente o cliente ${beforeClient?.name || id}`,
      beforeData: beforeClient,
      afterData: null,
    });

    res.json({ success: true });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível excluir o cliente.');
  }
});

// ---------------------------------------------------------------------------
// Rotas de Faturas e Boletos
// ---------------------------------------------------------------------------

app.get(
  '/api/invoices',
  authenticateToken,
  requireAnyPermission(
    'billingView',
    'billingGenerate',
    'billingSettle',
    'cashClosingGeneralView'
  ),
  async (_req: Request, res: Response) => {
    const db = getDb();
    if (!db) return res.status(503).json({ error: 'PostgreSQL não conectado.' });

    try {
      const invoices = await db.select().from(invoicesTable);
      res.json(invoices);
    } catch (err) {
      return sendSafeError(res, 500, err, 'Falha ao consultar faturas.');
    }
  }
);

app.post('/api/invoices', authenticateToken, requirePermission('billingGenerate'), async (req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.status(503).json({ error: 'PostgreSQL não conectado.' });

  const inv = req.body;
  const normalizedDueDate = normalizeDateToIso(inv.dueDate) || getCurrentDateIsoBR();
  const normalizedPaidAt = inv.paidAt ? formatDateTimeBR(String(inv.paidAt)) || String(inv.paidAt) : null;
  try {
    await db.insert(invoicesTable).values({
      id: inv.id,
      boletoCode: inv.boletoCode,
      clientId: inv.clientId,
      clientName: inv.clientName,
      clientCpf: inv.clientCpf,
      clientPhone: inv.clientPhone || '',
      referenceMonth: String(inv.referenceMonth || 'Mensalidade').slice(0, 100),
      dueDate: normalizedDueDate,
      baseAmount: inv.baseAmount,
      dependentsCount: inv.dependentsCount || 0,
      chargeableDependentsCount: inv.chargeableDependentsCount || 0,
      exemptDependentsCount: inv.exemptDependentsCount || 0,
      dependentsAmount: inv.dependentsAmount || 0,
      totalAmount: inv.totalAmount,
      status: inv.status || 'pending',
      paymentMethod: inv.paymentMethod || null,
      paidAt: normalizedPaidAt,
      pixCode: inv.pixCode || '',
    });
    await syncClientStatusInDb(db, inv.clientId, { req, reason: 'Emissão de Fatura' });
    await recordAuditLog(db, req, {
      module: 'billing',
      action: 'create',
      entityId: inv.id,
      entityLabel: `${inv.boletoCode || inv.id} · ${inv.clientName}`,
      summary: `Gerou fatura ${inv.referenceMonth} para ${inv.clientName} (R$ ${Number(inv.totalAmount || 0).toFixed(2)})`,
      beforeData: null,
      afterData: { ...inv, dueDate: normalizedDueDate, paidAt: normalizedPaidAt },
    });
    res.status(201).json({ success: true, invoice: { ...inv, dueDate: normalizedDueDate, paidAt: normalizedPaidAt } });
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
        clientPhone: inv.clientPhone || '',
        referenceMonth: String(inv.referenceMonth || 'Mensalidade').slice(0, 100),
        dueDate: normalizeDateToIso(inv.dueDate) || getCurrentDateIsoBR(),
        baseAmount: inv.baseAmount,
        dependentsCount: inv.dependentsCount || 0,
        chargeableDependentsCount: inv.chargeableDependentsCount || 0,
        exemptDependentsCount: inv.exemptDependentsCount || 0,
        dependentsAmount: inv.dependentsAmount || 0,
        totalAmount: inv.totalAmount,
        status: inv.status || 'pending',
        paymentMethod: inv.paymentMethod || null,
        paidAt: inv.paidAt ? formatDateTimeBR(String(inv.paidAt)) || String(inv.paidAt) : null,
        pixCode: inv.pixCode || '',
      });
    }
    const distinctClientIds = Array.from(new Set(invoices.map((i: any) => i.clientId).filter(Boolean)));
    for (const cId of distinctClientIds) {
      await syncClientStatusInDb(db, cId as string, { req, reason: 'Geração de Lote de Faturas' });
    }

    const totalBatch = invoices.reduce((acc: number, i: any) => acc + Number(i.totalAmount || 0), 0);
    await recordAuditLog(db, req, {
      module: 'billing',
      action: 'create',
      entityId: `batch_${Date.now()}`,
      entityLabel: `Lote de ${invoices.length} fatura(s)`,
      summary: `Gerou lote com ${invoices.length} cobrança(s) (${distinctClientIds.length} cliente(s), total R$ ${totalBatch.toFixed(2)})`,
      beforeData: null,
      afterData: {
        totalInvoices: invoices.length,
        distinctClients: distinctClientIds.length,
        totalAmount: totalBatch,
        competences: Array.from(new Set(invoices.map((i: any) => i.referenceMonth))).slice(0, 10),
      },
    });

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
    const existingRows = await db.select().from(invoicesTable).where(eq(invoicesTable.id, id));
    const beforeInv = existingRows[0] || null;

    const updatedRows = await db
      .update(invoicesTable)
      .set({
        status: inv.status,
        paymentMethod: inv.paymentMethod,
        paidAt: inv.paidAt,
        totalAmount: inv.totalAmount,
        pixCode: inv.pixCode,
        boletoCode: inv.boletoCode,
      })
      .where(eq(invoicesTable.id, id))
      .returning();

    const targetClientId = inv.clientId || updatedRows[0]?.clientId;
    if (targetClientId) {
      await syncClientStatusInDb(db, targetClientId, { req, reason: 'Atualização de Fatura' });
    }

    const afterInv = updatedRows[0] || inv;
    const isSettlement = beforeInv?.status !== 'paid' && afterInv?.status === 'paid';
    await recordAuditLog(db, req, {
      module: 'billing',
      action: isSettlement ? 'settle' : 'update',
      entityId: id,
      entityLabel: `${afterInv?.boletoCode || id} · ${afterInv?.clientName || ''}`,
      summary: isSettlement
        ? `Registrou baixa da fatura ${afterInv?.boletoCode || id} (${afterInv?.clientName || ''}) - R$ ${Number(afterInv?.totalAmount || 0).toFixed(2)}`
        : `Atualizou fatura ${afterInv?.boletoCode || id} (${afterInv?.clientName || ''})`,
      beforeData: beforeInv,
      afterData: afterInv,
    });

    res.json({ success: true, invoice: inv });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível atualizar a fatura.');
  }
});

// ---------------------------------------------------------------------------
// Identidade Visual Dinâmica (HTML, Manifest PWA e Ícones HTTP)
// ---------------------------------------------------------------------------

interface ResolvedBranding {
  systemName: string;
  shortName: string;
  description: string;
  version: string;
  hasCustomIcon: boolean;
  rawIconSource: string;
  appIcons: AppBrandIcons | null;
}

const BRANDING_CACHE_TTL_MS = 60 * 1000;
let cachedBranding: { data: ResolvedBranding; fetchedAt: number } | null = null;

function invalidateBrandingCache() {
  cachedBranding = null;
}

function sanitizeBrandIconsPayload(raw: unknown): AppBrandIcons | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const isSafePngDataUri = (val: unknown): string | undefined => {
    if (typeof val !== 'string') return undefined;
    const trimmed = val.trim();
    if (!trimmed || trimmed.length > 2_500_000) return undefined;
    return /^data:image\/png;base64,[a-z0-9+/=\s]+$/i.test(trimmed) ? trimmed : undefined;
  };

  const faviconPng = isSafePngDataUri(obj.faviconPng);
  const appleTouchPng = isSafePngDataUri(obj.appleTouchPng);
  const icon192Png = isSafePngDataUri(obj.icon192Png);
  const icon512Png = isSafePngDataUri(obj.icon512Png);
  const maskable512Png = isSafePngDataUri(obj.maskable512Png);

  if (!faviconPng && !appleTouchPng && !icon192Png && !icon512Png && !maskable512Png) {
    return null;
  }

  const rawVersion = typeof obj.version === 'string' ? obj.version.trim() : '';
  const safeVersion = /^[a-z0-9_-]{1,32}$/i.test(rawVersion)
    ? rawVersion
    : crypto
        .createHash('sha256')
        .update((icon192Png || faviconPng || '').slice(0, 4096))
        .digest('hex')
        .slice(0, 12);

  return {
    version: safeVersion,
    faviconPng,
    appleTouchPng,
    icon192Png,
    icon512Png,
    maskable512Png,
  };
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveStaticAssetPath(filename: string): string | null {
  const candidates = isProduction
    ? [path.resolve(__dirname, 'dist', filename), path.resolve(__dirname, 'public', filename)]
    : [path.resolve(__dirname, 'public', filename), path.resolve(__dirname, 'dist', filename)];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

async function getResolvedBranding(): Promise<ResolvedBranding> {
  if (cachedBranding && Date.now() - cachedBranding.fetchedAt < BRANDING_CACHE_TTL_MS) {
    return cachedBranding.data;
  }

  const fallbackDefaults = isProduction ? EMPTY_PRODUCTION_COMPANY_SETTINGS : DEFAULT_COMPANY_SETTINGS;
  let row: any = null;
  const db = getDb();
  if (db && !isPartnerLookupOnlyMode) {
    try {
      const list = await db.select().from(companySettingsTable).limit(1);
      row = list[0] || null;
    } catch {
      row = null;
    }
  }

  if (!row) {
    const lookupPool = getPartnerLookupPool();
    if (lookupPool) {
      try {
        const result = await lookupPool.query(
          'SELECT system_name, app_short_name, logo_url, app_icon_url, app_icons FROM public.portal_consulta_identidade LIMIT 1'
        );
        const viewRow = result.rows[0];
        if (viewRow) {
          row = {
            systemName: viewRow.system_name,
            appShortName: viewRow.app_short_name,
            logoUrl: viewRow.logo_url,
            appIconUrl: viewRow.app_icon_url,
            appIcons: viewRow.app_icons,
          };
        }
      } catch {
        row = null;
      }
    }
  }

  const systemName =
    (typeof row?.systemName === 'string' && row.systemName.trim()) ||
    fallbackDefaults.systemName ||
    'Sistema de Gestão';
  const shortName = deriveAppShortName(systemName, row?.appShortName);
  const description = `Sistema de gestão ${systemName}`;
  const rawAppIcon = typeof row?.appIconUrl === 'string' ? row.appIconUrl.trim() : '';
  const rawLogo = typeof row?.logoUrl === 'string' ? row.logoUrl.trim() : '';
  const rawIconSource =
    (isSafeImageSource(rawAppIcon) ? rawAppIcon : '') ||
    (isSafeImageSource(rawLogo) ? rawLogo : '');
  const appIcons = sanitizeBrandIconsPayload(row?.appIcons);
  const hasCustomIcon = Boolean(appIcons?.icon192Png || appIcons?.faviconPng || rawIconSource);

  const hashSeed = `${systemName}|${shortName}|${appIcons?.version || ''}|${rawIconSource.slice(0, 2048)}`;
  const version = crypto.createHash('sha256').update(hashSeed).digest('hex').slice(0, 12);

  const resolved: ResolvedBranding = {
    systemName,
    shortName,
    description,
    version,
    hasCustomIcon,
    rawIconSource,
    appIcons,
  };

  cachedBranding = { data: resolved, fetchedAt: Date.now() };
  return resolved;
}

function decodeImageDataUri(
  dataUri: string,
  allowSvg: boolean
): { mime: string; buffer: Buffer } | null {
  const match = dataUri
    .trim()
    .match(/^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,([a-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const subtype = match[1].toLowerCase();
  if (subtype === 'svg+xml' && !allowSvg) return null;
  const mime = subtype === 'jpg' ? 'image/jpeg' : `image/${subtype}`;
  try {
    const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) return null;
    return { mime, buffer };
  } catch {
    return null;
  }
}

function injectBrandingIntoHtml(
  html: string,
  branding: ResolvedBranding,
  isPartnerPortal = false
): string {
  const effectiveTitle = isPartnerPortal ? `Portal do Parceiro · ${branding.systemName}` : branding.systemName;
  const effectiveShortName = isPartnerPortal ? 'Portal Parceiro' : branding.shortName;
  const effectiveDescription = isPartnerPortal
    ? `Consulta de situação do benefício para parceiros credenciados — ${branding.systemName}`
    : branding.description;

  const safeTitle = escapeHtmlAttr(effectiveTitle);
  const safeShortName = escapeHtmlAttr(effectiveShortName);
  const safeDescription = escapeHtmlAttr(effectiveDescription);
  const v = encodeURIComponent(branding.version);

  const faviconHref = branding.hasCustomIcon ? `/api/brand/icon/favicon.png?v=${v}` : '/icon.svg';
  const faviconType = branding.hasCustomIcon ? 'image/png' : 'image/svg+xml';
  const appleTouchHref = branding.hasCustomIcon
    ? `/api/brand/icon/apple-touch-icon.png?v=${v}`
    : '/apple-touch-icon.png';

  let out = html;
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  out = out.replace(
    /<meta\s+name="apple-mobile-web-app-title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="apple-mobile-web-app-title" content="${safeShortName}" />`
  );
  out = out.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${safeTitle}" />`
  );
  out = out.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${safeDescription}" />`
  );
  out = out.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${safeDescription}" />`
  );
  out = out.replace(
    /<link\s+rel="apple-touch-icon"[^>]*\/?>/i,
    `<link rel="apple-touch-icon" sizes="180x180" href="${appleTouchHref}" />`
  );
  out = out.replace(
    /<link\s+rel="icon"[^>]*\/?>/i,
    `<link rel="icon" type="${faviconType}" href="${faviconHref}" />`
  );
  if (/<link\s+rel="manifest"[^>]*\/?>/i.test(out)) {
    out = out.replace(
      /<link\s+rel="manifest"[^>]*\/?>/i,
      `<link rel="manifest" href="/manifest.json?v=${v}" />`
    );
  } else {
    out = out.replace(
      /<\/head>/i,
      `    <link rel="manifest" href="/manifest.json?v=${v}" />\n  </head>`
    );
  }

  if (isPartnerPortal && !/<meta\s+name="x-portal-mode"/i.test(out)) {
    out = out.replace(
      /<\/head>/i,
      `    <meta name="x-portal-mode" content="partner_lookup" />\n  </head>`
    );
  }

  return out;
}

const serveDynamicManifest = async (req: Request, res: Response) => {
  try {
    const branding = await getResolvedBranding();
    const v = encodeURIComponent(branding.version);
    const partnerMode = isPartnerPortalHostRequest(req);

    const manifest = {
      id: '/',
      name: partnerMode ? `Portal do Parceiro · ${branding.systemName}` : branding.systemName,
      short_name: partnerMode ? 'Portal Parceiro' : branding.shortName,
      description: partnerMode
        ? `Consulta de situação do benefício para parceiros credenciados — ${branding.systemName}`
        : branding.description,
      theme_color: '#1f5fa3',
      background_color: '#f8fafc',
      display: 'standalone',
      start_url: '/',
      scope: '/',
      lang: 'pt-BR',
      icons: [
        {
          src: `/api/brand/icon/icon-192.png?v=${v}`,
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `/api/brand/icon/icon-512.png?v=${v}`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any',
        },
        {
          src: `/api/brand/icon/icon-maskable-512.png?v=${v}`,
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable',
        },
      ],
    };

    res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(JSON.stringify(manifest));
  } catch (err) {
    return sendSafeError(res, 500, err, 'Falha ao gerar manifesto do aplicativo.');
  }
};

app.get('/manifest.json', serveDynamicManifest);
app.get('/manifest.webmanifest', serveDynamicManifest);

app.get('/api/brand/icon/:variant', async (req: Request, res: Response) => {
  const variant = String(req.params.variant || '');
  const variantFallbacks: Record<string, string> = {
    'favicon.png': 'pwa-192x192.png',
    'apple-touch-icon.png': 'apple-touch-icon.png',
    'icon-192.png': 'pwa-192x192.png',
    'icon-512.png': 'pwa-512x512.png',
    'icon-maskable-512.png': 'pwa-maskable-512x512.png',
  };

  const fallbackFilename = variantFallbacks[variant];
  if (!fallbackFilename) {
    return res.status(404).json({ error: 'Ícone não encontrado.' });
  }

  try {
    const branding = await getResolvedBranding();
    const versionMatches = typeof req.query.v === 'string' && req.query.v === branding.version;
    const cacheHeader = versionMatches
      ? 'public, max-age=31536000, immutable'
      : 'no-cache, no-store, must-revalidate';

    res.setHeader('Cache-Control', cacheHeader);
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const icons = branding.appIcons;
    const preferredDataUri =
      variant === 'favicon.png'
        ? icons?.faviconPng || icons?.icon192Png
        : variant === 'apple-touch-icon.png'
        ? icons?.appleTouchPng || icons?.icon192Png
        : variant === 'icon-192.png'
        ? icons?.icon192Png || icons?.icon512Png
        : variant === 'icon-512.png'
        ? icons?.icon512Png || icons?.icon192Png
        : icons?.maskable512Png || icons?.icon512Png || icons?.icon192Png;

    if (preferredDataUri) {
      const decoded = decodeImageDataUri(preferredDataUri, false);
      if (decoded) {
        res.setHeader('Content-Type', decoded.mime);
        return res.status(200).send(decoded.buffer);
      }
    }

    // Retrocompatibilidade: aproveita appIconUrl/logoUrl salvo antes da geração das variantes PNG
    if (branding.rawIconSource) {
      if (branding.rawIconSource.startsWith('data:image/')) {
        const allowSvg = variant === 'favicon.png';
        const decoded = decodeImageDataUri(branding.rawIconSource, allowSvg);
        if (decoded) {
          res.setHeader('Content-Type', decoded.mime);
          if (decoded.mime === 'image/svg+xml') {
            res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'");
          }
          return res.status(200).send(decoded.buffer);
        }
      } else if (/^https?:\/\//i.test(branding.rawIconSource)) {
        try {
          const parsed = new URL(branding.rawIconSource);
          if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
            return res.redirect(302, parsed.toString());
          }
        } catch {
          // Ignora URL inválida e usa fallback estático
        }
      }
    }

    const staticPath = resolveStaticAssetPath(fallbackFilename);
    if (staticPath) {
      res.setHeader('Content-Type', 'image/png');
      return res.sendFile(staticPath);
    }

    return res.status(404).end();
  } catch (err) {
    return sendSafeError(res, 500, err, 'Falha ao carregar ícone do sistema.');
  }
});

// ---------------------------------------------------------------------------
// Rotas de Configurações da Empresa
// ---------------------------------------------------------------------------

app.get('/api/settings', async (_req: Request, res: Response) => {
  const db = getDb();
  const defaultSettings = isProduction ? EMPTY_PRODUCTION_COMPANY_SETTINGS : DEFAULT_COMPANY_SETTINGS;
  if (!db) return res.json(defaultSettings);

  try {
    const list = await db.select().from(companySettingsTable).limit(1);
    res.json(list[0] || defaultSettings);
  } catch (err) {
    return sendSafeError(res, 500, err, 'Falha ao consultar configurações.');
  }
});

app.post('/api/settings', authenticateToken, requirePermission('systemSettings'), async (req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.status(503).json({ error: 'PostgreSQL não conectado.' });

  const s = req.body || {};
  const cleanSystemName = typeof s.systemName === 'string' ? s.systemName.trim() : '';
  const cleanAppShortName = typeof s.appShortName === 'string' ? s.appShortName.trim().slice(0, 40) : '';
  const rawLogoUrl = typeof s.logoUrl === 'string' ? s.logoUrl.trim() : '';
  const rawAppIconUrl = typeof s.appIconUrl === 'string' ? s.appIconUrl.trim() : '';

  if (rawLogoUrl && !isSafeImageSource(rawLogoUrl)) {
    return res.status(400).json({ error: 'Formato de logotipo inválido ou não suportado.' });
  }
  if (rawAppIconUrl && !isSafeImageSource(rawAppIconUrl)) {
    return res.status(400).json({ error: 'Formato de ícone do aplicativo inválido ou não suportado.' });
  }

  const sanitizedAppIcons = sanitizeBrandIconsPayload(s.appIcons);
  const normalizedPayload = {
    ...s,
    systemName: cleanSystemName || s.systemName,
    appShortName: cleanAppShortName,
    logoUrl: rawLogoUrl,
    appIconUrl: rawAppIconUrl,
    appIcons: sanitizedAppIcons,
  };

  try {
    const existing = await db.select().from(companySettingsTable).limit(1);
    const beforeSettings = existing[0] || null;
    if (existing.length === 0) {
      await db.insert(companySettingsTable).values({
        id: 'default',
        systemName: normalizedPayload.systemName,
        appShortName: cleanAppShortName,
        companyName: s.companyName,
        tradeName: s.tradeName || normalizedPayload.systemName,
        cnpj: s.cnpj,
        phone: s.phone,
        whatsapp: s.whatsapp,
        email: s.email,
        pixKeyType: s.pixKeyType || 'email',
        pixKey: s.pixKey,
        address: s.address,
        logoUrl: rawLogoUrl,
        appIconUrl: rawAppIconUrl,
        appIcons: sanitizedAppIcons,
        whatsappBillingTemplate: s.whatsappBillingTemplate,
      });
    } else {
      await db
        .update(companySettingsTable)
        .set({
          systemName: normalizedPayload.systemName,
          appShortName: cleanAppShortName,
          companyName: s.companyName,
          tradeName: s.tradeName,
          cnpj: s.cnpj,
          phone: s.phone,
          whatsapp: s.whatsapp,
          email: s.email,
          pixKeyType: s.pixKeyType,
          pixKey: s.pixKey,
          address: s.address,
          logoUrl: rawLogoUrl,
          appIconUrl: rawAppIconUrl,
          appIcons: sanitizedAppIcons,
          whatsappBillingTemplate: s.whatsappBillingTemplate,
          updatedAt: new Date(),
        })
        .where(eq(companySettingsTable.id, 'default'));
    }

    invalidateBrandingCache();

    await recordAuditLog(db, req, {
      module: 'settings',
      action: existing.length === 0 ? 'create' : 'update',
      entityId: 'default',
      entityLabel: normalizedPayload.systemName || s.companyName || 'Configurações da Empresa',
      summary: `Atualizou configurações da empresa e identidade visual (${normalizedPayload.systemName || 'Sistema'})`,
      beforeData: beforeSettings,
      afterData: normalizedPayload,
    });

    res.json({ success: true, settings: normalizedPayload });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível salvar as configurações do sistema.');
  }
});

// ---------------------------------------------------------------------------
// Rotas de Planos, Parceiros e Utilizações
// ---------------------------------------------------------------------------

app.get('/api/plans', async (_req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.json(isProduction ? [] : INITIAL_PLANS);
  try {
    const list = await db.select().from(plansTable);
    res.json(list);
  } catch (err) {
    return sendSafeError(res, 500, err, 'Falha ao consultar planos.');
  }
});

app.post('/api/plans', authenticateToken, requirePermission('plansManage'), async (req: Request, res: Response) => {
  const plan = req.body;
  if (!plan || !plan.name || plan.basePrice === undefined) {
    return res.status(400).json({ success: false, error: 'Dados do plano incompletos.' });
  }

  const planId = plan.id || `plan_${Date.now()}`;
  const db = getDb();
  if (db) {
    try {
      await db.insert(plansTable).values({
        id: planId,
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

  await recordAuditLog(db, req, {
    module: 'plans',
    action: 'create',
    entityId: planId,
    entityLabel: plan.name,
    summary: `Criou plano comercial "${plan.name}" (R$ ${Number(plan.basePrice).toFixed(2)}/mês)`,
    beforeData: null,
    afterData: { ...plan, id: planId },
  });

  return res.json({ success: true, plan });
});

app.put('/api/plans/:id', authenticateToken, requirePermission('plansManage'), async (req: Request, res: Response) => {
  const planId = req.params.id;
  const plan = req.body;
  if (!planId || !plan) {
    return res.status(400).json({ success: false, error: 'Dados do plano inválidos.' });
  }

  const db = getDb();
  let beforePlan: any = null;
  if (db) {
    try {
      const existing = await db.select().from(plansTable).where(eq(plansTable.id, planId));
      beforePlan = existing[0] || null;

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

  await recordAuditLog(db, req, {
    module: 'plans',
    action: 'update',
    entityId: planId,
    entityLabel: plan.name,
    summary: `Atualizou plano comercial "${plan.name}" (R$ ${Number(plan.basePrice).toFixed(2)}/mês)`,
    beforeData: beforePlan,
    afterData: plan,
  });

  return res.json({ success: true, plan });
});

app.delete('/api/plans/:id', authenticateToken, requirePermission('plansManage'), async (req: Request, res: Response) => {
  const planId = req.params.id;
  if (!planId) {
    return res.status(400).json({ success: false, error: 'ID do plano não informado.' });
  }

  const db = getDb();
  let beforePlan: any = null;
  if (db) {
    try {
      const existing = await db.select().from(plansTable).where(eq(plansTable.id, planId));
      beforePlan = existing[0] || null;
      await db.delete(plansTable).where(eq(plansTable.id, planId));
    } catch (err) {
      console.warn('Erro ao excluir plano no PostgreSQL:', err);
    }
  }

  await recordAuditLog(db, req, {
    module: 'plans',
    action: 'delete',
    entityId: planId,
    entityLabel: beforePlan?.name || planId,
    summary: `Excluiu plano comercial "${beforePlan?.name || planId}"`,
    beforeData: beforePlan,
    afterData: null,
  });

  return res.json({ success: true, message: 'Plano excluído com sucesso.' });
});

app.get('/api/partners', async (_req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.json(isProduction ? [] : sanitizePartners(INITIAL_PARTNERS as any[]));
  try {
    const list = await db.select().from(partnersTable);
    res.json(sanitizePartners(list as any[]));
  } catch (err) {
    return sendSafeError(res, 500, err, 'Falha ao consultar credenciados.');
  }
});

app.get('/api/usages', async (_req: Request, res: Response) => {
  const db = getDb();
  if (!db) return res.json(isProduction ? [] : INITIAL_USAGES);
  try {
    const list = await db.select().from(benefitUsagesTable);
    res.json(list);
  } catch (err) {
    return sendSafeError(res, 500, err, 'Falha ao consultar utilizações.');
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

// Verifica se o banco está limpo (0 usuários) e precisa de cadastro do administrador inicial
app.get('/api/auth/setup-status', async (_req: Request, res: Response) => {
  const db = getDb();
  const pool = getPool();
  if (!db || !pool) {
    return res.json({ needsSetup: false, dbConnected: false });
  }

  try {
    const result = await pool.query('SELECT COUNT(*)::int AS count FROM users');
    const userCount = Number(result.rows[0]?.count ?? 0);
    return res.json({
      needsSetup: userCount === 0,
      dbConnected: true,
    });
  } catch (err) {
    console.warn('[Setup Status] Erro ao verificar inicialização:', (err as any)?.message || err);
    return res.json({ needsSetup: false, dbConnected: false });
  }
});

// Cria o administrador inicial quando o banco de dados ainda não possui nenhum usuário
app.post('/api/auth/setup-admin', async (req: Request, res: Response) => {
  const db = getDb();
  const pool = getPool();
  if (!db || !pool) {
    return res.status(503).json({
      success: false,
      message: 'Banco de dados PostgreSQL indisponível. Verifique a conexão antes de inicializar o sistema.',
    });
  }

  const { name, username, password, email, systemName, companyName } = req.body || {};

  const cleanName = typeof name === 'string' ? name.trim() : '';
  const cleanUsername = typeof username === 'string' ? username.trim().toLowerCase() : '';
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const cleanSystemName = typeof systemName === 'string' ? systemName.trim() : '';
  const cleanCompanyName = typeof companyName === 'string' ? companyName.trim() : '';
  const rawPassword = typeof password === 'string' ? password : '';

  if (cleanName.length < 2 || cleanName.length > 120) {
    return res.status(400).json({
      success: false,
      message: 'Informe o nome completo do administrador (entre 2 e 120 caracteres).',
    });
  }

  if (!/^[a-z0-9._-]{3,40}$/.test(cleanUsername)) {
    return res.status(400).json({
      success: false,
      message: 'O login deve ter entre 3 e 40 caracteres (apenas letras, números, ponto, traço ou sublinhado).',
    });
  }

  if (rawPassword.length < 6 || rawPassword.length > 128) {
    return res.status(400).json({
      success: false,
      message: 'A senha inicial deve ter entre 6 e 128 caracteres.',
    });
  }

  if (cleanEmail && (cleanEmail.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail))) {
    return res.status(400).json({
      success: false,
      message: 'Informe um endereço de e-mail válido ou deixe o campo em branco.',
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Bloqueio consultivo transacional para impedir criação concorrente de múltiplos administradores iniciais
    await client.query('SELECT pg_advisory_xact_lock(948271635)');

    const countRes = await client.query('SELECT COUNT(*)::int AS count FROM users');
    const existingCount = Number(countRes.rows[0]?.count ?? 0);
    if (existingCount > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        message: 'O sistema já foi inicializado com um administrador. Utilize a tela de login.',
      });
    }

    const hashedPassword = await hashPassword(rawPassword);
    const nowIso = new Date().toISOString();
    const userId = `usr_admin_${Date.now()}`;

    await client.query(
      `INSERT INTO users (id, name, username, password, role, email, phone, active, avatar_url, permissions, last_login_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11)`,
      [
        userId,
        cleanName,
        cleanUsername,
        hashedPassword,
        'developer',
        cleanEmail,
        '',
        true,
        '',
        JSON.stringify(DEFAULT_DEVELOPER_PERMISSIONS),
        nowIso,
      ]
    );

    const settingsCountRes = await client.query('SELECT COUNT(*)::int AS count FROM company_settings');
    let appliedSettings = {
      ...EMPTY_PRODUCTION_COMPANY_SETTINGS,
      systemName: cleanSystemName || EMPTY_PRODUCTION_COMPANY_SETTINGS.systemName,
      companyName: cleanCompanyName || cleanSystemName || '',
      tradeName: cleanSystemName || '',
      email: cleanEmail,
      whatsappBillingTemplate: DEFAULT_WHATSAPP_BILLING_TEMPLATE,
    };

    if (Number(settingsCountRes.rows[0]?.count ?? 0) === 0) {
      await client.query(
        `INSERT INTO company_settings (id, system_name, company_name, trade_name, cnpj, phone, whatsapp, email, pix_key_type, pix_key, address, logo_url, whatsapp_billing_template)
         VALUES ('default', $1, $2, $3, '', '', '', $4, 'email', '', $5::jsonb, '', $6)`,
        [
          appliedSettings.systemName,
          appliedSettings.companyName,
          appliedSettings.tradeName,
          appliedSettings.email,
          JSON.stringify(appliedSettings.address),
          appliedSettings.whatsappBillingTemplate,
        ]
      );
    } else {
      const existingSettingsRes = await client.query('SELECT * FROM company_settings LIMIT 1');
      if (existingSettingsRes.rows[0]) {
        const row = existingSettingsRes.rows[0];
        appliedSettings = {
          systemName: row.system_name || appliedSettings.systemName,
          appShortName: row.app_short_name || '',
          companyName: row.company_name || '',
          tradeName: row.trade_name || '',
          cnpj: row.cnpj || '',
          phone: row.phone || '',
          whatsapp: row.whatsapp || '',
          email: row.email || '',
          pixKeyType: row.pix_key_type || 'email',
          pixKey: row.pix_key || '',
          address: row.address || EMPTY_PRODUCTION_COMPANY_SETTINGS.address,
          logoUrl: row.logo_url || '',
          appIconUrl: row.app_icon_url || '',
          appIcons: row.app_icons || null,
          whatsappBillingTemplate: row.whatsapp_billing_template || DEFAULT_WHATSAPP_BILLING_TEMPLATE,
        };
      }
    }

    await client.query('COMMIT');
    invalidateBrandingCache();

    const createdUser = {
      id: userId,
      name: cleanName,
      username: cleanUsername,
      role: 'developer' as const,
      email: cleanEmail,
      phone: '',
      active: true,
      avatarUrl: '',
      permissions: DEFAULT_DEVELOPER_PERMISSIONS,
      lastLoginAt: nowIso,
      createdAt: nowIso,
    };

    await recordAuditLog(db, req, {
      module: 'users',
      action: 'create',
      entityId: userId,
      entityLabel: `${cleanName} (@${cleanUsername})`,
      summary: `Configuração inicial concluída: administrador principal ${cleanName} (@${cleanUsername}) criado`,
      beforeData: null,
      afterData: sanitizeUser(createdUser),
      actor: {
        userId,
        name: cleanName,
        username: cleanUsername,
        role: 'developer',
      },
    });

    const token = createSessionToken(createdUser);

    return res.status(201).json({
      success: true,
      user: sanitizeUser(createdUser),
      token,
      settings: appliedSettings,
    });
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (_) {}
    return sendSafeError(res, 500, err, 'Não foi possível concluir a configuração inicial do administrador.');
  } finally {
    client.release();
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  const db = getDb();
  const { username, password } = req.body || {};

  if (!username || !password) {
    const partialUser = username ? String(username).trim().toLowerCase() : 'não informado';
    await recordAuditLog(db, req, {
      module: 'auth',
      action: 'login_failed',
      entityId: partialUser.slice(0, 64),
      entityLabel: `@${partialUser}`,
      summary: `Tentativa de login com campos obrigatórios incompletos (${partialUser})`,
      beforeData: null,
      afterData: {
        authOutcome: 'failed',
        reasonCode: 'MISSING_CREDENTIALS',
        targetUsername: partialUser,
      },
      actor: {
        userId: 'anonymous',
        name: 'Visitante',
        username: partialUser.slice(0, 64),
        role: 'anonymous',
      },
    });
    return res.status(400).json({ success: false, message: 'Usuário e senha são obrigatórios.' });
  }

  const loginKey = String(username).trim().toLowerCase();
  const now = Date.now();
  const attemptRecord = loginAttemptsMap.get(loginKey);

  // Verifica se o usuário está temporariamente bloqueado
  if (attemptRecord?.lockedUntil && attemptRecord.lockedUntil > now) {
    const remainingSeconds = Math.ceil((attemptRecord.lockedUntil - now) / 1000);
    await recordAuditLog(db, req, {
      module: 'auth',
      action: 'login_blocked',
      entityId: loginKey.slice(0, 64),
      entityLabel: `@${loginKey}`,
      summary: `Tentativa de acesso bloqueada temporariamente para @${loginKey} (restam ${remainingSeconds}s de bloqueio por força bruta)`,
      beforeData: null,
      afterData: {
        authOutcome: 'blocked',
        reasonCode: 'RATE_LIMIT_ACTIVE',
        targetUsername: loginKey,
        lockoutSeconds: remainingSeconds,
      },
      actor: {
        userId: 'anonymous',
        name: `Tentativa @${loginKey}`,
        username: loginKey.slice(0, 64),
        role: 'anonymous',
      },
    });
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
    } else if (isProduction) {
      return res.status(503).json({
        success: false,
        message: 'Banco de dados indisponível no momento. Tente novamente em instantes.',
      });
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
      await recordAuditLog(db, req, {
        module: 'auth',
        action: failure.lockedOut ? 'login_blocked' : 'login_failed',
        entityId: loginKey.slice(0, 64),
        entityLabel: `@${loginKey}`,
        summary: failure.lockedOut
          ? `Login bloqueado por 5 minutos após excesso de tentativas com usuário inexistente (@${loginKey})`
          : `Falha de login: usuário @${loginKey} não encontrado (restam ${failure.remainingAttempts} tentativa(s))`,
        beforeData: null,
        afterData: {
          authOutcome: failure.lockedOut ? 'blocked' : 'failed',
          reasonCode: 'USER_NOT_FOUND',
          targetUsername: loginKey,
          remainingAttempts: failure.remainingAttempts,
          lockedOut: failure.lockedOut,
        },
        actor: {
          userId: 'unknown',
          name: 'Usuário Desconhecido',
          username: loginKey.slice(0, 64),
          role: 'unknown',
        },
      });
      return res.status(statusCode).json({ success: false, ...failure });
    }

    const passwordValid = await verifyPassword(password, user.password);
    if (!passwordValid) {
      const failure = registerFailedAttempt();
      const statusCode = failure.lockedOut ? 429 : 401;
      await recordAuditLog(db, req, {
        module: 'auth',
        action: failure.lockedOut ? 'login_blocked' : 'login_failed',
        entityId: user.id,
        entityLabel: `${user.name} (@${user.username})`,
        summary: failure.lockedOut
          ? `Acesso bloqueado por 5 minutos para ${user.name} (@${user.username}) após 5 tentativas de senha incorretas`
          : `Falha de login (senha incorreta) para ${user.name} (@${user.username}) — restam ${failure.remainingAttempts} tentativa(s)`,
        beforeData: null,
        afterData: {
          authOutcome: failure.lockedOut ? 'blocked' : 'failed',
          reasonCode: 'INVALID_PASSWORD',
          targetUsername: user.username,
          remainingAttempts: failure.remainingAttempts,
          lockedOut: failure.lockedOut,
        },
        actor: {
          userId: user.id,
          name: user.name,
          username: user.username,
          role: user.role,
        },
      });
      return res.status(statusCode).json({ success: false, ...failure });
    }

    if (user.active === false || String(user.active) === 'false') {
      await recordAuditLog(db, req, {
        module: 'auth',
        action: 'login_blocked',
        entityId: user.id,
        entityLabel: `${user.name} (@${user.username})`,
        summary: `Tentativa de login recusada: usuário ${user.name} (@${user.username}) está inativo`,
        beforeData: null,
        afterData: {
          authOutcome: 'blocked',
          reasonCode: 'USER_INACTIVE',
          targetUsername: user.username,
        },
        actor: {
          userId: user.id,
          name: user.name,
          username: user.username,
          role: user.role,
        },
      });
      return res.status(403).json({
        success: false,
        code: 'USER_INACTIVE',
        message: 'Usuário inativo. Contate o administrador do sistema.',
      });
    }

    if (!hasAnyUserPermission(user)) {
      await recordAuditLog(db, req, {
        module: 'auth',
        action: 'login_blocked',
        entityId: user.id,
        entityLabel: `${user.name} (@${user.username})`,
        summary: `Tentativa de login recusada: usuário ${user.name} (@${user.username}) sem permissões habilitadas`,
        beforeData: null,
        afterData: {
          authOutcome: 'blocked',
          reasonCode: 'NO_PERMISSIONS',
          targetUsername: user.username,
        },
        actor: {
          userId: user.id,
          name: user.name,
          username: user.username,
          role: user.role,
        },
      });
      return res.status(403).json({
        success: false,
        code: 'NO_PERMISSIONS',
        message: 'Seu usuário não possui nenhuma permissão de acesso configurada. Contate o administrador do sistema.',
      });
    }

    // Sucesso na autenticação: limpa tentativas falhas registradas
    loginAttemptsMap.delete(loginKey);

    // Se a senha armazenada ainda for texto puro (legada), atualiza silenciosamente para hash seguro scrypt
    let passwordHashUpgraded = false;
    if (db && !isHashedPassword(user.password)) {
      try {
        const secureHash = await hashPassword(password);
        await db.update(usersTable).set({ password: secureHash }).where(eq(usersTable.id, user.id));
        passwordHashUpgraded = true;
        await recordAuditLog(db, req, {
          module: 'users',
          action: 'security_upgrade',
          entityId: user.id,
          entityLabel: `${user.name} (@${user.username})`,
          summary: `Migração automática de senha legada de @${user.username} para hash seguro scrypt durante login`,
          beforeData: { status: 'Texto Puro (Legado)' },
          afterData: { status: 'Hash Seguro (scrypt)', passwordHashUpgraded: true },
          actor: {
            userId: user.id,
            name: user.name,
            username: user.username,
            role: user.role,
          },
        });
      } catch (err) {
        console.warn('Aviso ao atualizar hash seguro do usuário:', err);
      }
    }

    // Atualiza último login
    const previousLastLoginAt = user.lastLoginAt || null;
    const nowIso = new Date().toISOString();
    if (db) {
      await db.update(usersTable).set({ lastLoginAt: nowIso }).where(eq(usersTable.id, user.id));
    }

    await recordAuditLog(db, req, {
      module: 'auth',
      action: 'login',
      entityId: user.id,
      entityLabel: `${user.name} (@${user.username})`,
      summary: `Login realizado com sucesso por ${user.name} (@${user.username})`,
      beforeData: { lastLoginAt: previousLastLoginAt },
      afterData: {
        lastLoginAt: nowIso,
        authOutcome: 'success',
        passwordHashUpgraded,
      },
      actor: {
        userId: user.id,
        name: user.name,
        username: user.username,
        role: user.role,
      },
    });

    // Emissão de token criptográfico assinado HMAC-SHA256 (OWASP A01 / Anti Acesso Lateral)
    const token = createSessionToken(user);

    res.json({
      success: true,
      user: sanitizeUser(user),
      token,
    });
  } catch (err) {
    console.error('[Auth Login Error]:', (err as any)?.message || err);
    res.status(500).json({
      success: false,
      message: 'Erro interno no servidor de autenticação.',
    });
  }
});

app.get('/api/auth/me', authenticateToken, async (req: Request, res: Response) => {
  const db = getDb();
  const authUser = (req as any).user as (SessionTokenPayload & { active?: boolean }) | undefined;
  if (!authUser) {
    return res.status(401).json({ success: false, revoked: true, error: 'Sessão não autenticada.' });
  }

  try {
    if (db && authUser.userId && authUser.userId !== 'legacy_session') {
      const rows = await db.select().from(usersTable).where(eq(usersTable.id, authUser.userId));
      if (!rows[0]) {
        return res.status(401).json({
          success: false,
          revoked: true,
          code: 'SESSION_INVALID',
          error: 'Usuário não encontrado.',
        });
      }
      return res.json({ success: true, user: sanitizeUser(rows[0]) });
    }
    if (!isProduction) {
      const mem = INITIAL_USERS.find((u) => u.id === authUser.userId);
      if (mem) {
        return res.json({ success: true, user: sanitizeUser(mem) });
      }
    }
    return res.json({
      success: true,
      user: sanitizeUser({
        id: authUser.userId,
        name: authUser.name,
        username: authUser.username,
        role: authUser.role,
        permissions: authUser.permissions,
        active: authUser.active !== false,
      }),
    });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Falha ao validar sessão do operador.');
  }
});

app.post('/api/auth/verify-supervisor', async (req: Request, res: Response) => {
  const db = getDb();
  await attachOptionalSessionUser(req, db);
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
    } else if (isProduction) {
      return res.status(503).json({
        success: false,
        message: 'Banco de dados indisponível para validar supervisor.',
      });
    } else {
      user = INITIAL_USERS.find((u) => u.username.toLowerCase() === supervisorKey);
    }

    if (!user) {
      await recordAuditLog(db, req, {
        module: 'auth',
        action: 'supervisor_verify',
        entityId: supervisorKey.slice(0, 64),
        entityLabel: `@${supervisorKey}`,
        summary: `Validação de supervisor falhou: usuário @${supervisorKey} não encontrado`,
        beforeData: null,
        afterData: {
          authOutcome: 'failed',
          reasonCode: 'SUPERVISOR_NOT_FOUND',
          supervisorUsername: supervisorKey,
        },
      });
      return res.status(401).json({ success: false, message: 'Credenciais de supervisor incorretas.' });
    }

    if (user.active === false) {
      await recordAuditLog(db, req, {
        module: 'auth',
        action: 'supervisor_verify',
        entityId: user.id,
        entityLabel: `${user.name} (@${user.username})`,
        summary: `Validação de supervisor recusada: ${user.name} (@${user.username}) está inativo`,
        beforeData: null,
        afterData: {
          authOutcome: 'blocked',
          reasonCode: 'SUPERVISOR_INACTIVE',
          supervisorUsername: user.username,
          supervisorName: user.name,
        },
      });
      return res.status(403).json({ success: false, message: 'Este supervisor está inativo no sistema.' });
    }

    const passwordValid = await verifyPassword(password, user.password);
    if (!passwordValid) {
      await recordAuditLog(db, req, {
        module: 'auth',
        action: 'supervisor_verify',
        entityId: user.id,
        entityLabel: `${user.name} (@${user.username})`,
        summary: `Validação de supervisor falhou (senha incorreta para @${user.username})`,
        beforeData: null,
        afterData: {
          authOutcome: 'failed',
          reasonCode: 'INVALID_PASSWORD',
          supervisorUsername: user.username,
          supervisorName: user.name,
        },
      });
      return res.status(401).json({ success: false, message: 'Credenciais de supervisor incorretas.' });
    }

    const hasPermission =
      user.role === 'developer' ||
      user.role === 'admin' ||
      user.role === 'supervisor' ||
      user.permissions?.guidesAuthorizeOverdue === true;

    if (!hasPermission) {
      await recordAuditLog(db, req, {
        module: 'auth',
        action: 'supervisor_verify',
        entityId: user.id,
        entityLabel: `${user.name} (@${user.username})`,
        summary: `Validação de supervisor negada: @${user.username} não possui permissão de autorização`,
        beforeData: null,
        afterData: {
          authOutcome: 'blocked',
          reasonCode: 'NO_SUPERVISOR_PERMISSION',
          supervisorUsername: user.username,
          supervisorName: user.name,
        },
      });
      return res.status(403).json({
        success: false,
        message: 'Este usuário não possui permissão de supervisor para autorizar guias com débitos.',
      });
    }

    // Atualiza silenciosamente para hash seguro se ainda for texto puro
    let passwordHashUpgraded = false;
    if (db && !isHashedPassword(user.password)) {
      try {
        const secureHash = await hashPassword(password);
        await db.update(usersTable).set({ password: secureHash }).where(eq(usersTable.id, user.id));
        passwordHashUpgraded = true;
        await recordAuditLog(db, req, {
          module: 'users',
          action: 'security_upgrade',
          entityId: user.id,
          entityLabel: `${user.name} (@${user.username})`,
          summary: `Migração automática de senha legada do supervisor @${user.username} para hash seguro scrypt`,
          beforeData: { status: 'Texto Puro (Legado)' },
          afterData: { status: 'Hash Seguro (scrypt)', passwordHashUpgraded: true },
        });
      } catch (err) {
        console.warn('Aviso ao atualizar hash seguro do supervisor:', err);
      }
    }

    await recordAuditLog(db, req, {
      module: 'auth',
      action: 'supervisor_verify',
      entityId: user.id,
      entityLabel: `${user.name} (@${user.username})`,
      summary: `Credencial de supervisor aprovada: ${user.name} (@${user.username})`,
      beforeData: null,
      afterData: {
        authOutcome: 'success',
        supervisorUsername: user.username,
        supervisorName: user.name,
        passwordHashUpgraded,
      },
    });

    res.json({
      success: true,
      supervisor: {
        id: user.id,
        name: user.name,
        role: user.role,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Falha ao validar supervisor.', error: String(err) });
  }
});

app.get('/api/users', authenticateToken, async (req: Request, res: Response) => {
  const db = getDb();
  const authUser = (req as any).user as SessionTokenPayload | undefined;
  const canReadAll = Boolean(
    authUser &&
      (authUser.role === 'developer' ||
        authUser.role === 'admin' ||
        hasUserPermission(authUser, 'usersManage') ||
        hasUserPermission(authUser, 'cashClosingGeneralView'))
  );

  if (!db) {
    if (isProduction) return res.json([]);
    const sanitized = sanitizeUsers(INITIAL_USERS);
    return res.json(canReadAll ? sanitized : sanitized.filter((u) => u.id === authUser?.userId));
  }
  try {
    const list = await db.select().from(usersTable);
    const sourceList = list.length > 0 || isProduction ? list : INITIAL_USERS;
    const sanitized = sanitizeUsers(sourceList as any[]);
    res.json(canReadAll ? sanitized : sanitized.filter((u) => u.id === authUser?.userId));
  } catch (err) {
    return sendSafeError(res, 500, err, 'Falha ao consultar usuários.');
  }
});

app.post('/api/users', authenticateToken, requirePermission('usersManage'), async (req: Request, res: Response) => {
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

    await recordAuditLog(db, req, {
      module: 'users',
      action: 'create',
      entityId: userToStore.id,
      entityLabel: `${userToStore.name} (@${userToStore.username})`,
      summary: `Cadastrou novo usuário ${userToStore.name} (@${userToStore.username})`,
      beforeData: null,
      afterData: sanitizeUser(userToStore),
    });

    res.status(201).json({ success: true, user: sanitizeUser(userToStore) });
  } catch (err: any) {
    return sendSafeError(res, 500, err, 'Não foi possível cadastrar o usuário.');
  }
});

app.put('/api/users/:id', authenticateToken, requirePermission('usersManage'), async (req: Request, res: Response) => {
  const db = getDb();
  const { id } = req.params;
  const u = req.body;

  const cleanUsername = String(u.username || '').trim().toLowerCase();

  try {
    let beforeUser: any = null;
    if (db) {
      const existing = await db.select().from(usersTable).where(eq(usersTable.id, id));
      beforeUser = existing[0] ? sanitizeUser(existing[0]) : null;
    } else {
      const mem = INITIAL_USERS.find((usr) => usr.id === id);
      beforeUser = mem ? sanitizeUser(mem) : null;
    }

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

    await recordAuditLog(db, req, {
      module: 'users',
      action: 'update',
      entityId: id,
      entityLabel: `${u.name} (@${cleanUsername || beforeUser?.username || id})`,
      summary: `Atualizou dados e permissões de ${u.name}${u.password ? ' (inclui alteração de senha)' : ''}`,
      beforeData: beforeUser,
      afterData: sanitizeUser({ ...u, username: cleanUsername || beforeUser?.username, permissions }),
    });

    res.json({ success: true, user: sanitizeUser(u) });
  } catch (err: any) {
    return sendSafeError(res, 500, err, 'Não foi possível atualizar o usuário.');
  }
});

app.delete('/api/users/:id', authenticateToken, requirePermission('usersManage'), async (req: Request, res: Response) => {
  const db = getDb();
  const { id } = req.params;

  try {
    let beforeUser: any = null;
    if (db) {
      const existing = await db.select().from(usersTable).where(eq(usersTable.id, id));
      beforeUser = existing[0] ? sanitizeUser(existing[0]) : null;
      await db.delete(usersTable).where(eq(usersTable.id, id));
    }
    const idx = INITIAL_USERS.findIndex((usr) => usr.id === id);
    if (!beforeUser && idx >= 0) {
      beforeUser = sanitizeUser(INITIAL_USERS[idx]);
    }
    if (idx >= 0) {
      INITIAL_USERS.splice(idx, 1);
    }

    await recordAuditLog(db, req, {
      module: 'users',
      action: 'delete',
      entityId: id,
      entityLabel: beforeUser ? `${beforeUser.name} (@${beforeUser.username})` : id,
      summary: `Excluiu usuário ${beforeUser?.name || id}`,
      beforeData: beforeUser,
      afterData: null,
    });

    res.json({ success: true });
  } catch (err: any) {
    return sendSafeError(res, 500, err, 'Não foi possível excluir o usuário.');
  }
});

// ---------------------------------------------------------------------------
// Rotas de Parceiros Credenciados (com Especialidades, Tabela Tríplice e Portal Externo)
// ---------------------------------------------------------------------------

const PARTNER_PORTAL_USERNAME_REGEX = /^[a-z0-9._-]{3,40}$/;

function normalizePartnerPortalUsername(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

app.post('/api/partners', authenticateToken, requirePermission('partnersManage'), async (req: Request, res: Response) => {
  const db = getDb();
  const pt = req.body;
  try {
    const portalAccessEnabled = pt.portalAccessEnabled === true;
    const portalUsername = normalizePartnerPortalUsername(pt.portalUsername);
    const rawPortalPassword = typeof pt.portalPassword === 'string' ? pt.portalPassword : '';

    if (portalUsername && !PARTNER_PORTAL_USERNAME_REGEX.test(portalUsername)) {
      return res.status(400).json({
        error: 'O login do portal deve ter entre 3 e 40 caracteres (letras minúsculas, números, ponto, hífen ou sublinhado).',
      });
    }
    if (rawPortalPassword && rawPortalPassword.length < 6) {
      return res.status(400).json({
        error: 'A senha do portal deve ter no mínimo 6 caracteres.',
      });
    }
    if (portalAccessEnabled) {
      if (!portalUsername) {
        return res.status(400).json({
          error: 'Informe o login do parceiro para ativar o acesso ao portal de consulta.',
        });
      }
      if (!rawPortalPassword) {
        return res.status(400).json({
          error: 'Defina uma senha com pelo menos 6 caracteres para ativar o acesso ao portal.',
        });
      }
    }

    if (db && portalUsername) {
      const existingUsername = await db
        .select({ id: partnersTable.id })
        .from(partnersTable)
        .where(sql`LOWER(${partnersTable.portalUsername}) = ${portalUsername}`)
        .limit(1);
      if (existingUsername.length > 0) {
        return res.status(409).json({
          error: 'Este login do portal já está em uso por outro parceiro credenciado.',
        });
      }
    }

    const portalPasswordHash = rawPortalPassword ? await hashPassword(rawPortalPassword) : '';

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
        portalAccessEnabled,
        portalUsername,
        portalPasswordHash,
      });
    }

    const sanitizedPartner = sanitizePartner({
      ...pt,
      active: pt.active !== false,
      specialties: pt.specialties || [],
      portalAccessEnabled,
      portalUsername,
      portalPasswordHash,
    });

    await recordAuditLog(db, req, {
      module: 'partners',
      action: 'create',
      entityId: pt.id,
      entityLabel: pt.name,
      summary: `Cadastrou parceiro credenciado "${pt.name}" (${pt.city || ''})`,
      beforeData: null,
      afterData: sanitizedPartner,
    });
    res.status(201).json({ success: true, partner: sanitizedPartner });
  } catch (err: any) {
    if (err?.code === '23505' || err?.cause?.code === '23505') {
      return res.status(409).json({
        error: 'Este login do portal já está em uso por outro parceiro credenciado.',
      });
    }
    return sendSafeError(res, 500, err, 'Não foi possível cadastrar o parceiro.');
  }
});

app.put('/api/partners/:id', authenticateToken, requirePermission('partnersManage'), async (req: Request, res: Response) => {
  const db = getDb();
  const { id } = req.params;
  const pt = req.body;
  try {
    let beforePartner: any = null;
    if (db) {
      const existing = await db.select().from(partnersTable).where(eq(partnersTable.id, id));
      beforePartner = existing[0] || null;
    }

    const portalAccessEnabled = pt.portalAccessEnabled === true;
    const portalUsername = normalizePartnerPortalUsername(pt.portalUsername);
    const rawPortalPassword = typeof pt.portalPassword === 'string' ? pt.portalPassword : '';
    const existingPasswordHash = String(beforePartner?.portalPasswordHash || '');

    if (portalUsername && !PARTNER_PORTAL_USERNAME_REGEX.test(portalUsername)) {
      return res.status(400).json({
        error: 'O login do portal deve ter entre 3 e 40 caracteres (letras minúsculas, números, ponto, hífen ou sublinhado).',
      });
    }
    if (rawPortalPassword && rawPortalPassword.length < 6) {
      return res.status(400).json({
        error: 'A senha do portal deve ter no mínimo 6 caracteres.',
      });
    }
    if (portalAccessEnabled) {
      if (!portalUsername) {
        return res.status(400).json({
          error: 'Informe o login do parceiro para manter o acesso ao portal ativo.',
        });
      }
      if (!rawPortalPassword && !existingPasswordHash) {
        return res.status(400).json({
          error: 'Defina uma senha com pelo menos 6 caracteres para ativar o acesso ao portal.',
        });
      }
    }

    if (db && portalUsername) {
      const conflictRows = await db
        .select({ id: partnersTable.id })
        .from(partnersTable)
        .where(sql`LOWER(${partnersTable.portalUsername}) = ${portalUsername} AND ${partnersTable.id} <> ${id}`)
        .limit(1);
      if (conflictRows.length > 0) {
        return res.status(409).json({
          error: 'Este login do portal já está em uso por outro parceiro credenciado.',
        });
      }
    }

    const nextPortalPasswordHash = rawPortalPassword
      ? await hashPassword(rawPortalPassword)
      : existingPasswordHash;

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
          portalAccessEnabled,
          portalUsername,
          portalPasswordHash: nextPortalPasswordHash,
        })
        .where(eq(partnersTable.id, id));
    }

    const sanitizedBefore = beforePartner ? sanitizePartner(beforePartner) : null;
    const sanitizedAfter = sanitizePartner({
      ...pt,
      id,
      specialties: pt.specialties || [],
      portalAccessEnabled,
      portalUsername,
      portalPasswordHash: nextPortalPasswordHash,
    });

    await recordAuditLog(db, req, {
      module: 'partners',
      action: 'update',
      entityId: id,
      entityLabel: pt.name,
      summary: `Atualizou parceiro credenciado "${pt.name}"`,
      beforeData: sanitizedBefore,
      afterData: sanitizedAfter,
    });
    res.json({ success: true, partner: sanitizedAfter });
  } catch (err: any) {
    if (err?.code === '23505' || err?.cause?.code === '23505') {
      return res.status(409).json({
        error: 'Este login do portal já está em uso por outro parceiro credenciado.',
      });
    }
    return sendSafeError(res, 500, err, 'Não foi possível atualizar o parceiro.');
  }
});

app.delete('/api/partners/:id', authenticateToken, requirePermission('partnersManage'), async (req: Request, res: Response) => {
  const db = getDb();
  const { id } = req.params;
  try {
    let beforePartner: any = null;
    if (db) {
      const existing = await db.select().from(partnersTable).where(eq(partnersTable.id, id));
      beforePartner = existing[0] || null;
      await db.delete(partnersTable).where(eq(partnersTable.id, id));
    }
    await recordAuditLog(db, req, {
      module: 'partners',
      action: 'delete',
      entityId: id,
      entityLabel: beforePartner?.name || id,
      summary: `Excluiu parceiro credenciado "${beforePartner?.name || id}"`,
      beforeData: beforePartner,
      afterData: null,
    });
    res.json({ success: true });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível excluir o parceiro.');
  }
});

// ---------------------------------------------------------------------------
// Rotas de Guias de Atendimento Médico
// ---------------------------------------------------------------------------

app.get(
  '/api/guides',
  authenticateToken,
  requireAnyPermission(
    'guidesView',
    'guidesCreate'
  ),
  async (_req: Request, res: Response) => {
    const db = getDb();
    if (!db) return res.json(isProduction ? [] : INITIAL_GUIDES);
    try {
      const list = await db.select().from(medicalGuidesTable).orderBy(desc(medicalGuidesTable.createdAt));
      res.json(list);
    } catch (err) {
      return sendSafeError(res, 500, err, 'Falha ao consultar guias médicas.');
    }
  }
);

app.post('/api/guides', authenticateToken, requirePermission('guidesCreate'), async (req: Request, res: Response) => {
  const db = getDb();
  const { guide, invoice } = req.body;

  if (!guide) {
    return res.status(400).json({ success: false, error: 'Dados da guia de atendimento não fornecidos.' });
  }

  const issuedAtNormalized = guide.issuedAt
    ? formatDateTimeBR(String(guide.issuedAt)) || String(guide.issuedAt)
    : getCurrentDateTimeBR();
  const isMemberGuide = guide.isMember !== false;
  const guideYear = getGuideYearBR(issuedAtNormalized);

  const normalizedGuide = {
    ...guide,
    isMember: isMemberGuide,
    patientRole: String(guide.patientRole || 'Titular').slice(0, 40),
    issuedAt: issuedAtNormalized,
    validUntil: guide.validUntil ? formatDateBR(String(guide.validUntil)) || String(guide.validUntil) : '',
    authorizedAt: guide.authorizedAt ? formatDateTimeBR(String(guide.authorizedAt)) || String(guide.authorizedAt) : null,
    paidAt: guide.paidAt ? formatDateTimeBR(String(guide.paidAt)) || String(guide.paidAt) : null,
  };

  const normalizedInvoice = invoice
    ? {
        ...invoice,
        referenceMonth: String(invoice.referenceMonth || `Guia ${normalizedGuide.guideNumber || ''}`).slice(0, 100),
        dueDate: normalizeDateToIso(invoice.dueDate) || getCurrentDateIsoBR(),
        paidAt: invoice.paidAt ? formatDateTimeBR(String(invoice.paidAt)) || String(invoice.paidAt) : null,
      }
    : undefined;

  const syncInvoiceReferenceWithGuideNumber = (officialGuideNumber: string) => {
    if (!normalizedInvoice) return;
    if (!normalizedInvoice.referenceMonth || /^Guia\s/i.test(normalizedInvoice.referenceMonth.trim())) {
      normalizedInvoice.referenceMonth = `Guia ${officialGuideNumber}`.slice(0, 100);
    }
  };

  const persistGuideAndInvoice = async () => {
    if (!db) return;
    await db.transaction(async (tx) => {
      // Idempotência: se a mesma guia (mesmo id) já foi gravada anteriormente, reutiliza seu número oficial
      const existingById = await tx
        .select({ guideNumber: medicalGuidesTable.guideNumber })
        .from(medicalGuidesTable)
        .where(eq(medicalGuidesTable.id, normalizedGuide.id))
        .limit(1);

      if (existingById.length > 0 && existingById[0].guideNumber) {
        normalizedGuide.guideNumber = existingById[0].guideNumber;
        syncInvoiceReferenceWithGuideNumber(normalizedGuide.guideNumber);
        return;
      }

      // Lock transacional por ano para garantir sequencial único compartilhado (GC/GP) sem colisão entre operadores
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`medical_guides_seq_${guideYear}`}))`);

      const yearPattern = `^G[CP]-${guideYear}-[0-9]{6}$`;
      const existingYearGuides = await tx
        .select({ guideNumber: medicalGuidesTable.guideNumber })
        .from(medicalGuidesTable)
        .where(sql`${medicalGuidesTable.guideNumber} ~ ${yearPattern}`);

      const maxSeq = existingYearGuides.reduce(
        (max, row) => Math.max(max, extractGuideSequenceForYear(row.guideNumber, guideYear)),
        0
      );

      const officialGuideNumber = formatGuideNumber(isMemberGuide, guideYear, maxSeq + 1);
      normalizedGuide.guideNumber = officialGuideNumber;
      syncInvoiceReferenceWithGuideNumber(officialGuideNumber);

      await tx
        .insert(medicalGuidesTable)
        .values({
          id: normalizedGuide.id,
          guideNumber: normalizedGuide.guideNumber,
          clientId: normalizedGuide.clientId,
          clientName: normalizedGuide.clientName,
          patientName: normalizedGuide.patientName,
          patientRole: normalizedGuide.patientRole,
          patientCpf: normalizedGuide.patientCpf || '',
          cardNumber: normalizedGuide.cardNumber || '',
          isMember: normalizedGuide.isMember !== false,
          partnerId: normalizedGuide.partnerId,
          partnerName: normalizedGuide.partnerName,
          partnerAddress: normalizedGuide.partnerAddress || '',
          partnerPhone: normalizedGuide.partnerPhone || '',
          specialtyId: normalizedGuide.specialtyId,
          specialtyName: normalizedGuide.specialtyName,
          category: normalizedGuide.category || 'consultation',
          costPrice: normalizedGuide.costPrice || 0,
          privatePrice: normalizedGuide.privatePrice || 0,
          chargedAmount: normalizedGuide.chargedAmount || 0,
          savings: normalizedGuide.savings || 0,
          items: normalizedGuide.items || [],
          invoiceId: normalizedGuide.invoiceId || normalizedInvoice?.id || '',
          paymentStatus: normalizedGuide.paymentStatus || 'pending',
          paymentMethod: normalizedGuide.paymentMethod || 'pix',
          issuedAt: normalizedGuide.issuedAt,
          validUntil: normalizedGuide.validUntil,
          hasOverdueAlert: normalizedGuide.hasOverdueAlert || false,
          authorizedByUserId: normalizedGuide.authorizedByUserId || null,
          authorizedByUserName: normalizedGuide.authorizedByUserName || null,
          authorizedAt: normalizedGuide.authorizedAt,
          overrideJustification: normalizedGuide.overrideJustification || null,
          receivedByUserId: normalizedGuide.receivedByUserId || null,
          receivedByUserName: normalizedGuide.receivedByUserName || null,
          paidAt: normalizedGuide.paidAt,
          status: normalizedGuide.status || 'active',
          notes: normalizedGuide.notes || '',
        })
        .onConflictDoNothing();

      // Se foi solicitado criar fatura avulsa no Financeiro
      if (normalizedInvoice) {
        await tx
          .insert(invoicesTable)
          .values({
            id: normalizedInvoice.id,
            boletoCode: normalizedInvoice.boletoCode || String(normalizedInvoice.id),
            clientId: normalizedInvoice.clientId,
            clientName: normalizedInvoice.clientName,
            clientCpf: normalizedInvoice.clientCpf || '',
            clientPhone: normalizedInvoice.clientPhone || '',
            referenceMonth: normalizedInvoice.referenceMonth,
            dueDate: normalizedInvoice.dueDate,
            baseAmount: normalizedInvoice.baseAmount ?? normalizedGuide.chargedAmount,
            dependentsCount: 0,
            chargeableDependentsCount: 0,
            exemptDependentsCount: 0,
            dependentsAmount: 0,
            totalAmount: normalizedInvoice.totalAmount ?? normalizedGuide.chargedAmount,
            status: normalizedInvoice.status || 'pending',
            paymentMethod: normalizedInvoice.paymentMethod || 'pix',
            paidAt: normalizedInvoice.paidAt,
            pixCode: normalizedInvoice.pixCode || '',
            guideId: normalizedGuide.id,
            receivedByUserId: normalizedInvoice.receivedByUserId || null,
            receivedByUserName: normalizedInvoice.receivedByUserName || null,
          })
          .onConflictDoNothing();
      }
    });
  };

  try {
    if (db) {
      try {
        await persistGuideAndInvoice();
      } catch (dbErr) {
        if (isPgStringTruncationError(dbErr)) {
          console.warn('Erro 22001 detectado ao emitir guia. Executando migração automática de schema e tentando novamente...');
          await ensureDatabaseTables();
          await persistGuideAndInvoice();
        } else {
          throw dbErr;
        }
      }
    } else {
      const existingMem = INITIAL_GUIDES.find((g) => g.id === normalizedGuide.id);
      if (existingMem) {
        normalizedGuide.guideNumber = existingMem.guideNumber;
        syncInvoiceReferenceWithGuideNumber(existingMem.guideNumber);
      } else {
        const officialGuideNumber = generateGuideNumber({
          isMember: isMemberGuide,
          existingGuides: INITIAL_GUIDES,
          year: guideYear,
        });
        normalizedGuide.guideNumber = officialGuideNumber;
        syncInvoiceReferenceWithGuideNumber(officialGuideNumber);
        INITIAL_GUIDES.unshift(normalizedGuide);
      }
      if (normalizedInvoice && !INITIAL_INVOICES.some((i) => i.id === normalizedInvoice.id)) {
        INITIAL_INVOICES.unshift(normalizedInvoice);
      }
    }

    await recordAuditLog(db, req, {
      module: 'guides',
      action: normalizedGuide.hasOverdueAlert ? 'authorize_override' : 'create',
      entityId: normalizedGuide.id,
      entityLabel: `${normalizedGuide.guideNumber} · ${normalizedGuide.patientName}`,
      summary: normalizedGuide.hasOverdueAlert
        ? `Emitiu guia ${normalizedGuide.guideNumber} com autorização de exceção (${normalizedGuide.authorizedByUserName || 'Supervisor'}) para ${normalizedGuide.patientName}`
        : `Emitiu guia médica ${normalizedGuide.guideNumber} para ${normalizedGuide.patientName} (${normalizedGuide.partnerName})`,
      beforeData: null,
      afterData: normalizedGuide,
    });

    res.status(201).json({ success: true, guide: normalizedGuide, invoice: normalizedInvoice });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível emitir a guia médica.');
  }
});

app.put('/api/guides/:id', authenticateToken, requirePermission('guidesCreate'), async (req: Request, res: Response) => {
  const db = getDb();
  const { id } = req.params;
  const guide = req.body;
  const authUser = (req as any).user as SessionTokenPayload | undefined;
  const effectiveUser = await resolveEffectiveSessionUser(db, authUser);

  // Regra de segurança: operador só pode registrar em seu próprio nome. Apenas Admin e DEV podem lançar por outros.
  if (guide.paymentStatus === 'paid' && effectiveUser && !canDelegatePaymentOperator(effectiveUser)) {
    guide.receivedByUserId = effectiveUser.userId;
    guide.receivedByUserName = effectiveUser.name;
  }

  const normalizedPaidAt = guide.paidAt ? formatDateTimeBR(String(guide.paidAt)) || String(guide.paidAt) : null;

  try {
    let beforeGuide: any = null;
    if (db) {
      const existing = await db.select().from(medicalGuidesTable).where(eq(medicalGuidesTable.id, id));
      beforeGuide = existing[0] || null;
      await db.transaction(async (tx) => {
        await tx
          .update(medicalGuidesTable)
          .set({
            paymentStatus: guide.paymentStatus,
            paymentMethod: guide.paymentMethod,
            paidAt: normalizedPaidAt,
            receivedByUserId: guide.receivedByUserId,
            receivedByUserName: guide.receivedByUserName,
            status: guide.status,
          })
          .where(eq(medicalGuidesTable.id, id));

        // Mantém a fatura vinculada sincronizada caso a atualização altere o pagamento
        if (guide.paymentStatus === 'paid') {
          const linkedInvoiceId = guide.invoiceId || beforeGuide?.invoiceId;
          if (linkedInvoiceId) {
            await tx
              .update(invoicesTable)
              .set({
                status: 'paid',
                paymentMethod: guide.paymentMethod,
                paidAt: normalizedPaidAt,
                receivedByUserId: guide.receivedByUserId,
                receivedByUserName: guide.receivedByUserName,
              })
              .where(eq(invoicesTable.id, linkedInvoiceId));
          } else {
            await tx
              .update(invoicesTable)
              .set({
                status: 'paid',
                paymentMethod: guide.paymentMethod,
                paidAt: normalizedPaidAt,
                receivedByUserId: guide.receivedByUserId,
                receivedByUserName: guide.receivedByUserName,
              })
              .where(eq(invoicesTable.guideId, id));
          }
        }
      });
    } else {
      const idx = INITIAL_GUIDES.findIndex((g) => g.id === id);
      if (idx >= 0) {
        beforeGuide = { ...INITIAL_GUIDES[idx] };
        INITIAL_GUIDES[idx] = { ...INITIAL_GUIDES[idx], ...guide };
      }
      if (guide.paymentStatus === 'paid') {
        const linkedInvIdx = INITIAL_INVOICES.findIndex(
          (i) => i.id === (guide.invoiceId || beforeGuide?.invoiceId) || i.guideId === id
        );
        if (linkedInvIdx >= 0) {
          INITIAL_INVOICES[linkedInvIdx] = {
            ...INITIAL_INVOICES[linkedInvIdx],
            status: 'paid',
            paymentMethod: guide.paymentMethod,
            paidAt: guide.paidAt,
            receivedByUserId: guide.receivedByUserId,
            receivedByUserName: guide.receivedByUserName,
          };
        }
      }
    }

    const isPayment = beforeGuide?.paymentStatus !== 'paid' && guide.paymentStatus === 'paid';
    await recordAuditLog(db, req, {
      module: 'guides',
      action: isPayment ? 'settle' : 'update',
      entityId: id,
      entityLabel: `${guide.guideNumber || beforeGuide?.guideNumber || id} · ${guide.patientName || beforeGuide?.patientName || ''}`,
      summary: isPayment
        ? `Registrou recebimento da guia ${guide.guideNumber || id} (R$ ${Number(guide.chargedAmount || beforeGuide?.chargedAmount || 0).toFixed(2)})`
        : `Atualizou guia médica ${guide.guideNumber || id}`,
      beforeData: beforeGuide,
      afterData: guide,
    });

    res.json({ success: true, guide });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível atualizar a guia médica.');
  }
});

// ---------------------------------------------------------------------------
// Baixa Unificada e Atômica de Pagamentos (Faturas + Guias Médicas + Auditoria)
// ---------------------------------------------------------------------------

const ALLOWED_PAYMENT_METHODS = new Set(['pix', 'cash', 'credit_card', 'boleto']);

async function executeAtomicPaymentSettlement(
  req: Request,
  res: Response,
  overrideInvoiceId?: string
) {
  const db = getDb();
  const authUser = (req as any).user as SessionTokenPayload | undefined;
  const effectiveUser = await resolveEffectiveSessionUser(db, authUser);

  if (!effectiveUser) {
    return res.status(401).json({ success: false, error: 'Usuário não autenticado.' });
  }

  const body = req.body || {};
  const rawInvoiceId = overrideInvoiceId || (body.invoiceId ? String(body.invoiceId).trim() : '');
  const rawGuideId = body.guideId ? String(body.guideId).trim() : '';
  const invoiceSnapshot = body.invoiceSnapshot && typeof body.invoiceSnapshot === 'object' ? body.invoiceSnapshot : null;
  const guideSnapshot = body.guideSnapshot && typeof body.guideSnapshot === 'object' ? body.guideSnapshot : null;

  const requestedInvoiceId = rawInvoiceId || (invoiceSnapshot?.id ? String(invoiceSnapshot.id) : '') || (guideSnapshot?.invoiceId ? String(guideSnapshot.invoiceId) : '');
  const requestedGuideId = rawGuideId || (guideSnapshot?.id ? String(guideSnapshot.id) : '') || (invoiceSnapshot?.guideId ? String(invoiceSnapshot.guideId) : '');

  if (!requestedInvoiceId && !requestedGuideId) {
    return res.status(400).json({
      success: false,
      error: 'Informe o identificador da fatura ou da guia médica para realizar a baixa.',
    });
  }

  // Validação granular de permissão antes da transação
  const hasBillingSettle = effectiveUser.role === 'developer' || effectiveUser.permissions?.billingSettle === true;
  const hasGuidesCreate = effectiveUser.permissions?.guidesCreate === true;

  if (!hasBillingSettle && !hasGuidesCreate) {
    return res.status(403).json({
      success: false,
      error: 'Acesso negado: seu usuário não possui permissão para dar baixa em pagamentos.',
    });
  }

  const rawMethod = String(body.paymentMethod || 'pix').trim();
  const finalMethod = ALLOWED_PAYMENT_METHODS.has(rawMethod) ? rawMethod : 'pix';
  const finalPaidAt = body.paidAt ? formatDateTimeBR(String(body.paidAt)) : getCurrentDateTimeBR();

  // Regra de segurança confirmada: apenas Admin e Programador (DEV) podem selecionar outro funcionário responsável
  const allowDelegation = canDelegatePaymentOperator(effectiveUser);
  let finalOperatorId = effectiveUser.userId;
  let finalOperatorName = effectiveUser.name;

  if (allowDelegation && body.receivedByUserId) {
    const requestedOpId = String(body.receivedByUserId).trim();
    if (requestedOpId && requestedOpId !== effectiveUser.userId) {
      finalOperatorId = requestedOpId;
      finalOperatorName = body.receivedByUserName ? String(body.receivedByUserName).trim() : effectiveUser.name;

      if (db) {
        try {
          const opRows = await db.select().from(usersTable).where(eq(usersTable.id, requestedOpId));
          if (opRows[0]) {
            finalOperatorId = opRows[0].id;
            finalOperatorName = opRows[0].name;
          }
        } catch {
          // Mantém valores sanitizados caso consulta auxiliar falhe
        }
      } else {
        const memOp = INITIAL_USERS.find((u) => u.id === requestedOpId);
        if (memOp) {
          finalOperatorId = memOp.id;
          finalOperatorName = memOp.name;
        }
      }
    }
  }

  try {
    let beforeInv: any = null;
    let afterInv: any = null;
    let beforeGuide: any = null;
    let afterGuide: any = null;
    let newClientStatus: string | null = null;

    if (db) {
      const runSettlementTransaction = async () =>
        db.transaction(async (tx) => {
          let curInv: any = null;
          let curGuide: any = null;

          // 1. Localiza registros existentes em invoices e medical_guides
          if (requestedInvoiceId) {
            const invRows = await tx.select().from(invoicesTable).where(eq(invoicesTable.id, requestedInvoiceId));
            curInv = invRows[0] || null;
          }
          if (requestedGuideId) {
            const guideRows = await tx.select().from(medicalGuidesTable).where(eq(medicalGuidesTable.id, requestedGuideId));
            curGuide = guideRows[0] || null;
          }

          // Busca cruzada pelo vínculo
          if (!curGuide && (curInv?.guideId || curInv?.id)) {
            if (curInv?.guideId) {
              const gRows = await tx.select().from(medicalGuidesTable).where(eq(medicalGuidesTable.id, curInv.guideId));
              curGuide = gRows[0] || null;
            }
            if (!curGuide && curInv?.id) {
              const gRows = await tx.select().from(medicalGuidesTable).where(eq(medicalGuidesTable.invoiceId, curInv.id));
              curGuide = gRows[0] || null;
            }
          }
          if (!curInv && (curGuide?.invoiceId || curGuide?.id)) {
            if (curGuide?.invoiceId) {
              const iRows = await tx.select().from(invoicesTable).where(eq(invoicesTable.id, curGuide.invoiceId));
              curInv = iRows[0] || null;
            }
            if (!curInv && curGuide?.id) {
              const iRows = await tx.select().from(invoicesTable).where(eq(invoicesTable.guideId, curGuide.id));
              curInv = iRows[0] || null;
            }
          }

          // Bloqueia usuário com apenas guidesCreate de liquidar fatura mensal comum (não vinculada a guia)
          const isGuideLinked = Boolean(curGuide || curInv?.guideId || requestedGuideId);
          if (!hasBillingSettle && !isGuideLinked) {
            return { forbidden: true as const };
          }

          // 2. Hidratação segura a partir do snapshot caso a emissão ainda não estivesse persistida no banco
          if (!curGuide && guideSnapshot && guideSnapshot.id) {
            const preGuideStatus = guideSnapshot.paymentStatus === 'paid' ? 'pending' : (guideSnapshot.paymentStatus || 'pending');
            await tx
              .insert(medicalGuidesTable)
              .values({
                id: guideSnapshot.id,
                guideNumber: guideSnapshot.guideNumber,
                clientId: guideSnapshot.clientId,
                clientName: guideSnapshot.clientName,
                patientName: guideSnapshot.patientName,
                patientRole: String(guideSnapshot.patientRole || 'Titular').slice(0, 40),
                patientCpf: guideSnapshot.patientCpf || '',
                cardNumber: guideSnapshot.cardNumber || '',
                isMember: guideSnapshot.isMember !== false,
                partnerId: guideSnapshot.partnerId,
                partnerName: guideSnapshot.partnerName,
                partnerAddress: guideSnapshot.partnerAddress || '',
                partnerPhone: guideSnapshot.partnerPhone || '',
                specialtyId: guideSnapshot.specialtyId,
                specialtyName: guideSnapshot.specialtyName,
                category: guideSnapshot.category || 'consultation',
                costPrice: Number(guideSnapshot.costPrice || 0),
                privatePrice: Number(guideSnapshot.privatePrice || 0),
                chargedAmount: Number(guideSnapshot.chargedAmount || 0),
                savings: Number(guideSnapshot.savings || 0),
                items: guideSnapshot.items || [],
                invoiceId: guideSnapshot.invoiceId || requestedInvoiceId || '',
                paymentStatus: preGuideStatus,
                paymentMethod: guideSnapshot.paymentMethod || finalMethod,
                issuedAt: guideSnapshot.issuedAt ? formatDateTimeBR(String(guideSnapshot.issuedAt)) || String(guideSnapshot.issuedAt) : finalPaidAt,
                validUntil: guideSnapshot.validUntil ? formatDateBR(String(guideSnapshot.validUntil)) || String(guideSnapshot.validUntil) : '',
                hasOverdueAlert: Boolean(guideSnapshot.hasOverdueAlert),
                authorizedByUserId: guideSnapshot.authorizedByUserId || null,
                authorizedByUserName: guideSnapshot.authorizedByUserName || null,
                authorizedAt: guideSnapshot.authorizedAt ? formatDateTimeBR(String(guideSnapshot.authorizedAt)) || String(guideSnapshot.authorizedAt) : null,
                overrideJustification: guideSnapshot.overrideJustification || null,
                receivedByUserId: null,
                receivedByUserName: null,
                paidAt: null,
                status: guideSnapshot.status || 'active',
                notes: guideSnapshot.notes || '',
              })
              .onConflictDoNothing();
            const hydratedGuideRows = await tx
              .select()
              .from(medicalGuidesTable)
              .where(eq(medicalGuidesTable.id, guideSnapshot.id));
            curGuide = hydratedGuideRows[0] || null;
          }

          if (!curInv && invoiceSnapshot && invoiceSnapshot.id) {
            const preInvStatus = invoiceSnapshot.status === 'paid' ? 'pending' : (invoiceSnapshot.status || 'pending');
            await tx
              .insert(invoicesTable)
              .values({
                id: invoiceSnapshot.id,
                boletoCode: invoiceSnapshot.boletoCode || String(invoiceSnapshot.id),
                clientId: invoiceSnapshot.clientId,
                clientName: invoiceSnapshot.clientName,
                clientCpf: invoiceSnapshot.clientCpf || '',
                clientPhone: invoiceSnapshot.clientPhone || '',
                referenceMonth: String(invoiceSnapshot.referenceMonth || 'Avulso').slice(0, 100),
                dueDate: normalizeDateToIso(invoiceSnapshot.dueDate) || getCurrentDateIsoBR(),
                baseAmount: Number(invoiceSnapshot.baseAmount ?? invoiceSnapshot.totalAmount ?? 0),
                dependentsCount: Number(invoiceSnapshot.dependentsCount || 0),
                chargeableDependentsCount: Number(invoiceSnapshot.chargeableDependentsCount || 0),
                exemptDependentsCount: Number(invoiceSnapshot.exemptDependentsCount || 0),
                dependentsAmount: Number(invoiceSnapshot.dependentsAmount || 0),
                totalAmount: Number(invoiceSnapshot.totalAmount || 0),
                status: preInvStatus,
                paymentMethod: invoiceSnapshot.paymentMethod || finalMethod,
                paidAt: null,
                pixCode: invoiceSnapshot.pixCode || '',
                guideId: invoiceSnapshot.guideId || curGuide?.id || null,
                receivedByUserId: null,
                receivedByUserName: null,
              })
              .onConflictDoNothing();
            const hydratedInvRows = await tx
              .select()
              .from(invoicesTable)
              .where(eq(invoicesTable.id, invoiceSnapshot.id));
            curInv = hydratedInvRows[0] || null;
          }

          if (!curInv && !curGuide) {
            return { notFound: true as const };
          }

          // 3. Atualização atômica de Fatura + Guia vinculada na mesma transação
          let updatedInv: any = null;
          let updatedGuide: any = null;

          if (curInv) {
            const updatedInvRows = await tx
              .update(invoicesTable)
              .set({
                status: 'paid',
                paidAt: finalPaidAt,
                paymentMethod: finalMethod,
                receivedByUserId: finalOperatorId,
                receivedByUserName: finalOperatorName,
              })
              .where(eq(invoicesTable.id, curInv.id))
              .returning();
            updatedInv = updatedInvRows[0] || {
              ...curInv,
              status: 'paid',
              paidAt: finalPaidAt,
              paymentMethod: finalMethod,
              receivedByUserId: finalOperatorId,
              receivedByUserName: finalOperatorName,
            };
          }

          if (curGuide) {
            const updatedGuideRows = await tx
              .update(medicalGuidesTable)
              .set({
                paymentStatus: 'paid',
                paidAt: finalPaidAt,
                paymentMethod: finalMethod,
                receivedByUserId: finalOperatorId,
                receivedByUserName: finalOperatorName,
              })
              .where(eq(medicalGuidesTable.id, curGuide.id))
              .returning();
            updatedGuide = updatedGuideRows[0] || {
              ...curGuide,
              paymentStatus: 'paid',
              paidAt: finalPaidAt,
              paymentMethod: finalMethod,
              receivedByUserId: finalOperatorId,
              receivedByUserName: finalOperatorName,
            };
          }

          const targetClientId = updatedInv?.clientId || updatedGuide?.clientId;
          const clientStatus = targetClientId
            ? await syncClientStatusInDb(tx, targetClientId, { req, reason: 'Baixa de Pagamento' })
            : null;

          return {
            forbidden: false as const,
            notFound: false as const,
            beforeInv: curInv,
            afterInv: updatedInv,
            beforeGuide: curGuide,
            afterGuide: updatedGuide,
            clientStatus,
          };
        });

      let txResult;
      try {
        txResult = await runSettlementTransaction();
      } catch (dbErr) {
        if (isPgStringTruncationError(dbErr)) {
          console.warn('Erro 22001 detectado na baixa de pagamento. Executando migração automática de schema e tentando novamente...');
          await ensureDatabaseTables();
          txResult = await runSettlementTransaction();
        } else {
          throw dbErr;
        }
      }

      if (txResult.forbidden) {
        return res.status(403).json({
          success: false,
          error: 'Acesso negado: seu usuário não possui permissão para dar baixa em cobranças de mensalidade.',
        });
      }
      if (txResult.notFound) {
        return res.status(404).json({
          success: false,
          error: 'Cobrança ou guia médica não localizada para registrar a baixa.',
        });
      }

      beforeInv = txResult.beforeInv;
      afterInv = txResult.afterInv;
      beforeGuide = txResult.beforeGuide;
      afterGuide = txResult.afterGuide;
      newClientStatus = txResult.clientStatus;
    } else {
      // Modo híbrido em memória (!db): executa a mesma lógica atômica em INITIAL_INVOICES e INITIAL_GUIDES
      let invIdx = requestedInvoiceId ? INITIAL_INVOICES.findIndex((i) => i.id === requestedInvoiceId) : -1;
      let guideIdx = requestedGuideId ? INITIAL_GUIDES.findIndex((g) => g.id === requestedGuideId) : -1;

      if (guideIdx < 0 && invIdx >= 0) {
        const inv = INITIAL_INVOICES[invIdx];
        guideIdx = INITIAL_GUIDES.findIndex((g) => g.id === inv.guideId || g.invoiceId === inv.id);
      }
      if (invIdx < 0 && guideIdx >= 0) {
        const g = INITIAL_GUIDES[guideIdx];
        invIdx = INITIAL_INVOICES.findIndex((i) => i.id === g.invoiceId || i.guideId === g.id);
      }

      if (guideIdx < 0 && guideSnapshot?.id) {
        const preGuide = {
          ...guideSnapshot,
          paymentStatus: guideSnapshot.paymentStatus === 'paid' ? ('pending' as const) : (guideSnapshot.paymentStatus || 'pending'),
          paidAt: undefined,
          receivedByUserId: undefined,
          receivedByUserName: undefined,
        };
        INITIAL_GUIDES.unshift(preGuide);
        guideIdx = 0;
      }

      if (invIdx < 0 && invoiceSnapshot?.id) {
        const preInv = {
          ...invoiceSnapshot,
          status: invoiceSnapshot.status === 'paid' ? ('pending' as const) : (invoiceSnapshot.status || 'pending'),
          paidAt: undefined,
          receivedByUserId: undefined,
          receivedByUserName: undefined,
        };
        INITIAL_INVOICES.unshift(preInv);
        invIdx = 0;
      }

      if (invIdx < 0 && guideIdx < 0) {
        return res.status(404).json({
          success: false,
          error: 'Cobrança ou guia médica não localizada para registrar a baixa.',
        });
      }

      const isGuideLinked = Boolean(guideIdx >= 0 || (invIdx >= 0 && INITIAL_INVOICES[invIdx].guideId) || requestedGuideId);
      if (!hasBillingSettle && !isGuideLinked) {
        return res.status(403).json({
          success: false,
          error: 'Acesso negado: seu usuário não possui permissão para dar baixa em cobranças de mensalidade.',
        });
      }

      if (invIdx >= 0) {
        beforeInv = { ...INITIAL_INVOICES[invIdx] };
        INITIAL_INVOICES[invIdx] = {
          ...INITIAL_INVOICES[invIdx],
          status: 'paid',
          paidAt: finalPaidAt,
          paymentMethod: finalMethod as any,
          receivedByUserId: finalOperatorId,
          receivedByUserName: finalOperatorName,
        };
        afterInv = INITIAL_INVOICES[invIdx];
      }

      if (guideIdx >= 0) {
        beforeGuide = { ...INITIAL_GUIDES[guideIdx] };
        INITIAL_GUIDES[guideIdx] = {
          ...INITIAL_GUIDES[guideIdx],
          paymentStatus: 'paid',
          paidAt: finalPaidAt,
          paymentMethod: finalMethod as any,
          receivedByUserId: finalOperatorId,
          receivedByUserName: finalOperatorName,
        };
        afterGuide = INITIAL_GUIDES[guideIdx];
      }

      const targetClientId = afterInv?.clientId || afterGuide?.clientId;
      if (targetClientId) {
        const clientIdx = INITIAL_CLIENTS.findIndex((c) => c.id === targetClientId);
        if (clientIdx >= 0) {
          const prevStatus = INITIAL_CLIENTS[clientIdx].status;
          const effectiveStatus = getEffectiveClientStatus(INITIAL_CLIENTS[clientIdx], INITIAL_INVOICES, getCurrentDateIsoBR());
          INITIAL_CLIENTS[clientIdx] = { ...INITIAL_CLIENTS[clientIdx], status: effectiveStatus };
          newClientStatus = effectiveStatus;
          if (prevStatus !== effectiveStatus) {
            await recordAuditLog(null, req, {
              module: 'clients',
              action: 'auto_status',
              entityId: INITIAL_CLIENTS[clientIdx].id,
              entityLabel: `${INITIAL_CLIENTS[clientIdx].name} (${INITIAL_CLIENTS[clientIdx].clientCode || 'S/N'})`,
              summary: `Atualização automática de status de ${INITIAL_CLIENTS[clientIdx].name}: ${prevStatus} → ${effectiveStatus} (Baixa de Pagamento)`,
              beforeData: { status: prevStatus },
              afterData: { status: effectiveStatus, origin: 'Baixa de Pagamento' },
            });
          }
        }
      }
    }

    // Construção de snapshot unificado rico para a trilha de auditoria (nunca nulo nem R$ 0.00)
    const realAmount = Number(afterInv?.totalAmount ?? afterGuide?.chargedAmount ?? beforeInv?.totalAmount ?? beforeGuide?.chargedAmount ?? 0);
    const clientName = afterInv?.clientName || afterGuide?.clientName || beforeInv?.clientName || beforeGuide?.clientName || '';
    const boletoCode = afterInv?.boletoCode || beforeInv?.boletoCode || '';
    const guideNumber = afterGuide?.guideNumber || beforeGuide?.guideNumber || '';

    const auditBefore = {
      ...(beforeInv || {}),
      ...(beforeGuide
        ? {
            guideNumber: beforeGuide.guideNumber,
            paymentStatus: beforeGuide.paymentStatus,
            patientName: beforeGuide.patientName,
            partnerName: beforeGuide.partnerName,
            chargedAmount: beforeGuide.chargedAmount,
          }
        : {}),
    };

    const auditAfter = {
      ...(afterInv || {}),
      ...(afterGuide
        ? {
            guideNumber: afterGuide.guideNumber,
            paymentStatus: afterGuide.paymentStatus,
            patientName: afterGuide.patientName,
            partnerName: afterGuide.partnerName,
            chargedAmount: afterGuide.chargedAmount,
          }
        : {}),
    };

    const entityLabelParts = [guideNumber, boletoCode, clientName].filter(Boolean);
    const entityLabel = entityLabelParts.join(' · ') || afterInv?.id || afterGuide?.id || requestedInvoiceId || requestedGuideId;
    const docSummary = guideNumber
      ? `da guia ${guideNumber}${boletoCode ? ` (${boletoCode})` : ''}`
      : `da fatura ${boletoCode || afterInv?.id || requestedInvoiceId}`;

    await recordAuditLog(db, req, {
      module: afterInv ? 'billing' : 'guides',
      action: 'settle',
      entityId: afterInv?.id || afterGuide?.id || requestedInvoiceId || requestedGuideId,
      entityLabel,
      summary: `Registrou baixa de pagamento (${finalMethod}) ${docSummary} - ${clientName} (R$ ${realAmount.toFixed(2)})`,
      beforeData: auditBefore,
      afterData: auditAfter,
    });

    return res.json({
      success: true,
      id: afterInv?.id || afterGuide?.id || requestedInvoiceId || requestedGuideId,
      invoice: afterInv,
      guide: afterGuide,
      paidAt: finalPaidAt,
      paymentMethod: finalMethod,
      receivedByUserId: finalOperatorId,
      receivedByUserName: finalOperatorName,
      clientStatus: newClientStatus,
    });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível registrar a baixa do pagamento.');
  }
}

app.post('/api/payments/settle', authenticateToken, async (req: Request, res: Response) => {
  return executeAtomicPaymentSettlement(req, res);
});

app.post('/api/invoices/:id/settle', authenticateToken, async (req: Request, res: Response) => {
  return executeAtomicPaymentSettlement(req, res, req.params.id);
});

// ---------------------------------------------------------------------------
// Consulta e Gestão de Logs de Auditoria (RBAC Granular + Limpeza DEV)
// ---------------------------------------------------------------------------

app.get('/api/audit-logs', authenticateToken, async (req: Request, res: Response) => {
  const authUser = (req as any).user as SessionTokenPayload | undefined;
  const db = getDb();

  let effectiveUser: { role: string; permissions?: UserPermissions } | undefined = authUser;
  if (authUser && authUser.userId && authUser.userId !== 'legacy_session') {
    if (db) {
      try {
        const rows = await db.select().from(usersTable).where(eq(usersTable.id, authUser.userId));
        if (rows[0]) {
          effectiveUser = {
            role: rows[0].role,
            permissions: (rows[0].permissions as UserPermissions) || authUser.permissions,
          };
        }
      } catch {
        // Fallback para token
      }
    } else {
      const memUser = INITIAL_USERS.find((u) => u.id === authUser.userId);
      if (memUser) {
        effectiveUser = { role: memUser.role, permissions: memUser.permissions };
      }
    }
  }

  if (!effectiveUser || !canViewAuditLogs(effectiveUser as any)) {
    return res.status(403).json({
      success: false,
      error: 'Acesso negado: seu usuário não possui permissão para visualizar os logs de auditoria.',
    });
  }

  const { module: modFilter, action: actionFilter, actorUserId, startDate, endDate, search, limit } = req.query as Record<string, string>;
  const maxRows = Math.min(2000, Math.max(1, parseInt(limit || '1000', 10) || 1000));

  try {
    let rows: AuditLog[] = [];
    if (db) {
      const raw = await db
        .select()
        .from(auditLogsTable)
        .orderBy(desc(auditLogsTable.createdAtIso))
        .limit(maxRows);
      rows = raw.map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        createdAtIso: r.createdAtIso instanceof Date ? r.createdAtIso.toISOString() : String(r.createdAtIso),
        actorUserId: r.actorUserId,
        actorName: r.actorName,
        actorUsername: r.actorUsername,
        actorRole: r.actorRole,
        module: r.module as AuditModule,
        action: r.action as AuditAction,
        entityId: r.entityId,
        entityLabel: r.entityLabel,
        summary: r.summary,
        ipAddress: r.ipAddress ?? null,
        userAgent: r.userAgent ?? null,
        beforeData: r.beforeData ?? null,
        afterData: r.afterData ?? null,
        changedFields: r.changedFields || [],
      }));
    } else {
      rows = [...IN_MEMORY_AUDIT_LOGS];
    }

    const cleanSearch = (search || '').trim().toLowerCase();
    const filtered = rows.filter((log) => {
      if (modFilter && modFilter !== 'all' && log.module !== modFilter) return false;
      if (actionFilter && actionFilter !== 'all' && log.action !== actionFilter) return false;
      if (actorUserId && actorUserId !== 'all' && log.actorUserId !== actorUserId) return false;

      if (startDate || endDate) {
        const isoDay = normalizeDateToIso(log.createdAt);
        if (startDate && isoDay < startDate) return false;
        if (endDate && isoDay > endDate) return false;
      }

      if (cleanSearch) {
        const hay = `${log.summary} ${log.entityLabel} ${log.entityId} ${log.actorName} ${log.actorUsername} ${log.ipAddress || ''} ${log.userAgent || ''}`.toLowerCase();
        if (!hay.includes(cleanSearch)) return false;
      }
      return true;
    });

    res.json({ success: true, logs: filtered, total: filtered.length });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível consultar os logs de auditoria.');
  }
});

app.delete('/api/audit-logs/prune', authenticateToken, async (req: Request, res: Response) => {
  const authUser = (req as any).user as SessionTokenPayload | undefined;
  const db = getDb();
  let effectiveRole: string | undefined = authUser?.role;
  if (authUser && authUser.userId && authUser.userId !== 'legacy_session') {
    if (db) {
      try {
        const rows = await db.select().from(usersTable).where(eq(usersTable.id, authUser.userId));
        if (rows[0]) effectiveRole = rows[0].role;
      } catch {
        // Fallback para token
      }
    } else {
      const memUser = INITIAL_USERS.find((u) => u.id === authUser.userId);
      if (memUser) effectiveRole = memUser.role;
    }
  }

  // Regra estrita: APENAS usuários com perfil DEV ('developer') podem limpar logs antigos
  if (!authUser || effectiveRole !== 'developer') {
    return res.status(403).json({
      success: false,
      error: 'Operação restrita exclusivamente ao perfil Programador (DEV).',
    });
  }

  const olderThanDays = Math.max(0, Number(req.body?.olderThanDays ?? 90));
  const cutoffDate = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000);
  const cutoffIso = cutoffDate.toISOString();

  try {
    let deletedCount = 0;
    if (db) {
      const deleted = await db
        .delete(auditLogsTable)
        .where(lt(auditLogsTable.createdAtIso, cutoffDate))
        .returning({ id: auditLogsTable.id });
      deletedCount = deleted.length;
    } else {
      const beforeLen = IN_MEMORY_AUDIT_LOGS.length;
      const kept = IN_MEMORY_AUDIT_LOGS.filter((l) => l.createdAtIso >= cutoffIso);
      deletedCount = beforeLen - kept.length;
      IN_MEMORY_AUDIT_LOGS.length = 0;
      IN_MEMORY_AUDIT_LOGS.push(...kept);
    }

    await recordAuditLog(db, req, {
      module: 'audit',
      action: 'prune',
      entityId: `prune_${Date.now()}`,
      entityLabel: `Limpeza > ${olderThanDays} dias`,
      summary: `Limpeza de auditoria executada por DEV: ${deletedCount} registro(s) anterior(es) a ${olderThanDays} dia(s) removido(s).`,
      beforeData: null,
      afterData: { deletedCount, olderThanDays, cutoffDate: getCurrentDateTimeBR() },
    });

    res.json({
      success: true,
      deletedCount,
      olderThanDays,
      message: `${deletedCount} registro(s) de auditoria antigo(s) removido(s) com sucesso.`,
    });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível limpar os logs antigos de auditoria.');
  }
});

// ---------------------------------------------------------------------------
// Rotas de Fechamento de Caixa Diário & Fechamento Geral (RBAC Granular)
// ---------------------------------------------------------------------------

async function resolveEffectiveSessionUser(
  db: ReturnType<typeof getDb>,
  authUser?: SessionTokenPayload
): Promise<{
  userId: string;
  name: string;
  username: string;
  role: string;
  permissions?: UserPermissions;
  active: boolean;
  notFound?: boolean;
} | null> {
  if (!authUser) return null;
  let effective: {
    userId: string;
    name: string;
    username: string;
    role: string;
    permissions?: UserPermissions;
    active: boolean;
    notFound?: boolean;
  } = {
    userId: authUser.userId,
    name: authUser.name,
    username: authUser.username,
    role: authUser.role,
    permissions: authUser.permissions,
    active: true,
    notFound: false,
  };
  if (authUser.userId && authUser.userId !== 'legacy_session') {
    if (db) {
      try {
        const rows = await db.select().from(usersTable).where(eq(usersTable.id, authUser.userId));
        if (rows[0]) {
          effective = {
            userId: rows[0].id,
            name: rows[0].name,
            username: rows[0].username,
            role: rows[0].role,
            permissions: (rows[0].permissions as UserPermissions) || authUser.permissions,
            active: rows[0].active !== false,
            notFound: false,
          };
        } else {
          effective = {
            ...effective,
            active: false,
            notFound: true,
          };
        }
      } catch {
        // Fallback para payload do token apenas em erro transitório de leitura
      }
    } else if (isProduction) {
      effective = {
        ...effective,
        active: false,
        notFound: true,
      };
    } else {
      const memUser = INITIAL_USERS.find((u) => u.id === authUser.userId);
      if (memUser) {
        effective = {
          userId: memUser.id,
          name: memUser.name,
          username: memUser.username,
          role: memUser.role,
          permissions: memUser.permissions,
          active: memUser.active !== false,
          notFound: false,
        };
      } else {
        effective = {
          ...effective,
          active: false,
          notFound: true,
        };
      }
    }
  }
  return effective;
}

app.get('/api/cash-closings', authenticateToken, async (req: Request, res: Response) => {
  const authUser = (req as any).user as SessionTokenPayload | undefined;
  const db = getDb();
  const effectiveUser = await resolveEffectiveSessionUser(db, authUser);

  const hasGeneralAccess = Boolean(effectiveUser && canViewCashClosingGeneral(effectiveUser as any));
  const hasOwnAccess = Boolean(
    effectiveUser &&
    (effectiveUser.role === 'developer' || effectiveUser.permissions?.billingSettle === true || hasGeneralAccess)
  );

  if (!effectiveUser || !hasOwnAccess) {
    return res.status(403).json({
      success: false,
      error: 'Acesso negado: seu usuário não possui permissão para consultar fechamento de caixa.',
    });
  }

  const { date, month, operatorUserId } = req.query as Record<string, string>;

  try {
    let rows: CashClosing[] = [];
    if (db) {
      const raw = await db
        .select()
        .from(cashClosingsTable)
        .orderBy(desc(cashClosingsTable.closingDate), desc(cashClosingsTable.closedAtIso));

      rows = raw.map((r) => ({
        id: r.id,
        closingDate: r.closingDate,
        closingDateBR: r.closingDateBR,
        operatorUserId: r.operatorUserId,
        operatorName: r.operatorName,
        operatorUsername: r.operatorUsername,
        totalAmount: Number(r.totalAmount || 0),
        transactionsCount: Number(r.transactionsCount || 0),
        totalPix: Number(r.totalPix || 0),
        totalCash: Number(r.totalCash || 0),
        totalCreditCard: Number(r.totalCreditCard || 0),
        totalBoleto: Number(r.totalBoleto || 0),
        invoicesTotal: Number(r.invoicesTotal || 0),
        guidesTotal: Number(r.guidesTotal || 0),
        invoicesCount: Number(r.invoicesCount || 0),
        guidesCount: Number(r.guidesCount || 0),
        notes: r.notes || '',
        closedAt: r.closedAt,
        closedAtIso: r.closedAtIso instanceof Date ? r.closedAtIso.toISOString() : String(r.closedAtIso),
        closedByUserId: r.closedByUserId,
        closedByUserName: r.closedByUserName,
        itemsSnapshot: Array.isArray(r.itemsSnapshot) ? r.itemsSnapshot : [],
      }));
    } else {
      rows = [...IN_MEMORY_CASH_CLOSINGS].sort((a, b) => {
        if (b.closingDate !== a.closingDate) return b.closingDate.localeCompare(a.closingDate);
        return b.closedAtIso.localeCompare(a.closedAtIso);
      });
    }

    const filtered = rows.filter((c) => {
      // Sem permissão geral, o operador enxerga EXCLUSIVAMENTE os próprios fechamentos
      if (!hasGeneralAccess && c.operatorUserId !== effectiveUser.userId) {
        return false;
      }
      if (hasGeneralAccess && operatorUserId && operatorUserId !== 'all' && c.operatorUserId !== operatorUserId) {
        return false;
      }
      if (date && c.closingDate !== date) return false;
      if (month && !c.closingDate.startsWith(month)) return false;
      return true;
    });

    res.json({ success: true, closings: filtered, hasGeneralAccess });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível consultar os fechamentos de caixa.');
  }
});

app.post('/api/cash-closings', authenticateToken, async (req: Request, res: Response) => {
  const authUser = (req as any).user as SessionTokenPayload | undefined;
  const db = getDb();
  const effectiveUser = await resolveEffectiveSessionUser(db, authUser);

  const hasGeneralAccess = Boolean(effectiveUser && canViewCashClosingGeneral(effectiveUser as any));
  const canCloseCash = Boolean(
    effectiveUser &&
    (effectiveUser.role === 'developer' || effectiveUser.permissions?.billingSettle === true || hasGeneralAccess)
  );

  if (!effectiveUser || !canCloseCash) {
    return res.status(403).json({
      success: false,
      error: 'Acesso negado: seu usuário não possui permissão para realizar fechamento de caixa.',
    });
  }

  const body = req.body || {};
  const closingDate = normalizeDateToIso(body.closingDate) || getCurrentDateIsoBR();
  const requestedOpId = body.operatorUserId ? String(body.operatorUserId) : effectiveUser.userId;

  if (!hasGeneralAccess && requestedOpId !== effectiveUser.userId) {
    return res.status(403).json({
      success: false,
      error: 'Acesso negado: você só pode fechar o seu próprio caixa diário.',
    });
  }

  let targetOperatorId = hasGeneralAccess ? requestedOpId : effectiveUser.userId;
  let targetOperatorName = String(body.operatorName || effectiveUser.name);
  let targetOperatorUsername = String(body.operatorUsername || effectiveUser.username);

  if (targetOperatorId === effectiveUser.userId) {
    targetOperatorName = effectiveUser.name;
    targetOperatorUsername = effectiveUser.username;
  } else if (db) {
    try {
      const opRows = await db.select().from(usersTable).where(eq(usersTable.id, targetOperatorId));
      if (opRows[0]) {
        targetOperatorName = opRows[0].name;
        targetOperatorUsername = opRows[0].username;
      }
    } catch {
      // Mantém valores enviados
    }
  } else {
    const memOp = INITIAL_USERS.find((u) => u.id === targetOperatorId);
    if (memOp) {
      targetOperatorName = memOp.name;
      targetOperatorUsername = memOp.username;
    }
  }

  const rawItems: CashReceiptItem[] = Array.isArray(body.itemsSnapshot) ? body.itemsSnapshot : [];
  const breakdown = computeCashClosingBreakdown(rawItems);
  const nowDate = new Date();
  const closedAt = getCurrentDateTimeBR();
  const closedAtIso = nowDate.toISOString();
  const closingId = `cc_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const closingDateBR = formatDateBR(closingDate);

  const newClosing: CashClosing = {
    id: closingId,
    closingDate,
    closingDateBR,
    operatorUserId: targetOperatorId,
    operatorName: targetOperatorName,
    operatorUsername: targetOperatorUsername,
    ...breakdown,
    notes: body.notes ? String(body.notes) : '',
    closedAt,
    closedAtIso,
    closedByUserId: effectiveUser.userId,
    closedByUserName: effectiveUser.name,
    itemsSnapshot: rawItems,
  };

  try {
    if (db) {
      await db.insert(cashClosingsTable).values({
        id: newClosing.id,
        closingDate: newClosing.closingDate,
        closingDateBR: newClosing.closingDateBR,
        operatorUserId: newClosing.operatorUserId,
        operatorName: newClosing.operatorName,
        operatorUsername: newClosing.operatorUsername,
        totalAmount: newClosing.totalAmount,
        transactionsCount: newClosing.transactionsCount,
        totalPix: newClosing.totalPix,
        totalCash: newClosing.totalCash,
        totalCreditCard: newClosing.totalCreditCard,
        totalBoleto: newClosing.totalBoleto,
        invoicesTotal: newClosing.invoicesTotal,
        guidesTotal: newClosing.guidesTotal,
        invoicesCount: newClosing.invoicesCount,
        guidesCount: newClosing.guidesCount,
        notes: newClosing.notes || '',
        closedAt: newClosing.closedAt,
        closedAtIso: nowDate,
        closedByUserId: newClosing.closedByUserId,
        closedByUserName: newClosing.closedByUserName,
        itemsSnapshot: newClosing.itemsSnapshot,
      });
    } else {
      IN_MEMORY_CASH_CLOSINGS.unshift(newClosing);
    }

    await recordAuditLog(db, req, {
      module: 'billing',
      action: 'create',
      entityId: newClosing.id,
      entityLabel: `Caixa ${newClosing.closingDateBR} · ${newClosing.operatorName}`,
      summary: `Registrou fechamento de caixa diário (${newClosing.closingDateBR}) de ${newClosing.operatorName}: ${newClosing.transactionsCount} recebimento(s), total R$ ${newClosing.totalAmount.toFixed(2)}`,
      beforeData: null,
      afterData: {
        id: newClosing.id,
        closingDate: newClosing.closingDateBR,
        operatorName: newClosing.operatorName,
        totalAmount: newClosing.totalAmount,
        transactionsCount: newClosing.transactionsCount,
        totalPix: newClosing.totalPix,
        totalCash: newClosing.totalCash,
        totalCreditCard: newClosing.totalCreditCard,
        totalBoleto: newClosing.totalBoleto,
      },
    });

    res.status(201).json({ success: true, closing: newClosing });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível registrar o fechamento de caixa.');
  }
});

// ---------------------------------------------------------------------------
// Portal Externo de Consulta para Parceiros (Mínimo Privilégio / LGPD)
// ---------------------------------------------------------------------------

const PARTNER_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const PARTNER_LOGIN_MAX_FAILS = 5;
const PARTNER_LOOKUP_WINDOW_MS = 60 * 1000;
const PARTNER_LOOKUP_MAX_REQUESTS = 20;

const partnerLoginAttempts = new Map<string, { count: number; firstAttempt: number; lockUntil?: number }>();
const partnerLookupRateTracker = new Map<string, { count: number; windowStart: number }>();

function getPartnerClientIp(req: Request): string {
  return String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

function validateExactPartnerLookupTerm(rawTerm: unknown): { ok: true; term: string } | { ok: false; error: string } {
  if (typeof rawTerm !== 'string') {
    return { ok: false, error: 'Informe o nome completo, CPF completo ou número da carteirinha.' };
  }
  const term = rawTerm.trim().replace(/\s+/g, ' ');
  if (!term) {
    return { ok: false, error: 'Informe o nome completo, CPF completo ou número da carteirinha.' };
  }
  if (term.length > 140) {
    return { ok: false, error: 'O termo informado excede o limite permitido.' };
  }

  const hasLetters = /[a-zA-ZÀ-ÿ]/.test(term);
  const hasDigits = /\d/.test(term);
  const digitsOnly = term.replace(/\D/g, '');
  const alnumOnly = term.replace(/[^A-Za-z0-9]/g, '');

  if (hasLetters && !hasDigits) {
    const words = term.split(/\s+/).filter(Boolean);
    if (words.length < 2 || term.length < 5) {
      return {
        ok: false,
        error: 'Para consulta por nome, informe o nome completo do beneficiário (nome e sobrenome).',
      };
    }
    return { ok: true, term };
  }

  if (!hasLetters && hasDigits) {
    if (digitsOnly.length === 11) {
      return { ok: true, term };
    }
    if (digitsOnly.length >= 12) {
      return { ok: true, term };
    }
    return {
      ok: false,
      error: 'Informe o CPF completo (11 dígitos) ou o número completo da carteirinha.',
    };
  }

  if (hasLetters && hasDigits) {
    if (alnumOnly.length < 4) {
      return {
        ok: false,
        error: 'Informe o número completo da carteirinha para realizar a consulta.',
      };
    }
    return { ok: true, term };
  }

  return { ok: false, error: 'Informe um nome completo, CPF completo ou número de carteirinha válido.' };
}

async function resolveAuthenticatedPartnerSession(
  req: Request
): Promise<
  | { ok: true; session: PartnerSessionTokenPayload; partnerName: string; partnerUsername: string }
  | { ok: false; status: number; error: string }
> {
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return { ok: false, status: 401, error: 'Sessão de parceiro não autenticada.' };
  }
  const verification = verifyPartnerSessionToken(token);
  if (!verification.valid || !verification.payload) {
    return {
      ok: false,
      status: 401,
      error: verification.error || 'Sessão expirada ou inválida. Faça login novamente.',
    };
  }
  const payload = verification.payload;

  const lookupPool = getPartnerLookupPool();
  if (!lookupPool) {
    return { ok: false, status: 503, error: 'Serviço de consulta indisponível no momento.' };
  }

  const authCheck = await lookupPool.query(
    'SELECT partner_id, partner_name, portal_username, active, portal_access_enabled FROM public.autenticar_parceiro_portal($1)',
    [payload.username]
  );
  const row = authCheck.rows[0];
  if (!row || row.partner_id !== payload.partnerId || row.active !== true || row.portal_access_enabled !== true) {
    return { ok: false, status: 401, error: 'Acesso do parceiro revogado ou inativo. Faça login novamente.' };
  }

  return {
    ok: true,
    session: payload,
    partnerName: String(row.partner_name || payload.partnerName),
    partnerUsername: String(row.portal_username || payload.username),
  };
}

app.get('/api/partner-portal/config', async (_req: Request, res: Response) => {
  try {
    const branding = await getResolvedBranding();
    return res.json({
      systemName: branding.systemName,
      shortName: branding.shortName,
      hasCustomIcon: branding.hasCustomIcon,
      iconUrl: branding.hasCustomIcon ? `/api/brand/icon/icon-192.png?v=${encodeURIComponent(branding.version)}` : '/icon.svg',
      version: branding.version,
    });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível carregar as informações do portal.');
  }
});

app.post('/api/partner-portal/login', async (req: Request, res: Response) => {
  try {
    const rawUsername = normalizePartnerPortalUsername(req.body?.username);
    const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!rawUsername || !rawPassword) {
      return res.status(400).json({ error: 'Informe o login do parceiro e a senha.' });
    }

    const clientIp = getPartnerClientIp(req);
    const attemptKey = `${clientIp}:${rawUsername}`;
    const now = Date.now();
    const record = partnerLoginAttempts.get(attemptKey);

    if (record?.lockUntil && record.lockUntil > now) {
      const retryAfterSeconds = Math.ceil((record.lockUntil - now) / 1000);
      return res.status(429).json({
        error: 'Muitas tentativas de acesso incorretas. Aguarde antes de tentar novamente.',
        retryAfterSeconds,
      });
    }

    const lookupPool = getPartnerLookupPool();
    if (!lookupPool) {
      return res.status(503).json({
        error: 'Serviço de consulta indisponível no momento. Tente novamente em instantes.',
      });
    }

    const result = await lookupPool.query(
      'SELECT partner_id, partner_name, portal_username, portal_password_hash, active, portal_access_enabled FROM public.autenticar_parceiro_portal($1)',
      [rawUsername]
    );
    const partnerRow = result.rows[0];
    const hasValidAccount =
      Boolean(partnerRow) &&
      partnerRow.active === true &&
      partnerRow.portal_access_enabled === true &&
      typeof partnerRow.portal_password_hash === 'string' &&
      partnerRow.portal_password_hash.length > 0;
    const passwordMatches = hasValidAccount
      ? await verifyPassword(rawPassword, partnerRow.portal_password_hash)
      : false;

    if (!passwordMatches) {
      const current =
        record && now - record.firstAttempt < PARTNER_LOGIN_WINDOW_MS
          ? { ...record, count: record.count + 1 }
          : { count: 1, firstAttempt: now };
      if (current.count >= PARTNER_LOGIN_MAX_FAILS) {
        current.lockUntil = now + PARTNER_LOGIN_WINDOW_MS;
      }
      partnerLoginAttempts.set(attemptKey, current);
      if (partnerLoginAttempts.size > 2000) {
        partnerLoginAttempts.clear();
      }
      return res.status(401).json({ error: 'Login ou senha inválidos.' });
    }

    partnerLoginAttempts.delete(attemptKey);

    const partnerInfo = {
      id: String(partnerRow.partner_id),
      name: String(partnerRow.partner_name),
      username: String(partnerRow.portal_username),
    };

    const token = createPartnerSessionToken(partnerInfo);

    return res.json({
      token,
      partner: partnerInfo,
    });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível validar o acesso do parceiro.');
  }
});

app.get('/api/partner-portal/me', async (req: Request, res: Response) => {
  try {
    const auth = await resolveAuthenticatedPartnerSession(req);
    if (!auth.ok) {
      return res.status(auth.status).json({ error: auth.error });
    }
    return res.json({
      id: auth.session.partnerId,
      name: auth.partnerName,
      username: auth.partnerUsername,
    });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível verificar a sessão do parceiro.');
  }
});

app.post('/api/partner-portal/lookup', async (req: Request, res: Response) => {
  try {
    const auth = await resolveAuthenticatedPartnerSession(req);
    if (!auth.ok) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const clientIp = getPartnerClientIp(req);
    const rateKey = `${auth.session.partnerId}:${clientIp}`;
    const now = Date.now();
    const rateEntry = partnerLookupRateTracker.get(rateKey);
    if (rateEntry && now - rateEntry.windowStart < PARTNER_LOOKUP_WINDOW_MS) {
      if (rateEntry.count >= PARTNER_LOOKUP_MAX_REQUESTS) {
        const retryAfterSeconds = Math.max(1, Math.ceil((PARTNER_LOOKUP_WINDOW_MS - (now - rateEntry.windowStart)) / 1000));
        return res.status(429).json({
          error: 'Limite de consultas por minuto atingido. Aguarde alguns segundos e tente novamente.',
          retryAfterSeconds,
        });
      }
      rateEntry.count += 1;
      partnerLookupRateTracker.set(rateKey, rateEntry);
    } else {
      partnerLookupRateTracker.set(rateKey, { count: 1, windowStart: now });
      if (partnerLookupRateTracker.size > 2000) {
        partnerLookupRateTracker.clear();
      }
    }

    const validation = validateExactPartnerLookupTerm(req.body?.term);
    if (!validation.ok) {
      return res.status(400).json({ error: validation.error });
    }

    const lookupPool = getPartnerLookupPool();
    if (!lookupPool) {
      return res.status(503).json({ error: 'Serviço de consulta indisponível no momento.' });
    }

    const result = await lookupPool.query(
      'SELECT beneficiary_name, beneficiary_type, benefit_status FROM public.consultar_status_beneficiario($1)',
      [validation.term]
    );
    const checkedAt = getCurrentDateTimeBR();
    const row = result.rows[0];

    if (!row) {
      return res.json({
        found: false,
        checkedAt,
      });
    }

    const benefitStatus =
      row.benefit_status === 'active' || row.benefit_status === 'blocked'
        ? row.benefit_status
        : 'suspended_cancelled';

    return res.json({
      found: true,
      beneficiaryName: String(row.beneficiary_name || ''),
      beneficiaryType: row.beneficiary_type === 'Dependente' ? 'Dependente' : 'Titular',
      status: benefitStatus,
      checkedAt,
    });
  } catch (err) {
    return sendSafeError(res, 500, err, 'Não foi possível concluir a consulta no momento.');
  }
});

// ---------------------------------------------------------------------------
// Scripts SQL para Supabase SQL Editor (RLS e Role Somente Leitura de Parceiros)
// ---------------------------------------------------------------------------

app.get('/api/rls-script', authenticateToken, requireDeveloperOnly, (_req: Request, res: Response) => {
  try {
    const scriptPath = path.resolve(process.cwd(), 'supabase-rls-hardening.sql');
    if (fs.existsSync(scriptPath)) {
      const content = fs.readFileSync(scriptPath, 'utf-8');
      return res.type('text/plain').send(content);
    }
    return res.status(404).send('-- Script não encontrado.');
  } catch (err: any) {
    console.error('[RLS Script Error]:', err?.message || err);
    return res.status(500).send('-- Erro ao carregar script.');
  }
});

app.get('/api/partner-lookup-script', authenticateToken, requireDeveloperOnly, (_req: Request, res: Response) => {
  try {
    const scriptPath = path.resolve(process.cwd(), 'supabase-partner-lookup-role.sql');
    if (fs.existsSync(scriptPath)) {
      const content = fs.readFileSync(scriptPath, 'utf-8');
      return res.type('text/plain').send(content);
    }
    return res.status(404).send('-- Script de consulta externa não encontrado.');
  } catch (err: any) {
    console.error('[Partner Lookup Script Error]:', err?.message || err);
    return res.status(500).send('-- Erro ao carregar script.');
  }
});

// ---------------------------------------------------------------------------
// Integração Vite / Servir Frontend
// ---------------------------------------------------------------------------

async function startServer() {
  const httpServer = http.createServer(app);
  const distPath = path.resolve(__dirname, 'dist');
  const distIndexPath = path.resolve(distPath, 'index.html');
  const isCompiledServer = path.basename(__filename) === 'server.js';
  const shouldServeCompiledDist = isProduction || (isCompiledServer && fs.existsSync(distIndexPath));

  if (!shouldServeCompiledDist) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        ...(process.env.DISABLE_HMR === 'true' ? { watch: null } : {}),
      },
      appType: 'custom',
    });
    app.use(vite.middlewares);
    app.get('*', async (req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: 'Rota não encontrada.' });
      }
      if (req.path !== '/' && req.path !== '/index.html' && req.path.includes('.')) {
        return next();
      }
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const rawHtml = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const branding = await getResolvedBranding();
        const isPartnerPortal = isPartnerPortalHostRequest(req) || isPartnerPortalPathRequest(req);
        const brandedHtml = injectBrandingIntoHtml(transformed, branding, isPartnerPortal);
        res
          .status(200)
          .set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' })
          .end(brandedHtml);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  } else {
    let cachedDistHtml: string | null = null;

    app.use(express.static(distPath, { index: false }));
    app.get('*', async (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: 'Rota não encontrada.' });
      }
      try {
        if (!cachedDistHtml && fs.existsSync(distIndexPath)) {
          cachedDistHtml = fs.readFileSync(distIndexPath, 'utf-8');
        }
        if (!cachedDistHtml) {
          return res.status(404).send('Aplicação não compilada.');
        }
        const branding = await getResolvedBranding();
        const isPartnerPortal = isPartnerPortalHostRequest(req) || isPartnerPortalPathRequest(req);
        const brandedHtml = injectBrandingIntoHtml(cachedDistHtml, branding, isPartnerPortal);
        res
          .status(200)
          .set({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' })
          .send(brandedHtml);
      } catch (err) {
        return sendSafeError(res, 500, err, 'Falha ao carregar interface.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 Servidor ativo em http://localhost:${PORT}`);
  });
}

startServer();
