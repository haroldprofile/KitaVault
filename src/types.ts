export type ActiveModule =
  | 'hub'
  | 'loan'
  | 'store'
  | 'expenses'
  | 'mypayments'
  | 'settings';

export type LoanSubTab = 'dashboard' | 'calc' | 'ledger';
export type StoreSubTab = 'dashboard' | 'pos' | 'inventory' | 'logs';
export type ExpensesSubTab = 'dashboard' | 'tracker';
export type MyPaymentsSubTab = 'dashboard' | 'loans' | 'notes';

export type PaymentMethod = 'MariBank' | 'GCash' | 'Maya' | 'Cash';

export type InterestType = 'flat' | 'diminishing';

export type ProcessingFeeType = 'percent' | 'fixed';

export type LoanStatus = 'active' | 'paid';

export type LoanSource = 'cash' | 'bnpl';

export interface InstallmentRecord {
  index: number;
  dueDate: string; // YYYY-MM-DD
  amount: number;
  principalPortion: number;
  interestPortion: number;
  baseInterestPortion: number;
  markupInterestPortion: number;
  paid: boolean;
  paidDate?: string;
  paymentMethod?: PaymentMethod;
}

export interface BnplLineItem {
  itemId: number;
  name: string;
  sku: string;
  quantity: number;
  unitCost: number;
  unitPrice: number;
}

export interface Loan {
  id?: number;
  loanCode: string;
  customerName: string;
  contactNumber: string;
  customerEmail?: string;
  notes: string;
  disbursementMethod: PaymentMethod;
  disbursementDate: string; // YYYY-MM-DD
  principal: number;
  months: number;
  interestType: InterestType;
  baseRate: number;
  markupRate: number;
  combinedRate: number;
  processingFeeType: ProcessingFeeType;
  processingFeeValue: number;
  processingFeeAmount: number;
  docStampTax: number;
  totalUpfrontFees: number;
  netDisbursement: number;
  customerTotalInterest: number;
  totalRepayment: number;
  monthlyInstallment: number;
  baseTotalInterest: number;
  adminTotalMarkupEarnings: number;
  installments: InstallmentRecord[];
  status: LoanStatus;
  source: LoanSource;
  bnplSaleId?: number;
  bnplItems?: BnplLineItem[];
  createdAt: string;
  isSample?: boolean;
}

export type CategoryIconKey =
  | 'utensils'
  | 'shirt'
  | 'smartphone'
  | 'package'
  | 'shopping-bag'
  | 'coffee'
  | 'headphones'
  | 'tag';

export interface StoreCategory {
  id?: number;
  name: string;
  icon: CategoryIconKey;
  color: string; // Hex color
}

export interface InventoryItem {
  id?: number;
  name: string;
  categoryId: number;
  sku: string;
  barcode?: string;
  costPrice: number;
  sellingPrice: number;
  stock: number;
  lowStockThreshold: number;
  imageDataUrl?: string;
  updatedAt: string;
  isSample?: boolean;
}

export interface SaleLineItem {
  itemId: number;
  name: string;
  sku: string;
  quantity: number;
  unitCost: number;
  unitPrice: number;
  lineTotal: number;
  lineProfit: number;
}

export interface SaleRecord {
  id?: number;
  saleCode: string;
  items: SaleLineItem[];
  totalRevenue: number;
  totalCogs: number;
  netProfit: number;
  paymentType: 'direct' | 'bnpl';
  paymentMethod: PaymentMethod | 'Installment';
  loanId?: number;
  createdAt: string;
  isSample?: boolean;
}

export type StockOutReason = 'direct_sale' | 'bnpl_sale' | 'manual_out';
export type StockLogPaymentMethod = PaymentMethod | 'BNPL Installment' | 'N/A';

export interface StockLogRecord {
  id?: number;
  itemId: number;
  itemName: string;
  sku: string;
  quantityOut: number;
  reason: StockOutReason;
  paymentMethod: StockLogPaymentMethod;
  unitCost: number;
  unitPrice: number;
  revenue: number;
  netProfit: number;
  referenceCode: string;
  notes: string;
  createdAt: string;
  isSample?: boolean;
}

export type ExpenseScope = 'business' | 'personal';

export interface ExpenseCategoryConfig {
  name: string;
  scope: ExpenseScope;
  weeklyLimit: number;
  monthlyLimit: number;
}

export interface ExpenseRecord {
  id?: number;
  amount: number;
  category: string;
  scope: ExpenseScope;
  paymentSource: PaymentMethod;
  date: string; // YYYY-MM-DD
  notes: string;
  createdAt: string;
  isSample?: boolean;
}

export interface AppSettings {
  adminPin: string;
  adminEmail: string;
  biometricsEnabled: boolean;
  biometricsAutoPrompt: boolean;
  notificationsEnabled: boolean;
  paymentAlertDaysAhead: number;
  autoBackupEnabled: boolean;
  defaultBaseRate: number;
  defaultMarkupRate: number;
  defaultProcessingFeeType: ProcessingFeeType;
  defaultProcessingFeeValue: number;
  defaultDocStampTax: number;
  availableTerms: number[];
  enabledTerms: number[];
  defaultLowStockThreshold: number;
  weeklyBudgetLimit: number;
  monthlyBudgetLimit: number;
  expenseCategories: ExpenseCategoryConfig[];
}

export interface PendingBnplCart {
  items: BnplLineItem[];
  totalAmount: number;
}

export type ExternalLoanTrackingMode = 'installment' | 'flexible';

export type ExternalPaymentMethod =
  | 'MariBank'
  | 'GCash'
  | 'Maya'
  | 'Cash'
  | 'Bank Transfer';

export interface ExternalPaymentRecord {
  id: string;
  amount: number;
  paidDate: string; // YYYY-MM-DD
  paymentMethod: ExternalPaymentMethod;
  referenceNo: string;
  installmentNumber?: number;
  notes: string;
  receiptImageDataUrl?: string;
  createdAt: string;
}

export interface ExternalLoan {
  id?: number;
  lenderName: string;
  accountRef: string;
  trackingMode: ExternalLoanTrackingMode;
  totalDue: number;
  monthlyAmount: number;
  totalInstallments: number;
  nextDueDate: string; // YYYY-MM-DD (optional for flexible)
  notes: string;
  status: 'active' | 'paid';
  payments: ExternalPaymentRecord[];
  createdAt: string;
  updatedAt: string;
  isSample?: boolean;
}

export type PersonalNoteCategory = 'Lending' | 'Payment' | 'Business' | 'Personal';

export interface PersonalNote {
  id?: number;
  title: string;
  content: string;
  category: PersonalNoteCategory;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  isSample?: boolean;
}
