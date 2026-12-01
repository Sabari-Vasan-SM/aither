const APP_SALT = process.env.AITHER_SIGNAL_SALT || 'aither-lan-share-v1';

export interface NetworkScope {
  networkId: string;
  ipFamily: 'ipv4' | 'ipv6' | 'local';
  isLocalDev: boolean;
  hasCustomRoom: boolean;
}

function stripPortAndBrackets(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith('[')) {
    const end = trimmed.indexOf(']');
    if (end !== -1) return trimmed.slice(1, end);
  }
  // IPv4 with port (e.g. 203.0.113.5:41234)
  if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(trimmed)) {
    return trimmed.split(':')[0] ?? trimmed;
  }
  return trimmed;
}

export function normalizeIp(rawIp: string): string {
  const cleaned = stripPortAndBrackets(rawIp);
  if (cleaned.toLowerCase().startsWith('::ffff:')) {
    return cleaned.slice(7);
  }
  return cleaned;
}

export function extractClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0];
    if (first && first.trim()) return normalizeIp(first);
  }

  const realIp =
    request.headers.get('x-real-ip') ||
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-vercel-forwarded-for');
  if (realIp && realIp.trim()) {
    return normalizeIp(realIp.split(',')[0] ?? realIp);
  }

  return '127.0.0.1';
}

function parseIpv4Octets(ip: string): number[] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d+$/.test(p) ? Number(p) : -1));
  if (nums.some((n) => n < 0 || n > 255)) return null;
  return nums;
}

export function isPrivateOrLocalIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (
    lower === '::1' ||
    lower === 'localhost' ||
    lower.startsWith('fe80:') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd')
  ) {
    return true;
  }

  const octets = parseIpv4Octets(lower);
  if (!octets) return false;
  const [a, b] = octets;
  if (a === 127 || a === 10 || a === 0) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 169 && b === 254) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  return false;
}

/**
 * Expands compressed IPv6 and returns the normalized /64 prefix (first 4 hextets).
 * Devices on the same Wi-Fi router with IPv6 SLAAC privacy addresses share the same /64.
 */
export function normalizeIpv6Prefix64(ip: string): string {
  const zoneIndex = ip.indexOf('%');
  const clean = (zoneIndex >= 0 ? ip.slice(0, zoneIndex) : ip).toLowerCase();
  const [left, right] = clean.split('::');
  const leftParts = left ? left.split(':').filter(Boolean) : [];
  const rightParts = right !== undefined ? (right ? right.split(':').filter(Boolean) : []) : [];

  if (right === undefined && leftParts.length !== 8) {
    return clean;
  }

  const missing = 8 - (leftParts.length + rightParts.length);
  if (missing < 0) return clean;

  const full = [
    ...leftParts,
    ...Array<string>(missing).fill('0'),
    ...rightParts,
  ].map((part) => part.padStart(4, '0'));

  return `${full.slice(0, 4).join(':')}::/64`;
}

export function sanitizeRoomCode(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 24);
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeNetworkScope(
  request: Request,
  rawRoomCode?: string | null,
): Promise<NetworkScope> {
  const ip = extractClientIp(request);
  const roomCode = sanitizeRoomCode(rawRoomCode);
  const isLocalDev = isPrivateOrLocalIp(ip);

  if (roomCode) {
    const networkId = (await sha256Hex(`${APP_SALT}:room:${roomCode}`)).slice(0, 32);
    return {
      networkId,
      ipFamily: isLocalDev ? 'local' : ip.includes(':') ? 'ipv6' : 'ipv4',
      isLocalDev,
      hasCustomRoom: true,
    };
  }

  let scopeSeed: string;
  let ipFamily: 'ipv4' | 'ipv6' | 'local';

  if (isLocalDev) {
    // Group localhost & RFC1918 clients together in local dev LAN testing
    scopeSeed = 'local-dev-lan';
    ipFamily = 'local';
  } else if (ip.includes(':')) {
    scopeSeed = `v6:${normalizeIpv6Prefix64(ip)}`;
    ipFamily = 'ipv6';
  } else {
    scopeSeed = `v4:${ip}`;
    ipFamily = 'ipv4';
  }

  const networkId = (await sha256Hex(`${APP_SALT}:${scopeSeed}`)).slice(0, 32);
  return {
    networkId,
    ipFamily,
    isLocalDev,
    hasCustomRoom: false,
  };
}
