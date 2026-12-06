import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import type { DeviceType, TransferStatus } from '../types/protocol';
import { getFileCategory } from '../utils/sanitize';

export function MsIcon({
  name,
  size = 20,
  className = '',
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  return (
    <span
      className={`ms-icon ${className}`}
      style={{ fontSize: size }}
      aria-hidden="true"
    >
      {name}
    </span>
  );
}

export function deviceMsIconName(type: DeviceType): string {
  if (type === 'mobile') return 'phone_iphone';
  if (type === 'tablet') return 'tablet_mac';
  return 'laptop_mac';
}

export function DeviceIcon({ type, size = 22 }: { type: DeviceType; size?: number }) {
  return <MsIcon name={deviceMsIconName(type)} size={size} />;
}

export function FileCategoryBadge({
  name,
  mimeType,
  previewUrl,
}: {
  name: string;
  mimeType: string;
  previewUrl?: string;
}) {
  if (previewUrl) {
    return <img src={previewUrl} alt={name} className="st-file-thumb" />;
  }
  const cat = getFileCategory(name, mimeType);
  const iconName =
    cat === 'image'
      ? 'image'
      : cat === 'video'
        ? 'movie'
        : cat === 'audio'
          ? 'music_note'
          : cat === 'archive'
            ? 'folder_zip'
            : cat === 'document'
              ? 'description'
              : 'draft';

  return (
    <div className="st-file-icon">
      <MsIcon name={iconName} size={20} />
    </div>
  );
}

export function ExpressiveProgressBar({
  percent,
  status,
}: {
  percent: number;
  status: TransferStatus;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const isFailed =
    status === 'failed' ||
    status === 'interrupted' ||
    status === 'rejected' ||
    status === 'cancelled';

  return (
    <div
      className="st-progress-track"
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`st-progress-fill ${isFailed ? 'failed' : ''}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function StatusPill({ status }: { status: TransferStatus }) {
  switch (status) {
    case 'completed':
      return (
        <span className="st-pill-tag" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: 'var(--md-sys-color-primary)',
            }}
          />
          Completed
        </span>
      );
    case 'transferring':
      return (
        <span className="st-pill st-pill-dark">
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: 'var(--md-sys-color-on-primary)',
            }}
          />
          Transferring
        </span>
      );
    case 'awaiting_approval':
      return (
        <span className="st-pill">
          <MsIcon name="hourglass_top" size={14} /> Waiting Approval
        </span>
      );
    case 'connecting':
      return (
        <span className="st-pill">
          <MsIcon name="sync" size={14} /> Connecting
        </span>
      );
    case 'paused':
      return (
        <span className="st-pill">
          <MsIcon name="pause" size={14} /> Paused
        </span>
      );
    case 'interrupted':
      return (
        <span className="st-pill-error" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: 'var(--md-sys-color-error)',
            }}
          />
          Interrupted
        </span>
      );
    case 'rejected':
      return <span className="st-pill-error">Declined</span>;
    case 'cancelled':
      return <span className="st-pill-tag">Cancelled</span>;
    case 'failed':
      return (
        <span className="st-pill-error" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: 'var(--md-sys-color-error)',
            }}
          />
          Failed
        </span>
      );
  }
}

/**
 * Stitch Monochrome Illustration 03: Tilted document pages flanking a central folder with upward arrow.
 */
export function UploadIllustrationSvg() {
  return (
    <svg
      width="220"
      height="136"
      viewBox="0 0 220 136"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Left tilted document */}
      <g transform="rotate(-11 46 70)">
        <rect
          x="22"
          y="40"
          width="46"
          height="58"
          rx="8"
          fill="var(--md-sys-color-surface-container-lowest)"
          stroke="var(--md-sys-color-primary)"
          strokeWidth="2.5"
        />
        <line
          x1="33"
          y1="56"
          x2="55"
          y2="56"
          stroke="var(--md-sys-color-outline)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </g>
      {/* Right tilted document */}
      <g transform="rotate(9 174 68)">
        <rect
          x="152"
          y="38"
          width="46"
          height="58"
          rx="8"
          fill="var(--md-sys-color-surface-container-lowest)"
          stroke="var(--md-sys-color-primary)"
          strokeWidth="2.5"
        />
        <line
          x1="163"
          y1="54"
          x2="185"
          y2="54"
          stroke="var(--md-sys-color-outline)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </g>
      {/* Central folder outline */}
      <path
        d="M66 36C66 31.5817 69.5817 28 74 28H93.3726C95.4943 28 97.5292 28.8429 99.0294 30.3431L104.686 36H146C150.418 36 154 39.5817 154 44V100C154 104.418 150.418 108 146 108H74C69.5817 108 66 104.418 66 100V36Z"
        fill="var(--md-sys-color-surface-container-lowest)"
        stroke="var(--md-sys-color-primary)"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      {/* Upward transfer circle */}
      <circle cx="110" cy="68" r="24" fill="var(--md-sys-color-primary)" />
      <path
        d="M110 80V57M110 57L101 66M110 57L119 66"
        stroke="var(--md-sys-color-on-primary)"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Monochrome Editorial Illustration: Two devices scanning Wi-Fi for nearby peers.
 */
export function PeerRadarEmptyIllustrationSvg() {
  return (
    <svg
      width="220"
      height="124"
      viewBox="0 0 220 124"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ maxWidth: '100%', height: 'auto', display: 'block', margin: '0 auto' }}
      aria-hidden="true"
    >
      {/* Ground line */}
      <line
        x1="22"
        y1="104"
        x2="198"
        y2="104"
        stroke="var(--md-sys-color-outline-variant)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Subtle foliage accent matching splash style */}
      <path
        d="M36 104C36 88 28 76 20 70M36 104C36 92 43 82 48 78"
        stroke="var(--md-sys-color-outline)"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      {/* Left Laptop */}
      <rect
        x="48"
        y="46"
        width="56"
        height="44"
        rx="6"
        fill="var(--md-sys-color-surface-container-lowest)"
        stroke="var(--md-sys-color-primary)"
        strokeWidth="2.2"
      />
      <rect x="54" y="52" width="44" height="30" rx="3" fill="var(--md-sys-color-surface-container)" />
      <path
        d="M40 96H112L107 104H45L40 96Z"
        fill="var(--md-sys-color-surface-container-low)"
        stroke="var(--md-sys-color-primary)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Wi-Fi arcs */}
      <path
        d="M112 52C119 45 129 45 136 52M116 60C121 55 127 55 132 60"
        stroke="var(--md-sys-color-primary)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <circle cx="124" cy="68" r="2.8" fill="var(--md-sys-color-primary)" />
      {/* Right Smartphone */}
      <rect
        x="146"
        y="38"
        width="36"
        height="66"
        rx="7"
        fill="var(--md-sys-color-surface-container-lowest)"
        stroke="var(--md-sys-color-primary)"
        strokeWidth="2.2"
      />
      <rect x="151" y="45" width="26" height="48" rx="3" fill="var(--md-sys-color-surface-container)" />
      <line
        x1="160"
        y1="98"
        x2="168"
        y2="98"
        stroke="var(--md-sys-color-outline)"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Monochrome Editorial Illustration: Direct P2P folder handoff between laptop and phone.
 */
export function TransferEmptyIllustrationSvg() {
  return (
    <svg
      width="240"
      height="132"
      viewBox="0 0 240 132"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ maxWidth: '100%', height: 'auto', display: 'block', margin: '0 auto' }}
      aria-hidden="true"
    >
      <line
        x1="20"
        y1="112"
        x2="220"
        y2="112"
        stroke="var(--md-sys-color-outline-variant)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Left Phone */}
      <rect
        x="34"
        y="40"
        width="42"
        height="72"
        rx="8"
        fill="var(--md-sys-color-surface-container-lowest)"
        stroke="var(--md-sys-color-primary)"
        strokeWidth="2.2"
      />
      <rect x="40" y="48" width="30" height="52" rx="3" fill="var(--md-sys-color-surface-container)" />
      {/* Right Laptop */}
      <rect
        x="138"
        y="44"
        width="64"
        height="52"
        rx="6"
        fill="var(--md-sys-color-surface-container-lowest)"
        stroke="var(--md-sys-color-primary)"
        strokeWidth="2.2"
      />
      <rect x="144" y="50" width="52" height="38" rx="3" fill="var(--md-sys-color-surface-container)" />
      <path
        d="M128 104H212L206 112H134L128 104Z"
        fill="var(--md-sys-color-surface-container-low)"
        stroke="var(--md-sys-color-primary)"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {/* Dashed link arc */}
      <path
        d="M78 62C94 42 120 42 136 62"
        stroke="var(--md-sys-color-outline)"
        strokeWidth="1.8"
        strokeDasharray="4 4"
        strokeLinecap="round"
      />
      {/* Flying Folder */}
      <g transform="translate(88, 56)">
        <path
          d="M0 6C0 3.79086 1.79086 2 4 2H14L18 6H36C38.2091 6 40 7.79086 40 10V28C40 30.2091 38.2091 32 36 32H4C1.79086 32 0 30.2091 0 28V6Z"
          fill="var(--md-sys-color-primary)"
        />
        <path
          d="M15 17H25M25 17L21 13M25 17L21 21"
          stroke="var(--md-sys-color-on-primary)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
      {/* Floating check badge */}
      <circle
        cx="196"
        cy="34"
        r="12"
        fill="var(--md-sys-color-surface-container-lowest)"
        stroke="var(--md-sys-color-primary)"
        strokeWidth="2"
      />
      <path
        d="M191 34L194.5 37.5L201 31"
        stroke="var(--md-sys-color-primary)"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Monochrome Editorial Illustration: Local verified audit ledger document.
 */
export function HistoryEmptyIllustrationSvg() {
  return (
    <svg
      width="200"
      height="120"
      viewBox="0 0 200 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ maxWidth: '100%', height: 'auto', display: 'block', margin: '0 auto' }}
      aria-hidden="true"
    >
      <line
        x1="28"
        y1="104"
        x2="172"
        y2="104"
        stroke="var(--md-sys-color-outline-variant)"
        strokeWidth="2"
        strokeLinecap="round"
      />
      {/* Back sheet */}
      <rect
        x="68"
        y="22"
        width="68"
        height="82"
        rx="8"
        fill="var(--md-sys-color-surface-container)"
        stroke="var(--md-sys-color-outline)"
        strokeWidth="1.8"
      />
      {/* Front ledger sheet */}
      <rect
        x="58"
        y="16"
        width="68"
        height="82"
        rx="8"
        fill="var(--md-sys-color-surface-container-lowest)"
        stroke="var(--md-sys-color-primary)"
        strokeWidth="2.2"
      />
      <line x1="72" y1="34" x2="110" y2="34" stroke="var(--md-sys-color-primary)" strokeWidth="2.5" strokeLinecap="round" />
      <line x1="72" y1="48" x2="112" y2="48" stroke="var(--md-sys-color-outline)" strokeWidth="2.2" strokeLinecap="round" />
      <line x1="72" y1="60" x2="102" y2="60" stroke="var(--md-sys-color-outline)" strokeWidth="2.2" strokeLinecap="round" />
      {/* Verified seal */}
      <circle cx="122" cy="76" r="14" fill="var(--md-sys-color-primary)" />
      <path
        d="M116.5 76L120.5 80L128 72"
        stroke="var(--md-sys-color-on-primary)"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Monochrome Editorial Illustration: Encrypted node & shield badge for Settings.
 */
export function SettingsNodeIllustrationSvg() {
  return (
    <svg
      width="110"
      height="72"
      viewBox="0 0 110 72"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ maxWidth: '100%', height: 'auto', display: 'block', flexShrink: 0 }}
      aria-hidden="true"
    >
      <rect
        x="10"
        y="14"
        width="54"
        height="38"
        rx="6"
        fill="var(--md-sys-color-surface-container-lowest)"
        stroke="var(--md-sys-color-primary)"
        strokeWidth="2"
      />
      <rect x="15" y="19" width="44" height="26" rx="3" fill="var(--md-sys-color-surface-container)" />
      <path
        d="M4 58H70L66 64H8L4 58Z"
        fill="var(--md-sys-color-surface-container-low)"
        stroke="var(--md-sys-color-primary)"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      {/* Shield badge */}
      <path
        d="M84 18L98 23V35C98 44.5 91.8 52 84 55C76.2 52 70 44.5 70 35V23L84 18Z"
        fill="var(--md-sys-color-primary)"
      />
      <path
        d="M79 35.5L82.5 39L89.5 32"
        stroke="var(--md-sys-color-on-primary)"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Stitch Monochrome Illustration 00: Local Activity Archive Clock + Speed bars + Check badge.
 */
export function HistoryClockIllustrationSvg() {
  return (
    <svg
      width="84"
      height="84"
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect x="6" y="42" width="16" height="3" rx="1.5" fill="var(--md-sys-color-outline-variant)" />
      <rect x="2" y="50" width="20" height="3.5" rx="1.75" fill="var(--md-sys-color-primary)" />
      <rect x="8" y="58" width="14" height="3" rx="1.5" fill="var(--md-sys-color-outline-variant)" />
      <circle
        cx="56"
        cy="48"
        r="32"
        stroke="var(--md-sys-color-primary)"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M56 26V49H72"
        stroke="var(--md-sys-color-primary)"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="76" cy="68" r="14" fill="var(--md-sys-color-primary)" />
      <path
        d="M70 68L74 72L82 64"
        stroke="var(--md-sys-color-on-primary)"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function QrCodeSvg({
  value,
  size = 200,
}: {
  value: string;
  size?: number;
}) {
  const [svgMarkup, setSvgMarkup] = useState<string>('');

  useEffect(() => {
    let active = true;
    void QRCode.toString(value, {
      type: 'svg',
      margin: 1,
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    })
      .then((svg) => {
        if (active) setSvgMarkup(svg);
      })
      .catch(() => {
        if (active) setSvgMarkup('');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!svgMarkup) {
    return (
      <div
        className="st-qr-box"
        style={{
          maxWidth: size,
          color: '#1c1b1f',
          fontSize: '0.8rem',
        }}
      >
        Generating QR...
      </div>
    );
  }

  return (
    <div
      className="st-qr-box"
      style={{ maxWidth: size }}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
}
