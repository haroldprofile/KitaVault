import { useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import { Download, Loader2, Mail, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { InstallmentRecord, Loan } from '../../types';
import { formatPHP, round2 } from '../../utils/calculations';
import { emailReceiptPng, saveOrSharePng } from '../../utils/nativeExport';

export interface PaymentReceiptData {
  loan: Loan;
  installment: InstallmentRecord;
}

export function PaymentReceiptModal({
  data,
  onClose,
}: {
  data: PaymentReceiptData | null;
  onClose: () => void;
}) {
  const { settings, showToast } = useApp();
  const cardRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState<'png' | 'email' | null>(null);

  if (!data) return null;

  const { loan, installment } = data;
  const receiptNo = `PAY-${loan.loanCode}-M${installment.index}`;
  const remainingBalance = round2(
    loan.installments
      .filter((i) => !i.paid)
      .reduce((sum, i) => sum + i.amount, 0)
  );
  const paidCount = loan.installments.filter((i) => i.paid).length;

  const capturePng = async (): Promise<string> => {
    if (!cardRef.current) throw new Error('Receipt not ready');
    const canvas = await html2canvas(cardRef.current, {
      scale: 2,
      backgroundColor: '#FFFFFF',
      useCORS: true,
    });
    return canvas.toDataURL('image/png');
  };

  const handleDownload = async () => {
    setBusy('png');
    try {
      const dataUrl = await capturePng();
      await saveOrSharePng(`kitavault-${receiptNo}.png`, dataUrl);
      showToast('Payment receipt ready');
    } finally {
      setBusy(null);
    }
  };

  const handleEmail = async () => {
    setBusy('email');
    try {
      const dataUrl = await capturePng();
      const body = [
        `Dear ${loan.customerName},`,
        '',
        `Thank you for your payment on Loan ${loan.loanCode}.`,
        `Receipt No: ${receiptNo}`,
        `Installment: #${installment.index} of ${loan.months}`,
        `Amount Paid: ${formatPHP(installment.amount)}`,
        `Payment Method: ${installment.paymentMethod || loan.disbursementMethod}`,
        `Date Paid: ${installment.paidDate || ''}`,
        `Remaining Loan Balance: ${formatPHP(remainingBalance)}`,
        '',
        'Thank you for choosing KitaVault!',
      ].join('\n');

      await emailReceiptPng(`kitavault-${receiptNo}.png`, dataUrl, {
        toEmail: loan.customerEmail,
        adminEmail: settings.adminEmail,
        subject: `KitaVault Payment Receipt — ${receiptNo} (${formatPHP(installment.amount)})`,
        body,
      });
      showToast('Opened email client with payment receipt');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Official Payment Receipt"
    >
      <div className="animate-fade-up flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-bold text-brand-primary">
            Payment Receipt
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleEmail}
              disabled={busy !== null}
              className="flex items-center gap-1 rounded-xl bg-brand-primary px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-secondary disabled:opacity-60"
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
              onClick={handleDownload}
              disabled={busy !== null}
              className="flex items-center gap-1 rounded-xl bg-brand-gold px-3 py-1.5 text-xs font-extrabold text-brand-primary hover:bg-brand-gold-hover disabled:opacity-60"
            >
              {busy === 'png' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              PNG
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Close payment receipt"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Strict Customer-Safe Capture Container (HEX only for html2canvas) */}
        <div className="overflow-y-auto bg-slate-100 p-4">
          <div
            ref={cardRef}
            style={{
              backgroundColor: '#FFFFFF',
              color: '#0B1F44',
              border: '1px solid #CBD5E1',
              borderRadius: '16px',
              padding: '22px',
              fontFamily: '"Plus Jakarta Sans", Arial, sans-serif',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                borderBottom: '2px solid #0B1F44',
                paddingBottom: '12px',
                marginBottom: '14px',
              }}
            >
              <div>
                <div style={{ fontSize: '18px', fontWeight: 800, color: '#0B1F44' }}>
                  KitaVault
                </div>
                <div style={{ fontSize: '11px', color: '#64748B' }}>
                  Official Installment Payment Receipt
                </div>
              </div>
              <div
                style={{
                  backgroundColor: '#ECFDF5',
                  color: '#059669',
                  border: '1px solid #A7F3D0',
                  borderRadius: '9999px',
                  padding: '4px 10px',
                  fontSize: '11px',
                  fontWeight: 800,
                }}
              >
                PAID
              </div>
            </div>

            <div
              style={{
                backgroundColor: '#F8FAFC',
                border: '1px solid #E2E8F0',
                borderRadius: '12px',
                padding: '12px',
                marginBottom: '14px',
                fontSize: '12px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '5px' }}>
                <span style={{ color: '#64748B' }}>Receipt No.</span>
                <span style={{ fontWeight: 700, color: '#0B1F44' }}>{receiptNo}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '5px' }}>
                <span style={{ color: '#64748B' }}>Borrower</span>
                <span style={{ fontWeight: 700 }}>{loan.customerName}</span>
              </div>
              {loan.customerEmail && (
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '5px' }}>
                  <span style={{ color: '#64748B' }}>Email</span>
                  <span style={{ fontWeight: 600, color: '#334155' }}>
                    {loan.customerEmail}
                  </span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '5px' }}>
                <span style={{ color: '#64748B' }}>Date Paid</span>
                <span style={{ fontWeight: 600 }}>{installment.paidDate}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748B' }}>Payment Method</span>
                <span style={{ fontWeight: 700 }}>
                  {installment.paymentMethod || loan.disbursementMethod}
                </span>
              </div>
            </div>

            <div
              style={{
                border: '1px solid #E2E8F0',
                borderRadius: '12px',
                padding: '14px',
                fontSize: '12px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{ color: '#64748B' }}>Loan Reference</span>
                <span style={{ fontWeight: 700 }}>{loan.loanCode}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{ color: '#64748B' }}>Installment Applied</span>
                <span style={{ fontWeight: 700 }}>
                  #{installment.index} of {loan.months} (Due {installment.dueDate})
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                <span style={{ color: '#64748B' }}>Progress</span>
                <span style={{ fontWeight: 700 }}>
                  {paidCount} / {loan.months} Paid
                </span>
              </div>

              <div
                style={{
                  borderTop: '1px solid #E2E8F0',
                  marginTop: '10px',
                  paddingTop: '10px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span style={{ fontWeight: 700, color: '#0B1F44' }}>
                  Amount Paid
                </span>
                <span
                  style={{
                    fontSize: '20px',
                    fontWeight: 800,
                    color: '#059669',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {formatPHP(installment.amount)}
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginTop: '6px',
                  fontSize: '12px',
                }}
              >
                <span style={{ color: '#64748B' }}>Remaining Balance</span>
                <span
                  style={{
                    fontWeight: 800,
                    color: '#0B1F44',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {formatPHP(remainingBalance)}
                </span>
              </div>
            </div>

            <div
              style={{
                marginTop: '14px',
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
