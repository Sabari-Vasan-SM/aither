import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  History,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { ActiveTransfer, TransferHistoryEntry } from '../types/protocol';
import { formatBytes, formatEta, formatSpeed } from '../utils/sanitize';
import { ExpressiveProgressBar, StatusPill } from './MaterialComponents';

interface TransfersViewProps {
  activeTransfers: ActiveTransfer[];
  history: TransferHistoryEntry[];
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
  onRetry: (transfer: ActiveTransfer) => void;
  onDismiss: (id: string) => void;
  onDownloadFile: (file: ActiveTransfer['files'][number]) => void;
  onClearHistory: () => void;
}

export function TransfersView({
  activeTransfers,
  history,
  onPause,
  onResume,
  onCancel,
  onRetry,
  onDismiss,
  onDownloadFile,
  onClearHistory,
}: TransfersViewProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Live Session Transfers */}
      <section className="m3-card m3-card-elevated">
        <div className="section-header">
          <div>
            <h2 className="section-title">
              <Activity size={20} style={{ color: 'var(--md-sys-color-primary)' }} />
              Live Session Transfers
            </h2>
            <p className="section-subtitle">
              Real-time upload and download streams across all connected devices
            </p>
          </div>
        </div>

        {activeTransfers.length === 0 ? (
          <div
            style={{
              padding: '28px 16px',
              textAlign: 'center',
              color: 'var(--md-sys-color-on-surface-variant)',
              fontSize: '0.9rem',
            }}
          >
            No active transfers in this session.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {activeTransfers.map((tx) => {
              const pct =
                tx.totalBytes > 0 ? Math.min(100, (tx.transferredBytes / tx.totalBytes) * 100) : 100;
              const isLive =
                tx.status === 'connecting' ||
                tx.status === 'awaiting_approval' ||
                tx.status === 'transferring' ||
                tx.status === 'paused';

              return (
                <div
                  key={tx.transferId}
                  style={{
                    padding: 16,
                    borderRadius: 'var(--md-shape-lg)',
                    background: 'var(--md-sys-color-surface-container)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 12,
                          background:
                            tx.direction === 'send'
                              ? 'var(--md-sys-color-primary-container)'
                              : 'var(--md-sys-color-secondary-container)',
                          color:
                            tx.direction === 'send'
                              ? 'var(--md-sys-color-on-primary-container)'
                              : 'var(--md-sys-color-on-secondary-container)',
                          display: 'grid',
                          placeItems: 'center',
                        }}
                      >
                        {tx.direction === 'send' ? (
                          <ArrowUpRight size={18} />
                        ) : (
                          <ArrowDownLeft size={18} />
                        )}
                      </div>
                      <div>
                        <div style={{ fontWeight: 750 }}>
                          {tx.direction === 'send' ? 'Sent to' : 'Received from'} {tx.peer.alias}
                        </div>
                        <div
                          className="mono"
                          style={{ fontSize: '0.77rem', color: 'var(--md-sys-color-on-surface-variant)' }}
                        >
                          {tx.files.length} file{tx.files.length === 1 ? '' : 's'} ·{' '}
                          {formatBytes(tx.transferredBytes)} / {formatBytes(tx.totalBytes)} · Route:{' '}
                          {tx.iceRoute}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <StatusPill status={tx.status} />
                      {tx.direction === 'send' && tx.status === 'transferring' && (
                        <button
                          type="button"
                          className="m3-icon-btn"
                          onClick={() => onPause(tx.transferId)}
                          title="Pause"
                        >
                          <Pause size={15} />
                        </button>
                      )}
                      {tx.direction === 'send' && tx.status === 'paused' && (
                        <button
                          type="button"
                          className="m3-icon-btn"
                          onClick={() => onResume(tx.transferId)}
                          title="Resume"
                        >
                          <Play size={15} />
                        </button>
                      )}
                      {isLive ? (
                        <button
                          type="button"
                          className="m3-icon-btn"
                          onClick={() => onCancel(tx.transferId)}
                          title="Cancel"
                        >
                          <X size={15} />
                        </button>
                      ) : (
                        <>
                          {tx.direction === 'send' &&
                            (tx.status === 'failed' || tx.status === 'interrupted') && (
                              <button
                                type="button"
                                className="m3-btn m3-btn-sm m3-btn-tonal"
                                onClick={() => onRetry(tx)}
                              >
                                <RotateCcw size={14} /> Retry
                              </button>
                            )}
                          <button
                            type="button"
                            className="m3-icon-btn"
                            onClick={() => onDismiss(tx.transferId)}
                            title="Dismiss"
                          >
                            <X size={15} />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <ExpressiveProgressBar percent={pct} status={tx.status} />

                  <div
                    className="mono"
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.78rem',
                      color: 'var(--md-sys-color-on-surface-variant)',
                    }}
                  >
                    <span>
                      {pct.toFixed(1)}% · {formatSpeed(tx.speedBytesPerSec)}
                    </span>
                    <span>
                      {tx.status === 'transferring'
                        ? `ETA ${formatEta(tx.etaSeconds)}`
                        : tx.errorMessage ?? ''}
                    </span>
                  </div>

                  {tx.direction === 'receive' &&
                    tx.status === 'completed' &&
                    tx.files.some((f) => f.downloadUrl) && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                        {tx.files
                          .filter((f) => f.downloadUrl)
                          .map((f) => (
                            <button
                              key={f.fileIndex}
                              type="button"
                              className="m3-btn m3-btn-sm m3-btn-tonal"
                              onClick={() => onDownloadFile(f)}
                            >
                              <Download size={13} /> {f.name}
                            </button>
                          ))}
                      </div>
                    )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Persisted Transfer History */}
      <section className="m3-card">
        <div className="section-header">
          <div>
            <h2 className="section-title">
              <History size={20} style={{ color: 'var(--md-sys-color-secondary)' }} />
              Transfer History
            </h2>
            <p className="section-subtitle">
              Saved locally in browser IndexedDB (never uploaded to any server)
            </p>
          </div>
          {history.length > 0 && (
            <button
              type="button"
              className="m3-btn m3-btn-sm m3-btn-outlined"
              onClick={onClearHistory}
            >
              <Trash2 size={14} /> Clear History
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div
            style={{
              padding: '28px 16px',
              textAlign: 'center',
              color: 'var(--md-sys-color-on-surface-variant)',
              fontSize: '0.9rem',
            }}
          >
            Completed, rejected, or interrupted transfers will appear here.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {history.map((entry) => (
              <div key={entry.transferId} className="file-row" style={{ padding: '12px 14px' }}>
                <div
                  className="file-cat-icon"
                  style={{
                    background:
                      entry.direction === 'send'
                        ? 'var(--md-sys-color-primary-container)'
                        : 'var(--md-sys-color-secondary-container)',
                    color:
                      entry.direction === 'send'
                        ? 'var(--md-sys-color-on-primary-container)'
                        : 'var(--md-sys-color-on-secondary-container)',
                  }}
                >
                  {entry.direction === 'send' ? (
                    <ArrowUpRight size={18} />
                  ) : (
                    <ArrowDownLeft size={18} />
                  )}
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                    {entry.fileSummary}
                  </div>
                  <div
                    style={{
                      fontSize: '0.78rem',
                      color: 'var(--md-sys-color-on-surface-variant)',
                      marginTop: 2,
                    }}
                  >
                    {entry.direction === 'send' ? 'To' : 'From'} {entry.peerAlias} ({entry.peerOs} ·{' '}
                    {entry.peerBrowser}) ·{' '}
                    <span className="mono">
                      {formatBytes(entry.totalBytes)} · {formatSpeed(entry.averageSpeedBps)}
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'flex-end',
                    gap: 4,
                  }}
                >
                  <StatusPill status={entry.status} />
                  <span
                    className="mono"
                    style={{ fontSize: '0.7rem', color: 'var(--md-sys-color-on-surface-variant)' }}
                  >
                    {new Date(entry.startedAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
