import { useEffect } from 'react';
import { Calculator, LayoutDashboard, ListChecks } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { LendingDashboard } from './LendingDashboard';
import { LoanCalculator } from './LoanCalculator';
import { LoanLedger } from './LoanLedger';

export function LoanModule() {
  const { pendingBnplCart, loanTab, setLoanTab } = useApp();

  useEffect(() => {
    if (pendingBnplCart) {
      setLoanTab('calc');
    }
  }, [pendingBnplCart, setLoanTab]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-brand-primary">
            Lending & Loans Workspace
          </h1>
          <p className="text-xs text-slate-500">
            Dedicated lending dashboard, calculator, customer & payment receipts
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setLoanTab('dashboard')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
              loanTab === 'dashboard'
                ? 'bg-brand-primary text-brand-gold'
                : 'text-slate-600 hover:text-brand-primary'
            }`}
          >
            <LayoutDashboard className="h-3.5 w-3.5" />
            Dashboard
          </button>
          <button
            type="button"
            onClick={() => setLoanTab('calc')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
              loanTab === 'calc'
                ? 'bg-brand-primary text-brand-gold'
                : 'text-slate-600 hover:text-brand-primary'
            }`}
          >
            <Calculator className="h-3.5 w-3.5" />
            Calculator
          </button>
          <button
            type="button"
            onClick={() => setLoanTab('ledger')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
              loanTab === 'ledger'
                ? 'bg-brand-primary text-brand-gold'
                : 'text-slate-600 hover:text-brand-primary'
            }`}
          >
            <ListChecks className="h-3.5 w-3.5" />
            Ledger
          </button>
        </div>
      </div>

      {loanTab === 'dashboard' && <LendingDashboard />}
      {loanTab === 'calc' && (
        <LoanCalculator onLoanSaved={() => setLoanTab('ledger')} />
      )}
      {loanTab === 'ledger' && <LoanLedger />}
    </div>
  );
}
