import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  computeNetworkScope,
  isPrivateOrLocalIp,
  normalizeIp,
  normalizeIpv6Prefix64,
} from '../api/_lib/network';
import { getSignalStore } from '../api/_lib/store';
import { GET as networkGet } from '../api/network';
import { POST as signalPost } from '../api/signal';
import {
  encodeMqttConnect,
  encodeMqttPublish,
  encodeMqttSubscribe,
  parseMqttPackets,
} from '../src/services/mqttSignaling';
import { createFileSink } from '../src/services/storageManager';
import {
  isAndroidBrowser,
  isIosBrowser,
  saveFileToDevice,
} from '../src/utils/deviceSave';
import { IncrementalSha256 } from '../src/utils/sha256';
import { decodeDataFrame, encodeDataFrame } from '../src/utils/frameCodec';
import {
  deduplicateFilenames,
  formatBytes,
  sanitizeFilename,
  sanitizeMimeType,
} from '../src/utils/sanitize';
import { decodeDirectSignalCode, encodeDirectSignalCode } from '../src/utils/sdpQr';
import { IncrementalSha256 } from '../src/utils/sha256';

describe('Network & IP scoping', () => {
  it('normalizes IPv4-mapped IPv6 and ports cleanly', () => {
    expect(normalizeIp('::ffff:192.168.1.24')).toBe('192.168.1.24');
    expect(normalizeIp('203.0.113.10:54321')).toBe('203.0.113.10');
    expect(normalizeIp('[2001:db8::1]:443')).toBe('2001:db8::1');
  });

  it('detects private/local LAN addresses vs public IPs', () => {
    expect(isPrivateOrLocalIp('192.168.1.42')).toBe(true);
    expect(isPrivateOrLocalIp('10.0.0.5')).toBe(true);
    expect(isPrivateOrLocalIp('172.16.8.1')).toBe(true);
    expect(isPrivateOrLocalIp('127.0.0.1')).toBe(true);
    expect(isPrivateOrLocalIp('::1')).toBe(true);
    expect(isPrivateOrLocalIp('fe80::1234')).toBe(true);
    expect(isPrivateOrLocalIp('8.8.8.8')).toBe(false);
    expect(isPrivateOrLocalIp('2001:4860:4860::8888')).toBe(false);
  });

  it('groups IPv6 SLAAC privacy addresses under the same /64 prefix', () => {
    const devA = normalizeIpv6Prefix64('2405:201:400a:8102:11aa:22bb:33cc:44dd');
    const devB = normalizeIpv6Prefix64('2405:201:400a:8102:99ff:88ee:77dd:66cc');
    expect(devA).toBe('2405:0201:400a:8102::/64');
    expect(devA).toBe(devB);
  });

  it('computes identical hashed networkIds for same Wi-Fi without exposing raw IP', async () => {
    const reqA = new Request('https://example.com/api/network', {
      headers: { 'x-forwarded-for': '203.0.113.77' },
    });
    const reqB = new Request('https://example.com/api/network', {
      headers: { 'x-forwarded-for': '203.0.113.77' },
    });
    const reqOther = new Request('https://example.com/api/network', {
      headers: { 'x-forwarded-for': '198.51.100.12' },
    });

    const scopeA = await computeNetworkScope(reqA);
    const scopeB = await computeNetworkScope(reqB);
    const scopeOther = await computeNetworkScope(reqOther);

    expect(scopeA.networkId).toBe(scopeB.networkId);
    expect(scopeA.networkId).not.toBe(scopeOther.networkId);
    expect(scopeA.networkId).not.toContain('203.0.113.77');
  });
});

describe('Serverless signaling API handlers', () => {
  it('registers peers in the same network scope and routes SDP signals', async () => {
    const headersA = {
      'content-type': 'application/json',
      'x-forwarded-for': '198.51.100.44',
    };

    const netRes = await networkGet(
      new Request('https://share.example.com/api/network', { headers: headersA }),
    );
    const netJson = (await netRes.json()) as { ok: boolean; networkId: string };
    expect(netJson.ok).toBe(true);
    expect(netJson.networkId).toHaveLength(32);

    const regA = await signalPost(
      new Request('https://share.example.com/api/signal', {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({
          action: 'register',
          peerId: 'peer_alpha_1234',
          peer: {
            alias: 'Cobalt Falcon',
            os: 'macOS',
            browser: 'Chrome',
            deviceType: 'desktop',
            publicKeyFingerprint: 'ABCD1234',
            acceptingTransfers: true,
            capabilities: { fsAccess: true, opfs: true },
          },
        }),
      }),
    );
    expect(regA.status).toBe(200);

    const regB = await signalPost(
      new Request('https://share.example.com/api/signal', {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({
          action: 'register',
          peerId: 'peer_beta_5678',
          peer: {
            alias: 'Amber Fox',
            os: 'iOS',
            browser: 'Safari',
            deviceType: 'mobile',
            publicKeyFingerprint: 'EFGH5678',
            acceptingTransfers: true,
            capabilities: { fsAccess: false, opfs: true },
          },
        }),
      }),
    );
    const regBJson = (await regB.json()) as { peers: Array<{ peerId: string; alias: string }> };
    expect(regBJson.peers.some((p) => p.peerId === 'peer_alpha_1234')).toBe(true);

    const sendSig = await signalPost(
      new Request('https://share.example.com/api/signal', {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({
          action: 'signal',
          peerId: 'peer_beta_5678',
          toPeerId: 'peer_alpha_1234',
          kind: 'offer',
          payload: { transferId: 'tx1', sdp: 'v=0...' },
        }),
      }),
    );
    expect(sendSig.status).toBe(200);

    const pollA = await signalPost(
      new Request('https://share.example.com/api/signal', {
        method: 'POST',
        headers: headersA,
        body: JSON.stringify({
          action: 'poll',
          peerId: 'peer_alpha_1234',
        }),
      }),
    );
    const pollAJson = (await pollA.json()) as {
      registered: boolean;
      signals: Array<{ fromPeerId: string; kind: string }>;
    };
    expect(pollAJson.registered).toBe(true);
    expect(pollAJson.signals).toHaveLength(1);
    expect(pollAJson.signals[0]?.fromPeerId).toBe('peer_beta_5678');

    // Clean up test peers
    const store = getSignalStore();
    await store.removePeer(netJson.networkId, 'peer_alpha_1234');
    await store.removePeer(netJson.networkId, 'peer_beta_5678');
  });
});

describe('Security sanitization & formatting', () => {
  it('strips path traversal, illegal characters, and Windows reserved filenames', () => {
    expect(sanitizeFilename('../../etc/passwd')).toBe('passwd');
    expect(sanitizeFilename('C:\\Windows\\System32\\evil:file?.txt')).toBe('evil_file_.txt');
    expect(sanitizeFilename('CON.txt')).toBe('_CON.txt');
    expect(sanitizeFilename('...')).toBe('file_1');
  });

  it('deduplicates colliding sanitized filenames cleanly', () => {
    expect(deduplicateFilenames(['photo.png', 'photo.png', 'photo.png'])).toEqual([
      'photo.png',
      'photo (1).png',
      'photo (2).png',
    ]);
  });

  it('neutralizes active HTML and SVG MIME types', () => {
    expect(sanitizeMimeType('text/html; charset=utf-8')).toBe('application/octet-stream');
    expect(sanitizeMimeType('image/svg+xml')).toBe('application/octet-stream');
    expect(sanitizeMimeType('application/pdf')).toBe('application/pdf');
  });

  it('formats byte counts cleanly', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024)).toBe('1.00 KB');
    expect(formatBytes(15 * 1024 * 1024)).toBe('15.0 MB');
  });
});

describe('Binary data frame codec', () => {
  it('encodes and decodes large >4GiB offsets accurately', () => {
    const payload = new Uint8Array([1, 2, 3, 4, 255]);
    const largeOffset = 5 * 1024 * 1024 * 1024 + 123;
    const frame = encodeDataFrame(7, largeOffset, payload);
    const decoded = decodeDataFrame(frame);

    expect(decoded.fileIndex).toBe(7);
    expect(decoded.byteOffset).toBe(largeOffset);
    expect(Array.from(decoded.payload)).toEqual([1, 2, 3, 4, 255]);
  });

  it('rejects malformed frames', () => {
    expect(() => decodeDataFrame(new ArrayBuffer(4))).toThrow();
    const bad = new ArrayBuffer(20);
    expect(() => decodeDataFrame(bad)).toThrow();
  });
});

describe('Incremental SHA-256 streaming hash', () => {
  it('matches Node crypto SHA-256 across uneven chunk boundaries', () => {
    const sample = new TextEncoder().encode(
      'Aither Share local Wi-Fi transfer integrity test payload '.repeat(35),
    );
    const expected = createHash('sha256').update(sample).digest('hex');

    const hasher = new IncrementalSha256();
    hasher.update(sample.subarray(0, 17));
    hasher.update(sample.subarray(17, 130));
    hasher.update(sample.subarray(130, 512));
    hasher.update(sample.subarray(512));
    expect(hasher.digestHex()).toBe(expected);
  });
});

describe('Zero-server compressed SDP pairing codec', () => {
  it('round-trips compressed Offer and Answer bundles', () => {
    const token = encodeDirectSignalCode({
      v: 1,
      kind: 'offer',
      alias: 'Cobalt Falcon',
      fingerprint: 'ABCD1234EFGH5678',
      sdp: 'v=0\r\no=- 12345 2 IN IP4 127.0.0.1\r\n',
      type: 'offer',
    });
    expect(token.startsWith('AITHER1:')).toBe(true);
    const decoded = decodeDirectSignalCode(token);
    expect(decoded.alias).toBe('Cobalt Falcon');
    expect(decoded.kind).toBe('offer');
    expect(decoded.sdp).toContain('v=0');
  });
});

describe('MQTT 3.1.1 over WebSocket binary codec', () => {
  it('encodes CONNECT, SUBSCRIBE, PUBLISH and parses coalesced packets accurately', () => {
    const connectPkt = encodeMqttConnect('aither_peer_1', 45);
    expect(connectPkt[0]).toBe(0x10);

    const subPkt = encodeMqttSubscribe(42, ['aither/v2/room1/presence', 'aither/v2/room1/sig/p1']);
    expect(subPkt[0]).toBe(0x82);

    const pubBody = new TextEncoder().encode('{"v":2,"iv":"abc","ct":"xyz"}');
    const pubPkt = encodeMqttPublish('aither/v2/room1/presence', pubBody);

    // Simulate a server CONNACK + SUBACK + PUBLISH chunk stream
    const connack = new Uint8Array([0x20, 0x02, 0x00, 0x00]);
    const suback = new Uint8Array([0x90, 0x03, 0x00, 0x2a, 0x00]);
    const combined = new Uint8Array(connack.length + suback.length + pubPkt.length);
    combined.set(connack, 0);
    combined.set(suback, connack.length);
    combined.set(pubPkt, connack.length + suback.length);

    const { packets, consumed } = parseMqttPackets(combined);
    expect(consumed).toBe(combined.length);
    expect(packets).toHaveLength(3);
    expect(packets[0]).toEqual({ type: 'connack', returnCode: 0 });
    expect(packets[1]).toEqual({ type: 'suback', packetId: 42 });
    expect(packets[2]?.type).toBe('publish');
    if (packets[2]?.type === 'publish') {
      expect(packets[2].topic).toBe('aither/v2/room1/presence');
      expect(new TextDecoder().decode(packets[2].payload)).toBe('{"v":2,"iv":"abc","ct":"xyz"}');
    }
  });
});

describe('Mobile download handoff helpers', () => {
  it('detects iOS (including iPadOS) and Android user agents accurately', () => {
    expect(isIosBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5)).toBe(true);
    expect(isIosBrowser('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true);
    expect(isIosBrowser('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false);
    expect(isAndroidBrowser('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/130.0.0.0 Mobile')).toBe(true);
    expect(isAndroidBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe(false);
  });

  it('reports direct_disk handoff when file was written via File System Access API', async () => {
    const res = await saveFileToDevice(
      {
        fileIndex: 0,
        name: 'report.pdf',
        size: 1024,
        mimeType: 'application/pdf',
        transferredBytes: 1024,
        status: 'completed',
      },
      { userInitiated: false },
    );
    expect(res.status).toBe('direct_disk');
    expect(res.message).toContain('report.pdf');
  });

  it('reassembles multi-chunk binary frames into a downloadable Blob with matching size & SHA-256', async () => {
    const payload = new Uint8Array(300_000);
    for (let i = 0; i < payload.length; i += 1) {
      payload[i] = (i * 31) & 0xff;
    }

    const senderHash = new IncrementalSha256();
    senderHash.update(payload);
    const expectedSha = senderHash.digestHex();

    const sink = await createFileSink({
      transferId: 'tx-roundtrip-1',
      fileIndex: 0,
      sanitizedName: 'sample-video.mp4',
      declaredSize: payload.byteLength,
      mimeType: 'video/mp4',
    });

    const chunkSize = 131_072;
    for (let offset = 0; offset < payload.byteLength; offset += chunkSize) {
      const slice = payload.subarray(offset, Math.min(payload.byteLength, offset + chunkSize));
      const frame = encodeDataFrame(0, offset, slice);
      const decoded = decodeDataFrame(frame);
      await sink.write(decoded.byteOffset, decoded.payload);
    }

    const finalized = await sink.finalize();
    expect(finalized.bytesWritten).toBe(payload.byteLength);
    expect(finalized.sha256).toBe(expectedSha);
    expect(finalized.downloadUrl?.startsWith('blob:')).toBe(true);

    if (finalized.downloadUrl) {
      const downloadedBlob = await fetch(finalized.downloadUrl).then((r) => r.blob());
      expect(downloadedBlob.size).toBe(payload.byteLength);
      URL.revokeObjectURL(finalized.downloadUrl);
    }
  });
});
