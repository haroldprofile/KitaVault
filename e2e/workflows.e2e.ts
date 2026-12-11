import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearSampleData,
  createLoanRecord,
  db,
  ensureInventoryCodes,
  exportDatabaseJson,
  importDatabaseJson,
  initializeDatabase,
  loadSampleData,
  recordDirectSale,
} from '../src/db/database';
import type { ActiveModule } from '../src/types';
import {
  encodeCode128B,
  findItemByCode,
  generateUniqueSku,
} from '../src/utils/barcode';
import {
  buildLabelSheetPages,
  generateLabelSheetPdfBytes,
} from '../src/utils/labelSheet';
import { buildNavItems, type NavHandlers } from '../src/utils/navigation';
import {
  createKeyboardWedgeTracker,
  processPosScan,
} from '../src/utils/scanner';
import { decodePdf, readWorkspaceFile, resetDatabase } from './setup';

function feedWedgeString(
  tracker: ReturnType<typeof createKeyboardWedgeTracker>,
  code: string,
  startMs = 1000
): string | null {
  let t = startMs;
  for (const ch of code) {
    expect(tracker.feed(ch, t, false).completedCode).toBeNull();
    t += 12;
  }
  return tracker.feed('Enter', t, false).completedCode;
}

function makeNavHandlers(): NavHandlers {
  return {
    loanTab: 'dashboard',
    storeTab: 'pos',
    expensesTab: 'dashboard',
    myPaymentsTab: 'dashboard',
    hasPendingBnpl: false,
    onGoHub: vi.fn(),
    onOpenModule: vi.fn(),
    onSelectLoanTab: vi.fn(),
    onSelectStoreTab: vi.fn(),
    onSelectExpensesTab: vi.fn(),
    onSelectMyPaymentsTab: vi.fn(),
  };
}

describe('Tier 3: Cross-feature pairwise combinations', () => {
  beforeEach(async () => {
    await resetDatabase();
    await initializeDatabase();
  });

  it('[T3-01] (F1 <-> F2) clean startup -> Load Sample -> Clear Sample -> reload stays clean', async () => {
    expect(await db.inventory.count()).toBe(0);
    expect(await db.categories.count()).toBe(4);

    await loadSampleData();
    expect(await db.inventory.count()).toBe(6);
    expect(await db.loans.count()).toBe(2);

    await clearSampleData();
    expect(await db.inventory.count()).toBe(0);
    expect(await db.loans.count()).toBe(0);

    await initializeDatabase();
    expect(await db.inventory.count()).toBe(0);
    expect(await db.categories.count()).toBe(4);
  });

  it('[T3-02] (F2 <-> F6) sample data + user blank-SKU item -> ensureInventoryCodes -> clearSampleData preserves user item', async () => {
    await loadSampleData();
    const catId = (await db.categories.toArray())[0].id!;
    const userId = Number(
      await db.inventory.add({
        name: 'User Blank SKU',
        categoryId: catId,
        sku: '',
        costPrice: 10,
        sellingPrice: 20,
        stock: 5,
        lowStockThreshold: 1,
        updatedAt: '2026-12-05T00:00:00.000Z',
      })
    );

    expect(await ensureInventoryCodes()).toBe(1);
    const assigned = await db.inventory.get(userId);
    expect(assigned?.sku.trim().length).toBeGreaterThan(0);
    expect(assigned?.sku.toUpperCase()).not.toBe('SKU');

    await clearSampleData();
    const remaining = await db.inventory.toArray();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe(userId);
  });

  it('[T3-03] (F3 <-> F4) unified Hub nav index-0 invariant holds across all module transitions', () => {
    const appSrc = readWorkspaceFile('src/App.tsx');
    const shellSrc = readWorkspaceFile('src/components/layout/AppShell.tsx');
    expect(appSrc).toContain('key={activeModule} className="animate-module-enter"');
    expect(shellSrc).not.toContain('Switch Module');

    const cycle: ActiveModule[] = [
      'hub',
      'store',
      'loan',
      'expenses',
      'settings',
      'hub',
    ];
    for (const mod of cycle) {
      const items = buildNavItems(mod, false, makeNavHandlers());
      expect(items[0]).toMatchObject({
        id: 'hub',
        label: 'Hub',
        icon: 'home',
        active: mod === 'hub',
      });
    }
  });

  it('[T3-04] (F5 <-> F7 <-> F8) active category filter + multi-input repeat scan + stock cap', async () => {
    await loadSampleData();
    const allItems = await db.inventory.toArray();
    const foodCat = (await db.categories.toArray()).find(
      (c) => c.name === 'Food'
    )!.id!;
    const filteredToFood = allItems.filter((i) => i.categoryId === foodCat);
    expect(filteredToFood.some((i) => i.sku === 'DV-PWB-02')).toBe(false);

    const tracker = createKeyboardWedgeTracker({
      maxIntervalMs: 50,
      minLength: 3,
    });
    const wedgeCode = feedWedgeString(tracker, 'DV-PWB-02')!;

    const s1 = processPosScan(allItems, {}, wedgeCode);
    const s2 = processPosScan(allItems, s1.nextCart, 'DV-PWB-02');
    const s3 = processPosScan(allItems, s2.nextCart, 'DV-PWB-02');

    expect(s1.status).toBe('added');
    expect(s2.status).toBe('incremented');
    expect(s3.status).toBe('incremented');
    const pwbId = s3.item!.id!;
    expect(s3.nextCart[pwbId]).toBe(3);

    // Exhaust up to stock=11 and verify stock_limit
    let cart = s3.nextCart;
    for (let i = 3; i < s3.item!.stock; i++) {
      cart = processPosScan(allItems, cart, 'DV-PWB-02').nextCart;
    }
    const capped = processPosScan(allItems, cart, 'DV-PWB-02');
    expect(capped.status).toBe('stock_limit');
    expect(capped.nextCart[pwbId]).toBe(11);
  });

  it('[T3-05] (F6 <-> F9 <-> F8) unknown barcode -> Quick-Create with auto-SKU -> repeat scan cap', async () => {
    const unknownScan = processPosScan([], {}, '480999000111');
    expect(unknownScan.status).toBe('unknown');

    const catId = (await db.categories.toArray())[0].id!;
    const newSku = generateUniqueSku([], 'KV');
    const newId = Number(
      await db.inventory.add({
        name: 'Quick-Created Snack',
        categoryId: catId,
        sku: newSku,
        barcode: unknownScan.code,
        costPrice: 30,
        sellingPrice: 50,
        stock: 2,
        lowStockThreshold: 1,
        updatedAt: '2026-12-05T00:00:00.000Z',
      })
    );

    const items = await db.inventory.toArray();
    const r1 = processPosScan(items, {}, '480999000111');
    const r2 = processPosScan(items, r1.nextCart, '480999000111');
    const r3 = processPosScan(items, r2.nextCart, '480999000111');

    expect(r1.status).toBe('added');
    expect(r2.status).toBe('incremented');
    expect(r3.status).toBe('stock_limit');
    expect(r3.nextCart[newId]).toBe(2);
  });

  it('[T3-06] (F6 <-> F10 <-> F11 <-> F12) auto-SKU -> 35-label sheet -> price toggle -> A4 & Letter PDF', () => {
    const sku = generateUniqueSku(['KV-001'], 'KV');
    const item = {
      id: 1,
      name: 'Auto-Labeled Tea',
      categoryId: 1,
      sku,
      costPrice: 15,
      sellingPrice: 25,
      stock: 40,
      lowStockThreshold: 5,
      updatedAt: '2026-12-05T00:00:00.000Z',
    };

    const a4NoPrice = buildLabelSheetPages([{ item, quantity: 35 }], {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: false,
    });
    const letterWithPrice = buildLabelSheetPages([{ item, quantity: 35 }], {
      paperSize: 'letter',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: true,
    });

    expect(a4NoPrice.totalLabels).toBe(35);
    expect(a4NoPrice.cutBorder).toBe(true);
    expect(a4NoPrice.pages[0][0].barcodeModules).toEqual(encodeCode128B(sku));
    expect(a4NoPrice.pages[0][0].priceText || '').toBe('');
    expect(letterWithPrice.pages[0][0].priceText).toMatch(/25\.00/);

    const pdfA4 = decodePdf(generateLabelSheetPdfBytes(a4NoPrice));
    const pdfLetter = decodePdf(generateLabelSheetPdfBytes(letterWithPrice));
    expect(pdfA4.raw.startsWith('%PDF-')).toBe(true);
    expect(pdfLetter.raw.startsWith('%PDF-')).toBe(true);
    expect(pdfA4.content).not.toContain('25.00');
    expect(pdfA4.content).toContain('Auto-Labeled Tea');
    expect(pdfA4.content).toContain(sku);
    expect(pdfLetter.content).toContain('25.00');
    expect(pdfLetter.content).toContain('Auto-Labeled Tea');
    expect(pdfLetter.content).toContain(sku);
  });

  it('[T3-07] (F2 <-> F5 <-> F1) Load Sample -> user sale on real item -> Clear Sample preserves real sale & stockLog', async () => {
    await loadSampleData();
    const catId = (await db.categories.toArray())[0].id!;
    const realId = Number(
      await db.inventory.add({
        name: 'Real Owner Honey',
        categoryId: catId,
        sku: 'REAL-HNY',
        barcode: '480555666777',
        costPrice: 120,
        sellingPrice: 200,
        stock: 6,
        lowStockThreshold: 2,
        updatedAt: '2026-12-05T00:00:00.000Z',
      })
    );

    const allItems = await db.inventory.toArray();
    const scan = processPosScan(allItems, {}, '480555666777');
    await recordDirectSale([{ itemId: realId, quantity: scan.nextCart[realId] }], 'Cash');

    await clearSampleData();

    const sales = await db.sales.toArray();
    const logs = await db.stockLogs.toArray();
    const inv = await db.inventory.toArray();
    expect(inv).toHaveLength(1);
    expect(inv[0].stock).toBe(5);
    expect(sales).toHaveLength(1);
    expect(logs).toHaveLength(1);
  });

  it('[T3-08] (F3 <-> F8 <-> F9) Safe Mode vs Admin Mode nav gating and QuickProductModal cost visibility', () => {
    const safeNav = buildNavItems('mypayments', false, makeNavHandlers());
    const adminHubNav = buildNavItems('hub', true, makeNavHandlers());
    const adminMpNav = buildNavItems('mypayments', true, makeNavHandlers());
    expect(safeNav.map((i) => i.id)).toEqual(['hub', 'loan', 'store', 'expenses']);
    expect(adminHubNav.map((i) => i.id)).toEqual([
      'hub',
      'loan',
      'store',
      'expenses',
      'mypayments',
    ]);
    expect(adminMpNav.map((i) => i.id)).toEqual([
      'hub',
      'mp-dash',
      'mp-loans',
      'mp-notes',
    ]);
    expect(adminMpNav[0].id).toBe('hub');

    const quickSrc = readWorkspaceFile('src/components/store/QuickProductModal.tsx');
    expect(quickSrc).toContain('isAdminMode');
    expect(quickSrc).toContain('costPrice');
  });

  it('[T3-09] (F4 <-> F7) module transition unmounts PosCheckout and cleans up keyboard-wedge listener', () => {
    const appSrc = readWorkspaceFile('src/App.tsx');
    const posAndScannerSrc =
      readWorkspaceFile('src/components/store/PosCheckout.tsx') +
      '\n' +
      readWorkspaceFile('src/utils/scanner.ts');
    expect(appSrc).toContain('key={activeModule}');
    expect(posAndScannerSrc).toContain('removeEventListener');

    const tracker = createKeyboardWedgeTracker({ maxIntervalMs: 50, minLength: 3 });
    tracker.feed('4', 10);
    tracker.feed('8', 20);
    tracker.reset();
    expect(tracker.feed('Enter', 30).completedCode).toBeNull();
  });

  it('[T3-10] (F7 <-> F8 <-> Store-BNPL) scanned POS cart converts to BNPL loan and decrements stock', async () => {
    await loadSampleData();
    const allItems = await db.inventory.toArray();
    const r1 = processPosScan(allItems, {}, 'DV-PHN-01');
    const r2 = processPosScan(allItems, r1.nextCart, 'DV-PWB-02');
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
        customerName: 'BNPL Scan Buyer',
        contactNumber: '09171112233',
        notes: '',
        disbursementMethod: 'Cash',
        disbursementDate: '2026-12-05',
        principal: 5490,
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
    const phone = (await db.inventory.toArray()).find(
      (i) => i.sku === 'DV-PHN-01'
    )!;
    expect(phone.stock).toBe(3);
  });

  it('[T3-11] (F6 <-> Backup) JSON export/import preserves barcode and auto-SKU for POS scanning', async () => {
    const catId = (await db.categories.toArray())[0].id!;
    const sku = generateUniqueSku([], 'KV');
    await db.inventory.add({
      name: 'Backup Product',
      categoryId: catId,
      sku,
      barcode: '480777111222',
      costPrice: 40,
      sellingPrice: 65,
      stock: 10,
      lowStockThreshold: 2,
      updatedAt: '2026-12-05T00:00:00.000Z',
    });

    const backup = await exportDatabaseJson();
    await resetDatabase();
    await importDatabaseJson(backup);

    const restored = await db.inventory.toArray();
    const found = findItemByCode(restored, '480777111222');
    expect(found?.sku).toBe(sku);
    expect(processPosScan(restored, {}, '480777111222').status).toBe('added');
  });

  it('[T3-12] (F10 <-> F11 <-> F12 + Reduced Motion) print CSS, reduced motion, and PDF output stay aligned', () => {
    const css = readWorkspaceFile('src/index.css');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('@media print');
    expect(css).toContain('@page');

    const modalSrc = readWorkspaceFile(
      'src/components/store/StickerPrintModal.tsx'
    );
    expect(modalSrc).not.toContain('oklch(');

    const layout = buildLabelSheetPages(
      [
        {
          item: {
            id: 1,
            name: 'Print Ready Item',
            categoryId: 1,
            sku: 'PR-01',
            costPrice: 10,
            sellingPrice: 20,
            stock: 5,
            lowStockThreshold: 1,
            updatedAt: '2026-12-05T00:00:00.000Z',
          },
          quantity: 4,
        },
      ],
      {
        paperSize: 'a4',
        stickerSize: { widthMm: 50, heightMm: 25 },
        showPrice: true,
      }
    );
    const { raw } = decodePdf(generateLabelSheetPdfBytes(layout));
    expect(raw.startsWith('%PDF-')).toBe(true);
  });

  it('[T3-13] (F7 Multi-Input) sequential wedge + manual scans accumulate single unified cart', () => {
    const items = [
      {
        id: 1,
        name: 'Item A',
        categoryId: 1,
        sku: 'SKU-A',
        barcode: '4800001',
        costPrice: 10,
        sellingPrice: 20,
        stock: 5,
        lowStockThreshold: 1,
        updatedAt: '2026-12-05T00:00:00.000Z',
      },
      {
        id: 2,
        name: 'Item B',
        categoryId: 1,
        sku: 'SKU-B',
        barcode: '4800002',
        costPrice: 15,
        sellingPrice: 30,
        stock: 5,
        lowStockThreshold: 1,
        updatedAt: '2026-12-05T00:00:00.000Z',
      },
    ];

    const tracker = createKeyboardWedgeTracker({ maxIntervalMs: 50, minLength: 3 });
    const scan1 = processPosScan(items, {}, '4800001'); // e.g. camera decoded
    const wedgeB = feedWedgeString(tracker, '4800002')!;
    const scan2 = processPosScan(items, scan1.nextCart, wedgeB); // wedge decoded
    const scan3 = processPosScan(items, scan2.nextCart, 'SKU-A'); // manual SKU

    expect(scan3.status).toBe('incremented');
    expect(scan3.nextCart).toEqual({ 1: 2, 2: 1 });
  });

  it('[T3-14] (F9 Assign-to-Existing <-> F10 Sticker) assigned barcode becomes primary barcode on sticker label', async () => {
    const catId = (await db.categories.toArray())[0].id!;
    const id = Number(
      await db.inventory.add({
        name: 'Chili Garlic Jar',
        categoryId: catId,
        sku: 'FD-CHG-02',
        costPrice: 95,
        sellingPrice: 155,
        stock: 5,
        lowStockThreshold: 2,
        updatedAt: '2026-12-05T00:00:00.000Z',
      })
    );

    await db.inventory.update(id, { barcode: '480777888999' });
    const updatedItem = (await db.inventory.get(id))!;

    const layout = buildLabelSheetPages([{ item: updatedItem, quantity: 1 }], {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: true,
    });
    expect(layout.pages[0][0].code).toBe('480777888999');
    expect(layout.pages[0][0].sku).toBe('FD-CHG-02');
    expect(layout.pages[0][0].barcodeModules).toEqual(
      encodeCode128B('480777888999')
    );
  });
});

describe('Tier 4: Real-world retail & operational workflows', () => {
  beforeEach(async () => {
    await resetDatabase();
    await initializeDatabase();
  });

  it('[T4-01] Greenfield Sari-Sari Store onboarding & Short (Letter) 35-label PDF generation', async () => {
    expect(await db.inventory.count()).toBe(0);
    expect(await db.loans.count()).toBe(0);
    expect(await db.expenses.count()).toBe(0);

    const navOnHub = buildNavItems('hub', false, makeNavHandlers());
    expect(navOnHub[0]).toMatchObject({ id: 'hub', label: 'Hub', active: true });

    const cats = await db.categories.toArray();
    const foodCat = cats.find((c) => c.name === 'Food')!.id!;
    const genCat = cats.find((c) => c.name === 'General')!.id!;
    const now = '2026-12-05T00:00:00.000Z';

    const sku1 = generateUniqueSku([], 'KV');
    const id1 = Number(
      await db.inventory.add({
        name: 'Canned Sardines',
        categoryId: foodCat,
        sku: sku1,
        costPrice: 22,
        sellingPrice: 28,
        stock: 24,
        lowStockThreshold: 5,
        updatedAt: now,
      })
    );
    const id2 = Number(
      await db.inventory.add({
        name: '3-in-1 Coffee',
        categoryId: foodCat,
        sku: 'COF-31',
        barcode: '4800194112233',
        costPrice: 9,
        sellingPrice: 12,
        stock: 50,
        lowStockThreshold: 10,
        updatedAt: now,
      })
    );
    const sku3 = generateUniqueSku([sku1, 'COF-31', '4800194112233'], 'KV');
    const id3 = Number(
      await db.inventory.add({
        name: 'Dishwashing Liquid',
        categoryId: genCat,
        sku: sku3,
        costPrice: 32,
        sellingPrice: 45,
        stock: 15,
        lowStockThreshold: 3,
        updatedAt: now,
      })
    );

    const items = await db.inventory.toArray();
    expect(items).toHaveLength(3);
    expect(new Set(items.map((i) => i.sku)).size).toBe(3);

    const layout = buildLabelSheetPages(
      [
        { item: items.find((i) => i.id === id1)!, quantity: 10 },
        { item: items.find((i) => i.id === id2)!, quantity: 20 },
        { item: items.find((i) => i.id === id3)!, quantity: 5 },
      ],
      {
        paperSize: 'letter',
        stickerSize: { widthMm: 50, heightMm: 25 },
        marginMm: 10,
        gapMm: 2,
        showPrice: true,
        showCutBorder: true,
      }
    );

    expect(layout.totalLabels).toBe(35);
    expect(layout.pageWidthMm).toBe(215.9);
    expect(layout.pageHeightMm).toBe(279.4);
    expect(layout.cutBorder).toBe(true);
    expect(layout.pages.length).toBeGreaterThan(1);

    const pdfBytes = generateLabelSheetPdfBytes(layout);
    const { raw, content } = decodePdf(pdfBytes);
    expect(raw.startsWith('%PDF-')).toBe(true);
    expect(content).toContain('28.00');
    expect(content).toContain('Canned Sardines');
    expect(content).toContain(sku1);
  });

  it('[T4-02] Busy counter POS checkout with multi-input scanning, active filter, and stock cap', async () => {
    const cats = await db.categories.toArray();
    const foodId = Number(
      await db.inventory.add({
        name: 'Snacks Pack',
        categoryId: cats.find((c) => c.name === 'Food')!.id!,
        sku: 'FD-SNK-1',
        barcode: '48001',
        costPrice: 35,
        sellingPrice: 50,
        stock: 5,
        lowStockThreshold: 2,
        updatedAt: '2026-12-05T00:00:00.000Z',
      })
    );
    const devId = Number(
      await db.inventory.add({
        name: 'USB Cable',
        categoryId: cats.find((c) => c.name === 'Devices')!.id!,
        sku: 'DV-01',
        costPrice: 300,
        sellingPrice: 500,
        stock: 2,
        lowStockThreshold: 1,
        updatedAt: '2026-12-05T00:00:00.000Z',
      })
    );

    const allItems = await db.inventory.toArray();
    const tracker = createKeyboardWedgeTracker({ maxIntervalMs: 50, minLength: 3 });

    let cart: Record<number, number> = {};
    cart = processPosScan(allItems, cart, feedWedgeString(tracker, '48001')!).nextCart;
    cart = processPosScan(allItems, cart, feedWedgeString(tracker, '48001')!).nextCart;
    cart = processPosScan(allItems, cart, feedWedgeString(tracker, 'DV-01')!).nextCart;
    cart = processPosScan(allItems, cart, 'DV-01').nextCart;
    const capped = processPosScan(allItems, cart, 'DV-01');
    expect(capped.status).toBe('stock_limit');
    cart = capped.nextCart;
    expect(cart).toEqual({ [foodId]: 2, [devId]: 2 });

    const sale = await recordDirectSale(
      [
        { itemId: foodId, quantity: cart[foodId] },
        { itemId: devId, quantity: cart[devId] },
      ],
      'GCash'
    );
    expect(sale.totalRevenue).toBe(1100);
    expect((await db.inventory.get(foodId))?.stock).toBe(3);
    expect((await db.inventory.get(devId))?.stock).toBe(0);
    expect(await db.stockLogs.count()).toBe(2);

    const refreshed = await db.inventory.toArray();
    expect(processPosScan(refreshed, {}, 'DV-01').status).toBe('out_of_stock');
  });

  it('[T4-03] Unknown supplier barcode onboarding mid-checkout (Quick-Create + Assign + Repeat Scan + Sale)', async () => {
    const cats = await db.categories.toArray();
    const foodCat = cats.find((c) => c.name === 'Food')!.id!;
    const existingJarId = Number(
      await db.inventory.add({
        name: 'Artisan Chili Garlic Jar',
        categoryId: foodCat,
        sku: 'FD-CHG-02',
        costPrice: 95,
        sellingPrice: 155,
        stock: 3,
        lowStockThreshold: 2,
        updatedAt: '2026-12-05T00:00:00.000Z',
      })
    );

    let items = await db.inventory.toArray();
    let cart: Record<number, number> = {};

    // Scan 1: Unknown -> Quick-Create
    const u1 = processPosScan(items, cart, '480888111222');
    expect(u1.status).toBe('unknown');
    const icedTeaId = Number(
      await db.inventory.add({
        name: 'Bottled Iced Tea',
        categoryId: foodCat,
        sku: generateUniqueSku(items.map((i) => i.sku), 'KV'),
        barcode: u1.code,
        costPrice: 18,
        sellingPrice: 25,
        stock: 12,
        lowStockThreshold: 3,
        updatedAt: '2026-12-05T00:00:00.000Z',
      })
    );
    items = await db.inventory.toArray();
    cart = processPosScan(items, cart, '480888111222').nextCart;

    // Scan 2: Unknown -> Assign to Existing Jar
    const u2 = processPosScan(items, cart, '480888111333');
    expect(u2.status).toBe('unknown');
    await db.inventory.update(existingJarId, { barcode: u2.code });
    items = await db.inventory.toArray();
    cart = processPosScan(items, cart, '480888111333').nextCart;

    // Scan 3: Repeat scan of Bottled Iced Tea
    const r3 = processPosScan(items, cart, '480888111222');
    expect(r3.status).toBe('incremented');
    cart = r3.nextCart;
    expect(cart).toEqual({ [icedTeaId]: 2, [existingJarId]: 1 });

    const sale = await recordDirectSale(
      [
        { itemId: icedTeaId, quantity: 2 },
        { itemId: existingJarId, quantity: 1 },
      ],
      'Cash'
    );
    expect(sale.totalRevenue).toBe(205);
    expect((await db.inventory.get(icedTeaId))?.stock).toBe(10);
    expect((await db.inventory.get(existingJarId))?.stock).toBe(2);
  });

  it('[T4-04] Safe demo evaluation without losing live store sales and expenses', async () => {
    const catId = (await db.categories.toArray())[0].id!;
    const riceId = Number(
      await db.inventory.add({
        name: 'My Real Rice 5kg',
        categoryId: catId,
        sku: 'REAL-RICE-5K',
        costPrice: 230,
        sellingPrice: 280,
        stock: 10,
        lowStockThreshold: 2,
        updatedAt: '2026-12-05T00:00:00.000Z',
      })
    );
    await recordDirectSale([{ itemId: riceId, quantity: 1 }], 'Cash');
    await db.expenses.add({
      amount: 150,
      category: 'Utilities',
      scope: 'business',
      paymentSource: 'Cash',
      date: '2026-12-05',
      notes: 'Real electric bill',
      createdAt: '2026-12-05T00:00:00.000Z',
    });

    await loadSampleData();
    await loadSampleData();
    expect(await db.inventory.count()).toBe(7);

    await clearSampleData();
    await initializeDatabase();

    expect(await db.inventory.count()).toBe(1);
    expect((await db.inventory.get(riceId))?.stock).toBe(9);
    expect(await db.sales.count()).toBe(1);
    expect(await db.stockLogs.count()).toBe(1);
    expect(await db.expenses.count()).toBe(1);
  });

  it('[T4-05] Scanned device -> BNPL installment loan bridge -> unified Hub return', async () => {
    const devCat = (await db.categories.toArray()).find(
      (c) => c.name === 'Devices'
    )!.id!;
    const phoneId = Number(
      await db.inventory.add({
        name: 'Redmi A3 Smartphone',
        categoryId: devCat,
        sku: 'DV-PHN-01',
        barcode: '888000111222',
        costPrice: 3800,
        sellingPrice: 4500,
        stock: 4,
        lowStockThreshold: 1,
        updatedAt: '2026-12-05T00:00:00.000Z',
      })
    );

    const items = await db.inventory.toArray();
    const scan = processPosScan(items, {}, '888000111222');
    expect(scan.status).toBe('added');

    const loan = await createLoanRecord(
      {
        customerName: 'Carlo Mendoza',
        contactNumber: '09185550101',
        notes: 'Camera scan BNPL',
        disbursementMethod: 'Cash',
        disbursementDate: '2026-12-05',
        principal: 4500,
        months: 3,
        interestType: 'diminishing',
        baseRate: 3,
        markupRate: 3,
        processingFeeType: 'fixed',
        processingFeeValue: 0,
        docStampTax: 0,
      },
      [
        {
          itemId: phoneId,
          name: 'Redmi A3 Smartphone',
          sku: 'DV-PHN-01',
          quantity: scan.nextCart[phoneId],
          unitCost: 3800,
          unitPrice: 4500,
        },
      ]
    );

    expect(loan.source).toBe('bnpl');
    expect((await db.inventory.get(phoneId))?.stock).toBe(3);

    const handlers = makeNavHandlers();
    const loanNav = buildNavItems('loan', false, handlers);
    expect(loanNav[0].label).toBe('Hub');
    loanNav[0].onClick();
    expect(handlers.onGoHub).toHaveBeenCalledTimes(1);
  });

  it('[T4-06] Legacy SKU backfill -> Warehouse no-price A4 -> Retail price-tagged Letter PDF', async () => {
    const catId = (await db.categories.toArray())[0].id!;
    await db.inventory.bulkAdd([
      {
        name: 'Item Blank SKU',
        categoryId: catId,
        sku: '',
        costPrice: 50,
        sellingPrice: 80,
        stock: 10,
        lowStockThreshold: 2,
        updatedAt: '2026-12-05T00:00:00.000Z',
      },
      {
        name: 'Item Placeholder SKU',
        categoryId: catId,
        sku: 'SKU',
        costPrice: 60,
        sellingPrice: 95,
        stock: 10,
        lowStockThreshold: 2,
        updatedAt: '2026-12-05T00:00:00.000Z',
      },
      {
        name: 'Item Valid 3',
        categoryId: catId,
        sku: 'VAL-03',
        costPrice: 70,
        sellingPrice: 110,
        stock: 10,
        lowStockThreshold: 2,
        updatedAt: '2026-12-05T00:00:00.000Z',
      },
      {
        name: 'Item Valid 4',
        categoryId: catId,
        sku: 'VAL-04',
        costPrice: 80,
        sellingPrice: 125,
        stock: 10,
        lowStockThreshold: 2,
        updatedAt: '2026-12-05T00:00:00.000Z',
      },
    ]);

    expect(await ensureInventoryCodes()).toBe(2);
    const items = await db.inventory.toArray();
    expect(
      items.every((i) => i.sku.trim() !== '' && i.sku.toUpperCase() !== 'SKU')
    ).toBe(true);

    const batch = items.map((item) => ({ item, quantity: 8 }));
    const warehouseA4 = buildLabelSheetPages(batch, {
      paperSize: 'a4',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: false,
      showCutBorder: true,
    });
    const retailLetter = buildLabelSheetPages(batch, {
      paperSize: 'letter',
      stickerSize: { widthMm: 50, heightMm: 25 },
      showPrice: true,
      showCutBorder: true,
    });

    expect(warehouseA4.totalLabels).toBe(32);
    expect(retailLetter.totalLabels).toBe(32);

    const whPdf = decodePdf(generateLabelSheetPdfBytes(warehouseA4));
    const rtPdf = decodePdf(generateLabelSheetPdfBytes(retailLetter));
    expect(whPdf.raw.startsWith('%PDF-')).toBe(true);
    expect(rtPdf.raw.startsWith('%PDF-')).toBe(true);
    expect(whPdf.content).not.toContain('125.00');
    expect(whPdf.content).toContain('Item Valid 4');
    expect(whPdf.content).toContain('VAL-04');
    expect(rtPdf.content).toContain('125.00');
    expect(rtPdf.content).toContain('Item Valid 4');
    expect(rtPdf.content).toContain('VAL-04');
  });

  it('[T4-07] Accessibility & cross-platform Android readiness (reduced motion + mobile nav + VIBRATE + PrintManager)', () => {
    const css = readWorkspaceFile('src/index.css');
    const shellSrc = readWorkspaceFile('src/components/layout/AppShell.tsx');
    const manifest = readWorkspaceFile(
      'android/app/src/main/AndroidManifest.xml'
    );
    const mainActivity = readWorkspaceFile(
      'android/app/src/main/java/com/kitavault/app/MainActivity.java'
    );
    const nativePrint = readWorkspaceFile('src/utils/nativePrint.ts');

    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('@media print');
    expect(shellSrc).toContain('aria-label="Mobile Navigation"');
    expect(manifest).toContain('android.permission.CAMERA');
    expect(manifest).toContain('android.permission.VIBRATE');
    expect(mainActivity).toContain('@JavascriptInterface');
    expect(mainActivity).toContain('PrintManager');
    expect(mainActivity).toContain('createPrintDocumentAdapter');
    expect(nativePrint).toContain('Filesystem');
    expect(nativePrint).toContain('Share');
  });
});
