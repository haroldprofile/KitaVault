import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type {
  ActiveModule,
  AppSettings,
  ExpensesSubTab,
  LoanSubTab,
  MyPaymentsSubTab,
  PendingBnplCart,
  StoreSubTab,
} from '../types';
import { loadSettings, saveSettings } from '../utils/settings';
import { db, seedInitialDataIfNeeded } from '../db/database';
import { runAutoBackup } from '../utils/autoBackup';

interface AppContextValue {
  isAdminMode: boolean;
  unlockAdmin: (pin: string) => boolean;
  unlockAdminByBiometric: () => void;
  lockAdmin: () => void;
  showPinModal: boolean;
  setShowPinModal: (open: boolean) => void;
  settings: AppSettings;
  updateSettings: (next: AppSettings) => void;
  activeModule: ActiveModule;
  setActiveModule: (mod: ActiveModule) => void;
  loanTab: LoanSubTab;
  setLoanTab: (tab: LoanSubTab) => void;
  storeTab: StoreSubTab;
  setStoreTab: (tab: StoreSubTab) => void;
  expensesTab: ExpensesSubTab;
  setExpensesTab: (tab: ExpensesSubTab) => void;
  myPaymentsTab: MyPaymentsSubTab;
  setMyPaymentsTab: (tab: MyPaymentsSubTab) => void;
  openModule: (mod: ActiveModule) => void;
  pendingBnplCart: PendingBnplCart | null;
  setPendingBnplCart: (cart: PendingBnplCart | null) => void;
  isDbReady: boolean;
  showSplash: boolean;
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  // Dual-Mode Security: ALWAYS boots into Customer-Facing Safe Mode on load
  const [isAdminMode, setIsAdminMode] = useState<boolean>(false);
  const [showPinModal, setShowPinModal] = useState<boolean>(false);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  const [activeModule, setActiveModule] = useState<ActiveModule>('hub');
  const [loanTab, setLoanTab] = useState<LoanSubTab>('dashboard');
  const [storeTab, setStoreTab] = useState<StoreSubTab>('dashboard');
  const [expensesTab, setExpensesTab] = useState<ExpensesSubTab>('dashboard');
  const [myPaymentsTab, setMyPaymentsTab] =
    useState<MyPaymentsSubTab>('dashboard');

  const [pendingBnplCart, setPendingBnplCart] = useState<PendingBnplCart | null>(
    null
  );
  const [isDbReady, setIsDbReady] = useState<boolean>(false);
  const [minSplashDone, setMinSplashDone] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const autoBackupEnabledRef = useRef<boolean>(settings.autoBackupEnabled);
  autoBackupEnabledRef.current = settings.autoBackupEnabled;

  useEffect(() => {
    let mounted = true;
    const timer = setTimeout(() => {
      if (mounted) setMinSplashDone(true);
    }, 650);

    seedInitialDataIfNeeded()
      .catch((err) => {
        console.error('Failed to seed initial KitaVault data:', err);
      })
      .finally(() => {
        if (mounted) setIsDbReady(true);
      });
    return () => {
      mounted = false;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    if (!isDbReady) return;

    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    if (autoBackupEnabledRef.current) {
      runAutoBackup().catch(() => {});
    }

    const scheduleBackup = () => {
      if (!autoBackupEnabledRef.current) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (autoBackupEnabledRef.current) {
          runAutoBackup().catch(() => {});
        }
      }, 15000);
    };

    const watchedTables = [
      db.loans,
      db.inventory,
      db.sales,
      db.expenses,
      db.stockLogs,
      db.externalLoans,
      db.personalNotes,
    ];

    const onCreating = () => {
      scheduleBackup();
    };
    const onUpdating = () => {
      scheduleBackup();
    };
    const onDeleting = () => {
      scheduleBackup();
    };

    for (const table of watchedTables) {
      table.hook('creating', onCreating);
      table.hook('updating', onUpdating);
      table.hook('deleting', onDeleting);
    }

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      for (const table of watchedTables) {
        table.hook('creating').unsubscribe(onCreating);
        table.hook('updating').unsubscribe(onUpdating);
        table.hook('deleting').unsubscribe(onDeleting);
      }
    };
  }, [isDbReady]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = setTimeout(() => setToastMessage(null), 3200);
    return () => clearTimeout(timer);
  }, [toastMessage]);

  const unlockAdmin = useCallback(
    (pin: string) => {
      if (pin === settings.adminPin) {
        setIsAdminMode(true);
        setShowPinModal(false);
        showToast('Admin Mode unlocked');
        return true;
      }
      return false;
    },
    [settings.adminPin, showToast]
  );

  const unlockAdminByBiometric = useCallback(() => {
    setIsAdminMode(true);
    setShowPinModal(false);
    showToast('Admin Mode unlocked via Biometrics');
  }, [showToast]);

  const lockAdmin = useCallback(() => {
    setIsAdminMode(false);
    setActiveModule((prev) => (prev === 'mypayments' ? 'hub' : prev));
    showToast('Switched to Customer Safe Mode');
  }, [showToast]);

  const updateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  const openModule = useCallback((mod: ActiveModule) => {
    setActiveModule(mod);
    if (mod === 'loan') setLoanTab('dashboard');
    if (mod === 'store') setStoreTab('dashboard');
    if (mod === 'expenses') setExpensesTab('dashboard');
    if (mod === 'mypayments') setMyPaymentsTab('dashboard');
  }, []);

  return (
    <AppContext.Provider
      value={{
        isAdminMode,
        unlockAdmin,
        unlockAdminByBiometric,
        lockAdmin,
        showPinModal,
        setShowPinModal,
        settings,
        updateSettings,
        activeModule,
        setActiveModule,
        loanTab,
        setLoanTab,
        storeTab,
        setStoreTab,
        expensesTab,
        setExpensesTab,
        myPaymentsTab,
        setMyPaymentsTab,
        openModule,
        pendingBnplCart,
        setPendingBnplCart,
        isDbReady,
        showSplash: !isDbReady || !minSplashDone,
        toastMessage,
        showToast,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
