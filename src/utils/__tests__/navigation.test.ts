import { describe, expect, it, vi } from 'vitest';
import { buildNavItems, type NavHandlers } from '../navigation';
import type { ActiveModule } from '../../types';

const ALL_MODULES: ActiveModule[] = [
  'hub',
  'loan',
  'store',
  'expenses',
  'mypayments',
  'settings',
];

function createHandlers(overrides: Partial<NavHandlers> = {}): NavHandlers {
  return {
    loanTab: 'dashboard',
    storeTab: 'dashboard',
    expensesTab: 'dashboard',
    myPaymentsTab: 'dashboard',
    hasPendingBnpl: false,
    onGoHub: vi.fn(),
    onOpenModule: vi.fn(),
    onSelectLoanTab: vi.fn(),
    onSelectStoreTab: vi.fn(),
    onSelectExpensesTab: vi.fn(),
    onSelectMyPaymentsTab: vi.fn(),
    ...overrides,
  };
}

describe('buildNavItems', () => {
  it.each(ALL_MODULES)(
    'places unified Hub item at index 0 for %s in both admin and safe mode',
    (mod) => {
      for (const isAdminMode of [false, true]) {
        const handlers = createHandlers();
        const items = buildNavItems(mod, isAdminMode, handlers);

        expect(items.length).toBeGreaterThan(0);
        expect(items[0]).toMatchObject({
          id: 'hub',
          label: 'Hub',
          icon: 'home',
          active: mod === 'hub',
        });

        const labels = items.map((item) => item.label);
        expect(labels).not.toContain('Home Hub');
        expect(labels).not.toContain('Switch Module');
        expect(items.filter((item) => item.id === 'hub')).toHaveLength(1);

        items[0].onClick();
        expect(handlers.onGoHub).toHaveBeenCalledTimes(1);
      }
    }
  );

  it('gates mypayments module link on hub and settings by isAdminMode', () => {
    for (const mod of ['hub', 'settings'] as const) {
      const safeItems = buildNavItems(mod, false, createHandlers());
      expect(safeItems.map((i) => i.id)).toEqual([
        'hub',
        'loan',
        'store',
        'expenses',
      ]);

      const handlers = createHandlers();
      const adminItems = buildNavItems(mod, true, handlers);
      expect(adminItems.map((i) => i.id)).toEqual([
        'hub',
        'loan',
        'store',
        'expenses',
        'mypayments',
      ]);

      adminItems[1].onClick();
      adminItems[2].onClick();
      adminItems[3].onClick();
      adminItems[4].onClick();
      expect(handlers.onOpenModule).toHaveBeenNthCalledWith(1, 'loan');
      expect(handlers.onOpenModule).toHaveBeenNthCalledWith(2, 'store');
      expect(handlers.onOpenModule).toHaveBeenNthCalledWith(3, 'expenses');
      expect(handlers.onOpenModule).toHaveBeenNthCalledWith(4, 'mypayments');
    }
  });

  it('builds loan tabs, sets active flag, propagates BNPL badge, and invokes callbacks', () => {
    const handlers = createHandlers({
      loanTab: 'calc',
      hasPendingBnpl: true,
    });
    const items = buildNavItems('loan', false, handlers);

    expect(items.map((i) => i.id)).toEqual([
      'hub',
      'loan-dash',
      'loan-calc',
      'loan-ledger',
    ]);
    expect(items.map((i) => i.active)).toEqual([false, false, true, false]);
    expect(items.find((i) => i.id === 'loan-calc')?.badge).toBe(true);

    items[1].onClick();
    items[2].onClick();
    items[3].onClick();
    expect(handlers.onSelectLoanTab).toHaveBeenNthCalledWith(1, 'dashboard');
    expect(handlers.onSelectLoanTab).toHaveBeenNthCalledWith(2, 'calc');
    expect(handlers.onSelectLoanTab).toHaveBeenNthCalledWith(3, 'ledger');
  });

  it('propagates BNPL badge on hub/settings loan link only when hasPendingBnpl is true', () => {
    const withoutBnpl = buildNavItems(
      'hub',
      false,
      createHandlers({ hasPendingBnpl: false })
    );
    expect(withoutBnpl.find((i) => i.id === 'loan')?.badge).toBe(false);

    const withBnpl = buildNavItems(
      'settings',
      true,
      createHandlers({ hasPendingBnpl: true })
    );
    expect(withBnpl.find((i) => i.id === 'loan')?.badge).toBe(true);
  });

  it('builds store tabs and invokes store tab callbacks', () => {
    const handlers = createHandlers({ storeTab: 'inventory' });
    const items = buildNavItems('store', false, handlers);

    expect(items.map((i) => i.id)).toEqual([
      'hub',
      'store-dash',
      'store-pos',
      'store-inv',
      'store-logs',
    ]);
    expect(items.map((i) => i.active)).toEqual([
      false,
      false,
      false,
      true,
      false,
    ]);

    items[1].onClick();
    items[2].onClick();
    items[3].onClick();
    items[4].onClick();
    expect(handlers.onSelectStoreTab).toHaveBeenNthCalledWith(1, 'dashboard');
    expect(handlers.onSelectStoreTab).toHaveBeenNthCalledWith(2, 'pos');
    expect(handlers.onSelectStoreTab).toHaveBeenNthCalledWith(3, 'inventory');
    expect(handlers.onSelectStoreTab).toHaveBeenNthCalledWith(4, 'logs');
  });

  it('builds expenses tabs and invokes expenses tab callbacks', () => {
    const handlers = createHandlers({ expensesTab: 'tracker' });
    const items = buildNavItems('expenses', false, handlers);

    expect(items.map((i) => i.id)).toEqual([
      'hub',
      'exp-dash',
      'exp-tracker',
    ]);
    expect(items.map((i) => i.active)).toEqual([false, false, true]);

    items[1].onClick();
    items[2].onClick();
    expect(handlers.onSelectExpensesTab).toHaveBeenNthCalledWith(1, 'dashboard');
    expect(handlers.onSelectExpensesTab).toHaveBeenNthCalledWith(2, 'tracker');
  });

  it('builds mypayments tabs when isAdminMode is true and falls back to safe-mode links when false', () => {
    const adminHandlers = createHandlers({ myPaymentsTab: 'notes' });
    const adminItems = buildNavItems('mypayments', true, adminHandlers);
    expect(adminItems.map((i) => i.id)).toEqual([
      'hub',
      'mp-dash',
      'mp-loans',
      'mp-notes',
    ]);
    expect(adminItems.map((i) => i.active)).toEqual([false, false, false, true]);

    adminItems[1].onClick();
    adminItems[2].onClick();
    adminItems[3].onClick();
    expect(adminHandlers.onSelectMyPaymentsTab).toHaveBeenNthCalledWith(
      1,
      'dashboard'
    );
    expect(adminHandlers.onSelectMyPaymentsTab).toHaveBeenNthCalledWith(2, 'loans');
    expect(adminHandlers.onSelectMyPaymentsTab).toHaveBeenNthCalledWith(3, 'notes');

    const safeItems = buildNavItems('mypayments', false, createHandlers());
    expect(safeItems.map((i) => i.id)).toEqual([
      'hub',
      'loan',
      'store',
      'expenses',
    ]);
    expect(safeItems[0].active).toBe(false);
  });
});
