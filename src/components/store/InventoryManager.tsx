import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  PackagePlus,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db } from '../../db/database';
import type { InventoryItem, StoreCategory } from '../../types';
import { formatPHP, round2 } from '../../utils/calculations';
import { renderCategoryIcon } from './CategoryModal';

interface ItemFormState {
  name: string;
  categoryId: number;
  sku: string;
  costPrice: string;
  sellingPrice: string;
  stock: string;
  lowStockThreshold: string;
}

export function InventoryManager({
  items,
  categories,
}: {
  items: InventoryItem[];
  categories: StoreCategory[];
}) {
  const { isAdminMode, settings, showToast } = useApp();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [form, setForm] = useState<ItemFormState>({
    name: '',
    categoryId: categories[0]?.id ?? 1,
    sku: '',
    costPrice: '',
    sellingPrice: '',
    stock: '10',
    lowStockThreshold: String(settings.defaultLowStockThreshold),
  });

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
    setForm({
      name: '',
      categoryId: categories[0]?.id ?? 1,
      sku: `KV-${String(items.length + 1).padStart(3, '0')}`,
      costPrice: '0',
      sellingPrice: '',
      stock: '10',
      lowStockThreshold: String(settings.defaultLowStockThreshold),
    });
    setModalOpen(true);
  };

  const openEdit = (item: InventoryItem) => {
    setEditingItem(item);
    setForm({
      name: item.name,
      categoryId: item.categoryId,
      sku: item.sku,
      costPrice: String(item.costPrice),
      sellingPrice: String(item.sellingPrice),
      stock: String(item.stock),
      lowStockThreshold: String(item.lowStockThreshold),
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: form.name.trim(),
      categoryId: Number(form.categoryId) || categories[0]?.id || 1,
      sku: form.sku.trim() || 'SKU',
      costPrice: isAdminMode
        ? Math.max(0, round2(Number(form.costPrice) || 0))
        : (editingItem?.costPrice ?? 0),
      sellingPrice: Math.max(0, round2(Number(form.sellingPrice) || 0)),
      stock: Math.max(0, Math.floor(Number(form.stock) || 0)),
      lowStockThreshold: Math.max(
        0,
        Math.floor(Number(form.lowStockThreshold) || 0)
      ),
      updatedAt: new Date().toISOString(),
    };

    if (!payload.name) return;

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
    <div className="space-y-4">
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
              <p className="mt-1 text-lg font-extrabold text-emerald-700 tabular-nums">
                {formatPHP(valuation.potentialProfit)}
              </p>
            </div>
          </>
        )}
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={openAdd}
          className="flex items-center gap-2 rounded-xl bg-accent-coral px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-accent-coral-hover"
        >
          <PackagePlus className="h-4 w-4" />
          Add Inventory Item
        </button>
      </div>

      {/* Inventory Table / Cards */}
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
                  <th className="px-4 py-3 text-right text-emerald-700">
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
                        <div className="font-bold text-slate-900">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          SKU: {item.sku}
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
                                : 'bg-emerald-50 text-emerald-700'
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
                      <td className="px-4 py-3 text-right font-bold text-slate-900 tabular-nums">
                        {formatPHP(item.sellingPrice)}
                      </td>
                      {isAdminMode && (
                        <td className="px-4 py-3 text-right font-bold text-emerald-700 tabular-nums">
                          {formatPHP(unitProfit)}
                        </td>
                      )}
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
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

      {/* Add/Edit Item Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="w-full max-w-md space-y-3.5 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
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

            <div className="grid grid-cols-2 gap-3">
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
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  SKU / Code
                </label>
                <input
                  type="text"
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-primary"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {isAdminMode && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-emerald-700">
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
                className="rounded-xl bg-accent-coral px-5 py-2 text-xs font-bold text-white hover:bg-accent-coral-hover"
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
