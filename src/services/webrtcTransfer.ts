import type {
  ActiveTransfer,
  ControlMessage,
  FileProgressState,
  IcePolicyMode,
  IceRouteType,
  IncomingTransferOffer,
  PeerInfo,
  StagedFileItem,
  TransferFileMeta,
} from '../types/protocol';
import { computeVerificationCode } from '../utils/crypto';
import { decodeDataFrame, encodeDataFrame } from '../utils/frameCodec';
import {
  deduplicateFilenames,
  MAX_FILES_PER_TRANSFER,
  sanitizeFilename,
  sanitizeMimeType,
} from '../utils/sanitize';
import {
  decodeDirectSignalCode,
  encodeDirectSignalCode,
} from '../utils/sdpQr';
import { IncrementalSha256 } from '../utils/sha256';
import { checkStorageQuota, createFileSink, type FileSinkHandle } from './storageManager';

const BUFFER_HIGH_WATER = 4_194_304; // 4 MiB keeps LAN SCTP window saturated
const BUFFER_LOW_THRESHOLD = 1_572_864; // 1.5 MiB
const DEFAULT_CHUNK_SIZE = 131_072; // 128 KiB (clamped by negotiated sctp.maxMessageSize)
const READ_BLOCK_SIZE = 2_097_152; // 2 MiB read-ahead block to avoid per-chunk Blob slicing
const ICE_STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export interface AcceptOfferOptions {
  pinCode?: string;
  resumeOffsets?: number[];
  directFileHandle?: FileSystemFileHandle | null;
  directDirHandle?: FileSystemDirectoryHandle | null;
}

export interface DirectOfferSession {
  pc: RTCPeerConnection;
  remoteAlias: string;
  remoteFingerprint: string;
  encodedOffer: string;
  controlChannel: RTCDataChannel;
  dataChannel: RTCDataChannel;
}

export interface DirectAnswerResult {
  pc: RTCPeerConnection;
  remoteAlias: string;
  remoteFingerprint: string;
  encodedAnswer: string;
}

export function buildIceConfig(mode: IcePolicyMode): RTCConfiguration {
  return {
    iceServers: mode === 'lan-host-only' ? [] : ICE_STUN_SERVERS,
    iceCandidatePoolSize: 4,
  };
}

export async function inspectIceRoute(pc: RTCPeerConnection): Promise<IceRouteType> {
  try {
    const stats = await pc.getStats();
    let selectedRemoteId: string | null = null;
    let selectedLocalId: string | null = null;

    stats.forEach((report) => {
      if (report.type === 'transport' && report.selectedCandidatePairId) {
        const pair = stats.get(report.selectedCandidatePairId) as
          | { localCandidateId?: string; remoteCandidateId?: string }
          | undefined;
        if (pair) {
          selectedLocalId = pair.localCandidateId ?? null;
          selectedRemoteId = pair.remoteCandidateId ?? null;
        }
      }
    });

    if (!selectedRemoteId) {
      stats.forEach((report) => {
        if (
          report.type === 'candidate-pair' &&
          (report.nominated || report.state === 'succeeded')
        ) {
          selectedLocalId = report.localCandidateId ?? null;
          selectedRemoteId = report.remoteCandidateId ?? null;
        }
      });
    }

    const remote = selectedRemoteId
      ? (stats.get(selectedRemoteId) as { candidateType?: string } | undefined)
      : undefined;
    const local = selectedLocalId
      ? (stats.get(selectedLocalId) as { candidateType?: string } | undefined)
      : undefined;

    const rType = remote?.candidateType;
    const lType = local?.candidateType;
    if (rType === 'relay' || lType === 'relay') {
      throw new Error('Blocked non-local relay route under LAN-only security policy');
    }
    if (rType === 'host' && lType === 'host') return 'host';
    if (rType === 'prflx' || lType === 'prflx' || rType === 'host' || lType === 'host') return 'prflx';
    if (rType === 'srflx' || lType === 'srflx') return 'srflx';
  } catch (err) {
    if (err instanceof Error && err.message.includes('Blocked non-local relay')) {
      throw err;
    }
  }
  return 'unknown';
}

/**
 * Unlocks local mDNS host candidates on Safari by briefly requesting & immediately
 * releasing an audio capture permission.
 */
export async function unlockSafariLocalCandidates(): Promise<boolean> {
  if (!navigator.mediaDevices?.getUserMedia) return false;
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  for (const track of stream.getTracks()) {
    track.stop();
  }
  return true;
}

export const unlockLocalLanCandidates = unlockSafariLocalCandidates;

function waitForIceGathering(pc: RTCPeerConnection, timeoutMs = 2600): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      pc.removeEventListener('icegatheringstatechange', onState);
      resolve();
    }, timeoutMs);

    const onState = () => {
      if (pc.iceGatheringState === 'complete') {
        window.clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', onState);
        resolve();
      }
    };
    pc.addEventListener('icegatheringstatechange', onState);
  });
}

function waitForBufferDrain(channel: RTCDataChannel): Promise<void> {
  if (channel.bufferedAmount <= BUFFER_HIGH_WATER) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      channel.removeEventListener('bufferedamountlow', onLow);
      channel.removeEventListener('close', onClose);
      window.clearTimeout(timer);
    };
    const onLow = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    };
    const onClose = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error('Data channel closed during transfer'));
    };
    // Periodic safety check in case an engine drops bufferedamountlow
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve();
    }, 50);

    channel.addEventListener('bufferedamountlow', onLow);
    channel.addEventListener('close', onClose);
  });
}

function waitForChannelDrained(channel: RTCDataChannel, timeoutMs = 15_000): Promise<void> {
  if (channel.bufferedAmount === 0 || channel.readyState !== 'open') {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const start = Date.now();
    const check = () => {
      if (
        channel.bufferedAmount === 0 ||
        channel.readyState !== 'open' ||
        Date.now() - start >= timeoutMs
      ) {
        resolve();
        return;
      }
      window.setTimeout(check, 20);
    };
    window.setTimeout(check, 10);
  });
}

export type SignalKind = 'offer' | 'answer' | 'ice' | 'ice-batch' | 'ack';

export class TransferController {
  private readonly connections = new Map<string, RTCPeerConnection>();
  private readonly pendingIce = new Map<string, RTCIceCandidateInit[]>();
  private readonly signalQueues = new Map<string, Promise<void>>();
  private readonly handshakeTracker = new Map<
    string,
    {
      offerAcked: boolean;
      answerReceived: boolean;
      onAck: () => void;
      onAnswer: () => void;
    }
  >();
  private readonly activeSendControls = new Map<
    string,
    {
      pause: () => void;
      resume: () => void;
      cancel: () => void;
    }
  >();
  private readonly activeReceiveControls = new Map<
    string,
    {
      cancel: () => void;
    }
  >();

  pauseTransfer(transferId: string): void {
    this.activeSendControls.get(transferId)?.pause();
  }

  resumeTransfer(transferId: string): void {
    this.activeSendControls.get(transferId)?.resume();
  }

  cancelTransfer(transferId: string): void {
    this.activeSendControls.get(transferId)?.cancel();
    this.activeReceiveControls.get(transferId)?.cancel();
  }

  async sendFiles(params: {
    transferId: string;
    localPeer: PeerInfo;
    targetPeer: PeerInfo;
    stagedFiles: StagedFileItem[];
    icePolicyMode: IcePolicyMode;
    verifyChecksums: boolean;
    resumeOffsets?: number[];
    existingChannelPair?: {
      pc: RTCPeerConnection;
      controlChannel: RTCDataChannel;
      dataChannel: RTCDataChannel;
    };
    sendSignal: (toPeerId: string, kind: SignalKind, payload: unknown) => Promise<void>;
    onUpdate: (transfer: ActiveTransfer) => void;
    onComplete: (transfer: ActiveTransfer) => void;
  }): Promise<void> {
    const {
      transferId,
      localPeer,
      targetPeer,
      stagedFiles,
      icePolicyMode,
      verifyChecksums,
      resumeOffsets,
      existingChannelPair,
      sendSignal,
      onUpdate,
      onComplete,
    } = params;

    const totalBytes = stagedFiles.reduce((acc, f) => acc + f.size, 0);
    const verificationCode = await computeVerificationCode(
      localPeer.publicKeyFingerprint,
      targetPeer.publicKeyFingerprint,
      transferId,
    );

    const fileStates: FileProgressState[] = stagedFiles.map((item, idx) => ({
      fileIndex: idx,
      name: item.sanitizedName,
      size: item.size,
      mimeType: item.mimeType,
      transferredBytes: resumeOffsets?.[idx] ?? 0,
      status: 'pending',
    }));

    const state: ActiveTransfer = {
      transferId,
      direction: 'send',
      peer: targetPeer,
      files: fileStates,
      totalBytes,
      transferredBytes: fileStates.reduce((acc, f) => acc + f.transferredBytes, 0),
      speedBytesPerSec: 0,
      etaSeconds: null,
      status: 'connecting',
      statusDetail: 'Gathering local network ICE candidates...',
      verificationCode,
      iceRoute: 'unknown',
      startedAt: Date.now(),
    };

    const emitUpdate = () => onUpdate({ ...state, files: state.files.map((f) => ({ ...f })) });
    emitUpdate();

    let pc: RTCPeerConnection;
    let controlChannel: RTCDataChannel;
    let dataChannel: RTCDataChannel;
    let trickleTimer: number | null = null;
    const trickleQueue: RTCIceCandidateInit[] = [];
    let offerSent = false;

    const handshake = {
      offerAcked: Boolean(existingChannelPair),
      answerReceived: Boolean(existingChannelPair),
      onAck: () => {
        if (state.status === 'connecting') {
          state.statusDetail = 'Peer reachable — waiting for SDP answer...';
          emitUpdate();
        }
      },
      onAnswer: () => {
        if (state.status === 'connecting') {
          state.statusDetail = 'Answer received — opening direct P2P channels...';
          emitUpdate();
        }
      },
    };
    this.handshakeTracker.set(transferId, handshake);

    const flushTrickleIce = () => {
      trickleTimer = null;
      if (!offerSent || trickleQueue.length === 0) return;
      const batch = trickleQueue.splice(0, trickleQueue.length);
      void sendSignal(targetPeer.peerId, 'ice-batch', {
        transferId,
        candidates: batch,
      }).catch(() => {});
    };

    if (existingChannelPair) {
      pc = existingChannelPair.pc;
      controlChannel = existingChannelPair.controlChannel;
      dataChannel = existingChannelPair.dataChannel;
    } else {
      pc = new RTCPeerConnection(buildIceConfig(icePolicyMode));
      this.connections.set(this.connKey(transferId, targetPeer.peerId), pc);

      controlChannel = pc.createDataChannel('control', { ordered: true });
      dataChannel = pc.createDataChannel('data', { ordered: true });
      dataChannel.binaryType = 'arraybuffer';
      dataChannel.bufferedAmountLowThreshold = BUFFER_LOW_THRESHOLD;

      pc.onicecandidate = (ev) => {
        if (!ev.candidate) return;
        // Strict LAN policy: never forward relay candidates
        if (ev.candidate.candidate.includes(' typ relay ')) return;
        if (offerSent) {
          trickleQueue.push(ev.candidate.toJSON());
          if (trickleTimer === null) {
            trickleTimer = window.setTimeout(flushTrickleIce, 160);
          }
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      // Embed initial host & STUN candidates directly inside the Offer SDP
      await waitForIceGathering(pc, 1500);
      state.statusDetail = 'Sending encrypted offer to peer...';
      emitUpdate();

      const localOffer = pc.localDescription ?? offer;
      offerSent = true;
      await sendSignal(targetPeer.peerId, 'offer', {
        transferId,
        sender: localPeer,
        sdp: { type: localOffer.type, sdp: localOffer.sdp },
      });
      state.statusDetail = 'Waiting for peer to respond...';
      emitUpdate();
    }

    let paused = false;
    let cancelled = false;
    let resumeResolver: (() => void) | null = null;
    let acceptResolver: ((msg: ControlMessage) => void) | null = null;
    let acceptRejecter: ((err: Error) => void) | null = null;
    const fileAckResolvers = new Map<number, (verified: boolean) => void>();

    this.activeSendControls.set(transferId, {
      pause: () => {
        paused = true;
        state.status = 'paused';
        if (controlChannel.readyState === 'open') {
          controlChannel.send(JSON.stringify({ type: 'TRANSFER_PAUSE', transferId }));
        }
        emitUpdate();
      },
      resume: () => {
        paused = false;
        state.status = 'transferring';
        if (controlChannel.readyState === 'open') {
          controlChannel.send(JSON.stringify({ type: 'TRANSFER_RESUME', transferId }));
        }
        resumeResolver?.();
        resumeResolver = null;
        emitUpdate();
      },
      cancel: () => {
        cancelled = true;
        state.status = 'cancelled';
        if (controlChannel.readyState === 'open') {
          controlChannel.send(JSON.stringify({ type: 'TRANSFER_CANCEL', transferId, reason: 'Cancelled by sender' }));
        }
        resumeResolver?.();
        acceptRejecter?.(new Error('Transfer cancelled'));
        emitUpdate();
        this.cleanupConnection(transferId, targetPeer.peerId, pc);
      },
    });

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        if (state.status !== 'completed' && state.status !== 'rejected' && state.status !== 'cancelled') {
          state.status = 'interrupted';
          state.errorMessage =
            'Direct LAN connection interrupted. Check Wi-Fi connectivity or retry.';
          acceptRejecter?.(new Error(state.errorMessage));
          emitUpdate();
        }
      }
    };

    try {
      await waitForBothChannelsOpen(
        controlChannel,
        dataChannel,
        28_000,
        () => {
          if (!handshake.offerAcked) {
            return 'Target device did not respond to signaling. Keep the receiver browser tab open and active, then retry.';
          }
          if (!handshake.answerReceived) {
            return 'Target received the offer, but SDP answer timed out. Refresh both devices and retry.';
          }
          return 'Peer answered, but direct Wi-Fi P2P UDP could not connect (likely Android/Safari .local mDNS hiding or Wi-Fi AP Isolation). Tap "Unlock Direct LAN IP & Retry" or use Direct QR Pair.';
        },
        pc,
      );
      state.iceRoute = await inspectIceRoute(pc);
      state.status = 'awaiting_approval';
      state.statusDetail = 'Connected — waiting for receiver approval...';
      emitUpdate();

      const acceptPromise = new Promise<Extract<ControlMessage, { type: 'TRANSFER_ACCEPT' }>>(
        (resolve, reject) => {
          acceptResolver = (msg) => {
            if (msg.type === 'TRANSFER_ACCEPT') resolve(msg);
          };
          acceptRejecter = reject;
        },
      );

      controlChannel.onmessage = (ev) => {
        if (typeof ev.data !== 'string') return;
        let msg: ControlMessage;
        try {
          msg = JSON.parse(ev.data) as ControlMessage;
        } catch {
          return;
        }
        if (msg.transferId !== transferId) return;

        if (msg.type === 'TRANSFER_ACCEPT') {
          acceptResolver?.(msg);
        } else if (msg.type === 'TRANSFER_REJECT') {
          state.status = 'rejected';
          state.errorMessage = msg.reason || 'Transfer declined by receiver';
          acceptRejecter?.(new Error(state.errorMessage));
        } else if (msg.type === 'TRANSFER_CANCEL') {
          cancelled = true;
          state.status = 'cancelled';
          state.errorMessage = msg.reason || 'Cancelled by receiver';
          acceptRejecter?.(new Error(state.errorMessage));
          resumeResolver?.();
        } else if (msg.type === 'TRANSFER_PAUSE') {
          paused = true;
          state.status = 'paused';
          emitUpdate();
        } else if (msg.type === 'TRANSFER_RESUME') {
          paused = false;
          state.status = 'transferring';
          resumeResolver?.();
          resumeResolver = null;
          emitUpdate();
        } else if (msg.type === 'FILE_ACK') {
          const resolver = fileAckResolvers.get(msg.fileIndex);
          if (resolver) {
            fileAckResolvers.delete(msg.fileIndex);
            resolver(msg.verified);
          }
        }
      };

      const offerFiles: TransferFileMeta[] = stagedFiles.map((item, idx) => ({
        fileIndex: idx,
        name: item.sanitizedName,
        size: item.size,
        mimeType: item.mimeType,
        lastModified: item.file.lastModified,
      }));

      const offerMsg: ControlMessage = {
        type: 'TRANSFER_OFFER',
        transferId,
        sender: localPeer,
        files: offerFiles,
        totalBytes,
        verificationCode,
      };
      controlChannel.send(JSON.stringify(offerMsg));

      const acceptMsg = await acceptPromise;
      if (cancelled) return;

      state.status = 'transferring';
      const activeStartTime = Date.now();
      let rollingStartAt = activeStartTime;
      let rollingBytes = 0;
      let lastUiEmit = 0;

      const sctpMax = pc.sctp?.maxMessageSize ?? 65_536;
      const chunkSize = Math.min(DEFAULT_CHUNK_SIZE, Math.max(16_384, sctpMax - 128));
      let totalTransferredBytes = state.files.reduce((sum, f) => sum + f.transferredBytes, 0);

      for (let i = 0; i < stagedFiles.length; i += 1) {
        if (cancelled) break;
        const item = stagedFiles[i]!;
        const fState = state.files[i]!;
        const startOffset = Math.min(
          item.size,
          Math.max(0, acceptMsg.resumeOffsets[i] ?? resumeOffsets?.[i] ?? 0),
        );

        fState.status = 'active';
        totalTransferredBytes += startOffset - fState.transferredBytes;
        fState.transferredBytes = startOffset;
        state.transferredBytes = totalTransferredBytes;
        emitUpdate();

        const hasher = verifyChecksums ? new IncrementalSha256() : null;
        if (hasher && startOffset > 0) {
          let hashPos = 0;
          while (hashPos < startOffset) {
            const end = Math.min(startOffset, hashPos + READ_BLOCK_SIZE);
            const buf = await item.file.slice(hashPos, end).arrayBuffer();
            hasher.update(new Uint8Array(buf));
            hashPos = end;
          }
        }

        let offset = startOffset;
        while (offset < item.size) {
          if (cancelled) break;

          const blockEnd = Math.min(item.size, offset + READ_BLOCK_SIZE);
          const blockBuf = await item.file.slice(offset, blockEnd).arrayBuffer();
          const blockBytes = new Uint8Array(blockBuf);
          if (hasher) hasher.update(blockBytes);

          let blockPos = 0;
          while (blockPos < blockBytes.byteLength) {
            if (cancelled) break;
            if (paused) {
              await new Promise<void>((res) => {
                resumeResolver = res;
              });
              rollingStartAt = Date.now();
              rollingBytes = 0;
            }
            if (cancelled) break;

            if (dataChannel.bufferedAmount > BUFFER_HIGH_WATER) {
              await waitForBufferDrain(dataChannel);
            }

            const sliceLen = Math.min(chunkSize, blockBytes.byteLength - blockPos);
            const payload = blockBytes.subarray(blockPos, blockPos + sliceLen);
            const frame = encodeDataFrame(i, offset, payload);
            dataChannel.send(frame);

            blockPos += sliceLen;
            offset += sliceLen;
            fState.transferredBytes = offset;
            totalTransferredBytes += sliceLen;
            state.transferredBytes = totalTransferredBytes;
            rollingBytes += sliceLen;

            const now = Date.now();
            if (now - lastUiEmit >= 90) {
              const elapsedSec = Math.max(0.1, (now - rollingStartAt) / 1000);
              const instantSpeed = rollingBytes / elapsedSec;
              state.speedBytesPerSec =
                state.speedBytesPerSec > 0
                  ? state.speedBytesPerSec * 0.55 + instantSpeed * 0.45
                  : instantSpeed;
              const remaining = Math.max(0, state.totalBytes - state.transferredBytes);
              state.etaSeconds =
                state.speedBytesPerSec > 0 ? remaining / state.speedBytesPerSec : null;
              if (now - rollingStartAt > 2500) {
                rollingStartAt = now;
                rollingBytes = 0;
              }
              lastUiEmit = now;
              emitUpdate();
            }
          }
        }

        if (cancelled) break;

        // Wait for all SCTP data frames for this file to drain before sending FILE_COMPLETE
        // on the separate controlChannel so receiver does not finalize prematurely.
        await waitForChannelDrained(dataChannel);
        if (cancelled) break;

        const sha256 = hasher ? hasher.digestHex() : '';
        fState.sha256 = sha256;

        const ackPromise = new Promise<boolean>((resolve) => {
          fileAckResolvers.set(i, resolve);
          window.setTimeout(() => {
            if (fileAckResolvers.has(i)) {
              fileAckResolvers.delete(i);
              resolve(false);
            }
          }, 20_000);
        });

        controlChannel.send(
          JSON.stringify({
            type: 'FILE_COMPLETE',
            transferId,
            fileIndex: i,
            sha256,
            totalBytes: item.size,
          } satisfies ControlMessage),
        );

        const verified = await ackPromise;
        fState.verified = verified;
        if (!verified) {
          fState.status = 'failed';
          emitUpdate();
          throw new Error(
            `Integrity verification failed for ${item.sanitizedName} — receiver did not confirm complete write.`,
          );
        }
        fState.status = 'completed';
        fState.transferredBytes = item.size;
        state.transferredBytes = state.files.reduce((sum, f) => sum + f.transferredBytes, 0);
        emitUpdate();
      }

      if (!cancelled) {
        controlChannel.send(JSON.stringify({ type: 'TRANSFER_DONE', transferId } satisfies ControlMessage));
        state.status = 'completed';
        state.completedAt = Date.now();
        state.etaSeconds = 0;
        const totalSec = Math.max(0.05, (state.completedAt - activeStartTime) / 1000);
        state.speedBytesPerSec = state.totalBytes / totalSec;
        emitUpdate();
      }
    } catch (err) {
      if (state.status !== 'rejected' && state.status !== 'cancelled') {
        state.status = state.transferredBytes > 0 ? 'interrupted' : 'failed';
        state.errorMessage = err instanceof Error ? err.message : 'Transfer failed';
      }
      state.completedAt = Date.now();
      emitUpdate();
    } finally {
      if (trickleTimer !== null) window.clearTimeout(trickleTimer);
      this.handshakeTracker.delete(transferId);
      this.activeSendControls.delete(transferId);
      onComplete({ ...state, files: state.files.map((f) => ({ ...f })) });
      // Keep Direct Pair connection alive if user didn't cancel? Close cleanly after done
      window.setTimeout(() => {
        this.cleanupConnection(transferId, targetPeer.peerId, pc);
      }, 1500);
    }
  }

  handleIncomingSignal(params: {
    signal: { fromPeerId: string; kind: string; payload: unknown };
    localPeer: PeerInfo;
    icePolicyMode: IcePolicyMode;
    isAcceptingTransfers: boolean;
    requirePin: boolean;
    expectedPin: string;
    sendSignal: (toPeerId: string, kind: SignalKind, payload: unknown) => Promise<void>;
    onIncomingOffer: (
      offer: IncomingTransferOffer,
      accept: (opts?: AcceptOfferOptions) => Promise<void>,
      reject: (reason?: string) => void,
    ) => void;
    onUpdate: (transfer: ActiveTransfer) => void;
    onComplete: (transfer: ActiveTransfer) => void;
  }): Promise<void> {
    const payload = (params.signal.payload ?? {}) as Record<string, unknown>;
    const transferId = String(payload.transferId ?? '');
    if (!transferId) return Promise.resolve();

    const key = this.connKey(transferId, params.signal.fromPeerId);
    const prev = this.signalQueues.get(key) ?? Promise.resolve();
    const next = prev
      .then(() => this.processIncomingSignal(params, transferId, key, payload))
      .catch(() => {});
    this.signalQueues.set(key, next);
    return next;
  }

  private async processIncomingSignal(
    params: {
      signal: { fromPeerId: string; kind: string; payload: unknown };
      localPeer: PeerInfo;
      icePolicyMode: IcePolicyMode;
      isAcceptingTransfers: boolean;
      requirePin: boolean;
      expectedPin: string;
      sendSignal: (toPeerId: string, kind: SignalKind, payload: unknown) => Promise<void>;
      onIncomingOffer: (
        offer: IncomingTransferOffer,
        accept: (opts?: AcceptOfferOptions) => Promise<void>,
        reject: (reason?: string) => void,
      ) => void;
      onUpdate: (transfer: ActiveTransfer) => void;
      onComplete: (transfer: ActiveTransfer) => void;
    },
    transferId: string,
    key: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const {
      signal,
      localPeer,
      icePolicyMode,
      isAcceptingTransfers,
      requirePin,
      expectedPin,
      sendSignal,
      onIncomingOffer,
      onUpdate,
      onComplete,
    } = params;

    if (signal.kind === 'ack') {
      const tracker = this.handshakeTracker.get(transferId);
      if (tracker) {
        tracker.offerAcked = true;
        tracker.onAck();
      }
      return;
    }

    if (signal.kind === 'ice' || signal.kind === 'ice-batch') {
      const list =
        signal.kind === 'ice-batch'
          ? ((payload.candidates as RTCIceCandidateInit[] | undefined) ?? [])
          : payload.candidate
            ? [payload.candidate as RTCIceCandidateInit]
            : [];
      const filtered = list.filter((c) => !c.candidate?.includes(' typ relay '));
      if (filtered.length === 0) return;

      const pc = this.connections.get(key);
      if (pc && pc.remoteDescription) {
        for (const candidate of filtered) {
          await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
        }
      } else {
        const queued = this.pendingIce.get(key) ?? [];
        queued.push(...filtered);
        this.pendingIce.set(key, queued);
      }
      return;
    }

    if (signal.kind === 'answer') {
      const tracker = this.handshakeTracker.get(transferId);
      if (tracker) {
        tracker.offerAcked = true;
        tracker.answerReceived = true;
        tracker.onAnswer();
      }
      const pc = this.connections.get(key);
      const sdp = payload.sdp as RTCSessionDescriptionInit | undefined;
      if (pc && sdp) {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        const queued = this.pendingIce.get(key) ?? [];
        this.pendingIce.delete(key);
        for (const cand of queued) {
          await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        }
      }
      return;
    }

    if (signal.kind === 'offer') {
      const sdp = payload.sdp as RTCSessionDescriptionInit | undefined;
      const sender = payload.sender as PeerInfo | undefined;
      if (!sdp || !sender) return;

      // Immediately confirm receipt so Sender knows signaling reached this device
      void sendSignal(signal.fromPeerId, 'ack', { transferId }).catch(() => {});

      const pc = new RTCPeerConnection(buildIceConfig(icePolicyMode));
      this.connections.set(key, pc);

      let answerSent = false;
      let trickleTimer: number | null = null;
      const trickleQueue: RTCIceCandidateInit[] = [];

      const flushAnswerIce = () => {
        trickleTimer = null;
        if (!answerSent || trickleQueue.length === 0) return;
        const batch = trickleQueue.splice(0, trickleQueue.length);
        void sendSignal(signal.fromPeerId, 'ice-batch', {
          transferId,
          candidates: batch,
        }).catch(() => {});
      };

      pc.onicecandidate = (ev) => {
        if (!ev.candidate) return;
        if (ev.candidate.candidate.includes(' typ relay ')) return;
        if (answerSent) {
          trickleQueue.push(ev.candidate.toJSON());
          if (trickleTimer === null) {
            trickleTimer = window.setTimeout(flushAnswerIce, 160);
          }
        }
      };

      this.attachReceiverChannels({
        pc,
        fallbackTransferId: transferId,
        fallbackSender: sender,
        localPeer,
        isAcceptingTransfers,
        requirePin,
        expectedPin,
        onIncomingOffer,
        onUpdate,
        onComplete,
      });

      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const queued = this.pendingIce.get(key) ?? [];
      this.pendingIce.delete(key);
      for (const cand of queued) {
        await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      // Embed initial ICE candidates in the Answer SDP
      await waitForIceGathering(pc, 1500);
      const localAnswer = pc.localDescription ?? answer;
      answerSent = true;
      await sendSignal(signal.fromPeerId, 'answer', {
        transferId,
        sdp: { type: localAnswer.type, sdp: localAnswer.sdp },
      });
    }
  }

  attachReceiverChannels(params: {
    pc: RTCPeerConnection;
    fallbackTransferId: string;
    fallbackSender: PeerInfo;
    localPeer: PeerInfo;
    isAcceptingTransfers: boolean;
    requirePin: boolean;
    expectedPin: string;
    onIncomingOffer: (
      offer: IncomingTransferOffer,
      accept: (opts?: AcceptOfferOptions) => Promise<void>,
      reject: (reason?: string) => void,
    ) => void;
    onUpdate: (transfer: ActiveTransfer) => void;
    onComplete: (transfer: ActiveTransfer) => void;
  }): void {
    const {
      pc,
      fallbackTransferId,
      fallbackSender,
      localPeer,
      isAcceptingTransfers,
      requirePin,
      expectedPin,
      onIncomingOffer,
      onUpdate,
      onComplete,
    } = params;

    let controlChannel: RTCDataChannel | null = null;
    const sinks = new Map<number, FileSinkHandle>();
    let activeTransfer: ActiveTransfer | null = null;
    let writeChain = Promise.resolve();
    let accepted = false;
    let cancelled = false;
    let rollingStartAt = Date.now();
    let rollingBytes = 0;
    let lastUiEmit = 0;

    const emitUpdate = () => {
      if (!activeTransfer) return;
      onUpdate({
        ...activeTransfer,
        files: activeTransfer.files.map((f) => ({ ...f })),
      });
    };

    const abortAllSinks = async (removePartial: boolean) => {
      for (const sink of sinks.values()) {
        await sink.abort(removePartial);
      }
      sinks.clear();
    };

    const enqueueWrite = (task: () => Promise<void>) => {
      writeChain = writeChain.then(task).catch(async (err) => {
        if (cancelled) return;
        cancelled = true;
        const message =
          err instanceof Error ? err.message : 'Failed to write incoming file data';
        if (activeTransfer) {
          activeTransfer.status = 'failed';
          activeTransfer.errorMessage = message;
          activeTransfer.completedAt = Date.now();
          emitUpdate();
          onComplete({
            ...activeTransfer,
            files: activeTransfer.files.map((f) => ({ ...f })),
          });
        }
        if (controlChannel?.readyState === 'open' && activeTransfer) {
          controlChannel.send(
            JSON.stringify({
              type: 'TRANSFER_CANCEL',
              transferId: activeTransfer.transferId,
              reason: message,
            } satisfies ControlMessage),
          );
        }
        this.activeReceiveControls.delete(activeTransfer?.transferId ?? fallbackTransferId);
        await abortAllSinks(true);
      });
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        if (
          activeTransfer &&
          activeTransfer.status !== 'completed' &&
          activeTransfer.status !== 'rejected' &&
          activeTransfer.status !== 'cancelled'
        ) {
          activeTransfer.status = 'interrupted';
          activeTransfer.errorMessage = 'Connection lost before transfer finished';
          activeTransfer.completedAt = Date.now();
          emitUpdate();
          onComplete({
            ...activeTransfer,
            files: activeTransfer.files.map((f) => ({ ...f })),
          });
          void abortAllSinks(false);
        }
      }
    };

    pc.ondatachannel = (event) => {
      const ch = event.channel;
      if (ch.label === 'control') {
        controlChannel = ch;
        ch.onmessage = async (msgEv) => {
          if (typeof msgEv.data !== 'string') return;
          let msg: ControlMessage;
          try {
            msg = JSON.parse(msgEv.data) as ControlMessage;
          } catch {
            return;
          }

          if (msg.type === 'TRANSFER_OFFER') {
            const sender = msg.sender ?? fallbackSender;
            const transferId = msg.transferId || fallbackTransferId;

            if (!isAcceptingTransfers) {
              ch.send(
                JSON.stringify({
                  type: 'TRANSFER_REJECT',
                  transferId,
                  reason: 'Receiver has paused incoming transfers',
                } satisfies ControlMessage),
              );
              return;
            }

            if (!Array.isArray(msg.files) || msg.files.length === 0 || msg.files.length > MAX_FILES_PER_TRANSFER) {
              ch.send(
                JSON.stringify({
                  type: 'TRANSFER_REJECT',
                  transferId,
                  reason: `Invalid file count (max ${MAX_FILES_PER_TRANSFER})`,
                } satisfies ControlMessage),
              );
              return;
            }

            const rawNames = msg.files.map((f, idx) => sanitizeFilename(f.name, idx));
            const uniqueNames = deduplicateFilenames(rawNames);
            const sanitizedFiles: TransferFileMeta[] = msg.files.map((f, idx) => ({
              fileIndex: idx,
              name: uniqueNames[idx]!,
              size: Number.isFinite(f.size) && f.size >= 0 ? f.size : 0,
              mimeType: sanitizeMimeType(f.mimeType),
              lastModified: f.lastModified || Date.now(),
            }));

            const totalBytes = sanitizedFiles.reduce((acc, f) => acc + f.size, 0);
            const quota = await checkStorageQuota(totalBytes);
            if (!quota.ok) {
              ch.send(
                JSON.stringify({
                  type: 'TRANSFER_REJECT',
                  transferId,
                  reason: 'Insufficient browser storage quota for incoming files',
                } satisfies ControlMessage),
              );
              return;
            }

            let iceRoute: IceRouteType = 'unknown';
            try {
              iceRoute = await inspectIceRoute(pc);
            } catch (err) {
              ch.send(
                JSON.stringify({
                  type: 'TRANSFER_REJECT',
                  transferId,
                  reason: err instanceof Error ? err.message : 'LAN route validation failed',
                } satisfies ControlMessage),
              );
              pc.close();
              return;
            }

            const verificationCode = await computeVerificationCode(
              localPeer.publicKeyFingerprint,
              sender.publicKeyFingerprint,
              transferId,
            );

            const offerObj: IncomingTransferOffer = {
              transferId,
              peer: sender,
              files: sanitizedFiles,
              totalBytes,
              verificationCode,
              iceRoute,
              receivedAt: Date.now(),
              isResume: Boolean(msg.resumeTransferId),
            };

            this.activeReceiveControls.set(transferId, {
              cancel: () => {
                cancelled = true;
                if (controlChannel?.readyState === 'open') {
                  controlChannel.send(
                    JSON.stringify({
                      type: 'TRANSFER_CANCEL',
                      transferId,
                      reason: 'Cancelled by receiver',
                    } satisfies ControlMessage),
                  );
                }
                if (activeTransfer) {
                  activeTransfer.status = 'cancelled';
                  activeTransfer.completedAt = Date.now();
                  emitUpdate();
                  onComplete({
                    ...activeTransfer,
                    files: activeTransfer.files.map((f) => ({ ...f })),
                  });
                }
                void abortAllSinks(true);
              },
            });

            onIncomingOffer(
              offerObj,
              async (opts?: AcceptOfferOptions) => {
                if (requirePin && (opts?.pinCode ?? '').trim() !== expectedPin.trim()) {
                  throw new Error('Incorrect receive PIN code');
                }

                const resumeOffsets = sanitizedFiles.map((_, idx) => opts?.resumeOffsets?.[idx] ?? 0);
                for (let idx = 0; idx < sanitizedFiles.length; idx += 1) {
                  const f = sanitizedFiles[idx]!;
                  const sink = await createFileSink({
                    transferId,
                    fileIndex: idx,
                    sanitizedName: f.name,
                    declaredSize: f.size,
                    mimeType: f.mimeType,
                    resumeOffset: resumeOffsets[idx] ?? 0,
                    directFileHandle: sanitizedFiles.length === 1 ? opts?.directFileHandle : null,
                    directDirHandle: opts?.directDirHandle,
                  });
                  sinks.set(idx, sink);
                }

                activeTransfer = {
                  transferId,
                  direction: 'receive',
                  peer: sender,
                  files: sanitizedFiles.map((f, idx) => ({
                    fileIndex: idx,
                    name: f.name,
                    size: f.size,
                    mimeType: f.mimeType,
                    transferredBytes: resumeOffsets[idx] ?? 0,
                    status: 'pending',
                    storageKind: sinks.get(idx)?.storageKind,
                    opfsFileName: sinks.get(idx)?.opfsFileName,
                  })),
                  totalBytes,
                  transferredBytes: resumeOffsets.reduce((a, b) => a + b, 0),
                  speedBytesPerSec: 0,
                  etaSeconds: null,
                  status: 'transferring',
                  verificationCode,
                  iceRoute,
                  startedAt: Date.now(),
                };
                accepted = true;
                rollingStartAt = Date.now();
                rollingBytes = 0;
                emitUpdate();

                ch.send(
                  JSON.stringify({
                    type: 'TRANSFER_ACCEPT',
                    transferId,
                    resumeOffsets,
                    pinCode: opts?.pinCode,
                  } satisfies ControlMessage),
                );
              },
              (reason = 'Declined by receiver') => {
                ch.send(
                  JSON.stringify({
                    type: 'TRANSFER_REJECT',
                    transferId,
                    reason,
                  } satisfies ControlMessage),
                );
                this.activeReceiveControls.delete(transferId);
              },
            );
          } else if (msg.type === 'FILE_COMPLETE') {
            const waitUntilDataArrives = () =>
              new Promise<void>((resolve) => {
                const start = Date.now();
                const poll = () => {
                  const f = activeTransfer?.files[msg.fileIndex];
                  if (
                    cancelled ||
                    !f ||
                    f.transferredBytes >= msg.totalBytes ||
                    Date.now() - start >= 15_000
                  ) {
                    resolve();
                    return;
                  }
                  window.setTimeout(poll, 25);
                };
                poll();
              });

            enqueueWrite(async () => {
              await waitUntilDataArrives();
              if (!activeTransfer || cancelled) return;
              const sink = sinks.get(msg.fileIndex);
              const fState = activeTransfer.files[msg.fileIndex];
              if (!sink || !fState) return;

              const result = await sink.finalize();
              const sizeMatch = result.bytesWritten === fState.size;
              const hashMatch = !msg.sha256 || msg.sha256 === result.sha256;
              const verified = sizeMatch && hashMatch;

              fState.sha256 = result.sha256;
              fState.verified = verified;
              fState.downloadUrl = result.downloadUrl;
              fState.opfsFileName = result.opfsFileName;
              fState.transferredBytes = result.bytesWritten;
              fState.status = verified ? 'completed' : 'failed';

              controlChannel?.send(
                JSON.stringify({
                  type: 'FILE_ACK',
                  transferId: activeTransfer.transferId,
                  fileIndex: msg.fileIndex,
                  verified,
                  receivedBytes: result.bytesWritten,
                } satisfies ControlMessage),
              );
              emitUpdate();
            });
          } else if (msg.type === 'TRANSFER_PAUSE') {
            if (activeTransfer) {
              activeTransfer.status = 'paused';
              emitUpdate();
            }
          } else if (msg.type === 'TRANSFER_RESUME') {
            if (activeTransfer) {
              activeTransfer.status = 'transferring';
              rollingStartAt = Date.now();
              rollingBytes = 0;
              emitUpdate();
            }
          } else if (msg.type === 'TRANSFER_CANCEL') {
            cancelled = true;
            if (activeTransfer) {
              activeTransfer.status = 'cancelled';
              activeTransfer.errorMessage = msg.reason || 'Cancelled by sender';
              activeTransfer.completedAt = Date.now();
              emitUpdate();
              onComplete({
                ...activeTransfer,
                files: activeTransfer.files.map((f) => ({ ...f })),
              });
            }
            this.activeReceiveControls.delete(msg.transferId);
            await abortAllSinks(true);
          } else if (msg.type === 'TRANSFER_DONE') {
            enqueueWrite(async () => {
              if (!activeTransfer || cancelled) return;
              const anyFailed = activeTransfer.files.some((f) => f.status === 'failed');
              activeTransfer.status = anyFailed ? 'failed' : 'completed';
              if (anyFailed) {
                activeTransfer.errorMessage =
                  'One or more files failed integrity verification.';
              }
              activeTransfer.completedAt = Date.now();
              activeTransfer.etaSeconds = 0;
              const elapsed = Math.max(0.05, (activeTransfer.completedAt - activeTransfer.startedAt) / 1000);
              activeTransfer.speedBytesPerSec = activeTransfer.totalBytes / elapsed;
              this.activeReceiveControls.delete(activeTransfer.transferId);
              emitUpdate();
              onComplete({
                ...activeTransfer,
                files: activeTransfer.files.map((f) => ({ ...f })),
              });
            });
          }
        };
      } else if (ch.label === 'data') {
        ch.binaryType = 'arraybuffer';
        ch.onmessage = (dataEv) => {
          if (!accepted || cancelled || !(dataEv.data instanceof ArrayBuffer)) return;
          let frame: ReturnType<typeof decodeDataFrame>;
          try {
            frame = decodeDataFrame(dataEv.data);
          } catch {
            return;
          }

          enqueueWrite(async () => {
            if (!activeTransfer || cancelled) return;
            const sink = sinks.get(frame.fileIndex);
            const fState = activeTransfer.files[frame.fileIndex];
            if (!sink || !fState) return;

            fState.status = 'active';
            await sink.write(frame.byteOffset, frame.payload);

            const prevBytes = fState.transferredBytes;
            const endOffset = frame.byteOffset + frame.payload.byteLength;
            const nextBytes = Math.max(prevBytes, endOffset);
            fState.transferredBytes = nextBytes;
            activeTransfer.transferredBytes += nextBytes - prevBytes;
            rollingBytes += frame.payload.byteLength;

            const now = Date.now();
            if (now - lastUiEmit >= 90) {
              const sec = Math.max(0.1, (now - rollingStartAt) / 1000);
              const inst = rollingBytes / sec;
              activeTransfer.speedBytesPerSec =
                activeTransfer.speedBytesPerSec > 0
                  ? activeTransfer.speedBytesPerSec * 0.55 + inst * 0.45
                  : inst;
              const rem = Math.max(0, activeTransfer.totalBytes - activeTransfer.transferredBytes);
              activeTransfer.etaSeconds =
                activeTransfer.speedBytesPerSec > 0 ? rem / activeTransfer.speedBytesPerSec : null;
              if (now - rollingStartAt > 2500) {
                rollingStartAt = now;
                rollingBytes = 0;
              }
              lastUiEmit = now;
              emitUpdate();
            }
          });
        };
      }
    };
  }

  /**
   * Zero-Server Direct Pairing Step 1 (Initiator generates compressed SDP Offer)
   */
  async createDirectOffer(localPeer: PeerInfo, icePolicyMode: IcePolicyMode): Promise<DirectOfferSession> {
    const pc = new RTCPeerConnection(buildIceConfig(icePolicyMode));
    const controlChannel = pc.createDataChannel('control', { ordered: true });
    const dataChannel = pc.createDataChannel('data', { ordered: true });
    dataChannel.binaryType = 'arraybuffer';
    dataChannel.bufferedAmountLowThreshold = BUFFER_LOW_THRESHOLD;

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceGathering(pc);

    const encodedOffer = encodeDirectSignalCode({
      v: 1,
      kind: 'offer',
      alias: localPeer.alias,
      fingerprint: localPeer.publicKeyFingerprint,
      sdp: pc.localDescription?.sdp ?? offer.sdp ?? '',
      type: 'offer',
    });

    return {
      pc,
      remoteAlias: 'Direct Peer',
      remoteFingerprint: '',
      encodedOffer,
      controlChannel,
      dataChannel,
    };
  }

  /**
   * Zero-Server Direct Pairing Step 2 (Responder pastes/scans Offer, produces Answer)
   */
  async acceptDirectOffer(params: {
    encodedOffer: string;
    localPeer: PeerInfo;
    icePolicyMode: IcePolicyMode;
    isAcceptingTransfers: boolean;
    requirePin: boolean;
    expectedPin: string;
    onIncomingOffer: (
      offer: IncomingTransferOffer,
      accept: (opts?: AcceptOfferOptions) => Promise<void>,
      reject: (reason?: string) => void,
    ) => void;
    onUpdate: (transfer: ActiveTransfer) => void;
    onComplete: (transfer: ActiveTransfer) => void;
  }): Promise<DirectAnswerResult> {
    const decoded = decodeDirectSignalCode(params.encodedOffer);
    if (decoded.kind !== 'offer') {
      throw new Error('Expected a pairing Offer code');
    }

    const pc = new RTCPeerConnection(buildIceConfig(params.icePolicyMode));
    const fallbackSender: PeerInfo = {
      peerId: `direct-${decoded.fingerprint.toLowerCase()}`,
      alias: decoded.alias,
      os: 'Direct Pair',
      browser: 'WebRTC',
      deviceType: 'desktop',
      publicKeyFingerprint: decoded.fingerprint,
      acceptingTransfers: true,
      capabilities: { fsAccess: false, opfs: true },
    };

    this.attachReceiverChannels({
      pc,
      fallbackTransferId: `direct-${Date.now()}`,
      fallbackSender,
      localPeer: params.localPeer,
      isAcceptingTransfers: params.isAcceptingTransfers,
      requirePin: params.requirePin,
      expectedPin: params.expectedPin,
      onIncomingOffer: params.onIncomingOffer,
      onUpdate: params.onUpdate,
      onComplete: params.onComplete,
    });

    await pc.setRemoteDescription({ type: decoded.type, sdp: decoded.sdp });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitForIceGathering(pc);

    const encodedAnswer = encodeDirectSignalCode({
      v: 1,
      kind: 'answer',
      alias: params.localPeer.alias,
      fingerprint: params.localPeer.publicKeyFingerprint,
      sdp: pc.localDescription?.sdp ?? answer.sdp ?? '',
      type: 'answer',
    });

    return {
      pc,
      remoteAlias: decoded.alias,
      remoteFingerprint: decoded.fingerprint,
      encodedAnswer,
    };
  }

  /**
   * Zero-Server Direct Pairing Step 3 (Initiator applies Responder Answer)
   */
  async completeDirectOffer(
    session: DirectOfferSession,
    encodedAnswer: string,
  ): Promise<{ alias: string; fingerprint: string }> {
    const decoded = decodeDirectSignalCode(encodedAnswer);
    if (decoded.kind !== 'answer') {
      throw new Error('Expected a pairing Answer code');
    }
    await session.pc.setRemoteDescription({ type: decoded.type, sdp: decoded.sdp });
    session.remoteAlias = decoded.alias;
    session.remoteFingerprint = decoded.fingerprint;
    return { alias: decoded.alias, fingerprint: decoded.fingerprint };
  }

  private connKey(transferId: string, peerId: string): string {
    return `${transferId}:${peerId}`;
  }

  private cleanupConnection(transferId: string, peerId: string, pc: RTCPeerConnection): void {
    const key = this.connKey(transferId, peerId);
    this.connections.delete(key);
    this.pendingIce.delete(key);
    if (pc.connectionState !== 'closed') {
      try {
        pc.close();
      } catch {
        // Ignore
      }
    }
  }
}

function waitForBothChannelsOpen(
  control: RTCDataChannel,
  data: RTCDataChannel,
  timeoutMs: number,
  getTimeoutReason?: () => string,
  pc?: RTCPeerConnection,
): Promise<void> {
  if (control.readyState === 'open' && data.readyState === 'open') {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      window.clearTimeout(timer);
      control.removeEventListener('open', check);
      data.removeEventListener('open', check);
      pc?.removeEventListener('connectionstatechange', onConnState);
    };
    const failWithReason = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new Error(
          getTimeoutReason
            ? getTimeoutReason()
            : 'Timed out establishing direct LAN peer connection. Ensure both devices are on the same Wi-Fi without AP isolation.',
        ),
      );
    };
    const timer = window.setTimeout(failWithReason, timeoutMs);

    const onConnState = () => {
      if (pc?.connectionState === 'failed') {
        failWithReason();
      }
    };

    const check = () => {
      if (settled) return;
      if (control.readyState === 'open' && data.readyState === 'open') {
        settled = true;
        cleanup();
        resolve();
      }
    };

    control.addEventListener('open', check);
    data.addEventListener('open', check);
    pc?.addEventListener('connectionstatechange', onConnState);
  });
}
