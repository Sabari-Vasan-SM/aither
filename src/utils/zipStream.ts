import { Zip, ZipPassThrough } from 'fflate';

export interface ZipSourceItem {
  name: string;
  size: number;
  getFile: () => Promise<File>;
}

/**
 * Streams multiple OPFS/Blob files into a single STORE-mode (zero compression) ZIP
 * without loading all files into RAM at once.
 */
export async function buildStreamingZipDownload(
  items: ZipSourceItem[],
  zipFilename: string,
  onProgress?: (percent: number) => void,
): Promise<void> {
  const totalBytes = items.reduce((sum, item) => sum + item.size, 0);
  let processedBytes = 0;

  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let resolveZip!: () => void;
  let rejectZip!: (err: unknown) => void;
  const donePromise = new Promise<void>((resolve, reject) => {
    resolveZip = resolve;
    rejectZip = reject;
  });

  // If File System Access API is available, stream ZIP directly to disk!
  const win = window as unknown as {
    showSaveFilePicker?: (opts: {
      suggestedName: string;
      types: Array<{ description: string; accept: Record<string, string[]> }>;
    }) => Promise<FileSystemFileHandle>;
  };

  let diskWritable: FileSystemWritableFileStream | null = null;
  if (typeof win.showSaveFilePicker === 'function') {
    try {
      const handle = await win.showSaveFilePicker({
        suggestedName: zipFilename,
        types: [{ description: 'ZIP Archive', accept: { 'application/zip': ['.zip'] } }],
      });
      diskWritable = await handle.createWritable();
    } catch (err) {
      // User cancelled picker — abort cleanly
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      diskWritable = null;
    }
  }

  let writeChain = Promise.resolve();

  const zipper = new Zip((err, data, final) => {
    if (err) {
      rejectZip(err);
      return;
    }
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    if (diskWritable) {
      writeChain = writeChain.then(() => diskWritable!.write(copy));
    } else {
      chunks.push(copy);
    }
    if (final) {
      writeChain.then(resolveZip, rejectZip);
    }
  });

  for (const item of items) {
    const file = await item.getFile();
    const entry = new ZipPassThrough(item.name);
    zipper.add(entry);

    const reader = file.stream().getReader();
    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        entry.push(new Uint8Array(0), true);
        break;
      }
      if (value) {
        entry.push(value, false);
        processedBytes += value.byteLength;
        if (onProgress && totalBytes > 0) {
          onProgress(Math.min(100, Math.round((processedBytes / totalBytes) * 100)));
        }
      }
    }
  }

  zipper.end();
  await donePromise;

  if (diskWritable) {
    await diskWritable.close();
    return;
  }

  const blob = new Blob(chunks, { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = zipFilename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  setTimeout(() => {
    anchor.remove();
    URL.revokeObjectURL(url);
  }, 4000);
}
