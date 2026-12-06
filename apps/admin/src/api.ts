import type {
  AccountDetailResponse,
  AccountListItem,
  AdminConfig,
  AdminGuildItem,
  AdminSession,
  AssetBundle,
  AuditItem,
  CharacterListResponse,
  ContentDetailResponse,
  ContentListItem,
  ContentSummary,
  ContentType,
  CodexRow,
  CodexType,
  DashboardData,
  GmAccount,
  LoginResponse,
  MeResponse,
  Paged,
  ShopItem,
} from './types';

const TOKEN_KEY = 'hxsg_admin_token';
const API_PREFIX = '/api/admin';

export type QueryValue = string | number | boolean | null | undefined;
export type Query = Record<string, QueryValue>;

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function getAdminToken(): string | null {
  try {
    return window.sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAdminToken(token: string | null): void {
  try {
    if (token) window.sessionStorage.setItem(TOKEN_KEY, token);
    else window.sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // 私密模式下 sessionStorage 可能不可用，忽略。
  }
}

function buildQuery(query?: Query): string {
  if (!query) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

async function readError(response: Response): Promise<string> {
  try {
    const text = await response.text();
    if (text) {
      try {
        const data = JSON.parse(text) as { error?: unknown };
        if (data && typeof data.error === 'string') return data.error;
      } catch {
        return text;
      }
    }
  } catch {
    // 忽略解析失败。
  }
  return `请求失败（HTTP ${response.status}）`;
}

export async function apiFetch<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    query?: Query;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const token = getAdminToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';

  let response: Response;
  try {
    response = await fetch(`${API_PREFIX}${path}${buildQuery(options.query)}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw error;
    throw new ApiError('网络异常，无法连接服务器', 0);
  }

  // 登录接口的 401 是账号密码错误，不应触发全局“登录过期”处理。
  if (response.status === 401 && path !== '/auth/login') {
    setAdminToken(null);
    unauthorizedHandler?.();
    throw new ApiError('登录已过期，请重新登录', 401);
  }

  if (!response.ok) {
    throw new ApiError(await readError(response), response.status);
  }

  const text = await response.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as unknown as T;
  }
}

export async function downloadCsv(
  path: string,
  query: Query,
  filename: string,
): Promise<void> {
  const headers: Record<string, string> = { Accept: 'text/csv,text/plain,*/*' };
  const token = getAdminToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response: Response;
  try {
    response = await fetch(`${API_PREFIX}${path}${buildQuery(query)}`, { headers });
  } catch {
    throw new ApiError('网络异常，无法连接服务器', 0);
  }
  if (response.status === 401) {
    setAdminToken(null);
    unauthorizedHandler?.();
    throw new ApiError('登录已过期，请重新登录', 401);
  }
  if (!response.ok) {
    throw new ApiError(await readError(response), response.status);
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const api = {
  login: (body: { username: string; password: string }) =>
    apiFetch<LoginResponse>('/auth/login', { method: 'POST', body }),
  me: () => apiFetch<MeResponse>('/auth/me'),
  logout: () => apiFetch<unknown>('/auth/logout', { method: 'POST' }),

  dashboard: () => apiFetch<DashboardData>('/dashboard'),

  accounts: (query: Query) => apiFetch<Paged<AccountListItem>>('/accounts', { query }),
  account: (id: number | string) =>
    apiFetch<AccountDetailResponse>(`/accounts/${encodeURIComponent(String(id))}`),
  updateAccount: (id: number | string, body: { adminNote?: string; password?: string }) =>
    apiFetch<unknown>(`/accounts/${encodeURIComponent(String(id))}`, {
      method: 'PATCH',
      body,
    }),
  banAccount: (
    id: number | string,
    body: { reason: string; durationHours?: number },
  ) =>
    apiFetch<unknown>(`/accounts/${encodeURIComponent(String(id))}/ban`, {
      method: 'POST',
      body,
    }),
  unbanAccount: (id: number | string) =>
    apiFetch<unknown>(`/accounts/${encodeURIComponent(String(id))}/unban`, {
      method: 'POST',
    }),

  characters: (query: Query) =>
    apiFetch<CharacterListResponse>('/characters', { query }),

  contentSummary: () => apiFetch<ContentSummary>('/content/summary'),
  contentList: (type: ContentType, query: Query) =>
    apiFetch<Paged<ContentListItem>>(`/content/${type}`, { query }),
  contentDetail: (type: ContentType, id: string) =>
    apiFetch<ContentDetailResponse>(`/content/${type}/${encodeURIComponent(id)}`),
  createContent: (type: ContentType, entity: unknown) =>
    apiFetch<{ ok: true }>(`/content/${type}`, { method: 'POST', body: entity }),
  updateContent: (type: ContentType, id: string, entity: unknown) =>
    apiFetch<{ ok: true }>(`/content/${type}/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: entity,
    }),
  deleteContent: (type: ContentType, id: string) =>
    apiFetch<{ ok: true }>(`/content/${type}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  reloadContent: () =>
    apiFetch<{ ok: true }>('/content/reload', { method: 'POST' }),

  shopItems: () => apiFetch<{ items: ShopItem[] }>('/shop/items'),
  updateShopItem: (
    itemId: string,
    body: { shopAvailable?: boolean; priceSilver?: number; priceGold?: number | null },
  ) =>
    apiFetch<{ ok: true; entity: unknown }>(
      `/shop/items/${encodeURIComponent(itemId)}`,
      { method: 'PATCH', body },
    ),

  guilds: (query: Query) => apiFetch<Paged<AdminGuildItem>>('/guilds', { query }),
  disbandGuild: (id: number | string) =>
    apiFetch<{ ok: true; message: string }>(
      `/guilds/${encodeURIComponent(String(id))}/disband`,
      { method: 'POST' },
    ),

  codex: (type: CodexType, query: Query) =>
    apiFetch<Paged<CodexRow>>(`/codex/${type}`, { query }),

  assets: () => apiFetch<AssetBundle>('/assets'),
  uploadEnemyAsset: (body: { key: string; head: string; body: string; legs: string }) =>
    apiFetch<{ ok: true; key: string }>('/assets/enemy', { method: 'POST', body }),
  uploadNpcAsset: (body: { key: string; image: string }) =>
    apiFetch<{ ok: true; key: string }>('/assets/npc', { method: 'POST', body }),
  uploadItemAsset: (body: { key: string; image: string }) =>
    apiFetch<{ ok: true; key: string }>('/assets/item', { method: 'POST', body }),
  uploadMapAsset: (body: { key: string; image: string }) =>
    apiFetch<{ ok: true; key: string }>('/assets/map', { method: 'POST', body }),
  uploadMapBgAsset: (body: {
    key: string;
    topLeft: string;
    topRight: string;
    bottomLeft: string;
    bottomRight: string;
  }) => apiFetch<{ ok: true; key: string }>('/assets/mapbg', { method: 'POST', body }),
  deleteAsset: (kind: 'enemy' | 'npc' | 'item' | 'map' | 'mapbg', key: string) =>
    apiFetch<{ ok: true }>(`/assets/${kind}/${encodeURIComponent(key)}`, {
      method: 'DELETE',
    }),

  config: () => apiFetch<AdminConfig>('/config'),
  updateParam: (key: string, value: unknown) =>
    apiFetch<unknown>(`/config/params/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: { value },
    }),
  updateActivity: (
    key: string,
    body: { enabled?: boolean; startsAt?: string | null; endsAt?: string | null },
  ) =>
    apiFetch<unknown>(`/config/activities/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body,
    }),

  announce: (body: { realmId?: string; channel?: string; message: string }) =>
    apiFetch<unknown>('/commands/announcement', { method: 'POST', body }),
  grantItem: (body: {
    characterId?: number;
    accountId?: number;
    realmId?: string;
    itemId: string;
    quantity: number;
  }) => apiFetch<unknown>('/commands/grant-item', { method: 'POST', body }),
  adjustAttributes: (body: {
    characterId: number;
    silver?: number;
    gold?: number;
    level?: number;
    exp?: number;
    hp?: number;
    mp?: number;
    atk?: number;
    def?: number;
    spd?: number;
  }) => apiFetch<unknown>('/commands/adjust-attributes', { method: 'POST', body }),
  kick: (body: { characterId?: number; accountId?: number }) =>
    apiFetch<unknown>('/commands/kick', { method: 'POST', body }),
  maintenance: (body: { enabled: boolean; message?: string }) =>
    apiFetch<unknown>('/commands/maintenance', { method: 'POST', body }),

  audits: (query: Query) => apiFetch<Paged<AuditItem>>('/audit', { query }),

  sessions: () => apiFetch<{ items: AdminSession[] }>('/sessions?all=1'),
  revokeSession: (id: string | number) =>
    apiFetch<unknown>(`/sessions/${encodeURIComponent(String(id))}`, {
      method: 'DELETE',
    }),

  gmAccounts: () => apiFetch<{ items: GmAccount[] }>('/gm-accounts'),
  updateGmRole: (accountId: number | string, role: string) =>
    apiFetch<unknown>(`/gm-accounts/${encodeURIComponent(String(accountId))}`, {
      method: 'PATCH',
      body: { role },
    }),
  grantGm: (body: { accountId: number; role: string }) =>
    apiFetch<unknown>('/gm-accounts', { method: 'POST', body }),
  revokeGm: (accountId: number | string) =>
    apiFetch<unknown>(`/gm-accounts/${encodeURIComponent(String(accountId))}/revoke`, {
      method: 'POST',
    }),
};
