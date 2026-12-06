export const GM_ROLES = ['super_admin', 'admin', 'operator', 'support'] as const;
export type GmRole = (typeof GM_ROLES)[number];

export const ROLE_META: Record<GmRole, { label: string; level: number }> = {
  super_admin: { label: '超级管理员', level: 100 },
  admin: { label: '管理员', level: 80 },
  operator: { label: '运营', level: 60 },
  support: { label: '客服', level: 30 },
};

export const PERMISSIONS = [
  'dashboard.read',
  'accounts.read',
  'accounts.write',
  'accounts.ban',
  'accounts.export',
  'content.read',
  'content.write',
  'config.read',
  'config.write',
  'commands.announce',
  'commands.grant',
  'commands.adjust',
  'commands.maintenance',
  'audit.read',
  'audit.export',
  'sessions.read',
  'sessions.revoke',
  'guild.read',
  'guild.manage',
  'gm.manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];

const ROLE_PERMISSIONS: Record<GmRole, Permission[] | '*'> = {
  super_admin: '*',
  admin: PERMISSIONS.filter((p) => p !== 'gm.manage'),
  operator: [
    'dashboard.read',
    'accounts.read',
    'accounts.write',
    'content.read',
    'content.write',
    'config.read',
    'commands.announce',
    'commands.grant',
    'commands.adjust',
    'audit.read',
    'guild.read',
    'guild.manage',
  ],
  support: [
    'dashboard.read',
    'accounts.read',
    'content.read',
    'audit.read',
    'sessions.read',
    'guild.read',
  ],
};

export function isGmRole(value: unknown): value is GmRole {
  return typeof value === 'string' && (GM_ROLES as readonly string[]).includes(value);
}

export function permissionsFor(role: GmRole): Permission[] {
  const list = ROLE_PERMISSIONS[role];
  return list === '*' ? [...PERMISSIONS] : [...list];
}

export function hasPermission(role: GmRole, permission: Permission): boolean {
  const list = ROLE_PERMISSIONS[role];
  return list === '*' || list.includes(permission);
}

export function roleLevel(role: GmRole): number {
  return ROLE_META[role].level;
}

export function roleLabel(role: GmRole): string {
  return ROLE_META[role].label;
}
