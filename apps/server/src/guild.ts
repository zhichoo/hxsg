import {
  GUILD_CREATE_LEVEL,
  GUILD_CREATE_SILVER,
  GUILD_DONATE_SILVER_PER_CONTRIBUTION,
  GUILD_MEMBER_LIMIT,
  GUILD_NAME_MAX,
  GUILD_TASKS,
  GUILD_WAR_CONTRIBUTION,
  GUILD_WAR_DAILY_LIMIT,
  GUILD_WAR_PARTICIPATION_REWARD,
  GUILD_WAR_RANK_REWARDS,
  GUILD_WAR_SILVER,
  GUILD_WAR_STRONGHOLDS,
  ITEMS,
  type GuildApplicationView,
  type GuildMemberView,
  type GuildRank,
  type GuildSummaryView,
  type GuildTaskView,
  type GuildView,
  type GuildWarehouseItemView,
  type GuildWarRankView,
  type GuildWarSettlementView,
  type GuildWarStateView,
  type GuildWarStrongholdDef,
  type GuildWarStrongholdView,
  type RoleClass,
} from '@hxsg/shared';
import { db } from './db.js';
import { getCharacterById } from './gameService.js';

interface GuildRow {
  id: number;
  realm_id: string;
  name: string;
  notice: string;
  funds: number;
  leader_character_id: number;
  created_at: number;
}

interface MemberRow {
  character_id: number;
  guild_id: number;
  rank: GuildRank;
  contribution: number;
  joined_at: number;
}

interface CharacterLite {
  id: number;
  realm_id: string;
  name: string;
  level: number;
  silver: number;
  role_class: RoleClass;
}

function fail(message: string, status = 400): never {
  throw Object.assign(new Error(message), { statusCode: status });
}

function withTransaction<T>(fn: () => T): T {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback failure
    }
    throw err;
  }
}

function getCharacter(characterId: number): CharacterLite {
  const row = db
    .prepare('SELECT id, realm_id, name, level, silver, role_class FROM characters WHERE id = ?')
    .get(characterId) as CharacterLite | undefined;
  if (!row) fail('角色不存在');
  return row;
}

function getGuildRow(guildId: number): GuildRow {
  const row = db.prepare('SELECT * FROM guilds WHERE id = ?').get(guildId) as GuildRow | undefined;
  if (!row) fail('帮派不存在');
  return row;
}

export function getGuildMembership(characterId: number): MemberRow | null {
  const row = db
    .prepare('SELECT * FROM guild_members WHERE character_id = ?')
    .get(characterId) as MemberRow | undefined;
  return row ?? null;
}

export function getGuildIdForCharacter(characterId: number): number | null {
  const row = db
    .prepare('SELECT guild_id FROM guild_members WHERE character_id = ?')
    .get(characterId) as { guild_id: number } | undefined;
  return row?.guild_id ?? null;
}

export function getGuildMemberIds(guildId: number): number[] {
  const rows = db
    .prepare('SELECT character_id FROM guild_members WHERE guild_id = ?')
    .all(guildId) as unknown as Array<{ character_id: number }>;
  return rows.map((r) => r.character_id);
}

function memberCount(guildId: number): number {
  return (
    db.prepare('SELECT COUNT(*) AS cnt FROM guild_members WHERE guild_id = ?').get(guildId) as {
      cnt: number;
    }
  ).cnt;
}

function getMembers(guildId: number, onlineIds?: Set<number>): GuildMemberView[] {
  const rows = db
    .prepare(
      `SELECT gm.character_id, gm.rank, gm.contribution, gm.joined_at,
              c.name, c.level, c.role_class
       FROM guild_members gm
       JOIN characters c ON c.id = gm.character_id
       WHERE gm.guild_id = ?
       ORDER BY CASE gm.rank WHEN 'leader' THEN 0 WHEN 'vice' THEN 1 ELSE 2 END,
                gm.contribution DESC, gm.joined_at ASC`,
    )
    .all(guildId) as unknown as Array<{
    character_id: number;
    rank: GuildRank;
    contribution: number;
    joined_at: number;
    name: string;
    level: number;
    role_class: RoleClass;
  }>;
  return rows.map((r) => ({
    characterId: r.character_id,
    name: r.name,
    level: r.level,
    roleClass: r.role_class,
    rank: r.rank,
    contribution: r.contribution,
    online: onlineIds ? onlineIds.has(r.character_id) : false,
    joinedAt: r.joined_at,
  }));
}

function getApplications(guildId: number): GuildApplicationView[] {
  const rows = db
    .prepare(
      `SELECT ga.character_id, ga.message, ga.created_at, c.name, c.level, c.role_class
       FROM guild_applications ga
       JOIN characters c ON c.id = ga.character_id
       WHERE ga.guild_id = ?
       ORDER BY ga.created_at ASC`,
    )
    .all(guildId) as unknown as Array<{
    character_id: number;
    message: string;
    created_at: number;
    name: string;
    level: number;
    role_class: RoleClass;
  }>;
  return rows.map((r) => ({
    characterId: r.character_id,
    name: r.name,
    level: r.level,
    roleClass: r.role_class,
    message: r.message,
    createdAt: r.created_at,
  }));
}

function buildGuildView(
  guild: GuildRow,
  characterId: number,
  myRank: GuildRank,
  myContribution: number,
  onlineIds?: Set<number>,
): GuildView {
  const members = getMembers(guild.id, onlineIds);
  const leader = members.find((m) => m.characterId === guild.leader_character_id);
  return {
    id: guild.id,
    name: guild.name,
    notice: guild.notice,
    funds: guild.funds,
    leaderCharacterId: guild.leader_character_id,
    leaderName: leader?.name ?? '—',
    memberCount: members.length,
    memberLimit: GUILD_MEMBER_LIMIT,
    myRank,
    myContribution,
    createdAt: guild.created_at,
    members,
    applications: myRank === 'member' ? [] : getApplications(guild.id),
    warehouse: getGuildWarehouse(guild.id),
    tasks: getGuildTasksFor(characterId),
  };
}

export function getGuildView(characterId: number, onlineIds?: Set<number>): GuildView | null {
  const membership = getGuildMembership(characterId);
  if (!membership) return null;
  const guild = getGuildRow(membership.guild_id);
  return buildGuildView(guild, characterId, membership.rank, membership.contribution, onlineIds);
}

export function listGuilds(characterId: number): GuildSummaryView[] {
  const character = getCharacter(characterId);
  const rows = db
    .prepare(
      `SELECT g.id, g.name, g.notice, g.funds, g.created_at,
              c.name AS leader_name,
              (SELECT COUNT(*) FROM guild_members m WHERE m.guild_id = g.id) AS member_count,
              EXISTS(
                SELECT 1 FROM guild_applications a
                WHERE a.guild_id = g.id AND a.character_id = ?
              ) AS applying
       FROM guilds g
       JOIN characters c ON c.id = g.leader_character_id
       WHERE g.realm_id = ?
       ORDER BY member_count DESC, g.created_at ASC`,
    )
    .all(characterId, character.realm_id) as unknown as Array<{
    id: number;
    name: string;
    notice: string;
    funds: number;
    created_at: number;
    leader_name: string;
    member_count: number;
    applying: number;
  }>;
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    leaderName: r.leader_name,
    memberCount: Number(r.member_count),
    funds: r.funds,
    notice: r.notice,
    createdAt: r.created_at,
    applying: Boolean(r.applying),
  }));
}

export function createGuild(characterId: number, rawName: string) {
  const character = getCharacter(characterId);
  if (getGuildMembership(characterId)) fail('你已加入帮派，无法再创建');
  const name = String(rawName ?? '').trim();
  const nameLength = Array.from(name).length;
  if (nameLength < 2 || nameLength > GUILD_NAME_MAX) {
    fail(`帮派名称需为 2-${GUILD_NAME_MAX} 个字`);
  }
  if (character.level < GUILD_CREATE_LEVEL) {
    fail(`创建帮派需要角色等级达到 ${GUILD_CREATE_LEVEL} 级`);
  }
  if (character.silver < GUILD_CREATE_SILVER) {
    fail(`创建帮派需要 ${GUILD_CREATE_SILVER} 银两`);
  }
  const exists = db
    .prepare('SELECT id FROM guilds WHERE realm_id = ? AND name = ?')
    .get(character.realm_id, name) as { id: number } | undefined;
  if (exists) fail('该帮派名称已被占用');

  const now = Date.now();
  withTransaction(() => {
    db.prepare('UPDATE characters SET silver = silver - ? WHERE id = ?').run(
      GUILD_CREATE_SILVER,
      characterId,
    );
    const info = db
      .prepare(
        'INSERT INTO guilds (realm_id, name, notice, funds, leader_character_id, created_at) VALUES (?, ?, ?, 0, ?, ?)',
      )
      .run(character.realm_id, name, '', characterId, now);
    const guildId = Number(info.lastInsertRowid);
    db.prepare(
      "INSERT INTO guild_members (character_id, guild_id, rank, contribution, joined_at) VALUES (?, ?, 'leader', 0, ?)",
    ).run(characterId, guildId, now);
  });

  return {
    character: getCharacterById(characterId),
    message: `帮派「${name}」创建成功`,
  };
}

export function applyGuild(characterId: number, guildId: number, rawMessage: string) {
  const character = getCharacter(characterId);
  if (getGuildMembership(characterId)) fail('你已加入帮派');
  const guild = getGuildRow(guildId);
  if (guild.realm_id !== character.realm_id) fail('无法申请其他区服的帮派');
  const existing = db
    .prepare('SELECT 1 FROM guild_applications WHERE guild_id = ? AND character_id = ?')
    .get(guildId, characterId);
  if (existing) fail('你已经申请过该帮派，请耐心等待审批');
  const pending = (
    db
      .prepare('SELECT COUNT(*) AS cnt FROM guild_applications WHERE character_id = ?')
      .get(characterId) as { cnt: number }
  ).cnt;
  if (pending >= 5) fail('同时最多申请 5 个帮派，请先取消其他申请');
  const message = String(rawMessage ?? '').trim().slice(0, 50);
  db.prepare(
    'INSERT INTO guild_applications (guild_id, character_id, message, created_at) VALUES (?, ?, ?, ?)',
  ).run(guildId, characterId, message, Date.now());
  return { message: `已向帮派「${guild.name}」提交入帮申请` };
}

export function cancelGuildApplication(characterId: number, guildId: number) {
  const info = db
    .prepare('DELETE FROM guild_applications WHERE guild_id = ? AND character_id = ?')
    .run(guildId, characterId);
  if (Number(info.changes) === 0) fail('没有找到该申请');
  return { message: '已取消入帮申请' };
}

function requireOfficer(characterId: number): MemberRow {
  const membership = getGuildMembership(characterId);
  if (!membership) fail('你还没有加入帮派');
  if (membership.rank === 'member') fail('只有帮主或副帮主可以执行该操作', 403);
  return membership;
}

function requireLeader(characterId: number): MemberRow {
  const membership = getGuildMembership(characterId);
  if (!membership) fail('你还没有加入帮派');
  if (membership.rank !== 'leader') fail('只有帮主可以执行该操作', 403);
  return membership;
}

export function approveGuildApplication(actorId: number, targetCharacterId: number) {
  const actor = requireOfficer(actorId);
  const target = getCharacter(targetCharacterId);
  const application = db
    .prepare('SELECT 1 FROM guild_applications WHERE guild_id = ? AND character_id = ?')
    .get(actor.guild_id, targetCharacterId);
  if (!application) fail('该玩家没有申请加入本帮');
  if (getGuildMembership(targetCharacterId)) fail('该玩家已加入其它帮派');
  if (memberCount(actor.guild_id) >= GUILD_MEMBER_LIMIT) fail('帮派人数已满');
  if (target.realm_id !== getGuildRow(actor.guild_id).realm_id) fail('区服不匹配');

  withTransaction(() => {
    db.prepare(
      "INSERT INTO guild_members (character_id, guild_id, rank, contribution, joined_at) VALUES (?, ?, 'member', 0, ?)",
    ).run(targetCharacterId, actor.guild_id, Date.now());
    db.prepare('DELETE FROM guild_applications WHERE character_id = ?').run(targetCharacterId);
  });
  return { message: `已批准「${target.name}」加入帮派` };
}

export function rejectGuildApplication(actorId: number, targetCharacterId: number) {
  const actor = requireOfficer(actorId);
  const info = db
    .prepare('DELETE FROM guild_applications WHERE guild_id = ? AND character_id = ?')
    .run(actor.guild_id, targetCharacterId);
  if (Number(info.changes) === 0) fail('该玩家没有申请加入本帮');
  return { message: '已拒绝该入帮申请' };
}

export function kickGuildMember(actorId: number, targetCharacterId: number) {
  const actor = requireOfficer(actorId);
  if (actorId === targetCharacterId) fail('不能将自己踢出帮派');
  const target = db
    .prepare('SELECT * FROM guild_members WHERE character_id = ?')
    .get(targetCharacterId) as MemberRow | undefined;
  if (!target || target.guild_id !== actor.guild_id) fail('该玩家不在本帮');
  if (target.rank === 'leader') fail('无法踢出帮主');
  if (actor.rank === 'vice' && target.rank === 'vice') fail('副帮主无法踢出其他副帮主', 403);
  db.prepare('DELETE FROM guild_members WHERE character_id = ?').run(targetCharacterId);
  return { message: '已将成员移出帮派' };
}

export function setGuildRank(actorId: number, targetCharacterId: number, rawRank: string) {
  const actor = requireLeader(actorId);
  if (rawRank !== 'vice' && rawRank !== 'member') fail('无效的职位');
  if (actorId === targetCharacterId) fail('不能修改自己的职位');
  const target = db
    .prepare('SELECT * FROM guild_members WHERE character_id = ?')
    .get(targetCharacterId) as MemberRow | undefined;
  if (!target || target.guild_id !== actor.guild_id) fail('该玩家不在本帮');
  db.prepare('UPDATE guild_members SET rank = ? WHERE character_id = ?').run(
    rawRank,
    targetCharacterId,
  );
  return { message: rawRank === 'vice' ? '已任命为副帮主' : '已调整为普通成员' };
}

export function transferGuildLeader(actorId: number, targetCharacterId: number) {
  const actor = requireLeader(actorId);
  if (actorId === targetCharacterId) fail('不能转让给自己');
  const target = db
    .prepare('SELECT * FROM guild_members WHERE character_id = ?')
    .get(targetCharacterId) as MemberRow | undefined;
  if (!target || target.guild_id !== actor.guild_id) fail('该玩家不在本帮');
  withTransaction(() => {
    db.prepare('UPDATE guilds SET leader_character_id = ? WHERE id = ?').run(
      targetCharacterId,
      actor.guild_id,
    );
    db.prepare("UPDATE guild_members SET rank = 'member' WHERE character_id = ?").run(actorId);
    db.prepare("UPDATE guild_members SET rank = 'leader' WHERE character_id = ?").run(
      targetCharacterId,
    );
  });
  return { message: '帮主之位已转让' };
}

export function donateToGuild(actorId: number, rawAmount: number) {
  const amount = Math.floor(Number(rawAmount));
  if (!Number.isFinite(amount) || amount <= 0) fail('捐献银两数量必须大于 0');
  const membership = getGuildMembership(actorId);
  if (!membership) fail('你还没有加入帮派');
  const character = getCharacter(actorId);
  if (character.silver < amount) fail('银两不足');
  const contributionGain = Math.floor(amount / GUILD_DONATE_SILVER_PER_CONTRIBUTION);

  withTransaction(() => {
    db.prepare('UPDATE characters SET silver = silver - ? WHERE id = ?').run(amount, actorId);
    db.prepare('UPDATE guilds SET funds = funds + ? WHERE id = ?').run(
      amount,
      membership.guild_id,
    );
    db.prepare(
      'UPDATE guild_members SET contribution = contribution + ? WHERE character_id = ?',
    ).run(contributionGain, actorId);
    bumpTaskProgress(actorId, 'guild_donate', amount);
  });
  return {
    character: getCharacterById(actorId),
    message: `成功捐献 ${amount} 银两，获得贡献 ${contributionGain} 点`,
  };
}

export function setGuildNotice(actorId: number, rawNotice: string) {
  const actor = requireOfficer(actorId);
  const notice = String(rawNotice ?? '').trim().slice(0, 200);
  db.prepare('UPDATE guilds SET notice = ? WHERE id = ?').run(notice, actor.guild_id);
  return { message: '帮派公告已更新' };
}

export function leaveGuild(actorId: number) {
  const membership = getGuildMembership(actorId);
  if (!membership) fail('你还没有加入帮派');
  if (membership.rank === 'leader') fail('帮主需先转让帮主或解散帮派');
  db.prepare('DELETE FROM guild_members WHERE character_id = ?').run(actorId);
  return { message: '已退出帮派' };
}

export function disbandGuild(actorId: number) {
  const membership = requireLeader(actorId);
  const guild = getGuildRow(membership.guild_id);
  db.prepare('DELETE FROM guilds WHERE id = ?').run(guild.id);
  return { message: `帮派「${guild.name}」已解散` };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getDateKey(d = new Date()): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** 本周一 00:00 的日期键，作为帮战周编号。 */
function getWeekKey(d = new Date()): string {
  const day = d.getDay();
  const diff = day === 0 ? 6 : day - 1;
  return getDateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - diff));
}

function getWeekEndsAt(d = new Date()): number {
  const day = d.getDay();
  const diff = day === 0 ? 6 : day - 1;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - diff + 7).getTime();
}

function bumpTaskProgress(characterId: number, taskId: string, delta: number): void {
  if (!GUILD_TASKS.some((t) => t.id === taskId)) return;
  const progress = Math.max(0, Math.floor(delta));
  if (progress === 0) return;
  db.prepare(
    `INSERT INTO guild_task_progress (character_id, task_date, task_id, progress, claimed)
     VALUES (?, ?, ?, ?, 0)
     ON CONFLICT(character_id, task_date, task_id)
     DO UPDATE SET progress = progress + excluded.progress`,
  ).run(characterId, getDateKey(), taskId, progress);
}

/** 取回物品时扣回任务进度，避免“存入后立即取出”反复刷任务。 */
function reduceTaskProgress(characterId: number, taskId: string, delta: number): void {
  const amount = Math.max(0, Math.floor(delta));
  if (amount === 0) return;
  db.prepare(
    `UPDATE guild_task_progress
     SET progress = MAX(0, progress - ?)
     WHERE character_id = ? AND task_date = ? AND task_id = ? AND claimed = 0`,
  ).run(amount, characterId, getDateKey(), taskId);
}

/** 战斗/捐献/仓库等行为触发每日帮派任务进度。 */
export function recordGuildTaskProgress(characterId: number, taskId: string, delta = 1): void {
  if (!getGuildMembership(characterId)) return;
  bumpTaskProgress(characterId, taskId, delta);
}

function getGuildTasksFor(characterId: number): GuildTaskView[] {
  if (!getGuildMembership(characterId)) return [];
  const dateKey = getDateKey();
  const rows = db
    .prepare(
      'SELECT task_id, progress, claimed FROM guild_task_progress WHERE character_id = ? AND task_date = ?',
    )
    .all(characterId, dateKey) as unknown as Array<{
    task_id: string;
    progress: number;
    claimed: number;
  }>;
  const map = new Map(rows.map((r) => [r.task_id, r]));
  return GUILD_TASKS.map((def) => {
    const row = map.get(def.id);
    return {
      ...def,
      progress: Math.min(def.target, row?.progress ?? 0),
      claimed: Boolean(row?.claimed),
    };
  });
}

export function claimGuildTask(characterId: number, taskId: string) {
  const membership = getGuildMembership(characterId);
  if (!membership) fail('你还没有加入帮派');
  const def = GUILD_TASKS.find((t) => t.id === taskId);
  if (!def) fail('任务不存在');
  const dateKey = getDateKey();
  const row = db
    .prepare(
      'SELECT progress, claimed FROM guild_task_progress WHERE character_id = ? AND task_date = ? AND task_id = ?',
    )
    .get(characterId, dateKey, taskId) as { progress: number; claimed: number } | undefined;
  if (!row || row.progress < def.target) fail('任务尚未完成');
  if (row.claimed) fail('该任务奖励已领取');
  withTransaction(() => {
    db.prepare(
      'UPDATE guild_task_progress SET claimed = 1 WHERE character_id = ? AND task_date = ? AND task_id = ?',
    ).run(characterId, dateKey, taskId);
    db.prepare(
      'UPDATE guild_members SET contribution = contribution + ? WHERE character_id = ?',
    ).run(def.rewardContribution, characterId);
    db.prepare('UPDATE characters SET silver = silver + ? WHERE id = ?').run(
      def.rewardSilver,
      characterId,
    );
  });
  return {
    character: getCharacterById(characterId),
    message: `完成任务【${def.title}】，获得贡献 ${def.rewardContribution}、银两 ${def.rewardSilver}`,
  };
}

function addInventory(characterId: number, itemId: string, delta: number): void {
  const existing = db
    .prepare('SELECT id FROM inventory WHERE character_id = ? AND item_id = ?')
    .get(characterId, itemId) as { id: number } | undefined;
  if (existing) {
    db.prepare('UPDATE inventory SET quantity = quantity + ? WHERE id = ?').run(delta, existing.id);
  } else {
    db.prepare(
      'INSERT INTO inventory (character_id, item_id, quantity) VALUES (?, ?, ?)',
    ).run(characterId, itemId, delta);
  }
}

function bumpGuildItem(guildId: number, itemId: string, delta: number): void {
  const existing = db
    .prepare('SELECT quantity FROM guild_items WHERE guild_id = ? AND item_id = ?')
    .get(guildId, itemId) as { quantity: number } | undefined;
  if (existing) {
    db.prepare(
      'UPDATE guild_items SET quantity = quantity + ? WHERE guild_id = ? AND item_id = ?',
    ).run(delta, guildId, itemId);
  } else {
    db.prepare('INSERT INTO guild_items (guild_id, item_id, quantity) VALUES (?, ?, ?)').run(
      guildId,
      itemId,
      delta,
    );
  }
}

/** 仓库物品单件兑换所需的帮派贡献。 */
export function getGuildItemContributionCost(itemId: string): number {
  const tpl = ITEMS[itemId];
  if (!tpl) return 0;
  return Math.max(10, Math.ceil(tpl.priceSilver));
}

export function getGuildWarehouse(guildId: number): GuildWarehouseItemView[] {
  const rows = db
    .prepare('SELECT item_id, quantity FROM guild_items WHERE guild_id = ? AND quantity > 0')
    .all(guildId) as unknown as Array<{ item_id: string; quantity: number }>;
  return rows
    .map((r) => {
      const tpl = ITEMS[r.item_id];
      if (!tpl) return null;
      return {
        itemId: tpl.itemId,
        name: tpl.name,
        desc: tpl.desc,
        quantity: r.quantity,
        contributionCost: getGuildItemContributionCost(tpl.itemId),
      };
    })
    .filter(Boolean) as GuildWarehouseItemView[];
}

export function depositGuildItem(characterId: number, itemId: string, rawQuantity: number) {
  const membership = getGuildMembership(characterId);
  if (!membership) fail('你还没有加入帮派');
  const tpl = ITEMS[itemId];
  if (!tpl) fail('物品不存在');
  const quantity = Math.floor(Number(rawQuantity));
  if (!Number.isFinite(quantity) || quantity <= 0) fail('存入数量必须大于 0');
  const owned = db
    .prepare('SELECT quantity FROM inventory WHERE character_id = ? AND item_id = ?')
    .get(characterId, itemId) as { quantity: number } | undefined;
  if (!owned || owned.quantity < quantity) fail('行囊中该物品数量不足');

  withTransaction(() => {
    db.prepare(
      'UPDATE inventory SET quantity = quantity - ? WHERE character_id = ? AND item_id = ?',
    ).run(quantity, characterId, itemId);
    bumpGuildItem(membership.guild_id, itemId, quantity);
    bumpTaskProgress(characterId, 'guild_deposit', quantity);
  });
  return {
    character: getCharacterById(characterId),
    message: `已将【${tpl.name}】×${quantity} 存入帮派仓库`,
  };
}

export function withdrawGuildItem(characterId: number, itemId: string, rawQuantity: number) {
  const membership = requireOfficer(characterId);
  const tpl = ITEMS[itemId];
  if (!tpl) fail('物品不存在');
  const quantity = Math.floor(Number(rawQuantity));
  if (!Number.isFinite(quantity) || quantity <= 0) fail('取出数量必须大于 0');
  const stock = db
    .prepare('SELECT quantity FROM guild_items WHERE guild_id = ? AND item_id = ?')
    .get(membership.guild_id, itemId) as { quantity: number } | undefined;
  if (!stock || stock.quantity < quantity) fail('帮派仓库中该物品数量不足');

  withTransaction(() => {
    db.prepare(
      'UPDATE guild_items SET quantity = quantity - ? WHERE guild_id = ? AND item_id = ?',
    ).run(quantity, membership.guild_id, itemId);
    addInventory(characterId, itemId, quantity);
    reduceTaskProgress(characterId, 'guild_deposit', quantity);
  });
  return {
    character: getCharacterById(characterId),
    message: `已从帮派仓库取出【${tpl.name}】×${quantity}`,
  };
}

/** 普通成员消耗帮派贡献兑换仓库物品。 */
export function redeemGuildItem(characterId: number, itemId: string, rawQuantity: number) {
  const membership = getGuildMembership(characterId);
  if (!membership) fail('你还没有加入帮派');
  const tpl = ITEMS[itemId];
  if (!tpl) fail('物品不存在');
  const quantity = Math.floor(Number(rawQuantity));
  if (!Number.isFinite(quantity) || quantity <= 0) fail('兑换数量必须大于 0');
  const stock = db
    .prepare('SELECT quantity FROM guild_items WHERE guild_id = ? AND item_id = ?')
    .get(membership.guild_id, itemId) as { quantity: number } | undefined;
  if (!stock || stock.quantity < quantity) fail('帮派仓库中该物品数量不足');
  const unitCost = getGuildItemContributionCost(itemId);
  const totalCost = unitCost * quantity;
  if (membership.contribution < totalCost) {
    fail(`帮派贡献不足，兑换 ${quantity} 件需要 ${totalCost} 点贡献`);
  }

  withTransaction(() => {
    db.prepare(
      'UPDATE guild_items SET quantity = quantity - ? WHERE guild_id = ? AND item_id = ?',
    ).run(quantity, membership.guild_id, itemId);
    db.prepare(
      'UPDATE guild_members SET contribution = contribution - ? WHERE character_id = ?',
    ).run(totalCost, characterId);
    addInventory(characterId, itemId, quantity);
    reduceTaskProgress(characterId, 'guild_deposit', quantity);
  });
  return {
    character: getCharacterById(characterId),
    message: `消耗 ${totalCost} 点帮派贡献，兑换【${tpl.name}】×${quantity}`,
  };
}

function countWarWinsToday(characterId: number, dayKey: string): number {
  return (
    db
      .prepare('SELECT COUNT(*) AS cnt FROM guild_war_records WHERE character_id = ? AND day_key = ?')
      .get(characterId, dayKey) as { cnt: number }
  ).cnt;
}

function getPreviousWeekKey(): string {
  return getWeekKey(new Date(Date.now() - 7 * 86_400_000));
}

export function getGuildWarStronghold(strongholdId: string): GuildWarStrongholdDef {
  const stronghold = GUILD_WAR_STRONGHOLDS.find((s) => s.id === strongholdId);
  if (!stronghold) fail('据点不存在，请重新选择');
  return stronghold;
}

export function assertGuildWarChallenge(
  characterId: number,
  strongholdId: string,
): GuildWarStrongholdDef {
  const stronghold = getGuildWarStronghold(strongholdId);
  const membership = getGuildMembership(characterId);
  if (!membership) fail('加入帮派后才能参与帮战');
  if (getCharacter(characterId).level < GUILD_CREATE_LEVEL) {
    fail(`参与帮战需要角色等级达到 ${GUILD_CREATE_LEVEL} 级`);
  }
  if (countWarWinsToday(characterId, getDateKey()) >= GUILD_WAR_DAILY_LIMIT) {
    fail(`今日帮战挑战次数已用完（${GUILD_WAR_DAILY_LIMIT} 次）`);
  }
  return stronghold;
}

/**
 * 帮战获胜结算：累计帮派总积分与据点积分，并推进帮派任务。
 * 由战斗引擎在战胜帮战守卫时调用。
 */
export function recordGuildWarVictory(
  characterId: number,
  strongholdId: string,
): { message: string } {
  const stronghold = getGuildWarStronghold(strongholdId);
  const membership = getGuildMembership(characterId);
  if (!membership) return { message: '' };
  const weekKey = getWeekKey();
  const dayKey = getDateKey();
  if (countWarWinsToday(characterId, dayKey) >= GUILD_WAR_DAILY_LIMIT) {
    return { message: '' };
  }
  const now = Date.now();
  withTransaction(() => {
    db.prepare(
      'INSERT INTO guild_war_records (guild_id, character_id, week_key, day_key, points, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(membership.guild_id, characterId, weekKey, dayKey, stronghold.winPoints, now);
    db.prepare(
      `INSERT INTO guild_war_scores (guild_id, week_key, points) VALUES (?, ?, ?)
       ON CONFLICT(guild_id, week_key) DO UPDATE SET points = points + excluded.points`,
    ).run(membership.guild_id, weekKey, stronghold.winPoints);
    db.prepare(
      `INSERT INTO guild_war_stronghold_scores (week_key, stronghold_id, guild_id, points, first_reached_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(week_key, stronghold_id, guild_id)
       DO UPDATE SET points = points + excluded.points`,
    ).run(weekKey, stronghold.id, membership.guild_id, stronghold.winPoints, now);
    db.prepare(
      'UPDATE guild_members SET contribution = contribution + ? WHERE character_id = ?',
    ).run(GUILD_WAR_CONTRIBUTION, characterId);
    db.prepare('UPDATE characters SET silver = silver + ? WHERE id = ?').run(
      GUILD_WAR_SILVER,
      characterId,
    );
    bumpTaskProgress(characterId, 'guild_war', 1);
  });
  return {
    message: `帮战获胜！攻下【${stronghold.name}】，为帮派累计 ${stronghold.winPoints} 点据点积分，个人获得贡献 ${GUILD_WAR_CONTRIBUTION}、银两 ${GUILD_WAR_SILVER}`,
  };
}

interface StrongholdScoreRow {
  stronghold_id: string;
  guild_id: number;
  guild_name: string;
  points: number;
  first_reached_at: number;
}

function getStrongholdScoreRows(realmId: string, weekKey: string): StrongholdScoreRow[] {
  return db
    .prepare(
      `SELECT s.stronghold_id, s.guild_id, g.name AS guild_name, s.points, s.first_reached_at
       FROM guild_war_stronghold_scores s
       JOIN guilds g ON g.id = s.guild_id
       WHERE s.week_key = ? AND g.realm_id = ? AND s.points > 0
       ORDER BY s.stronghold_id ASC, s.points DESC, s.first_reached_at ASC, s.guild_id ASC`,
    )
    .all(weekKey, realmId) as unknown as StrongholdScoreRow[];
}

interface WeeklyStanding {
  guildId: number;
  guildName: string;
  totalPoints: number;
  occupiedCount: number;
  rank: number;
}

/** 周排名：占领据点数优先，其次总积分；仅统计有积分的帮派。 */
function getWeeklyStandings(realmId: string, weekKey: string): WeeklyStanding[] {
  const scoreRows = getStrongholdScoreRows(realmId, weekKey);
  const occupiedCounts = new Map<number, number>();
  const countedStrongholds = new Set<string>();
  for (const row of scoreRows) {
    if (countedStrongholds.has(row.stronghold_id)) continue;
    countedStrongholds.add(row.stronghold_id);
    occupiedCounts.set(row.guild_id, (occupiedCounts.get(row.guild_id) ?? 0) + 1);
  }

  const rows = db
    .prepare(
      `SELECT g.id, g.name, g.created_at, COALESCE(s.points, 0) AS points
       FROM guilds g
       LEFT JOIN guild_war_scores s ON s.guild_id = g.id AND s.week_key = ?
       WHERE g.realm_id = ?`,
    )
    .all(weekKey, realmId) as unknown as Array<{
    id: number;
    name: string;
    created_at: number;
    points: number;
  }>;

  return rows
    .map((r) => ({
      guildId: r.id,
      guildName: r.name,
      totalPoints: Number(r.points),
      occupiedCount: occupiedCounts.get(r.id) ?? 0,
      createdAt: r.created_at,
    }))
    .filter((r) => r.totalPoints > 0)
    .sort(
      (a, b) =>
        b.occupiedCount - a.occupiedCount ||
        b.totalPoints - a.totalPoints ||
        a.createdAt - b.createdAt ||
        a.guildId - b.guildId,
    )
    .map((r, i) => ({
      guildId: r.guildId,
      guildName: r.guildName,
      totalPoints: r.totalPoints,
      occupiedCount: r.occupiedCount,
      rank: i + 1,
    }));
}

function getLastWeekSettlement(characterId: number): GuildWarSettlementView | null {
  const weekKey = getPreviousWeekKey();
  const row = db
    .prepare(
      `SELECT rank, occupied_count, total_points, reward_funds, reward_contribution, reward_silver, reward_gold
       FROM guild_war_settlements
       WHERE week_key = ? AND character_id = ?
       ORDER BY created_at DESC
       LIMIT 1`,
    )
    .get(weekKey, characterId) as
    | {
        rank: number;
        occupied_count: number;
        total_points: number;
        reward_funds: number;
        reward_contribution: number;
        reward_silver: number;
        reward_gold: number;
      }
    | undefined;
  if (!row) return null;
  return {
    weekKey,
    rank: row.rank,
    occupiedCount: row.occupied_count,
    totalPoints: row.total_points,
    rewardFunds: row.reward_funds,
    rewardContribution: row.reward_contribution,
    rewardSilver: row.reward_silver,
    rewardGold: row.reward_gold,
    participation: row.rank > 3,
  };
}

/**
 * 每周一首次访问帮战时懒结算上周奖励：
 * 先给帮派记一次资金，再给本周至少获胜 1 场的在帮成员发放贡献、银两与元宝。
 */
function settlePreviousWeekForGuild(characterId: number): void {
  const membership = getGuildMembership(characterId);
  if (!membership) return;
  const character = getCharacter(characterId);
  const weekKey = getPreviousWeekKey();
  const guildId = membership.guild_id;
  const settled = db
    .prepare(
      'SELECT 1 FROM guild_war_settlements WHERE week_key = ? AND guild_id = ? AND character_id = 0',
    )
    .get(weekKey, guildId);
  if (settled) return;

  const standing = getWeeklyStandings(character.realm_id, weekKey).find(
    (s) => s.guildId === guildId,
  );
  const rank = standing?.rank ?? 0;
  const occupiedCount = standing?.occupiedCount ?? 0;
  const totalPoints = standing?.totalPoints ?? 0;
  const rankReward = GUILD_WAR_RANK_REWARDS.find((r) => r.rank === rank);
  const reward = rankReward ?? (totalPoints > 0 ? GUILD_WAR_PARTICIPATION_REWARD : null);
  const now = Date.now();

  withTransaction(() => {
    const exists = db
      .prepare(
        'SELECT 1 FROM guild_war_settlements WHERE week_key = ? AND guild_id = ? AND character_id = 0',
      )
      .get(weekKey, guildId);
    if (exists) return;

    db.prepare(
      `INSERT INTO guild_war_settlements
         (week_key, guild_id, character_id, rank, occupied_count, total_points,
          reward_funds, reward_contribution, reward_silver, reward_gold, created_at)
       VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      weekKey,
      guildId,
      rank,
      occupiedCount,
      totalPoints,
      reward?.funds ?? 0,
      reward?.contribution ?? 0,
      reward?.silver ?? 0,
      reward?.gold ?? 0,
      now,
    );
    if (!reward) return;

    db.prepare('UPDATE guilds SET funds = funds + ? WHERE id = ?').run(reward.funds, guildId);

    const members = db
      .prepare(
        `SELECT DISTINCT r.character_id AS characterId
         FROM guild_war_records r
         JOIN guild_members m ON m.character_id = r.character_id AND m.guild_id = r.guild_id
         WHERE r.week_key = ? AND r.guild_id = ?`,
      )
      .all(weekKey, guildId) as unknown as Array<{ characterId: number }>;

    for (const { characterId: memberId } of members) {
      const inserted = db
        .prepare(
          `INSERT OR IGNORE INTO guild_war_settlements
             (week_key, guild_id, character_id, rank, occupied_count, total_points,
              reward_funds, reward_contribution, reward_silver, reward_gold, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          weekKey,
          guildId,
          memberId,
          rank,
          occupiedCount,
          totalPoints,
          reward.funds,
          reward.contribution,
          reward.silver,
          reward.gold,
          now,
        );
      if (Number(inserted.changes) === 0) continue;
      db.prepare(
        'UPDATE guild_members SET contribution = contribution + ? WHERE character_id = ?',
      ).run(reward.contribution, memberId);
      db.prepare(
        'UPDATE characters SET silver = silver + ?, gold = gold + ?, updated_at = ? WHERE id = ?',
      ).run(reward.silver, reward.gold, now, memberId);
    }
  });
}

export function getGuildWarState(characterId: number): GuildWarStateView {
  const character = getCharacter(characterId);
  settlePreviousWeekForGuild(characterId);

  const membership = getGuildMembership(characterId);
  const weekKey = getWeekKey();
  const dayKey = getDateKey();
  const guildId = membership?.guild_id ?? null;
  const guildName = guildId ? getGuildRow(guildId).name : null;

  const myWinsToday = membership ? countWarWinsToday(characterId, dayKey) : 0;
  const myPoints = (
    db
      .prepare(
        'SELECT COALESCE(SUM(points), 0) AS pts FROM guild_war_records WHERE character_id = ? AND week_key = ?',
      )
      .get(characterId, weekKey) as { pts: number }
  ).pts;

  const standings = getWeeklyStandings(character.realm_id, weekKey);
  const standing = guildId ? standings.find((s) => s.guildId === guildId) : undefined;

  const scoreRows = getStrongholdScoreRows(character.realm_id, weekKey);
  const rowsByStronghold = new Map<string, StrongholdScoreRow[]>();
  for (const row of scoreRows) {
    const list = rowsByStronghold.get(row.stronghold_id) ?? [];
    list.push(row);
    rowsByStronghold.set(row.stronghold_id, list);
  }

  const myStrongholdPoints = new Map<string, number>();
  if (guildId) {
    const rows = db
      .prepare(
        'SELECT stronghold_id, points FROM guild_war_stronghold_scores WHERE week_key = ? AND guild_id = ?',
      )
      .all(weekKey, guildId) as unknown as Array<{ stronghold_id: string; points: number }>;
    for (const row of rows) myStrongholdPoints.set(row.stronghold_id, row.points);
  }

  const strongholds: GuildWarStrongholdView[] = GUILD_WAR_STRONGHOLDS.map((def) => {
    const list = rowsByStronghold.get(def.id) ?? [];
    const top = list[0];
    return {
      ...def,
      occupiedGuildId: top?.guild_id ?? null,
      occupiedGuildName: top?.guild_name ?? null,
      occupiedPoints: top?.points ?? 0,
      myGuildPoints: myStrongholdPoints.get(def.id) ?? 0,
      topGuilds: list.slice(0, 3).map((r, i) => ({
        guildId: r.guild_id,
        guildName: r.guild_name,
        points: r.points,
        rank: i + 1,
      })),
    };
  });

  const rankings: GuildWarRankView[] = standings.slice(0, 20).map((s) => ({
    guildId: s.guildId,
    guildName: s.guildName,
    points: s.totalPoints,
    occupiedCount: s.occupiedCount,
    rank: s.rank,
  }));

  return {
    weekKey,
    weekEndsAt: getWeekEndsAt(),
    guildId,
    guildName,
    guildPoints: standing?.totalPoints ?? 0,
    guildRank: standing?.rank ?? null,
    occupiedCount: standing?.occupiedCount ?? 0,
    myPoints,
    myWinsToday,
    dailyLimit: GUILD_WAR_DAILY_LIMIT,
    perWinContribution: GUILD_WAR_CONTRIBUTION,
    perWinSilver: GUILD_WAR_SILVER,
    strongholds,
    rankings,
    lastWeekSettlement: getLastWeekSettlement(characterId),
  };
}

export function listGuildsForAdmin(params: {
  page: number;
  pageSize: number;
  query?: string;
  realmId?: string;
}) {
  const clauses: string[] = [];
  const values: Array<string | number> = [];
  if (params.realmId) {
    clauses.push('g.realm_id = ?');
    values.push(params.realmId);
  }
  if (params.query) {
    clauses.push('(g.name LIKE ? OR c.name LIKE ? OR CAST(g.id AS TEXT) = ?)');
    values.push(`%${params.query}%`, `%${params.query}%`, params.query);
  }
  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const total = (
    db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM guilds g JOIN characters c ON c.id = g.leader_character_id ${where}`,
      )
      .get(...values) as { cnt: number }
  ).cnt;
  const offset = (params.page - 1) * params.pageSize;
  const rows = db
    .prepare(
      `SELECT g.id, g.realm_id, g.name, g.notice, g.funds, g.created_at,
              c.name AS leader_name,
              (SELECT COUNT(*) FROM guild_members m WHERE m.guild_id = g.id) AS member_count
       FROM guilds g
       JOIN characters c ON c.id = g.leader_character_id
       ${where}
       ORDER BY g.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...values, params.pageSize, offset) as unknown as Array<{
    id: number;
    realm_id: string;
    name: string;
    notice: string;
    funds: number;
    created_at: number;
    leader_name: string;
    member_count: number;
  }>;
  return {
    items: rows.map((r) => ({
      id: r.id,
      realmId: r.realm_id,
      name: r.name,
      notice: r.notice,
      funds: r.funds,
      leaderName: r.leader_name,
      memberCount: Number(r.member_count),
      createdAt: new Date(r.created_at).toISOString(),
    })),
    total: Number(total),
    page: params.page,
    pageSize: params.pageSize,
  };
}

export function disbandGuildByAdmin(guildId: number) {
  const guild = getGuildRow(guildId);
  db.prepare('DELETE FROM guilds WHERE id = ?').run(guildId);
  return { message: `帮派「${guild.name}」已解散`, name: guild.name };
}
