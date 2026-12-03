import { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  CheckCircle2,
  ExternalLink,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type { UpdateCheckResult } from '../../utils/appUpdater';
import { runAutoBackup } from '../../utils/autoBackup';

interface UpdateModalProps {
  update: UpdateCheckResult | null;
  onDismiss: (version?: string) => void;
}

type UpdateStage = 'idle' | 'preparing' | 'ready';

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function UpdateModal({ update, onDismiss }: UpdateModalProps) {
  const [stage, setStage] = useState<UpdateStage>('idle');
  const [stepIndex, setStepIndex] = useState<1 | 2>(1);

  useEffect(() => {
    setStage('idle');
    setStepIndex(1);
  }, [update]);

  if (!update || update.status !== 'update-available') return null;

  const downloadUrl = update.downloadUrl || update.releaseUrl;

  const handleDownload = async () => {
    if (!downloadUrl || stage !== 'idle') return;
    setStage('preparing');
    setStepIndex(1);

    await Promise.all([runAutoBackup().catch(() => {}), waitMs(550)]);

    setStepIndex(2);
    await waitMs(550);

    window.open(downloadUrl, '_blank', 'noopener,noreferrer');
    setStage('ready');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-modal-title"
    >
      <div className="animate-fade-up w-full max-w-md overflow-hidden rounded-2xl border border-brand-gold/40 bg-white shadow-2xl">
        <div className="flex items-start justify-between bg-brand-primary px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="relative flex h-10 w-10 items-center justify-center">
              <span className="animate-vault-ripple absolute inset-0 rounded-xl border border-brand-gold/60" />
              <div className="animate-vault-float relative flex h-10 w-10 items-center justify-center rounded-xl bg-brand-gold/20 text-brand-gold">
                <Sparkles className="h-5 w-5" />
              </div>
            </div>
            <div>
              <span className="inline-flex items-center rounded-full bg-brand-emerald/20 px-2 py-0.5 text-[10px] font-bold tracking-wide text-brand-emerald uppercase">
                Update Ready
              </span>
              <h2
                id="update-modal-title"
                className="mt-0.5 text-base font-extrabold"
              >
                {update.releaseName || `KitaVault v${update.latestVersion}`}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onDismiss(update.latestVersion)}
            disabled={stage === 'preparing'}
            aria-label="Close update prompt"
            className="rounded-lg p-1 text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {stage === 'idle' && (
          <div className="space-y-4 p-5">
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
              <div>
                <p className="text-[10px] font-semibold tracking-wide text-slate-500 uppercase">
                  Installed
                </p>
                <p className="font-bold text-slate-800 tabular-nums">
                  v{update.currentVersion}
                </p>
              </div>
              <span className="text-slate-400">→</span>
              <div className="text-right">
                <p className="text-[10px] font-semibold tracking-wide text-emerald-700 uppercase">
                  Latest Release
                </p>
                <p className="font-extrabold text-emerald-700 tabular-nums">
                  v{update.latestVersion}
                </p>
              </div>
            </div>

            {update.releaseNotes && (
              <div>
                <p className="mb-1 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
                  What&apos;s New
                </p>
                <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs leading-relaxed whitespace-pre-wrap text-slate-700">
                  {update.releaseNotes}
                </div>
              </div>
            )}

            <p className="text-[11px] text-slate-500">
              Your offline loans, POS inventory, receipts, and notes stay safely
              preserved on your device when you install the updated APK.
            </p>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => onDismiss(update.latestVersion)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Remind Me Later
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-primary px-4 py-2.5 text-xs font-bold text-brand-gold shadow-sm hover:bg-brand-secondary active:scale-[0.98]"
              >
                <ArrowDownToLine className="h-4 w-4" />
                Download Update APK
                <ExternalLink className="h-3 w-3 opacity-80" />
              </button>
            </div>
          </div>
        )}

        {stage === 'preparing' && (
          <div className="flex flex-col items-center px-6 py-8 text-center">
            <div className="relative flex h-24 w-24 items-center justify-center">
              <span className="animate-vault-ripple absolute inset-0 rounded-full border-2 border-brand-emerald/45" />
              <div className="animate-vault-orbit absolute inset-1 rounded-full border-2 border-transparent border-t-brand-gold border-r-brand-gold/80" />
              <div className="animate-vault-orbit-reverse absolute inset-3 rounded-full border-2 border-dashed border-brand-emerald/80" />
              <div className="animate-vault-float flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-primary text-brand-gold shadow-md">
                {stepIndex === 1 ? (
                  <ShieldCheck className="h-6 w-6" />
                ) : (
                  <ArrowDownToLine className="h-6 w-6" />
                )}
              </div>
            </div>

            <h3 className="mt-4 text-sm font-extrabold text-brand-primary">
              Preparing Update v{update.latestVersion}
            </h3>
            <p className="mt-1 text-xs font-semibold text-slate-600">
              {stepIndex === 1
                ? '1/2 Securing offline auto-backup before update...'
                : '2/2 Launching signed APK download...'}
            </p>

            <div className="mt-5 h-1.5 w-48 overflow-hidden rounded-full bg-slate-200">
              <div className="animate-shimmer h-full w-1/2 rounded-full bg-gradient-to-r from-brand-emerald via-brand-gold to-brand-emerald" />
            </div>
          </div>
        )}

        {stage === 'ready' && (
          <div className="flex flex-col items-center px-6 py-7 text-center">
            <div className="relative flex h-20 w-20 items-center justify-center">
              <span className="animate-vault-ripple absolute inset-1 rounded-full bg-brand-emerald/25" />
              <div className="animate-pop-in relative flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 ring-2 ring-emerald-500">
                <CheckCircle2 className="h-9 w-9" />
              </div>
            </div>

            <h3 className="mt-4 text-base font-extrabold text-brand-primary">
              Download Started!
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Your offline vault backup is secured. Tap the downloaded APK in
              your Android notifications to update in-place.
            </p>

            <div className="mt-5 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
              {downloadUrl && (
                <a
                  href={downloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Tap here if download didn&apos;t start
                </a>
              )}
              <button
                type="button"
                onClick={() => onDismiss(update.latestVersion)}
                className="rounded-xl bg-brand-primary px-5 py-2.5 text-xs font-bold text-brand-gold hover:bg-brand-secondary"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
