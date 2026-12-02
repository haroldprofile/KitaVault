import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Banknote,
  CreditCard,
  Minus,
  Plus,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { recordDirectSale } from '../../db/database';
import type {
  BnplLineItem,
  InventoryItem,
  PaymentMethod,
  StoreCategory,
} from '../../types';
import { formatPHP, round2 } from '../../utils/calculations';
import { renderCategoryIcon } from './CategoryModal';

const PAYMENT_METHODS: PaymentMethod[] = ['Cash', 'MariBank', 'GCash', 'Maya'];

export function PosCheckout({
  items,
  categories,
}: {
  items: InventoryItem[];
  categories: StoreCategory[];
}) {
  const {
    isAdminMode,
    setPendingBnplCart,
    openModule,
    setLoanTab,
    showToast,
  } = useApp();
  const [cart, setCart] = useState<Record<number, number>>({});
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [checkingOut, setCheckingOut] = useState(false);

  const cartLines = useMemo(() => {
    const lines: {
      item: InventoryItem;
      quantity: number;
      lineTotal: number;
      lineProfit: number;
    }[] = [];

    for (const [idStr, qty] of Object.entries(cart)) {
      if (qty <= 0) continue;
      const item = items.find((i) => i.id === Number(idStr));
      if (!item) continue;
      const clampedQty = Math.min(qty, item.stock);
      if (clampedQty <= 0) continue;
      const lineTotal = round2(item.sellingPrice * clampedQty);
      const lineProfit = round2(
        (item.sellingPrice - item.costPrice) * clampedQty
      );
      lines.push({ item, quantity: clampedQty, lineTotal, lineProfit });
    }
    return lines;
  }, [cart, items]);

  const cartTotal = useMemo(
    () => round2(cartLines.reduce((s, l) => s + l.lineTotal, 0)),
    [cartLines]
  );

  const cartProfit = useMemo(
    () => round2(cartLines.reduce((s, l) => s + l.lineProfit, 0)),
    [cartLines]
  );

  const addToCart = (item: InventoryItem) => {
    if (item.id === undefined || item.stock <= 0) return;
    setCart((prev) => {
      const current = prev[item.id!] || 0;
      if (current >= item.stock) return prev;
      return { ...prev, [item.id!]: current + 1 };
    });
  };

  const updateQty = (itemId: number, nextQty: number, maxStock: number) => {
    setCart((prev) => {
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return { ...prev, [itemId]: Math.min(nextQty, maxStock) };
    });
  };

  const handleDirectSale = async () => {
    if (cartLines.length === 0) return;
    setCheckingOut(true);
    try {
      const sale = await recordDirectSale(
        cartLines.map((l) => ({ itemId: l.item.id!, quantity: l.quantity })),
        paymentMethod
      );
      setCart({});
      showToast(
        `Sale ${sale.saleCode} recorded (${formatPHP(sale.totalRevenue)})`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Checkout failed');
    } finally {
      setCheckingOut(false);
    }
  };

  const handleConvertToBnpl = () => {
    if (cartLines.length === 0) return;
    const bnplItems: BnplLineItem[] = cartLines.map((l) => ({
      itemId: l.item.id!,
      name: l.item.name,
      sku: l.item.sku,
      quantity: l.quantity,
      unitCost: l.item.costPrice,
      unitPrice: l.item.sellingPrice,
    }));
    setPendingBnplCart({
      items: bnplItems,
      totalAmount: cartTotal,
    });
    setCart({});
    openModule('loan');
    setLoanTab('calc');
    showToast('Cart sent to Loan Calculator for BNPL installment');
  };

  return (
    <div className="animate-fade-up grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Product Grid */}
      <div className="lg:col-span-7 xl:col-span-8">
        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            No products match your search or category filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {items.map((item) => {
              const cat = categories.find((c) => c.id === item.categoryId);
              const inCartQty = item.id ? cart[item.id] || 0 : 0;
              const outOfStock = item.stock <= 0;
              const atMax = inCartQty >= item.stock;

              return (
                <div
                  key={item.id}
                  className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition-shadow hover:shadow-md"
                >
                  <div>
                    {item.imageDataUrl && (
                      <img
                        src={item.imageDataUrl}
                        alt={item.name}
                        className="mb-3 h-32 w-full rounded-xl border border-slate-100 object-cover"
                      />
                    )}

                    <div className="flex items-start justify-between gap-2">
                      {cat && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                          <span
                            className="flex h-3.5 w-3.5 items-center justify-center rounded-full text-white"
                            style={{ backgroundColor: cat.color }}
                          >
                            {renderCategoryIcon(cat.icon, 'h-2.5 w-2.5')}
                          </span>
                          {cat.name}
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                          outOfStock
                            ? 'bg-red-100 text-red-700'
                            : item.stock <= item.lowStockThreshold
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-50 text-brand-emerald-dark'
                        }`}
                      >
                        {outOfStock ? 'Out of stock' : `${item.stock} in stock`}
                      </span>
                    </div>

                    <h3 className="mt-2.5 text-sm font-bold text-brand-primary">
                      {item.name}
                    </h3>
                    <p className="text-[11px] text-slate-400">SKU: {item.sku}</p>
                  </div>

                  <div className="mt-4 flex items-end justify-between gap-2">
                    <div>
                      <p className="text-base font-extrabold text-brand-primary tabular-nums">
                        {formatPHP(item.sellingPrice)}
                      </p>
                      {isAdminMode && (
                        <p className="text-[11px] font-semibold text-brand-emerald-dark tabular-nums">
                          Cost: {formatPHP(item.costPrice)}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={outOfStock || atMax}
                      onClick={() => addToCart(item)}
                      className="flex min-h-[38px] items-center gap-1 rounded-xl bg-brand-primary px-3 py-2 text-xs font-bold text-brand-gold transition-colors hover:bg-brand-secondary active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-400"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {inCartQty > 0 ? `Add (${inCartQty})` : 'Add'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* POS Cart Panel */}
      <div className="lg:col-span-5 xl:col-span-4">
        <div className="sticky top-20 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-brand-primary" />
              <h2 className="text-sm font-bold text-brand-primary">POS Cart</h2>
            </div>
            {cartLines.length > 0 && (
              <button
                type="button"
                onClick={() => setCart({})}
                className="text-xs font-semibold text-slate-400 hover:text-red-600"
              >
                Clear
              </button>
            )}
          </div>

          {cartLines.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              Tap "+ Add" on any product to build a sale or BNPL installment.
            </p>
          ) : (
            <>
              <ul className="my-3 max-h-64 divide-y divide-slate-100 overflow-y-auto">
                {cartLines.map(({ item, quantity, lineTotal }) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 py-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold text-brand-primary">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {formatPHP(item.sellingPrice)} × {quantity}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          updateQty(item.id!, quantity - 1, item.stock)
                        }
                        className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-6 text-center font-bold tabular-nums">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateQty(item.id!, quantity + 1, item.stock)
                        }
                        disabled={quantity >= item.stock}
                        className="rounded-lg border border-slate-200 p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateQty(item.id!, 0, item.stock)}
                        className="ml-1 rounded-lg p-1 text-slate-400 hover:text-red-600"
                        aria-label="Remove item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <span className="w-20 text-right font-bold text-brand-primary tabular-nums">
                      {formatPHP(lineTotal)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="space-y-2 border-t border-slate-100 pt-3">
                <div className="flex justify-between text-sm">
                  <span className="font-semibold text-slate-600">Total</span>
                  <span className="text-lg font-extrabold text-brand-primary tabular-nums">
                    {formatPHP(cartTotal)}
                  </span>
                </div>
                {isAdminMode && (
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-brand-emerald-dark">
                      Est. Store Net Profit
                    </span>
                    <span className="font-bold text-brand-emerald-dark tabular-nums">
                      {formatPHP(cartProfit)}
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-4 space-y-2.5">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                    Direct Sale Payment Method
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as PaymentMethod)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-brand-primary"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  disabled={checkingOut}
                  onClick={handleDirectSale}
                  className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-brand-primary px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-brand-secondary active:scale-95 disabled:opacity-60"
                >
                  <Banknote className="h-4 w-4 text-brand-emerald" />
                  {checkingOut
                    ? 'Processing...'
                    : `Direct Sale (${paymentMethod})`}
                </button>

                <button
                  type="button"
                  onClick={handleConvertToBnpl}
                  className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-brand-gold px-4 py-2.5 text-xs font-extrabold text-brand-primary shadow-xs transition-colors hover:bg-brand-gold-hover active:scale-95"
                >
                  <CreditCard className="h-4 w-4" />
                  Convert to Installment Loan
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
