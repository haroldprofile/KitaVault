import { useEffect, useState } from 'react';
import { Calculator, ListChecks } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { LoanCalculator } from './LoanCalculator';
import { LoanLedger } from './LoanLedger';

export function LoanModule() {
  const { pendingBnplCart } = useApp();
  const [subTab, setSubTab] = useState<'calc' | 'ledger'>('calc');

  useEffect(() => {
    if (pendingBnplCart) {
      setSubTab('calc');
    }
  }, [pendingBnplCart]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-brand-primary">
            Smart Loan Engine
          </h1>
          <p className="text-xs text-slate-500">
            Amortization calculator, customer-safe receipts, and active ledger
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setSubTab('calc')}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
              subTab === 'calc'
                ? 'bg-brand-primary text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calculator className="h-3.5 w-3.5" />
            Calculator
          </button>
          <button
            type="button"
            onClick={() => setSubTab('ledger')}
            className={`flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold transition-colors ${
              subTab === 'ledger'
                ? 'bg-brand-primary text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ListChecks className="h-3.5 w-3.5" />
            Active Loans Ledger
          </button>
        </div>
      </div>

      {subTab === 'calc' ? (
        <LoanCalculator onLoanSaved={() => setSubTab('ledger')} />
      ) : (
        <LoanLedger />
      )}
    </div>
  );
}
