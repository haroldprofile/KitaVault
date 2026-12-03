import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRight,
  Calculator,
  Lock,
  NotebookPen,
  ShieldCheck,
  Store,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { db, getExternalLoanSummary } from '../../db/database';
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

export function HomeHub() {
  const { isAdminMode, setShowPinModal, settings, openModule } = useApp();

  const loans = useLiveQuery(() => db.loans.toArray(), [], []);
  const inventory = useLiveQuery(() => db.inventory.toArray(), [], []);
  const sales = useLiveQuery(() => db.sales.toArray(), [], []);
  const expenses = useLiveQuery(() => db.expenses.toArray(), [], []);
  const externalLoans = useLiveQuery(() => db.externalLoans.toArray(), [], []);
  const personalNotes = useLiveQuery(() => db.personalNotes.toArray(), [], []);

  const externalStats = useMemo(() => {
    let activeCount = 0;
    let remainingTotal = 0;
    for (const el of externalLoans) {
      if (el.status === 'active') {
        activeCount += 1;
        remainingTotal = round2(
          remainingTotal + getExternalLoanSummary(el).remainingBalance
        );
      }
    }
    return {
      activeCount,
      remainingTotal,
      notesCount: personalNotes.length,
    };
  }, [externalLoans, personalNotes]);

  const loanSummary = useMemo(() => getLoanEarningsSummary(loans), [loans]);

  const storeStats = useMemo(() => {
    const totalProfit = round2(
      sales.reduce((sum, s) => sum + (s.netProfit || 0), 0)
    );
    const totalRevenue = round2(
      sales.reduce((sum, s) => sum + (s.totalRevenue || 0), 0)
    );
    const lowStockCount = inventory.filter(
      (i) => i.stock <= i.lowStockThreshold
    ).length;
    return { totalProfit, totalRevenue, lowStockCount };
  }, [sales, inventory]);

  const monthlyBudget = useMemo(() => {
    const { start, end } = getMonthRange();
    const monthlyExpenses = expenses.filter((e) =>
      isDateInRange(e.date, start, end)
    );
    const totalSpent = round2(
      monthlyExpenses.reduce((sum, e) => sum + e.amount, 0)
    );
    return {
      totalSpent,
      progress: getBudgetProgress(totalSpent, settings.monthlyBudgetLimit),
    };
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

  return (
    <div className="animate-fade-up space-y-6">
      {/* Midnight Navy Hero Card (~65% Navy, Emerald & Gold accents) */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-primary via-[#102957] to-brand-secondary p-6 text-white shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white p-2 shadow-md ring-2 ring-brand-gold/60">
              <img
                src="/logo-mark.png"
                alt="KitaVault Logo"
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-brand-emerald">
                <ShieldCheck className="h-3.5 w-3.5" />
                {isAdminMode
                  ? 'Admin Mode · Full Business Insights'
                  : 'Customer-Facing Safe Mode'}
              </div>
              <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight">
                Choose a Workspace
              </h1>
              <p className="text-xs text-slate-300">
                Select Lending, POS Mini-Store, or Expense Tracker to open its
                dedicated dashboard.
              </p>
            </div>
          </div>

          {!isAdminMode && (
            <button
              type="button"
              onClick={() => setShowPinModal(true)}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-brand-gold/50 bg-brand-gold px-4 py-2 text-xs font-extrabold text-brand-primary shadow-sm transition-all hover:bg-brand-gold-hover active:scale-95"
            >
              <Lock className="h-3.5 w-3.5" />
              Unlock Admin View
            </button>
          )}
        </div>

        {/* Admin Executive Combined Strip */}
        {isAdminMode && (
          <div className="mt-5 grid grid-cols-1 gap-3 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-xs sm:grid-cols-3">
            <div>
              <p className="text-[11px] font-semibold text-slate-300 uppercase">
                Combined Net Cashflow
              </p>
              <p className="mt-0.5 text-xl font-extrabold text-brand-emerald tabular-nums">
                {formatPHP(netCashflow)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-slate-300 uppercase">
                Loan + Store Realized Profit
              </p>
              <p className="mt-0.5 text-xl font-extrabold text-brand-gold tabular-nums">
                {formatPHP(
                  round2(loanSummary.realizedEarnings + storeStats.totalProfit)
                )}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-slate-300 uppercase">
                Monthly Budget Remaining
              </p>
              <p className="mt-0.5 text-xl font-extrabold text-white tabular-nums">
                {formatPHP(monthlyBudget.progress.remaining)}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Dedicated Module Cards (4th Admin-only My Payments card hidden in Safe Mode) */}
      <section
        className={`grid grid-cols-1 gap-4 ${
          isAdminMode ? 'md:grid-cols-2 lg:grid-cols-4' : 'md:grid-cols-3'
        }`}
      >
        {/* Card 1: Lending & Loans */}
        <button
          type="button"
          onClick={() => openModule('loan')}
          className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-primary/40 hover:shadow-lg active:scale-[0.98]"
        >
          <div>
            <div className="flex items-center justify-between">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-primary text-brand-gold shadow-xs">
                <Calculator className="h-6 w-6" />
              </div>
              <span className="rounded-full bg-brand-primary/10 px-2.5 py-1 text-[11px] font-bold text-brand-primary tabular-nums">
                {loanSummary.activeLoansCount} Active
              </span>
            </div>

            <h2 className="mt-4 text-lg font-extrabold text-brand-primary">
              Lending & Loans
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Amortization calculator, customer receipts, per-payment receipts,
              and active ledger.
            </p>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-3.5">
            {isAdminMode ? (
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Partition Earned</span>
                <span className="font-extrabold text-brand-emerald-dark tabular-nums">
                  {formatPHP(loanSummary.realizedEarnings)}
                </span>
              </div>
            ) : (
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Standard Monthly Rate</span>
                <span className="font-extrabold text-brand-primary tabular-nums">
                  {(
                    settings.defaultBaseRate + settings.defaultMarkupRate
                  ).toFixed(2)}
                  %
                </span>
              </div>
            )}
            <div className="mt-3 flex items-center justify-between text-xs font-extrabold text-brand-primary">
              <span>Open Lending Dashboard</span>
              <ArrowRight className="h-4 w-4 text-brand-gold transition-transform group-hover:translate-x-1" />
            </div>
          </div>
        </button>

        {/* Card 2: POS Mini-Store */}
        <button
          type="button"
          onClick={() => openModule('store')}
          className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-emerald/60 hover:shadow-lg active:scale-[0.98]"
        >
          <div>
            <div className="flex items-center justify-between">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-emerald-dark text-white shadow-xs">
                <Store className="h-6 w-6" />
              </div>
              <span
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold tabular-nums ${
                  storeStats.lowStockCount > 0
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-emerald-50 text-brand-emerald-dark'
                }`}
              >
                {storeStats.lowStockCount > 0
                  ? `${storeStats.lowStockCount} Low Stock`
                  : `${inventory.length} Items`}
              </span>
            </div>

            <h2 className="mt-4 text-lg font-extrabold text-brand-primary">
              POS Mini-Store
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Product photos, POS checkout, BNPL installment bridge, and
              outbound stock logs.
            </p>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-3.5">
            {isAdminMode ? (
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Store Net Profit</span>
                <span className="font-extrabold text-brand-emerald-dark tabular-nums">
                  {formatPHP(storeStats.totalProfit)}
                </span>
              </div>
            ) : (
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Available Products</span>
                <span className="font-extrabold text-brand-primary tabular-nums">
                  {inventory.filter((i) => i.stock > 0).length} In Stock
                </span>
              </div>
            )}
            <div className="mt-3 flex items-center justify-between text-xs font-extrabold text-brand-primary">
              <span>Open Store Dashboard</span>
              <ArrowRight className="h-4 w-4 text-brand-emerald-dark transition-transform group-hover:translate-x-1" />
            </div>
          </div>
        </button>

        {/* Card 3: Budget & Expense Tracker */}
        <button
          type="button"
          onClick={() => openModule('expenses')}
          className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-gold/80 hover:shadow-lg active:scale-[0.98]"
        >
          <div>
            <div className="flex items-center justify-between">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-gold text-brand-primary shadow-xs">
                <Wallet className="h-6 w-6" />
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700 tabular-nums">
                {monthlyBudget.progress.percent.toFixed(0)}% Used
              </span>
            </div>

            <h2 className="mt-4 text-lg font-extrabold text-brand-primary">
              Budget & Expenses
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Weekly & monthly spending caps, category progress bars, and
              cashflow tracking.
            </p>
          </div>

          <div className="mt-5 border-t border-slate-100 pt-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-500">This Month Spent</span>
              <span className="font-extrabold text-brand-primary tabular-nums">
                {formatPHP(monthlyBudget.totalSpent)}
              </span>
            </div>
            <div className="mt-3 flex items-center justify-between text-xs font-extrabold text-brand-primary">
              <span>Open Expenses Dashboard</span>
              <TrendingUp className="h-4 w-4 text-brand-gold transition-transform group-hover:translate-x-1" />
            </div>
          </div>
        </button>

        {/* Card 4 (Admin Only): My Payments & Notes */}
        {isAdminMode && (
          <button
            type="button"
            onClick={() => openModule('mypayments')}
            className="group flex flex-col justify-between rounded-2xl border border-brand-primary/20 bg-white p-5 text-left shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-primary hover:shadow-lg active:scale-[0.98]"
          >
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-primary to-brand-secondary text-brand-emerald shadow-xs">
                  <NotebookPen className="h-6 w-6" />
                </div>
                <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[10px] font-extrabold text-amber-900 uppercase">
                  Admin Only
                </span>
              </div>

              <h2 className="mt-4 text-lg font-extrabold text-brand-primary">
                My Payments &amp; Notes
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Track your own loans from lending apps, upload payment receipts,
                and keep personal notes.
              </p>
            </div>

            <div className="mt-5 border-t border-slate-100 pt-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">
                  {externalStats.activeCount} App(s) · {externalStats.notesCount}{' '}
                  Notes
                </span>
                <span className="font-extrabold text-brand-primary tabular-nums">
                  {formatPHP(externalStats.remainingTotal)}
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between text-xs font-extrabold text-brand-primary">
                <span>Open My Payments</span>
                <ArrowRight className="h-4 w-4 text-brand-emerald-dark transition-transform group-hover:translate-x-1" />
              </div>
            </div>
          </button>
        )}
      </section>
    </div>
  );
}
