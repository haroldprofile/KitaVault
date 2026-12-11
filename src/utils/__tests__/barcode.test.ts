import { describe, expect, it } from 'vitest';
import type { InventoryItem } from '../../types';
import {
  encodeCode128B,
  findItemByCode,
  generateUniqueSku,
  normalizeCode,
} from '../barcode';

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

describe('barcode utilities', () => {
  describe('normalizeCode', () => {
    it('trims whitespace and converts to uppercase', () => {
      expect(normalizeCode('  kv-001 \t\n')).toBe('KV-001');
      expect(normalizeCode('   ')).toBe('');
      expect(normalizeCode('')).toBe('');
    });
  });

  describe('generateUniqueSku', () => {
    it('returns KV-001 for empty existing codes', () => {
      expect(generateUniqueSku([])).toBe('KV-001');
    });

    it('avoids collisions case-insensitively and ignores whitespace', () => {
      expect(generateUniqueSku(['kv-001', ' KV-002 '])).toBe('KV-003');
    });

    it('falls back to KV when prefix is blank, invalid, or literal SKU', () => {
      expect(generateUniqueSku([], '')).toBe('KV-001');
      expect(generateUniqueSku([], '   ')).toBe('KV-001');
      expect(generateUniqueSku([], 'sku')).toBe('KV-001');
      expect(generateUniqueSku([], 'SKU')).toBe('KV-001');
      expect(generateUniqueSku([], '---')).toBe('KV-001');
    });

    it('supports custom sanitized prefixes', () => {
      expect(generateUniqueSku(['FD-001'], 'fd')).toBe('FD-002');
      expect(generateUniqueSku([], 'dv!')).toBe('DV-001');
    });
  });

  describe('findItemByCode', () => {
    const items: InventoryItem[] = [
      makeItem({ id: 1, name: 'Coffee', sku: 'FD-COF-01', barcode: '480001' }),
      makeItem({ id: 2, name: 'Tea', sku: 'ABC' }),
      makeItem({ id: 3, name: 'Juice', sku: 'FD-JUC-01', barcode: 'abc' }),
    ];

    it('returns undefined on blank input', () => {
      expect(findItemByCode(items, '')).toBeUndefined();
      expect(findItemByCode(items, '   \t')).toBeUndefined();
    });

    it('matches barcode and sku case-insensitively with trimming', () => {
      expect(findItemByCode(items, ' 480001 ')?.id).toBe(1);
      expect(findItemByCode(items, ' fd-cof-01 ')?.id).toBe(1);
    });

    it('prioritizes barcode match across all items before sku match', () => {
      expect(findItemByCode(items, 'ABC')?.id).toBe(3);
    });

    it('returns undefined when no item matches', () => {
      expect(findItemByCode(items, 'UNKNOWN-999')).toBeUndefined();
    });
  });

  describe('encodeCode128B', () => {
    it('encodes Code 128B with Start B, mod-103 checksum, and Stop pattern', () => {
      const encoded = encodeCode128B('KV-001');
      expect(encoded.value).toBe('KV-001');
      // Start B (104) = 211214
      expect(encoded.modules.slice(0, 6)).toEqual([2, 1, 1, 2, 1, 4]);
      // Stop (106) = 2331112
      expect(encoded.modules.slice(-7)).toEqual([2, 3, 3, 1, 1, 1, 2]);
      // Checksum for 'KV-001':
      // (104 + 1*(75-32) + 2*(86-32) + 3*(45-32) + 4*(48-32) + 5*(48-32) + 6*(49-32)) % 103
      // = (104 + 43 + 108 + 39 + 64 + 80 + 102) % 103 = 540 % 103 = 25 ('321122')
      expect(encoded.modules.slice(-13, -7)).toEqual([3, 2, 1, 1, 2, 2]);
      expect(encoded.totalModules).toBe(101);
      expect(encoded.modules.reduce((sum, w) => sum + w, 0)).toBe(101);
    });

    it('computes single-character checksum accurately', () => {
      // 'A' = 65 -> sym 33; checksum = (104 + 1*33) % 103 = 34 ('131123')
      const encoded = encodeCode128B('A');
      expect(encoded.modules.slice(-13, -7)).toEqual([1, 3, 1, 1, 2, 3]);
      expect(encoded.totalModules).toBe(46);
    });

    it('encodes all printable ASCII 32..126 characters cleanly', () => {
      let allAscii = '';
      for (let c = 32; c <= 126; c += 1) {
        allAscii += String.fromCharCode(c);
      }
      const encoded = encodeCode128B(allAscii);
      expect(encoded.totalModules).toBe(11 * 95 + 35);
      expect(encoded.modules.every((w) => w >= 1 && w <= 4)).toBe(true);
      expect(encoded.modules.reduce((sum, w) => sum + w, 0)).toBe(
        encoded.totalModules
      );
    });

    it('throws descriptive errors on empty strings or unsupported characters', () => {
      expect(() => encodeCode128B('')).toThrow(/empty/i);
      expect(() => encodeCode128B('AB\nC')).toThrow(/Unsupported Code 128B/);
      expect(() => encodeCode128B('₱100')).toThrow(/Unsupported Code 128B/);
    });
  });
});
