import { useRef, useState } from 'react';
import type {
  NetworkStatus,
  PeerInfo,
  TransferHistoryEntry,
  UserSettings,
} from '../types/protocol';
import { formatBytes, formatSpeed } from '../utils/sanitize';
import { MsIcon, StatusPill, deviceMsIconName } from './MaterialComponents';

interface HomeViewProps {
  localPeer: PeerInfo;
  peers: PeerInfo[];
  settings: UserSettings;
  networkStatus: NetworkStatus;
  isSafari: boolean;
  safariLanUnlocked: boolean;
  history: TransferHistoryEntry[];
  onSelectPeerAndSend: (peerId: string) => void;
  onAddFilesAndOpenSend: (files: FileList | File[]) => void;
  onToggleAccepting: (val: boolean) => void;
  onTogglePin: (val: boolean) => void;
  onRefreshPeers: () => void;
  onOpenDirectPair: () => void;
  onUnlockSafari: () => void;
  onGoToHistory: () => void;
}

export function HomeView({
  localPeer,
  peers,
  settings,
  networkStatus,
  isSafari,
  safariLanUnlocked,
  history,
  onSelectPeerAndSend,
  onAddFilesAndOpenSend,
  onToggleAccepting,
  onTogglePin,
  onRefreshPeers,
  onOpenDirectPair,
  onUnlockSafari,
  onGoToHistory,
}: HomeViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [spinning, setSpinning] = useState(false);

  const satelliteSlots = [
    { top: 8, right: 18 },
    { top: 24, left: 8 },
    { bottom: 12, right: 32 },
    { bottom: 26, left: 16 },
  ];

  const handleRefresh = () => {
    setSpinning(true);
    onRefreshPeers();
    window.setTimeout(() => setSpinning(false), 550);
  };

  const recentItems = history.slice(0, 3);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Hero Discovery Focal Card (Stitch Home Dashboard) */}
      <section
        className="st-card st-card-lg"
        style={{ position: 'relative', overflow: 'hidden' }}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: 28,
            alignItems: 'center',
          }}
        >
          {/* Left Narrative */}
          <div>
            <div
              className="st-pill"
              style={{ marginBottom: 16, fontSize: '0.6875rem', fontWeight: 600, letterSpacing: '0.07em', textTransform: 'uppercase' }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: 'var(--md-sys-color-primary)',
                }}
              />
              Local Node Active · Zero Cloud Relay
            </div>

            <h1 className="st-display" style={{ marginBottom: 10 }}>
              Local Peer-to-Peer Sharing
            </h1>

            <p
              style={{
                margin: '0 0 22px',
                maxWidth: 520,
                fontSize: '1rem',
                lineHeight: 1.55,
                color: 'var(--md-sys-color-on-surface-variant)',
              }}
            >
              Instant encrypted transfers across your local Wi-Fi. No cloud file storage, zero
              telemetry, and direct browser streaming without size limits.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <span className="st-pill-tag" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <MsIcon name="wifi" size={16} />
                {networkStatus.hasCustomRoom
                  ? `Room: ${settings.roomCode}`
                  : networkStatus.isLocalDev
                    ? 'Local LAN Subnet'
                    : `Wi-Fi Scope (${networkStatus.ipFamily.toUpperCase()})`}
              </span>
              <span className="st-pill-tag" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <MsIcon name="enhanced_encryption" size={16} />
                WebRTC DTLS 256-bit
              </span>
              <span className="st-pill-tag" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <MsIcon name="speed" size={16} />
                Direct LAN Stream
              </span>
            </div>
          </div>

          {/* Right Animated Radar Discovery */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div className="radar-wrap">
              <div className="radar-ping" />
              <div className="radar-mid" />
              <svg className="radar-orbit" viewBox="0 0 200 200" aria-hidden="true">
                <circle
                  cx="100"
                  cy="100"
                  r="90"
                  fill="none"
                  stroke="var(--md-sys-color-on-surface)"
                  strokeOpacity="0.38"
                  strokeWidth="1.5"
                  strokeDasharray="4 6"
                />
              </svg>

              <div className="radar-core">
                <MsIcon name={deviceMsIconName(localPeer.deviceType)} size={34} />
                <span
                  className="mono"
                  style={{
                    fontSize: '0.68rem',
                    marginTop: 5,
                    maxWidth: 96,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    opacity: 0.85,
                  }}
                >
                  {localPeer.alias}
                </span>
              </div>

              {peers.slice(0, 4).map((peer, idx) => {
                const pos = satelliteSlots[idx] ?? { top: 8, right: 18 };
                return (
                  <button
                    key={peer.peerId}
                    type="button"
                    className="radar-satellite"
                    style={pos}
                    title={`Send to ${peer.alias} (${peer.os})`}
                    onClick={() => onSelectPeerAndSend(peer.peerId)}
                  >
                    <MsIcon name={deviceMsIconName(peer.deviceType)} size={20} />
                  </button>
                );
              })}
            </div>

            <div style={{ textAlign: 'center', marginTop: 8 }}>
              <div style={{ fontSize: '1.15rem', fontWeight: 600 }}>Instant Peer Discovery</div>
              <div
                style={{
                  fontSize: '0.84rem',
                  color: 'var(--md-sys-color-on-surface-variant)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  marginTop: 2,
                }}
              >
                <span className="stitch-brand-dot" />
                {peers.length > 0
                  ? `${peers.length} local device${peers.length === 1 ? '' : 's'} ready`
                  : 'Searching local Wi-Fi nodes'}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Primary Dual Cards: Channel 01 Send & Channel 02 Receive */}
      <section className="st-grid-2">
        {/* Channel 01: Send Files */}
        <div
          className="st-card st-card-lg"
          style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 18 }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (e.dataTransfer.files?.length) {
              onAddFilesAndOpenSend(e.dataTransfer.files);
            }
          }}
        >
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 14,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 8,
                    background: 'var(--md-sys-color-primary)',
                    color: 'var(--md-sys-color-on-primary)',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <MsIcon name="upload_file" size={22} />
                </div>
                <div>
                  <span className="st-eyebrow" style={{ display: 'block' }}>
                    Channel 01
                  </span>
                  <h2 className="st-headline-md">Send Files</h2>
                </div>
              </div>
              <span className="st-pill-tag mono">ANY FORMAT</span>
            </div>

            <p style={{ margin: '0 0 18px', fontSize: '0.88rem', color: 'var(--md-sys-color-on-surface-variant)', lineHeight: 1.5 }}>
              Broadcast photos, videos, documents, ZIPs, or folders to any discovered device on your
              Wi-Fi without cloud intermediaries.
            </p>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              style={{ display: 'none' }}
              onChange={(e) => {
                if (e.target.files?.length) onAddFilesAndOpenSend(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              webkitdirectory=""
              style={{ display: 'none' }}
              onChange={(e) => {
                if (e.target.files?.length) onAddFilesAndOpenSend(e.target.files);
                e.target.value = '';
              }}
            />

            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              style={{
                borderRadius: 12,
                padding: '24px 16px',
                textAlign: 'center',
                cursor: 'pointer',
                background: dragging
                  ? 'var(--md-sys-color-surface-container-high)'
                  : 'var(--md-sys-color-surface-container-low)',
                border: dragging
                  ? '1.5px dashed var(--md-sys-color-primary)'
                  : '1px solid transparent',
                transition: 'background-color 160ms ease',
              }}
            >
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: '50%',
                  background: 'var(--md-sys-color-surface-container-lowest)',
                  margin: '0 auto 10px',
                  display: 'grid',
                  placeItems: 'center',
                  boxShadow: 'var(--md-shadow-sm)',
                }}
              >
                <MsIcon name="cloud_upload" size={23} />
              </div>
              <div style={{ fontWeight: 600, fontSize: '0.96rem' }}>
                Drop files or entire folders here
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--md-sys-color-outline)', marginTop: 3 }}>
                or select items directly from your device
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              className="st-btn st-btn-lg st-btn-primary"
              style={{ flex: 1, minWidth: 180 }}
              onClick={() => fileInputRef.current?.click()}
            >
              <MsIcon name="add_circle" size={18} />
              <span>Select Files to Send</span>
            </button>
            <button
              type="button"
              className="st-btn st-btn-lg st-btn-tonal"
              onClick={() => folderInputRef.current?.click()}
            >
              <MsIcon name="folder_open" size={18} />
              <span>Select Folder</span>
            </button>
          </div>
        </div>

        {/* Channel 02: Receive Files */}
        <div
          className="st-card st-card-lg"
          style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 18 }}
        >
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
                marginBottom: 14,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 8,
                    background: 'var(--md-sys-color-surface-container-highest)',
                    color: 'var(--md-sys-color-on-surface)',
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <MsIcon name="downloading" size={22} />
                </div>
                <div>
                  <span className="st-eyebrow" style={{ display: 'block' }}>
                    Channel 02
                  </span>
                  <h2 className="st-headline-md">Receive Files</h2>
                </div>
              </div>

              <span className="st-pill">
                <span
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    background: settings.acceptingTransfers
                      ? 'var(--md-sys-color-primary)'
                      : 'var(--md-sys-color-outline)',
                  }}
                />
                {settings.acceptingTransfers ? 'Ready & Discoverable' : 'Paused'}
              </span>
            </div>

            <p style={{ margin: '0 0 18px', fontSize: '0.88rem', color: 'var(--md-sys-color-on-surface-variant)', lineHeight: 1.5 }}>
              Broadcasting as <strong style={{ color: 'var(--md-sys-color-on-surface)' }}>“{localPeer.alias}”</strong>.
              Incoming transfer requests always require your approval before any bytes are streamed.
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div
                className="st-subcard"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <MsIcon name="sensors" size={20} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>Quick Discovery</div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--md-sys-color-outline)' }}>
                      Allow nearby peers on Wi-Fi to see and offer files
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.acceptingTransfers}
                  className={`st-switch ${settings.acceptingTransfers ? 'on' : ''}`}
                  onClick={() => onToggleAccepting(!settings.acceptingTransfers)}
                >
                  <span className="st-switch-thumb" />
                </button>
              </div>

              <div
                className="st-subcard"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <MsIcon name="folder_special" size={20} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>Storage Engine</div>
                    <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--md-sys-color-outline)' }}>
                      {localPeer.capabilities.fsAccess
                        ? 'File System Access + OPFS Worker'
                        : localPeer.capabilities.opfs
                          ? 'OPFS Disk Stream (Web Worker)'
                          : 'Guarded Memory Fallback'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="st-btn st-btn-sm st-btn-tonal"
                  onClick={onOpenDirectPair}
                >
                  QR Pair
                </button>
              </div>

              <div
                className="st-subcard"
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <MsIcon name="verified_user" size={20} />
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>Require Receive PIN</div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--md-sys-color-outline)' }}>
                      Ask for confirmation PIN on incoming transfer offers
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.requirePin}
                  className={`st-switch ${settings.requirePin ? 'on' : ''}`}
                  onClick={() => onTogglePin(!settings.requirePin)}
                >
                  <span className="st-switch-thumb" />
                </button>
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.74rem',
              color: 'var(--md-sys-color-outline)',
              paddingTop: 4,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <MsIcon name="shield" size={14} /> E2EE Node Key:
            </span>
            <span className="mono" style={{ color: 'var(--md-sys-color-on-surface)', fontWeight: 500 }}>
              {localPeer.publicKeyFingerprint.slice(0, 4)}...{localPeer.publicKeyFingerprint.slice(-4)} (SHA-256)
            </span>
          </div>
        </div>
      </section>

      {/* Safari Helper Notice (when applicable) */}
      {isSafari && !safariLanUnlocked && (
        <section
          className="st-card"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            padding: '14px 20px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: '0.84rem' }}>
            <MsIcon name="wifi_lock" size={20} />
            <span>
              <strong>Safari Direct LAN Mode:</strong> If transferring between two iOS/macOS Safari
              devices stalls behind router NAT, unlock local `.local` host candidates.
            </span>
          </div>
          <button type="button" className="st-btn st-btn-sm st-btn-tonal" onClick={onUnlockSafari}>
            Unlock Host Candidates
          </button>
        </section>
      )}

      {/* Nearby Devices Grid (Stitch 3-col Grid + Subnet Telemetry Strip) */}
      <section className="st-card st-card-lg">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 20,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h2 className="st-headline-md">Nearby Devices</h2>
            <span className="st-pill st-pill-dark">{peers.length} Discovered</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="st-btn st-btn-sm st-btn-tonal"
              onClick={onOpenDirectPair}
            >
              <MsIcon name="qr_code_2" size={16} />
              Direct QR Pair
            </button>
            <button
              type="button"
              className="st-btn st-btn-sm st-btn-tonal"
              onClick={handleRefresh}
            >
              <span
                className="ms-icon"
                style={{
                  fontSize: 16,
                  transition: 'transform 450ms ease',
                  transform: spinning ? 'rotate(180deg)' : 'none',
                }}
              >
                sync
              </span>
              <span>Refresh Scan</span>
            </button>
          </div>
        </div>

        {peers.length === 0 ? (
          <div
            className="st-subcard"
            style={{
              textAlign: 'center',
              padding: '32px 20px',
              marginBottom: 18,
            }}
          >
            <div style={{ fontWeight: 600, fontSize: '0.98rem', marginBottom: 6 }}>
              No other browsers detected on this Wi-Fi yet
            </div>
            <p
              style={{
                margin: '0 auto',
                maxWidth: 460,
                fontSize: '0.84rem',
                color: 'var(--md-sys-color-on-surface-variant)',
              }}
            >
              Open this page on your phone, tablet, or desktop on the same Wi-Fi network. You can
              also set a shared <strong>Room Code</strong> in Settings or connect immediately via{' '}
              <strong>Direct QR Pair</strong>.
            </p>
          </div>
        ) : (
          <div className="st-grid-3" style={{ marginBottom: 20 }}>
            {peers.map((peer) => (
              <div
                key={peer.peerId}
                className="st-subcard-hover"
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 14,
                }}
              >
                <div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'space-between',
                      marginBottom: 14,
                    }}
                  >
                    <div
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 12,
                        background: 'var(--md-sys-color-surface-container-lowest)',
                        display: 'grid',
                        placeItems: 'center',
                        boxShadow: 'var(--md-shadow-sm)',
                      }}
                    >
                      <MsIcon name={deviceMsIconName(peer.deviceType)} size={24} />
                    </div>

                    <span
                      className="st-pill"
                      style={{ background: 'var(--md-sys-color-surface-container-lowest)' }}
                    >
                      <span
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          background: peer.acceptingTransfers
                            ? 'var(--md-sys-color-primary)'
                            : 'var(--md-sys-color-outline)',
                        }}
                      />
                      {peer.acceptingTransfers ? 'Ready' : 'Busy'}
                    </span>
                  </div>

                  <div style={{ fontWeight: 600, fontSize: '1rem', marginBottom: 2 }}>
                    {peer.alias}
                  </div>
                  <div
                    style={{
                      fontSize: '0.78rem',
                      color: 'var(--md-sys-color-on-surface-variant)',
                      marginBottom: 12,
                    }}
                  >
                    {peer.os} · {peer.browser}
                  </div>

                  <div
                    className="mono"
                    style={{
                      fontSize: '0.72rem',
                      color: 'var(--md-sys-color-outline)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Node Key:</span>
                      <span style={{ color: 'var(--md-sys-color-on-surface)' }}>
                        {peer.publicKeyFingerprint.slice(0, 8)}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span>Storage:</span>
                      <span style={{ color: 'var(--md-sys-color-on-surface)' }}>
                        {peer.capabilities.fsAccess
                          ? 'Direct Disk'
                          : peer.capabilities.opfs
                            ? 'OPFS Stream'
                            : 'Memory'}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  className="st-btn st-btn-primary"
                  style={{ width: '100%' }}
                  onClick={() => onSelectPeerAndSend(peer.peerId)}
                >
                  <span>Send Files</span>
                  <MsIcon name="arrow_forward" size={16} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Quick Network Telemetry Strip */}
        <div
          className="st-subcard mono"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            fontSize: '0.74rem',
            color: 'var(--md-sys-color-on-surface-variant)',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--md-sys-color-on-surface)', fontWeight: 600 }}>
              <MsIcon name="router" size={16} />
              Scope: {networkStatus.networkId ? networkStatus.networkId.slice(0, 12) : 'connecting'}
            </span>
            <span style={{ color: 'var(--md-sys-color-outline)' }}>•</span>
            <span>Transport: WebRTC SCTP (No TURN)</span>
            <span style={{ color: 'var(--md-sys-color-outline)' }}>•</span>
            <span>
              Store:{' '}
              {networkStatus.storageMode === 'kv'
                ? 'Vercel KV'
                : networkStatus.storageMode === 'wss-e2ee'
                  ? 'E2EE WSS'
                  : 'Ephemeral'}
            </span>
          </div>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--md-sys-color-on-surface)' }}>
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: '50%',
                background: 'var(--md-sys-color-primary)',
              }}
            />
            Direct P2P Discovery Mode
          </span>
        </div>
      </section>

      {/* Recent Activity Mini-Strip */}
      <section className="st-card">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <MsIcon name="history" size={20} />
            <h3 className="st-headline-sm">Recent Activity</h3>
          </div>
          <button
            type="button"
            onClick={onGoToHistory}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--md-sys-color-on-surface)',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 2,
            }}
          >
            View All Transfers
            <MsIcon name="chevron_right" size={16} />
          </button>
        </div>

        {recentItems.length === 0 ? (
          <div
            className="st-subcard"
            style={{ fontSize: '0.84rem', color: 'var(--md-sys-color-on-surface-variant)' }}
          >
            No completed transfers yet. Send or receive a file to populate your local activity log.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {recentItems.map((entry) => (
              <div
                key={entry.transferId}
                className="st-subcard"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '10px 14px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: 8,
                      background: 'var(--md-sys-color-surface-container-highest)',
                      display: 'grid',
                      placeItems: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <MsIcon
                      name={entry.direction === 'send' ? 'arrow_upward' : 'arrow_downward'}
                      size={16}
                    />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: '0.88rem',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {entry.fileSummary}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--md-sys-color-outline)' }}>
                      {entry.direction === 'send' ? 'Sent to' : 'Received from'} {entry.peerAlias} ·{' '}
                      {formatBytes(entry.totalBytes)}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                  <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                    {formatSpeed(entry.averageSpeedBps)}
                  </span>
                  <StatusPill status={entry.status} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
