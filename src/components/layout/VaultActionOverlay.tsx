import { CheckCircle2, HardDriveDownload, RotateCcw, ShieldCheck } from 'lucide-react';

export interface VaultActionOverlayProps {
  open: boolean;
  mode: 'backup' | 'restore';
  phase: 'working' | 'done';
  subtitle?: string;
  detail?: string;
}

export function VaultActionOverlay({
  open,
  mode,
  phase,
  subtitle,
  detail,
}: VaultActionOverlayProps) {
  if (!open) return null;

  const isBackup = mode === 'backup';
  const title =
    phase === 'working'
      ? isBackup
        ? 'Securing Offline Vault...'
        : 'Restoring Vault Records...'
      : isBackup
        ? 'Vault Secured!'
        : 'Vault Restored!';

  const defaultSubtitle =
    phase === 'working'
      ? isBackup
        ? 'Encrypting and writing offline snapshot'
        : 'Validating and rebuilding IndexedDB tables'
      : isBackup
        ? 'Your offline snapshot is safely saved'
        : 'All loans, POS inventory, and notes are ready';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/75 p-6 backdrop-blur-sm"
      role="status"
      aria-live="polite"
      aria-label={title}
    >
      <div className="animate-fade-up flex w-full max-w-xs flex-col items-center rounded-3xl border border-brand-gold/40 bg-gradient-to-b from-[#0B1F44] to-[#132C5C] px-6 py-7 text-center text-white shadow-2xl">
        <div className="relative flex h-24 w-24 items-center justify-center">
          {phase === 'working' ? (
            <>
              <span className="animate-vault-ripple absolute inset-0 rounded-full border-2 border-brand-emerald/45" />
              <div className="animate-vault-orbit absolute inset-1 rounded-full border-2 border-transparent border-t-brand-gold border-r-brand-gold/70" />
              <div className="animate-vault-orbit-reverse absolute inset-3 rounded-full border-2 border-dashed border-brand-emerald/75" />
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-brand-gold ring-1 ring-white/15">
                {isBackup ? (
                  <HardDriveDownload className="h-6 w-6" />
                ) : (
                  <RotateCcw className="h-6 w-6" />
                )}
              </div>
            </>
          ) : (
            <>
              <span className="animate-vault-ripple absolute inset-1 rounded-full bg-brand-emerald/25" />
              <div className="animate-pop-in relative flex h-16 w-16 items-center justify-center rounded-full bg-brand-emerald/20 text-brand-emerald ring-2 ring-brand-emerald">
                <CheckCircle2 className="h-9 w-9" />
              </div>
            </>
          )}
        </div>

        <h3 className="mt-4 text-base font-extrabold tracking-tight text-white">
          {title}
        </h3>
        <p className="mt-1 text-xs font-medium text-slate-300">
          {subtitle || defaultSubtitle}
        </p>

        {phase === 'working' ? (
          <div className="mt-5 h-1.5 w-44 overflow-hidden rounded-full bg-white/15">
            <div className="animate-shimmer h-full w-1/2 rounded-full bg-gradient-to-r from-brand-emerald via-brand-gold to-brand-emerald" />
          </div>
        ) : (
          detail && (
            <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-brand-emerald/35 bg-brand-emerald/15 px-3 py-1 text-[11px] font-bold text-brand-emerald tabular-nums">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>{detail}</span>
            </div>
          )
        )}
      </div>
    </div>
  );
}
