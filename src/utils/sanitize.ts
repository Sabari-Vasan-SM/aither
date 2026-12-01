const WINDOWS_RESERVED_NAMES = new Set([
  'con',
  'prn',
  'aux',
  'nul',
  'com1',
  'com2',
  'com3',
  'com4',
  'com5',
  'com6',
  'com7',
  'com8',
  'com9',
  'lpt1',
  'lpt2',
  'lpt3',
  'lpt4',
  'lpt5',
  'lpt6',
  'lpt7',
  'lpt8',
  'lpt9',
]);

const MAX_FILENAME_LENGTH = 180;
export const MAX_FILES_PER_TRANSFER = 500;
export const MAX_MEMORY_BLOB_BYTES = 150 * 1024 * 1024; // 150 MB safe cap if OPFS/FS-Access unavailable

/**
 * Strips traversal patterns, control chars, OS-illegal chars, and reserved names.
 */
export function sanitizeFilename(rawName: string, fallbackIndex = 0): string {
  const normalized = rawName
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/\\/g, '/')
    .split('/')
    .pop() ?? '';

  let cleaned = normalized
    .replace(/^\.+/, '')
    .replace(/[<>:"|?*]/g, '_')
    .trim();

  if (!cleaned || cleaned === '.' || cleaned === '..') {
    cleaned = `file_${fallbackIndex + 1}`;
  }

  const dotIdx = cleaned.lastIndexOf('.');
  const base = dotIdx > 0 ? cleaned.slice(0, dotIdx) : cleaned;
  const ext = dotIdx > 0 ? cleaned.slice(dotIdx) : '';

  if (WINDOWS_RESERVED_NAMES.has(base.toLowerCase())) {
    cleaned = `_${base}${ext}`;
  }

  if (cleaned.length > MAX_FILENAME_LENGTH) {
    const safeExt = ext.slice(0, 20);
    const maxBase = MAX_FILENAME_LENGTH - safeExt.length;
    cleaned = `${base.slice(0, Math.max(1, maxBase))}${safeExt}`;
  }

  return cleaned;
}

export function deduplicateFilenames(names: string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const key = name.toLowerCase();
    const count = seen.get(key) ?? 0;
    seen.set(key, count + 1);
    if (count === 0) return name;

    const dotIdx = name.lastIndexOf('.');
    if (dotIdx > 0) {
      return `${name.slice(0, dotIdx)} (${count})${name.slice(dotIdx)}`;
    }
    return `${name} (${count})`;
  });
}

export function sanitizeMimeType(rawMime: string | undefined): string {
  if (!rawMime || typeof rawMime !== 'string') return 'application/octet-stream';
  const cleaned = rawMime.trim().toLowerCase().split(';')[0] ?? '';
  if (!/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/.test(cleaned)) {
    return 'application/octet-stream';
  }
  // Never mark received active HTML/SVG payloads as directly renderable MIME
  if (cleaned === 'text/html' || cleaned === 'image/svg+xml' || cleaned === 'application/xhtml+xml') {
    return 'application/octet-stream';
  }
  return cleaned;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  const decimals = idx === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(decimals)} ${units[idx]}`;
}

export function formatSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '0 B/s';
  return `${formatBytes(bytesPerSec)}/s`;
}

export function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '--';
  if (seconds < 1) return '< 1s';
  const rounded = Math.ceil(seconds);
  if (rounded < 60) return `${rounded}s`;
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  if (mins < 60) return `${mins}m ${secs}s`;
  const hours = Math.floor(mins / 60);
  return `${hours}h ${mins % 60}m`;
}

export function getFileCategory(name: string, mimeType: string): 'image' | 'video' | 'audio' | 'archive' | 'document' | 'other' {
  const lower = name.toLowerCase();
  const mime = mimeType.toLowerCase();
  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif|heic|bmp|ico)$/.test(lower)) {
    return 'image';
  }
  if (mime.startsWith('video/') || /\.(mp4|mov|mkv|webm|avi|m4v)$/.test(lower)) {
    return 'video';
  }
  if (mime.startsWith('audio/') || /\.(mp3|wav|flac|aac|m4a|ogg|opus)$/.test(lower)) {
    return 'audio';
  }
  if (/\.(zip|tar|gz|tgz|7z|rar|bz2|xz)$/.test(lower) || mime.includes('zip') || mime.includes('compressed')) {
    return 'archive';
  }
  if (
    mime.startsWith('text/') ||
    mime.includes('pdf') ||
    mime.includes('document') ||
    mime.includes('spreadsheet') ||
    mime.includes('presentation') ||
    /\.(pdf|docx?|xlsx?|pptx?|txt|md|csv|json|xml|rtf)$/.test(lower)
  ) {
    return 'document';
  }
  return 'other';
}
