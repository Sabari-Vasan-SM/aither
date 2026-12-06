import { useEffect, useRef, useState } from 'react';
import type { DirectConnectedPeer } from '../state/useAitherStore';
import type { NetworkStatus, PeerInfo, StagedFileItem } from '../types/protocol';
import { formatBytes } from '../utils/sanitize';
import {
  FileCategoryBadge,
  MsIcon,
  PeerRadarEmptyIllustrationSvg,
  UploadIllustrationSvg,
  deviceMsIconName,
} from './MaterialComponents';

interface SendViewProps {
  localPeer: PeerInfo;
  peers: PeerInfo[];
  selectedPeerId: string | null;
  onSelectPeer: (peerId: string | null) => void;
  networkStatus: NetworkStatus;
  directConnected: DirectConnectedPeer | null;
  onClearDirectPair: () => void;
  onOpenDirectPair: () => void;
  onRefreshPeers: () => void;
  stagedFiles: StagedFileItem[];
  onAddFiles: (files: FileList | File[]) => void;
  onRemoveFile: (id: string) => void;
  onClearFiles: () => void;
  onStartSend: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function SendView({
  localPeer,
  peers,
  selectedPeerId,
  onSelectPeer,
  directConnected,
  onClearDirectPair,
  onOpenDirectPair,
  onRefreshPeers,
  stagedFiles,
  onAddFiles,
  onRemoveFile,
  onClearFiles,
  onStartSend,
  onToast,
}: SendViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const peersStripRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [sending, setSending] = useState(false);

  const selectedPeer = peers.find((p) => p.peerId === selectedPeerId) ?? null;
  const totalBytes = stagedFiles.reduce((sum, item) => sum + item.size, 0);
  const targetLabel = selectedPeer
    ? selectedPeer.alias
    : directConnected
      ? directConnected.alias
      : 'Select a Device';
  const canSend = stagedFiles.length > 0 && (Boolean(selectedPeer) || Boolean(directConnected));

  // Support Ctrl/Cmd+V pasting files/images directly onto the Send view
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = e.clipboardData?.files;
      if (files && files.length > 0) {
        onAddFiles(files);
        onToast(`Staged ${files.length} clipboard item(s).`);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [onAddFiles, onToast]);

  const handlePasteButton = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!navigator.clipboard?.read) {
      onToast('Press Ctrl+V / Cmd+V anywhere on this screen to paste clipboard files or images.');
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      const extracted: File[] = [];
      let index = 1;
      for (const item of items) {
        for (const type of item.types) {
          if (type.startsWith('image/') || type === 'text/plain') {
            const blob = await item.getType(type);
            const ext = type === 'text/plain' ? 'txt' : type.split('/')[1] || 'bin';
            extracted.push(
              new File([blob], `clipboard_${Date.now()}_${index}.${ext}`, { type }),
            );
            index += 1;
            break;
          }
        }
      }
      if (extracted.length > 0) {
        onAddFiles(extracted);
        onToast(`Added ${extracted.length} clipboard item(s).`);
      } else {
        onToast('No file or image found in clipboard.');
      }
    } catch {
      onToast('Clipboard access blocked — press Ctrl+V / Cmd+V to paste directly.');
    }
  };

  const handleDispatch = async () => {
    if (!canSend || sending) return;
    setSending(true);
    try {
      await onStartSend();
    } finally {
      setSending(false);
    }
  };

  const scrollToPeers = () => {
    peersStripRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const estSeconds = totalBytes > 0 ? Math.max(1, Math.round(totalBytes / (50 * 1024 * 1024))) : 0;

  return (
    <div className={stagedFiles.length > 0 ? 'st-send-root st-send-has-sticky' : 'st-send-root'}>
      {/* Top Peer Target Bar (Stitch Destination Node Ribbon) */}
      <div
        className="st-card"
        style={{
          padding: '16px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
          <div
            style={{
              width: 46,
              height: 46,
              borderRadius: 12,
              background: 'var(--md-sys-color-surface-container)',
              display: 'grid',
              placeItems: 'center',
              flexShrink: 0,
            }}
          >
            <MsIcon
              name={
                selectedPeer
                  ? deviceMsIconName(selectedPeer.deviceType)
                  : directConnected
                    ? 'qr_code_2'
                    : 'devices'
              }
              size={22}
            />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="st-eyebrow">Destination Node</span>
              <span className="st-pill" style={{ padding: '2px 8px', fontSize: '0.68rem' }}>
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background:
                      selectedPeer || directConnected
                        ? 'var(--md-sys-color-primary)'
                        : 'var(--md-sys-color-outline)',
                  }}
                />
                {selectedPeer || directConnected ? 'Direct LAN · Encrypted' : 'Awaiting Target'}
              </span>
            </div>
            <div
              style={{
                fontSize: '1.15rem',
                fontWeight: 600,
                marginTop: 2,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {targetLabel}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {directConnected ? (
            <button type="button" className="st-btn st-btn-tonal" onClick={onClearDirectPair}>
              Disconnect QR
            </button>
          ) : (
            <button type="button" className="st-btn st-btn-tonal" onClick={scrollToPeers}>
              <MsIcon name="sync_alt" size={16} />
              <span>Change Device</span>
            </button>
          )}
          <button type="button" className="st-btn st-btn-tonal" onClick={onOpenDirectPair}>
            <MsIcon name="qr_code_2" size={16} />
            <span>Direct QR Pair</span>
          </button>
        </div>
      </div>

      {/* Main 12-Col Bento Workspace: Architectural Dropzone (7) + Payload Manifest (5) */}
      <div className="st-grid-12">
        {/* Left: Interactive Drag & Drop Staging Canvas */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              if (e.target.files?.length) onAddFiles(e.target.files);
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
              if (e.target.files?.length) onAddFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <div
            className={`st-dropzone ${isDragging ? 'dragging' : ''}`}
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
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (e.dataTransfer.files?.length) {
                onAddFiles(e.dataTransfer.files);
              }
            }}
          >
            {/* Architectural corner anchors */}
            <div className="st-corner-dot" style={{ top: 16, left: 16 }} />
            <div className="st-corner-dot" style={{ top: 16, right: 16 }} />
            <div className="st-corner-dot" style={{ bottom: 16, left: 16 }} />
            <div className="st-corner-dot" style={{ bottom: 16, right: 16 }} />

            <div
              style={{
                width: '100%',
                maxWidth: 290,
                borderRadius: 14,
                background: 'var(--md-sys-color-surface-container-low)',
                padding: '16px 12px',
                marginBottom: 18,
                display: 'flex',
                justifyContent: 'center',
              }}
            >
              <UploadIllustrationSvg />
            </div>

            <h2 className="st-headline-sm" style={{ marginBottom: 6 }}>
              Drop or Tap to Select
            </h2>
            <p
              style={{
                margin: 0,
                maxWidth: 380,
                fontSize: '0.88rem',
                color: 'var(--md-sys-color-on-surface-variant)',
              }}
            >
              Drag and drop files here, or browse directly from your local filesystem
            </p>

            <div
              style={{
                marginTop: 22,
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'center',
                gap: 8,
                width: '100%',
                maxWidth: 400,
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="st-btn st-btn-primary"
                style={{ flex: 1, minWidth: 140 }}
                onClick={() => fileInputRef.current?.click()}
              >
                <MsIcon name="add" size={18} />
                <span>Browse Files</span>
              </button>
              <button
                type="button"
                className="st-btn st-btn-tonal"
                onClick={() => folderInputRef.current?.click()}
              >
                <MsIcon name="folder_open" size={18} />
                <span>Select Folder</span>
              </button>
              <button
                type="button"
                className="st-btn st-btn-tonal"
                onClick={(e) => void handlePasteButton(e)}
              >
                <MsIcon name="content_paste" size={17} />
                <span>Paste Clipboard</span>
              </button>
            </div>

            <div
              style={{
                marginTop: 24,
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'center',
                alignItems: 'center',
                gap: 12,
                fontSize: '0.72rem',
                color: 'var(--md-sys-color-outline)',
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <MsIcon name="all_inclusive" size={14} /> Streaming Chunk I/O
              </span>
              <span>•</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <MsIcon name="cloud_off" size={14} /> Zero Cloud Storage
              </span>
              <span>•</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <MsIcon name="security" size={14} /> DTLS P2P Encrypted
              </span>
            </div>
          </div>

          {/* System Telemetry Bar */}
          <div
            className="st-card"
            style={{
              padding: '14px 18px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 8,
                  background: 'var(--md-sys-color-surface-container)',
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <MsIcon name="wifi_tethering" size={18} />
              </div>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.84rem' }}>Wi-Fi Direct Transport</div>
                <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--md-sys-color-outline)' }}>
                  {localPeer.alias} → {targetLabel}
                </div>
              </div>
            </div>

            <div className="mono" style={{ display: 'flex', gap: 18, textAlign: 'right' }}>
              <div>
                <span className="st-eyebrow" style={{ display: 'block' }}>
                  Chunk Size
                </span>
                <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>32 KiB</span>
              </div>
              <div>
                <span className="st-eyebrow" style={{ display: 'block' }}>
                  Backpressure
                </span>
                <span style={{ fontSize: '0.82rem', fontWeight: 600 }}>1.5 MiB</span>
              </div>
            </div>
          </div>
        </section>

        {/* Right: Payload Manifest & Push Action Panel */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="st-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <MsIcon name="inventory_2" size={20} />
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600 }}>Payload Manifest</h3>
              </div>
              <span className="st-pill mono">
                {stagedFiles.length} item{stagedFiles.length === 1 ? '' : 's'} · {formatBytes(totalBytes)}
              </span>
            </div>

            {stagedFiles.length === 0 ? (
              <div
                className="st-subcard"
                style={{
                  padding: '28px 16px',
                  textAlign: 'center',
                  fontSize: '0.84rem',
                  color: 'var(--md-sys-color-outline)',
                }}
              >
                No payload items staged yet. Add files on the left to prepare a transfer.
              </div>
            ) : (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                  maxHeight: 280,
                  overflowY: 'auto',
                }}
              >
                {stagedFiles.map((item) => (
                  <div key={item.id} className="st-file-row">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                      <FileCategoryBadge
                        name={item.sanitizedName}
                        mimeType={item.mimeType}
                        previewUrl={item.previewUrl}
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontWeight: 500,
                            fontSize: '0.86rem',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                          title={item.sanitizedName}
                        >
                          {item.sanitizedName}
                        </div>
                        <div className="mono" style={{ fontSize: '0.73rem', color: 'var(--md-sys-color-outline)' }}>
                          {formatBytes(item.size)}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="st-icon-btn"
                      onClick={() => onRemoveFile(item.id)}
                      aria-label={`Remove ${item.sanitizedName}`}
                    >
                      <MsIcon name="close" size={18} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Estimated Transit Summary Box */}
            <div
              style={{
                padding: 14,
                borderRadius: 10,
                background: 'var(--md-sys-color-surface-container)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem' }}>
                <span className="st-eyebrow">Estimated LAN Transit</span>
                <span className="mono" style={{ fontWeight: 600 }}>
                  {totalBytes > 0 ? `~ ${estSeconds}s @ 50 MB/s` : '--'}
                </span>
              </div>
              <div className="st-progress-track" style={{ height: 6 }}>
                <div
                  className="st-progress-fill"
                  style={{ width: totalBytes > 0 ? '100%' : '0%' }}
                />
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.73rem',
                  color: 'var(--md-sys-color-outline)',
                }}
              >
                <span>Direct Socket Stream</span>
                <span className="mono">File.slice() Zero-RAM</span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                  Total: {stagedFiles.length} file{stagedFiles.length === 1 ? '' : 's'} · {formatBytes(totalBytes)}
                </span>
                {stagedFiles.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearFiles}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--md-sys-color-outline)',
                      cursor: 'pointer',
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <MsIcon name="delete_sweep" size={15} /> Clear queue
                  </button>
                )}
              </div>

              <button
                type="button"
                className="st-btn st-btn-lg st-btn-primary"
                style={{ width: '100%' }}
                disabled={!canSend || sending}
                onClick={() => void handleDispatch()}
              >
                <span>
                  {sending
                    ? 'Negotiating P2P Link...'
                    : canSend
                      ? `Send Files to ${targetLabel}`
                      : stagedFiles.length === 0
                        ? 'Select Files First'
                        : 'Select a Peer Device'}
                </span>
                <MsIcon name="arrow_forward" size={18} />
              </button>

              <div style={{ textAlign: 'center', fontSize: '0.72rem', color: 'var(--md-sys-color-outline)' }}>
                Target receiver will be prompted to approve incoming stream
              </div>
            </div>
          </div>

          {/* Node Identity Key Strip */}
          <div
            className="st-card mono"
            style={{
              padding: '12px 16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.75rem',
              color: 'var(--md-sys-color-on-surface-variant)',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <MsIcon name="key" size={16} />
              Node Fingerprint:
            </span>
            <span className="st-pill-tag">{localPeer.publicKeyFingerprint}</span>
          </div>
        </section>
      </div>

      {/* Bottom Discovered Peers Selector Strip */}
      <section ref={peersStripRef}>
        <div className="st-peers-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="st-eyebrow" style={{ color: 'var(--md-sys-color-primary)' }}>
              Discovered Peers on Local Network
            </span>
            <span className="st-pill mono" style={{ whiteSpace: 'nowrap' }}>
              {peers.length} detected
            </span>
          </div>
          <button
            type="button"
            onClick={onRefreshPeers}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--md-sys-color-outline)',
              cursor: 'pointer',
              fontSize: '0.74rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <MsIcon name="refresh" size={15} /> Rescan subnet
          </button>
        </div>

        {peers.length === 0 ? (
          <div
            className="st-card"
            style={{
              padding: '20px 16px',
              textAlign: 'center',
              fontSize: '0.84rem',
              color: 'var(--md-sys-color-on-surface-variant)',
            }}
          >
            <div style={{ marginBottom: 10 }}>
              <PeerRadarEmptyIllustrationSvg />
            </div>
            No peers found yet — open this URL on another device on the same Wi-Fi, or click{' '}
            <strong>Direct QR Pair</strong> above.
          </div>
        ) : (
          <div className="st-grid-4">
            {peers.map((peer) => {
              const active = selectedPeerId === peer.peerId;
              return (
                <button
                  key={peer.peerId}
                  type="button"
                  className="st-card"
                  style={{
                    padding: 14,
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    borderColor: active ? 'var(--md-sys-color-primary)' : undefined,
                    background: active
                      ? 'var(--md-sys-color-surface-container-low)'
                      : 'var(--md-sys-color-surface-container-lowest)',
                  }}
                  onClick={() => onSelectPeer(active ? null : peer.peerId)}
                >
                  <div
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                      background: active
                        ? 'var(--md-sys-color-primary)'
                        : 'var(--md-sys-color-surface-container)',
                      color: active
                        ? 'var(--md-sys-color-on-primary)'
                        : 'var(--md-sys-color-primary)',
                      display: 'grid',
                      placeItems: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <MsIcon name={deviceMsIconName(peer.deviceType)} size={20} />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                      }}
                    >
                      <span
                        style={{
                          fontWeight: 600,
                          fontSize: '0.85rem',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {peer.alias}
                      </span>
                      <span
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          flexShrink: 0,
                          background: active
                            ? 'var(--md-sys-color-primary)'
                            : 'var(--md-sys-color-surface-container-highest)',
                        }}
                      />
                    </div>
                    <div
                      style={{
                        fontSize: '0.72rem',
                        color: 'var(--md-sys-color-outline)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {active ? 'Active Destination' : `${peer.os} · ${peer.browser}`}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Mobile Sticky Send Action Bar */}
      {stagedFiles.length > 0 && (
        <div className="st-mobile-sticky-bar">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              background: 'var(--md-sys-color-surface-container-lowest)',
              borderRadius: 9999,
              padding: '6px 6px 6px 18px',
              border: '1px solid var(--md-sys-color-outline-variant)',
            }}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              <span className="st-eyebrow" style={{ display: 'block', fontSize: '0.62rem' }}>
                Payload Total
              </span>
              <span
                className="mono"
                style={{
                  display: 'block',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {stagedFiles.length} file{stagedFiles.length === 1 ? '' : 's'} · {formatBytes(totalBytes)}
              </span>
            </div>
            <button
              type="button"
              className="st-btn st-btn-primary st-btn-pill"
              style={{ flexShrink: 0, whiteSpace: 'nowrap' }}
              disabled={!canSend || sending}
              onClick={() => void handleDispatch()}
            >
              <span>{sending ? 'Sending...' : 'Send Files'}</span>
              <MsIcon name="arrow_forward" size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
