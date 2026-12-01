import { Check, FolderOutput, Lock, ShieldCheck, X } from 'lucide-react';
import { useState } from 'react';
import type { AcceptOfferOptions } from '../services/webrtcTransfer';
import type { IncomingTransferOffer } from '../types/protocol';
import { formatBytes } from '../utils/sanitize';
import { DeviceIcon, FileCategoryBadge } from './MaterialComponents';

interface IncomingOfferModalProps {
  offer: IncomingTransferOffer;
  requirePin: boolean;
  canFsAccess: boolean;
  onAccept: (opts?: AcceptOfferOptions) => Promise<void>;
  onReject: (reason?: string) => void;
}

export function IncomingOfferModal({
  offer,
  requirePin,
  canFsAccess,
  onAccept,
  onReject,
}: IncomingOfferModalProps) {
  const [pinCode, setPinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleAccept = async (pickDestination: boolean) => {
    setErrorMsg(null);
    setBusy(true);
    try {
      let directFileHandle: FileSystemFileHandle | null = null;
      let directDirHandle: FileSystemDirectoryHandle | null = null;

      if (pickDestination && canFsAccess) {
        const win = window as unknown as {
          showSaveFilePicker?: (opts: { suggestedName: string }) => Promise<FileSystemFileHandle>;
          showDirectoryPicker?: (opts: { mode: string }) => Promise<FileSystemDirectoryHandle>;
        };
        if (offer.files.length === 1 && typeof win.showSaveFilePicker === 'function') {
          directFileHandle = await win.showSaveFilePicker({
            suggestedName: offer.files[0]!.name,
          });
        } else if (typeof win.showDirectoryPicker === 'function') {
          directDirHandle = await win.showDirectoryPicker({ mode: 'readwrite' });
        }
      }

      await onAccept({
        pinCode,
        directFileHandle,
        directDirHandle,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setBusy(false);
        return;
      }
      setErrorMsg(err instanceof Error ? err.message : 'Failed to accept transfer');
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Incoming File Transfer">
      <div className="modal-sheet">
        <div className="section-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="device-avatar" style={{ background: 'var(--md-sys-color-primary-container)' }}>
              <DeviceIcon type={offer.peer.deviceType} />
            </div>
            <div>
              <h2 className="section-title">Incoming Files from {offer.peer.alias}</h2>
              <p className="section-subtitle">
                {offer.peer.os} · {offer.peer.browser} · Route: {offer.iceRoute}
              </p>
            </div>
          </div>

          <button
            type="button"
            className="m3-icon-btn"
            onClick={() => onReject('Declined by receiver')}
            aria-label="Decline transfer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Visual Verification SAS Code */}
        <div
          style={{
            padding: '12px 14px',
            borderRadius: 'var(--md-shape-md)',
            background: 'var(--md-sys-color-surface-container)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.84rem' }}>
            <ShieldCheck size={18} style={{ color: 'var(--md-sys-color-success)' }} />
            <span>Match this code on {offer.peer.alias}:</span>
          </div>
          <span className="sas-box">{offer.verificationCode}</span>
        </div>

        {/* File Manifest */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            maxHeight: 240,
            overflowY: 'auto',
            marginBottom: 16,
          }}
        >
          {offer.files.map((file) => (
            <div key={file.fileIndex} className="file-row">
              <FileCategoryBadge name={file.name} mimeType={file.mimeType} />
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
                  {file.name}
                </div>
                <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
                  {formatBytes(file.size)}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div
          className="mono"
          style={{
            fontSize: '0.84rem',
            fontWeight: 700,
            marginBottom: 14,
            color: 'var(--md-sys-color-on-surface-variant)',
          }}
        >
          Total: {offer.files.length} file{offer.files.length === 1 ? '' : 's'} ·{' '}
          {formatBytes(offer.totalBytes)}
        </div>

        {requirePin && (
          <div style={{ marginBottom: 14 }}>
            <label
              htmlFor="incoming-pin-input"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: '0.84rem',
                fontWeight: 700,
                marginBottom: 6,
              }}
            >
              <Lock size={14} /> Enter Receiver PIN to Accept
            </label>
            <input
              id="incoming-pin-input"
              type="password"
              className="m3-input"
              placeholder="PIN code"
              value={pinCode}
              onChange={(e) => setPinCode(e.target.value)}
            />
          </div>
        )}

        {errorMsg && (
          <div
            className="m3-pill m3-pill-error"
            style={{ width: '100%', marginBottom: 14, borderRadius: 12, padding: '10px 14px' }}
          >
            {errorMsg}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 10,
            flexWrap: 'wrap',
          }}
        >
          <button
            type="button"
            className="m3-btn m3-btn-danger"
            disabled={busy}
            onClick={() => onReject('Declined by receiver')}
          >
            <X size={16} /> Reject
          </button>

          {canFsAccess && (
            <button
              type="button"
              className="m3-btn m3-btn-tonal"
              disabled={busy}
              onClick={() => void handleAccept(true)}
            >
              <FolderOutput size={16} /> Save To...
            </button>
          )}

          <button
            type="button"
            className="m3-btn m3-btn-filled"
            disabled={busy}
            onClick={() => void handleAccept(false)}
          >
            <Check size={16} /> {busy ? 'Opening Stream...' : 'Accept'}
          </button>
        </div>
      </div>
    </div>
  );
}
