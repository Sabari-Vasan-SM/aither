import { useEffect, useRef, useState } from 'react';
import type { PendingIncomingOffer } from '../state/useAitherStore';
import type { ActiveTransfer, PeerInfo } from '../types/protocol';
import { isIosBrowser } from '../utils/deviceSave';
import { formatBytes, formatEta, formatSpeed } from '../utils/sanitize';
import {
  ExpressiveProgressBar,
  FileCategoryBadge,
  MsIcon,
  StatusPill,
  deviceMsIconName,
} from './MaterialComponents';

interface TransfersViewProps {
  localPeer: PeerInfo;
  activeTransfers: ActiveTransfer[];
  incomingOffers: PendingIncomingOffer[];
  lanIpUnlocked: boolean;
  onOpenOfferModal: () => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onCancel: (id: string) => void;
  onRetry: (transfer: ActiveTransfer) => void;
  onUnlockAndRetry: (transfer: ActiveTransfer) => void;
  onOpenDirectPair: () => void;
  onDismiss: (id: string) => void;
  onDownloadFile: (file: ActiveTransfer['files'][number], transferId?: string) => void;
  onDownloadZip: (transfer: ActiveTransfer, onProgress?: (pct: number) => void) => Promise<void>;
  onGoToSend: () => void;
}

export function TransfersView({
  localPeer,
  activeTransfers,
  incomingOffers,
  lanIpUnlocked,
  onOpenOfferModal,
  onPause,
  onResume,
  onCancel,
  onRetry,
  onUnlockAndRetry,
  onOpenDirectPair,
  onDismiss,
  onDownloadFile,
  onDownloadZip,
  onGoToSend,
}: TransfersViewProps) {
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [zipBusyId, setZipBusyId] = useState<string | null>(null);
  const [zipProgress, setZipProgress] = useState(0);
  const peakSpeedRef = useRef<Map<string, number>>(new Map());

  const focusedTransfer =
    activeTransfers.find((t) => t.transferId === focusedId) ?? activeTransfers[0] ?? null;

  useEffect(() => {
    if (!focusedTransfer) return;
    const prev = peakSpeedRef.current.get(focusedTransfer.transferId) ?? 0;
    if (focusedTransfer.speedBytesPerSec > prev) {
      peakSpeedRef.current.set(focusedTransfer.transferId, focusedTransfer.speedBytesPerSec);
    }
  }, [focusedTransfer]);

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

  const pct =
    focusedTransfer && focusedTransfer.totalBytes > 0
      ? Math.min(100, Math.round((focusedTransfer.transferredBytes / focusedTransfer.totalBytes) * 100))
      : focusedTransfer
        ? 100
        : 0;
  const circumference = 2 * Math.PI * 70; // 439.82
  const dashOffset = circumference - (pct / 100) * circumference;

  const activeFile = focusedTransfer
    ? focusedTransfer.files.find((f) => f.status === 'active') ??
      focusedTransfer.files.find((f) => f.status === 'pending') ??
      focusedTransfer.files[focusedTransfer.files.length - 1] ??
      null
    : null;

  const remainingFiles = focusedTransfer
    ? focusedTransfer.files.filter((f) => !activeFile || f.fileIndex !== activeFile.fileIndex)
    : [];

  const peakBps = focusedTransfer
    ? Math.max(
        focusedTransfer.speedBytesPerSec,
        peakSpeedRef.current.get(focusedTransfer.transferId) ?? 0,
      )
    : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Incoming Offer Banner */}
      {incomingOffers.length > 0 && (
        <div
          className="st-card"
          style={{
            background: 'var(--md-sys-color-primary)',
            color: 'var(--md-sys-color-on-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontWeight: 600, fontSize: '1rem' }}>
              {incomingOffers.length} Incoming Transfer Request
              {incomingOffers.length === 1 ? '' : 's'} Waiting Approval
            </div>
            <div style={{ fontSize: '0.82rem', opacity: 0.85 }}>
              From {incomingOffers[0]!.offer.peer.alias} ·{' '}
              {formatBytes(incomingOffers[0]!.offer.totalBytes)}
            </div>
          </div>
          <button
            type="button"
            className="st-btn st-btn-tonal"
            onClick={onOpenOfferModal}
          >
            Review & Accept
          </button>
        </div>
      )}

      {/* Session Switcher Pills when multiple transfers exist */}
      {activeTransfers.length > 1 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {activeTransfers.map((tx) => {
            const isActive = tx.transferId === focusedTransfer?.transferId;
            return (
              <button
                key={tx.transferId}
                type="button"
                className={`st-btn st-btn-sm st-btn-pill ${isActive ? 'st-btn-primary' : 'st-btn-tonal'}`}
                onClick={() => setFocusedId(tx.transferId)}
              >
                <MsIcon name={tx.direction === 'send' ? 'arrow_upward' : 'arrow_downward'} size={14} />
                <span>
                  {tx.direction === 'send' ? 'To' : 'From'} {tx.peer.alias}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {!focusedTransfer ? (
        <section className="st-card st-card-lg" style={{ textAlign: 'center', padding: '48px 24px' }}>
          <div
            style={{
              width: 60,
              height: 60,
              borderRadius: '50%',
              background: 'var(--md-sys-color-surface-container)',
              margin: '0 auto 14px',
              display: 'grid',
              placeItems: 'center',
            }}
          >
            <MsIcon name="swap_horiz" size={28} />
          </div>
          <h2 className="st-headline-md" style={{ marginBottom: 6 }}>
            No Active Transfers
          </h2>
          <p
            style={{
              margin: '0 auto 20px',
              maxWidth: 440,
              fontSize: '0.9rem',
              color: 'var(--md-sys-color-on-surface-variant)',
            }}
          >
            When you send files or accept an incoming LAN stream, live telemetry, chunk throughput,
            and downloads appear here.
          </p>
          <button type="button" className="st-btn st-btn-primary" onClick={onGoToSend}>
            <MsIcon name="add_circle" size={18} />
            <span>Start New Transfer</span>
          </button>
        </section>
      ) : (
        <>
          {/* Top Node Connectivity Ribbon (Stitch Active Transfer) */}
          <section className="st-card">
            <div className="st-transfer-ribbon">
              {/* Local Node */}
              <div className="st-transfer-node-local">
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: 'var(--md-sys-color-surface-container)',
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  <MsIcon name={deviceMsIconName(localPeer.deviceType)} size={22} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontWeight: 600,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {localPeer.alias}
                    </span>
                    <span className="st-pill-tag mono" style={{ fontSize: '0.64rem', padding: '2px 6px' }}>
                      YOU
                    </span>
                  </div>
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
                    {localPeer.os} · {localPeer.browser}
                  </div>
                </div>
              </div>

              {/* P2P Pipeline Graphic */}
              <div className="st-transfer-pipeline">
                <div
                  className="mono"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 8,
                    fontSize: '0.72rem',
                    color: 'var(--md-sys-color-outline)',
                    marginBottom: 6,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                    <span className="stitch-brand-dot" style={{ flexShrink: 0 }} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {focusedTransfer.status === 'transferring'
                        ? 'Direct P2P Link Active'
                        : focusedTransfer.status.replace('_', ' ')}
                    </span>
                  </span>
                  <span style={{ color: 'var(--md-sys-color-on-surface)', fontWeight: 600, flexShrink: 0 }}>
                    {formatSpeed(focusedTransfer.speedBytesPerSec)}
                  </span>
                </div>

                <div
                  style={{
                    position: 'relative',
                    height: 34,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      height: 4,
                      borderRadius: 9999,
                      background: 'var(--md-sys-color-surface-container-highest)',
                    }}
                  />
                  <div
                    className="st-pill st-pill-dark mono"
                    style={{ position: 'relative', zIndex: 2, fontSize: '0.68rem', letterSpacing: '0.06em' }}
                  >
                    <MsIcon name="lock" size={14} />
                    <span>
                      DTLS LAN {focusedTransfer.direction === 'send' ? '→' : '←'}
                    </span>
                  </div>
                </div>

                <div
                  className="mono"
                  style={{
                    textAlign: 'center',
                    fontSize: '0.7rem',
                    color: 'var(--md-sys-color-outline)',
                    marginTop: 4,
                  }}
                >
                  Route: {focusedTransfer.iceRoute.toUpperCase()} · SAS {focusedTransfer.verificationCode}
                </div>
              </div>

              {/* Remote Node */}
              <div className="st-transfer-node-remote">
                <div style={{ textAlign: 'right', minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 600,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {focusedTransfer.peer.alias}
                  </div>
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
                    {focusedTransfer.peer.os} · {focusedTransfer.peer.browser}
                  </div>
                </div>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 12,
                    background: 'var(--md-sys-color-primary)',
                    color: 'var(--md-sys-color-on-primary)',
                    display: 'grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  <MsIcon name={deviceMsIconName(focusedTransfer.peer.deviceType)} size={22} />
                </div>
              </div>
            </div>
          </section>

          {/* Central Bento Transfer Grid: Circular Telemetry Gauge (7) + File Stream & Queue (5) */}
          <div className="st-grid-12">
            {/* Left Column */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {/* Circular Telemetry Hero Card */}
              <section className="st-card st-card-lg">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 10,
                    marginBottom: 24,
                  }}
                >
                  <StatusPill status={focusedTransfer.status} />
                  <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--md-sys-color-outline)' }}>
                    Transferred: {formatBytes(focusedTransfer.transferredBytes)} /{' '}
                    {formatBytes(focusedTransfer.totalBytes)}
                  </span>
                </div>

                <div className="st-transfer-hero-row">
                  {/* Responsive Radial Progress Ring */}
                  <div
                    style={{
                      position: 'relative',
                      width: 'min(192px, 44vw)',
                      height: 'min(192px, 44vw)',
                      flexShrink: 0,
                    }}
                  >
                    <svg
                      width="100%"
                      height="100%"
                      viewBox="0 0 160 160"
                      style={{ transform: 'rotate(-90deg)' }}
                    >
                      <circle
                        cx="80"
                        cy="80"
                        r="70"
                        fill="transparent"
                        stroke="var(--md-sys-color-surface-container)"
                        strokeWidth="10"
                      />
                      <circle
                        cx="80"
                        cy="80"
                        r="70"
                        fill="transparent"
                        stroke="var(--md-sys-color-primary)"
                        strokeWidth="10"
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={dashOffset}
                        style={{ transition: 'stroke-dashoffset 220ms ease-out' }}
                      />
                    </svg>
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <span
                        style={{
                          fontSize: 'clamp(1.75rem, 6vw, 2.75rem)',
                          fontWeight: 700,
                          lineHeight: 1,
                          letterSpacing: '-0.03em',
                        }}
                      >
                        {pct}%
                      </span>
                      <span className="st-eyebrow mono" style={{ marginTop: 4 }}>
                        Completed
                      </span>
                    </div>
                  </div>

                  {/* Secondary Telemetry + Controls */}
                  <div className="st-transfer-hero-details">
                    <span className="st-eyebrow" style={{ display: 'block', marginBottom: 4 }}>
                      Time Estimation
                    </span>
                    <div style={{ fontSize: '1.85rem', fontWeight: 600, letterSpacing: '-0.02em' }}>
                      {focusedTransfer.status === 'completed'
                        ? 'Finished'
                        : focusedTransfer.status === 'transferring'
                          ? `~${formatEta(focusedTransfer.etaSeconds)}`
                          : focusedTransfer.status.replace('_', ' ')}
                    </div>
                    <p
                      style={{
                        margin: '8px 0 16px',
                        fontSize: '0.86rem',
                        lineHeight: 1.5,
                        color: 'var(--md-sys-color-on-surface-variant)',
                      }}
                    >
                      {focusedTransfer.errorMessage
                        ? focusedTransfer.errorMessage
                        : focusedTransfer.statusDetail
                          ? focusedTransfer.statusDetail
                          : 'Streaming directly over encrypted local WebRTC data channels with SHA-256 verification.'}
                    </p>

                    <div className="st-transfer-hero-actions">
                      {focusedTransfer.direction === 'send' &&
                        focusedTransfer.status === 'transferring' && (
                          <button
                            type="button"
                            className="st-btn st-btn-primary"
                            onClick={() => onPause(focusedTransfer.transferId)}
                          >
                            <MsIcon name="pause" size={16} /> Pause Session
                          </button>
                        )}
                      {focusedTransfer.direction === 'send' &&
                        focusedTransfer.status === 'paused' && (
                          <button
                            type="button"
                            className="st-btn st-btn-primary"
                            onClick={() => onResume(focusedTransfer.transferId)}
                          >
                            <MsIcon name="play_arrow" size={16} /> Resume Session
                          </button>
                        )}
                      {(focusedTransfer.status === 'connecting' ||
                        focusedTransfer.status === 'awaiting_approval' ||
                        focusedTransfer.status === 'transferring' ||
                        focusedTransfer.status === 'paused') ? (
                        <button
                          type="button"
                          className="st-btn st-btn-tonal"
                          onClick={() => onCancel(focusedTransfer.transferId)}
                        >
                          Cancel
                        </button>
                      ) : (
                        <>
                          {focusedTransfer.direction === 'send' &&
                            (focusedTransfer.status === 'failed' ||
                              focusedTransfer.status === 'interrupted') && (
                              <>
                                <button
                                  type="button"
                                  className="st-btn st-btn-primary"
                                  onClick={() => onRetry(focusedTransfer)}
                                >
                                  <MsIcon name="refresh" size={16} /> Retry Transfer
                                </button>
                                {!lanIpUnlocked && (
                                  <button
                                    type="button"
                                    className="st-btn st-btn-tonal"
                                    onClick={() => onUnlockAndRetry(focusedTransfer)}
                                  >
                                    <MsIcon name="wifi_tethering" size={16} /> Unlock Direct LAN IP & Retry
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="st-btn st-btn-tonal"
                                  onClick={onOpenDirectPair}
                                >
                                  <MsIcon name="qr_code_2" size={16} /> Direct QR Pair
                                </button>
                              </>
                            )}
                          {focusedTransfer.direction === 'receive' &&
                            focusedTransfer.status === 'completed' &&
                            focusedTransfer.files.length === 1 &&
                            (focusedTransfer.files[0]?.downloadUrl ||
                              focusedTransfer.files[0]?.opfsFileName) && (
                              <button
                                type="button"
                                className="st-btn st-btn-primary"
                                onClick={() =>
                                  onDownloadFile(
                                    focusedTransfer.files[0]!,
                                    focusedTransfer.transferId,
                                  )
                                }
                              >
                                <MsIcon name="download" size={16} />
                                {isIosBrowser() ? 'Save to Files' : 'Save File'}
                              </button>
                            )}
                          {focusedTransfer.direction === 'receive' &&
                            focusedTransfer.status === 'completed' &&
                            focusedTransfer.files.filter(
                              (f) => f.downloadUrl || f.opfsFileName,
                            ).length > 1 && (
                              <button
                                type="button"
                                className="st-btn st-btn-primary"
                                disabled={zipBusyId === focusedTransfer.transferId}
                                onClick={() => void handleZip(focusedTransfer)}
                              >
                                <MsIcon name="folder_zip" size={16} />
                                {zipBusyId === focusedTransfer.transferId
                                  ? `Zipping ${zipProgress}%`
                                  : 'Save All (ZIP)'}
                              </button>
                            )}
                          <button
                            type="button"
                            className="st-btn st-btn-tonal"
                            onClick={() => onDismiss(focusedTransfer.transferId)}
                          >
                            Dismiss
                          </button>
                        </>
                      )}
                    </div>

                    {focusedTransfer.direction === 'receive' &&
                      focusedTransfer.status === 'completed' &&
                      focusedTransfer.downloadMessage && (
                        <div
                          style={{
                            marginTop: 12,
                            padding: '10px 12px',
                            borderRadius: 10,
                            fontSize: '0.82rem',
                            lineHeight: 1.45,
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            background:
                              focusedTransfer.downloadHandoff === 'needs_user_action'
                                ? 'var(--md-sys-color-warning-container, var(--md-sys-color-surface-container-high))'
                                : 'var(--md-sys-color-surface-container)',
                            color:
                              focusedTransfer.downloadHandoff === 'needs_user_action'
                                ? 'var(--md-sys-color-on-warning-container, var(--md-sys-color-on-surface))'
                                : 'var(--md-sys-color-on-surface)',
                          }}
                        >
                          <MsIcon
                            name={
                              focusedTransfer.downloadHandoff === 'needs_user_action'
                                ? 'touch_app'
                                : 'check_circle'
                            }
                            size={17}
                          />
                          <span>{focusedTransfer.downloadMessage}</span>
                        </div>
                      )}
                  </div>
                </div>

                {/* 3 Telemetry Readouts */}
                <div
                  className="st-telemetry-grid"
                  style={{
                    paddingTop: 18,
                    borderTop: '1px solid color-mix(in srgb, var(--md-sys-color-outline-variant) 50%, transparent)',
                  }}
                >
                  <div className="st-subcard">
                    <span className="st-eyebrow">Current Speed</span>
                    <div className="mono" style={{ fontSize: '1.05rem', fontWeight: 600, marginTop: 4 }}>
                      {formatSpeed(focusedTransfer.speedBytesPerSec)}
                    </div>
                  </div>
                  <div className="st-subcard">
                    <span className="st-eyebrow">Peak Throughput</span>
                    <div className="mono" style={{ fontSize: '1.05rem', fontWeight: 600, marginTop: 4 }}>
                      {formatSpeed(peakBps)}
                    </div>
                  </div>
                  <div className="st-subcard">
                    <span className="st-eyebrow">Payload Integrity</span>
                    <div
                      className="mono"
                      style={{
                        fontSize: '0.86rem',
                        fontWeight: 600,
                        marginTop: 6,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <MsIcon name="verified" size={15} />
                      <span>SHA-256 Active</span>
                    </div>
                  </div>
                </div>
              </section>

              {/* Minimal P2P Illustration Card */}
              <section
                className="st-card"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 16,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div
                      style={{
                        width: 40,
                        height: 64,
                        borderRadius: 10,
                        border: '2px solid var(--md-sys-color-primary)',
                        background: 'var(--md-sys-color-surface-container-lowest)',
                        padding: 4,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <div
                        style={{
                          width: '100%',
                          height: 40,
                          borderRadius: 5,
                          background: 'var(--md-sys-color-surface-container)',
                        }}
                      />
                      <div
                        style={{
                          width: 5,
                          height: 5,
                          borderRadius: '50%',
                          background: 'var(--md-sys-color-primary)',
                        }}
                      />
                    </div>

                    <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--md-sys-color-outline)' }}>
                      --
                    </span>
                    <div
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 8,
                        background: 'var(--md-sys-color-primary)',
                        color: 'var(--md-sys-color-on-primary)',
                        display: 'grid',
                        placeItems: 'center',
                      }}
                    >
                      <MsIcon name="arrow_forward" size={15} />
                    </div>
                    <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--md-sys-color-outline)' }}>
                      --
                    </span>

                    <div
                      style={{
                        width: 40,
                        height: 64,
                        borderRadius: 10,
                        background: 'var(--md-sys-color-primary)',
                        padding: 4,
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <div
                        style={{
                          width: '100%',
                          height: 40,
                          borderRadius: 5,
                          background: 'var(--md-sys-color-inverse-surface)',
                        }}
                      />
                      <div
                        style={{
                          width: 5,
                          height: 5,
                          borderRadius: '50%',
                          background: 'var(--md-sys-color-on-primary)',
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <div style={{ fontWeight: 600 }}>Direct Peer Stream</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--md-sys-color-outline)' }}>
                      Zero cloud intermediaries · Browser-to-browser data channel
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 6 }}>
                  <span className="st-pill-tag mono">Route: {focusedTransfer.iceRoute}</span>
                  <span className="st-pill-tag mono">SAS: {focusedTransfer.verificationCode}</span>
                </div>
              </section>
            </div>

            {/* Right Column: Active File Stream + Queue */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
              {activeFile && (
                <section className="st-card">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: 14,
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: '0.9rem' }}>
                      <MsIcon name="play_circle" size={18} />
                      {focusedTransfer.status === 'completed' ? 'Latest File' : 'Currently Transmitting'}
                    </span>
                    <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--md-sys-color-outline)' }}>
                      File {activeFile.fileIndex + 1} of {focusedTransfer.files.length}
                    </span>
                  </div>

                  <div className="st-subcard" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <FileCategoryBadge name={activeFile.name} mimeType={activeFile.mimeType} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontWeight: 600,
                            fontSize: '0.94rem',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {activeFile.name}
                        </div>
                        <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--md-sys-color-outline)' }}>
                          {formatBytes(activeFile.transferredBytes)} of {formatBytes(activeFile.size)} ·{' '}
                          {activeFile.size > 0
                            ? `${Math.round((activeFile.transferredBytes / activeFile.size) * 100)}%`
                            : '100%'}
                        </div>
                      </div>

                      {focusedTransfer.direction === 'receive' &&
                        activeFile.status === 'completed' &&
                        (activeFile.downloadUrl || activeFile.opfsFileName) && (
                          <button
                            type="button"
                            className="st-btn st-btn-sm st-btn-primary"
                            onClick={() =>
                              onDownloadFile(activeFile, focusedTransfer.transferId)
                            }
                          >
                            <MsIcon name="download" size={15} />{' '}
                            {isIosBrowser() ? 'Save to Files' : 'Save'}
                          </button>
                        )}
                    </div>

                    <ExpressiveProgressBar
                      percent={
                        activeFile.size > 0
                          ? (activeFile.transferredBytes / activeFile.size) * 100
                          : 100
                      }
                      status={focusedTransfer.status}
                    />
                  </div>

                  {activeFile.sha256 && (
                    <div
                      className="mono"
                      style={{
                        marginTop: 12,
                        padding: '8px 12px',
                        borderRadius: 8,
                        background: 'var(--md-sys-color-surface-container)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 8,
                        fontSize: '0.72rem',
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <MsIcon name="fingerprint" size={15} />
                        {activeFile.sha256.slice(0, 12)}...{activeFile.sha256.slice(-8)}
                      </span>
                      <span className="st-eyebrow">
                        {activeFile.verified ? 'SHA-256 Verified' : 'Stream Encrypted'}
                      </span>
                    </div>
                  )}
                </section>
              )}

              {/* Queue / All Files in Batch */}
              <section className="st-card">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 14,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: '0.9rem' }}>
                    <MsIcon name="queue" size={18} />
                    {focusedTransfer.files.length > 1 ? 'Batch Files' : 'Batch Summary'}
                  </span>

                  {focusedTransfer.direction === 'receive' &&
                    focusedTransfer.status === 'completed' &&
                    focusedTransfer.files.filter((f) => f.downloadUrl || f.opfsFileName).length > 1 && (
                      <button
                        type="button"
                        className="st-btn st-btn-sm st-btn-primary"
                        disabled={zipBusyId === focusedTransfer.transferId}
                        onClick={() => void handleZip(focusedTransfer)}
                      >
                        <MsIcon name="folder_zip" size={15} />
                        {zipBusyId === focusedTransfer.transferId
                          ? `Zipping ${zipProgress}%`
                          : 'Download All (.zip)'}
                      </button>
                    )}
                </div>

                {remainingFiles.length === 0 ? (
                  <div
                    className="st-subcard"
                    style={{ fontSize: '0.8rem', color: 'var(--md-sys-color-outline)' }}
                  >
                    Single-file direct stream — no queued files waiting.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {remainingFiles.map((file) => (
                      <div key={file.fileIndex} className="st-file-row">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                          <FileCategoryBadge name={file.name} mimeType={file.mimeType} />
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontWeight: 500,
                                fontSize: '0.84rem',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {file.name}
                            </div>
                            <div className="mono" style={{ fontSize: '0.72rem', color: 'var(--md-sys-color-outline)' }}>
                              {formatBytes(file.size)}
                            </div>
                          </div>
                        </div>

                        {focusedTransfer.direction === 'receive' &&
                        file.status === 'completed' &&
                        (file.downloadUrl || file.opfsFileName) ? (
                          <button
                            type="button"
                            className="st-btn st-btn-sm st-btn-primary"
                            onClick={() =>
                              onDownloadFile(file, focusedTransfer.transferId)
                            }
                          >
                            <MsIcon name="download" size={14} />{' '}
                            {isIosBrowser() ? 'Save to Files' : 'Save'}
                          </button>
                        ) : (
                          <span className="st-pill-tag" style={{ textTransform: 'capitalize' }}>
                            {file.status}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
