import { useMemo, useState } from 'react';
import {
  Building2,
  CalendarClock,
  ClipboardList,
  Coins,
  Pencil,
  Plus,
  Search,
  Trash2,
  TrendingDown,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useConfirm } from '../components/Confirm';
import { Card, CardHeader, EmptyState, ErrorBox, Field, LoadingBlock, Modal, PageHeader, SearchInput, StatusBadge, Tabs, TotalsBar } from '../components/ui';
import { useToast } from '../components/Toast';
import { api, qs } from '../lib/api';
import { fmtDate, fmtMoney, num, todayInput, monthInput } from '../lib/format';
import { useFetch } from '../lib/hooks';
import type { Masters, Row } from '../types';

function AssetModal({ asset, masters, onClose, onSaved }: { asset: Row | null; masters: Masters | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    code: asset?.code ?? '',
    name: asset?.name ?? '',
    category: asset?.category ?? '',
    acquisitionDate: asset ? String(asset.acquisitionDate).slice(0, 10) : todayInput(),
    cost: asset ? String(asset.cost) : '',
    residualValue: asset ? String(asset.residualValue) : '0',
    usefulLifeMonths: asset ? String(asset.usefulLifeMonths) : '60',
    costCenterId: asset?.costCenterId ?? '',
  });

  const save = async () => {
    setError('');
    setBusy(true);
    try {
      const payload = { ...form, cost: num(form.cost), residualValue: num(form.residualValue), usefulLifeMonths: num(form.usefulLifeMonths), costCenterId: form.costCenterId || null };
      if (asset) await api.put(`/assets/assets/${asset.id}`, payload);
      else await api.post('/assets/assets', payload);
      toast.success(asset ? 'Activo fijo actualizado.' : 'Activo fijo registrado y contabilizado.');
      onSaved(); onClose();
    } catch (err) { setError(err instanceof Error ? err.message : 'No fue posible guardar el activo.'); }
    finally { setBusy(false); }
  };

  return (
    <Modal open title={asset ? `Editar activo · ${asset.code}` : 'Nuevo activo fijo'} subtitle={asset ? undefined : 'El alta genera automáticamente el asiento contra efectivo.'} onClose={onClose} size="lg" footer={<><button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar activo'}</button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Código" hint="Automático si se deja vacío."><input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
        <Field label="Categoría" required><input className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Equipos, vehículos, mobiliario…" /></Field>
        <Field label="Nombre del activo" required className="sm:col-span-2"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Fecha de adquisición" required><input type="date" className="input" value={form.acquisitionDate} onChange={(e) => setForm({ ...form, acquisitionDate: e.target.value })} /></Field>
        <Field label="Centro de costo"><select className="select" value={form.costCenterId} onChange={(e) => setForm({ ...form, costCenterId: e.target.value })}><option value="">Sin asignar</option>{(masters?.costCenters ?? []).filter((center) => center.active).map((center) => <option key={center.id} value={center.id}>{center.code} · {center.name}</option>)}</select></Field>
        <Field label="Costo de adquisición" required><input type="number" step="0.01" className="input" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} /></Field>
        <Field label="Valor residual" required><input type="number" step="0.01" className="input" value={form.residualValue} onChange={(e) => setForm({ ...form, residualValue: e.target.value })} /></Field>
        <Field label="Vida útil (meses)" required><input type="number" className="input" value={form.usefulLifeMonths} onChange={(e) => setForm({ ...form, usefulLifeMonths: e.target.value })} /></Field>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] leading-5 text-slate-500">
          Depreciación mensual estimada: <strong className="text-slate-800">{fmtMoney((num(form.cost) - num(form.residualValue)) / Math.max(1, num(form.usefulLifeMonths)))}</strong>
        </div>
      </div>
      {error && <div className="notice notice-danger mt-3 text-[11.5px]">{error}</div>}
    </Modal>
  );
}

function DisposeModal({ asset, masters, onClose, onSaved }: { asset: Row; masters: Masters | null; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ date: todayInput(), proceeds: '0', bankAccountId: '' });

  const save = async () => {
    setBusy(true); setError('');
    try {
      await api.post(`/assets/assets/${asset.id}/dispose`, { ...form, proceeds: num(form.proceeds), bankAccountId: form.bankAccountId || null });
      toast.success('Activo dado de baja y contabilizado.');
      onSaved(); onClose();
    } catch (err) { setError(err instanceof Error ? err.message : 'No fue posible dar de baja el activo.'); }
    finally { setBusy(false); }
  };

  return (
    <Modal open title={`Dar de baja · ${asset.code}`} subtitle={`${asset.name} · Valor neto ${fmtMoney(asset.bookValue)}`} onClose={onClose} size="sm" footer={<><button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button><button type="button" className="btn border-rose-600 bg-rose-600 text-white" onClick={save} disabled={busy}>{busy ? 'Procesando…' : 'Dar de baja'}</button></>}>
        <div className="space-y-3">
          <Field label="Fecha de baja" required><input type="date" className="input" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
          <Field label="Importe de venta o recuperación"><input type="number" step="0.01" className="input" value={form.proceeds} onChange={(e) => setForm({ ...form, proceeds: e.target.value })} /></Field>
          <Field label="Cuenta de depósito"><select className="select" value={form.bankAccountId} onChange={(e) => setForm({ ...form, bankAccountId: e.target.value })}><option value="">Efectivo por defecto</option>{(masters?.bankAccounts ?? []).map((bank) => <option key={bank.id} value={bank.id}>{bank.name}</option>)}</select></Field>
          {error && <div className="notice notice-danger text-[11.5px]">{error}</div>}
        </div>
    </Modal>
  );
}

function DepreciateModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [period, setPeriod] = useState(monthInput());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async () => {
    setBusy(true); setError('');
    try {
      const result = await api.post<{ message: string; assets: number; total: number }>('/assets/assets/depreciate', { period });
      toast.success(result.message);
      onSaved(); onClose();
    } catch (err) { setError(err instanceof Error ? err.message : 'No fue posible procesar la depreciación.'); }
    finally { setBusy(false); }
  };
  return (
    <Modal open title="Depreciación del período" subtitle="Se deprecian todos los activos activos pendientes del período indicado." onClose={onClose} size="sm" footer={<><button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button><button type="button" className="btn btn-primary" onClick={run} disabled={busy}>{busy ? 'Procesando…' : 'Ejecutar depreciación'}</button></>}>
      <Field label="Período" required hint="Formato AAAA-MM."><input type="month" className="input" value={period} onChange={(e) => setPeriod(e.target.value)} /></Field>
      {error && <div className="notice notice-danger mt-3 text-[11.5px]">{error}</div>}
    </Modal>
  );
}

export default function AssetsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const canManage = can('assets.manage');
  const [tab, setTab] = useState('assets');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const { data, loading, error, reload } = useFetch<Row[]>(`/assets/assets${qs({ search, status })}`);
  const { data: masters } = useFetch<Masters>('/masters');
  const [assetModal, setAssetModal] = useState<{ open: boolean; asset: Row | null }>({ open: false, asset: null });
  const [detail, setDetail] = useState<Row | null>(null);
  const [dispose, setDispose] = useState<Row | null>(null);
  const [depreciate, setDepreciate] = useState(false);

  const totals = useMemo(() => ({
    cost: (data ?? []).reduce((acc, row) => acc + num(row.cost), 0),
    accumulated: (data ?? []).reduce((acc, row) => acc + num(row.accumulatedDepreciation), 0),
    book: (data ?? []).reduce((acc, row) => acc + num(row.bookValue), 0),
    active: (data ?? []).filter((row) => row.status === 'ACTIVE').length,
  }), [data]);

  return (
    <div>
      <PageHeader
        eyebrow="Módulo de activos"
        title="Activos Fijos"
        subtitle="Registro de bienes, depreciación mensual automática y control de bajas."
        icon={<Building2 size={19} />}
        actions={canManage ? <><button type="button" className="btn btn-secondary" onClick={() => setDepreciate(true)}><TrendingDown size={14} /> Depreciar período</button><button type="button" className="btn btn-primary" onClick={() => setAssetModal({ open: true, asset: null })}><Plus size={14} /> Nuevo activo</button></> : undefined}
      />
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'assets', label: 'Activos', icon: <Building2 size={13} />, count: data?.length },
          { id: 'depreciations', label: 'Depreciaciones', icon: <ClipboardList size={13} /> },
        ]}
      />

      {tab === 'assets' && (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Costo de adquisición', value: fmtMoney(totals.cost), icon: Coins, tone: 'bg-blue-50 text-blue-700' },
              { label: 'Depreciación acumulada', value: fmtMoney(totals.accumulated), icon: TrendingDown, tone: 'bg-amber-50 text-amber-700' },
              { label: 'Valor neto contable', value: fmtMoney(totals.book), icon: Building2, tone: 'bg-emerald-50 text-emerald-700' },
              { label: 'Activos en operación', value: totals.active, icon: ClipboardList, tone: 'bg-violet-50 text-violet-700' },
            ].map((item) => { const Icon = item.icon; return <Card key={item.label} className="flex items-center gap-3 p-4"><div className={`stat-icon ${item.tone}`}><Icon size={18} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{item.label}</p><p className="text-[17px] font-bold text-slate-900">{item.value}</p></div></Card>; })}
          </div>

          <Card>
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
              <SearchInput value={search} onChange={setSearch} placeholder="Buscar activo por código o nombre…" className="min-w-[220px] flex-1" />
              <select className="select w-auto" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Todos los estados</option><option value="ACTIVE">Activos</option><option value="DISPOSED">Dados de baja</option></select>
            </div>
            {loading ? <LoadingBlock rows={7} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay activos fijos registrados." /> : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>Código</th><th>Activo</th><th>Categoría</th><th>Adquisición</th><th>Centro de costo</th><th className="text-right">Costo</th><th className="text-right">Dep. acumulada</th><th className="text-right">Valor neto</th><th>Estado</th><th className="text-right">Acciones</th></tr></thead>
                  <tbody>
                    {data.map((row) => (
                      <tr key={row.id}>
                        <td className="code">{row.code}</td>
                        <td><button type="button" className="text-left font-medium text-slate-700 hover:text-blue-700" onClick={() => setDetail(row)}>{row.name}</button><p className="text-[10px] text-slate-400">Vida útil {row.usefulLifeMonths} meses</p></td>
                        <td>{row.category}</td>
                        <td>{fmtDate(row.acquisitionDate)}</td>
                        <td className="text-[11px]">{row.costCenter?.name ?? '—'}</td>
                        <td className="num">{fmtMoney(row.cost)}</td>
                        <td className="num">{fmtMoney(row.accumulatedDepreciation)}</td>
                        <td className="num font-semibold">{fmtMoney(row.bookValue)}</td>
                        <td><StatusBadge status={row.status} /></td>
                        <td>
                          <div className="flex justify-end gap-1">
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDetail(row)}>Ver</button>
                            {canManage && row.status === 'ACTIVE' && <><button type="button" className="btn btn-ghost btn-sm" onClick={() => setAssetModal({ open: true, asset: row })} title="Editar"><Pencil size={12} /></button><button type="button" className="btn btn-danger btn-sm" onClick={() => setDispose(row)}>Baja</button></>}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {data?.length ? <TotalsBar items={[{ label: 'Costo', value: fmtMoney(totals.cost), tone: 'blue' }, { label: 'Depreciación', value: fmtMoney(totals.accumulated), tone: 'rose' }, { label: 'Valor neto', value: fmtMoney(totals.book), tone: 'green' }]} /> : null}
          </Card>
        </div>
      )}

      {tab === 'depreciations' && <DepreciationsTab />}

      {assetModal.open && <AssetModal asset={assetModal.asset} masters={masters} onClose={() => setAssetModal({ open: false, asset: null })} onSaved={reload} />}
      {dispose && <DisposeModal asset={dispose} masters={masters} onClose={() => setDispose(null)} onSaved={reload} />}
      {depreciate && <DepreciateModal onClose={() => setDepreciate(false)} onSaved={reload} />}
      <Modal open={Boolean(detail)} title={detail ? `${detail.code} · ${detail.name}` : ''} subtitle={detail ? `${detail.category} · Adquirido el ${fmtDate(detail.acquisitionDate)}` : ''} onClose={() => setDetail(null)} size="lg" footer={<button type="button" className="btn btn-secondary" onClick={() => setDetail(null)}>Cerrar</button>}>
        {detail && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4">
              {[{ label: 'Costo', value: fmtMoney(detail.cost) }, { label: 'Valor residual', value: fmtMoney(detail.residualValue) }, { label: 'Depreciación acumulada', value: fmtMoney(detail.accumulatedDepreciation) }, { label: 'Valor neto', value: fmtMoney(detail.bookValue) }].map((item) => <div key={item.label} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3"><p className="section-title">{item.label}</p><p className="mt-1 text-[13px] font-bold text-slate-800">{item.value}</p></div>)}
            </div>
            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">Últimas depreciaciones</p>
              {detail.depreciations?.length ? (
                <div className="table-wrap rounded-xl border border-slate-200">
                  <table className="data-table">
                    <thead><tr><th>Período</th><th>Fecha</th><th className="text-right">Importe</th></tr></thead>
                    <tbody>{detail.depreciations.map((dep: Row) => <tr key={dep.id}><td className="font-semibold">{dep.period}</td><td>{fmtDate(dep.date)}</td><td className="num">{fmtMoney(dep.amount)}</td></tr>)}</tbody>
                  </table>
                </div>
              ) : <p className="rounded-xl border border-dashed border-slate-200 px-3 py-5 text-center text-[11.5px] text-slate-400">Aún no se han registrado depreciaciones.</p>}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function DepreciationsTab() {
  const [period, setPeriod] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { data, loading, error, reload } = useFetch<Row[]>(`/assets/assets/depreciations${qs({ period, from, to })}`);
  const total = (data ?? []).reduce((acc, row) => acc + num(row.amount), 0);
  return (
    <Card>
      <div className="flex flex-wrap items-end gap-2 border-b border-slate-100 p-3">
        <Field label="Período"><input type="month" className="input w-auto" value={period} onChange={(e) => setPeriod(e.target.value)} /></Field>
        <Field label="Desde"><input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="Hasta"><input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
      </div>
      {loading ? <LoadingBlock rows={7} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState title="Sin depreciaciones" message="No se encontraron depreciaciones para los filtros seleccionados." /> : (
        <div>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Período</th><th>Activo</th><th>Categoría</th><th>Fecha</th><th className="text-right">Importe</th></tr></thead>
              <tbody>{data.map((row) => <tr key={row.id}><td className="code">{row.period}</td><td><p className="font-medium">{row.asset?.name}</p><p className="font-mono text-[10px] text-slate-400">{row.asset?.code}</p></td><td>{row.asset?.category}</td><td>{fmtDate(row.date)}</td><td className="num font-semibold">{fmtMoney(row.amount)}</td></tr>)}</tbody>
            </table>
          </div>
          <TotalsBar items={[{ label: 'Registros', value: data.length }, { label: 'Total depreciado', value: fmtMoney(total), tone: 'blue' }]} />
        </div>
      )}
    </Card>
  );
}
