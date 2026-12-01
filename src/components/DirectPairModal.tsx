import { Check, Copy, Link2, QrCode, X } from 'lucide-react';
import { useState } from 'react';
import type { DirectAnswerResult, DirectOfferSession } from '../services/webrtcTransfer';
import { QrCodeSvg } from './MaterialComponents';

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
        <div className="section-header">
          <div>
            <h2 className="section-title">
              <QrCode size={20} style={{ color: 'var(--md-sys-color-primary)' }} />
              Zero-Server Direct Pairing
            </h2>
            <p className="section-subtitle">
              Exchange a compressed WebRTC pairing code directly between two browsers with zero server state.
            </p>
          </div>
          <button type="button" className="m3-icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="segmented-group" style={{ width: '100%', marginBottom: 18 }}>
          <button
            type="button"
            className={`segmented-btn ${tab === 'create' ? 'active' : ''}`}
            onClick={() => {
              setTab('create');
              setErrorMsg(null);
            }}
          >
            1. Host / Send Link
          </button>
          <button
            type="button"
            className={`segmented-btn ${tab === 'join' ? 'active' : ''}`}
            onClick={() => {
              setTab('join');
              setErrorMsg(null);
            }}
          >
            2. Join / Receive Link
          </button>
        </div>

        {errorMsg && (
          <div
            className="m3-pill m3-pill-error"
            style={{ width: '100%', marginBottom: 14, borderRadius: 12, padding: '10px 14px' }}
          >
            {errorMsg}
          </div>
        )}

        {tab === 'create' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {!offerSession ? (
              <button
                type="button"
                className="m3-btn m3-btn-filled m3-btn-lg"
                disabled={busy}
                onClick={() => void handleGenerateOffer()}
              >
                <Link2 size={18} />
                {busy ? 'Gathering LAN ICE Candidates...' : 'Generate Pairing Offer Code'}
              </button>
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <QrCodeSvg value={offerSession.encodedOffer} size={185} />
                </div>

                <div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, marginBottom: 6 }}>
                    Step A: Share this Offer Code with the receiving device
                  </div>
                  <textarea
                    readOnly
                    className="m3-textarea"
                    value={offerSession.encodedOffer}
                  />
                  <button
                    type="button"
                    className="m3-btn m3-btn-sm m3-btn-tonal"
                    style={{ marginTop: 8 }}
                    onClick={() => void copyText(offerSession.encodedOffer)}
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? 'Copied!' : 'Copy Offer Code'}
                  </button>
                </div>

                <div>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, marginBottom: 6 }}>
                    Step B: Paste Answer Code returned by the receiving device
                  </div>
                  <textarea
                    className="m3-textarea"
                    placeholder="Paste AITHER1:... answer code here"
                    value={answerInput}
                    onChange={(e) => setAnswerInput(e.target.value)}
                  />
                </div>

                <button
                  type="button"
                  className="m3-btn m3-btn-filled"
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
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, marginBottom: 6 }}>
                    Paste Offer Code from the sending device
                  </div>
                  <textarea
                    className="m3-textarea"
                    placeholder="Paste AITHER1:... offer code here"
                    value={offerInput}
                    onChange={(e) => setOfferInput(e.target.value)}
                  />
                </div>

                <button
                  type="button"
                  className="m3-btn m3-btn-filled"
                  disabled={busy || !offerInput.trim()}
                  onClick={() => void handleJoinOffer()}
                >
                  {busy ? 'Generating Answer...' : 'Accept Offer & Generate Answer'}
                </button>
              </>
            ) : (
              <>
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <QrCodeSvg value={generatedAnswer.encodedAnswer} size={185} />
                </div>
                <div style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                  Send this Answer Code back to {generatedAnswer.remoteAlias} to start receiving:
                </div>
                <textarea
                  readOnly
                  className="m3-textarea"
                  value={generatedAnswer.encodedAnswer}
                />
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="m3-btn m3-btn-tonal"
                    onClick={() => void copyText(generatedAnswer.encodedAnswer)}
                  >
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? 'Copied!' : 'Copy Answer Code'}
                  </button>
                  <button type="button" className="m3-btn m3-btn-filled" onClick={onClose}>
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
