import type { PeerInfo } from '../types/protocol';

export interface SignalEnvelope {
  id: string;
  fromPeerId: string;
  toPeerId: string;
  kind: 'offer' | 'answer' | 'ice' | 'nudge';
  payload: unknown;
  createdAt: number;
}

export interface NetworkStatus {
  networkId: string;
  ipFamily: 'ipv4' | 'ipv6' | 'local';
  isLocalDev: boolean;
  storageMode: 'kv' | 'memory';
  connected: boolean;
  error?: string;
}

export interface SignalingCallbacks {
  onPeersChange: (peers: PeerInfo[]) => void;
  onSignal: (signal: SignalEnvelope) => void;
  onNetworkStatus: (status: NetworkStatus) => void;
}

export class SignalingClient {
  private readonly peerId: string;
  private peerProfile: Omit<PeerInfo, 'lastSeen'>;
  private roomCode: string;
  private callbacks: SignalingCallbacks;
  private timerId: number | null = null;
  private running = false;
  private inFlight = false;
  private lastSignalAt = 0;
  private seenIds = new Set<string>();
  private networkId = '';
  private ipFamily: 'ipv4' | 'ipv6' | 'local' = 'local';
  private isLocalDev = false;
  private storageMode: 'kv' | 'memory' = 'memory';

  constructor(
    peerProfile: Omit<PeerInfo, 'lastSeen'>,
    roomCode: string,
    callbacks: SignalingCallbacks,
  ) {
    this.peerId = peerProfile.peerId;
    this.peerProfile = peerProfile;
    this.roomCode = roomCode;
    this.callbacks = callbacks;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    void this.register().then(() => {
      this.scheduleNext(this.computeInterval());
    });
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('pagehide', this.handlePageHide);
  }

  stop(): void {
    this.running = false;
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    window.removeEventListener('pagehide', this.handlePageHide);
    this.sendLeaveBeacon();
  }

  updateProfile(profile: Omit<PeerInfo, 'lastSeen'>, roomCode: string): void {
    const roomChanged = roomCode !== this.roomCode;
    this.peerProfile = profile;
    this.roomCode = roomCode;
    if (roomChanged) {
      this.sendLeaveBeacon();
    }
    void this.register();
  }

  triggerImmediatePoll(): void {
    this.lastSignalAt = Date.now();
    if (!this.running || this.inFlight) return;
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    void this.poll().finally(() => {
      if (this.running) this.scheduleNext(this.computeInterval());
    });
  }

  async sendSignal(
    toPeerId: string,
    kind: SignalEnvelope['kind'],
    payload: unknown,
  ): Promise<void> {
    this.lastSignalAt = Date.now();
    const res = await fetch('/api/signal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'signal',
        peerId: this.peerId,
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

  private handleVisibilityChange = (): void => {
    if (!this.running) return;
    if (document.visibilityState === 'visible') {
      this.triggerImmediatePoll();
    }
  };

  private handlePageHide = (): void => {
    this.sendLeaveBeacon();
  };

  private sendLeaveBeacon(): void {
    try {
      const payload = JSON.stringify({
        action: 'leave',
        peerId: this.peerId,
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
      // Best-effort leave
    }
  }

  private computeInterval(): number {
    if (document.visibilityState === 'hidden') return 8_000;
    if (Date.now() - this.lastSignalAt < 15_000) return 900;
    return 2_200;
  }

  private scheduleNext(ms: number): void {
    if (!this.running) return;
    if (this.timerId !== null) window.clearTimeout(this.timerId);
    this.timerId = window.setTimeout(() => {
      void this.poll().finally(() => {
        if (this.running) this.scheduleNext(this.computeInterval());
      });
    }, ms);
  }

  private async register(): Promise<void> {
    if (!this.running) return;
    try {
      const res = await fetch('/api/signal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'register',
          peerId: this.peerId,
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
        storageMode?: 'kv' | 'memory';
        peers?: PeerInfo[];
        signals?: SignalEnvelope[];
      };
      this.networkId = data.networkId;
      this.ipFamily = data.ipFamily ?? this.ipFamily;
      this.isLocalDev = Boolean(data.isLocalDev);
      this.storageMode = data.storageMode ?? this.storageMode;
      this.callbacks.onNetworkStatus({
        networkId: this.networkId,
        ipFamily: this.ipFamily,
        isLocalDev: this.isLocalDev,
        storageMode: this.storageMode,
        connected: true,
      });
      if (Array.isArray(data.peers)) {
        this.callbacks.onPeersChange(data.peers);
      }
      if (Array.isArray(data.signals)) {
        this.deliverSignals(data.signals);
      }
    } catch (err) {
      this.callbacks.onNetworkStatus({
        networkId: this.networkId,
        ipFamily: this.ipFamily,
        isLocalDev: this.isLocalDev,
        storageMode: this.storageMode,
        connected: false,
        error: err instanceof Error ? err.message : 'Network unreachable',
      });
    }
  }

  private async poll(): Promise<void> {
    if (!this.running || this.inFlight) return;
    this.inFlight = true;
    try {
      const res = await fetch('/api/signal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'poll',
          peerId: this.peerId,
          roomCode: this.roomCode,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        ok: boolean;
        registered?: boolean;
        networkId: string;
        storageMode?: 'kv' | 'memory';
        peers?: PeerInfo[];
        signals?: SignalEnvelope[];
      };

      if (data.registered === false) {
        this.inFlight = false;
        await this.register();
        return;
      }

      this.networkId = data.networkId;
      this.storageMode = data.storageMode ?? this.storageMode;
      this.callbacks.onNetworkStatus({
        networkId: this.networkId,
        ipFamily: this.ipFamily,
        isLocalDev: this.isLocalDev,
        storageMode: this.storageMode,
        connected: true,
      });

      if (Array.isArray(data.peers)) {
        this.callbacks.onPeersChange(data.peers);
      }
      if (Array.isArray(data.signals) && data.signals.length > 0) {
        this.lastSignalAt = Date.now();
        this.deliverSignals(data.signals);
      }
    } catch (err) {
      this.callbacks.onNetworkStatus({
        networkId: this.networkId,
        ipFamily: this.ipFamily,
        isLocalDev: this.isLocalDev,
        storageMode: this.storageMode,
        connected: false,
        error: err instanceof Error ? err.message : 'Discovery offline',
      });
    } finally {
      this.inFlight = false;
    }
  }

  private deliverSignals(signals: SignalEnvelope[]): void {
    for (const sig of signals) {
      if (this.seenIds.has(sig.id)) continue;
      this.seenIds.add(sig.id);
      if (this.seenIds.size > 500) {
        const first = this.seenIds.values().next().value;
        if (first) this.seenIds.delete(first);
      }
      this.callbacks.onSignal(sig);
    }
  }
}
