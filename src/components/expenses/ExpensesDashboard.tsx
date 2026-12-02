import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Lock, PlusCircle, TrendingUp, Wallet } from 'lucide-react';
import { db } from '../../db/database';
import { useApp } from '../../context/AppContext';
import {
  calculateNetCashflow,
  formatPHP,
  getBudgetProgress,
  getLoanEarningsSummary,
  getMonthRange,
  getWeekRange,
  isDateInRange,
  round2,
} from '../../utils/calculations';

export function ExpensesDashboard() {
  const { isAdminMode, setShowPinModal, settings, setExpensesTab } = useApp();
  const expenses = useLiveQuery(() => db.expenses.toArray(), [], []);
  const loans = useLiveQuery(() => db.loans.toArray(), [], []);
  const sales = useLiveQuery(() => db.sales.toArray(), [], []);

  const weekSummary = useMemo(() => {
    const { start, end } = getWeekRange();
    const spent = round2(
      expenses
        .filter((e) => isDateInRange(e.date, start, end))
        .reduce((s, e) => s + e.amount, 0)
    );
    return {
      spent,
      progress: getBudgetProgress(spent, settings.weeklyBudgetLimit),
    };
  }, [expenses, settings.weeklyBudgetLimit]);

  const monthSummary = useMemo(() => {
    const { start, end } = getMonthRange();
    const spent = round2(
      expenses
        .filter((e) => isDateInRange(e.date, start, end))
        .reduce((s, e) => s + e.amount, 0)
    );
    return {
      spent,
      progress: getBudgetProgress(spent, settings.monthlyBudgetLimit),
    };
  }, [expenses, settings.monthlyBudgetLimit]);

  const cashflow = useMemo(() => {
    const loanEarnings = getLoanEarningsSummary(loans).realizedEarnings;
    const storeProfit = round2(
      sales.reduce((s, sale) => s + (sale.netProfit || 0), 0)
    );
    const businessExpenses = round2(
      expenses
        .filter((e) => e.scope === 'business')
        .reduce((s, e) => s + e.amount, 0)
    );
    return {
      loanEarnings,
      storeProfit,
      businessExpenses,
      net: calculateNetCashflow(loanEarnings, storeProfit, businessExpenses),
    };
  }, [loans, sales, expenses]);

  const barClass = (status: 'emerald' | 'amber' | 'coral') =>
    status === 'coral'
      ? 'bg-alert-red'
      : status === 'amber'
        ? 'bg-brand-gold'
        : 'bg-brand-emerald';

  return (
    <div className="animate-fade-up space-y-5">
      <section className="rounded-2xl bg-gradient-to-r from-brand-primary to-brand-secondary p-5 text-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-brand-emerald">
              <Wallet className="h-3.5 w-3.5" />
              Expense & Budget Dashboard
            </span>
            <h1 className="mt-1.5 text-xl font-extrabold">
              Weekly & Monthly Cash Control
            </h1>
            <p className="text-xs text-slate-300">
              Monitor category limits and overall business net cashflow
            </p>
          </div>
          <button
            type="button"
            onClick={() => setExpensesTab('tracker')}
            className="flex min-h-[44px] items-center gap-2 rounded-xl bg-brand-gold px-4 py-2 text-xs font-extrabold text-brand-primary shadow-xs hover:bg-brand-gold-hover active:scale-95"
          >
            <PlusCircle className="h-4 w-4" />
            Log Expense & View History
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase">
              This Week Budget
            </span>
            <span className="text-xs font-bold text-slate-500 tabular-nums">
              {weekSummary.progress.percent.toFixed(1)}%
            </span>
          </div>
          <p className="mt-2 text-2xl font-extrabold text-brand-primary tabular-nums">
            {formatPHP(weekSummary.spent)}{' '}
            <span className="text-xs font-semibold text-slate-400">
              / {formatPHP(settings.weeklyBudgetLimit)}
            </span>
          </p>
          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all duration-300 ${barClass(
                weekSummary.progress.status
              )}`}
              style={{ width: `${Math.min(100, weekSummary.progress.percent)}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {formatPHP(weekSummary.progress.remaining)} remaining this week
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-500 uppercase">
              This Month Budget
            </span>
            <span className="text-xs font-bold text-slate-500 tabular-nums">
              {monthSummary.progress.percent.toFixed(1)}%
            </span>
          </div>
          <p className="mt-2 text-2xl font-extrabold text-brand-primary tabular-nums">
            {formatPHP(monthSummary.spent)}{' '}
            <span className="text-xs font-semibold text-slate-400">
              / {formatPHP(settings.monthlyBudgetLimit)}
            </span>
          </p>
          <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all duration-300 ${barClass(
                monthSummary.progress.status
              )}`}
              style={{
                width: `${Math.min(100, monthSummary.progress.percent)}%`,
              }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            {formatPHP(monthSummary.progress.remaining)} remaining this month
          </p>
        </div>
      </div>

      {isAdminMode ? (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-xs">
          <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-800 uppercase">
            <TrendingUp className="h-4 w-4" />
            Admin Net Business Cashflow
          </div>
          <p className="mt-1.5 text-3xl font-extrabold text-brand-emerald-dark tabular-nums">
            {formatPHP(cashflow.net)}
          </p>
          <p className="mt-1 text-xs text-emerald-900/80 tabular-nums">
            ({formatPHP(cashflow.loanEarnings)} Loan Earnings +{' '}
            {formatPHP(cashflow.storeProfit)} Store Profit) −{' '}
            {formatPHP(cashflow.businessExpenses)} Business Expenses
          </p>
        </section>
      ) : (
        <section className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs text-slate-500">
            Net Business Cashflow is hidden in Customer Safe Mode.
          </p>
          <button
            type="button"
            onClick={() => setShowPinModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-primary px-3.5 py-2 text-xs font-bold text-white"
          >
            <Lock className="h-3.5 w-3.5 text-brand-gold" />
            Unlock Admin
          </button>
        </section>
      )}
    </div>
  );
}
