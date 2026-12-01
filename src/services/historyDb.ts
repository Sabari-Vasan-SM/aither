import type { HistoryRecord, ThemeMode } from '../types/protocol';
import { generateFriendlyAlias } from '../utils/device';

export interface UserSettings {
  alias: string;
  theme: ThemeMode;
  acceptingTransfers: boolean;
  roomCode: string;
  strictZeroStun: boolean;
  autoVerifyHashes: boolean;
}

const DB_NAME = 'aither-share-db';
const DB_VERSION = 1;
const SETTINGS_STORE = 'settings';
const HISTORY_STORE = 'history';
const SETTINGS_KEY = 'user_settings';
const LOCAL_SETTINGS_FALLBACK = 'aither_user_settings_v1';
const LOCAL_HISTORY_FALLBACK = 'aither_history_v1';

export function getDefaultSettings(): UserSettings {
  return {
    alias: generateFriendlyAlias(),
    theme: 'system',
    acceptingTransfers: true,
    roomCode: '',
    strictZeroStun: false,
    autoVerifyHashes: true,
  };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SETTINGS_STORE)) {
        db.createObjectStore(SETTINGS_STORE);
      }
      if (!db.objectStoreNames.contains(HISTORY_STORE)) {
        db.createObjectStore(HISTORY_STORE, { keyPath: 'transferId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function loadSettings(): Promise<UserSettings> {
  const defaults = getDefaultSettings();
  try {
    const db = await openDb();
    const saved = await new Promise<Partial<UserSettings> | undefined>((resolve, reject) => {
      const tx = db.transaction(SETTINGS_STORE, 'readonly');
      const req = tx.objectStore(SETTINGS_STORE).get(SETTINGS_KEY);
      req.onsuccess = () => resolve(req.result as Partial<UserSettings> | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (saved) {
      return { ...defaults, ...saved };
    }
    // Persist initial generated alias so it remains stable
    const initial = defaults;
    await saveSettings(initial);
    return initial;
  } catch {
    try {
      const raw = localStorage.getItem(LOCAL_SETTINGS_FALLBACK);
      if (raw) return { ...defaults, ...(JSON.parse(raw) as Partial<UserSettings>) };
      localStorage.setItem(LOCAL_SETTINGS_FALLBACK, JSON.stringify(defaults));
    } catch {
      // Ignore storage errors
    }
    return defaults;
  }
}

export async function saveSettings(settings: UserSettings): Promise<void> {
  try {
    localStorage.setItem(LOCAL_SETTINGS_FALLBACK, JSON.stringify(settings));
  } catch {
    // Ignore localStorage failures
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SETTINGS_STORE, 'readwrite');
      tx.objectStore(SETTINGS_STORE).put(settings, SETTINGS_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IDB errors
  }
}

export async function loadHistory(): Promise<HistoryRecord[]> {
  try {
    const db = await openDb();
    const records = await new Promise<HistoryRecord[]>((resolve, reject) => {
      const tx = db.transaction(HISTORY_STORE, 'readonly');
      const req = tx.objectStore(HISTORY_STORE).getAll();
      req.onsuccess = () => resolve((req.result as HistoryRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return records.sort((a, b) => b.startedAt - a.startedAt).slice(0, 100);
  } catch {
    try {
      const raw = localStorage.getItem(LOCAL_HISTORY_FALLBACK);
      if (raw) {
        return (JSON.parse(raw) as HistoryRecord[]).sort((a, b) => b.startedAt - a.startedAt);
      }
    } catch {
      // Ignore
    }
    return [];
  }
}

export async function appendHistoryRecord(record: HistoryRecord): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HISTORY_STORE, 'readwrite');
      tx.objectStore(HISTORY_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    try {
      const existing = await loadHistory();
      const updated = [record, ...existing.filter((r) => r.transferId !== record.transferId)].slice(
        0,
        100,
      );
      localStorage.setItem(LOCAL_HISTORY_FALLBACK, JSON.stringify(updated));
    } catch {
      // Ignore
    }
  }
}

export async function clearAllHistory(): Promise<void> {
  try {
    localStorage.removeItem(LOCAL_HISTORY_FALLBACK);
  } catch {
    // Ignore
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(HISTORY_STORE, 'readwrite');
      tx.objectStore(HISTORY_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}
