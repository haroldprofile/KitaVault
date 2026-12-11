import type { InventoryItem } from '../types';
import { findItemByCode } from './barcode';

export type ScanStatus =
  | 'incremented'
  | 'added'
  | 'out_of_stock'
  | 'stock_limit'
  | 'unknown'
  | 'empty';

export interface ScanResolution {
  status: ScanStatus;
  code: string;
  item?: InventoryItem;
  nextCart: Record<number, number>;
}

export function processPosScan(
  items: InventoryItem[],
  currentCart: Record<number, number>,
  rawCode: string
): ScanResolution {
  const code = rawCode.trim();
  if (!code) {
    return { status: 'empty', code: '', nextCart: currentCart };
  }

  const item = findItemByCode(items, code);
  if (!item || item.id === undefined) {
    return { status: 'unknown', code, nextCart: currentCart };
  }

  if (item.stock <= 0) {
    return { status: 'out_of_stock', code, item, nextCart: currentCart };
  }

  const currentQty = Math.max(0, currentCart[item.id] ?? 0);
  if (currentQty >= item.stock) {
    return { status: 'stock_limit', code, item, nextCart: currentCart };
  }

  return {
    status: currentQty > 0 ? 'incremented' : 'added',
    code,
    item,
    nextCart: { ...currentCart, [item.id]: currentQty + 1 },
  };
}

export interface KeyboardWedgeOptions {
  maxIntervalMs?: number;
  minLength?: number;
}

export interface KeyboardWedgeTracker {
  feed: (
    key: string,
    timestampMs?: number,
    isModified?: boolean
  ) => { completedCode: string | null };
  reset: () => void;
}

const IGNORED_MODIFIER_KEYS = new Set(['Shift', 'CapsLock', 'AltGraph']);

export function createKeyboardWedgeTracker(
  options?: KeyboardWedgeOptions
): KeyboardWedgeTracker {
  const maxIntervalMs = options?.maxIntervalMs ?? 80;
  const minLength = options?.minLength ?? 3;

  let buffer = '';
  let lastTimestampMs: number | null = null;

  const reset = () => {
    buffer = '';
    lastTimestampMs = null;
  };

  const feed = (
    key: string,
    timestampMs = Date.now(),
    isModified = false
  ): { completedCode: string | null } => {
    if (isModified) {
      reset();
      return { completedCode: null };
    }

    if (IGNORED_MODIFIER_KEYS.has(key)) {
      return { completedCode: null };
    }

    if (key === 'Enter') {
      const withinInterval =
        lastTimestampMs !== null && timestampMs - lastTimestampMs <= maxIntervalMs;
      const code = buffer.trim();
      reset();
      if (withinInterval && code.length >= minLength) {
        return { completedCode: code };
      }
      return { completedCode: null };
    }

    if (key.length !== 1) {
      reset();
      return { completedCode: null };
    }

    if (
      lastTimestampMs !== null &&
      timestampMs - lastTimestampMs > maxIntervalMs
    ) {
      buffer = key;
    } else {
      buffer += key;
    }
    lastTimestampMs = timestampMs;
    return { completedCode: null };
  };

  return { feed, reset };
}

type AudioContextCtor = new () => AudioContext;

let cachedAudioCtx: AudioContext | null = null;
let cachedAudioCtxCtor: AudioContextCtor | null = null;

export function triggerScanFeedback(kind: 'success' | 'error'): void {
  try {
    if (typeof window !== 'undefined') {
      const win = window as unknown as {
        AudioContext?: AudioContextCtor;
        webkitAudioContext?: AudioContextCtor;
      };
      const AudioCtx = win.AudioContext || win.webkitAudioContext;
      if (AudioCtx) {
        if (
          !cachedAudioCtx ||
          cachedAudioCtxCtor !== AudioCtx ||
          cachedAudioCtx.state === 'closed'
        ) {
          cachedAudioCtx = new AudioCtx();
          cachedAudioCtxCtor = AudioCtx;
        }
        if (cachedAudioCtx.state === 'suspended') {
          cachedAudioCtx.resume?.().catch(() => {});
        }
        const osc = cachedAudioCtx.createOscillator();
        const gain = cachedAudioCtx.createGain();
        osc.type = kind === 'success' ? 'sine' : 'triangle';
        osc.frequency.value = kind === 'success' ? 880 : 240;
        const durationSec = kind === 'success' ? 0.09 : 0.17;
        const now = cachedAudioCtx.currentTime;
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
        osc.connect(gain);
        gain.connect(cachedAudioCtx.destination);
        osc.start(now);
        osc.stop(now + durationSec);
      }
    }
  } catch {
    // Ignore audio errors on restricted devices/environments
  }

  try {
    if (typeof navigator !== 'undefined') {
      navigator.vibrate?.(kind === 'success' ? 40 : [60, 40, 60]);
    }
  } catch {
    // Ignore vibration errors on unsupported platforms
  }
}
