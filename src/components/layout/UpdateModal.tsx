import { ArrowDownToLine, ExternalLink, Sparkles, X } from 'lucide-react';
import type { UpdateCheckResult } from '../../utils/appUpdater';

interface UpdateModalProps {
  update: UpdateCheckResult | null;
  onDismiss: (version?: string) => void;
}

export function UpdateModal({ update, onDismiss }: UpdateModalProps) {
  if (!update || update.status !== 'update-available') return null;

  const downloadUrl = update.downloadUrl || update.releaseUrl;

  const handleDownload = () => {
    if (!downloadUrl) return;
    window.open(downloadUrl, '_blank', 'noopener,noreferrer');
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
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-gold/20 text-brand-gold">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <span className="inline-flex items-center rounded-full bg-brand-emerald/20 px-2 py-0.5 text-[10px] font-bold tracking-wide text-brand-emerald uppercase">
                Update Ready
              </span>
              <h2 id="update-modal-title" className="mt-0.5 text-base font-extrabold">
                {update.releaseName || `KitaVault v${update.latestVersion}`}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onDismiss(update.latestVersion)}
            aria-label="Close update prompt"
            className="rounded-lg p-1 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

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
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-primary px-4 py-2.5 text-xs font-bold text-brand-gold shadow-sm hover:bg-brand-secondary"
            >
              <ArrowDownToLine className="h-4 w-4" />
              Download Update APK
              <ExternalLink className="h-3 w-3 opacity-80" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
