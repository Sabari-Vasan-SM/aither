import { getOpfsFile } from '../services/storageManager';
import type { ActiveTransfer, FileProgressState } from '../types/protocol';

export type DownloadHandoffStatus =
  | 'handed_off'
  | 'needs_user_action'
  | 'direct_disk';

export interface SaveFileResult {
  status: DownloadHandoffStatus;
  message: string;
}

export function isIosBrowser(ua?: string, maxTouchPoints?: number): boolean {
  const agent =
    ua ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const touches =
    maxTouchPoints ??
    (typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0);
  return (
    /iPad|iPhone|iPod/i.test(agent) ||
    (/Macintosh/i.test(agent) && touches > 1)
  );
}

export function isAndroidBrowser(ua?: string): boolean {
  const agent =
    ua ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  return /Android/i.test(agent);
}

export function canShareFiles(files: File[]): boolean {
  if (
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function' ||
    files.length === 0
  ) {
    return false;
  }
  try {
    return navigator.canShare({ files });
  } catch {
    return false;
  }
}

export function triggerAnchorDownload(url: string, filename: string): boolean {
  if (typeof document === 'undefined' || !url) return false;
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => {
    anchor.remove();
  }, 1500);
  return true;
}

export async function resolveDownloadableFile(
  file: FileProgressState,
): Promise<File | null> {
  if (file.opfsFileName) {
    try {
      const opfsFile = await getOpfsFile(file.opfsFileName);
      if (opfsFile.name === file.name && opfsFile.type === file.mimeType) {
        return opfsFile;
      }
      return new File([opfsFile], file.name, {
        type: file.mimeType || opfsFile.type || 'application/octet-stream',
        lastModified: opfsFile.lastModified,
      });
    } catch {
      // Fall through to downloadUrl if OPFS handle is unavailable
    }
  }

  if (file.downloadUrl) {
    try {
      const res = await fetch(file.downloadUrl);
      const blob = await res.blob();
      return new File([blob], file.name, {
        type: file.mimeType || blob.type || 'application/octet-stream',
      });
    } catch {
      return null;
    }
  }

  return null;
}

export async function saveFileToDevice(
  file: FileProgressState,
  options: { userInitiated: boolean },
): Promise<SaveFileResult> {
  if (!file.downloadUrl && !file.opfsFileName) {
    return {
      status: 'direct_disk',
      message: `Saved ${file.name} directly to your chosen folder.`,
    };
  }

  const ios = isIosBrowser();
  const android = isAndroidBrowser();

  if (ios) {
    if (!options.userInitiated) {
      return {
        status: 'needs_user_action',
        message: `${file.name} received — tap "Save to Files" to save it on your iPhone/iPad.`,
      };
    }

    const resolved = await resolveDownloadableFile(file);
    if (resolved && canShareFiles([resolved])) {
      try {
        await navigator.share({
          files: [resolved],
          title: file.name,
        });
        return {
          status: 'handed_off',
          message: `${file.name} handed off to iOS Share Sheet / Files.`,
        };
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return {
            status: 'needs_user_action',
            message: `Save cancelled — tap "Save to Files" anytime to save ${file.name}.`,
          };
        }
        // Fall through to anchor download if share failed for non-cancel reason
      }
    }
  }

  let url = file.downloadUrl;
  let tempUrl: string | null = null;
  if (!url) {
    const resolved = await resolveDownloadableFile(file);
    if (!resolved) {
      return {
        status: 'needs_user_action',
        message: `Could not read ${file.name} for download. Tap Save to retry.`,
      };
    }
    tempUrl = URL.createObjectURL(resolved);
    url = tempUrl;
  }

  const clicked = triggerAnchorDownload(url, file.name);
  if (tempUrl) {
    window.setTimeout(() => URL.revokeObjectURL(tempUrl!), 60_000);
  }

  if (!clicked) {
    return {
      status: 'needs_user_action',
      message: `Tap Save to download ${file.name}.`,
    };
  }

  if (ios) {
    return {
      status: 'handed_off',
      message: `${file.name} handed off to Safari download.`,
    };
  }
  if (android) {
    return {
      status: 'handed_off',
      message: `${file.name} saved to your Downloads folder.`,
    };
  }
  return {
    status: 'handed_off',
    message: `${file.name} handed off to Downloads.`,
  };
}

export async function autoSaveReceivedTransfer(
  transfer: ActiveTransfer,
): Promise<SaveFileResult | null> {
  if (transfer.direction !== 'receive' || transfer.status !== 'completed') {
    return null;
  }

  const completedFiles = transfer.files.filter((f) => f.status === 'completed');
  if (completedFiles.length === 0) return null;

  const hasBrowserHostedFiles = completedFiles.some(
    (f) => Boolean(f.downloadUrl || f.opfsFileName),
  );
  if (!hasBrowserHostedFiles) {
    return {
      status: 'direct_disk',
      message:
        completedFiles.length === 1
          ? `Saved ${completedFiles[0]!.name} directly to your chosen folder.`
          : `Saved ${completedFiles.length} files directly to your chosen folder.`,
    };
  }

  if (isIosBrowser()) {
    return {
      status: 'needs_user_action',
      message:
        completedFiles.length === 1
          ? `${completedFiles[0]!.name} received — tap "Save to Files" to save it to your device.`
          : `${completedFiles.length} files received — tap "Save to Files" or "Save All (ZIP)" to save them.`,
    };
  }

  // Android & Desktop: trigger browser download(s) cleanly (staggered for multi-file batches)
  let handedOffCount = 0;
  for (let i = 0; i < completedFiles.length; i += 1) {
    const file = completedFiles[i]!;
    if (i > 0) {
      await new Promise((res) => window.setTimeout(res, 350));
    }
    const res = await saveFileToDevice(file, { userInitiated: false });
    if (res.status === 'handed_off') {
      handedOffCount += 1;
    }
  }

  if (handedOffCount === 0) {
    return {
      status: 'needs_user_action',
      message: 'Transfer complete — tap Save to download the received file(s).',
    };
  }

  const android = isAndroidBrowser();
  if (completedFiles.length === 1) {
    return {
      status: 'handed_off',
      message: android
        ? `${completedFiles[0]!.name} saved to your Downloads folder.`
        : `${completedFiles[0]!.name} downloaded.`,
    };
  }

  return {
    status: 'handed_off',
    message: android
      ? `${handedOffCount} file(s) sent to your Downloads folder.`
      : `${handedOffCount} file(s) handed off to Downloads.`,
  };
}
