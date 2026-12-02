import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearSampleData,
  createLoanRecord,
  db,
  exportDatabaseJson,
  importDatabaseJson,
  recordDirectSale,
  recordManualStockOut,
  seedInitialDataIfNeeded,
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
    ]);
  });

  it('seeds realistic sample data including stockLogs and clears sample records cleanly', async () => {
    await seedInitialDataIfNeeded();

    expect(await db.categories.count()).toBe(4);
    expect(await db.inventory.count()).toBe(6);
    expect(await db.loans.count()).toBe(2);
    expect(await db.sales.count()).toBe(2);
    expect(await db.expenses.count()).toBe(4);
    expect(await db.stockLogs.count()).toBe(3);

    await db.expenses.add({
      amount: 250,
      category: 'Utilities',
      scope: 'business',
      paymentSource: 'Cash',
      date: '2026-12-02',
      notes: 'User expense',
      createdAt: new Date().toISOString(),
    });

    await clearSampleData();

    expect(await db.categories.count()).toBe(4);
    expect(await db.inventory.count()).toBe(0);
    expect(await db.loans.count()).toBe(0);
    expect(await db.sales.count()).toBe(0);
    expect(await db.stockLogs.count()).toBe(0);
    expect(await db.expenses.count()).toBe(1);
  });

  it('records stockLogs on direct sale, BNPL loan, and manual stock-out', async () => {
    await seedInitialDataIfNeeded();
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
    await seedInitialDataIfNeeded();
    const json = await exportDatabaseJson();

    await db.loans.clear();
    await db.inventory.clear();
    await db.stockLogs.clear();
    expect(await db.stockLogs.count()).toBe(0);

    await importDatabaseJson(json);
    expect(await db.loans.count()).toBe(2);
    expect(await db.inventory.count()).toBe(6);
    expect(await db.stockLogs.count()).toBe(3);
    await expect(importDatabaseJson('not-json')).rejects.toThrow();
  });
});
