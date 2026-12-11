import seed from '../demo-seed.json';

/**
 * Almacén de datos de la demostración pública.
 *
 * La web estática de GitHub Pages no puede ejecutar la API ni PostgreSQL, por
 * lo que este módulo emula la capa de datos en el navegador. El estado se
 * guarda en localStorage, arranca con la configuración base (usuarios, roles,
 * catálogos) y sin actividad, y se mantiene entre visitas.
 *
 * Mantenimiento automático:
 *  - cada 2 meses se borra la actividad (documentos, asientos, movimientos…);
 *  - a los 366 días se formatea el sitio y solo se conservan usuarios,
 *    credenciales y configuración base.
 */

export type Row = Record<string, any>;

const STORAGE_KEY = 'sihgem.demo.state.v1';
const RESET_MONTHS = 2;
const FORMAT_DAYS = 366;
/** Días de prueba de la demostración pública antes de pedir el paquete de instalación. */
export const TRIAL_DAYS = 45;
const DAY_MS = 24 * 60 * 60 * 1000;

const CLONE = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const addMonths = (date: Date, months: number): Date => {
  const next = new Date(date);
  next.setMonth(next.getMonth() + months);
  return next;
};

const addDays = (date: Date, days: number): Date => new Date(date.getTime() + days * DAY_MS);

const seedData = seed as unknown as Row;

const DEMO_PASSWORDS: Record<string, string> = {
  Administrador: 'Admin27*',
};

const passwordFor = (username: string): string =>
  DEMO_PASSWORDS[username] ?? 'Sihgem27*';

export interface DemoState {
  version: number;
  meta: {
    cycleStartedAt: string;
    lastResetAt: string | null;
    lastFormatAt: string | null;
    /** Inicio del período de prueba de 45 días (no lo reinicia el mantenimiento). */
    trialStartedAt: string;
  };
  entity: Row;
  fiscalYears: Row[];
  accounts: Row[];
  costCenters: Row[];
  expenseElements: Row[];
  warehouses: Row[];
  products: Row[];
  customers: Row[];
  bankAccounts: Row[];
  employees: Row[];
  energyEquipment: Row[];
  vehicles: Row[];
  roles: Row[];
  permissions: Row[];
  users: Row[];
  payrollSettings: Row | null;
  sequences: Record<string, number>;
  journalEntries: Row[];
  invoices: Row[];
  creditNotes: Row[];
  receipts: Row[];
  payments: Row[];
  loans: Row[];
  fixedAssets: Row[];
  payrollPeriods: Row[];
  budgets: Row[];
  costDistributions: Row[];
  productionCosts: Row[];
  energyConsumptions: Row[];
  trips: Row[];
  inventoryMovements: Row[];
  inventoryStock: Row[];
  inventoryLots: Row[];
  auditLogs: Row[];
}

const buildInitialState = (): DemoState => {
  const now = new Date().toISOString();
  const users = (seedData.users as Row[]).map((user) => ({
    ...user,
    lastLoginAt: null,
    demoPassword: passwordFor(user.username),
  }));

  return {
    version: 1,
    meta: { cycleStartedAt: now, lastResetAt: null, lastFormatAt: null, trialStartedAt: now },
    entity: CLONE(seedData.entity),
    fiscalYears: CLONE(seedData.fiscalYears),
    accounts: CLONE(seedData.accounts),
    costCenters: CLONE(seedData.costCenters),
    expenseElements: CLONE(seedData.expenseElements),
    warehouses: CLONE(seedData.warehouses),
    products: CLONE(seedData.products),
    customers: CLONE(seedData.customers),
    bankAccounts: CLONE(seedData.bankAccounts),
    employees: CLONE(seedData.employees),
    energyEquipment: CLONE(seedData.energyEquipment),
    vehicles: CLONE(seedData.vehicles),
    roles: CLONE(seedData.roles),
    permissions: CLONE(seedData.permissions),
    users,
    payrollSettings: CLONE(seedData.payrollSettings),
    sequences: {},
    journalEntries: [],
    invoices: [],
    creditNotes: [],
    receipts: [],
    payments: [],
    loans: [],
    fixedAssets: [],
    payrollPeriods: [],
    budgets: [],
    costDistributions: [],
    productionCosts: [],
    energyConsumptions: [],
    trips: [],
    inventoryMovements: [],
    inventoryStock: [],
    inventoryLots: [],
    auditLogs: [],
  };
};

const EVENT_RESET = 'sihgem:demo-reset';

const notifyReset = (kind: 'reset' | 'format') => {
  try {
    window.dispatchEvent(new CustomEvent(EVENT_RESET, { detail: kind }));
  } catch {
    /* entorno sin window */
  }
};

/** Borra toda la actividad conservando usuarios, catálogos y configuración. */
const resetActivity = (state: DemoState): void => {
  state.journalEntries = [];
  state.invoices = [];
  state.creditNotes = [];
  state.receipts = [];
  state.payments = [];
  state.loans = [];
  state.fixedAssets = [];
  state.payrollPeriods = [];
  state.budgets = [];
  state.costDistributions = [];
  state.productionCosts = [];
  state.energyConsumptions = [];
  state.trips = [];
  state.inventoryMovements = [];
  state.inventoryStock = [];
  state.inventoryLots = [];
  state.auditLogs = [];
  state.sequences = {};
  state.bankAccounts = state.bankAccounts.map((bank) => ({
    ...bank,
    currentBalance: Number(bank.openingBalance) || 0,
  }));
  state.users = state.users.map((user) => ({ ...user, lastLoginAt: null }));
  state.employees = state.employees.map((employee) => ({
    ...employee,
    pendingApproval: false,
    pendingDeletion: false,
    pendingDeletionAt: null,
    pendingDeletionById: null,
    pendingRole: null,
    pendingPermissions: null,
  }));
};

/** Formateo anual: además de la actividad elimina los datos maestros operativos. */
const formatState = (state: DemoState): void => {
  resetActivity(state);
  state.customers = [];
  state.products = [];
  state.warehouses = [];
  state.bankAccounts = [];
  state.employees = [];
  state.energyEquipment = [];
  state.vehicles = [];
  state.users = state.users.map((user) => ({ ...user, employeeId: null }));
};

const applyMaintenance = (state: DemoState): boolean => {
  const now = new Date();
  const cycleStarted = new Date(state.meta.cycleStartedAt);
  let dirty = false;

  if (now >= addDays(cycleStarted, FORMAT_DAYS)) {
    formatState(state);
    state.meta.cycleStartedAt = now.toISOString();
    state.meta.lastResetAt = now.toISOString();
    state.meta.lastFormatAt = now.toISOString();
    dirty = true;
    notifyReset('format');
  } else {
    const lastReset = state.meta.lastResetAt ? new Date(state.meta.lastResetAt) : cycleStarted;
    if (now >= addMonths(lastReset, RESET_MONTHS)) {
      resetActivity(state);
      state.meta.lastResetAt = now.toISOString();
      dirty = true;
      notifyReset('reset');
    }
  }

  return dirty;
};

const save = (state: DemoState): void => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* almacenamiento no disponible */
  }
};

let cache: DemoState | null = null;

export const loadState = (): DemoState => {
  if (cache) return cache;
  let state: DemoState | null = null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) state = JSON.parse(raw) as DemoState;
  } catch {
    state = null;
  }
  if (!state || !state.meta || state.version !== 1) state = buildInitialState();
  if (!state.meta.trialStartedAt) {
    // Compatibilidad con estados guardados antes del período de prueba.
    state.meta.trialStartedAt = new Date().toISOString();
    save(state);
  }
  if (applyMaintenance(state)) save(state);
  cache = state;
  return state;
};

export const saveState = (state: DemoState): void => {
  save(state);
};

export const resetDemo = (mode: 'reset' | 'format' = 'reset'): void => {
  const state = loadState();
  if (mode === 'format') {
    formatState(state);
    const now = new Date().toISOString();
    state.meta.cycleStartedAt = now;
    state.meta.lastResetAt = now;
    state.meta.lastFormatAt = now;
  } else {
    resetActivity(state);
    state.meta.lastResetAt = new Date().toISOString();
  }
  save(state);
  notifyReset(mode);
};

export const DEMO_EVENT_RESET = EVENT_RESET;

/**
 * Estado del período de prueba de la demostración pública.
 * Pasados TRIAL_DAYS desde el primer uso se debe solicitar el paquete de
 * instalación; el mantenimiento periódico no reinicia este contador.
 */
export const trialStatus = (state: DemoState): {
  startedAt: string;
  expiresAt: string;
  daysLeft: number;
  expired: boolean;
} => {
  const started = new Date(state.meta.trialStartedAt);
  const expires = addDays(started, TRIAL_DAYS);
  const remaining = expires.getTime() - Date.now();
  return {
    startedAt: started.toISOString(),
    expiresAt: expires.toISOString(),
    daysLeft: Math.max(0, Math.ceil(remaining / DAY_MS)),
    expired: remaining <= 0,
  };
};

/** Identificadores y secuencias. */
export const uid = (prefix = 'id'): string =>
  `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export const nextSequence = (state: DemoState, key: string): number => {
  const next = (state.sequences[key] ?? 0) + 1;
  state.sequences[key] = next;
  return next;
};

export const nextNumber = (
  state: DemoState,
  key: string,
  prefix: string,
  width = 5,
): string => `${prefix}-${String(nextSequence(state, key)).padStart(width, '0')}`;

/** Utilidades numéricas y de fechas. */
export const num = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value.replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

export const money = (value: number): number => Math.round(value * 100) / 100;

export const todayISO = (): string => new Date().toISOString().slice(0, 10);

export const dayStart = (value: string): Date => new Date(`${value}T00:00:00`);

export const dayEnd = (value: string): Date => new Date(`${value}T23:59:59.999`);

export const inRange = (value: unknown, from?: string | null, to?: string | null): boolean => {
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return true;
  if (from && date < dayStart(from)) return false;
  if (to && date > dayEnd(to)) return false;
  return true;
};

export const sortByDateDesc = (rows: Row[]): Row[] =>
  [...rows].sort((a, b) => new Date(b.date ?? b.createdAt ?? 0).getTime() - new Date(a.date ?? a.createdAt ?? 0).getTime());

export const sortByCreatedDesc = (rows: Row[]): Row[] =>
  [...rows].sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime());

/** Registro de auditoría y notificaciones derivadas. */
export const audit = (
  state: DemoState,
  user: Row | null,
  entry: {
    module: string;
    action: string;
    entity?: string;
    entityId?: string;
    detail?: unknown;
  },
): void => {
  state.auditLogs.unshift({
    id: uid('aud'),
    createdAt: new Date().toISOString(),
    userName: user ? `${user.fullName} (${user.username})` : 'Sistema',
    module: entry.module,
    action: entry.action,
    entity: entry.entity ?? null,
    entityId: entry.entityId ?? null,
    detail: entry.detail ?? null,
    ip: '127.0.0.1',
  });
  if (state.auditLogs.length > 2000) state.auditLogs.length = 2000;
};

export const MODULE_LABELS: Record<string, string> = {
  auth: 'Seguridad',
  security: 'Seguridad',
  config: 'Configuración',
  accounting: 'Contabilidad',
  billing: 'Facturación',
  finance: 'Finanzas',
  inventory: 'Inventarios',
  assets: 'Activos fijos',
  payroll: 'Nómina',
  budgets: 'Presupuestos',
  costs: 'Costos',
  energy: 'Gestión energética',
  reports: 'Reportes',
  backups: 'Respaldos',
  dashboard: 'Panel',
};
