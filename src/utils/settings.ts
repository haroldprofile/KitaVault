import type { AppSettings } from '../types';

const SETTINGS_STORAGE_KEY = 'kitavault_settings_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  adminPin: '1234',
  adminEmail: '',
  biometricsEnabled: true,
  biometricsAutoPrompt: false,
  notificationsEnabled: true,
  paymentAlertDaysAhead: 3,
  autoBackupEnabled: true,
  defaultBaseRate: 3,
  defaultMarkupRate: 3,
  defaultProcessingFeeType: 'percent',
  defaultProcessingFeeValue: 2,
  defaultDocStampTax: 0,
  availableTerms: [1, 3, 6, 12, 24],
  enabledTerms: [1, 3, 6, 12, 24],
  defaultLowStockThreshold: 5,
  weeklyBudgetLimit: 5000,
  monthlyBudgetLimit: 20000,
  expenseCategories: [
    {
      name: 'Inventory Restock',
      scope: 'business',
      weeklyLimit: 2500,
      monthlyLimit: 10000,
    },
    {
      name: 'Food',
      scope: 'business',
      weeklyLimit: 1000,
      monthlyLimit: 4000,
    },
    {
      name: 'Utilities',
      scope: 'business',
      weeklyLimit: 750,
      monthlyLimit: 3000,
    },
    {
      name: 'Business Operations',
      scope: 'business',
      weeklyLimit: 1000,
      monthlyLimit: 4000,
    },
    {
      name: 'Personal',
      scope: 'personal',
      weeklyLimit: 1500,
      monthlyLimit: 6000,
    },
  ],
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_SETTINGS);
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...structuredClone(DEFAULT_SETTINGS),
      ...parsed,
      availableTerms:
        Array.isArray(parsed.availableTerms) && parsed.availableTerms.length > 0
          ? parsed.availableTerms
          : [...DEFAULT_SETTINGS.availableTerms],
      enabledTerms:
        Array.isArray(parsed.enabledTerms) && parsed.enabledTerms.length > 0
          ? parsed.enabledTerms
          : [...DEFAULT_SETTINGS.enabledTerms],
      expenseCategories:
        Array.isArray(parsed.expenseCategories) &&
        parsed.expenseCategories.length > 0
          ? parsed.expenseCategories
          : structuredClone(DEFAULT_SETTINGS.expenseCategories),
    };
  } catch {
    return structuredClone(DEFAULT_SETTINGS);
  }
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
}
