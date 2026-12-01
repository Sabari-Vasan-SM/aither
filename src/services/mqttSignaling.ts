import type { NetworkStatus, PeerInfo, SignalEnvelope } from '../types/protocol';

const MQTT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

const PEER_TTL_MS = 24_000;
const HEARTBEAT_MS = 8_000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encodeUtf8String(value: string): Uint8Array {
  const utf8 = encoder.encode(value);
  const out = new Uint8Array(2 + utf8.length);
  out[0] = (utf8.length >> 8) & 0xff;
  out[1] = utf8.length & 0xff;
  out.set(utf8, 2);
  return out;
}

function encodeRemainingLength(length: number): number[] {
  const bytes: number[] = [];
  let n = length;
  do {
    let digit = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) digit |= 0x80;
    bytes.push(digit);
  } while (n > 0);
  return bytes;
}

function decodeRemainingLength(
  buf: Uint8Array,
  offset: number,
): { value: number; bytesUsed: number } | null {
  let multiplier = 1;
  let value = 0;
  let idx = offset;
  while (idx < buf.length) {
    const encoded = buf[idx++]!;
    value += (encoded & 127) * multiplier;
    if ((encoded & 128) === 0) {
      return { value, bytesUsed: idx - offset };
    }
    multiplier *= 128;
    if (multiplier > 128 * 128 * 128) {
      throw new Error('Malformed MQTT remaining length');
    }
  }
  return null;
}

function concatBytes(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((sum, p) => sum + p.byteLength, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let pos = 0;
  for (const part of parts) {
    out.set(part, pos);
    pos += part.byteLength;
  }
  return out;
}

export function encodeMqttConnect(clientId: string, keepAliveSec = 45): Uint8Array {
  const varHeader = new Uint8Array([
    0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, // "MQTT"
    0x04, // Protocol Level 4 (MQTT 3.1.1)
    0x02, // Clean Session
    (keepAliveSec >> 8) & 0xff,
    keepAliveSec & 0xff,
  ]);
  const payload = encodeUtf8String(clientId);
  const remLen = encodeRemainingLength(varHeader.length + payload.length);
  return concatBytes([new Uint8Array([0x10, ...remLen]), varHeader, payload]);
}

export function encodeMqttSubscribe(packetId: number, topics: string[]): Uint8Array {
  const varHeader = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
  const topicParts = topics.flatMap((topic) => [
    encodeUtf8String(topic),
    new Uint8Array([0x00]), // QoS 0
  ]);
  const body = concatBytes([varHeader, ...topicParts]);
  const remLen = encodeRemainingLength(body.length);
  return concatBytes([new Uint8Array([0x82, ...remLen]), body]);
}

export function encodeMqttPublish(topic: string, payload: Uint8Array): Uint8Array {
  const topicBytes = encodeUtf8String(topic);
  const remLen = encodeRemainingLength(topicBytes.length + payload.length);
  return concatBytes([new Uint8Array([0x30, ...remLen]), topicBytes, payload]);
}

export type ParsedMqttPacket =
  | { type: 'connack'; returnCode: number }
  | { type: 'suback'; packetId: number }
  | { type: 'pingresp' }
  | { type: 'publish'; topic: string; payload: Uint8Array }
  | { type: 'other'; packetType: number };

export function parseMqttPackets(buffer: Uint8Array): {
  packets: ParsedMqttPacket[];
  consumed: number;
} {
  const packets: ParsedMqttPacket[] = [];
  let offset = 0;

  while (offset + 2 <= buffer.length) {
    const header = buffer[offset]!;
    const packetType = (header >> 4) & 0x0f;
    const qos = (header >> 1) & 0x03;
    const rem = decodeRemainingLength(buffer, offset + 1);
    if (!rem) break;

    const frameStart = offset + 1 + rem.bytesUsed;
    const frameEnd = frameStart + rem.value;
    if (frameEnd > buffer.length) break;

    if (packetType === 2 && rem.value >= 2) {
      packets.push({ type: 'connack', returnCode: buffer[frameStart + 1]! });
    } else if (packetType === 9 && rem.value >= 2) {
      packets.push({
        type: 'suback',
        packetId: (buffer[frameStart]! << 8) | buffer[frameStart + 1]!,
      });
    } else if (packetType === 13) {
      packets.push({ type: 'pingresp' });
    } else if (packetType === 3 && rem.value >= 2) {
      const topicLen = (buffer[frameStart]! << 8) | buffer[frameStart + 1]!;
      const topicStart = frameStart + 2;
      const topicEnd = topicStart + topicLen;
      if (topicEnd <= frameEnd) {
        const topic = decoder.decode(buffer.subarray(topicStart, topicEnd));
        const payloadStart = qos > 0 ? topicEnd + 2 : topicEnd;
        const payload = buffer.subarray(Math.min(payloadStart, frameEnd), frameEnd);
        packets.push({ type: 'publish', topic, payload: new Uint8Array(payload) });
      }
    } else {
      packets.push({ type: 'other', packetType });
    }

    offset = frameEnd;
  }

  return { packets, consumed: offset };
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]!);
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function deriveRoomAesKey(networkId: string): Promise<CryptoKey | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const seed = encoder.encode(`aither-mqtt-e2ee-v2:${networkId}`);
  const digest = await crypto.subtle.digest('SHA-256', seed);
  return crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, [
    'encrypt',
    'decrypt',
  ]);
}

async function encryptPayload(key: CryptoKey, data: unknown): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = encoder.encode(JSON.stringify(data));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
  return encoder.encode(
    JSON.stringify({
      v: 2,
      iv: bytesToBase64(iv),
      ct: bytesToBase64(new Uint8Array(cipher)),
    }),
  );
}

async function decryptPayload(key: CryptoKey, raw: Uint8Array): Promise<unknown> {
  const envelope = JSON.parse(decoder.decode(raw)) as {
    v?: number;
    iv?: string;
    ct?: string;
  };
  if (envelope.v !== 2 || typeof envelope.iv !== 'string' || typeof envelope.ct !== 'string') {
    throw new Error('Invalid encrypted envelope');
  }
  const ivBytes = base64ToBytes(envelope.iv);
  const ctBytes = base64ToBytes(envelope.ct);
  const ivCopy = new Uint8Array(ivBytes.byteLength);
  ivCopy.set(ivBytes);
  const ctCopy = new Uint8Array(ctBytes.byteLength);
  ctCopy.set(ctBytes);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ivCopy },
    key,
    ctCopy,
  );
  return JSON.parse(decoder.decode(plain));
}

export interface MqttSignalingCallbacks {
  onPeersUpdated: (peers: PeerInfo[]) => void;
  onNetworkStatus: (status: NetworkStatus) => void;
  onSignal: (signal: SignalEnvelope) => void;
}

export class MqttE2eeSignaling {
  private peerProfile: PeerInfo;
  private networkId: string;
  private ipFamily: 'ipv4' | 'ipv6' | 'local';
  private hasCustomRoom: boolean;
  private callbacks: MqttSignalingCallbacks;

  private ws: WebSocket | null = null;
  private aesKey: CryptoKey | null = null;
  private running = false;
  private connected = false;
  private brokerIdx = 0;
  private packetId = 1;
  private rxBuffer: Uint8Array = new Uint8Array(new ArrayBuffer(0));
  private peers = new Map<string, PeerInfo>();
  private seenIds = new Set<string>();
  private lastHelloReplyAt = 0;

  private heartbeatTimer: number | null = null;
  private pruneTimer: number | null = null;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;

  constructor(
    peerProfile: PeerInfo,
    scope: { networkId: string; ipFamily: 'ipv4' | 'ipv6' | 'local'; hasCustomRoom: boolean },
    callbacks: MqttSignalingCallbacks,
  ) {
    this.peerProfile = peerProfile;
    this.networkId = scope.networkId;
    this.ipFamily = scope.ipFamily;
    this.hasCustomRoom = scope.hasCustomRoom;
    this.callbacks = callbacks;
  }

  private get presenceTopic(): string {
    return `aither/v2/${this.networkId}/presence`;
  }

  private signalTopic(targetPeerId: string): string {
    return `aither/v2/${this.networkId}/sig/${targetPeerId}`;
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.aesKey = await deriveRoomAesKey(this.networkId);
    if (!this.aesKey) {
      this.emitStatus(false, 'HTTPS Secure Context required for encrypted discovery.');
      return;
    }
    this.connectToBroker();
    this.pruneTimer = window.setInterval(() => this.prunePeers(), 5_000);
  }

  stop(): void {
    this.running = false;
    this.connected = false;
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.aesKey) {
      void this.publishPresence('leave');
      try {
        this.ws.send(new Uint8Array([0xe0, 0x00])); // MQTT DISCONNECT
      } catch {
        // Ignore
      }
    }
    this.clearTimers();
    try {
      this.ws?.close();
    } catch {
      // Ignore
    }
    this.ws = null;
  }

  async updatePeerAndNetwork(
    peer: PeerInfo,
    scope: { networkId: string; ipFamily: 'ipv4' | 'ipv6' | 'local'; hasCustomRoom: boolean },
  ): Promise<void> {
    const networkChanged = scope.networkId !== this.networkId;
    if (networkChanged && this.ws?.readyState === WebSocket.OPEN) {
      await this.publishPresence('leave');
    }
    this.peerProfile = peer;
    this.networkId = scope.networkId;
    this.ipFamily = scope.ipFamily;
    this.hasCustomRoom = scope.hasCustomRoom;

    if (networkChanged) {
      this.peers.clear();
      this.callbacks.onPeersUpdated([]);
      this.aesKey = await deriveRoomAesKey(this.networkId);
      this.reconnectNow();
    } else {
      await this.publishPresence('hello');
    }
  }

  async refreshNow(): Promise<void> {
    await this.publishPresence('hello');
  }

  async sendSignal(
    toPeerId: string,
    kind: SignalEnvelope['kind'],
    payload: unknown,
  ): Promise<void> {
    if (!this.aesKey) throw new Error('Encryption key unavailable');
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.connected) {
      throw new Error('Signaling socket reconnecting — please retry in a moment.');
    }
    const envelope: SignalEnvelope = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      fromPeerId: this.peerProfile.peerId,
      toPeerId,
      kind,
      payload,
      createdAt: Date.now(),
    };
    const encrypted = await encryptPayload(this.aesKey, envelope);
    this.ws.send(encodeMqttPublish(this.signalTopic(toPeerId), encrypted));
  }

  private emitStatus(connected: boolean, error?: string): void {
    this.callbacks.onNetworkStatus({
      networkId: this.networkId,
      ipFamily: this.ipFamily,
      isLocalDev: false,
      hasCustomRoom: this.hasCustomRoom,
      storageMode: 'wss-e2ee',
      connected,
      error,
    });
  }

  private clearTimers(): void {
    if (this.heartbeatTimer !== null) window.clearInterval(this.heartbeatTimer);
    if (this.pruneTimer !== null) window.clearInterval(this.pruneTimer);
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    this.heartbeatTimer = null;
    this.pruneTimer = null;
    this.pingTimer = null;
    this.reconnectTimer = null;
  }

  private reconnectNow(): void {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.connected = false;
    if (this.running) this.connectToBroker();
  }

  private connectToBroker(): void {
    if (!this.running) return;
    const brokerUrl = MQTT_BROKERS[this.brokerIdx % MQTT_BROKERS.length]!;
    this.rxBuffer = new Uint8Array(0);
    this.connected = false;

    const ws = new WebSocket(brokerUrl, 'mqtt');
    ws.binaryType = 'arraybuffer';
    this.ws = ws;

    const openTimeout = window.setTimeout(() => {
      if (ws.readyState !== WebSocket.OPEN) {
        try {
          ws.close();
        } catch {
          // Ignore
        }
      }
    }, 4_500);

    ws.onopen = () => {
      window.clearTimeout(openTimeout);
      if (!this.running || this.ws !== ws) return;
      const clientId = `as_${this.peerProfile.peerId.slice(0, 14)}_${Math.random().toString(36).slice(2, 6)}`;
      ws.send(encodeMqttConnect(clientId, 45));
    };

    ws.onmessage = (event) => {
      if (!this.running || this.ws !== ws) return;
      const chunk =
        event.data instanceof ArrayBuffer
          ? new Uint8Array(event.data)
          : encoder.encode(String(event.data));
      this.rxBuffer = concatBytes([this.rxBuffer, chunk]);
      const { packets, consumed } = parseMqttPackets(this.rxBuffer);
      if (consumed > 0) {
        const remaining = new Uint8Array(new ArrayBuffer(this.rxBuffer.byteLength - consumed));
        remaining.set(this.rxBuffer.subarray(consumed));
        this.rxBuffer = remaining;
      }

      for (const pkt of packets) {
        if (pkt.type === 'connack') {
          if (pkt.returnCode === 0) {
            this.connected = true;
            ws.send(
              encodeMqttSubscribe(this.packetId++, [
                this.presenceTopic,
                this.signalTopic(this.peerProfile.peerId),
              ]),
            );
            this.emitStatus(true);
            void this.publishPresence('hello');
            if (this.heartbeatTimer !== null) window.clearInterval(this.heartbeatTimer);
            this.heartbeatTimer = window.setInterval(() => {
              void this.publishPresence('hello');
            }, HEARTBEAT_MS);
            if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
            this.pingTimer = window.setInterval(() => {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(new Uint8Array([0xc0, 0x00])); // PINGREQ
              }
            }, 25_000);
          } else {
            ws.close();
          }
        } else if (pkt.type === 'publish') {
          void this.handleIncomingPublish(pkt.topic, pkt.payload);
        }
      }
    };

    ws.onerror = () => {
      window.clearTimeout(openTimeout);
    };

    ws.onclose = () => {
      window.clearTimeout(openTimeout);
      if (this.ws !== ws) return;
      this.connected = false;
      if (this.heartbeatTimer !== null) {
        window.clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
      if (this.pingTimer !== null) {
        window.clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
      if (!this.running) return;
      this.emitStatus(false, 'Reconnecting discovery relay...');
      this.brokerIdx += 1;
      this.reconnectTimer = window.setTimeout(() => this.connectToBroker(), 900);
    };
  }

  private async publishPresence(kind: 'hello' | 'leave'): Promise<void> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.connected || !this.aesKey) {
      return;
    }
    try {
      const encrypted = await encryptPayload(this.aesKey, {
        kind,
        peer: this.peerProfile,
        ts: Date.now(),
      });
      this.ws.send(encodeMqttPublish(this.presenceTopic, encrypted));
    } catch {
      // Ignore transient publish failures
    }
  }

  private async handleIncomingPublish(topic: string, rawPayload: Uint8Array): Promise<void> {
    if (!this.aesKey) return;
    let decoded: unknown;
    try {
      decoded = await decryptPayload(this.aesKey, rawPayload);
    } catch {
      return;
    }

    if (topic === this.presenceTopic) {
      const msg = decoded as { kind?: string; peer?: PeerInfo };
      const peer = msg.peer;
      if (!peer || !peer.peerId || peer.peerId === this.peerProfile.peerId) return;

      if (msg.kind === 'leave') {
        if (this.peers.delete(peer.peerId)) {
          this.emitPeerList();
        }
        return;
      }

      if (msg.kind === 'hello') {
        const isNew = !this.peers.has(peer.peerId);
        this.peers.set(peer.peerId, { ...peer, lastSeen: Date.now() });
        this.emitPeerList();

        // Reply immediately when a new peer joins so both see each other in <100ms
        if (isNew && Date.now() - this.lastHelloReplyAt > 1200) {
          this.lastHelloReplyAt = Date.now();
          void this.publishPresence('hello');
        }
      }
      return;
    }

    if (topic === this.signalTopic(this.peerProfile.peerId)) {
      const sig = decoded as SignalEnvelope;
      if (!sig || !sig.id || sig.toPeerId !== this.peerProfile.peerId) return;
      if (this.seenIds.has(sig.id)) return;
      this.seenIds.add(sig.id);
      if (this.seenIds.size > 500) {
        const oldest = this.seenIds.values().next().value;
        if (oldest) this.seenIds.delete(oldest);
      }
      this.callbacks.onSignal(sig);
    }
  }

  private prunePeers(): void {
    const cutoff = Date.now() - PEER_TTL_MS;
    let changed = false;
    for (const [id, peer] of this.peers.entries()) {
      if ((peer.lastSeen ?? 0) < cutoff) {
        this.peers.delete(id);
        changed = true;
      }
    }
    if (changed) this.emitPeerList();
  }

  private emitPeerList(): void {
    const list = Array.from(this.peers.values()).sort((a, b) =>
      a.alias.localeCompare(b.alias),
    );
    this.callbacks.onPeersUpdated(list);
  }
}
