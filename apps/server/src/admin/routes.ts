import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ITEMS, REALMS } from '@hxsg/shared';
import { db } from '../db.js';
import { hashPassword } from '../auth.js';
import { addItem } from '../gameService.js';
import { disbandGuildByAdmin, listGuildsForAdmin } from '../guild.js';
import {
  broadcastSystemMessage,
  getOnlineCountByRealm,
  kickAccountSessions,
  kickCharacterSessions,
} from '../socket.js';
import { getConfigView, listActivities, setActivity, setParam } from './config.js';
import { logAdminAction, listAuditLogs, getAuditLog, exportAuditLogsCsv } from './audit.js';
import {
  assetKind,
  listAssets,
  removeAsset,
  saveEnemyAsset,
  saveItemAsset,
  saveMapAsset,
  saveMapBgAsset,
  saveNpcAsset,
} from './assets.js';
import {
  CONTENT_TYPES,
  codexPathType,
  contentSummary,
  getContent,
  listCodex,
  listContent,
  listShopItems,
  reloadContent,
  removeContent,
  updateShopItem,
  upsertContent,
  type ContentType,
} from './content.js';
import {
  ROLE_META,
  isGmRole,
  roleLevel,
  type GmRole,
  type Permission,
} from './permissions.js';
import {
  authenticateAdminToken,
  can,
  clientMeta,
  extractAdminToken,
  httpError,
  loginAdmin,
  revokeAccountSessions,
  revokeAdminSession,
  type AdminContext,
} from './session.js';

type Json = Record<string, unknown>;

function auth(req: FastifyRequest): AdminContext {
  const token = extractAdminToken(req.headers.authorization);
  const ctx = authenticateAdminToken(token);
  if (!ctx) throw httpError('登录已过期，请重新登录', 401);
  return ctx;
}

function need(ctx: AdminContext, permission: Permission): void {
  if (!can(ctx, permission)) {
    throw httpError('当前角色无权执行该操作', 403);
  }
}

function body(req: FastifyRequest): Json {
  return (req.body ?? {}) as Json;
}

function queryString(req: FastifyRequest, key: string): string | undefined {
  const raw = (req.query as Json | undefined)?.[key];
  if (typeof raw !== 'string') return undefined;
  const value = raw.trim();
  return value ? value : undefined;
}

function queryInt(req: FastifyRequest, key: string, fallback: number, min: number, max: number): number {
  const raw = queryString(req, key);
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

function paging(req: FastifyRequest) {
  return {
    page: queryInt(req, 'page', 1, 1, 100000),
    pageSize: queryInt(req, 'pageSize', 20, 1, 100),
  };
}

function toMs(raw: unknown, label: string): number | undefined {
  if (raw === undefined || raw === null || raw === '') return undefined;
  const value = typeof raw === 'number' ? raw : Date.parse(String(raw));
  if (!Number.isFinite(value)) throw httpError(`${label}格式不正确`, 400);
  return value;
}

function csvReply(reply: FastifyReply, filename: string, csv: string) {
  return reply
    .header('Content-Type', 'text/csv; charset=utf-8')
    .header('Content-Disposition', `attachment; filename="${filename}"`)
    .send(csv);
}

function csvCell(value: unknown): string {
  const str = String(value ?? '');
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

interface AccountRow {
  id: number;
  username: string;
  password_hash: string;
  is_gm: number;
  gm_role: string | null;
  status: string;
  ban_reason: string | null;
  banned_until: number | null;
  admin_note: string | null;
  created_at: number;
}

const ACCOUNT_COLUMNS =
  'id, username, password_hash, is_gm, gm_role, status, ban_reason, banned_until, admin_note, created_at';

function getAccount(id: number): AccountRow {
  const row = db.prepare(`SELECT ${ACCOUNT_COLUMNS} FROM accounts WHERE id = ?`).get(id) as
    | AccountRow
    | undefined;
  if (!row) throw httpError('账号不存在', 404);
  return row;
}

function accountView(row: AccountRow, extra: Record<string, unknown> = {}) {
  return {
    id: row.id,
    username: row.username,
    status: row.status,
    banReason: row.ban_reason,
    bannedUntil: row.banned_until,
    adminNote: row.admin_note,
    createdAt: row.created_at,
    isGm: Boolean(row.is_gm),
    gmRole: row.gm_role,
    ...extra,
  };
}

function contentPathType(raw: string): ContentType {
  if (!(CONTENT_TYPES as readonly string[]).includes(raw)) {
    throw httpError('不支持的内容类型', 400);
  }
  return raw as ContentType;
}

function parseRole(raw: unknown): GmRole {
  if (!isGmRole(raw)) throw httpError('无效的角色等级', 400);
  return raw;
}

export function registerAdminRoutes(app: FastifyInstance): void {
  // ------------------------------------------------------------------ auth
  app.post('/api/admin/auth/login', async (req) => {
    const data = body(req);
    const meta = clientMeta(req);
    const result = loginAdmin(
      String(data.username ?? ''),
      String(data.password ?? ''),
      meta.ip,
      meta.userAgent,
    );
    logAdminAction(
      {
        sessionId: 0,
        accountId: result.account.id,
        username: result.account.username,
        role: result.role,
        permissions: result.permissions,
        ip: meta.ip,
      },
      meta,
      {
        action: 'auth.login',
        targetType: 'account',
        targetId: result.account.id,
        after: { role: result.role },
      },
    );
    return result;
  });

  app.get('/api/admin/auth/me', async (req) => {
    const ctx = auth(req);
    return {
      role: ctx.role,
      roleLabel: ROLE_META[ctx.role].label,
      roleLevel: roleLevel(ctx.role),
      permissions: ctx.permissions,
      account: { id: ctx.accountId, username: ctx.username },
      sessionId: ctx.sessionId,
    };
  });

  app.post('/api/admin/auth/logout', async (req) => {
    const ctx = auth(req);
    revokeAdminSession(ctx.sessionId);
    logAdminAction(ctx, clientMeta(req), {
      action: 'auth.logout',
      targetType: 'session',
      targetId: ctx.sessionId,
    });
    return { ok: true };
  });

  // -------------------------------------------------------------- dashboard
  app.get('/api/admin/dashboard', async (req) => {
    const ctx = auth(req);
    need(ctx, 'dashboard.read');
    const now = Date.now();
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const accounts = db.prepare('SELECT COUNT(*) AS cnt FROM accounts').get() as { cnt: number };
    const banned = db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM accounts WHERE status = 'banned' AND (banned_until IS NULL OR banned_until > ?)",
      )
      .get(now) as { cnt: number };
    const characters = db.prepare('SELECT COUNT(*) AS cnt FROM characters').get() as { cnt: number };
    const money = db
      .prepare('SELECT COALESCE(SUM(silver),0) AS silver, COALESCE(SUM(gold),0) AS gold FROM characters')
      .get() as { silver: number; gold: number };
    const newAccounts = db
      .prepare('SELECT COUNT(*) AS cnt FROM accounts WHERE created_at >= ?')
      .get(startOfDay.getTime()) as { cnt: number };

    return {
      stats: {
        accounts: Number(accounts.cnt),
        bannedAccounts: Number(banned.cnt),
        characters: Number(characters.cnt),
        totalSilver: Number(money.silver),
        totalGold: Number(money.gold),
        newAccountsToday: Number(newAccounts.cnt),
        online: REALMS.map((realm) => ({
          realmId: realm.id,
          realmName: realm.name,
          count: getOnlineCountByRealm(realm.id),
        })),
      },
      maintenance: {
        enabled: Boolean(getConfigView().find((item) => item.key === 'maintenanceMode')?.value),
        message: String(getConfigView().find((item) => item.key === 'maintenanceMessage')?.value ?? ''),
      },
      activities: listActivities(),
      recentAudits: listAuditLogs({ page: 1, pageSize: 10 }).items,
    };
  });

  // --------------------------------------------------------------- accounts
  app.get('/api/admin/accounts', async (req) => {
    const ctx = auth(req);
    need(ctx, 'accounts.read');
    const { page, pageSize } = paging(req);
    const query = queryString(req, 'query');
    const status = queryString(req, 'status');
    const clauses: string[] = [];
    const params: Array<string | number | null> = [];
    if (query) {
      clauses.push('(a.username LIKE ? OR CAST(a.id AS TEXT) = ?)');
      params.push(`%${query}%`, query);
    }
    if (status === 'active' || status === 'banned') {
      clauses.push('a.status = ?');
      params.push(status);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const total = Number(
      (
        db.prepare(`SELECT COUNT(*) AS cnt FROM accounts a ${where}`).get(...params) as {
          cnt: number;
        }
      ).cnt,
    );
    const rows = db
      .prepare(
        `SELECT a.id, a.username, a.status, a.ban_reason, a.banned_until, a.admin_note,
                a.created_at, a.is_gm, a.gm_role,
                (SELECT COUNT(*) FROM characters c WHERE c.account_id = a.id) AS character_count
           FROM accounts a ${where}
          ORDER BY a.id DESC LIMIT ? OFFSET ?`,
      )
      .all(...params, pageSize, (page - 1) * pageSize) as unknown as Array<
      AccountRow & { character_count: number }
    >;
    return {
      items: rows.map((row) => accountView(row, { characterCount: Number(row.character_count) })),
      total,
      page,
      pageSize,
    };
  });

  app.get('/api/admin/accounts/export', async (req, reply) => {
    const ctx = auth(req);
    need(ctx, 'accounts.export');
    const query = queryString(req, 'query');
    const status = queryString(req, 'status');
    const clauses: string[] = [];
    const params: Array<string | number | null> = [];
    if (query) {
      clauses.push('(a.username LIKE ? OR CAST(a.id AS TEXT) = ?)');
      params.push(`%${query}%`, query);
    }
    if (status === 'active' || status === 'banned') {
      clauses.push('a.status = ?');
      params.push(status);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT a.id, a.username, a.status, a.ban_reason, a.banned_until, a.created_at, a.is_gm, a.gm_role,
                (SELECT COUNT(*) FROM characters c WHERE c.account_id = a.id) AS character_count
           FROM accounts a ${where} ORDER BY a.id ASC LIMIT 5000`,
      )
      .all(...params) as unknown as Array<AccountRow & { character_count: number }>;
    const header = ['账号ID', '账号', '状态', 'GM角色', '角色数', '封禁原因', '封禁到期', '注册时间'];
    const lines = [header.map(csvCell).join(',')];
    for (const row of rows) {
      lines.push(
        [
          row.id,
          row.username,
          row.status,
          row.gm_role ?? '',
          row.character_count,
          row.ban_reason ?? '',
          row.banned_until ? new Date(row.banned_until).toISOString() : '',
          new Date(row.created_at).toISOString(),
        ]
          .map(csvCell)
          .join(','),
      );
    }
    logAdminAction(ctx, clientMeta(req), {
      action: 'account.export',
      targetType: 'account',
      targetId: query ?? status ?? 'all',
      after: { rows: rows.length },
    });
    return csvReply(reply, 'accounts.csv', `\uFEFF${lines.join('\r\n')}`);
  });

  app.get('/api/admin/accounts/:id', async (req) => {
    const ctx = auth(req);
    need(ctx, 'accounts.read');
    const id = Number((req.params as Json).id);
    if (!Number.isInteger(id) || id <= 0) throw httpError('账号ID无效', 400);
    const row = getAccount(id);
    const characters = db
      .prepare(
        'SELECT id, name, realm_id, level, silver, gold, map_id, created_at FROM characters WHERE account_id = ? ORDER BY id ASC',
      )
      .all(id) as unknown as Array<{
      id: number;
      name: string;
      realm_id: string;
      level: number;
      silver: number;
      gold: number;
      map_id: string;
      created_at: number;
    }>;
    return {
      account: accountView(row),
      gmRole: row.gm_role,
      characters: characters.map((ch) => ({
        id: ch.id,
        name: ch.name,
        realmId: ch.realm_id,
        level: ch.level,
        silver: ch.silver,
        gold: ch.gold,
        mapId: ch.map_id,
        createdAt: ch.created_at,
      })),
    };
  });

  app.patch('/api/admin/accounts/:id', async (req) => {
    const ctx = auth(req);
    need(ctx, 'accounts.write');
    const id = Number((req.params as Json).id);
    const row = getAccount(id);
    if (row.is_gm && ctx.role !== 'super_admin') {
      throw httpError('只有超级管理员可以修改 GM 账号', 403);
    }
    const data = body(req);
    const updates: string[] = [];
    const params: Array<string | number | null> = [];
    const after: Json = {};

    if (data.adminNote !== undefined) {
      const note = String(data.adminNote ?? '').trim();
      if (note.length > 500) throw httpError('备注不能超过 500 个字符', 400);
      updates.push('admin_note = ?');
      params.push(note || null);
      after.adminNote = note || null;
    }
    if (data.password !== undefined && data.password !== '') {
      const password = String(data.password);
      if (password.length < 6 || password.length > 64) {
        throw httpError('新密码长度需在 6 ~ 64 位之间', 400);
      }
      updates.push('password_hash = ?');
      params.push(hashPassword(password));
      after.passwordChanged = true;
    }
    if (!updates.length) throw httpError('没有需要修改的内容', 400);

    db.prepare(`UPDATE accounts SET ${updates.join(', ')} WHERE id = ?`).run(...params, id);
    const updated = getAccount(id);
    logAdminAction(ctx, clientMeta(req), {
      action: 'account.update',
      targetType: 'account',
      targetId: id,
      before: { adminNote: row.admin_note },
      after,
    });
    return { account: accountView(updated) };
  });

  app.post('/api/admin/accounts/:id/ban', async (req) => {
    const ctx = auth(req);
    need(ctx, 'accounts.ban');
    const id = Number((req.params as Json).id);
    const row = getAccount(id);
    if (id === ctx.accountId) throw httpError('不能封禁自己的账号', 400);
    if (row.is_gm && ctx.role !== 'super_admin') {
      throw httpError('只有超级管理员可以封禁 GM 账号', 403);
    }
    const data = body(req);
    const reason = String(data.reason ?? '').trim();
    if (reason.length < 2 || reason.length > 200) {
      throw httpError('封禁原因需在 2 ~ 200 个字符之间', 400);
    }
    let until: number | null = null;
    if (data.durationHours !== undefined && data.durationHours !== null && data.durationHours !== '') {
      const hours = Number(data.durationHours);
      if (!Number.isFinite(hours) || hours <= 0 || hours > 8760) {
        throw httpError('封禁时长需在 1 ~ 8760 小时之间', 400);
      }
      until = Date.now() + Math.floor(hours) * 3600_000;
    }
    db.prepare(
      "UPDATE accounts SET status = 'banned', ban_reason = ?, banned_until = ? WHERE id = ?",
    ).run(reason, until, id);
    const kicked = kickAccountSessions(id, '账号已被管理员封禁');
    logAdminAction(ctx, clientMeta(req), {
      action: 'account.ban',
      targetType: 'account',
      targetId: id,
      before: { status: row.status, banReason: row.ban_reason, bannedUntil: row.banned_until },
      after: { status: 'banned', banReason: reason, bannedUntil: until, kicked },
    });
    return { ok: true, kicked };
  });

  app.post('/api/admin/accounts/:id/unban', async (req) => {
    const ctx = auth(req);
    need(ctx, 'accounts.ban');
    const id = Number((req.params as Json).id);
    const row = getAccount(id);
    db.prepare(
      "UPDATE accounts SET status = 'active', ban_reason = NULL, banned_until = NULL WHERE id = ?",
    ).run(id);
    logAdminAction(ctx, clientMeta(req), {
      action: 'account.unban',
      targetType: 'account',
      targetId: id,
      before: { status: row.status, banReason: row.ban_reason, bannedUntil: row.banned_until },
      after: { status: 'active' },
    });
    return { ok: true };
  });

  app.get('/api/admin/characters', async (req) => {
    const ctx = auth(req);
    need(ctx, 'accounts.read');
    const { page, pageSize } = paging(req);
    const query = queryString(req, 'query');
    const clauses: string[] = [];
    const params: Array<string | number | null> = [];
    if (query) {
      clauses.push('(c.name LIKE ? OR a.username LIKE ? OR CAST(c.id AS TEXT) = ?)');
      params.push(`%${query}%`, `%${query}%`, query);
    }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const total = Number(
      (
        db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM characters c JOIN accounts a ON a.id = c.account_id ${where}`,
          )
          .get(...params) as { cnt: number }
      ).cnt,
    );
    const rows = db
      .prepare(
        `SELECT c.id, c.account_id, c.name, c.realm_id, c.level, c.silver, c.gold, c.map_id, a.username
           FROM characters c JOIN accounts a ON a.id = c.account_id
           ${where} ORDER BY c.id DESC LIMIT ? OFFSET ?`,
      )
      .all(...params, pageSize, (page - 1) * pageSize) as unknown as Array<{
      id: number;
      account_id: number;
      name: string;
      realm_id: string;
      level: number;
      silver: number;
      gold: number;
      map_id: string;
      username: string;
    }>;
    return {
      items: rows.map((row) => ({
        id: row.id,
        accountId: row.account_id,
        accountName: row.username,
        name: row.name,
        realmId: row.realm_id,
        level: row.level,
        silver: row.silver,
        gold: row.gold,
        mapId: row.map_id,
      })),
      total,
      page,
      pageSize,
    };
  });

  // ---------------------------------------------------------------- content
  app.get('/api/admin/content/summary', async (req) => {
    const ctx = auth(req);
    need(ctx, 'content.read');
    return contentSummary();
  });

  app.post('/api/admin/content/reload', async (req) => {
    const ctx = auth(req);
    need(ctx, 'content.write');
    reloadContent();
    logAdminAction(ctx, clientMeta(req), { action: 'content.reload', targetType: 'content' });
    return { ok: true };
  });

  app.get('/api/admin/content/:type', async (req) => {
    const ctx = auth(req);
    need(ctx, 'content.read');
    const type = contentPathType(String((req.params as Json).type));
    const { page, pageSize } = paging(req);
    return listContent(type, queryString(req, 'query') ?? '', page, pageSize);
  });

  app.get('/api/admin/content/:type/:id', async (req) => {
    const ctx = auth(req);
    need(ctx, 'content.read');
    const type = contentPathType(String((req.params as Json).type));
    const id = String((req.params as Json).id);
    return getContent(type, id);
  });

  app.post('/api/admin/content/:type', async (req) => {
    const ctx = auth(req);
    need(ctx, 'content.write');
    const type = contentPathType(String((req.params as Json).type));
    const result = upsertContent(type, body(req), ctx.accountId);
    logAdminAction(ctx, clientMeta(req), {
      action: 'content.create',
      targetType: 'content',
      targetId: `${type}:${result.id}`,
      after: result.entity,
    });
    return { ok: true, id: result.id, entity: result.entity };
  });

  app.put('/api/admin/content/:type/:id', async (req) => {
    const ctx = auth(req);
    need(ctx, 'content.write');
    const type = contentPathType(String((req.params as Json).type));
    const id = String((req.params as Json).id);
    let before: unknown = null;
    try {
      before = getContent(type, id).entity;
    } catch {
      before = null;
    }
    const result = upsertContent(type, body(req), ctx.accountId, id);
    logAdminAction(ctx, clientMeta(req), {
      action: 'content.update',
      targetType: 'content',
      targetId: `${type}:${id}`,
      before,
      after: result.entity,
    });
    return { ok: true, id: result.id, entity: result.entity };
  });

  app.delete('/api/admin/content/:type/:id', async (req) => {
    const ctx = auth(req);
    need(ctx, 'content.write');
    const type = contentPathType(String((req.params as Json).type));
    const id = String((req.params as Json).id);
    const before = getContent(type, id).entity;
    removeContent(type, id);
    logAdminAction(ctx, clientMeta(req), {
      action: 'content.delete',
      targetType: 'content',
      targetId: `${type}:${id}`,
      before,
      after: null,
    });
    return { ok: true };
  });

  // ------------------------------------------------------------------ shop
  app.get('/api/admin/shop/items', async (req) => {
    const ctx = auth(req);
    need(ctx, 'content.read');
    return listShopItems();
  });

  app.patch('/api/admin/shop/items/:itemId', async (req) => {
    const ctx = auth(req);
    need(ctx, 'content.write');
    const itemId = String((req.params as Json).itemId);
    const before = getContent('items', itemId).entity;
    const result = updateShopItem(itemId, body(req), ctx.accountId);
    logAdminAction(ctx, clientMeta(req), {
      action: 'shop.update',
      targetType: 'item',
      targetId: itemId,
      before,
      after: result.entity,
    });
    return { ok: true, entity: result.entity };
  });

  // ---------------------------------------------------------------- guilds
  app.get('/api/admin/guilds', async (req) => {
    const ctx = auth(req);
    need(ctx, 'guild.read');
    const { page, pageSize } = paging(req);
    return listGuildsForAdmin({
      page,
      pageSize,
      query: queryString(req, 'query'),
      realmId: queryString(req, 'realmId'),
    });
  });

  app.post('/api/admin/guilds/:id/disband', async (req) => {
    const ctx = auth(req);
    need(ctx, 'guild.manage');
    const guildId = Number((req.params as Json).id);
    if (!Number.isInteger(guildId) || guildId <= 0) throw httpError('无效的帮派 ID', 400);
    const result = disbandGuildByAdmin(guildId);
    logAdminAction(ctx, clientMeta(req), {
      action: 'guild.disband',
      targetType: 'guild',
      targetId: String(guildId),
      before: { name: result.name },
      after: null,
    });
    return { ok: true, message: result.message };
  });

  // ----------------------------------------------------------------- codex
  app.get('/api/admin/codex/:type', async (req) => {
    const ctx = auth(req);
    need(ctx, 'content.read');
    const type = codexPathType(String((req.params as Json).type));
    const { page, pageSize } = paging(req);
    return listCodex(type, queryString(req, 'query') ?? '', page, pageSize);
  });

  // ---------------------------------------------------------------- assets
  app.get('/api/admin/assets', async (req) => {
    const ctx = auth(req);
    need(ctx, 'content.read');
    return listAssets();
  });

  app.post(
    '/api/admin/assets/enemy',
    { bodyLimit: 8 * 1024 * 1024 },
    async (req) => {
      const ctx = auth(req);
      need(ctx, 'content.write');
      const result = saveEnemyAsset(body(req));
      logAdminAction(ctx, clientMeta(req), {
        action: 'asset.upload',
        targetType: 'asset',
        targetId: `enemy:${result.key}`,
        before: null,
        after: { key: result.key, kind: 'enemy' },
      });
      return result;
    },
  );

  app.post(
    '/api/admin/assets/npc',
    { bodyLimit: 4 * 1024 * 1024 },
    async (req) => {
      const ctx = auth(req);
      need(ctx, 'content.write');
      const result = saveNpcAsset(body(req));
      logAdminAction(ctx, clientMeta(req), {
        action: 'asset.upload',
        targetType: 'asset',
        targetId: `npc:${result.key}`,
        before: null,
        after: { key: result.key, kind: 'npc' },
      });
      return result;
    },
  );

  app.post(
    '/api/admin/assets/item',
    { bodyLimit: 4 * 1024 * 1024 },
    async (req) => {
      const ctx = auth(req);
      need(ctx, 'content.write');
      const result = saveItemAsset(body(req));
      logAdminAction(ctx, clientMeta(req), {
        action: 'asset.upload',
        targetType: 'asset',
        targetId: `item:${result.key}`,
        before: null,
        after: { key: result.key, kind: 'item' },
      });
      return result;
    },
  );

  app.post(
    '/api/admin/assets/map',
    { bodyLimit: 8 * 1024 * 1024 },
    async (req) => {
      const ctx = auth(req);
      need(ctx, 'content.write');
      const result = saveMapAsset(body(req));
      logAdminAction(ctx, clientMeta(req), {
        action: 'asset.upload',
        targetType: 'asset',
        targetId: `map:${result.key}`,
        before: null,
        after: { key: result.key, kind: 'map' },
      });
      return result;
    },
  );

  app.post(
    '/api/admin/assets/mapbg',
    { bodyLimit: 20 * 1024 * 1024 },
    async (req) => {
      const ctx = auth(req);
      need(ctx, 'content.write');
      const result = saveMapBgAsset(body(req));
      logAdminAction(ctx, clientMeta(req), {
        action: 'asset.upload',
        targetType: 'asset',
        targetId: `mapbg:${result.key}`,
        before: null,
        after: { key: result.key, kind: 'mapbg' },
      });
      return result;
    },
  );

  app.delete('/api/admin/assets/:kind/:key', async (req) => {
    const ctx = auth(req);
    need(ctx, 'content.write');
    const params = req.params as Json;
    const kind = assetKind(String(params.kind));
    const key = String(params.key);
    const result = removeAsset(kind, key);
    logAdminAction(ctx, clientMeta(req), {
      action: 'asset.delete',
      targetType: 'asset',
      targetId: `${kind}:${key}`,
      before: { key, kind },
      after: null,
    });
    return result;
  });

  // ----------------------------------------------------------------- config
  app.get('/api/admin/config', async (req) => {
    const ctx = auth(req);
    need(ctx, 'config.read');
    return { params: getConfigView(), activities: listActivities() };
  });

  app.put('/api/admin/config/params/:key', async (req) => {
    const ctx = auth(req);
    need(ctx, 'config.write');
    const key = String((req.params as Json).key);
    const before = getConfigView().find((item) => item.key === key);
    if (!before) throw httpError('未知的配置项', 404);
    const data = body(req);
    const value = setParam(key, data.value, ctx.accountId);
    logAdminAction(ctx, clientMeta(req), {
      action: 'config.update',
      targetType: 'config',
      targetId: key,
      before: { value: before.value },
      after: { value },
    });
    return { ok: true, key, value };
  });

  app.put('/api/admin/config/activities/:key', async (req) => {
    const ctx = auth(req);
    need(ctx, 'config.write');
    const key = String((req.params as Json).key);
    const before = listActivities().find((item) => item.key === key);
    if (!before) throw httpError('活动不存在', 404);
    const data = body(req);
    const updated = setActivity(
      key,
      { enabled: data.enabled, startsAt: data.startsAt, endsAt: data.endsAt },
      ctx.accountId,
    );
    logAdminAction(ctx, clientMeta(req), {
      action: 'config.activity',
      targetType: 'activity',
      targetId: key,
      before,
      after: updated,
    });
    return { ok: true, activity: updated };
  });

  // --------------------------------------------------------------- commands
  app.post('/api/admin/commands/announcement', async (req) => {
    const ctx = auth(req);
    need(ctx, 'commands.announce');
    const data = body(req);
    const message = String(data.message ?? '').trim();
    if (message.length < 1 || message.length > 300) {
      throw httpError('公告内容需在 1 ~ 300 个字符之间', 400);
    }
    const channelRaw = String(data.channel ?? 'shi');
    if (!['shi', 'pai', 'qu'].includes(channelRaw)) {
      throw httpError('公告频道无效', 400);
    }
    const channel = channelRaw as 'shi' | 'pai' | 'qu';
    const realmRaw = String(data.realmId ?? 'all');
    const realmIds =
      realmRaw === 'all' ? REALMS.map((realm) => realm.id) : REALMS.map((realm) => realm.id).filter((id) => id === realmRaw);
    if (!realmIds.length) throw httpError('分区不存在', 400);
    for (const realmId of realmIds) {
      broadcastSystemMessage(realmId, message, channel);
    }
    logAdminAction(ctx, clientMeta(req), {
      action: 'command.announcement',
      targetType: 'realm',
      targetId: realmRaw,
      after: { channel, message, realms: realmIds },
    });
    return { ok: true, realms: realmIds.length };
  });

  app.post('/api/admin/commands/grant-item', async (req) => {
    const ctx = auth(req);
    need(ctx, 'commands.grant');
    const data = body(req);
    const itemId = String(data.itemId ?? '').trim();
    if (!ITEMS[itemId]) throw httpError('道具不存在', 404);
    const quantity = Number(data.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 9999) {
      throw httpError('发放数量需为 1 ~ 9999 的整数', 400);
    }
    const characterId = Number(data.characterId ?? 0);
    let target:
      | { id: number; name: string; account_id: number; realm_id: string }
      | undefined;
    if (Number.isInteger(characterId) && characterId > 0) {
      target = db
        .prepare('SELECT id, name, account_id, realm_id FROM characters WHERE id = ?')
        .get(characterId) as typeof target;
    } else if (data.accountId && data.realmId) {
      target = db
        .prepare('SELECT id, name, account_id, realm_id FROM characters WHERE account_id = ? AND realm_id = ?')
        .get(Number(data.accountId), String(data.realmId)) as typeof target;
    }
    if (!target) throw httpError('目标角色不存在', 404);
    const before = db
      .prepare('SELECT quantity FROM inventory WHERE character_id = ? AND item_id = ?')
      .get(target.id, itemId) as { quantity: number } | undefined;
    addItem(target.id, itemId, quantity);
    const after = db
      .prepare('SELECT quantity FROM inventory WHERE character_id = ? AND item_id = ?')
      .get(target.id, itemId) as { quantity: number } | undefined;
    logAdminAction(ctx, clientMeta(req), {
      action: 'command.grant-item',
      targetType: 'character',
      targetId: target.id,
      before: { itemId, quantity: before?.quantity ?? 0 },
      after: { itemId, quantity: after?.quantity ?? 0, granted: quantity },
    });
    return {
      ok: true,
      character: { id: target.id, name: target.name },
      item: { id: itemId, name: ITEMS[itemId].name },
      quantity,
      total: after?.quantity ?? quantity,
    };
  });

  app.post('/api/admin/commands/adjust-attributes', async (req) => {
    const ctx = auth(req);
    need(ctx, 'commands.adjust');
    const data = body(req);
    const characterId = Number(data.characterId);
    if (!Number.isInteger(characterId) || characterId <= 0) {
      throw httpError('角色ID无效', 400);
    }
    const row = db
      .prepare('SELECT * FROM characters WHERE id = ?')
      .get(characterId) as
      | (Record<string, number | string | null> & { id: number; max_hp: number; max_mp: number })
      | undefined;
    if (!row) throw httpError('角色不存在', 404);

    const fieldDefs: Record<string, { column: string; min: number; max: number; label: string }> = {
      silver: { column: 'silver', min: 0, max: 2_000_000_000, label: '银两' },
      gold: { column: 'gold', min: 0, max: 1_000_000_000, label: '金砖' },
      level: { column: 'level', min: 1, max: 100, label: '等级' },
      exp: { column: 'exp', min: 0, max: 1_000_000_000, label: '经验' },
      hp: { column: 'hp', min: 0, max: 10_000_000, label: '气血' },
      mp: { column: 'mp', min: 0, max: 10_000_000, label: '精力' },
      atk: { column: 'atk', min: 0, max: 1_000_000, label: '攻击' },
      def: { column: 'def', min: 0, max: 1_000_000, label: '防御' },
      spd: { column: 'spd', min: 0, max: 1_000_000, label: '速度' },
    };

    const updates: string[] = [];
    const params: Array<string | number | null> = [];
    const before: Json = {};
    const after: Json = {};
    for (const [key, def] of Object.entries(fieldDefs)) {
      if (data[key] === undefined || data[key] === null || data[key] === '') continue;
      const value = Number(data[key]);
      if (!Number.isInteger(value) || value < def.min || value > def.max) {
        throw httpError(`${def.label}需为 ${def.min} ~ ${def.max} 的整数`, 400);
      }
      let finalValue = value;
      if (key === 'hp') finalValue = Math.min(value, Number(row.max_hp));
      if (key === 'mp') finalValue = Math.min(value, Number(row.max_mp));
      updates.push(`${def.column} = ?`);
      params.push(finalValue);
      before[key] = row[def.column];
      after[key] = finalValue;
    }
    if (!updates.length) throw httpError('没有需要修改的属性', 400);

    db.prepare(`UPDATE characters SET ${updates.join(', ')}, updated_at = ? WHERE id = ?`).run(
      ...params,
      Date.now(),
      characterId,
    );
    logAdminAction(ctx, clientMeta(req), {
      action: 'command.adjust-attributes',
      targetType: 'character',
      targetId: characterId,
      before,
      after,
    });
    return { ok: true, characterId, changed: after };
  });

  app.post('/api/admin/commands/kick', async (req) => {
    const ctx = auth(req);
    need(ctx, 'commands.maintenance');
    const data = body(req);
    const characterId = Number(data.characterId ?? 0);
    const accountId = Number(data.accountId ?? 0);
    let kicked = 0;
    if (Number.isInteger(characterId) && characterId > 0) {
      kicked = kickCharacterSessions(characterId, '你已被管理员请离游戏');
    } else if (Number.isInteger(accountId) && accountId > 0) {
      kicked = kickAccountSessions(accountId, '你已被管理员请离游戏');
    } else {
      throw httpError('请提供角色ID或账号ID', 400);
    }
    logAdminAction(ctx, clientMeta(req), {
      action: 'command.kick',
      targetType: characterId > 0 ? 'character' : 'account',
      targetId: characterId > 0 ? characterId : accountId,
      after: { kicked },
    });
    return { ok: true, kicked };
  });

  app.post('/api/admin/commands/maintenance', async (req) => {
    const ctx = auth(req);
    need(ctx, 'commands.maintenance');
    const data = body(req);
    if (typeof data.enabled !== 'boolean') throw httpError('enabled 必须是布尔值', 400);
    const beforeEnabled = Boolean(
      getConfigView().find((item) => item.key === 'maintenanceMode')?.value,
    );
    setParam('maintenanceMode', data.enabled, ctx.accountId);
    let message: string | undefined;
    if (data.message !== undefined) {
      message = String(data.message).trim();
      setParam('maintenanceMessage', message, ctx.accountId);
    }
    logAdminAction(ctx, clientMeta(req), {
      action: 'command.maintenance',
      targetType: 'server',
      before: { enabled: beforeEnabled },
      after: { enabled: data.enabled, message },
    });
    return { ok: true, enabled: data.enabled };
  });

  // ------------------------------------------------------------------ audit
  const auditFilters = (req: FastifyRequest) => ({
    operatorId: queryString(req, 'operatorId') ? Number(queryString(req, 'operatorId')) : undefined,
    action: queryString(req, 'action'),
    targetType: queryString(req, 'targetType'),
    targetId: queryString(req, 'targetId'),
    result: queryString(req, 'result'),
    from: toMs(queryString(req, 'from'), '开始时间'),
    to: toMs(queryString(req, 'to'), '结束时间'),
    page: queryInt(req, 'page', 1, 1, 100000),
    pageSize: queryInt(req, 'pageSize', 20, 1, 100),
  });

  app.get('/api/admin/audit', async (req) => {
    const ctx = auth(req);
    need(ctx, 'audit.read');
    return listAuditLogs(auditFilters(req));
  });

  app.get('/api/admin/audit/export', async (req, reply) => {
    const ctx = auth(req);
    need(ctx, 'audit.export');
    const csv = exportAuditLogsCsv(auditFilters(req));
    logAdminAction(ctx, clientMeta(req), {
      action: 'audit.export',
      targetType: 'audit',
    });
    return csvReply(reply, 'admin-audit.csv', csv);
  });

  app.get('/api/admin/audit/:id', async (req) => {
    const ctx = auth(req);
    need(ctx, 'audit.read');
    const id = Number((req.params as Json).id);
    const log = getAuditLog(id);
    if (!log) throw httpError('日志不存在', 404);
    return { log };
  });

  // --------------------------------------------------------------- sessions
  app.get('/api/admin/sessions', async (req) => {
    const ctx = auth(req);
    const all = queryString(req, 'all') === '1';
    if (all) need(ctx, 'sessions.read');
    const rows = db
      .prepare(
        `SELECT s.id, s.account_id, s.role, s.created_at, s.expires_at, s.last_seen_at, s.ip,
                s.user_agent, s.revoked_at, a.username
           FROM gm_sessions s JOIN accounts a ON a.id = s.account_id
          ${all ? '' : 'WHERE s.account_id = ?'}
          ORDER BY s.created_at DESC LIMIT 200`,
      )
      .all(...(all ? [] : [ctx.accountId])) as unknown as Array<{
      id: number;
      account_id: number;
      role: string;
      created_at: number;
      expires_at: number;
      last_seen_at: number;
      ip: string | null;
      user_agent: string | null;
      revoked_at: number | null;
      username: string;
    }>;
    return {
      items: rows.map((row) => ({
        id: row.id,
        accountId: row.account_id,
        username: row.username,
        role: row.role,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
        lastSeenAt: row.last_seen_at,
        ip: row.ip,
        userAgent: row.user_agent,
        revokedAt: row.revoked_at,
        current: row.id === ctx.sessionId,
      })),
    };
  });

  app.delete('/api/admin/sessions/:id', async (req) => {
    const ctx = auth(req);
    const id = Number((req.params as Json).id);
    const row = db.prepare('SELECT id, account_id FROM gm_sessions WHERE id = ?').get(id) as
      | { id: number; account_id: number }
      | undefined;
    if (!row) throw httpError('会话不存在', 404);
    if (row.account_id !== ctx.accountId) need(ctx, 'sessions.revoke');
    revokeAdminSession(id);
    logAdminAction(ctx, clientMeta(req), {
      action: 'session.revoke',
      targetType: 'session',
      targetId: id,
    });
    return { ok: true };
  });

  // ------------------------------------------------------------- GM accounts
  app.get('/api/admin/gm-accounts', async (req) => {
    const ctx = auth(req);
    need(ctx, 'gm.manage');
    const rows = db
      .prepare(
        `SELECT a.id, a.username, a.gm_role, a.status, a.created_at,
                (SELECT COUNT(*) FROM gm_sessions s
                  WHERE s.account_id = a.id AND s.revoked_at IS NULL AND s.expires_at > ?) AS active_sessions
           FROM accounts a WHERE a.is_gm = 1 ORDER BY a.id ASC`,
      )
      .all(Date.now()) as unknown as Array<{
      id: number;
      username: string;
      gm_role: string | null;
      status: string;
      created_at: number;
      active_sessions: number;
    }>;
    return {
      items: rows.map((row) => {
        const role = isGmRole(row.gm_role) ? row.gm_role : 'support';
        return {
          accountId: row.id,
          username: row.username,
          role,
          roleLevel: roleLevel(role),
          status: row.status,
          createdAt: row.created_at,
          activeSessions: Number(row.active_sessions),
        };
      }),
    };
  });

  app.patch('/api/admin/gm-accounts/:accountId', async (req) => {
    const ctx = auth(req);
    need(ctx, 'gm.manage');
    const accountId = Number((req.params as Json).accountId);
    const row = getAccount(accountId);
    if (!row.is_gm) throw httpError('该账号不是 GM 账号', 400);
    const role = parseRole(body(req).role);
    if (role !== 'super_admin' && row.gm_role === 'super_admin') {
      const supers = Number(
        (
          db
            .prepare("SELECT COUNT(*) AS cnt FROM accounts WHERE is_gm = 1 AND gm_role = 'super_admin'")
            .get() as { cnt: number }
        ).cnt,
      );
      if (supers <= 1) throw httpError('必须保留至少一个超级管理员', 409);
    }
    db.prepare('UPDATE accounts SET gm_role = ? WHERE id = ?').run(role, accountId);
    revokeAccountSessions(accountId);
    logAdminAction(ctx, clientMeta(req), {
      action: 'gm.role',
      targetType: 'account',
      targetId: accountId,
      before: { role: row.gm_role },
      after: { role },
    });
    return { ok: true, role };
  });

  app.post('/api/admin/gm-accounts', async (req) => {
    const ctx = auth(req);
    need(ctx, 'gm.manage');
    const data = body(req);
    const accountId = Number(data.accountId);
    const role = parseRole(data.role);
    const row = getAccount(accountId);
    if (row.is_gm) throw httpError('该账号已经是 GM', 409);
    db.prepare('UPDATE accounts SET is_gm = 1, gm_role = ? WHERE id = ?').run(role, accountId);
    logAdminAction(ctx, clientMeta(req), {
      action: 'gm.grant',
      targetType: 'account',
      targetId: accountId,
      before: { isGm: false, role: null },
      after: { isGm: true, role },
    });
    return { ok: true };
  });

  app.post('/api/admin/gm-accounts/:accountId/revoke', async (req) => {
    const ctx = auth(req);
    need(ctx, 'gm.manage');
    const accountId = Number((req.params as Json).accountId);
    if (accountId === ctx.accountId) throw httpError('不能撤销自己的 GM 权限', 400);
    const row = getAccount(accountId);
    if (!row.is_gm) throw httpError('该账号不是 GM 账号', 400);
    if (row.gm_role === 'super_admin') {
      const supers = Number(
        (
          db
            .prepare("SELECT COUNT(*) AS cnt FROM accounts WHERE is_gm = 1 AND gm_role = 'super_admin'")
            .get() as { cnt: number }
        ).cnt,
      );
      if (supers <= 1) throw httpError('必须保留至少一个超级管理员', 409);
    }
    db.prepare('UPDATE accounts SET is_gm = 0, gm_role = NULL WHERE id = ?').run(accountId);
    const revoked = revokeAccountSessions(accountId);
    logAdminAction(ctx, clientMeta(req), {
      action: 'gm.revoke',
      targetType: 'account',
      targetId: accountId,
      before: { isGm: true, role: row.gm_role },
      after: { isGm: false, role: null, revokedSessions: revoked },
    });
    return { ok: true };
  });
}
