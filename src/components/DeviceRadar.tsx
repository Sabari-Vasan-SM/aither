import {
  Check,
  HardDrive,
  Link2,
  PauseCircle,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Wifi,
} from 'lucide-react';
import type { DirectConnectedPeer } from '../state/useAitherStore';
import type { NetworkStatus, PeerInfo } from '../types/protocol';
import { DeviceIcon } from './MaterialComponents';

interface DeviceRadarProps {
  localPeer: PeerInfo;
  peers: PeerInfo[];
  selectedPeerId: string | null;
  onSelectPeer: (peerId: string | null) => void;
  networkStatus: NetworkStatus;
  roomCode: string;
  directConnected: DirectConnectedPeer | null;
  onRefresh: () => void;
  onOpenDirectPair: () => void;
  onClearDirectPair: () => void;
}

export function DeviceRadar({
  localPeer,
  peers,
  selectedPeerId,
  onSelectPeer,
  networkStatus,
  roomCode,
  directConnected,
  onRefresh,
  onOpenDirectPair,
  onClearDirectPair,
}: DeviceRadarProps) {
  return (
    <section className="m3-card">
      <div className="section-header">
        <div>
          <h2 className="section-title">
            <Wifi size={20} style={{ color: 'var(--md-sys-color-primary)' }} />
            Nearby Wi-Fi Devices
          </h2>
          <p className="section-subtitle">
            {roomCode
              ? `Filtered to custom room “${roomCode}”`
              : networkStatus.isLocalDev
                ? 'Local LAN dev discovery active'
                : 'Auto-discovering browsers on your Wi-Fi network'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="m3-btn m3-btn-tonal m3-btn-sm"
            onClick={onOpenDirectPair}
            title="Pair directly via QR code or invite token without relying on automatic discovery"
          >
            <QrCode size={15} />
            Direct Pair
          </button>
          <button
            type="button"
            className="m3-icon-btn"
            onClick={onRefresh}
            title="Refresh nearby devices"
            aria-label="Refresh nearby devices"
          >
            <RefreshCw size={16} />
          </button>
        </div>
      </div>

      {/* Local Identity Banner */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          padding: '12px 14px',
          marginBottom: 16,
          borderRadius: 'var(--md-shape-md)',
          background: 'var(--md-sys-color-surface-container)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className="pulse-dot" />
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
              You: {localPeer.alias}
            </div>
            <div style={{ fontSize: '0.78rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
              {localPeer.os} · {localPeer.browser} · Key{' '}
              <span className="mono">{localPeer.publicKeyFingerprint.slice(0, 8)}</span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span className="m3-pill">
            <ShieldCheck size={13} />
            {networkStatus.storageMode === 'kv' ? 'KV Discovery' : 'Ephemeral Discovery'}
          </span>
        </div>
      </div>

      {/* Active Direct QR Pair Banner */}
      {directConnected && (
        <div
          className="m3-card-tonal"
          style={{
            borderRadius: 'var(--md-shape-lg)',
            padding: '14px 16px',
            marginBottom: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Link2 size={20} />
            <div>
              <div style={{ fontWeight: 700 }}>Direct Link Ready: {directConnected.alias}</div>
              <div style={{ fontSize: '0.8rem', opacity: 0.85 }}>
                Key {directConnected.fingerprint.slice(0, 8)} · Files will send over this direct WebRTC link
              </div>
            </div>
          </div>
          <button
            type="button"
            className="m3-btn m3-btn-sm m3-btn-outlined"
            onClick={onClearDirectPair}
          >
            Disconnect
          </button>
        </div>
      )}

      {/* Discovered Devices Grid */}
      {peers.length === 0 ? (
        <div
          style={{
            padding: '28px 16px',
            borderRadius: 'var(--md-shape-lg)',
            background: 'var(--md-sys-color-surface-container)',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: 18,
              background: 'var(--md-sys-color-surface-container-highest)',
              display: 'grid',
              placeItems: 'center',
              color: 'var(--md-sys-color-primary)',
            }}
          >
            <Wifi size={24} />
          </div>
          <div style={{ fontWeight: 700, fontSize: '0.98rem' }}>
            Waiting for another device on your Wi-Fi...
          </div>
          <p
            style={{
              margin: 0,
              maxWidth: 420,
              fontSize: '0.84rem',
              color: 'var(--md-sys-color-on-surface-variant)',
              lineHeight: 1.45,
            }}
          >
            Open this site on your phone, tablet, or computer on the same Wi-Fi network. If using a
            VPN, iCloud Private Relay, or separate IPv4/IPv6 routes, set a matching{' '}
            <strong>Room Code</strong> in Settings or use <strong>Direct Pair</strong>.
          </p>
        </div>
      ) : (
        <div className="device-grid">
          {peers.map((peer) => {
            const isSelected = selectedPeerId === peer.peerId;
            return (
              <button
                key={peer.peerId}
                type="button"
                className={`device-card ${isSelected ? 'selected' : ''}`}
                onClick={() => onSelectPeer(isSelected ? null : peer.peerId)}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    width: '100%',
                  }}
                >
                  <div className="device-avatar">
                    <DeviceIcon type={peer.deviceType} />
                  </div>
                  {isSelected ? (
                    <span className="m3-pill m3-pill-primary">
                      <Check size={13} /> Selected
                    </span>
                  ) : !peer.acceptingTransfers ? (
                    <span className="m3-pill m3-pill-warning">
                      <PauseCircle size={13} /> Busy
                    </span>
                  ) : (
                    <span className="m3-pill">
                      <HardDrive size={12} />
                      {peer.capabilities.fsAccess
                        ? 'Disk'
                        : peer.capabilities.opfs
                          ? 'OPFS'
                          : 'Mem'}
                    </span>
                  )}
                </div>

                <div>
                  <div
                    style={{
                      fontWeight: 750,
                      fontSize: '1rem',
                      letterSpacing: '-0.01em',
                      marginBottom: 2,
                    }}
                  >
                    {peer.alias}
                  </div>
                  <div style={{ fontSize: '0.8rem', opacity: 0.82 }}>
                    {peer.os} · {peer.browser}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
