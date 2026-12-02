import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDownRight,
  ClipboardList,
  PackageMinus,
  Search,
  TrendingUp,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { db, recordManualStockOut } from '../../db/database';
import type { InventoryItem, StockLogPaymentMethod } from '../../types';
import { formatPHP, round2 } from '../../utils/calculations';

const PAYMENT_FILTER_OPTIONS: ('all' | StockLogPaymentMethod)[] = [
  'all',
  'Cash',
  'MariBank',
  'GCash',
  'Maya',
  'BNPL Installment',
  'N/A',
];

export function InventoryLogsView({ items }: { items: InventoryItem[] }) {
  const { isAdminMode, showToast } = useApp();
  const stockLogs = useLiveQuery(
    () => db.stockLogs.orderBy('createdAt').reverse().toArray(),
    [],
    []
  );

  const [selectedItemId, setSelectedItemId] = useState<number | 'all'>('all');
  const [paymentFilter, setPaymentFilter] = useState<
    'all' | StockLogPaymentMethod
  >('all');
  const [search, setSearch] = useState('');

  const [manualOpen, setManualOpen] = useState(false);
  const [manualItemId, setManualItemId] = useState<number>(items[0]?.id ?? 0);
  const [manualQty, setManualQty] = useState('1');
  const [manualNotes, setManualNotes] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stockLogs.filter((log) => {
      if (selectedItemId !== 'all' && log.itemId !== selectedItemId) {
        return false;
      }
      if (paymentFilter !== 'all' && log.paymentMethod !== paymentFilter) {
        return false;
      }
      if (!q) return true;
      return (
        log.itemName.toLowerCase().includes(q) ||
        log.sku.toLowerCase().includes(q) ||
        log.referenceCode.toLowerCase().includes(q) ||
        log.notes.toLowerCase().includes(q)
      );
    });
  }, [stockLogs, selectedItemId, paymentFilter, search]);

  const totals = useMemo(() => {
    let unitsOut = 0;
    let revenue = 0;
    let profit = 0;
    for (const log of filteredLogs) {
      unitsOut += log.quantityOut;
      revenue = round2(revenue + log.revenue);
      profit = round2(profit + log.netProfit);
    }
    return { unitsOut, revenue, profit };
  }, [filteredLogs]);

  // Per-Product Earnings Leaderboard (across filtered payment mode or all)
  const productEarnings = useMemo(() => {
    const map = new Map<
      number,
      {
        itemId: number;
        itemName: string;
        sku: string;
        unitsOut: number;
        revenue: number;
        cogs: number;
        profit: number;
      }
    >();
    for (const log of stockLogs) {
      if (paymentFilter !== 'all' && log.paymentMethod !== paymentFilter) {
        continue;
      }
      const prev = map.get(log.itemId) ?? {
        itemId: log.itemId,
        itemName: log.itemName,
        sku: log.sku,
        unitsOut: 0,
        revenue: 0,
        cogs: 0,
        profit: 0,
      };
      map.set(log.itemId, {
        ...prev,
        unitsOut: prev.unitsOut + log.quantityOut,
        revenue: round2(prev.revenue + log.revenue),
        cogs: round2(prev.cogs + log.unitCost * log.quantityOut),
        profit: round2(prev.profit + log.netProfit),
      });
    }
    return Array.from(map.values()).sort((a, b) => b.revenue - a.revenue);
  }, [stockLogs, paymentFilter]);

  const handleOpenManualOut = () => {
    setManualError(null);
    const firstInStock = items.find((i) => i.stock > 0) ?? items[0];
    setManualItemId(firstInStock?.id ?? 0);
    setManualQty('1');
    setManualNotes('');
    setManualOpen(true);
  };

  const handleManualStockOut = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualError(null);
    const qty = Math.floor(Number(manualQty) || 0);
    try {
      const log = await recordManualStockOut(manualItemId, qty, manualNotes);
      setManualOpen(false);
      showToast(`Logged ${log.quantityOut}x ${log.itemName} stock-out`);
    } catch (err) {
      setManualError(
        err instanceof Error ? err.message : 'Unable to record stock-out.'
      );
    }
  };

  return (
    <div className="animate-fade-up space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-500 uppercase">
            Filtered Units Out
          </p>
          <p className="mt-1 text-xl font-extrabold text-brand-primary tabular-nums">
            {totals.unitsOut} units
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-500 uppercase">
            Filtered Gross Revenue
          </p>
          <p className="mt-1 text-xl font-extrabold text-brand-primary tabular-nums">
            {formatPHP(totals.revenue)}
          </p>
        </div>
        {isAdminMode && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-xs">
            <p className="text-[11px] font-semibold text-emerald-800 uppercase">
              Filtered Product Net Profit
            </p>
            <p className="mt-1 text-xl font-extrabold text-brand-emerald-dark tabular-nums">
              {formatPHP(totals.profit)}
            </p>
          </div>
        )}
      </div>

      {/* Filters & Manual Out Action */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by product"
            value={selectedItemId}
            onChange={(e) =>
              setSelectedItemId(
                e.target.value === 'all' ? 'all' : Number(e.target.value)
              )
            }
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-brand-primary outline-none focus:border-brand-primary"
          >
            <option value="all">All Products</option>
            {items.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name} ({item.sku})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by mode of payment"
            value={paymentFilter}
            onChange={(e) =>
              setPaymentFilter(e.target.value as 'all' | StockLogPaymentMethod)
            }
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-brand-primary outline-none focus:border-brand-primary"
          >
            {PAYMENT_FILTER_OPTIONS.map((pm) => (
              <option key={pm} value={pm}>
                {pm === 'all' ? 'All Payment Modes' : pm === 'N/A' ? 'Manual Out (N/A)' : pm}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          <div className="relative min-w-[180px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ref code or note..."
              className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-xs outline-none focus:border-brand-primary"
            />
          </div>

          <button
            type="button"
            onClick={handleOpenManualOut}
            disabled={items.length === 0}
            className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-brand-primary px-3.5 py-2 text-xs font-bold text-brand-gold hover:bg-brand-secondary disabled:opacity-50"
          >
            <PackageMinus className="h-3.5 w-3.5" />
            Manual Stock-Out
          </button>
        </div>
      </div>

      {/* Per-Product Earnings Leaderboard */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-brand-emerald-dark" />
            <h2 className="text-sm font-bold text-brand-primary">
              Per-Product Earnings Breakdown
            </h2>
          </div>
          {selectedItemId !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedItemId('all')}
              className="text-xs font-bold text-brand-primary hover:underline"
            >
              Show All Products
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Product</th>
                <th className="px-4 py-2.5 text-right">Units Out</th>
                <th className="px-4 py-2.5 text-right">Gross Revenue</th>
                {isAdminMode && (
                  <>
                    <th className="px-4 py-2.5 text-right">COGS</th>
                    <th className="px-4 py-2.5 text-right text-brand-emerald-dark">
                      Net Earned
                    </th>
                  </>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {productEarnings.length === 0 ? (
                <tr>
                  <td
                    colSpan={isAdminMode ? 5 : 3}
                    className="px-4 py-6 text-center text-slate-500"
                  >
                    No product outbound records yet.
                  </td>
                </tr>
              ) : (
                productEarnings.map((row) => {
                  const active = selectedItemId === row.itemId;
                  return (
                    <tr
                      key={row.itemId}
                      onClick={() =>
                        setSelectedItemId(active ? 'all' : row.itemId)
                      }
                      className={`cursor-pointer transition-colors hover:bg-slate-50 ${
                        active ? 'bg-amber-50/60' : ''
                      }`}
                    >
                      <td className="px-4 py-2.5">
                        <span className="font-bold text-brand-primary">
                          {row.itemName}
                        </span>
                        <span className="ml-2 text-[11px] text-slate-400">
                          {row.sku}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold tabular-nums">
                        {row.unitsOut}
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold text-brand-primary tabular-nums">
                        {formatPHP(row.revenue)}
                      </td>
                      {isAdminMode && (
                        <>
                          <td className="px-4 py-2.5 text-right text-slate-500 tabular-nums">
                            {formatPHP(row.cogs)}
                          </td>
                          <td className="px-4 py-2.5 text-right font-extrabold text-brand-emerald-dark tabular-nums">
                            {formatPHP(row.profit)}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Chronological Outbound Logs */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5">
          <ClipboardList className="h-4 w-4 text-brand-primary" />
          <h2 className="text-sm font-bold text-brand-primary">
            Outbound Stock Ledger ({filteredLogs.length})
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-2.5">Date / Ref</th>
                <th className="px-4 py-2.5">Product</th>
                <th className="px-4 py-2.5">Payment Mode</th>
                <th className="px-4 py-2.5 text-right">Qty Out</th>
                <th className="px-4 py-2.5 text-right">Revenue</th>
                {isAdminMode && (
                  <th className="px-4 py-2.5 text-right text-brand-emerald-dark">
                    Earned
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td
                    colSpan={isAdminMode ? 6 : 5}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    No outbound stock logs match the selected filters.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-2.5">
                      <div className="font-bold text-brand-primary">
                        {log.referenceCode}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {log.createdAt.slice(0, 10)} · {log.notes}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-800">
                        {log.itemName}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        SKU: {log.sku}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          log.reason === 'manual_out'
                            ? 'bg-red-50 text-red-700'
                            : log.reason === 'bnpl_sale'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-50 text-brand-emerald-dark'
                        }`}
                      >
                        <ArrowDownRight className="h-3 w-3" />
                        {log.paymentMethod}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold tabular-nums">
                      -{log.quantityOut}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-brand-primary tabular-nums">
                      {formatPHP(log.revenue)}
                    </td>
                    {isAdminMode && (
                      <td className="px-4 py-2.5 text-right font-extrabold text-brand-emerald-dark tabular-nums">
                        {formatPHP(log.netProfit)}
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Manual Stock-Out Modal */}
      {manualOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleManualStockOut}
            className="animate-fade-up w-full max-w-sm space-y-3.5 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-brand-primary">
                Record Manual Stock-Out
              </h3>
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Product
              </label>
              <select
                value={manualItemId}
                onChange={(e) => setManualItemId(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-brand-primary"
              >
                {items.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} (Stock: {i.stock})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Quantity Out *
              </label>
              <input
                type="number"
                min="1"
                required
                value={manualQty}
                onChange={(e) => setManualQty(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-brand-primary"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Reason / Notes
              </label>
              <input
                type="text"
                value={manualNotes}
                onChange={(e) => setManualNotes(e.target.value)}
                placeholder="e.g. Damaged packaging, store display"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-brand-primary"
              />
            </div>

            {manualError && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {manualError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setManualOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-brand-gold px-4 py-2 text-xs font-extrabold text-brand-primary hover:bg-brand-gold-hover"
              >
                Confirm Stock-Out
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
