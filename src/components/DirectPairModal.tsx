import { useState } from 'react';
import type { DirectAnswerResult, DirectOfferSession } from '../services/webrtcTransfer';
import { MsIcon, QrCodeSvg } from './MaterialComponents';

interface DirectPairModalProps {
  onClose: () => void;
  onCreateOffer: () => Promise<DirectOfferSession>;
  onAcceptOffer: (encodedOffer: string) => Promise<DirectAnswerResult>;
  onCompleteOffer: (
    session: DirectOfferSession,
    encodedAnswer: string,
  ) => Promise<{ alias: string; fingerprint: string }>;
}

export function DirectPairModal({
  onClose,
  onCreateOffer,
  onAcceptOffer,
  onCompleteOffer,
}: DirectPairModalProps) {
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [offerSession, setOfferSession] = useState<DirectOfferSession | null>(null);
  const [answerInput, setAnswerInput] = useState('');
  const [offerInput, setOfferInput] = useState('');
  const [generatedAnswer, setGeneratedAnswer] = useState<DirectAnswerResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setErrorMsg('Clipboard unavailable; please select and copy manually.');
    }
  };

  const handleGenerateOffer = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const session = await onCreateOffer();
      setOfferSession(session);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create direct offer');
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteOffer = async () => {
    if (!offerSession || !answerInput.trim()) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await onCompleteOffer(offerSession, answerInput.trim());
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid answer code');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinOffer = async () => {
    if (!offerInput.trim()) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await onAcceptOffer(offerInput.trim());
      setGeneratedAnswer(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid offer code');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Zero-Server Direct Pairing"
      onClick={onClose}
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
            <h2 className="st-headline-sm" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <MsIcon name="qr_code_2" size={20} />
              Zero-Server Direct Pairing
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'var(--md-sys-color-on-surface-variant)' }}>
              Pair two browsers directly using compressed SDP tokens with zero server state.
            </p>
          </div>
          <button type="button" className="st-icon-btn" onClick={onClose} aria-label="Close">
            <MsIcon name="close" size={18} />
          </button>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 4,
            padding: 4,
            borderRadius: 8,
            background: 'var(--md-sys-color-surface-container)',
            marginBottom: 16,
          }}
        >
          <button
            type="button"
            className={`stitch-nav-btn ${tab === 'create' ? 'active' : ''}`}
            style={{ justifyContent: 'center' }}
            onClick={() => {
              setTab('create');
              setErrorMsg(null);
            }}
          >
            1. Host / Send Link
          </button>
          <button
            type="button"
            className={`stitch-nav-btn ${tab === 'join' ? 'active' : ''}`}
            style={{ justifyContent: 'center' }}
            onClick={() => {
              setTab('join');
              setErrorMsg(null);
            }}
          >
            2. Join / Receive Link
          </button>
        </div>

        {errorMsg && (
          <div className="st-pill-error" style={{ width: '100%', marginBottom: 14 }}>
            {errorMsg}
          </div>
        )}

        {tab === 'create' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {!offerSession ? (
              <button
                type="button"
                className="st-btn st-btn-lg st-btn-primary"
                disabled={busy}
                onClick={() => void handleGenerateOffer()}
              >
                <MsIcon name="link" size={18} />
                {busy ? 'Gathering LAN Candidates...' : 'Generate Pairing Offer Code'}
              </button>
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <QrCodeSvg value={offerSession.encodedOffer} size={180} />
                </div>

                <div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>
                    Step A: Share this Offer Code with the receiving device
                  </div>
                  <textarea readOnly className="st-textarea" value={offerSession.encodedOffer} />
                  <button
                    type="button"
                    className="st-btn st-btn-sm st-btn-tonal"
                    style={{ marginTop: 8 }}
                    onClick={() => void copyText(offerSession.encodedOffer)}
                  >
                    <MsIcon name={copied ? 'check' : 'content_copy'} size={15} />
                    {copied ? 'Copied!' : 'Copy Offer Code'}
                  </button>
                </div>

                <div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>
                    Step B: Paste Answer Code returned by receiver
                  </div>
                  <textarea
                    className="st-textarea"
                    placeholder="Paste AITHER1:... answer code here"
                    value={answerInput}
                    onChange={(e) => setAnswerInput(e.target.value)}
                  />
                </div>

                <button
                  type="button"
                  className="st-btn st-btn-primary"
                  disabled={busy || !answerInput.trim()}
                  onClick={() => void handleCompleteOffer()}
                >
                  Complete Direct Connection
                </button>
              </>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {!generatedAnswer ? (
              <>
                <div>
                  <div style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>
                    Paste Offer Code from the sending device
                  </div>
                  <textarea
                    className="st-textarea"
                    placeholder="Paste AITHER1:... offer code here"
                    value={offerInput}
                    onChange={(e) => setOfferInput(e.target.value)}
                  />
                </div>

                <button
                  type="button"
                  className="st-btn st-btn-primary"
                  disabled={busy || !offerInput.trim()}
                  onClick={() => void handleJoinOffer()}
                >
                  {busy ? 'Generating Answer...' : 'Accept Offer & Generate Answer'}
                </button>
              </>
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <QrCodeSvg value={generatedAnswer.encodedAnswer} size={180} />
                </div>
                <div style={{ fontSize: '0.82rem', fontWeight: 600 }}>
                  Send this Answer Code back to {generatedAnswer.remoteAlias}:
                </div>
                <textarea readOnly className="st-textarea" value={generatedAnswer.encodedAnswer} />
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="st-btn st-btn-tonal"
                    onClick={() => void copyText(generatedAnswer.encodedAnswer)}
                  >
                    <MsIcon name={copied ? 'check' : 'content_copy'} size={15} />
                    {copied ? 'Copied!' : 'Copy Answer Code'}
                  </button>
                  <button type="button" className="st-btn st-btn-primary" onClick={onClose}>
                    Done — Wait for Transfer
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
