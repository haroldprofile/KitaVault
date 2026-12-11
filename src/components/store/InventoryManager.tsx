import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Edit3,
  ImageIcon,
  PackagePlus,
  Printer,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db } from '../../db/database';
import type { InventoryItem, StoreCategory } from '../../types';
import { formatPHP, round2 } from '../../utils/calculations';
import { generateUniqueSku, normalizeCode } from '../../utils/barcode';
import { captureProductPhoto } from '../../utils/nativeCamera';
import { renderCategoryIcon } from './CategoryModal';

interface ItemFormState {
  name: string;
  categoryId: number;
  sku: string;
  barcode: string;
  costPrice: string;
  sellingPrice: string;
  stock: string;
  lowStockThreshold: string;
  imageDataUrl?: string;
}

export function InventoryManager({
  items,
  allItems = items,
  categories,
  onPrintLabels,
}: {
  items: InventoryItem[];
  allItems?: InventoryItem[];
  categories: StoreCategory[];
  onPrintLabels?: (item?: InventoryItem) => void;
}) {
  const { isAdminMode, settings, showToast } = useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [capturingPhoto, setCapturingPhoto] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [form, setForm] = useState<ItemFormState>({
    name: '',
    categoryId: categories[0]?.id ?? 1,
    sku: '',
    barcode: '',
    costPrice: '',
    sellingPrice: '',
    stock: '10',
    lowStockThreshold: String(settings.defaultLowStockThreshold),
    imageDataUrl: undefined,
  });

  const getAllCodes = () =>
    allItems.flatMap((i) => [i.sku, i.barcode ?? '']).filter(Boolean);

  const valuation = useMemo(() => {
    let totalUnits = 0;
    let retailValue = 0;
    let costValue = 0;
    for (const item of items) {
      totalUnits += item.stock;
      retailValue = round2(retailValue + item.sellingPrice * item.stock);
      costValue = round2(costValue + item.costPrice * item.stock);
    }
    return {
      totalUnits,
      retailValue,
      costValue,
      potentialProfit: round2(retailValue - costValue),
    };
  }, [items]);

  const openAdd = () => {
    setEditingItem(null);
    setFormError(null);
    setForm({
      name: '',
      categoryId: categories[0]?.id ?? 1,
      sku: generateUniqueSku(getAllCodes()),
      barcode: '',
      costPrice: '0',
      sellingPrice: '',
      stock: '10',
      lowStockThreshold: String(settings.defaultLowStockThreshold),
      imageDataUrl: undefined,
    });
    setModalOpen(true);
  };

  const openEdit = (item: InventoryItem) => {
    setEditingItem(item);
    setFormError(null);
    setForm({
      name: item.name,
      categoryId: item.categoryId,
      sku: item.sku,
      barcode: item.barcode ?? '',
      costPrice: String(item.costPrice),
      sellingPrice: String(item.sellingPrice),
      stock: String(item.stock),
      lowStockThreshold: String(item.lowStockThreshold),
      imageDataUrl: item.imageDataUrl,
    });
    setModalOpen(true);
  };

  const handleCapturePhoto = async () => {
    setCapturingPhoto(true);
    try {
      const dataUrl = await captureProductPhoto();
      if (dataUrl) {
        setForm((prev) => ({ ...prev, imageDataUrl: dataUrl }));
      }
    } finally {
      setCapturingPhoto(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = form.name.trim();
    if (!trimmedName) return;

    const trimmedBarcode = form.barcode.trim();
    const normBarcode = normalizeCode(trimmedBarcode);
    const rawNormSku = normalizeCode(form.sku);

    const otherCodeSet = new Set(
      allItems
        .filter((i) => i.id !== editingItem?.id)
        .flatMap((i) => [normalizeCode(i.sku), normalizeCode(i.barcode ?? '')])
        .filter(Boolean)
    );

    if (rawNormSku && rawNormSku !== 'SKU' && otherCodeSet.has(rawNormSku)) {
      setFormError('SKU already exists on another inventory item.');
      return;
    }
    if (normBarcode && otherCodeSet.has(normBarcode)) {
      setFormError('Barcode already exists on another inventory item.');
      return;
    }

    const sku =
      rawNormSku && rawNormSku !== 'SKU'
        ? form.sku.trim()
        : generateUniqueSku(
            normBarcode ? [...otherCodeSet, normBarcode] : otherCodeSet
          );

    const payload = {
      name: trimmedName,
      categoryId: Number(form.categoryId) || categories[0]?.id || 1,
      sku,
      barcode: trimmedBarcode || undefined,
      costPrice: isAdminMode
        ? Math.max(0, round2(Number(form.costPrice) || 0))
        : (editingItem?.costPrice ?? 0),
      sellingPrice: Math.max(0, round2(Number(form.sellingPrice) || 0)),
      stock: Math.max(0, Math.floor(Number(form.stock) || 0)),
      lowStockThreshold: Math.max(
        0,
        Math.floor(Number(form.lowStockThreshold) || 0)
      ),
      imageDataUrl: form.imageDataUrl,
      updatedAt: new Date().toISOString(),
    };

    if (editingItem?.id !== undefined) {
      await db.inventory.update(editingItem.id, payload);
      showToast(`Updated "${payload.name}"`);
    } else {
      await db.inventory.add(payload);
      showToast(`Added "${payload.name}" to inventory`);
    }
    setModalOpen(false);
  };

  const handleDelete = async (item: InventoryItem) => {
    if (item.id === undefined) return;
    if (!window.confirm(`Delete "${item.name}" from inventory?`)) return;
    await db.inventory.delete(item.id);
    showToast(`Removed "${item.name}"`);
  };

  return (
    <div className="animate-fade-up space-y-4">
      {/* Valuation Bar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-500 uppercase">
            Total SKUs / Units
          </p>
          <p className="mt-1 text-lg font-extrabold text-brand-primary tabular-nums">
            {items.length} / {valuation.totalUnits}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-500 uppercase">
            Retail Valuation
          </p>
          <p className="mt-1 text-lg font-extrabold text-brand-primary tabular-nums">
            {formatPHP(valuation.retailValue)}
          </p>
        </div>
        {isAdminMode && (
          <>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <p className="text-[11px] font-semibold text-slate-500 uppercase">
                Total COGS Value
              </p>
              <p className="mt-1 text-lg font-extrabold text-slate-800 tabular-nums">
                {formatPHP(valuation.costValue)}
              </p>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 shadow-xs">
              <p className="text-[11px] font-semibold text-emerald-800 uppercase">
                Potential Margin
              </p>
              <p className="mt-1 text-lg font-extrabold text-brand-emerald-dark tabular-nums">
                {formatPHP(valuation.potentialProfit)}
              </p>
            </div>
          </>
        )}
      </div>

      <div className="flex flex-wrap justify-end gap-2">
        {onPrintLabels && (
          <button
            type="button"
            onClick={() => onPrintLabels()}
            className="flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-bold text-brand-primary shadow-xs hover:bg-slate-50 active:scale-95"
          >
            <Printer className="h-4 w-4" />
            Print Labels
          </button>
        )}
        <button
          type="button"
          onClick={openAdd}
          className="flex min-h-[42px] items-center gap-2 rounded-xl bg-brand-gold px-4 py-2.5 text-xs font-extrabold text-brand-primary shadow-xs hover:bg-brand-gold-hover active:scale-95"
        >
          <PackagePlus className="h-4 w-4" />
          Add Inventory Item
        </button>
      </div>

      {/* Inventory Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3">Item</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3 text-right">Stock</th>
                {isAdminMode && (
                  <th className="px-4 py-3 text-right">Cost (COGS)</th>
                )}
                <th className="px-4 py-3 text-right">Selling Price</th>
                {isAdminMode && (
                  <th className="px-4 py-3 text-right text-brand-emerald-dark">
                    Unit Profit
                  </th>
                )}
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.length === 0 ? (
                <tr>
                  <td
                    colSpan={isAdminMode ? 7 : 5}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    No items found in this view.
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const cat = categories.find((c) => c.id === item.categoryId);
                  const isLow = item.stock <= item.lowStockThreshold;
                  const unitProfit = round2(item.sellingPrice - item.costPrice);

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          {item.imageDataUrl ? (
                            <img
                              src={item.imageDataUrl}
                              alt={item.name}
                              className="h-10 w-10 shrink-0 rounded-xl border border-slate-200 object-cover"
                            />
                          ) : (
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                              <ImageIcon className="h-4 w-4" />
                            </div>
                          )}
                          <div>
                            <div className="font-bold text-brand-primary">
                              {item.name}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              SKU: {item.sku}
                              {item.barcode ? ` · Barcode: ${item.barcode}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {cat && (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                            <span
                              className="flex h-4 w-4 items-center justify-center rounded-full text-white"
                              style={{ backgroundColor: cat.color }}
                            >
                              {renderCategoryIcon(cat.icon, 'h-2.5 w-2.5')}
                            </span>
                            {cat.name}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-bold ${
                            item.stock === 0
                              ? 'bg-red-100 text-red-700'
                              : isLow
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-50 text-brand-emerald-dark'
                          }`}
                        >
                          {isLow && <AlertTriangle className="h-3 w-3" />}
                          {item.stock}
                        </span>
                      </td>
                      {isAdminMode && (
                        <td className="px-4 py-3 text-right text-slate-600 tabular-nums">
                          {formatPHP(item.costPrice)}
                        </td>
                      )}
                      <td className="px-4 py-3 text-right font-bold text-brand-primary tabular-nums">
                        {formatPHP(item.sellingPrice)}
                      </td>
                      {isAdminMode && (
                        <td className="px-4 py-3 text-right font-bold text-brand-emerald-dark tabular-nums">
                          {formatPHP(unitProfit)}
                        </td>
                      )}
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {onPrintLabels && (
                            <button
                              type="button"
                              onClick={() => onPrintLabels(item)}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-brand-primary"
                              aria-label={`Print label for ${item.name}`}
                            >
                              <Printer className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-brand-primary"
                            aria-label={`Edit ${item.name}`}
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          {isAdminMode && (
                            <button
                              type="button"
                              onClick={() => handleDelete(item)}
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              aria-label={`Delete ${item.name}`}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Item Modal with Product Photo Capture */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="animate-fade-up max-h-[92vh] w-full max-w-md space-y-3.5 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-brand-primary">
                {editingItem ? 'Edit Inventory Item' : 'Add Inventory Item'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Camera / Product Photo Section */}
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
              {form.imageDataUrl ? (
                <img
                  src={form.imageDataUrl}
                  alt="Product preview"
                  className="h-16 w-16 shrink-0 rounded-xl border border-slate-200 object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white text-slate-400">
                  <ImageIcon className="h-6 w-6" />
                </div>
              )}
              <div className="flex flex-1 flex-wrap gap-2">
                <button
                  type="button"
                  disabled={capturingPhoto}
                  onClick={handleCapturePhoto}
                  className="flex items-center gap-1.5 rounded-xl bg-brand-primary px-3 py-2 text-xs font-bold text-white hover:bg-brand-secondary disabled:opacity-60"
                >
                  <Camera className="h-3.5 w-3.5 text-brand-gold" />
                  {capturingPhoto
                    ? 'Opening...'
                    : form.imageDataUrl
                      ? 'Retake Photo'
                      : 'Capture / Upload Photo'}
                </button>
                {form.imageDataUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({ ...prev, imageDataUrl: undefined }))
                    }
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 hover:text-red-600"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Item Name *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
              >
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Category
                </label>
                <select
                  value={form.categoryId}
                  onChange={(e) =>
                    setForm({ ...form, categoryId: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-primary"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-semibold text-slate-600">
                    SKU / Code
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setFormError(null);
                      setForm((prev) => ({
                        ...prev,
                        sku: generateUniqueSku(
                          [...getAllCodes(), prev.barcode].filter(Boolean)
                        ),
                      }));
                    }}
                    className="text-[11px] font-bold text-brand-primary hover:underline"
                  >
                    Auto-generate
                  </button>
                </div>
                <input
                  type="text"
                  value={form.sku}
                  onChange={(e) => {
                    setFormError(null);
                    setForm({ ...form, sku: e.target.value });
                  }}
                  placeholder="Auto-generated if blank"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Barcode (Optional)
              </label>
              <input
                type="text"
                value={form.barcode}
                onChange={(e) => {
                  setFormError(null);
                  setForm({ ...form, barcode: e.target.value });
                }}
                placeholder="Optional product barcode (EAN / UPC / Code-128)"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              {isAdminMode && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-brand-emerald-dark">
                    Cost Price (Admin Only)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={form.costPrice}
                    onChange={(e) =>
                      setForm({ ...form, costPrice: e.target.value })
                    }
                    className="w-full rounded-xl border border-emerald-200 bg-emerald-50/30 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-emerald-500"
                  />
                </div>
              )}
              <div className={isAdminMode ? '' : 'col-span-2'}>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Selling Price (₱) *
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={form.sellingPrice}
                  onChange={(e) =>
                    setForm({ ...form, sellingPrice: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-brand-primary"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Stock Quantity *
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={form.stock}
                  onChange={(e) => setForm({ ...form, stock: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-brand-primary"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Low-Stock Alert At
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={form.lowStockThreshold}
                  onChange={(e) =>
                    setForm({ ...form, lowStockThreshold: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-brand-primary"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-brand-gold px-5 py-2 text-xs font-extrabold text-brand-primary hover:bg-brand-gold-hover"
              >
                Save Item
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
