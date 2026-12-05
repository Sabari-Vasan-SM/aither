import { useEffect, useRef, useState } from 'react';
import type { NetworkStatus, PeerInfo } from '../types/protocol';
import { MsIcon, QrCodeSvg, deviceMsIconName } from './MaterialComponents';

export type AppTab = 'home' | 'send' | 'transfers' | 'history' | 'settings';

interface NavigationShellProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  localPeer: PeerInfo;
  networkStatus: NetworkStatus;
  appliedTheme: 'light' | 'dark';
  onToggleTheme: () => void;
  pendingOfferCount: number;
  activeTransferCount: number;
  children: React.ReactNode;
}

export function NavigationShell({
  activeTab,
  onTabChange,
  localPeer,
  networkStatus,
  appliedTheme,
  onToggleTheme,
  pendingOfferCount,
  activeTransferCount,
  children,
}: NavigationShellProps) {
  const [showUrlQr, setShowUrlQr] = useState(false);
  const [isNavShrunk, setIsNavShrunk] = useState(false);
  const lastScrollYRef = useRef(0);

  useEffect(() => {
    setIsNavShrunk(false);
    lastScrollYRef.current = typeof window !== 'undefined' ? window.scrollY : 0;
  }, [activeTab]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    lastScrollYRef.current = window.scrollY;
    let rafId = 0;

    const handleScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const currentY = Math.max(0, window.scrollY);
        const delta = currentY - lastScrollYRef.current;

        if (currentY <= 16) {
          setIsNavShrunk(false);
        } else if (delta > 8 && currentY > 28) {
          setIsNavShrunk(true);
        } else if (delta < -8) {
          setIsNavShrunk(false);
        }

        lastScrollYRef.current = currentY;
      });
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const desktopNavItems: Array<{ id: AppTab; label: string; badge?: number }> = [
    { id: 'home', label: 'Home' },
    { id: 'send', label: 'Send' },
    {
      id: 'transfers',
      label: 'Transfers',
      badge: activeTransferCount + pendingOfferCount || undefined,
    },
    { id: 'history', label: 'History' },
    { id: 'settings', label: 'Settings' },
  ];

  const mobileNavItems: Array<{
    id: AppTab;
    label: string;
    icon: string;
    badge?: number;
  }> = [
    { id: 'home', label: 'Home', icon: 'radar' },
    { id: 'send', label: 'Send', icon: 'arrow_upward' },
    {
      id: 'transfers',
      label: 'Transfers',
      icon: 'swap_horiz',
      badge: activeTransferCount + pendingOfferCount || undefined,
    },
    { id: 'history', label: 'History', icon: 'schedule' },
    { id: 'settings', label: 'Settings', icon: 'tune' },
  ];

  const tabTitles: Record<AppTab, string> = {
    home: 'Home',
    send: 'Send',
    transfers: 'Transfers',
    history: 'History',
    settings: 'Settings',
  };

  const shareUrl = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div className="stitch-shell">
      <header className="stitch-header">
        <div className="stitch-header-inner">
          {/* Brand + Mobile Breadcrumb */}
          <div className="stitch-brand">
            <button
              type="button"
              onClick={() => onTabChange('home')}
              style={{
                border: 'none',
                background: 'transparent',
                padding: 0,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              <span className="stitch-brand-name">
                Aither
                <span className="stitch-brand-dot" />
              </span>
            </button>
            <span className="stitch-brand-tagline">Files flow freely</span>
            <span className="stitch-mobile-crumb">
              <span style={{ color: 'var(--md-sys-color-outline-variant)' }}>/</span>
              <span>{tabTitles[activeTab]}</span>
            </span>
          </div>

          {/* Desktop Segmented Navigation Pills */}
          <nav className="stitch-nav-pills" aria-label="Primary navigation">
            {desktopNavItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`stitch-nav-btn ${activeTab === item.id ? 'active' : ''}`}
                onClick={() => onTabChange(item.id)}
              >
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span className="stitch-nav-count">{item.badge}</span>
                )}
              </button>
            ))}
          </nav>

          {/* Status & Utility Controls */}
          <div className="stitch-header-right">
            <div
              className="stitch-status-pill"
              title={
                networkStatus.connected
                  ? `Wi-Fi Scope: ${networkStatus.networkId.slice(0, 10)}`
                  : networkStatus.error
              }
            >
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: networkStatus.connected
                    ? 'var(--md-sys-color-primary)'
                    : 'var(--md-sys-color-error)',
                }}
              />
              <span>
                {networkStatus.connected
                  ? networkStatus.isLocalDev
                    ? 'Online · Local Wi-Fi (Dev)'
                    : 'Online · Local Wi-Fi'
                  : 'Reconnecting...'}
              </span>
            </div>

            <div className="stitch-device-pill" title="Current device node">
              <MsIcon
                name={deviceMsIconName(localPeer.deviceType)}
                size={15}
              />
              <span
                style={{
                  maxWidth: 132,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontWeight: 500,
                }}
              >
                {localPeer.alias}
              </span>
              <span className="mono" style={{ color: 'var(--md-sys-color-outline)' }}>
                ({localPeer.os})
              </span>
            </div>

            <button
              type="button"
              className="st-icon-btn"
              onClick={() => setShowUrlQr(true)}
              title="Open URL QR code on another device"
              aria-label="Open QR code to connect another device"
            >
              <MsIcon name="qr_code_2" size={19} />
            </button>

            <button
              type="button"
              className="st-icon-btn"
              onClick={onToggleTheme}
              title={`Switch to ${appliedTheme === 'dark' ? 'light' : 'dark'} theme`}
              aria-label="Toggle light or dark theme"
            >
              <MsIcon name={appliedTheme === 'dark' ? 'light_mode' : 'dark_mode'} size={18} />
            </button>

            <button
              type="button"
              className="st-avatar-btn"
              onClick={() => onTabChange('settings')}
              title="Device identity & security settings"
              aria-label="Device identity and settings"
            >
              <MsIcon name="person" size={18} />
            </button>
          </div>
        </div>
      </header>

      <main className="stitch-main">
        <div className="stitch-container">{children}</div>
      </main>

      <footer className="stitch-footer">
        <div className="stitch-footer-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <MsIcon name="lock" size={15} />
            <span>Aither P2P · End-to-end encrypted WebRTC local transport</span>
          </div>
          <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span>DTLS 1.3 LAN</span>
            <span style={{ color: 'var(--md-sys-color-outline-variant)' }}>•</span>
            <span>
              {networkStatus.storageMode === 'kv'
                ? 'KV Discovery'
                : networkStatus.storageMode === 'wss-e2ee'
                  ? 'E2EE WSS Discovery'
                  : 'Ephemeral Discovery'}
            </span>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Navigation */}
      <nav
        className={`stitch-bottom-nav ${isNavShrunk ? 'is-shrunk' : ''}`}
        aria-label="Mobile navigation"
      >
        {mobileNavItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`stitch-bottom-tab ${activeTab === item.id ? 'active' : ''}`}
            onClick={() => onTabChange(item.id)}
          >
            <span style={{ position: 'relative', display: 'inline-flex' }}>
              <MsIcon name={item.icon} size={22} />
              {item.badge !== undefined && (
                <span
                  className="stitch-nav-count"
                  style={{ position: 'absolute', top: -4, right: -10, transform: 'scale(0.85)' }}
                >
                  {item.badge}
                </span>
              )}
            </span>
            <span className="stitch-bottom-label">{item.label}</span>
          </button>
        ))}
      </nav>

      {showUrlQr && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Open Aither on another device"
          onClick={() => setShowUrlQr(false)}
        >
          <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 12,
                marginBottom: 16,
              }}
            >
              <div>
                <h2 className="st-headline-sm">Open on Another Device</h2>
                <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                  Scan this QR code from a phone or tablet on the same Wi-Fi network.
                </p>
              </div>
              <button
                type="button"
                className="st-icon-btn"
                onClick={() => setShowUrlQr(false)}
                aria-label="Close"
              >
                <MsIcon name="close" size={18} />
              </button>
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 14,
                padding: '10px 0',
              }}
            >
              <QrCodeSvg value={shareUrl} size={205} />
              <div className="st-pill mono" style={{ maxWidth: '100%', overflowWrap: 'anywhere' }}>
                {shareUrl}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
