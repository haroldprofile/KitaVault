import { useCallback, useEffect, useState } from 'react';
import { Delete, Lock, ShieldCheck, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export function PinModal() {
  const { showPinModal, setShowPinModal, unlockAdmin, settings } = useApp();
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);

  const handleClose = useCallback(() => {
    setPin('');
    setError(false);
    setShowPinModal(false);
  }, [setShowPinModal]);

  const appendDigit = useCallback(
    (digit: string) => {
      if (pin.length >= 4) return;
      const next = pin + digit;
      setPin(next);
      setError(false);
      if (next.length === 4) {
        const ok = unlockAdmin(next);
        if (!ok) {
          setError(true);
          setTimeout(() => {
            setPin('');
          }, 350);
        } else {
          setPin('');
        }
      }
    },
    [pin, unlockAdmin]
  );

  const handleBackspace = useCallback(() => {
    setPin((prev) => prev.slice(0, -1));
    setError(false);
  }, []);

  useEffect(() => {
    if (!showPinModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      } else if (e.key === 'Backspace') {
        handleBackspace();
      } else if (/^\d$/.test(e.key)) {
        appendDigit(e.key);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showPinModal, handleClose, handleBackspace, appendDigit]);

  if (!showPinModal) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-modal-title"
    >
      <div className="w-full max-w-xs rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-primary text-white">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="pin-modal-title"
                className="text-base font-bold text-slate-900"
              >
                Admin Unlock
              </h2>
              <p className="text-xs text-slate-500">
                Enter 4-digit Admin PIN
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close PIN modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="my-6 flex justify-center gap-3">
          {[0, 1, 2, 3].map((idx) => {
            const filled = idx < pin.length;
            return (
              <div
                key={idx}
                className={`flex h-12 w-12 items-center justify-center rounded-xl border-2 transition-all duration-150 ${
                  error
                    ? 'border-red-500 bg-red-50'
                    : filled
                      ? 'border-brand-primary bg-brand-primary/5'
                      : 'border-slate-200 bg-slate-50'
                }`}
              >
                <div
                  className={`h-3 w-3 rounded-full transition-transform duration-150 ${
                    error
                      ? 'bg-red-500'
                      : filled
                        ? 'scale-100 bg-brand-primary'
                        : 'scale-50 bg-slate-300'
                  }`}
                />
              </div>
            );
          })}
        </div>

        {error ? (
          <p className="mb-3 text-center text-xs font-semibold text-red-600">
            Incorrect PIN. Please try again.
          </p>
        ) : settings.adminPin === '1234' ? (
          <p className="mb-3 flex items-center justify-center gap-1 text-center text-xs text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-accent-emerald" />
            Default PIN: <span className="font-semibold text-slate-600">1234</span>
          </p>
        ) : (
          <div className="mb-3 h-4" />
        )}

        <div className="grid grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
            <button
              key={digit}
              type="button"
              onClick={() => appendDigit(digit)}
              className="h-12 rounded-xl border border-slate-200 bg-slate-50 text-lg font-bold text-slate-800 transition-all hover:bg-slate-100 active:scale-95"
            >
              {digit}
            </button>
          ))}
          <button
            type="button"
            onClick={handleClose}
            className="h-12 rounded-xl text-xs font-semibold text-slate-500 transition-colors hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => appendDigit('0')}
            className="h-12 rounded-xl border border-slate-200 bg-slate-50 text-lg font-bold text-slate-800 transition-all hover:bg-slate-100 active:scale-95"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            className="flex h-12 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition-all hover:bg-slate-100 active:scale-95"
            aria-label="Backspace"
          >
            <Delete className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
