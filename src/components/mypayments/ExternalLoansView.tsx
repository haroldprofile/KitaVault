import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Edit3,
  ImageIcon,
  Plus,
  Receipt,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  db,
  deleteExternalLoanPayment,
  getExternalLoanSummary,
  recordExternalLoanPayment,
} from '../../db/database';
import type {
  ExternalLoan,
  ExternalLoanTrackingMode,
  ExternalPaymentMethod,
  ExternalPaymentRecord,
} from '../../types';
import { formatPHP, round2, toLocalIsoDate } from '../../utils/calculations';
import { captureProductPhoto } from '../../utils/nativeCamera';

const LENDER_PRESETS = [
  'GLoan',
  'SLoan',
  'Maya Credit',
  'Billease',
  'Tala',
  'Home Credit',
  'Credit Card',
];

const PAYMENT_METHODS: ExternalPaymentMethod[] = [
  'GCash',
  'MariBank',
  'Maya',
  'Cash',
  'Bank Transfer',
];

interface LoanFormState {
  lenderName: string;
  accountRef: string;
  trackingMode: ExternalLoanTrackingMode;
  totalDue: string;
  monthlyAmount: string;
  totalInstallments: string;
  nextDueDate: string;
  notes: string;
}

interface PaymentFormState {
  amount: string;
  paidDate: string;
  paymentMethod: ExternalPaymentMethod;
  referenceNo: string;
  notes: string;
  receiptImageDataUrl?: string;
}

export function ExternalLoansView() {
  const { showToast } = useApp();
  const externalLoans = useLiveQuery(
    () => db.externalLoans.orderBy('createdAt').reverse().toArray(),
    [],
    []
  );

  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'paid'>(
    'all'
  );
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(null);

  // Add/Edit Loan modal
  const [loanModalOpen, setLoanModalOpen] = useState(false);
  const [editingLoan, setEditingLoan] = useState<ExternalLoan | null>(null);
  const [loanForm, setLoanForm] = useState<LoanFormState>({
    lenderName: 'GLoan',
    accountRef: '',
    trackingMode: 'installment',
    totalDue: '',
    monthlyAmount: '',
    totalInstallments: '3',
    nextDueDate: toLocalIsoDate(),
    notes: '',
  });

  // Log Payment modal
  const [payingLoan, setPayingLoan] = useState<ExternalLoan | null>(null);
  const [payForm, setPayForm] = useState<PaymentFormState>({
    amount: '',
    paidDate: toLocalIsoDate(),
    paymentMethod: 'GCash',
    referenceNo: '',
    notes: '',
    receiptImageDataUrl: undefined,
  });
  const [capturingReceipt, setCapturingReceipt] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  // Fullscreen Receipt Lightbox
  const [lightboxPayment, setLightboxPayment] = useState<{
    lenderName: string;
    payment: ExternalPaymentRecord;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return externalLoans.filter((l) => {
      if (statusFilter !== 'all' && l.status !== statusFilter) return false;
      if (!q) return true;
      return (
        l.lenderName.toLowerCase().includes(q) ||
        l.accountRef.toLowerCase().includes(q) ||
        l.notes.toLowerCase().includes(q)
      );
    });
  }, [externalLoans, statusFilter, search]);

  const openAddLoan = () => {
    setEditingLoan(null);
    setLoanForm({
      lenderName: 'GLoan',
      accountRef: '',
      trackingMode: 'installment',
      totalDue: '',
      monthlyAmount: '',
      totalInstallments: '3',
      nextDueDate: toLocalIsoDate(),
      notes: '',
    });
    setLoanModalOpen(true);
  };

  const openEditLoan = (loan: ExternalLoan) => {
    setEditingLoan(loan);
    setLoanForm({
      lenderName: loan.lenderName,
      accountRef: loan.accountRef,
      trackingMode: loan.trackingMode,
      totalDue: String(loan.totalDue),
      monthlyAmount: String(loan.monthlyAmount || ''),
      totalInstallments: String(loan.totalInstallments || 3),
      nextDueDate: loan.nextDueDate,
      notes: loan.notes,
    });
    setLoanModalOpen(true);
  };

  const handleSaveLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    const lenderName = loanForm.lenderName.trim();
    if (!lenderName) return;

    const monthlyAmount =
      loanForm.trackingMode === 'installment'
        ? Math.max(0, round2(Number(loanForm.monthlyAmount) || 0))
        : 0;
    const totalInstallments =
      loanForm.trackingMode === 'installment'
        ? Math.max(1, Math.floor(Number(loanForm.totalInstallments) || 1))
        : 0;
    const computedTotal =
      loanForm.trackingMode === 'installment' && monthlyAmount > 0
        ? round2(monthlyAmount * totalInstallments)
        : 0;
    const totalDue = Math.max(
      0,
      round2(Number(loanForm.totalDue) || computedTotal)
    );
    if (totalDue <= 0) {
      showToast('Total loan amount must be greater than ₱0.00.');
      return;
    }

    const nowIso = new Date().toISOString();
    if (editingLoan?.id !== undefined) {
      const totalPaid = getExternalLoanSummary(editingLoan).totalPaid;
      const status: 'active' | 'paid' =
        totalPaid >= totalDue - 0.01 ? 'paid' : 'active';
      await db.externalLoans.update(editingLoan.id, {
        lenderName,
        accountRef: loanForm.accountRef.trim(),
        trackingMode: loanForm.trackingMode,
        totalDue,
        monthlyAmount,
        totalInstallments,
        nextDueDate: loanForm.nextDueDate,
        notes: loanForm.notes.trim(),
        status,
        updatedAt: nowIso,
      });
      showToast(`Updated ${lenderName} loan`);
    } else {
      await db.externalLoans.add({
        lenderName,
        accountRef: loanForm.accountRef.trim(),
        trackingMode: loanForm.trackingMode,
        totalDue,
        monthlyAmount,
        totalInstallments,
        nextDueDate: loanForm.nextDueDate,
        notes: loanForm.notes.trim(),
        status: 'active',
        payments: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      showToast(`Added ${lenderName} loan to My Payments`);
    }
    setLoanModalOpen(false);
  };

  const handleDeleteLoan = async (loan: ExternalLoan) => {
    if (loan.id === undefined) return;
    if (
      !window.confirm(
        `Delete ${loan.lenderName} (${loan.accountRef || 'External Loan'}) and its payment history?`
      )
    ) {
      return;
    }
    await db.externalLoans.delete(loan.id);
    showToast(`Deleted ${loan.lenderName} loan`);
  };

  const openLogPayment = (loan: ExternalLoan) => {
    const summary = getExternalLoanSummary(loan);
    const defaultAmt =
      loan.trackingMode === 'installment' && loan.monthlyAmount > 0
        ? Math.min(loan.monthlyAmount, summary.remainingBalance)
        : summary.remainingBalance;

    setPayError(null);
    setPayingLoan(loan);
    setPayForm({
      amount: defaultAmt > 0 ? String(defaultAmt) : '',
      paidDate: toLocalIsoDate(),
      paymentMethod: 'GCash',
      referenceNo: '',
      notes: '',
      receiptImageDataUrl: undefined,
    });
  };

  const handleCaptureReceipt = async () => {
    setCapturingReceipt(true);
    try {
      const dataUrl = await captureProductPhoto();
      if (dataUrl) {
        setPayForm((prev) => ({ ...prev, receiptImageDataUrl: dataUrl }));
      }
    } finally {
      setCapturingReceipt(false);
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingLoan?.id) return;
    setPayError(null);
    try {
      const updated = await recordExternalLoanPayment(payingLoan.id, {
        amount: Number(payForm.amount) || 0,
        paidDate: payForm.paidDate || toLocalIsoDate(),
        paymentMethod: payForm.paymentMethod,
        referenceNo: payForm.referenceNo,
        notes: payForm.notes,
        receiptImageDataUrl: payForm.receiptImageDataUrl,
      });
      setExpandedId(payingLoan.id);
      setPayingLoan(null);
      showToast(
        updated.status === 'paid'
          ? `${updated.lenderName} marked FULLY PAID!`
          : `Payment logged for ${updated.lenderName}`
      );
    } catch (err) {
      setPayError(
        err instanceof Error ? err.message : 'Unable to save payment.'
      );
    }
  };

  const handleDeletePayment = async (
    loan: ExternalLoan,
    payment: ExternalPaymentRecord
  ) => {
    if (loan.id === undefined) return;
    if (!window.confirm(`Remove payment of ${formatPHP(payment.amount)}?`)) {
      return;
    }
    await deleteExternalLoanPayment(loan.id, payment.id);
    showToast('Payment record removed');
  };

  return (
    <div className="animate-fade-up space-y-4">
      {/* Filter & Add Bar */}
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

        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search lender or ref..."
              className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-xs outline-none focus:border-brand-primary"
            />
          </div>

          <button
            type="button"
            onClick={openAddLoan}
            className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand-gold px-3.5 py-2 text-xs font-extrabold text-brand-primary shadow-xs hover:bg-brand-gold-hover active:scale-95"
          >
            <Plus className="h-4 w-4" />
            Add Lending App Loan
          </button>
        </div>
      </div>

      {/* Loans List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          No external lending app records yet. Tap &ldquo;Add Lending App
          Loan&rdquo; to start tracking.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((loan) => {
            const summary = getExternalLoanSummary(loan);
            const isExpanded = expandedId === loan.id;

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
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-primary text-xs font-extrabold text-brand-gold">
                      {loan.trackingMode === 'installment'
                        ? `${summary.paidCount}/${loan.totalInstallments}`
                        : `${Math.round(summary.progressPercent)}%`}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-brand-primary">
                          {loan.lenderName}
                        </span>
                        {loan.accountRef && (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                            {loan.accountRef}
                          </span>
                        )}
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600 uppercase">
                          {loan.trackingMode === 'installment'
                            ? 'Installment'
                            : 'Flexible'}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                            loan.status === 'paid'
                              ? 'bg-emerald-100 text-brand-emerald-dark'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {loan.status}
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 tabular-nums">
                        <span>
                          Remaining:{' '}
                          <strong className="text-brand-primary">
                            {formatPHP(summary.remainingBalance)}
                          </strong>
                        </span>
                        <span>
                          Paid: {formatPHP(summary.totalPaid)} /{' '}
                          {formatPHP(loan.totalDue)}
                        </span>
                        {loan.nextDueDate && loan.status === 'active' && (
                          <span>Next Due: {loan.nextDueDate}</span>
                        )}
                      </div>

                      <div className="mt-2 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-brand-emerald transition-all duration-300"
                          style={{ width: `${summary.progressPercent}%` }}
                        />
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5">
                    {loan.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => openLogPayment(loan)}
                        className="flex min-h-[36px] items-center gap-1 rounded-xl bg-brand-gold px-3 py-1.5 text-xs font-extrabold text-brand-primary shadow-xs hover:bg-brand-gold-hover active:scale-95"
                      >
                        <Receipt className="h-3.5 w-3.5" />
                        Log Payment
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditLoan(loan)}
                      className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 hover:text-brand-primary"
                      aria-label={`Edit ${loan.lenderName}`}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedId(isExpanded ? null : (loan.id ?? null))
                      }
                      aria-label="Toggle payment history"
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
                      <span>{loan.notes || 'No extra notes'}</span>
                      <button
                        type="button"
                        onClick={() => handleDeleteLoan(loan)}
                        className="flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete Loan
                      </button>
                    </div>

                    {loan.payments.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-slate-200 bg-white p-5 text-center text-xs text-slate-500">
                        No payments logged yet. Click &ldquo;Log Payment&rdquo;
                        to record a payment and upload your receipt photo.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {loan.payments
                          .slice()
                          .reverse()
                          .map((payment) => (
                            <div
                              key={payment.id}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 text-xs"
                            >
                              <div className="flex items-center gap-3">
                                {payment.receiptImageDataUrl ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLightboxPayment({
                                        lenderName: loan.lenderName,
                                        payment,
                                      })
                                    }
                                    className="group relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-slate-200"
                                    title="View uploaded receipt"
                                  >
                                    <img
                                      src={payment.receiptImageDataUrl}
                                      alt="Payment receipt"
                                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                                    />
                                  </button>
                                ) : (
                                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400">
                                    <ImageIcon className="h-4 w-4" />
                                  </div>
                                )}

                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-extrabold text-brand-emerald-dark tabular-nums">
                                      {formatPHP(payment.amount)}
                                    </span>
                                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                                      {payment.paymentMethod}
                                    </span>
                                    {payment.installmentNumber && (
                                      <span className="text-[11px] font-bold text-brand-primary">
                                        Inst #{payment.installmentNumber}
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-0.5 text-[11px] text-slate-500">
                                    {payment.paidDate}
                                    {payment.referenceNo
                                      ? ` · Ref: ${payment.referenceNo}`
                                      : ''}
                                    {payment.notes ? ` · ${payment.notes}` : ''}
                                  </p>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5">
                                {payment.receiptImageDataUrl && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setLightboxPayment({
                                        lenderName: loan.lenderName,
                                        payment,
                                      })
                                    }
                                    className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-brand-primary hover:bg-slate-50"
                                  >
                                    View Receipt
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDeletePayment(loan, payment)
                                  }
                                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                                  aria-label="Delete payment"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit External Loan Modal */}
      {loanModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveLoan}
            className="animate-fade-up max-h-[92vh] w-full max-w-md space-y-3.5 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-brand-primary">
                {editingLoan
                  ? 'Edit External Loan'
                  : 'Add Loan from Lending App'}
              </h3>
              <button
                type="button"
                onClick={() => setLoanModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Quick Pick Lending App
              </label>
              <div className="flex flex-wrap gap-1.5">
                {LENDER_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      setLoanForm((prev) => ({ ...prev, lenderName: preset }))
                    }
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors ${
                      loanForm.lenderName === preset
                        ? 'bg-brand-primary text-brand-gold'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Lending App / Lender *
                </label>
                <input
                  type="text"
                  required
                  value={loanForm.lenderName}
                  onChange={(e) =>
                    setLoanForm({ ...loanForm, lenderName: e.target.value })
                  }
                  placeholder="e.g. GLoan, SLoan"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Account / Loan Ref
                </label>
                <input
                  type="text"
                  value={loanForm.accountRef}
                  onChange={(e) =>
                    setLoanForm({ ...loanForm, accountRef: e.target.value })
                  }
                  placeholder="Optional ID"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Tracking Mode
              </label>
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() =>
                    setLoanForm({ ...loanForm, trackingMode: 'installment' })
                  }
                  className={`rounded-lg py-2 text-xs font-bold transition-colors ${
                    loanForm.trackingMode === 'installment'
                      ? 'bg-white text-brand-primary shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Fixed Installments
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setLoanForm({ ...loanForm, trackingMode: 'flexible' })
                  }
                  className={`rounded-lg py-2 text-xs font-bold transition-colors ${
                    loanForm.trackingMode === 'flexible'
                      ? 'bg-white text-brand-primary shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Flexible Balance
                </button>
              </div>
            </div>

            {loanForm.trackingMode === 'installment' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Monthly Amount (₱)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={loanForm.monthlyAmount}
                    onChange={(e) => {
                      const monthly = e.target.value;
                      const inst =
                        Math.max(1, Number(loanForm.totalInstallments) || 1);
                      const autoTotal = round2((Number(monthly) || 0) * inst);
                      setLoanForm({
                        ...loanForm,
                        monthlyAmount: monthly,
                        totalDue: autoTotal > 0 ? String(autoTotal) : loanForm.totalDue,
                      });
                    }}
                    placeholder="3000"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-brand-primary"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Total Installments
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="120"
                    value={loanForm.totalInstallments}
                    onChange={(e) => {
                      const instStr = e.target.value;
                      const inst = Math.max(1, Number(instStr) || 1);
                      const autoTotal = round2(
                        (Number(loanForm.monthlyAmount) || 0) * inst
                      );
                      setLoanForm({
                        ...loanForm,
                        totalInstallments: instStr,
                        totalDue: autoTotal > 0 ? String(autoTotal) : loanForm.totalDue,
                      });
                    }}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-brand-primary"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Total Amount Owed (₱) *
                </label>
                <input
                  type="number"
                  min="1"
                  step="0.01"
                  required
                  value={loanForm.totalDue}
                  onChange={(e) =>
                    setLoanForm({ ...loanForm, totalDue: e.target.value })
                  }
                  placeholder="9000"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-brand-primary"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Next Due Date
                </label>
                <input
                  type="date"
                  value={loanForm.nextDueDate}
                  onChange={(e) =>
                    setLoanForm({ ...loanForm, nextDueDate: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Notes
              </label>
              <input
                type="text"
                value={loanForm.notes}
                onChange={(e) =>
                  setLoanForm({ ...loanForm, notes: e.target.value })
                }
                placeholder="Purpose or reminder note"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLoanModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-brand-gold px-5 py-2 text-xs font-extrabold text-brand-primary hover:bg-brand-gold-hover"
              >
                Save Loan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Log Payment + Upload Receipt Photo Modal */}
      {payingLoan && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitPayment}
            className="animate-fade-up max-h-[92vh] w-full max-w-md space-y-3.5 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-brand-primary">
                  Log Payment — {payingLoan.lenderName}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Attach your screenshot or receipt photo as proof
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayingLoan(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Amount Paid (₱) *
                </label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={payForm.amount}
                  onChange={(e) =>
                    setPayForm({ ...payForm, amount: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-brand-primary"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Date Paid
                </label>
                <input
                  type="date"
                  required
                  value={payForm.paidDate}
                  onChange={(e) =>
                    setPayForm({ ...payForm, paidDate: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Payment Method
                </label>
                <select
                  value={payForm.paymentMethod}
                  onChange={(e) =>
                    setPayForm({
                      ...payForm,
                      paymentMethod: e.target.value as ExternalPaymentMethod,
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-brand-primary"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Reference No.
                </label>
                <input
                  type="text"
                  value={payForm.referenceNo}
                  onChange={(e) =>
                    setPayForm({ ...payForm, referenceNo: e.target.value })
                  }
                  placeholder="e.g. GC-123456"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-brand-primary"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Notes
              </label>
              <input
                type="text"
                value={payForm.notes}
                onChange={(e) =>
                  setPayForm({ ...payForm, notes: e.target.value })
                }
                placeholder="Optional note"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-brand-primary"
              />
            </div>

            {/* Receipt Photo Upload / Capture */}
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
              {payForm.receiptImageDataUrl ? (
                <img
                  src={payForm.receiptImageDataUrl}
                  alt="Receipt preview"
                  className="h-16 w-16 shrink-0 rounded-xl border border-slate-200 object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-slate-400">
                  <ImageIcon className="h-6 w-6" />
                </div>
              )}
              <div className="flex flex-1 flex-wrap gap-2">
                <button
                  type="button"
                  disabled={capturingReceipt}
                  onClick={handleCaptureReceipt}
                  className="flex items-center gap-1.5 rounded-xl bg-brand-primary px-3 py-2 text-xs font-bold text-white hover:bg-brand-secondary disabled:opacity-60"
                >
                  <Camera className="h-3.5 w-3.5 text-brand-gold" />
                  {capturingReceipt
                    ? 'Opening...'
                    : payForm.receiptImageDataUrl
                      ? 'Replace Receipt'
                      : 'Capture / Upload Receipt Photo'}
                </button>
                {payForm.receiptImageDataUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setPayForm((prev) => ({
                        ...prev,
                        receiptImageDataUrl: undefined,
                      }))
                    }
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 hover:text-red-600"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            {payError && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {payError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPayingLoan(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-brand-gold px-5 py-2 text-xs font-extrabold text-brand-primary hover:bg-brand-gold-hover"
              >
                Save Payment
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Fullscreen Receipt Image Lightbox */}
      {lightboxPayment && lightboxPayment.payment.receiptImageDataUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxPayment(null)}
        >
          <div
            className="animate-fade-up max-h-[92vh] w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div>
                <p className="text-sm font-extrabold text-brand-primary">
                  {lightboxPayment.lenderName} —{' '}
                  {formatPHP(lightboxPayment.payment.amount)}
                </p>
                <p className="text-[11px] text-slate-500">
                  {lightboxPayment.payment.paidDate} ·{' '}
                  {lightboxPayment.payment.paymentMethod}
                  {lightboxPayment.payment.referenceNo
                    ? ` · Ref: ${lightboxPayment.payment.referenceNo}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPayment(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
                aria-label="Close receipt viewer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[75vh] overflow-auto bg-slate-100 p-3 text-center">
              <img
                src={lightboxPayment.payment.receiptImageDataUrl}
                alt="Uploaded payment proof"
                className="mx-auto max-h-[70vh] rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
