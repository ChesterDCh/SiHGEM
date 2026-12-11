import { AccountType } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { ApiError } from '../lib/errors';
import { endOfDay, startOfDay } from '../lib/dates';
import { money, num } from '../lib/money';
import { naturalBalance } from './accounting.service';

export type ReportFormat = 'json' | 'xlsx' | 'pdf';

export interface ReportColumn {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  type?: 'text' | 'number' | 'currency' | 'date' | 'percent';
  width?: number;
}

export interface ReportRow {
  [key: string]: string | number | null | boolean | undefined;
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
}

export interface ReportCatalogItem {
  slug: string;
  title: string;
  description: string;
  category: string;
  params?: string[];
  /** Permiso necesario para ver el reporte. */
  permission?: string;
}

const REPORT_CATALOG: ReportCatalogItem[] = [
  {
    slug: 'journal',
    title: 'Libro Diario',
    description: 'Todos los asientos publicados en el período, con sus cuentas y movimientos.',
    category: 'Contabilidad',
    params: ['from', 'to'],
    permission: 'accounting.view',
  },
  {
    slug: 'ledger',
    title: 'Libro Mayor',
    description: 'Movimientos y saldo acumulado por cuenta contable.',
    category: 'Contabilidad',
    params: ['accountId', 'from', 'to'],
    permission: 'accounting.view',
  },
  {
    slug: 'trial-balance',
    title: 'Balanza de Comprobación',
    description: 'Saldos iniciales, débitos, créditos y saldos finales por cuenta.',
    category: 'Contabilidad',
    params: ['from', 'to'],
    permission: 'accounting.view',
  },
  {
    slug: 'balance-sheet',
    title: 'Balance de Situación',
    description: 'Activos, pasivos y patrimonio con los resultados acumulados.',
    category: 'Estados financieros',
    params: ['to'],
    permission: 'accounting.view',
  },
  {
    slug: 'income-statement',
    title: 'Estado de Resultados',
    description: 'Ingresos, costos y gastos del período, con utilidad y margen.',
    category: 'Estados financieros',
    params: ['from', 'to'],
    permission: 'accounting.view',
  },
  {
    slug: 'invoices',
    title: 'Registro de Facturas',
    description: 'Listado cronológico de facturas con estado de cobro y saldo.',
    category: 'Facturación',
    params: ['from', 'to'],
    permission: 'billing.view',
  },
  {
    slug: 'receivables',
    title: 'Cuentas por Cobrar',
    description: 'Saldos pendientes por cliente con antigüedad de la deuda.',
    category: 'Finanzas',
    params: ['to'],
    permission: 'billing.view',
  },
  {
    slug: 'stock',
    title: 'Valoración de Inventarios',
    description: 'Existencias y valores por almacén y producto.',
    category: 'Inventarios',
    permission: 'inventory.view',
  },
  {
    slug: 'fixed-assets',
    title: 'Registro de Activos Fijos',
    description: 'Activos, depreciación acumulada y valor neto contable.',
    category: 'Activos fijos',
    permission: 'assets.view',
  },
  {
    slug: 'depreciation',
    title: 'Depreciaciones',
    description: 'Detalle de las depreciaciones registradas por período.',
    category: 'Activos fijos',
    params: ['from', 'to'],
    permission: 'assets.view',
  },
  {
    slug: 'employees',
    title: 'Plantilla de Empleados',
    description: 'Trabajadores registrados con su cargo, departamento y estado.',
    category: 'Nómina',
    permission: 'payroll.view',
  },
  {
    slug: 'payroll',
    title: 'Resumen de Nómina',
    description: 'Detalle de salarios, deducciones y neto por empleado.',
    category: 'Nómina',
    permission: 'payroll.salary',
  },
  {
    slug: 'budget-execution',
    title: 'Ejecución Presupuestaria',
    description: 'Comparativa entre presupuesto aprobado y ejecución real.',
    category: 'Presupuestos',
    params: ['from', 'to'],
    permission: 'budgets.view',
  },
  {
    slug: 'energy',
    title: 'Consumos Energéticos',
    description: 'Consumos de electricidad, agua, combustible y gas por área.',
    category: 'Energía',
    params: ['from', 'to'],
    permission: 'energy.view',
  },
  {
    slug: 'cashbook',
    title: 'Libro de Caja y Banco',
    description: 'Cobros y pagos registrados, con entradas y salidas de efectivo.',
    category: 'Finanzas',
    params: ['from', 'to'],
    permission: 'finance.view',
  },
  {
    slug: 'system-users',
    title: 'Usuarios y Roles',
    description: 'Cuentas del sistema con su rol, departamento, estado y último acceso.',
    category: 'Sistema',
    permission: 'security.view',
  },
  {
    slug: 'audit-log',
    title: 'Bitácora de Auditoría',
    description: 'Operaciones registradas por usuario, módulo, acción y entidad.',
    category: 'Sistema',
    params: ['from', 'to'],
    permission: 'audit.view',
  },
];

interface ReportViewer {
  role: { code: string };
  permissions: string[];
}

const canSeePermission = (user: ReportViewer | undefined, permission?: string) => {
  if (!permission) return true;
  if (!user) return false;
  return user.role.code === 'ADMIN' || user.permissions.includes(permission);
};

export const reportCatalog = (user?: ReportViewer) =>
  REPORT_CATALOG.filter((item) => canSeePermission(user, item.permission));

export const canAccessReport = (user: ReportViewer | undefined, slug: string) =>
  REPORT_CATALOG.some((item) => item.slug === slug && canSeePermission(user, item.permission));

interface ReportParams {
  from?: string;
  to?: string;
  accountId?: string;
  budgetId?: string;
  payrollPeriodId?: string;
  bankAccountId?: string;
  /** Incluye columnas salariales cuando el usuario tiene payroll.salary. */
  salary?: boolean;
}

const parseRange = (params: ReportParams) => {
  const now = new Date();
  const from = params.from ? startOfDay(params.from) : new Date(now.getFullYear(), 0, 1);
  const to = params.to ? endOfDay(params.to) : endOfDay(now);
  return { from, to };
};

const fmt = (date: Date) => date.toISOString().slice(0, 10);

const statusLabels: Record<string, string> = {
  DRAFT: 'Borrador',
  ISSUED: 'Emitida',
  PARTIAL: 'Parcial',
  PAID: 'Pagada',
  VOID: 'Anulada',
  POSTED: 'Contabilizada',
  CALCULATED: 'Calculada',
  APPROVED: 'Aprobado',
  ACTIVE: 'Activo',
  DISPOSED: 'Dado de baja',
};

const baseDataset = (
  slug: string,
  title: string,
  subtitle: string,
  columns: ReportColumn[],
  rows: ReportRow[],
  totalsLabel?: string,
): ReportDataset => ({
  slug,
  title,
  subtitle,
  columns,
  rows,
  generatedAt: new Date().toISOString(),
  totalsLabel,
});

async function journalReport(params: ReportParams) {
  const { from, to } = parseRange(params);
  const entries = await prisma.journalEntry.findMany({
    where: { status: 'POSTED', date: { gte: from, lte: to } },
    include: { lines: { include: { account: true, costCenter: true } } },
    orderBy: [{ date: 'asc' }, { number: 'asc' }],
  });
  const rows: ReportRow[] = [];
  for (const entry of entries) {
    for (const line of entry.lines) {
      rows.push({
        entry: entry.number,
        date: fmt(entry.date),
        account: `${line.account.code} · ${line.account.name}`,
        description: line.description || entry.description,
        costCenter: line.costCenter?.name ?? '',
        debit: num(line.debit),
        credit: num(line.credit),
      });
    }
  }
  rows.push({
    label: 'Totales del período',
    _total: true,
    debit: money(rows.reduce((a, r) => a + num(r.debit), 0)),
    credit: money(rows.reduce((a, r) => a + num(r.credit), 0)),
  });
  return baseDataset(
    'journal',
    'Libro Diario',
    `Del ${fmt(from)} al ${fmt(to)} · ${entries.length} asientos publicados`,
    [
      { key: 'entry', label: 'Asiento', width: 1.2 },
      { key: 'date', label: 'Fecha', type: 'date', width: 1 },
      { key: 'account', label: 'Cuenta', width: 2.2 },
      { key: 'description', label: 'Descripción', width: 2.5 },
      { key: 'costCenter', label: 'Centro de costo', width: 1.2 },
      { key: 'debit', label: 'Débito', type: 'currency', align: 'right', width: 1 },
      { key: 'credit', label: 'Crédito', type: 'currency', align: 'right', width: 1 },
    ],
    rows,
    'Totales',
  );
}

async function trialBalanceReport(params: ReportParams) {
  const { from, to } = parseRange(params);
  const accounts = await prisma.account.findMany({ orderBy: { code: 'asc' } });
  const lines = await prisma.journalLine.findMany({
    where: { entry: { status: 'POSTED', date: { lte: to } } },
    include: { entry: { select: { date: true } } },
  });
  const rows: ReportRow[] = [];
  for (const account of accounts) {
    const accountLines = lines.filter((l) => l.accountId === account.id);
    const openingLines = accountLines.filter((l) => l.entry.date < from);
    const periodLines = accountLines.filter((l) => l.entry.date >= from);
    const opening = naturalBalance(
      account.type,
      openingLines.reduce((a, l) => a + num(l.debit), 0),
      openingLines.reduce((a, l) => a + num(l.credit), 0),
    );
    const debit = money(periodLines.reduce((a, l) => a + num(l.debit), 0));
    const credit = money(periodLines.reduce((a, l) => a + num(l.credit), 0));
    const closing = money(
      opening +
        (account.type === 'ASSET' || account.type === 'EXPENSE' || account.type === 'COST'
          ? debit - credit
          : credit - debit),
    );
    if (opening || debit || credit || closing) {
      rows.push({ code: account.code, name: account.name, opening, debit, credit, closing });
    }
  }
  rows.push({
    label: 'Totales',
    _total: true,
    opening: money(rows.reduce((a, r) => a + num(r.opening), 0)),
    debit: money(rows.reduce((a, r) => a + num(r.debit), 0)),
    credit: money(rows.reduce((a, r) => a + num(r.credit), 0)),
    closing: money(rows.reduce((a, r) => a + num(r.closing), 0)),
  });
  return baseDataset(
    'trial-balance',
    'Balanza de Comprobación',
    `Del ${fmt(from)} al ${fmt(to)}`,
    [
      { key: 'code', label: 'Código', width: 0.8 },
      { key: 'name', label: 'Cuenta', width: 2.8 },
      { key: 'opening', label: 'Saldo inicial', type: 'currency', align: 'right' },
      { key: 'debit', label: 'Débitos', type: 'currency', align: 'right' },
      { key: 'credit', label: 'Créditos', type: 'currency', align: 'right' },
      { key: 'closing', label: 'Saldo final', type: 'currency', align: 'right' },
    ],
    rows,
  );
}

async function ledgerReport(params: ReportParams) {
  const { from, to } = parseRange(params);
  const account = params.accountId
    ? await prisma.account.findUnique({ where: { id: params.accountId } })
    : await prisma.account.findFirst({ where: { isPostable: true }, orderBy: { code: 'asc' } });
  if (!account) throw ApiError.notFound('Cuenta contable no encontrada para el mayor.');

  const openingLines = await prisma.journalLine.findMany({
    where: { accountId: account.id, entry: { status: 'POSTED', date: { lt: from } } },
  });
  let running = naturalBalance(
    account.type,
    openingLines.reduce((a, l) => a + num(l.debit), 0),
    openingLines.reduce((a, l) => a + num(l.credit), 0),
  );
  const lines = await prisma.journalLine.findMany({
    where: { accountId: account.id, entry: { status: 'POSTED', date: { gte: from, lte: to } } },
    include: { entry: { select: { number: true, date: true, description: true } } },
    orderBy: [{ entry: { date: 'asc' } }, { entry: { number: 'asc' } }],
  });
  const rows: ReportRow[] = [
    { label: `Saldo inicial al ${fmt(from)}`, _header: true },
    { date: fmt(from), entry: '', description: 'Saldo inicial', debit: null, credit: null, balance: running },
  ];
  for (const line of lines) {
    running = money(
      running +
        (account.type === 'ASSET' || account.type === 'EXPENSE' || account.type === 'COST'
          ? num(line.debit) - num(line.credit)
          : num(line.credit) - num(line.debit)),
    );
    rows.push({
      date: fmt(line.entry.date),
      entry: line.entry.number,
      description: line.description || line.entry.description,
      debit: num(line.debit),
      credit: num(line.credit),
      balance: running,
    });
  }
  rows.push({
    label: 'Totales del período',
    _total: true,
    debit: money(lines.reduce((a, l) => a + num(l.debit), 0)),
    credit: money(lines.reduce((a, l) => a + num(l.credit), 0)),
    balance: running,
  });
  return baseDataset(
    'ledger',
    'Libro Mayor',
    `${account.code} · ${account.name} · Del ${fmt(from)} al ${fmt(to)}`,
    [
      { key: 'date', label: 'Fecha', type: 'date', width: 1 },
      { key: 'entry', label: 'Asiento', width: 1.2 },
      { key: 'description', label: 'Descripción', width: 3 },
      { key: 'debit', label: 'Débito', type: 'currency', align: 'right' },
      { key: 'credit', label: 'Crédito', type: 'currency', align: 'right' },
      { key: 'balance', label: 'Saldo', type: 'currency', align: 'right' },
    ],
    rows,
  );
}

async function balanceSheetReport(params: ReportParams) {
  const { to } = parseRange(params);
  const accounts = await prisma.account.findMany({ orderBy: { code: 'asc' } });
  const lines = await prisma.journalLine.findMany({
    where: { entry: { status: 'POSTED', date: { lte: to } } },
  });
  const amountOf = (accountId: string, type: AccountType) => {
    const selected = lines.filter((l) => l.accountId === accountId);
    return naturalBalance(
      type,
      selected.reduce((a, l) => a + num(l.debit), 0),
      selected.reduce((a, l) => a + num(l.credit), 0),
    );
  };
  const rows: ReportRow[] = [];
  const section = (title: string, type: AccountType) => {
    rows.push({ label: title.toUpperCase(), _header: true });
    let total = 0;
    for (const account of accounts.filter((a) => a.type === type)) {
      const amount = amountOf(account.id, type);
      if (amount === 0) continue;
      total += amount;
      rows.push({ code: account.code, name: account.name, amount });
    }
    rows.push({ label: `Total ${title.toLowerCase()}`, _total: true, amount: money(total) });
    return money(total);
  };

  const assets = section('Activo', 'ASSET');
  const liabilities = section('Pasivo', 'LIABILITY');
  rows.push({ label: 'PATRIMONIO', _header: true });
  let equityTotal = 0;
  for (const account of accounts.filter((a) => a.type === 'EQUITY')) {
    const amount = amountOf(account.id, 'EQUITY');
    if (amount === 0) continue;
    equityTotal += amount;
    rows.push({ code: account.code, name: account.name, amount });
  }
  let cumulative = 0;
  for (const type of ['INCOME', 'COST', 'EXPENSE'] as AccountType[]) {
    for (const account of accounts.filter((a) => a.type === type)) {
      cumulative += amountOf(account.id, type) * (type === 'INCOME' ? 1 : -1);
    }
  }
  rows.push({ code: '3.99', name: 'Resultados acumulados', amount: money(cumulative) });
  equityTotal = money(equityTotal + cumulative);
  rows.push({ label: 'Total patrimonio', _total: true, amount: equityTotal });
  rows.push({ label: 'TOTAL PASIVO + PATRIMONIO', _total: true, amount: money(liabilities + equityTotal) });

  return baseDataset(
    'balance-sheet',
    'Balance de Situación',
    `Al ${fmt(to)} · Expresado en la moneda base`,
    [
      { key: 'code', label: 'Código', width: 0.8 },
      { key: 'name', label: 'Concepto', width: 4 },
      { key: 'amount', label: 'Importe', type: 'currency', align: 'right', width: 1.4 },
    ],
    rows,
  );
}

async function incomeStatementReport(params: ReportParams) {
  const { from, to } = parseRange(params);
  const accounts = await prisma.account.findMany({ orderBy: { code: 'asc' } });
  const lines = await prisma.journalLine.findMany({
    where: { entry: { status: 'POSTED', date: { gte: from, lte: to } } },
  });
  const amountOf = (accountId: string, type: AccountType) => {
    const selected = lines.filter((l) => l.accountId === accountId);
    return naturalBalance(
      type,
      selected.reduce((a, l) => a + num(l.debit), 0),
      selected.reduce((a, l) => a + num(l.credit), 0),
    );
  };
  const rows: ReportRow[] = [];
  const section = (title: string, type: AccountType) => {
    rows.push({ label: title.toUpperCase(), _header: true });
    let total = 0;
    for (const account of accounts.filter((a) => a.type === type)) {
      const amount = amountOf(account.id, type);
      if (amount === 0) continue;
      total += amount;
      rows.push({ code: account.code, name: account.name, amount });
    }
    rows.push({ label: `Total ${title.toLowerCase()}`, _total: true, amount: money(total) });
    return money(total);
  };
  const income = section('Ingresos', 'INCOME');
  const costs = section('Costos', 'COST');
  const gross = money(income - costs);
  rows.push({ label: 'UTILIDAD BRUTA', _total: true, amount: gross });
  const expenses = section('Gastos de operación', 'EXPENSE');
  const net = money(gross - expenses);
  rows.push({ label: 'UTILIDAD NETA DEL PERÍODO', _total: true, amount: net });
  return baseDataset(
    'income-statement',
    'Estado de Resultados',
    `Del ${fmt(from)} al ${fmt(to)}`,
    [
      { key: 'code', label: 'Código', width: 0.8 },
      { key: 'name', label: 'Concepto', width: 4 },
      { key: 'amount', label: 'Importe', type: 'currency', align: 'right', width: 1.4 },
    ],
    rows,
  );
}

async function invoicesReport(params: ReportParams) {
  const { from, to } = parseRange(params);
  const invoices = await prisma.invoice.findMany({
    where: { date: { gte: from, lte: to }, status: { not: 'DRAFT' } },
    include: { customer: true },
    orderBy: [{ date: 'asc' }, { number: 'asc' }],
  });
  const rows: ReportRow[] = invoices.map((invoice) => {
    const balance = money(num(invoice.total) - num(invoice.paidAmount) - num(invoice.creditAmount));
    return {
      number: invoice.number,
      date: fmt(invoice.date),
      dueDate: fmt(invoice.dueDate),
      customer: invoice.customer.name,
      status: statusLabels[invoice.status] ?? invoice.status,
      subtotal: num(invoice.subtotal),
      tax: num(invoice.taxAmount),
      total: num(invoice.total),
      paid: num(invoice.paidAmount),
      balance,
    };
  });
  rows.push({
    label: 'Totales',
    _total: true,
    subtotal: money(rows.reduce((a, r) => a + num(r.subtotal), 0)),
    tax: money(rows.reduce((a, r) => a + num(r.tax), 0)),
    total: money(rows.reduce((a, r) => a + num(r.total), 0)),
    paid: money(rows.reduce((a, r) => a + num(r.paid), 0)),
    balance: money(rows.reduce((a, r) => a + num(r.balance), 0)),
  });
  return baseDataset(
    'invoices',
    'Registro de Facturas',
    `Del ${fmt(from)} al ${fmt(to)} · ${invoices.length} facturas`,
    [
      { key: 'number', label: 'Factura', width: 1.1 },
      { key: 'date', label: 'Fecha', type: 'date' },
      { key: 'dueDate', label: 'Vence', type: 'date' },
      { key: 'customer', label: 'Cliente', width: 2 },
      { key: 'status', label: 'Estado' },
      { key: 'subtotal', label: 'Subtotal', type: 'currency', align: 'right' },
      { key: 'tax', label: 'Impuesto', type: 'currency', align: 'right' },
      { key: 'total', label: 'Total', type: 'currency', align: 'right' },
      { key: 'paid', label: 'Cobrado', type: 'currency', align: 'right' },
      { key: 'balance', label: 'Saldo', type: 'currency', align: 'right' },
    ],
    rows,
  );
}

async function receivablesReport(params: ReportParams) {
  const { to } = parseRange(params);
  const invoices = await prisma.invoice.findMany({
    where: { status: { in: ['ISSUED', 'PARTIAL', 'PAID'] }, date: { lte: to } },
    include: { customer: true },
  });
  const map = new Map<
    string,
    { customer: string; taxId: string; invoices: number; total: number; paid: number; balance: number; overdue: number; oldest: number }
  >();
  const today = new Date();
  for (const invoice of invoices) {
    const balance = money(num(invoice.total) - num(invoice.paidAmount) - num(invoice.creditAmount));
    if (balance <= 0.009) continue;
    const current = map.get(invoice.customerId) ?? {
      customer: invoice.customer.name,
      taxId: invoice.customer.taxId ?? '',
      invoices: 0,
      total: 0,
      paid: 0,
      balance: 0,
      overdue: 0,
      oldest: 0,
    };
    current.invoices += 1;
    current.total += num(invoice.total);
    current.paid += num(invoice.paidAmount) + num(invoice.creditAmount);
    current.balance += balance;
    if (invoice.dueDate < today) {
      const days = Math.floor((today.getTime() - new Date(invoice.dueDate).getTime()) / 86400000);
      current.overdue += balance;
      current.oldest = Math.max(current.oldest, days);
    }
    map.set(invoice.customerId, current);
  }
  const rows: ReportRow[] = [...map.values()]
    .sort((a, b) => b.balance - a.balance)
    .map((row) => ({
      customer: row.customer,
      taxId: row.taxId,
      invoices: row.invoices,
      total: money(row.total),
      paid: money(row.paid),
      balance: money(row.balance),
      overdue: money(row.overdue),
      oldest: row.oldest,
    }));
  rows.push({
    label: 'Totales',
    _total: true,
    invoices: rows.reduce((a, r) => a + num(r.invoices), 0),
    total: money(rows.reduce((a, r) => a + num(r.total), 0)),
    paid: money(rows.reduce((a, r) => a + num(r.paid), 0)),
    balance: money(rows.reduce((a, r) => a + num(r.balance), 0)),
    overdue: money(rows.reduce((a, r) => a + num(r.overdue), 0)),
  });
  return baseDataset(
    'receivables',
    'Cuentas por Cobrar',
    `Saldos pendientes al ${fmt(to)} por cliente`,
    [
      { key: 'customer', label: 'Cliente', width: 2.5 },
      { key: 'taxId', label: 'Identificación' },
      { key: 'invoices', label: 'Facturas', align: 'right' },
      { key: 'total', label: 'Facturado', type: 'currency', align: 'right' },
      { key: 'paid', label: 'Cobrado', type: 'currency', align: 'right' },
      { key: 'balance', label: 'Saldo', type: 'currency', align: 'right' },
      { key: 'overdue', label: 'Vencido', type: 'currency', align: 'right' },
      { key: 'oldest', label: 'Días vencido', align: 'right' },
    ],
    rows,
  );
}

async function stockReport() {
  const stocks = await prisma.inventoryStock.findMany({
    include: { product: true, warehouse: true },
    orderBy: [{ warehouse: { code: 'asc' } }, { product: { name: 'asc' } }],
  });
  const rows: ReportRow[] = stocks.map((stock) => ({
    warehouse: stock.warehouse.name,
    code: stock.product.code,
    product: stock.product.name,
    unit: stock.product.unit,
    quantity: num(stock.quantity),
    averageCost: num(stock.averageCost),
    value: money(num(stock.quantity) * num(stock.averageCost)),
    method: stock.product.valuation === 'FIFO' ? 'PEPS' : 'Promedio',
  }));
  rows.push({
    label: 'Valor total del inventario',
    _total: true,
    value: money(rows.reduce((a, r) => a + num(r.value), 0)),
  });
  return baseDataset(
    'stock',
    'Valoración de Inventarios',
    `Existencias por almacén al ${fmt(new Date())}`,
    [
      { key: 'warehouse', label: 'Almacén', width: 1.5 },
      { key: 'code', label: 'Código' },
      { key: 'product', label: 'Producto', width: 2.4 },
      { key: 'unit', label: 'Unidad' },
      { key: 'quantity', label: 'Cantidad', type: 'number', align: 'right' },
      { key: 'averageCost', label: 'Costo promedio', type: 'currency', align: 'right' },
      { key: 'value', label: 'Valor', type: 'currency', align: 'right' },
      { key: 'method', label: 'Método' },
    ],
    rows,
  );
}

async function fixedAssetsReport() {
  const assets = await prisma.fixedAsset.findMany({
    include: { costCenter: true },
    orderBy: { code: 'asc' },
  });
  const rows: ReportRow[] = assets.map((asset) => ({
    code: asset.code,
    name: asset.name,
    category: asset.category,
    acquisitionDate: fmt(asset.acquisitionDate),
    cost: num(asset.cost),
    accumulated: num(asset.accumulatedDepreciation),
    bookValue: money(num(asset.cost) - num(asset.accumulatedDepreciation)),
    status: statusLabels[asset.status] ?? asset.status,
  }));
  rows.push({
    label: 'Totales',
    _total: true,
    cost: money(rows.reduce((a, r) => a + num(r.cost), 0)),
    accumulated: money(rows.reduce((a, r) => a + num(r.accumulated), 0)),
    bookValue: money(rows.reduce((a, r) => a + num(r.bookValue), 0)),
  });
  return baseDataset(
    'fixed-assets',
    'Registro de Activos Fijos',
    `Valores al ${fmt(new Date())}`,
    [
      { key: 'code', label: 'Código' },
      { key: 'name', label: 'Activo', width: 2.2 },
      { key: 'category', label: 'Categoría' },
      { key: 'acquisitionDate', label: 'Adquisición', type: 'date' },
      { key: 'cost', label: 'Costo', type: 'currency', align: 'right' },
      { key: 'accumulated', label: 'Depreciación acum.', type: 'currency', align: 'right' },
      { key: 'bookValue', label: 'Valor neto', type: 'currency', align: 'right' },
      { key: 'status', label: 'Estado' },
    ],
    rows,
  );
}

async function depreciationReport(params: ReportParams) {
  const { from, to } = parseRange(params);
  const rowsRaw = await prisma.assetDepreciation.findMany({
    where: { date: { gte: from, lte: to } },
    include: { asset: true },
    orderBy: [{ period: 'desc' }, { asset: { code: 'asc' } }],
  });
  const rows: ReportRow[] = rowsRaw.map((row) => ({
    period: row.period,
    asset: `${row.asset.code} · ${row.asset.name}`,
    category: row.asset.category,
    date: fmt(row.date),
    amount: num(row.amount),
  }));
  rows.push({
    label: 'Total depreciado',
    _total: true,
    amount: money(rows.reduce((a, r) => a + num(r.amount), 0)),
  });
  return baseDataset(
    'depreciation',
    'Depreciaciones',
    `Del ${fmt(from)} al ${fmt(to)} · ${rowsRaw.length} registros`,
    [
      { key: 'period', label: 'Período' },
      { key: 'asset', label: 'Activo', width: 3 },
      { key: 'category', label: 'Categoría' },
      { key: 'date', label: 'Fecha', type: 'date' },
      { key: 'amount', label: 'Importe', type: 'currency', align: 'right' },
    ],
    rows,
  );
}

async function payrollReport(params: ReportParams) {
  const period = params.payrollPeriodId
    ? await prisma.payrollPeriod.findUnique({
        where: { id: params.payrollPeriodId },
        include: { items: { include: { employee: true } } },
      })
    : await prisma.payrollPeriod.findFirst({
        where: { status: { in: ['CALCULATED', 'POSTED', 'PAID'] } },
        orderBy: { startDate: 'desc' },
        include: { items: { include: { employee: true } } },
      });
  if (!period) throw ApiError.notFound('No existen períodos de nómina procesados.');
  const rows: ReportRow[] = period.items.map((item) => ({
    employee: `${item.employee.firstName} ${item.employee.lastName}`,
    department: item.employee.department,
    position: item.employee.position,
    days: num(item.daysWorked),
    gross: num(item.grossPay),
    tax: num(item.taxDeduction),
    social: num(item.socialSecurity),
    other: num(item.otherDeductions),
    net: num(item.netPay),
  }));
  rows.push({
    label: 'Totales',
    _total: true,
    gross: money(rows.reduce((a, r) => a + num(r.gross), 0)),
    tax: money(rows.reduce((a, r) => a + num(r.tax), 0)),
    social: money(rows.reduce((a, r) => a + num(r.social), 0)),
    other: money(rows.reduce((a, r) => a + num(r.other), 0)),
    net: money(rows.reduce((a, r) => a + num(r.net), 0)),
  });
  return baseDataset(
    'payroll',
    'Resumen de Nómina',
    `Período ${period.name} · Estado: ${statusLabels[period.status] ?? period.status}`,
    [
      { key: 'employee', label: 'Empleado', width: 2.2 },
      { key: 'department', label: 'Departamento' },
      { key: 'position', label: 'Cargo' },
      { key: 'days', label: 'Días', align: 'right' },
      { key: 'gross', label: 'Devengado', type: 'currency', align: 'right' },
      { key: 'tax', label: 'Impuesto', type: 'currency', align: 'right' },
      { key: 'social', label: 'Seg. social', type: 'currency', align: 'right' },
      { key: 'other', label: 'Otras ded.', type: 'currency', align: 'right' },
      { key: 'net', label: 'Neto', type: 'currency', align: 'right' },
    ],
    rows,
  );
}

async function employeesReport(params: ReportParams) {
  const employees = await prisma.employee.findMany({
    orderBy: [{ active: 'desc' }, { firstName: 'asc' }],
  });
  const columns: ReportColumn[] = [
    { key: 'code', label: 'Código' },
    { key: 'employee', label: 'Empleado', width: 2 },
    { key: 'position', label: 'Cargo' },
    { key: 'department', label: 'Departamento' },
    { key: 'contract', label: 'Contrato' },
    { key: 'hireDate', label: 'Ingreso', type: 'date' },
    ...(params.salary
      ? [{ key: 'salary', label: 'Salario base', type: 'currency' as const, align: 'right' as const }]
      : []),
    { key: 'status', label: 'Estado' },
  ];
  const rows: ReportRow[] = employees.map((employee) => ({
    code: employee.code,
    employee: `${employee.firstName} ${employee.lastName}`,
    position: employee.position,
    department: employee.department,
    contract:
      employee.contractType === 'PERMANENT' ? 'Permanente' : employee.contractType === 'TEMPORARY' ? 'Temporal' : 'Por contrato',
    hireDate: fmt(employee.hireDate),
    ...(params.salary ? { salary: num(employee.baseSalary) } : {}),
    status: employee.active ? 'Activo' : 'Inactivo',
  }));
  return baseDataset(
    'employees',
    'Plantilla de Empleados',
    `${employees.length} trabajadores registrados${params.salary ? '' : ' · salarios restringidos'}`,
    columns,
    rows,
  );
}

async function systemUsersReport() {
  const users = await prisma.user.findMany({
    include: { role: true },
    orderBy: [{ active: 'desc' }, { fullName: 'asc' }],
  });
  const columns: ReportColumn[] = [
    { key: 'username', label: 'Usuario' },
    { key: 'fullName', label: 'Nombre completo', width: 2.2 },
    { key: 'role', label: 'Rol' },
    { key: 'department', label: 'Departamento' },
    { key: 'idNumber', label: 'Carnet' },
    { key: 'status', label: 'Estado' },
    { key: 'lastLogin', label: 'Último acceso', type: 'date' },
  ];
  const rows: ReportRow[] = users.map((user) => ({
    username: user.username,
    fullName: user.fullName,
    role: user.role.name,
    department: user.department ?? user.role.department ?? '',
    idNumber: user.idNumber ?? '',
    status: user.active ? 'Activo' : 'Inactivo',
    lastLogin: user.lastLoginAt ? user.lastLoginAt.toISOString() : '',
  }));
  return baseDataset(
    'system-users',
    'Usuarios y Roles',
    `${users.length} cuentas registradas · ${users.filter((user) => user.active).length} activas`,
    columns,
    rows,
  );
}

async function auditLogReport(params: ReportParams) {
  const { from, to } = parseRange(params);
  const logs = await prisma.auditLog.findMany({
    where: { createdAt: { gte: from, lte: to } },
    orderBy: { createdAt: 'desc' },
    take: 1000,
  });
  const columns: ReportColumn[] = [
    { key: 'date', label: 'Fecha', type: 'date' },
    { key: 'user', label: 'Usuario', width: 1.6 },
    { key: 'module', label: 'Módulo' },
    { key: 'action', label: 'Acción' },
    { key: 'entity', label: 'Entidad' },
    { key: 'reference', label: 'Referencia' },
    { key: 'ip', label: 'IP' },
  ];
  const rows: ReportRow[] = logs.map((log) => ({
    date: log.createdAt.toISOString(),
    user: log.userName ?? 'Sistema',
    module: log.module,
    action: log.action,
    entity: log.entity ?? '',
    reference: log.entityId ?? '',
    ip: log.ip ?? '',
  }));
  return baseDataset(
    'audit-log',
    'Bitácora de Auditoría',
    `${fmt(from)} al ${fmt(to)} · ${logs.length} registros`,
    columns,
    rows,
  );
}

async function budgetExecutionReport(params: ReportParams) {
  const budget = params.budgetId
    ? await prisma.budget.findUnique({
        where: { id: params.budgetId },
        include: { fiscalYear: true, lines: { include: { account: true, costCenter: true } } },
      })
    : await prisma.budget.findFirst({
        where: { status: 'APPROVED' },
        orderBy: { createdAt: 'desc' },
        include: { fiscalYear: true, lines: { include: { account: true, costCenter: true } } },
      });
  if (!budget) throw ApiError.notFound('No existen presupuestos aprobados.');
  const from = params.from ? startOfDay(params.from) : startOfDay(budget.fiscalYear.startDate);
  const to = params.to ? endOfDay(params.to) : endOfDay(budget.fiscalYear.endDate);
  const rows: ReportRow[] = [];
  for (const line of budget.lines) {
    const aggregate = await prisma.journalLine.aggregate({
      where: {
        accountId: line.accountId,
        ...(line.costCenterId ? { costCenterId: line.costCenterId } : {}),
        entry: { status: 'POSTED', date: { gte: from, lte: to } },
      },
      _sum: { debit: true, credit: true },
    });
    const actual = money(num(aggregate._sum.debit) - num(aggregate._sum.credit));
    const budgeted = num(line.annualAmount);
    rows.push({
      code: line.account.code,
      account: line.account.name,
      costCenter: line.costCenter?.name ?? 'General',
      budgeted,
      actual,
      available: money(budgeted - actual),
      execution: budgeted > 0 ? money((actual / budgeted) * 100) : 0,
    });
  }
  rows.push({
    label: 'Totales',
    _total: true,
    budgeted: money(rows.reduce((a, r) => a + num(r.budgeted), 0)),
    actual: money(rows.reduce((a, r) => a + num(r.actual), 0)),
    available: money(rows.reduce((a, r) => a + num(r.available), 0)),
  });
  return baseDataset(
    'budget-execution',
    'Ejecución Presupuestaria',
    `${budget.name} · ${budget.fiscalYear.name} · Del ${fmt(from)} al ${fmt(to)}`,
    [
      { key: 'code', label: 'Código' },
      { key: 'account', label: 'Cuenta', width: 2.4 },
      { key: 'costCenter', label: 'Centro de costo' },
      { key: 'budgeted', label: 'Presupuesto', type: 'currency', align: 'right' },
      { key: 'actual', label: 'Real', type: 'currency', align: 'right' },
      { key: 'available', label: 'Disponible', type: 'currency', align: 'right' },
      { key: 'execution', label: 'Ejecución %', type: 'percent', align: 'right' },
    ],
    rows,
  );
}

async function energyReport(params: ReportParams) {
  const { from, to } = parseRange(params);
  const rowsRaw = await prisma.energyConsumption.findMany({
    where: { date: { gte: from, lte: to } },
    include: { equipment: true },
    orderBy: [{ date: 'desc' }],
  });
  const typeLabels: Record<string, string> = {
    ELECTRICITY: 'Electricidad',
    WATER: 'Agua',
    FUEL: 'Combustible',
    GAS: 'Gas',
  };
  const rows: ReportRow[] = rowsRaw.map((row) => ({
    number: row.number,
    date: fmt(row.date),
    type: typeLabels[row.type] ?? row.type,
    area: row.area,
    equipment: row.equipment?.name ?? '',
    quantity: num(row.quantity),
    unit: row.unit,
    cost: num(row.cost),
  }));
  rows.push({
    label: 'Costo total',
    _total: true,
    cost: money(rows.reduce((a, r) => a + num(r.cost), 0)),
  });
  return baseDataset(
    'energy',
    'Consumos Energéticos',
    `Del ${fmt(from)} al ${fmt(to)} · ${rowsRaw.length} registros`,
    [
      { key: 'number', label: 'Registro' },
      { key: 'date', label: 'Fecha', type: 'date' },
      { key: 'type', label: 'Tipo' },
      { key: 'area', label: 'Área' },
      { key: 'equipment', label: 'Equipo' },
      { key: 'quantity', label: 'Cantidad', type: 'number', align: 'right' },
      { key: 'unit', label: 'Unidad' },
      { key: 'cost', label: 'Costo', type: 'currency', align: 'right' },
    ],
    rows,
  );
}

async function cashbookReport(params: ReportParams) {
  const { from, to } = parseRange(params);
  const where = params.bankAccountId ? { bankAccountId: params.bankAccountId } : {};
  const [receipts, payments, bankAccounts] = await Promise.all([
    prisma.receipt.findMany({
      where: { ...where, status: 'ISSUED', date: { gte: from, lte: to } },
      include: { bankAccount: true, customer: true },
    }),
    prisma.payment.findMany({
      where: { ...where, status: 'ISSUED', date: { gte: from, lte: to } },
      include: { bankAccount: true },
    }),
    prisma.bankAccount.findMany(),
  ]);
  const bankMap = new Map(bankAccounts.map((b) => [b.id, b]));
  const transactions = [
    ...receipts.map((r) => ({
      date: r.date,
      type: 'Cobro',
      number: r.number,
      description: r.customer.name,
      bank: r.bankAccount.name,
      inflow: num(r.amount),
      outflow: 0,
    })),
    ...payments.map((p) => ({
      date: p.date,
      type: 'Pago',
      number: p.number,
      description: `${p.beneficiary} · ${p.concept}`,
      bank: p.bankAccount.name,
      inflow: 0,
      outflow: num(p.amount),
    })),
  ].sort((a, b) => a.date.getTime() - b.date.getTime());
  const rows: ReportRow[] = transactions.map((t) => ({
    date: fmt(t.date),
    type: t.type,
    number: t.number,
    description: t.description,
    bank: t.bank,
    inflow: t.inflow,
    outflow: t.outflow,
  }));
  rows.push({
    label: 'Totales',
    _total: true,
    inflow: money(rows.reduce((a, r) => a + num(r.inflow), 0)),
    outflow: money(rows.reduce((a, r) => a + num(r.outflow), 0)),
  });
  const bank = params.bankAccountId ? bankMap.get(params.bankAccountId) : null;
  return baseDataset(
    'cashbook',
    'Libro de Caja y Banco',
    `${bank ? `${bank.name} · ` : 'Todas las cuentas · '}Del ${fmt(from)} al ${fmt(to)}`,
    [
      { key: 'date', label: 'Fecha', type: 'date' },
      { key: 'type', label: 'Tipo' },
      { key: 'number', label: 'Documento' },
      { key: 'description', label: 'Descripción', width: 2.5 },
      { key: 'bank', label: 'Cuenta' },
      { key: 'inflow', label: 'Entradas', type: 'currency', align: 'right' },
      { key: 'outflow', label: 'Salidas', type: 'currency', align: 'right' },
    ],
    rows,
  );
}

export async function buildReport(slug: string, params: ReportParams): Promise<ReportDataset> {
  switch (slug) {
    case 'journal':
      return journalReport(params);
    case 'ledger':
      return ledgerReport(params);
    case 'trial-balance':
      return trialBalanceReport(params);
    case 'balance-sheet':
      return balanceSheetReport(params);
    case 'income-statement':
      return incomeStatementReport(params);
    case 'invoices':
      return invoicesReport(params);
    case 'receivables':
      return receivablesReport(params);
    case 'stock':
      return stockReport();
    case 'fixed-assets':
      return fixedAssetsReport();
    case 'depreciation':
      return depreciationReport(params);
    case 'employees':
      return employeesReport(params);
    case 'payroll':
      return payrollReport(params);
    case 'budget-execution':
      return budgetExecutionReport(params);
    case 'energy':
      return energyReport(params);
    case 'cashbook':
      return cashbookReport(params);
    case 'system-users':
      return systemUsersReport();
    case 'audit-log':
      return auditLogReport(params);
    default:
      throw ApiError.notFound('El reporte solicitado no existe.');
  }
}
