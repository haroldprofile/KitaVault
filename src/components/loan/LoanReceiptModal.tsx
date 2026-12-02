import { useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import { Download, Loader2, Mail, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type {
  InstallmentRecord,
  InterestType,
  PaymentMethod,
} from '../../types';
import { formatPercent, formatPHP } from '../../utils/calculations';
import { emailReceiptPng, saveOrSharePng } from '../../utils/nativeExport';

export interface ReceiptData {
  loanCode: string;
  customerName: string;
  contactNumber: string;
  customerEmail?: string;
  notes: string;
  disbursementMethod: PaymentMethod;
  disbursementDate: string;
  principal: number;
  months: number;
  interestType: InterestType;
  combinedRate: number;
  totalUpfrontFees: number;
  netDisbursement: number;
  customerTotalInterest: number;
  totalRepayment: number;
  monthlyInstallment: number;
  installments: InstallmentRecord[];
  source: 'cash' | 'bnpl';
  bnplItemSummary?: string[];
}

export function LoanReceiptModal({
  receipt,
  onClose,
}: {
  receipt: ReceiptData | null;
  onClose: () => void;
}) {
  const { settings, showToast } = useApp();
  const receiptRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<'png' | 'email' | null>(null);

  if (!receipt) return null;

  const capturePng = async (): Promise<string> => {
    if (!receiptRef.current) throw new Error('Receipt unavailable');
    const canvas = await html2canvas(receiptRef.current, {
      scale: 2,
      backgroundColor: '#FFFFFF',
      useCORS: true,
    });
    return canvas.toDataURL('image/png');
  };

  const handleDownloadPng = async () => {
    setBusy('png');
    try {
      const dataUrl = await capturePng();
      await saveOrSharePng(`kitavault-receipt-${receipt.loanCode}.png`, dataUrl);
      showToast('Loan receipt ready');
    } finally {
      setBusy(null);
    }
  };

  const handleSendEmail = async () => {
    setBusy('email');
    try {
      const dataUrl = await capturePng();
      const body = [
        `Dear ${receipt.customerName || 'Valued Customer'},`,
        '',
        `Attached is your official KitaVault Loan Disclosure & Schedule (${receipt.loanCode}).`,
        `Principal: ${formatPHP(receipt.principal)}`,
        `Interest Rate: ${formatPercent(receipt.combinedRate)} / month`,
        `Term: ${receipt.months} ${receipt.months === 1 ? 'Month' : 'Months'}`,
        `Monthly Installment: ${formatPHP(receipt.monthlyInstallment)}`,
        `Total Repayment: ${formatPHP(receipt.totalRepayment)}`,
        '',
        'Thank you for choosing KitaVault!',
      ].join('\n');

      await emailReceiptPng(
        `kitavault-receipt-${receipt.loanCode}.png`,
        dataUrl,
        {
          toEmail: receipt.customerEmail,
          adminEmail: settings.adminEmail,
          subject: `KitaVault Loan Receipt — ${receipt.loanCode}`,
          body,
        }
      );
      showToast('Opened email client with loan receipt');
    } finally {
      setBusy(null);
    }
  };

  // STRICT CUSTOMER-SAFE RECEIPT:
  // Explicit HEX inline styles inside receiptRef so html2canvas never encounters Tailwind v4 oklch() colors.
  // Zero mention of Base vs Markup split anywhere in this component.
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Loan Digital Receipt"
    >
      <div className="animate-fade-up flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-bold text-brand-primary">
            Official Loan Disclosure & Receipt
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleSendEmail}
              disabled={busy !== null}
              className="flex items-center gap-1.5 rounded-xl bg-brand-primary px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-brand-secondary disabled:opacity-60"
            >
              {busy === 'email' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Mail className="h-3.5 w-3.5 text-brand-gold" />
              )}
              Email
            </button>
            <button
              type="button"
              onClick={handleDownloadPng}
              disabled={busy !== null}
              className="flex items-center gap-1.5 rounded-xl bg-brand-gold px-3 py-1.5 text-xs font-extrabold text-brand-primary transition-colors hover:bg-brand-gold-hover disabled:opacity-60"
            >
              {busy === 'png' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              Download PNG
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Close receipt"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto bg-slate-100 p-4">
          <div
            ref={receiptRef}
            style={{
              backgroundColor: '#FFFFFF',
              color: '#0B1F44',
              border: '1px solid #CBD5E1',
              borderRadius: '16px',
              padding: '24px',
              fontFamily: '"Plus Jakarta Sans", Arial, sans-serif',
            }}
          >
            {/* Header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                borderBottom: '2px solid #0B1F44',
                paddingBottom: '14px',
                marginBottom: '16px',
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: '20px',
                    fontWeight: 800,
                    color: '#0B1F44',
                    letterSpacing: '-0.02em',
                  }}
                >
                  KitaVault
                </div>
                <div style={{ fontSize: '11px', color: '#64748B', marginTop: '2px' }}>
                  Official Installment & Loan Receipt
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div
                  style={{
                    fontSize: '12px',
                    fontWeight: 700,
                    color: '#0B1F44',
                  }}
                >
                  {receipt.loanCode}
                </div>
                <div style={{ fontSize: '11px', color: '#64748B' }}>
                  Issued: {receipt.disbursementDate}
                </div>
              </div>
            </div>

            {/* Customer Details */}
            <div
              style={{
                backgroundColor: '#F8FAFC',
                border: '1px solid #E2E8F0',
                borderRadius: '12px',
                padding: '12px 14px',
                marginBottom: '14px',
                fontSize: '12px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                <span style={{ color: '#64748B' }}>Borrower</span>
                <span style={{ fontWeight: 700, color: '#0B1F44' }}>
                  {receipt.customerName || 'Walk-in Customer'}
                </span>
              </div>
              {receipt.contactNumber && (
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <span style={{ color: '#64748B' }}>Contact</span>
                  <span style={{ fontWeight: 600, color: '#334155' }}>
                    {receipt.contactNumber}
                  </span>
                </div>
              )}
              {receipt.customerEmail && (
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                  <span style={{ color: '#64748B' }}>Email</span>
                  <span style={{ fontWeight: 600, color: '#334155' }}>
                    {receipt.customerEmail}
                  </span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748B' }}>
                  {receipt.source === 'bnpl' ? 'Transaction Type' : 'Disbursement'}
                </span>
                <span style={{ fontWeight: 600, color: '#334155' }}>
                  {receipt.source === 'bnpl'
                    ? 'Store Installment (BNPL)'
                    : receipt.disbursementMethod}
                </span>
              </div>
              {receipt.bnplItemSummary && receipt.bnplItemSummary.length > 0 && (
                <div
                  style={{
                    marginTop: '8px',
                    paddingTop: '8px',
                    borderTop: '1px dashed #CBD5E1',
                    color: '#475569',
                    fontSize: '11px',
                  }}
                >
                  Items: {receipt.bnplItemSummary.join(', ')}
                </div>
              )}
            </div>

            {/* Financial Summary */}
            <div
              style={{
                border: '1px solid #E2E8F0',
                borderRadius: '12px',
                padding: '14px',
                marginBottom: '16px',
                fontSize: '12px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{ color: '#64748B' }}>Loan Principal</span>
                <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                  {formatPHP(receipt.principal)}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{ color: '#64748B' }}>
                  Interest Rate ({receipt.interestType === 'flat' ? 'Flat Add-on' : 'Diminishing'})
                </span>
                <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                  {formatPercent(receipt.combinedRate)} / mo
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{ color: '#64748B' }}>Term Duration</span>
                <span style={{ fontWeight: 700 }}>
                  {receipt.months} {receipt.months === 1 ? 'Month' : 'Months'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{ color: '#64748B' }}>Total Interest</span>
                <span style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                  {formatPHP(receipt.customerTotalInterest)}
                </span>
              </div>
              {receipt.totalUpfrontFees > 0 && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <span style={{ color: '#64748B' }}>Processing & Stamp Fees</span>
                    <span style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                      -{formatPHP(receipt.totalUpfrontFees)}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                    <span style={{ color: '#64748B' }}>Net Proceeds Released</span>
                    <span style={{ fontWeight: 700, color: '#0B1F44', fontVariantNumeric: 'tabular-nums' }}>
                      {formatPHP(receipt.netDisbursement)}
                    </span>
                  </div>
                </>
              )}
              <div
                style={{
                  borderTop: '1px solid #E2E8F0',
                  paddingTop: '10px',
                  marginTop: '6px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span style={{ fontWeight: 700, color: '#0B1F44' }}>
                  Monthly Installment
                </span>
                <span
                  style={{
                    fontSize: '18px',
                    fontWeight: 800,
                    color: '#059669',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {formatPHP(receipt.monthlyInstallment)}
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginTop: '4px',
                  fontSize: '12px',
                }}
              >
                <span style={{ fontWeight: 600, color: '#334155' }}>
                  Total Repayment
                </span>
                <span style={{ fontWeight: 800, color: '#0B1F44', fontVariantNumeric: 'tabular-nums' }}>
                  {formatPHP(receipt.totalRepayment)}
                </span>
              </div>
            </div>

            {/* Schedule */}
            <div>
              <div
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  color: '#475569',
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  marginBottom: '8px',
                }}
              >
                Payment Schedule
              </div>
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '11px',
                }}
              >
                <thead>
                  <tr style={{ borderBottom: '1px solid #E2E8F0', color: '#64748B' }}>
                    <th style={{ textAlign: 'left', padding: '6px 4px' }}>#</th>
                    <th style={{ textAlign: 'left', padding: '6px 4px' }}>Due Date</th>
                    <th style={{ textAlign: 'right', padding: '6px 4px' }}>Amount</th>
                    <th style={{ textAlign: 'right', padding: '6px 4px' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {receipt.installments.map((inst) => (
                    <tr key={inst.index} style={{ borderBottom: '1px solid #F1F5F9' }}>
                      <td style={{ padding: '6px 4px', fontWeight: 600 }}>{inst.index}</td>
                      <td style={{ padding: '6px 4px', color: '#334155' }}>{inst.dueDate}</td>
                      <td
                        style={{
                          padding: '6px 4px',
                          textAlign: 'right',
                          fontWeight: 700,
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        {formatPHP(inst.amount)}
                      </td>
                      <td
                        style={{
                          padding: '6px 4px',
                          textAlign: 'right',
                          fontWeight: 700,
                          color: inst.paid ? '#059669' : '#64748B',
                        }}
                      >
                        {inst.paid ? 'PAID' : 'DUE'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div
              style={{
                marginTop: '16px',
                paddingTop: '10px',
                borderTop: '1px dashed #CBD5E1',
                textAlign: 'center',
                fontSize: '10px',
                color: '#94A3B8',
              }}
            >
              Generated offline by KitaVault
              {settings.adminEmail ? ` · Contact: ${settings.adminEmail}` : ''}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
