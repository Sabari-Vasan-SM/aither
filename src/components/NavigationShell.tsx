import {
  Activity,
  Download,
  Moon,
  QrCode,
  Send,
  Settings,
  Sun,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { NetworkStatus, PeerInfo, ThemePreference } from '../types/protocol';
import { QrCodeSvg } from './MaterialComponents';

export type AppTab = 'send' | 'receive' | 'transfers' | 'settings';

interface NavigationShellProps {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  localPeer: PeerInfo;
  networkStatus: NetworkStatus;
  appliedTheme: 'light' | 'dark';
  themePref: ThemePreference;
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

  const navItems: Array<{
    id: AppTab;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { id: 'send', label: 'Send', icon: <Send size={20} /> },
    {
      id: 'receive',
      label: 'Receive',
      icon: <Download size={20} />,
      badge: pendingOfferCount > 0 ? pendingOfferCount : undefined,
    },
    {
      id: 'transfers',
      label: 'Transfers',
      icon: <Activity size={20} />,
      badge: activeTransferCount > 0 ? activeTransferCount : undefined,
    },
    { id: 'settings', label: 'Settings', icon: <Settings size={20} /> },
  ];

  const pageTitles: Record<AppTab, string> = {
    send: 'Send Files',
    receive: 'Receive Files',
    transfers: 'Transfer Activity',
    settings: 'Settings & Security',
  };

  const shareUrl = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div className="app-shell">
      <div className="shell-body">
        <aside className="nav-rail" aria-label="Primary navigation">
          <div className="brand-mark">
            <div className="brand-logo">
              <Wifi size={22} />
            </div>
            <div className="brand-text">
              <span className="brand-title">Aither</span>
              <span className="brand-sub">LAN Web Share</span>
            </div>
          </div>

          <nav className="nav-items">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                onClick={() => onTabChange(item.id)}
              >
                <span className="nav-item-indicator">
                  {item.icon}
                  {item.badge !== undefined && (
                    <span className="nav-badge">{item.badge}</span>
                  )}
                </span>
                <span className="nav-item-label">{item.label}</span>
              </button>
            ))}
          </nav>

          <div
            style={{
              marginTop: 'auto',
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              alignItems: 'center',
            }}
          >
            <span
              className={`m3-pill ${networkStatus.connected ? 'm3-pill-success' : 'm3-pill-error'}`}
              style={{ width: '100%', justifyContent: 'center', fontSize: '0.72rem' }}
              title={
                networkStatus.connected
                  ? `Wi-Fi Scope: ${networkStatus.networkId.slice(0, 8)}`
                  : networkStatus.error
              }
            >
              {networkStatus.connected ? <Wifi size={13} /> : <WifiOff size={13} />}
              <span className="nav-rail-only-label">
                {networkStatus.connected ? 'LAN Ready' : 'Offline'}
              </span>
            </span>
          </div>
        </aside>

        <main className="main-column">
          <header className="top-app-bar">
            <div className="top-title-group">
              <div className="mobile-brand-chip">
                <Wifi size={18} />
              </div>
              <div>
                <h1 className="page-heading">{pageTitles[activeTab]}</h1>
              </div>
            </div>

            <div className="top-actions">
              <span className="m3-pill m3-pill-primary" title="Your current device name">
                <span>{localPeer.alias}</span>
              </span>

              <button
                type="button"
                className="m3-icon-btn"
                onClick={() => setShowUrlQr(true)}
                title="Open on another device via QR code"
                aria-label="Open on another device via QR code"
              >
                <QrCode size={18} />
              </button>

              <button
                type="button"
                className="m3-icon-btn"
                onClick={onToggleTheme}
                title={`Switch to ${appliedTheme === 'dark' ? 'light' : 'dark'} theme`}
                aria-label="Toggle light or dark theme"
              >
                {appliedTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
              </button>
            </div>
          </header>

          <div className="content-container">{children}</div>
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Mobile navigation">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
            onClick={() => onTabChange(item.id)}
          >
            <span className="nav-item-indicator">
              {item.icon}
              {item.badge !== undefined && <span className="nav-badge">{item.badge}</span>}
            </span>
            <span className="nav-item-label">{item.label}</span>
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
            <div className="section-header">
              <div>
                <h2 className="section-title">Open on Another Device</h2>
                <p className="section-subtitle">
                  Scan this QR code on your phone or tablet connected to the same Wi-Fi network.
                </p>
              </div>
              <button
                type="button"
                className="m3-icon-btn"
                onClick={() => setShowUrlQr(false)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 14,
                padding: '12px 0',
              }}
            >
              <QrCodeSvg value={shareUrl} size={210} />
              <div className="m3-pill mono" style={{ maxWidth: '100%', overflowWrap: 'anywhere' }}>
                {shareUrl}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
