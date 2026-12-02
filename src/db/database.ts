import Dexie, { type EntityTable } from 'dexie';
import type {
  AppSettings,
  BnplLineItem,
  ExpenseRecord,
  InterestType,
  InventoryItem,
  Loan,
  PaymentMethod,
  ProcessingFeeType,
  SaleLineItem,
  SaleRecord,
  StoreCategory,
} from '../types';
import {
  calculateLoan,
  round2,
  toLocalIsoDate,
  addMonthsToIsoDate,
} from '../utils/calculations';
import { loadSettings, saveSettings } from '../utils/settings';

export class KitaVaultDB extends Dexie {
  loans!: EntityTable<Loan, 'id'>;
  categories!: EntityTable<StoreCategory, 'id'>;
  inventory!: EntityTable<InventoryItem, 'id'>;
  sales!: EntityTable<SaleRecord, 'id'>;
  expenses!: EntityTable<ExpenseRecord, 'id'>;

  constructor(name = 'KitaVaultDB') {
    super(name);
    this.version(1).stores({
      loans: '++id, loanCode, status, createdAt, customerName',
      categories: '++id, &name',
      inventory: '++id, categoryId, sku, name',
      sales: '++id, createdAt, paymentType',
      expenses: '++id, date, category, scope',
    });
  }
}

export const db = new KitaVaultDB();

const SEED_FLAG_KEY = 'kitavault_seeded_v1';

export const DEFAULT_STORE_CATEGORIES: StoreCategory[] = [
  { name: 'Food', icon: 'utensils', color: '#F59E0B' },
  { name: 'Clothes', icon: 'shirt', color: '#0F4C5C' },
  { name: 'Devices', icon: 'smartphone', color: '#6366F1' },
  { name: 'General', icon: 'package', color: '#10B981' },
];

export async function ensureDefaultCategories(): Promise<StoreCategory[]> {
  const existing = await db.categories.toArray();
  if (existing.length > 0) return existing;
  await db.categories.bulkPut(DEFAULT_STORE_CATEGORIES).catch(async () => {
    // Ignore unique index race; read back existing categories
  });
  return db.categories.toArray();
}

let activeSeedPromise: Promise<void> | null = null;

export function seedInitialDataIfNeeded(): Promise<void> {
  if (activeSeedPromise) return activeSeedPromise;
  activeSeedPromise = runSeedInitialData().finally(() => {
    activeSeedPromise = null;
  });
  return activeSeedPromise;
}

async function runSeedInitialData(): Promise<void> {
  if (localStorage.getItem(SEED_FLAG_KEY) === '1') {
    await ensureDefaultCategories();
    return;
  }

  const [loanCount, itemCount, expenseCount] = await Promise.all([
    db.loans.count(),
    db.inventory.count(),
    db.expenses.count(),
  ]);

  const categories = await ensureDefaultCategories();

  if (loanCount > 0 || itemCount > 0 || expenseCount > 0) {
    localStorage.setItem(SEED_FLAG_KEY, '1');
    return;
  }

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

  const phoneId = Number(itemIds[4]);
  const powerBankId = Number(itemIds[5]);
  const coffeeId = Number(itemIds[0]);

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

  localStorage.setItem(SEED_FLAG_KEY, '1');
}

export async function clearSampleData(): Promise<void> {
  await db.transaction(
    'rw',
    [db.loans, db.inventory, db.sales, db.expenses],
    async () => {
      await db.loans.filter((l) => l.isSample === true).delete();
      await db.inventory.filter((i) => i.isSample === true).delete();
      await db.sales.filter((s) => s.isSample === true).delete();
      await db.expenses.filter((e) => e.isSample === true).delete();
    }
  );
  localStorage.setItem(SEED_FLAG_KEY, '1');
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

  return db.transaction('rw', [db.inventory, db.sales], async () => {
    const lineItems: SaleLineItem[] = [];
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
        updatedAt: new Date().toISOString(),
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
    }

    const sale: SaleRecord = {
      saleCode: makeCode('SL'),
      items: lineItems,
      totalRevenue,
      totalCogs,
      netProfit: round2(totalRevenue - totalCogs),
      paymentType: 'direct',
      paymentMethod,
      createdAt: new Date().toISOString(),
    };

    const id = await db.sales.add(sale);
    return { ...sale, id: Number(id) };
  });
}

export interface CreateLoanInput {
  customerName: string;
  contactNumber: string;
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

  return db.transaction('rw', [db.loans, db.inventory, db.sales], async () => {
    const nowIso = new Date().toISOString();
    let bnplSaleId: number | undefined;
    let verifiedBnplItems: BnplLineItem[] | undefined;

    if (bnplItems && bnplItems.length > 0) {
      const saleLines: SaleLineItem[] = [];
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
      bnplSaleId = Number(saleId);
    }

    const loan: Loan = {
      loanCode: makeCode('KV'),
      customerName: input.customerName.trim(),
      contactNumber: input.contactNumber.trim(),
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
  });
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
  };
}

export async function exportDatabaseJson(): Promise<string> {
  const [loans, categories, inventory, sales, expenses] = await Promise.all([
    db.loans.toArray(),
    db.categories.toArray(),
    db.inventory.toArray(),
    db.sales.toArray(),
    db.expenses.toArray(),
  ]);

  const backup: KitaVaultBackup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: loadSettings(),
    data: {
      loans,
      categories,
      inventory,
      sales,
      expenses,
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
    [db.loans, db.categories, db.inventory, db.sales, db.expenses],
    async () => {
      await Promise.all([
        db.loans.clear(),
        db.categories.clear(),
        db.inventory.clear(),
        db.sales.clear(),
        db.expenses.clear(),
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
    }
  );

  if (parsed.settings) {
    saveSettings(parsed.settings);
  }
  localStorage.setItem(SEED_FLAG_KEY, '1');
  return loadSettings();
}
