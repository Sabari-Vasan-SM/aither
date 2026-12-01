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
      width: size,
      margin: 2,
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
        style={{
          width: size,
          height: size,
          borderRadius: 12,
          background: '#fff',
          display: 'grid',
          placeItems: 'center',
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
      style={{
        width: size,
        height: size,
        borderRadius: 14,
        overflow: 'hidden',
        background: '#ffffff',
        padding: 8,
        border: '1px solid var(--md-sys-color-outline-variant)',
      }}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
}
