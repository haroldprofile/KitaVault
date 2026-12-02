import { describe, expect, it } from 'vitest';
import {
  addMonthsToIsoDate,
  calculateLoan,
  calculateNetCashflow,
  formatPHP,
  getBudgetProgress,
  getLoanEarningsSummary,
  round2,
} from '../calculations';
import type { Loan } from '../../types';

describe('calculations', () => {
  it('rounds and formats Philippine Peso with 2 decimals and comma separators', () => {
    expect(round2(1.005)).toBe(1.01);
    expect(formatPHP(20000)).toBe('₱20,000.00');
    expect(formatPHP(-1250.5)).toBe('-₱1,250.50');
  });

  it('handles month-end date clamping cleanly', () => {
    expect(addMonthsToIsoDate('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsToIsoDate('2026-01-31', 2)).toBe('2026-03-31');
  });

  it('calculates flat add-on loan with hidden partition and exact schedule reconciliation', () => {
    const res = calculateLoan({
      principal: 20000,
      months: 6,
      baseRate: 3,
      markupRate: 3,
      interestType: 'flat',
      processingFeeType: 'percent',
      processingFeeValue: 2,
      docStampTax: 150,
      disbursementDate: '2026-12-01',
    });

    expect(res.combinedRate).toBe(6);
    expect(res.customerTotalInterest).toBe(7200);
    expect(res.totalRepayment).toBe(27200);
    expect(res.monthlyInstallment).toBe(4533.33);
    expect(res.baseTotalInterest).toBe(3600);
    expect(res.adminTotalMarkupEarnings).toBe(3600);
    expect(res.processingFeeAmount).toBe(400);
    expect(res.totalUpfrontFees).toBe(550);
    expect(res.netDisbursement).toBe(19450);
    expect(res.adminTotalUpfrontAndMarkup).toBe(4150);

    const sumInstallments = round2(
      res.installments.reduce((s, inst) => s + inst.amount, 0)
    );
    const sumPrincipal = round2(
      res.installments.reduce((s, inst) => s + inst.principalPortion, 0)
    );
    const sumMarkup = round2(
      res.installments.reduce((s, inst) => s + inst.markupInterestPortion, 0)
    );
    expect(sumInstallments).toBe(27200);
    expect(sumPrincipal).toBe(20000);
    expect(sumMarkup).toBe(3600);
  });

  it('calculates diminishing balance PMT with proportional interest split', () => {
    const res = calculateLoan({
      principal: 10000,
      months: 3,
      baseRate: 2,
      markupRate: 4,
      interestType: 'diminishing',
      processingFeeType: 'fixed',
      processingFeeValue: 200,
      docStampTax: 0,
      disbursementDate: '2026-12-01',
    });

    expect(res.combinedRate).toBe(6);
    expect(res.netDisbursement).toBe(9800);
    const sumPrincipal = round2(
      res.installments.reduce((s, inst) => s + inst.principalPortion, 0)
    );
    const sumTotal = round2(
      res.installments.reduce((s, inst) => s + inst.amount, 0)
    );
    expect(sumPrincipal).toBe(10000);
    expect(sumTotal).toBe(res.totalRepayment);
    expect(res.adminTotalMarkupEarnings).toBeGreaterThan(res.baseTotalInterest);
    expect(
      round2(res.baseTotalInterest + res.adminTotalMarkupEarnings)
    ).toBe(res.customerTotalInterest);
  });

  it('supports 0% interest loans without NaN', () => {
    const res = calculateLoan({
      principal: 6000,
      months: 3,
      baseRate: 0,
      markupRate: 0,
      interestType: 'diminishing',
      processingFeeType: 'fixed',
      processingFeeValue: 0,
      docStampTax: 0,
      disbursementDate: '2026-12-01',
    });
    expect(res.monthlyInstallment).toBe(2000);
    expect(res.customerTotalInterest).toBe(0);
    expect(res.totalRepayment).toBe(6000);
  });

  it('computes realized vs projected earnings across installments and upfront fees', () => {
    const calc = calculateLoan({
      principal: 12000,
      months: 3,
      baseRate: 3,
      markupRate: 3,
      interestType: 'flat',
      processingFeeType: 'fixed',
      processingFeeValue: 300,
      docStampTax: 0,
      disbursementDate: '2026-12-01',
    });

    calc.installments[0].paid = true;
    const loan: Loan = {
      id: 1,
      loanCode: 'KV-001',
      customerName: 'Test',
      contactNumber: '0917',
      notes: '',
      disbursementMethod: 'Cash',
      disbursementDate: '2026-12-01',
      ...calc,
      interestType: 'flat',
      processingFeeType: 'fixed',
      processingFeeValue: 300,
      status: 'active',
      source: 'cash',
      createdAt: '2026-12-01T00:00:00.000Z',
    };

    const summary = getLoanEarningsSummary([loan]);
    // Upfront 300 + 1 paid month markup (360) = 660; remaining 2 months markup = 720
    expect(summary.realizedEarnings).toBe(660);
    expect(summary.projectedEarnings).toBe(720);
    expect(summary.activePrincipal).toBe(8000);
  });

  it('classifies budget thresholds and calculates net cashflow', () => {
    expect(getBudgetProgress(740, 1000).status).toBe('emerald');
    expect(getBudgetProgress(750, 1000).status).toBe('amber');
    expect(getBudgetProgress(900, 1000).status).toBe('amber');
    expect(getBudgetProgress(910, 1000).status).toBe('coral');
    expect(calculateNetCashflow(4000, 2500, 1200)).toBe(5300);
  });
});
