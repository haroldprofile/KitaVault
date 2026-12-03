import { useRef, useState } from 'react';
import {
  Download,
  Fingerprint,
  KeyRound,
  Lock,
  Mail,
  Plus,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  clearSampleData,
  exportDatabaseJson,
  importDatabaseJson,
} from '../../db/database';
import type { ExpenseScope, ProcessingFeeType } from '../../types';
import { toLocalIsoDate } from '../../utils/calculations';
import { saveOrShareJson } from '../../utils/nativeExport';

export function SettingsView() {
  const {
    isAdminMode,
    setShowPinModal,
    settings,
    updateSettings,
    showToast,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [customTermInput, setCustomTermInput] = useState('');
  const [newExpCatName, setNewExpCatName] = useState('');
  const [newExpCatScope, setNewExpCatScope] =
    useState<ExpenseScope>('business');

  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinMsg, setPinMsg] = useState<string | null>(null);
  const [backupError, setBackupError] = useState<string | null>(null);

  const handleToggleTerm = (term: number) => {
    const exists = settings.enabledTerms.includes(term);
    if (exists && settings.enabledTerms.length <= 1) {
      showToast('At least one loan term must remain enabled.');
      return;
    }
    const nextEnabled = exists
      ? settings.enabledTerms.filter((t) => t !== term)
      : [...settings.enabledTerms, term].sort((a, b) => a - b);
    updateSettings({ ...settings, enabledTerms: nextEnabled });
  };

  const handleAddCustomTerm = () => {
    const num = Math.floor(Number(customTermInput));
    if (!num || num < 1 || num > 120) {
      showToast('Enter a valid term between 1 and 120 months.');
      return;
    }
    const availableTerms = Array.from(
      new Set([...settings.availableTerms, num])
    ).sort((a, b) => a - b);
    const enabledTerms = Array.from(
      new Set([...settings.enabledTerms, num])
    ).sort((a, b) => a - b);
    updateSettings({ ...settings, availableTerms, enabledTerms });
    setCustomTermInput('');
    showToast(`Added ${num}-month loan term`);
  };

  const handleChangePin = (e: React.FormEvent) => {
    e.preventDefault();
    setPinMsg(null);
    if (currentPin !== settings.adminPin) {
      setPinMsg('Current PIN is incorrect.');
      return;
    }
    if (!/^\d{4}$/.test(newPin)) {
      setPinMsg('New PIN must be exactly 4 digits.');
      return;
    }
    updateSettings({ ...settings, adminPin: newPin });
    setCurrentPin('');
    setNewPin('');
    showToast('Admin PIN updated successfully');
  };

  const handleExportJson = async () => {
    const json = await exportDatabaseJson();
    await saveOrShareJson(`kitavault-backup-${toLocalIsoDate()}.json`, json);
    showToast('Database backup exported');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setBackupError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const restoredSettings = await importDatabaseJson(text);
      updateSettings(restoredSettings);
      showToast('Database restored from backup');
    } catch (err) {
      setBackupError(
        err instanceof Error ? err.message : 'Failed to restore backup file.'
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleClearSampleData = async () => {
    if (
      !window.confirm(
        'Remove all seeded sample loans, store items, sales, and expenses? Your own records will stay intact.'
      )
    ) {
      return;
    }
    await clearSampleData();
    showToast('Sample data cleared');
  };

  const handleAddExpenseCategory = () => {
    const name = newExpCatName.trim();
    if (!name) return;
    if (
      settings.expenseCategories.some(
        (c) => c.name.toLowerCase() === name.toLowerCase()
      )
    ) {
      showToast('Expense category already exists.');
      return;
    }
    updateSettings({
      ...settings,
      expenseCategories: [
        ...settings.expenseCategories,
        {
          name,
          scope: newExpCatScope,
          weeklyLimit: 1000,
          monthlyLimit: 4000,
        },
      ],
    });
    setNewExpCatName('');
    showToast(`Added "${name}" expense category`);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-brand-primary">
          Settings & Data Portability
        </h1>
        <p className="text-xs text-slate-500">
          Configure rates, loan terms, budgets, Admin PIN, and offline backups
        </p>
      </div>

      {/* Interest Partitions (Admin Mode Only) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Default Interest Partition & Upfront Fees
            </h2>
            <p className="text-xs text-slate-500">
              Configure hidden Base vs. Admin Markup rates
            </p>
          </div>
          {isAdminMode && (
            <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700 tabular-nums">
              Combined:{' '}
              {(settings.defaultBaseRate + settings.defaultMarkupRate).toFixed(
                2
              )}
              % / mo
            </span>
          )}
        </div>

        {!isAdminMode ? (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4">
            <div className="flex items-center gap-2.5 text-xs text-slate-600">
              <Lock className="h-4 w-4 text-slate-400" />
              <span>
                Interest partition settings are hidden in Customer Safe Mode.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowPinModal(true)}
              className="rounded-xl bg-brand-primary px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-secondary"
            >
              Unlock Admin Mode
            </button>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Base Rate (%/mo)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={settings.defaultBaseRate}
                onChange={(e) =>
                  updateSettings({
                    ...settings,
                    defaultBaseRate: Number(e.target.value) || 0,
                  })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-brand-primary"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-emerald-700">
                Admin Markup (%/mo)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={settings.defaultMarkupRate}
                onChange={(e) =>
                  updateSettings({
                    ...settings,
                    defaultMarkupRate: Number(e.target.value) || 0,
                  })
                }
                className="w-full rounded-xl border border-emerald-200 bg-emerald-50/40 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-emerald-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Processing Fee
              </label>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={settings.defaultProcessingFeeValue}
                  onChange={(e) =>
                    updateSettings({
                      ...settings,
                      defaultProcessingFeeValue: Number(e.target.value) || 0,
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums outline-none"
                />
                <select
                  value={settings.defaultProcessingFeeType}
                  onChange={(e) =>
                    updateSettings({
                      ...settings,
                      defaultProcessingFeeType: e.target
                        .value as ProcessingFeeType,
                    })
                  }
                  className="rounded-xl border border-slate-200 bg-white px-2 text-xs font-bold"
                >
                  <option value="percent">%</option>
                  <option value="fixed">₱</option>
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Doc Stamp Tax (₱)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={settings.defaultDocStampTax}
                onChange={(e) =>
                  updateSettings({
                    ...settings,
                    defaultDocStampTax: Number(e.target.value) || 0,
                  })
                }
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-brand-primary"
              />
            </div>
          </div>
        )}
      </section>

      {/* Loan Terms & Store Defaults */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">
            Available Loan Terms (Months)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Toggle terms shown in the Loan Calculator or add custom durations
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            {settings.availableTerms.map((term) => {
              const active = settings.enabledTerms.includes(term);
              return (
                <button
                  key={term}
                  type="button"
                  onClick={() => handleToggleTerm(term)}
                  className={`rounded-xl px-3.5 py-2 text-xs font-bold tabular-nums transition-colors ${
                    active
                      ? 'bg-brand-primary text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-500'
                  }`}
                >
                  {term} {term === 1 ? 'Mo' : 'Mos'}
                </button>
              );
            })}
          </div>

          <div className="mt-4 flex gap-2">
            <input
              type="number"
              min="1"
              max="120"
              value={customTermInput}
              onChange={(e) => setCustomTermInput(e.target.value)}
              placeholder="Custom months (e.g. 9)"
              className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-brand-primary"
            />
            <button
              type="button"
              onClick={handleAddCustomTerm}
              className="flex items-center gap-1 rounded-xl bg-brand-primary px-3.5 py-2 text-xs font-bold text-white hover:bg-brand-secondary"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Term
            </button>
          </div>

          <div className="mt-4 border-t border-slate-100 pt-4">
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Default Inventory Low-Stock Alert Threshold
            </label>
            <input
              type="number"
              min="0"
              value={settings.defaultLowStockThreshold}
              onChange={(e) =>
                updateSettings({
                  ...settings,
                  defaultLowStockThreshold: Math.max(
                    0,
                    Number(e.target.value) || 0
                  ),
                })
              }
              className="w-32 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-brand-primary"
            />
          </div>
        </section>

        {/* Security: Change Admin PIN & Biometrics + Admin Email */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-brand-primary" />
              <h2 className="text-sm font-bold text-brand-primary">
                Admin Email (Receipt Sender / Copy)
              </h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Used when emailing loan & installment payment receipts to
              customers
            </p>
            <input
              type="email"
              value={settings.adminEmail}
              onChange={(e) =>
                updateSettings({
                  ...settings,
                  adminEmail: e.target.value,
                })
              }
              placeholder="admin@yourbusiness.com"
              className="mt-2.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-primary"
            />
          </div>

          <div className="border-t border-slate-100 pt-4">
            <div className="flex items-center gap-2">
              <Fingerprint className="h-4 w-4 text-brand-emerald-dark" />
              <h2 className="text-sm font-bold text-brand-primary">
                Android Biometrics & Admin PIN
              </h2>
            </div>
            <div className="mt-2.5 space-y-2 rounded-xl bg-slate-50 p-3 text-xs">
              <label className="flex cursor-pointer items-center justify-between gap-2">
                <span className="font-semibold text-slate-700">
                  Enable Fingerprint / Face Unlock (Android)
                </span>
                <input
                  type="checkbox"
                  checked={settings.biometricsEnabled}
                  onChange={(e) =>
                    updateSettings({
                      ...settings,
                      biometricsEnabled: e.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-brand-primary"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-2">
                <span className="text-slate-600">
                  Auto-prompt Biometrics when opening Admin Unlock
                </span>
                <input
                  type="checkbox"
                  disabled={!settings.biometricsEnabled}
                  checked={settings.biometricsAutoPrompt}
                  onChange={(e) =>
                    updateSettings({
                      ...settings,
                      biometricsAutoPrompt: e.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-brand-primary"
                />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-2 border-t border-slate-200/70 pt-2">
                <span className="font-semibold text-slate-700">
                  Enable Payment Due & Low-Stock Admin Alerts
                </span>
                <input
                  type="checkbox"
                  checked={settings.notificationsEnabled}
                  onChange={(e) =>
                    updateSettings({
                      ...settings,
                      notificationsEnabled: e.target.checked,
                    })
                  }
                  className="h-4 w-4 accent-brand-primary"
                />
              </label>
              {settings.notificationsEnabled && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600">
                    Notify Upcoming Payments (days ahead)
                  </span>
                  <input
                    type="number"
                    min="0"
                    max="30"
                    value={settings.paymentAlertDaysAhead}
                    onChange={(e) =>
                      updateSettings({
                        ...settings,
                        paymentAlertDaysAhead: Math.max(
                          0,
                          Math.min(30, Number(e.target.value) || 0)
                        ),
                      })
                    }
                    className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 text-right text-xs font-bold tabular-nums"
                  />
                </div>
              )}
            </div>
          </div>

          <form onSubmit={handleChangePin} className="space-y-3 border-t border-slate-100 pt-4">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-brand-primary" />
              <span className="text-xs font-bold text-brand-primary">
                Update 4-Digit Admin PIN
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Current PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value)}
                  placeholder="••••"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tracking-widest outline-none focus:border-brand-primary"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  New 4-Digit PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="••••"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tracking-widest outline-none focus:border-brand-primary"
                />
              </div>
            </div>
            {pinMsg && (
              <p className="text-xs font-semibold text-red-600">{pinMsg}</p>
            )}
            <button
              type="submit"
              className="rounded-xl bg-brand-primary px-4 py-2 text-xs font-bold text-brand-gold hover:bg-brand-secondary"
            >
              Update PIN
            </button>
          </form>
        </section>
      </div>

      {/* Budget Configuration */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="text-sm font-bold text-slate-900">
          Weekly & Monthly Budget Limits
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Overall Weekly Limit (₱)
            </label>
            <input
              type="number"
              min="0"
              value={settings.weeklyBudgetLimit}
              onChange={(e) =>
                updateSettings({
                  ...settings,
                  weeklyBudgetLimit: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-brand-primary"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Overall Monthly Limit (₱)
            </label>
            <input
              type="number"
              min="0"
              value={settings.monthlyBudgetLimit}
              onChange={(e) =>
                updateSettings({
                  ...settings,
                  monthlyBudgetLimit: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-brand-primary"
            />
          </div>
        </div>

        <div className="mt-4 space-y-2.5">
          <p className="text-xs font-bold text-slate-500 uppercase">
            Per-Category Limits & Net Cashflow Scope
          </p>
          {settings.expenseCategories.map((cat, idx) => (
            <div
              key={cat.name}
              className="grid grid-cols-1 items-center gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-3 sm:grid-cols-4"
            >
              <div className="font-bold text-slate-800">{cat.name}</div>
              <div>
                <select
                  value={cat.scope}
                  onChange={(e) => {
                    const next = [...settings.expenseCategories];
                    next[idx] = {
                      ...cat,
                      scope: e.target.value as ExpenseScope,
                    };
                    updateSettings({ ...settings, expenseCategories: next });
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold"
                >
                  <option value="business">Business (In Cashflow)</option>
                  <option value="personal">Personal (Excluded)</option>
                </select>
              </div>
              <div>
                <input
                  type="number"
                  min="0"
                  aria-label={`${cat.name} weekly limit`}
                  value={cat.weeklyLimit}
                  onChange={(e) => {
                    const next = [...settings.expenseCategories];
                    next[idx] = {
                      ...cat,
                      weeklyLimit: Math.max(0, Number(e.target.value) || 0),
                    };
                    updateSettings({ ...settings, expenseCategories: next });
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold tabular-nums"
                />
                <span className="text-[10px] text-slate-400">Weekly ₱</span>
              </div>
              <div>
                <input
                  type="number"
                  min="0"
                  aria-label={`${cat.name} monthly limit`}
                  value={cat.monthlyLimit}
                  onChange={(e) => {
                    const next = [...settings.expenseCategories];
                    next[idx] = {
                      ...cat,
                      monthlyLimit: Math.max(0, Number(e.target.value) || 0),
                    };
                    updateSettings({ ...settings, expenseCategories: next });
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold tabular-nums"
                />
                <span className="text-[10px] text-slate-400">Monthly ₱</span>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <input
            type="text"
            value={newExpCatName}
            onChange={(e) => setNewExpCatName(e.target.value)}
            placeholder="New expense category..."
            className="min-w-[180px] flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-brand-primary"
          />
          <select
            value={newExpCatScope}
            onChange={(e) => setNewExpCatScope(e.target.value as ExpenseScope)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
          >
            <option value="business">Business</option>
            <option value="personal">Personal</option>
          </select>
          <button
            type="button"
            onClick={handleAddExpenseCategory}
            className="rounded-xl bg-brand-primary px-4 py-2 text-xs font-bold text-white hover:bg-brand-secondary"
          >
            + Add Category
          </button>
        </div>
      </section>

      {/* Offline Data Portability & Sample Data */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="text-sm font-bold text-slate-900">
          Offline JSON Backup & Sample Data
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Export your entire IndexedDB & settings to a local JSON file or
          restore from a previous backup.
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleExportJson}
            className="flex items-center gap-2 rounded-xl bg-brand-primary px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-brand-secondary"
          >
            <Download className="h-4 w-4" />
            Export JSON Backup
          </button>

          <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50">
            <Upload className="h-4 w-4" />
            Restore from JSON
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportJson}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={handleClearSampleData}
            className="ml-auto flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-700 hover:bg-red-100"
          >
            <Trash2 className="h-4 w-4" />
            Clear Sample Data
          </button>
        </div>

        {backupError && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{backupError}</span>
          </div>
        )}
      </section>
    </div>
  );
}
