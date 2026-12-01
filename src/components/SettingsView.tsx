import {
  Dices,
  Laptop,
  Lock,
  Monitor,
  Moon,
  QrCode,
  ShieldCheck,
  Sun,
  Wifi,
} from 'lucide-react';
import { useState } from 'react';
import type { NetworkStatus, PeerCapabilities, ThemePreference, UserSettings } from '../types/protocol';
import { generateFriendlyAlias } from '../utils/device';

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
    const cleaned = roomDraft.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24);
    setRoomDraft(cleaned);
    void onUpdateSettings({ roomCode: cleaned });
  };

  const themeOptions: Array<{ id: ThemePreference; label: string; icon: React.ReactNode }> = [
    { id: 'system', label: 'System', icon: <Monitor size={15} /> },
    { id: 'light', label: 'Light', icon: <Sun size={15} /> },
    { id: 'dark', label: 'Dark', icon: <Moon size={15} /> },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="two-col-grid">
        {/* Identity & Appearance */}
        <section className="m3-card m3-card-elevated">
          <div className="section-header">
            <div>
              <h2 className="section-title">
                <Laptop size={20} style={{ color: 'var(--md-sys-color-primary)' }} />
                Device Identity & Theme
              </h2>
              <p className="section-subtitle">Customize how nearby Wi-Fi devices see this browser</p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div>
              <label
                htmlFor="device-alias-input"
                style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, marginBottom: 6 }}
              >
                Device Alias
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="device-alias-input"
                  className="m3-input"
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
                  className="m3-btn m3-btn-tonal"
                  onClick={() => {
                    const next = generateFriendlyAlias();
                    setAliasDraft(next);
                    void onUpdateSettings({ alias: next });
                  }}
                  title="Generate random alias"
                >
                  <Dices size={17} />
                </button>
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.84rem', fontWeight: 700, marginBottom: 8 }}>
                Theme Mode (Material 3 Expressive)
              </div>
              <div className="segmented-group" style={{ width: '100%' }}>
                {themeOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`segmented-btn ${settings.theme === opt.id ? 'active' : ''}`}
                    onClick={() => void onUpdateSettings({ theme: opt.id })}
                  >
                    {opt.icon}
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="room-code-input"
                style={{ display: 'block', fontSize: '0.84rem', fontWeight: 700, marginBottom: 6 }}
              >
                Optional Wi-Fi Room Code
              </label>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  id="room-code-input"
                  className="m3-input"
                  placeholder="Leave blank for automatic Wi-Fi discovery"
                  value={roomDraft}
                  maxLength={24}
                  onChange={(e) => setRoomDraft(e.target.value)}
                  onBlur={commitRoom}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRoom();
                  }}
                />
                <button type="button" className="m3-btn m3-btn-outlined" onClick={commitRoom}>
                  Apply
                </button>
              </div>
              <p style={{ margin: '6px 0 0', fontSize: '0.78rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                Useful on shared/campus Wi-Fi or when one device uses iCloud Private Relay / IPv4 vs IPv6.
              </p>
            </div>
          </div>
        </section>

        {/* Security & Transfer Controls */}
        <section className="m3-card m3-card-elevated">
          <div className="section-header">
            <div>
              <h2 className="section-title">
                <ShieldCheck size={20} style={{ color: 'var(--md-sys-color-secondary)' }} />
                Security & Local Network Policy
              </h2>
              <p className="section-subtitle">
                Every transfer uses end-to-end DTLS encryption and explicit receiver approval
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>Accept Incoming Transfers</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                  When off, your device shows as Busy and auto-declines offers.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.acceptingTransfers}
                className={`m3-switch ${settings.acceptingTransfers ? 'on' : ''}`}
                onClick={() => void onUpdateSettings({ acceptingTransfers: !settings.acceptingTransfers })}
              >
                <span className="m3-switch-thumb" />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>Require Receive PIN</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                  Require entering a PIN before accepting an incoming file batch.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.requirePin}
                className={`m3-switch ${settings.requirePin ? 'on' : ''}`}
                onClick={() => void onUpdateSettings({ requirePin: !settings.requirePin })}
              >
                <span className="m3-switch-thumb" />
              </button>
            </div>

            {settings.requirePin && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Lock size={16} style={{ color: 'var(--md-sys-color-primary)' }} />
                <input
                  type="password"
                  className="m3-input"
                  placeholder="Enter 4-8 digit PIN"
                  value={settings.transferPin}
                  maxLength={12}
                  onChange={(e) => void onUpdateSettings({ transferPin: e.target.value })}
                />
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>Verify SHA-256 Checksums</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                  Compute incremental streaming SHA-256 digests on sender & receiver.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.verifyChecksums}
                className={`m3-switch ${settings.verifyChecksums ? 'on' : ''}`}
                onClick={() => void onUpdateSettings({ verifyChecksums: !settings.verifyChecksums })}
              >
                <span className="m3-switch-thumb" />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>Strict Zero-STUN Host-Only Mode</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                  Forces <code className="mono">iceServers: []</code> (disables even STUN lookup). Note:
                  Safari requires mic unlock for local host ICE candidates.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.icePolicyMode === 'lan-host-only'}
                className={`m3-switch ${settings.icePolicyMode === 'lan-host-only' ? 'on' : ''}`}
                onClick={() =>
                  void onUpdateSettings({
                    icePolicyMode:
                      settings.icePolicyMode === 'lan-host-only'
                        ? 'lan-stun-assisted'
                        : 'lan-host-only',
                  })
                }
              >
                <span className="m3-switch-thumb" />
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Diagnostics & Vercel Deployment Info */}
      <section className="m3-card">
        <div className="section-header">
          <div>
            <h2 className="section-title">
              <Wifi size={20} style={{ color: 'var(--md-sys-color-primary)' }} />
              Network & Browser Capabilities Diagnostics
            </h2>
            <p className="section-subtitle">
              Real-time environment details for serverless Vercel discovery and disk streaming
            </p>
          </div>
          <button type="button" className="m3-btn m3-btn-tonal m3-btn-sm" onClick={onOpenDirectPair}>
            <QrCode size={15} /> Direct QR Pair
          </button>
        </div>

        <div className="device-grid">
          <div className="m3-card" style={{ padding: 14, borderRadius: 'var(--md-shape-md)' }}>
            <div style={{ fontSize: '0.76rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
              Client Environment
            </div>
            <div style={{ fontWeight: 700, marginTop: 4 }}>
              {os} · {browser}
            </div>
            <div className="mono" style={{ fontSize: '0.76rem', marginTop: 4 }}>
              {isSecureContext ? 'HTTPS Secure Context' : 'Insecure HTTP (Dev)'}
            </div>
          </div>

          <div className="m3-card" style={{ padding: 14, borderRadius: 'var(--md-shape-md)' }}>
            <div style={{ fontSize: '0.76rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
              Streaming Receiver Engine
            </div>
            <div style={{ fontWeight: 700, marginTop: 4 }}>
              {capabilities.fsAccess
                ? 'File System Access + OPFS'
                : capabilities.opfs
                  ? 'OPFS Web Worker'
                  : 'Guarded Memory Blob'}
            </div>
            <div style={{ fontSize: '0.76rem', marginTop: 4, color: 'var(--md-sys-color-on-surface-variant)' }}>
              Zero full-file RAM buffering
            </div>
          </div>

          <div className="m3-card" style={{ padding: 14, borderRadius: 'var(--md-shape-md)' }}>
            <div style={{ fontSize: '0.76rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
              Serverless Discovery Store
            </div>
            <div style={{ fontWeight: 700, marginTop: 4 }}>
              {networkStatus.storageMode === 'kv'
                ? 'Vercel KV / Upstash Redis'
                : 'Ephemeral Function Memory'}
            </div>
            <div className="mono" style={{ fontSize: '0.75rem', marginTop: 4 }}>
              Scope: {networkStatus.networkId ? networkStatus.networkId.slice(0, 10) : 'Connecting...'}
            </div>
          </div>
        </div>

        {networkStatus.storageMode === 'memory' && !networkStatus.isLocalDev && (
          <p
            style={{
              margin: '14px 0 0',
              fontSize: '0.82rem',
              color: 'var(--md-sys-color-on-surface-variant)',
              lineHeight: 1.45,
            }}
          >
            <strong>Vercel Production Tip:</strong> For multi-instance automatic peer discovery across
            serverless invocations, connect free <strong>Upstash Redis / Vercel KV</strong> in your
            Vercel project storage settings (auto-injects{' '}
            <code className="mono">KV_REST_API_URL</code>). Direct QR Pairing always works with zero
            storage.
          </p>
        )}

        {isSafari && !safariLanUnlocked && (
          <div style={{ marginTop: 14 }}>
            <button type="button" className="m3-btn m3-btn-sm m3-btn-outlined" onClick={onUnlockSafari}>
              Unlock Safari Local Wi-Fi Host Candidates
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
