import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertTriangle,
  Boxes,
  ClipboardList,
  Lock,
  ShoppingBag,
  Store,
  TrendingUp,
} from 'lucide-react';
import { db } from '../../db/database';
import { useApp } from '../../context/AppContext';
import { formatPHP, round2 } from '../../utils/calculations';

export function StoreDashboard() {
  const { isAdminMode, setShowPinModal, setStoreTab } = useApp();
  const inventory = useLiveQuery(() => db.inventory.toArray(), [], []);
  const sales = useLiveQuery(() => db.sales.toArray(), [], []);
  const stockLogs = useLiveQuery(() => db.stockLogs.toArray(), [], []);

  const stats = useMemo(() => {
    const grossSales = round2(
      sales.reduce((s, sale) => s + (sale.totalRevenue || 0), 0)
    );
    const netProfit = round2(
      sales.reduce((s, sale) => s + (sale.netProfit || 0), 0)
    );
    const totalUnitsOut = stockLogs.reduce((s, l) => s + l.quantityOut, 0);
    const lowStock = inventory.filter((i) => i.stock <= i.lowStockThreshold);

    const byProduct = new Map<
      number,
      { name: string; sku: string; qtyOut: number; revenue: number; profit: number }
    >();
    for (const log of stockLogs) {
      const prev = byProduct.get(log.itemId) ?? {
        name: log.itemName,
        sku: log.sku,
        qtyOut: 0,
        revenue: 0,
        profit: 0,
      };
      byProduct.set(log.itemId, {
        ...prev,
        qtyOut: prev.qtyOut + log.quantityOut,
        revenue: round2(prev.revenue + log.revenue),
        profit: round2(prev.profit + log.netProfit),
      });
    }
    const topProducts = Array.from(byProduct.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    return { grossSales, netProfit, totalUnitsOut, lowStock, topProducts };
  }, [inventory, sales, stockLogs]);

  return (
    <div className="animate-fade-up space-y-5">
      <section className="rounded-2xl bg-gradient-to-r from-brand-primary to-brand-secondary p-5 text-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-brand-emerald">
              <Store className="h-3.5 w-3.5" />
              POS Store Dashboard
            </span>
            <h1 className="mt-1.5 text-xl font-extrabold">
              Retail Store, Inventory & Out Logs
            </h1>
            <p className="text-xs text-slate-300">
              Track direct sales, BNPL installments, product photos, and unit
              earnings
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setStoreTab('pos')}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-brand-gold px-4 py-2 text-xs font-extrabold text-brand-primary shadow-xs hover:bg-brand-gold-hover active:scale-95"
            >
              <ShoppingBag className="h-4 w-4" />
              Open POS
            </button>
            <button
              type="button"
              onClick={() => setStoreTab('logs')}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-white/20 active:scale-95"
            >
              <ClipboardList className="h-4 w-4" />
              Out Logs
            </button>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">
              Gross Store Sales
            </span>
            <ShoppingBag className="h-4 w-4 text-brand-primary" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-brand-primary tabular-nums">
            {formatPHP(stats.grossSales)}
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {stats.totalUnitsOut} total units moved out
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase">
              Active Catalog
            </span>
            <Boxes className="h-4 w-4 text-brand-primary" />
          </div>
          <p className="mt-2 text-2xl font-extrabold text-brand-primary tabular-nums">
            {inventory.length} Products
          </p>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {stats.lowStock.length} item(s) at or below alert level
          </p>
        </div>

        {isAdminMode ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-emerald-800 uppercase">
                Store Net Profit
              </span>
              <TrendingUp className="h-4 w-4 text-brand-emerald-dark" />
            </div>
            <p className="mt-2 text-2xl font-extrabold text-brand-emerald-dark tabular-nums">
              {formatPHP(stats.netProfit)}
            </p>
            <p className="mt-1 text-xs text-emerald-800/80">
              Revenue minus COGS across Direct + BNPL
            </p>
          </div>
        ) : (
          <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50 p-5">
            <p className="text-xs text-slate-500">
              COGS and Store Net Profit are hidden in Customer Safe Mode.
            </p>
            <button
              type="button"
              onClick={() => setShowPinModal(true)}
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-brand-primary hover:underline"
            >
              <Lock className="h-3.5 w-3.5 text-brand-gold" />
              Unlock Admin View
            </button>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-brand-primary">
              Top Moving Products
            </h2>
            <button
              type="button"
              onClick={() => setStoreTab('logs')}
              className="text-xs font-bold text-brand-primary hover:underline"
            >
              Full Out Logs
            </button>
          </div>
          {stats.topProducts.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">
              No outbound product activity logged yet.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {stats.topProducts.map((p) => (
                <li
                  key={p.sku}
                  className="flex items-center justify-between py-2.5 text-xs"
                >
                  <div>
                    <p className="font-bold text-brand-primary">{p.name}</p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {p.sku} · {p.qtyOut} units out
                    </p>
                  </div>
                  <div className="text-right tabular-nums">
                    <p className="font-bold text-brand-primary">
                      {formatPHP(p.revenue)}
                    </p>
                    {isAdminMode && (
                      <p className="text-[11px] font-bold text-brand-emerald-dark">
                        +{formatPHP(p.profit)} profit
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              <h2 className="text-sm font-bold text-brand-primary">
                Low-Stock Alerts
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setStoreTab('inventory')}
              className="text-xs font-bold text-brand-primary hover:underline"
            >
              Manage Stock
            </button>
          </div>
          {stats.lowStock.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">
              All items are stocked above alert thresholds.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100">
              {stats.lowStock.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between py-2.5 text-xs"
                >
                  <div>
                    <p className="font-bold text-brand-primary">{item.name}</p>
                    <p className="text-[11px] text-slate-500">
                      SKU: {item.sku} · Alert at {item.lowStockThreshold}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 font-bold tabular-nums ${
                      item.stock === 0
                        ? 'bg-red-100 text-red-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {item.stock} left
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
