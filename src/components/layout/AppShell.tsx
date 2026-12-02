import type { ReactNode } from 'react';
import {
  Calculator,
  LayoutDashboard,
  Lock,
  Receipt,
  Settings,
  ShieldCheck,
  Store,
  Unlock,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { ActiveTab } from '../../types';
import { PinModal } from './PinModal';

const NAV_ITEMS: {
  id: ActiveTab;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutDashboard },
  { id: 'loan', label: 'Loan Calc', shortLabel: 'Loan Calc', icon: Calculator },
  { id: 'store', label: 'Store', shortLabel: 'Store', icon: Store },
  { id: 'expenses', label: 'Expenses', shortLabel: 'Expenses', icon: Receipt },
];

export function AppShell({ children }: { children: ReactNode }) {
  const {
    isAdminMode,
    lockAdmin,
    setShowPinModal,
    activeTab,
    setActiveTab,
    pendingBnplCart,
    toastMessage,
  } = useApp();

  return (
    <div className="min-h-screen bg-surface-canvas pb-24 text-slate-900 md:pb-10">
      {/* Top MariBank-inspired Deep Sea Teal Header */}
      <header className="sticky top-0 z-30 bg-brand-primary text-white shadow-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className="flex items-center gap-2.5 text-left"
            >
              <img
                src="/icon.svg"
                alt="KitaVault"
                className="h-9 w-9 rounded-xl shadow-xs"
              />
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-lg font-extrabold tracking-tight">
                    KitaVault
                  </span>
                  <span className="hidden rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-emerald-300 uppercase sm:inline-block">
                    Offline Ready
                  </span>
                </div>
                <p className="hidden text-[11px] text-slate-300 sm:block">
                  Micro-Lending, POS & Finance
                </p>
              </div>
            </button>

            {/* Desktop Nav */}
            <nav
              aria-label="Primary"
              className="ml-6 hidden items-center gap-1 md:flex"
            >
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`relative flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-all duration-150 ${
                      active
                        ? 'bg-white text-brand-primary shadow-xs'
                        : 'text-slate-200 hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                    {item.id === 'loan' && pendingBnplCart && (
                      <span className="h-2 w-2 rounded-full bg-accent-coral" />
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {/* Dual-Mode Security Toggle */}
            <button
              type="button"
              onClick={() => {
                if (isAdminMode) {
                  lockAdmin();
                } else {
                  setShowPinModal(true);
                }
              }}
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold transition-all duration-150 ${
                isAdminMode
                  ? 'bg-accent-emerald text-white shadow-sm hover:bg-emerald-600'
                  : 'border border-white/20 bg-brand-secondary text-slate-100 hover:bg-white/15'
              }`}
              title={
                isAdminMode
                  ? 'Click to lock into Customer Safe Mode'
                  : 'Unlock Admin Mode with PIN'
              }
            >
              {isAdminMode ? (
                <>
                  <Unlock className="h-3.5 w-3.5" />
                  <span>Admin Unlocked</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                  <span>Safe Mode</span>
                  <Lock className="h-3 w-3 opacity-75" />
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              aria-label="Open Settings"
              className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                activeTab === 'settings'
                  ? 'bg-accent-coral text-white'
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

      {/* Mobile Bottom Navigation Bar (4 Tabs) */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'text-brand-primary'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <div
                  className={`flex h-8 w-12 items-center justify-center rounded-full transition-colors ${
                    active ? 'bg-brand-primary/10 text-brand-primary' : ''
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <span>{item.shortLabel}</span>
                {item.id === 'loan' && pendingBnplCart && (
                  <span className="absolute top-2 right-5 h-2 w-2 rounded-full bg-accent-coral" />
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Toast Feedback */}
      {toastMessage && (
        <div className="fixed right-4 bottom-20 z-40 rounded-xl bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white shadow-lg md:bottom-6">
          {toastMessage}
        </div>
      )}

      <PinModal />
    </div>
  );
}
