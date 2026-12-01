import type { DeviceType, PeerCapabilities } from '../types/protocol';

const ADJECTIVES = [
  'Amber',
  'Azure',
  'Brisk',
  'Cedar',
  'Cobalt',
  'Coral',
  'Crisp',
  'Ember',
  'Frost',
  'Jade',
  'Lumen',
  'Misty',
  'Nova',
  'Onyx',
  'Prism',
  'Quartz',
  'Sage',
  'Silver',
  'Solar',
  'Velvet',
];

const NOUNS = [
  'Badger',
  'Breeze',
  'Comet',
  'Condor',
  'Dolphin',
  'Falcon',
  'Finch',
  'Fox',
  'Heron',
  'Lynx',
  'Mango',
  'Otter',
  'Owl',
  'Panda',
  'Puffin',
  'Robin',
  'Seal',
  'Swift',
  'Tiger',
  'Wren',
];

export function generateFriendlyAlias(): string {
  const bytes = new Uint8Array(2);
  crypto.getRandomValues(bytes);
  const adj = ADJECTIVES[bytes[0]! % ADJECTIVES.length]!;
  const noun = NOUNS[bytes[1]! % NOUNS.length]!;
  return `${adj} ${noun}`;
}

export function getOrCreatePeerId(): string {
  const key = 'aither_session_peer_id';
  const existing = sessionStorage.getItem(key);
  if (existing && /^[a-zA-Z0-9_-]{12,64}$/.test(existing)) {
    return existing;
  }
  const raw = new Uint8Array(12);
  crypto.getRandomValues(raw);
  const id = Array.from(raw, (b) => b.toString(16).padStart(2, '0')).join('');
  sessionStorage.setItem(key, id);
  return id;
}

export function detectDeviceEnvironment(): {
  os: string;
  browser: string;
  deviceType: DeviceType;
  isSafari: boolean;
  isIos: boolean;
  isSecureContext: boolean;
  capabilities: PeerCapabilities;
} {
  const ua = navigator.userAgent;
  const maxTouchPoints = navigator.maxTouchPoints ?? 0;

  let os = 'Unknown OS';
  let deviceType: DeviceType = 'desktop';
  let isIos = false;

  if (/iPhone|iPod/i.test(ua)) {
    os = 'iOS';
    deviceType = 'mobile';
    isIos = true;
  } else if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1)) {
    os = 'iPadOS';
    deviceType = 'tablet';
    isIos = true;
  } else if (/Android/i.test(ua)) {
    os = 'Android';
    deviceType = /Mobile/i.test(ua) ? 'mobile' : 'tablet';
  } else if (/Mac OS X|Macintosh/i.test(ua)) {
    os = 'macOS';
  } else if (/Windows/i.test(ua)) {
    os = 'Windows';
  } else if (/CrOS/i.test(ua)) {
    os = 'ChromeOS';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
  }

  let browser = 'Browser';
  let isSafari = false;
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\//i.test(ua)) browser = 'Opera';
  else if (/CriOS/i.test(ua)) browser = 'Chrome (iOS)';
  else if (/FxiOS/i.test(ua)) browser = 'Firefox (iOS)';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) browser = 'Chrome';
  else if (/Safari\//i.test(ua)) {
    browser = 'Safari';
    isSafari = true;
  }

  const win = window as unknown as {
    showSaveFilePicker?: unknown;
  };
  const fsAccess = typeof win.showSaveFilePicker === 'function';
  const opfs =
    typeof navigator.storage !== 'undefined' &&
    typeof navigator.storage.getDirectory === 'function';

  return {
    os,
    browser,
    deviceType,
    isSafari,
    isIos,
    isSecureContext: window.isSecureContext,
    capabilities: {
      fsAccess,
      opfs,
    },
  };
}
