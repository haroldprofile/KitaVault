import { LayoutDashboard, Lock, NotebookPen, Wallet } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ExternalLoansView } from './ExternalLoansView';
import { MyPaymentsDashboard } from './MyPaymentsDashboard';
import { PersonalNotesView } from './PersonalNotesView';

export function MyPaymentsModule() {
  const { isAdminMode, setShowPinModal, myPaymentsTab, setMyPaymentsTab } =
    useApp();

  if (!isAdminMode) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
        <Lock className="mx-auto h-8 w-8 text-brand-gold" />
        <h2 className="mt-3 text-base font-extrabold text-brand-primary">
          Admin Mode Required
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Personal lending app payments and notes are protected in Customer Safe
          Mode.
        </p>
        <button
          type="button"
          onClick={() => setShowPinModal(true)}
          className="mt-4 rounded-xl bg-brand-primary px-4 py-2 text-xs font-bold text-brand-gold"
        >
          Unlock Admin View
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-brand-primary">
            My Payments &amp; Notes
          </h1>
          <p className="text-xs text-slate-500">
            Track your loans from other lending apps, upload payment receipts,
            and manage notes
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setMyPaymentsTab('dashboard')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
              myPaymentsTab === 'dashboard'
                ? 'bg-brand-primary text-brand-gold'
                : 'text-slate-600 hover:text-brand-primary'
            }`}
          >
            <LayoutDashboard className="h-3.5 w-3.5" />
            Dashboard
          </button>
          <button
            type="button"
            onClick={() => setMyPaymentsTab('loans')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
              myPaymentsTab === 'loans'
                ? 'bg-brand-primary text-brand-gold'
                : 'text-slate-600 hover:text-brand-primary'
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            My Loans
          </button>
          <button
            type="button"
            onClick={() => setMyPaymentsTab('notes')}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
              myPaymentsTab === 'notes'
                ? 'bg-brand-primary text-brand-gold'
                : 'text-slate-600 hover:text-brand-primary'
            }`}
          >
            <NotebookPen className="h-3.5 w-3.5" />
            My Notes
          </button>
        </div>
      </div>

      {myPaymentsTab === 'dashboard' && <MyPaymentsDashboard />}
      {myPaymentsTab === 'loans' && <ExternalLoansView />}
      {myPaymentsTab === 'notes' && <PersonalNotesView />}
    </div>
  );
}
