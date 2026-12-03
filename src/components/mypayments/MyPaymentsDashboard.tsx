import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  NotebookPen,
  PlusCircle,
  Wallet,
} from 'lucide-react';
import { db, getExternalLoanSummary } from '../../db/database';
import { useApp } from '../../context/AppContext';
import { formatPHP, round2, toLocalIsoDate } from '../../utils/calculations';

export function MyPaymentsDashboard() {
  const { setMyPaymentsTab } = useApp();
  const externalLoans = useLiveQuery(() => db.externalLoans.toArray(), [], []);
  const notes = useLiveQuery(() => db.personalNotes.toArray(), [], []);

  const stats = useMemo(() => {
    let remainingTotal = 0;
    let totalPaid = 0;
    let activeCount = 0;

    for (const loan of externalLoans) {
      const summary = getExternalLoanSummary(loan);
      totalPaid = round2(totalPaid + summary.totalPaid);
      if (loan.status === 'active') {
        activeCount += 1;
        remainingTotal = round2(remainingTotal + summary.remainingBalance);
      }
    }

    const pinnedNotesCount = notes.filter((n) => n.pinned).length;
    return {
      remainingTotal,
      totalPaid,
      activeCount,
      totalCount: externalLoans.length,
      notesCount: notes.length,
      pinnedNotesCount,
    };
  }, [externalLoans, notes]);

  const upcomingDues = useMemo(() => {
    return externalLoans
      .filter((l) => l.status === 'active' && Boolean(l.nextDueDate))
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate))
      .slice(0, 6);
  }, [externalLoans]);

  const today = toLocalIsoDate();

  return (
    <div className="animate-fade-up space-y-5">
      <section className="rounded-2xl bg-gradient-to-r from-brand-primary to-brand-secondary p-5 text-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-brand-emerald">
              <Wallet className="h-3.5 w-3.5" />
              Personal Debt Monitor (Admin Only)
            </span>
            <h1 className="mt-1.5 text-xl font-extrabold">
              My External Lending Apps &amp; Notes
            </h1>
            <p className="text-xs text-slate-300">
              Monitor loans from GLoan, SLoan, Maya Credit, and keep payment
              receipt proofs
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setMyPaymentsTab('loans')}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-brand-gold px-4 py-2 text-xs font-extrabold text-brand-primary shadow-xs hover:bg-brand-gold-hover active:scale-95"
            >
              <PlusCircle className="h-4 w-4" />
              Manage My Loans
            </button>
            <button
              type="button"
              onClick={() => setMyPaymentsTab('notes')}
              className="flex min-h-[44px] items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-white/20 active:scale-95"
            >
              <NotebookPen className="h-4 w-4 text-brand-emerald" />
              Open My Notes
            </button>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">
              Total Remaining Debt
            </span>
            <Wallet className="h-4 w-4 text-brand-primary" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-brand-primary tabular-nums">
            {formatPHP(stats.remainingTotal)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            Across {stats.activeCount} active / {stats.totalCount} total apps
          </p>
        </div>

        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-800 uppercase">
              Total Paid So Far
            </span>
            <CheckCircle2 className="h-4 w-4 text-brand-emerald-dark" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-brand-emerald-dark tabular-nums">
            {formatPHP(stats.totalPaid)}
          </p>
          <p className="mt-1 text-xs text-emerald-800/80">
            Cumulative settled payments
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">
              My Notes
            </span>
            <NotebookPen className="h-4 w-4 text-brand-gold" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-brand-primary tabular-nums">
            {stats.notesCount} Notes
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {stats.pinnedNotesCount} pinned to top
          </p>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-brand-primary" />
            <h2 className="text-sm font-bold text-brand-primary">
              Upcoming External Loan Due Dates
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setMyPaymentsTab('loans')}
            className="flex items-center gap-1 text-xs font-bold text-brand-primary hover:underline"
          >
            View All <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {upcomingDues.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">
            No upcoming external loan due dates scheduled.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {upcomingDues.map((loan) => {
              const summary = getExternalLoanSummary(loan);
              const isOverdue = loan.nextDueDate < today;
              const isToday = loan.nextDueDate === today;
              const dueAmount =
                loan.trackingMode === 'installment' && loan.monthlyAmount > 0
                  ? Math.min(loan.monthlyAmount, summary.remainingBalance)
                  : summary.remainingBalance;

              return (
                <li
                  key={loan.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-brand-primary">
                        {loan.lenderName}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                          isOverdue
                            ? 'bg-red-100 text-red-700'
                            : isToday
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {isOverdue
                          ? 'Overdue'
                          : isToday
                            ? 'Due Today'
                            : `Due ${loan.nextDueDate}`}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                      {loan.accountRef || 'External Account'} · Remaining:{' '}
                      {formatPHP(summary.remainingBalance)}
                    </p>
                  </div>
                  <span className="font-extrabold text-brand-primary tabular-nums">
                    {formatPHP(dueAmount)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
