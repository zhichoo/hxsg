#!/usr/bin/env node
/**
 * GM 后台自动化测试脚本
 * 覆盖：核心功能、权限边界、安全性（封禁/维护/限流/越权/审计脱敏）。
 *
 * 用法：
 *   corepack pnpm --filter @hxsg/server build
 *   node scripts/admin-smoke-test.mjs
 *
 * 脚本会使用独立临时数据库（.tmp-gm-autotest）在测试端口启动一个服务进程，
 * 测试结束后自动关闭并清理数据库，不影响正式数据。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.ADMIN_TEST_PORT || 3100);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const DATA_DIR = path.join(root, '.tmp-gm-autotest');
const serverEntry = path.join(root, 'apps/server/dist/index.js');

if (!fs.existsSync(serverEntry)) {
  console.error('未找到 apps/server/dist/index.js，请先执行：corepack pnpm --filter @hxsg/server build');
  process.exit(1);
}

fs.rmSync(DATA_DIR, { recursive: true, force: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

const child = spawn(process.execPath, [serverEntry], {
  cwd: root,
  env: { ...process.env, HXSG_DATA_DIR: DATA_DIR, PORT: String(PORT), HOST: '127.0.0.1' },
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
});
let serverLog = '';
child.stdout.on('data', (d) => (serverLog += d.toString()));
child.stderr.on('data', (d) => (serverLog += d.toString()));

const results = [];
function check(group, name, pass, detail = '') {
  results.push({ group, name, pass: Boolean(pass), detail: pass ? '' : detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  [${group}] ${name}${pass ? '' : `  -> ${detail}`}`);
}

async function http(method, urlPath, { token, body } = {}) {
  const res = await fetch(BASE_URL + urlPath, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const buf = Buffer.from(await res.arrayBuffer());
  const text = buf.toString('utf8');
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, text, bytes: buf, headers: res.headers };
}

async function waitHealth(timeoutMs = 30_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) return true;
    } catch {
      // server not ready yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

const ID = (prefix) => `${prefix}_${Date.now().toString(36)}`;
const enc = encodeURIComponent;

async function main() {
  if (!(await waitHealth())) {
    throw new Error(`测试服务启动超时\n${serverLog.slice(-2000)}`);
  }

  // =============================================================== 初始化
  const rootReg = await http('POST', '/api/auth/register', {
    body: { username: 'gm_root', password: 'RootPass123' },
  });
  check(
    '初始化',
    '首个注册账号自动成为超级管理员',
    rootReg.status === 200 && rootReg.json?.isGm === true,
    JSON.stringify(rootReg.json ?? rootReg.text),
  );

  const playerReg = await http('POST', '/api/auth/register', {
    body: { username: 'gm_player', password: 'PlayerPass123' },
  });
  const opReg = await http('POST', '/api/auth/register', {
    body: { username: 'gm_operator', password: 'OperatorPass123' },
  });
  const supReg = await http('POST', '/api/auth/register', {
    body: { username: 'gm_support', password: 'SupportPass123' },
  });
  const rateReg = await http('POST', '/api/auth/register', {
    body: { username: 'gm_rate_probe', password: 'RatePass123' },
  });
  check(
    '初始化',
    '创建玩家/运营/客服/限流探针账号',
    [playerReg, opReg, supReg, rateReg].every((r) => r.status === 200 && r.json?.accountId),
    JSON.stringify([playerReg, opReg, supReg, rateReg].map((r) => r.status)),
  );

  const rootLogin = await http('POST', '/api/admin/auth/login', {
    body: { username: 'gm_root', password: 'RootPass123' },
  });
  const rootToken = rootLogin.json?.token;
  check(
    '认证',
    '超级管理员登录成功并返回权限集合',
    rootLogin.status === 200 && typeof rootToken === 'string' && rootLogin.json?.permissions?.length === 18,
    `${rootLogin.status} ${rootLogin.json?.error ?? ''}`,
  );

  const me = await http('GET', '/api/admin/auth/me', { token: rootToken });
  check('认证', '会话信息与角色等级正确', me.status === 200 && me.json?.role === 'super_admin' && me.json?.roleLevel === 100, `${me.status}`);

  const wrongLogin = await http('POST', '/api/admin/auth/login', {
    body: { username: 'gm_root', password: 'wrong-password' },
  });
  check('认证', '错误密码登录被拒绝(401)', wrongLogin.status === 401, `${wrongLogin.status}`);

  const nonGmLogin = await http('POST', '/api/admin/auth/login', {
    body: { username: 'gm_player', password: 'PlayerPass123' },
  });
  check('权限边界', '非 GM 账号无法登录后台(403)', nonGmLogin.status === 403, `${nonGmLogin.status}`);

  const grantOp = await http('POST', '/api/admin/gm-accounts', {
    token: rootToken,
    body: { accountId: opReg.json.accountId, role: 'operator' },
  });
  const grantSup = await http('POST', '/api/admin/gm-accounts', {
    token: rootToken,
    body: { accountId: supReg.json.accountId, role: 'support' },
  });
  check('GM 账号管理', '授予运营/客服角色', grantOp.status === 200 && grantSup.status === 200, `${grantOp.status}/${grantSup.status}`);

  const opLogin = await http('POST', '/api/admin/auth/login', {
    body: { username: 'gm_operator', password: 'OperatorPass123' },
  });
  const supLogin = await http('POST', '/api/admin/auth/login', {
    body: { username: 'gm_support', password: 'SupportPass123' },
  });
  check(
    'GM 账号管理',
    '运营/客服可登录且权限数量符合角色定义',
    opLogin.status === 200 && opLogin.json?.permissions?.length === 10 && supLogin.status === 200 && supLogin.json?.permissions?.length === 5,
    `${opLogin.json?.permissions?.length}/${supLogin.json?.permissions?.length}`,
  );

  // ============================================================= 功能测试
  const health = await http('GET', '/api/health');
  check('功能-基础', '健康检查可用', health.status === 200 && health.json?.ok === true, `${health.status}`);

  const emptyOverrides = await http('GET', '/api/content/overrides');
  check(
    '功能-内容',
    '公开内容覆盖层初始为空',
    emptyOverrides.status === 200 && Array.isArray(emptyOverrides.json?.overrides) && emptyOverrides.json.overrides.length === 0,
    `${emptyOverrides.status}`,
  );

  const dashboard = await http('GET', '/api/admin/dashboard', { token: rootToken });
  check(
    '功能-总览',
    '仪表盘统计/在线/活动/最近日志返回正常',
    dashboard.status === 200 && dashboard.json?.stats?.accounts >= 5 && Array.isArray(dashboard.json?.activities) && Array.isArray(dashboard.json?.recentAudits),
    `${dashboard.status}`,
  );

  const accountList = await http('GET', '/api/admin/accounts?query=gm_player', { token: rootToken });
  const playerAccount = accountList.json?.items?.find((item) => item.username === 'gm_player');
  check(
    '功能-账号',
    '账号查询命中目标账号',
    accountList.status === 200 && Boolean(playerAccount),
    `${accountList.status}`,
  );

  const accountExport = await http('GET', '/api/admin/accounts/export', { token: rootToken });
  check(
    '功能-账号',
    '账号数据导出 CSV 含 BOM 与表头',
    accountExport.status === 200 &&
      accountExport.bytes[0] === 0xef &&
      accountExport.bytes[1] === 0xbb &&
      accountExport.bytes[2] === 0xbf &&
      accountExport.text.includes('账号ID'),
    `${accountExport.status}`,
  );

  const charRes = await http('POST', '/api/character', {
    token: playerReg.json.token,
    body: { realmId: 'dingjunshan', name: '自动测试甲', roleClass: 'wushi', gender: 'male' },
  });
  const characterId = charRes.json?.character?.id;
  check('初始化', '创建测试角色', charRes.status === 200 && Number.isInteger(characterId), JSON.stringify(charRes.json ?? charRes.text));

  const grantItem = await http('POST', '/api/admin/commands/grant-item', {
    token: rootToken,
    body: { characterId, itemId: 'jinchuang', quantity: 3 },
  });
  const playerMeAfterGrant = await http('GET', '/api/me?realmId=dingjunshan', { token: playerReg.json.token });
  const grantedRow = playerMeAfterGrant.json?.character?.inventory?.find((row) => row.itemId === 'jinchuang');
  check(
    '功能-指令',
    '发放道具并同步到玩家背包',
    grantItem.status === 200 && Number(grantedRow?.quantity) >= 3,
    `${grantItem.status} qty=${grantedRow?.quantity}`,
  );

  const adjust = await http('POST', '/api/admin/commands/adjust-attributes', {
    token: rootToken,
    body: { characterId, silver: 500000, level: 15 },
  });
  const playerMeAfterAdjust = await http('GET', '/api/me?realmId=dingjunshan', { token: playerReg.json.token });
  check(
    '功能-指令',
    '调整玩家属性并落库',
    adjust.status === 200 && playerMeAfterAdjust.json?.character?.silver === 500000 && playerMeAfterAdjust.json?.character?.level === 15,
    `${adjust.status} silver=${playerMeAfterAdjust.json?.character?.silver} level=${playerMeAfterAdjust.json?.character?.level}`,
  );

  const announce = await http('POST', '/api/admin/commands/announcement', {
    token: rootToken,
    body: { message: '自动化测试公告', channel: 'shi', realmId: 'all' },
  });
  check('功能-指令', '发送全服公告', announce.status === 200 && announce.json?.realms >= 1, `${announce.status}`);

  const kick = await http('POST', '/api/admin/commands/kick', {
    token: rootToken,
    body: { characterId },
  });
  check('功能-指令', '踢下线指令执行成功', kick.status === 200 && typeof kick.json?.kicked === 'number', `${kick.status}`);

  const setParam = await http('PUT', '/api/admin/config/params/expMultiplier', {
    token: rootToken,
    body: { value: 2.5 },
  });
  const getConfig = await http('GET', '/api/admin/config', { token: rootToken });
  const expParam = getConfig.json?.params?.find((item) => item.key === 'expMultiplier');
  check('功能-配置', '动态调整经验倍率并读取生效', setParam.status === 200 && expParam?.value === 2.5, `${setParam.status} value=${expParam?.value}`);

  const badParam = await http('PUT', '/api/admin/config/params/expMultiplier', {
    token: rootToken,
    body: { value: 9999 },
  });
  check('功能-配置', '非法配置值被拒绝(400)', badParam.status === 400, `${badParam.status}`);

  const disableArena = await http('PUT', '/api/admin/config/activities/arena', {
    token: rootToken,
    body: { enabled: false },
  });
  const arenaBlocked = await http('POST', '/api/arena/challenge', {
    token: playerReg.json.token,
    body: { realmId: 'dingjunshan' },
  });
  const enableArena = await http('PUT', '/api/admin/config/activities/arena', {
    token: rootToken,
    body: { enabled: true },
  });
  check(
    '功能-配置',
    '活动下线后游戏接口拦截，上线后恢复',
    disableArena.status === 200 && arenaBlocked.status === 400 && String(arenaBlocked.json?.error ?? '').includes('未开放') && enableArena.status === 200,
    `${disableArena.status}/${arenaBlocked.status}/${enableArena.status}`,
  );

  // ========================================================= 内容热更新
  const itemId = ID('gm_auto_pill');
  const createItem = await http('POST', '/api/admin/content/items', {
    token: rootToken,
    body: { itemId, name: '自动化丹药', type: 'consumable', priceSilver: 100, hpRestore: 50 },
  });
  const getItem = await http('GET', `/api/admin/content/items/${enc(itemId)}`, { token: rootToken });
  const overridesAfterItem = await http('GET', '/api/content/overrides');
  const itemOverride = overridesAfterItem.json?.overrides?.find((row) => row.entityType === 'items' && row.entityId === itemId);
  check(
    '功能-内容',
    '新增道具并可查询/下发到客户端',
    createItem.status === 200 && getItem.status === 200 && Boolean(itemOverride),
    `${createItem.status}/${getItem.status}`,
  );

  const updateItem = await http('PUT', `/api/admin/content/items/${enc(itemId)}`, {
    token: rootToken,
    body: { itemId, name: '自动化丹药·改', type: 'consumable', priceSilver: 200, hpRestore: 80 },
  });
  const getUpdatedItem = await http('GET', `/api/admin/content/items/${enc(itemId)}`, { token: rootToken });
  check(
    '功能-内容',
    '编辑道具后立即生效',
    updateItem.status === 200 && getUpdatedItem.json?.entity?.name === '自动化丹药·改' && getUpdatedItem.json?.entity?.priceSilver === 200,
    `${updateItem.status}`,
  );

  const groupId = ID('gm_auto_group');
  const createGroup = await http('POST', '/api/admin/content/enemy-groups', {
    token: rootToken,
    body: {
      id: groupId,
      name: '自动化野怪组',
      mapId: 'xinshoucun',
      minLevel: 1,
      silverReward: 10,
      expReward: 10,
      enemies: [
        { name: '自动化小怪', level: 1, roleClass: 'wushi', spriteKey: 'wushi', hp: 50, mp: 0, atk: 5, spd: 5 },
      ],
    },
  });
  const publicGroup = await http('GET', '/api/content/overrides');
  check(
    '功能-内容',
    '插入野怪组并下发到客户端',
    createGroup.status === 200 && publicGroup.json?.overrides?.some((row) => row.entityType === 'enemy-groups' && row.entityId === groupId),
    `${createGroup.status}`,
  );

  const npcId = ID('gm_auto_npc');
  const createNpc = await http('POST', '/api/admin/content/npcs', {
    token: rootToken,
    body: { mapId: 'xinshoucun', npc: { id: npcId, name: '自动化NPC', action: 'battle', enemyGroupId: groupId } },
  });
  const publicNpc = await http('GET', '/api/content/overrides');
  const npcOverride = publicNpc.json?.overrides?.find((row) => row.entityType === 'npcs' && row.payload?.npc?.id === npcId);
  check(
    '功能-内容',
    '插入 NPC 并下发到客户端',
    createNpc.status === 200 && Boolean(npcOverride),
    `${createNpc.status}`,
  );

  const mapId = ID('gm_auto_map');
  const createMap = await http('POST', '/api/admin/content/maps', {
    token: rootToken,
    body: {
      id: mapId,
      name: '自动化测试地图',
      region: '测试区域',
      desc: '自动化测试用地图',
      isSafe: true,
      recommendedLevel: '1',
      thumb: '',
      battleBg: '',
      neighbors: ['xinshoucun'],
      npcs: [],
      facilities: [],
    },
  });
  const publicMap = await http('GET', '/api/content/overrides');
  const mapOverride = publicMap.json?.overrides?.find((row) => row.entityType === 'maps' && row.entityId === mapId);
  const xinshouOverride = publicMap.json?.overrides?.find((row) => row.entityType === 'maps' && row.entityId === 'xinshoucun');
  check(
    '功能-内容',
    '插入地图并自动补齐双向邻居',
    createMap.status === 200 && Boolean(mapOverride) && Array.isArray(xinshouOverride?.payload?.neighbors) && xinshouOverride.payload.neighbors.includes(mapId),
    `${createMap.status} neighbors=${JSON.stringify(xinshouOverride?.payload?.neighbors ?? [])}`,
  );

  const moveToNewMap = await http('POST', '/api/map/move', {
    token: playerReg.json.token,
    body: { realmId: 'dingjunshan', targetMapId: mapId },
  });
  check(
    '功能-内容',
    '玩家可移动进入 GM 新增地图',
    moveToNewMap.status === 200 && moveToNewMap.json?.character?.mapId === mapId,
    `${moveToNewMap.status} ${moveToNewMap.json?.error ?? ''}`,
  );

  const deleteOccupiedMap = await http('DELETE', `/api/admin/content/maps/${enc(mapId)}`, { token: rootToken });
  check('安全性-内容', '有玩家停留的新增地图禁止删除(409)', deleteOccupiedMap.status === 409, `${deleteOccupiedMap.status}`);

  await http('POST', '/api/map/move', {
    token: playerReg.json.token,
    body: { realmId: 'dingjunshan', targetMapId: 'xinshoucun' },
  });
  const deleteMap = await http('DELETE', `/api/admin/content/maps/${enc(mapId)}`, { token: rootToken });
  const publicAfterDelete = await http('GET', '/api/content/overrides');
  const xinshouAfterDelete = publicAfterDelete.json?.overrides?.find(
    (row) => row.entityType === 'maps' && row.entityId === 'xinshoucun',
  );
  check(
    '功能-内容',
    '删除新增地图并清理反向邻居',
    deleteMap.status === 200 &&
      !publicAfterDelete.json?.overrides?.some((row) => row.entityType === 'maps' && row.entityId === mapId) &&
      !(xinshouAfterDelete?.payload?.neighbors ?? []).includes(mapId),
    `${deleteMap.status}`,
  );

  const deleteNpc = await http('DELETE', `/api/admin/content/npcs/${enc(`xinshoucun:${npcId}`)}`, { token: rootToken });
  const getNpcAfterDelete = await http('GET', `/api/admin/content/npcs/${enc(`xinshoucun:${npcId}`)}`, { token: rootToken });
  const deleteGroup = await http('DELETE', `/api/admin/content/enemy-groups/${enc(groupId)}`, { token: rootToken });
  const deleteItem = await http('DELETE', `/api/admin/content/items/${enc(itemId)}`, { token: rootToken });
  const getItemAfterDelete = await http('GET', `/api/admin/content/items/${enc(itemId)}`, { token: rootToken });
  check(
    '功能-内容',
    '删除 NPC/野怪组/道具后不可再查询',
    deleteNpc.status === 200 && getNpcAfterDelete.status === 404 && deleteGroup.status === 200 && deleteItem.status === 200 && getItemAfterDelete.status === 404,
    `${deleteNpc.status}/${getNpcAfterDelete.status}/${deleteGroup.status}/${deleteItem.status}/${getItemAfterDelete.status}`,
  );

  const deleteBuiltin = await http('DELETE', '/api/admin/content/items/jinchuang', { token: rootToken });
  check('安全性-内容', '内置内容禁止删除(409)', deleteBuiltin.status === 409, `${deleteBuiltin.status}`);

  // ============================================================= 维护模式
  const maintenanceOn = await http('POST', '/api/admin/commands/maintenance', {
    token: rootToken,
    body: { enabled: true, message: '自动化测试维护中' },
  });
  const playerBlocked = await http('GET', '/api/me?realmId=dingjunshan', { token: playerReg.json.token });
  const gmAllowed = await http('GET', '/api/me?realmId=dingjunshan', { token: rootReg.json.token });
  const maintenanceOff = await http('POST', '/api/admin/commands/maintenance', {
    token: rootToken,
    body: { enabled: false, message: '维护结束' },
  });
  const playerRestored = await http('GET', '/api/me?realmId=dingjunshan', { token: playerReg.json.token });
  check(
    '安全性-维护',
    '维护模式下普通玩家被拦截、GM 可通行、关闭后恢复',
    maintenanceOn.status === 200 && playerBlocked.status === 503 && gmAllowed.status === 200 && maintenanceOff.status === 200 && playerRestored.status === 200,
    `${maintenanceOn.status}/${playerBlocked.status}/${gmAllowed.status}/${maintenanceOff.status}/${playerRestored.status}`,
  );

  // =============================================================== 账号封禁
  const ban = await http('POST', `/api/admin/accounts/${playerReg.json.accountId}/ban`, {
    token: rootToken,
    body: { reason: '自动化测试封禁', durationHours: 1 },
  });
  const bannedMe = await http('GET', '/api/me?realmId=dingjunshan', { token: playerReg.json.token });
  const unban = await http('POST', `/api/admin/accounts/${playerReg.json.accountId}/unban`, { token: rootToken });
  const relogin = await http('POST', '/api/auth/login', {
    body: { username: 'gm_player', password: 'PlayerPass123' },
  });
  check(
    '安全性-封禁',
    '封禁后游戏接口拒绝、解封后恢复登录',
    ban.status === 200 && bannedMe.status === 403 && unban.status === 200 && relogin.status === 200,
    `${ban.status}/${bannedMe.status}/${unban.status}/${relogin.status}`,
  );

  // ============================================================= 审计日志
  const auditList = await http('GET', '/api/admin/audit?pageSize=100', { token: rootToken });
  const actions = (auditList.json?.items ?? []).map((row) => row.action);
  check(
    '功能-审计',
    '审计日志记录登录/配置/内容/指令操作',
    auditList.status === 200 &&
      ['auth.login', 'config.update', 'content.create', 'command.grant-item', 'command.maintenance'].every((a) => actions.includes(a)),
    `${auditList.status} actions=${actions.slice(0, 12).join(',')}`,
  );

  const auditFilter = await http('GET', '/api/admin/audit?action=content.update&pageSize=20', { token: rootToken });
  check(
    '功能-审计',
    '按动作过滤审计日志',
    auditFilter.status === 200 && auditFilter.json?.items?.length >= 1 && auditFilter.json.items.every((row) => row.action === 'content.update'),
    `${auditFilter.status}`,
  );

  const firstContentLog = auditFilter.json?.items?.[0];
  const auditDetail = firstContentLog ? await http('GET', `/api/admin/audit/${firstContentLog.id}`, { token: rootToken }) : null;
  const detailLog = auditDetail?.json?.log;
  check(
    '功能-审计',
    '审计详情包含操作前后数据变更',
    auditDetail?.status === 200 && typeof detailLog?.beforeJson === 'string' && typeof detailLog?.afterJson === 'string' && detailLog.beforeJson.includes('priceSilver'),
    `${auditDetail?.status} before=${detailLog?.beforeJson?.slice(0, 60)}`,
  );

  const auditCsv = await http('GET', '/api/admin/audit/export', { token: rootToken });
  check(
    '功能-审计',
    '审计日志导出 CSV 含 BOM 与表头',
    auditCsv.status === 200 &&
      auditCsv.bytes[0] === 0xef &&
      auditCsv.bytes[1] === 0xbb &&
      auditCsv.bytes[2] === 0xbf &&
      auditCsv.text.includes('操作人'),
    `${auditCsv.status}`,
  );

  const pwdChange = await http('PATCH', `/api/admin/accounts/${playerReg.json.accountId}`, {
    token: rootToken,
    body: { password: 'NewPlayerPass1' },
  });
  const pwdAudit = await http('GET', `/api/admin/audit?action=account.update&pageSize=5`, { token: rootToken });
  const pwdLogId = pwdAudit.json?.items?.[0]?.id;
  const pwdLog = pwdLogId ? await http('GET', `/api/admin/audit/${pwdLogId}`, { token: rootToken }) : null;
  check(
    '安全性-审计',
    '修改密码操作被记录且明文密码已脱敏',
    pwdChange.status === 200 && !pwdLog?.text?.includes('NewPlayerPass1'),
    `${pwdChange.status} leaked=${Boolean(pwdLog?.text?.includes('NewPlayerPass1'))}`,
  );

  // =============================================================== 会话管理
  const sessions = await http('GET', '/api/admin/sessions?all=1', { token: rootToken });
  const opSession = sessions.json?.items?.find((row) => row.accountId === opReg.json.accountId && !row.revokedAt);
  const revokeOp = opSession ? await http('DELETE', `/api/admin/sessions/${opSession.id}`, { token: rootToken }) : null;
  const opMeAfterRevoke = opSession ? await http('GET', '/api/admin/auth/me', { token: opLogin.json.token }) : null;
  check(
    '功能-会话',
    '列出全部会话并可撤销指定 GM 会话',
    sessions.status === 200 && Boolean(opSession) && revokeOp?.status === 200 && opMeAfterRevoke?.status === 401,
    `${sessions.status}/${revokeOp?.status}/${opMeAfterRevoke?.status}`,
  );

  // ============================================================= 权限边界
  const anonDashboard = await http('GET', '/api/admin/dashboard');
  check('权限边界', '未登录访问后台接口被拒绝(401)', anonDashboard.status === 401, `${anonDashboard.status}`);

  const opLogin2 = await http('POST', '/api/admin/auth/login', {
    body: { username: 'gm_operator', password: 'OperatorPass123' },
  });
  const opToken = opLogin2.json?.token;
  check('权限边界', '运营重新登录成功', opLogin2.status === 200 && typeof opToken === 'string', `${opLogin2.status}`);

  const opItemId = ID('gm_perm_item');
  const opCreateItem = await http('POST', '/api/admin/content/items', {
    token: opToken,
    body: { itemId: opItemId, name: '权限测试道具', type: 'material', priceSilver: 1 },
  });
  await http('DELETE', `/api/admin/content/items/${enc(opItemId)}`, { token: opToken });
  check('权限边界', '运营具备内容编辑权限(允许)', opCreateItem.status === 200, `${opCreateItem.status}`);

  const opConfig = await http('PUT', '/api/admin/config/params/expMultiplier', { token: opToken, body: { value: 3 } });
  const opBan = await http('POST', `/api/admin/accounts/${playerReg.json.accountId}/ban`, {
    token: opToken,
    body: { reason: '越权测试' },
  });
  const opGmManage = await http('GET', '/api/admin/gm-accounts', { token: opToken });
  const opMaintenance = await http('POST', '/api/admin/commands/maintenance', {
    token: opToken,
    body: { enabled: true },
  });
  check(
    '权限边界',
    '运营无配置写入/封禁/GM管理/维护权限(403)',
    [opConfig, opBan, opGmManage, opMaintenance].every((r) => r.status === 403),
    `${opConfig.status}/${opBan.status}/${opGmManage.status}/${opMaintenance.status}`,
  );

  const supItemId = ID('gm_sup_item');
  const supContent = await http('POST', '/api/admin/content/items', {
    token: supLogin.json.token,
    body: { itemId: supItemId, name: '客服越权道具', type: 'material', priceSilver: 1 },
  });
  const supBan = await http('POST', `/api/admin/accounts/${playerReg.json.accountId}/ban`, {
    token: supLogin.json.token,
    body: { reason: '客服越权' },
  });
  const supAccounts = await http('GET', '/api/admin/accounts?pageSize=5', { token: supLogin.json.token });
  const supSessions = await http('GET', '/api/admin/sessions?all=1', { token: supLogin.json.token });
  check(
    '权限边界',
    '客服可查询但不可编辑内容/封禁(403)',
    supContent.status === 403 && supBan.status === 403 && supAccounts.status === 200 && supSessions.status === 200,
    `${supContent.status}/${supBan.status}/${supAccounts.status}/${supSessions.status}`,
  );

  // =========================================================== 登录限流
  const rateStatuses = [];
  for (let i = 0; i < 6; i += 1) {
    const res = await http('POST', '/api/admin/auth/login', {
      body: { username: 'gm_rate_probe', password: `bad-${i}` },
    });
    rateStatuses.push(res.status);
  }
  check(
    '安全性-限流',
    '连续 5 次失败后第 6 次登录被限流(429)',
    rateStatuses.slice(0, 5).every((s) => s === 401) && rateStatuses[5] === 429,
    rateStatuses.join(','),
  );

  // =================================================== GM 封禁与权限撤销
  const banOp = await http('POST', `/api/admin/accounts/${opReg.json.accountId}/ban`, {
    token: rootToken,
    body: { reason: 'GM 账号封禁测试' },
  });
  const opMeBanned = await http('GET', '/api/admin/auth/me', { token: opToken });
  await http('POST', `/api/admin/accounts/${opReg.json.accountId}/unban`, { token: rootToken });
  check(
    '安全性-封禁',
    'GM 账号被封禁后现有后台会话立即失效',
    banOp.status === 200 && opMeBanned.status === 401,
    `${banOp.status}/${opMeBanned.status}`,
  );

  const revokeSupport = await http('POST', `/api/admin/gm-accounts/${supReg.json.accountId}/revoke`, { token: rootToken });
  const supMeAfterRevoke = await http('GET', '/api/admin/auth/me', { token: supLogin.json.token });
  const supLoginAfterRevoke = await http('POST', '/api/admin/auth/login', {
    body: { username: 'gm_support', password: 'SupportPass123' },
  });
  check(
    '安全性-权限撤销',
    '撤销 GM 权限后旧会话失效且无法再登录后台',
    revokeSupport.status === 200 && supMeAfterRevoke.status === 401 && supLoginAfterRevoke.status === 403,
    `${revokeSupport.status}/${supMeAfterRevoke.status}/${supLoginAfterRevoke.status}`,
  );

  const logout = await http('POST', '/api/admin/auth/logout', { token: rootToken });
  const meAfterLogout = await http('GET', '/api/admin/auth/me', { token: rootToken });
  check('安全性-会话', '主动退出后 token 立即失效', logout.status === 200 && meAfterLogout.status === 401, `${logout.status}/${meAfterLogout.status}`);

  // 收尾：确保维护模式关闭
  const finalLogin = await http('POST', '/api/admin/auth/login', {
    body: { username: 'gm_root', password: 'RootPass123' },
  });
  await http('POST', '/api/admin/commands/maintenance', {
    token: finalLogin.json?.token,
    body: { enabled: false, message: '测试结束' },
  });
}

let fatal = null;
try {
  await main();
} catch (err) {
  fatal = err;
  console.error('\n测试执行异常：', err?.message ?? err);
  if (serverLog) console.error('\n--- server log (tail) ---\n' + serverLog.slice(-3000));
} finally {
  child.kill();
  await new Promise((resolve) => setTimeout(resolve, 300));
  fs.rmSync(DATA_DIR, { recursive: true, force: true });
}

const passed = results.filter((row) => row.pass).length;
const failed = results.length - passed;
const groups = [...new Set(results.map((row) => row.group))];
console.log('\n================ GM 后台自动化测试汇总 ================');
for (const group of groups) {
  const rows = results.filter((row) => row.group === group);
  const okCount = rows.filter((row) => row.pass).length;
  console.log(`${group}: ${okCount}/${rows.length}`);
}
console.log(`合计: ${passed}/${results.length} 通过，${failed} 失败`);
if (failed > 0) {
  console.log('\n失败项：');
  for (const row of results.filter((item) => !item.pass)) {
    console.log(`- [${row.group}] ${row.name} :: ${row.detail}`);
  }
}
if (fatal || failed > 0) process.exitCode = 1;
