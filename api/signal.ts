import { computeNetworkScope } from './_lib/network.js';
import { getSignalStore, type StoredPeer, type StoredSignal } from './_lib/store.js';

const MAX_BODY_BYTES = 65_536;
const ALLOWED_SIGNAL_KINDS = new Set(['offer', 'answer', 'ice', 'ice-batch', 'ack', 'nudge']);

function cleanShortText(value: unknown, maxLen: number, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function isValidPeerId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(value);
}

function jsonNoStore(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store, max-age=0',
    },
  });
}

export async function GET(): Promise<Response> {
  const store = getSignalStore();
  return jsonNoStore({
    ok: true,
    storageMode: store.mode,
  });
}

export async function POST(request: Request): Promise<Response> {
  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (contentLength > MAX_BODY_BYTES) {
    return jsonNoStore({ ok: false, error: 'Payload too large' }, 413);
  }

  let rawText = '';
  try {
    rawText = await request.text();
  } catch {
    return jsonNoStore({ ok: false, error: 'Failed to read body' }, 400);
  }

  if (rawText.length > MAX_BODY_BYTES) {
    return jsonNoStore({ ok: false, error: 'Payload too large' }, 413);
  }

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return jsonNoStore({ ok: false, error: 'Invalid JSON payload' }, 400);
  }

  const action = typeof body.action === 'string' ? body.action : '';
  const roomCode = typeof body.roomCode === 'string' ? body.roomCode : null;
  const peerId = body.peerId;

  if (!isValidPeerId(peerId)) {
    return jsonNoStore({ ok: false, error: 'Invalid peerId' }, 400);
  }

  const scope = await computeNetworkScope(request, roomCode);
  const store = getSignalStore();

  if (action === 'register') {
    const rawPeer = (body.peer ?? {}) as Record<string, unknown>;
    const rawCaps = (rawPeer.capabilities ?? {}) as Record<string, unknown>;
    const deviceType =
      rawPeer.deviceType === 'mobile' || rawPeer.deviceType === 'tablet'
        ? rawPeer.deviceType
        : 'desktop';

    const peer: StoredPeer = {
      peerId,
      alias: cleanShortText(rawPeer.alias, 36, 'Unnamed Device'),
      os: cleanShortText(rawPeer.os, 28, 'Unknown OS'),
      browser: cleanShortText(rawPeer.browser, 28, 'Browser'),
      deviceType,
      publicKeyFingerprint: cleanShortText(rawPeer.publicKeyFingerprint, 32, ''),
      acceptingTransfers: rawPeer.acceptingTransfers !== false,
      capabilities: {
        fsAccess: Boolean(rawCaps.fsAccess),
        opfs: Boolean(rawCaps.opfs),
      },
      lastSeen: Date.now(),
    };

    await store.upsertPeer(scope.networkId, peer);
    const [peers, signals] = await Promise.all([
      store.listPeers(scope.networkId, peerId),
      store.drainSignals(scope.networkId, peerId),
    ]);

    return jsonNoStore({
      ok: true,
      networkId: scope.networkId,
      ipFamily: scope.ipFamily,
      isLocalDev: scope.isLocalDev,
      hasCustomRoom: scope.hasCustomRoom,
      storageMode: store.mode,
      peers,
      signals,
    });
  }

  if (action === 'poll') {
    const registered = await store.touchPeer(scope.networkId, peerId);
    const [peers, signals] = await Promise.all([
      store.listPeers(scope.networkId, peerId),
      store.drainSignals(scope.networkId, peerId),
    ]);

    return jsonNoStore({
      ok: true,
      registered,
      networkId: scope.networkId,
      ipFamily: scope.ipFamily,
      isLocalDev: scope.isLocalDev,
      hasCustomRoom: scope.hasCustomRoom,
      storageMode: store.mode,
      peers,
      signals,
    });
  }

  if (action === 'signal') {
    const toPeerId = body.toPeerId;
    const kind = typeof body.kind === 'string' ? body.kind : '';
    if (!isValidPeerId(toPeerId) || !ALLOWED_SIGNAL_KINDS.has(kind)) {
      return jsonNoStore({ ok: false, error: 'Invalid signal target or kind' }, 400);
    }

    const signal: StoredSignal = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      fromPeerId: peerId,
      toPeerId,
      kind: kind as StoredSignal['kind'],
      payload: body.payload ?? null,
      createdAt: Date.now(),
    };

    await store.pushSignal(scope.networkId, signal);
    return jsonNoStore({ ok: true, storageMode: store.mode });
  }

  if (action === 'leave') {
    await store.removePeer(scope.networkId, peerId);
    return jsonNoStore({ ok: true });
  }

  return jsonNoStore({ ok: false, error: 'Unsupported action' }, 400);
}
