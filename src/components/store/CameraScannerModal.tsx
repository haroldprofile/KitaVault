import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Camera } from '@capacitor/camera';
import { Camera as CameraIcon, RefreshCw, X } from 'lucide-react';

interface DetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect(
    source: HTMLVideoElement | ImageBitmapSource
  ): Promise<DetectedBarcode[]>;
}

type BarcodeDetectorCtor = new (options?: {
  formats?: string[];
}) => BarcodeDetectorLike;

const SUPPORTED_FORMATS = [
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'code_128',
  'code_39',
  'codabar',
  'itf',
  'qr_code',
];

function createNativeBarcodeDetector(): BarcodeDetectorLike | null {
  const DetectorCtor = (
    window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }
  ).BarcodeDetector;
  if (!DetectorCtor) return null;

  try {
    return new DetectorCtor({ formats: SUPPORTED_FORMATS });
  } catch {
    try {
      return new DetectorCtor();
    } catch {
      return null;
    }
  }
}

export function CameraScannerModal({
  open,
  onClose,
  onDetected,
}: {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;
  const lastScanAtRef = useRef(0);

  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [engineLabel, setEngineLabel] = useState<string>('');
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId: number | null = null;
    let zxingControls: { stop: () => void } | null = null;

    const emitCode = (raw: string) => {
      const code = raw.trim();
      if (!code) return;
      const now = Date.now();
      if (now - lastScanAtRef.current < 1200) return;
      lastScanAtRef.current = now;
      onDetectedRef.current(code);
    };

    const startScanner = async () => {
      setError(null);
      setStarting(true);
      setEngineLabel('');

      try {
        if (Capacitor.isNativePlatform()) {
          const perm = await Camera.requestPermissions({
            permissions: ['camera'],
          });
          if (perm.camera === 'denied') {
            throw new Error(
              'Camera permission denied. Please allow camera access in app settings.'
            );
          }
        }

        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error(
            'Camera scanning is not supported in this browser or context.'
          );
        }

        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const videoEl = videoRef.current;
        if (!videoEl) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        videoEl.srcObject = stream;
        await videoEl.play().catch(() => {});

        const nativeDetector = createNativeBarcodeDetector();
        if (nativeDetector) {
          setEngineLabel('Native BarcodeDetector');
          setStarting(false);

          let lastTick = 0;
          const scanFrame = async (ts: number) => {
            if (cancelled) return;
            if (ts - lastTick >= 120 && videoEl.readyState >= 2) {
              lastTick = ts;
              try {
                const hits = await nativeDetector.detect(videoEl);
                const hit = hits.find((h) => h.rawValue?.trim());
                if (hit?.rawValue) {
                  emitCode(hit.rawValue);
                }
              } catch {
                // Ignore transient video frame decode errors
              }
            }
            if (!cancelled) {
              rafId = requestAnimationFrame(scanFrame);
            }
          };

          rafId = requestAnimationFrame(scanFrame);
          return;
        }

        setEngineLabel('ZXing Scanner');
        const { BrowserMultiFormatReader } = await import('@zxing/browser');
        if (cancelled) return;

        const reader = new BrowserMultiFormatReader();
        zxingControls = await reader.decodeFromStream(
          stream,
          videoEl,
          (result) => {
            if (cancelled || !result) return;
            emitCode(result.getText());
          }
        );
        if (cancelled) {
          zxingControls.stop();
        }
        setStarting(false);
      } catch (err) {
        if (!cancelled) {
          setStarting(false);
          const msg =
            err instanceof Error
              ? err.message
              : 'Unable to access device camera.';
          setError(msg);
        }
      }
    };

    void startScanner();

    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      try {
        zxingControls?.stop();
      } catch {
        // Ignore teardown errors
      }
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };
  }, [open, retryKey]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Camera Barcode Scanner"
    >
      <div className="animate-fade-up w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <CameraIcon className="h-4 w-4 text-brand-primary" />
            <h2 className="text-sm font-bold text-brand-primary">
              Scan Barcode or QR Code
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
            aria-label="Close camera scanner"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 p-4">
          {error ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-center">
              <p className="text-xs font-semibold text-red-700">{error}</p>
              <div className="mt-3 flex justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setRetryKey((k) => k + 1)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-primary px-3 py-2 text-xs font-bold text-white hover:bg-brand-secondary"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Retry Camera
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600"
                >
                  Close
                </button>
              </div>
            </div>
          ) : (
            <div className="relative overflow-hidden rounded-xl bg-slate-950">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="aspect-video w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-28 w-3/4 rounded-xl border-2 border-brand-gold/80 shadow-[0_0_0_9999px_rgba(2,6,23,0.35)]" />
              </div>
              {starting && (
                <div className="absolute inset-0 flex items-center justify-center bg-slate-950/60 text-xs font-semibold text-white">
                  Starting camera...
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] text-slate-500">
            <span>
              Align barcode inside the frame. Repeat scans wait ~1.2s.
            </span>
            {engineLabel && (
              <span className="font-semibold text-slate-400">
                {engineLabel}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
