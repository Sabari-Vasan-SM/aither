import {
  FileUp,
  Pause,
  Play,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { DirectConnectedPeer } from '../state/useAitherStore';
import type { ActiveTransfer, NetworkStatus, PeerInfo, StagedFileItem } from '../types/protocol';
import { formatBytes, formatEta, formatSpeed } from '../utils/sanitize';
import { DeviceRadar } from './DeviceRadar';
import {
  ExpressiveProgressBar,
  FileCategoryBadge,
  StatusPill,
} from './MaterialComponents';

interface SendViewProps {
  localPeer: PeerInfo;
  peers: PeerInfo[];
  selectedPeerId: string | null;
  onSelectPeer: (peerId: string | null) => void;
  networkStatus: NetworkStatus;
  roomCode: string;
  directConnected: DirectConnectedPeer | null;
  onClearDirectPair: () => void;
  onOpenDirectPair: () => void;
  onRefreshPeers: () => void;
  stagedFiles: StagedFileItem[];
  onAddFiles: (files: FileList | File[]) => void;
  onRemoveFile: (id: string) => void;
  onClearFiles: () => void;
  onStartSend: () => void;
  outgoingTransfers: ActiveTransfer[];
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
  onRetry: (transfer: ActiveTransfer) => void;
  onDismiss: (id: string) => void;
}

export function SendView({
  localPeer,
  peers,
  selectedPeerId,
  onSelectPeer,
  networkStatus,
  roomCode,
  directConnected,
  onClearDirectPair,
  onOpenDirectPair,
  onRefreshPeers,
  stagedFiles,
  onAddFiles,
  onRemoveFile,
  onClearFiles,
  onStartSend,
  outgoingTransfers,
  onPause,
  onResume,
  onCancel,
  onRetry,
  onDismiss,
}: SendViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const selectedPeer = peers.find((p) => p.peerId === selectedPeerId) ?? null;
  const totalStagedBytes = stagedFiles.reduce((sum, item) => sum + item.size, 0);
  const canSend = stagedFiles.length > 0 && (Boolean(selectedPeer) || Boolean(directConnected));

  const targetLabel = selectedPeer
    ? selectedPeer.alias
    : directConnected
      ? directConnected.alias
      : 'Select a Device';

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onAddFiles(e.dataTransfer.files);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="two-col-grid">
        <DeviceRadar
          localPeer={localPeer}
          peers={peers}
          selectedPeerId={selectedPeerId}
          onSelectPeer={onSelectPeer}
          networkStatus={networkStatus}
          roomCode={roomCode}
          directConnected={directConnected}
          onRefresh={onRefreshPeers}
          onOpenDirectPair={onOpenDirectPair}
          onClearDirectPair={onClearDirectPair}
        />

        {/* File Staging Card */}
        <section className="m3-card m3-card-elevated">
          <div className="section-header">
            <div>
              <h2 className="section-title">
                <FileUp size={20} style={{ color: 'var(--md-sys-color-primary)' }} />
                Select Files to Send
              </h2>
              <p className="section-subtitle">
                Images, videos, documents, ZIPs, or large archives — streamed without loading into RAM
              </p>
            </div>
            {stagedFiles.length > 0 && (
              <button
                type="button"
                className="m3-btn m3-btn-sm m3-btn-outlined"
                onClick={onClearFiles}
              >
                <Trash2 size={14} /> Clear
              </button>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onAddFiles(e.target.files);
              }
              e.target.value = '';
            }}
          />

          <div
            className={`dropzone ${isDragging ? 'dragging' : ''}`}
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
          >
            <div className="dropzone-icon">
              <FileUp size={26} />
            </div>
            <div style={{ fontWeight: 750, fontSize: '1.02rem' }}>
              Drop files here or tap to browse
            </div>
            <div style={{ fontSize: '0.84rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
              Multi-file batches up to 500 files · Direct encrypted LAN P2P
            </div>
          </div>

          {stagedFiles.length > 0 && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                marginTop: 16,
                maxHeight: 280,
                overflowY: 'auto',
                paddingRight: 2,
              }}
            >
              {stagedFiles.map((item) => (
                <div key={item.id} className="file-row">
                  <FileCategoryBadge
                    name={item.sanitizedName}
                    mimeType={item.mimeType}
                    previewUrl={item.previewUrl}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 650,
                        fontSize: '0.9rem',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.sanitizedName}
                    </div>
                    <div
                      className="mono"
                      style={{ fontSize: '0.76rem', color: 'var(--md-sys-color-on-surface-variant)' }}
                    >
                      {formatBytes(item.size)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="m3-icon-btn"
                    style={{ width: 32, height: 32 }}
                    onClick={() => onRemoveFile(item.id)}
                    aria-label={`Remove ${item.sanitizedName}`}
                  >
                    <X size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div
            style={{
              marginTop: 18,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ fontSize: '0.86rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
              {stagedFiles.length === 0
                ? 'No files staged yet'
                : `${stagedFiles.length} file${stagedFiles.length === 1 ? '' : 's'} · ${formatBytes(totalStagedBytes)}`}
            </div>

            <button
              type="button"
              className="m3-btn m3-btn-lg m3-btn-filled"
              disabled={!canSend}
              onClick={onStartSend}
            >
              <Send size={18} />
              {canSend
                ? `Send to ${targetLabel}`
                : stagedFiles.length === 0
                  ? 'Add Files First'
                  : 'Select a Device'}
            </button>
          </div>
        </section>
      </div>

      {/* Active & Recent Outgoing Transfers */}
      {outgoingTransfers.length > 0 && (
        <section className="m3-card">
          <div className="section-header">
            <h2 className="section-title">Outgoing Transfers</h2>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {outgoingTransfers.map((tx) => {
              const pct =
                tx.totalBytes > 0 ? Math.min(100, (tx.transferredBytes / tx.totalBytes) * 100) : 100;
              const isActive =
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
                      gap: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 750, fontSize: '0.96rem' }}>
                        To {tx.peer.alias}{' '}
                        <span style={{ fontWeight: 500, color: 'var(--md-sys-color-on-surface-variant)' }}>
                          ({tx.files.length} file{tx.files.length === 1 ? '' : 's'})
                        </span>
                      </div>
                      <div
                        className="mono"
                        style={{ fontSize: '0.78rem', color: 'var(--md-sys-color-on-surface-variant)' }}
                      >
                        Verify Code: {tx.verificationCode} · {formatBytes(tx.transferredBytes)} /{' '}
                        {formatBytes(tx.totalBytes)}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <StatusPill status={tx.status} />
                      {tx.status === 'transferring' && (
                        <button
                          type="button"
                          className="m3-icon-btn"
                          onClick={() => onPause(tx.transferId)}
                          title="Pause transfer"
                        >
                          <Pause size={15} />
                        </button>
                      )}
                      {tx.status === 'paused' && (
                        <button
                          type="button"
                          className="m3-icon-btn"
                          onClick={() => onResume(tx.transferId)}
                          title="Resume transfer"
                        >
                          <Play size={15} />
                        </button>
                      )}
                      {isActive ? (
                        <button
                          type="button"
                          className="m3-icon-btn"
                          onClick={() => onCancel(tx.transferId)}
                          title="Cancel transfer"
                        >
                          <X size={15} />
                        </button>
                      ) : (
                        <>
                          {(tx.status === 'failed' || tx.status === 'interrupted') && (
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
                      {tx.status === 'transferring' ? `ETA ${formatEta(tx.etaSeconds)}` : tx.errorMessage ?? ''}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
