import crypto from 'crypto';
import { User, UserRole, UserPermissions } from '../types';

/**
 * Módulo de Criptografia, Tokens de Sessão e Segurança em Nível de Aplicação
 *
 * Em conformidade com OWASP Top 10:
 * - A01: Broken Access Control (Tokens HMAC-SHA256 assinados com verificação em tempo constante)
 * - A02: Cryptographic Failures (scrypt salgado com chaves de 64 bytes e timingSafeEqual)
 * - A03: Injection & XSS (Sanitização recursiva de payloads, eliminação de scripts e neutralização de tags maliciosas)
 */

const KEY_LENGTH = 64; // Tamanho da chave derivada para senhas (bytes)
const SALT_LENGTH = 16; // Tamanho do salt único por usuário (bytes)

// Chave secreta de assinatura de tokens de sessão (persiste em memória durante execução ou via env)
const SESSION_SECRET = process.env.APP_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
// Chave secreta exclusiva e isolada para sessões do Portal Externo de Parceiros
const PARTNER_PORTAL_SESSION_SECRET =
  process.env.PARTNER_PORTAL_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const DEFAULT_TOKEN_LIFETIME_MS = 24 * 60 * 60 * 1000; // 24 horas
const DEFAULT_PARTNER_TOKEN_LIFETIME_MS = 12 * 60 * 60 * 1000; // 12 horas

export interface SessionTokenPayload {
  tokenType?: 'admin_app';
  userId: string;
  name: string;
  username: string;
  role: UserRole;
  permissions: UserPermissions;
  issuedAt: number;
  expiresAt: number;
}

export interface PartnerSessionTokenPayload {
  tokenType: 'partner_portal';
  partnerId: string;
  partnerName: string;
  username: string;
  issuedAt: number;
  expiresAt: number;
}

/**
 * Cria um token de sessão assinado criptograficamente (HMAC-SHA256).
 * Formato: base64url(payload).base64url(signature)
 */
export function createSessionToken(
  user: User,
  expiresInMs: number = DEFAULT_TOKEN_LIFETIME_MS
): string {
  const now = Date.now();
  const payload: SessionTokenPayload = {
    userId: user.id,
    name: user.name,
    username: user.username,
    role: user.role,
    permissions: user.permissions,
    issuedAt: now,
    expiresAt: now + expiresInMs,
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  return `${payloadB64}.${signature}`;
}

/**
 * Valida a integridade, assinatura e expiração de um token de sessão.
 */
export function verifySessionToken(token: string): {
  valid: boolean;
  payload?: SessionTokenPayload;
  error?: string;
} {
  if (!token || typeof token !== 'string') {
    return { valid: false, error: 'Token ausente ou inválido.' };
  }

  const parts = token.trim().split('.');
  if (parts.length !== 2) {
    return { valid: false, error: 'Formato de token malformado.' };
  }

  const [payloadB64, signature] = parts;

  try {
    const expectedSig = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(payloadB64)
      .digest('base64url');

    // Comparação em tempo constante contra timing attacks
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSig);

    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return { valid: false, error: 'Assinatura criptográfica do token inválida.' };
    }

    const payload: SessionTokenPayload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf-8')
    );

    if ((payload as any).tokenType === 'partner_portal') {
      return { valid: false, error: 'Token de parceiro não autorizado nesta área.' };
    }

    if (!payload.expiresAt || Date.now() > payload.expiresAt) {
      return { valid: false, error: 'Sessão expirada. Faça login novamente.' };
    }

    return { valid: true, payload };
  } catch (err: any) {
    return { valid: false, error: 'Falha ao decodificar token de sessão.' };
  }
}

/**
 * Cria token assinado exclusivamente para sessões do Portal Externo de Parceiros.
 */
export function createPartnerSessionToken(
  partner: { id: string; name: string; username: string },
  expiresInMs: number = DEFAULT_PARTNER_TOKEN_LIFETIME_MS
): string {
  const now = Date.now();
  const payload: PartnerSessionTokenPayload = {
    tokenType: 'partner_portal',
    partnerId: partner.id,
    partnerName: partner.name,
    username: partner.username,
    issuedAt: now,
    expiresAt: now + expiresInMs,
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', PARTNER_PORTAL_SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  return `${payloadB64}.${signature}`;
}

/**
 * Valida a assinatura e expiração de um token exclusivo do Portal Externo de Parceiros.
 */
export function verifyPartnerSessionToken(token: string): {
  valid: boolean;
  payload?: PartnerSessionTokenPayload;
  error?: string;
} {
  if (!token || typeof token !== 'string') {
    return { valid: false, error: 'Sessão de parceiro ausente.' };
  }

  const parts = token.trim().split('.');
  if (parts.length !== 2) {
    return { valid: false, error: 'Token de parceiro malformado.' };
  }

  const [payloadB64, signature] = parts;
  try {
    const expectedSig = crypto
      .createHmac('sha256', PARTNER_PORTAL_SESSION_SECRET)
      .update(payloadB64)
      .digest('base64url');

    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedSig);

    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return { valid: false, error: 'Assinatura do token de parceiro inválida.' };
    }

    const payload: PartnerSessionTokenPayload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf-8')
    );

    if (payload.tokenType !== 'partner_portal' || !payload.partnerId || !payload.username) {
      return { valid: false, error: 'Escopo de token inválido para o portal de parceiros.' };
    }

    if (!payload.expiresAt || Date.now() > payload.expiresAt) {
      return { valid: false, error: 'Sessão expirada. Faça login novamente.' };
    }

    return { valid: true, payload };
  } catch {
    return { valid: false, error: 'Falha ao validar sessão do parceiro.' };
  }
}

/**
 * Sanitiza strings removendo tags HTML perigosas, scripts e atributos executáveis (OWASP A03 / Anti-XSS).
 */
export function sanitizeString(val: string): string {
  if (typeof val !== 'string') return val;

  let cleaned = val;

  // 1. Remove tags executáveis inteiras e blocos de script
  cleaned = cleaned.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  cleaned = cleaned.replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '');
  cleaned = cleaned.replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, '');
  cleaned = cleaned.replace(/<embed\b[^<]*(?:(?!<\/embed>)<[^<]*)*<\/embed>/gi, '');

  // 2. Remove tags de estilo ou link maliciosas
  cleaned = cleaned.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');
  cleaned = cleaned.replace(/<link\b[^>]*>/gi, '');

  // 3. Neutraliza protocolos perigosos em atributos
  cleaned = cleaned.replace(/javascript\s*:/gi, 'blocked:');
  cleaned = cleaned.replace(/vbscript\s*:/gi, 'blocked:');
  cleaned = cleaned.replace(/data\s*:\s*text\/html/gi, 'blocked:');

  // 4. Remove event handlers HTML (ex: onerror=, onclick=, onload=, onmouseover=)
  cleaned = cleaned.replace(/\bon[a-z]+\s*=\s*(?:'[^']*'|"[^"]*"|[^\s>]+)/gi, '');

  // 5. Remove tags HTML residuais não permitidas mantendo texto limpo
  cleaned = cleaned.replace(/<\/?[a-z0-9_-]+(?:\s+[^>]*?)?>/gi, '');

  // 6. Remove caracteres de controle de terminal invisíveis (exceto quebras de linha e tabulação padrão)
  cleaned = cleaned.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

  return cleaned.trim();
}

/**
 * Sanitiza recursivamente objetos e arrays contra injeção e prototype pollution.
 */
export function sanitizeInput<T>(input: T): T {
  if (input === null || input === undefined) return input;

  if (typeof input === 'string') {
    return sanitizeString(input) as unknown as T;
  }

  if (Array.isArray(input)) {
    return input.map((item) => sanitizeInput(item)) as unknown as T;
  }

  if (typeof input === 'object') {
    const sanitizedObj: Record<string, any> = {};
    for (const key of Object.keys(input)) {
      // Proteção contra Prototype Pollution
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
        continue;
      }
      sanitizedObj[key] = sanitizeInput((input as Record<string, any>)[key]);
    }
    return sanitizedObj as T;
  }

  return input;
}

/**
 * Gera um hash criptográfico seguro salgado para a senha fornecida.
 * Formato retornado: <salt_hex>:<hash_hex>
 */
export async function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(SALT_LENGTH);
    crypto.scrypt(password, salt, KEY_LENGTH, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt.toString('hex')}:${derivedKey.toString('hex')}`);
    });
  });
}

/**
 * Verifica se a senha em texto puro corresponde ao hash armazenado.
 * Suporta migração transparente de senhas legadas em texto puro.
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (!password || !storedHash) return false;

  // Suporte a senhas legadas que ainda não foram criptografadas
  if (!storedHash.includes(':')) {
    return password === storedHash;
  }

  const parts = storedHash.split(':');
  if (parts.length !== 2) {
    return password === storedHash;
  }

  const [saltHex, keyHex] = parts;
  if (!saltHex || !keyHex) return false;

  return new Promise((resolve) => {
    try {
      const salt = Buffer.from(saltHex, 'hex');
      const expectedKey = Buffer.from(keyHex, 'hex');

      crypto.scrypt(password, salt, KEY_LENGTH, (err, derivedKey) => {
        if (err) return resolve(false);
        try {
          // Comparação em tempo constante contra timing attacks
          const match = crypto.timingSafeEqual(expectedKey, derivedKey);
          resolve(match);
        } catch {
          resolve(false);
        }
      });
    } catch {
      resolve(false);
    }
  });
}

/**
 * Verifica se a string já está no formato de hash criptográfico seguro (salt:hash).
 */
export function isHashedPassword(value: string): boolean {
  if (!value || typeof value !== 'string') return false;
  const parts = value.split(':');
  if (parts.length !== 2) return false;
  const [salt, key] = parts;
  const hexRegex = /^[0-9a-f]+$/i;
  return (
    salt.length === SALT_LENGTH * 2 &&
    key.length === KEY_LENGTH * 2 &&
    hexRegex.test(salt) &&
    hexRegex.test(key)
  );
}

/**
 * Remove permanentemente a senha de objetos de usuário antes de trafegar pela API.
 */
export function sanitizeUser<T extends Record<string, any>>(user: T): Omit<T, 'password'> {
  if (!user || typeof user !== 'object') return user;
  const { password: _, ...safeUser } = user;
  return safeUser;
}

/**
 * Remove senhas de uma lista de usuários.
 */
export function sanitizeUsers<T extends Record<string, any>>(users: T[]): Omit<T, 'password'>[] {
  if (!Array.isArray(users)) return [];
  return users.map((u) => sanitizeUser(u));
}

/**
 * Remove hash/senha do portal de parceiros antes de responder à API,
 * preservando apenas o indicador booleano hasPortalPassword.
 */
export function sanitizePartner<T extends Record<string, any>>(
  partner: T
): Omit<T, 'portalPasswordHash' | 'portalPassword'> & { hasPortalPassword: boolean } {
  if (!partner || typeof partner !== 'object') {
    return partner as any;
  }
  const { portalPasswordHash, portalPassword, ...rest } = partner;
  return {
    ...rest,
    portalAccessEnabled: Boolean(rest.portalAccessEnabled),
    portalUsername: typeof rest.portalUsername === 'string' ? rest.portalUsername : '',
    hasPortalPassword: Boolean(portalPasswordHash || rest.hasPortalPassword),
  } as Omit<T, 'portalPasswordHash' | 'portalPassword'> & { hasPortalPassword: boolean };
}

export function sanitizePartners<T extends Record<string, any>>(
  partners: T[]
): Array<Omit<T, 'portalPasswordHash' | 'portalPassword'> & { hasPortalPassword: boolean }> {
  if (!Array.isArray(partners)) return [];
  return partners.map((p) => sanitizePartner(p));
}
