import { describe, expect, it } from 'vitest';
import { computeAdminNotifications } from '../notifications';
import { calculateLoan } from '../calculations';
import type { ExternalLoan, InventoryItem, Loan } from '../../types';

describe('computeAdminNotifications', () => {
  it('flags overdue/upcoming payments, external lending apps, and out-of-stock/low-stock items', () => {
    const overdueCalc = calculateLoan({
      principal: 6000,
      months: 2,
      baseRate: 3,
      markupRate: 3,
      interestType: 'flat',
      processingFeeType: 'fixed',
      processingFeeValue: 0,
      docStampTax: 0,
      disbursementDate: '2026-10-01', // Installment #1 due 2026-11-01
    });

    const upcomingCalc = calculateLoan({
      principal: 3000,
      months: 1,
      baseRate: 3,
      markupRate: 3,
      interestType: 'flat',
      processingFeeType: 'fixed',
      processingFeeValue: 0,
      docStampTax: 0,
      disbursementDate: '2026-11-05', // Installment #1 due 2026-12-05
    });

    const loans: Loan[] = [
      {
        id: 1,
        loanCode: 'KV-OVERDUE',
        customerName: 'Overdue Client',
        contactNumber: '0917',
        notes: '',
        disbursementMethod: 'Cash',
        disbursementDate: '2026-10-01',
        ...overdueCalc,
        interestType: 'flat',
        processingFeeType: 'fixed',
        processingFeeValue: 0,
        status: 'active',
        source: 'cash',
        createdAt: '2026-10-01T00:00:00Z',
      },
      {
        id: 2,
        loanCode: 'KV-SOON',
        customerName: 'Soon Client',
        contactNumber: '0918',
        notes: '',
        disbursementMethod: 'GCash',
        disbursementDate: '2026-11-05',
        ...upcomingCalc,
        interestType: 'flat',
        processingFeeType: 'fixed',
        processingFeeValue: 0,
        status: 'active',
        source: 'cash',
        createdAt: '2026-11-05T00:00:00Z',
      },
    ];

    const inventory: InventoryItem[] = [
      {
        id: 10,
        name: 'Empty Item',
        categoryId: 1,
        sku: 'EMP-1',
        costPrice: 50,
        sellingPrice: 100,
        stock: 0,
        lowStockThreshold: 5,
        updatedAt: '2026-12-03T00:00:00Z',
      },
      {
        id: 11,
        name: 'Low Item',
        categoryId: 1,
        sku: 'LOW-1',
        costPrice: 50,
        sellingPrice: 100,
        stock: 2,
        lowStockThreshold: 5,
        updatedAt: '2026-12-03T00:00:00Z',
      },
      {
        id: 12,
        name: 'Healthy Item',
        categoryId: 1,
        sku: 'OK-1',
        costPrice: 50,
        sellingPrice: 100,
        stock: 20,
        lowStockThreshold: 5,
        updatedAt: '2026-12-03T00:00:00Z',
      },
    ];

    const externalLoans: ExternalLoan[] = [
      {
        id: 50,
        lenderName: 'GLoan',
        accountRef: 'GL-101',
        trackingMode: 'installment',
        totalDue: 6000,
        monthlyAmount: 2000,
        totalInstallments: 3,
        nextDueDate: '2026-12-04',
        notes: '',
        status: 'active',
        payments: [],
        createdAt: '2026-11-04T00:00:00Z',
        updatedAt: '2026-11-04T00:00:00Z',
      },
    ];

    const alerts = computeAdminNotifications(
      loans,
      inventory,
      3,
      '2026-12-03',
      externalLoans
    );
    expect(alerts.map((a) => a.kind)).toEqual([
      'payment_overdue',
      'stock_out',
      'external_payment_due',
      'payment_due',
      'stock_low',
    ]);
    expect(alerts.some((a) => a.title.includes('Healthy Item'))).toBe(false);
  });
});
