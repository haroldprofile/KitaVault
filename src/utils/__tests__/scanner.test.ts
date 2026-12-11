import { afterEach, describe, expect, it, vi } from 'vitest';
import type { InventoryItem } from '../../types';
import {
  createKeyboardWedgeTracker,
  processPosScan,
  triggerScanFeedback,
} from '../scanner';

const makeItem = (
  overrides: Partial<InventoryItem> & { id: number; name: string; sku: string }
): InventoryItem => ({
  categoryId: 1,
  costPrice: 100,
  sellingPrice: 150,
  stock: 10,
  lowStockThreshold: 2,
  updatedAt: '2026-12-01T00:00:00Z',
  ...overrides,
});

describe('scanner utilities', () => {
  describe('processPosScan', () => {
    const items: InventoryItem[] = [
      makeItem({
        id: 1,
        name: 'Coffee',
        sku: 'FD-COF-01',
        barcode: '4800016644801',
        stock: 3,
      }),
      makeItem({ id: 2, name: 'Out Item', sku: 'ZERO-01', stock: 0 }),
      makeItem({ id: 3, name: 'Negative Item', sku: 'NEG-01', stock: -2 }),
      makeItem({ id: 4, name: 'Priority SKU', sku: 'DUP-1', stock: 5 }),
      makeItem({
        id: 5,
        name: 'Priority Barcode',
        sku: 'OTHER-5',
        barcode: 'dup-1',
        stock: 5,
      }),
    ];

    it('returns empty status for blank or whitespace code without mutating cart', () => {
      const cart = { 1: 1 };
      expect(processPosScan(items, cart, '')).toEqual({
        status: 'empty',
        code: '',
        nextCart: cart,
      });
      expect(processPosScan(items, cart, '   \t\n ')).toEqual({
        status: 'empty',
        code: '',
        nextCart: cart,
      });
    });

    it('returns unknown status when code is unmatched or matched item has no id', () => {
      const cart = { 1: 1 };
      expect(processPosScan(items, cart, ' 999999 ')).toEqual({
        status: 'unknown',
        code: '999999',
        nextCart: cart,
      });

      const noIdItem: InventoryItem = {
        ...makeItem({ id: 10, name: 'No ID', sku: 'NO-ID' }),
        id: undefined,
      };
      expect(processPosScan([noIdItem], cart, 'NO-ID')).toEqual({
        status: 'unknown',
        code: 'NO-ID',
        nextCart: cart,
      });
    });

    it('adds item on first scan and increments immutably on repeat scans up to stock', () => {
      const initialCart: Record<number, number> = {};
      const r1 = processPosScan(items, initialCart, ' 4800016644801 ');
      expect(r1.status).toBe('added');
      expect(r1.item?.id).toBe(1);
      expect(r1.nextCart).toEqual({ 1: 1 });
      expect(initialCart).toEqual({});

      const r2 = processPosScan(items, r1.nextCart, 'fd-cof-01');
      expect(r2.status).toBe('incremented');
      expect(r2.nextCart).toEqual({ 1: 2 });

      const r3 = processPosScan(items, r2.nextCart, 'FD-COF-01');
      expect(r3.status).toBe('incremented');
      expect(r3.nextCart).toEqual({ 1: 3 });

      const r4 = processPosScan(items, r3.nextCart, 'FD-COF-01');
      expect(r4.status).toBe('stock_limit');
      expect(r4.item?.id).toBe(1);
      expect(r4.nextCart).toEqual({ 1: 3 });
    });

    it('returns out_of_stock for zero or negative stock without changing cart', () => {
      const cart = { 1: 1 };
      const rZero = processPosScan(items, cart, 'ZERO-01');
      expect(rZero.status).toBe('out_of_stock');
      expect(rZero.item?.id).toBe(2);
      expect(rZero.nextCart).toBe(cart);

      const rNeg = processPosScan(items, cart, 'NEG-01');
      expect(rNeg.status).toBe('out_of_stock');
      expect(rNeg.item?.id).toBe(3);
      expect(rNeg.nextCart).toBe(cart);
    });

    it('prioritizes barcode matches over sku matches case-insensitively', () => {
      const res = processPosScan(items, {}, 'DUP-1');
      expect(res.status).toBe('added');
      expect(res.item?.id).toBe(5);
      expect(res.nextCart).toEqual({ 5: 1 });
    });
  });

  describe('createKeyboardWedgeTracker', () => {
    it('emits completedCode on rapid burst followed by Enter', () => {
      const tracker = createKeyboardWedgeTracker({
        maxIntervalMs: 80,
        minLength: 3,
      });
      let t = 1000;
      for (const ch of '4800016644801') {
        expect(tracker.feed(ch, t, false)).toEqual({ completedCode: null });
        t += 15;
      }
      expect(tracker.feed('Enter', t, false)).toEqual({
        completedCode: '4800016644801',
      });
    });

    it('preserves Shift, CapsLock, and AltGraph mid-burst without resetting buffer', () => {
      const tracker = createKeyboardWedgeTracker({
        maxIntervalMs: 80,
        minLength: 3,
      });
      expect(tracker.feed('Shift', 100, false)).toEqual({
        completedCode: null,
      });
      expect(tracker.feed('K', 110, false)).toEqual({ completedCode: null });
      expect(tracker.feed('Shift', 120, false)).toEqual({
        completedCode: null,
      });
      expect(tracker.feed('V', 125, false)).toEqual({ completedCode: null });
      expect(tracker.feed('CapsLock', 130, false)).toEqual({
        completedCode: null,
      });
      expect(tracker.feed('-', 140, false)).toEqual({ completedCode: null });
      expect(tracker.feed('AltGraph', 145, false)).toEqual({
        completedCode: null,
      });
      expect(tracker.feed('1', 155, false)).toEqual({ completedCode: null });
      expect(tracker.feed('Enter', 170, false)).toEqual({
        completedCode: 'KV-1',
      });
    });

    it('rejects slow manual typing exceeding maxIntervalMs', () => {
      const tracker = createKeyboardWedgeTracker({
        maxIntervalMs: 80,
        minLength: 3,
      });
      tracker.feed('A', 0, false);
      tracker.feed('B', 200, false);
      tracker.feed('C', 400, false);
      expect(tracker.feed('Enter', 600, false)).toEqual({
        completedCode: null,
      });
    });

    it('starts a fresh scan buffer when a fast burst follows slow manual typing', () => {
      const tracker = createKeyboardWedgeTracker({
        maxIntervalMs: 80,
        minLength: 3,
      });
      tracker.feed('x', 0, false);
      tracker.feed('K', 300, false);
      tracker.feed('V', 310, false);
      tracker.feed('1', 320, false);
      expect(tracker.feed('Enter', 335, false)).toEqual({
        completedCode: 'KV1',
      });
    });

    it('rejects short bursts below minLength and stale buffers before delayed Enter', () => {
      const tracker = createKeyboardWedgeTracker({
        maxIntervalMs: 80,
        minLength: 3,
      });
      tracker.feed('A', 100, false);
      tracker.feed('B', 110, false);
      expect(tracker.feed('Enter', 120, false)).toEqual({
        completedCode: null,
      });

      tracker.feed('A', 200, false);
      tracker.feed('B', 210, false);
      tracker.feed('C', 220, false);
      expect(tracker.feed('Enter', 400, false)).toEqual({
        completedCode: null,
      });
    });

    it('resets buffer on isModified, non-character keys, and explicit reset()', () => {
      const tracker = createKeyboardWedgeTracker({
        maxIntervalMs: 80,
        minLength: 3,
      });

      tracker.feed('1', 10, false);
      tracker.feed('2', 20, false);
      expect(tracker.feed('c', 30, true)).toEqual({ completedCode: null });
      tracker.feed('3', 40, false);
      expect(tracker.feed('Enter', 50, false)).toEqual({
        completedCode: null,
      });

      for (const nonChar of ['Tab', 'Backspace', 'Escape']) {
        tracker.feed('A', 100, false);
        tracker.feed('B', 110, false);
        expect(tracker.feed(nonChar, 120, false)).toEqual({
          completedCode: null,
        });
        tracker.feed('C', 130, false);
        expect(tracker.feed('Enter', 140, false)).toEqual({
          completedCode: null,
        });
      }

      tracker.feed('A', 200, false);
      tracker.feed('B', 210, false);
      tracker.reset();
      tracker.feed('C', 220, false);
      tracker.feed('D', 230, false);
      expect(tracker.feed('Enter', 240, false)).toEqual({
        completedCode: null,
      });
    });
  });

  describe('triggerScanFeedback', () => {
    const origWindow = globalThis.window;
    const origNavigator = globalThis.navigator;

    afterEach(() => {
      Object.defineProperty(globalThis, 'window', {
        value: origWindow,
        configurable: true,
      });
      Object.defineProperty(globalThis, 'navigator', {
        value: origNavigator,
        configurable: true,
      });
    });

    it('is a safe no-op in Node when window and navigator are absent', () => {
      expect(() => triggerScanFeedback('success')).not.toThrow();
      expect(() => triggerScanFeedback('error')).not.toThrow();
    });

    it('invokes AudioContext tone and navigator.vibrate when available', () => {
      const osc = {
        type: 'sine',
        frequency: { value: 0 },
        connect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      const gain = {
        gain: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      };
      const mockCtx = {
        state: 'suspended',
        currentTime: 1,
        destination: {},
        resume: vi.fn().mockResolvedValue(undefined),
        createOscillator: vi.fn(() => osc),
        createGain: vi.fn(() => gain),
      };
      const AudioContextMock = vi.fn(() => mockCtx);
      const vibrateMock = vi.fn();

      Object.defineProperty(globalThis, 'window', {
        value: { AudioContext: AudioContextMock },
        configurable: true,
      });
      Object.defineProperty(globalThis, 'navigator', {
        value: { vibrate: vibrateMock },
        configurable: true,
      });

      triggerScanFeedback('success');
      expect(AudioContextMock).toHaveBeenCalledTimes(1);
      expect(mockCtx.resume).toHaveBeenCalledTimes(1);
      expect(osc.frequency.value).toBe(880);
      expect(osc.start).toHaveBeenCalled();
      expect(osc.stop).toHaveBeenCalled();
      expect(vibrateMock).toHaveBeenCalledWith(40);

      triggerScanFeedback('error');
      expect(osc.frequency.value).toBe(240);
      expect(vibrateMock).toHaveBeenCalledWith([60, 40, 60]);
    });
  });
});
