import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import type { ActiveTab, AppSettings, PendingBnplCart } from '../types';
import { loadSettings, saveSettings } from '../utils/settings';
import { seedInitialDataIfNeeded } from '../db/database';

interface AppContextValue {
  isAdminMode: boolean;
  unlockAdmin: (pin: string) => boolean;
  lockAdmin: () => void;
  showPinModal: boolean;
  setShowPinModal: (open: boolean) => void;
  settings: AppSettings;
  updateSettings: (next: AppSettings) => void;
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  pendingBnplCart: PendingBnplCart | null;
  setPendingBnplCart: (cart: PendingBnplCart | null) => void;
  isDbReady: boolean;
  toastMessage: string | null;
  showToast: (msg: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  // Dual-Mode Security: ALWAYS boots into Customer-Facing Safe Mode on load
  const [isAdminMode, setIsAdminMode] = useState<boolean>(false);
  const [showPinModal, setShowPinModal] = useState<boolean>(false);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [pendingBnplCart, setPendingBnplCart] = useState<PendingBnplCart | null>(
    null
  );
  const [isDbReady, setIsDbReady] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    seedInitialDataIfNeeded()
      .catch((err) => {
        console.error('Failed to seed initial KitaVault data:', err);
      })
      .finally(() => {
        if (mounted) setIsDbReady(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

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

  const lockAdmin = useCallback(() => {
    setIsAdminMode(false);
    showToast('Switched to Customer Safe Mode');
  }, [showToast]);

  const updateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  }, []);

  return (
    <AppContext.Provider
      value={{
        isAdminMode,
        unlockAdmin,
        lockAdmin,
        showPinModal,
        setShowPinModal,
        settings,
        updateSettings,
        activeTab,
        setActiveTab,
        pendingBnplCart,
        setPendingBnplCart,
        isDbReady,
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
