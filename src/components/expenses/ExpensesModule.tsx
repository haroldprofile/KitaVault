import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  LayoutDashboard,
  PlusCircle,
  Receipt,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db } from '../../db/database';
import type { PaymentMethod } from '../../types';
import {
  calculateNetCashflow,
  formatPHP,
  getBudgetProgress,
  getLoanEarningsSummary,
  getMonthRange,
  getWeekRange,
  isDateInRange,
  round2,
  toLocalIsoDate,
} from '../../utils/calculations';
import { ExpensesDashboard } from './ExpensesDashboard';

const PAYMENT_SOURCES: PaymentMethod[] = ['Cash', 'MariBank', 'GCash', 'Maya'];

export function ExpensesModule() {
  const { isAdminMode, settings, expensesTab, setExpensesTab, showToast } =
    useApp();
  const expenses = useLiveQuery(
    () => db.expenses.orderBy('date').reverse().toArray(),
    [],
    []
  );
  const loans = useLiveQuery(() => db.loans.toArray(), [], []);
  const sales = useLiveQuery(() => db.sales.toArray(), [], []);

  const [period, setPeriod] = useState<'week' | 'month' | 'custom'>('month');
  const defaultMonth = useMemo(() => getMonthRange(), []);
  const [customStart, setCustomStart] = useState(defaultMonth.start);
  const [customEnd, setCustomEnd] = useState(defaultMonth.end);

  const [amountStr, setAmountStr] = useState('');
  const [categoryName, setCategoryName] = useState(
    settings.expenseCategories[0]?.name ?? 'Inventory Restock'
  );
  const [paymentSource, setPaymentSource] = useState<PaymentMethod>('Cash');
  const [date, setDate] = useState(() => toLocalIsoDate());
  const [notes, setNotes] = useState('');

  const activeRange = useMemo(() => {
    if (period === 'week') return getWeekRange();
    if (period === 'month') return getMonthRange();
    return { start: customStart, end: customEnd };
  }, [period, customStart, customEnd]);

  const filteredExpenses = useMemo(
    () =>
      expenses.filter((e) =>
        isDateInRange(e.date, activeRange.start, activeRange.end)
      ),
    [expenses, activeRange]
  );

  const totalSpent = useMemo(
    () => round2(filteredExpenses.reduce((sum, e) => sum + e.amount, 0)),
    [filteredExpenses]
  );

  const businessSpent = useMemo(
    () =>
      round2(
        filteredExpenses
          .filter((e) => e.scope === 'business')
          .reduce((sum, e) => sum + e.amount, 0)
      ),
    [filteredExpenses]
  );

  const overallLimit =
    period === 'week'
      ? settings.weeklyBudgetLimit
      : settings.monthlyBudgetLimit;

  const overallProgress = useMemo(
    () => getBudgetProgress(totalSpent, overallLimit),
    [totalSpent, overallLimit]
  );

  const categoryBreakdown = useMemo(() => {
    return settings.expenseCategories.map((cat) => {
      const spent = round2(
        filteredExpenses
          .filter((e) => e.category === cat.name)
          .reduce((s, e) => s + e.amount, 0)
      );
      const limit = period === 'week' ? cat.weeklyLimit : cat.monthlyLimit;
      const progress = getBudgetProgress(spent, limit);
      return { cat, spent, limit, progress };
    });
  }, [settings.expenseCategories, filteredExpenses, period]);

  const cashflow = useMemo(() => {
    const loanEarnings = getLoanEarningsSummary(loans).realizedEarnings;
    const storeProfit = round2(
      sales.reduce((s, sale) => s + (sale.netProfit || 0), 0)
    );
    const allTimeBizExpenses = round2(
      expenses
        .filter((e) => e.scope === 'business')
        .reduce((s, e) => s + e.amount, 0)
    );
    return {
      loanEarnings,
      storeProfit,
      allTimeBizExpenses,
      net: calculateNetCashflow(loanEarnings, storeProfit, allTimeBizExpenses),
    };
  }, [loans, sales, expenses]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = round2(Number(amountStr) || 0);
    if (amount <= 0) return;

    const catConfig = settings.expenseCategories.find(
      (c) => c.name === categoryName
    );

    await db.expenses.add({
      amount,
      category: categoryName,
      scope: catConfig?.scope ?? 'business',
      paymentSource,
      date,
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
    });

    setAmountStr('');
    setNotes('');
    showToast(`Logged ${formatPHP(amount)} expense`);
  };

  const handleDelete = async (id?: number) => {
    if (id === undefined) return;
    await db.expenses.delete(id);
    showToast('Expense deleted');
  };

  const barColor = (status: 'emerald' | 'amber' | 'coral') =>
    status === 'coral'
      ? 'bg-red-500'
      : status === 'amber'
        ? 'bg-amber-500'
        : 'bg-accent-emerald';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-brand-primary">
            Budget & Expense Workspace
          </h1>
          <p className="text-xs text-slate-500">
            Weekly & monthly category caps with real-time spending alerts
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setExpensesTab('dashboard')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                expensesTab === 'dashboard'
                  ? 'bg-brand-primary text-brand-gold'
                  : 'text-slate-600 hover:text-brand-primary'
              }`}
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => setExpensesTab('tracker')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                expensesTab === 'tracker'
                  ? 'bg-brand-primary text-brand-gold'
                  : 'text-slate-600 hover:text-brand-primary'
              }`}
            >
              <Receipt className="h-3.5 w-3.5" />
              Log & History
            </button>
          </div>

          {expensesTab === 'tracker' && (
            <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
              {(
                [
                  { id: 'week', label: 'This Week' },
                  { id: 'month', label: 'This Month' },
                  { id: 'custom', label: 'Custom Range' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPeriod(tab.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                    period === tab.id
                      ? 'bg-brand-primary text-brand-gold'
                      : 'text-slate-600 hover:text-brand-primary'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {expensesTab === 'dashboard' ? (
        <ExpensesDashboard />
      ) : (
        <>

      {period === 'custom' && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-500">
              Start Date
            </label>
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold outline-none focus:border-brand-primary"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-500">
              End Date
            </label>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold outline-none focus:border-brand-primary"
            />
          </div>
        </div>
      )}

      {/* Admin Net Cashflow Summary */}
      {isAdminMode && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-extrabold tracking-wide text-emerald-800 uppercase">
                <TrendingUp className="h-4 w-4" />
                Net Business Cashflow (Admin Only)
              </div>
              <p className="mt-1 text-2xl font-extrabold text-emerald-800 tabular-nums">
                {formatPHP(cashflow.net)}
              </p>
              <p className="mt-1 text-xs text-emerald-800/80 tabular-nums">
                ({formatPHP(cashflow.loanEarnings)} Loan Partition +{' '}
                {formatPHP(cashflow.storeProfit)} Store Profit) −{' '}
                {formatPHP(cashflow.allTimeBizExpenses)} Business Expenses
              </p>
            </div>
            <div className="rounded-xl bg-white/80 px-4 py-2.5 text-right">
              <p className="text-[11px] font-semibold text-slate-500">
                Period Business Expenses
              </p>
              <p className="text-base font-extrabold text-slate-900 tabular-nums">
                {formatPHP(businessSpent)}
              </p>
            </div>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Budget Progress + Expense Form */}
        <div className="space-y-4 lg:col-span-5">
          {/* Overall Budget Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-brand-primary" />
                <h2 className="text-sm font-bold text-slate-900">
                  Overall{' '}
                  {period === 'week'
                    ? 'Weekly'
                    : period === 'month'
                      ? 'Monthly'
                      : 'Period'}{' '}
                  Budget
                </h2>
              </div>
              <span className="text-xs font-bold text-slate-500 tabular-nums">
                {overallProgress.percent.toFixed(1)}%
              </span>
            </div>

            <div className="mt-2 flex items-baseline justify-between">
              <span className="text-2xl font-extrabold text-brand-primary tabular-nums">
                {formatPHP(totalSpent)}
              </span>
              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                of {formatPHP(overallLimit)}
              </span>
            </div>

            <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all duration-300 ${barColor(
                  overallProgress.status
                )}`}
                style={{
                  width: `${Math.min(100, overallProgress.percent)}%`,
                }}
              />
            </div>

            <p className="mt-2 text-xs font-medium text-slate-500 tabular-nums">
              {overallProgress.remaining >= 0
                ? `${formatPHP(overallProgress.remaining)} remaining`
                : `${formatPHP(Math.abs(overallProgress.remaining))} over limit`}
            </p>
          </div>

          {/* Log Expense Form */}
          <form
            onSubmit={handleAddExpense}
            className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
          >
            <h2 className="text-sm font-bold text-slate-900">Log Expense</h2>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Amount (₱) *
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  placeholder="0.00"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-brand-primary"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Date
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Category
                </label>
                <select
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-brand-primary"
                >
                  {settings.expenseCategories.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name} ({c.scope})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Payment Source
                </label>
                <select
                  value={paymentSource}
                  onChange={(e) =>
                    setPaymentSource(e.target.value as PaymentMethod)
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-brand-primary"
                >
                  {PAYMENT_SOURCES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Notes
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="What was this spent on?"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent-coral px-4 py-2.5 text-xs font-bold text-white shadow-xs transition-colors hover:bg-accent-coral-hover"
            >
              <PlusCircle className="h-4 w-4" />
              Save Expense Record
            </button>
          </form>
        </div>

        {/* Right: Category Breakdown + Recent Expenses */}
        <div className="space-y-4 lg:col-span-7">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="mb-3 text-sm font-bold text-slate-900">
              Category Budgets ({activeRange.start} to {activeRange.end})
            </h2>
            <div className="space-y-3">
              {categoryBreakdown.map(({ cat, spent, limit, progress }) => (
                <div key={cat.name} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-800">
                        {cat.name}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          cat.scope === 'business'
                            ? 'bg-sky-50 text-brand-primary'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {cat.scope}
                      </span>
                    </div>
                    <span className="font-semibold text-slate-700 tabular-nums">
                      {formatPHP(spent)} / {formatPHP(limit)}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor(
                        progress.status
                      )}`}
                      style={{ width: `${Math.min(100, progress.percent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-100 px-5 py-3.5">
              <h2 className="text-sm font-bold text-slate-900">
                Expenses in Selected Period ({filteredExpenses.length})
              </h2>
            </div>
            {filteredExpenses.length === 0 ? (
              <p className="p-8 text-center text-xs text-slate-500">
                No expenses recorded for this period.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {filteredExpenses.map((exp) => (
                  <li
                    key={exp.id}
                    className="flex items-center justify-between gap-3 px-5 py-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">
                          {exp.category}
                        </span>
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                          {exp.paymentSource}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {exp.date}
                        {exp.notes ? ` · ${exp.notes}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-900 tabular-nums">
                        {formatPHP(exp.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDelete(exp.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        aria-label="Delete expense"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
}
