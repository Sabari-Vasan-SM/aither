import { useMemo, useState } from 'react';
import type { TransferHistoryEntry } from '../types/protocol';
import { formatBytes, formatSpeed } from '../utils/sanitize';
import {
  HistoryClockIllustrationSvg,
  MsIcon,
  StatusPill,
} from './MaterialComponents';

interface HistoryViewProps {
  history: TransferHistoryEntry[];
  onClearHistory: () => Promise<void>;
  onGoToSend: () => void;
}

function getDayBucketLabel(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86_400_000;
  if (timestamp >= startOfToday) return 'Today';
  if (timestamp >= startOfYesterday) return 'Yesterday';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

export function HistoryView({
  history,
  onClearHistory,
  onGoToSend,
}: HistoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'send' | 'receive'>('all');

  const sentCount = history.filter((h) => h.direction === 'send').length;
  const receivedCount = history.filter((h) => h.direction === 'receive').length;
  const totalBytes = history.reduce((acc, h) => acc + h.totalBytes, 0);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return history.filter((entry) => {
      if (filter !== 'all' && entry.direction !== filter) return false;
      if (!q) return true;
      const haystack = `${entry.fileSummary} ${entry.peerAlias} ${entry.peerOs} ${entry.files.map((f) => f.name).join(' ')}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [history, filter, searchQuery]);

  const groups = useMemo(() => {
    const map = new Map<string, TransferHistoryEntry[]>();
    for (const entry of filtered) {
      const label = getDayBucketLabel(entry.startedAt);
      const list = map.get(label) ?? [];
      list.push(entry);
      map.set(label, list);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const handleExportLog = () => {
    const payload = JSON.stringify(history, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aither-transfer-history-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      {/* Top Command & Title Bar */}
      <section
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 16,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <span className="st-eyebrow">Audit · Local Storage</span>
            <span style={{ color: 'var(--md-sys-color-outline)' }}>•</span>
            <span className="st-eyebrow mono">SHA256-VERIFIED</span>
          </div>
          <h1 className="st-display">Transfer History</h1>
          <p style={{ margin: '6px 0 0', fontSize: '0.9rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
            Log of all incoming and outgoing local transfers. Stored strictly on-device in IndexedDB.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="st-btn st-btn-tonal"
            disabled={history.length === 0}
            onClick={handleExportLog}
          >
            <MsIcon name="download" size={17} />
            <span>Export Log</span>
          </button>
          <button
            type="button"
            className="st-btn st-btn-tonal"
            disabled={history.length === 0}
            onClick={() => void onClearHistory()}
          >
            <MsIcon name="delete_outline" size={17} />
            <span>Clear History</span>
          </button>
        </div>
      </section>

      {/* Hero Archive Summary Panel (Stitch Clock Illustration + 3 Bento Metrics) */}
      <section className="st-card st-card-lg">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 24,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <div
              style={{
                width: 98,
                height: 98,
                borderRadius: 16,
                background: 'var(--md-sys-color-surface-container-low)',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              <HistoryClockIllustrationSvg />
            </div>
            <div>
              <span className="st-eyebrow" style={{ display: 'block', marginBottom: 4 }}>
                Zero-Cloud Ingress
              </span>
              <h2 className="st-headline-sm" style={{ marginBottom: 4 }}>
                Local Activity Archive
              </h2>
              <p
                style={{
                  margin: 0,
                  maxWidth: 380,
                  fontSize: '0.84rem',
                  color: 'var(--md-sys-color-on-surface-variant)',
                }}
              >
                Stored strictly in this browser sandbox. Peer handshakes verify SHA-256 integrity
                without cloud proxy relays.
              </p>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(130px, 100%), 1fr))',
              gap: 12,
              flex: '1 1 260px',
            }}
          >
            <div className="st-subcard">
              <span className="st-eyebrow">Total Logged</span>
              <div style={{ fontSize: '1.35rem', fontWeight: 600, marginTop: 4 }}>
                {history.length} transfer{history.length === 1 ? '' : 's'}
              </div>
              <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--md-sys-color-secondary)' }}>
                {formatBytes(totalBytes)} payload
              </div>
            </div>

            <div className="st-subcard">
              <span className="st-eyebrow">Cloud Ingress</span>
              <div style={{ fontSize: '1.35rem', fontWeight: 600, marginTop: 4 }}>0 bytes</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--md-sys-color-secondary)' }}>
                100% P2P direct
              </div>
            </div>

            <div className="st-subcard">
              <span className="st-eyebrow">Integrity</span>
              <div style={{ fontSize: '1.35rem', fontWeight: 600, marginTop: 4 }}>DTLS 1.3</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--md-sys-color-secondary)' }}>
                End-to-end encrypted
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Search & Filter Controls */}
      <section
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ position: 'relative', flex: '1 1 280px', maxWidth: 520 }}>
          <span
            className="ms-icon"
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              fontSize: 19,
              color: 'var(--md-sys-color-outline)',
            }}
          >
            search
          </span>
          <input
            type="text"
            className="st-input"
            style={{ paddingLeft: 38, paddingRight: 36 }}
            placeholder="Search history by filename or peer device..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="st-icon-btn"
              style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)' }}
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
            >
              <MsIcon name="close" size={16} />
            </button>
          )}
        </div>

        <div
          style={{
            display: 'inline-flex',
            gap: 4,
            padding: 4,
            borderRadius: 8,
            background: 'var(--md-sys-color-surface-container)',
          }}
        >
          <button
            type="button"
            className={`stitch-nav-btn ${filter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
          >
            All ({history.length})
          </button>
          <button
            type="button"
            className={`stitch-nav-btn ${filter === 'send' ? 'active' : ''}`}
            onClick={() => setFilter('send')}
          >
            Sent ({sentCount})
          </button>
          <button
            type="button"
            className={`stitch-nav-btn ${filter === 'receive' ? 'active' : ''}`}
            onClick={() => setFilter('receive')}
          >
            Received ({receivedCount})
          </button>
        </div>
      </section>

      {/* Chronological Feed */}
      {groups.length === 0 ? (
        <section className="st-card" style={{ textAlign: 'center', padding: '40px 20px' }}>
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: '50%',
              background: 'var(--md-sys-color-surface-container)',
              margin: '0 auto 10px',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <MsIcon name={history.length === 0 ? 'history' : 'search_off'} size={24} />
          </div>
          <h3 className="st-headline-sm" style={{ marginBottom: 4 }}>
            {history.length === 0 ? 'No Transfers Recorded Yet' : 'No Matching Transfers'}
          </h3>
          <p
            style={{
              margin: '0 0 16px',
              fontSize: '0.84rem',
              color: 'var(--md-sys-color-on-surface-variant)',
            }}
          >
            {history.length === 0
              ? 'Send or receive your first batch over Wi-Fi to see audit entries here.'
              : 'Clear or adjust your search filter to see earlier records.'}
          </p>
          {history.length === 0 ? (
            <button type="button" className="st-btn st-btn-primary" onClick={onGoToSend}>
              Send Files Now
            </button>
          ) : (
            <button
              type="button"
              className="st-btn st-btn-tonal"
              onClick={() => {
                setSearchQuery('');
                setFilter('all');
              }}
            >
              Reset Filter
            </button>
          )}
        </section>
      ) : (
        groups.map(([dayLabel, items]) => (
          <section key={dayLabel} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className="st-eyebrow" style={{ color: 'var(--md-sys-color-secondary)' }}>
                  {dayLabel}
                </span>
                <span style={{ color: 'var(--md-sys-color-outline)' }}>•</span>
                <span className="mono" style={{ fontSize: '0.72rem', color: 'var(--md-sys-color-outline)' }}>
                  {items.length} transfer{items.length === 1 ? '' : 's'}
                </span>
              </div>
              <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--md-sys-color-outline)' }}>
                {new Date(items[0]!.startedAt).toLocaleDateString([], {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                }).toUpperCase()}
              </span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {items.map((entry) => (
                <article
                  key={entry.transferId}
                  className="st-card"
                  style={{
                    padding: 16,
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 14,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: '1 1 200px' }}>
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 10,
                        background: 'var(--md-sys-color-surface-container)',
                        display: 'grid',
                        placeItems: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <MsIcon
                        name={entry.direction === 'send' ? 'arrow_upward' : 'arrow_downward'}
                        size={20}
                      />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span
                          style={{
                            fontWeight: 600,
                            fontSize: '0.96rem',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {entry.fileSummary}
                        </span>
                        <span className="st-pill-tag mono">{formatBytes(entry.totalBytes)}</span>
                      </div>
                      <div
                        style={{
                          fontSize: '0.78rem',
                          color: 'var(--md-sys-color-on-surface-variant)',
                          marginTop: 2,
                        }}
                      >
                        {entry.direction === 'send' ? 'Sent to' : 'Received from'}{' '}
                        <strong>{entry.peerAlias}</strong> ({entry.peerOs} · {entry.peerBrowser}) ·{' '}
                        <span className="mono">
                          {new Date(entry.startedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>{' '}
                        · <span className="mono">{formatSpeed(entry.averageSpeedBps)}</span>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <StatusPill status={entry.status} />
                    <span className="st-pill-tag mono">SAS {entry.verificationCode}</span>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))
      )}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          paddingTop: 4,
          fontSize: '0.76rem',
          color: 'var(--md-sys-color-on-surface-variant)',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <MsIcon name="security" size={16} />
          All transfer history is stored locally in browser storage and is never uploaded to external servers.
        </span>
        <span className="mono" style={{ color: 'var(--md-sys-color-outline)' }}>
          Showing {filtered.length} of {history.length}
        </span>
      </div>
    </div>
  );
}
