import type { StorageStrategy } from '../types/protocol';
import { sha256Bytes } from '../utils/crypto';
import { sanitizeFilename, sanitizeMimeType } from '../utils/sanitize';

const MAX_IN_MEMORY_BLOB_BYTES = 512 * 1024 * 1024; // 512 MiB safety guardrail

export interface CompletedFileAsset {
  file: File;
  url: string;
  size: number;
  sha256?: string;
  strategy: StorageStrategy;
  savedToDiskDirectly: boolean;
}

interface WorkerPending {
  resolve: (data: Record<string, unknown>) => void;
  reject: (err: Error) => void;
}

interface SinkState {
  key: string;
  transferId: string;
  fileIndex: number;
  fileName: string;
  mime: string;
  expectedSize: number;
  strategy: StorageStrategy;
  bytesWritten: number;
  fsWritable?: FileSystemWritableFileStream;
  memoryChunks?: Uint8Array[];
  aborted: boolean;
}

export class ProgressiveStorageManager {
  private worker: Worker | null = null;
  private workerBroken = false;
  private nextMsgId = 1;
  private pending = new Map<number, WorkerPending>();
  private sinks = new Map<string, SinkState>();
  private completedAssets = new Map<string, CompletedFileAsset>();
  private opfsCleaned = false;

  private makeKey(transferId: string, fileIndex: number): string {
    return `${transferId}_${fileIndex}`;
  }

  private ensureWorker(): Worker | null {
    if (this.workerBroken || typeof Worker === 'undefined' || !navigator.storage?.getDirectory) {
      return null;
    }
    if (!this.worker) {
      try {
        this.worker = new Worker(
          new URL('../workers/receiverStorage.worker.ts', import.meta.url),
          { type: 'module' },
        );
        this.worker.onmessage = (event: MessageEvent<Record<string, unknown>>) => {
          const id = Number(event.data.id);
          const entry = this.pending.get(id);
          if (!entry) return;
          this.pending.delete(id);
          if (event.data.ok) {
            entry.resolve(event.data);
          } else {
            entry.reject(new Error(String(event.data.error ?? 'Storage worker error')));
          }
        };
        this.worker.onerror = () => {
          this.workerBroken = true;
          for (const entry of this.pending.values()) {
            entry.reject(new Error('Storage worker crashed'));
          }
          this.pending.clear();
        };
      } catch {
        this.workerBroken = true;
        return null;
      }
    }
    return this.worker;
  }

  private callWorker(
    message: Record<string, unknown>,
    transferables: Transferable[] = [],
  ): Promise<Record<string, unknown>> {
    const worker = this.ensureWorker();
    if (!worker) {
      return Promise.reject(new Error('OPFS worker unavailable'));
    }
    const id = this.nextMsgId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({ ...message, id }, transferables);
    });
  }

  async cleanupStaleOpfs(): Promise<void> {
    if (this.opfsCleaned) return;
    this.opfsCleaned = true;
    const worker = this.ensureWorker();
    if (!worker) return;
    try {
      await this.callWorker({ type: 'cleanup' });
    } catch {
      // Ignore cleanup errors
    }
  }

  async checkQuota(expectedBytes: number): Promise<{ enough: boolean; availableBytes?: number }> {
    if (!navigator.storage?.estimate) {
      return { enough: true };
    }
    try {
      const estimate = await navigator.storage.estimate();
      if (typeof estimate.quota === 'number' && typeof estimate.usage === 'number') {
        const available = Math.max(0, estimate.quota - estimate.usage);
        return {
          enough: available > expectedBytes + 8 * 1024 * 1024,
          availableBytes: available,
        };
      }
    } catch {
      // Ignore estimate errors
    }
    return { enough: true };
  }

  async openSink(options: {
    transferId: string;
    fileIndex: number;
    fileName: string;
    expectedSize: number;
    mime: string;
    resumeOffset?: number;
    directFileHandle?: FileSystemFileHandle;
  }): Promise<StorageStrategy> {
    const key = this.makeKey(options.transferId, options.fileIndex);
    const safeName = sanitizeFilename(options.fileName, options.fileIndex);
    const safeMime = sanitizeMimeType(options.mime);
    const resumeOffset = options.resumeOffset ?? 0;

    // Tier 1: Direct File System Access API (Chromium Desktop)
    if (options.directFileHandle) {
      const writable = await options.directFileHandle.createWritable({
        keepExistingData: resumeOffset > 0,
      });
      if (resumeOffset > 0) {
        await writable.seek(resumeOffset);
      }
      this.sinks.set(key, {
        key,
        transferId: options.transferId,
        fileIndex: options.fileIndex,
        fileName: safeName,
        mime: safeMime,
        expectedSize: options.expectedSize,
        strategy: 'fs-access',
        bytesWritten: resumeOffset,
        fsWritable: writable,
        aborted: false,
      });
      return 'fs-access';
    }

    // Tier 2: Origin Private File System inside Web Worker (Chrome, Edge, Firefox, Safari)
    if (this.ensureWorker()) {
      try {
        await this.callWorker({
          type: 'init',
          key,
          fileName: safeName,
          resumeOffset,
        });
        this.sinks.set(key, {
          key,
          transferId: options.transferId,
          fileIndex: options.fileIndex,
          fileName: safeName,
          mime: safeMime,
          expectedSize: options.expectedSize,
          strategy: 'opfs',
          bytesWritten: resumeOffset,
          aborted: false,
        });
        return 'opfs';
      } catch {
        // Fall through cleanly to guarded Blob fallback
      }
    }

    // Tier 3: Guarded in-memory Blob fallback
    if (options.expectedSize > MAX_IN_MEMORY_BLOB_BYTES) {
      throw new Error(
        `File exceeds ${Math.round(MAX_IN_MEMORY_BLOB_BYTES / (1024 * 1024))} MB memory fallback limit because disk streaming (OPFS/FS Access) is unavailable in this browser context.`,
      );
    }

    this.sinks.set(key, {
      key,
      transferId: options.transferId,
      fileIndex: options.fileIndex,
      fileName: safeName,
      mime: safeMime,
      expectedSize: options.expectedSize,
      strategy: 'blob',
      bytesWritten: 0,
      memoryChunks: [],
      aborted: false,
    });
    return 'blob';
  }

  async writeChunk(
    transferId: string,
    fileIndex: number,
    offset: number,
    chunk: Uint8Array,
  ): Promise<void> {
    const key = this.makeKey(transferId, fileIndex);
    const sink = this.sinks.get(key);
    if (!sink || sink.aborted) {
      throw new Error('Receive sink is closed or not accepted');
    }

    if (offset + chunk.byteLength > sink.expectedSize) {
      throw new Error('Incoming chunk exceeds declared file size');
    }

    if (sink.strategy === 'fs-access' && sink.fsWritable) {
      const copy = new Uint8Array(chunk.byteLength);
      copy.set(chunk);
      await sink.fsWritable.write({
        type: 'write',
        position: offset,
        data: copy,
      });
      sink.bytesWritten = Math.max(sink.bytesWritten, offset + chunk.byteLength);
      return;
    }

    if (sink.strategy === 'opfs') {
      const copy = new Uint8Array(chunk.byteLength);
      copy.set(chunk);
      await this.callWorker(
        {
          type: 'write',
          key,
          offset,
          buffer: copy.buffer,
        },
        [copy.buffer],
      );
      sink.bytesWritten = Math.max(sink.bytesWritten, offset + chunk.byteLength);
      return;
    }

    if (sink.strategy === 'blob' && sink.memoryChunks) {
      const copy = new Uint8Array(chunk.byteLength);
      copy.set(chunk);
      sink.memoryChunks.push(copy);
      sink.bytesWritten += copy.byteLength;
    }
  }

  async finalizeSink(
    transferId: string,
    fileIndex: number,
    computeHash: boolean,
  ): Promise<{ bytesWritten: number; sha256?: string; asset?: CompletedFileAsset }> {
    const key = this.makeKey(transferId, fileIndex);
    const sink = this.sinks.get(key);
    if (!sink) {
      throw new Error('Missing sink on finalize');
    }

    try {
      if (sink.strategy === 'fs-access' && sink.fsWritable) {
        await sink.fsWritable.close();
        this.sinks.delete(key);
        return {
          bytesWritten: sink.bytesWritten,
        };
      }

      if (sink.strategy === 'opfs') {
        const result = await this.callWorker({
          type: 'finish',
          key,
          mime: sink.mime,
          computeHash,
        });
        const file = result.file as File;
        const url = URL.createObjectURL(file);
        const asset: CompletedFileAsset = {
          file,
          url,
          size: file.size,
          sha256: typeof result.sha256 === 'string' ? result.sha256 : undefined,
          strategy: 'opfs',
          savedToDiskDirectly: false,
        };
        this.completedAssets.set(key, asset);
        this.sinks.delete(key);
        return {
          bytesWritten: sink.bytesWritten,
          sha256: asset.sha256,
          asset,
        };
      }

      const chunks = sink.memoryChunks ?? [];
      const blobParts: BlobPart[] = chunks.map((part) => {
        const copy = new Uint8Array(part.byteLength);
        copy.set(part);
        return copy.buffer;
      });
      const blob = new Blob(blobParts, { type: sink.mime });
      const file = new File([blob], sink.fileName, {
        type: sink.mime,
        lastModified: Date.now(),
      });

      let sha256: string | undefined;
      if (computeHash && file.size <= 128 * 1024 * 1024) {
        sha256 = await sha256Bytes(new Uint8Array(await file.arrayBuffer()));
      }

      const url = URL.createObjectURL(file);
      const asset: CompletedFileAsset = {
        file,
        url,
        size: file.size,
        sha256,
        strategy: 'blob',
        savedToDiskDirectly: false,
      };
      this.completedAssets.set(key, asset);
      this.sinks.delete(key);
      return {
        bytesWritten: sink.bytesWritten,
        sha256,
        asset,
      };
    } catch (err) {
      await this.abortSink(transferId, fileIndex);
      throw err;
    }
  }

  async abortSink(transferId: string, fileIndex: number): Promise<void> {
    const key = this.makeKey(transferId, fileIndex);
    const sink = this.sinks.get(key);
    if (!sink) return;
    sink.aborted = true;
    this.sinks.delete(key);

    if (sink.strategy === 'fs-access' && sink.fsWritable) {
      try {
        await sink.fsWritable.abort();
      } catch {
        // Ignore abort errors
      }
    } else if (sink.strategy === 'opfs') {
      try {
        await this.callWorker({ type: 'abort', key });
      } catch {
        // Ignore worker abort errors
      }
    } else {
      sink.memoryChunks = undefined;
    }
  }

  getCompletedAsset(transferId: string, fileIndex: number): CompletedFileAsset | undefined {
    return this.completedAssets.get(this.makeKey(transferId, fileIndex));
  }

  getTransferAssets(transferId: string): Array<{ name: string; file: File }> {
    const prefix = `${transferId}_`;
    const list: Array<{ name: string; file: File }> = [];
    for (const [key, asset] of this.completedAssets.entries()) {
      if (key.startsWith(prefix)) {
        list.push({ name: asset.file.name, file: asset.file });
      }
    }
    return list;
  }

  releaseTransferAssets(transferId: string): void {
    const prefix = `${transferId}_`;
    for (const [key, asset] of this.completedAssets.entries()) {
      if (key.startsWith(prefix)) {
        URL.revokeObjectURL(asset.url);
        this.completedAssets.delete(key);
      }
    }
  }
}

export const storageManager = new ProgressiveStorageManager();
