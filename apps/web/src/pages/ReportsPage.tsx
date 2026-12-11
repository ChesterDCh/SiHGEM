import { useMemo, useState } from 'react';
import {
  CalendarRange,
  Download,
  FileBarChart2,
  FileSpreadsheet,
  FileText,
  Filter,
  Printer,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { Card, CardHeader, EmptyState, ErrorBox, Field, LoadingBlock, PageHeader, Spinner } from '../components/ui';
import { useToast } from '../components/Toast';
import { api, downloadFile, qs } from '../lib/api';
import { fmtDate, fmtMoney, fmtNumber, fmtPercent } from '../lib/format';
import { useFetch } from '../lib/hooks';
import type { EntityConfig, Masters, ReportCatalogItem, ReportDataset, ReportRow, Row } from '../types';

const CATEGORY_TONES: Record<string, string> = {
  Contabilidad: 'bg-blue-50 text-blue-700 border-blue-100',
  'Estados financieros': 'bg-violet-50 text-violet-700 border-violet-100',
  Facturación: 'bg-cyan-50 text-cyan-700 border-cyan-100',
  Finanzas: 'bg-emerald-50 text-emerald-700 border-emerald-100',
  Inventarios: 'bg-sky-50 text-sky-700 border-sky-100',
  'Activos fijos': 'bg-slate-100 text-slate-700 border-slate-200',
  Nómina: 'bg-rose-50 text-rose-700 border-rose-100',
  Presupuestos: 'bg-amber-50 text-amber-700 border-amber-100',
  Energía: 'bg-yellow-50 text-yellow-700 border-yellow-100',
  Sistema: 'bg-slate-100 text-slate-700 border-slate-300',
};

const needs = (item: ReportCatalogItem | null, param: string) => Boolean(item?.params?.includes(param));

function cellValue(row: ReportRow, key: string, type?: string) {
  const value = row[key];
  if (value === null || value === undefined || value === '') return '—';
  if (type === 'currency') return fmtMoney(value);
  if (type === 'number') return fmtNumber(value);
  if (type === 'percent') return fmtPercent(value);
  if (type === 'date') return fmtDate(value);
  return String(value);
}

function ReportTable({ dataset }: { dataset: ReportDataset }) {
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            {dataset.columns.map((column) => (
              <th key={column.key} className={column.align === 'right' ? 'text-right' : column.align === 'center' ? 'text-center' : undefined}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {dataset.rows.map((row, index) => {
            if (row._header) {
              return (
                <tr key={index} className="bg-slate-100/80">
                  <td colSpan={dataset.columns.length} className="py-2 text-[10.5px] font-bold uppercase tracking-wide text-slate-600">
                    {row.label}
                  </td>
                </tr>
              );
            }
            if (row._total) {
              return (
                <tr key={index} className="border-t border-slate-300 bg-slate-50 font-bold">
                  {dataset.columns.map((column, columnIndex) => {
                    const value = columnIndex === 0 && row[column.key] === undefined ? row.label : row[column.key];
                    return (
                      <td key={column.key} className={column.align === 'right' ? 'num text-[12px] font-bold' : columnIndex === 0 ? 'text-[11.5px]' : undefined}>
                        {columnIndex === 0 && row[column.key] === undefined ? value : cellValue(row, column.key, column.type)}
                      </td>
                    );
                  })}
                </tr>
              );
            }
            return (
              <tr key={index}>
                {dataset.columns.map((column, columnIndex) => {
                  const value = columnIndex === 0 && row[column.key] === undefined ? row.label : row[column.key];
                  return (
                    <td key={column.key} className={column.align === 'right' ? 'num' : undefined}>
                      {columnIndex === 0 && row[column.key] === undefined
                        ? value ?? '—'
                        : typeof value === 'string' || typeof value === 'number'
                          ? cellValue(row, column.key, column.type)
                          : String(value ?? '—')}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function QrCode({ matrix, className = 'h-16 w-16' }: { matrix: boolean[][]; className?: string }) {
  const size = matrix.length || 1;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} className={className} shapeRendering="crispEdges" role="img" aria-label="Código QR">
      {matrix.flatMap((row, y) =>
        row.map((dark, x) => (dark ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="#334155" /> : null)),
      )}
    </svg>
  );
}

function PrintDocumentHeader({ dataset, entity }: { dataset: ReportDataset; entity?: EntityConfig | null }) {
  return (
    <>
      <div className="print-doc-header">
        <div className="flex items-center gap-2">
          {entity?.logoUrl ? <img src={entity.logoUrl} alt="" className="h-9 w-9 object-contain" /> : null}
          <div>
            <p className="text-[13px] font-bold text-slate-900">{entity?.name ?? 'SiHGEM'}</p>
            <p className="text-[8.5px] text-slate-500">
              {entity?.legalName ?? ''}
              {entity?.taxId ? ` · ${entity.taxId}` : ''}
            </p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[10px] font-semibold text-slate-700">{dataset.title}</p>
          <p className="text-[8px] text-slate-500">{dataset.subtitle}</p>
        </div>
      </div>
      {dataset.print && (
        <div className="print-doc-footer">
          <div className="flex items-end justify-between gap-3 border-t border-slate-300 pt-1">
            <div className="min-w-0">
              <p className="truncate text-[8px] font-semibold text-slate-700">{dataset.print.identifier}</p>
              <p className="text-[7px] text-slate-400">
                {dataset.print.worker.department} · {dataset.print.worker.role}
              </p>
            </div>
            <QrCode matrix={dataset.print.qr} className="h-14 w-14 shrink-0" />
          </div>
        </div>
      )}
    </>
  );
}

export default function ReportsPage() {
  const { can, user } = useAuth();
  const toast = useToast();
  const canExport = can('reports.export');
  const pdfOnly = user?.role.code === 'AUDITOR';
  const { data: catalog, loading: catalogLoading, error: catalogError, reload: reloadCatalog } = useFetch<ReportCatalogItem[]>('/reports');
  const { data: masters } = useFetch<Masters>('/masters');
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [category, setCategory] = useState('');
  const selected = useMemo(
    () => (catalog ?? []).find((item) => item.slug === selectedSlug) ?? null,
    [catalog, selectedSlug],
  );

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [accountId, setAccountId] = useState('');
  const [budgetId, setBudgetId] = useState('');
  const [payrollPeriodId, setPayrollPeriodId] = useState('');
  const [bankAccountId, setBankAccountId] = useState('');
  const [dataset, setDataset] = useState<ReportDataset | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [downloading, setDownloading] = useState<'pdf' | 'xls' | null>(null);

  const { data: budgets } = useFetch<Row[]>(needs(selected, 'budgetId') ? '/budgets/budgets' : null);
  const { data: payrollPeriods } = useFetch<Row[]>(needs(selected, 'payrollPeriodId') ? '/payroll/periods' : null);

  const categories = useMemo(
    () => [...new Set((catalog ?? []).map((item) => item.category))],
    [catalog],
  );
  const visible = (catalog ?? []).filter((item) => !category || item.category === category);

  const params = () =>
    qs({
      from: needs(selected, 'from') ? from : '',
      to: needs(selected, 'to') ? to : '',
      accountId: needs(selected, 'accountId') ? accountId : '',
      budgetId: needs(selected, 'budgetId') ? budgetId : '',
      payrollPeriodId: needs(selected, 'payrollPeriodId') ? payrollPeriodId : '',
      bankAccountId: needs(selected, 'bankAccountId') ? bankAccountId : '',
    });

  const selectReport = (item: ReportCatalogItem) => {
    setSelectedSlug(item.slug);
    setDataset(null);
    setError('');
    setLoading(true);
    api
      .get<ReportDataset>(`/reports/${item.slug}`)
      .then(setDataset)
      .catch((err) => setError(err instanceof Error ? err.message : 'No fue posible generar el reporte.'))
      .finally(() => setLoading(false));
  };

  const generate = async () => {
    if (!selected) return;
    setError('');
    setLoading(true);
    try {
      setDataset(await api.get<ReportDataset>(`/reports/${selected.slug}${params()}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible generar el reporte.');
    } finally {
      setLoading(false);
    }
  };

  const exportReport = async (format: 'pdf' | 'xls') => {
    if (!selected) return;
    setDownloading(format);
    try {
      await downloadFile(`/reports/${selected.slug}/export${params() ? `${params()}&format=${format}` : `?format=${format}`}`, `SiHGEM-${selected.slug}-${new Date().toISOString().slice(0, 10)}.${format}`);
      toast.success(`Reporte exportado en formato ${format.toUpperCase()}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible exportar el reporte.');
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Módulo de reportes"
        title="Reportes y Exportaciones"
        subtitle="Consulte información consolidada y descárguela en PDF o Excel."
        icon={<FileBarChart2 size={19} />}
      />

      {catalogLoading ? (
        <Card><LoadingBlock rows={6} /></Card>
      ) : catalogError ? (
        <Card><ErrorBox message={catalogError} onRetry={reloadCatalog} /></Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[330px_minmax(0,1fr)]">
          <Card className="h-fit">
            <CardHeader title="Catálogo de reportes" subtitle={`${catalog?.length ?? 0} reportes disponibles`} />
            <div className="border-b border-slate-100 p-3">
              <select className="select" value={category} onChange={(event) => setCategory(event.target.value)}>
                <option value="">Todas las categorías</option>
                {categories.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </div>
            <div className="max-h-[560px] space-y-1 overflow-y-auto p-2">
              {visible.map((item) => (
                <button
                  key={item.slug}
                  type="button"
                  className={`w-full rounded-lg border px-3 py-2.5 text-left transition ${
                    selected?.slug === item.slug
                      ? 'border-blue-200 bg-blue-50/80 shadow-sm'
                      : 'border-transparent hover:bg-slate-50'
                  }`}
                  onClick={() => selectReport(item)}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-semibold text-slate-700">{item.title}</span>
                    <span className={`badge border ${CATEGORY_TONES[item.category] ?? 'bg-slate-100 text-slate-600 border-slate-200'}`}>{item.category}</span>
                  </div>
                  <p className="mt-1 text-[10.5px] leading-4 text-slate-400">{item.description}</p>
                </button>
              ))}
              {!visible.length && <EmptyState message="No hay reportes en esta categoría." />}
            </div>
          </Card>

          <Card>
            {!selected ? (
              <EmptyState
                title="Seleccione un reporte"
                message="Elija un reporte del catálogo para consultar su información y exportarlo."
              />
            ) : (
              <>
                {dataset && <PrintDocumentHeader dataset={dataset} entity={masters?.entity} />}
                <CardHeader
                  title={selected.title}
                  subtitle={selected.description}
                  actions={
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className="btn btn-secondary btn-sm print-hidden" onClick={() => window.print()}>
                        <Printer size={13} /> Imprimir
                      </button>
                      {canExport && (
                        <>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => exportReport('pdf')} disabled={downloading !== null}>
                            {downloading === 'pdf' ? <Spinner label="PDF…" /> : <><FileText size={13} /> PDF</>}
                          </button>
                          {!pdfOnly && (
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => exportReport('xls')} disabled={downloading !== null}>
                              {downloading === 'xls' ? <Spinner label="Excel…" /> : <><FileSpreadsheet size={13} /> Excel</>}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  }
                />

                <div className="border-b border-slate-100 bg-slate-50/50 p-3">
                  <div className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                    <Filter size={12} /> Parámetros del reporte
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                    {needs(selected, 'from') && (
                      <Field label="Desde"><input type="date" className="input" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
                    )}
                    {needs(selected, 'to') && (
                      <Field label="Hasta"><input type="date" className="input" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
                    )}
                    {needs(selected, 'accountId') && (
                      <Field label="Cuenta contable" className="xl:col-span-2">
                        <select className="select" value={accountId} onChange={(event) => setAccountId(event.target.value)}>
                          <option value="">Todas las cuentas con movimiento</option>
                          {(masters?.accounts ?? []).filter((account) => account.isPostable).map((account) => (
                            <option key={account.id} value={account.id}>{account.code} · {account.name}</option>
                          ))}
                        </select>
                      </Field>
                    )}
                    {needs(selected, 'budgetId') && (
                      <Field label="Presupuesto" className="xl:col-span-2">
                        <select className="select" value={budgetId} onChange={(event) => setBudgetId(event.target.value)}>
                          <option value="">Todos los presupuestos</option>
                          {(budgets ?? []).map((budget) => <option key={budget.id} value={budget.id}>{budget.name} · {budget.status}</option>)}
                        </select>
                      </Field>
                    )}
                    {needs(selected, 'payrollPeriodId') && (
                      <Field label="Período de nómina" className="xl:col-span-2">
                        <select className="select" value={payrollPeriodId} onChange={(event) => setPayrollPeriodId(event.target.value)}>
                          <option value="">Todos los períodos</option>
                          {(payrollPeriods ?? []).map((period) => <option key={period.id} value={period.id}>{period.name} · {period.status}</option>)}
                        </select>
                      </Field>
                    )}
                    {needs(selected, 'bankAccountId') && (
                      <Field label="Cuenta de banco" className="xl:col-span-2">
                        <select className="select" value={bankAccountId} onChange={(event) => setBankAccountId(event.target.value)}>
                          <option value="">Todas las cuentas</option>
                          {(masters?.bankAccounts ?? []).map((bank) => <option key={bank.id} value={bank.id}>{bank.code} · {bank.name}</option>)}
                        </select>
                      </Field>
                    )}
                    <div className="flex items-end">
                      <button type="button" className="btn btn-primary w-full" onClick={generate} disabled={loading}>
                        {loading ? <Spinner label="Generando…" /> : <><RefreshCw size={14} /> Generar reporte</>}
                      </button>
                    </div>
                  </div>
                  {!selected.params?.length && (
                    <p className="mt-2 flex items-center gap-1 text-[10.5px] text-slate-400">
                      <CalendarRange size={11} /> Este reporte no requiere parámetros adicionales.
                    </p>
                  )}
                </div>

                {loading ? (
                  <LoadingBlock rows={9} />
                ) : error ? (
                  <ErrorBox message={error} onRetry={generate} />
                ) : !dataset ? (
                  <EmptyState message="Presione Generar reporte para consultar la información." action={<button type="button" className="btn btn-primary btn-sm" onClick={generate}><RefreshCw size={13} /> Generar reporte</button>} />
                ) : (
                  <div>
                    <div className="flex flex-wrap items-end justify-between gap-2 px-4 pb-3 pt-4">
                      <div>
                        <h3 className="text-[15px] font-bold tracking-tight text-slate-900">{dataset.title}</h3>
                        <p className="mt-0.5 text-[11px] text-slate-400">{dataset.subtitle}</p>
                      </div>
                      <div className="text-right text-[10px] text-slate-400">
                        <p>Generado: {new Date(dataset.generatedAt).toLocaleString('es-ES')}</p>
                        <p>{dataset.rows.filter((row) => !row._header && !row._total).length} filas de detalle</p>
                      </div>
                    </div>
                    {!dataset.rows.length ? (
                      <EmptyState message="El reporte no contiene datos para los parámetros indicados." />
                    ) : (
                      <ReportTable dataset={dataset} />
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 text-[10.5px] text-slate-400">
                      <span className="flex items-center gap-1"><Download size={11} /> {pdfOnly ? 'Exportación disponible en PDF' : 'Exportación disponible en PDF y Excel (.xls)'}</span>
                      <span>{dataset.rows.length} registros totales</span>
                    </div>
                  </div>
                )}
              </>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
