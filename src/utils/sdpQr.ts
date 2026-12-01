import { strFromU8, strToU8, zlibSync, unzlibSync } from 'fflate';

export interface CompactSignalPayload {
  v: 1;
  kind: 'offer' | 'answer';
  alias: string;
  fingerprint: string;
  sdp: string;
  type: RTCSdpType;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(token: string): Uint8Array {
  const padded = token.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(token.length / 4) * 4, '=');
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function encodeDirectSignalCode(payload: CompactSignalPayload): string {
  const jsonBytes = strToU8(JSON.stringify(payload));
  const compressed = zlibSync(jsonBytes, { level: 9 });
  return `AITHER1:${toBase64Url(compressed)}`;
}

export function decodeDirectSignalCode(rawCode: string): CompactSignalPayload {
  const trimmed = rawCode.trim();
  const token = trimmed.startsWith('AITHER1:') ? trimmed.slice(8) : trimmed;
  const compressed = fromBase64Url(token);
  const jsonBytes = unzlibSync(compressed);
  const parsed = JSON.parse(strFromU8(jsonBytes)) as CompactSignalPayload;
  if (
    parsed.v !== 1 ||
    (parsed.kind !== 'offer' && parsed.kind !== 'answer') ||
    typeof parsed.sdp !== 'string'
  ) {
    throw new Error('Invalid pairing code format');
  }
  return parsed;
}
