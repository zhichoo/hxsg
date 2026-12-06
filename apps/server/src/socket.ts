import type { IncomingMessage, Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  ROLE_CLASS_META,
  type ChatChannel,
  type ChatMessage,
  type OnlinePlayerSummary,
} from '@hxsg/shared';
import { verifyToken, type AuthPayload } from './auth.js';
import {
  getActiveBattle,
  isRestrictedBattleGroup,
  performBattleAction,
  startBattle,
  type PlayerBattleCommand,
} from './battleEngine.js';
import { db } from './db.js';
import { getCharacterByAccountAndRealm } from './gameService.js';
import { getGuildIdForCharacter, getGuildMemberIds } from './guild.js';
import { resolvePlatformAccount, verifyMappWsUpgrade } from './mappAuth.js';
import { getMaintenanceMessage, isMaintenanceEnabled } from './admin/config.js';
import { isAccountBanned } from './admin/session.js';

interface ConnectedPlayer {
  ws: WebSocket;
  accountId: number;
  characterId: number;
  realmId: string;
  mapId: string;
  summary: OnlinePlayerSummary;
  alive: boolean;
}

const onlineBySocket = new Map<WebSocket, ConnectedPlayer>();

const shanghaiTimeFmt = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function formatHHMM(ts: number): string {
  return shanghaiTimeFmt.format(new Date(ts));
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToRealm(realmId: string, payload: unknown) {
  const encoded = JSON.stringify(payload);
  for (const p of onlineBySocket.values()) {
    if (p.realmId === realmId && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(encoded);
    }
  }
}

function broadcastToGuild(realmId: string, guildId: number, payload: unknown) {
  const encoded = JSON.stringify(payload);
  const memberIds = new Set(getGuildMemberIds(guildId));
  for (const p of onlineBySocket.values()) {
    if (p.realmId === realmId && memberIds.has(p.characterId) && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(encoded);
    }
  }
}

function broadcastToMap(realmId: string, mapId: string, payload: unknown) {
  const encoded = JSON.stringify(payload);
  for (const p of onlineBySocket.values()) {
    if (p.realmId === realmId && p.mapId === mapId && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(encoded);
    }
  }
}

export function getOnlineCountByRealm(realmId: string): number {
  const uniqueChars = new Set<number>();
  for (const p of onlineBySocket.values()) {
    if (p.realmId === realmId) uniqueChars.add(p.characterId);
  }
  return uniqueChars.size;
}

export function getOnlineCharacterIdsByRealm(realmId: string): Set<number> {
  const ids = new Set<number>();
  for (const p of onlineBySocket.values()) {
    if (p.realmId === realmId) ids.add(p.characterId);
  }
  return ids;
}

function sendToCharacter(realmId: string, characterId: number, payload: unknown) {
  const encoded = JSON.stringify(payload);
  for (const p of onlineBySocket.values()) {
    if (
      p.realmId === realmId &&
      p.characterId === characterId &&
      p.ws.readyState === WebSocket.OPEN
    ) {
      p.ws.send(encoded);
    }
  }
}

export function getMapOnlinePlayers(realmId: string, mapId: string): OnlinePlayerSummary[] {
  const seen = new Map<number, OnlinePlayerSummary>();
  for (const p of onlineBySocket.values()) {
    if (p.realmId === realmId && p.mapId === mapId) {
      seen.set(p.characterId, p.summary);
    }
  }
  return Array.from(seen.values());
}

function kickSockets(predicate: (player: ConnectedPlayer) => boolean, reason: string): number {
  let count = 0;
  for (const [ws, player] of onlineBySocket) {
    if (!predicate(player)) continue;
    sendJson(ws, { type: 'system:kicked', data: { reason } });
    try {
      ws.close(4001, 'kicked');
    } catch {
      ws.terminate();
    }
    count += 1;
  }
  return count;
}

export function kickAccountSessions(accountId: number, reason: string): number {
  return kickSockets((player) => player.accountId === accountId, reason);
}

export function kickCharacterSessions(characterId: number, reason: string): number {
  return kickSockets((player) => player.characterId === characterId, reason);
}

export function broadcastSystemMessage(
  realmId: string,
  content: string,
  channel: ChatChannel = 'shi',
) {
  const now = Date.now();
  const info = db
    .prepare(
      'INSERT INTO chat_messages (realm_id, channel, sender_id, sender_name, is_system, content, created_at) VALUES (?, ?, 0, ?, 1, ?, ?)',
    )
    .run(realmId, channel, '系统公告', content, now);
  const msg: ChatMessage = {
    id: String(info.lastInsertRowid),
    channel,
    senderId: 0,
    senderName: '系统公告',
    isSystem: true,
    content,
    time: formatHHMM(now),
    timestamp: now,
  };
  broadcastToRealm(realmId, { type: 'chat:message', data: msg });
}

export function syncPlayerMap(characterId: number, realmId: string, newMapId: string) {
  const affectedMaps = new Set<string>();
  for (const p of onlineBySocket.values()) {
    if (p.characterId === characterId && p.realmId === realmId) {
      const oldMap = p.mapId;
      p.mapId = newMapId;
      p.summary.mapId = newMapId;
      affectedMaps.add(oldMap);
      affectedMaps.add(newMapId);
    }
  }
  for (const mapId of affectedMaps) {
    broadcastToMap(realmId, mapId, {
      type: 'map:players',
      data: getMapOnlinePlayers(realmId, mapId),
    });
  }
}

function rejectUpgrade(socket: import('node:stream').Duplex, status: number, text: string) {
  socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}

async function authenticateUpgrade(
  req: IncomingMessage,
): Promise<{ auth: AuthPayload; realmId: string } | null> {
  const rawUrl = req.url || '';
  let parsed: URL;
  try {
    parsed = new URL(rawUrl, 'http://localhost');
  } catch {
    return null;
  }

  const realmId = (parsed.searchParams.get('realmId') || 'dingjunshan').trim();

  // Discourse Mini App platform JWT handshake (sole mini_app_token query)
  if (parsed.searchParams.has('mini_app_token')) {
    try {
      const identity = await verifyMappWsUpgrade(req);
      return { auth: resolvePlatformAccount(identity), realmId };
    } catch {
      return null;
    }
  }

  // Standalone Web token handshake
  const localToken = parsed.searchParams.get('token');
  const auth = verifyToken(localToken);
  if (!auth) return null;
  return { auth, realmId };
}

export function attachSocketServer(httpServer: HttpServer) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

  // Clean up dead connections periodically
  const heartbeat = setInterval(() => {
    for (const [ws, player] of onlineBySocket.entries()) {
      if (!player.alive) {
        ws.terminate();
        continue;
      }
      player.alive = false;
      ws.ping();
    }
  }, 30_000);
  heartbeat.unref();

  httpServer.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '').split('?')[0];
    if (pathname !== '/ws') {
      rejectUpgrade(socket, 404, 'Not Found');
      return;
    }

    void (async () => {
      const result = await authenticateUpgrade(req);
      if (!result) {
        rejectUpgrade(socket, 401, 'Unauthorized');
        return;
      }

      const { auth, realmId } = result;
      const account = db
        .prepare('SELECT status, banned_until FROM accounts WHERE id = ?')
        .get(auth.accountId) as { status: string; banned_until: number | null } | undefined;
      if (account && isAccountBanned(account)) {
        rejectUpgrade(socket, 403, 'Account Banned');
        return;
      }
      if (isMaintenanceEnabled() && !auth.isGm) {
        rejectUpgrade(socket, 503, getMaintenanceMessage());
        return;
      }
      const ch = getCharacterByAccountAndRealm(auth.accountId, realmId);
      if (!ch) {
        rejectUpgrade(socket, 403, 'Forbidden');
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        const meta = ROLE_CLASS_META[ch.roleClass];
        const sprite = ch.gender === 'female' ? meta.femaleSprite : meta.maleSprite;
        const player: ConnectedPlayer = {
          ws,
          accountId: auth.accountId,
          characterId: ch.id,
          realmId,
          mapId: ch.mapId,
          alive: true,
          summary: {
            id: ch.id,
            name: ch.name,
            level: ch.level,
            roleClass: ch.roleClass,
            gender: ch.gender,
            mapId: ch.mapId,
            avatarSprite: `${sprite}_h.png`,
          },
        };

        onlineBySocket.set(ws, player);

        ws.on('pong', () => {
          player.alive = true;
        });

        // Send recent chat history (public channels + private whispers + this guild's channel)
        const guildId = getGuildIdForCharacter(ch.id);
        const historyRows = db
          .prepare(
            `SELECT id, channel, sender_id, sender_name, recipient_id, recipient_name, is_system, content, created_at
             FROM chat_messages
             WHERE realm_id = ? AND (
               channel NOT IN ('si', 'pai')
               OR (channel = 'si' AND (sender_id = ? OR recipient_id = ?))
               OR (channel = 'pai' AND guild_id = ?)
             )
             ORDER BY created_at DESC LIMIT 50`,
          )
          .all(realmId, ch.id, ch.id, guildId ?? -1) as unknown as Array<{
          id: number;
          channel: ChatChannel;
          sender_id: number;
          sender_name: string;
          recipient_id: number | null;
          recipient_name: string | null;
          is_system: number;
          content: string;
          created_at: number;
        }>;

        const history: ChatMessage[] = historyRows.reverse().map((r) => ({
          id: String(r.id),
          channel: r.channel,
          senderId: r.sender_id,
          senderName: r.sender_name,
          recipientId: r.recipient_id ?? null,
          recipientName: r.recipient_name ?? null,
          isSystem: Boolean(r.is_system),
          content: r.content,
          time: formatHHMM(r.created_at),
          timestamp: r.created_at,
        }));
        sendJson(ws, { type: 'chat:history', data: history });

        // Broadcast updated map players
        broadcastToMap(realmId, ch.mapId, {
          type: 'map:players',
          data: getMapOnlinePlayers(realmId, ch.mapId),
        });

        ws.on('message', (raw) => {
          player.alive = true;
          let payload: {
            type?: string;
            reqId?: string;
            channel?: ChatChannel;
            content?: string;
            recipientName?: string;
            enemyGroupId?: string;
            randomize?: boolean;
            action?: PlayerBattleCommand['action'];
            targetUid?: string;
            skillId?: string;
            itemId?: string;
            generalCommands?: PlayerBattleCommand['generalCommands'];
          };
          try {
            payload = JSON.parse(raw.toString('utf8')) as typeof payload;
          } catch {
            return;
          }

          if (payload.type === 'ping') {
            sendJson(ws, { type: 'pong' });
            return;
          }

          if (payload.type === 'battle:start' && typeof payload.reqId === 'string') {
            try {
              const existing = getActiveBattle(player.characterId);
              if (existing && existing.status === 'ongoing') {
                sendJson(ws, { type: 'rpc:result', reqId: payload.reqId, ok: true, data: { battle: existing } });
                return;
              }
              const enemyGroupId =
                typeof payload.enemyGroupId === 'string' ? payload.enemyGroupId : 'xuchang_dipi';
              if (isRestrictedBattleGroup(enemyGroupId)) {
                throw new Error('该战斗需从对应活动入口发起');
              }
              const battle = startBattle(player.characterId, enemyGroupId, {
                randomize: payload.randomize === true,
              });
              sendJson(ws, { type: 'rpc:result', reqId: payload.reqId, ok: true, data: { battle } });
            } catch (err) {
              sendJson(ws, {
                type: 'rpc:result',
                reqId: payload.reqId,
                ok: false,
                error: err instanceof Error ? err.message : '进入战斗失败',
              });
            }
            return;
          }

          if (payload.type === 'battle:action' && typeof payload.reqId === 'string') {
            try {
              const res = performBattleAction(player.characterId, {
                action: payload.action ?? 'attack',
                targetUid: payload.targetUid,
                skillId: payload.skillId,
                itemId: payload.itemId,
                generalCommands: payload.generalCommands,
              });
              if (res.worldBroadcast) {
                broadcastSystemMessage(realmId, res.worldBroadcast, 'shi');
              }
              sendJson(ws, {
                type: 'rpc:result',
                reqId: payload.reqId,
                ok: true,
                data: { battle: res.battle, character: res.character },
              });
            } catch (err) {
              sendJson(ws, {
                type: 'rpc:result',
                reqId: payload.reqId,
                ok: false,
                error: err instanceof Error ? err.message : '指令执行失败',
              });
            }
            return;
          }

          if (payload.type === 'chat:send') {
            const content = String(payload.content ?? '').trim().slice(0, 120);
            if (!content) return;
            const channel: ChatChannel = ['qu', 'pai', 'shang', 'shi', 'si'].includes(
              payload.channel as ChatChannel,
            )
              ? (payload.channel as ChatChannel)
              : 'qu';
            const now = Date.now();

            if (channel === 'si') {
              const targetName = String(payload.recipientName ?? '').trim();
              if (!targetName) return;
              const rec = db
                .prepare('SELECT id, name FROM characters WHERE realm_id = ? AND name = ?')
                .get(realmId, targetName) as { id: number; name: string } | undefined;
              if (!rec) {
                sendJson(ws, {
                  type: 'chat:message',
                  data: {
                    id: `err_${now}`,
                    channel: 'si',
                    senderId: 0,
                    senderName: '系统提示',
                    isSystem: true,
                    content: `未找到玩家【${targetName}】，无法发送私聊。`,
                    time: formatHHMM(now),
                    timestamp: now,
                  } satisfies ChatMessage,
                });
                return;
              }
              const info = db
                .prepare(
                  `INSERT INTO chat_messages (realm_id, channel, sender_id, sender_name, recipient_id, recipient_name, is_system, content, created_at)
                   VALUES (?, 'si', ?, ?, ?, ?, 0, ?, ?)`,
                )
                .run(realmId, ch.id, ch.name, rec.id, rec.name, content, now);
              const msg: ChatMessage = {
                id: String(info.lastInsertRowid),
                channel: 'si',
                senderId: ch.id,
                senderName: ch.name,
                recipientId: rec.id,
                recipientName: rec.name,
                content,
                time: formatHHMM(now),
                timestamp: now,
              };
              sendToCharacter(realmId, ch.id, { type: 'chat:message', data: msg });
              if (rec.id !== ch.id) {
                sendToCharacter(realmId, rec.id, { type: 'chat:message', data: msg });
              }
              return;
            }

            if (channel === 'pai') {
              const memberGuildId = getGuildIdForCharacter(ch.id);
              if (!memberGuildId) {
                sendJson(ws, {
                  type: 'chat:message',
                  data: {
                    id: `err_${now}`,
                    channel: 'pai',
                    senderId: 0,
                    senderName: '系统提示',
                    isSystem: true,
                    content: '你还没有加入帮派，无法发送帮派频道消息。',
                    time: formatHHMM(now),
                    timestamp: now,
                  } satisfies ChatMessage,
                });
                return;
              }
              const info = db
                .prepare(
                  `INSERT INTO chat_messages (realm_id, channel, sender_id, sender_name, is_system, content, created_at, guild_id)
                   VALUES (?, 'pai', ?, ?, 0, ?, ?, ?)`,
                )
                .run(realmId, ch.id, ch.name, content, now, memberGuildId);
              const msg: ChatMessage = {
                id: String(info.lastInsertRowid),
                channel: 'pai',
                senderId: ch.id,
                senderName: ch.name,
                content,
                time: formatHHMM(now),
                timestamp: now,
              };
              broadcastToGuild(realmId, memberGuildId, { type: 'chat:message', data: msg });
              return;
            }

            const info = db
              .prepare(
                `INSERT INTO chat_messages (realm_id, channel, sender_id, sender_name, is_system, content, created_at)
                 VALUES (?, ?, ?, ?, 0, ?, ?)`,
              )
              .run(realmId, channel, ch.id, ch.name, content, now);

            const msg: ChatMessage = {
              id: String(info.lastInsertRowid),
              channel,
              senderId: ch.id,
              senderName: ch.name,
              content,
              time: formatHHMM(now),
              timestamp: now,
            };
            broadcastToRealm(realmId, { type: 'chat:message', data: msg });
          }
        });

        ws.on('close', () => {
          const existing = onlineBySocket.get(ws);
          if (existing) {
            onlineBySocket.delete(ws);
            broadcastToMap(existing.realmId, existing.mapId, {
              type: 'map:players',
              data: getMapOnlinePlayers(existing.realmId, existing.mapId),
            });
          }
        });
      });
    })();
  });

  return wss;
}
