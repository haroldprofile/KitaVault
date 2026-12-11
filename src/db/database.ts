import Dexie, { type EntityTable } from 'dexie';
import type {
  AppSettings,
  BnplLineItem,
  ExpenseRecord,
  ExternalLoan,
  ExternalPaymentRecord,
  InterestType,
  InventoryItem,
  Loan,
  PaymentMethod,
  PersonalNote,
  ProcessingFeeType,
  SaleLineItem,
  SaleRecord,
  StockLogRecord,
  StoreCategory,
} from '../types';
import {
  addMonthsToIsoDate,
  calculateLoan,
  round2,
  toLocalIsoDate,
} from '../utils/calculations';
import { loadSettings, saveSettings } from '../utils/settings';
import { generateUniqueSku, normalizeCode } from '../utils/barcode';

export class KitaVaultDB extends Dexie {
  loans!: EntityTable<Loan, 'id'>;
  categories!: EntityTable<StoreCategory, 'id'>;
  inventory!: EntityTable<InventoryItem, 'id'>;
  sales!: EntityTable<SaleRecord, 'id'>;
  expenses!: EntityTable<ExpenseRecord, 'id'>;
  stockLogs!: EntityTable<StockLogRecord, 'id'>;
  externalLoans!: EntityTable<ExternalLoan, 'id'>;
  personalNotes!: EntityTable<PersonalNote, 'id'>;

  constructor(name = 'KitaVaultDB') {
    super(name);
    this.version(1).stores({
      loans: '++id, loanCode, status, createdAt, customerName',
      categories: '++id, &name',
      inventory: '++id, categoryId, sku, name',
      sales: '++id, createdAt, paymentType',
      expenses: '++id, date, category, scope',
    });
    this.version(2).stores({
      loans: '++id, loanCode, status, createdAt, customerName',
      categories: '++id, &name',
      inventory: '++id, categoryId, sku, name',
      sales: '++id, createdAt, paymentType',
      expenses: '++id, date, category, scope',
      stockLogs: '++id, itemId, reason, paymentMethod, createdAt',
    });
    this.version(3).stores({
      loans: '++id, loanCode, status, createdAt, customerName',
      categories: '++id, &name',
      inventory: '++id, categoryId, sku, name',
      sales: '++id, createdAt, paymentType',
      expenses: '++id, date, category, scope',
      stockLogs: '++id, itemId, reason, paymentMethod, createdAt',
      externalLoans: '++id, lenderName, status, nextDueDate, createdAt',
      personalNotes: '++id, pinned, updatedAt',
    });
    this.version(4).stores({
      loans: '++id, loanCode, status, createdAt, customerName',
      categories: '++id, &name',
      inventory: '++id, categoryId, sku, barcode, name',
      sales: '++id, createdAt, paymentType',
      expenses: '++id, date, category, scope',
      stockLogs: '++id, itemId, reason, paymentMethod, createdAt',
      externalLoans: '++id, lenderName, status, nextDueDate, createdAt',
      personalNotes: '++id, pinned, updatedAt',
    });
  }
}

export const db = new KitaVaultDB();

const SAMPLES_CLEARED_KEY = 'kitavault_samples_cleared_v1';

function addDaysToIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return toLocalIsoDate(new Date(y, m - 1, d + days));
}

async function seedMyPaymentsSamples(): Promise<void> {
  const today = toLocalIsoDate();
  const soonDue = addDaysToIso(today, 2);
  const lastMonth = addMonthsToIsoDate(today, -1);
  const nowIso = new Date().toISOString();

  await db.externalLoans.add({
    lenderName: 'GLoan',
    accountRef: 'GL-2026-8814',
    trackingMode: 'installment',
    totalDue: 9000,
    monthlyAmount: 3000,
    totalInstallments: 3,
    nextDueDate: soonDue,
    notes: 'Working capital bridge — 3-month installment',
    status: 'active',
    payments: [
      {
        id: 'ep-sample-1',
        amount: 3000,
        paidDate: lastMonth,
        paymentMethod: 'GCash',
        referenceNo: 'GC-9041283',
        installmentNumber: 1,
        notes: '1st monthly installment paid via GCash app',
        createdAt: nowIso,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
    isSample: true,
  });

  await db.personalNotes.add({
    title: 'Monthly Lending Apps Checklist',
    content:
      '• Check GLoan & SLoan due dates every Monday\n• Screenshot & upload payment receipt immediately after paying\n• Keep GCash / MariBank buffer ready 2 days before due date',
    category: 'Lending',
    pinned: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    isSample: true,
  });
}

export const DEFAULT_STORE_CATEGORIES: StoreCategory[] = [
  { name: 'Food', icon: 'utensils', color: '#F59E0B' },
  { name: 'Clothes', icon: 'shirt', color: '#0B1F44' },
  { name: 'Devices', icon: 'smartphone', color: '#059669' },
  { name: 'General', icon: 'package', color: '#64748B' },
];

export async function ensureDefaultCategories(): Promise<StoreCategory[]> {
  const existing = await db.categories.toArray();
  if (existing.length > 0) return existing;
  await db.categories.bulkPut(DEFAULT_STORE_CATEGORIES).catch(() => {
    // Ignore unique index race; read back below
  });
  return db.categories.toArray();
}

let activeInitPromise: Promise<void> | null = null;

export function initializeDatabase(): Promise<void> {
  if (activeInitPromise) return activeInitPromise;
  activeInitPromise = runInitializeDatabase().finally(() => {
    activeInitPromise = null;
  });
  return activeInitPromise;
}

async function runInitializeDatabase(): Promise<void> {
  await ensureDefaultCategories();

  // Backfill stockLogs once for existing v1 users upgrading to v2+
  const logCount = await db.stockLogs.count();
  if (logCount === 0) {
    const existingSales = await db.sales.toArray();
    if (existingSales.length > 0) {
      const backfilled: StockLogRecord[] = [];
      for (const s of existingSales) {
        for (const item of s.items) {
          backfilled.push({
            itemId: item.itemId,
            itemName: item.name,
            sku: item.sku,
            quantityOut: item.quantity,
            reason: s.paymentType === 'bnpl' ? 'bnpl_sale' : 'direct_sale',
            paymentMethod:
              s.paymentType === 'bnpl'
                ? 'BNPL Installment'
                : (s.paymentMethod as PaymentMethod),
            unitCost: item.unitCost,
            unitPrice: item.unitPrice,
            revenue: item.lineTotal,
            netProfit: item.lineProfit,
            referenceCode: s.saleCode,
            notes:
              s.paymentType === 'bnpl' ? 'Store BNPL Sale' : 'Direct POS Sale',
            createdAt: s.createdAt,
            isSample: s.isSample,
          });
        }
      }
      if (backfilled.length > 0) {
        await db.stockLogs.bulkAdd(backfilled);
      }
    }
  }

  if ((await db.inventory.count()) > 0) {
    await ensureInventoryCodes();
  }
}

export async function ensureInventoryCodes(): Promise<number> {
  return db.transaction('rw', db.inventory, async () => {
    const items = await db.inventory.toArray();
    const usedCodes: string[] = [];
    for (const item of items) {
      const normSku = normalizeCode(item.sku ?? '');
      if (normSku && normSku !== 'SKU') usedCodes.push(normSku);
      if (item.barcode?.trim()) usedCodes.push(item.barcode);
    }

    let updated = 0;
    const nowIso = new Date().toISOString();
    for (const item of items) {
      if (item.id === undefined) continue;
      const normSku = normalizeCode(item.sku ?? '');
      if (normSku && normSku !== 'SKU') continue;

      const sku = generateUniqueSku(usedCodes);
      usedCodes.push(sku);
      await db.inventory.update(item.id, { sku, updatedAt: nowIso });
      updated += 1;
    }
    return updated;
  });
}

async function deleteSampleRecords(): Promise<void> {
  await db.loans.filter((l) => l.isSample === true).delete();
  await db.inventory.filter((i) => i.isSample === true).delete();
  await db.sales.filter((s) => s.isSample === true).delete();
  await db.expenses.filter((e) => e.isSample === true).delete();
  await db.stockLogs.filter((log) => log.isSample === true).delete();
  await db.externalLoans.filter((el) => el.isSample === true).delete();
  await db.personalNotes.filter((n) => n.isSample === true).delete();
}

export async function loadSampleData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.loans,
      db.categories,
      db.inventory,
      db.sales,
      db.expenses,
      db.stockLogs,
      db.externalLoans,
      db.personalNotes,
    ],
    async () => {
      await deleteSampleRecords();
      const categories = await ensureDefaultCategories();

      const catId = (name: string) =>
        categories.find((c) => c.name === name)?.id ?? categories[0]?.id ?? 1;

      const today = toLocalIsoDate();
      const lastMonth = addMonthsToIsoDate(today, -1);
      const nowIso = new Date().toISOString();

      // 6 categorized store items across Food, Clothes, Devices (including 1 low-stock item)
      const itemIds = await db.inventory.bulkAdd(
        [
          {
            name: 'Specialty Brewed Coffee Pack (250g)',
            categoryId: catId('Food'),
            sku: 'FD-COF-01',
            costPrice: 180,
            sellingPrice: 280,
            stock: 18,
            lowStockThreshold: 5,
            updatedAt: nowIso,
            isSample: true,
          },
          {
            name: 'Artisan Chili Garlic Jar',
            categoryId: catId('Food'),
            sku: 'FD-CHG-02',
            costPrice: 95,
            sellingPrice: 155,
            stock: 3, // Low-stock alert sample
            lowStockThreshold: 5,
            updatedAt: nowIso,
            isSample: true,
          },
          {
            name: 'Essential Cotton Oversized Tee',
            categoryId: catId('Clothes'),
            sku: 'CL-TEE-01',
            costPrice: 220,
            sellingPrice: 399,
            stock: 14,
            lowStockThreshold: 4,
            updatedAt: nowIso,
            isSample: true,
          },
          {
            name: 'Water-Resistant Everyday Sling Bag',
            categoryId: catId('Clothes'),
            sku: 'CL-BAG-02',
            costPrice: 380,
            sellingPrice: 650,
            stock: 9,
            lowStockThreshold: 3,
            updatedAt: nowIso,
            isSample: true,
          },
          {
            name: 'Redmi A3 Smartphone (64GB)',
            categoryId: catId('Devices'),
            sku: 'DV-PHN-01',
            costPrice: 3800,
            sellingPrice: 4500,
            stock: 4,
            lowStockThreshold: 2,
            updatedAt: nowIso,
            isSample: true,
          },
          {
            name: '20,000mAh Fast Power Bank',
            categoryId: catId('Devices'),
            sku: 'DV-PWB-02',
            costPrice: 620,
            sellingPrice: 990,
            stock: 11,
            lowStockThreshold: 4,
            updatedAt: nowIso,
            isSample: true,
          },
        ],
        { allKeys: true }
      );

      const coffeeId = Number(itemIds[0]);
      const phoneId = Number(itemIds[4]);
      const powerBankId = Number(itemIds[5]);

      // Sample direct store sale
      await db.sales.add({
        saleCode: 'SL-2026-001',
        items: [
          {
            itemId: coffeeId,
            name: 'Specialty Brewed Coffee Pack (250g)',
            sku: 'FD-COF-01',
            quantity: 2,
            unitCost: 180,
            unitPrice: 280,
            lineTotal: 560,
            lineProfit: 200,
          },
        ],
        totalRevenue: 560,
        totalCogs: 360,
        netProfit: 200,
        paymentType: 'direct',
        paymentMethod: 'GCash',
        createdAt: nowIso,
        isSample: true,
      });

      // Sample Loan 1: Maria Santos (Flat Add-on 6 mos, 1st installment paid)
      const loan1Calc = calculateLoan({
        principal: 20000,
        months: 6,
        baseRate: 3,
        markupRate: 3,
        interestType: 'flat',
        processingFeeType: 'percent',
        processingFeeValue: 2,
        docStampTax: 0,
        disbursementDate: lastMonth,
      });
      loan1Calc.installments[0].paid = true;
      loan1Calc.installments[0].paidDate = today;
      loan1Calc.installments[0].paymentMethod = 'MariBank';

      await db.loans.add({
        loanCode: 'KV-2026-001',
        customerName: 'Maria Santos',
        contactNumber: '0917-555-0142',
        customerEmail: 'maria.santos@example.com',
        notes: 'Sari-sari store working capital expansion',
        disbursementMethod: 'MariBank',
        disbursementDate: lastMonth,
        ...loan1Calc,
        interestType: 'flat',
        processingFeeType: 'percent',
        processingFeeValue: 2,
        status: 'active',
        source: 'cash',
        createdAt: nowIso,
        isSample: true,
      });

      // Sample Loan 2: Juan Dela Cruz (BNPL Device bundle, 3 mos diminishing)
      const bnplItems: BnplLineItem[] = [
        {
          itemId: phoneId,
          name: 'Redmi A3 Smartphone (64GB)',
          sku: 'DV-PHN-01',
          quantity: 1,
          unitCost: 3800,
          unitPrice: 4500,
        },
        {
          itemId: powerBankId,
          name: '20,000mAh Fast Power Bank',
          sku: 'DV-PWB-02',
          quantity: 1,
          unitCost: 620,
          unitPrice: 990,
        },
      ];
      const bnplSaleId = await db.sales.add({
        saleCode: 'SL-2026-002',
        items: bnplItems.map((b) => ({
          ...b,
          lineTotal: round2(b.unitPrice * b.quantity),
          lineProfit: round2((b.unitPrice - b.unitCost) * b.quantity),
        })),
        totalRevenue: 5490,
        totalCogs: 4420,
        netProfit: 1070,
        paymentType: 'bnpl',
        paymentMethod: 'Installment',
        createdAt: nowIso,
        isSample: true,
      });

      const loan2Calc = calculateLoan({
        principal: 5490,
        months: 3,
        baseRate: 3,
        markupRate: 3,
        interestType: 'diminishing',
        processingFeeType: 'fixed',
        processingFeeValue: 0,
        docStampTax: 0,
        disbursementDate: today,
      });

      const loan2Id = await db.loans.add({
        loanCode: 'KV-2026-002',
        customerName: 'Juan Dela Cruz',
        contactNumber: '0998-555-0891',
        customerEmail: 'juan.delacruz@example.com',
        notes: 'Device BNPL bundle',
        disbursementMethod: 'Cash',
        disbursementDate: today,
        ...loan2Calc,
        interestType: 'diminishing',
        processingFeeType: 'fixed',
        processingFeeValue: 0,
        status: 'active',
        source: 'bnpl',
        bnplSaleId: Number(bnplSaleId),
        bnplItems,
        createdAt: nowIso,
        isSample: true,
      });

      await db.sales.update(Number(bnplSaleId), { loanId: Number(loan2Id) });

      // Sample outbound stock logs matching sample sales
      await db.stockLogs.bulkAdd([
        {
          itemId: coffeeId,
          itemName: 'Specialty Brewed Coffee Pack (250g)',
          sku: 'FD-COF-01',
          quantityOut: 2,
          reason: 'direct_sale',
          paymentMethod: 'GCash',
          unitCost: 180,
          unitPrice: 280,
          revenue: 560,
          netProfit: 200,
          referenceCode: 'SL-2026-001',
          notes: 'Direct POS Sale',
          createdAt: nowIso,
          isSample: true,
        },
        {
          itemId: phoneId,
          itemName: 'Redmi A3 Smartphone (64GB)',
          sku: 'DV-PHN-01',
          quantityOut: 1,
          reason: 'bnpl_sale',
          paymentMethod: 'BNPL Installment',
          unitCost: 3800,
          unitPrice: 4500,
          revenue: 4500,
          netProfit: 700,
          referenceCode: 'KV-2026-002',
          notes: 'BNPL Installment for Juan Dela Cruz',
          createdAt: nowIso,
          isSample: true,
        },
        {
          itemId: powerBankId,
          itemName: '20,000mAh Fast Power Bank',
          sku: 'DV-PWB-02',
          quantityOut: 1,
          reason: 'bnpl_sale',
          paymentMethod: 'BNPL Installment',
          unitCost: 620,
          unitPrice: 990,
          revenue: 990,
          netProfit: 370,
          referenceCode: 'KV-2026-002',
          notes: 'BNPL Installment for Juan Dela Cruz',
          createdAt: nowIso,
          isSample: true,
        },
      ]);

      // Sample weekly/monthly expenses
      await db.expenses.bulkAdd([
        {
          amount: 1450,
          category: 'Inventory Restock',
          scope: 'business',
          paymentSource: 'MariBank',
          date: today,
          notes: 'Restock coffee pouches and packaging',
          createdAt: nowIso,
          isSample: true,
        },
        {
          amount: 650,
          category: 'Utilities',
          scope: 'business',
          paymentSource: 'GCash',
          date: today,
          notes: 'Mobile data & receipt thermal paper',
          createdAt: nowIso,
          isSample: true,
        },
        {
          amount: 320,
          category: 'Food',
          scope: 'business',
          paymentSource: 'Cash',
          date: today,
          notes: 'Store staff lunch',
          createdAt: nowIso,
          isSample: true,
        },
        {
          amount: 500,
          category: 'Personal',
          scope: 'personal',
          paymentSource: 'Cash',
          date: today,
          notes: 'Family groceries contribution',
          createdAt: nowIso,
          isSample: true,
        },
      ]);

      await seedMyPaymentsSamples();
    }
  );
  localStorage.removeItem(SAMPLES_CLEARED_KEY);
}

export async function clearSampleData(): Promise<void> {
  await db.transaction(
    'rw',
    [
      db.loans,
      db.inventory,
      db.sales,
      db.expenses,
      db.stockLogs,
      db.externalLoans,
      db.personalNotes,
    ],
    deleteSampleRecords
  );
  localStorage.setItem(SAMPLES_CLEARED_KEY, '1');
}

function makeCode(prefix: string): string {
  const now = new Date();
  const y = now.getFullYear();
  const suffix = String(Math.floor(100 + Math.random() * 900));
  const ms = String(now.getTime()).slice(-3);
  return `${prefix}-${y}-${suffix}${ms}`;
}

export interface CartSaleItemInput {
  itemId: number;
  quantity: number;
}

export async function recordDirectSale(
  cartItems: CartSaleItemInput[],
  paymentMethod: PaymentMethod
): Promise<SaleRecord> {
  if (cartItems.length === 0) {
    throw new Error('Cart is empty.');
  }

  return db.transaction(
    'rw',
    [db.inventory, db.sales, db.stockLogs],
    async () => {
      const nowIso = new Date().toISOString();
      const saleCode = makeCode('SL');
      const lineItems: SaleLineItem[] = [];
      const logs: StockLogRecord[] = [];
      let totalRevenue = 0;
      let totalCogs = 0;

      for (const entry of cartItems) {
        if (entry.quantity <= 0) {
          throw new Error('Quantity must be greater than zero.');
        }
        const item = await db.inventory.get(entry.itemId);
        if (!item) {
          throw new Error(`Inventory item #${entry.itemId} not found.`);
        }
        if (item.stock < entry.quantity) {
          throw new Error(
            `Insufficient stock for ${item.name} (available: ${item.stock}).`
          );
        }

        await db.inventory.update(entry.itemId, {
          stock: item.stock - entry.quantity,
          updatedAt: nowIso,
        });

        const lineTotal = round2(item.sellingPrice * entry.quantity);
        const lineCogs = round2(item.costPrice * entry.quantity);
        const lineProfit = round2(lineTotal - lineCogs);

        totalRevenue = round2(totalRevenue + lineTotal);
        totalCogs = round2(totalCogs + lineCogs);

        lineItems.push({
          itemId: entry.itemId,
          name: item.name,
          sku: item.sku,
          quantity: entry.quantity,
          unitCost: item.costPrice,
          unitPrice: item.sellingPrice,
          lineTotal,
          lineProfit,
        });

        logs.push({
          itemId: entry.itemId,
          itemName: item.name,
          sku: item.sku,
          quantityOut: entry.quantity,
          reason: 'direct_sale',
          paymentMethod,
          unitCost: item.costPrice,
          unitPrice: item.sellingPrice,
          revenue: lineTotal,
          netProfit: lineProfit,
          referenceCode: saleCode,
          notes: `Direct POS Sale (${paymentMethod})`,
          createdAt: nowIso,
        });
      }

      const sale: SaleRecord = {
        saleCode,
        items: lineItems,
        totalRevenue,
        totalCogs,
        netProfit: round2(totalRevenue - totalCogs),
        paymentType: 'direct',
        paymentMethod,
        createdAt: nowIso,
      };

      const id = await db.sales.add(sale);
      await db.stockLogs.bulkAdd(logs);
      return { ...sale, id: Number(id) };
    }
  );
}

export async function recordManualStockOut(
  itemId: number,
  quantity: number,
  notes: string
): Promise<StockLogRecord> {
  if (quantity <= 0) {
    throw new Error('Quantity must be greater than zero.');
  }

  return db.transaction('rw', [db.inventory, db.stockLogs], async () => {
    const item = await db.inventory.get(itemId);
    if (!item) {
      throw new Error('Inventory item not found.');
    }
    if (item.stock < quantity) {
      throw new Error(
        `Insufficient stock for ${item.name} (available: ${item.stock}).`
      );
    }

    const nowIso = new Date().toISOString();
    await db.inventory.update(itemId, {
      stock: item.stock - quantity,
      updatedAt: nowIso,
    });

    const log: StockLogRecord = {
      itemId,
      itemName: item.name,
      sku: item.sku,
      quantityOut: quantity,
      reason: 'manual_out',
      paymentMethod: 'N/A',
      unitCost: item.costPrice,
      unitPrice: item.sellingPrice,
      revenue: 0,
      netProfit: 0,
      referenceCode: makeCode('OUT'),
      notes: notes.trim() || 'Manual stock-out / adjustment',
      createdAt: nowIso,
    };

    const id = await db.stockLogs.add(log);
    return { ...log, id: Number(id) };
  });
}

export interface CreateLoanInput {
  customerName: string;
  contactNumber: string;
  customerEmail?: string;
  notes: string;
  disbursementMethod: PaymentMethod;
  disbursementDate: string;
  principal: number;
  months: number;
  interestType: InterestType;
  baseRate: number;
  markupRate: number;
  processingFeeType: ProcessingFeeType;
  processingFeeValue: number;
  docStampTax: number;
}

export async function createLoanRecord(
  input: CreateLoanInput,
  bnplItems?: BnplLineItem[]
): Promise<Loan> {
  const calc = calculateLoan({
    principal: input.principal,
    months: input.months,
    baseRate: input.baseRate,
    markupRate: input.markupRate,
    interestType: input.interestType,
    processingFeeType: input.processingFeeType,
    processingFeeValue: input.processingFeeValue,
    docStampTax: input.docStampTax,
    disbursementDate: input.disbursementDate,
  });

  return db.transaction(
    'rw',
    [db.loans, db.inventory, db.sales, db.stockLogs],
    async () => {
      const nowIso = new Date().toISOString();
      const loanCode = makeCode('KV');
      let bnplSaleId: number | undefined;
      let verifiedBnplItems: BnplLineItem[] | undefined;

      if (bnplItems && bnplItems.length > 0) {
        const saleLines: SaleLineItem[] = [];
        const logs: StockLogRecord[] = [];
        let totalRevenue = 0;
        let totalCogs = 0;
        verifiedBnplItems = [];

        for (const bItem of bnplItems) {
          const inv = await db.inventory.get(bItem.itemId);
          if (!inv) {
            throw new Error(`Store item "${bItem.name}" no longer exists.`);
          }
          if (inv.stock < bItem.quantity) {
            throw new Error(
              `Insufficient stock for ${inv.name} (available: ${inv.stock}).`
            );
          }

          await db.inventory.update(bItem.itemId, {
            stock: inv.stock - bItem.quantity,
            updatedAt: nowIso,
          });

          const lineTotal = round2(inv.sellingPrice * bItem.quantity);
          const lineCogs = round2(inv.costPrice * bItem.quantity);
          const lineProfit = round2(lineTotal - lineCogs);

          totalRevenue = round2(totalRevenue + lineTotal);
          totalCogs = round2(totalCogs + lineCogs);

          verifiedBnplItems.push({
            itemId: bItem.itemId,
            name: inv.name,
            sku: inv.sku,
            quantity: bItem.quantity,
            unitCost: inv.costPrice,
            unitPrice: inv.sellingPrice,
          });

          saleLines.push({
            itemId: bItem.itemId,
            name: inv.name,
            sku: inv.sku,
            quantity: bItem.quantity,
            unitCost: inv.costPrice,
            unitPrice: inv.sellingPrice,
            lineTotal,
            lineProfit,
          });

          logs.push({
            itemId: bItem.itemId,
            itemName: inv.name,
            sku: inv.sku,
            quantityOut: bItem.quantity,
            reason: 'bnpl_sale',
            paymentMethod: 'BNPL Installment',
            unitCost: inv.costPrice,
            unitPrice: inv.sellingPrice,
            revenue: lineTotal,
            netProfit: lineProfit,
            referenceCode: loanCode,
            notes: `BNPL Installment for ${input.customerName.trim()}`,
            createdAt: nowIso,
          });
        }

        const saleId = await db.sales.add({
          saleCode: makeCode('SL'),
          items: saleLines,
          totalRevenue,
          totalCogs,
          netProfit: round2(totalRevenue - totalCogs),
          paymentType: 'bnpl',
          paymentMethod: 'Installment',
          createdAt: nowIso,
        });
        await db.stockLogs.bulkAdd(logs);
        bnplSaleId = Number(saleId);
      }

      const loan: Loan = {
        loanCode,
        customerName: input.customerName.trim(),
        contactNumber: input.contactNumber.trim(),
        customerEmail: input.customerEmail?.trim() || undefined,
        notes: input.notes.trim(),
        disbursementMethod: input.disbursementMethod,
        disbursementDate: input.disbursementDate,
        ...calc,
        interestType: input.interestType,
        processingFeeType: input.processingFeeType,
        processingFeeValue: input.processingFeeValue,
        status: 'active',
        source: bnplSaleId ? 'bnpl' : 'cash',
        bnplSaleId,
        bnplItems: verifiedBnplItems,
        createdAt: nowIso,
      };

      const loanId = await db.loans.add(loan);
      if (bnplSaleId !== undefined) {
        await db.sales.update(bnplSaleId, { loanId: Number(loanId) });
      }

      return { ...loan, id: Number(loanId) };
    }
  );
}

export async function toggleInstallmentPaid(
  loanId: number,
  installmentIndex: number,
  paid: boolean,
  paidDate?: string,
  paymentMethod?: PaymentMethod
): Promise<Loan> {
  const loan = await db.loans.get(loanId);
  if (!loan) {
    throw new Error('Loan record not found.');
  }

  const updatedInstallments = loan.installments.map((inst) => {
    if (inst.index !== installmentIndex) return inst;
    if (!paid) {
      return {
        ...inst,
        paid: false,
        paidDate: undefined,
        paymentMethod: undefined,
      };
    }
    return {
      ...inst,
      paid: true,
      paidDate: paidDate || toLocalIsoDate(),
      paymentMethod: paymentMethod || loan.disbursementMethod,
    };
  });

  const allPaid =
    updatedInstallments.length > 0 && updatedInstallments.every((i) => i.paid);
  const status = allPaid ? 'paid' : 'active';

  await db.loans.update(loanId, {
    installments: updatedInstallments,
    status,
  });

  return { ...loan, installments: updatedInstallments, status };
}

export function getExternalLoanSummary(loan: ExternalLoan): {
  totalPaid: number;
  remainingBalance: number;
  paidCount: number;
  progressPercent: number;
} {
  const totalPaid = round2(
    loan.payments.reduce((sum, p) => sum + (p.amount || 0), 0)
  );
  const remainingBalance = round2(Math.max(0, loan.totalDue - totalPaid));
  const paidCount = loan.payments.length;
  const progressPercent =
    loan.totalDue > 0
      ? Math.min(100, round2((totalPaid / loan.totalDue) * 100))
      : 0;
  return { totalPaid, remainingBalance, paidCount, progressPercent };
}

export async function recordExternalLoanPayment(
  loanId: number,
  paymentInput: Omit<ExternalPaymentRecord, 'id' | 'createdAt' | 'installmentNumber'>
): Promise<ExternalLoan> {
  const loan = await db.externalLoans.get(loanId);
  if (!loan) {
    throw new Error('External loan record not found.');
  }
  const amount = round2(paymentInput.amount);
  if (amount <= 0) {
    throw new Error('Payment amount must be greater than ₱0.00.');
  }

  const nowIso = new Date().toISOString();
  const nextPayment: ExternalPaymentRecord = {
    ...paymentInput,
    id: `ep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    amount,
    referenceNo: paymentInput.referenceNo.trim(),
    notes: paymentInput.notes.trim(),
    installmentNumber:
      loan.trackingMode === 'installment' ? loan.payments.length + 1 : undefined,
    createdAt: nowIso,
  };

  const payments = [...loan.payments, nextPayment];
  const totalPaid = round2(payments.reduce((s, p) => s + p.amount, 0));
  const isFullyPaid =
    totalPaid >= round2(loan.totalDue) - 0.01 ||
    (loan.trackingMode === 'installment' &&
      loan.totalInstallments > 0 &&
      payments.length >= loan.totalInstallments);

  const status: 'active' | 'paid' = isFullyPaid ? 'paid' : 'active';
  const nextDueDate =
    loan.trackingMode === 'installment' && !isFullyPaid && loan.nextDueDate
      ? addMonthsToIsoDate(loan.nextDueDate, 1)
      : loan.nextDueDate;

  await db.externalLoans.update(loanId, {
    payments,
    status,
    nextDueDate,
    updatedAt: nowIso,
  });

  return {
    ...loan,
    payments,
    status,
    nextDueDate,
    updatedAt: nowIso,
  };
}

export async function deleteExternalLoanPayment(
  loanId: number,
  paymentId: string
): Promise<ExternalLoan> {
  const loan = await db.externalLoans.get(loanId);
  if (!loan) {
    throw new Error('External loan record not found.');
  }

  const payments = loan.payments.filter((p) => p.id !== paymentId);
  const totalPaid = round2(payments.reduce((s, p) => s + p.amount, 0));
  const isFullyPaid =
    totalPaid >= round2(loan.totalDue) - 0.01 ||
    (loan.trackingMode === 'installment' &&
      loan.totalInstallments > 0 &&
      payments.length >= loan.totalInstallments);
  const status: 'active' | 'paid' = isFullyPaid ? 'paid' : 'active';
  const updatedAt = new Date().toISOString();

  await db.externalLoans.update(loanId, {
    payments,
    status,
    updatedAt,
  });

  return { ...loan, payments, status, updatedAt };
}

export interface KitaVaultBackup {
  version: number;
  exportedAt: string;
  settings: AppSettings;
  data: {
    loans: Loan[];
    categories: StoreCategory[];
    inventory: InventoryItem[];
    sales: SaleRecord[];
    expenses: ExpenseRecord[];
    stockLogs?: StockLogRecord[];
    externalLoans?: ExternalLoan[];
    personalNotes?: PersonalNote[];
  };
}

export async function exportDatabaseJson(): Promise<string> {
  const [
    loans,
    categories,
    inventory,
    sales,
    expenses,
    stockLogs,
    externalLoans,
    personalNotes,
  ] = await Promise.all([
    db.loans.toArray(),
    db.categories.toArray(),
    db.inventory.toArray(),
    db.sales.toArray(),
    db.expenses.toArray(),
    db.stockLogs.toArray(),
    db.externalLoans.toArray(),
    db.personalNotes.toArray(),
  ]);

  const backup: KitaVaultBackup = {
    version: 4,
    exportedAt: new Date().toISOString(),
    settings: loadSettings(),
    data: {
      loans,
      categories,
      inventory,
      sales,
      expenses,
      stockLogs,
      externalLoans,
      personalNotes,
    },
  };

  return JSON.stringify(backup, null, 2);
}

export async function importDatabaseJson(rawJson: string): Promise<AppSettings> {
  let parsed: KitaVaultBackup;
  try {
    parsed = JSON.parse(rawJson) as KitaVaultBackup;
  } catch {
    throw new Error('Invalid JSON file. Please select a valid KitaVault backup.');
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    !parsed.data ||
    !Array.isArray(parsed.data.loans) ||
    !Array.isArray(parsed.data.categories) ||
    !Array.isArray(parsed.data.inventory) ||
    !Array.isArray(parsed.data.sales) ||
    !Array.isArray(parsed.data.expenses)
  ) {
    throw new Error(
      'Backup file is missing required KitaVault tables (loans, categories, inventory, sales, expenses).'
    );
  }

  await db.transaction(
    'rw',
    [
      db.loans,
      db.categories,
      db.inventory,
      db.sales,
      db.expenses,
      db.stockLogs,
      db.externalLoans,
      db.personalNotes,
    ],
    async () => {
      await Promise.all([
        db.loans.clear(),
        db.categories.clear(),
        db.inventory.clear(),
        db.sales.clear(),
        db.expenses.clear(),
        db.stockLogs.clear(),
        db.externalLoans.clear(),
        db.personalNotes.clear(),
      ]);

      if (parsed.data.categories.length > 0) {
        await db.categories.bulkAdd(parsed.data.categories);
      } else {
        await db.categories.bulkAdd(DEFAULT_STORE_CATEGORIES);
      }
      if (parsed.data.inventory.length > 0) {
        await db.inventory.bulkAdd(parsed.data.inventory);
      }
      if (parsed.data.loans.length > 0) {
        await db.loans.bulkAdd(parsed.data.loans);
      }
      if (parsed.data.sales.length > 0) {
        await db.sales.bulkAdd(parsed.data.sales);
      }
      if (parsed.data.expenses.length > 0) {
        await db.expenses.bulkAdd(parsed.data.expenses);
      }
      if (Array.isArray(parsed.data.stockLogs) && parsed.data.stockLogs.length > 0) {
        await db.stockLogs.bulkAdd(parsed.data.stockLogs);
      }
      if (
        Array.isArray(parsed.data.externalLoans) &&
        parsed.data.externalLoans.length > 0
      ) {
        await db.externalLoans.bulkAdd(parsed.data.externalLoans);
      }
      if (
        Array.isArray(parsed.data.personalNotes) &&
        parsed.data.personalNotes.length > 0
      ) {
        await db.personalNotes.bulkAdd(parsed.data.personalNotes);
      }
    }
  );

  if (parsed.settings) {
    saveSettings(parsed.settings);
  }
  return loadSettings();
}
