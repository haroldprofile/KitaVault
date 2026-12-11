import type {
  ActiveModule,
  ExpensesSubTab,
  LoanSubTab,
  MyPaymentsSubTab,
  StoreSubTab,
} from '../types';

export type NavIconKey =
  | 'home'
  | 'dashboard'
  | 'calculator'
  | 'list-checks'
  | 'store'
  | 'shopping-bag'
  | 'boxes'
  | 'clipboard-list'
  | 'wallet'
  | 'receipt'
  | 'notebook-pen';

export interface NavItemConfig {
  id: string;
  label: string;
  icon: NavIconKey;
  active: boolean;
  badge?: boolean;
  onClick: () => void;
}

export interface NavHandlers {
  loanTab?: LoanSubTab;
  storeTab?: StoreSubTab;
  expensesTab?: ExpensesSubTab;
  myPaymentsTab?: MyPaymentsSubTab;
  hasPendingBnpl?: boolean;
  onGoHub: () => void;
  onOpenModule: (mod: ActiveModule) => void;
  onSelectLoanTab: (tab: LoanSubTab) => void;
  onSelectStoreTab: (tab: StoreSubTab) => void;
  onSelectExpensesTab: (tab: ExpensesSubTab) => void;
  onSelectMyPaymentsTab: (tab: MyPaymentsSubTab) => void;
}

export function buildNavItems(
  activeModule: ActiveModule,
  isAdminMode: boolean,
  handlers: NavHandlers
): NavItemConfig[] {
  const hubItem: NavItemConfig = {
    id: 'hub',
    label: 'Hub',
    icon: 'home',
    active: activeModule === 'hub',
    onClick: handlers.onGoHub,
  };

  if (activeModule === 'loan') {
    return [
      hubItem,
      {
        id: 'loan-dash',
        label: 'Dashboard',
        icon: 'dashboard',
        active: handlers.loanTab === 'dashboard',
        onClick: () => handlers.onSelectLoanTab('dashboard'),
      },
      {
        id: 'loan-calc',
        label: 'Calculator',
        icon: 'calculator',
        active: handlers.loanTab === 'calc',
        badge: Boolean(handlers.hasPendingBnpl),
        onClick: () => handlers.onSelectLoanTab('calc'),
      },
      {
        id: 'loan-ledger',
        label: 'Ledger',
        icon: 'list-checks',
        active: handlers.loanTab === 'ledger',
        onClick: () => handlers.onSelectLoanTab('ledger'),
      },
    ];
  }

  if (activeModule === 'store') {
    return [
      hubItem,
      {
        id: 'store-dash',
        label: 'Dashboard',
        icon: 'dashboard',
        active: handlers.storeTab === 'dashboard',
        onClick: () => handlers.onSelectStoreTab('dashboard'),
      },
      {
        id: 'store-pos',
        label: 'POS',
        icon: 'shopping-bag',
        active: handlers.storeTab === 'pos',
        onClick: () => handlers.onSelectStoreTab('pos'),
      },
      {
        id: 'store-inv',
        label: 'Inventory',
        icon: 'boxes',
        active: handlers.storeTab === 'inventory',
        onClick: () => handlers.onSelectStoreTab('inventory'),
      },
      {
        id: 'store-logs',
        label: 'Out Logs',
        icon: 'clipboard-list',
        active: handlers.storeTab === 'logs',
        onClick: () => handlers.onSelectStoreTab('logs'),
      },
    ];
  }

  if (activeModule === 'expenses') {
    return [
      hubItem,
      {
        id: 'exp-dash',
        label: 'Dashboard',
        icon: 'dashboard',
        active: handlers.expensesTab === 'dashboard',
        onClick: () => handlers.onSelectExpensesTab('dashboard'),
      },
      {
        id: 'exp-tracker',
        label: 'Expenses',
        icon: 'receipt',
        active: handlers.expensesTab === 'tracker',
        onClick: () => handlers.onSelectExpensesTab('tracker'),
      },
    ];
  }

  if (activeModule === 'mypayments' && isAdminMode) {
    return [
      hubItem,
      {
        id: 'mp-dash',
        label: 'Dashboard',
        icon: 'dashboard',
        active: handlers.myPaymentsTab === 'dashboard',
        onClick: () => handlers.onSelectMyPaymentsTab('dashboard'),
      },
      {
        id: 'mp-loans',
        label: 'My Loans',
        icon: 'wallet',
        active: handlers.myPaymentsTab === 'loans',
        onClick: () => handlers.onSelectMyPaymentsTab('loans'),
      },
      {
        id: 'mp-notes',
        label: 'My Notes',
        icon: 'notebook-pen',
        active: handlers.myPaymentsTab === 'notes',
        onClick: () => handlers.onSelectMyPaymentsTab('notes'),
      },
    ];
  }

  const rootItems: NavItemConfig[] = [
    hubItem,
    {
      id: 'loan',
      label: 'Lending',
      icon: 'calculator',
      active: false,
      badge: Boolean(handlers.hasPendingBnpl),
      onClick: () => handlers.onOpenModule('loan'),
    },
    {
      id: 'store',
      label: 'Store',
      icon: 'store',
      active: false,
      onClick: () => handlers.onOpenModule('store'),
    },
    {
      id: 'expenses',
      label: 'Expenses',
      icon: 'wallet',
      active: false,
      onClick: () => handlers.onOpenModule('expenses'),
    },
  ];

  if (isAdminMode) {
    rootItems.push({
      id: 'mypayments',
      label: 'My Payments',
      icon: 'notebook-pen',
      active: false,
      onClick: () => handlers.onOpenModule('mypayments'),
    });
  }

  return rootItems;
}
