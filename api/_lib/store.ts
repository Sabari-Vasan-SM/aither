export interface StoredPeer {
  peerId: string;
  alias: string;
  os: string;
  browser: string;
  deviceType: 'desktop' | 'tablet' | 'mobile';
  publicKeyFingerprint: string;
  acceptingTransfers: boolean;
  capabilities: {
    fsAccess: boolean;
    opfs: boolean;
  };
  lastSeen: number;
}

export interface StoredSignal {
  id: string;
  fromPeerId: string;
  toPeerId: string;
  kind: 'offer' | 'answer' | 'ice' | 'nudge';
  payload: unknown;
  createdAt: number;
}

export interface SignalStore {
  readonly mode: 'kv' | 'memory';
  upsertPeer(networkId: string, peer: StoredPeer): Promise<void>;
  touchPeer(networkId: string, peerId: string): Promise<boolean>;
  removePeer(networkId: string, peerId: string): Promise<void>;
  listPeers(networkId: string, excludePeerId?: string): Promise<StoredPeer[]>;
  pushSignal(networkId: string, signal: StoredSignal): Promise<void>;
  drainSignals(networkId: string, peerId: string): Promise<StoredSignal[]>;
}

const PEER_TTL_MS = 25_000;
const SIGNAL_TTL_MS = 45_000;
const MAX_PEERS_PER_ROOM = 80;
const MAX_SIGNALS_PER_INBOX = 64;

interface MemoryState {
  rooms: Map<string, Map<string, StoredPeer>>;
  inboxes: Map<string, StoredSignal[]>;
}

declare global {
  var __aitherMemoryStoreState: MemoryState | undefined;
}

function getMemoryState(): MemoryState {
  if (!globalThis.__aitherMemoryStoreState) {
    globalThis.__aitherMemoryStoreState = {
      rooms: new Map(),
      inboxes: new Map(),
    };
  }
  return globalThis.__aitherMemoryStoreState;
}

class MemorySignalStore implements SignalStore {
  readonly mode = 'memory' as const;

  private pruneRoom(networkId: string): Map<string, StoredPeer> {
    const state = getMemoryState();
    let room = state.rooms.get(networkId);
    if (!room) {
      room = new Map();
      state.rooms.set(networkId, room);
      return room;
    }

    const cutoff = Date.now() - PEER_TTL_MS;
    for (const [id, peer] of room.entries()) {
      if (peer.lastSeen < cutoff) {
        room.delete(id);
      }
    }
    return room;
  }

  async upsertPeer(networkId: string, peer: StoredPeer): Promise<void> {
    const room = this.pruneRoom(networkId);
    if (!room.has(peer.peerId) && room.size >= MAX_PEERS_PER_ROOM) {
      // Evict oldest peer if room is saturated
      let oldestId: string | null = null;
      let oldestSeen = Infinity;
      for (const [id, existing] of room.entries()) {
        if (existing.lastSeen < oldestSeen) {
          oldestSeen = existing.lastSeen;
          oldestId = id;
        }
      }
      if (oldestId) room.delete(oldestId);
    }
    room.set(peer.peerId, { ...peer, lastSeen: Date.now() });
  }

  async touchPeer(networkId: string, peerId: string): Promise<boolean> {
    const room = this.pruneRoom(networkId);
    const existing = room.get(peerId);
    if (!existing) return false;
    existing.lastSeen = Date.now();
    return true;
  }

  async removePeer(networkId: string, peerId: string): Promise<void> {
    const state = getMemoryState();
    const room = state.rooms.get(networkId);
    if (room) {
      room.delete(peerId);
      if (room.size === 0) state.rooms.delete(networkId);
    }
    state.inboxes.delete(`${networkId}:${peerId}`);
  }

  async listPeers(networkId: string, excludePeerId?: string): Promise<StoredPeer[]> {
    const room = this.pruneRoom(networkId);
    const peers: StoredPeer[] = [];
    for (const peer of room.values()) {
      if (excludePeerId && peer.peerId === excludePeerId) continue;
      peers.push(peer);
    }
    peers.sort((a, b) => a.alias.localeCompare(b.alias));
    return peers;
  }

  async pushSignal(networkId: string, signal: StoredSignal): Promise<void> {
    const state = getMemoryState();
    const inboxKey = `${networkId}:${signal.toPeerId}`;
    const cutoff = Date.now() - SIGNAL_TTL_MS;
    const queue = (state.inboxes.get(inboxKey) ?? []).filter((m) => m.createdAt >= cutoff);
    if (queue.length >= MAX_SIGNALS_PER_INBOX) {
      queue.shift();
    }
    queue.push(signal);
    state.inboxes.set(inboxKey, queue);
  }

  async drainSignals(networkId: string, peerId: string): Promise<StoredSignal[]> {
    const state = getMemoryState();
    const inboxKey = `${networkId}:${peerId}`;
    const cutoff = Date.now() - SIGNAL_TTL_MS;
    const queue = (state.inboxes.get(inboxKey) ?? []).filter((m) => m.createdAt >= cutoff);
    state.inboxes.delete(inboxKey);
    return queue;
  }
}

interface UpstashPipelineResult {
  result?: unknown;
  error?: string;
}

class KvSignalStore implements SignalStore {
  readonly mode = 'kv' as const;
  private readonly url: string;
  private readonly token: string;

  constructor(url: string, token: string) {
    this.url = url.replace(/\/+$/, '');
    this.token = token;
  }

  private async pipeline(commands: Array<Array<string | number>>): Promise<UpstashPipelineResult[]> {
    const res = await fetch(`${this.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(commands),
    });
    if (!res.ok) {
      throw new Error(`KV pipeline failed with status ${res.status}`);
    }
    return (await res.json()) as UpstashPipelineResult[];
  }

  private roomKey(networkId: string): string {
    return `aither:peers:${networkId}`;
  }

  private inboxKey(networkId: string, peerId: string): string {
    return `aither:inbox:${networkId}:${peerId}`;
  }

  async upsertPeer(networkId: string, peer: StoredPeer): Promise<void> {
    const key = this.roomKey(networkId);
    const updated: StoredPeer = { ...peer, lastSeen: Date.now() };
    await this.pipeline([
      ['HSET', key, peer.peerId, JSON.stringify(updated)],
      ['EXPIRE', key, 60],
    ]);
  }

  async touchPeer(networkId: string, peerId: string): Promise<boolean> {
    const key = this.roomKey(networkId);
    const [entry] = await this.pipeline([['HGET', key, peerId]]);
    if (typeof entry?.result !== 'string') return false;
    try {
      const peer = JSON.parse(entry.result) as StoredPeer;
      peer.lastSeen = Date.now();
      await this.pipeline([
        ['HSET', key, peerId, JSON.stringify(peer)],
        ['EXPIRE', key, 60],
      ]);
      return true;
    } catch {
      return false;
    }
  }

  async removePeer(networkId: string, peerId: string): Promise<void> {
    await this.pipeline([
      ['HDEL', this.roomKey(networkId), peerId],
      ['DEL', this.inboxKey(networkId, peerId)],
    ]);
  }

  async listPeers(networkId: string, excludePeerId?: string): Promise<StoredPeer[]> {
    const key = this.roomKey(networkId);
    const [res] = await this.pipeline([['HGETALL', key]]);
    const raw = res?.result;
    const cutoff = Date.now() - PEER_TTL_MS;
    const peers: StoredPeer[] = [];
    const staleIds: string[] = [];

    if (Array.isArray(raw)) {
      for (let i = 0; i < raw.length; i += 2) {
        const id = String(raw[i]);
        const val = String(raw[i + 1] ?? '');
        try {
          const parsed = JSON.parse(val) as StoredPeer;
          if (parsed.lastSeen < cutoff) {
            staleIds.push(id);
          } else if (!excludePeerId || parsed.peerId !== excludePeerId) {
            peers.push(parsed);
          }
        } catch {
          staleIds.push(id);
        }
      }
    } else if (raw && typeof raw === 'object') {
      for (const [id, val] of Object.entries(raw as Record<string, string>)) {
        try {
          const parsed = JSON.parse(val) as StoredPeer;
          if (parsed.lastSeen < cutoff) {
            staleIds.push(id);
          } else if (!excludePeerId || parsed.peerId !== excludePeerId) {
            peers.push(parsed);
          }
        } catch {
          staleIds.push(id);
        }
      }
    }

    if (staleIds.length > 0) {
      await this.pipeline([['HDEL', key, ...staleIds]]);
    }

    peers.sort((a, b) => a.alias.localeCompare(b.alias));
    return peers;
  }

  async pushSignal(networkId: string, signal: StoredSignal): Promise<void> {
    const key = this.inboxKey(networkId, signal.toPeerId);
    await this.pipeline([
      ['RPUSH', key, JSON.stringify(signal)],
      ['LTRIM', key, -MAX_SIGNALS_PER_INBOX, -1],
      ['EXPIRE', key, 45],
    ]);
  }

  async drainSignals(networkId: string, peerId: string): Promise<StoredSignal[]> {
    const key = this.inboxKey(networkId, peerId);
    const [rangeRes] = await this.pipeline([
      ['LRANGE', key, 0, -1],
      ['DEL', key],
    ]);
    const items = Array.isArray(rangeRes?.result) ? (rangeRes.result as string[]) : [];
    const cutoff = Date.now() - SIGNAL_TTL_MS;
    const signals: StoredSignal[] = [];

    for (const item of items) {
      try {
        const parsed = JSON.parse(item) as StoredSignal;
        if (parsed.createdAt >= cutoff) {
          signals.push(parsed);
        }
      } catch {
        // Ignore malformed signal entries
      }
    }
    return signals;
  }
}

export function getSignalStore(): SignalStore {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    return new KvSignalStore(url, token);
  }
  return new MemorySignalStore();
}
