const moneyFormatter = new Intl.NumberFormat('es-ES', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const numberFormatter = new Intl.NumberFormat('es-ES', {
  maximumFractionDigits: 2,
});

export const num = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const fmtMoney = (value: unknown, symbol = '$'): string =>
  `${symbol} ${moneyFormatter.format(num(value))}`;

export const fmtMoneyCompact = (value: unknown, symbol = '$'): string => {
  const amount = num(value);
  const absolute = Math.abs(amount);
  if (absolute >= 1_000_000) return `${symbol} ${(amount / 1_000_000).toFixed(2)} M`;
  if (absolute >= 1_000) return `${symbol} ${(amount / 1_000).toFixed(1)} mil`;
  return `${symbol} ${moneyFormatter.format(amount)}`;
};

export const fmtNumber = (value: unknown): string => numberFormatter.format(num(value));

export const fmtPercent = (value: unknown): string => `${numberFormatter.format(num(value))} %`;

export const fmtDate = (value: unknown): string => {
  if (!value) return '—';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

export const fmtDateTime = (value: unknown): string => {
  if (!value) return '—';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const fmtLongDate = (value: unknown): string => {
  if (!value) return '—';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
};

const pad = (value: number): string => String(value).padStart(2, '0');

export const todayInput = (date = new Date()): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const monthInput = (date = new Date()): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;

export const firstDayOfYearInput = (): string => `${new Date().getFullYear()}-01-01`;

export const isoDate = (value: string): string => value;

export const invoiceBalance = (invoice: Record<string, unknown>): number =>
  Math.max(0, num(invoice.total) - num(invoice.paidAmount) - num(invoice.creditAmount));

export const percent = (part: unknown, total: unknown): number =>
  num(total) > 0 ? (num(part) / num(total)) * 100 : 0;

export const classNames = (...values: Array<string | false | null | undefined>): string =>
  values.filter(Boolean).join(' ');

export const statusTone = (status?: string | null): string => {
  switch ((status ?? '').toUpperCase()) {
    case 'PAID':
    case 'APPROVED':
    case 'POSTED':
    case 'ACTIVE':
    case 'ISSUED':
    case 'RECONCILED':
      return 'badge-green';
    case 'PARTIAL':
    case 'CALCULATED':
    case 'DRAFT':
    case 'OPEN':
      return 'badge-amber';
    case 'VOID':
    case 'CLOSED':
    case 'DISPOSED':
      return 'badge-red';
    case 'BANK':
      return 'badge-blue';
    case 'CASH':
      return 'badge-violet';
    case 'IN':
    case 'INCOME':
      return 'badge-green';
    case 'OUT':
    case 'EXPENSE':
      return 'badge-red';
    case 'ADJUSTMENT':
      return 'badge-amber';
    default:
      return 'badge-slate';
  }
};

export const statusLabel = (status?: string | null): string => {
  const labels: Record<string, string> = {
    DRAFT: 'Borrador',
    ISSUED: 'Emitida',
    PARTIAL: 'Parcial',
    PAID: 'Pagada',
    VOID: 'Anulada',
    POSTED: 'Contabilizado',
    CALCULATED: 'Calculada',
    APPROVED: 'Aprobado',
    CLOSED: 'Cerrado',
    OPEN: 'Abierto',
    ACTIVE: 'Activo',
    DISPOSED: 'Dado de baja',
    BANK: 'Banco',
    CASH: 'Caja',
    IN: 'Entrada',
    OUT: 'Salida',
    ADJUSTMENT: 'Ajuste',
    SALE: 'Venta',
    SERVICE: 'Servicio',
    PRODUCT: 'Producto',
    PERMANENT: 'Permanente',
    TEMPORARY: 'Temporal',
    CONTRACT: 'Contrato',
    CREDIT: 'Crédito',
    DEBIT: 'Débito',
    RECEIPT: 'Cobro',
    PAYMENT: 'Pago',
    TRANSFER: 'Transferencia',
    CHECK: 'Cheque',
    CARD: 'Tarjeta',
    ELECTRICITY: 'Electricidad',
    WATER: 'Agua',
    FUEL: 'Combustible',
    GAS: 'Gas',
    DIESEL: 'Diésel',
    GASOLINE: 'Gasolina',
    LPG: 'GLP',
    ELECTRIC: 'Eléctrico',
    ASSET: 'Activo',
    LIABILITY: 'Pasivo',
    EQUITY: 'Patrimonio',
    INCOME: 'Ingreso',
    EXPENSE: 'Gasto',
    COST: 'Costo',
    MANUAL: 'Manual',
    OPENING: 'Apertura',
    INVOICE: 'Factura',
    PAYROLL: 'Nómina',
    DEPRECIATION: 'Depreciación',
    INVENTORY: 'Inventario',
    ENERGY: 'Energía',
    NOTE: 'Nota',
    LOAN: 'Crédito',
    PRODUCTION: 'Producción',
    DISPOSAL: 'Baja',
    OTHER: 'Otro',
  };
  if (!status) return '—';
  return labels[status.toUpperCase()] ?? status;
};

export const initials = (name?: string | null): string => {
  if (!name) return 'SG';
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
};

export const safeArray = <T,>(value: T[] | null | undefined): T[] => value ?? [];
