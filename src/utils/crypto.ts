export interface SessionIdentity {
  fingerprint: string;
}

/**
 * Generates an ephemeral ECDSA P-256 identity keypair (when Secure Context is active)
 * or falls back to a random 128-bit session token for fingerprint derivation.
 */
export async function createSessionIdentity(): Promise<SessionIdentity> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const kp = await crypto.subtle.generateKey(
        { name: 'ECDSA', namedCurve: 'P-256' },
        true,
        ['sign', 'verify'],
      );
      const rawPub = await crypto.subtle.exportKey('spki', kp.publicKey);
      const digest = await crypto.subtle.digest('SHA-256', rawPub);
      const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
      return { fingerprint: hex.slice(0, 16).toUpperCase() };
    } catch {
      // Fallback below
    }
  }

  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return {
    fingerprint: Array.from(bytes, (b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase(),
  };
}

/**
 * Computes a deterministic 6-character Short Authentication String (SAS)
 * shared between both Sender and Receiver for visual verification.
 */
export async function computeVerificationCode(
  fingerprintA: string,
  fingerprintB: string,
  transferId: string,
): Promise<string> {
  const ordered = [fingerprintA, fingerprintB].sort().join(':');
  const input = new TextEncoder().encode(`${ordered}:${transferId}`);

  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', input);
    const bytes = new Uint8Array(digest);
    const num = ((bytes[0]! << 16) | (bytes[1]! << 8) | bytes[2]!) % 1_000_000;
    return num.toString().padStart(6, '0').replace(/(\d{3})(\d{3})/, '$1-$2');
  }

  let hash = 2166136261;
  for (const b of input) {
    hash ^= b;
    hash = Math.imul(hash, 16777619);
  }
  const num = (hash >>> 0) % 1_000_000;
  return num.toString().padStart(6, '0').replace(/(\d{3})(\d{3})/, '$1-$2');
}
