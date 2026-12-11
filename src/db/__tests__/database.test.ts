import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearSampleData,
  createLoanRecord,
  db,
  deleteExternalLoanPayment,
  ensureInventoryCodes,
  exportDatabaseJson,
  getExternalLoanSummary,
  importDatabaseJson,
  initializeDatabase,
  loadSampleData,
  recordDirectSale,
  recordExternalLoanPayment,
  recordManualStockOut,
  toggleInstallmentPaid,
} from '../database';

const memoryStorage = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key: string) => memoryStorage.get(key) ?? null,
    setItem: (key: string, val: string) => {
      memoryStorage.set(key, String(val));
    },
    removeItem: (key: string) => {
      memoryStorage.delete(key);
    },
    clear: () => {
      memoryStorage.clear();
    },
  },
  configurable: true,
});

describe('KitaVault IndexedDB layer', () => {
  beforeEach(async () => {
    localStorage.clear();
    await Promise.all([
      db.loans.clear(),
      db.categories.clear(),
      db.inventory.clear(),
      db.sales.clear(),
      db.expenses.clear(),
      db.stockLogs.clear(),
      db.externalLoans.clear(),
      db.personalNotes.clear(),
    ]);
  });

  it('initializes fresh database cleanly with only default categories and zero sample records', async () => {
    await initializeDatabase();
    await initializeDatabase();

    expect(await db.categories.count()).toBe(4);
    expect(await db.inventory.count()).toBe(0);
    expect(await db.loans.count()).toBe(0);
    expect(await db.sales.count()).toBe(0);
    expect(await db.expenses.count()).toBe(0);
    expect(await db.stockLogs.count()).toBe(0);
    expect(await db.externalLoans.count()).toBe(0);
    expect(await db.personalNotes.count()).toBe(0);
  });

  it('loads sample data idempotently, preserves user records on clear, and reloads cleanly', async () => {
    await db.expenses.add({
      amount: 250,
      category: 'Utilities',
      scope: 'business',
      paymentSource: 'Cash',
      date: '2026-12-02',
      notes: 'User expense',
      createdAt: new Date().toISOString(),
    });

    localStorage.setItem('kitavault_samples_cleared_v1', '1');
    await loadSampleData();

    expect(localStorage.getItem('kitavault_samples_cleared_v1')).toBeNull();
    expect(await db.categories.count()).toBe(4);
    expect(await db.inventory.count()).toBe(6);
    expect(await db.loans.count()).toBe(2);
    expect(await db.sales.count()).toBe(2);
    expect(await db.expenses.count()).toBe(5);
    expect(await db.stockLogs.count()).toBe(3);
    expect(await db.externalLoans.count()).toBe(1);
    expect(await db.personalNotes.count()).toBe(1);

    // Idempotent on repeated calls
    await loadSampleData();
    expect(await db.inventory.count()).toBe(6);
    expect(await db.loans.count()).toBe(2);
    expect(await db.sales.count()).toBe(2);
    expect(await db.expenses.count()).toBe(5);
    expect(await db.stockLogs.count()).toBe(3);
    expect(await db.externalLoans.count()).toBe(1);
    expect(await db.personalNotes.count()).toBe(1);

    await clearSampleData();

    expect(localStorage.getItem('kitavault_samples_cleared_v1')).toBe('1');
    expect(await db.categories.count()).toBe(4);
    expect(await db.inventory.count()).toBe(0);
    expect(await db.loans.count()).toBe(0);
    expect(await db.sales.count()).toBe(0);
    expect(await db.stockLogs.count()).toBe(0);
    expect(await db.externalLoans.count()).toBe(0);
    expect(await db.personalNotes.count()).toBe(0);
    expect(await db.expenses.count()).toBe(1);

    // Can reload sample data again after clearing
    await loadSampleData();
    expect(localStorage.getItem('kitavault_samples_cleared_v1')).toBeNull();
    expect(await db.inventory.count()).toBe(6);
    expect(await db.expenses.count()).toBe(5);
  });

  it('indexes barcode in Dexie v4 and backfills missing SKUs via ensureInventoryCodes without collisions', async () => {
    await initializeDatabase();
    const cat = (await db.categories.toArray())[0];
    const now = new Date().toISOString();

    const id1 = await db.inventory.add({
      name: 'Existing Barcode & SKU',
      categoryId: cat.id!,
      sku: 'KV-001',
      barcode: '4800016644801',
      costPrice: 50,
      sellingPrice: 80,
      stock: 10,
      lowStockThreshold: 2,
      updatedAt: now,
    });
    const id2 = await db.inventory.add({
      name: 'Missing SKU Item',
      categoryId: cat.id!,
      sku: '',
      barcode: 'KV-002',
      costPrice: 40,
      sellingPrice: 70,
      stock: 5,
      lowStockThreshold: 2,
      updatedAt: now,
    });
    const id3 = await db.inventory.add({
      name: 'Blank SKU Item',
      categoryId: cat.id!,
      sku: '   ',
      costPrice: 30,
      sellingPrice: 60,
      stock: 8,
      lowStockThreshold: 2,
      updatedAt: now,
    });

    const foundByBarcode = await db.inventory
      .where('barcode')
      .equals('4800016644801')
      .first();
    expect(foundByBarcode?.id).toBe(id1);

    const updatedCount = await ensureInventoryCodes();
    expect(updatedCount).toBe(2);

    const item1 = await db.inventory.get(id1);
    const item2 = await db.inventory.get(id2);
    const item3 = await db.inventory.get(id3);

    expect(item1?.sku).toBe('KV-001');
    expect(item2?.sku).toBe('KV-003'); // avoids KV-001 (sku) and KV-002 (barcode)
    expect(item3?.sku).toBe('KV-004');

    expect(await ensureInventoryCodes()).toBe(0);
  });

  it('replaces legacy SKU placeholders case-insensitively without collisions', async () => {
    await initializeDatabase();
    const cat = (await db.categories.toArray())[0];
    const now = new Date().toISOString();

    const existingId = await db.inventory.add({
      name: 'Existing Item',
      categoryId: cat.id!,
      sku: 'KV-001',
      barcode: 'KV-002',
      costPrice: 50,
      sellingPrice: 80,
      stock: 10,
      lowStockThreshold: 2,
      updatedAt: now,
    });
    const upperPlaceholderId = await db.inventory.add({
      name: 'Legacy Upper SKU',
      categoryId: cat.id!,
      sku: 'SKU',
      costPrice: 20,
      sellingPrice: 40,
      stock: 5,
      lowStockThreshold: 1,
      updatedAt: now,
    });
    const paddedLowerPlaceholderId = await db.inventory.add({
      name: 'Legacy Padded Lower SKU',
      categoryId: cat.id!,
      sku: ' sku ',
      costPrice: 30,
      sellingPrice: 50,
      stock: 5,
      lowStockThreshold: 1,
      updatedAt: now,
    });

    expect(await ensureInventoryCodes()).toBe(2);

    expect((await db.inventory.get(existingId))?.sku).toBe('KV-001');
    expect((await db.inventory.get(upperPlaceholderId))?.sku).toBe('KV-003');
    expect((await db.inventory.get(paddedLowerPlaceholderId))?.sku).toBe(
      'KV-004'
    );
    expect(await ensureInventoryCodes()).toBe(0);
  });

  it('records stockLogs on direct sale, BNPL loan, and manual stock-out', async () => {
    await loadSampleData();
    const items = await db.inventory.toArray();
    const phone = items.find((i) => i.sku === 'DV-PHN-01')!;
    const initialStock = phone.stock;

    const sale = await recordDirectSale(
      [{ itemId: phone.id!, quantity: 1 }],
      'GCash'
    );
    expect(sale.totalRevenue).toBe(4500);
    expect(sale.netProfit).toBe(700);
    expect((await db.inventory.get(phone.id!))?.stock).toBe(initialStock - 1);

    const bnplLoan = await createLoanRecord(
      {
        customerName: 'Ana Reyes',
        contactNumber: '0918-000-1122',
        customerEmail: 'ana@example.com',
        notes: 'BNPL test',
        disbursementMethod: 'Cash',
        disbursementDate: '2026-12-02',
        principal: 4500,
        months: 3,
        interestType: 'flat',
        baseRate: 3,
        markupRate: 3,
        processingFeeType: 'fixed',
        processingFeeValue: 0,
        docStampTax: 0,
      },
      [
        {
          itemId: phone.id!,
          name: phone.name,
          sku: phone.sku,
          quantity: 1,
          unitCost: phone.costPrice,
          unitPrice: phone.sellingPrice,
        },
      ]
    );

    expect(bnplLoan.source).toBe('bnpl');
    expect(bnplLoan.customerEmail).toBe('ana@example.com');
    expect((await db.inventory.get(phone.id!))?.stock).toBe(initialStock - 2);

    const manualLog = await recordManualStockOut(
      phone.id!,
      1,
      'Display demo unit'
    );
    expect(manualLog.reason).toBe('manual_out');
    expect(manualLog.paymentMethod).toBe('N/A');
    expect((await db.inventory.get(phone.id!))?.stock).toBe(initialStock - 3);

    const phoneLogs = await db.stockLogs
      .where('itemId')
      .equals(phone.id!)
      .toArray();
    // 1 seeded BNPL + 1 direct sale + 1 BNPL + 1 manual out = 4
    expect(phoneLogs.length).toBe(4);
  });

  it('marks installments paid and transitions loan status to paid when complete', async () => {
    const loan = await createLoanRecord({
      customerName: 'Pedro Cruz',
      contactNumber: '0919',
      notes: '',
      disbursementMethod: 'MariBank',
      disbursementDate: '2026-12-02',
      principal: 3000,
      months: 2,
      interestType: 'flat',
      baseRate: 3,
      markupRate: 3,
      processingFeeType: 'fixed',
      processingFeeValue: 0,
      docStampTax: 0,
    });

    const afterOne = await toggleInstallmentPaid(
      loan.id!,
      1,
      true,
      '2027-01-02',
      'GCash'
    );
    expect(afterOne.status).toBe('active');
    expect(afterOne.installments[0].paid).toBe(true);

    const afterTwo = await toggleInstallmentPaid(
      loan.id!,
      2,
      true,
      '2027-02-02',
      'MariBank'
    );
    expect(afterTwo.status).toBe('paid');
  });

  it('exports and imports complete JSON backup including stockLogs cleanly', async () => {
    await loadSampleData();
    const json = await exportDatabaseJson();
    const parsed = JSON.parse(json) as { version: number };
    expect(parsed.version).toBe(4);

    await db.loans.clear();
    await db.inventory.clear();
    await db.stockLogs.clear();
    await db.externalLoans.clear();
    await db.personalNotes.clear();
    expect(await db.stockLogs.count()).toBe(0);

    await importDatabaseJson(json);
    expect(await db.loans.count()).toBe(2);
    expect(await db.inventory.count()).toBe(6);
    expect(await db.stockLogs.count()).toBe(3);
    expect(await db.externalLoans.count()).toBe(1);
    expect(await db.personalNotes.count()).toBe(1);
    await expect(importDatabaseJson('not-json')).rejects.toThrow();
  });

  it('tracks external lending app installment/flexible payments with receipt photos and balance updates', async () => {
    const extId = await db.externalLoans.add({
      lenderName: 'SLoan',
      accountRef: 'SL-99',
      trackingMode: 'installment',
      totalDue: 6000,
      monthlyAmount: 3000,
      totalInstallments: 2,
      nextDueDate: '2026-12-10',
      notes: '2-month loan',
      status: 'active',
      payments: [],
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    });

    const afterFirst = await recordExternalLoanPayment(Number(extId), {
      amount: 3000,
      paidDate: '2026-12-03',
      paymentMethod: 'GCash',
      referenceNo: 'REF-001',
      notes: '1st payment',
      receiptImageDataUrl: 'data:image/jpeg;base64,abc',
    });
    expect(afterFirst.status).toBe('active');
    expect(afterFirst.nextDueDate).toBe('2027-01-10');
    expect(afterFirst.payments[0].receiptImageDataUrl).toBe(
      'data:image/jpeg;base64,abc'
    );
    expect(getExternalLoanSummary(afterFirst).remainingBalance).toBe(3000);

    const afterSecond = await recordExternalLoanPayment(Number(extId), {
      amount: 3000,
      paidDate: '2027-01-10',
      paymentMethod: 'MariBank',
      referenceNo: 'REF-002',
      notes: 'Final payment',
    });
    expect(afterSecond.status).toBe('paid');
    expect(getExternalLoanSummary(afterSecond).remainingBalance).toBe(0);

    const afterDelete = await deleteExternalLoanPayment(
      Number(extId),
      afterSecond.payments[1].id
    );
    expect(afterDelete.status).toBe('active');
    expect(afterDelete.payments.length).toBe(1);
  });
});
