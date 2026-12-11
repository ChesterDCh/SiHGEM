import fs from 'fs';
import path from 'path';
import { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { ApiError } from '../lib/errors';
import { createZip, readZip } from '../lib/zip';

export interface BackupModule {
  key: string;
  label: string;
  file: string;
  tables: string[];
}

/** Módulos respaldables y las tablas que los componen. */
export const BACKUP_MODULES: BackupModule[] = [
  { key: 'security', label: 'Seguridad y Auditoría', file: 'Seguridad', tables: ['roles', 'permissions', 'role_permissions', 'users', 'audit_logs'] },
  { key: 'config', label: 'Configuración', file: 'Configuracion', tables: ['entity_config', 'maintenance_state', 'fiscal_years', 'accounts', 'cost_centers', 'expense_elements', 'sequences'] },
  { key: 'accounting', label: 'Contabilidad', file: 'Contabilidad', tables: ['journal_entries', 'journal_lines'] },
  { key: 'billing', label: 'Facturación', file: 'Facturacion', tables: ['customers', 'invoices', 'invoice_lines', 'credit_notes'] },
  { key: 'finance', label: 'Finanzas', file: 'Finanzas', tables: ['bank_accounts', 'receipts', 'payments', 'loans', 'loan_installments'] },
  { key: 'inventory', label: 'Inventarios', file: 'Inventarios', tables: ['products', 'warehouses', 'inventory_stock', 'inventory_lots', 'inventory_movements'] },
  { key: 'assets', label: 'Activos Fijos', file: 'Activos', tables: ['fixed_assets', 'asset_depreciations'] },
  { key: 'payroll', label: 'Nómina', file: 'Nomina', tables: ['employees', 'payroll_settings', 'payroll_periods', 'payroll_items'] },
  { key: 'budgets', label: 'Presupuestos', file: 'Presupuestos', tables: ['budgets', 'budget_lines'] },
  { key: 'costs', label: 'Costos', file: 'Costos', tables: ['cost_distributions', 'cost_distribution_lines', 'production_costs'] },
  { key: 'energy', label: 'Gestión Energética', file: 'Energia', tables: ['energy_equipment', 'energy_consumptions', 'vehicles', 'trip_sheets'] },
];

/** Orden seguro para restaurar respetando claves foráneas. */
const RESTORE_ORDER = [
  'roles', 'permissions', 'role_permissions', 'users',
  'entity_config', 'maintenance_state', 'fiscal_years', 'accounts', 'cost_centers', 'expense_elements', 'sequences',
  'customers', 'warehouses', 'products', 'inventory_stock', 'inventory_lots',
  'bank_accounts', 'employees', 'payroll_settings', 'energy_equipment', 'vehicles',
  'journal_entries', 'journal_lines',
  'invoices', 'invoice_lines', 'credit_notes',
  'receipts', 'payments', 'loans', 'loan_installments',
  'inventory_movements',
  'fixed_assets', 'asset_depreciations',
  'payroll_periods', 'payroll_items',
  'budgets', 'budget_lines',
  'cost_distributions', 'cost_distribution_lines', 'production_costs',
  'energy_consumptions', 'trip_sheets',
  'audit_logs',
];

const BACKUP_DIR = path.resolve(__dirname, '../../backups');
const MODULE_KEYS = new Set(BACKUP_MODULES.map((module) => module.key));

const ensureDir = () => fs.mkdirSync(BACKUP_DIR, { recursive: true });

const escapeXml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const unescapeXml = (value: string) =>
  value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

const serializeValue = (value: unknown): { text?: string; isNull: boolean } => {
  if (value === null || value === undefined) return { isNull: true };
  if (value instanceof Date) return { isNull: false, text: value.toISOString() };
  if (Prisma.Decimal.isDecimal(value)) return { isNull: false, text: value.toString() };
  if (typeof value === 'bigint') return { isNull: false, text: value.toString() };
  if (typeof value === 'object') return { isNull: false, text: JSON.stringify(value) };
  return { isNull: false, text: String(value) };
};

export type BackupScope = 'general' | string;

export async function buildBackupXml(scope: BackupScope, user: string): Promise<string> {
  const module = scope === 'general' ? null : BACKUP_MODULES.find((item) => item.key === scope);
  if (scope !== 'general' && !module) throw ApiError.badRequest('Módulo de respaldo desconocido.');
  const tables = (module ? module.tables : RESTORE_ORDER).slice().sort(
    (a, b) => RESTORE_ORDER.indexOf(a) - RESTORE_ORDER.indexOf(b),
  );

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<SiHGEM version="1.0" scope="${escapeXml(scope)}" module="${escapeXml(module?.key ?? '')}" user="${escapeXml(user)}" createdAt="${new Date().toISOString()}">`,
  ];

  for (const table of tables) {
    const rows = await prisma.$queryRawUnsafe<Array<Record<string, unknown>>>(`SELECT * FROM "${table}"`);
    lines.push(`  <table name="${table}" rows="${rows.length}">`);
    for (const row of rows) {
      lines.push('    <row>');
      for (const [column, value] of Object.entries(row)) {
        const serialized = serializeValue(value);
        if (serialized.isNull) lines.push(`      <field name="${column}" null="true" />`);
        else lines.push(`      <field name="${column}">${escapeXml(serialized.text ?? '')}</field>`);
      }
      lines.push('    </row>');
    }
    lines.push('  </table>');
  }

  lines.push('</SiHGEM>');
  return lines.join('\n');
}

export interface BackupFile {
  name: string;
  data: Buffer;
}

export async function createBackupZip(scope: BackupScope, user: string): Promise<BackupFile> {
  const xml = await buildBackupXml(scope, user);
  const stamp = new Date().toISOString().slice(0, 10);
  const module = scope === 'general' ? null : BACKUP_MODULES.find((item) => item.key === scope);
  const suffix = module ? `_${module.file}` : '';
  const name = `SiHGEM_Backup_${user.replace(/[^A-Za-z0-9_-]/g, '') || 'Usuario'}_${stamp}${suffix}.zip`;
  return { name, data: createZip([{ name: 'SiHGEM_Backup.xml', data: Buffer.from(xml, 'utf8') }]) };
}

interface ParsedBackup {
  scope: string;
  module: string;
  user: string;
  createdAt: string;
  tables: Array<{ name: string; rows: Array<Record<string, string | null>> }>;
}

const parseBackupXml = (xml: string): ParsedBackup => {
  const root = /<(?:SiHGEM|SHGEM)\b([^>]*)>/.exec(xml);
  if (!root) throw ApiError.badRequest('El XML del respaldo no tiene la estructura de SiHGEM.');
  const attr = (name: string) => new RegExp(`${name}="([^"]*)"`).exec(root[1])?.[1] ?? '';

  const tables: ParsedBackup['tables'] = [];
  const tableRegex = /<table name="([^"]+)"[^>]*>([\s\S]*?)<\/table>/g;
  let tableMatch: RegExpExecArray | null;
  while ((tableMatch = tableRegex.exec(xml))) {
    const rows: Array<Record<string, string | null>> = [];
    const rowRegex = /<row>([\s\S]*?)<\/row>/g;
    let rowMatch: RegExpExecArray | null;
    while ((rowMatch = rowRegex.exec(tableMatch[2]))) {
      const row: Record<string, string | null> = {};
      const fieldRegex = /<field name="([^"]+)"(?: null="true")?\s*(?:\/>|>([\s\S]*?)<\/field>)/g;
      let fieldMatch: RegExpExecArray | null;
      while ((fieldMatch = fieldRegex.exec(rowMatch[1]))) {
        row[fieldMatch[1]] = fieldMatch[2] === undefined ? null : unescapeXml(fieldMatch[2]);
      }
      rows.push(row);
    }
    tables.push({ name: tableMatch[1], rows });
  }

  return {
    scope: unescapeXml(attr('scope')),
    module: unescapeXml(attr('module')),
    user: unescapeXml(attr('user')),
    createdAt: attr('createdAt'),
    tables,
  };
};

export interface RestoreTableReport {
  table: string;
  inserted: number;
  skipped: number;
  failed: number;
  error?: string;
}

export interface RestoreReport {
  source: { user: string; scope: string; module: string; createdAt: string };
  tables: RestoreTableReport[];
  totals: { inserted: number; skipped: number; failed: number };
}

const tableColumns = async (table: string): Promise<Map<string, string>> => {
  const rows = await prisma.$queryRawUnsafe<Array<{ column_name: string; udt_name: string }>>(
    `SELECT column_name, udt_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1`,
    table,
  );
  return new Map(rows.map((row) => [row.column_name, row.udt_name]));
};

const castType = (type: string) => (/[A-Z]/.test(type) ? `"${type}"` : type);

const insertRow = async (
  table: string,
  row: Record<string, string | null>,
  columns: Map<string, string>,
): Promise<number> => {
  const fields = Object.keys(row).filter((key) => columns.has(key));
  if (!fields.length) return 0;
  const placeholders = fields.map((field, index) => `$${index + 1}::${castType(columns.get(field)!)}`);
  const sql = `INSERT INTO "${table}" (${fields.map((field) => `"${field}"`).join(', ')}) VALUES (${placeholders.join(', ')}) ON CONFLICT DO NOTHING`;
  return prisma.$executeRawUnsafe(sql, ...fields.map((field) => row[field]));
};

export async function restoreBackup(zipBuffer: Buffer): Promise<RestoreReport> {
  let entries;
  try {
    entries = readZip(zipBuffer);
  } catch {
    throw ApiError.badRequest('El archivo no es un ZIP válido.');
  }
  const xmlEntry = entries.find((entry) => entry.name.toLowerCase().endsWith('.xml'));
  if (!xmlEntry) throw ApiError.badRequest('El ZIP no contiene el XML de respaldo de SiHGEM.');

  const parsed = parseBackupXml(xmlEntry.data.toString('utf8'));
  const known = new Set(RESTORE_ORDER);
  const tables = parsed.tables
    .filter((table) => known.has(table.name))
    .sort((a, b) => RESTORE_ORDER.indexOf(a.name) - RESTORE_ORDER.indexOf(b.name));
  if (!tables.length) throw ApiError.badRequest('El respaldo no contiene tablas reconocidas de SiHGEM.');

  const reports = new Map<string, RestoreTableReport>();
  const retry: Array<{ table: string; row: Record<string, string | null> }> = [];

  for (const table of tables) {
    reports.set(table.name, { table: table.name, inserted: 0, skipped: 0, failed: 0 });
    const columns = await tableColumns(table.name);
    if (!columns.size) continue;

    for (const row of table.rows) {
      try {
        const inserted = await insertRow(table.name, row, columns);
        const report = reports.get(table.name)!;
        if (inserted > 0) report.inserted += 1;
        else report.skipped += 1;
      } catch {
        retry.push({ table: table.name, row });
      }
    }
  }

  // Segunda pasada: resuelve dependencias circulares entre tablas.
  for (const pending of retry) {
    const report = reports.get(pending.table)!;
    const columns = await tableColumns(pending.table);
    try {
      const inserted = await insertRow(pending.table, pending.row, columns);
      if (inserted > 0) report.inserted += 1;
      else report.skipped += 1;
    } catch (error) {
      report.failed += 1;
      if (!report.error) {
        const message = error instanceof Error ? error.message : 'Error al insertar.';
        report.error = (message.split('\n').find((line) => line.trim()) ?? message).slice(0, 300);
      }
    }
  }

  const tableReports = [...reports.values()].filter((report) => report.inserted + report.skipped + report.failed > 0);
  return {
    source: { user: parsed.user, scope: parsed.scope, module: parsed.module, createdAt: parsed.createdAt },
    tables: tableReports,
    totals: tableReports.reduce(
      (acc, report) => ({
        inserted: acc.inserted + report.inserted,
        skipped: acc.skipped + report.skipped,
        failed: acc.failed + report.failed,
      }),
      { inserted: 0, skipped: 0, failed: 0 },
    ),
  };
}

// ── Copias almacenadas y automáticas ──────────────────────────

export const listStoredBackups = () => {
  ensureDir();
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((name) => name.endsWith('.zip'))
    .map((name) => {
      const stat = fs.statSync(path.join(BACKUP_DIR, name));
      return { name, size: stat.size, createdAt: stat.mtime.toISOString() };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
};

export const readStoredBackup = (name: string): Buffer => {
  const safe = path.basename(name);
  if (safe !== name || !/^(?:SiHGEM|SHGEM)_Backup_[A-Za-z0-9_-]+\.zip$/.test(safe)) {
    throw ApiError.badRequest('Nombre de copia inválido.');
  }
  const full = path.join(BACKUP_DIR, safe);
  if (!fs.existsSync(full)) throw ApiError.notFound('La copia de seguridad no existe.');
  return fs.readFileSync(full);
};

/**
 * Garantiza las copias automáticas del período: una por módulo cada mes
 * y una general por año. Devuelve los nombres creados.
 */
export async function ensureScheduledBackups(): Promise<string[]> {
  ensureDir();
  const created: string[] = [];
  const now = new Date();
  const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const year = String(now.getFullYear());

  for (const module of BACKUP_MODULES) {
    const name = `SiHGEM_Backup_Sistema_${month}_Mensual_${module.file}.zip`;
    if (fs.existsSync(path.join(BACKUP_DIR, name))) continue;
    const { data } = await createBackupZip(module.key, 'Sistema');
    fs.writeFileSync(path.join(BACKUP_DIR, name), data);
    created.push(name);
  }

  const annual = `SiHGEM_Backup_Sistema_${year}_Anual_General.zip`;
  if (!fs.existsSync(path.join(BACKUP_DIR, annual))) {
    const { data } = await createBackupZip('general', 'Sistema');
    fs.writeFileSync(path.join(BACKUP_DIR, annual), data);
    created.push(annual);
  }

  return created;
}

/** Ejecuta las copias automáticas al arrancar y cada 6 horas. */
export function startBackupScheduler(): void {
  const run = () => {
    void ensureScheduledBackups()
      .then((created) => {
        if (created.length) console.log(`[SiHGEM] Copias automáticas generadas: ${created.length}.`);
      })
      .catch((error) => console.error('[SiHGEM] Error al generar copias automáticas:', error));
  };
  run();
  const timer = setInterval(run, 6 * 60 * 60 * 1000);
  timer.unref();
}

export const isKnownModule = (key: string) => MODULE_KEYS.has(key);
