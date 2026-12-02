import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Boxes, FolderCog, Search, ShoppingBag } from 'lucide-react';
import { db } from '../../db/database';
import { CategoryModal, renderCategoryIcon } from './CategoryModal';
import { InventoryManager } from './InventoryManager';
import { PosCheckout } from './PosCheckout';

export function StoreModule() {
  const categories = useLiveQuery(() => db.categories.toArray(), [], []);
  const inventory = useLiveQuery(() => db.inventory.toArray(), [], []);

  const [subTab, setSubTab] = useState<'pos' | 'inventory'>('pos');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | 'all'>(
    'all'
  );
  const [search, setSearch] = useState('');
  const [catModalOpen, setCatModalOpen] = useState(false);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inventory.filter((item) => {
      if (
        selectedCategoryId !== 'all' &&
        item.categoryId !== selectedCategoryId
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q)
      );
    });
  }, [inventory, selectedCategoryId, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-brand-primary">
            Mini-Store & Inventory
          </h1>
          <p className="text-xs text-slate-500">
            Categorized POS checkout with instant BNPL installment bridge
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCatModalOpen(true)}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-xs hover:bg-slate-50"
          >
            <FolderCog className="h-3.5 w-3.5" />
            Categories
          </button>

          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setSubTab('pos')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                subTab === 'pos'
                  ? 'bg-brand-primary text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              POS & Catalog
            </button>
            <button
              type="button"
              onClick={() => setSubTab('inventory')}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                subTab === 'inventory'
                  ? 'bg-brand-primary text-white'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Boxes className="h-3.5 w-3.5" />
              Inventory
            </button>
          </div>
        </div>
      </div>

      {/* Category Chips + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategoryId('all')}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
              selectedCategoryId === 'all'
                ? 'bg-brand-primary text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            All ({inventory.length})
          </button>
          {categories.map((cat) => {
            const active = selectedCategoryId === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id ?? 'all')}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                  active
                    ? 'bg-brand-primary text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {renderCategoryIcon(cat.icon, 'h-3.5 w-3.5')}
                <span>{cat.name}</span>
              </button>
            );
          })}
        </div>

        <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search item or SKU..."
            className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-xs outline-none focus:border-brand-primary"
          />
        </div>
      </div>

      {subTab === 'pos' ? (
        <PosCheckout items={filteredItems} categories={categories} />
      ) : (
        <InventoryManager items={filteredItems} categories={categories} />
      )}

      <CategoryModal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        categories={categories}
      />
    </div>
  );
}
