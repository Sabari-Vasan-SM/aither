import { Github, Globe, Linkedin } from 'lucide-react';
import { useState } from 'react';
import type {
  NetworkStatus,
  PeerCapabilities,
  ThemePreference,
  UserSettings,
} from '../types/protocol';
import { generateFriendlyAlias } from '../utils/device';
import { MsIcon, SettingsNodeIllustrationSvg } from './MaterialComponents';

interface SettingsViewProps {
  settings: UserSettings;
  onUpdateSettings: (partial: Partial<UserSettings>) => Promise<void>;
  networkStatus: NetworkStatus;
  capabilities: PeerCapabilities;
  os: string;
  browser: string;
  isSecureContext: boolean;
  isSafari: boolean;
  safariLanUnlocked: boolean;
  onUnlockSafari: () => void;
  onOpenDirectPair: () => void;
}

export function SettingsView({
  settings,
  onUpdateSettings,
  networkStatus,
  capabilities,
  os,
  browser,
  isSecureContext,
  isSafari,
  safariLanUnlocked,
  onUnlockSafari,
  onOpenDirectPair,
}: SettingsViewProps) {
  const [aliasDraft, setAliasDraft] = useState(settings.alias);
  const [roomDraft, setRoomDraft] = useState(settings.roomCode);

  const commitAlias = () => {
    const trimmed = aliasDraft.trim().slice(0, 32) || generateFriendlyAlias();
    setAliasDraft(trimmed);
    void onUpdateSettings({ alias: trimmed });
  };

  const commitRoom = () => {
    const cleaned = roomDraft
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '')
      .slice(0, 24);
    setRoomDraft(cleaned);
    void onUpdateSettings({ roomCode: cleaned });
  };

  const themeOptions: Array<{ id: ThemePreference; label: string; icon: string }> = [
    { id: 'system', label: 'System', icon: 'desktop_windows' },
    { id: 'light', label: 'Light', icon: 'light_mode' },
    { id: 'dark', label: 'Dark', icon: 'dark_mode' },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16 }}>
        <div style={{ minWidth: 0, flex: '1 1 240px' }}>
          <span className="st-eyebrow" style={{ display: 'block', marginBottom: 4 }}>
            Node Configuration · Local Persistence
          </span>
          <h1 className="st-display">Settings & Security</h1>
          <p style={{ margin: '6px 0 0', fontSize: '0.9rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
            Manage how this browser identifies on Wi-Fi, configure receiver PIN protection, and inspect LAN diagnostics.
          </p>
        </div>
        <SettingsNodeIllustrationSvg />
      </div>

      <div className="st-grid-2">
        {/* Identity & Appearance */}
        <section className="st-card st-card-lg" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <MsIcon name="laptop_mac" size={20} />
            <div>
              <h2 className="st-headline-sm">Device Identity & Theme</h2>
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                Visible to discovered peers on your local Wi-Fi
              </p>
            </div>
          </div>

          <div>
            <label
              htmlFor="device-alias-input"
              style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: 6 }}
            >
              Device Alias
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <input
                id="device-alias-input"
                className="st-input"
                value={aliasDraft}
                maxLength={32}
                onChange={(e) => setAliasDraft(e.target.value)}
                onBlur={commitAlias}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitAlias();
                }}
              />
              <button
                type="button"
                className="st-btn st-btn-tonal"
                onClick={() => {
                  const next = generateFriendlyAlias();
                  setAliasDraft(next);
                  void onUpdateSettings({ alias: next });
                }}
                title="Generate random alias"
              >
                <MsIcon name="casino" size={18} />
              </button>
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.82rem', fontWeight: 600, marginBottom: 8 }}>Theme Mode</div>
            <div className="st-segmented-3">
              {themeOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`stitch-nav-btn ${settings.theme === opt.id ? 'active' : ''}`}
                  style={{ justifyContent: 'center' }}
                  onClick={() => void onUpdateSettings({ theme: opt.id })}
                >
                  <MsIcon name={opt.icon} size={16} />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="room-code-input"
              style={{ display: 'block', fontSize: '0.82rem', fontWeight: 600, marginBottom: 6 }}
            >
              Optional Wi-Fi Room Code
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <input
                id="room-code-input"
                className="st-input"
                placeholder="Blank for automatic Wi-Fi discovery"
                value={roomDraft}
                maxLength={24}
                onChange={(e) => setRoomDraft(e.target.value)}
                onBlur={commitRoom}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRoom();
                }}
              />
              <button type="button" className="st-btn st-btn-tonal" onClick={commitRoom}>
                Apply
              </button>
            </div>
            <p style={{ margin: '6px 0 0', fontSize: '0.76rem', color: 'var(--md-sys-color-outline)' }}>
              Enter the same code on both devices if one uses iCloud Private Relay, VPN, or split IPv4/IPv6 routes.
            </p>
          </div>
        </section>

        {/* Security & Transfer Policy */}
        <section className="st-card st-card-lg" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
            <MsIcon name="verified_user" size={20} />
            <div>
              <h2 className="st-headline-sm">Security & Network Policy</h2>
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                Encrypted P2P transport with mandatory receiver consent
              </p>
            </div>
          </div>

          <div
            className="st-subcard"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}
          >
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Accept Incoming Transfers</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--md-sys-color-outline)' }}>
                When off, incoming file offers are declined automatically.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.acceptingTransfers}
              className={`st-switch ${settings.acceptingTransfers ? 'on' : ''}`}
              onClick={() => void onUpdateSettings({ acceptingTransfers: !settings.acceptingTransfers })}
            >
              <span className="st-switch-thumb" />
            </button>
          </div>

          <div
            className="st-subcard"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}
          >
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Require Receive PIN</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--md-sys-color-outline)' }}>
                Require entering a PIN before streaming accepted files.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.requirePin}
              className={`st-switch ${settings.requirePin ? 'on' : ''}`}
              onClick={() => void onUpdateSettings({ requirePin: !settings.requirePin })}
            >
              <span className="st-switch-thumb" />
            </button>
          </div>

          {settings.requirePin && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <MsIcon name="lock" size={18} />
              <input
                type="password"
                className="st-input"
                placeholder="Enter 4-8 digit PIN"
                value={settings.transferPin}
                maxLength={12}
                onChange={(e) => void onUpdateSettings({ transferPin: e.target.value })}
              />
            </div>
          )}

          <div
            className="st-subcard"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}
          >
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Verify SHA-256 Checksums</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--md-sys-color-outline)' }}>
                Streaming incremental SHA-256 verification per file.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.verifyChecksums}
              className={`st-switch ${settings.verifyChecksums ? 'on' : ''}`}
              onClick={() => void onUpdateSettings({ verifyChecksums: !settings.verifyChecksums })}
            >
              <span className="st-switch-thumb" />
            </button>
          </div>

          <div
            className="st-subcard"
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}
          >
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Strict Zero-STUN Host-Only Mode</div>
              <div style={{ fontSize: '0.76rem', color: 'var(--md-sys-color-outline)' }}>
                Forces <code className="mono">iceServers: []</code> (disables STUN; Safari requires mic unlock).
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.icePolicyMode === 'lan-host-only'}
              className={`st-switch ${settings.icePolicyMode === 'lan-host-only' ? 'on' : ''}`}
              onClick={() =>
                void onUpdateSettings({
                  icePolicyMode:
                    settings.icePolicyMode === 'lan-host-only'
                      ? 'lan-stun-assisted'
                      : 'lan-host-only',
                })
              }
            >
              <span className="st-switch-thumb" />
            </button>
          </div>
        </section>
      </div>

      {/* Diagnostics */}
      <section className="st-card st-card-lg">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 18,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <MsIcon name="router" size={20} />
            <div>
              <h2 className="st-headline-sm">Diagnostics & Browser Capabilities</h2>
              <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                Vercel serverless discovery store and local disk streaming details
              </p>
            </div>
          </div>

          <button type="button" className="st-btn st-btn-sm st-btn-tonal" onClick={onOpenDirectPair}>
            <MsIcon name="qr_code_2" size={16} />
            Direct QR Pair
          </button>
        </div>

        <div className="st-grid-3">
          <div className="st-subcard">
            <span className="st-eyebrow">Client Environment</span>
            <div style={{ fontWeight: 600, marginTop: 4 }}>
              {os} · {browser}
            </div>
            <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--md-sys-color-outline)', marginTop: 3 }}>
              {isSecureContext ? 'HTTPS Secure Context' : 'Insecure HTTP (Local Dev)'}
            </div>
          </div>

          <div className="st-subcard">
            <span className="st-eyebrow">Receiver Storage</span>
            <div style={{ fontWeight: 600, marginTop: 4 }}>
              {capabilities.fsAccess
                ? 'File System Access + OPFS'
                : capabilities.opfs
                  ? 'OPFS Web Worker'
                  : 'Guarded Memory Blob'}
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--md-sys-color-outline)', marginTop: 3 }}>
              Zero full-file RAM buffering
            </div>
          </div>

          <div className="st-subcard">
            <span className="st-eyebrow">Serverless Store</span>
            <div style={{ fontWeight: 600, marginTop: 4 }}>
              {networkStatus.storageMode === 'kv'
                ? 'Vercel KV / Upstash Redis'
                : networkStatus.storageMode === 'wss-e2ee'
                  ? 'Zero-Config E2EE WSS Relay'
                  : 'Ephemeral Function Memory'}
            </div>
            <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--md-sys-color-outline)', marginTop: 3 }}>
              Scope: {networkStatus.networkId ? networkStatus.networkId.slice(0, 12) : 'connecting'}
            </div>
          </div>
        </div>

        {networkStatus.storageMode === 'memory' && !networkStatus.isLocalDev && (
          <p style={{ margin: '14px 0 0', fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
            <strong>Vercel Production Tip:</strong> Attach free <strong>Upstash Redis / Vercel KV</strong>{' '}
            in Vercel Marketplace Storage (<code className="mono">KV_REST_API_URL</code>) for reliable
            multi-instance peer discovery. Direct QR Pairing works without any store.
          </p>
        )}

        {!safariLanUnlocked && (
          <div style={{ marginTop: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
              {isSafari
                ? 'Safari hides local Wi-Fi host candidates until temporary audio permission is granted.'
                : 'Desktop Chrome & Android Opera mask 192.168.x.x behind .local mDNS; if cross-device Wi-Fi fails, unlock direct LAN IP candidates.'}
            </span>
            <button type="button" className="st-btn st-btn-sm st-btn-tonal" onClick={onUnlockSafari}>
              Unlock Direct LAN IP
            </button>
          </div>
        )}
      </section>

      {/* Crafted by Sabarivasan */}
      <section className="st-card">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: 'var(--md-sys-color-primary)',
                color: 'var(--md-sys-color-on-primary)',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              <MsIcon name="code" size={19} />
            </div>
            <div>
              <h2 className="st-headline-sm">Crafted by Sabarivasan</h2>
              <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                Developed by Sabarivasan
              </p>
            </div>
          </div>
        </div>

        <div className="st-grid-3">
          <a
            href="https://portfolio.sabari.me/"
            target="_blank"
            rel="noopener noreferrer"
            className="st-subcard-hover"
            style={{
              textDecoration: 'none',
              color: 'inherit',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <Globe size={18} style={{ flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>Portfolio</div>
                <div
                  className="mono"
                  style={{
                    fontSize: '0.72rem',
                    color: 'var(--md-sys-color-outline)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  portfolio.sabari.me
                </div>
              </div>
            </div>
            <MsIcon name="open_in_new" size={16} />
          </a>

          <a
            href="https://github.com/Sabari-Vasan-SM"
            target="_blank"
            rel="noopener noreferrer"
            className="st-subcard-hover"
            style={{
              textDecoration: 'none',
              color: 'inherit',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <Github size={18} style={{ flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>GitHub</div>
                <div
                  className="mono"
                  style={{
                    fontSize: '0.72rem',
                    color: 'var(--md-sys-color-outline)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  @Sabari-Vasan-SM
                </div>
              </div>
            </div>
            <MsIcon name="open_in_new" size={16} />
          </a>

          <a
            href="https://www.linkedin.com/in/sabarivasan-sm/"
            target="_blank"
            rel="noopener noreferrer"
            className="st-subcard-hover"
            style={{
              textDecoration: 'none',
              color: 'inherit',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <Linkedin size={18} style={{ flexShrink: 0 }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>LinkedIn</div>
                <div
                  className="mono"
                  style={{
                    fontSize: '0.72rem',
                    color: 'var(--md-sys-color-outline)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  in/sabarivasan-sm
                </div>
              </div>
            </div>
            <MsIcon name="open_in_new" size={16} />
          </a>
        </div>
      </section>
    </div>
  );
}
