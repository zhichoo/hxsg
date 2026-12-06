import { db } from '../db.js';
import type { AdminContext } from './session.js';
import './schema.js';

export interface AuditEntry {
  action: string;
  targetType?: string | null;
  targetId?: string | number | null;
  before?: unknown;
  after?: unknown;
  result?: 'success' | 'failure';
  error?: string | null;
}

export interface AuditFilters {
  operatorId?: number;
  action?: string;
  targetType?: string;
  targetId?: string;
  result?: string;
  from?: number;
  to?: number;
  page?: number;
  pageSize?: number;
}

const SECRET_KEYS = /password|token|secret|hash/i;

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 5 || value === null || value === undefined) return value ?? null;
  if (Array.isArray(value)) return value.slice(0, 100).map((v) => redact(v, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEYS.test(k) ? '[redacted]' : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

function safeJson(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  try {
    return JSON.stringify(redact(value));
  } catch {
    return null;
  }
}

export function logAdminAction(
  ctx: AdminContext,
  meta: { ip: string; userAgent: string },
  entry: AuditEntry,
): void {
  try {
    db.prepare(
      `INSERT INTO admin_audit_logs
        (operator_id, operator_name, operator_role, action, target_type, target_id,
         before_json, after_json, result, error, ip, user_agent, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      ctx.accountId,
      ctx.username,
      ctx.role,
      entry.action,
      entry.targetType ?? null,
      entry.targetId === undefined || entry.targetId === null ? null : String(entry.targetId),
      safeJson(entry.before),
      safeJson(entry.after),
      entry.result ?? 'success',
      entry.error ?? null,
      meta.ip,
      meta.userAgent,
      Date.now(),
    );
  } catch {
    // Auditing must never break the business operation.
  }
}

function buildAuditWhere(filters: AuditFilters): { where: string; params: Array<string | number> } {
  const clauses: string[] = [];
  const params: Array<string | number> = [];
  if (filters.operatorId) {
    clauses.push('operator_id = ?');
    params.push(filters.operatorId);
  }
  if (filters.action) {
    clauses.push('action LIKE ?');
    params.push(`%${filters.action}%`);
  }
  if (filters.targetType) {
    clauses.push('target_type = ?');
    params.push(filters.targetType);
  }
  if (filters.targetId) {
    clauses.push('target_id = ?');
    params.push(filters.targetId);
  }
  if (filters.result) {
    clauses.push('result = ?');
    params.push(filters.result);
  }
  if (filters.from) {
    clauses.push('created_at >= ?');
    params.push(filters.from);
  }
  if (filters.to) {
    clauses.push('created_at <= ?');
    params.push(filters.to);
  }
  return {
    where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '',
    params,
  };
}

interface AuditRow {
  id: number;
  operator_id: number;
  operator_name: string;
  operator_role: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  before_json: string | null;
  after_json: string | null;
  result: string;
  error: string | null;
  ip: string | null;
  user_agent: string | null;
  created_at: number;
}

function mapAuditRow(row: AuditRow) {
  return {
    id: row.id,
    operatorId: row.operator_id,
    operatorName: row.operator_name,
    operatorRole: row.operator_role,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    beforeJson: row.before_json,
    afterJson: row.after_json,
    result: row.result,
    error: row.error,
    ip: row.ip,
    userAgent: row.user_agent,
    createdAt: row.created_at,
  };
}

export function listAuditLogs(filters: AuditFilters) {
  const page = Math.max(1, Math.floor(filters.page ?? 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(filters.pageSize ?? 20)));
  const { where, params } = buildAuditWhere(filters);
  const total = Number(
    (
      db.prepare(`SELECT COUNT(*) AS cnt FROM admin_audit_logs ${where}`).get(...params) as {
        cnt: number;
      }
    ).cnt,
  );
  const rows = db
    .prepare(
      `SELECT * FROM admin_audit_logs ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    )
    .all(...params, pageSize, (page - 1) * pageSize) as unknown as AuditRow[];
  return { items: rows.map(mapAuditRow), total, page, pageSize };
}

export function getAuditLog(id: number) {
  const row = db.prepare('SELECT * FROM admin_audit_logs WHERE id = ?').get(id) as
    | AuditRow
    | undefined;
  return row ? mapAuditRow(row) : null;
}

export function exportAuditLogsCsv(filters: AuditFilters): string {
  const { where, params } = buildAuditWhere(filters);
  const rows = db
    .prepare(
      `SELECT * FROM admin_audit_logs ${where} ORDER BY created_at DESC, id DESC LIMIT 5000`,
    )
    .all(...params) as unknown as AuditRow[];

  const header = [
    'ID',
    '操作人ID',
    '操作人',
    '角色',
    '动作',
    '对象类型',
    '对象ID',
    '结果',
    '错误',
    'IP',
    '时间',
    '变更前',
    '变更后',
  ];
  const lines = [header.join(',')];
  for (const row of rows) {
    lines.push(
      [
        row.id,
        row.operator_id,
        row.operator_name,
        row.operator_role,
        row.action,
        row.target_type ?? '',
        row.target_id ?? '',
        row.result,
        row.error ?? '',
        row.ip ?? '',
        new Date(row.created_at).toISOString(),
        row.before_json ?? '',
        row.after_json ?? '',
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return `\uFEFF${lines.join('\r\n')}`;
}

function csvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
