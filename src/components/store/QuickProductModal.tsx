import { useEffect, useMemo, useRef, useState } from 'react';
import { Link2, PackagePlus, Search, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db } from '../../db/database';
import type { InventoryItem, StoreCategory } from '../../types';
import { generateUniqueSku, normalizeCode } from '../../utils/barcode';
import { formatPHP, round2 } from '../../utils/calculations';

type QuickMode = 'create' | 'assign';
type TargetField = 'barcode' | 'sku';

export function QuickProductModal({
  scannedCode,
  allItems,
  categories,
  onClose,
  onSaved,
}: {
  scannedCode: string | null;
  allItems: InventoryItem[];
  categories: StoreCategory[];
  onClose: () => void;
  onSaved: (item: InventoryItem, addToCart: boolean) => void;
}) {
  const { isAdminMode, settings, showToast } = useApp();
  const [mode, setMode] = useState<QuickMode>('create');
  const [addToCart, setAddToCart] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Quick-Create state
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState<number>(categories[0]?.id ?? 1);
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [costPrice, setCostPrice] = useState('0');
  const [stock, setStock] = useState('1');
  const [lowStockThreshold, setLowStockThreshold] = useState(
    String(settings.defaultLowStockThreshold)
  );

  // Assign-to-Existing state
  const [assignSearch, setAssignSearch] = useState('');
  const [selectedItemId, setSelectedItemId] = useState<number | null>(null);
  const [targetField, setTargetField] = useState<TargetField>('barcode');

  const initContextRef = useRef({
    allItems,
    categories,
    defaultLowStockThreshold: settings.defaultLowStockThreshold,
  });
  initContextRef.current = {
    allItems,
    categories,
    defaultLowStockThreshold: settings.defaultLowStockThreshold,
  };

  useEffect(() => {
    if (scannedCode === null) return;
    const {
      allItems: currentItems,
      categories: currentCats,
      defaultLowStockThreshold,
    } = initContextRef.current;
    const existingCodes = currentItems
      .flatMap((i) => [i.sku, i.barcode ?? ''])
      .filter(Boolean);
    setMode('create');
    setAddToCart(true);
    setError(null);
    setName('');
    setCategoryId(currentCats[0]?.id ?? 1);
    setBarcode(scannedCode);
    setSku(generateUniqueSku([...existingCodes, scannedCode]));
    setSellingPrice('');
    setCostPrice('0');
    setStock('1');
    setLowStockThreshold(String(defaultLowStockThreshold));
    setAssignSearch('');
    setSelectedItemId(currentItems[0]?.id ?? null);
    setTargetField('barcode');
  }, [scannedCode]);

  const filteredExisting = useMemo(() => {
    const q = assignSearch.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        (i.barcode?.toLowerCase().includes(q) ?? false)
    );
  }, [allItems, assignSearch]);

  if (scannedCode === null) return null;

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Product name is required.');
      return;
    }

    const trimmedBarcode = barcode.trim();
    const normBarcode = normalizeCode(trimmedBarcode);
    const rawNormSku = normalizeCode(sku);

    const existingSet = new Set(
      allItems
        .flatMap((i) => [normalizeCode(i.sku), normalizeCode(i.barcode ?? '')])
        .filter(Boolean)
    );

    if (rawNormSku && rawNormSku !== 'SKU' && existingSet.has(rawNormSku)) {
      setError('SKU already exists on another inventory item.');
      return;
    }
    if (normBarcode && existingSet.has(normBarcode)) {
      setError('Barcode already exists on another inventory item.');
      return;
    }

    const finalSku =
      rawNormSku && rawNormSku !== 'SKU'
        ? sku.trim()
        : generateUniqueSku(
            normBarcode ? [...existingSet, normBarcode] : existingSet
          );

    const nowIso = new Date().toISOString();
    const payload: Omit<InventoryItem, 'id'> = {
      name: trimmedName,
      categoryId: Number(categoryId) || categories[0]?.id || 1,
      sku: finalSku,
      barcode: trimmedBarcode || undefined,
      costPrice: isAdminMode
        ? Math.max(0, round2(Number(costPrice) || 0))
        : 0,
      sellingPrice: Math.max(0, round2(Number(sellingPrice) || 0)),
      stock: Math.max(0, Math.floor(Number(stock) || 0)),
      lowStockThreshold: Math.max(0, Math.floor(Number(lowStockThreshold) || 0)),
      updatedAt: nowIso,
    };

    setSaving(true);
    try {
      const id = Number(await db.inventory.add(payload));
      const saved: InventoryItem = { ...payload, id };
      showToast(`Created "${saved.name}"`);
      onSaved(saved, addToCart);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (allItems.length === 0) {
      setError('No existing inventory items available.');
      return;
    }

    const targetItem = allItems.find((i) => i.id === selectedItemId);
    if (!targetItem || targetItem.id === undefined) {
      setError('Please select a product to assign this code to.');
      return;
    }

    const trimmedCode = scannedCode.trim();
    const normCode = normalizeCode(trimmedCode);
    if (!normCode) {
      setError('Scanned code is empty.');
      return;
    }

    const otherCodeSet = new Set(
      allItems
        .filter((i) => i.id !== targetItem.id)
        .flatMap((i) => [normalizeCode(i.sku), normalizeCode(i.barcode ?? '')])
        .filter(Boolean)
    );
    if (otherCodeSet.has(normCode)) {
      setError(`Code "${trimmedCode}" is already used by another product.`);
      return;
    }

    const nowIso = new Date().toISOString();
    const updates: Partial<InventoryItem> =
      targetField === 'barcode'
        ? { barcode: trimmedCode, updatedAt: nowIso }
        : { sku: trimmedCode, updatedAt: nowIso };

    setSaving(true);
    try {
      await db.inventory.update(targetItem.id, updates);
      const updatedItem: InventoryItem = { ...targetItem, ...updates };
      showToast(
        `Assigned ${targetField.toUpperCase()} "${trimmedCode}" to "${updatedItem.name}"`
      );
      onSaved(updatedItem, addToCart);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Unknown Scanned Code"
    >
      <div className="animate-fade-up max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-base font-bold text-brand-primary">
              Unknown Code Scanned
            </h2>
            <p className="text-xs text-slate-500">
              Code:{' '}
              <span className="font-mono font-bold text-brand-primary">
                {scannedCode}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('create');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors ${
              mode === 'create'
                ? 'bg-white text-brand-primary shadow-xs'
                : 'text-slate-600 hover:text-brand-primary'
            }`}
          >
            <PackagePlus className="h-3.5 w-3.5" />
            Quick Create
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('assign');
              setError(null);
            }}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition-colors ${
              mode === 'assign'
                ? 'bg-white text-brand-primary shadow-xs'
                : 'text-slate-600 hover:text-brand-primary'
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            Assign to Existing
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
          >
            {error}
          </div>
        )}

        {mode === 'create' ? (
          <form onSubmit={handleCreateSubmit} className="mt-3 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Product Name *
              </label>
              <input
                type="text"
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Bottled Water 500ml"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Category
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(Number(e.target.value))}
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
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Barcode
                </label>
                <input
                  type="text"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-600">
                  SKU (Auto-generated if blank)
                </label>
                <button
                  type="button"
                  onClick={() => setSku(scannedCode)}
                  className="text-[11px] font-bold text-brand-primary hover:underline"
                >
                  Use scanned code as SKU
                </button>
              </div>
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-primary"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              {isAdminMode && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-brand-emerald-dark">
                    Cost Price (Admin)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={costPrice}
                    onChange={(e) => setCostPrice(e.target.value)}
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
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-brand-primary"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Stock *
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-brand-primary"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Low-Stock Alert
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={lowStockThreshold}
                  onChange={(e) => setLowStockThreshold(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-brand-primary"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 pt-1 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={addToCart}
                onChange={(e) => setAddToCart(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-brand-primary"
              />
              Add to cart after saving
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-brand-gold px-5 py-2 text-xs font-extrabold text-brand-primary hover:bg-brand-gold-hover disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Create & Save'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleAssignSubmit} className="mt-3 space-y-3">
            {allItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center text-xs text-slate-500">
                No existing products in inventory yet. Use Quick Create to add
                this item.
              </div>
            ) : (
              <>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={assignSearch}
                    onChange={(e) => setAssignSearch(e.target.value)}
                    placeholder="Search existing product..."
                    className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-8 text-xs outline-none focus:border-brand-primary"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Assign scanned code to field:
                  </label>
                  <div className="flex gap-3">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <input
                        type="radio"
                        name="targetField"
                        checked={targetField === 'barcode'}
                        onChange={() => setTargetField('barcode')}
                      />
                      Barcode (Recommended)
                    </label>
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <input
                        type="radio"
                        name="targetField"
                        checked={targetField === 'sku'}
                        onChange={() => setTargetField('sku')}
                      />
                      SKU
                    </label>
                  </div>
                </div>

                <div className="max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                  {filteredExisting.length === 0 ? (
                    <p className="p-4 text-center text-xs text-slate-400">
                      No matching products found.
                    </p>
                  ) : (
                    filteredExisting.map((item) => {
                      const selected = item.id === selectedItemId;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedItemId(item.id ?? null)}
                          className={`flex w-full items-center justify-between px-3 py-2.5 text-left text-xs transition-colors ${
                            selected
                              ? 'bg-brand-primary/10 font-bold text-brand-primary'
                              : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0 flex-1 pr-2">
                            <p className="truncate font-semibold text-slate-800">
                              {item.name}
                            </p>
                            <p className="text-[11px] text-slate-400">
                              SKU: {item.sku}
                              {item.barcode ? ` · Barcode: ${item.barcode}` : ''}
                            </p>
                          </div>
                          <span className="shrink-0 font-bold text-brand-primary tabular-nums">
                            {formatPHP(item.sellingPrice)}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>

                <label className="flex items-center gap-2 pt-1 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={addToCart}
                    onChange={(e) => setAddToCart(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-brand-primary"
                  />
                  Add to cart after saving
                </label>
              </>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              {allItems.length > 0 && (
                <button
                  type="submit"
                  disabled={saving || selectedItemId === null}
                  className="rounded-xl bg-brand-gold px-5 py-2 text-xs font-extrabold text-brand-primary hover:bg-brand-gold-hover disabled:opacity-60"
                >
                  {saving ? 'Assigning...' : 'Assign & Save'}
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
