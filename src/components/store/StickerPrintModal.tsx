import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckSquare,
  Download,
  Printer,
  Scissors,
  Search,
  Square,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { InventoryItem } from '../../types';
import {
  buildLabelSheetPages,
  generateLabelSheetPdfBytes,
  PAPER_SIZES,
  STICKER_PRESETS,
  type LabelSelectionEntry,
  type PaperSizeId,
} from '../../utils/labelSheet';
import { printStickerSheet, saveOrSharePdf } from '../../utils/nativePrint';

export interface StickerPrintModalProps {
  open: boolean;
  onClose: () => void;
  items: InventoryItem[];
  initialItemId?: number;
}

export function StickerPrintModal({
  open,
  onClose,
  items,
  initialItemId,
}: StickerPrintModalProps) {
  const { showToast } = useApp();

  const [paperSize, setPaperSize] = useState<PaperSizeId>('a4');
  const [presetIndex, setPresetIndex] = useState<number | 'custom'>(0);
  const [customWidthMm, setCustomWidthMm] = useState<string>('50');
  const [customHeightMm, setCustomHeightMm] = useState<string>('25');
  const [showPrice, setShowPrice] = useState<boolean>(true);
  const [showCutBorder, setShowCutBorder] = useState<boolean>(true);
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [itemSearch, setItemSearch] = useState<string>('');
  const [busyAction, setBusyAction] = useState<'print' | 'pdf' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setActionError(null);
    setItemSearch('');
    if (initialItemId !== undefined) {
      setQuantities({ [initialItemId]: 1 });
    } else {
      setQuantities({});
    }
  }, [open, initialItemId]);

  const filteredItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        (item.barcode?.toLowerCase().includes(q) ?? false)
    );
  }, [items, itemSearch]);

  const activeStickerSize = useMemo(() => {
    if (presetIndex === 'custom') {
      return {
        widthMm: Number(customWidthMm),
        heightMm: Number(customHeightMm),
        label: 'Custom',
      };
    }
    return STICKER_PRESETS[presetIndex] ?? STICKER_PRESETS[0];
  }, [presetIndex, customWidthMm, customHeightMm]);

  const entries = useMemo<LabelSelectionEntry[]>(() => {
    const list: LabelSelectionEntry[] = [];
    for (const item of items) {
      if (item.id === undefined) continue;
      const qty = quantities[item.id] ?? 0;
      if (qty > 0) {
        list.push({ item, quantity: qty });
      }
    }
    return list;
  }, [items, quantities]);

  const { layout, layoutError } = useMemo(() => {
    try {
      const built = buildLabelSheetPages(entries, {
        paperSize,
        stickerSize: activeStickerSize,
        showPrice,
        showCutBorder,
      });
      return { layout: built, layoutError: null as string | null };
    } catch (err) {
      return {
        layout: null,
        layoutError:
          err instanceof Error ? err.message : 'Invalid label sheet settings.',
      };
    }
  }, [entries, paperSize, activeStickerSize, showPrice, showCutBorder]);

  const setItemQuantity = (itemId: number | undefined, nextQty: number) => {
    if (itemId === undefined) return;
    const safe = Number.isFinite(nextQty) ? Math.max(0, Math.floor(nextQty)) : 0;
    setQuantities((prev) => {
      if (safe === 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return { ...prev, [itemId]: safe };
    });
  };

  const handleSelectAllOne = () => {
    const next: Record<number, number> = {};
    for (const item of filteredItems) {
      if (item.id !== undefined) {
        next[item.id] = 1;
      }
    }
    setQuantities(next);
  };

  const handleMatchStock = () => {
    const next: Record<number, number> = {};
    for (const item of filteredItems) {
      if (item.id !== undefined && item.stock > 0) {
        next[item.id] = item.stock;
      }
    }
    setQuantities(next);
  };

  const handleClear = () => {
    setQuantities({});
  };

  const isActionDisabled =
    busyAction !== null ||
    Boolean(layoutError) ||
    !layout ||
    layout.totalLabels === 0 ||
    layout.pages.length === 0;

  const handlePrint = () => {
    if (isActionDisabled || !layout) return;
    setActionError(null);
    setBusyAction('print');
    try {
      const mode = printStickerSheet(layout.paperSize, 'KitaVault Sticker Labels');
      if (mode === 'native') {
        showToast('Sent sticker sheet to Android Print Spooler');
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to start print job.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportPdf = async () => {
    if (isActionDisabled || !layout) return;
    setActionError(null);
    setBusyAction('pdf');
    try {
      const pdfBytes = generateLabelSheetPdfBytes(layout);
      const stamp = new Date().toISOString().slice(0, 10);
      await saveOrSharePdf(
        pdfBytes,
        `kitavault-stickers-${layout.paperSize}-${stamp}.pdf`
      );
      showToast(
        `Exported ${layout.totalLabels} sticker${layout.totalLabels === 1 ? '' : 's'} to PDF`
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to export PDF.'
      );
    } finally {
      setBusyAction(null);
    }
  };

  if (!open || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div
      className="print-modal-host fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Print Sticker Labels"
    >
      <div className="print-modal-shell animate-fade-up flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="print-hide flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 className="text-base font-extrabold text-brand-primary">
              Print Sticker Labels
            </h2>
            <p className="text-xs text-slate-500">
              Batch Code-128 barcodes with cut borders for A4 and Short / Letter
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sticker print modal"
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12 print:block print:overflow-visible">
          {/* Left Configuration & Product Quantities */}
          <div className="print-hide space-y-4 border-b border-slate-200 p-4 lg:col-span-5 lg:border-r lg:border-b-0 lg:overflow-y-auto">
            {/* Paper Size */}
            <div>
              <span className="mb-1.5 block text-xs font-bold text-slate-700">
                Paper Size
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(['a4', 'letter'] as PaperSizeId[]).map((id) => {
                  const spec = PAPER_SIZES[id];
                  const active = paperSize === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setPaperSize(id)}
                      className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition-colors ${
                        active
                          ? 'border-brand-primary bg-brand-primary text-brand-gold'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div>{id === 'a4' ? 'A4' : 'Short / Letter'}</div>
                      <div
                        className={`text-[10px] font-medium ${
                          active ? 'text-slate-200' : 'text-slate-400'
                        }`}
                      >
                        {spec.widthMm} × {spec.heightMm} mm
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sticker Size */}
            <div className="space-y-2">
              <label
                htmlFor="sticker-size-preset"
                className="block text-xs font-bold text-slate-700"
              >
                Sticker Size
              </label>
              <select
                id="sticker-size-preset"
                value={presetIndex}
                onChange={(e) => {
                  const val = e.target.value;
                  setPresetIndex(val === 'custom' ? 'custom' : Number(val));
                }}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-brand-primary outline-none focus:border-brand-primary"
              >
                {STICKER_PRESETS.map((preset, idx) => (
                  <option key={preset.label ?? idx} value={idx}>
                    {preset.label ?? `${preset.widthMm} × ${preset.heightMm} mm`}
                  </option>
                ))}
                <option value="custom">Custom size (mm)</option>
              </select>

              {presetIndex === 'custom' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="custom-sticker-width"
                      className="mb-1 block text-[11px] font-semibold text-slate-500"
                    >
                      Width (mm)
                    </label>
                    <input
                      id="custom-sticker-width"
                      type="number"
                      min="10"
                      step="1"
                      value={customWidthMm}
                      onChange={(e) => setCustomWidthMm(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold tabular-nums outline-none focus:border-brand-primary"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="custom-sticker-height"
                      className="mb-1 block text-[11px] font-semibold text-slate-500"
                    >
                      Height (mm)
                    </label>
                    <input
                      id="custom-sticker-height"
                      type="number"
                      min="10"
                      step="1"
                      value={customHeightMm}
                      onChange={(e) => setCustomHeightMm(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold tabular-nums outline-none focus:border-brand-primary"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Label Options */}
            <div className="flex flex-wrap gap-4 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={showPrice}
                  onChange={(e) => setShowPrice(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-brand-primary"
                />
                <span>Show Price (₱)</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={showCutBorder}
                  onChange={(e) => setShowCutBorder(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 accent-brand-primary"
                />
                <span className="inline-flex items-center gap-1">
                  <Scissors className="h-3.5 w-3.5 text-slate-500" />
                  Show Cut Border
                </span>
              </label>
            </div>

            {/* Product Batch Selection */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">
                  Products &amp; Quantities
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={handleSelectAllOne}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-brand-primary hover:bg-slate-50"
                  >
                    <CheckSquare className="h-3 w-3" />
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={handleMatchStock}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-brand-primary hover:bg-slate-50"
                  >
                    Match Stock
                  </button>
                  <button
                    type="button"
                    onClick={handleClear}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
                  >
                    <Square className="h-3 w-3" />
                    Clear
                  </button>
                </div>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={itemSearch}
                  onChange={(e) => setItemSearch(e.target.value)}
                  placeholder="Filter products by name, SKU, or barcode..."
                  className="w-full rounded-xl border border-slate-200 py-1.5 pr-3 pl-8 text-xs outline-none focus:border-brand-primary"
                />
              </div>

              <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                {filteredItems.length === 0 ? (
                  <div className="px-3 py-6 text-center text-xs text-slate-400">
                    No inventory items available.
                  </div>
                ) : (
                  filteredItems.map((item) => {
                    const qty = item.id !== undefined ? (quantities[item.id] ?? 0) : 0;
                    const code = item.barcode?.trim() || item.sku;
                    return (
                      <div
                        key={item.id ?? item.sku}
                        className="flex items-center justify-between gap-2 px-3 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-bold text-brand-primary">
                            {item.name}
                          </div>
                          <div className="truncate text-[11px] text-slate-400">
                            {code} · Stock: {item.stock}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setItemQuantity(item.id, qty - 1)}
                            aria-label={`Decrease quantity for ${item.name}`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            min="0"
                            value={qty}
                            onChange={(e) =>
                              setItemQuantity(item.id, Number(e.target.value))
                            }
                            aria-label={`Label quantity for ${item.name}`}
                            className="h-7 w-14 rounded-lg border border-slate-200 px-1.5 text-center text-xs font-bold tabular-nums outline-none focus:border-brand-primary"
                          />
                          <button
                            type="button"
                            onClick={() => setItemQuantity(item.id, qty + 1)}
                            aria-label={`Increase quantity for ${item.name}`}
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {(layoutError || actionError) && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
              >
                {layoutError ?? actionError}
              </div>
            )}
          </div>

          {/* Right Live Printable Sheet Preview */}
          <div className="overflow-auto bg-slate-100 p-4 lg:col-span-7 print:overflow-visible print:bg-white print:p-0">
            <div className="print-hide mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span className="font-bold text-brand-primary">
                Sheet Preview
              </span>
              {layout ? (
                <span className="tabular-nums">
                  {layout.totalLabels} label{layout.totalLabels === 1 ? '' : 's'} ·{' '}
                  {layout.pages.length} page{layout.pages.length === 1 ? '' : 's'} ({layout.cols}×{layout.rows}/page)
                </span>
              ) : null}
            </div>

            {!layout || layout.totalLabels === 0 ? (
              <div className="print-hide flex min-h-64 items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-xs text-slate-500">
                {layoutError
                  ? layoutError
                  : 'Select one or more products and set label quantities to preview your sticker sheet.'}
              </div>
            ) : (
              <div className="print-sheet-root flex flex-col items-center gap-4">
                {layout.pages.map((page, pageIndex) => (
                  <div
                    key={pageIndex}
                    className="print-sheet-page relative shrink-0 shadow-md"
                    style={{
                      width: `${layout.pageWidthMm}mm`,
                      height: `${layout.pageHeightMm}mm`,
                      backgroundColor: '#FFFFFF',
                      color: '#0B1F44',
                      border: '1px solid #CBD5E1',
                    }}
                  >
                    {page.map((cell, cellIndex) => {
                      let xCursor = 0;
                      const bars = cell.barcodeModules.modules.map((w, idx) => {
                        const x = xCursor;
                        xCursor += w;
                        if (idx % 2 !== 0) return null;
                        return (
                          <rect
                            key={idx}
                            x={x}
                            y={0}
                            width={w}
                            height={24}
                            fill="#0B1F44"
                          />
                        );
                      });

                      return (
                        <div
                          key={`${pageIndex}-${cellIndex}`}
                          style={{
                            position: 'absolute',
                            left: `${cell.xMm}mm`,
                            top: `${cell.yMm}mm`,
                            width: `${cell.widthMm}mm`,
                            height: `${cell.heightMm}mm`,
                            boxSizing: 'border-box',
                            padding: '1.2mm 1.6mm',
                            backgroundColor: '#FFFFFF',
                            color: '#0B1F44',
                            border: layout.cutBorder
                              ? '1px dashed #64748B'
                              : 'none',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              fontSize: '7.5pt',
                              fontWeight: 700,
                              lineHeight: 1.15,
                              color: '#0B1F44',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {cell.name}
                          </div>

                          <div
                            style={{
                              flex: 1,
                              minHeight: '4mm',
                              margin: '0.8mm 0',
                              display: 'flex',
                              alignItems: 'stretch',
                            }}
                          >
                            <svg
                              viewBox={`0 0 ${cell.barcodeModules.totalModules} 24`}
                              preserveAspectRatio="none"
                              aria-hidden="true"
                              style={{
                                width: '100%',
                                height: '100%',
                                display: 'block',
                              }}
                            >
                              {bars}
                            </svg>
                          </div>

                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'baseline',
                              justifyContent: 'space-between',
                              gap: '1mm',
                              fontSize: '6.5pt',
                              lineHeight: 1.1,
                            }}
                          >
                            <span
                              style={{
                                color: '#475569',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                              }}
                            >
                              {cell.code}
                            </span>
                            {cell.priceText !== undefined && (
                              <span
                                style={{
                                  fontWeight: 700,
                                  color: '#0B1F44',
                                  whiteSpace: 'nowrap',
                                  flexShrink: 0,
                                }}
                              >
                                {cell.priceText}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="print-hide flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-3">
          <div className="text-xs font-semibold text-slate-500">
            {layout && layout.totalLabels > 0
              ? `Ready: ${layout.totalLabels} labels across ${layout.pages.length} ${layout.paperSize === 'a4' ? 'A4' : 'Short / Letter'} page${layout.pages.length === 1 ? '' : 's'}`
              : 'Select products to enable Print & PDF export'}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100"
            >
              Close
            </button>
            <button
              type="button"
              disabled={isActionDisabled}
              onClick={handleExportPdf}
              className="flex items-center gap-1.5 rounded-xl border border-brand-primary bg-white px-4 py-2 text-xs font-bold text-brand-primary hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {busyAction === 'pdf' ? 'Exporting...' : 'Export PDF'}
            </button>
            <button
              type="button"
              disabled={isActionDisabled}
              onClick={handlePrint}
              className="flex items-center gap-1.5 rounded-xl bg-brand-gold px-4 py-2 text-xs font-extrabold text-brand-primary shadow-xs hover:bg-brand-gold-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Printer className="h-3.5 w-3.5" />
              {busyAction === 'print' ? 'Printing...' : 'Print Sheet'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
