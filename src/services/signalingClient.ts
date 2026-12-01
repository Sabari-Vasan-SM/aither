import type { NetworkStatus, PeerInfo, SignalEnvelope } from '../types/protocol';
import { MqttE2eeSignaling } from './mqttSignaling';

export interface SignalingClientCallbacks {
  onPeersUpdated: (peers: PeerInfo[]) => void;
  onNetworkStatus: (status: NetworkStatus) => void;
  onSignal: (signal: SignalEnvelope) => void;
}

export class SignalingClient {
  private peerProfile: PeerInfo;
  private roomCode: string;
  private callbacks: SignalingClientCallbacks;
  private timerId: number | null = null;
  private running = false;
  private inFlight = false;
  private boostUntil = 0;
  private seenIds = new Set<string>();
  private mqttTransport: MqttE2eeSignaling | null = null;
  private lastStatus: NetworkStatus = {
    networkId: '',
    ipFamily: 'local',
    isLocalDev: false,
    hasCustomRoom: false,
    storageMode: 'memory',
    connected: false,
  };

  constructor(
    localPeer: PeerInfo,
    roomCode: string,
    callbacks: SignalingClientCallbacks,
  ) {
    this.peerProfile = localPeer;
    this.roomCode = roomCode;
    this.callbacks = callbacks;
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;

    const scope = await this.fetchNetworkScope();
    if (!this.running) return;

    // On live Vercel without KV/Redis, use zero-config E2EE WSS pub/sub so signaling never splits across Lambdas
    if (scope && scope.storageMode === 'memory' && !scope.isLocalDev) {
      this.mqttTransport = new MqttE2eeSignaling(
        this.peerProfile,
        scope,
        this.callbacks,
      );
      await this.mqttTransport.start();
      return;
    }

    await this.register();
    this.scheduleNext(this.computeInterval());
  }

  stop(): void {
    this.running = false;
    if (this.mqttTransport) {
      this.mqttTransport.stop();
      this.mqttTransport = null;
      return;
    }
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    this.sendLeaveBeacon();
  }

  async refreshNow(): Promise<void> {
    if (!this.running) return;
    if (this.mqttTransport) {
      await this.mqttTransport.refreshNow();
      return;
    }
    if (this.inFlight) return;
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    await this.poll();
    if (this.running) {
      this.scheduleNext(this.computeInterval());
    }
  }

  async updatePeerAndRoom(peer: PeerInfo, roomCode: string): Promise<void> {
    const roomChanged = roomCode !== this.roomCode;
    this.peerProfile = peer;
    this.roomCode = roomCode;

    if (this.mqttTransport) {
      const scope = roomChanged ? await this.fetchNetworkScope() : null;
      await this.mqttTransport.updatePeerAndNetwork(
        peer,
        scope ?? {
          networkId: this.lastStatus.networkId,
          ipFamily: this.lastStatus.ipFamily,
          hasCustomRoom: Boolean(roomCode),
        },
      );
      return;
    }

    if (roomChanged) {
      this.sendLeaveBeacon();
    }
    await this.register();
  }

  boostPolling(durationMs: number): void {
    if (this.mqttTransport) return; // WSS pushes signals in real time
    this.boostUntil = Math.max(this.boostUntil, Date.now() + durationMs);
    if (this.running && !this.inFlight) {
      void this.refreshNow();
    }
  }

  async sendSignal(
    toPeerId: string,
    kind: SignalEnvelope['kind'],
    payload: unknown,
  ): Promise<void> {
    if (this.mqttTransport) {
      await this.mqttTransport.sendSignal(toPeerId, kind, payload);
      return;
    }
    this.boostUntil = Math.max(this.boostUntil, Date.now() + 20_000);
    const res = await fetch('/api/signal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'signal',
        peerId: this.peerProfile.peerId,
        roomCode: this.roomCode,
        toPeerId,
        kind,
        payload,
      }),
    });
    if (!res.ok) {
      throw new Error(`Signaling failed (${res.status})`);
    }
  }

  private async fetchNetworkScope(): Promise<{
    networkId: string;
    ipFamily: 'ipv4' | 'ipv6' | 'local';
    isLocalDev: boolean;
    hasCustomRoom: boolean;
    storageMode: 'kv' | 'memory';
  } | null> {
    try {
      const url = this.roomCode
        ? `/api/network?room=${encodeURIComponent(this.roomCode)}`
        : '/api/network';
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        ok: boolean;
        networkId: string;
        ipFamily: 'ipv4' | 'ipv6' | 'local';
        isLocalDev: boolean;
        hasCustomRoom: boolean;
        storageMode: 'kv' | 'memory';
      };
      this.lastStatus = {
        ...this.lastStatus,
        networkId: data.networkId,
        ipFamily: data.ipFamily,
        isLocalDev: data.isLocalDev,
        hasCustomRoom: data.hasCustomRoom,
        storageMode: data.storageMode,
      };
      return data;
    } catch {
      return null;
    }
  }

  private computeInterval(): number {
    if (document.visibilityState === 'hidden') return 8_000;
    if (Date.now() < this.boostUntil) return 850;
    return 2_200;
  }

  private scheduleNext(ms: number): void {
    if (!this.running || this.mqttTransport) return;
    if (this.timerId !== null) window.clearTimeout(this.timerId);
    this.timerId = window.setTimeout(() => {
      void this.poll().finally(() => {
        if (this.running) {
          this.scheduleNext(this.computeInterval());
        }
      });
    }, ms);
  }

  private sendLeaveBeacon(): void {
    try {
      const payload = JSON.stringify({
        action: 'leave',
        peerId: this.peerProfile.peerId,
        roomCode: this.roomCode,
      });
      if (navigator.sendBeacon) {
        navigator.sendBeacon(
          '/api/signal',
          new Blob([payload], { type: 'application/json' }),
        );
      } else {
        void fetch('/api/signal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          keepalive: true,
        });
      }
    } catch {
      // Best-effort cleanup
    }
  }

  private async register(): Promise<void> {
    if (!this.running || this.mqttTransport) return;
    try {
      const res = await fetch('/api/signal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'register',
          peerId: this.peerProfile.peerId,
          roomCode: this.roomCode,
          peer: this.peerProfile,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        ok: boolean;
        networkId: string;
        ipFamily?: 'ipv4' | 'ipv6' | 'local';
        isLocalDev?: boolean;
        hasCustomRoom?: boolean;
        storageMode?: 'kv' | 'memory';
        peers?: PeerInfo[];
        signals?: SignalEnvelope[];
      };

      this.lastStatus = {
        networkId: data.networkId,
        ipFamily: data.ipFamily ?? this.lastStatus.ipFamily,
        isLocalDev: Boolean(data.isLocalDev),
        hasCustomRoom: Boolean(data.hasCustomRoom),
        storageMode: data.storageMode ?? this.lastStatus.storageMode,
        connected: true,
      };
      this.callbacks.onNetworkStatus(this.lastStatus);

      if (Array.isArray(data.peers)) {
        this.callbacks.onPeersUpdated(data.peers);
      }
      if (Array.isArray(data.signals)) {
        this.deliverSignals(data.signals);
      }
    } catch (err) {
      this.lastStatus = {
        ...this.lastStatus,
        connected: false,
        error: err instanceof Error ? err.message : 'Discovery server unreachable',
      };
      this.callbacks.onNetworkStatus(this.lastStatus);
    }
  }

  private async poll(): Promise<void> {
    if (!this.running || this.inFlight || this.mqttTransport) return;
    this.inFlight = true;
    try {
      const res = await fetch('/api/signal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'poll',
          peerId: this.peerProfile.peerId,
          roomCode: this.roomCode,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        ok: boolean;
        registered?: boolean;
        networkId: string;
        ipFamily?: 'ipv4' | 'ipv6' | 'local';
        isLocalDev?: boolean;
        hasCustomRoom?: boolean;
        storageMode?: 'kv' | 'memory';
        peers?: PeerInfo[];
        signals?: SignalEnvelope[];
      };

      if (data.registered === false) {
        this.inFlight = false;
        await this.register();
        return;
      }

      this.lastStatus = {
        networkId: data.networkId,
        ipFamily: data.ipFamily ?? this.lastStatus.ipFamily,
        isLocalDev: data.isLocalDev ?? this.lastStatus.isLocalDev,
        hasCustomRoom: data.hasCustomRoom ?? this.lastStatus.hasCustomRoom,
        storageMode: data.storageMode ?? this.lastStatus.storageMode,
        connected: true,
      };
      this.callbacks.onNetworkStatus(this.lastStatus);

      if (Array.isArray(data.peers)) {
        this.callbacks.onPeersUpdated(data.peers);
      }
      if (Array.isArray(data.signals) && data.signals.length > 0) {
        this.boostUntil = Math.max(this.boostUntil, Date.now() + 18_000);
        this.deliverSignals(data.signals);
      }
    } catch (err) {
      this.lastStatus = {
        ...this.lastStatus,
        connected: false,
        error: err instanceof Error ? err.message : 'Discovery offline',
      };
      this.callbacks.onNetworkStatus(this.lastStatus);
    } finally {
      this.inFlight = false;
    }
  }

  private deliverSignals(signals: SignalEnvelope[]): void {
    for (const sig of signals) {
      if (this.seenIds.has(sig.id)) continue;
      this.seenIds.add(sig.id);
      if (this.seenIds.size > 500) {
        const oldest = this.seenIds.values().next().value;
        if (oldest) this.seenIds.delete(oldest);
      }
      this.callbacks.onSignal(sig);
    }
  }
}
