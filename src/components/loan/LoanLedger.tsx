import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  FileText,
  Receipt,
  Search,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db, toggleInstallmentPaid } from '../../db/database';
import type { Loan, PaymentMethod } from '../../types';
import {
  formatPercent,
  formatPHP,
  round2,
  toLocalIsoDate,
} from '../../utils/calculations';
import { LoanReceiptModal, type ReceiptData } from './LoanReceiptModal';
import {
  PaymentReceiptModal,
  type PaymentReceiptData,
} from './PaymentReceiptModal';

const PAYMENT_METHODS: PaymentMethod[] = ['MariBank', 'GCash', 'Maya', 'Cash'];

export function LoanLedger() {
  const { isAdminMode, showToast } = useApp();
  const loans = useLiveQuery(
    () => db.loans.orderBy('createdAt').reverse().toArray(),
    [],
    []
  );

  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paid'>(
    'all'
  );
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [paymentMethodMap, setPaymentMethodMap] = useState<
    Record<string, PaymentMethod>
  >({});
  const [receiptLoan, setReceiptLoan] = useState<ReceiptData | null>(null);
  const [paymentReceipt, setPaymentReceipt] =
    useState<PaymentReceiptData | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return loans.filter((l) => {
      if (statusFilter !== 'all' && l.status !== statusFilter) return false;
      if (!q) return true;
      return (
        l.customerName.toLowerCase().includes(q) ||
        l.loanCode.toLowerCase().includes(q)
      );
    });
  }, [loans, statusFilter, search]);

  const handleToggleInstallment = async (
    loan: Loan,
    index: number,
    currentlyPaid: boolean
  ) => {
    if (loan.id === undefined) return;
    const key = `${loan.id}-${index}`;
    const method = paymentMethodMap[key] || loan.disbursementMethod;
    const updated = await toggleInstallmentPaid(
      loan.id,
      index,
      !currentlyPaid,
      toLocalIsoDate(),
      method
    );

    if (!currentlyPaid) {
      showToast(
        `Installment #${index} marked PAID (${updated.status === 'paid' ? 'Loan Fully Paid!' : 'Recorded'})`
      );
      const paidInst = updated.installments.find((i) => i.index === index);
      if (paidInst) {
        setPaymentReceipt({ loan: updated, installment: paidInst });
      }
    } else {
      showToast(`Installment #${index} reverted to DUE`);
    }
  };

  const handleDeleteLoan = async (loan: Loan) => {
    if (loan.id === undefined) return;
    if (!window.confirm(`Delete loan ${loan.loanCode} for ${loan.customerName}?`)) {
      return;
    }
    await db.loans.delete(loan.id);
    showToast(`Deleted loan ${loan.loanCode}`);
  };

  return (
    <div className="animate-fade-up space-y-4">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex items-center gap-1.5">
          {(['all', 'active', 'paid'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`min-h-[36px] rounded-xl px-3.5 py-1.5 text-xs font-bold capitalize transition-colors ${
                statusFilter === tab
                  ? 'bg-brand-primary text-brand-gold'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative min-w-[210px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search borrower or code..."
            className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-xs outline-none focus:border-brand-primary"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No loan records match your filter.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((loan) => {
            const isExpanded = expandedId === loan.id;
            const paidCount = loan.installments.filter((i) => i.paid).length;
            const realizedMarkup = round2(
              (loan.totalUpfrontFees || 0) +
                loan.installments
                  .filter((i) => i.paid)
                  .reduce((s, i) => s + i.markupInterestPortion, 0)
            );
            const projectedMarkup = round2(
              loan.installments
                .filter((i) => !i.paid)
                .reduce((s, i) => s + i.markupInterestPortion, 0)
            );

            return (
              <div
                key={loan.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedId(isExpanded ? null : (loan.id ?? null))
                    }
                    className="flex flex-1 items-center gap-3 text-left"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-primary text-xs font-extrabold text-brand-gold">
                      {paidCount}/{loan.months}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-brand-primary">
                          {loan.customerName}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                          {loan.loanCode}
                        </span>
                        {loan.source === 'bnpl' && (
                          <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                            BNPL
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-bold uppercase ${
                            loan.status === 'paid'
                              ? 'bg-emerald-100 text-brand-emerald-dark'
                              : 'bg-sky-100 text-brand-primary'
                          }`}
                        >
                          {loan.status}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
                        Principal: {formatPHP(loan.principal)} ·{' '}
                        {formatPercent(loan.combinedRate)}/mo ·{' '}
                        {formatPHP(loan.monthlyInstallment)}/mo
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-2">
                    {isAdminMode && (
                      <div className="hidden text-right sm:block">
                        <p className="text-[11px] font-semibold text-brand-emerald-dark tabular-nums">
                          Earned: {formatPHP(realizedMarkup)}
                        </p>
                        <p className="text-[11px] text-slate-400 tabular-nums">
                          Pending: {formatPHP(projectedMarkup)}
                        </p>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setReceiptLoan({
                          ...loan,
                          bnplItemSummary: loan.bnplItems?.map(
                            (i) => `${i.quantity}x ${i.name}`
                          ),
                        })
                      }
                      className="flex min-h-[36px] items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-brand-primary hover:bg-slate-50"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Receipt
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedId(isExpanded ? null : (loan.id ?? null))
                      }
                      aria-label="Toggle schedule"
                      className="rounded-xl bg-slate-100 p-2 text-slate-600 hover:bg-slate-200"
                    >
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t border-slate-100 bg-slate-50/70 p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span>
                        Disbursed {loan.disbursementDate} via{' '}
                        <strong>{loan.disbursementMethod}</strong>
                        {loan.customerEmail ? ` · ${loan.customerEmail}` : ''}
                        {loan.notes ? ` · ${loan.notes}` : ''}
                      </span>
                      {isAdminMode && (
                        <div className="flex items-center gap-3">
                          <span className="font-bold text-brand-emerald-dark tabular-nums">
                            Admin Realized: {formatPHP(realizedMarkup)} |
                            Projected: {formatPHP(projectedMarkup)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteLoan(loan)}
                            className="flex items-center gap-1 rounded-lg px-2 py-1 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
                          <tr>
                            <th className="px-3 py-2">#</th>
                            <th className="px-3 py-2">Due Date</th>
                            <th className="px-3 py-2 text-right">Amount</th>
                            {isAdminMode && (
                              <th className="px-3 py-2 text-right text-brand-emerald-dark">
                                Markup Share
                              </th>
                            )}
                            <th className="px-3 py-2">Payment</th>
                            <th className="px-3 py-2 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {loan.installments.map((inst) => {
                            const key = `${loan.id}-${inst.index}`;
                            return (
                              <tr key={inst.index}>
                                <td className="px-3 py-2.5 font-bold text-slate-700">
                                  {inst.index}
                                </td>
                                <td className="px-3 py-2.5 text-slate-600 tabular-nums">
                                  {inst.dueDate}
                                </td>
                                <td className="px-3 py-2.5 text-right font-bold text-brand-primary tabular-nums">
                                  {formatPHP(inst.amount)}
                                </td>
                                {isAdminMode && (
                                  <td className="px-3 py-2.5 text-right font-semibold text-brand-emerald-dark tabular-nums">
                                    {formatPHP(inst.markupInterestPortion)}
                                  </td>
                                )}
                                <td className="px-3 py-2.5">
                                  {inst.paid ? (
                                    <span className="font-medium text-brand-emerald-dark">
                                      Paid {inst.paidDate} ({inst.paymentMethod})
                                    </span>
                                  ) : (
                                    <select
                                      value={
                                        paymentMethodMap[key] ||
                                        loan.disbursementMethod
                                      }
                                      onChange={(e) =>
                                        setPaymentMethodMap((prev) => ({
                                          ...prev,
                                          [key]: e.target.value as PaymentMethod,
                                        }))
                                      }
                                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px]"
                                    >
                                      {PAYMENT_METHODS.map((m) => (
                                        <option key={m} value={m}>
                                          {m}
                                        </option>
                                      ))}
                                    </select>
                                  )}
                                </td>
                                <td className="px-3 py-2.5 text-right">
                                  <div className="inline-flex items-center gap-1.5">
                                    {inst.paid && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setPaymentReceipt({
                                            loan,
                                            installment: inst,
                                          })
                                        }
                                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-brand-primary hover:bg-slate-50"
                                        title="View / Email Payment Receipt"
                                      >
                                        <Receipt className="h-3 w-3" />
                                        Receipt
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleToggleInstallment(
                                          loan,
                                          inst.index,
                                          inst.paid
                                        )
                                      }
                                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                                        inst.paid
                                          ? 'bg-emerald-100 text-brand-emerald-dark hover:bg-emerald-200'
                                          : 'bg-brand-primary text-brand-gold hover:bg-brand-secondary'
                                      }`}
                                    >
                                      {inst.paid ? (
                                        <>
                                          <CheckCircle2 className="h-3.5 w-3.5" />
                                          Paid
                                        </>
                                      ) : (
                                        <>
                                          <Circle className="h-3.5 w-3.5" />
                                          Mark Paid
                                        </>
                                      )}
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <LoanReceiptModal
        receipt={receiptLoan}
        onClose={() => setReceiptLoan(null)}
      />

      <PaymentReceiptModal
        data={paymentReceipt}
        onClose={() => setPaymentReceipt(null)}
      />
    </div>
  );
}
