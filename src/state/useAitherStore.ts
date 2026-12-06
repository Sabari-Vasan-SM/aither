import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  clearHistory as dbClearHistory,
  loadHistory,
  loadSettings,
  saveHistoryEntry,
  saveSettings,
} from '../services/historyDb';
import { SignalingClient } from '../services/signalingClient';
import { cleanupStaleOpfs, getOpfsFile } from '../services/storageManager';
import {
  type AcceptOfferOptions,
  type DirectOfferSession,
  TransferController,
  unlockSafariLocalCandidates,
} from '../services/webrtcTransfer';
import type {
  ActiveTransfer,
  IncomingTransferOffer,
  NetworkStatus,
  PeerInfo,
  StagedFileItem,
  ThemePreference,
  TransferHistoryEntry,
  UserSettings,
} from '../types/protocol';
import { createSessionIdentity } from '../utils/crypto';
import {
  detectDeviceEnvironment,
  generateFriendlyAlias,
  getOrCreatePeerId,
} from '../utils/device';
import { autoSaveReceivedTransfer, saveFileToDevice } from '../utils/deviceSave';
import {
  deduplicateFilenames,
  MAX_FILES_PER_TRANSFER,
  sanitizeFilename,
  sanitizeMimeType,
} from '../utils/sanitize';
import { buildStreamingZipDownload } from '../utils/zipStream';

export interface PendingIncomingOffer {
  offer: IncomingTransferOffer;
  accept: (opts?: AcceptOfferOptions) => Promise<void>;
  reject: (reason?: string) => void;
}

export interface DirectConnectedPeer {
  alias: string;
  fingerprint: string;
  session: DirectOfferSession;
}

function resolveAppliedTheme(pref: ThemePreference): 'light' | 'dark' {
  if (pref === 'light' || pref === 'dark') return pref;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyThemeToDom(pref: ThemePreference): 'light' | 'dark' {
  const resolved = resolveAppliedTheme(pref);
  document.documentElement.setAttribute('data-theme', resolved);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', resolved === 'dark' ? '#141218' : '#6750A4');
  }
  return resolved;
}

export function useAitherStore() {
  const env = useMemo(() => detectDeviceEnvironment(), []);
  const peerId = useMemo(() => getOrCreatePeerId(), []);

  const [fingerprint, setFingerprint] = useState<string>('........');
  const [settings, setSettings] = useState<UserSettings>(() => ({
    alias: generateFriendlyAlias(),
    theme: 'system',
    acceptingTransfers: true,
    requirePin: false,
    transferPin: '',
    roomCode: '',
    icePolicyMode: 'lan-stun-assisted',
    verifyChecksums: true,
  }));
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const autoSavedIdsRef = useRef<Set<string>>(new Set());
  const [appliedTheme, setAppliedTheme] = useState<'light' | 'dark'>(() =>
    resolveAppliedTheme('system'),
  );

  const [networkStatus, setNetworkStatus] = useState<NetworkStatus>({
    networkId: '',
    ipFamily: 'local',
    isLocalDev: false,
    hasCustomRoom: false,
    storageMode: 'memory',
    connected: false,
  });
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);
  const [stagedFiles, setStagedFiles] = useState<StagedFileItem[]>([]);
  const [activeTransfers, setActiveTransfers] = useState<ActiveTransfer[]>([]);
  const [incomingOffers, setIncomingOffers] = useState<PendingIncomingOffer[]>([]);
  const [history, setHistory] = useState<TransferHistoryEntry[]>([]);
  const [directConnected, setDirectConnected] = useState<DirectConnectedPeer | null>(null);
  const [safariLanUnlocked, setSafariLanUnlocked] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const controllerRef = useRef<TransferController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = new TransferController();
  }
  const signalingRef = useRef<SignalingClient | null>(null);
  const retainedOutboxRef = useRef<Map<string, StagedFileItem[]>>(new Map());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const localPeer: PeerInfo = useMemo(
    () => ({
      peerId,
      alias: settings.alias || 'Aither Device',
      os: env.os,
      browser: env.browser,
      deviceType: env.deviceType,
      publicKeyFingerprint: fingerprint,
      acceptingTransfers: settings.acceptingTransfers,
      capabilities: env.capabilities,
    }),
    [peerId, settings.alias, settings.acceptingTransfers, env, fingerprint],
  );
  const localPeerRef = useRef(localPeer);
  localPeerRef.current = localPeer;

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 4000);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  // Initial settings, history, and session identity bootstrap
  useEffect(() => {
    let mounted = true;
    void cleanupStaleOpfs();
    void (async () => {
      const [loadedSettings, loadedHistory, identity] = await Promise.all([
        loadSettings(),
        loadHistory(),
        createSessionIdentity(),
      ]);
      if (!mounted) return;
      setSettings(loadedSettings);
      setAppliedTheme(applyThemeToDom(loadedSettings.theme));
      setHistory(loadedHistory);
      setFingerprint(identity.fingerprint);
      setSettingsLoaded(true);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Listen to OS color-scheme changes when theme === 'system'
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (settingsRef.current.theme === 'system') {
        setAppliedTheme(applyThemeToDom('system'));
      }
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const upsertActiveTransfer = useCallback((updated: ActiveTransfer) => {
    setActiveTransfers((prev) => {
      const idx = prev.findIndex((t) => t.transferId === updated.transferId);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  }, []);

  const recordCompletedTransfer = useCallback(async (finished: ActiveTransfer) => {
    upsertActiveTransfer(finished);
    const endedAt = finished.completedAt ?? Date.now();
    const durationSec = Math.max(0.05, (endedAt - finished.startedAt) / 1000);
    const entry: TransferHistoryEntry = {
      transferId: finished.transferId,
      direction: finished.direction,
      peerAlias: finished.peer.alias,
      peerOs: finished.peer.os,
      peerBrowser: finished.peer.browser,
      fileCount: finished.files.length,
      fileSummary:
        finished.files.length === 1
          ? finished.files[0]?.name ?? '1 file'
          : `${finished.files[0]?.name ?? 'Files'} +${finished.files.length - 1} more`,
      files: finished.files.map((f) => ({
        name: f.name,
        size: f.size,
        mimeType: f.mimeType,
        sha256: f.sha256,
        verified: f.verified,
      })),
      totalBytes: finished.totalBytes,
      averageSpeedBps:
        finished.speedBytesPerSec > 0
          ? finished.speedBytesPerSec
          : finished.transferredBytes / durationSec,
      status: finished.status,
      verificationCode: finished.verificationCode,
      iceRoute: finished.iceRoute,
      startedAt: finished.startedAt,
      endedAt,
      errorMessage: finished.errorMessage,
    };

    await saveHistoryEntry(entry);
    setHistory((prev) => {
      const filtered = prev.filter((h) => h.transferId !== entry.transferId);
      return [entry, ...filtered].slice(0, 60);
    });

    if (
      finished.direction === 'receive' &&
      finished.status === 'completed' &&
      !autoSavedIdsRef.current.has(finished.transferId)
    ) {
      autoSavedIdsRef.current.add(finished.transferId);
      const handoff = await autoSaveReceivedTransfer(finished);
      if (handoff) {
        upsertActiveTransfer({
          ...finished,
          downloadHandoff: handoff.status,
          downloadMessage: handoff.message,
        });
        showToast(handoff.message);
      }
    }
  }, [upsertActiveTransfer, showToast]);

  const enqueueIncomingOffer = useCallback(
    (
      offer: IncomingTransferOffer,
      accept: (opts?: AcceptOfferOptions) => Promise<void>,
      reject: (reason?: string) => void,
    ) => {
      setIncomingOffers((prev) => [...prev, { offer, accept, reject }]);
    },
    [],
  );

  // Start signaling client once settings & identity are loaded
  useEffect(() => {
    if (!settingsLoaded || fingerprint === '........') return;

    const client = new SignalingClient(
      localPeerRef.current,
      settingsRef.current.roomCode,
      {
        onPeersUpdated: (newPeers) => {
          setPeers(newPeers);
          setSelectedPeerId((curr) =>
            curr && newPeers.some((p) => p.peerId === curr) ? curr : null,
          );
        },
        onNetworkStatus: (status) => {
          setNetworkStatus(status);
        },
        onSignal: (signal) => {
          void controllerRef.current?.handleIncomingSignal({
            signal,
            localPeer: localPeerRef.current,
            icePolicyMode: settingsRef.current.icePolicyMode,
            isAcceptingTransfers: settingsRef.current.acceptingTransfers,
            requirePin: settingsRef.current.requirePin,
            expectedPin: settingsRef.current.transferPin,
            sendSignal: async (toPeerId, kind, payload) => {
              await client.sendSignal(toPeerId, kind, payload);
            },
            onIncomingOffer: enqueueIncomingOffer,
            onUpdate: upsertActiveTransfer,
            onComplete: (t) => void recordCompletedTransfer(t),
          });
        },
      },
    );

    signalingRef.current = client;
    void client.start();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void client.refreshNow();
      }
    };
    const onUnload = () => {
      client.stop();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('beforeunload', onUnload);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('beforeunload', onUnload);
      client.stop();
      signalingRef.current = null;
    };
  }, [
    settingsLoaded,
    fingerprint,
    enqueueIncomingOffer,
    upsertActiveTransfer,
    recordCompletedTransfer,
  ]);

  const updateSettings = useCallback(
    async (partial: Partial<UserSettings>) => {
      const next: UserSettings = { ...settingsRef.current, ...partial };
      setSettings(next);
      settingsRef.current = next;
      if (partial.theme) {
        setAppliedTheme(applyThemeToDom(partial.theme));
      }
      await saveSettings(next);
      const updatedPeer: PeerInfo = {
        ...localPeerRef.current,
        alias: next.alias || 'Aither Device',
        acceptingTransfers: next.acceptingTransfers,
      };
      await signalingRef.current?.updatePeerAndRoom(updatedPeer, next.roomCode);
    },
    [],
  );

  const addFiles = useCallback((fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    setStagedFiles((prev) => {
      const remainingSlots = Math.max(0, MAX_FILES_PER_TRANSFER - prev.length);
      const batch = incoming.slice(0, remainingSlots);
      if (incoming.length > remainingSlots) {
        showToast(`Transfer limit is ${MAX_FILES_PER_TRANSFER} files per batch.`);
      }

      const existingNames = prev.map((f) => f.sanitizedName);
      const incomingSanitized = batch.map((f, idx) => sanitizeFilename(f.name, prev.length + idx));
      const allDeduplicated = deduplicateFilenames([...existingNames, ...incomingSanitized]);
      const finalNewNames = allDeduplicated.slice(existingNames.length);

      const nextItems: StagedFileItem[] = batch.map((file, idx) => {
        const mimeType = sanitizeMimeType(file.type);
        const previewUrl =
          mimeType.startsWith('image/') && file.size < 25 * 1024 * 1024
            ? URL.createObjectURL(file)
            : undefined;
        return {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${idx}`,
          file,
          sanitizedName: finalNewNames[idx]!,
          size: file.size,
          mimeType,
          previewUrl,
        };
      });
      return [...prev, ...nextItems];
    });
  }, [showToast]);

  const removeStagedFile = useCallback((id: string) => {
    setStagedFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  }, []);

  const clearStagedFiles = useCallback(() => {
    setStagedFiles((prev) => {
      for (const f of prev) {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      }
      return [];
    });
  }, []);

  const startSend = useCallback(
    async (explicitTarget?: PeerInfo) => {
      const files = stagedFiles;
      if (files.length === 0) {
        showToast('Select at least one file to send.');
        return;
      }

      const target =
        explicitTarget ?? peers.find((p) => p.peerId === selectedPeerId) ?? null;

      if (!target && directConnected) {
        const directPeer: PeerInfo = {
          peerId: `direct-${directConnected.fingerprint.toLowerCase()}`,
          alias: directConnected.alias,
          os: 'Direct Pair',
          browser: 'WebRTC',
          deviceType: 'desktop',
          publicKeyFingerprint: directConnected.fingerprint,
          acceptingTransfers: true,
          capabilities: { fsAccess: false, opfs: true },
        };
        const transferId = crypto.randomUUID?.() ?? `tx-${Date.now()}`;
        retainedOutboxRef.current.set(transferId, files);
        const session = directConnected.session;
        setDirectConnected(null);

        await controllerRef.current!.sendFiles({
          transferId,
          localPeer: localPeerRef.current,
          targetPeer: directPeer,
          stagedFiles: files,
          icePolicyMode: settingsRef.current.icePolicyMode,
          verifyChecksums: settingsRef.current.verifyChecksums,
          existingChannelPair: {
            pc: session.pc,
            controlChannel: session.controlChannel,
            dataChannel: session.dataChannel,
          },
          sendSignal: async () => {},
          onUpdate: upsertActiveTransfer,
          onComplete: (t) => void recordCompletedTransfer(t),
        });
        return;
      }

      if (!target) {
        showToast('Select a nearby device first.');
        return;
      }

      if (!target.acceptingTransfers) {
        showToast(`${target.alias} is currently paused and not accepting files.`);
        return;
      }

      const transferId = crypto.randomUUID?.() ?? `tx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      retainedOutboxRef.current.set(transferId, files);
      signalingRef.current?.boostPolling(25_000);

      await controllerRef.current!.sendFiles({
        transferId,
        localPeer: localPeerRef.current,
        targetPeer: target,
        stagedFiles: files,
        icePolicyMode: settingsRef.current.icePolicyMode,
        verifyChecksums: settingsRef.current.verifyChecksums,
        sendSignal: async (toPeerId, kind, payload) => {
          await signalingRef.current!.sendSignal(toPeerId, kind, payload);
        },
        onUpdate: upsertActiveTransfer,
        onComplete: (t) => void recordCompletedTransfer(t),
      });
    },
    [
      stagedFiles,
      peers,
      selectedPeerId,
      directConnected,
      showToast,
      upsertActiveTransfer,
      recordCompletedTransfer,
    ],
  );

  const retryTransfer = useCallback(
    async (transfer: ActiveTransfer) => {
      if (transfer.direction !== 'send') return;
      const files = retainedOutboxRef.current.get(transfer.transferId);
      if (!files || files.length === 0) {
        showToast('Original file handles are no longer available in this session.');
        return;
      }
      const target =
        peers.find((p) => p.peerId === transfer.peer.peerId) ?? transfer.peer;
      const newTransferId = crypto.randomUUID?.() ?? `tx-${Date.now()}`;
      retainedOutboxRef.current.set(newTransferId, files);
      signalingRef.current?.boostPolling(25_000);

      await controllerRef.current!.sendFiles({
        transferId: newTransferId,
        localPeer: localPeerRef.current,
        targetPeer: target,
        stagedFiles: files,
        icePolicyMode: settingsRef.current.icePolicyMode,
        verifyChecksums: settingsRef.current.verifyChecksums,
        sendSignal: async (toPeerId, kind, payload) => {
          await signalingRef.current!.sendSignal(toPeerId, kind, payload);
        },
        onUpdate: upsertActiveTransfer,
        onComplete: (t) => void recordCompletedTransfer(t),
      });
    },
    [peers, showToast, upsertActiveTransfer, recordCompletedTransfer],
  );

  const acceptIncomingOffer = useCallback(
    async (offerId: string, opts?: AcceptOfferOptions) => {
      const target = incomingOffers.find((item) => item.offer.transferId === offerId);
      if (!target) return;
      await target.accept(opts);
      setIncomingOffers((prev) => prev.filter((item) => item.offer.transferId !== offerId));
    },
    [incomingOffers],
  );

  const rejectIncomingOffer = useCallback(
    (offerId: string, reason?: string) => {
      const target = incomingOffers.find((item) => item.offer.transferId === offerId);
      if (!target) return;
      target.reject(reason);
      setIncomingOffers((prev) => prev.filter((item) => item.offer.transferId !== offerId));
    },
    [incomingOffers],
  );

  const downloadReceivedFile = useCallback(
    async (file: ActiveTransfer['files'][number], transferId?: string) => {
      const res = await saveFileToDevice(file, { userInitiated: true });
      showToast(res.message);
      if (transferId) {
        setActiveTransfers((prev) =>
          prev.map((t) =>
            t.transferId === transferId
              ? { ...t, downloadHandoff: res.status, downloadMessage: res.message }
              : t,
          ),
        );
      }
    },
    [showToast],
  );

  const downloadBatchAsZip = useCallback(
    async (transfer: ActiveTransfer, onProgress?: (pct: number) => void) => {
      const items = transfer.files
        .filter((f) => f.status === 'completed' && (f.opfsFileName || f.downloadUrl))
        .map((f) => ({
          name: f.name,
          size: f.size,
          getFile: async () => {
            if (f.opfsFileName) {
              return getOpfsFile(f.opfsFileName);
            }
            const res = await fetch(f.downloadUrl!);
            const blob = await res.blob();
            return new File([blob], f.name, { type: f.mimeType });
          },
        }));
      if (items.length === 0) {
        showToast('No downloadable buffered files found for this batch.');
        return;
      }
      const safeName = `Aither_${transfer.peer.alias.replace(/[^a-z0-9_-]/gi, '_')}.zip`;
      await buildStreamingZipDownload(items, safeName, onProgress);
      const message = `${safeName} handed off to Downloads.`;
      showToast(message);
      setActiveTransfers((prev) =>
        prev.map((t) =>
          t.transferId === transfer.transferId
            ? { ...t, downloadHandoff: 'handed_off', downloadMessage: message }
            : t,
        ),
      );
    },
    [showToast],
  );

  const dismissTransfer = useCallback((transferId: string) => {
    setActiveTransfers((prev) => {
      const target = prev.find((t) => t.transferId === transferId);
      if (target) {
        for (const f of target.files) {
          if (f.downloadUrl) URL.revokeObjectURL(f.downloadUrl);
        }
      }
      return prev.filter((t) => t.transferId !== transferId);
    });
  }, []);

  const clearTransferHistory = useCallback(async () => {
    await dbClearHistory();
    setHistory([]);
    showToast('Transfer history cleared.');
  }, [showToast]);

  const handleUnlockSafari = useCallback(async () => {
    try {
      const ok = await unlockSafariLocalCandidates();
      setSafariLanUnlocked(ok);
      if (ok) {
        showToast('Direct LAN IP discovery unlocked for this session.');
      } else {
        showToast('Browser media permission API unavailable.');
      }
      return ok;
    } catch {
      showToast('Permission declined. Standard mDNS/STUN LAN mode remains active.');
      return false;
    }
  }, [showToast]);

  const unlockAndRetryTransfer = useCallback(
    async (transfer: ActiveTransfer) => {
      await handleUnlockSafari();
      await retryTransfer(transfer);
    },
    [handleUnlockSafari, retryTransfer],
  );

  const createDirectOffer = useCallback(async () => {
    return controllerRef.current!.createDirectOffer(
      localPeerRef.current,
      settingsRef.current.icePolicyMode,
    );
  }, []);

  const acceptDirectOffer = useCallback(
    async (encodedOffer: string) => {
      return controllerRef.current!.acceptDirectOffer({
        encodedOffer,
        localPeer: localPeerRef.current,
        icePolicyMode: settingsRef.current.icePolicyMode,
        isAcceptingTransfers: settingsRef.current.acceptingTransfers,
        requirePin: settingsRef.current.requirePin,
        expectedPin: settingsRef.current.transferPin,
        onIncomingOffer: enqueueIncomingOffer,
        onUpdate: upsertActiveTransfer,
        onComplete: (t) => void recordCompletedTransfer(t),
      });
    },
    [enqueueIncomingOffer, upsertActiveTransfer, recordCompletedTransfer],
  );

  const completeDirectOffer = useCallback(
    async (session: DirectOfferSession, encodedAnswer: string) => {
      const info = await controllerRef.current!.completeDirectOffer(session, encodedAnswer);
      setDirectConnected({
        alias: info.alias,
        fingerprint: info.fingerprint,
        session,
      });
      showToast(`Paired directly with ${info.alias}. Select files to send!`);
      return info;
    },
    [showToast],
  );

  return {
    env,
    localPeer,
    settings,
    appliedTheme,
    networkStatus,
    peers,
    selectedPeerId,
    setSelectedPeerId,
    stagedFiles,
    activeTransfers,
    incomingOffers,
    history,
    directConnected,
    safariLanUnlocked,
    toastMessage,
    setToastMessage,
    updateSettings,
    addFiles,
    removeStagedFile,
    clearStagedFiles,
    startSend,
    retryTransfer,
    unlockAndRetryTransfer,
    pauseTransfer: (id: string) => controllerRef.current?.pauseTransfer(id),
    resumeTransfer: (id: string) => controllerRef.current?.resumeTransfer(id),
    cancelTransfer: (id: string) => controllerRef.current?.cancelTransfer(id),
    acceptIncomingOffer,
    rejectIncomingOffer,
    downloadReceivedFile,
    downloadBatchAsZip,
    dismissTransfer,
    clearTransferHistory,
    refreshPeers: () => signalingRef.current?.refreshNow(),
    handleUnlockSafari,
    createDirectOffer,
    acceptDirectOffer,
    completeDirectOffer,
    clearDirectConnected: () => setDirectConnected(null),
  };
}
