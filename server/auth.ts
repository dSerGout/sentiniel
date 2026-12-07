import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Request } from 'express';

const DATA_DIR = path.join(process.cwd(), 'data');
const AUTH_FILE = path.join(DATA_DIR, 'panel-auth.json');

const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,32}$/;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const CHALLENGE_TTL_MS = 2 * 60 * 1000; // 2 minutes
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes
const AUTOBAN_THRESHOLD = 8;

const DUMMY_SALT = '0123456789abcdef0123456789abcdef';
const DUMMY_HASH = hashWithScrypt('__dummy_timing_constant__', DUMMY_SALT);

// Ephemeral fallback secret per process if PANEL_SESSION_SECRET is not injected
const SESSION_SECRET =
  process.env.PANEL_SESSION_SECRET && process.env.PANEL_SESSION_SECRET.length >= 32
    ? process.env.PANEL_SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

interface StoredAuthRecord {
  username: string;
  passwordHash: string; // scrypt$<saltHex>$<hashHex>
  updatedAt: number;
  changedViaPanel?: boolean;
}

interface ActiveSession {
  jti: string;
  username: string;
  ip: string;
  uaHash: string;
  createdAt: number;
  expiresAt: number;
}

interface AuthChallenge {
  id: string;
  nonce: string;
  ip: string;
  issuedAt: number;
  expiresAt: number;
}

interface IpLockState {
  failures: number;
  firstFailureAt: number;
  lockedUntil: number;
}

const activeSessions = new Map<string, ActiveSession>();
const activeChallenges = new Map<string, AuthChallenge>();
const ipFailureMap = new Map<string, IpLockState>();

let cachedCredential: StoredAuthRecord | null = null;
let autoBanCallback: ((ip: string, reason: string) => void) | null = null;

export function registerAuthAutoBanHandler(cb: (ip: string, reason: string) => void): void {
  autoBanCallback = cb;
}

function hashWithScrypt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, saltHex, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
}

export function createPasswordHash(password: string): string {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = hashWithScrypt(password, saltHex);
  return `scrypt$${saltHex}$${hashHex}`;
}

export function verifyPasswordHash(password: string, encodedHash: string): boolean {
  const parts = encodedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    // Run dummy scrypt to normalize timing
    hashWithScrypt(password, DUMMY_SALT);
    return false;
  }
  const [, saltHex, expectedHex] = parts;
  if (!saltHex || !expectedHex) {
    hashWithScrypt(password, DUMMY_SALT);
    return false;
  }
  const derivedHex = hashWithScrypt(password, saltHex);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const derivedBuf = Buffer.from(derivedHex, 'hex');
  if (expectedBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, derivedBuf);
}

function readPersistedAuth(): StoredAuthRecord | null {
  try {
    if (!fs.existsSync(AUTH_FILE)) return null;
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as StoredAuthRecord;
    if (
      parsed &&
      typeof parsed.username === 'string' &&
      USERNAME_REGEX.test(parsed.username) &&
      typeof parsed.passwordHash === 'string' &&
      parsed.passwordHash.startsWith('scrypt$')
    ) {
      return parsed;
    }
  } catch {
    // ignore malformed file
  }
  return null;
}

function writePersistedAuth(record: StoredAuthRecord): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
  fs.writeFileSync(AUTH_FILE, JSON.stringify(record, null, 2), { encoding: 'utf8', mode: 0o600 });
  try {
    fs.chmodSync(AUTH_FILE, 0o600);
  } catch {
    // ignore chmod error on unsupported fs
  }
}

function loadCredential(): StoredAuthRecord | null {
  if (cachedCredential) return cachedCredential;

  const persisted = readPersistedAuth();
  if (persisted?.changedViaPanel) {
    cachedCredential = persisted;
    return cachedCredential;
  }

  const envUser = (process.env.PANEL_ADMIN_USER || 'admin').trim();
  const envHash = process.env.PANEL_ADMIN_PASSWORD_HASH?.trim();
  const envPlain = process.env.PANEL_ADMIN_PASSWORD;

  if (envHash && envHash.startsWith('scrypt$') && USERNAME_REGEX.test(envUser)) {
    cachedCredential = {
      username: envUser,
      passwordHash: envHash,
      updatedAt: Date.now(),
    };
    return cachedCredential;
  }

  if (envPlain && envPlain.length >= 6 && USERNAME_REGEX.test(envUser)) {
    cachedCredential = {
      username: envUser,
      passwordHash: createPasswordHash(envPlain),
      updatedAt: Date.now(),
    };
    return cachedCredential;
  }

  if (persisted) {
    cachedCredential = persisted;
    return cachedCredential;
  }

  return null;
}

export function isSetupRequired(): boolean {
  return loadCredential() === null;
}

export function validateUsername(username: unknown): string | null {
  if (typeof username !== 'string') return null;
  const trimmed = username.trim();
  if (!USERNAME_REGEX.test(trimmed)) return null;
  return trimmed;
}

export function validatePasswordStrength(password: unknown): { valid: boolean; reason?: string } {
  if (typeof password !== 'string') {
    return { valid: false, reason: 'Пароль должен быть строкой / Password must be a string' };
  }
  if (password.length < 10 || password.length > 128) {
    return {
      valid: false,
      reason: 'Длина пароля должна быть от 10 до 128 символов / Password must be 10–128 characters',
    };
  }
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?~`]/.test(password)) {
    return {
      valid: false,
      reason:
        'Пароль должен содержать заглавные и строчные буквы, а также цифру или спецсимвол / Password must include upper, lower, and a digit or symbol',
    };
  }
  return { valid: true };
}

export function getClientIp(req: Request): string {
  const rawIp =
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    '127.0.0.1';
  return rawIp.replace(/^::ffff:/, '');
}

function hashUserAgent(req: Request): string {
  const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : 'unknown';
  return crypto.createHash('sha256').update(ua).digest('hex').slice(0, 16);
}

export function setupInitialAdmin(
  username: unknown,
  password: unknown
): { success: boolean; error?: string; username?: string } {
  if (!isSetupRequired()) {
    return { success: false, error: 'Панель уже инициализирована / Panel is already initialized' };
  }

  const validUser = validateUsername(username);
  if (!validUser) {
    return {
      success: false,
      error: 'Логин: 3–32 символа (латиница, цифры, ., _, -) / Username must be 3-32 valid chars',
    };
  }

  const pwCheck = validatePasswordStrength(password);
  if (!pwCheck.valid) {
    return { success: false, error: pwCheck.reason };
  }

  const record: StoredAuthRecord = {
    username: validUser,
    passwordHash: createPasswordHash(password as string),
    updatedAt: Date.now(),
    changedViaPanel: true,
  };
  writePersistedAuth(record);
  cachedCredential = record;
  return { success: true, username: record.username };
}

export function createAuthChallenge(ip: string): { challengeId: string; nonce: string; expiresAt: number } {
  const now = Date.now();
  // Cleanup expired challenges & limit memory size
  for (const [k, ch] of activeChallenges.entries()) {
    if (ch.expiresAt < now) activeChallenges.delete(k);
  }
  if (activeChallenges.size > 1000) {
    activeChallenges.clear();
  }

  const id = crypto.randomBytes(16).toString('hex');
  const nonce = crypto.randomBytes(24).toString('hex');
  const expiresAt = now + CHALLENGE_TTL_MS;

  activeChallenges.set(id, { id, nonce, ip, issuedAt: now, expiresAt });
  return { challengeId: id, nonce, expiresAt };
}

export function verifyAuthChallenge(challengeId: unknown, nonce: unknown, ip: string): boolean {
  if (typeof challengeId !== 'string' || typeof nonce !== 'string') return false;
  const challenge = activeChallenges.get(challengeId);
  if (!challenge) return false;
  // Single-use challenge: consume immediately
  activeChallenges.delete(challengeId);

  if (Date.now() > challenge.expiresAt) return false;
  if (challenge.ip !== ip) return false;

  const expected = Buffer.from(challenge.nonce, 'utf8');
  const actual = Buffer.from(nonce, 'utf8');
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function checkIpLockout(ip: string): { locked: boolean; retryAfterSec: number } {
  const state = ipFailureMap.get(ip);
  if (!state) return { locked: false, retryAfterSec: 0 };
  const now = Date.now();
  if (state.lockedUntil > now) {
    return { locked: true, retryAfterSec: Math.ceil((state.lockedUntil - now) / 1000) };
  }
  if (now - state.firstFailureAt > LOCKOUT_DURATION_MS) {
    ipFailureMap.delete(ip);
  }
  return { locked: false, retryAfterSec: 0 };
}

export function recordAuthFailure(ip: string, reason = 'Invalid login attempt'): {
  locked: boolean;
  retryAfterSec: number;
  attempts: number;
} {
  const now = Date.now();
  let state = ipFailureMap.get(ip);
  if (!state || now - state.firstFailureAt > LOCKOUT_DURATION_MS) {
    state = { failures: 0, firstFailureAt: now, lockedUntil: 0 };
  }
  state.failures += 1;

  if (state.failures >= MAX_FAILED_ATTEMPTS) {
    state.lockedUntil = now + LOCKOUT_DURATION_MS;
  }
  if (state.failures >= AUTOBAN_THRESHOLD && autoBanCallback) {
    autoBanCallback(ip, `Brute-force protection: ${state.failures} failed auth attempts (${reason})`);
  }

  ipFailureMap.set(ip, state);
  const retryAfterSec = state.lockedUntil > now ? Math.ceil((state.lockedUntil - now) / 1000) : 0;
  return { locked: retryAfterSec > 0, retryAfterSec, attempts: state.failures };
}

export function clearAuthFailures(ip: string): void {
  ipFailureMap.delete(ip);
}

export function verifyCredentials(username: unknown, password: unknown): boolean {
  const cred = loadCredential();
  if (!cred) {
    // Constant-time waste so missing setup cannot be timing-distinguished
    hashWithScrypt(typeof password === 'string' ? password : 'x', DUMMY_SALT);
    return false;
  }
  if (typeof username !== 'string' || typeof password !== 'string') {
    hashWithScrypt('x', DUMMY_SALT);
    return false;
  }
  if (password.length === 0 || password.length > 128) {
    hashWithScrypt('x', DUMMY_SALT);
    return false;
  }

  const normalizedInput = username.trim().toLowerCase();
  const normalizedTarget = cred.username.toLowerCase();
  const userMatch =
    normalizedInput.length === normalizedTarget.length &&
    crypto.timingSafeEqual(Buffer.from(normalizedInput), Buffer.from(normalizedTarget));

  const pwMatch = verifyPasswordHash(password, cred.passwordHash);
  return userMatch && pwMatch;
}

export function changePassword(
  currentPassword: unknown,
  newPassword: unknown,
  keepSessionToken?: string
): { success: boolean; error?: string } {
  const cred = loadCredential();
  if (!cred) {
    return { success: false, error: 'Учетная запись еще не настроена / Admin account not initialized' };
  }
  if (typeof currentPassword !== 'string' || !verifyPasswordHash(currentPassword, cred.passwordHash)) {
    return { success: false, error: 'Текущий пароль указан неверно / Current password is incorrect' };
  }

  const pwCheck = validatePasswordStrength(newPassword);
  if (!pwCheck.valid) {
    return { success: false, error: pwCheck.reason };
  }

  const updated: StoredAuthRecord = {
    username: cred.username,
    passwordHash: createPasswordHash(newPassword as string),
    updatedAt: Date.now(),
    changedViaPanel: true,
  };
  writePersistedAuth(updated);
  cachedCredential = updated;

  // Revoke all other sessions on password rotation
  const currentJti = keepSessionToken ? extractJti(keepSessionToken) : null;
  for (const jti of activeSessions.keys()) {
    if (jti !== currentJti) {
      activeSessions.delete(jti);
    }
  }

  return { success: true };
}

function signPayload(payloadB64: string): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('hex');
}

function extractJti(token: string): string | null {
  const clean = token.startsWith('Bearer ') ? token.slice(7) : token;
  const parts = clean.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  try {
    const parsed = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    return typeof parsed?.jti === 'string' ? parsed.jti : null;
  } catch {
    return null;
  }
}

export function createSessionToken(username: string, req: Request): string {
  const now = Date.now();
  // Prune expired sessions
  for (const [k, sess] of activeSessions.entries()) {
    if (sess.expiresAt < now) activeSessions.delete(k);
  }

  const jti = crypto.randomBytes(16).toString('hex');
  const ip = getClientIp(req);
  const uaHash = hashUserAgent(req);
  const expiresAt = now + SESSION_TTL_MS;

  activeSessions.set(jti, {
    jti,
    username,
    ip,
    uaHash,
    createdAt: now,
    expiresAt,
  });

  const payloadB64 = Buffer.from(JSON.stringify({ jti, u: username, exp: expiresAt })).toString('base64url');
  const sig = signPayload(payloadB64);
  return `v1.${payloadB64}.${sig}`;
}

export function verifySessionToken(authHeader: string | undefined, req: Request): {
  valid: boolean;
  username?: string;
} {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return { valid: false };
  const token = authHeader.slice(7).trim();
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return { valid: false };

  const [, payloadB64, sigHex] = parts;
  if (!payloadB64 || !sigHex) return { valid: false };

  const expectedSigHex = signPayload(payloadB64);
  if (sigHex.length !== expectedSigHex.length) return { valid: false };
  try {
    const sigBuf = Buffer.from(sigHex, 'hex');
    const expectedBuf = Buffer.from(expectedSigHex, 'hex');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return { valid: false };
    }
  } catch {
    return { valid: false };
  }

  let payload: { jti?: string; u?: string; exp?: number };
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return { valid: false };
  }

  if (!payload.jti || !payload.exp || Date.now() > payload.exp) {
    if (payload.jti) activeSessions.delete(payload.jti);
    return { valid: false };
  }

  const session = activeSessions.get(payload.jti);
  if (!session || Date.now() > session.expiresAt) {
    activeSessions.delete(payload.jti);
    return { valid: false };
  }

  // Soft UA binding to mitigate token theft across browsers/tools
  const reqUaHash = hashUserAgent(req);
  if (session.uaHash !== reqUaHash) {
    return { valid: false };
  }

  return { valid: true, username: session.username };
}

export function removeSessionToken(authHeader: string | undefined): void {
  if (!authHeader) return;
  const jti = extractJti(authHeader);
  if (jti) activeSessions.delete(jti);
}

export function getAdminUsername(): string {
  const cred = loadCredential();
  return cred?.username || '';
}

export function getAuthSecuritySummary(): {
  algorithm: string;
  bruteForceLockoutAttempts: number;
  lockoutMinutes: number;
  sessionTtlHours: number;
  activeSessionsCount: number;
} {
  const now = Date.now();
  let active = 0;
  for (const [k, s] of activeSessions.entries()) {
    if (s.expiresAt > now) active++;
    else activeSessions.delete(k);
  }
  return {
    algorithm: 'scrypt (N=16384, r=8, p=1) + HMAC-SHA256',
    bruteForceLockoutAttempts: MAX_FAILED_ATTEMPTS,
    lockoutMinutes: Math.round(LOCKOUT_DURATION_MS / 60000),
    sessionTtlHours: Math.round(SESSION_TTL_MS / 3600000),
    activeSessionsCount: active,
  };
}

// Keep dummy symbol referenced cleanly
void DUMMY_HASH;
