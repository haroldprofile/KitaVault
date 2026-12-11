import { beforeEach, describe, expect, it } from 'vitest';
import {
  createLoanRecord,
  db,
  ensureDefaultCategories,
  recordDirectSale,
} from '../src/db/database';
import type { InventoryItem } from '../src/types';
import {
  encodeCode128B,
  findItemByCode,
  generateUniqueSku,
  normalizeCode,
} from '../src/utils/barcode';
import {
  createKeyboardWedgeTracker,
  processPosScan,
} from '../src/utils/scanner';
import { readWorkspaceFile, resetDatabase } from './setup';

const readPosAndScanner = () =>
  readWorkspaceFile('src/components/store/PosCheckout.tsx') +
  '\n' +
  readWorkspaceFile('src/utils/scanner.ts');

function makeItem(overrides: Partial<InventoryItem> = {}): InventoryItem {
  return {
    id: 1,
    name: 'Brewed Coffee',
    categoryId: 1,
    sku: 'FD-COF-01',
    barcode: '4800016644801',
    costPrice: 180,
    sellingPrice: 280,
    stock: 10,
    lowStockThreshold: 3,
    updatedAt: '2026-12-05T00:00:00.000Z',
    ...overrides,
  };
}

describe('F5: Unfiltered POS catalog', () => {
  beforeEach(async () => {
    await resetDatabase();
    await ensureDefaultCategories();
  });

  it('[T1-F5-01] StoreModule passes unfiltered allItems alongside filtered items to PosCheckout and InventoryManager', () => {
    const storeSrc = readWorkspaceFile('src/components/store/StoreModule.tsx');
    expect(storeSrc).toContain('allItems={inventory}');
    expect(storeSrc).toContain('items={filteredItems}');
  });

  it('[T1-F5-02] PosCheckout accepts allItems and resolves cart and scan lookups against allItems', () => {
    const posSrc = readWorkspaceFile('src/components/store/PosCheckout.tsx');
    expect(posSrc).toContain('allItems');
    expect(posSrc).toContain('processPosScan');
  });

  it('[T1-F5-03] StoreModule search filter includes barcode in addition to name and sku', () => {
    const storeSrc = readWorkspaceFile('src/components/store/StoreModule.tsx');
    expect(storeSrc).toMatch(/\.barcode\b/);
  });

  it('[T1-F5-04] scan against allItems adds hidden-category item to cart and completes direct sale', async () => {
    const cats = await db.categories.toArray();
    const foodCat = cats.find((c) => c.name === 'Food')!.id!;
    const devCat = cats.find((c) => c.name === 'Devices')!.id!;

    const foodId = Number(
      await db.inventory.add(
        makeItem({
          id: undefined,
          name: 'Coffee',
          categoryId: foodCat,
          sku: 'FD-COF-01',
          barcode: '480111',
          stock: 10,
          sellingPrice: 280,
          costPrice: 180,
        })
      )
    );
    const devId = Number(
      await db.inventory.add(
        makeItem({
          id: undefined,
          name: 'Power Bank',
          categoryId: devCat,
          sku: 'DV-PWB-02',
          barcode: '480222',
          stock: 5,
          sellingPrice: 990,
          costPrice: 620,
        })
      )
    );

    const allItems = await db.inventory.toArray();
    // Simulate Food category filter active (filteredItems only has Food)
    const filteredItems = allItems.filter((i) => i.categoryId === foodCat);
    expect(filteredItems).toHaveLength(1);

    // Scan Devices item against unfiltered allItems
    let cart: Record<number, number> = { [foodId]: 1 };
    const res = processPosScan(allItems, cart, 'DV-PWB-02');
    expect(res.status).toBe('added');
    expect(res.item?.id).toBe(devId);
    cart = res.nextCart;
    expect(cart).toEqual({ [foodId]: 1, [devId]: 1 });

    const sale = await recordDirectSale(
      Object.entries(cart).map(([id, quantity]) => ({
        itemId: Number(id),
        quantity,
      })),
      'GCash'
    );
    expect(sale.totalRevenue).toBe(1270);
  });

  it('[T1-F5-05] BNPL conversion retains and processes carted items across filtered categories', async () => {
    const cats = await db.categories.toArray();
    const foodId = Number(
      await db.inventory.add(
        makeItem({
          id: undefined,
          categoryId: cats[0].id!,
          sku: 'FD-1',
          sellingPrice: 100,
          costPrice: 60,
          stock: 5,
        })
      )
    );
    const devId = Number(
      await db.inventory.add(
        makeItem({
          id: undefined,
          name: 'Phone',
          categoryId: cats[2].id!,
          sku: 'DV-1',
          sellingPrice: 4000,
          costPrice: 3200,
          stock: 3,
        })
      )
    );

    const allItems = await db.inventory.toArray();
    const r1 = processPosScan(allItems, {}, 'FD-1');
    const r2 = processPosScan(allItems, r1.nextCart, 'DV-1');
    expect(r2.nextCart).toEqual({ [foodId]: 1, [devId]: 1 });

    const bnplItems = Object.entries(r2.nextCart).map(([id, qty]) => {
      const item = allItems.find((i) => i.id === Number(id))!;
      return {
        itemId: item.id!,
        name: item.name,
        sku: item.sku,
        quantity: Number(qty),
        unitCost: item.costPrice,
        unitPrice: item.sellingPrice,
      };
    });

    const loan = await createLoanRecord(
      {
        customerName: 'Mixed BNPL Buyer',
        contactNumber: '09171234567',
        notes: '',
        disbursementMethod: 'Cash',
        disbursementDate: '2026-12-05',
        principal: 4100,
        months: 3,
        interestType: 'flat',
        baseRate: 3,
        markupRate: 3,
        processingFeeType: 'fixed',
        processingFeeValue: 0,
        docStampTax: 0,
      },
      bnplItems
    );

    expect(loan.source).toBe('bnpl');
    expect(loan.bnplItems).toHaveLength(2);
    expect((await db.inventory.get(foodId))?.stock).toBe(4);
    expect((await db.inventory.get(devId))?.stock).toBe(2);
  });

  it('[T2-F5-01] empty allItems catalog handles scan safely as unknown', () => {
    const res = processPosScan([], {}, '480001');
    expect(res).toEqual({
      status: 'unknown',
      code: '480001',
      nextCart: {},
    });
  });

  it('[T2-F5-02] deleted item or stock reduced to 0 returns unknown / out_of_stock without NaN', () => {
    const zeroStock = [makeItem({ id: 10, sku: 'Z-1', stock: 0 })];
    const rZero = processPosScan(zeroStock, {}, 'Z-1');
    expect(rZero.status).toBe('out_of_stock');
    expect(rZero.nextCart).toEqual({});

    const rDeleted = processPosScan([], { 10: 1 }, 'Z-1');
    expect(rDeleted.status).toBe('unknown');
  });

  it('[T2-F5-03] empty filtered grid still resolves valid scans against full allItems', () => {
    const allItems = [makeItem({ id: 4, sku: 'FD-COF-01', stock: 8 })];
    const filteredItems = allItems.filter((i) => i.name.includes('NO_MATCH'));
    expect(filteredItems).toHaveLength(0);

    const res = processPosScan(allItems, {}, 'FD-COF-01');
    expect(res.status).toBe('added');
    expect(res.nextCart).toEqual({ 4: 1 });
  });

  it('[T2-F5-04] out-of-stock item hidden by filter still reports out_of_stock (not unknown)', () => {
    const allItems = [
      makeItem({ id: 5, categoryId: 1, sku: 'FD-ZERO', stock: 0 }),
      makeItem({ id: 6, categoryId: 3, sku: 'DV-OK', stock: 5 }),
    ];
    const res = processPosScan(allItems, {}, 'FD-ZERO');
    expect(res.status).toBe('out_of_stock');
    expect(res.item?.id).toBe(5);
  });

  it('[T2-F5-05] mixed-category cart computes exact totals independent of active filter', () => {
    const allItems = [
      makeItem({ id: 1, categoryId: 1, sku: 'A', sellingPrice: 12.35, stock: 5 }),
      makeItem({ id: 2, categoryId: 2, sku: 'B', sellingPrice: 99.65, stock: 5 }),
    ];
    const r1 = processPosScan(allItems, {}, 'A');
    const r2 = processPosScan(allItems, r1.nextCart, 'B');
    const total = Object.entries(r2.nextCart).reduce((sum, [id, qty]) => {
      const item = allItems.find((i) => i.id === Number(id))!;
      return sum + item.sellingPrice * Number(qty);
    }, 0);
    expect(Number(total.toFixed(2))).toBe(112);
  });
});

describe('F6 (Codes & Code-128B): normalizeCode, generateUniqueSku, findItemByCode, encodeCode128B', () => {
  it('[T1-F6-01] normalizeCode trims surrounding whitespace and normalizes case consistently', () => {
    expect(normalizeCode('  fd-Cof-01  ')).toBe(normalizeCode('FD-COF-01'));
    expect(normalizeCode('  4800016644801 \n')).toBe('4800016644801');
  });

  it('[T1-F6-02] generateUniqueSku generates unique non-"SKU" codes without collisions', () => {
    const existing = new Set(['KV-001', 'KV-002', 'SKU']);
    for (let i = 0; i < 5; i++) {
      const generated = generateUniqueSku(existing, 'KV');
      expect(generated.trim().length).toBeGreaterThan(0);
      expect(generated.toUpperCase()).not.toBe('SKU');
      expect(existing.has(generated)).toBe(false);
      expect(generated.toUpperCase().startsWith('KV')).toBe(true);
      existing.add(generated);
    }
  });

  it('[T1-F6-03] findItemByCode prioritizes barcode match over sku match', () => {
    const itemBySku = makeItem({ id: 1, sku: '12345', barcode: 'OTHER' });
    const itemByBarcode = makeItem({ id: 2, sku: 'X1', barcode: '12345' });

    const found = findItemByCode([itemBySku, itemByBarcode], '12345');
    expect(found?.id).toBe(2);
  });

  it('[T1-F6-04] encodeCode128B produces deterministic Code-128B bar/space geometry', () => {
    const a = encodeCode128B('FD-COF-01');
    const b = encodeCode128B('FD-COF-01');

    expect(a).toEqual(b);
    expect(a.value).toBe('FD-COF-01');
    expect(a.modules.length).toBeGreaterThan(0);
    expect(a.modules.length % 2).toBe(1);
    expect(a.modules.every((w) => w >= 1 && w <= 4)).toBe(true);
    expect(a.modules.reduce((s, w) => s + w, 0)).toBe(a.totalModules);
    // Code-128 stop pattern is 7 modules: [2, 3, 3, 1, 1, 1, 2]
    expect(a.modules.slice(-7)).toEqual([2, 3, 3, 1, 1, 1, 2]);
  });

  it('[T1-F6-05] InventoryManager uses generateUniqueSku (no "SKU" fallback), adds barcode, and exposes Sticker Print trigger', () => {
    const invSrc = readWorkspaceFile(
      'src/components/store/InventoryManager.tsx'
    );
    const storeStickerSrc =
      invSrc + '\n' + readWorkspaceFile('src/components/store/StoreModule.tsx');
    expect(invSrc).toContain('generateUniqueSku');
    expect(invSrc).toContain('barcode');
    expect(storeStickerSrc).toContain('StickerPrintModal');
  });

  it('[T2-F6-01] normalizeCode handles empty and whitespace-only inputs cleanly', () => {
    expect(normalizeCode('')).toBe('');
    expect(normalizeCode('   \t\n  ')).toBe('');
    expect(findItemByCode([makeItem()], '   ')).toBeUndefined();
  });

  it('[T2-F6-02] findItemByCode matches case-insensitively and ignores outer whitespace', () => {
    const item = makeItem({ sku: 'fd-cof-01', barcode: 'AbC-123' });
    expect(findItemByCode([item], '  abc-123  ')?.id).toBe(item.id);
    expect(findItemByCode([item], ' FD-COF-01 ')?.id).toBe(item.id);
  });

  it('[T2-F6-03] generateUniqueSku avoids case-insensitive collisions across existing codes', () => {
    const existing = ['KV-001', 'kv-002', 'Kv-003', 'sku'];
    const next = generateUniqueSku(existing, 'KV');
    const normalizedExisting = existing.map((c) => normalizeCode(c));
    expect(normalizedExisting).not.toContain(normalizeCode(next));
    expect(next.toUpperCase()).not.toBe('SKU');
  });

  it('[T2-F6-04] encodeCode128B supports special printable ASCII payloads deterministically', () => {
    for (const payload of ['KV-01 / $2.50_@#!', '0', '~']) {
      const encoded = encodeCode128B(payload);
      expect(encoded.value).toBe(payload);
      expect(encoded.modules.every((w) => w >= 1 && w <= 4)).toBe(true);
      expect(encoded.modules.reduce((s, w) => s + w, 0)).toBe(
        encoded.totalModules
      );
    }
  });

  it('[T2-F6-05] encodeCode128B rejects empty, non-ASCII, or control characters cleanly', () => {
    expect(() => encodeCode128B('')).toThrow();
    expect(() => encodeCode128B('₱100')).toThrow();
    expect(() => encodeCode128B('AB\nCD')).toThrow();
  });

  it('[T2-F6-06] findItemByCode ignores items with blank/undefined barcode on empty scan', () => {
    const items = [makeItem({ barcode: '' }), makeItem({ id: 2, barcode: undefined })];
    expect(findItemByCode(items, '')).toBeUndefined();
    expect(findItemByCode(items, '   ')).toBeUndefined();
  });
});

describe('F7: Multi-input POS scanner', () => {
  it('[T1-F7-01] processPosScan adds matched item to cart immutably', () => {
    const item = makeItem({ id: 7, sku: 'KV-007', stock: 5 });
    const cart: Record<number, number> = {};
    const res = processPosScan([item], cart, 'KV-007');

    expect(res).toEqual({
      status: 'added',
      code: normalizeCode('KV-007'),
      item,
      nextCart: { 7: 1 },
    });
    expect(cart).toEqual({});
  });

  it('[T1-F7-02] createKeyboardWedgeTracker emits full scan code on rapid keystrokes + Enter', () => {
    const tracker = createKeyboardWedgeTracker({
      maxIntervalMs: 50,
      minLength: 3,
    });
    const chars = 'FD-COF-01'.split('');
    let t = 1000;
    for (const ch of chars) {
      expect(tracker.feed(ch, t, false).completedCode).toBeNull();
      t += 15;
    }
    expect(tracker.feed('Enter', t, false).completedCode).toBe('FD-COF-01');
  });

  it('[T1-F7-03] CameraScannerModal implements BarcodeDetector + @zxing/browser fallback and media track cleanup', () => {
    const camSrc = readWorkspaceFile(
      'src/components/store/CameraScannerModal.tsx'
    );
    expect(camSrc).toContain('getUserMedia');
    expect(camSrc).toContain('BarcodeDetector');
    expect(camSrc).toContain('@zxing/browser');
    expect(camSrc).toMatch(/\.stop\(/);
  });

  it('[T1-F7-04] PosCheckout integrates manual input, keyboard-wedge tracker, and CameraScannerModal', () => {
    const posSrc = readWorkspaceFile('src/components/store/PosCheckout.tsx');
    expect(posSrc).toContain('createKeyboardWedgeTracker');
    expect(posSrc).toContain('CameraScannerModal');
    expect(posSrc).toContain('processPosScan');
  });

  it('[T1-F7-05] processPosScan resolves barcode and SKU identically for the same item', () => {
    const item = makeItem({ id: 3, sku: 'FD-COF-01', barcode: '480111222333' });
    const byBarcode = processPosScan([item], {}, '480111222333');
    const bySku = processPosScan([item], {}, 'FD-COF-01');
    expect(byBarcode.status).toBe('added');
    expect(bySku.status).toBe('added');
    expect(byBarcode.nextCart).toEqual({ 3: 1 });
    expect(bySku.nextCart).toEqual({ 3: 1 });
  });

  it('[T1-F7-06] createKeyboardWedgeTracker.reset() discards partial buffered input', () => {
    const tracker = createKeyboardWedgeTracker({
      maxIntervalMs: 50,
      minLength: 3,
    });
    tracker.feed('A', 100);
    tracker.feed('B', 110);
    tracker.reset();
    tracker.feed('C', 120);
    tracker.feed('D', 130);
    expect(tracker.feed('Enter', 140).completedCode).toBeNull();
  });

  it('[T2-F7-01] empty or whitespace scan returns status: "empty" without mutating cart', () => {
    const cart = { 1: 2 };
    expect(processPosScan([makeItem()], cart, '')).toEqual({
      status: 'empty',
      code: '',
      nextCart: cart,
    });
    expect(processPosScan([makeItem()], cart, '   \t  ')).toEqual({
      status: 'empty',
      code: '',
      nextCart: cart,
    });
  });

  it('[T2-F7-02] slow human typing exceeding maxIntervalMs does not emit wedge scan', () => {
    const tracker = createKeyboardWedgeTracker({
      maxIntervalMs: 50,
      minLength: 3,
    });
    expect(tracker.feed('A', 0).completedCode).toBeNull();
    expect(tracker.feed('B', 200).completedCode).toBeNull();
    expect(tracker.feed('C', 400).completedCode).toBeNull();
    expect(tracker.feed('Enter', 600).completedCode).toBeNull();
  });

  it('[T2-F7-03] short key sequences below minLength are ignored by wedge tracker', () => {
    const tracker = createKeyboardWedgeTracker({
      maxIntervalMs: 50,
      minLength: 3,
    });
    expect(tracker.feed('A', 0).completedCode).toBeNull();
    expect(tracker.feed('B', 10).completedCode).toBeNull();
    expect(tracker.feed('Enter', 20).completedCode).toBeNull();
  });

  it('[T2-F7-04] modified keystrokes (Ctrl/Alt/Meta) abort wedge buffer', () => {
    const tracker = createKeyboardWedgeTracker({
      maxIntervalMs: 50,
      minLength: 3,
    });
    tracker.feed('1', 0, false);
    tracker.feed('2', 10, false);
    expect(tracker.feed('c', 20, true).completedCode).toBeNull();
    tracker.feed('3', 30, false);
    expect(tracker.feed('Enter', 40, false).completedCode).toBeNull();
  });

  it('[T2-F7-05] PosCheckout global wedge listener ignores events originating inside INPUT/TEXTAREA/SELECT', () => {
    const scannerCombined = readPosAndScanner();
    expect(scannerCombined).toMatch(/INPUT/);
    expect(scannerCombined).toMatch(/TEXTAREA/);
  });

  it('[T2-F7-06] CameraScannerModal handles camera permission denial / error cleanly', () => {
    const camSrc = readWorkspaceFile(
      'src/components/store/CameraScannerModal.tsx'
    );
    expect(camSrc).toMatch(/catch\s*\(/);
    expect(camSrc).toMatch(/error/i);
  });
});

describe('F8: Repeat scan & feedback', () => {
  it('[T1-F8-01] repeat scan increments carted quantity deterministically', () => {
    const item = makeItem({ id: 1, sku: 'FD-COF-01', stock: 18 });
    const r1 = processPosScan([item], {}, 'FD-COF-01');
    const r2 = processPosScan([item], r1.nextCart, 'FD-COF-01');
    const r3 = processPosScan([item], r2.nextCart, 'FD-COF-01');

    expect(r1.status).toBe('added');
    expect(r2.status).toBe('incremented');
    expect(r3.status).toBe('incremented');
    expect(r3.nextCart[1]).toBe(3);
  });

  it('[T1-F8-02] repeat scan caps at item.stock with status: "stock_limit"', () => {
    const item = makeItem({ id: 2, sku: 'CAP-1', stock: 2 });
    const res = processPosScan([item], { 2: 2 }, 'CAP-1');
    expect(res.status).toBe('stock_limit');
    expect(res.nextCart[2]).toBe(2);
  });

  it('[T1-F8-03] scanning 0-stock item returns status: "out_of_stock" and leaves cart unchanged', () => {
    const item = makeItem({ id: 3, sku: 'ZERO-1', stock: 0 });
    const res = processPosScan([item], { 99: 1 }, 'ZERO-1');
    expect(res.status).toBe('out_of_stock');
    expect(res.nextCart).toEqual({ 99: 1 });
  });

  it('[T1-F8-04] PosCheckout triggers Web Audio beep and navigator.vibrate haptic feedback on scan', () => {
    const scannerCombined = readPosAndScanner();
    expect(scannerCombined).toMatch(/AudioContext/);
    expect(scannerCombined).toMatch(/vibrate/);
  });

  it('[T1-F8-05] AndroidManifest.xml declares android.permission.VIBRATE', () => {
    const manifest = readWorkspaceFile(
      'android/app/src/main/AndroidManifest.xml'
    );
    expect(manifest).toContain('android.permission.VIBRATE');
  });

  it('[T2-F8-01] stock = 1 boundary: first scan adds 1, second scan hits stock_limit', () => {
    const item = makeItem({ id: 4, sku: 'ONE-1', stock: 1 });
    const s1 = processPosScan([item], {}, 'ONE-1');
    expect(s1.status).toBe('added');
    expect(s1.nextCart[4]).toBe(1);

    const s2 = processPosScan([item], s1.nextCart, 'ONE-1');
    expect(s2.status).toBe('stock_limit');
    expect(s2.nextCart[4]).toBe(1);
  });

  it('[T2-F8-02] distinguishes out_of_stock (stock=0) from stock_limit (stock=1 maxed)', () => {
    const a = makeItem({ id: 10, sku: 'A', stock: 0 });
    const b = makeItem({ id: 11, sku: 'B', stock: 1 });
    expect(processPosScan([a, b], { 11: 1 }, 'A').status).toBe('out_of_stock');
    expect(processPosScan([a, b], { 11: 1 }, 'B').status).toBe('stock_limit');
  });

  it('[T2-F8-03] PosCheckout guards AudioContext and navigator.vibrate for restricted environments', () => {
    const scannerCombined = readPosAndScanner();
    expect(scannerCombined).toMatch(
      /typeof\s+AudioContext|window\.AudioContext|AudioContext/
    );
    expect(scannerCombined).toMatch(/navigator\??\.vibrate/);
  });

  it('[T2-F8-04] mixed manual cart addition + repeat barcode scan accumulates up to stock', () => {
    const item = makeItem({ id: 5, sku: 'MIX-1', stock: 3 });
    const s1 = processPosScan([item], { 5: 1 }, 'MIX-1');
    expect(s1.status).toBe('incremented');
    expect(s1.nextCart[5]).toBe(2);

    const s2 = processPosScan([item], s1.nextCart, 'MIX-1');
    expect(s2.nextCart[5]).toBe(3);

    const s3 = processPosScan([item], s2.nextCart, 'MIX-1');
    expect(s3.status).toBe('stock_limit');
    expect(s3.nextCart[5]).toBe(3);
  });

  it('[T2-F8-05] corrupted negative stock (stock: -2) is rejected as out_of_stock', () => {
    const item = makeItem({ id: 6, sku: 'NEG-1', stock: -2 });
    const res = processPosScan([item], {}, 'NEG-1');
    expect(res.status).toBe('out_of_stock');
    expect(res.nextCart).toEqual({});
  });
});

describe('F9: Unknown code flow (Quick-Create / Assign)', () => {
  beforeEach(async () => {
    await resetDatabase();
    await ensureDefaultCategories();
  });

  it('[T1-F9-01] unknown code returns status: "unknown" with normalized code and unmodified cart', () => {
    const cart = { 1: 2 };
    const res = processPosScan([makeItem()], cart, '999888777666');
    expect(res).toEqual({
      status: 'unknown',
      code: '999888777666',
      nextCart: cart,
    });
  });

  it('[T1-F9-02] PosCheckout wires unknown scan resolution to QuickProductModal', () => {
    const posSrc = readWorkspaceFile('src/components/store/PosCheckout.tsx');
    expect(posSrc).toContain('QuickProductModal');
    expect(posSrc).toContain("'unknown'");
  });

  it('[T1-F9-03] Quick-Create DB persistence + immediate scan adds new product to cart', async () => {
    const catId = (await db.categories.toArray())[0].id!;
    const existing = (await db.inventory.toArray()).map((i) => i.sku);
    const sku = generateUniqueSku(existing, 'KV');

    const newId = Number(
      await db.inventory.add({
        name: 'Cup Noodles',
        categoryId: catId,
        sku,
        barcode: '999888777666',
        costPrice: 22,
        sellingPrice: 35,
        stock: 12,
        lowStockThreshold: 3,
        updatedAt: '2026-12-05T00:00:00.000Z',
      })
    );

    const items = await db.inventory.toArray();
    const scanRes = processPosScan(items, {}, '999888777666');
    expect(scanRes.status).toBe('added');
    expect(scanRes.item?.id).toBe(newId);
    expect(scanRes.nextCart).toEqual({ [newId]: 1 });
  });

  it('[T1-F9-04] Assign-to-Existing links unknown barcode to existing product for subsequent scans', async () => {
    const catId = (await db.categories.toArray())[0].id!;
    const existingId = Number(
      await db.inventory.add({
        name: 'Brewed Coffee',
        categoryId: catId,
        sku: 'FD-COF-01',
        costPrice: 180,
        sellingPrice: 280,
        stock: 8,
        lowStockThreshold: 3,
        updatedAt: '2026-12-05T00:00:00.000Z',
      })
    );

    await db.inventory.update(existingId, { barcode: '480000111222' });

    const items = await db.inventory.toArray();
    const res = processPosScan(items, {}, '480000111222');
    expect(res.status).toBe('added');
    expect(res.item?.id).toBe(existingId);
    expect(res.nextCart).toEqual({ [existingId]: 1 });
  });

  it('[T1-F9-05] QuickProductModal supports Quick-Create, Assign-to-Existing, add-to-cart toggle, and cancel', () => {
    const modalSrc = readWorkspaceFile(
      'src/components/store/QuickProductModal.tsx'
    );
    expect(modalSrc).toContain('generateUniqueSku');
    expect(modalSrc).toMatch(/Assign/i);
    expect(modalSrc).toMatch(/add.*cart|include.*sale|cart/i);
    expect(modalSrc).toContain('onClose');
  });

  it('[T2-F9-01] unknown code with outer whitespace yields trimmed normalized code', () => {
    const res = processPosScan([makeItem()], {}, '  unknown-123  ');
    expect(res.status).toBe('unknown');
    expect(['unknown-123', normalizeCode('unknown-123')]).toContain(res.code);
  });

  it('[T2-F9-02] Quick-Create with stock: 0 saves to DB while processPosScan refuses cart add', async () => {
    const catId = (await db.categories.toArray())[0].id!;
    await db.inventory.add({
      name: 'Preorder Item',
      categoryId: catId,
      sku: 'PRE-01',
      barcode: '777000111',
      costPrice: 50,
      sellingPrice: 100,
      stock: 0,
      lowStockThreshold: 1,
      updatedAt: '2026-12-05T00:00:00.000Z',
    });

    const items = await db.inventory.toArray();
    const res = processPosScan(items, {}, '777000111');
    expect(res.status).toBe('out_of_stock');
    expect(res.nextCart).toEqual({});
  });

  it('[T2-F9-03] QuickProductModal guards Cost Price behind isAdminMode in Safe Mode', () => {
    const modalSrc = readWorkspaceFile(
      'src/components/store/QuickProductModal.tsx'
    );
    expect(modalSrc).toContain('isAdminMode');
    expect(modalSrc).toContain('costPrice');
  });

  it('[T2-F9-04] QuickProductModal handles empty inventory gracefully when Assign-to-Existing has 0 items', () => {
    const modalSrc = readWorkspaceFile(
      'src/components/store/QuickProductModal.tsx'
    );
    expect(modalSrc).toMatch(/!\s*[\w.?]+\.length|\.length\s*(?:[=!<>]=?)/);
  });

  it('[T2-F9-05] cancelling unknown code flow leaves DB inventory and cart untouched', async () => {
    const initialCart = { 1: 1 };
    const beforeCount = await db.inventory.count();
    const res = processPosScan([], initialCart, 'UNKNOWN-CANCEL');
    expect(res.status).toBe('unknown');
    expect(res.nextCart).toEqual(initialCart);
    expect(await db.inventory.count()).toBe(beforeCount);
  });
});
