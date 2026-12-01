import { useState } from 'react';
import type { AcceptOfferOptions } from '../services/webrtcTransfer';
import type { IncomingTransferOffer } from '../types/protocol';
import { formatBytes } from '../utils/sanitize';
import {
  FileCategoryBadge,
  MsIcon,
  deviceMsIconName,
} from './MaterialComponents';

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
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 10,
                background: 'var(--md-sys-color-primary)',
                color: 'var(--md-sys-color-on-primary)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <MsIcon name={deviceMsIconName(offer.peer.deviceType)} size={22} />
            </div>
            <div>
              <h2 className="st-headline-sm">Incoming Files from {offer.peer.alias}</h2>
              <div className="mono" style={{ fontSize: '0.76rem', color: 'var(--md-sys-color-outline)' }}>
                {offer.peer.os} · {offer.peer.browser} · Route: {offer.iceRoute}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="st-icon-btn"
            onClick={() => onReject('Declined by receiver')}
            aria-label="Decline transfer"
          >
            <MsIcon name="close" size={18} />
          </button>
        </div>

        {/* Verification SAS Code */}
        <div
          className="st-subcard"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginBottom: 14,
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.82rem' }}>
            <MsIcon name="verified_user" size={18} />
            Match verification code on {offer.peer.alias}:
          </span>
          <span
            className="st-pill st-pill-dark mono"
            style={{ fontSize: '0.96rem', letterSpacing: '0.08em', padding: '6px 12px' }}
          >
            {offer.verificationCode}
          </span>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            maxHeight: 220,
            overflowY: 'auto',
            marginBottom: 14,
          }}
        >
          {offer.files.map((file) => (
            <div key={file.fileIndex} className="st-file-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                <FileCategoryBadge name={file.name} mimeType={file.mimeType} />
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 600,
                      fontSize: '0.88rem',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {file.name}
                  </div>
                  <div className="mono" style={{ fontSize: '0.74rem', color: 'var(--md-sys-color-outline)' }}>
                    {formatBytes(file.size)}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="mono" style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: 14 }}>
          Total: {offer.files.length} file{offer.files.length === 1 ? '' : 's'} ·{' '}
          {formatBytes(offer.totalBytes)}
        </div>

        {requirePin && (
          <div style={{ marginBottom: 14 }}>
            <label
              htmlFor="incoming-pin-input"
              style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', fontWeight: 600, marginBottom: 6 }}
            >
              <MsIcon name="lock" size={16} /> Enter Receiver PIN to Accept
            </label>
            <input
              id="incoming-pin-input"
              type="password"
              className="st-input"
              placeholder="PIN code"
              value={pinCode}
              onChange={(e) => setPinCode(e.target.value)}
            />
          </div>
        )}

        {errorMsg && (
          <div className="st-pill-error" style={{ width: '100%', marginBottom: 14 }}>
            {errorMsg}
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="st-btn st-btn-danger"
            disabled={busy}
            onClick={() => onReject('Declined by receiver')}
          >
            Reject
          </button>
          {canFsAccess && (
            <button
              type="button"
              className="st-btn st-btn-tonal"
              disabled={busy}
              onClick={() => void handleAccept(true)}
            >
              <MsIcon name="folder_open" size={16} /> Save To...
            </button>
          )}
          <button
            type="button"
            className="st-btn st-btn-primary"
            disabled={busy}
            onClick={() => void handleAccept(false)}
          >
            <MsIcon name="check" size={17} /> {busy ? 'Opening Stream...' : 'Accept'}
          </button>
        </div>
      </div>
    </div>
  );
}
