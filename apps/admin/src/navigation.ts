import type { Permission } from './types';

export type TabKey =
  | 'overview'
  | 'accounts'
  | 'content'
  | 'guilds'
  | 'assets'
  | 'shop'
  | 'codex'
  | 'config'
  | 'commands'
  | 'audit'
  | 'security';

export interface TabMeta {
  key: TabKey;
  label: string;
  icon: string;
  description: string;
  permissions: Permission[];
}

export const TABS: TabMeta[] = [
  {
    key: 'overview',
    label: '概览',
    icon: '◈',
    description: '服务器运行概况与近期动态',
    permissions: ['dashboard.read'],
  },
  {
    key: 'accounts',
    label: '玩家账号',
    icon: '◉',
    description: '账号检索、封禁与资料维护',
    permissions: ['accounts.read'],
  },
  {
    key: 'content',
    label: '内容管理',
    icon: '▤',
    description: '道具、野怪、地图与 NPC 数据',
    permissions: ['content.read'],
  },
  {
    key: 'guilds',
    label: '帮派管理',
    icon: '⚑',
    description: '帮派列表、资金与解散',
    permissions: ['guild.read'],
  },
  {
    key: 'assets',
    label: '素材',
    icon: '▧',
    description: '野怪与 NPC 形象素材上传、替换与预览',
    permissions: ['content.read'],
  },
  {
    key: 'shop',
    label: '商城',
    icon: '¥',
    description: '商品上架、下架与价格调整',
    permissions: ['content.read'],
  },
  {
    key: 'codex',
    label: '图鉴',
    icon: '❖',
    description: '道具、装备、副将、野怪与地图资料',
    permissions: ['content.read'],
  },
  {
    key: 'config',
    label: '配置中心',
    icon: '◫',
    description: '玩法参数与活动开关',
    permissions: ['config.read'],
  },
  {
    key: 'commands',
    label: 'GM 指令',
    icon: '⌘',
    description: '公告、发放、改属性与停机维护',
    permissions: ['commands.announce', 'commands.grant', 'commands.adjust', 'commands.maintenance'],
  },
  {
    key: 'audit',
    label: '审计日志',
    icon: '≡',
    description: '操作留痕与变更比对',
    permissions: ['audit.read'],
  },
  {
    key: 'security',
    label: '安全与权限',
    icon: '⛨',
    description: 'GM 账号授权与在线会话',
    permissions: ['sessions.read', 'sessions.revoke', 'gm.manage'],
  },
];

export function findTab(key: string): TabMeta | undefined {
  return TABS.find((tab) => tab.key === key);
}

export function canAccessTab(tab: TabMeta, has: (permission: Permission) => boolean): boolean {
  return tab.permissions.length === 0 || tab.permissions.some((permission) => has(permission));
}

export function readTabFromHash(): TabKey {
  const raw = window.location.hash.replace(/^#\/?/, '');
  const match = TABS.find((tab) => tab.key === raw);
  return match ? match.key : 'overview';
}
