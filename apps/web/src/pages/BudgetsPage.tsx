import { useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  ChartPie,
  Lock,
  Pencil,
  Plus,
  Send,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useConfirm } from '../components/Confirm';
import { ProgressBar } from '../components/charts';
import { Card, CardHeader, EmptyState, ErrorBox, Field, LoadingBlock, Modal, PageHeader, StatusBadge, Tabs, TotalsBar } from '../components/ui';
import { useToast } from '../components/Toast';
import { api, qs } from '../lib/api';
import { firstDayOfYearInput, fmtDate, fmtMoney, fmtPercent, num, todayInput } from '../lib/format';
import { useFetch } from '../lib/hooks';
import type { Account, Masters, Row } from '../types';

interface BudgetLineForm { accountId: string; costCenterId: string; annualAmount: string }

function BudgetModal({
  budget,
  accounts,
  costCenters,
  fiscalYears,
  onClose,
  onSaved,
}: {
  budget: Row | null;
  accounts: Account[];
  costCenters: Masters['costCenters'];
  fiscalYears: Row[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    name: budget?.name ?? `Presupuesto ${new Date().getFullYear()}`,
    fiscalYearId: budget?.fiscalYearId ?? (fiscalYears.find((year) => year.isCurrent)?.id ?? fiscalYears[0]?.id ?? ''),
  });
  const [lines, setLines] = useState<BudgetLineForm[]>(
    budget?.lines?.length
      ? budget.lines.map((line: Row) => ({
          accountId: line.accountId,
          costCenterId: line.costCenterId ?? '',
          annualAmount: String(line.annualAmount),
        }))
      : [{ accountId: '', costCenterId: '', annualAmount: '' }],
  );

  const budgetableAccounts = accounts.filter(
    (account) => account.isPostable && account.active && ['EXPENSE', 'COST', 'ASSET'].includes(account.type),
  );
  const total = lines.reduce((acc, line) => acc + num(line.annualAmount), 0);

  const updateLine = (index: number, patch: Partial<BudgetLineForm>) => {
    setLines((current) => current.map((line, position) => (position === index ? { ...line, ...patch } : line)));
  };

  const save = async () => {
    setError('');
    if (!form.name.trim() || !form.fiscalYearId) {
      setError('Indique el nombre del presupuesto y el ejercicio fiscal.');
      return;
    }
    const payloadLines = lines.filter((line) => line.accountId && num(line.annualAmount) >= 0);
    if (!payloadLines.length) {
      setError('Agregue al menos una línea presupuestaria con cuenta e importe.');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        name: form.name,
        fiscalYearId: form.fiscalYearId,
        lines: payloadLines.map((line) => ({
          accountId: line.accountId,
          costCenterId: line.costCenterId || null,
          annualAmount: num(line.annualAmount),
        })),
      };
      if (budget) await api.put(`/budgets/budgets/${budget.id}`, payload);
      else await api.post('/budgets/budgets', payload);
      toast.success(budget ? 'Presupuesto actualizado.' : 'Presupuesto creado en borrador.');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible guardar el presupuesto.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title={budget ? `Editar presupuesto · ${budget.name}` : 'Nuevo presupuesto'}
      subtitle="Defina los importes anuales por cuenta y centro de costo."
      onClose={onClose}
      size="xl"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar presupuesto'}</button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nombre" required>
          <input className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
        </Field>
        <Field label="Ejercicio fiscal" required>
          <select className="select" value={form.fiscalYearId} onChange={(event) => setForm({ ...form, fiscalYearId: event.target.value })}>
            <option value="">Seleccione…</option>
            {fiscalYears.map((year) => <option key={year.id} value={year.id}>{year.name} {year.isCurrent ? '(vigente)' : ''}</option>)}
          </select>
        </Field>
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
        <table className="data-table min-w-[720px]">
          <thead>
            <tr><th>Cuenta presupuestaria</th><th>Centro de costo</th><th className="w-[18%] text-right">Importe anual</th><th className="w-9" /></tr>
          </thead>
          <tbody>
            {lines.map((line, index) => (
              <tr key={index}>
                <td>
                  <select className="select min-w-[240px]" value={line.accountId} onChange={(event) => updateLine(index, { accountId: event.target.value })}>
                    <option value="">Seleccione…</option>
                    {budgetableAccounts.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
                  </select>
                </td>
                <td>
                  <select className="select min-w-[160px]" value={line.costCenterId} onChange={(event) => updateLine(index, { costCenterId: event.target.value })}>
                    <option value="">General</option>
                    {costCenters.filter((center) => center.active).map((center) => <option key={center.id} value={center.id}>{center.code} · {center.name}</option>)}
                  </select>
                </td>
                <td><input type="number" min="0" step="0.01" className="input text-right" value={line.annualAmount} onChange={(event) => updateLine(index, { annualAmount: event.target.value })} /></td>
                <td className="text-center">
                  <button type="button" className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" onClick={() => setLines((current) => current.filter((_, position) => position !== index))} disabled={lines.length <= 1}>
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 text-[12px] font-semibold">
              <td colSpan={2} className="px-3 py-2.5 text-right text-slate-500">Total presupuestado</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{fmtMoney(total)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="mt-3">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLines([...lines, { accountId: '', costCenterId: '', annualAmount: '' }])}>
          <Plus size={13} /> Agregar línea
        </button>
      </div>
      {error && <div className="notice notice-danger mt-3 text-[11.5px]">{error}</div>}
    </Modal>
  );
}

function ExecutionModal({ budget, onClose }: { budget: Row; onClose: () => void }) {
  const [from, setFrom] = useState(firstDayOfYearInput());
  const [to, setTo] = useState(todayInput());
  const { data, loading, error, reload } = useFetch<Row>(`/budgets/budgets/${budget.id}/execution${qs({ from, to })}`);

  return (
    <Modal
      open
      title={`Ejecución · ${budget.name}`}
      subtitle={`Ejercicio ${budget.fiscalYear?.name ?? ''}`}
      onClose={onClose}
      size="xl"
      footer={<button type="button" className="btn btn-secondary" onClick={onClose}>Cerrar</button>}
    >
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <Field label="Desde"><input type="date" className="input w-auto" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
        <Field label="Hasta"><input type="date" className="input w-auto" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
        <button type="button" className="btn btn-secondary" onClick={reload}>Actualizar</button>
      </div>

      {loading ? <LoadingBlock rows={8} /> : error ? <ErrorBox message={error} onRetry={reload} /> : data ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              { label: 'Presupuestado', value: fmtMoney(data.totals.budgeted) },
              { label: 'Ejecutado', value: fmtMoney(data.totals.actual) },
              { label: 'Disponible', value: fmtMoney(data.totals.available) },
              { label: 'Ejecución', value: fmtPercent(data.totals.execution) },
            ].map((item) => (
              <div key={item.label} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <p className="section-title">{item.label}</p>
                <p className="mt-1 text-[15px] font-bold text-slate-900">{item.value}</p>
              </div>
            ))}
          </div>
          <div className="table-wrap rounded-xl border border-slate-200">
            <table className="data-table">
              <thead><tr><th>Cuenta</th><th>Centro de costo</th><th className="text-right">Presupuestado</th><th className="text-right">Ejecutado</th><th className="text-right">Disponible</th><th className="w-[180px]">Ejecución</th></tr></thead>
              <tbody>
                {data.rows.map((row: Row) => (
                  <tr key={row.lineId}>
                    <td><span className="font-mono text-[10.5px] text-slate-400">{row.code}</span> {row.name}</td>
                    <td className="text-[11px]">{row.costCenter}</td>
                    <td className="num">{fmtMoney(row.budgeted)}</td>
                    <td className="num font-semibold">{fmtMoney(row.actual)}</td>
                    <td className={`num font-semibold ${num(row.available) < 0 ? 'text-rose-600' : 'text-emerald-700'}`}>{fmtMoney(row.available)}</td>
                    <td>
                      <ProgressBar value={Math.max(0, Math.min(100, num(row.execution)))} tone={num(row.execution) > 100 ? 'rose' : num(row.execution) > 85 ? 'amber' : 'blue'} />
                      <p className="mt-1 text-[10px] font-semibold text-slate-500">{fmtPercent(row.execution)}</p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TotalsBar items={[
            { label: 'Presupuesto', value: fmtMoney(data.totals.budgeted), tone: 'blue' },
            { label: 'Ejecutado', value: fmtMoney(data.totals.actual), tone: 'rose' },
            { label: 'Disponible', value: fmtMoney(data.totals.available), tone: 'green' },
            { label: 'Ejecución', value: fmtPercent(data.totals.execution) },
          ]} />
        </div>
      ) : null}
    </Modal>
  );
}

export default function BudgetsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const canCreate = can('budgets.create');
  const canApprove = can('budgets.approve');
  const { data, loading, error, reload } = useFetch<Row[]>('/budgets/budgets');
  const { data: masters } = useFetch<Masters>('/masters');
  const { data: fiscalYears } = useFetch<Row[]>('/config/fiscal-years');
  const [statusFilter, setStatusFilter] = useState('');
  const [modal, setModal] = useState<{ open: boolean; budget: Row | null }>({ open: false, budget: null });
  const [execution, setExecution] = useState<Row | null>(null);

  const filtered = (data ?? []).filter((row) => !statusFilter || row.status === statusFilter);
  const totals = useMemo(() => ({
    approved: (data ?? []).filter((row) => row.status === 'APPROVED').reduce((acc, row) => acc + num(row.totalAmount), 0),
    approvedCount: (data ?? []).filter((row) => row.status === 'APPROVED').length,
    draftCount: (data ?? []).filter((row) => row.status === 'DRAFT').length,
  }), [data]);

  const setStatus = async (budget: Row, status: 'APPROVED' | 'CLOSED' | 'DRAFT') => {
    const messages: Record<string, string> = {
      APPROVED: `El presupuesto ${budget.name} quedará aprobado y vigente.`,
      CLOSED: `El presupuesto ${budget.name} quedará cerrado.`,
      DRAFT: `El presupuesto ${budget.name} volverá a borrador.`,
    };
    const ok = await confirm({
      title: status === 'APPROVED' ? 'Aprobar presupuesto' : status === 'CLOSED' ? 'Cerrar presupuesto' : 'Devolver a borrador',
      message: messages[status],
      confirmLabel: status === 'APPROVED' ? 'Aprobar' : status === 'CLOSED' ? 'Cerrar' : 'Devolver',
      tone: status === 'CLOSED' ? 'danger' : 'primary',
    });
    if (!ok) return;
    try {
      await api.post(`/budgets/budgets/${budget.id}/status`, { status });
      toast.success('Estado del presupuesto actualizado.');
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible actualizar el presupuesto.');
    }
  };

  const remove = async (budget: Row) => {
    const ok = await confirm({ title: 'Eliminar presupuesto', message: `¿Desea eliminar ${budget.name}? Solo es posible en borrador.`, confirmLabel: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    try {
      await api.delete(`/budgets/budgets/${budget.id}`);
      toast.success('Presupuesto eliminado.');
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible eliminar el presupuesto.');
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Módulo de presupuestos"
        title="Presupuestos"
        subtitle="Planificación anual por cuenta y centro de costo, con seguimiento de ejecución contra la contabilidad."
        icon={<ChartPie size={19} />}
        actions={canCreate ? <button type="button" className="btn btn-primary" onClick={() => setModal({ open: true, budget: null })}><Plus size={14} /> Nuevo presupuesto</button> : undefined}
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-blue-50 text-blue-700"><Wallet size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Presupuesto aprobado</p><p className="text-[18px] font-bold text-slate-900">{fmtMoney(totals.approved)}</p></div></Card>
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-emerald-50 text-emerald-700"><Check size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Vigentes</p><p className="text-[18px] font-bold text-slate-900">{totals.approvedCount}</p></div></Card>
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-amber-50 text-amber-700"><TrendingUp size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Borradores</p><p className="text-[18px] font-bold text-slate-900">{totals.draftCount}</p></div></Card>
      </div>

      <Card className="mt-3">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <select className="select w-auto" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="">Todos los estados</option>
            <option value="DRAFT">Borradores</option>
            <option value="APPROVED">Aprobados</option>
            <option value="CLOSED">Cerrados</option>
          </select>
          <span className="text-[11px] text-slate-400">{filtered.length} presupuestos</span>
        </div>
        {loading ? <LoadingBlock rows={7} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !filtered.length ? <EmptyState title="Sin presupuestos" message="Cree un presupuesto anual para controlar la ejecución del gasto." action={canCreate ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setModal({ open: true, budget: null })}><Plus size={13} /> Nuevo presupuesto</button> : undefined} /> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Presupuesto</th><th>Ejercicio</th><th className="text-right">Líneas</th><th>Estado</th><th className="text-right">Importe anual</th><th className="text-right">Ejecución</th><th className="text-right">Acciones</th></tr></thead>
              <tbody>
                {filtered.map((row) => (
                  <tr key={row.id}>
                    <td><button type="button" className="text-left font-semibold text-slate-700 hover:text-blue-700" onClick={() => setExecution(row)}>{row.name}</button><p className="text-[10px] text-slate-400">Creado el {fmtDate(row.createdAt)}</p></td>
                    <td>{row.fiscalYear?.name ?? '—'}</td>
                    <td className="num">{row.lines?.length ?? 0}</td>
                    <td><StatusBadge status={row.status} /></td>
                    <td className="num font-semibold">{fmtMoney(row.totalAmount)}</td>
                    <td className="text-right"><button type="button" className="btn btn-secondary btn-sm" onClick={() => setExecution(row)}><BarChart3 size={12} /> Ver</button></td>
                    <td>
                      <div className="flex justify-end gap-1">
                        {canCreate && row.status === 'DRAFT' && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModal({ open: true, budget: row })} title="Editar"><Pencil size={12} /></button>}
                        {canApprove && row.status === 'DRAFT' && <button type="button" className="btn btn-success btn-sm" onClick={() => setStatus(row, 'APPROVED')} title="Aprobar"><Send size={12} /></button>}
                        {canApprove && row.status === 'APPROVED' && <button type="button" className="btn btn-danger btn-sm" onClick={() => setStatus(row, 'CLOSED')} title="Cerrar"><Lock size={12} /></button>}
                        {canCreate && row.status === 'DRAFT' && <button type="button" className="btn btn-ghost btn-sm text-rose-600" onClick={() => remove(row)}><Trash2 size={12} /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {modal.open && (
        <BudgetModal
          budget={modal.budget}
          accounts={masters?.accounts ?? []}
          costCenters={masters?.costCenters ?? []}
          fiscalYears={fiscalYears ?? []}
          onClose={() => setModal({ open: false, budget: null })}
          onSaved={reload}
        />
      )}
      {execution && <ExecutionModal budget={execution} onClose={() => setExecution(null)} />}
    </div>
  );
}
