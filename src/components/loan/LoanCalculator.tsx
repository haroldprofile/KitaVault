import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  EyeOff,
  FileText,
  Lock,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { createLoanRecord } from '../../db/database';
import type { InterestType, PaymentMethod, ProcessingFeeType } from '../../types';
import {
  calculateLoan,
  formatPercent,
  formatPHP,
  toLocalIsoDate,
} from '../../utils/calculations';
import { LoanReceiptModal, type ReceiptData } from './LoanReceiptModal';

const PAYMENT_METHODS: PaymentMethod[] = ['MariBank', 'GCash', 'Maya', 'Cash'];

export function LoanCalculator({ onLoanSaved }: { onLoanSaved: () => void }) {
  const {
    isAdminMode,
    settings,
    pendingBnplCart,
    setPendingBnplCart,
    showToast,
  } = useApp();

  const [customerName, setCustomerName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [disbursementMethod, setDisbursementMethod] =
    useState<PaymentMethod>('MariBank');
  const [disbursementDate, setDisbursementDate] = useState<string>(() =>
    toLocalIsoDate()
  );

  const [principalStr, setPrincipalStr] = useState<string>('20000');
  const [months, setMonths] = useState<number>(
    settings.enabledTerms.includes(6)
      ? 6
      : (settings.enabledTerms[0] ?? 3)
  );
  const [interestType, setInterestType] = useState<InterestType>('flat');

  const [baseRate, setBaseRate] = useState<number>(settings.defaultBaseRate);
  const [markupRate, setMarkupRate] = useState<number>(
    settings.defaultMarkupRate
  );
  const [processingFeeType, setProcessingFeeType] = useState<ProcessingFeeType>(
    settings.defaultProcessingFeeType
  );
  const [processingFeeValue, setProcessingFeeValue] = useState<number>(
    settings.defaultProcessingFeeValue
  );
  const [docStampTax, setDocStampTax] = useState<number>(
    settings.defaultDocStampTax
  );

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<ReceiptData | null>(
    null
  );

  useEffect(() => {
    setBaseRate(settings.defaultBaseRate);
    setMarkupRate(settings.defaultMarkupRate);
    setProcessingFeeType(settings.defaultProcessingFeeType);
    setProcessingFeeValue(settings.defaultProcessingFeeValue);
    setDocStampTax(settings.defaultDocStampTax);
  }, [
    settings.defaultBaseRate,
    settings.defaultMarkupRate,
    settings.defaultProcessingFeeType,
    settings.defaultProcessingFeeValue,
    settings.defaultDocStampTax,
  ]);

  useEffect(() => {
    if (pendingBnplCart) {
      setPrincipalStr(String(pendingBnplCart.totalAmount));
      if (!notes) {
        setNotes(
          `BNPL: ${pendingBnplCart.items
            .map((i) => `${i.quantity}x ${i.name}`)
            .join(', ')}`
        );
      }
    }
  }, [pendingBnplCart]); // eslint-disable-line react-hooks/exhaustive-deps

  const principal = Math.max(0, Number(principalStr) || 0);

  const calc = useMemo(
    () =>
      calculateLoan({
        principal,
        months,
        baseRate,
        markupRate,
        interestType,
        processingFeeType,
        processingFeeValue,
        docStampTax,
        disbursementDate,
      }),
    [
      principal,
      months,
      baseRate,
      markupRate,
      interestType,
      processingFeeType,
      processingFeeValue,
      docStampTax,
      disbursementDate,
    ]
  );

  const handleOpenReceiptPreview = () => {
    setReceiptPreview({
      loanCode: 'PREVIEW',
      customerName: customerName.trim() || 'Prospective Borrower',
      contactNumber: contactNumber.trim(),
      customerEmail: customerEmail.trim() || undefined,
      notes: notes.trim(),
      disbursementMethod,
      disbursementDate,
      ...calc,
      interestType,
      source: pendingBnplCart ? 'bnpl' : 'cash',
      bnplItemSummary: pendingBnplCart?.items.map(
        (i) => `${i.quantity}x ${i.name}`
      ),
    });
  };

  const handleSaveLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!customerName.trim()) {
      setErrorMsg('Please enter the customer full name.');
      return;
    }
    if (principal <= 0) {
      setErrorMsg('Principal amount must be greater than ₱0.00.');
      return;
    }

    setSaving(true);
    try {
      const saved = await createLoanRecord(
        {
          customerName,
          contactNumber,
          customerEmail,
          notes,
          disbursementMethod,
          disbursementDate,
          principal,
          months,
          interestType,
          baseRate,
          markupRate,
          processingFeeType,
          processingFeeValue,
          docStampTax,
        },
        pendingBnplCart?.items
      );

      if (pendingBnplCart) {
        setPendingBnplCart(null);
      }

      showToast(`Loan ${saved.loanCode} saved to Active Ledger`);
      setCustomerName('');
      setContactNumber('');
      setCustomerEmail('');
      setNotes('');
      setReceiptPreview({
        ...saved,
        bnplItemSummary: saved.bnplItems?.map(
          (i) => `${i.quantity}x ${i.name}`
        ),
      });
      onLoanSaved();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save loan record.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="animate-fade-up space-y-5">
      {pendingBnplCart && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-gold/60 bg-amber-50 p-4">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-gold text-brand-primary">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-bold text-brand-primary">
                Store BNPL Installment Checkout Active
              </p>
              <p className="text-xs text-slate-600">
                {pendingBnplCart.items
                  .map((i) => `${i.quantity}x ${i.name}`)
                  .join(' · ')}{' '}
                — Total:{' '}
                <span className="font-bold tabular-nums">
                  {formatPHP(pendingBnplCart.totalAmount)}
                </span>
                . Stock deducts once you save this loan.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPendingBnplCart(null)}
            className="flex items-center gap-1 rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-amber-100"
          >
            <X className="h-3.5 w-3.5" />
            Detach Cart
          </button>
        </div>
      )}

      <form
        onSubmit={handleSaveLoan}
        className="grid grid-cols-1 gap-5 lg:grid-cols-12"
      >
        {/* Left Form Column */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-brand-primary">
              Loan Details & Parameters
            </h2>
            <span className="rounded-full bg-brand-primary/10 px-2.5 py-1 text-xs font-bold text-brand-primary tabular-nums">
              Rate: {formatPercent(calc.combinedRate)} / mo
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Customer Full Name *
              </label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g. Maria Santos"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-brand-primary"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Contact Number
              </label>
              <input
                type="text"
                value={contactNumber}
                onChange={(e) => setContactNumber(e.target.value)}
                placeholder="0917-xxx-xxxx"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-brand-primary"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Customer Email (for receipts)
              </label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="client@email.com"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none transition-colors focus:border-brand-primary"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Principal (₱) *
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={principalStr}
                readOnly={Boolean(pendingBnplCart)}
                onChange={(e) => setPrincipalStr(e.target.value)}
                className={`w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-bold tabular-nums outline-none focus:border-brand-primary ${
                  pendingBnplCart ? 'bg-slate-50 text-slate-700' : ''
                }`}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Disbursement Method
              </label>
              <select
                value={disbursementMethod}
                onChange={(e) =>
                  setDisbursementMethod(e.target.value as PaymentMethod)
                }
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-brand-primary"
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
                Release Date
              </label>
              <input
                type="date"
                value={disbursementDate}
                onChange={(e) => setDisbursementDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-brand-primary"
              />
            </div>
          </div>

          {/* Loan Terms Chips */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
              Loan Term (Months)
            </label>
            <div className="flex flex-wrap gap-2">
              {settings.enabledTerms.map((t) => {
                const active = months === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setMonths(t)}
                    className={`min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-bold tabular-nums transition-all active:scale-95 ${
                      active
                        ? 'bg-brand-primary text-brand-gold shadow-xs'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {t} {t === 1 ? 'Mo' : 'Mos'}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interest Mode Toggle */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600">
              Interest Calculation Method
            </label>
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setInterestType('flat')}
                className={`rounded-lg py-2 text-xs font-bold transition-all ${
                  interestType === 'flat'
                    ? 'bg-white text-brand-primary shadow-xs'
                    : 'text-slate-600 hover:text-brand-primary'
                }`}
              >
                Monthly Add-on (Flat)
              </button>
              <button
                type="button"
                onClick={() => setInterestType('diminishing')}
                className={`rounded-lg py-2 text-xs font-bold transition-all ${
                  interestType === 'diminishing'
                    ? 'bg-white text-brand-primary shadow-xs'
                    : 'text-slate-600 hover:text-brand-primary'
                }`}
              >
                Diminishing Balance
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Address / Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Barangay, landmark, or collateral notes"
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-brand-primary"
            />
          </div>

          {/* Admin-only Override Controls */}
          {isAdminMode && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
              <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                <Sparkles className="h-3.5 w-3.5" />
                Admin Rate Partition & Upfront Fees Override
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Base Rate (%/mo)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={baseRate}
                    onChange={(e) => setBaseRate(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-bold tabular-nums outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Admin Markup (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={markupRate}
                    onChange={(e) => setMarkupRate(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-bold tabular-nums outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Proc. Fee ({processingFeeType === 'percent' ? '%' : '₱'})
                  </label>
                  <div className="flex gap-1">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={processingFeeValue}
                      onChange={(e) =>
                        setProcessingFeeValue(Number(e.target.value) || 0)
                      }
                      className="w-full rounded-lg border border-emerald-200 bg-white px-2 py-1.5 text-xs font-bold tabular-nums outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setProcessingFeeType((prev) =>
                          prev === 'percent' ? 'fixed' : 'percent'
                        )
                      }
                      className="rounded-lg border border-emerald-200 bg-white px-2 text-[11px] font-bold text-emerald-700"
                    >
                      {processingFeeType === 'percent' ? '%' : '₱'}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                    Doc Stamp (₱)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={docStampTax}
                    onChange={(e) =>
                      setDocStampTax(Number(e.target.value) || 0)
                    }
                    className="w-full rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 text-xs font-bold tabular-nums outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>
          )}

          {errorMsg && (
            <p className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {errorMsg}
            </p>
          )}
        </div>

        {/* Right Live Calculation Column */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <p className="text-xs font-bold tracking-wide text-slate-500 uppercase">
              Customer Amortization Summary
            </p>
            <div className="mt-3 rounded-xl bg-brand-primary p-4 text-white">
              <p className="text-xs text-slate-300">Monthly Installment</p>
              <p className="mt-0.5 text-3xl font-extrabold text-brand-gold tabular-nums">
                {formatPHP(calc.monthlyInstallment)}
              </p>
              <p className="mt-1 text-xs text-brand-emerald tabular-nums">
                {months} {months === 1 ? 'month' : 'months'} @{' '}
                {formatPercent(calc.combinedRate)}/mo (
                {interestType === 'flat' ? 'Flat Add-on' : 'Diminishing'})
              </p>
            </div>

            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500">Loan Principal</dt>
                <dd className="font-bold text-brand-primary tabular-nums">
                  {formatPHP(calc.principal)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Total Interest</dt>
                <dd className="font-semibold text-slate-800 tabular-nums">
                  {formatPHP(calc.customerTotalInterest)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Upfront Fees (Proc + DST)</dt>
                <dd className="font-semibold text-slate-800 tabular-nums">
                  {formatPHP(calc.totalUpfrontFees)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Net Proceeds Disbursed</dt>
                <dd className="font-bold text-brand-primary tabular-nums">
                  {formatPHP(calc.netDisbursement)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-2.5">
                <dt className="font-bold text-slate-800">Total Repayment</dt>
                <dd className="text-base font-extrabold text-brand-primary tabular-nums">
                  {formatPHP(calc.totalRepayment)}
                </dd>
              </div>
            </dl>

            {/* Hidden Admin Partition Panel */}
            {isAdminMode ? (
              <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold tracking-wide text-emerald-800 uppercase">
                    Hidden Partition (Admin Only)
                  </span>
                  <span className="text-xs font-bold text-emerald-700 tabular-nums">
                    {formatPercent(calc.baseRate)} +{' '}
                    {formatPercent(calc.markupRate)}
                  </span>
                </div>
                <dl className="mt-2.5 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <dt className="text-emerald-800/80">
                      Base Capital Interest ({formatPercent(calc.baseRate)})
                    </dt>
                    <dd className="font-bold text-slate-800 tabular-nums">
                      {formatPHP(calc.baseTotalInterest)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-emerald-800/80">
                      Admin Markup Interest ({formatPercent(calc.markupRate)})
                    </dt>
                    <dd className="font-bold text-brand-emerald-dark tabular-nums">
                      {formatPHP(calc.adminTotalMarkupEarnings)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-emerald-800/80">
                      Upfront Fees (Realized Day 1)
                    </dt>
                    <dd className="font-bold text-brand-emerald-dark tabular-nums">
                      {formatPHP(calc.totalUpfrontFees)}
                    </dd>
                  </div>
                  <div className="flex justify-between border-t border-emerald-200 pt-1.5 text-sm">
                    <dt className="font-extrabold text-emerald-900">
                      Total Admin Net Earnings
                    </dt>
                    <dd className="font-extrabold text-brand-emerald-dark tabular-nums">
                      {formatPHP(calc.adminTotalUpfrontAndMarkup)}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : (
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500">
                <EyeOff className="h-4 w-4 shrink-0 text-slate-400" />
                <span>
                  Customer Safe Mode active — internal interest splits are
                  hidden.
                </span>
                <Lock className="ml-auto h-3.5 w-3.5 shrink-0 text-slate-400" />
              </div>
            )}

            <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={handleOpenReceiptPreview}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs font-bold text-brand-primary transition-colors hover:bg-slate-50 active:scale-95"
              >
                <FileText className="h-4 w-4" />
                Preview Receipt
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-brand-gold px-4 py-3 text-xs font-extrabold text-brand-primary shadow-sm transition-colors hover:bg-brand-gold-hover active:scale-95 disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                {saving ? 'Saving...' : 'Save to Active Loans'}
              </button>
            </div>
          </div>
        </div>
      </form>

      <LoanReceiptModal
        receipt={receiptPreview}
        onClose={() => setReceiptPreview(null)}
      />
    </div>
  );
}
