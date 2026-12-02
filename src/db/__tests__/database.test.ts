import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearSampleData,
  createLoanRecord,
  db,
  exportDatabaseJson,
  importDatabaseJson,
  recordDirectSale,
  seedInitialDataIfNeeded,
  toggleInstallmentPaid,
} from '../database';

// Minimal localStorage polyfill for node test environment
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
    ]);
  });

  it('seeds realistic sample data once and clears sample records while keeping categories', async () => {
    await seedInitialDataIfNeeded();

    expect(await db.categories.count()).toBe(4);
    expect(await db.inventory.count()).toBe(6);
    expect(await db.loans.count()).toBe(2);
    expect(await db.sales.count()).toBe(2);
    expect(await db.expenses.count()).toBe(4);

    // Add a non-sample expense to ensure clearSampleData preserves user records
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
    expect(await db.expenses.count()).toBe(1);
  });

  it('deducts stock atomically on direct sale and BNPL loan creation', async () => {
    await seedInitialDataIfNeeded();
    const items = await db.inventory.toArray();
    const phone = items.find((i) => i.sku === 'DV-PHN-01')!;
    const initialStock = phone.stock;

    // Direct sale of 1 phone
    const sale = await recordDirectSale(
      [{ itemId: phone.id!, quantity: 1 }],
      'GCash'
    );
    expect(sale.totalRevenue).toBe(4500);
    expect(sale.netProfit).toBe(700);
    expect((await db.inventory.get(phone.id!))?.stock).toBe(initialStock - 1);

    // BNPL loan of 1 phone
    const bnplLoan = await createLoanRecord(
      {
        customerName: 'Ana Reyes',
        contactNumber: '0918-000-1122',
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
    expect(bnplLoan.bnplSaleId).toBeDefined();
    expect((await db.inventory.get(phone.id!))?.stock).toBe(initialStock - 2);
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

  it('exports and imports complete JSON backup cleanly', async () => {
    await seedInitialDataIfNeeded();
    const json = await exportDatabaseJson();

    await db.loans.clear();
    await db.inventory.clear();
    expect(await db.loans.count()).toBe(0);

    await importDatabaseJson(json);
    expect(await db.loans.count()).toBe(2);
    expect(await db.inventory.count()).toBe(6);
    await expect(importDatabaseJson('not-json')).rejects.toThrow();
  });
});
