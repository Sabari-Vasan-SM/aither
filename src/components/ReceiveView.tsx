import {
  Archive,
  CheckCircle2,
  Download,
  Lock,
  PauseCircle,
  QrCode,
  Radio,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { PendingIncomingOffer } from '../state/useAitherStore';
import type { ActiveTransfer, PeerInfo } from '../types/protocol';
import { formatBytes, formatEta, formatSpeed } from '../utils/sanitize';
import {
  ExpressiveProgressBar,
  FileCategoryBadge,
  StatusPill,
} from './MaterialComponents';

interface ReceiveViewProps {
  localPeer: PeerInfo;
  acceptingTransfers: boolean;
  onToggleAccepting: (val: boolean) => void;
  requirePin: boolean;
  isSafari: boolean;
  safariLanUnlocked: boolean;
  onUnlockSafari: () => void;
  onOpenDirectPair: () => void;
  incomingOffers: PendingIncomingOffer[];
  onOpenOfferModal: () => void;
  incomingTransfers: ActiveTransfer[];
  onDownloadFile: (file: ActiveTransfer['files'][number]) => void;
  onDownloadZip: (transfer: ActiveTransfer, onProgress?: (pct: number) => void) => Promise<void>;
  onCancelTransfer: (id: string) => void;
  onDismissTransfer: (id: string) => void;
}

export function ReceiveView({
  localPeer,
  acceptingTransfers,
  onToggleAccepting,
  requirePin,
  isSafari,
  safariLanUnlocked,
  onUnlockSafari,
  onOpenDirectPair,
  incomingOffers,
  onOpenOfferModal,
  incomingTransfers,
  onDownloadFile,
  onDownloadZip,
  onCancelTransfer,
  onDismissTransfer,
}: ReceiveViewProps) {
  const [zipBusyId, setZipBusyId] = useState<string | null>(null);
  const [zipProgress, setZipProgress] = useState(0);

  const handleZip = async (tx: ActiveTransfer) => {
    setZipBusyId(tx.transferId);
    setZipProgress(0);
    try {
      await onDownloadZip(tx, setZipProgress);
    } finally {
      setZipBusyId(null);
      setZipProgress(0);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Receiving Readiness Hero Card */}
      <section className="m3-card m3-card-tonal">
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <div
              style={{
                width: 54,
                height: 54,
                borderRadius: 18,
                background: 'var(--md-sys-color-primary)',
                color: 'var(--md-sys-color-on-primary)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              {acceptingTransfers ? <Radio size={26} /> : <PauseCircle size={26} />}
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: '1.15rem', letterSpacing: '-0.02em' }}>
                {acceptingTransfers ? `Listening as “${localPeer.alias}”` : 'Receiving Paused'}
              </div>
              <div style={{ fontSize: '0.86rem', opacity: 0.88, marginTop: 2 }}>
                {acceptingTransfers
                  ? 'Other devices on your Wi-Fi can send you files after your explicit approval.'
                  : 'Incoming file offers are automatically declined while paused.'}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {requirePin && (
              <span className="m3-pill m3-pill-warning">
                <Lock size={13} /> PIN Protected
              </span>
            )}
            <button
              type="button"
              className="m3-btn m3-btn-tonal"
              onClick={onOpenDirectPair}
            >
              <QrCode size={16} /> Direct QR Pair
            </button>
            <button
              type="button"
              className={`m3-btn ${acceptingTransfers ? 'm3-btn-outlined' : 'm3-btn-filled'}`}
              onClick={() => onToggleAccepting(!acceptingTransfers)}
            >
              {acceptingTransfers ? 'Pause Receiving' : 'Resume Receiving'}
            </button>
          </div>
        </div>
      </section>

      {/* Safari Direct Wi-Fi Notice */}
      {isSafari && !safariLanUnlocked && (
        <section
          className="m3-card"
          style={{
            background: 'var(--md-sys-color-surface-container)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, maxWidth: 680 }}>
            <Shield size={22} style={{ color: 'var(--md-sys-color-primary)', flexShrink: 0 }} />
            <div style={{ fontSize: '0.86rem', lineHeight: 1.45 }}>
              <strong>Safari Local Network Tip:</strong> WebKit restricts local Wi-Fi host candidates
              between two iOS/macOS Safari browsers unless temporary media permission is granted. If
              iPhone-to-iPhone direct LAN transfer stalls, tap to unlock local host discovery.
            </div>
          </div>
          <button type="button" className="m3-btn m3-btn-sm m3-btn-tonal" onClick={onUnlockSafari}>
            <Sparkles size={14} /> Unlock LAN Host Candidates
          </button>
        </section>
      )}

      {/* Pending Offers Banner */}
      {incomingOffers.length > 0 && (
        <section
          className="m3-card"
          style={{
            background: 'var(--md-sys-color-tertiary-container)',
            color: 'var(--md-sys-color-on-tertiary-container)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.02rem' }}>
              {incomingOffers.length} Incoming Transfer Request
              {incomingOffers.length === 1 ? '' : 's'} Waiting Approval
            </div>
            <div style={{ fontSize: '0.84rem', opacity: 0.9 }}>
              From {incomingOffers[0]!.offer.peer.alias} ·{' '}
              {formatBytes(incomingOffers[0]!.offer.totalBytes)}
            </div>
          </div>
          <button type="button" className="m3-btn m3-btn-filled" onClick={onOpenOfferModal}>
            Review & Accept
          </button>
        </section>
      )}

      {/* Incoming / Received Transfers */}
      <section className="m3-card m3-card-elevated">
        <div className="section-header">
          <div>
            <h2 className="section-title">
              <Download size={20} style={{ color: 'var(--md-sys-color-secondary)' }} />
              Received & Active Downloads
            </h2>
            <p className="section-subtitle">
              Files stream straight to disk (File System Access or OPFS Worker) without RAM bloat
            </p>
          </div>
        </div>

        {incomingTransfers.length === 0 ? (
          <div
            style={{
              padding: '36px 16px',
              textAlign: 'center',
              color: 'var(--md-sys-color-on-surface-variant)',
              fontSize: '0.9rem',
            }}
          >
            No incoming files yet. Accepted transfers will appear here in real time.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {incomingTransfers.map((tx) => {
              const pct =
                tx.totalBytes > 0 ? Math.min(100, (tx.transferredBytes / tx.totalBytes) * 100) : 100;
              const downloadableCount = tx.files.filter(
                (f) => f.status === 'completed' && (f.downloadUrl || f.opfsFileName),
              ).length;
              const isBusy =
                tx.status === 'connecting' ||
                tx.status === 'transferring' ||
                tx.status === 'paused';

              return (
                <div
                  key={tx.transferId}
                  style={{
                    padding: 18,
                    borderRadius: 'var(--md-shape-lg)',
                    background: 'var(--md-sys-color-surface-container)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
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
                    <div>
                      <div style={{ fontWeight: 750, fontSize: '1rem' }}>
                        From {tx.peer.alias}{' '}
                        <span style={{ fontWeight: 500, color: 'var(--md-sys-color-on-surface-variant)' }}>
                          ({tx.peer.os} · {tx.peer.browser})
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

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <StatusPill status={tx.status} />
                      {tx.status === 'completed' && downloadableCount > 1 && (
                        <button
                          type="button"
                          className="m3-btn m3-btn-sm m3-btn-tonal"
                          disabled={zipBusyId === tx.transferId}
                          onClick={() => void handleZip(tx)}
                        >
                          <Archive size={14} />
                          {zipBusyId === tx.transferId
                            ? `Zipping ${zipProgress}%`
                            : 'Download All (.zip)'}
                        </button>
                      )}
                      {isBusy ? (
                        <button
                          type="button"
                          className="m3-icon-btn"
                          onClick={() => onCancelTransfer(tx.transferId)}
                          title="Cancel incoming transfer"
                        >
                          <X size={15} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="m3-icon-btn"
                          onClick={() => onDismissTransfer(tx.transferId)}
                          title="Dismiss card"
                        >
                          <X size={15} />
                        </button>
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

                  {/* Per-file download rows */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {tx.files.map((file) => (
                      <div key={file.fileIndex} className="file-row">
                        <FileCategoryBadge name={file.name} mimeType={file.mimeType} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              fontWeight: 650,
                              fontSize: '0.88rem',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {file.name}
                          </div>
                          <div
                            className="mono"
                            style={{
                              fontSize: '0.75rem',
                              color: 'var(--md-sys-color-on-surface-variant)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              flexWrap: 'wrap',
                            }}
                          >
                            <span>
                              {formatBytes(file.transferredBytes)} / {formatBytes(file.size)}
                            </span>
                            {file.verified && (
                              <span style={{ color: 'var(--md-sys-color-success)', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                                <CheckCircle2 size={12} /> SHA-256 Verified
                              </span>
                            )}
                            {file.storageKind === 'fs-access' && file.status === 'completed' && (
                              <span>Saved directly to disk</span>
                            )}
                          </div>
                        </div>

                        {file.status === 'completed' && file.downloadUrl && (
                          <button
                            type="button"
                            className="m3-btn m3-btn-sm m3-btn-filled"
                            onClick={() => onDownloadFile(file)}
                          >
                            <Download size={14} /> Save
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
