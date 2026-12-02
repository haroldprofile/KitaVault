import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRight,
  Banknote,
  Calculator,
  CalendarClock,
  ListChecks,
  Lock,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { db } from '../../db/database';
import { useApp } from '../../context/AppContext';
import {
  formatPHP,
  getLoanEarningsSummary,
  round2,
} from '../../utils/calculations';

export function LendingDashboard() {
  const { isAdminMode, setShowPinModal, settings, setLoanTab } = useApp();
  const loans = useLiveQuery(() => db.loans.toArray(), [], []);

  const summary = useMemo(() => getLoanEarningsSummary(loans), [loans]);

  const totalCollected = useMemo(() => {
    let collected = 0;
    for (const loan of loans) {
      collected = round2(
        collected +
          loan.installments
            .filter((i) => i.paid)
            .reduce((s, i) => s + i.amount, 0)
      );
    }
    return collected;
  }, [loans]);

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
      const next = loan.installments.find((i) => !i.paid);
      if (next && loan.id !== undefined) {
        list.push({
          loanId: loan.id,
          loanCode: loan.loanCode,
          customerName: loan.customerName,
          dueDate: next.dueDate,
          amount: next.amount,
          index: next.index,
        });
      }
    }
    return list.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 6);
  }, [loans]);

  return (
    <div className="animate-fade-up space-y-5">
      {/* Header Strip */}
      <section className="rounded-2xl bg-gradient-to-r from-brand-primary to-brand-secondary p-5 text-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-brand-emerald">
              <ShieldCheck className="h-3.5 w-3.5" />
              Lending Dashboard
            </span>
            <h1 className="mt-1.5 text-xl font-extrabold">
              Micro-Lending & Amortization
            </h1>
            <p className="text-xs text-slate-300">
              {isAdminMode
                ? 'Tracking active principal, hidden partition earnings, and collections'
                : `Standard Rate: ${(settings.defaultBaseRate + settings.defaultMarkupRate).toFixed(2)}% / month`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setLoanTab('calc')}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-brand-gold px-4 py-2 text-xs font-extrabold text-brand-primary shadow-xs hover:bg-brand-gold-hover active:scale-95"
            >
              <Calculator className="h-4 w-4" />
              New Loan Calc
            </button>
            <button
              type="button"
              onClick={() => setLoanTab('ledger')}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-white/20 active:scale-95"
            >
              <ListChecks className="h-4 w-4" />
              Active Ledger
            </button>
          </div>
        </div>
      </section>

      {/* KPIs */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">
              Active Principal
            </span>
            <Banknote className="h-4 w-4 text-brand-primary" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-brand-primary tabular-nums">
            {formatPHP(summary.activePrincipal)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {summary.activeLoansCount} active / {summary.totalLoansCount} total
            loans
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">
              Installments Collected
            </span>
            <ListChecks className="h-4 w-4 text-brand-emerald-dark" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-brand-primary tabular-nums">
            {formatPHP(totalCollected)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Total payments marked paid
          </p>
        </div>

        {isAdminMode ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-800 uppercase">
                Hidden Partition Profit
              </span>
              <TrendingUp className="h-4 w-4 text-brand-emerald-dark" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-brand-emerald-dark tabular-nums">
              {formatPHP(summary.realizedEarnings)}
            </p>
            <p className="mt-1 text-xs font-medium text-emerald-800/80 tabular-nums">
              Realized · Projected: {formatPHP(summary.projectedEarnings)}
            </p>
          </div>
        ) : (
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50 p-5">
            <div>
              <p className="text-xs font-bold text-slate-700">
                Customer-Safe View Active
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Admin earnings and rate splits are hidden until unlocked.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPinModal(true)}
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary hover:underline"
            >
              <Lock className="h-3.5 w-3.5 text-brand-gold" />
              Unlock Admin Metrics
            </button>
          </div>
        )}
      </section>

      {/* Upcoming Installments */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-brand-primary" />
            <h2 className="text-sm font-bold text-brand-primary">
              Upcoming Installments Due
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setLoanTab('ledger')}
            className="flex items-center gap-1 text-xs font-bold text-brand-primary hover:underline"
          >
            Go to Ledger <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {upcomingInstallments.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            No pending loan installments.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {upcomingInstallments.map((item) => (
              <li
                key={`${item.loanId}-${item.index}`}
                className="flex items-center justify-between py-3 text-sm"
              >
                <div>
                  <p className="font-bold text-brand-primary">
                    {item.customerName}
                  </p>
                  <p className="text-xs text-slate-500">
                    {item.loanCode} · Month #{item.index} · Due {item.dueDate}
                  </p>
                </div>
                <span className="font-extrabold text-brand-primary tabular-nums">
                  {formatPHP(item.amount)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
