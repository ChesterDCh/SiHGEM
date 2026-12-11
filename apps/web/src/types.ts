export interface OnboardingState {
  employeeId: string;
  employeeActive: boolean;
  contractType: string;
  roleName: string | null;
  credentialsSet: boolean;
  pendingDeletion: boolean;
  fullyActive: boolean;
}

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  email: string | null;
  department: string | null;
  idNumber: string | null;
  employeeId: string | null;
  credentialsSet: boolean;
  mustChangePassword?: boolean;
  tourPending?: boolean;
  readOnly: boolean;
  onboarding: OnboardingState | null;
  role: { id: string; code: string; name: string; department: string | null };
  permissions: string[];
}

export interface AppNotification {
  id: string;
  user: string;
  module: string;
  moduleLabel: string;
  action: string;
  entity: string | null;
  message: string;
  createdAt: string;
}

export type Row = Record<string, any>;

export interface EntityConfig {
  id: string;
  name: string;
  legalName: string;
  taxId: string;
  address: string | null;
  phone: string | null;
  email: string | null;
  currency: string;
  currencySymbol: string;
  taxRate: string | number;
  fiscalYearStartMonth: number;
  logoUrl: string | null;
  footerNote: string | null;
  enabledModules?: string[] | null;
}

export interface Account {
  id: string;
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'INCOME' | 'EXPENSE' | 'COST';
  parentId: string | null;
  isPostable: boolean;
  active: boolean;
  description: string | null;
}

export interface CostCenter {
  id: string;
  code: string;
  name: string;
  manager: string | null;
  active: boolean;
}

export interface Warehouse {
  id: string;
  code: string;
  name: string;
  location: string | null;
  active: boolean;
  _count?: { stocks: number; movements: number };
}

export interface TechSpecs {
  model?: string;
  brand?: string;
  inventoryNumber?: string;
  seal?: string;
  printer?: string;
  monitor?: string;
  backup?: string;
  mouseKeyboard?: string;
  accessories?: string;
  department?: string;
  responsible?: string;
}

export interface Product {
  id: string;
  code: string;
  name: string;
  type: 'PRODUCT' | 'SERVICE';
  category: string | null;
  techSpecs: TechSpecs | null;
  unit: string;
  price: string | number;
  cost: string | number;
  taxRate: string | number;
  minStock: string | number;
  valuation: 'FIFO' | 'AVERAGE';
  active: boolean;
  totalStock?: number;
  stockValue?: number;
}

export interface Customer {
  id: string;
  code: string;
  name: string;
  taxId: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  creditLimit: string | number;
  active: boolean;
  _count?: { invoices: number };
}

export interface BankAccount {
  id: string;
  code: string;
  name: string;
  bankName: string | null;
  accountNumber: string | null;
  type: 'BANK' | 'CASH';
  currency: string;
  openingBalance: string | number;
  currentBalance: string | number;
  accountId: string | null;
  active: boolean;
  account?: Account | null;
}

export interface Masters {
  entity: EntityConfig | null;
  fiscalYears: Row[];
  accounts: Account[];
  costCenters: CostCenter[];
  expenseElements: Row[];
  warehouses: Warehouse[];
  products: Product[];
  customers: Customer[];
  bankAccounts: BankAccount[];
  payrollSettings: Row | null;
}

export interface MonthlyPoint {
  key: string;
  label: string;
  income: number;
  expenses: number;
  profit: number;
}

export interface DashboardData {
  kpis: {
    income: number;
    costs: number;
    expenses: number;
    netIncome: number;
    margin: number;
    cash: number;
    receivable: number;
    overdueReceivable: number;
    inventoryValue: number;
    netAssets: number;
    lowStockCount: number;
    payrollCost: number;
    payrollPeriod: string | null;
    energyCost: number;
    budgetExecution: number;
    cashFlow: number;
    invoiceCount: number;
    pendingInvoices: number;
  };
  monthly: MonthlyPoint[];
  expenseBreakdown: Array<{ name: string; code: string; value: number }>;
  budget: { totalBudget: number; actual: number; execution: number };
  recentEntries: Row[];
  lowStock: Row[];
  overdueInvoices: Row[];
}

export interface ReportColumn {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  type?: 'text' | 'number' | 'currency' | 'date' | 'percent';
  width?: number;
}

export interface ReportRow {
  [key: string]: string | number | boolean | null | undefined;
  label?: string;
  _header?: boolean;
  _total?: boolean;
}

export interface ReportDataset {
  slug: string;
  title: string;
  subtitle: string;
  columns: ReportColumn[];
  rows: ReportRow[];
  generatedAt: string;
  totalsLabel?: string;
  print?: {
    worker: { department: string; role: string; fullName: string; idNumber: string | null };
    identifier: string;
    qr: boolean[][];
  };
}

export interface ReportCatalogItem {
  slug: string;
  title: string;
  description: string;
  category: string;
  params?: string[];
}
