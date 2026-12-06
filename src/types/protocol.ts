export type DeviceType = 'desktop' | 'tablet' | 'mobile';

export type IcePolicyMode = 'lan-stun-assisted' | 'lan-host-only';

export type StorageBackendKind = 'fs-access' | 'opfs' | 'memory-blob';

export type ThemePreference = 'system' | 'light' | 'dark';

export interface PeerCapabilities {
  fsAccess: boolean;
  opfs: boolean;
}

export interface PeerInfo {
  peerId: string;
  alias: string;
  os: string;
  browser: string;
  deviceType: DeviceType;
  publicKeyFingerprint: string;
  acceptingTransfers: boolean;
  capabilities: PeerCapabilities;
  lastSeen?: number;
}

export interface NetworkStatus {
  networkId: string;
  ipFamily: 'ipv4' | 'ipv6' | 'local';
  isLocalDev: boolean;
  hasCustomRoom: boolean;
  storageMode: 'kv' | 'memory' | 'wss-e2ee';
  connected: boolean;
  error?: string;
}

export interface StagedFileItem {
  id: string;
  file: File;
  sanitizedName: string;
  size: number;
  mimeType: string;
  previewUrl?: string;
}

export interface TransferFileMeta {
  fileIndex: number;
  name: string;
  size: number;
  mimeType: string;
  lastModified: number;
}

export type TransferDirection = 'send' | 'receive';

export type TransferStatus =
  | 'connecting'
  | 'awaiting_approval'
  | 'transferring'
  | 'paused'
  | 'completed'
  | 'rejected'
  | 'cancelled'
  | 'interrupted'
  | 'failed';

export type IceRouteType = 'host' | 'prflx' | 'srflx' | 'unknown';

export interface FileProgressState {
  fileIndex: number;
  name: string;
  size: number;
  mimeType: string;
  transferredBytes: number;
  status: 'pending' | 'active' | 'completed' | 'failed';
  sha256?: string;
  verified?: boolean;
  storageKind?: StorageBackendKind;
  downloadUrl?: string;
  opfsFileName?: string;
}

export interface ActiveTransfer {
  transferId: string;
  direction: TransferDirection;
  peer: PeerInfo;
  files: FileProgressState[];
  totalBytes: number;
  transferredBytes: number;
  speedBytesPerSec: number;
  etaSeconds: number | null;
  status: TransferStatus;
  verificationCode: string;
  iceRoute: IceRouteType;
  startedAt: number;
  completedAt?: number;
  statusDetail?: string;
  errorMessage?: string;
  resumeOffsets?: number[];
  downloadHandoff?: 'pending' | 'handed_off' | 'needs_user_action' | 'direct_disk';
  downloadMessage?: string;
}

export interface IncomingTransferOffer {
  transferId: string;
  peer: PeerInfo;
  files: TransferFileMeta[];
  totalBytes: number;
  verificationCode: string;
  iceRoute: IceRouteType;
  receivedAt: number;
  isResume?: boolean;
}

export interface TransferHistoryEntry {
  transferId: string;
  direction: TransferDirection;
  peerAlias: string;
  peerOs: string;
  peerBrowser: string;
  fileCount: number;
  fileSummary: string;
  files: Array<{
    name: string;
    size: number;
    mimeType: string;
    sha256?: string;
    verified?: boolean;
  }>;
  totalBytes: number;
  averageSpeedBps: number;
  status: TransferStatus;
  verificationCode: string;
  iceRoute: IceRouteType;
  startedAt: number;
  endedAt: number;
  errorMessage?: string;
}

export interface UserSettings {
  alias: string;
  theme: ThemePreference;
  acceptingTransfers: boolean;
  requirePin: boolean;
  transferPin: string;
  roomCode: string;
  icePolicyMode: IcePolicyMode;
  verifyChecksums: boolean;
}

export type ControlMessage =
  | {
      type: 'TRANSFER_OFFER';
      transferId: string;
      sender: PeerInfo;
      files: TransferFileMeta[];
      totalBytes: number;
      verificationCode: string;
      pinRequired?: boolean;
      resumeTransferId?: string;
    }
  | {
      type: 'TRANSFER_ACCEPT';
      transferId: string;
      resumeOffsets: number[];
      pinCode?: string;
    }
  | {
      type: 'TRANSFER_REJECT';
      transferId: string;
      reason: string;
    }
  | {
      type: 'FILE_COMPLETE';
      transferId: string;
      fileIndex: number;
      sha256: string;
      totalBytes: number;
    }
  | {
      type: 'FILE_ACK';
      transferId: string;
      fileIndex: number;
      verified: boolean;
      receivedBytes: number;
    }
  | {
      type: 'TRANSFER_PAUSE';
      transferId: string;
    }
  | {
      type: 'TRANSFER_RESUME';
      transferId: string;
    }
  | {
      type: 'TRANSFER_CANCEL';
      transferId: string;
      reason?: string;
    }
  | {
      type: 'TRANSFER_DONE';
      transferId: string;
    };

export interface SignalEnvelope {
  id: string;
  fromPeerId: string;
  toPeerId: string;
  kind: 'offer' | 'answer' | 'ice' | 'ice-batch' | 'ack' | 'nudge';
  payload: unknown;
  createdAt: number;
}
