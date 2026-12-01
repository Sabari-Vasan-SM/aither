interface SyncAccessHandle {
  write(buffer: ArrayBufferView | ArrayBuffer, options?: { at?: number }): number;
  flush(): void;
  close(): void;
  truncate(newSize: number): void;
  getSize(): number;
}

type ExtendedFileHandle = Omit<FileSystemFileHandle, 'createSyncAccessHandle'> & {
  createSyncAccessHandle?: () => Promise<SyncAccessHandle>;
};

type WorkerRequest =
  | {
      id: number;
      type: 'init';
      key: string;
      fileName: string;
      resumeOffset: number;
    }
  | {
      id: number;
      type: 'write';
      key: string;
      offset: number;
      buffer: ArrayBuffer;
    }
  | {
      id: number;
      type: 'finish';
      key: string;
      mime: string;
      computeHash: boolean;
    }
  | {
      id: number;
      type: 'abort';
      key: string;
    }
  | {
      id: number;
      type: 'cleanup';
    };

interface ActiveWriter {
  fileHandle: ExtendedFileHandle;
  syncHandle?: SyncAccessHandle;
  writable?: FileSystemWritableFileStream;
  fileName: string;
  opfsName: string;
}

const activeWriters = new Map<string, ActiveWriter>();
const OPFS_ROOT_DIR = 'aither-transfers';

async function getTransfersDir(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(OPFS_ROOT_DIR, { create: true });
}

function respondOk(id: number, payload: Record<string, unknown> = {}): void {
  self.postMessage({ id, ok: true, ...payload });
}

function respondErr(id: number, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  self.postMessage({ id, ok: false, error: message });
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;

  try {
    if (msg.type === 'cleanup') {
      const root = await navigator.storage.getDirectory();
      try {
        await root.removeEntry(OPFS_ROOT_DIR, { recursive: true });
      } catch {
        // Directory may not exist yet
      }
      respondOk(msg.id);
      return;
    }

    if (msg.type === 'init') {
      const dir = await getTransfersDir();
      const opfsName = msg.key.replace(/[^a-zA-Z0-9._-]/g, '_');
      const fileHandle = (await dir.getFileHandle(opfsName, {
        create: true,
      })) as ExtendedFileHandle;

      if (typeof fileHandle.createSyncAccessHandle === 'function') {
        const syncHandle = await fileHandle.createSyncAccessHandle();
        if (msg.resumeOffset === 0) {
          syncHandle.truncate(0);
        } else {
          const currentSize = syncHandle.getSize();
          if (currentSize > msg.resumeOffset) {
            syncHandle.truncate(msg.resumeOffset);
          }
        }
        activeWriters.set(msg.key, {
          fileHandle,
          syncHandle,
          fileName: msg.fileName,
          opfsName,
        });
      } else {
        const writable = await fileHandle.createWritable({
          keepExistingData: msg.resumeOffset > 0,
        });
        if (msg.resumeOffset > 0) {
          await writable.seek(msg.resumeOffset);
        }
        activeWriters.set(msg.key, {
          fileHandle,
          writable,
          fileName: msg.fileName,
          opfsName,
        });
      }

      respondOk(msg.id, { opfsName });
      return;
    }

    if (msg.type === 'write') {
      const writer = activeWriters.get(msg.key);
      if (!writer) {
        throw new Error('Storage writer not initialized');
      }
      const view = new Uint8Array(msg.buffer);
      if (writer.syncHandle) {
        writer.syncHandle.write(view, { at: msg.offset });
      } else if (writer.writable) {
        await writer.writable.write({
          type: 'write',
          position: msg.offset,
          data: view,
        });
      }
      respondOk(msg.id);
      return;
    }

    if (msg.type === 'finish') {
      const writer = activeWriters.get(msg.key);
      if (!writer) {
        throw new Error('Storage writer not found');
      }

      if (writer.syncHandle) {
        writer.syncHandle.flush();
        writer.syncHandle.close();
      } else if (writer.writable) {
        await writer.writable.close();
      }

      const rawFile = await writer.fileHandle.getFile();
      // Wrap OPFS File in a sanitized File metadata container (zero RAM copy)
      const typedFile = new File([rawFile], writer.fileName, {
        type: msg.mime || 'application/octet-stream',
        lastModified: Date.now(),
      });

      let sha256: string | undefined;
      if (msg.computeHash && rawFile.size <= 128 * 1024 * 1024 && self.crypto?.subtle) {
        const buf = await rawFile.arrayBuffer();
        const digest = await self.crypto.subtle.digest('SHA-256', buf);
        sha256 = Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      }

      activeWriters.delete(msg.key);
      respondOk(msg.id, {
        file: typedFile,
        size: typedFile.size,
        sha256,
        opfsName: writer.opfsName,
      });
      return;
    }

    if (msg.type === 'abort') {
      const writer = activeWriters.get(msg.key);
      if (writer) {
        try {
          writer.syncHandle?.close();
          await writer.writable?.abort();
        } catch {
          // Best-effort close
        }
        activeWriters.delete(msg.key);
        try {
          const dir = await getTransfersDir();
          await dir.removeEntry(writer.opfsName);
        } catch {
          // Ignore missing cleanup entry
        }
      }
      respondOk(msg.id);
    }
  } catch (err) {
    respondErr(msg.id, err);
  }
};
