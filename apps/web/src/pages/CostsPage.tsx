import { useMemo, useState } from 'react';
import {
  Calculator,
  Check,
  Factory,
  Layers3,
  Plus,
  Scale,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useConfirm } from '../components/Confirm';
import { Card, CardHeader, EmptyState, ErrorBox, Field, LoadingBlock, Modal, PageHeader, StatusBadge, Tabs, TotalsBar } from '../components/ui';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import { fmtDate, fmtMoney, fmtNumber, monthInput, num, todayInput } from '../lib/format';
import { useFetch } from '../lib/hooks';
import type { Masters, Row } from '../types';

interface DistributionLine {
  costCenterId: string;
  accountId: string;
  percentage: string;
}

function DistributionModal({ masters, onClose, onSaved }: { masters: Masters | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    period: monthInput(),
    date: todayInput(),
    description: '',
    totalAmount: '',
    sourceAccountId: '',
  });
  const [lines, setLines] = useState<DistributionLine[]>([
    { costCenterId: '', accountId: '', percentage: '50' },
    { costCenterId: '', accountId: '', percentage: '50' },
  ]);

  const totalPct = lines.reduce((acc, line) => acc + num(line.percentage), 0);
  const totalAmount = num(form.totalAmount);
  const expenseAccounts = (masters?.accounts ?? []).filter((account) => account.isPostable && account.active && ['EXPENSE', 'COST', 'ASSET'].includes(account.type));

  const updateLine = (index: number, patch: Partial<DistributionLine>) => {
    setLines((current) => current.map((line, position) => (position === index ? { ...line, ...patch } : line)));
  };

  const save = async () => {
    setError('');
    if (!form.description.trim() || !form.sourceAccountId || totalAmount <= 0) {
      setError('Indique descripción, cuenta de origen e importe total.');
      return;
    }
    if (!lines.length || lines.some((line) => !line.costCenterId || !line.accountId || num(line.percentage) <= 0)) {
      setError('Cada línea requiere centro de costo, cuenta y porcentaje mayor que cero.');
      return;
    }
    if (Math.abs(totalPct - 100) > 0.01) {
      setError(`Los porcentajes deben sumar 100 %. Total actual: ${totalPct} %.`);
      return;
    }
    setBusy(true);
    try {
      await api.post('/costs/distributions', {
        ...form,
        totalAmount,
        lines: lines.map((line) => ({
          costCenterId: line.costCenterId,
          accountId: line.accountId,
          percentage: num(line.percentage),
        })),
      });
      toast.success('Distribución de costos creada.');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible crear la distribución.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title="Nueva distribución de costos"
      subtitle="Distribuya un costo indirecto entre centros de costo y cuentas analíticas."
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Crear distribución'}</button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Período" required hint="Formato AAAA-MM."><input type="month" className="input" value={form.period} onChange={(event) => setForm({ ...form, period: event.target.value })} /></Field>
        <Field label="Fecha" required><input type="date" className="input" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} /></Field>
        <Field label="Descripción" required className="sm:col-span-2"><input className="input" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Ej. Distribución de gastos generales de producción" /></Field>
        <Field label="Importe total" required><input type="number" step="0.01" className="input" value={form.totalAmount} onChange={(event) => setForm({ ...form, totalAmount: event.target.value })} /></Field>
        <Field label="Cuenta de origen" required hint="Cuenta que se acredita al contabilizar."><select className="select" value={form.sourceAccountId} onChange={(event) => setForm({ ...form, sourceAccountId: event.target.value })}><option value="">Seleccione…</option>{expenseAccounts.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}</select></Field>
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
        <table className="data-table min-w-[720px]">
          <thead>
            <tr><th>Centro de costo</th><th>Cuenta de destino</th><th className="w-[15%] text-right">Porcentaje</th><th className="w-[18%] text-right">Importe</th><th className="w-9" /></tr>
          </thead>
          <tbody>
            {lines.map((line, index) => (
              <tr key={index}>
                <td>
                  <select className="select min-w-[160px]" value={line.costCenterId} onChange={(event) => updateLine(index, { costCenterId: event.target.value })}>
                    <option value="">Seleccione…</option>
                    {(masters?.costCenters ?? []).filter((center) => center.active).map((center) => <option key={center.id} value={center.id}>{center.code} · {center.name}</option>)}
                  </select>
                </td>
                <td>
                  <select className="select min-w-[180px]" value={line.accountId} onChange={(event) => updateLine(index, { accountId: event.target.value })}>
                    <option value="">Seleccione…</option>
                    {expenseAccounts.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
                  </select>
                </td>
                <td><input type="number" min="0" max="100" step="0.01" className="input text-right" value={line.percentage} onChange={(event) => updateLine(index, { percentage: event.target.value })} /></td>
                <td className="num font-semibold">{fmtMoney((totalAmount * num(line.percentage)) / 100)}</td>
                <td className="text-center">
                  <button type="button" className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" onClick={() => setLines((current) => current.filter((_, position) => position !== index))} disabled={lines.length <= 1}>
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLines([...lines, { costCenterId: '', accountId: '', percentage: '0' }])}><Plus size={13} /> Agregar línea</button>
        <span className={`text-[11.5px] font-semibold ${Math.abs(totalPct - 100) < 0.01 ? 'text-emerald-700' : 'text-rose-600'}`}>
          Distribución: {fmtNumber(totalPct)} % / 100 %
        </span>
      </div>
      {error && <div className="notice notice-danger mt-3 text-[11.5px]">{error}</div>}
    </Modal>
  );
}

function DistributionsTab({ masters, canCreate, canPost }: { masters: Masters | null; canCreate: boolean; canPost: boolean }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload } = useFetch<Row[]>('/costs/distributions');
  const [open, setOpen] = useState(false);

  const post = async (row: Row) => {
    const ok = await confirm({ title: 'Contabilizar distribución', message: `La distribución ${row.number} generará el asiento de costos por ${fmtMoney(row.totalAmount)}.`, confirmLabel: 'Contabilizar' });
    if (!ok) return;
    try {
      await api.post(`/costs/distributions/${row.id}/post`);
      toast.success('Distribución contabilizada.');
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible contabilizar.');
    }
  };

  const remove = async (row: Row) => {
    const ok = await confirm({ title: 'Eliminar distribución', message: `¿Desea eliminar la distribución ${row.number}?`, confirmLabel: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    try {
      await api.delete(`/costs/distributions/${row.id}`);
      toast.success('Distribución eliminada.');
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible eliminar.');
    }
  };

  const total = (data ?? []).reduce((acc, row) => acc + num(row.totalAmount), 0);
  const posted = (data ?? []).filter((row) => row.status === 'POSTED').reduce((acc, row) => acc + num(row.totalAmount), 0);

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-blue-50 text-blue-700"><Layers3 size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Distribuciones</p><p className="text-[18px] font-bold text-slate-900">{data?.length ?? 0}</p></div></Card>
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-violet-50 text-violet-700"><Scale size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Importe total</p><p className="text-[18px] font-bold text-slate-900">{fmtMoney(total)}</p></div></Card>
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-emerald-50 text-emerald-700"><Check size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Contabilizado</p><p className="text-[18px] font-bold text-slate-900">{fmtMoney(posted)}</p></div></Card>
      </div>

      <Card>
        <CardHeader
          title="Distribución de costos indirectos"
          subtitle="Asignación analítica de gastos generales a centros de costo."
          actions={canCreate ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen(true)}><Plus size={13} /> Nueva distribución</button> : undefined}
        />
        {loading ? <LoadingBlock /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay distribuciones registradas." /> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Número</th><th>Período</th><th>Fecha</th><th>Descripción</th><th>Cuenta origen</th><th className="text-right">Líneas</th><th>Estado</th><th className="text-right">Importe</th><th className="text-right">Acciones</th></tr></thead>
              <tbody>
                {data.map((row) => (
                  <tr key={row.id}>
                    <td className="code">{row.number}</td>
                    <td className="code">{row.period}</td>
                    <td className="whitespace-nowrap">{fmtDate(row.date)}</td>
                    <td className="max-w-[260px] truncate font-medium">{row.description}</td>
                    <td className="text-[11px]">{row.sourceAccount ? `${row.sourceAccount.code} · ${row.sourceAccount.name}` : '—'}</td>
                    <td className="num">{row.lines?.length ?? 0}</td>
                    <td><StatusBadge status={row.status} /></td>
                    <td className="num font-semibold">{fmtMoney(row.totalAmount)}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        {canPost && row.status !== 'POSTED' && <button type="button" className="btn btn-success btn-sm" onClick={() => post(row)} title="Contabilizar"><Check size={12} /></button>}
                        {canCreate && row.status !== 'POSTED' && <button type="button" className="btn btn-ghost btn-sm text-rose-600" onClick={() => remove(row)}><Trash2 size={12} /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {open && <DistributionModal masters={masters} onClose={() => setOpen(false)} onSaved={reload} />}
    </div>
  );
}

function ProductionModal({ masters, onClose, onSaved }: { masters: Masters | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    date: todayInput(),
    period: monthInput(),
    productId: '',
    serviceName: '',
    units: '',
    directMaterials: '',
    directLabor: '',
    indirectCosts: '',
  });

  const totalCost = num(form.directMaterials) + num(form.directLabor) + num(form.indirectCosts);
  const unitCost = num(form.units) > 0 ? totalCost / num(form.units) : 0;

  const save = async () => {
    setError('');
    if (!form.productId && !form.serviceName.trim()) {
      setError('Seleccione un producto o indique el nombre del servicio.');
      return;
    }
    if (num(form.units) <= 0 || totalCost <= 0) {
      setError('Indique las unidades producidas y un costo total mayor que cero.');
      return;
    }
    setBusy(true);
    try {
      await api.post('/costs/production', {
        ...form,
        productId: form.productId || null,
        serviceName: form.serviceName || undefined,
        units: num(form.units),
        directMaterials: num(form.directMaterials),
        directLabor: num(form.directLabor),
        indirectCosts: num(form.indirectCosts),
      });
      toast.success('Costo de producción registrado.');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible registrar el costo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title="Nuevo costo de producción" subtitle="Acumule materiales, mano de obra y costos indirectos para calcular el costo unitario." onClose={onClose} size="lg" footer={<><button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Registrar costo'}</button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Fecha" required><input type="date" className="input" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} /></Field>
        <Field label="Período" required><input type="month" className="input" value={form.period} onChange={(event) => setForm({ ...form, period: event.target.value })} /></Field>
        <Field label="Producto" hint="Opcional si calcula el costo de un servicio."><select className="select" value={form.productId} onChange={(event) => setForm({ ...form, productId: event.target.value, serviceName: '' })}><option value="">—</option>{(masters?.products ?? []).filter((product) => product.type === 'PRODUCT').map((product) => <option key={product.id} value={product.id}>{product.code} · {product.name}</option>)}</select></Field>
        <Field label="Nombre del servicio" hint="Solo si no selecciona un producto."><input className="input" value={form.serviceName} onChange={(event) => setForm({ ...form, serviceName: event.target.value, productId: '' })} /></Field>
        <Field label="Unidades producidas" required><input type="number" step="0.01" className="input" value={form.units} onChange={(event) => setForm({ ...form, units: event.target.value })} /></Field>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11.5px]">
          <p className="text-slate-400">Costo unitario calculado</p>
          <p className="mt-1 text-[16px] font-bold text-slate-900">{fmtMoney(unitCost)}</p>
        </div>
        <Field label="Materiales directos" required><input type="number" step="0.01" className="input" value={form.directMaterials} onChange={(event) => setForm({ ...form, directMaterials: event.target.value })} /></Field>
        <Field label="Mano de obra directa" required><input type="number" step="0.01" className="input" value={form.directLabor} onChange={(event) => setForm({ ...form, directLabor: event.target.value })} /></Field>
        <Field label="Costos indirectos" required><input type="number" step="0.01" className="input" value={form.indirectCosts} onChange={(event) => setForm({ ...form, indirectCosts: event.target.value })} /></Field>
        <div className="rounded-xl border border-blue-100 bg-blue-50 p-3 text-[11.5px]">
          <p className="text-blue-500">Costo total</p>
          <p className="mt-1 text-[16px] font-bold text-blue-900">{fmtMoney(totalCost)}</p>
        </div>
      </div>
      {error && <div className="notice notice-danger mt-3 text-[11.5px]">{error}</div>}
    </Modal>
  );
}

function ProductionTab({ masters, canCreate, canPost }: { masters: Masters | null; canCreate: boolean; canPost: boolean }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload } = useFetch<Row[]>('/costs/production');
  const [open, setOpen] = useState(false);

  const post = async (row: Row) => {
    const ok = await confirm({ title: 'Contabilizar costo', message: `El costo ${row.number} por ${fmtMoney(row.totalCost)} pasará a contabilidad.`, confirmLabel: 'Contabilizar' });
    if (!ok) return;
    try {
      await api.post(`/costs/production/${row.id}/post`);
      toast.success('Costo contabilizado.');
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible contabilizar el costo.');
    }
  };

  const totals = useMemo(() => ({
    total: (data ?? []).reduce((acc, row) => acc + num(row.totalCost), 0),
    units: (data ?? []).reduce((acc, row) => acc + num(row.units), 0),
    posted: (data ?? []).filter((row) => row.status === 'POSTED').length,
  }), [data]);

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-blue-50 text-blue-700"><Factory size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Costo acumulado</p><p className="text-[18px] font-bold text-slate-900">{fmtMoney(totals.total)}</p></div></Card>
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-sky-50 text-sky-700"><TrendingUp size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Unidades producidas</p><p className="text-[18px] font-bold text-slate-900">{fmtNumber(totals.units)}</p></div></Card>
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-emerald-50 text-emerald-700"><Check size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Cálculos contabilizados</p><p className="text-[18px] font-bold text-slate-900">{totals.posted}</p></div></Card>
      </div>

      <Card>
        <CardHeader
          title="Costos de producción y servicios"
          subtitle="Cálculo del costo unitario y su contabilización al inventario o costo de ventas."
          actions={canCreate ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen(true)}><Calculator size={13} /> Nuevo costo</button> : undefined}
        />
        {loading ? <LoadingBlock /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay cálculos de costo registrados." /> : (
          <div>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Número</th><th>Período</th><th>Fecha</th><th>Producto / servicio</th><th className="text-right">Unidades</th><th className="text-right">Materiales</th><th className="text-right">Mano de obra</th><th className="text-right">Indirectos</th><th className="text-right">Costo total</th><th className="text-right">Costo unitario</th><th>Estado</th><th className="text-right">Acciones</th></tr></thead>
                <tbody>
                  {data.map((row) => (
                    <tr key={row.id}>
                      <td className="code">{row.number}</td>
                      <td className="code">{row.period}</td>
                      <td className="whitespace-nowrap">{fmtDate(row.date)}</td>
                      <td className="font-medium">{row.product?.name ?? row.serviceName}</td>
                      <td className="num">{fmtNumber(row.units)}</td>
                      <td className="num">{fmtMoney(row.directMaterials)}</td>
                      <td className="num">{fmtMoney(row.directLabor)}</td>
                      <td className="num">{fmtMoney(row.indirectCosts)}</td>
                      <td className="num font-semibold">{fmtMoney(row.totalCost)}</td>
                      <td className="num font-semibold text-blue-700">{fmtMoney(row.unitCost)}</td>
                      <td><StatusBadge status={row.status} /></td>
                      <td className="text-right">{canPost && row.status !== 'POSTED' && <button type="button" className="btn btn-success btn-sm" onClick={() => post(row)}>Contabilizar</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TotalsBar items={[{ label: 'Registros', value: data.length }, { label: 'Costo total', value: fmtMoney(totals.total), tone: 'blue' }, { label: 'Unidades', value: fmtNumber(totals.units) }]} />
          </div>
        )}
      </Card>

      {open && <ProductionModal masters={masters} onClose={() => setOpen(false)} onSaved={reload} />}
    </div>
  );
}

export default function CostsPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState('distributions');
  const { data: masters } = useFetch<Masters>('/masters');

  return (
    <div>
      <PageHeader
        eyebrow="Módulo de costos"
        title="Costos y Procesos"
        subtitle="Distribución de costos indirectos, cálculo del costo de producción y contabilización analítica."
        icon={<Factory size={19} />}
      />
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'distributions', label: 'Distribución de costos', icon: <Layers3 size={13} /> },
          { id: 'production', label: 'Costos de producción', icon: <Calculator size={13} /> },
        ]}
      />
      {tab === 'distributions' && <DistributionsTab masters={masters} canCreate={can('costs.create')} canPost={can('costs.post')} />}
      {tab === 'production' && <ProductionTab masters={masters} canCreate={can('costs.create')} canPost={can('costs.post')} />}
    </div>
  );
}
