import type {
  BattleState,
  CasinoBetPlacementResult,
  CasinoStateView,
  CharacterView,
  EquipmentSlot,
  EquipmentView,
  FriendView,
  Gender,
  GeneralView,
  GuildRank,
  GuildSummaryView,
  GuildView,
  GuildWarStateView,
  MailView,
  MarketListingKind,
  MarketListingView,
  OnlinePlayerSummary,
  PlayerInspectView,
  RankEntry,
  RoleClass,
  ServerRealm,
  TreasureDigResult,
} from '@hxsg/shared';
import { isMappRuntime, platformHttpRequest, platformStorage } from './platform/host';

const TOKEN_KEY = 'hxsg_token';
const REALM_KEY = 'hxsg_realm';
const BATTLE_PREFS_KEY = 'hxsg_battle_prefs';

export interface BattlePrefs {
  battleSpeed: 1 | 2;
  autoBattle: boolean;
  autoGenerals: boolean;
}

const DEFAULT_BATTLE_PREFS: BattlePrefs = {
  battleSpeed: 1,
  autoBattle: false,
  autoGenerals: false,
};

function parseBattlePrefs(raw: string | null): BattlePrefs {
  if (!raw) return { ...DEFAULT_BATTLE_PREFS };
  try {
    const parsed = JSON.parse(raw) as Partial<BattlePrefs> | null;
    return {
      battleSpeed: parsed?.battleSpeed === 2 ? 2 : 1,
      autoBattle: Boolean(parsed?.autoBattle),
      autoGenerals: Boolean(parsed?.autoGenerals),
    };
  } catch {
    return { ...DEFAULT_BATTLE_PREFS };
  }
}

let cachedBattlePrefs: BattlePrefs = (() => {
  if (isMappRuntime()) return { ...DEFAULT_BATTLE_PREFS };
  try {
    return parseBattlePrefs(window.localStorage.getItem(BATTLE_PREFS_KEY));
  } catch {
    return { ...DEFAULT_BATTLE_PREFS };
  }
})();

export function getSavedBattlePrefs(): BattlePrefs {
  return { ...cachedBattlePrefs };
}

export async function loadSavedBattlePrefs(): Promise<BattlePrefs> {
  const raw = await platformStorage.getItem(BATTLE_PREFS_KEY);
  if (raw) {
    cachedBattlePrefs = parseBattlePrefs(raw);
  }
  return { ...cachedBattlePrefs };
}

export function setSavedBattlePrefs(patch: Partial<BattlePrefs>): BattlePrefs {
  cachedBattlePrefs = {
    battleSpeed:
      patch.battleSpeed !== undefined ? (patch.battleSpeed === 2 ? 2 : 1) : cachedBattlePrefs.battleSpeed,
    autoBattle:
      patch.autoBattle !== undefined ? Boolean(patch.autoBattle) : cachedBattlePrefs.autoBattle,
    autoGenerals:
      patch.autoGenerals !== undefined ? Boolean(patch.autoGenerals) : cachedBattlePrefs.autoGenerals,
  };
  void platformStorage.setItem(BATTLE_PREFS_KEY, JSON.stringify(cachedBattlePrefs));
  return { ...cachedBattlePrefs };
}

let cachedToken: string | null = (() => {
  if (isMappRuntime()) return null;
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
})();

let cachedRealm: string = (() => {
  if (isMappRuntime()) return 'dingjunshan';
  try {
    return window.localStorage.getItem(REALM_KEY) || 'dingjunshan';
  } catch {
    return 'dingjunshan';
  }
})();

export function getSavedToken(): string | null {
  return cachedToken;
}

export function setSavedToken(token: string | null) {
  cachedToken = token;
  if (token) void platformStorage.setItem(TOKEN_KEY, token);
  else void platformStorage.removeItem(TOKEN_KEY);
}

export function getSavedRealm(): string {
  return cachedRealm;
}

export async function loadSavedRealm(): Promise<string> {
  const val = await platformStorage.getItem(REALM_KEY);
  if (val) cachedRealm = val;
  return cachedRealm;
}

export function setSavedRealm(realmId: string) {
  cachedRealm = realmId;
  void platformStorage.setItem(REALM_KEY, realmId);
}

function callEndpoint<T>(
  endpointName: string,
  webPath: string,
  opts: {
    method?: 'GET' | 'POST';
    query?: Record<string, string>;
    body?: unknown;
  } = {},
): Promise<T> {
  return platformHttpRequest<T>(endpointName, webPath, {
    ...opts,
    token: cachedToken,
  });
}

export interface RealmWithOnline extends ServerRealm {
  onlineCount: number;
}

export interface AuthResponse {
  accountId: number;
  username: string;
  isGm: boolean;
  token: string;
}

export interface MeResponse {
  account: {
    accountId: number;
    username: string;
    isGm: boolean;
    authSource?: 'local' | 'platform';
    trustLevel?: number;
  };
  character: CharacterView | null;
  activeBattle: BattleState | null;
  mapPlayers: OnlinePlayerSummary[];
}

export const api = {
  getRealms: () => callEndpoint<RealmWithOnline[]>('realms', '/api/realms'),
  register: (username: string, password: string) =>
    callEndpoint<AuthResponse>('authRegister', '/api/auth/register', {
      method: 'POST',
      body: { username, password },
    }),
  login: (username: string, password: string) =>
    callEndpoint<AuthResponse>('authLogin', '/api/auth/login', {
      method: 'POST',
      body: { username, password },
    }),
  me: (realmId: string) =>
    callEndpoint<MeResponse>('me', '/api/me', {
      query: { realmId },
    }),
  createCharacter: (payload: {
    realmId: string;
    name: string;
    roleClass: RoleClass;
    gender: Gender;
  }) =>
    callEndpoint<{ character: CharacterView }>('characterCreate', '/api/character', {
      method: 'POST',
      body: payload,
    }),
  allocateStats: (payload: {
    realmId: string;
    vit?: number;
    str?: number;
    int?: number;
    agi?: number;
  }) =>
    callEndpoint<{ character: CharacterView }>(
      'characterAllocateStats',
      '/api/character/allocate-stats',
      {
        method: 'POST',
        body: payload,
      },
    ),
  resetStats: (realmId: string) =>
    callEndpoint<{ character: CharacterView }>(
      'characterResetStats',
      '/api/character/reset-stats',
      {
        method: 'POST',
        body: { realmId },
      },
    ),
  allocateResist: (payload: {
    realmId: string;
    phys?: number;
    chaos?: number;
    seal?: number;
    trap?: number;
    magic?: number;
  }) =>
    callEndpoint<{ character: CharacterView }>(
      'characterAllocateResist',
      '/api/character/allocate-resist',
      {
        method: 'POST',
        body: payload,
      },
    ),
  rebirthCharacter: (realmId: string) =>
    callEndpoint<{ character: CharacterView; message: string }>(
      'characterRebirth',
      '/api/character/rebirth',
      {
        method: 'POST',
        body: { realmId },
      },
    ),
  moveMap: (realmId: string, targetMapId: string) =>
    callEndpoint<{ character: CharacterView; mapPlayers: OnlinePlayerSummary[] }>(
      'mapMove',
      '/api/map/move',
      {
        method: 'POST',
        body: { realmId, targetMapId },
      },
    ),
  restInn: (realmId: string) =>
    callEndpoint<{ character: CharacterView; message?: string }>('facilityInn', '/api/facility/inn', {
      method: 'POST',
      body: { realmId },
    }),
  buyItem: (realmId: string, itemId: string, quantity = 1) =>
    callEndpoint<{ character: CharacterView }>('shopBuy', '/api/facility/shop/buy', {
      method: 'POST',
      body: { realmId, itemId, quantity },
    }),
  useItem: (realmId: string, itemId: string) =>
    callEndpoint<{ character: CharacterView }>('inventoryUse', '/api/inventory/use', {
      method: 'POST',
      body: { realmId, itemId },
    }),
  buyEquipment: (realmId: string, templateId: string) =>
    callEndpoint<{ character: CharacterView }>('equipmentBuy', '/api/equipment/buy', {
      method: 'POST',
      body: { realmId, templateId },
    }),
  equipItem: (realmId: string, equipId: number) =>
    callEndpoint<{ character: CharacterView }>('equipmentEquip', '/api/equipment/equip', {
      method: 'POST',
      body: { realmId, equipId },
    }),
  unequipSlot: (realmId: string, slot: EquipmentSlot) =>
    callEndpoint<{ character: CharacterView }>('equipmentUnequip', '/api/equipment/unequip', {
      method: 'POST',
      body: { realmId, slot },
    }),
  sellEquipment: (realmId: string, equipId: number) =>
    callEndpoint<{ character: CharacterView }>('equipmentSell', '/api/equipment/sell', {
      method: 'POST',
      body: { realmId, equipId },
    }),
  digTreasure: (realmId: string) =>
    callEndpoint<{ result: TreasureDigResult; character: CharacterView }>(
      'treasureDig',
      '/api/treasure/dig',
      {
        method: 'POST',
        body: { realmId },
      },
    ),
  recruitGeneral: (realmId: string, templateId: string) =>
    callEndpoint<{ general: GeneralView; character: CharacterView }>(
      'generalsRecruit',
      '/api/generals/recruit',
      {
        method: 'POST',
        body: { realmId, templateId },
      },
    ),
  drawGeneral: (realmId: string) =>
    callEndpoint<{ general: GeneralView; character: CharacterView }>(
      'generalsDraw',
      '/api/generals/draw',
      {
        method: 'POST',
        body: { realmId },
      },
    ),
  feedGeneral: (realmId: string, generalId: number) =>
    callEndpoint<{ character: CharacterView }>('generalsFeed', '/api/generals/feed', {
      method: 'POST',
      body: { realmId, generalId },
    }),
  washGeneral: (realmId: string, generalId: number) =>
    callEndpoint<{ general: GeneralView; character: CharacterView }>(
      'generalsWash',
      '/api/generals/wash',
      {
        method: 'POST',
        body: { realmId, generalId },
      },
    ),
  rebirthGeneral: (realmId: string, generalId: number) =>
    callEndpoint<{ character: CharacterView }>('generalsRebirth', '/api/generals/rebirth', {
      method: 'POST',
      body: { realmId, generalId },
    }),
  dismissGeneral: (realmId: string, generalId: number) =>
    callEndpoint<{ refundSilver: number; character: CharacterView }>(
      'generalsDismiss',
      '/api/generals/dismiss',
      {
        method: 'POST',
        body: { realmId, generalId },
      },
    ),
  setGeneralSlot: (realmId: string, generalId: number, slot: number | null) =>
    callEndpoint<{ character: CharacterView }>('generalsSlot', '/api/generals/slot', {
      method: 'POST',
      body: { realmId, generalId, slot },
    }),
  learnGeneralSkill: (realmId: string, generalId: number, bookItemId: string) =>
    callEndpoint<{ general: GeneralView; character: CharacterView; message: string }>(
      'generalsLearnSkill',
      '/api/generals/learn-skill',
      {
        method: 'POST',
        body: { realmId, generalId, bookItemId },
      },
    ),
  getRankings: (realmId: string, sort: 'level' | 'silver' | 'gold' = 'level') =>
    callEndpoint<{ rankings: RankEntry[] }>('rankings', '/api/rankings', {
      query: { realmId, sort },
    }),
  startBattle: (realmId: string, enemyGroupId: string, randomize = false) =>
    callEndpoint<{ battle: BattleState }>('battleStart', '/api/battle/start', {
      method: 'POST',
      body: { realmId, enemyGroupId, randomize },
    }),
  battleAction: (payload: {
    realmId: string;
    action: 'attack' | 'skill' | 'defend' | 'item' | 'capture' | 'flee';
    targetUid?: string;
    skillId?: string;
    itemId?: string;
    generalCommands?: Array<{
      unitUid: string;
      action: 'attack' | 'skill' | 'defend' | 'item';
      targetUid?: string;
      skillId?: string;
      itemId?: string;
    }>;
  }) =>
    callEndpoint<{ battle: BattleState; character: CharacterView }>(
      'battleAction',
      '/api/battle/action',
      {
        method: 'POST',
        body: payload,
      },
    ),
  trainSkill: (realmId: string, skillId: string) =>
    callEndpoint<{ character: CharacterView; message: string }>('skillsTrain', '/api/skills/train', {
      method: 'POST',
      body: { realmId, skillId },
    }),
  craftEquipment: (realmId: string, recipeId: string) =>
    callEndpoint<{ equipment: EquipmentView; character: CharacterView; message: string }>(
      'equipmentCraft',
      '/api/equipment/craft',
      { method: 'POST', body: { realmId, recipeId } },
    ),
  reforgeEquipment: (realmId: string, equipId: number) =>
    callEndpoint<{ equipment: EquipmentView; character: CharacterView; message: string }>(
      'equipmentReforge',
      '/api/equipment/reforge',
      { method: 'POST', body: { realmId, equipId } },
    ),
  feedGeneralLoyalty: (realmId: string, generalId: number, itemId: string) =>
    callEndpoint<{ character: CharacterView; message: string }>(
      'generalsFeedLoyalty',
      '/api/generals/feed-loyalty',
      { method: 'POST', body: { realmId, generalId, itemId } },
    ),
  inspectPlayer: (realmId: string, targetCharacterId: number) =>
    callEndpoint<{ player: PlayerInspectView }>('playersInspect', '/api/players/inspect', {
      query: { realmId, targetCharacterId: String(targetCharacterId) },
    }),
  getFriends: (realmId: string) =>
    callEndpoint<{ friends: FriendView[] }>('friendsList', '/api/friends/list', {
      query: { realmId },
    }),
  addFriend: (realmId: string, target: { targetCharacterId?: number; targetName?: string }) =>
    callEndpoint<{ friends: FriendView[]; character: CharacterView; message: string }>(
      'friendsAdd',
      '/api/friends/add',
      { method: 'POST', body: { realmId, ...target } },
    ),
  removeFriend: (realmId: string, friendCharacterId: number) =>
    callEndpoint<{ friends: FriendView[]; character: CharacterView; message: string }>(
      'friendsRemove',
      '/api/friends/remove',
      { method: 'POST', body: { realmId, friendCharacterId } },
    ),
  acceptMainQuest: (realmId: string, questId?: string) =>
    callEndpoint<{ character: CharacterView; message: string }>(
      'questsMainAccept',
      '/api/quests/main/accept',
      {
        method: 'POST',
        body: { realmId, questId },
      },
    ),
  claimMainQuest: (realmId: string, questId?: string) =>
    callEndpoint<{ character: CharacterView; message: string }>(
      'questsMainClaim',
      '/api/quests/main/claim',
      {
        method: 'POST',
        body: { realmId, questId },
      },
    ),
  acceptPaohuan: (realmId: string) =>
    callEndpoint<{ character: CharacterView; message: string }>(
      'questsPaohuanAccept',
      '/api/quests/paohuan/accept',
      {
        method: 'POST',
        body: { realmId },
      },
    ),
  claimPaohuan: (realmId: string) =>
    callEndpoint<{ character: CharacterView; message: string }>(
      'questsPaohuanClaim',
      '/api/quests/paohuan/claim',
      {
        method: 'POST',
        body: { realmId },
      },
    ),
  abandonPaohuan: (realmId: string) =>
    callEndpoint<{ character: CharacterView; message: string }>(
      'questsPaohuanAbandon',
      '/api/quests/paohuan/abandon',
      {
        method: 'POST',
        body: { realmId },
      },
    ),
  challengeTower: (realmId: string, floor?: number) =>
    callEndpoint<{ battle: BattleState }>('towerChallenge', '/api/tower/challenge', {
      method: 'POST',
      body: { realmId, floor },
    }),
  sweepTower: (realmId: string) =>
    callEndpoint<{ character: CharacterView; message: string }>('towerSweep', '/api/tower/sweep', {
      method: 'POST',
      body: { realmId },
    }),
  getCasinoState: (realmId: string) =>
    callEndpoint<{ state: CasinoStateView; character: CharacterView }>(
      'casinoState',
      '/api/casino/state',
      {
        query: { realmId },
      },
    ),
  playCasinoDice: (payload: {
    realmId: string;
    betType: 'big' | 'small' | 'odd' | 'even' | 'baozi';
    currency: 'silver' | 'gold';
    amount: number;
  }) =>
    callEndpoint<CasinoBetPlacementResult>('casinoDice', '/api/casino/dice', {
      method: 'POST',
      body: payload,
    }),
  playCasinoChibi: (payload: {
    realmId: string;
    pick: 'wei' | 'wu' | 'shu';
    currency: 'silver' | 'gold';
    amount: number;
  }) =>
    callEndpoint<CasinoBetPlacementResult>('casinoChibi', '/api/casino/chibi', {
      method: 'POST',
      body: payload,
    }),
  bankTransfer: (payload: {
    realmId: string;
    action:
      | 'deposit_silver'
      | 'withdraw_silver'
      | 'deposit_gold'
      | 'withdraw_gold'
      | 'gold_to_silver'
      | 'silver_to_gold';
    amount: number;
  }) =>
    callEndpoint<{ character: CharacterView; message: string }>(
      'bankTransfer',
      '/api/bank/transfer',
      {
        method: 'POST',
        body: payload,
      },
    ),
  getMarketListings: (realmId: string, kind: 'all' | MarketListingKind = 'all') =>
    callEndpoint<{ listings: MarketListingView[] }>('marketList', '/api/market/listings', {
      query: { realmId, kind },
    }),
  createMarketListing: (payload: {
    realmId: string;
    kind: MarketListingKind;
    refId: string | number;
    quantity?: number;
    currency: 'silver' | 'gold';
    price: number;
  }) =>
    callEndpoint<{ listing: MarketListingView; character: CharacterView; message: string }>(
      'marketCreate',
      '/api/market/list',
      {
        method: 'POST',
        body: payload,
      },
    ),
  buyMarketListing: (realmId: string, listingId: number) =>
    callEndpoint<{ character: CharacterView; message: string }>('marketBuy', '/api/market/buy', {
      method: 'POST',
      body: { realmId, listingId },
    }),
  cancelMarketListing: (realmId: string, listingId: number) =>
    callEndpoint<{ character: CharacterView; message: string }>(
      'marketCancel',
      '/api/market/cancel',
      {
        method: 'POST',
        body: { realmId, listingId },
      },
    ),
  challengeArena: (realmId: string, targetCharacterId: number) =>
    callEndpoint<{ battle: BattleState }>('arenaChallenge', '/api/arena/challenge', {
      method: 'POST',
      body: { realmId, targetCharacterId },
    }),
  getMails: (realmId: string) =>
    callEndpoint<{ mails: MailView[] }>('mailList', '/api/mail/list', {
      query: { realmId },
    }),
  sendMail: (payload: {
    realmId: string;
    recipientName: string;
    subject: string;
    body: string;
    attachSilver?: number;
    attachGold?: number;
  }) =>
    callEndpoint<{ character: CharacterView; message: string }>('mailSend', '/api/mail/send', {
      method: 'POST',
      body: payload,
    }),
  readMail: (realmId: string, mailId: number) =>
    callEndpoint<{ character: CharacterView }>('mailRead', '/api/mail/read', {
      method: 'POST',
      body: { realmId, mailId },
    }),
  claimMail: (realmId: string, mailId: number) =>
    callEndpoint<{ character: CharacterView; message: string }>('mailClaim', '/api/mail/claim', {
      method: 'POST',
      body: { realmId, mailId },
    }),
  deleteMail: (realmId: string, mailId: number) =>
    callEndpoint<{ character: CharacterView; message: string }>('mailDelete', '/api/mail/delete', {
      method: 'POST',
      body: { realmId, mailId },
    }),
  answerKeju: (realmId: string, optionIndex: number) =>
    callEndpoint<{
      correct: boolean;
      correctAnswerText: string;
      explanation: string;
      finished: boolean;
      message: string;
      character: CharacterView;
    }>('dailyKejuAnswer', '/api/daily/keju/answer', {
      method: 'POST',
      body: { realmId, optionIndex },
    }),
  startEscort: (realmId: string) =>
    callEndpoint<{ character: CharacterView; message: string }>(
      'dailyEscortStart',
      '/api/daily/escort/start',
      {
        method: 'POST',
        body: { realmId },
      },
    ),
  battleEscortBandit: (realmId: string) =>
    callEndpoint<{ battle: BattleState }>('dailyEscortBattle', '/api/daily/escort/battle', {
      method: 'POST',
      body: { realmId },
    }),
  claimEscort: (realmId: string) =>
    callEndpoint<{ character: CharacterView; message: string }>(
      'dailyEscortClaim',
      '/api/daily/escort/claim',
      {
        method: 'POST',
        body: { realmId },
      },
    ),
  challengeWorldBoss: (realmId: string) =>
    callEndpoint<{ battle: BattleState }>(
      'dailyWorldBossChallenge',
      '/api/daily/world-boss/challenge',
      {
        method: 'POST',
        body: { realmId },
      },
    ),
  getMyGuild: (realmId: string) =>
    callEndpoint<{ guild: GuildView | null }>('guildMy', '/api/guild/my', {
      query: { realmId },
    }),
  getGuilds: (realmId: string) =>
    callEndpoint<{ guilds: GuildSummaryView[] }>('guildList', '/api/guild/list', {
      query: { realmId },
    }),
  createGuild: (realmId: string, name: string) =>
    callEndpoint<GuildActionResponse>('guildCreate', '/api/guild/create', {
      method: 'POST',
      body: { realmId, name },
    }),
  applyGuild: (realmId: string, guildId: number, message?: string) =>
    callEndpoint<GuildActionResponse>('guildApply', '/api/guild/apply', {
      method: 'POST',
      body: { realmId, guildId, message },
    }),
  cancelGuildApplication: (realmId: string, guildId: number) =>
    callEndpoint<GuildActionResponse>('guildCancel', '/api/guild/cancel', {
      method: 'POST',
      body: { realmId, guildId },
    }),
  approveGuildMember: (realmId: string, characterId: number) =>
    callEndpoint<GuildActionResponse>('guildApprove', '/api/guild/approve', {
      method: 'POST',
      body: { realmId, characterId },
    }),
  rejectGuildMember: (realmId: string, characterId: number) =>
    callEndpoint<GuildActionResponse>('guildReject', '/api/guild/reject', {
      method: 'POST',
      body: { realmId, characterId },
    }),
  kickGuildMember: (realmId: string, characterId: number) =>
    callEndpoint<GuildActionResponse>('guildKick', '/api/guild/kick', {
      method: 'POST',
      body: { realmId, characterId },
    }),
  setGuildMemberRank: (realmId: string, characterId: number, rank: GuildRank) =>
    callEndpoint<GuildActionResponse>('guildSetRank', '/api/guild/set-rank', {
      method: 'POST',
      body: { realmId, characterId, rank },
    }),
  transferGuildLeader: (realmId: string, characterId: number) =>
    callEndpoint<GuildActionResponse>('guildTransfer', '/api/guild/transfer', {
      method: 'POST',
      body: { realmId, characterId },
    }),
  donateToGuild: (realmId: string, amount: number) =>
    callEndpoint<GuildActionResponse>('guildDonate', '/api/guild/donate', {
      method: 'POST',
      body: { realmId, amount },
    }),
  setGuildNotice: (realmId: string, notice: string) =>
    callEndpoint<GuildActionResponse>('guildNotice', '/api/guild/notice', {
      method: 'POST',
      body: { realmId, notice },
    }),
  leaveGuild: (realmId: string) =>
    callEndpoint<GuildActionResponse>('guildLeave', '/api/guild/leave', {
      method: 'POST',
      body: { realmId },
    }),
  disbandGuild: (realmId: string) =>
    callEndpoint<GuildActionResponse>('guildDisband', '/api/guild/disband', {
      method: 'POST',
      body: { realmId },
    }),
  depositGuildItem: (realmId: string, itemId: string, quantity: number) =>
    callEndpoint<GuildActionResponse>('guildDepositItem', '/api/guild/warehouse/deposit', {
      method: 'POST',
      body: { realmId, itemId, quantity },
    }),
  withdrawGuildItem: (realmId: string, itemId: string, quantity: number) =>
    callEndpoint<GuildActionResponse>('guildWithdrawItem', '/api/guild/warehouse/withdraw', {
      method: 'POST',
      body: { realmId, itemId, quantity },
    }),
  redeemGuildItem: (realmId: string, itemId: string, quantity: number) =>
    callEndpoint<GuildActionResponse>('guildRedeemItem', '/api/guild/warehouse/redeem', {
      method: 'POST',
      body: { realmId, itemId, quantity },
    }),
  claimGuildTask: (realmId: string, taskId: string) =>
    callEndpoint<GuildActionResponse>('guildTaskClaim', '/api/guild/tasks/claim', {
      method: 'POST',
      body: { realmId, taskId },
    }),
  getGuildWar: (realmId: string) =>
    callEndpoint<{ state: GuildWarStateView }>('guildWar', '/api/guild/war', {
      query: { realmId },
    }),
  challengeGuildWar: (realmId: string, strongholdId: string) =>
    callEndpoint<{ battle: BattleState }>('guildWarChallenge', '/api/guild/war/challenge', {
      method: 'POST',
      body: { realmId, strongholdId },
    }),
};

export interface GuildActionResponse {
  message: string;
  character?: CharacterView;
  guild: GuildView | null;
}
