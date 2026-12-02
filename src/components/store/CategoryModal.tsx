import { useState } from 'react';
import {
  Coffee,
  Headphones,
  Package,
  Plus,
  Shirt,
  ShoppingBag,
  Smartphone,
  Tag,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import { db } from '../../db/database';
import type { CategoryIconKey, StoreCategory } from '../../types';
import { useApp } from '../../context/AppContext';

export const CATEGORY_ICONS: {
  key: CategoryIconKey;
  label: string;
  icon: typeof Utensils;
}[] = [
  { key: 'utensils', label: 'Food', icon: Utensils },
  { key: 'shirt', label: 'Clothes', icon: Shirt },
  { key: 'smartphone', label: 'Devices', icon: Smartphone },
  { key: 'package', label: 'General', icon: Package },
  { key: 'shopping-bag', label: 'Retail', icon: ShoppingBag },
  { key: 'coffee', label: 'Beverage', icon: Coffee },
  { key: 'headphones', label: 'Gadgets', icon: Headphones },
  { key: 'tag', label: 'Tag', icon: Tag },
];

const COLOR_SWATCHES = [
  '#0F4C5C',
  '#FF6B35',
  '#10B981',
  '#F59E0B',
  '#6366F1',
  '#EC4899',
  '#0EA5E9',
  '#64748B',
];

export function renderCategoryIcon(
  key: CategoryIconKey,
  className = 'h-4 w-4'
) {
  const found = CATEGORY_ICONS.find((i) => i.key === key);
  const Icon = found ? found.icon : Package;
  return <Icon className={className} />;
}

export function CategoryModal({
  open,
  onClose,
  categories,
}: {
  open: boolean;
  onClose: () => void;
  categories: StoreCategory[];
}) {
  const { showToast } = useApp();
  const [name, setName] = useState('');
  const [icon, setIcon] = useState<CategoryIconKey>('tag');
  const [color, setColor] = useState('#0F4C5C');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const resetForm = () => {
    setName('');
    setIcon('tag');
    setColor('#0F4C5C');
    setEditingId(null);
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Category name is required.');
      return;
    }

    try {
      if (editingId !== null) {
        await db.categories.update(editingId, { name: trimmed, icon, color });
        showToast(`Updated category "${trimmed}"`);
      } else {
        await db.categories.add({ name: trimmed, icon, color });
        showToast(`Added category "${trimmed}"`);
      }
      resetForm();
    } catch {
      setError('A category with that name already exists.');
    }
  };

  const handleDelete = async (cat: StoreCategory) => {
    if (cat.id === undefined) return;
    const count = await db.inventory.where('categoryId').equals(cat.id).count();
    if (count > 0) {
      setError(
        `Cannot delete "${cat.name}" while ${count} item(s) belong to it.`
      );
      return;
    }
    await db.categories.delete(cat.id);
    showToast(`Deleted category "${cat.name}"`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Manage Store Categories"
    >
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-base font-bold text-slate-900">
            Manage Store Categories
          </h2>
          <button
            type="button"
            onClick={() => {
              resetForm();
              onClose();
            }}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              {editingId ? 'Edit Category Name' : 'New Category Name'}
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Beverages, Accessories"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand-primary"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Icon
            </label>
            <div className="grid grid-cols-4 gap-2">
              {CATEGORY_ICONS.map((entry) => {
                const Icon = entry.icon;
                const active = icon === entry.key;
                return (
                  <button
                    key={entry.key}
                    type="button"
                    onClick={() => setIcon(entry.key)}
                    className={`flex flex-col items-center gap-1 rounded-xl border py-2 text-[11px] font-semibold transition-colors ${
                      active
                        ? 'border-brand-primary bg-brand-primary/10 text-brand-primary'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{entry.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Color
            </label>
            <div className="flex flex-wrap gap-2">
              {COLOR_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  className={`h-7 w-7 rounded-full border-2 transition-transform ${
                    color === swatch
                      ? 'scale-110 border-slate-900'
                      : 'border-transparent'
                  }`}
                  style={{ backgroundColor: swatch }}
                  aria-label={`Color ${swatch}`}
                />
              ))}
            </div>
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {error}
            </p>
          )}

          <div className="flex gap-2">
            <button
              type="submit"
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent-coral px-4 py-2.5 text-xs font-bold text-white hover:bg-accent-coral-hover"
            >
              <Plus className="h-3.5 w-3.5" />
              {editingId ? 'Save Changes' : 'Add Category'}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600"
              >
                Cancel
              </button>
            )}
          </div>
        </form>

        <div className="mt-5 border-t border-slate-100 pt-4">
          <p className="mb-2 text-xs font-bold text-slate-500 uppercase">
            Existing Categories ({categories.length})
          </p>
          <ul className="divide-y divide-slate-100">
            {categories.map((cat) => (
              <li
                key={cat.id}
                className="flex items-center justify-between py-2"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="flex h-7 w-7 items-center justify-center rounded-lg text-white"
                    style={{ backgroundColor: cat.color }}
                  >
                    {renderCategoryIcon(cat.icon, 'h-3.5 w-3.5')}
                  </span>
                  <span className="text-sm font-semibold text-slate-800">
                    {cat.name}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(cat.id ?? null);
                      setName(cat.name);
                      setIcon(cat.icon);
                      setColor(cat.color);
                      setError(null);
                    }}
                    className="rounded-lg px-2 py-1 text-xs font-semibold text-brand-primary hover:bg-slate-100"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(cat)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    aria-label={`Delete ${cat.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
