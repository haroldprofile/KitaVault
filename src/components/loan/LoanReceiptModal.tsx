import { useMemo, useRef, useState } from 'react';
import html2canvas from 'html2canvas';
import { Download, Loader2, Mail, ShieldCheck, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type {
  InstallmentRecord,
  InterestType,
  PaymentMethod,
} from '../../types';
import { formatPercent, formatPHP } from '../../utils/calculations';
import { emailReceiptPng, saveOrSharePng } from '../../utils/nativeExport';
import {
  applyAntiTamperWatermark,
  generateReceiptVerificationCode,
} from '../../utils/receiptSecurity';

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

  const verificationCode = useMemo(() => {
    if (!receipt) return '';
    return generateReceiptVerificationCode(
      `${receipt.loanCode}|${receipt.customerName}|${receipt.principal}|${receipt.totalRepayment}|${receipt.disbursementDate}`
    );
  }, [receipt]);

  if (!receipt) return null;

  const orNumber = `OR-${receipt.loanCode}`;

  const captureWatermarkedPng = async (): Promise<string> => {
    if (!receiptRef.current) throw new Error('Receipt unavailable');
    const canvas = await html2canvas(receiptRef.current, {
      scale: 2,
      backgroundColor: '#FFFFFF',
      useCORS: true,
    });
    return applyAntiTamperWatermark(
      canvas,
      `KITAVAULT OFFICIAL · ${orNumber}`,
      verificationCode
    );
  };

  const handleDownloadPng = async () => {
    setBusy('png');
    try {
      const dataUrl = await captureWatermarkedPng();
      await saveOrSharePng(`kitavault-${orNumber}.png`, dataUrl);
      showToast('Watermarked Official Receipt ready');
    } finally {
      setBusy(null);
    }
  };

  const handleSendEmail = async () => {
    setBusy('email');
    try {
      const dataUrl = await captureWatermarkedPng();
      const body = [
        `OFFICIAL LOAN DISCLOSURE & SCHEDULE`,
        `==================================================`,
        `Official Receipt No. : ${orNumber}`,
        `Verification ID      : ${verificationCode}`,
        `Issued Date          : ${receipt.disbursementDate}`,
        `Borrower             : ${receipt.customerName || 'Valued Client'}`,
        receipt.contactNumber ? `Contact No.          : ${receipt.contactNumber}` : null,
        `Channel / Type       : ${receipt.source === 'bnpl' ? 'Store Installment (BNPL)' : receipt.disbursementMethod}`,
        ``,
        `LOAN SUMMARY`,
        `--------------------------------------------------`,
        `Principal Amount     : ${formatPHP(receipt.principal)}`,
        `Interest Rate        : ${formatPercent(receipt.combinedRate)} / month (${receipt.interestType === 'flat' ? 'Flat Add-on' : 'Diminishing'})`,
        `Term Duration        : ${receipt.months} ${receipt.months === 1 ? 'Month' : 'Months'}`,
        receipt.totalUpfrontFees > 0
          ? `Upfront Fees         : ${formatPHP(receipt.totalUpfrontFees)}`
          : null,
        receipt.totalUpfrontFees > 0
          ? `Net Proceeds         : ${formatPHP(receipt.netDisbursement)}`
          : null,
        `Monthly Installment  : ${formatPHP(receipt.monthlyInstallment)}`,
        `Total Repayment      : ${formatPHP(receipt.totalRepayment)}`,
        `==================================================`,
        ``,
        `Please find the watermarked Official Receipt PNG attached for your records.`,
        settings.adminEmail
          ? `For billing inquiries, reply to: ${settings.adminEmail}`
          : `Issued via KitaVault Financial Suite`,
      ]
        .filter((line): line is string => line !== null)
        .join('\n');

      await emailReceiptPng(`kitavault-${orNumber}.png`, dataUrl, {
        toEmail: receipt.customerEmail,
        adminEmail: settings.adminEmail,
        subject: `[KitaVault OR] Loan Disclosure ${orNumber} — ${receipt.customerName || 'Client'} (${verificationCode})`,
        body,
      });
      showToast('Opened email client with Official Receipt');
    } finally {
      setBusy(null);
    }
  };

  // STRICT CUSTOMER-SAFE ENTERPRISE OFFICIAL RECEIPT:
  // Explicit HEX inline styles inside receiptRef so html2canvas never encounters Tailwind v4 oklch() colors.
  // Zero mention of Base vs Markup split anywhere in this component.
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Official Loan Receipt"
    >
      <div className="animate-fade-up flex max-h-[93vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-brand-emerald-dark" />
            <h2 className="text-sm font-extrabold text-brand-primary">
              Enterprise Official Receipt Preview
            </h2>
          </div>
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
              Send Email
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
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
              aria-label="Close receipt"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="overflow-y-auto bg-slate-200/80 p-3 sm:p-5">
          <div
            ref={receiptRef}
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
            {/* Live preview diagonal watermark overlay */}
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
                fontSize: '26px',
                fontWeight: 900,
                letterSpacing: '0.14em',
                color: '#0B1F44',
                whiteSpace: 'nowrap',
                userSelect: 'none',
              }}
            >
              KITAVAULT OFFICIAL · {verificationCode}
            </div>

            {/* Enterprise Letterhead */}
            <div
              style={{
                backgroundColor: '#0B1F44',
                color: '#FFFFFF',
                padding: '18px 22px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <img
                  src="/logo-mark.png"
                  alt="KitaVault"
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '10px',
                    backgroundColor: '#FFFFFF',
                    padding: '3px',
                    objectFit: 'contain',
                  }}
                />
                <div>
                  <div
                    style={{
                      fontSize: '18px',
                      fontWeight: 800,
                      letterSpacing: '-0.02em',
                      color: '#FFFFFF',
                    }}
                  >
                    KITAVAULT
                  </div>
                  <div style={{ fontSize: '10px', color: '#CBD5E1', letterSpacing: '0.08em' }}>
                    MICRO-LENDING &amp; RETAIL FINANCE SUITE
                  </div>
                </div>
              </div>

              <div style={{ textAlign: 'right' }}>
                <div
                  style={{
                    display: 'inline-block',
                    backgroundColor: '#F4B942',
                    color: '#0B1F44',
                    fontSize: '10px',
                    fontWeight: 800,
                    padding: '3px 9px',
                    borderRadius: '9999px',
                    letterSpacing: '0.06em',
                  }}
                >
                  OFFICIAL LOAN OR
                </div>
                <div style={{ fontSize: '12px', fontWeight: 700, marginTop: '5px', color: '#FFFFFF' }}>
                  {orNumber}
                </div>
                <div style={{ fontSize: '10px', color: '#00C896', fontWeight: 700 }}>
                  ID: {verificationCode}
                </div>
              </div>
            </div>

            <div style={{ padding: '20px 22px' }}>
              {/* Two-Column Issuer & Borrower Grid */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '12px',
                  marginBottom: '16px',
                }}
              >
                <div
                  style={{
                    backgroundColor: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    borderRadius: '10px',
                    padding: '11px 13px',
                    fontSize: '11px',
                  }}
                >
                  <div
                    style={{
                      fontSize: '9px',
                      fontWeight: 800,
                      color: '#64748B',
                      letterSpacing: '0.08em',
                      marginBottom: '6px',
                    }}
                  >
                    ISSUED BY
                  </div>
                  <div style={{ fontWeight: 800, color: '#0B1F44', fontSize: '12px' }}>
                    KitaVault Operations
                  </div>
                  {settings.adminEmail && (
                    <div style={{ color: '#475569', marginTop: '2px' }}>
                      {settings.adminEmail}
                    </div>
                  )}
                  <div style={{ color: '#64748B', marginTop: '4px' }}>
                    Issued: <strong>{receipt.disbursementDate}</strong>
                  </div>
                  <div style={{ color: '#64748B', marginTop: '2px' }}>
                    Channel:{' '}
                    <strong>
                      {receipt.source === 'bnpl'
                        ? 'Store BNPL'
                        : receipt.disbursementMethod}
                    </strong>
                  </div>
                </div>

                <div
                  style={{
                    backgroundColor: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    borderRadius: '10px',
                    padding: '11px 13px',
                    fontSize: '11px',
                  }}
                >
                  <div
                    style={{
                      fontSize: '9px',
                      fontWeight: 800,
                      color: '#64748B',
                      letterSpacing: '0.08em',
                      marginBottom: '6px',
                    }}
                  >
                    BORROWER DETAILS
                  </div>
                  <div style={{ fontWeight: 800, color: '#0B1F44', fontSize: '12px' }}>
                    {receipt.customerName || 'Walk-in Customer'}
                  </div>
                  {receipt.contactNumber && (
                    <div style={{ color: '#475569', marginTop: '2px' }}>
                      Tel: {receipt.contactNumber}
                    </div>
                  )}
                  {receipt.customerEmail && (
                    <div style={{ color: '#475569', marginTop: '2px' }}>
                      {receipt.customerEmail}
                    </div>
                  )}
                  {receipt.bnplItemSummary && receipt.bnplItemSummary.length > 0 && (
                    <div style={{ color: '#059669', fontWeight: 700, marginTop: '4px' }}>
                      Items: {receipt.bnplItemSummary.join(', ')}
                    </div>
                  )}
                </div>
              </div>

              {/* Financial Statement Table */}
              <div
                style={{
                  border: '1px solid #CBD5E1',
                  borderRadius: '10px',
                  overflow: 'hidden',
                  marginBottom: '16px',
                  fontSize: '12px',
                }}
              >
                <div
                  style={{
                    backgroundColor: '#F1F5F9',
                    padding: '8px 14px',
                    fontSize: '10px',
                    fontWeight: 800,
                    color: '#475569',
                    letterSpacing: '0.06em',
                  }}
                >
                  AUTHORIZED LOAN STATEMENT
                </div>
                <div style={{ padding: '12px 14px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '7px' }}>
                    <span style={{ color: '#64748B' }}>Loan Principal Amount</span>
                    <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                      {formatPHP(receipt.principal)}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '7px' }}>
                    <span style={{ color: '#64748B' }}>
                      Rate ({receipt.interestType === 'flat' ? 'Monthly Add-on' : 'Diminishing Balance'})
                    </span>
                    <span style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                      {formatPercent(receipt.combinedRate)} / mo
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '7px' }}>
                    <span style={{ color: '#64748B' }}>Repayment Term</span>
                    <span style={{ fontWeight: 700 }}>
                      {receipt.months} {receipt.months === 1 ? 'Month' : 'Months'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '7px' }}>
                    <span style={{ color: '#64748B' }}>Total Interest Charge</span>
                    <span style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                      {formatPHP(receipt.customerTotalInterest)}
                    </span>
                  </div>
                  {receipt.totalUpfrontFees > 0 && (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '7px' }}>
                        <span style={{ color: '#64748B' }}>Processing &amp; Doc Stamp Fees</span>
                        <span style={{ fontWeight: 600, color: '#475569', fontVariantNumeric: 'tabular-nums' }}>
                          -{formatPHP(receipt.totalUpfrontFees)}
                        </span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                        <span style={{ color: '#64748B' }}>Net Proceeds Released</span>
                        <span style={{ fontWeight: 700, color: '#0B1F44', fontVariantNumeric: 'tabular-nums' }}>
                          {formatPHP(receipt.netDisbursement)}
                        </span>
                      </div>
                    </>
                  )}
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
                      MONTHLY INSTALLMENT
                    </div>
                    <div
                      style={{
                        fontSize: '18px',
                        fontWeight: 800,
                        color: '#F4B942',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {formatPHP(receipt.monthlyInstallment)}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '10px', color: '#CBD5E1' }}>
                      TOTAL REPAYMENT
                    </div>
                    <div
                      style={{
                        fontSize: '16px',
                        fontWeight: 800,
                        color: '#00C896',
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {formatPHP(receipt.totalRepayment)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Amortization Schedule */}
              <div>
                <div
                  style={{
                    fontSize: '10px',
                    fontWeight: 800,
                    color: '#475569',
                    letterSpacing: '0.06em',
                    marginBottom: '6px',
                  }}
                >
                  OFFICIAL AMORTIZATION SCHEDULE
                </div>
                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    fontSize: '11px',
                    border: '1px solid #E2E8F0',
                  }}
                >
                  <thead>
                    <tr style={{ backgroundColor: '#F8FAFC', borderBottom: '1px solid #CBD5E1', color: '#475569' }}>
                      <th style={{ textAlign: 'left', padding: '7px 8px' }}>Inst #</th>
                      <th style={{ textAlign: 'left', padding: '7px 8px' }}>Due Date</th>
                      <th style={{ textAlign: 'right', padding: '7px 8px' }}>Amount Due</th>
                      <th style={{ textAlign: 'right', padding: '7px 8px' }}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {receipt.installments.map((inst, idx) => (
                      <tr
                        key={inst.index}
                        style={{
                          borderBottom: '1px solid #F1F5F9',
                          backgroundColor: idx % 2 === 1 ? '#F8FAFC' : '#FFFFFF',
                        }}
                      >
                        <td style={{ padding: '6px 8px', fontWeight: 700 }}>{inst.index}</td>
                        <td style={{ padding: '6px 8px', color: '#334155', fontVariantNumeric: 'tabular-nums' }}>
                          {inst.dueDate}
                        </td>
                        <td
                          style={{
                            padding: '6px 8px',
                            textAlign: 'right',
                            fontWeight: 700,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {formatPHP(inst.amount)}
                        </td>
                        <td
                          style={{
                            padding: '6px 8px',
                            textAlign: 'right',
                            fontWeight: 800,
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
                <span>Electronic Official Receipt · Valid without wet signature</span>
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
