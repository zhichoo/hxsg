import crypto from 'node:crypto';
import { db } from '../db.js';
import { verifyPassword } from '../auth.js';
import {
  hasPermission,
  isGmRole,
  permissionsFor,
  roleLabel,
  roleLevel,
  type GmRole,
  type Permission,
} from './permissions.js';
import './schema.js';

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 5;

export interface AdminContext {
  sessionId: number;
  accountId: number;
  username: string;
  role: GmRole;
  permissions: Permission[];
  ip: string;
}

interface AccountRow {
  id: number;
  username: string;
  password_hash: string;
  is_gm: number;
  gm_role: string | null;
  status: string;
  banned_until: number | null;
}

interface SessionRow {
  id: number;
  account_id: number;
  role: string;
  expires_at: number;
  revoked_at: number | null;
  username: string;
  is_gm: number;
  gm_role: string | null;
  status: string;
  banned_until: number | null;
}

const loginAttempts = new Map<string, { count: number; resetAt: number }>();

export function httpError(message: string, statusCode: number): Error & { statusCode: number } {
  const err = new Error(message) as Error & { statusCode: number };
  err.statusCode = statusCode;
  return err;
}

export function isAccountBanned(
  row: { status?: string | null; banned_until?: number | null },
  now = Date.now(),
): boolean {
  if (row.status !== 'banned') return false;
  if (row.banned_until === null || row.banned_until === undefined) return true;
  return row.banned_until > now;
}

function checkLoginRate(ip: string, username: string) {
  const key = `${ip}:${username.toLowerCase()}`;
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (entry && entry.resetAt > now) {
    if (entry.count >= LOGIN_MAX_ATTEMPTS) {
      throw httpError('登录失败次数过多，请 10 分钟后再试', 429);
    }
    return key;
  }
  return key;
}

function recordLoginFailure(key: string) {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export interface AdminLoginResult {
  token: string;
  expiresAt: number;
  role: GmRole;
  roleLabel: string;
  roleLevel: number;
  permissions: Permission[];
  account: { id: number; username: string };
}

export function loginAdmin(
  usernameRaw: string,
  password: string,
  ip: string,
  userAgent: string,
): AdminLoginResult {
  const username = String(usernameRaw || '').trim();
  if (!username || !password) {
    throw httpError('请输入账号和密码', 400);
  }
  const rateKey = checkLoginRate(ip, username);

  const row = db
    .prepare(
      'SELECT id, username, password_hash, is_gm, gm_role, status, banned_until FROM accounts WHERE username = ?',
    )
    .get(username) as AccountRow | undefined;

  if (!row || !verifyPassword(password, row.password_hash)) {
    recordLoginFailure(rateKey);
    throw httpError('账号或密码错误', 401);
  }
  if (!row.is_gm || !row.gm_role || !isGmRole(row.gm_role)) {
    throw httpError('该账号没有管理后台访问权限', 403);
  }
  if (isAccountBanned(row)) {
    throw httpError('该账号已被封禁，无法登录后台', 403);
  }

  loginAttempts.delete(rateKey);

  const role = row.gm_role;
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;

  db.prepare(
    `INSERT INTO gm_sessions
      (account_id, token_hash, role, created_at, expires_at, last_seen_at, ip, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(row.id, hashToken(token), role, now, expiresAt, now, ip, userAgent);

  return {
    token,
    expiresAt,
    role,
    roleLabel: roleLabel(role),
    roleLevel: roleLevel(role),
    permissions: permissionsFor(role),
    account: { id: row.id, username: row.username },
  };
}

export function extractAdminToken(authorization: string | undefined): string | null {
  if (!authorization || !authorization.startsWith('Bearer ')) return null;
  const token = authorization.slice(7).trim();
  return token.length >= 16 ? token : null;
}

export function authenticateAdminToken(token: string | null): AdminContext | null {
  if (!token) return null;
  const hash = hashToken(token);
  const row = db
    .prepare(
      `SELECT s.id, s.account_id, s.role, s.expires_at, s.revoked_at,
              a.username, a.is_gm, a.gm_role, a.status, a.banned_until
         FROM gm_sessions s
         JOIN accounts a ON a.id = s.account_id
        WHERE s.token_hash = ?`,
    )
    .get(hash) as SessionRow | undefined;

  if (!row) return null;
  if (row.revoked_at !== null) return null;
  if (row.expires_at <= Date.now()) return null;
  if (!row.is_gm || !row.gm_role || !isGmRole(row.gm_role)) return null;
  if (isAccountBanned(row)) return null;

  const role = row.gm_role;
  db.prepare('UPDATE gm_sessions SET last_seen_at = ? WHERE id = ?').run(Date.now(), row.id);

  return {
    sessionId: row.id,
    accountId: row.account_id,
    username: row.username,
    role,
    permissions: permissionsFor(role),
    ip: '',
  };
}

export function revokeAdminSession(sessionId: number): void {
  db.prepare('UPDATE gm_sessions SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(
    Date.now(),
    sessionId,
  );
}

export function revokeAccountSessions(accountId: number): number {
  const now = Date.now();
  const info = db
    .prepare('UPDATE gm_sessions SET revoked_at = ? WHERE account_id = ? AND revoked_at IS NULL')
    .run(now, accountId);
  return Number(info.changes);
}

export function clientMeta(req: {
  ip?: string;
  headers?: Record<string, unknown>;
}): { ip: string; userAgent: string } {
  const ua = req.headers?.['user-agent'];
  return {
    ip: req.ip || 'unknown',
    userAgent: typeof ua === 'string' ? ua.slice(0, 300) : '',
  };
}

export function can(ctx: AdminContext, permission: Permission): boolean {
  return hasPermission(ctx.role, permission);
}
