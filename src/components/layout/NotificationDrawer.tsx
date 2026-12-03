import {
  AlertTriangle,
  Bell,
  BellRing,
  CheckCheck,
  CreditCard,
  Package,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  pushAdminNotifications,
  type AdminNotification,
} from '../../utils/notifications';
import type { LoanSubTab, MyPaymentsSubTab, StoreSubTab } from '../../types';

export function NotificationDrawer({
  open,
  onClose,
  alerts,
  dismissedIds,
  onDismissAll,
}: {
  open: boolean;
  onClose: () => void;
  alerts: AdminNotification[];
  dismissedIds: Set<string>;
  onDismissAll: () => void;
}) {
  const { openModule, setLoanTab, setStoreTab, setMyPaymentsTab, showToast } =
    useApp();

  if (!open) return null;

  const visibleAlerts = alerts.filter((a) => !dismissedIds.has(a.id));

  const handleNavigate = (alert: AdminNotification) => {
    openModule(alert.targetModule);
    if (alert.targetModule === 'loan') {
      setLoanTab(alert.targetTab as LoanSubTab);
    } else if (alert.targetModule === 'store') {
      setStoreTab(alert.targetTab as StoreSubTab);
    } else if (alert.targetModule === 'mypayments') {
      setMyPaymentsTab(alert.targetTab as MyPaymentsSubTab);
    }
    onClose();
  };

  const handleTriggerNativePush = async () => {
    if (visibleAlerts.length === 0) {
      showToast('No active alerts to notify right now.');
      return;
    }
    const count = await pushAdminNotifications(visibleAlerts, true);
    if (count > 0) {
      showToast(`Sent ${count} device notification(s)`);
    } else {
      showToast('Notifications listed in Admin Alert Center');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Admin Notifications"
    >
      <div className="animate-fade-up flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between bg-brand-primary px-5 py-4 text-white">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/10 text-brand-gold">
              <Bell className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold">Admin Alert Center</h2>
              <p className="text-[11px] text-slate-300">
                Payments due & low-stock reminders
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
            aria-label="Close notifications"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2.5">
          <button
            type="button"
            onClick={handleTriggerNativePush}
            className="flex items-center gap-1.5 rounded-xl bg-brand-primary px-3 py-1.5 text-[11px] font-bold text-brand-gold hover:bg-brand-secondary"
          >
            <BellRing className="h-3.5 w-3.5" />
            Send Device Alert
          </button>

          {visibleAlerts.length > 0 && (
            <button
              type="button"
              onClick={onDismissAll}
              className="flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-brand-primary"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Dismiss All
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {visibleAlerts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center">
              <CheckCheck className="mx-auto h-8 w-8 text-brand-emerald-dark" />
              <p className="mt-2 text-sm font-bold text-brand-primary">
                All Clear!
              </p>
              <p className="mt-1 text-xs text-slate-500">
                No overdue/upcoming payments or low-stock alerts right now.
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {visibleAlerts.map((alert) => {
                const isPayment =
                  alert.kind === 'payment_overdue' ||
                  alert.kind === 'payment_due' ||
                  alert.kind === 'external_payment_overdue' ||
                  alert.kind === 'external_payment_due';
                const isCritical = alert.severity === 'critical';

                return (
                  <li key={alert.id}>
                    <button
                      type="button"
                      onClick={() => handleNavigate(alert)}
                      className={`flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition-all hover:shadow-sm active:scale-[0.99] ${
                        isCritical
                          ? 'border-red-200 bg-red-50/70'
                          : 'border-amber-200 bg-amber-50/60'
                      }`}
                    >
                      <div
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                          isCritical
                            ? 'bg-red-100 text-red-700'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {isPayment ? (
                          <CreditCard className="h-4 w-4" />
                        ) : isCritical ? (
                          <AlertTriangle className="h-4 w-4" />
                        ) : (
                          <Package className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-extrabold text-brand-primary">
                            {alert.title}
                          </p>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                              isCritical
                                ? 'bg-red-600 text-white'
                                : 'bg-brand-gold text-brand-primary'
                            }`}
                          >
                            {isCritical ? 'Urgent' : 'Notice'}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-600">
                          {alert.message}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
