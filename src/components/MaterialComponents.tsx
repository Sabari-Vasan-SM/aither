import {
  Archive,
  CheckCircle2,
  Clock,
  File as FileIcon,
  FileText,
  Film,
  Image as ImageIcon,
  Laptop,
  Music,
  PauseCircle,
  ShieldAlert,
  Smartphone,
  Tablet,
  XCircle,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import type { DeviceType, TransferStatus } from '../types/protocol';
import { getFileCategory } from '../utils/sanitize';

export function DeviceIcon({ type, size = 22 }: { type: DeviceType; size?: number }) {
  if (type === 'mobile') return <Smartphone size={size} />;
  if (type === 'tablet') return <Tablet size={size} />;
  return <Laptop size={size} />;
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
    return <img src={previewUrl} alt={name} className="file-thumb" />;
  }
  const cat = getFileCategory(name, mimeType);
  const styleMap: Record<
    ReturnType<typeof getFileCategory>,
    { bg: string; fg: string; icon: React.ReactNode }
  > = {
    image: {
      bg: 'var(--md-sys-color-tertiary-container)',
      fg: 'var(--md-sys-color-on-tertiary-container)',
      icon: <ImageIcon size={20} />,
    },
    video: {
      bg: 'var(--md-sys-color-primary-container)',
      fg: 'var(--md-sys-color-on-primary-container)',
      icon: <Film size={20} />,
    },
    audio: {
      bg: 'var(--md-sys-color-secondary-container)',
      fg: 'var(--md-sys-color-on-secondary-container)',
      icon: <Music size={20} />,
    },
    archive: {
      bg: 'var(--md-sys-color-warning-container)',
      fg: 'var(--md-sys-color-on-warning-container)',
      icon: <Archive size={20} />,
    },
    document: {
      bg: 'var(--md-sys-color-success-container)',
      fg: 'var(--md-sys-color-on-success-container)',
      icon: <FileText size={20} />,
    },
    other: {
      bg: 'var(--md-sys-color-surface-container-highest)',
      fg: 'var(--md-sys-color-on-surface-variant)',
      icon: <FileIcon size={20} />,
    },
  };

  const entry = styleMap[cat];
  return (
    <div
      className="file-cat-icon"
      style={{ backgroundColor: entry.bg, color: entry.fg }}
    >
      {entry.icon}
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
  const fillClass =
    status === 'completed'
      ? 'completed'
      : status === 'paused'
        ? 'paused'
        : status === 'failed' || status === 'interrupted' || status === 'rejected' || status === 'cancelled'
          ? 'failed'
          : 'animating';

  return (
    <div className="m3-progress-track" role="progressbar" aria-valuenow={Math.round(clamped)} aria-valuemin={0} aria-valuemax={100}>
      <div
        className={`m3-progress-fill ${fillClass}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function StatusPill({ status }: { status: TransferStatus }) {
  switch (status) {
    case 'completed':
      return (
        <span className="m3-pill m3-pill-success">
          <CheckCircle2 size={14} /> Completed
        </span>
      );
    case 'transferring':
      return (
        <span className="m3-pill m3-pill-primary">
          <Clock size={14} /> Transferring
        </span>
      );
    case 'awaiting_approval':
      return (
        <span className="m3-pill m3-pill-warning">
          <Clock size={14} /> Waiting Approval
        </span>
      );
    case 'connecting':
      return (
        <span className="m3-pill">
          <Clock size={14} /> Connecting
        </span>
      );
    case 'paused':
      return (
        <span className="m3-pill m3-pill-warning">
          <PauseCircle size={14} /> Paused
        </span>
      );
    case 'interrupted':
      return (
        <span className="m3-pill m3-pill-error">
          <ShieldAlert size={14} /> Interrupted
        </span>
      );
    case 'rejected':
      return (
        <span className="m3-pill m3-pill-error">
          <XCircle size={14} /> Declined
        </span>
      );
    case 'cancelled':
      return (
        <span className="m3-pill">
          <XCircle size={14} /> Cancelled
        </span>
      );
    case 'failed':
      return (
        <span className="m3-pill m3-pill-error">
          <XCircle size={14} /> Failed
        </span>
      );
  }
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
        dark: '#1b1b22',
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
          borderRadius: 16,
          background: '#fff',
          display: 'grid',
          placeItems: 'center',
          color: '#1b1b22',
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
        borderRadius: 18,
        overflow: 'hidden',
        background: '#ffffff',
        padding: 8,
        boxShadow: 'var(--md-shadow-sm)',
      }}
      // SVG string generated strictly by local qrcode package
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
    />
  );
}
