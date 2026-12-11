import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearSampleData,
  db,
  ensureInventoryCodes,
  exportDatabaseJson,
  importDatabaseJson,
  initializeDatabase,
  loadSampleData,
} from '../src/db/database';
import type { InventoryItem } from '../src/types';
import { readWorkspaceFile, resetDatabase } from './setup';

const SAMPLES_CLEARED_KEY = 'kitavault_samples_cleared_v1';

async function getOperationalCounts() {
  const [
    loans,
    inventory,
    sales,
    expenses,
    stockLogs,
    externalLoans,
    personalNotes,
  ] = await Promise.all([
    db.loans.count(),
    db.inventory.count(),
    db.sales.count(),
    db.expenses.count(),
    db.stockLogs.count(),
    db.externalLoans.count(),
    db.personalNotes.count(),
  ]);
  return {
    loans,
    inventory,
    sales,
    expenses,
    stockLogs,
    externalLoans,
    personalNotes,
  };
}

describe('F1: Clean fresh startup', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it('[T1-F1-01] seeds 4 default categories and zero sample operational records on empty DB', async () => {
    await initializeDatabase();

    const cats = await db.categories.toArray();
    expect(cats.map((c) => c.name).sort()).toEqual([
      'Clothes',
      'Devices',
      'Food',
      'General',
    ]);
    expect(await getOperationalCounts()).toEqual({
      loans: 0,
      inventory: 0,
      sales: 0,
      expenses: 0,
      stockLogs: 0,
      externalLoans: 0,
      personalNotes: 0,
    });
  });

  it('[T1-F1-02] boots AppContext cleanly via initializeDatabase in Safe Mode without sample names', async () => {
    await initializeDatabase();
    const names = [
      ...(await db.loans.toArray()).map((l) => l.customerName),
      ...(await db.inventory.toArray()).map((i) => i.name),
      ...(await db.externalLoans.toArray()).map((e) => e.lenderName),
    ];
    expect(names).toEqual([]);

    const appContextSrc = readWorkspaceFile('src/context/AppContext.tsx');
    expect(appContextSrc).toContain('initializeDatabase');
    expect(appContextSrc).not.toContain('seedInitialDataIfNeeded');
    expect(appContextSrc).toMatch(
      /\[isAdminMode,\s*setIsAdminMode\]\s*=\s*useState(?:<boolean>)?\(false\)/
    );
  });

  it('[T1-F1-03] backfills legacy stockLogs when direct sales exist and stockLogs is empty', async () => {
    await db.sales.add({
      saleCode: 'SL-LEGACY-1',
      items: [
        {
          itemId: 99,
          name: 'Legacy Soap',
          sku: 'LG-01',
          quantity: 2,
          unitCost: 15,
          unitPrice: 25,
          lineTotal: 50,
          lineProfit: 20,
        },
      ],
      totalRevenue: 50,
      totalCogs: 30,
      netProfit: 20,
      paymentType: 'direct',
      paymentMethod: 'Cash',
      createdAt: '2026-11-01T00:00:00.000Z',
    });

    await initializeDatabase();

    const logs = await db.stockLogs.toArray();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      referenceCode: 'SL-LEGACY-1',
      quantityOut: 2,
      reason: 'direct_sale',
      paymentMethod: 'Cash',
    });
    expect(await db.inventory.count()).toBe(0);
    expect(await db.loans.count()).toBe(0);
  });

  it('[T1-F1-04] preserves existing user inventory and loans untouched on startup', async () => {
    await initializeDatabase();
    const catId = (await db.categories.toArray())[0].id!;

    await db.inventory.add({
      name: 'User Rice 5kg',
      categoryId: catId,
      sku: 'USR-RICE-01',
      costPrice: 220,
      sellingPrice: 275,
      stock: 10,
      lowStockThreshold: 2,
      updatedAt: '2026-12-01T00:00:00.000Z',
    });
    await db.loans.add({
      loanCode: 'USR-LN-1',
      customerName: 'Real Borrower',
      contactNumber: '09170000000',
      notes: '',
      disbursementMethod: 'Cash',
      disbursementDate: '2026-12-01',
      principal: 1000,
      months: 1,
      interestType: 'flat',
      baseRate: 3,
      markupRate: 2,
      combinedRate: 5,
      processingFeeType: 'fixed',
      processingFeeValue: 0,
      processingFeeAmount: 0,
      docStampTax: 0,
      totalUpfrontFees: 0,
      netDisbursement: 1000,
      customerTotalInterest: 50,
      totalRepayment: 1050,
      monthlyInstallment: 1050,
      baseTotalInterest: 30,
      adminTotalMarkupEarnings: 20,
      installments: [],
      status: 'active',
      source: 'cash',
      createdAt: '2026-12-01T00:00:00.000Z',
    });

    await initializeDatabase();

    expect(await db.inventory.count()).toBe(1);
    expect(await db.loans.count()).toBe(1);
    expect(await db.categories.count()).toBe(4);
    expect(await db.sales.count()).toBe(0);
  });

  it('[T1-F1-05] exposes splash/db readiness gate in AppContext and HomeHub empty metrics', async () => {
    await initializeDatabase();
    const appContextSrc = readWorkspaceFile('src/context/AppContext.tsx');
    expect(appContextSrc).toContain('isDbReady');
    expect(appContextSrc).toContain('showSplash');
    expect(await db.categories.count()).toBe(4);
    expect(await db.inventory.count()).toBe(0);
  });

  it('[T2-F1-01] deduplicates concurrent initializeDatabase() calls without duplicate categories', async () => {
    await Promise.all([initializeDatabase(), initializeDatabase()]);
    expect(await db.categories.count()).toBe(4);
    expect(await db.inventory.count()).toBe(0);
    expect(await db.loans.count()).toBe(0);
  });

  it('[T2-F1-02] respects pre-existing SAMPLES_CLEARED_KEY and seeds 0 sample records', async () => {
    localStorage.setItem(SAMPLES_CLEARED_KEY, '1');
    await initializeDatabase();
    expect(await db.categories.count()).toBe(4);
    expect(await getOperationalCounts()).toEqual({
      loans: 0,
      inventory: 0,
      sales: 0,
      expenses: 0,
      stockLogs: 0,
      externalLoans: 0,
      personalNotes: 0,
    });
  });

  it('[T2-F1-03] keeps empty localStorage + existing user inventory intact without auto-seeding', async () => {
    await db.inventory.add({
      name: 'User Only Item',
      categoryId: 1,
      sku: 'USR-001',
      costPrice: 10,
      sellingPrice: 20,
      stock: 5,
      lowStockThreshold: 1,
      updatedAt: '2026-12-01T00:00:00.000Z',
    });

    await initializeDatabase();

    expect(await db.inventory.count()).toBe(1);
    expect((await db.inventory.toArray())[0].sku).toBe('USR-001');
  });

  it('[T2-F1-04] handles legacy sale with empty items array during backfill without error', async () => {
    await db.sales.add({
      saleCode: 'SL-EMPTY',
      items: [],
      totalRevenue: 0,
      totalCogs: 0,
      netProfit: 0,
      paymentType: 'direct',
      paymentMethod: 'Cash',
      createdAt: '2026-12-01T00:00:00.000Z',
    });

    await initializeDatabase();
    expect(await db.stockLogs.count()).toBe(0);
  });

  it('[T2-F1-05] maps legacy bnpl sale backfill to bnpl_sale and BNPL Installment', async () => {
    await db.sales.add({
      saleCode: 'SL-BNPL-OLD',
      items: [
        {
          itemId: 7,
          name: 'Legacy Phone',
          sku: 'LG-PHN',
          quantity: 1,
          unitCost: 3000,
          unitPrice: 4000,
          lineTotal: 4000,
          lineProfit: 1000,
        },
      ],
      totalRevenue: 4000,
      totalCogs: 3000,
      netProfit: 1000,
      paymentType: 'bnpl',
      paymentMethod: 'Installment',
      createdAt: '2026-12-01T00:00:00.000Z',
    });

    await initializeDatabase();
    const logs = await db.stockLogs.toArray();
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      reason: 'bnpl_sale',
      paymentMethod: 'BNPL Installment',
      quantityOut: 1,
    });
  });
});

describe('F2: Manual sample control', () => {
  beforeEach(async () => {
    await resetDatabase();
    await initializeDatabase();
  });

  it('[T1-F2-01] loadSampleData() populates all 7 operational tables with isSample === true', async () => {
    await loadSampleData();

    expect(await getOperationalCounts()).toEqual({
      loans: 2,
      inventory: 6,
      sales: 2,
      expenses: 4,
      stockLogs: 3,
      externalLoans: 1,
      personalNotes: 1,
    });

    const allRows = [
      ...(await db.loans.toArray()),
      ...(await db.inventory.toArray()),
      ...(await db.sales.toArray()),
      ...(await db.expenses.toArray()),
      ...(await db.stockLogs.toArray()),
      ...(await db.externalLoans.toArray()),
      ...(await db.personalNotes.toArray()),
    ];
    expect(allRows.every((r) => r.isSample === true)).toBe(true);
  });

  it('[T1-F2-02] loadSampleData() includes expected sample domain items and clears SAMPLES_CLEARED_KEY', async () => {
    localStorage.setItem(SAMPLES_CLEARED_KEY, '1');
    await loadSampleData();

    expect(localStorage.getItem(SAMPLES_CLEARED_KEY)).toBeNull();
    const skus = (await db.inventory.toArray()).map((i) => i.sku);
    expect(skus).toContain('FD-COF-01');
    expect(skus).toContain('DV-PHN-01');
    const customers = (await db.loans.toArray()).map((l) => l.customerName);
    expect(customers).toEqual(
      expect.arrayContaining(['Maria Santos', 'Juan Dela Cruz'])
    );
  });

  it('[T1-F2-03] clearSampleData() deletes all isSample rows while keeping 4 default categories', async () => {
    await loadSampleData();
    await clearSampleData();

    expect(await db.categories.count()).toBe(4);
    expect(await getOperationalCounts()).toEqual({
      loans: 0,
      inventory: 0,
      sales: 0,
      expenses: 0,
      stockLogs: 0,
      externalLoans: 0,
      personalNotes: 0,
    });
  });

  it('[T1-F2-04] re-running initializeDatabase() after clearSampleData() keeps operational tables empty', async () => {
    await loadSampleData();
    await clearSampleData();
    await initializeDatabase();

    expect(await getOperationalCounts()).toEqual({
      loans: 0,
      inventory: 0,
      sales: 0,
      expenses: 0,
      stockLogs: 0,
      externalLoans: 0,
      personalNotes: 0,
    });
  });

  it('[T1-F2-05] re-loading sample data after clearing restores exact counts and SettingsView exposes both buttons', async () => {
    await loadSampleData();
    await clearSampleData();
    await loadSampleData();

    expect(await getOperationalCounts()).toEqual({
      loans: 2,
      inventory: 6,
      sales: 2,
      expenses: 4,
      stockLogs: 3,
      externalLoans: 1,
      personalNotes: 1,
    });

    const settingsSrc = readWorkspaceFile(
      'src/components/settings/SettingsView.tsx'
    );
    expect(settingsSrc).toContain('loadSampleData');
    expect(settingsSrc).toContain('clearSampleData');
    expect(settingsSrc).toMatch(/Load Sample Data/);
    expect(settingsSrc).toMatch(/Clear Sample Data/);
  });

  it('[T2-F2-01] repeated loadSampleData() calls remain idempotent with zero duplicates', async () => {
    await loadSampleData();
    await loadSampleData();
    await loadSampleData();

    expect(await getOperationalCounts()).toEqual({
      loans: 2,
      inventory: 6,
      sales: 2,
      expenses: 4,
      stockLogs: 3,
      externalLoans: 1,
      personalNotes: 1,
    });
  });

  it('[T2-F2-02] clearSampleData() preserves user-created records across all 7 operational tables', async () => {
    await loadSampleData();
    const catId = (await db.categories.toArray())[0].id!;
    const now = '2026-12-05T00:00:00.000Z';

    await db.inventory.add({
      name: 'User Soap',
      categoryId: catId,
      sku: 'USR-SOAP',
      costPrice: 10,
      sellingPrice: 20,
      stock: 5,
      lowStockThreshold: 1,
      updatedAt: now,
    });
    await db.loans.add({
      loanCode: 'USR-L1',
      customerName: 'User Borrower',
      contactNumber: '0917',
      notes: '',
      disbursementMethod: 'Cash',
      disbursementDate: '2026-12-05',
      principal: 1000,
      months: 1,
      interestType: 'flat',
      baseRate: 2,
      markupRate: 2,
      combinedRate: 4,
      processingFeeType: 'fixed',
      processingFeeValue: 0,
      processingFeeAmount: 0,
      docStampTax: 0,
      totalUpfrontFees: 0,
      netDisbursement: 1000,
      customerTotalInterest: 40,
      totalRepayment: 1040,
      monthlyInstallment: 1040,
      baseTotalInterest: 20,
      adminTotalMarkupEarnings: 20,
      installments: [],
      status: 'active',
      source: 'cash',
      createdAt: now,
    });
    await db.sales.add({
      saleCode: 'USR-S1',
      items: [],
      totalRevenue: 20,
      totalCogs: 10,
      netProfit: 10,
      paymentType: 'direct',
      paymentMethod: 'Cash',
      createdAt: now,
    });
    await db.expenses.add({
      amount: 100,
      category: 'Utilities',
      scope: 'business',
      paymentSource: 'Cash',
      date: '2026-12-05',
      notes: 'User expense',
      createdAt: now,
    });
    await db.stockLogs.add({
      itemId: 1,
      itemName: 'User Soap',
      sku: 'USR-SOAP',
      quantityOut: 1,
      reason: 'direct_sale',
      paymentMethod: 'Cash',
      unitCost: 10,
      unitPrice: 20,
      revenue: 20,
      netProfit: 10,
      referenceCode: 'USR-S1',
      notes: 'User sale',
      createdAt: now,
    });
    await db.externalLoans.add({
      lenderName: 'User Lender',
      accountRef: 'UL-1',
      trackingMode: 'flexible',
      totalDue: 500,
      monthlyAmount: 0,
      totalInstallments: 0,
      nextDueDate: '2026-12-20',
      notes: '',
      status: 'active',
      payments: [],
      createdAt: now,
      updatedAt: now,
    });
    await db.personalNotes.add({
      title: 'User Note',
      content: 'Keep safe',
      category: 'Personal',
      pinned: false,
      createdAt: now,
      updatedAt: now,
    });

    await clearSampleData();

    expect(await getOperationalCounts()).toEqual({
      loans: 1,
      inventory: 1,
      sales: 1,
      expenses: 1,
      stockLogs: 1,
      externalLoans: 1,
      personalNotes: 1,
    });
    expect(await db.categories.count()).toBe(4);
  });

  it('[T2-F2-03] clearSampleData() on empty DB acts as a clean no-op', async () => {
    await clearSampleData();
    expect(await db.categories.count()).toBe(4);
    expect(await db.inventory.count()).toBe(0);
  });

  it('[T2-F2-04] loadSampleData() adds sample rows alongside pre-existing user records', async () => {
    const catId = (await db.categories.toArray())[0].id!;
    await db.inventory.add({
      name: 'User Existing Item',
      categoryId: catId,
      sku: 'SKU-USER-1',
      costPrice: 50,
      sellingPrice: 80,
      stock: 4,
      lowStockThreshold: 1,
      updatedAt: '2026-12-05T00:00:00.000Z',
    });

    await loadSampleData();

    const items = await db.inventory.toArray();
    expect(items).toHaveLength(7);
    expect(items.some((i) => i.sku === 'SKU-USER-1')).toBe(true);
  });

  it('[T2-F2-05] SettingsView guards Clear Sample Data with user confirmation before clearing', () => {
    const settingsSrc = readWorkspaceFile(
      'src/components/settings/SettingsView.tsx'
    );
    expect(settingsSrc).toMatch(/confirm\([\s\S]{0,400}clearSampleData\(/);
  });
});

describe('F6 (DB): Dexie v4 barcode schema & ensureInventoryCodes backfill', () => {
  beforeEach(async () => {
    await resetDatabase();
    await initializeDatabase();
  });

  it('[T1-F6-DB-01] Dexie v4 stores and indexes optional barcode field on inventory', async () => {
    expect(db.verno).toBe(4);
    const catId = (await db.categories.toArray())[0].id!;
    const item: InventoryItem = {
      name: 'Barcode Item',
      categoryId: catId,
      sku: 'KV-001',
      barcode: '4800016644801',
      costPrice: 10,
      sellingPrice: 20,
      stock: 5,
      lowStockThreshold: 1,
      updatedAt: '2026-12-05T00:00:00.000Z',
    };
    await db.inventory.add(item);

    const found = await db.inventory
      .where('barcode')
      .equals('4800016644801')
      .first();
    expect(found?.sku).toBe('KV-001');
  });

  it('[T1-F6-DB-02] ensureInventoryCodes() backfills blank SKUs and returns count updated', async () => {
    const catId = (await db.categories.toArray())[0].id!;
    await db.inventory.bulkAdd([
      {
        name: 'No SKU 1',
        categoryId: catId,
        sku: '',
        costPrice: 5,
        sellingPrice: 10,
        stock: 3,
        lowStockThreshold: 1,
        updatedAt: '2026-12-05T00:00:00.000Z',
      },
      {
        name: 'Blank SKU 2',
        categoryId: catId,
        sku: '   ',
        costPrice: 5,
        sellingPrice: 10,
        stock: 3,
        lowStockThreshold: 1,
        updatedAt: '2026-12-05T00:00:00.000Z',
      },
    ]);

    const updated = await ensureInventoryCodes();
    expect(updated).toBe(2);

    const rows = await db.inventory.toArray();
    const skus = rows.map((r) => r.sku);
    expect(skus.every((s) => s.trim().length > 0 && s.toUpperCase() !== 'SKU')).toBe(
      true
    );
    expect(new Set(skus).size).toBe(2);
  });

  it('[T1-F6-DB-03] ensureInventoryCodes() skips valid SKUs and returns 0', async () => {
    const catId = (await db.categories.toArray())[0].id!;
    await db.inventory.add({
      name: 'Valid SKU Item',
      categoryId: catId,
      sku: 'VALID-01',
      costPrice: 5,
      sellingPrice: 10,
      stock: 3,
      lowStockThreshold: 1,
      updatedAt: '2026-12-05T00:00:00.000Z',
    });

    expect(await ensureInventoryCodes()).toBe(0);
    expect((await db.inventory.toArray())[0].sku).toBe('VALID-01');
  });

  it('[T1-F6-DB-04] exportDatabaseJson & importDatabaseJson round-trip barcode field', async () => {
    const catId = (await db.categories.toArray())[0].id!;
    await db.inventory.add({
      name: 'Exported Barcode Item',
      categoryId: catId,
      sku: 'EXP-01',
      barcode: '4801234567890',
      costPrice: 20,
      sellingPrice: 35,
      stock: 8,
      lowStockThreshold: 2,
      updatedAt: '2026-12-05T00:00:00.000Z',
    });

    const json = await exportDatabaseJson();
    await db.inventory.clear();
    await importDatabaseJson(json);

    const restored = await db.inventory
      .where('barcode')
      .equals('4801234567890')
      .first();
    expect(restored?.name).toBe('Exported Barcode Item');
    expect(restored?.sku).toBe('EXP-01');
  });

  it('[T1-F6-DB-05] ensureInventoryCodes() avoids collisions with existing SKUs and barcodes', async () => {
    const catId = (await db.categories.toArray())[0].id!;
    await db.inventory.bulkAdd([
      {
        name: 'Existing 1',
        categoryId: catId,
        sku: 'KV-001',
        barcode: 'KV-002',
        costPrice: 5,
        sellingPrice: 10,
        stock: 3,
        lowStockThreshold: 1,
        updatedAt: '2026-12-05T00:00:00.000Z',
      },
      {
        name: 'Needs Code',
        categoryId: catId,
        sku: '',
        costPrice: 5,
        sellingPrice: 10,
        stock: 3,
        lowStockThreshold: 1,
        updatedAt: '2026-12-05T00:00:00.000Z',
      },
    ]);

    await ensureInventoryCodes();
    const rows = await db.inventory.toArray();
    const needs = rows.find((r) => r.name === 'Needs Code')!;
    expect(needs.sku).not.toBe('KV-001');
    expect(needs.sku).not.toBe('KV-002');
    expect(needs.sku.length).toBeGreaterThan(0);
  });

  it('[T2-F6-DB-01] ensureInventoryCodes() replaces legacy "SKU" placeholder rows with distinct valid SKUs', async () => {
    const catId = (await db.categories.toArray())[0].id!;
    await db.inventory.bulkAdd([
      {
        name: 'Legacy 1',
        categoryId: catId,
        sku: 'SKU',
        costPrice: 1,
        sellingPrice: 2,
        stock: 1,
        lowStockThreshold: 1,
        updatedAt: '2026-12-05T00:00:00.000Z',
      },
      {
        name: 'Legacy 2',
        categoryId: catId,
        sku: 'SKU',
        costPrice: 1,
        sellingPrice: 2,
        stock: 1,
        lowStockThreshold: 1,
        updatedAt: '2026-12-05T00:00:00.000Z',
      },
      {
        name: 'Legacy 3',
        categoryId: catId,
        sku: 'SKU',
        costPrice: 1,
        sellingPrice: 2,
        stock: 1,
        lowStockThreshold: 1,
        updatedAt: '2026-12-05T00:00:00.000Z',
      },
    ]);

    const updated = await ensureInventoryCodes();
    expect(updated).toBe(3);

    const skus = (await db.inventory.toArray()).map((r) => r.sku);
    expect(new Set(skus).size).toBe(3);
    expect(skus.every((s) => s.toUpperCase() !== 'SKU' && s.trim() !== '')).toBe(
      true
    );
  });

  it('[T2-F6-DB-02] ensureInventoryCodes() replaces lowercase/padded " sku " placeholder', async () => {
    const catId = (await db.categories.toArray())[0].id!;
    await db.inventory.add({
      name: 'Lowercase SKU',
      categoryId: catId,
      sku: ' sku ',
      costPrice: 1,
      sellingPrice: 2,
      stock: 1,
      lowStockThreshold: 1,
      updatedAt: '2026-12-05T00:00:00.000Z',
    });

    expect(await ensureInventoryCodes()).toBe(1);
    const updatedSku = (await db.inventory.toArray())[0].sku;
    expect(updatedSku.trim().toUpperCase()).not.toBe('SKU');
  });

  it('[T2-F6-DB-03] ensureInventoryCodes() returns 0 on empty inventory', async () => {
    expect(await ensureInventoryCodes()).toBe(0);
  });

  it('[T2-F6-DB-04] barcode index query returns undefined for unknown barcode alongside unbarcoded items', async () => {
    const catId = (await db.categories.toArray())[0].id!;
    await db.inventory.add({
      name: 'Unbarcoded',
      categoryId: catId,
      sku: 'NOBC-1',
      costPrice: 10,
      sellingPrice: 15,
      stock: 2,
      lowStockThreshold: 1,
      updatedAt: '2026-12-05T00:00:00.000Z',
    });

    const missing = await db.inventory
      .where('barcode')
      .equals('0000000000000')
      .first();
    expect(missing).toBeUndefined();
  });

  it('[T2-F6-DB-05] consecutive ensureInventoryCodes() calls are idempotent', async () => {
    const catId = (await db.categories.toArray())[0].id!;
    await db.inventory.add({
      name: 'Needs Fill',
      categoryId: catId,
      sku: '',
      costPrice: 10,
      sellingPrice: 15,
      stock: 2,
      lowStockThreshold: 1,
      updatedAt: '2026-12-05T00:00:00.000Z',
    });

    expect(await ensureInventoryCodes()).toBe(1);
    expect(await ensureInventoryCodes()).toBe(0);
  });
});
