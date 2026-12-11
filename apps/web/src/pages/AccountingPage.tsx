import { useMemo, useState } from 'react';
import {
  BookOpen,
  BookOpenCheck,
  Calculator,
  Check,
  FileBarChart2,
  ListTree,
  Plus,
  Printer,
  Scale,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useConfirm } from '../components/Confirm';
import { Card, CardHeader, EmptyState, ErrorBox, Field, LoadingBlock, Modal, PageHeader, SearchInput, StatusBadge, Tabs, TotalsBar } from '../components/ui';
import { useToast } from '../components/Toast';
import { api, qs } from '../lib/api';
import { firstDayOfYearInput, fmtDate, fmtMoney, num, todayInput } from '../lib/format';
import { useDebounced, useFetch } from '../lib/hooks';
import type { Account, Masters, Row } from '../types';

const ENTRY_TYPES = [
  'MANUAL', 'OPENING', 'INVOICE', 'RECEIPT', 'PAYMENT', 'PAYROLL', 'DEPRECIATION', 'INVENTORY',
  'ENERGY', 'NOTE', 'LOAN', 'COST', 'PRODUCTION', 'DISPOSAL', 'OTHER',
];

function EntryDetail({ entry, onClose }: { entry: Row; onClose: () => void }) {
  const debit = (entry.lines ?? []).reduce((acc: number, line: Row) => acc + num(line.debit), 0);
  const credit = (entry.lines ?? []).reduce((acc: number, line: Row) => acc + num(line.credit), 0);
  return (
    <Modal
      open
      title={`Asiento ${entry.number}`}
      subtitle={`${fmtDate(entry.date)} · ${entry.description}`}
      onClose={onClose}
      size="lg"
      footer={<button type="button" className="btn btn-secondary" onClick={onClose}>Cerrar</button>}
    >
      <div className="mb-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 sm:grid-cols-4">
        <div><p className="section-title">Tipo</p><p className="mt-1 text-[12px] font-semibold">{entry.type}</p></div>
        <div><p className="section-title">Estado</p><p className="mt-1"><StatusBadge status={entry.status} /></p></div>
        <div><p className="section-title">Referencia</p><p className="mt-1 text-[12px] font-semibold">{entry.reference ?? '—'}</p></div>
        <div><p className="section-title">Origen</p><p className="mt-1 text-[12px] font-semibold">{entry.sourceModule ?? 'Contabilidad'}</p></div>
      </div>
      <div className="table-wrap rounded-xl border border-slate-200">
        <table className="data-table">
          <thead>
            <tr><th>Cuenta</th><th>Centro de costo</th><th>Descripción</th><th className="text-right">Débito</th><th className="text-right">Crédito</th></tr>
          </thead>
          <tbody>
            {(entry.lines ?? []).map((line: Row) => (
              <tr key={line.id}>
                <td><span className="font-mono text-[11px] font-bold text-slate-500">{line.account?.code}</span> {line.account?.name}</td>
                <td>{line.costCenter?.name ?? '—'}</td>
                <td className="max-w-[260px] truncate">{line.description ?? entry.description}</td>
                <td className="num">{num(line.debit) ? fmtMoney(line.debit) : '—'}</td>
                <td className="num">{num(line.credit) ? fmtMoney(line.credit) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-6 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-[12px]">
        <span>Débitos: <strong className="tabular-nums text-slate-800">{fmtMoney(debit)}</strong></span>
        <span>Créditos: <strong className="tabular-nums text-slate-800">{fmtMoney(credit)}</strong></span>
        <span className={Math.abs(debit - credit) < 0.01 ? 'text-emerald-700' : 'text-rose-700'}>
          {Math.abs(debit - credit) < 0.01 ? 'Asiento balanceado' : `Diferencia ${fmtMoney(debit - credit)}`}
        </span>
      </div>
    </Modal>
  );
}

interface LineForm { accountId: string; costCenterId: string; description: string; debit: string; credit: string }

function NewEntryModal({
  accounts,
  costCenters,
  onClose,
  onSaved,
}: {
  accounts: Account[];
  costCenters: Masters['costCenters'];
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    date: todayInput(),
    description: '',
    reference: '',
    type: 'MANUAL',
    status: 'POSTED',
  });
  const [lines, setLines] = useState<LineForm[]>([
    { accountId: '', costCenterId: '', description: '', debit: '', credit: '' },
    { accountId: '', costCenterId: '', description: '', debit: '', credit: '' },
  ]);

  const postable = accounts.filter((account) => account.isPostable && account.active);
  const totalDebit = lines.reduce((acc, line) => acc + num(line.debit), 0);
  const totalCredit = lines.reduce((acc, line) => acc + num(line.credit), 0);
  const difference = num(totalDebit - totalCredit);

  const updateLine = (index: number, patch: Partial<LineForm>) => {
    setLines((current) => current.map((line, position) => (position === index ? { ...line, ...patch } : line)));
  };

  const submit = async () => {
    setError('');
    if (!form.description.trim()) {
      setError('La descripción del asiento es obligatoria.');
      return;
    }
    const payloadLines = lines.filter((line) => line.accountId && (num(line.debit) > 0 || num(line.credit) > 0));
    if (payloadLines.length < 2) {
      setError('Agregue al menos dos líneas con cuenta e importe.');
      return;
    }
    if (Math.abs(difference) > 0.009) {
      setError('El asiento no está balanceado: los débitos y créditos deben coincidir.');
      return;
    }
    setBusy(true);
    try {
      await api.post('/accounting/entries', {
        date: form.date,
        description: form.description.trim(),
        reference: form.reference.trim() || undefined,
        type: form.type,
        status: form.status,
        lines: payloadLines.map((line) => ({
          accountId: line.accountId,
          costCenterId: line.costCenterId || null,
          description: line.description.trim() || undefined,
          debit: num(line.debit),
          credit: num(line.credit),
        })),
      });
      toast.success('Asiento contable registrado correctamente.');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible registrar el asiento.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title="Nuevo asiento contable"
      subtitle="Registre un asiento manual con partida doble balanceada."
      onClose={onClose}
      size="xl"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn btn-primary" onClick={submit} disabled={busy}>
            {busy ? 'Guardando…' : form.status === 'POSTED' ? 'Registrar y contabilizar' : 'Guardar borrador'}
          </button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label="Fecha" required>
          <input type="date" className="input" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} />
        </Field>
        <Field label="Tipo" required>
          <select className="select" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
            {ENTRY_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
          </select>
        </Field>
        <Field label="Referencia">
          <input className="input" value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} placeholder="Opcional" />
        </Field>
        <Field label="Estado" required>
          <select className="select" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
            <option value="POSTED">Contabilizado</option>
            <option value="DRAFT">Borrador</option>
          </select>
        </Field>
      </div>
      <div className="mt-3">
        <Field label="Descripción" required>
          <input className="input" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Concepto general del asiento" />
        </Field>
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
        <table className="data-table min-w-[900px]">
          <thead>
            <tr>
              <th className="w-[26%]">Cuenta</th>
              <th className="w-[17%]">Centro de costo</th>
              <th>Detalle</th>
              <th className="w-[14%] text-right">Débito</th>
              <th className="w-[14%] text-right">Crédito</th>
              <th className="w-9" />
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => (
              <tr key={index}>
                <td>
                  <select className="select min-w-[200px]" value={line.accountId} onChange={(event) => updateLine(index, { accountId: event.target.value })}>
                    <option value="">Seleccione…</option>
                    {postable.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
                  </select>
                </td>
                <td>
                  <select className="select min-w-[130px]" value={line.costCenterId} onChange={(event) => updateLine(index, { costCenterId: event.target.value })}>
                    <option value="">General</option>
                    {costCenters.filter((center) => center.active).map((center) => <option key={center.id} value={center.id}>{center.code} · {center.name}</option>)}
                  </select>
                </td>
                <td>
                  <input className="input min-w-[140px]" value={line.description} onChange={(event) => updateLine(index, { description: event.target.value })} placeholder="Detalle" />
                </td>
                <td>
                  <input type="number" min="0" step="0.01" className="input text-right" value={line.debit} onChange={(event) => updateLine(index, { debit: event.target.value, credit: '' })} />
                </td>
                <td>
                  <input type="number" min="0" step="0.01" className="input text-right" value={line.credit} onChange={(event) => updateLine(index, { credit: event.target.value, debit: '' })} />
                </td>
                <td className="text-center">
                  <button type="button" className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600" onClick={() => setLines((current) => current.filter((_, position) => position !== index))} disabled={lines.length <= 2}>
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 text-[12px] font-semibold">
              <td colSpan={3} className="px-3 py-2.5 text-right text-slate-500">Totales</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{fmtMoney(totalDebit)}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{fmtMoney(totalCredit)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setLines([...lines, { accountId: '', costCenterId: '', description: '', debit: '', credit: '' }])}>
          <Plus size={13} /> Agregar línea
        </button>
        <span className={`text-[11.5px] font-semibold ${Math.abs(difference) < 0.01 ? 'text-emerald-700' : 'text-rose-600'}`}>
          {Math.abs(difference) < 0.01 ? 'Asiento balanceado' : `Descuadre: ${fmtMoney(difference)}`}
        </span>
      </div>
      {error && <div className="notice notice-danger mt-3 text-[11.5px]">{error}</div>}
    </Modal>
  );
}

function EntriesTab({
  accounts,
  costCenters,
}: {
  accounts: Account[];
  costCenters: Masters['costCenters'];
}) {
  const { can } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search, 300);
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<Row | null>(null);
  const path = `/accounting/entries${qs({ search: debounced, status, type, from, to, limit: 200 })}`;
  const { data, loading, error, reload } = useFetch<Row[]>(path);

  const act = async (row: Row, action: 'post' | 'void') => {
    const ok = await confirm({
      title: action === 'post' ? 'Contabilizar asiento' : 'Anular asiento',
      message:
        action === 'post'
          ? `El asiento ${row.number} pasará al libro diario.`
          : `El asiento ${row.number} quedará anulado y no afectará los saldos.`,
      confirmLabel: action === 'post' ? 'Contabilizar' : 'Anular asiento',
      tone: action === 'post' ? 'primary' : 'danger',
    });
    if (!ok) return;
    try {
      await api.post(`/accounting/entries/${row.id}/${action}`);
      toast.success(action === 'post' ? 'Asiento contabilizado.' : 'Asiento anulado.');
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible completar la operación.');
    }
  };

  return (
    <div>
      <Card>
        <div className="flex flex-wrap items-end gap-2 border-b border-slate-100 p-3">
          <SearchInput value={search} onChange={setSearch} placeholder="Buscar número, descripción o referencia…" className="min-w-[240px] flex-1" />
          <select className="select w-auto" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">Todos los estados</option>
            <option value="POSTED">Contabilizados</option>
            <option value="DRAFT">Borradores</option>
            <option value="VOID">Anulados</option>
          </select>
          <select className="select w-auto" value={type} onChange={(event) => setType(event.target.value)}>
            <option value="">Todos los tipos</option>
            {ENTRY_TYPES.map((entryType) => <option key={entryType} value={entryType}>{entryType}</option>)}
          </select>
          <div className="flex items-center gap-1.5">
            <input type="date" className="input w-auto" value={from} onChange={(event) => setFrom(event.target.value)} title="Desde" />
            <span className="text-slate-400">—</span>
            <input type="date" className="input w-auto" value={to} onChange={(event) => setTo(event.target.value)} title="Hasta" />
          </div>
          {can('accounting.create') && (
            <button type="button" className="btn btn-primary" onClick={() => setCreateOpen(true)}>
              <Plus size={14} /> Nuevo asiento
            </button>
          )}
        </div>

        {loading ? (
          <LoadingBlock rows={7} />
        ) : error ? (
          <ErrorBox message={error} onRetry={reload} />
        ) : !data?.length ? (
          <EmptyState title="Sin asientos" message="No se encontraron asientos para los filtros seleccionados." action={can('accounting.create') ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreateOpen(true)}><Plus size={13} /> Nuevo asiento</button> : undefined} />
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Número</th><th>Fecha</th><th>Descripción</th><th>Tipo</th><th>Origen</th><th>Estado</th>
                  <th className="text-right">Débito</th><th className="text-right">Crédito</th><th className="text-right">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {data.map((entry) => (
                  <tr key={entry.id}>
                    <td className="code">{entry.number}</td>
                    <td className="whitespace-nowrap">{fmtDate(entry.date)}</td>
                    <td>
                      <button type="button" className="max-w-[320px] truncate text-left font-medium text-slate-700 hover:text-blue-700" onClick={() => setSelected(entry)} title="Ver detalle">
                        {entry.description}
                      </button>
                      {entry.reference && <p className="text-[10px] text-slate-400">Ref. {entry.reference}</p>}
                    </td>
                    <td><span className="badge badge-slate">{entry.type}</span></td>
                    <td className="text-[11px] capitalize text-slate-500">{entry.sourceModule ?? 'accounting'}</td>
                    <td><StatusBadge status={entry.status} /></td>
                    <td className="num">{fmtMoney(entry.totalDebit)}</td>
                    <td className="num">{fmtMoney(entry.totalCredit)}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelected(entry)}>Ver</button>
                        {entry.status === 'DRAFT' && can('accounting.post') && (
                          <button type="button" className="btn btn-success btn-sm" onClick={() => act(entry, 'post')} title="Contabilizar"><Check size={12} /></button>
                        )}
                        {entry.status === 'POSTED' && can('accounting.post') && entry.sourceModule === 'accounting' && (
                          <button type="button" className="btn btn-danger btn-sm" onClick={() => act(entry, 'void')} title="Anular"><X size={12} /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {createOpen && (
        <NewEntryModal accounts={accounts} costCenters={costCenters} onClose={() => setCreateOpen(false)} onSaved={reload} />
      )}
      {selected && <EntryDetail entry={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

function JournalTab() {
  const [from, setFrom] = useState(firstDayOfYearInput());
  const [to, setTo] = useState(todayInput());
  const { data, loading, error, reload } = useFetch<{ entries: Row[] }>(`/accounting/journal${qs({ from, to })}`);
  const entries = data?.entries ?? [];
  const totalDebit = entries.reduce((acc, entry) => acc + (entry.lines ?? []).reduce((sum: number, line: Row) => sum + num(line.debit), 0), 0);

  return (
    <Card>
      <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-100 p-3">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Desde"><input type="date" className="input w-auto" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
          <Field label="Hasta"><input type="date" className="input w-auto" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
        </div>
        <button type="button" className="btn btn-secondary btn-sm print-hidden" onClick={() => window.print()}><Printer size={13} /> Imprimir</button>
      </div>
      {loading ? <LoadingBlock rows={8} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !entries.length ? (
        <EmptyState title="Libro diario vacío" message="No hay asientos publicados en el período seleccionado." />
      ) : (
        <div>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Asiento</th><th>Fecha</th><th>Cuenta</th><th>Descripción</th><th>Centro de costo</th><th className="text-right">Débito</th><th className="text-right">Crédito</th></tr></thead>
              <tbody>
                {entries.map((entry) => (
                  (entry.lines ?? []).map((line: Row, index: number) => (
                    <tr key={line.id} className={index === 0 ? 'border-t border-slate-200' : ''}>
                      <td className="code">{index === 0 ? entry.number : ''}</td>
                      <td className="whitespace-nowrap">{index === 0 ? fmtDate(entry.date) : ''}</td>
                      <td className="whitespace-nowrap"><span className="font-mono text-[10.5px] text-slate-400">{line.account?.code}</span> {line.account?.name}</td>
                      <td>{line.description ?? entry.description}</td>
                      <td className="text-[11px] text-slate-500">{line.costCenter?.name ?? '—'}</td>
                      <td className="num">{num(line.debit) ? fmtMoney(line.debit) : ''}</td>
                      <td className="num">{num(line.credit) ? fmtMoney(line.credit) : ''}</td>
                    </tr>
                  ))
                ))}
              </tbody>
            </table>
          </div>
          <TotalsBar items={[
            { label: 'Asientos', value: entries.length },
            { label: 'Total débito', value: fmtMoney(totalDebit), tone: 'blue' },
            { label: 'Total crédito', value: fmtMoney(totalDebit), tone: 'green' },
          ]} />
        </div>
      )}
    </Card>
  );
}

function LedgerTab({ accounts }: { accounts: Account[] }) {
  const [accountId, setAccountId] = useState('');
  const [from, setFrom] = useState(firstDayOfYearInput());
  const [to, setTo] = useState(todayInput());
  const { data, loading, error, reload } = useFetch<Row>(accountId ? `/accounting/ledger${qs({ accountId, from, to })}` : null);
  const postable = accounts.filter((account) => account.isPostable && account.active);

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-end gap-2 p-3">
          <Field label="Cuenta contable" required className="min-w-[280px] flex-1">
            <select className="select" value={accountId} onChange={(event) => setAccountId(event.target.value)}>
              <option value="">Seleccione una cuenta…</option>
              {postable.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
            </select>
          </Field>
          <Field label="Desde"><input type="date" className="input w-auto" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
          <Field label="Hasta"><input type="date" className="input w-auto" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
          <button type="button" className="btn btn-secondary" onClick={reload}>Actualizar</button>
        </div>
      </Card>

      {!accountId ? (
        <Card><EmptyState title="Seleccione una cuenta" message="Elija una cuenta contable para consultar sus movimientos y saldo acumulado." /></Card>
      ) : loading ? (
        <Card><LoadingBlock rows={7} /></Card>
      ) : error ? (
        <Card><ErrorBox message={error} onRetry={reload} /></Card>
      ) : data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Cuenta', value: `${data.account.code} · ${data.account.name}`, small: true },
              { label: 'Saldo inicial', value: fmtMoney(data.opening) },
              { label: 'Débitos / créditos', value: `${fmtMoney(data.debit)} / ${fmtMoney(data.credit)}` },
              { label: 'Saldo final', value: fmtMoney(data.closing) },
            ].map((item) => (
              <Card key={item.label} className="p-3.5">
                <p className="section-title">{item.label}</p>
                <p className={`mt-1 font-bold tracking-tight text-slate-800 ${item.small ? 'text-[12px]' : 'text-[16px]'}`}>{item.value}</p>
              </Card>
            ))}
          </div>
          <Card>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Fecha</th><th>Asiento</th><th>Descripción</th><th>Centro de costo</th><th className="text-right">Débito</th><th className="text-right">Crédito</th><th className="text-right">Saldo</th></tr></thead>
                <tbody>
                  {(data.rows ?? []).map((row: Row) => (
                    <tr key={row.id}>
                      <td className="whitespace-nowrap">{fmtDate(row.date)}</td>
                      <td className="code">{row.entryNumber}</td>
                      <td>{row.description}</td>
                      <td className="text-[11px] text-slate-500">{row.costCenter ?? '—'}</td>
                      <td className="num">{num(row.debit) ? fmtMoney(row.debit) : ''}</td>
                      <td className="num">{num(row.credit) ? fmtMoney(row.credit) : ''}</td>
                      <td className="num font-semibold text-slate-700">{fmtMoney(row.balance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TotalsBar items={[
              { label: 'Movimientos', value: (data.rows ?? []).length },
              { label: 'Débitos', value: fmtMoney(data.debit), tone: 'blue' },
              { label: 'Créditos', value: fmtMoney(data.credit), tone: 'green' },
              { label: 'Saldo final', value: fmtMoney(data.closing) },
            ]} />
          </Card>
        </>
      ) : null}
    </div>
  );
}

function TrialBalanceTab() {
  const [from, setFrom] = useState(firstDayOfYearInput());
  const [to, setTo] = useState(todayInput());
  const { data, loading, error, reload } = useFetch<Row>(`/accounting/trial-balance${qs({ from, to })}`);
  return (
    <Card>
      <CardHeader
        title="Balanza de comprobación"
        subtitle="Saldos iniciales, movimientos del período y saldos finales por cuenta."
        actions={
          <div className="flex items-end gap-2">
            <input type="date" className="input w-auto" value={from} onChange={(event) => setFrom(event.target.value)} />
            <input type="date" className="input w-auto" value={to} onChange={(event) => setTo(event.target.value)} />
            <button type="button" className="btn btn-secondary btn-sm" onClick={reload}>Actualizar</button>
          </div>
        }
      />
      {loading ? <LoadingBlock rows={9} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.rows?.length ? (
        <EmptyState message="No hay movimientos en el período." />
      ) : (
        <div>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Código</th><th>Cuenta</th><th className="text-right">Saldo inicial</th><th className="text-right">Débitos</th><th className="text-right">Créditos</th><th className="text-right">Saldo final</th></tr></thead>
              <tbody>
                {data.rows.map((row: Row) => (
                  <tr key={row.accountId}>
                    <td className="code">{row.code}</td>
                    <td>{row.name}</td>
                    <td className="num">{fmtMoney(row.opening)}</td>
                    <td className="num">{fmtMoney(row.debit)}</td>
                    <td className="num">{fmtMoney(row.credit)}</td>
                    <td className="num font-semibold">{fmtMoney(row.closing)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <TotalsBar items={[
            { label: 'Débitos', value: fmtMoney(data.totals.debit), tone: 'blue' },
            { label: 'Créditos', value: fmtMoney(data.totals.credit), tone: 'green' },
            { label: 'Saldo deudor', value: fmtMoney(data.totals.closingDebit) },
            { label: 'Saldo acreedor', value: fmtMoney(data.totals.closingCredit) },
          ]} />
        </div>
      )}
    </Card>
  );
}

function StatementsTab() {
  const [from, setFrom] = useState(firstDayOfYearInput());
  const [to, setTo] = useState(todayInput());
  const { data, loading, error, reload } = useFetch<Row>(`/accounting/financial-statements${qs({ from, to })}`);

  const sectionRows = (title: string, rows: Row[], totalLabel: string, total: unknown) => (
    <div>
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/70 px-3 py-2">
        <span className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">{title}</span>
      </div>
      {rows.length ? rows.map((row) => (
        <div key={row.accountId} className="flex items-center justify-between border-b border-slate-100 px-3 py-[7px] text-[11.5px]">
          <span className="text-slate-600"><span className="mr-1.5 font-mono text-[10px] text-slate-400">{row.code}</span>{row.name}</span>
          <span className="tabular-nums font-medium text-slate-700">{fmtMoney(row.amount)}</span>
        </div>
      )) : <div className="px-3 py-2 text-[11px] text-slate-400">Sin saldos.</div>}
      <div className="flex items-center justify-between bg-slate-50/80 px-3 py-2 text-[11.5px] font-bold text-slate-700">
        <span>{totalLabel}</span><span className="tabular-nums">{fmtMoney(total)}</span>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-2 p-3">
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Desde"><input type="date" className="input w-auto" value={from} onChange={(event) => setFrom(event.target.value)} /></Field>
            <Field label="Hasta"><input type="date" className="input w-auto" value={to} onChange={(event) => setTo(event.target.value)} /></Field>
            <button type="button" className="btn btn-secondary" onClick={reload}>Actualizar</button>
          </div>
          <button type="button" className="btn btn-secondary btn-sm print-hidden" onClick={() => window.print()}><Printer size={13} /> Imprimir</button>
        </div>
      </Card>

      {loading ? <Card><LoadingBlock rows={10} /></Card> : error ? <Card><ErrorBox message={error} onRetry={reload} /></Card> : data ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <Card>
            <CardHeader title="Balance de situación" subtitle={`Al ${fmtDate(data.to)} · Importes en moneda base`} actions={<span className={`badge ${data.balanceSheet.balanced ? 'badge-green' : 'badge-red'}`}>{data.balanceSheet.balanced ? 'Balanceado' : 'Descuadrado'}</span>} />
            <div>
              {sectionRows('Activo', data.balanceSheet.assets, 'Total activo', data.balanceSheet.totalAssets)}
              {sectionRows('Pasivo', data.balanceSheet.liabilities, 'Total pasivo', data.balanceSheet.totalLiabilities)}
              {sectionRows('Patrimonio', data.balanceSheet.equity, 'Total patrimonio', data.balanceSheet.totalEquity)}
              <div className="flex items-center justify-between border-t-2 border-slate-300 bg-blue-50 px-3 py-2.5 text-[12px] font-bold text-blue-900">
                <span>Pasivo + patrimonio</span>
                <span className="tabular-nums">{fmtMoney(num(data.balanceSheet.totalLiabilities) + num(data.balanceSheet.totalEquity))}</span>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Estado de resultados" subtitle={`Del ${fmtDate(data.from)} al ${fmtDate(data.to)}`} actions={<span className="badge badge-blue">Margen {num(data.incomeStatement.margin).toFixed(1)} %</span>} />
            <div>
              {sectionRows('Ingresos', data.incomeStatement.income, 'Total ingresos', data.incomeStatement.totalIncome)}
              {sectionRows('Costos', data.incomeStatement.costs, 'Total costos', data.incomeStatement.totalCosts)}
              <div className="flex items-center justify-between border-y border-slate-200 bg-slate-50 px-3 py-2 text-[11.5px] font-bold text-slate-700">
                <span>Utilidad bruta</span><span className="tabular-nums">{fmtMoney(data.incomeStatement.grossProfit)}</span>
              </div>
              {sectionRows('Gastos de operación', data.incomeStatement.expenses, 'Total gastos', data.incomeStatement.totalExpenses)}
              <div className="flex items-center justify-between bg-emerald-50 px-3 py-3 text-[12.5px] font-bold text-emerald-900">
                <span>Utilidad neta del período</span>
                <span className="tabular-nums">{fmtMoney(data.incomeStatement.netIncome)}</span>
              </div>
            </div>
          </Card>
        </div>
      ) : null}
    </div>
  );
}

export default function AccountingPage() {
  const [tab, setTab] = useState('entries');
  const { data: masters } = useFetch<Masters>('/masters');
  const accounts = useMemo(() => masters?.accounts ?? [], [masters]);
  const costCenters = useMemo(() => masters?.costCenters ?? [], [masters]);

  return (
    <div>
      <PageHeader
        eyebrow="Núcleo contable"
        title="Contabilidad General"
        subtitle="Libro diario, libro mayor, balanza de comprobación y estados financieros con partida doble."
        icon={<BookOpenCheck size={19} />}
      />
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'entries', label: 'Asientos', icon: <BookOpen size={13} /> },
          { id: 'journal', label: 'Libro Diario', icon: <ListTree size={13} /> },
          { id: 'ledger', label: 'Libro Mayor', icon: <Search size={13} /> },
          { id: 'trial', label: 'Balanza', icon: <Scale size={13} /> },
          { id: 'statements', label: 'Estados Financieros', icon: <FileBarChart2 size={13} /> },
        ]}
      />
      {tab === 'entries' && <EntriesTab accounts={accounts} costCenters={costCenters} />}
      {tab === 'journal' && <JournalTab />}
      {tab === 'ledger' && <LedgerTab accounts={accounts} />}
      {tab === 'trial' && <TrialBalanceTab />}
      {tab === 'statements' && <StatementsTab />}
    </div>
  );
}
