import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Bell,
  Boxes,
  Calculator,
  CheckCircle2,
  ClipboardList,
  HardDriveDownload,
  Home,
  LayoutDashboard,
  LayoutGrid,
  ListChecks,
  Lock,
  NotebookPen,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Store,
  Unlock,
  Wallet,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db } from '../../db/database';
import {
  computeAdminNotifications,
  pushAdminNotifications,
} from '../../utils/notifications';
import {
  checkForAppUpdate,
  type UpdateCheckResult,
} from '../../utils/appUpdater';
import {
  AUTOBACKUP_EVENT,
  type AutoBackupEventDetail,
} from '../../utils/autoBackup';
import { NotificationDrawer } from './NotificationDrawer';
import { PinModal } from './PinModal';
import { UpdateModal } from './UpdateModal';

interface NavButtonItem {
  id: string;
  label: string;
  icon: typeof Home;
  active: boolean;
  badge?: boolean;
  onClick: () => void;
}

export function AppShell({ children }: { children: ReactNode }) {
  const {
    isAdminMode,
    lockAdmin,
    setShowPinModal,
    activeModule,
    setActiveModule,
    openModule,
    loanTab,
    setLoanTab,
    storeTab,
    setStoreTab,
    expensesTab,
    setExpensesTab,
    myPaymentsTab,
    setMyPaymentsTab,
    pendingBnplCart,
    toastMessage,
    settings,
  } = useApp();

  const loans = useLiveQuery(() => db.loans.toArray(), [], []);
  const inventory = useLiveQuery(() => db.inventory.toArray(), [], []);
  const externalLoans = useLiveQuery(() => db.externalLoans.toArray(), [], []);
  const [notifOpen, setNotifOpen] = useState(false);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [availableUpdate, setAvailableUpdate] =
    useState<UpdateCheckResult | null>(null);
  const [dismissedUpdateVersion, setDismissedUpdateVersion] = useState<
    string | null
  >(null);
  const [autoBackupPulse, setAutoBackupPulse] = useState<
    'saving' | 'saved' | null
  >(null);

  useEffect(() => {
    let hideTimer: ReturnType<typeof setTimeout> | null = null;
    const onBackupStatus = (event: Event) => {
      const detail = (event as CustomEvent<AutoBackupEventDetail>).detail;
      if (!detail) return;
      if (hideTimer) clearTimeout(hideTimer);
      if (detail.phase === 'saving') {
        setAutoBackupPulse('saving');
      } else if (detail.phase === 'saved') {
        setAutoBackupPulse('saved');
        hideTimer = setTimeout(() => setAutoBackupPulse(null), 2200);
      } else {
        setAutoBackupPulse(null);
      }
    };

    window.addEventListener(AUTOBACKUP_EVENT, onBackupStatus);
    return () => {
      window.removeEventListener(AUTOBACKUP_EVENT, onBackupStatus);
      if (hideTimer) clearTimeout(hideTimer);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      checkForAppUpdate({ force: false })
        .then((res) => {
          if (
            active &&
            res.status === 'update-available' &&
            res.latestVersion &&
            res.latestVersion !== dismissedUpdateVersion
          ) {
            setAvailableUpdate(res);
          }
        })
        .catch(() => {});
    }, 2500);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [dismissedUpdateVersion]);

  const adminAlerts = useMemo(() => {
    if (!isAdminMode || !settings.notificationsEnabled) return [];
    return computeAdminNotifications(
      loans,
      inventory,
      settings.paymentAlertDaysAhead,
      undefined,
      externalLoans
    );
  }, [
    isAdminMode,
    settings.notificationsEnabled,
    settings.paymentAlertDaysAhead,
    loans,
    inventory,
    externalLoans,
  ]);

  const unreadAlertsCount = useMemo(
    () => adminAlerts.filter((a) => !dismissedIds.has(a.id)).length,
    [adminAlerts, dismissedIds]
  );

  useEffect(() => {
    if (!isAdminMode || !settings.notificationsEnabled || adminAlerts.length === 0) {
      return;
    }
    pushAdminNotifications(adminAlerts, false).catch(() => {});
  }, [isAdminMode, settings.notificationsEnabled, adminAlerts]);

  const moduleTitle =
    activeModule === 'loan'
      ? 'Lending & Loans'
      : activeModule === 'store'
        ? 'POS Mini-Store'
        : activeModule === 'expenses'
          ? 'Expense Tracker'
          : activeModule === 'mypayments'
            ? 'My Payments & Notes'
            : activeModule === 'settings'
              ? 'Settings'
              : 'Premium Business Suite';

  const navItems: NavButtonItem[] = (() => {
    if (activeModule === 'loan') {
      return [
        {
          id: 'loan-dash',
          label: 'Dashboard',
          icon: LayoutDashboard,
          active: loanTab === 'dashboard',
          onClick: () => setLoanTab('dashboard'),
        },
        {
          id: 'loan-calc',
          label: 'Calculator',
          icon: Calculator,
          active: loanTab === 'calc',
          badge: Boolean(pendingBnplCart),
          onClick: () => setLoanTab('calc'),
        },
        {
          id: 'loan-ledger',
          label: 'Ledger',
          icon: ListChecks,
          active: loanTab === 'ledger',
          onClick: () => setLoanTab('ledger'),
        },
        {
          id: 'hub',
          label: 'Hub',
          icon: LayoutGrid,
          active: false,
          onClick: () => setActiveModule('hub'),
        },
      ];
    }

    if (activeModule === 'store') {
      return [
        {
          id: 'store-dash',
          label: 'Dashboard',
          icon: LayoutDashboard,
          active: storeTab === 'dashboard',
          onClick: () => setStoreTab('dashboard'),
        },
        {
          id: 'store-pos',
          label: 'POS',
          icon: ShoppingBag,
          active: storeTab === 'pos',
          onClick: () => setStoreTab('pos'),
        },
        {
          id: 'store-inv',
          label: 'Inventory',
          icon: Boxes,
          active: storeTab === 'inventory',
          onClick: () => setStoreTab('inventory'),
        },
        {
          id: 'store-logs',
          label: 'Out Logs',
          icon: ClipboardList,
          active: storeTab === 'logs',
          onClick: () => setStoreTab('logs'),
        },
        {
          id: 'hub',
          label: 'Hub',
          icon: LayoutGrid,
          active: false,
          onClick: () => setActiveModule('hub'),
        },
      ];
    }

    if (activeModule === 'expenses') {
      return [
        {
          id: 'exp-dash',
          label: 'Dashboard',
          icon: LayoutDashboard,
          active: expensesTab === 'dashboard',
          onClick: () => setExpensesTab('dashboard'),
        },
        {
          id: 'exp-tracker',
          label: 'Expenses',
          icon: Receipt,
          active: expensesTab === 'tracker',
          onClick: () => setExpensesTab('tracker'),
        },
        {
          id: 'hub',
          label: 'Hub',
          icon: LayoutGrid,
          active: false,
          onClick: () => setActiveModule('hub'),
        },
      ];
    }

    if (activeModule === 'mypayments') {
      return [
        {
          id: 'mp-dash',
          label: 'Dashboard',
          icon: LayoutDashboard,
          active: myPaymentsTab === 'dashboard',
          onClick: () => setMyPaymentsTab('dashboard'),
        },
        {
          id: 'mp-loans',
          label: 'My Loans',
          icon: Wallet,
          active: myPaymentsTab === 'loans',
          onClick: () => setMyPaymentsTab('loans'),
        },
        {
          id: 'mp-notes',
          label: 'My Notes',
          icon: NotebookPen,
          active: myPaymentsTab === 'notes',
          onClick: () => setMyPaymentsTab('notes'),
        },
        {
          id: 'hub',
          label: 'Hub',
          icon: LayoutGrid,
          active: false,
          onClick: () => setActiveModule('hub'),
        },
      ];
    }

    return [
      {
        id: 'hub',
        label: 'Home Hub',
        icon: Home,
        active: activeModule === 'hub',
        onClick: () => setActiveModule('hub'),
      },
      {
        id: 'loan',
        label: 'Lending',
        icon: Calculator,
        active: false,
        badge: Boolean(pendingBnplCart),
        onClick: () => openModule('loan'),
      },
      {
        id: 'store',
        label: 'Store',
        icon: Store,
        active: false,
        onClick: () => openModule('store'),
      },
      {
        id: 'expenses',
        label: 'Expenses',
        icon: Wallet,
        active: false,
        onClick: () => openModule('expenses'),
      },
    ];
  })();

  return (
    <div className="min-h-screen bg-surface-canvas pb-24 text-brand-primary md:pb-10">
      {/* Midnight Navy Header (Premium Financial Trust) */}
      <header className="pt-safe sticky top-0 z-30 border-b border-white/10 bg-brand-primary text-white shadow-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setActiveModule('hub')}
              className="flex items-center gap-2.5 text-left active:scale-[0.98]"
            >
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white p-1 shadow-xs ring-1 ring-brand-gold/40">
                <img
                  src="/logo-mark.png"
                  alt="KitaVault"
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="text-lg font-extrabold tracking-tight text-white">
                    Kita<span className="text-brand-emerald">Vault</span>
                  </span>
                </div>
                <p className="hidden truncate text-[11px] font-medium text-slate-300 sm:block">
                  {moduleTitle}
                </p>
              </div>
            </button>

            {activeModule !== 'hub' && (
              <button
                type="button"
                onClick={() => setActiveModule('hub')}
                className="ml-1 hidden items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-bold text-brand-gold transition-colors hover:bg-white/20 sm:inline-flex"
              >
                <LayoutGrid className="h-3 w-3" />
                Switch Module
              </button>
            )}

            {/* Desktop Contextual Workspace Nav */}
            <nav
              aria-label="Primary"
              className="ml-4 hidden items-center gap-1 md:flex"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.onClick}
                    className={`relative flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-all duration-150 ${
                      item.active
                        ? 'bg-brand-gold text-brand-primary shadow-xs'
                        : 'text-slate-200 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{item.label}</span>
                    {item.badge && (
                      <span className="h-2 w-2 rounded-full bg-brand-emerald" />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {isAdminMode && (
              <button
                type="button"
                onClick={() => setNotifOpen(true)}
                aria-label="Open Admin Notifications"
                className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-slate-100 transition-colors hover:bg-white/20 active:scale-95"
              >
                <Bell className="h-4 w-4 text-brand-gold" />
                {unreadAlertsCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-alert-red px-1 text-[10px] font-extrabold text-white tabular-nums">
                    {unreadAlertsCount > 9 ? '9+' : unreadAlertsCount}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (isAdminMode) {
                  lockAdmin();
                } else {
                  setShowPinModal(true);
                }
              }}
              className={`flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1.5 text-xs font-bold transition-all duration-150 active:scale-95 sm:px-3 ${
                isAdminMode
                  ? 'bg-brand-emerald text-brand-primary shadow-sm hover:bg-emerald-400'
                  : 'border border-brand-gold/40 bg-brand-secondary text-white hover:bg-white/15'
              }`}
              title={
                isAdminMode
                  ? 'Click to lock into Customer Safe Mode'
                  : 'Unlock Admin Mode with Biometrics or PIN'
              }
            >
              {isAdminMode ? (
                <>
                  <Unlock className="h-3.5 w-3.5" />
                  <span>
                    Admin<span className="hidden sm:inline"> Unlocked</span>
                  </span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-3.5 w-3.5 text-brand-emerald" />
                  <span>Safe Mode</span>
                  <Lock className="h-3 w-3 text-brand-gold" />
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveModule('settings')}
              aria-label="Open Settings"
              className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors active:scale-95 ${
                activeModule === 'settings'
                  ? 'bg-brand-gold text-brand-primary'
                  : 'bg-white/10 text-slate-200 hover:bg-white/20 hover:text-white'
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6">{children}</main>

      {/* Android-Responsive Bottom Contextual Nav */}
      <nav
        aria-label="Mobile Navigation"
        className="pb-safe fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200 bg-white/95 shadow-[0_-4px_20px_rgba(11,31,68,0.06)] backdrop-blur-md md:hidden"
      >
        <div
          className="mx-auto grid max-w-lg"
          style={{
            gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))`,
          }}
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={item.onClick}
                className={`relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-bold transition-colors active:scale-95 ${
                  item.active
                    ? 'text-brand-primary'
                    : 'text-slate-500 hover:text-brand-primary'
                }`}
              >
                <div
                  className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                    item.active
                      ? 'bg-brand-primary text-brand-gold shadow-xs'
                      : ''
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </div>
                <span className="truncate">{item.label}</span>
                {item.badge && (
                  <span className="absolute top-2 right-4 h-2 w-2 rounded-full bg-brand-emerald" />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Background Offline Auto-Backup Indicator */}
      {autoBackupPulse && (
        <div className="animate-fade-up fixed bottom-20 left-4 z-40 flex items-center gap-2 rounded-full border border-brand-gold/40 bg-brand-primary/95 px-3.5 py-2 text-[11px] font-bold text-white shadow-xl backdrop-blur-xs md:bottom-6">
          {autoBackupPulse === 'saving' ? (
            <>
              <span className="relative flex h-4 w-4 items-center justify-center">
                <span className="animate-vault-orbit absolute inset-0 rounded-full border-2 border-transparent border-t-brand-gold border-r-brand-emerald" />
                <HardDriveDownload className="h-2.5 w-2.5 text-brand-gold" />
              </span>
              <span>Auto-backing up vault...</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="animate-pop-in h-4 w-4 text-brand-emerald" />
              <span className="text-brand-emerald">Vault auto-backed up</span>
            </>
          )}
        </div>
      )}

      {/* Toast Feedback */}
      {toastMessage && (
        <div className="animate-fade-up fixed right-4 bottom-20 z-40 rounded-xl border border-brand-gold/40 bg-brand-primary px-4 py-2.5 text-xs font-bold text-white shadow-xl md:bottom-6">
          {toastMessage}
        </div>
      )}

      <PinModal />

      <NotificationDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        alerts={adminAlerts}
        dismissedIds={dismissedIds}
        onDismissAll={() =>
          setDismissedIds(new Set(adminAlerts.map((a) => a.id)))
        }
      />

      <UpdateModal
        update={availableUpdate}
        onDismiss={(version) => {
          if (version) setDismissedUpdateVersion(version);
          setAvailableUpdate(null);
        }}
      />
    </div>
  );
}
