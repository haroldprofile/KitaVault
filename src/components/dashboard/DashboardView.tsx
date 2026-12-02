import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Calculator,
  CalendarClock,
  Lock,
  ShieldCheck,
  Store,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { db } from '../../db/database';
import { useApp } from '../../context/AppContext';
import {
  calculateNetCashflow,
  formatPHP,
  getBudgetProgress,
  getLoanEarningsSummary,
  getMonthRange,
  isDateInRange,
  round2,
} from '../../utils/calculations';

export function DashboardView() {
  const { isAdminMode, setShowPinModal, settings, setActiveTab } = useApp();

  const loans = useLiveQuery(() => db.loans.toArray(), [], []);
  const inventory = useLiveQuery(() => db.inventory.toArray(), [], []);
  const sales = useLiveQuery(() => db.sales.toArray(), [], []);
  const expenses = useLiveQuery(() => db.expenses.toArray(), [], []);

  const loanSummary = useMemo(() => getLoanEarningsSummary(loans), [loans]);

  const storeStats = useMemo(() => {
    const totalProfit = round2(
      sales.reduce((sum, s) => sum + (s.netProfit || 0), 0)
    );
    const totalRevenue = round2(
      sales.reduce((sum, s) => sum + (s.totalRevenue || 0), 0)
    );
    const lowStockItems = inventory.filter(
      (item) => item.stock <= item.lowStockThreshold
    );
    return { totalProfit, totalRevenue, lowStockItems };
  }, [sales, inventory]);

  const monthlyBudget = useMemo(() => {
    const { start, end } = getMonthRange();
    const monthlyExpenses = expenses.filter((e) =>
      isDateInRange(e.date, start, end)
    );
    const totalSpent = round2(
      monthlyExpenses.reduce((sum, e) => sum + e.amount, 0)
    );
    const businessSpent = round2(
      monthlyExpenses
        .filter((e) => e.scope === 'business')
        .reduce((sum, e) => sum + e.amount, 0)
    );
    const progress = getBudgetProgress(totalSpent, settings.monthlyBudgetLimit);
    return { totalSpent, businessSpent, progress };
  }, [expenses, settings.monthlyBudgetLimit]);

  const totalBusinessExpenses = useMemo(
    () =>
      round2(
        expenses
          .filter((e) => e.scope === 'business')
          .reduce((sum, e) => sum + e.amount, 0)
      ),
    [expenses]
  );

  const netCashflow = useMemo(
    () =>
      calculateNetCashflow(
        loanSummary.realizedEarnings,
        storeStats.totalProfit,
        totalBusinessExpenses
      ),
    [loanSummary.realizedEarnings, storeStats.totalProfit, totalBusinessExpenses]
  );

  const upcomingInstallments = useMemo(() => {
    const list: {
      loanId: number;
      loanCode: string;
      customerName: string;
      dueDate: string;
      amount: number;
      index: number;
    }[] = [];

    for (const loan of loans) {
      if (loan.status !== 'active') continue;
      const nextUnpaid = loan.installments.find((i) => !i.paid);
      if (nextUnpaid && loan.id !== undefined) {
        list.push({
          loanId: loan.id,
          loanCode: loan.loanCode,
          customerName: loan.customerName,
          dueDate: nextUnpaid.dueDate,
          amount: nextUnpaid.amount,
          index: nextUnpaid.index,
        });
      }
    }
    return list.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 5);
  }, [loans]);

  // CUSTOMER-FACING SAFE MODE VIEW (Strictly hides profit, markup splits, COGS, cashflow)
  if (!isAdminMode) {
    return (
      <div className="space-y-5">
        <section className="rounded-2xl bg-gradient-to-br from-brand-primary to-brand-secondary p-6 text-white shadow-md">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-xl">
              <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Customer-Facing Safe Mode
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight">
                Welcome to KitaVault
              </h1>
              <p className="mt-1.5 text-sm text-slate-200">
                Transparent micro-loan estimates, installment receipts, and
                retail store checkout — all working 100% offline.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPinModal(true)}
              className="flex items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-white/20"
            >
              <Lock className="h-3.5 w-3.5" />
              Unlock Admin View
            </button>
          </div>

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <button
              type="button"
              onClick={() => setActiveTab('loan')}
              className="flex items-center justify-between rounded-xl bg-accent-coral px-4 py-3.5 text-left font-bold text-white shadow-sm transition-colors hover:bg-accent-coral-hover"
            >
              <div className="flex items-center gap-3">
                <Calculator className="h-5 w-5" />
                <div>
                  <div className="text-sm">Loan Calculator</div>
                  <div className="text-[11px] font-medium text-orange-100">
                    Compute monthly dues
                  </div>
                </div>
              </div>
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('store')}
              className="flex items-center justify-between rounded-xl bg-white/15 px-4 py-3.5 text-left font-bold text-white transition-colors hover:bg-white/25"
            >
              <div className="flex items-center gap-3">
                <Store className="h-5 w-5 text-emerald-300" />
                <div>
                  <div className="text-sm">POS Mini-Store</div>
                  <div className="text-[11px] font-medium text-slate-200">
                    {inventory.length} items in catalog
                  </div>
                </div>
              </div>
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('expenses')}
              className="flex items-center justify-between rounded-xl bg-white/15 px-4 py-3.5 text-left font-bold text-white transition-colors hover:bg-white/25"
            >
              <div className="flex items-center gap-3">
                <Wallet className="h-5 w-5 text-sky-200" />
                <div>
                  <div className="text-sm">Budget Tracker</div>
                  <div className="text-[11px] font-medium text-slate-200">
                    Log & monitor expenses
                  </div>
                </div>
              </div>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </section>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-800">
                Active Loan Accounts
              </h2>
              <span className="rounded-full bg-brand-primary/10 px-2.5 py-0.5 text-xs font-bold text-brand-primary tabular-nums">
                {loanSummary.activeLoansCount} Active
              </span>
            </div>
            {upcomingInstallments.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">
                No upcoming loan installments right now.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100">
                {upcomingInstallments.map((item) => (
                  <li
                    key={`${item.loanId}-${item.index}`}
                    className="flex items-center justify-between py-2.5 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-slate-800">
                        {item.customerName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {item.loanCode} · Installment #{item.index} · Due{' '}
                        {item.dueDate}
                      </p>
                    </div>
                    <span className="font-bold text-brand-primary tabular-nums">
                      {formatPHP(item.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-800">
                Store Catalog Snapshot
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('store')}
                className="text-xs font-bold text-accent-coral hover:underline"
              >
                Open Store
              </button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-slate-50 p-3.5">
                <p className="text-xs font-medium text-slate-500">
                  Available Products
                </p>
                <p className="mt-1 text-xl font-extrabold text-brand-primary tabular-nums">
                  {inventory.filter((i) => i.stock > 0).length}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 p-3.5">
                <p className="text-xs font-medium text-slate-500">
                  Combined Loan Rate
                </p>
                <p className="mt-1 text-xl font-extrabold text-brand-primary tabular-nums">
                  {(
                    settings.defaultBaseRate + settings.defaultMarkupRate
                  ).toFixed(2)}
                  %
                  <span className="text-xs font-medium text-slate-500">/mo</span>
                </p>
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Installment checkout (BNPL) is available directly from the Store
              POS cart.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // ADMIN UNLOCKED EXECUTIVE DASHBOARD
  const budgetBarClass =
    monthlyBudget.progress.status === 'coral'
      ? 'bg-red-500'
      : monthlyBudget.progress.status === 'amber'
        ? 'bg-amber-500'
        : 'bg-accent-emerald';

  return (
    <div className="space-y-5">
      {/* Top KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Active Loan Principal
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-primary/10 text-brand-primary">
              <Banknote className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-extrabold text-brand-primary tabular-nums">
            {formatPHP(loanSummary.activePrincipal)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {loanSummary.activeLoansCount} active / {loanSummary.totalLoansCount}{' '}
            total loans
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-emerald-800 uppercase">
              Partition Earnings
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-emerald/20 text-emerald-700">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-extrabold text-emerald-700 tabular-nums">
            {formatPHP(loanSummary.realizedEarnings)}
          </p>
          <p className="mt-1 text-xs font-medium text-emerald-700/80 tabular-nums">
            Realized · Projected: {formatPHP(loanSummary.projectedEarnings)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Store Net Profit
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-emerald/15 text-emerald-600">
              <Store className="h-4 w-4" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-extrabold text-emerald-600 tabular-nums">
            {formatPHP(storeStats.totalProfit)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Gross Sales: {formatPHP(storeStats.totalRevenue)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Remaining Monthly Budget
            </span>
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-100 text-accent-coral">
              <Wallet className="h-4 w-4" />
            </div>
          </div>
          <p
            className={`mt-2 text-2xl font-extrabold tabular-nums ${
              monthlyBudget.progress.remaining < 0
                ? 'text-red-600'
                : 'text-slate-900'
            }`}
          >
            {formatPHP(monthlyBudget.progress.remaining)}
          </p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all duration-300 ${budgetBarClass}`}
              style={{
                width: `${Math.min(100, monthlyBudget.progress.percent)}%`,
              }}
            />
          </div>
          <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
            {monthlyBudget.progress.percent.toFixed(1)}% of{' '}
            {formatPHP(settings.monthlyBudgetLimit)} used
          </p>
        </div>
      </section>

      {/* Net Cashflow Banner */}
      <section className="rounded-2xl bg-gradient-to-r from-brand-primary to-brand-secondary p-5 text-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-wide text-emerald-300 uppercase">
              Admin Net Cashflow Summary
            </p>
            <p className="mt-1 text-3xl font-extrabold tabular-nums">
              {formatPHP(netCashflow)}
            </p>
            <p className="mt-1 text-xs text-slate-300 tabular-nums">
              ({formatPHP(loanSummary.realizedEarnings)} Loan Earnings +{' '}
              {formatPHP(storeStats.totalProfit)} Store Profit) −{' '}
              {formatPHP(totalBusinessExpenses)} Business Expenses
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('loan')}
              className="rounded-xl bg-accent-coral px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-accent-coral-hover"
            >
              + New Loan
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('store')}
              className="rounded-xl bg-white/15 px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-white/25"
            >
              Open POS
            </button>
          </div>
        </div>
      </section>

      {/* Alerts & Upcoming Schedule */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-brand-primary" />
              <h2 className="text-sm font-bold text-slate-800">
                Upcoming Installments
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('loan')}
              className="text-xs font-bold text-accent-coral hover:underline"
            >
              View Ledger
            </button>
          </div>
          {upcomingInstallments.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">
              All active loan installments are settled.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {upcomingInstallments.map((item) => (
                <li
                  key={`${item.loanId}-${item.index}`}
                  className="flex items-center justify-between py-2.5 text-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-800">
                      {item.customerName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {item.loanCode} · Month {item.index} · Due {item.dueDate}
                    </p>
                  </div>
                  <span className="font-bold text-brand-primary tabular-nums">
                    {formatPHP(item.amount)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              <h2 className="text-sm font-bold text-slate-800">
                Low-Stock Alerts
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('store')}
              className="text-xs font-bold text-accent-coral hover:underline"
            >
              Manage Stock
            </button>
          </div>
          {storeStats.lowStockItems.length === 0 ? (
            <p className="mt-4 text-sm text-slate-500">
              All inventory items are well stocked.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {storeStats.lowStockItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between py-2.5 text-sm"
                >
                  <div>
                    <p className="font-semibold text-slate-800">{item.name}</p>
                    <p className="text-xs text-slate-500">
                      SKU: {item.sku} · Alert threshold: {item.lowStockThreshold}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                      item.stock === 0
                        ? 'bg-red-100 text-red-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {item.stock} left
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
