import type { StorageBackendKind } from '../types/protocol';
import { MAX_MEMORY_BLOB_BYTES, sanitizeFilename, sanitizeMimeType } from '../utils/sanitize';
import { IncrementalSha256 } from '../utils/sha256';

const OPFS_ROOT_DIR = 'aither-transfers';
const WRITE_BUFFER_BYTES = 2_097_152; // 2 MiB coalesced write batch

/**
 * Coalesces contiguous incoming chunks into 2 MiB blocks so OPFS / File System Access
 * avoids a worker IPC or disk syscall on every WebRTC frame.
 */
function createBufferedWriter(
  declaredSize: number,
  initialOffset: number,
  flushChunk: (offset: number, data: Uint8Array<ArrayBuffer>) => Promise<void>,
) {
  const staging = new Uint8Array(WRITE_BUFFER_BYTES);
  const hasher = new IncrementalSha256();
  let bufStartOffset = initialOffset;
  let bufLen = 0;
  let bytesWritten = initialOffset;
  let hashedUpTo = initialOffset;

  const flush = async (): Promise<void> => {
    if (bufLen === 0) return;
    const slice = staging.slice(0, bufLen);
    const writeAt = bufStartOffset;
    bufStartOffset += bufLen;
    bufLen = 0;
    await flushChunk(writeAt, slice);
  };

  return {
    async write(offset: number, chunk: Uint8Array): Promise<void> {
      if (offset + chunk.byteLength > declaredSize) {
        throw new Error('Incoming chunk exceeds declared file size');
      }
      if (offset === hashedUpTo) {
        hasher.update(chunk);
        hashedUpTo += chunk.byteLength;
      }

      const isContiguous = offset === bufStartOffset + bufLen;
      if (!isContiguous || bufLen + chunk.byteLength > WRITE_BUFFER_BYTES) {
        await flush();
        bufStartOffset = offset;
      }

      if (chunk.byteLength >= WRITE_BUFFER_BYTES) {
        const copy = new Uint8Array(chunk.byteLength);
        copy.set(chunk);
        await flushChunk(offset, copy);
        bufStartOffset = offset + chunk.byteLength;
      } else {
        staging.set(chunk, bufLen);
        bufLen += chunk.byteLength;
        if (bufLen >= WRITE_BUFFER_BYTES) {
          await flush();
        }
      }

      bytesWritten = Math.max(bytesWritten, offset + chunk.byteLength);
    },
    flush,
    getBytesWritten: () => bytesWritten,
    digestHex: () => hasher.digestHex(),
  };
}

export interface FileSinkHandle {
  readonly storageKind: StorageBackendKind;
  readonly opfsFileName?: string;
  write(offset: number, chunk: Uint8Array): Promise<void>;
  finalize(): Promise<{
    bytesWritten: number;
    sha256: string;
    downloadUrl?: string;
    opfsFileName?: string;
  }>;
  abort(removePartial: boolean): Promise<void>;
}

interface WorkerPending {
  resolve: (data: Record<string, unknown>) => void;
  reject: (err: Error) => void;
}

class OpfsWorkerClient {
  private worker: Worker | null = null;
  private broken = false;
  private nextId = 1;
  private pending = new Map<number, WorkerPending>();
  private cleaned = false;

  isAvailable(): boolean {
    return (
      !this.broken &&
      typeof Worker !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      typeof navigator.storage?.getDirectory === 'function'
    );
  }

  private ensureWorker(): Worker {
    if (!this.worker) {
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
          entry.reject(new Error(String(event.data.error ?? 'OPFS worker error')));
        }
      };
      this.worker.onerror = () => {
        this.broken = true;
        for (const entry of this.pending.values()) {
          entry.reject(new Error('Storage worker failed'));
        }
        this.pending.clear();
      };
    }
    return this.worker;
  }

  async call(
    msg: Record<string, unknown>,
    transferables: Transferable[] = [],
  ): Promise<Record<string, unknown>> {
    if (!this.isAvailable()) {
      throw new Error('OPFS worker unavailable');
    }
    const worker = this.ensureWorker();
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({ ...msg, id }, transferables);
    });
  }

  async cleanupOnce(): Promise<void> {
    if (this.cleaned || !this.isAvailable()) return;
    this.cleaned = true;
    try {
      await this.call({ type: 'cleanup' });
    } catch {
      // Ignore cleanup errors
    }
  }
}

const opfsWorker = new OpfsWorkerClient();

export async function cleanupStaleOpfs(): Promise<void> {
  await opfsWorker.cleanupOnce();
}

export async function checkStorageQuota(
  expectedBytes: number,
): Promise<{ ok: boolean; availableBytes?: number }> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return { ok: true };
  }
  try {
    const estimate = await navigator.storage.estimate();
    if (typeof estimate.quota === 'number' && typeof estimate.usage === 'number') {
      const available = Math.max(0, estimate.quota - estimate.usage);
      return {
        ok: available > expectedBytes + 8 * 1024 * 1024,
        availableBytes: available,
      };
    }
  } catch {
    // Ignore estimate failure
  }
  return { ok: true };
}

export async function getOpfsFile(opfsFileName: string): Promise<File> {
  const root = await navigator.storage.getDirectory();
  const dir = await root.getDirectoryHandle(OPFS_ROOT_DIR);
  const handle = await dir.getFileHandle(opfsFileName);
  return handle.getFile();
}

export async function createFileSink(params: {
  transferId: string;
  fileIndex: number;
  sanitizedName: string;
  declaredSize: number;
  mimeType: string;
  resumeOffset?: number;
  directFileHandle?: FileSystemFileHandle | null;
  directDirHandle?: FileSystemDirectoryHandle | null;
}): Promise<FileSinkHandle> {
  const safeName = sanitizeFilename(params.sanitizedName, params.fileIndex);
  const safeMime = sanitizeMimeType(params.mimeType);
  const resumeOffset = Math.max(0, params.resumeOffset ?? 0);
  const key = `${params.transferId}_${params.fileIndex}`;
  const opfsFileName = key.replace(/[^a-zA-Z0-9._-]/g, '_');

  // Tier 1: Direct File System Access API (Chromium Desktop)
  let targetHandle: FileSystemFileHandle | null = params.directFileHandle ?? null;
  if (!targetHandle && params.directDirHandle) {
    targetHandle = await params.directDirHandle.getFileHandle(safeName, { create: true });
  }

  if (targetHandle) {
    const writable = await targetHandle.createWritable({
      keepExistingData: resumeOffset > 0,
    });
    if (resumeOffset > 0) {
      await writable.seek(resumeOffset);
    }
    const writer = createBufferedWriter(params.declaredSize, resumeOffset, async (offset, data) => {
      await writable.write({ type: 'write', position: offset, data });
    });
    let closed = false;

    return {
      storageKind: 'fs-access',
      async write(offset, chunk) {
        if (closed) throw new Error('Sink closed');
        await writer.write(offset, chunk);
      },
      async finalize() {
        if (!closed) {
          closed = true;
          await writer.flush();
          await writable.close();
        }
        return {
          bytesWritten: writer.getBytesWritten(),
          sha256: resumeOffset === 0 ? writer.digestHex() : '',
        };
      },
      async abort() {
        if (!closed) {
          closed = true;
          await writable.abort().catch(() => {});
        }
      },
    };
  }

  // Tier 2: Origin Private File System inside dedicated Web Worker
  if (opfsWorker.isAvailable()) {
    try {
      await opfsWorker.call({
        type: 'init',
        key,
        fileName: safeName,
        resumeOffset,
      });
      const writer = createBufferedWriter(params.declaredSize, resumeOffset, async (offset, data) => {
        await opfsWorker.call(
          {
            type: 'write',
            key,
            offset,
            buffer: data.buffer,
          },
          [data.buffer],
        );
      });
      let closed = false;

      return {
        storageKind: 'opfs',
        opfsFileName,
        async write(offset, chunk) {
          if (closed) throw new Error('Sink closed');
          await writer.write(offset, chunk);
        },
        async finalize() {
          if (closed) {
            throw new Error('Sink already finalized');
          }
          closed = true;
          await writer.flush();
          const res = await opfsWorker.call({
            type: 'finish',
            key,
            mime: safeMime,
            computeHash: false,
          });
          const file = res.file as File;
          const downloadUrl = URL.createObjectURL(file);
          return {
            bytesWritten: writer.getBytesWritten(),
            sha256: resumeOffset === 0 ? writer.digestHex() : '',
            downloadUrl,
            opfsFileName,
          };
        },
        async abort() {
          if (!closed) {
            closed = true;
            await opfsWorker.call({ type: 'abort', key }).catch(() => {});
          }
        },
      };
    } catch {
      // Fall through cleanly to guarded Blob fallback
    }
  }

  // Tier 3: Guarded in-memory Blob fallback
  if (params.declaredSize > MAX_MEMORY_BLOB_BYTES) {
    throw new Error(
      `File exceeds ${Math.round(MAX_MEMORY_BLOB_BYTES / (1024 * 1024))} MB memory limit because disk streaming (OPFS / File System Access) is unavailable in this browser context.`,
    );
  }

  const chunks: Uint8Array[] = [];
  const hasher = new IncrementalSha256();
  let bytesWritten = 0;
  let closed = false;

  return {
    storageKind: 'memory-blob',
    async write(offset, chunk) {
      if (closed) throw new Error('Sink closed');
      if (offset + chunk.byteLength > params.declaredSize) {
        throw new Error('Incoming chunk exceeds declared file size');
      }
      const copy = new Uint8Array(chunk.byteLength);
      copy.set(chunk);
      if (offset === bytesWritten) {
        hasher.update(copy);
      }
      chunks.push(copy);
      bytesWritten = Math.max(bytesWritten, offset + chunk.byteLength);
    },
    async finalize() {
      closed = true;
      const parts: BlobPart[] = chunks.map((part) => {
        const copy = new Uint8Array(part.byteLength);
        copy.set(part);
        return copy.buffer;
      });
      const blob = new Blob(parts, { type: safeMime });
      const file = new File([blob], safeName, {
        type: safeMime,
        lastModified: Date.now(),
      });
      const downloadUrl = URL.createObjectURL(file);
      return {
        bytesWritten,
        sha256: hasher.digestHex(),
        downloadUrl,
      };
    },
    async abort() {
      closed = true;
      chunks.length = 0;
    },
  };
}
