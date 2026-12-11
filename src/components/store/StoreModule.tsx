import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  Boxes,
  ClipboardList,
  FolderCog,
  LayoutDashboard,
  Printer,
  Search,
  ShoppingBag,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db } from '../../db/database';
import type { InventoryItem } from '../../types';
import { CategoryModal, renderCategoryIcon } from './CategoryModal';
import { InventoryLogsView } from './InventoryLogsView';
import { InventoryManager } from './InventoryManager';
import { PosCheckout } from './PosCheckout';
import { StickerPrintModal } from './StickerPrintModal';
import { StoreDashboard } from './StoreDashboard';

export function StoreModule() {
  const { storeTab, setStoreTab } = useApp();
  const categories = useLiveQuery(() => db.categories.toArray(), [], []);
  const inventory = useLiveQuery(() => db.inventory.toArray(), [], []);

  const [selectedCategoryId, setSelectedCategoryId] = useState<number | 'all'>(
    'all'
  );
  const [search, setSearch] = useState('');
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [stickerModalOpen, setStickerModalOpen] = useState(false);
  const [stickerInitialItemId, setStickerInitialItemId] = useState<
    number | undefined
  >(undefined);

  const openStickerModal = (item?: InventoryItem) => {
    setStickerInitialItemId(item?.id);
    setStickerModalOpen(true);
  };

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
        item.sku.toLowerCase().includes(q) ||
        (item.barcode?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [inventory, selectedCategoryId, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-brand-primary">
            POS Mini-Store Workspace
          </h1>
          <p className="text-xs text-slate-500">
            Store dashboard, POS checkout, photo inventory, and outbound stock
            logs
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openStickerModal()}
            aria-label="Print Sticker Labels"
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-brand-primary shadow-xs hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Labels
          </button>
          <button
            type="button"
            onClick={() => setCatModalOpen(true)}
            className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-brand-primary shadow-xs hover:bg-slate-50"
          >
            <FolderCog className="h-3.5 w-3.5" />
            Categories
          </button>

          <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setStoreTab('dashboard')}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                storeTab === 'dashboard'
                  ? 'bg-brand-primary text-brand-gold'
                  : 'text-slate-600 hover:text-brand-primary'
              }`}
            >
              <LayoutDashboard className="h-3.5 w-3.5" />
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => setStoreTab('pos')}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                storeTab === 'pos'
                  ? 'bg-brand-primary text-brand-gold'
                  : 'text-slate-600 hover:text-brand-primary'
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              POS
            </button>
            <button
              type="button"
              onClick={() => setStoreTab('inventory')}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                storeTab === 'inventory'
                  ? 'bg-brand-primary text-brand-gold'
                  : 'text-slate-600 hover:text-brand-primary'
              }`}
            >
              <Boxes className="h-3.5 w-3.5" />
              Inventory
            </button>
            <button
              type="button"
              onClick={() => setStoreTab('logs')}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                storeTab === 'logs'
                  ? 'bg-brand-primary text-brand-gold'
                  : 'text-slate-600 hover:text-brand-primary'
              }`}
            >
              <ClipboardList className="h-3.5 w-3.5" />
              Out Logs
            </button>
          </div>
        </div>
      </div>

      {(storeTab === 'pos' || storeTab === 'inventory') && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedCategoryId('all')}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors ${
                selectedCategoryId === 'all'
                  ? 'bg-brand-primary text-brand-gold'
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
                      ? 'bg-brand-primary text-brand-gold'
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
              placeholder="Search item, SKU, or barcode..."
              className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-xs outline-none focus:border-brand-primary"
            />
          </div>
        </div>
      )}

      {storeTab === 'dashboard' && <StoreDashboard />}
      {storeTab === 'pos' && (
        <PosCheckout
          items={filteredItems}
          allItems={inventory}
          categories={categories}
        />
      )}
      {storeTab === 'inventory' && (
        <InventoryManager
          items={filteredItems}
          allItems={inventory}
          categories={categories}
          onPrintLabels={openStickerModal}
        />
      )}
      {storeTab === 'logs' && <InventoryLogsView items={inventory} />}

      <CategoryModal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        categories={categories}
      />

      <StickerPrintModal
        open={stickerModalOpen}
        onClose={() => setStickerModalOpen(false)}
        items={inventory}
        initialItemId={stickerInitialItemId}
      />
    </div>
  );
}
