import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  Fingerprint,
  HardDriveDownload,
  KeyRound,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Upload,
  WifiOff,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  clearSampleData,
  exportDatabaseJson,
  importDatabaseJson,
  loadSampleData,
} from '../../db/database';
import type { ExpenseScope, ProcessingFeeType } from '../../types';
import {
  CURRENT_APP_VERSION,
  GITHUB_RELEASES_PAGE,
  GITHUB_REPO,
  checkForAppUpdate,
  type UpdateCheckResult,
} from '../../utils/appUpdater';
import {
  getAutoBackupMeta,
  restoreLastAutoBackup,
  runAutoBackup,
  type AutoBackupMeta,
} from '../../utils/autoBackup';
import { toLocalIsoDate } from '../../utils/calculations';
import { saveOrShareJson } from '../../utils/nativeExport';
import { UpdateModal } from '../layout/UpdateModal';
import {
  VaultActionOverlay,
  type VaultActionOverlayProps,
} from '../layout/VaultActionOverlay';

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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
  const [autoBackupMeta, setAutoBackupMeta] = useState<AutoBackupMeta | null>(
    () => getAutoBackupMeta()
  );
  const [runningAutoBackup, setRunningAutoBackup] = useState(false);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(
    null
  );
  const [updateModalData, setUpdateModalData] =
    useState<UpdateCheckResult | null>(null);
  const [vaultOverlay, setVaultOverlay] =
    useState<VaultActionOverlayProps | null>(null);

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
    setBackupError(null);
    setVaultOverlay({
      open: true,
      mode: 'backup',
      phase: 'working',
      subtitle: 'Packaging loans, POS inventory & notes...',
    });
    try {
      const [json] = await Promise.all([exportDatabaseJson(), waitMs(750)]);
      const sizeKb = (json.length / 1024).toFixed(1);
      setVaultOverlay({
        open: true,
        mode: 'backup',
        phase: 'done',
        detail: `${sizeKb} KB ready to export`,
      });
      await waitMs(750);
      setVaultOverlay(null);
      await saveOrShareJson(`kitavault-backup-${toLocalIsoDate()}.json`, json);
      showToast('Database backup exported');
    } catch (err) {
      setVaultOverlay(null);
      setBackupError(
        err instanceof Error ? err.message : 'Failed to export backup file.'
      );
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setBackupError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    setVaultOverlay({
      open: true,
      mode: 'restore',
      phase: 'working',
      subtitle: `Restoring ${file.name}...`,
    });
    try {
      const text = await file.text();
      const [restoredSettings] = await Promise.all([
        importDatabaseJson(text),
        waitMs(750),
      ]);
      updateSettings(restoredSettings);
      setVaultOverlay({
        open: true,
        mode: 'restore',
        phase: 'done',
        detail: file.name,
      });
      await waitMs(950);
      setVaultOverlay(null);
      showToast('Database restored from backup');
    } catch (err) {
      setVaultOverlay(null);
      setBackupError(
        err instanceof Error ? err.message : 'Failed to restore backup file.'
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleLoadSampleData = async () => {
    setBackupError(null);
    setSampleBusy(true);
    try {
      await loadSampleData();
      showToast('Sample data loaded');
    } catch (err) {
      setBackupError(
        err instanceof Error ? err.message : 'Failed to load sample data.'
      );
    } finally {
      setSampleBusy(false);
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
    setBackupError(null);
    setSampleBusy(true);
    try {
      await clearSampleData();
      showToast('Sample data cleared');
    } catch (err) {
      setBackupError(
        err instanceof Error ? err.message : 'Failed to clear sample data.'
      );
    } finally {
      setSampleBusy(false);
    }
  };

  const handleRunAutoBackupNow = async () => {
    setBackupError(null);
    setRunningAutoBackup(true);
    setVaultOverlay({
      open: true,
      mode: 'backup',
      phase: 'working',
      subtitle: 'Writing rolling offline vault snapshot...',
    });
    try {
      const [meta] = await Promise.all([runAutoBackup(), waitMs(750)]);
      if (meta) {
        setAutoBackupMeta(meta);
        setVaultOverlay({
          open: true,
          mode: 'backup',
          phase: 'done',
          detail: `${(meta.sizeBytes / 1024).toFixed(1)} KB • ${meta.location}`,
        });
        await waitMs(950);
        setVaultOverlay(null);
        showToast('Offline auto-backup saved');
      } else {
        setVaultOverlay(null);
        setBackupError('Could not save offline auto-backup snapshot.');
      }
    } finally {
      setRunningAutoBackup(false);
    }
  };

  const handleRestoreAutoBackup = async () => {
    setBackupError(null);
    if (
      !window.confirm(
        'Restore the latest offline auto-backup snapshot? This will replace current records with the saved snapshot.'
      )
    ) {
      return;
    }
    setVaultOverlay({
      open: true,
      mode: 'restore',
      phase: 'working',
      subtitle: 'Restoring latest offline snapshot...',
    });
    const [res] = await Promise.all([restoreLastAutoBackup(), waitMs(750)]);
    if (res.ok) {
      if (res.settings) updateSettings(res.settings);
      setVaultOverlay({
        open: true,
        mode: 'restore',
        phase: 'done',
        detail: 'Auto-backup snapshot restored',
      });
      await waitMs(950);
      setVaultOverlay(null);
      showToast('Restored from last offline auto-backup');
    } else {
      setVaultOverlay(null);
      setBackupError(res.error || 'No offline auto-backup snapshot found.');
    }
  };

  const handleCheckForUpdates = async () => {
    setCheckingUpdate(true);
    try {
      const res = await checkForAppUpdate({ force: true });
      setUpdateResult(res);
      if (res.status === 'update-available') {
        setUpdateModalData(res);
      }
    } finally {
      setCheckingUpdate(false);
    }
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

      {/* Offline Data Portability, Auto-Backup & Sample Data */}
      <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-primary text-brand-gold">
                <HardDriveDownload className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Offline Auto-Backup
                </h2>
                <p className="text-xs text-slate-500">
                  Auto-saves on launch & 15s after changes (Documents/KitaVault/Backups)
                </p>
              </div>
            </div>
            <label className="flex cursor-pointer items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700">
              <span>{settings.autoBackupEnabled ? 'Enabled' : 'Paused'}</span>
              <input
                type="checkbox"
                checked={settings.autoBackupEnabled}
                onChange={(e) =>
                  updateSettings({
                    ...settings,
                    autoBackupEnabled: e.target.checked,
                  })
                }
                className="h-4 w-4 accent-brand-primary"
              />
            </label>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs text-slate-600 ring-1 ring-slate-200/70">
            <div>
              <span className="font-semibold text-slate-800">Last Backup: </span>
              <span className="tabular-nums">
                {autoBackupMeta
                  ? new Date(autoBackupMeta.lastBackupAt).toLocaleString()
                  : 'Not yet backed up'}
              </span>
            </div>
            {autoBackupMeta && (
              <div className="flex items-center gap-2 text-[11px] text-slate-500 tabular-nums">
                <span>{autoBackupMeta.location}</span>
                <span>•</span>
                <span>{(autoBackupMeta.sizeBytes / 1024).toFixed(1)} KB</span>
              </div>
            )}
          </div>

          <div className="mt-3 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleRunAutoBackupNow}
              disabled={runningAutoBackup}
              className="flex items-center gap-1.5 rounded-xl bg-brand-primary px-3.5 py-2 text-xs font-bold text-brand-gold hover:bg-brand-secondary disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${runningAutoBackup ? 'animate-spin' : ''}`}
              />
              {runningAutoBackup ? 'Saving...' : 'Run Backup Now'}
            </button>
            <button
              type="button"
              onClick={handleRestoreAutoBackup}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restore Last Auto-Backup
            </button>
          </div>
        </div>

        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Manual JSON Backup & Sample Data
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

            <div className="flex flex-wrap gap-3 sm:ml-auto">
              <button
                type="button"
                onClick={handleLoadSampleData}
                disabled={sampleBusy}
                className="flex items-center gap-2 rounded-xl border border-brand-primary/20 bg-brand-primary/5 px-4 py-2.5 text-xs font-bold text-brand-primary hover:bg-brand-primary/10 disabled:opacity-60"
              >
                <Database className="h-4 w-4" />
                Load Sample Data
              </button>

              <button
                type="button"
                onClick={handleClearSampleData}
                disabled={sampleBusy}
                className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-700 hover:bg-red-100 disabled:opacity-60"
              >
                <Trash2 className="h-4 w-4" />
                Clear Sample Data
              </button>
            </div>
          </div>

          {backupError && (
            <div className="mt-3 flex items-center gap-2 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              <ShieldAlert className="h-4 w-4 shrink-0" />
              <span>{backupError}</span>
            </div>
          )}
        </div>
      </section>

      {/* App Version & GitHub Releases Updater */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                App Version & Updates
              </h2>
              <span className="rounded-full bg-brand-primary px-2.5 py-0.5 text-[11px] font-extrabold text-brand-gold tabular-nums">
                v{CURRENT_APP_VERSION}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              GitHub Releases:{' '}
              <a
                href={GITHUB_RELEASES_PAGE}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-brand-primary underline decoration-slate-300 hover:decoration-brand-primary"
              >
                {GITHUB_REPO}
              </a>
            </p>
          </div>

          <button
            type="button"
            onClick={handleCheckForUpdates}
            disabled={checkingUpdate}
            className="flex items-center gap-2 rounded-xl bg-brand-primary px-4 py-2.5 text-xs font-bold text-brand-gold shadow-xs hover:bg-brand-secondary disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 ${checkingUpdate ? 'animate-spin' : ''}`}
            />
            {checkingUpdate ? 'Checking...' : 'Check for Updates'}
          </button>
        </div>

        {checkingUpdate && (
          <div className="mt-3 overflow-hidden rounded-xl border border-brand-primary/15 bg-brand-primary/5 p-3">
            <div className="flex items-center gap-2 text-xs font-bold text-brand-primary">
              <span className="h-2.5 w-2.5 animate-ping rounded-full bg-brand-emerald" />
              <span>Checking GitHub Releases for {GITHUB_REPO}...</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div className="animate-shimmer h-full w-1/2 rounded-full bg-gradient-to-r from-brand-emerald via-brand-gold to-brand-emerald" />
            </div>
          </div>
        )}

        {!checkingUpdate && updateResult && updateResult.status !== 'update-available' && (
          <div className="mt-3">
            {updateResult.status === 'up-to-date' && (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>
                  You&apos;re on the latest version (v{CURRENT_APP_VERSION}).
                </span>
              </div>
            )}
            {updateResult.status === 'offline' && (
              <div className="flex items-center gap-2 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-800">
                <WifiOff className="h-4 w-4 shrink-0" />
                <span>
                  Offline — connect to the internet to check for updates.
                </span>
              </div>
            )}
            {updateResult.status === 'error' && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-100 px-3.5 py-2.5 text-xs font-semibold text-slate-700">
                <span>
                  Could not reach GitHub Releases (
                  {updateResult.errorMessage || 'network error'}).
                </span>
                <a
                  href={GITHUB_RELEASES_PAGE}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-brand-primary underline"
                >
                  Open Releases Page
                </a>
              </div>
            )}
          </div>
        )}
      </section>

      <UpdateModal
        update={updateModalData}
        onDismiss={() => setUpdateModalData(null)}
      />

      {vaultOverlay && <VaultActionOverlay {...vaultOverlay} />}
    </div>
  );
}
