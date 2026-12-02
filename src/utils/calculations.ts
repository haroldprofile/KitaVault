import type {
  InstallmentRecord,
  InterestType,
  Loan,
  ProcessingFeeType,
} from '../types';

export function round2(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

const phpFormatter = new Intl.NumberFormat('en-PH', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatPHP(val: number): string {
  const safe = round2(val);
  const sign = safe < 0 ? '-' : '';
  return `${sign}₱${phpFormatter.format(Math.abs(safe))}`;
}

export function formatPercent(val: number): string {
  return `${round2(val).toFixed(2)}%`;
}

/**
 * Adds N calendar months to YYYY-MM-DD, clamping day to the target month's last day.
 */
export function addMonthsToIsoDate(isoDate: string, monthsToAdd: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const targetMonthIndex = m - 1 + monthsToAdd;
  const targetYear = y + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const lastDayOfTarget = new Date(targetYear, normalizedMonth + 1, 0).getDate();
  const clampedDay = Math.min(d, lastDayOfTarget);
  const mm = String(normalizedMonth + 1).padStart(2, '0');
  const dd = String(clampedDay).padStart(2, '0');
  return `${targetYear}-${mm}-${dd}`;
}

export function toLocalIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface LoanCalcInput {
  principal: number;
  months: number;
  baseRate: number;
  markupRate: number;
  interestType: InterestType;
  processingFeeType: ProcessingFeeType;
  processingFeeValue: number;
  docStampTax: number;
  disbursementDate: string; // YYYY-MM-DD
}

export interface LoanCalcResult {
  principal: number;
  months: number;
  baseRate: number;
  markupRate: number;
  combinedRate: number;
  processingFeeAmount: number;
  docStampTax: number;
  totalUpfrontFees: number;
  netDisbursement: number;
  customerTotalInterest: number;
  totalRepayment: number;
  monthlyInstallment: number;
  baseTotalInterest: number;
  adminTotalMarkupEarnings: number;
  adminTotalUpfrontAndMarkup: number;
  installments: InstallmentRecord[];
}

export function calculateLoan(input: LoanCalcInput): LoanCalcResult {
  const principal = Math.max(0, round2(input.principal));
  const months = Math.max(1, Math.floor(input.months));
  const baseRate = Math.max(0, round2(input.baseRate));
  const markupRate = Math.max(0, round2(input.markupRate));
  const combinedRate = round2(baseRate + markupRate);

  const processingFeeAmount =
    input.processingFeeType === 'percent'
      ? round2(principal * (Math.max(0, input.processingFeeValue) / 100))
      : round2(Math.max(0, input.processingFeeValue));
  const docStampTax = round2(Math.max(0, input.docStampTax));
  const totalUpfrontFees = round2(processingFeeAmount + docStampTax);
  const netDisbursement = round2(Math.max(0, principal - totalUpfrontFees));

  const installments: InstallmentRecord[] = [];
  let customerTotalInterest = 0;
  let totalRepayment = 0;
  let monthlyInstallment = 0;
  let baseTotalInterest = 0;
  let adminTotalMarkupEarnings = 0;

  if (input.interestType === 'flat') {
    customerTotalInterest = round2(principal * (combinedRate / 100) * months);
    totalRepayment = round2(principal + customerTotalInterest);
    monthlyInstallment = round2(totalRepayment / months);
    adminTotalMarkupEarnings = round2(principal * (markupRate / 100) * months);
    baseTotalInterest = round2(customerTotalInterest - adminTotalMarkupEarnings);

    let accPrincipal = 0;
    let accBaseInterest = 0;
    let accMarkupInterest = 0;

    for (let i = 1; i <= months; i++) {
      const isLast = i === months;
      const principalPortion = isLast
        ? round2(principal - accPrincipal)
        : round2(principal / months);
      const markupInterestPortion = isLast
        ? round2(adminTotalMarkupEarnings - accMarkupInterest)
        : round2(adminTotalMarkupEarnings / months);
      const baseInterestPortion = isLast
        ? round2(baseTotalInterest - accBaseInterest)
        : round2(baseTotalInterest / months);
      const interestPortion = round2(baseInterestPortion + markupInterestPortion);
      const amount = round2(principalPortion + interestPortion);

      accPrincipal = round2(accPrincipal + principalPortion);
      accBaseInterest = round2(accBaseInterest + baseInterestPortion);
      accMarkupInterest = round2(accMarkupInterest + markupInterestPortion);

      installments.push({
        index: i,
        dueDate: addMonthsToIsoDate(input.disbursementDate, i),
        amount,
        principalPortion,
        interestPortion,
        baseInterestPortion,
        markupInterestPortion,
        paid: false,
      });
    }
  } else {
    // Diminishing balance via standard monthly PMT at combined monthly rate
    const r = combinedRate / 100;
    const pmt =
      r === 0
        ? round2(principal / months)
        : round2(
            (principal * (r * Math.pow(1 + r, months))) /
              (Math.pow(1 + r, months) - 1)
          );
    const markupRatio = combinedRate > 0 ? markupRate / combinedRate : 0;

    let balance = principal;
    for (let i = 1; i <= months; i++) {
      const isLast = i === months;
      const interestPortion = round2(balance * r);
      const principalPortion = isLast
        ? round2(balance)
        : round2(Math.min(balance, pmt - interestPortion));
      const amount = round2(principalPortion + interestPortion);
      const markupInterestPortion = round2(interestPortion * markupRatio);
      const baseInterestPortion = round2(interestPortion - markupInterestPortion);

      balance = round2(Math.max(0, balance - principalPortion));

      customerTotalInterest = round2(customerTotalInterest + interestPortion);
      baseTotalInterest = round2(baseTotalInterest + baseInterestPortion);
      adminTotalMarkupEarnings = round2(
        adminTotalMarkupEarnings + markupInterestPortion
      );

      installments.push({
        index: i,
        dueDate: addMonthsToIsoDate(input.disbursementDate, i),
        amount,
        principalPortion,
        interestPortion,
        baseInterestPortion,
        markupInterestPortion,
        paid: false,
      });
    }

    totalRepayment = round2(principal + customerTotalInterest);
    monthlyInstallment = pmt;
  }

  return {
    principal,
    months,
    baseRate,
    markupRate,
    combinedRate,
    processingFeeAmount,
    docStampTax,
    totalUpfrontFees,
    netDisbursement,
    customerTotalInterest,
    totalRepayment,
    monthlyInstallment,
    baseTotalInterest,
    adminTotalMarkupEarnings,
    adminTotalUpfrontAndMarkup: round2(totalUpfrontFees + adminTotalMarkupEarnings),
    installments,
  };
}

export interface LoanEarningsSummary {
  activePrincipal: number;
  totalLoansCount: number;
  activeLoansCount: number;
  realizedEarnings: number;
  projectedEarnings: number;
  totalAdminEarnings: number;
}

export function getLoanEarningsSummary(loans: Loan[]): LoanEarningsSummary {
  let activePrincipal = 0;
  let activeLoansCount = 0;
  let realizedEarnings = 0;
  let projectedEarnings = 0;

  for (const loan of loans) {
    if (loan.status === 'active') {
      activeLoansCount += 1;
      const unpaidPrincipal = loan.installments
        .filter((inst) => !inst.paid)
        .reduce((sum, inst) => sum + inst.principalPortion, 0);
      activePrincipal = round2(activePrincipal + unpaidPrincipal);
    }

    // Upfront fees are realized immediately on loan disbursement
    realizedEarnings = round2(realizedEarnings + (loan.totalUpfrontFees || 0));

    for (const inst of loan.installments) {
      if (inst.paid) {
        realizedEarnings = round2(realizedEarnings + inst.markupInterestPortion);
      } else {
        projectedEarnings = round2(projectedEarnings + inst.markupInterestPortion);
      }
    }
  }

  return {
    activePrincipal,
    totalLoansCount: loans.length,
    activeLoansCount,
    realizedEarnings,
    projectedEarnings,
    totalAdminEarnings: round2(realizedEarnings + projectedEarnings),
  };
}

export type BudgetStatusColor = 'emerald' | 'amber' | 'coral';

export interface BudgetProgress {
  percent: number;
  status: BudgetStatusColor;
  remaining: number;
}

export function getBudgetProgress(spent: number, limit: number): BudgetProgress {
  const safeSpent = Math.max(0, round2(spent));
  const safeLimit = Math.max(0, round2(limit));
  const remaining = round2(safeLimit - safeSpent);

  if (safeLimit === 0) {
    return {
      percent: safeSpent > 0 ? 100 : 0,
      status: safeSpent > 0 ? 'coral' : 'emerald',
      remaining,
    };
  }

  const percent = round2((safeSpent / safeLimit) * 100);
  let status: BudgetStatusColor = 'emerald';
  if (percent > 90) {
    status = 'coral';
  } else if (percent >= 75) {
    status = 'amber';
  }

  return { percent, status, remaining };
}

export function calculateNetCashflow(
  realizedLoanEarnings: number,
  storeNetProfit: number,
  businessExpenses: number
): number {
  return round2(realizedLoanEarnings + storeNetProfit - businessExpenses);
}

/**
 * Returns Monday..Sunday range (YYYY-MM-DD) containing referenceDate.
 */
export function getWeekRange(referenceDate: Date = new Date()): {
  start: string;
  end: string;
} {
  const day = referenceDate.getDay(); // 0 (Sun) .. 6 (Sat)
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const start = new Date(referenceDate);
  start.setDate(referenceDate.getDate() + diffToMonday);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return {
    start: toLocalIsoDate(start),
    end: toLocalIsoDate(end),
  };
}

/**
 * Returns 1st..last day range (YYYY-MM-DD) of referenceDate's month.
 */
export function getMonthRange(referenceDate: Date = new Date()): {
  start: string;
  end: string;
} {
  const y = referenceDate.getFullYear();
  const m = referenceDate.getMonth();
  const start = new Date(y, m, 1);
  const end = new Date(y, m + 1, 0);
  return {
    start: toLocalIsoDate(start),
    end: toLocalIsoDate(end),
  };
}

export function isDateInRange(dateStr: string, start: string, end: string): boolean {
  if (!dateStr) return false;
  if (start && dateStr < start) return false;
  if (end && dateStr > end) return false;
  return true;
}
