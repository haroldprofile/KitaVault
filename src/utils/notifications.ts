import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { InventoryItem, Loan } from '../types';
import { formatPHP, toLocalIsoDate } from './calculations';

export type AdminNotificationKind =
  | 'payment_overdue'
  | 'payment_due'
  | 'stock_out'
  | 'stock_low';

export interface AdminNotification {
  id: string;
  kind: AdminNotificationKind;
  severity: 'critical' | 'warning';
  title: string;
  message: string;
  targetModule: 'loan' | 'store';
  targetTab: string;
  sortKey: string;
}

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d + days);
  return toLocalIsoDate(dt);
}

/**
 * Scans active loans for overdue / upcoming installments and inventory for low / empty stock.
 */
export function computeAdminNotifications(
  loans: Loan[],
  inventory: InventoryItem[],
  daysAhead = 3,
  todayIso: string = toLocalIsoDate()
): AdminNotification[] {
  const alerts: AdminNotification[] = [];
  const horizonIso = addDaysIso(todayIso, Math.max(0, daysAhead));

  for (const loan of loans) {
    if (loan.status !== 'active') continue;
    const nextDue = loan.installments.find((inst) => !inst.paid);
    if (!nextDue) continue;

    if (nextDue.dueDate < todayIso) {
      alerts.push({
        id: `pay-${loan.loanCode}-m${nextDue.index}`,
        kind: 'payment_overdue',
        severity: 'critical',
        title: `Overdue Payment: ${loan.customerName}`,
        message: `${loan.loanCode} · Installment #${nextDue.index} (${formatPHP(nextDue.amount)}) was due ${nextDue.dueDate}`,
        targetModule: 'loan',
        targetTab: 'ledger',
        sortKey: `0-${nextDue.dueDate}`,
      });
    } else if (nextDue.dueDate <= horizonIso) {
      const dueTag = nextDue.dueDate === todayIso ? 'Due TODAY' : `Due ${nextDue.dueDate}`;
      alerts.push({
        id: `pay-${loan.loanCode}-m${nextDue.index}`,
        kind: 'payment_due',
        severity: nextDue.dueDate === todayIso ? 'critical' : 'warning',
        title: `Payment Needed: ${loan.customerName}`,
        message: `${loan.loanCode} · Installment #${nextDue.index} (${formatPHP(nextDue.amount)}) · ${dueTag}`,
        targetModule: 'loan',
        targetTab: 'ledger',
        sortKey: `1-${nextDue.dueDate}`,
      });
    }
  }

  for (const item of inventory) {
    if (item.stock <= 0) {
      alerts.push({
        id: `stk-${item.sku}-${item.id ?? item.name}`,
        kind: 'stock_out',
        severity: 'critical',
        title: `Out of Stock: ${item.name}`,
        message: `SKU ${item.sku} has 0 units remaining. Restock immediately.`,
        targetModule: 'store',
        targetTab: 'inventory',
        sortKey: `0-stk-${item.name}`,
      });
    } else if (item.stock <= item.lowStockThreshold) {
      alerts.push({
        id: `stk-${item.sku}-${item.id ?? item.name}`,
        kind: 'stock_low',
        severity: 'warning',
        title: `Low Stock: ${item.name}`,
        message: `Only ${item.stock} unit(s) remaining (alert threshold: ${item.lowStockThreshold}).`,
        targetModule: 'store',
        targetTab: 'inventory',
        sortKey: `2-stk-${item.name}`,
      });
    }
  }

  return alerts.sort((a, b) => a.sortKey.localeCompare(b.sortKey));
}

const pushedThisSession = new Set<string>();

/**
 * Triggers native Android local notifications (or browser notifications if granted)
 * for unseen alerts in the current session.
 */
export async function pushAdminNotifications(
  alerts: AdminNotification[],
  forceAll = false
): Promise<number> {
  const toPush = forceAll
    ? alerts
    : alerts.filter((a) => !pushedThisSession.has(a.id));

  if (toPush.length === 0) return 0;

  if (Capacitor.isNativePlatform()) {
    try {
      let perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') {
        perm = await LocalNotifications.requestPermissions();
      }
      if (perm.display !== 'granted') return 0;

      const baseId = Math.floor(Date.now() % 100000);
      await LocalNotifications.schedule({
        notifications: toPush.slice(0, 8).map((a, idx) => ({
          id: baseId + idx,
          title: a.title,
          body: a.message,
          schedule: { at: new Date(Date.now() + 400 + idx * 150) },
        })),
      });
      toPush.forEach((a) => pushedThisSession.add(a.id));
      return Math.min(8, toPush.length);
    } catch {
      return 0;
    }
  }

  // Web Notification API fallback when supported & permitted
  if (typeof Notification !== 'undefined') {
    if (Notification.permission === 'default' && forceAll) {
      await Notification.requestPermission().catch(() => {});
    }
    if (Notification.permission === 'granted') {
      const top = toPush[0];
      new Notification(top.title, {
        body:
          toPush.length > 1
            ? `${top.message} (+${toPush.length - 1} more alerts)`
            : top.message,
        icon: '/logo-mark.png',
      });
      toPush.forEach((a) => pushedThisSession.add(a.id));
      return toPush.length;
    }
  }

  return 0;
}
