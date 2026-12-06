export type Permission =
  | 'dashboard.read'
  | 'accounts.read'
  | 'accounts.write'
  | 'accounts.ban'
  | 'accounts.export'
  | 'content.read'
  | 'content.write'
  | 'config.read'
  | 'config.write'
  | 'commands.announce'
  | 'commands.grant'
  | 'commands.adjust'
  | 'commands.maintenance'
  | 'audit.read'
  | 'sessions.read'
  | 'sessions.revoke'
  | 'guild.read'
  | 'guild.manage'
  | 'gm.manage';

export type AdminRole = 'super_admin' | 'admin' | 'operator' | 'support';

export interface AdminAccountRef {
  id: number;
  username: string;
}

export interface LoginResponse {
  token: string;
  expiresAt: string;
  role: string;
  roleLevel: number;
  permissions: string[];
  account: AdminAccountRef;
}

export type MeResponse = Omit<LoginResponse, 'token'>;

export interface OnlineRealm {
  realmId: string;
  realmName: string;
  count: number;
}

export interface DashboardStats {
  accounts: number;
  bannedAccounts: number;
  characters: number;
  online: OnlineRealm[];
  totalSilver: number;
  totalGold: number;
  newAccountsToday: number;
}

export interface ActivityState {
  key: string;
  name: string;
  enabled: boolean;
  startsAt: string | null;
  endsAt: string | null;
}

export interface RecentAudit {
  id: number | string;
  operatorName: string;
  action: string;
  targetType: string;
  targetId: string;
  result: string;
  createdAt: string;
}

export interface DashboardData {
  stats: DashboardStats;
  maintenance: { enabled: boolean; message: string | null };
  activities: ActivityState[];
  recentAudits: RecentAudit[];
}

export interface AccountListItem {
  id: number;
  username: string;
  status: string;
  banReason: string | null;
  bannedUntil: string | null;
  isGm: boolean;
  gmRole: string | null;
  adminNote: string | null;
  createdAt: string;
  characterCount: number;
}

export interface AccountCharacter {
  id: number;
  name: string;
  realmId: string;
  level: number;
  silver: number;
  gold: number;
  mapId: string;
}

export interface AccountDetail {
  id: number;
  username: string;
  status: string;
  banReason: string | null;
  bannedUntil: string | null;
  adminNote: string | null;
  createdAt: string;
  isGm: boolean;
  gmRole: string | null;
}

export interface AccountDetailResponse {
  account: AccountDetail;
  characters: AccountCharacter[];
  gmRole: string | null;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CharacterListItem {
  id: number;
  accountId: number;
  name: string;
  realmId: string;
  level: number;
  silver: number;
  gold: number;
}

export interface CharacterListResponse {
  items: CharacterListItem[];
  total: number;
}

export type ContentType = 'items' | 'enemy-groups' | 'maps' | 'npcs' | 'quests';

export interface ContentSummary {
  items: number;
  enemyGroups: number;
  maps: number;
  npcs: number;
  quests: number;
}

export interface ContentListItem {
  id: string;
  name: string;
  source: string;
  overridden: boolean;
  mapId?: string;
}

export interface ContentDetailResponse {
  entity: unknown;
  meta: { source: string; updatedAt: string | null; updatedBy: string | null };
}

export interface ShopItem {
  itemId: string;
  name: string;
  type: string;
  priceSilver: number;
  priceGold: number | null;
  shopAvailable: boolean;
  overridden: boolean;
}

export type CodexType = 'items' | 'equipment' | 'generals' | 'enemies' | 'maps';

export type AssetSource = 'builtin' | 'custom' | 'content';

export interface EnemyAssetItem {
  key: string;
  label?: string;
  source: AssetSource;
  urls: { head: string; body: string; legs: string };
  updatedAt: string | null;
}

export interface NpcAssetItem {
  key: string;
  label?: string;
  source: AssetSource;
  url: string;
  updatedAt: string | null;
}

export interface ItemAssetItem {
  key: string;
  label?: string;
  source: AssetSource;
  url: string;
  updatedAt: string | null;
}

export interface MapAssetItem {
  key: string;
  label?: string;
  source: AssetSource;
  url: string;
  updatedAt: string | null;
}

export interface MapBgAssetItem {
  key: string;
  label?: string;
  source: AssetSource;
  urls: { topLeft: string; topRight: string; bottomLeft: string; bottomRight: string };
  updatedAt: string | null;
}

export interface AssetBundle {
  enemies: EnemyAssetItem[];
  npcs: NpcAssetItem[];
  items: ItemAssetItem[];
  maps: MapAssetItem[];
  mapbgs: MapBgAssetItem[];
}

export interface CodexRow {
  id: string;
  name: string;
  subtitle: string;
  extra: string;
}

export interface ConfigParam {
  key: string;
  value: unknown;
  type: string;
  description: string;
  min?: number;
  max?: number;
}

export interface ConfigActivity {
  key: string;
  name: string;
  description: string;
  enabled: boolean;
  startsAt: string | null;
  endsAt: string | null;
  updatedAt: string | null;
}

export interface AdminConfig {
  params: ConfigParam[];
  activities: ConfigActivity[];
}

export interface AuditItem {
  id: number | string;
  operatorId: number;
  operatorName: string;
  operatorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  beforeJson: unknown;
  afterJson: unknown;
  result: string;
  error: string | null;
  ip: string | null;
  createdAt: string;
}

export interface AdminSession {
  id: string | number;
  accountId: number;
  username: string;
  role: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt: string | null;
  ip: string | null;
  userAgent: string | null;
  revokedAt: string | null;
  current: boolean;
}

export interface AdminGuildItem {
  id: number;
  realmId: string;
  name: string;
  notice: string;
  funds: number;
  leaderName: string;
  memberCount: number;
  createdAt: string;
}

export interface GmAccount {
  accountId: number;
  username: string;
  role: string;
  roleLevel: number;
  status: string;
  createdAt: string;
  activeSessions: number;
}
