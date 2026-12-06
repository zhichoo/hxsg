export type RoleClass = 'wushi' | 'wenren' | 'yiren';
export type Gender = 'male' | 'female';
export type ChatChannel = 'qu' | 'pai' | 'shang' | 'shi' | 'si';
export type ControlKind = 'chaos' | 'seal' | 'trap';
export type BattleStatusKind = ControlKind | 'poison' | 'atk_up' | 'spd_up' | 'def_down';
export type EquipmentSlot = 'weapon' | 'helmet' | 'armor' | 'boots' | 'mount';
export type EquipmentQuality = 'common' | 'fine' | 'rare' | 'legend';

export interface EquipmentView {
  id: number;
  templateId: string;
  name: string;
  slot: EquipmentSlot;
  quality: EquipmentQuality;
  icon: string;
  levelReq: number;
  hpBonus: number;
  mpBonus: number;
  atkBonus: number;
  defBonus: number;
  spdBonus: number;
  resPhys: number;
  resChaos: number;
  resSeal: number;
  resTrap: number;
  resMagic: number;
  sellSilver: number;
  equipped: boolean;
  setId?: string | null;
  setName?: string | null;
  rollPct?: number;
}

export interface EquipmentBonusSummary {
  hp: number;
  mp: number;
  atk: number;
  def: number;
  spd: number;
  resPhys: number;
  resChaos: number;
  resSeal: number;
  resTrap: number;
  resMagic: number;
}

export interface TreasureDigResult {
  outcome: 'equipment' | 'silver' | 'gold' | 'item' | 'nothing';
  message: string;
  equipment?: EquipmentView;
  silver?: number;
  gold?: number;
  item?: { itemId: string; name: string; quantity: number };
}

export interface ServerRealm {
  id: string;
  name: string;
  tag?: string;
  desc: string;
  bgImg: string;
  onlineBase: number;
  expMultiplier?: number;
  hidden?: boolean;
}

export interface CharacterAllocations {
  freePoints: number;
  vit: number; // 体质 -> 气血 / 防御
  str: number; // 力量 -> 攻击
  int: number; // 智力 -> 精力 / 法伤
  agi: number; // 敏捷 -> 速度
}

export interface CharacterResistances {
  freePoints: number;
  phys: number;  // 抗物理 %
  chaos: number; // 抗乱 %
  seal: number;  // 抗封 %
  trap: number;  // 抗围 %
  magic: number; // 抗法术 %
}

/** 副将抗性（无自由抗性点）。 */
export interface GeneralResistances {
  phys: number;
  chaos: number;
  seal: number;
  trap: number;
  magic: number;
}

/** 主角单项抗性拆解。 */
export interface ResistBreakdownView {
  allocated: number;
  equipment: number;
  final: number;
  cap: number;
}

export interface SkillProgressView {
  skillId: string;
  name: string;
  proficiency: number;
  tier: number;
  nextTierProf: number;
  mpCost: number;
  maxTargets: number;
  controlKind?: ControlKind;
  desc: string;
}

export type QuestObjectiveKind = 'kill' | 'visit_map';

export interface QuestRewardView {
  exp: number;
  silver: number;
  gold?: number;
  item?: { itemId: string; name: string; quantity: number };
  equipTemplateId?: string;
  equipName?: string;
  generalTemplateId?: string;
  generalName?: string;
}

export interface MainQuestView {
  questId: string;
  chapter: number;
  title: string;
  recLevel: number;
  npcName: string;
  dialogue: string;
  objectiveKind: QuestObjectiveKind;
  targetId: string;
  targetName: string;
  targetMapId: string;
  targetMapName: string;
  requiredCount: number;
  progress: number;
  status: 'locked' | 'available' | 'active' | 'ready' | 'claimed';
  rewards: QuestRewardView;
}

export interface PaohuanStateView {
  ring: number; // 1..10
  completedRounds: number;
  status: 'idle' | 'active' | 'ready';
  taskType?: QuestObjectiveKind;
  targetId?: string;
  targetName?: string;
  targetMapId?: string;
  targetMapName?: string;
  requiredCount: number;
  progress: number;
  rewardExp: number;
  rewardSilver: number;
  bonusHint?: string;
  dailyGoldRoundsUsed?: number;
  dailyGoldRoundsMax?: number;
}

export interface CharacterQuestState {
  mainQuests: MainQuestView[];
  activeMainQuestId: string | null;
  paohuan: PaohuanStateView;
}

export interface TowerStateView {
  highestFloor: number;
  maxFloor: number;
  dailySwept: boolean;
  nextFloorName: string;
  nextFloorRecLevel: number;
  nextFloorMilestone?: string;
}

export type CasinoGameType = 'dice' | 'chibi';
export type CasinoDiceChoice = 'big' | 'small' | 'odd' | 'even' | 'baozi';
export type CasinoChibiChoice = 'wei' | 'wu' | 'shu';
export type CasinoCurrency = 'silver' | 'gold';

export interface CasinoRoundView {
  id: number;
  realmId: string;
  game: CasinoGameType;
  roundNo: number;
  status: 'open' | 'settled';
  openedAt: number;
  drawAt: number;
  settledAt: number | null;
  intervalSec: number;
  lockBeforeSec: number;
  dice?: [number, number, number];
  sum?: number;
  isBaozi?: boolean;
  chibiWinner?: CasinoChibiChoice;
  chibiReport?: string;
  totalBets: number;
  totalSilverBet: number;
  totalGoldBet: number;
  totalSilverPayout: number;
  totalGoldPayout: number;
  poolByChoice?: Record<string, { silver: number; gold: number; count: number }>;
  myBetCount?: number;
  mySilverBet?: number;
  myGoldBet?: number;
  mySilverPayout?: number;
  myGoldPayout?: number;
}

export interface CasinoBetView {
  id: number;
  roundId: number;
  game: CasinoGameType;
  roundNo: number;
  choice: string;
  currency: CasinoCurrency;
  amount: number;
  status: 'pending' | 'won' | 'lost';
  payout: number;
  createdAt: number;
  settledAt: number | null;
}

export interface CasinoWinnerEntry {
  characterId: number;
  characterName: string;
  choice: string;
  currency: CasinoCurrency;
  payout: number;
  netProfit: number;
  roundNo: number;
}

export interface CasinoLeaderboardEntry {
  rank: number;
  characterId: number;
  characterName: string;
  totalSilverWon: number;
  totalGoldWon: number;
  winCount: number;
}

export interface CasinoGameStateView {
  game: CasinoGameType;
  intervalSec: number;
  lockBeforeSec: number;
  currentRound: CasinoRoundView;
  history: CasinoRoundView[];
  myCurrentBets: CasinoBetView[];
  myRecentBets: CasinoBetView[];
  lastRoundTopWinners: CasinoWinnerEntry[];
  todayLeaderboard: CasinoLeaderboardEntry[];
}

export interface CasinoStateView {
  serverNow: number;
  dice: CasinoGameStateView;
  chibi: CasinoGameStateView;
}

export interface CasinoBetPlacementResult {
  bet: CasinoBetView;
  state: CasinoStateView;
  character: CharacterView;
  message: string;
}

export interface CasinoDiceResult {
  dice: [number, number, number];
  sum: number;
  isBaozi: boolean;
  betType: 'big' | 'small' | 'odd' | 'even' | 'baozi';
  currency: 'silver' | 'gold';
  amount: number;
  won: boolean;
  payout: number;
  netDelta: number;
  message: string;
}

export interface CasinoChibiResult {
  winner: 'wei' | 'wu' | 'shu';
  pick: 'wei' | 'wu' | 'shu';
  currency: 'silver' | 'gold';
  amount: number;
  won: boolean;
  payout: number;
  netDelta: number;
  report: string;
  message: string;
}

export interface BankStateView {
  silver: number;
  gold: number;
}

export interface ArenaStateView {
  wins: number;
  losses: number;
  dailyRewardsLeft: number;
}

export interface KejuQuestionView {
  index: number;
  question: string;
  options: [string, string, string, string];
}

export interface DailyKejuStateView {
  totalQuestions: number;
  answered: number;
  correct: number;
  completed: boolean;
  currentQuestion: KejuQuestionView | null;
}

export interface DailyEscortStateView {
  completedToday: boolean;
  status: 'idle' | 'active' | 'ready';
  originMapId?: string;
  originMapName?: string;
  targetMapId?: string;
  targetMapName?: string;
  rewardExp: number;
  rewardSilver: number;
  rewardGold: number;
}

export interface DailyWorldBossStateView {
  hourKey: string;
  bossId: string;
  bossName: string;
  title: string;
  desc: string;
  mapId: string;
  mapName: string;
  claimedToday: boolean;
  nextRefreshMinutes: number;
}

export interface DailyStateView {
  keju: DailyKejuStateView;
  escort: DailyEscortStateView;
  worldBoss: DailyWorldBossStateView;
}

export interface MailView {
  id: number;
  senderId: number;
  senderName: string;
  recipientId: number;
  recipientName: string;
  subject: string;
  body: string;
  attachSilver: number;
  attachGold: number;
  claimed: boolean;
  isRead: boolean;
  createdAt: number;
}

export type MarketListingKind = 'item' | 'equipment' | 'general';

export interface MarketListingView {
  id: number;
  realmId: string;
  sellerId: number;
  sellerName: string;
  kind: MarketListingKind;
  title: string;
  summary: string;
  currency: 'silver' | 'gold';
  price: number;
  createdAt: number;
}

export type GuildRank = 'leader' | 'vice' | 'member';

export const GUILD_CREATE_LEVEL = 10;
export const GUILD_CREATE_SILVER = 10000;
export const GUILD_MEMBER_LIMIT = 30;
export const GUILD_NAME_MAX = 12;

/** 帮战每日可挑战（获胜计分）次数。 */
export const GUILD_WAR_DAILY_LIMIT = 3;
/** 帮战获胜个人获得的帮派贡献。 */
export const GUILD_WAR_CONTRIBUTION = 10;
/** 帮战获胜个人获得的银两。 */
export const GUILD_WAR_SILVER = 500;
/** 捐献每获得 1 点帮派贡献所需银两（捐献贡献低于仓库兑换成本）。 */
export const GUILD_DONATE_SILVER_PER_CONTRIBUTION = 10;

/** 帮战据点定义。 */
export interface GuildWarStrongholdDef {
  id: string;
  name: string;
  desc: string;
  /** 推荐等级，同时作为守卫固定等级。 */
  recommendedLevel: number;
  /** 在该据点每获胜一场为帮派累计的积分。 */
  winPoints: number;
  /** 守卫固定等级。 */
  guardLevel: number;
}

/** 帮战据点（固定难度，梯度拉开）。 */
export const GUILD_WAR_STRONGHOLDS: GuildWarStrongholdDef[] = [
  {
    id: 'hulaoguan',
    name: '虎牢关',
    desc: '雄关险隘，适合初入帮战的同门练手。',
    recommendedLevel: 15,
    winPoints: 10,
    guardLevel: 15,
  },
  {
    id: 'guandu',
    name: '官渡',
    desc: '中原粮道，兵家必争之地。',
    recommendedLevel: 30,
    winPoints: 20,
    guardLevel: 30,
  },
  {
    id: 'yiling',
    name: '夷陵',
    desc: '连营七百里，唯有强者方能立足。',
    recommendedLevel: 45,
    winPoints: 30,
    guardLevel: 45,
  },
];

/** 帮战周结算名次奖励（帮派资金 / 成员贡献 / 成员银两 / 成员元宝）。 */
export const GUILD_WAR_RANK_REWARDS: Array<{
  rank: number;
  funds: number;
  contribution: number;
  silver: number;
  gold: number;
}> = [
  { rank: 1, funds: 20000, contribution: 150, silver: 3000, gold: 300 },
  { rank: 2, funds: 12000, contribution: 100, silver: 2000, gold: 200 },
  { rank: 3, funds: 8000, contribution: 60, silver: 1200, gold: 100 },
];

/** 帮战周结算参与奖（本周至少获胜 1 场）。 */
export const GUILD_WAR_PARTICIPATION_REWARD = {
  funds: 2000,
  contribution: 20,
  silver: 500,
  gold: 50,
};

export interface GuildTaskDef {
  id: string;
  title: string;
  desc: string;
  target: number;
  rewardContribution: number;
  rewardSilver: number;
}

/** 每日帮派任务定义（每日 00:00 重置）。 */
export const GUILD_TASKS: GuildTaskDef[] = [
  {
    id: 'guild_donate',
    title: '慷慨解囊',
    desc: '向帮派捐献 1000 银两',
    target: 1000,
    rewardContribution: 50,
    rewardSilver: 500,
  },
  {
    id: 'guild_deposit',
    title: '充实府库',
    desc: '向帮派仓库存入 5 件物品（取回会扣回进度）',
    target: 5,
    rewardContribution: 30,
    rewardSilver: 300,
  },
  {
    id: 'guild_win',
    title: '并肩作战',
    desc: '战斗胜利 5 场',
    target: 5,
    rewardContribution: 40,
    rewardSilver: 400,
  },
  {
    id: 'guild_war',
    title: '帮战先锋',
    desc: '参与帮战并获胜 1 次',
    target: 1,
    rewardContribution: 60,
    rewardSilver: 800,
  },
];

export interface GuildMemberView {
  characterId: number;
  name: string;
  level: number;
  roleClass: RoleClass;
  rank: GuildRank;
  contribution: number;
  online: boolean;
  joinedAt: number;
}

export interface GuildApplicationView {
  characterId: number;
  name: string;
  level: number;
  roleClass: RoleClass;
  message: string;
  createdAt: number;
}

export interface GuildSummaryView {
  id: number;
  name: string;
  leaderName: string;
  memberCount: number;
  funds: number;
  notice: string;
  createdAt: number;
  applying: boolean;
}

export interface GuildTaskView extends GuildTaskDef {
  progress: number;
  claimed: boolean;
}

export interface GuildWarehouseItemView {
  itemId: string;
  name: string;
  desc: string;
  quantity: number;
  /** 普通成员每兑换 1 件所需的帮派贡献。 */
  contributionCost: number;
}

export interface GuildWarStrongholdRankView {
  guildId: number;
  guildName: string;
  points: number;
  rank: number;
}

export interface GuildWarStrongholdView extends GuildWarStrongholdDef {
  occupiedGuildId: number | null;
  occupiedGuildName: string | null;
  occupiedPoints: number;
  /** 本帮在该据点的积分。 */
  myGuildPoints: number;
  topGuilds: GuildWarStrongholdRankView[];
}

export interface GuildWarRankView {
  guildId: number;
  guildName: string;
  points: number;
  occupiedCount: number;
  rank: number;
}

export interface GuildWarSettlementView {
  weekKey: string;
  rank: number;
  occupiedCount: number;
  totalPoints: number;
  rewardFunds: number;
  rewardContribution: number;
  rewardSilver: number;
  rewardGold: number;
  /** 是否仅获得参与奖。 */
  participation: boolean;
}

export interface GuildWarStateView {
  weekKey: string;
  weekEndsAt: number;
  guildId: number | null;
  guildName: string | null;
  guildPoints: number;
  guildRank: number | null;
  occupiedCount: number;
  myPoints: number;
  myWinsToday: number;
  dailyLimit: number;
  perWinContribution: number;
  perWinSilver: number;
  strongholds: GuildWarStrongholdView[];
  rankings: GuildWarRankView[];
  lastWeekSettlement: GuildWarSettlementView | null;
}

export interface GuildView {
  id: number;
  name: string;
  notice: string;
  funds: number;
  leaderCharacterId: number;
  leaderName: string;
  memberCount: number;
  memberLimit: number;
  myRank: GuildRank;
  myContribution: number;
  createdAt: number;
  members: GuildMemberView[];
  applications: GuildApplicationView[];
  warehouse: GuildWarehouseItemView[];
  tasks: GuildTaskView[];
}

export interface CharacterView {
  id: number;
  accountId: number;
  realmId: string;
  name: string;
  roleClass: RoleClass;
  gender: Gender;
  portrait: string;
  level: number;
  rebirth: number;
  exp: number;
  expToNext: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  atk: number;
  def: number;
  spd: number;
  silver: number;
  gold: number;
  bank: BankStateView;
  mapId: string;
  isGm: boolean;
  alloc: CharacterAllocations;
  resist: CharacterResistances;
  resistBreakdown: {
    phys: ResistBreakdownView;
    chaos: ResistBreakdownView;
    seal: ResistBreakdownView;
    trap: ResistBreakdownView;
    magic: ResistBreakdownView;
  };
  equipBonus: EquipmentBonusSummary;
  equipment: EquipmentView[];
  setBonuses: string[];
  skills: SkillProgressView[];
  generals: GeneralView[];
  inventory: InventoryItemView[];
  quests: CharacterQuestState;
  tower: TowerStateView;
  arena: ArenaStateView;
  daily: DailyStateView;
  unreadMailCount: number;
  friendsCount: number;
  guildId: number | null;
  guildName: string | null;
  guildRank: GuildRank | null;
}

export interface GeneralView {
  id: number;
  templateId: string;
  name: string;
  roleClass: RoleClass;
  spriteKey: string;
  avatarKey: string;
  level: number;
  exp: number;
  expToNext: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  atk: number;
  spd: number;
  def: number;
  baseHp: number;
  baseMp: number;
  baseAtk: number;
  baseSpd: number;
  growth: number;
  rebirth: number;
  rarity: EquipmentQuality;
  skillId: string;
  skillName: string;
  skill2Id: string | null;
  skill2Name: string | null;
  intimacy: number;
  intimacyTitle: string;
  intimacyStatPct: number;
  intimacyResistBonus: number;
  resist: GeneralResistances;
  loyalty: number;
  slot: number | null; // 0, 1, 2 for active battle slots; null for bench
}

export interface InventoryItemView {
  itemId: string;
  name: string;
  desc: string;
  type: 'consumable' | 'material';
  quantity: number;
  hpRestore?: number;
  mpRestore?: number;
  reviveHpPct?: number;
  loyaltyRestore?: number;
  priceSilver: number;
  priceGold?: number;
}

export interface MapNpc {
  id: string;
  name: string;
  action: 'talk' | 'battle' | 'facility';
  dialogue?: string;
  /** 形象素材编号（不含 .png），对应素材库里 NPC 素材的 key。 */
  avatar?: string;
  enemyGroupId?: string;
  facilityId?: string;
  levelReq?: number;
}

export interface MapFacility {
  id: string;
  name: string;
  desc: string;
  icon: string;
  kind: 'inn' | 'pharmacy' | 'blacksmith' | 'tavern' | 'tower' | 'casino' | 'bank' | 'market' | 'arena' | 'daily';
}

export interface MapEncounter {
  groupId: string;
  level: number;
}

export interface MapNode {
  id: string;
  name: string;
  region: string;
  thumb: string;
  battleBg: string;
  desc: string;
  isSafe: boolean;
  recommendedLevel: string;
  neighbors: string[];
  npcs: MapNpc[];
  facilities: MapFacility[];
  encounters?: MapEncounter[];
}

export interface SkillDef {
  id: string;
  name: string;
  roleClass: RoleClass | 'all';
  kind: 'damage' | 'multi_hit' | 'control' | 'heal' | 'buff' | 'poison' | 'debuff';
  mpCost: number;
  power: number;
  aoe: boolean;
  hitCount?: number;
  controlKind?: ControlKind;
  controlTurns?: number;
  baseControlRate?: number;
  buffKind?: 'atk_up' | 'spd_up';
  buffTurns?: number;
  buffPct?: number;
  debuffKind?: 'def_down' | 'poison';
  debuffTurns?: number;
  damageType?: 'phys' | 'magic';
  effect: 'lei' | 'fire' | 'wind_rain' | 'fg' | 'slash' | 'heal' | 'chaos' | 'seal' | 'trap';
  desc: string;
}

export interface UnitStatus {
  kind: BattleStatusKind;
  turns: number;
  value?: number;
}

export interface BattleUnit {
  uid: string;
  side: 'player' | 'enemy';
  isMainRole: boolean;
  generalId?: number;
  name: string;
  level: number;
  roleClass: RoleClass;
  spriteKey: string;
  skillId?: string;
  skill2Id?: string;
  intimacy?: number;
  loyalty?: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  atk: number;
  def?: number;
  spd: number;
  alive: boolean;
  defending: boolean;
  position: number;
  statuses: UnitStatus[];
  resist?: {
    phys: number;
    chaos: number;
    seal: number;
    trap: number;
    magic: number;
  };
}

export interface BattleActionLog {
  actorUid: string;
  actorName: string;
  action:
    | 'attack'
    | 'skill'
    | 'defend'
    | 'item'
    | 'capture'
    | 'flee'
    | 'status';
  skillId?: string;
  skillName?: string;
  effect?: SkillDef['effect'];
  proficiencyGain?: number;
  targets: Array<{
    uid: string;
    name: string;
    damage: number;
    heal?: number;
    revived?: boolean;
    crit?: boolean;
    killed?: boolean;
    captured?: boolean;
    appliedStatus?: BattleStatusKind;
    resisted?: boolean;
  }>;
  message: string;
}

export interface BattleState {
  battleId: string;
  mapId: string;
  mapName: string;
  battleBg: string;
  enemyGroupName: string;
  round: number;
  status: 'ongoing' | 'victory' | 'defeat' | 'fled';
  deadlineAt: number;
  units: BattleUnit[];
  lastLogs: BattleActionLog[];
  rewards?: {
    exp: number;
    silver: number;
    leveledUp: boolean;
    newLevel: number;
    droppedItem?: { itemId: string; name: string; quantity: number };
    droppedEquipment?: { name: string; quality: EquipmentQuality; slot: EquipmentSlot };
    capturedGeneral?: { name: string; growth: number };
    questUpdates?: string[];
  };
}

export interface OnlinePlayerSummary {
  id: number;
  name: string;
  level: number;
  roleClass: RoleClass;
  gender: Gender;
  mapId: string;
  avatarSprite: string;
}

export interface ChatMessage {
  id: string;
  channel: ChatChannel;
  senderId: number;
  senderName: string;
  recipientId?: number | null;
  recipientName?: string | null;
  isSystem?: boolean;
  content: string;
  time: string;
  timestamp: number;
}

export interface FriendView {
  characterId: number;
  name: string;
  roleClass: RoleClass;
  level: number;
  rebirth: number;
  mapId: string;
  mapName: string;
  online: boolean;
  portrait: string;
  createdAt: number;
}

export interface PlayerInspectView {
  id: number;
  name: string;
  roleClass: RoleClass;
  gender: Gender;
  portrait: string;
  level: number;
  rebirth: number;
  mapId: string;
  mapName: string;
  online: boolean;
  isFriend: boolean;
  maxHp: number;
  maxMp: number;
  atk: number;
  def: number;
  spd: number;
  arenaWins: number;
  arenaLosses: number;
  towerFloor: number;
  setBonuses: string[];
  equippedItems: EquipmentView[];
  activeGenerals: Array<{
    id: number;
    name: string;
    roleClass: RoleClass;
    avatarKey: string;
    level: number;
    rebirth: number;
    rarity: EquipmentQuality;
    growth: number;
    atk: number;
    maxHp: number;
    spd: number;
  }>;
}

export interface RankEntry {
  rank: number;
  id: number;
  name: string;
  roleClass: RoleClass;
  level: number;
  rebirth: number;
  silver: number;
  gold: number;
}
