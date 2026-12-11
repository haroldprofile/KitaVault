import { AppProvider, useApp } from './context/AppContext';
import { AppShell } from './components/layout/AppShell';
import { SplashScreen } from './components/layout/SplashScreen';
import { HomeHub } from './components/hub/HomeHub';
import { LoanModule } from './components/loan/LoanModule';
import { StoreModule } from './components/store/StoreModule';
import { ExpensesModule } from './components/expenses/ExpensesModule';
import { MyPaymentsModule } from './components/mypayments/MyPaymentsModule';
import { SettingsView } from './components/settings/SettingsView';

function MainRouter() {
  const { activeModule, isDbReady, showSplash } = useApp();

  return (
    <>
      <SplashScreen visible={showSplash} />
      {isDbReady && (
        <div key={activeModule} className="animate-module-enter">
          {activeModule === 'hub' && <HomeHub />}
          {activeModule === 'loan' && <LoanModule />}
          {activeModule === 'store' && <StoreModule />}
          {activeModule === 'expenses' && <ExpensesModule />}
          {activeModule === 'mypayments' && <MyPaymentsModule />}
          {activeModule === 'settings' && <SettingsView />}
        </div>
      )}
    </>
  );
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
