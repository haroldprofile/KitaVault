import { useMemo, useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import { Download, Loader2, Mail, ShieldCheck, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { InstallmentRecord, Loan } from '../../types';
import { formatPHP, round2 } from '../../utils/calculations';
import { emailReceiptPng, saveOrSharePng } from '../../utils/nativeExport';
import {
  applyAntiTamperWatermark,
  generateReceiptVerificationCode,
} from '../../utils/receiptSecurity';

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

  const verificationCode = useMemo(() => {
    if (!data) return '';
    return generateReceiptVerificationCode(
      `PAY|${data.loan.loanCode}|M${data.installment.index}|${data.installment.amount}|${data.installment.paidDate ?? ''}`
    );
  }, [data]);

  if (!data) return null;

  const { loan, installment } = data;
  const receiptNo = `PAY-${loan.loanCode}-M${installment.index}`;
  const remainingBalance = round2(
    loan.installments
      .filter((i) => !i.paid)
      .reduce((sum, i) => sum + i.amount, 0)
  );
  const paidCount = loan.installments.filter((i) => i.paid).length;

  const captureWatermarkedPng = async (): Promise<string> => {
    if (!cardRef.current) throw new Error('Receipt not ready');
    const canvas = await html2canvas(cardRef.current, {
      scale: 2,
      backgroundColor: '#FFFFFF',
      useCORS: true,
    });
    return applyAntiTamperWatermark(
      canvas,
      `KITAVAULT PAID · ${receiptNo}`,
      verificationCode
    );
  };

  const handleDownload = async () => {
    setBusy('png');
    try {
      const dataUrl = await captureWatermarkedPng();
      await saveOrSharePng(`kitavault-${receiptNo}.png`, dataUrl);
      showToast('Watermarked Payment Receipt ready');
    } finally {
      setBusy(null);
    }
  };

  const handleEmail = async () => {
    setBusy('email');
    try {
      const dataUrl = await captureWatermarkedPng();
      const body = [
        `OFFICIAL INSTALLMENT PAYMENT RECEIPT`,
        `==================================================`,
        `Receipt No.          : ${receiptNo}`,
        `Verification ID      : ${verificationCode}`,
        `Borrower             : ${loan.customerName}`,
        `Loan Reference       : ${loan.loanCode}`,
        `Date Paid            : ${installment.paidDate || ''}`,
        `Payment Method       : ${installment.paymentMethod || loan.disbursementMethod}`,
        ``,
        `PAYMENT BREAKDOWN`,
        `--------------------------------------------------`,
        `Installment Applied  : #${installment.index} of ${loan.months} (Due ${installment.dueDate})`,
        `Amount Paid          : ${formatPHP(installment.amount)}`,
        `Progress             : ${paidCount} / ${loan.months} Paid`,
        `Remaining Balance    : ${formatPHP(remainingBalance)}`,
        `Status               : PAID & SETTLED`,
        `==================================================`,
        ``,
        `Please find your watermarked Official Payment Receipt PNG attached.`,
        settings.adminEmail
          ? `For inquiries, contact: ${settings.adminEmail}`
          : `Issued via KitaVault Financial Suite`,
      ].join('\n');

      await emailReceiptPng(`kitavault-${receiptNo}.png`, dataUrl, {
        toEmail: loan.customerEmail,
        adminEmail: settings.adminEmail,
        subject: `[KitaVault OR] Payment Receipt ${receiptNo} — ${formatPHP(installment.amount)} (${verificationCode})`,
        body,
      });
      showToast('Opened email client with Official Payment Receipt');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Official Payment Receipt"
    >
      <div className="animate-fade-up flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-brand-emerald-dark" />
            <h2 className="text-sm font-extrabold text-brand-primary">
              Official Payment OR
            </h2>
          </div>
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
              Send Email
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
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              aria-label="Close payment receipt"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Strict Customer-Safe Enterprise Payment Receipt (HEX only for html2canvas) */}
        <div className="overflow-y-auto bg-slate-200/80 p-4">
          <div
            ref={cardRef}
            style={{
              position: 'relative',
              overflow: 'hidden',
              backgroundColor: '#FFFFFF',
              color: '#0B1F44',
              border: '1px solid #CBD5E1',
              borderRadius: '14px',
              fontFamily: '"Plus Jakarta Sans", Arial, sans-serif',
            }}
          >
            {/* Live preview watermark overlay */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                pointerEvents: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transform: 'rotate(-26deg)',
                opacity: 0.065,
                fontSize: '22px',
                fontWeight: 900,
                letterSpacing: '0.12em',
                color: '#0B1F44',
                whiteSpace: 'nowrap',
                userSelect: 'none',
              }}
            >
              KITAVAULT PAID · {verificationCode}
            </div>

            {/* Enterprise Letterhead */}
            <div
              style={{
                backgroundColor: '#0B1F44',
                color: '#FFFFFF',
                padding: '16px 20px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <img
                  src="/logo-mark.png"
                  alt="KitaVault"
                  style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '9px',
                    backgroundColor: '#FFFFFF',
                    padding: '3px',
                    objectFit: 'contain',
                  }}
                />
                <div>
                  <div style={{ fontSize: '16px', fontWeight: 800, color: '#FFFFFF' }}>
                    KITAVAULT
                  </div>
                  <div style={{ fontSize: '10px', color: '#CBD5E1' }}>
                    OFFICIAL PAYMENT RECEIPT
                  </div>
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div
                  style={{
                    display: 'inline-block',
                    backgroundColor: '#00C896',
                    color: '#0B1F44',
                    borderRadius: '9999px',
                    padding: '3px 10px',
                    fontSize: '10px',
                    fontWeight: 800,
                  }}
                >
                  PAID &amp; VERIFIED
                </div>
                <div style={{ fontSize: '10px', color: '#F4B942', fontWeight: 700, marginTop: '4px' }}>
                  ID: {verificationCode}
                </div>
              </div>
            </div>

            <div style={{ padding: '18px 20px' }}>
              <div
                style={{
                  backgroundColor: '#F8FAFC',
                  border: '1px solid #E2E8F0',
                  borderRadius: '10px',
                  padding: '12px',
                  marginBottom: '14px',
                  fontSize: '11px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '5px' }}>
                  <span style={{ color: '#64748B' }}>Official Receipt No.</span>
                  <span style={{ fontWeight: 800, color: '#0B1F44' }}>{receiptNo}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '5px' }}>
                  <span style={{ color: '#64748B' }}>Payer / Borrower</span>
                  <span style={{ fontWeight: 700 }}>{loan.customerName}</span>
                </div>
                {loan.customerEmail && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '5px' }}>
                    <span style={{ color: '#64748B' }}>Borrower Email</span>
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
                  <span style={{ color: '#64748B' }}>Payment Channel</span>
                  <span style={{ fontWeight: 700 }}>
                    {installment.paymentMethod || loan.disbursementMethod}
                  </span>
                </div>
              </div>

              <div
                style={{
                  border: '1px solid #CBD5E1',
                  borderRadius: '10px',
                  overflow: 'hidden',
                  fontSize: '12px',
                }}
              >
                <div style={{ padding: '12px 14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <span style={{ color: '#64748B' }}>Loan Reference</span>
                    <span style={{ fontWeight: 700 }}>{loan.loanCode}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <span style={{ color: '#64748B' }}>Installment Settled</span>
                    <span style={{ fontWeight: 700 }}>
                      #{installment.index} of {loan.months} (Due {installment.dueDate})
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#64748B' }}>Account Progress</span>
                    <span style={{ fontWeight: 700 }}>
                      {paidCount} / {loan.months} Paid
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    backgroundColor: '#0B1F44',
                    color: '#FFFFFF',
                    padding: '12px 14px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '10px', color: '#CBD5E1' }}>
                      AMOUNT PAID
                    </div>
                    <div
                      style={{
                        fontSize: '20px',
                        fontWeight: 800,
                        color: '#00C896',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {formatPHP(installment.amount)}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '10px', color: '#CBD5E1' }}>
                      REMAINING BALANCE
                    </div>
                    <div
                      style={{
                        fontSize: '15px',
                        fontWeight: 800,
                        color: '#F4B942',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {formatPHP(remainingBalance)}
                    </div>
                  </div>
                </div>
              </div>

              <div
                style={{
                  marginTop: '14px',
                  paddingTop: '10px',
                  borderTop: '1px dashed #CBD5E1',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '10px',
                  color: '#64748B',
                }}
              >
                <span>
                  {settings.adminEmail
                    ? `Issued by: ${settings.adminEmail}`
                    : 'Electronic Official Receipt'}
                </span>
                <span style={{ fontWeight: 700, color: '#0B1F44' }}>
                  {verificationCode}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
