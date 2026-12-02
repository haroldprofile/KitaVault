import { AppProvider, useApp } from './context/AppContext';
import { AppShell } from './components/layout/AppShell';
import { DashboardView } from './components/dashboard/DashboardView';
import { LoanModule } from './components/loan/LoanModule';
import { StoreModule } from './components/store/StoreModule';
import { ExpensesModule } from './components/expenses/ExpensesModule';
import { SettingsView } from './components/settings/SettingsView';

function MainRouter() {
  const { activeTab, isDbReady } = useApp();

  if (!isDbReady) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-4 text-sm font-semibold text-brand-primary shadow-xs">
          Loading KitaVault offline vault...
        </div>
      </div>
    );
  }

  switch (activeTab) {
    case 'dashboard':
      return <DashboardView />;
    case 'loan':
      return <LoanModule />;
    case 'store':
      return <StoreModule />;
    case 'expenses':
      return <ExpensesModule />;
    case 'settings':
      return <SettingsView />;
    default:
      return <DashboardView />;
  }
}

export default function App() {
  return (
    <AppProvider>
      <AppShell>
        <MainRouter />
      </AppShell>
    </AppProvider>
  );
}
