import { useState } from 'react';
import {
  AlertTriangle,
  Car,
  Droplets,
  Flame,
  Fuel,
  Gauge,
  Lightbulb,
  MapPin,
  Pencil,
  Plus,
  Route,
  Zap,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { Card, CardHeader, EmptyState, ErrorBox, Field, LoadingBlock, Modal, PageHeader, Tabs, TotalsBar } from '../components/ui';
import { MiniBars, ProgressBar } from '../components/charts';
import { useToast } from '../components/Toast';
import { api, qs } from '../lib/api';
import { fmtDate, fmtMoney, fmtNumber, num, todayInput } from '../lib/format';
import { useFetch } from '../lib/hooks';
import type { Masters, Row } from '../types';

const ENERGY_TYPES = [
  { value: 'ELECTRICITY', label: 'Electricidad', icon: Zap, tone: 'bg-yellow-50 text-yellow-700', unit: 'kWh' },
  { value: 'WATER', label: 'Agua', icon: Droplets, tone: 'bg-sky-50 text-sky-700', unit: 'm³' },
  { value: 'FUEL', label: 'Combustible', icon: Fuel, tone: 'bg-orange-50 text-orange-700', unit: 'L' },
  { value: 'GAS', label: 'Gas', icon: Flame, tone: 'bg-rose-50 text-rose-700', unit: 'm³' },
];

const energyMeta = (type: string) => ENERGY_TYPES.find((item) => item.value === type) ?? ENERGY_TYPES[0];

function SummaryTab() {
  const { data, loading, error, reload } = useFetch<Row>('/energy/summary');
  const { data: alertData } = useFetch<Row>('/energy/alerts');

  if (loading) return <Card><LoadingBlock rows={8} /></Card>;
  if (error) return <Card><ErrorBox message={error} onRetry={reload} /></Card>;
  if (!data) return null;

  const costByType = new Map((data.byType ?? []).map((row: Row) => [row.type, row.cost]));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {ENERGY_TYPES.map((type) => {
          const Icon = type.icon;
          const row = (data.byType ?? []).find((item: Row) => item.type === type.value);
          return (
            <Card key={type.value} className="flex items-center gap-3 p-4">
              <div className={`stat-icon ${type.tone}`}><Icon size={19} /></div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{type.label}</p>
                <p className="truncate text-[17px] font-bold text-slate-900">{row ? `${fmtNumber(row.quantity)} ${type.unit}` : '—'}</p>
                <p className="text-[10.5px] text-slate-400">{fmtMoney(costByType.get(type.value) ?? 0)}</p>
              </div>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Costo energético mensual" subtitle="Últimos seis meses de consumo valorizado." />
          <div className="p-4">
            <MiniBars data={(data.series ?? []).map((row: Row) => ({ label: row.label, value: row.cost }))} />
            <div className="mt-4 grid grid-cols-3 gap-3 border-t border-slate-100 pt-3">
              {(['electricity', 'water', 'fuel'] as const).map((key) => {
                const meta = key === 'electricity' ? ENERGY_TYPES[0] : key === 'water' ? ENERGY_TYPES[1] : ENERGY_TYPES[2];
                return (
                  <div key={key}>
                    <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Último mes · {meta.label}</p>
                    <p className="mt-1 text-[14px] font-bold text-slate-800">
                      {fmtNumber(data.series?.[data.series.length - 1]?.[key] ?? 0)} {meta.unit}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Costo total del mes" subtitle="Consumos registrados en el período." />
          <div className="flex flex-col items-center justify-center px-4 py-6">
            <div className="flex h-24 w-24 items-center justify-center rounded-full border-8 border-yellow-100 bg-yellow-50 text-yellow-700">
              <Zap size={30} />
            </div>
            <p className="mt-3 text-[24px] font-bold tracking-tight text-slate-900">{fmtMoney(data.totalCost)}</p>
            <p className="mt-1 text-[11px] text-slate-400">Factura energética mensual</p>
            <div className="mt-4 w-full space-y-2 border-t border-slate-100 pt-3 text-[11px]">
              <div className="flex justify-between"><span className="text-slate-400">Viajes del mes</span><span className="font-semibold">{data.fleetTrips}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Vehículos activos</span><span className="font-semibold">{data.fleet?.length ?? 0}</span></div>
              <div className="flex justify-between"><span className="text-slate-400">Alertas detectadas</span><span className="font-semibold text-rose-600">{alertData?.alerts?.length ?? 0}</span></div>
            </div>
          </div>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="Eficiencia de flota" subtitle="Índice de consumo de los vehículos activos en el mes." />
          {!data.fleet?.length ? <EmptyState message="No hay vehículos activos." /> : (
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Vehículo</th><th className="text-right">Viajes</th><th className="text-right">Distancia</th><th className="text-right">Combustible</th><th className="text-right">Índice</th><th className="w-[130px]">Referencia</th></tr></thead>
                <tbody>
                  {data.fleet.map((row: Row) => {
                    const deviation = num(row.reference) > 0 ? ((num(row.index) - num(row.reference)) / num(row.reference)) * 100 : 0;
                    return (
                      <tr key={row.id}>
                        <td><p className="font-semibold">{row.plate}</p><p className="text-[10px] text-slate-400">{row.brand}</p></td>
                        <td className="num">{row.trips}</td>
                        <td className="num">{fmtNumber(row.distance)} km</td>
                        <td className="num">{fmtNumber(row.liters)} L</td>
                        <td className="num font-semibold">{num(row.index).toFixed(2)}</td>
                        <td>
                          <p className={`text-[10.5px] font-semibold ${deviation > 15 ? 'text-rose-600' : 'text-emerald-600'}`}>
                            {deviation > 0 ? '+' : ''}{deviation.toFixed(1)} % vs {num(row.reference).toFixed(2)}
                          </p>
                          <ProgressBar value={Math.max(0, Math.min(100, num(row.reference) > 0 ? (num(row.index) / num(row.reference)) * 100 : 0))} tone={deviation > 15 ? 'rose' : 'green'} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Alertas de consumo" subtitle="Desviaciones significativas frente al promedio y referencias." />
          {!alertData?.alerts?.length ? (
            <EmptyState title="Sin alertas" message="Los consumos se mantienen dentro de los rangos esperados." />
          ) : (
            <div className="divide-y divide-slate-100">
              {alertData.alerts.map((alert: Row) => (
                <div key={alert.id} className="flex gap-3 px-4 py-3">
                  <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${alert.severity === 'ALTA' ? 'bg-rose-50 text-rose-600' : 'bg-amber-50 text-amber-600'}`}>
                    <AlertTriangle size={15} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-[11.5px] font-semibold text-slate-700">{alert.title}</p>
                      <span className={`badge ${alert.severity === 'ALTA' ? 'badge-red' : 'badge-amber'}`}>{alert.severity}</span>
                    </div>
                    <p className="mt-0.5 text-[10.5px] leading-4 text-slate-400">{alert.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function ConsumptionsTab({ canCreate }: { canCreate: boolean }) {
  const toast = useToast();
  const { data: masters } = useFetch<Masters>('/masters');
  const { data: equipment } = useFetch<Row[]>('/energy/equipment');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [type, setType] = useState('');
  const { data, loading, error, reload } = useFetch<Row[]>(`/energy/consumptions${qs({ from, to, type })}`);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ date: todayInput(), type: 'ELECTRICITY', area: '', equipmentId: '', quantity: '', unit: 'kWh', cost: '', reference: '', notes: '', postEntry: true });

  const openModal = () => {
    setForm({ date: todayInput(), type: 'ELECTRICITY', area: '', equipmentId: '', quantity: '', unit: 'kWh', cost: '', reference: '', notes: '', postEntry: true });
    setFormError('');
    setOpen(true);
  };

  const save = async () => {
    setFormError('');
    if (!form.area.trim() || num(form.quantity) <= 0) {
      setFormError('Indique el área y una cantidad mayor que cero.');
      return;
    }
    setBusy(true);
    try {
      await api.post('/energy/consumptions', {
        ...form,
        equipmentId: form.equipmentId || null,
        quantity: num(form.quantity),
        cost: num(form.cost),
      });
      toast.success('Consumo registrado y contabilizado.');
      setOpen(false);
      reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No fue posible registrar el consumo.');
    } finally {
      setBusy(false);
    }
  };

  const totalCost = (data ?? []).reduce((acc, row) => acc + num(row.cost), 0);

  return (
    <div className="space-y-3">
      <Card>
        <div className="flex flex-wrap items-end gap-2 border-b border-slate-100 p-3">
          <select className="select w-auto" value={type} onChange={(event) => setType(event.target.value)}>
            <option value="">Todos los tipos</option>
            {ENERGY_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
          <input type="date" className="input w-auto" value={from} onChange={(event) => setFrom(event.target.value)} title="Desde" />
          <input type="date" className="input w-auto" value={to} onChange={(event) => setTo(event.target.value)} title="Hasta" />
          <span className="ml-auto text-[11px] text-slate-400">{data?.length ?? 0} registros · {fmtMoney(totalCost)}</span>
          {canCreate && <button type="button" className="btn btn-primary" onClick={openModal}><Plus size={14} /> Registrar consumo</button>}
        </div>
        {loading ? <LoadingBlock rows={7} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay consumos registrados." /> : (
          <div>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Número</th><th>Fecha</th><th>Tipo</th><th>Área</th><th>Equipo</th><th className="text-right">Cantidad</th><th>Unidad</th><th className="text-right">Costo</th><th>Referencia</th><th>Asiento</th></tr></thead>
                <tbody>
                  {data.map((row) => {
                    const meta = energyMeta(row.type);
                    return (
                      <tr key={row.id}>
                        <td className="code">{row.number}</td>
                        <td className="whitespace-nowrap">{fmtDate(row.date)}</td>
                        <td><span className="badge badge-slate">{meta.label}</span></td>
                        <td className="font-medium">{row.area}</td>
                        <td className="text-[11px]">{row.equipment?.name ?? '—'}</td>
                        <td className="num">{fmtNumber(row.quantity)}</td>
                        <td>{row.unit}</td>
                        <td className="num font-semibold">{fmtMoney(row.cost)}</td>
                        <td className="text-[11px] text-slate-500">{row.reference ?? '—'}</td>
                        <td>{row.journalEntryId ? <span className="badge badge-green">Contabilizado</span> : <span className="badge badge-slate">Sin asiento</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <TotalsBar items={[{ label: 'Registros', value: data.length }, { label: 'Costo total', value: fmtMoney(totalCost), tone: 'blue' }]} />
          </div>
        )}
      </Card>

      <Modal open={open} title="Registrar consumo energético" subtitle="El consumo con costo genera automáticamente el asiento de gasto energético." onClose={() => setOpen(false)} size="lg" footer={<><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Registrando…' : 'Registrar consumo'}</button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Fecha" required><input type="date" className="input" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} /></Field>
          <Field label="Tipo" required><select className="select" value={form.type} onChange={(event) => { const meta = energyMeta(event.target.value); setForm({ ...form, type: event.target.value, unit: meta.unit }); }}>{ENERGY_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
          <Field label="Área o centro" required><input className="input" value={form.area} onChange={(event) => setForm({ ...form, area: event.target.value })} placeholder="Producción, administración…" /></Field>
          <Field label="Equipo o medidor"><select className="select" value={form.equipmentId} onChange={(event) => setForm({ ...form, equipmentId: event.target.value })}><option value="">Sin equipo</option>{(equipment ?? []).map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></Field>
          <Field label="Cantidad" required><input type="number" step="0.01" className="input" value={form.quantity} onChange={(event) => setForm({ ...form, quantity: event.target.value })} /></Field>
          <Field label="Unidad" required><input className="input" value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} /></Field>
          <Field label="Costo" hint="Si es mayor que cero y marca la opción, se contabiliza."><input type="number" step="0.01" className="input" value={form.cost} onChange={(event) => setForm({ ...form, cost: event.target.value })} /></Field>
          <Field label="Referencia"><input className="input" value={form.reference} onChange={(event) => setForm({ ...form, reference: event.target.value })} placeholder="Factura, lectura, etc." /></Field>
          <Field label="Notas" className="sm:col-span-2"><input className="input" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></Field>
          <label className="flex items-center gap-2 text-[12px] text-slate-600 sm:col-span-2"><input type="checkbox" checked={form.postEntry} onChange={(event) => setForm({ ...form, postEntry: event.target.checked })} /> Contabilizar gasto energético automáticamente</label>
        </div>
        {formError && <div className="notice notice-danger mt-3 text-[11.5px]">{formError}</div>}
      </Modal>
    </div>
  );
}

function EquipmentTab({ canManage }: { canManage: boolean }) {
  const toast = useToast();
  const { data, loading, error, reload } = useFetch<Row[]>('/energy/equipment');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ code: '', name: '', type: 'ELECTRICITY', area: '', unit: 'kWh', ratedConsumption: '' });

  const startNew = () => { setEditing(null); setForm({ code: '', name: '', type: 'ELECTRICITY', area: '', unit: 'kWh', ratedConsumption: '' }); setFormError(''); setOpen(true); };
  const startEdit = (row: Row) => { setEditing(row); setForm({ code: row.code, name: row.name, type: row.type, area: row.area, unit: row.unit, ratedConsumption: row.ratedConsumption === null ? '' : String(row.ratedConsumption) }); setFormError(''); setOpen(true); };

  const save = async () => {
    setFormError('');
    if (!form.name.trim() || !form.area.trim() || !form.unit.trim()) { setFormError('Indique nombre, área y unidad de medida.'); return; }
    setBusy(true);
    try {
      const payload = { ...form, code: form.code || undefined, ratedConsumption: form.ratedConsumption === '' ? null : num(form.ratedConsumption) };
      if (editing) await api.put(`/energy/equipment/${editing.id}`, payload);
      else await api.post('/energy/equipment', payload);
      toast.success(editing ? 'Equipo actualizado.' : 'Equipo registrado.');
      setOpen(false); reload();
    } catch (err) { setFormError(err instanceof Error ? err.message : 'No fue posible guardar el equipo.'); }
    finally { setBusy(false); }
  };

  return (
    <Card>
      <CardHeader title="Equipos y medidores" subtitle="Activos consumidores de energía asociados a áreas de la organización." actions={canManage ? <button type="button" className="btn btn-primary btn-sm" onClick={startNew}><Plus size={13} /> Nuevo equipo</button> : undefined} />
      {loading ? <LoadingBlock /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay equipos registrados." /> : (
        <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.map((row) => {
            const meta = energyMeta(row.type);
            const Icon = meta.icon;
            return (
              <div key={row.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${meta.tone}`}><Icon size={17} /></div>
                    <div><p className="text-[12.5px] font-semibold text-slate-800">{row.name}</p><p className="font-mono text-[10px] text-slate-400">{row.code}</p></div>
                  </div>
                  {canManage && <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEdit(row)}><Pencil size={12} /></button>}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-[10.5px]">
                  <div><p className="text-slate-400">Área</p><p className="font-semibold text-slate-600">{row.area}</p></div>
                  <div><p className="text-slate-400">Unidad</p><p className="font-semibold text-slate-600">{row.unit}</p></div>
                  <div><p className="text-slate-400">Consumo nominal</p><p className="font-semibold text-slate-600">{row.ratedConsumption === null ? '—' : `${fmtNumber(row.ratedConsumption)} ${row.unit}`}</p></div>
                  <div><p className="text-slate-400">Registros</p><p className="font-semibold text-slate-600">{row._count?.consumptions ?? 0}</p></div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <Modal open={open} title={editing ? 'Editar equipo' : 'Nuevo equipo'} onClose={() => setOpen(false)} size="sm" footer={<><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar equipo'}</button></>}>
        <div className="space-y-3">
          <Field label="Código" hint="Automático si se deja vacío."><input className="input" value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} /></Field>
          <Field label="Nombre" required><input className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field>
          <Field label="Tipo" required><select className="select" value={form.type} onChange={(event) => { const meta = energyMeta(event.target.value); setForm({ ...form, type: event.target.value, unit: meta.unit }); }}>{ENERGY_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></Field>
          <Field label="Área" required><input className="input" value={form.area} onChange={(event) => setForm({ ...form, area: event.target.value })} /></Field>
          <Field label="Unidad de medida" required><input className="input" value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} /></Field>
          <Field label="Consumo nominal"><input type="number" step="0.01" className="input" value={form.ratedConsumption} onChange={(event) => setForm({ ...form, ratedConsumption: event.target.value })} /></Field>
          {formError && <div className="notice notice-danger text-[11.5px]">{formError}</div>}
        </div>
      </Modal>
    </Card>
  );
}

function VehiclesTab({ canManage, masters }: { canManage: boolean; masters: Masters | null }) {
  const toast = useToast();
  const { data, loading, error, reload } = useFetch<Row[]>('/energy/vehicles');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ code: '', plate: '', brand: '', model: '', fuelType: 'DIESEL', tankCapacity: '', referenceConsumption: '', costCenterId: '' });

  const startNew = () => { setEditing(null); setForm({ code: '', plate: '', brand: '', model: '', fuelType: 'DIESEL', tankCapacity: '', referenceConsumption: '', costCenterId: '' }); setFormError(''); setOpen(true); };
  const startEdit = (row: Row) => { setEditing(row); setForm({ code: row.code, plate: row.plate, brand: row.brand, model: row.model, fuelType: row.fuelType, tankCapacity: String(row.tankCapacity), referenceConsumption: String(row.referenceConsumption), costCenterId: row.costCenterId ?? '' }); setFormError(''); setOpen(true); };

  const save = async () => {
    setFormError('');
    if (!form.plate.trim() || !form.brand.trim() || !form.model.trim()) { setFormError('Indique matrícula, marca y modelo.'); return; }
    setBusy(true);
    try {
      const payload = { ...form, code: form.code || undefined, tankCapacity: num(form.tankCapacity), referenceConsumption: num(form.referenceConsumption), costCenterId: form.costCenterId || null };
      if (editing) await api.put(`/energy/vehicles/${editing.id}`, payload);
      else await api.post('/energy/vehicles', payload);
      toast.success(editing ? 'Vehículo actualizado.' : 'Vehículo registrado.');
      setOpen(false); reload();
    } catch (err) { setFormError(err instanceof Error ? err.message : 'No fue posible guardar el vehículo.'); }
    finally { setBusy(false); }
  };

  return (
    <Card>
      <CardHeader title="Flota de vehículos" subtitle="Vehículos, capacidad de tanque y consumo de referencia." actions={canManage ? <button type="button" className="btn btn-primary btn-sm" onClick={startNew}><Plus size={13} /> Nuevo vehículo</button> : undefined} />
      {loading ? <LoadingBlock /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay vehículos registrados." /> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Código</th><th>Matrícula</th><th>Vehículo</th><th>Combustible</th><th className="text-right">Tanque</th><th className="text-right">Consumo ref.</th><th>Centro de costo</th><th className="text-right">Hojas de ruta</th><th>Estado</th><th className="text-right">Acciones</th></tr></thead>
            <tbody>
              {data.map((row) => (
                <tr key={row.id}>
                  <td className="code">{row.code}</td>
                  <td className="font-mono font-semibold">{row.plate}</td>
                  <td>{row.brand} {row.model}</td>
                  <td><span className="badge badge-slate">{row.fuelType === 'DIESEL' ? 'Diésel' : row.fuelType === 'GASOLINE' ? 'Gasolina' : row.fuelType === 'LPG' ? 'GLP' : 'Eléctrico'}</span></td>
                  <td className="num">{fmtNumber(row.tankCapacity)} L</td>
                  <td className="num">{num(row.referenceConsumption).toFixed(2)} L/100 km</td>
                  <td className="text-[11px]">{row.costCenter?.name ?? '—'}</td>
                  <td className="num">{row._count?.trips ?? 0}</td>
                  <td>{row.active ? <span className="badge badge-green">Activo</span> : <span className="badge badge-slate">Inactivo</span>}</td>
                  <td className="text-right">{canManage && <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEdit(row)}><Pencil size={12} /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={open} title={editing ? 'Editar vehículo' : 'Nuevo vehículo'} onClose={() => setOpen(false)} size="lg" footer={<><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar vehículo'}</button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Código" hint="Automático si se deja vacío."><input className="input" value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} /></Field>
          <Field label="Matrícula" required><input className="input" value={form.plate} onChange={(event) => setForm({ ...form, plate: event.target.value })} /></Field>
          <Field label="Marca" required><input className="input" value={form.brand} onChange={(event) => setForm({ ...form, brand: event.target.value })} /></Field>
          <Field label="Modelo" required><input className="input" value={form.model} onChange={(event) => setForm({ ...form, model: event.target.value })} /></Field>
          <Field label="Combustible" required><select className="select" value={form.fuelType} onChange={(event) => setForm({ ...form, fuelType: event.target.value })}><option value="DIESEL">Diésel</option><option value="GASOLINE">Gasolina</option><option value="LPG">GLP</option><option value="ELECTRIC">Eléctrico</option></select></Field>
          <Field label="Capacidad del tanque (L)"><input type="number" step="0.01" className="input" value={form.tankCapacity} onChange={(event) => setForm({ ...form, tankCapacity: event.target.value })} /></Field>
          <Field label="Consumo de referencia" hint="Litros por cada 100 km."><input type="number" step="0.01" className="input" value={form.referenceConsumption} onChange={(event) => setForm({ ...form, referenceConsumption: event.target.value })} /></Field>
          <Field label="Centro de costo"><select className="select" value={form.costCenterId} onChange={(event) => setForm({ ...form, costCenterId: event.target.value })}><option value="">Sin asignar</option>{(masters?.costCenters ?? []).filter((center) => center.active).map((center) => <option key={center.id} value={center.id}>{center.code} · {center.name}</option>)}</select></Field>
        </div>
        {formError && <div className="notice notice-danger mt-3 text-[11.5px]">{formError}</div>}
      </Modal>
    </Card>
  );
}

function TripsTab({ canCreate, masters }: { canCreate: boolean; masters: Masters | null }) {
  const toast = useToast();
  const { data: vehicles } = useFetch<Row[]>('/energy/vehicles');
  const [vehicleId, setVehicleId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { data, loading, error, reload } = useFetch<Row[]>(`/energy/trips${qs({ vehicleId, from, to })}`);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ date: todayInput(), vehicleId: '', driver: '', origin: '', destination: '', startOdometer: '', endOdometer: '', fuelLiters: '', fuelCost: '', notes: '', bankAccountId: '', postEntry: true });

  const openModal = () => {
    setForm({ date: todayInput(), vehicleId: vehicles?.[0]?.id ?? '', driver: '', origin: '', destination: '', startOdometer: '', endOdometer: '', fuelLiters: '', fuelCost: '', notes: '', bankAccountId: '', postEntry: true });
    setFormError('');
    setOpen(true);
  };

  const distance = Math.max(0, num(form.endOdometer) - num(form.startOdometer));
  const index = distance > 0 ? (num(form.fuelLiters) / distance) * 100 : 0;

  const save = async () => {
    setFormError('');
    if (!form.vehicleId || !form.driver.trim() || distance <= 0 || num(form.fuelLiters) <= 0) {
      setFormError('Seleccione el vehículo, indique el conductor, un recorrido válido y el combustible.');
      return;
    }
    setBusy(true);
    try {
      await api.post('/energy/trips', {
        ...form,
        bankAccountId: form.bankAccountId || null,
        startOdometer: num(form.startOdometer),
        endOdometer: num(form.endOdometer),
        fuelLiters: num(form.fuelLiters),
        fuelCost: num(form.fuelCost),
      });
      toast.success('Hoja de ruta registrada y contabilizada.');
      setOpen(false); reload();
    } catch (err) { setFormError(err instanceof Error ? err.message : 'No fue posible registrar el viaje.'); }
    finally { setBusy(false); }
  };

  const totalFuel = (data ?? []).reduce((acc, row) => acc + num(row.fuelCost), 0);
  const totalDistance = (data ?? []).reduce((acc, row) => acc + num(row.distance), 0);

  return (
    <div className="space-y-3">
      <Card>
        <div className="flex flex-wrap items-end gap-2 border-b border-slate-100 p-3">
          <select className="select w-auto" value={vehicleId} onChange={(event) => setVehicleId(event.target.value)}>
            <option value="">Todos los vehículos</option>
            {(vehicles ?? []).map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.plate} · {vehicle.brand} {vehicle.model}</option>)}
          </select>
          <input type="date" className="input w-auto" value={from} onChange={(event) => setFrom(event.target.value)} title="Desde" />
          <input type="date" className="input w-auto" value={to} onChange={(event) => setTo(event.target.value)} title="Hasta" />
          <span className="ml-auto text-[11px] text-slate-400">{fmtNumber(totalDistance)} km · {fmtMoney(totalFuel)}</span>
          {canCreate && <button type="button" className="btn btn-primary" onClick={openModal}><Route size={14} /> Nueva hoja de ruta</button>}
        </div>
        {loading ? <LoadingBlock rows={7} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay hojas de ruta registradas." /> : (
          <div>
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th>Número</th><th>Fecha</th><th>Vehículo</th><th>Conductor</th><th>Ruta</th><th className="text-right">Distancia</th><th className="text-right">Combustible</th><th className="text-right">Índice</th><th className="text-right">Costo</th></tr></thead>
                <tbody>
                  {data.map((row) => (
                    <tr key={row.id}>
                      <td className="code">{row.number}</td>
                      <td className="whitespace-nowrap">{fmtDate(row.date)}</td>
                      <td><p className="font-semibold">{row.vehicle?.plate}</p><p className="text-[10px] text-slate-400">{row.vehicle?.brand} {row.vehicle?.model}</p></td>
                      <td>{row.driver}</td>
                      <td className="text-[11px] text-slate-500">{row.origin ?? '—'} → {row.destination ?? '—'}</td>
                      <td className="num">{fmtNumber(row.distance)} km</td>
                      <td className="num">{fmtNumber(row.fuelLiters)} L</td>
                      <td className="num font-semibold">{num(row.consumptionIndex).toFixed(2)}</td>
                      <td className="num">{fmtMoney(row.fuelCost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TotalsBar items={[{ label: 'Viajes', value: data.length }, { label: 'Distancia', value: `${fmtNumber(totalDistance)} km`, tone: 'blue' }, { label: 'Combustible', value: fmtMoney(totalFuel), tone: 'rose' }]} />
          </div>
        )}
      </Card>

      <Modal open={open} title="Nueva hoja de ruta" subtitle="El combustible consumido puede contabilizarse contra gasto energético y banco o cuentas por pagar." onClose={() => setOpen(false)} size="lg" footer={<><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Registrando…' : 'Registrar viaje'}</button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Fecha" required><input type="date" className="input" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} /></Field>
          <Field label="Vehículo" required><select className="select" value={form.vehicleId} onChange={(event) => setForm({ ...form, vehicleId: event.target.value })}><option value="">Seleccione…</option>{(vehicles ?? []).filter((vehicle) => vehicle.active).map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.plate} · {vehicle.brand} {vehicle.model}</option>)}</select></Field>
          <Field label="Conductor" required><input className="input" value={form.driver} onChange={(event) => setForm({ ...form, driver: event.target.value })} /></Field>
          <Field label="Origen"><input className="input" value={form.origin} onChange={(event) => setForm({ ...form, origin: event.target.value })} /></Field>
          <Field label="Destino"><input className="input" value={form.destination} onChange={(event) => setForm({ ...form, destination: event.target.value })} /></Field>
          <div className="hidden sm:block" />
          <Field label="Odómetro inicial" required><input type="number" step="0.1" className="input" value={form.startOdometer} onChange={(event) => setForm({ ...form, startOdometer: event.target.value })} /></Field>
          <Field label="Odómetro final" required><input type="number" step="0.1" className="input" value={form.endOdometer} onChange={(event) => setForm({ ...form, endOdometer: event.target.value })} /></Field>
          <Field label="Combustible (litros)" required><input type="number" step="0.01" className="input" value={form.fuelLiters} onChange={(event) => setForm({ ...form, fuelLiters: event.target.value })} /></Field>
          <Field label="Costo del combustible"><input type="number" step="0.01" className="input" value={form.fuelCost} onChange={(event) => setForm({ ...form, fuelCost: event.target.value })} /></Field>
          <Field label="Cuenta de pago"><select className="select" value={form.bankAccountId} onChange={(event) => setForm({ ...form, bankAccountId: event.target.value })}><option value="">Cuentas por pagar</option>{(masters?.bankAccounts ?? []).filter((bank) => bank.active).map((bank) => <option key={bank.id} value={bank.id}>{bank.name}</option>)}</select></Field>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11.5px]">
            <p className="text-slate-400">Recorrido / índice</p>
            <p className="mt-1 text-[14px] font-bold text-slate-900">{fmtNumber(distance)} km · {index.toFixed(2)} L/100 km</p>
          </div>
          <Field label="Notas" className="sm:col-span-2"><input className="input" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></Field>
          <label className="flex items-center gap-2 text-[12px] text-slate-600 sm:col-span-2"><input type="checkbox" checked={form.postEntry} onChange={(event) => setForm({ ...form, postEntry: event.target.checked })} /> Contabilizar el combustible automáticamente</label>
        </div>
        {formError && <div className="notice notice-danger mt-3 text-[11.5px]">{formError}</div>}
      </Modal>
    </div>
  );
}

export default function EnergyPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState('summary');
  const { data: masters } = useFetch<Masters>('/masters');
  const canCreate = can('energy.create');
  const canManage = can('energy.manage');

  return (
    <div>
      <PageHeader
        eyebrow="Módulo de gestión energética"
        title="Gestión Energética"
        subtitle="Control de electricidad, agua, combustible y flota, con alertas y contabilización automática."
        icon={<Zap size={19} />}
      />
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'summary', label: 'Resumen', icon: <Gauge size={13} /> },
          { id: 'consumptions', label: 'Consumos', icon: <Lightbulb size={13} /> },
          { id: 'equipment', label: 'Equipos', icon: <Zap size={13} /> },
          { id: 'vehicles', label: 'Vehículos', icon: <Car size={13} /> },
          { id: 'trips', label: 'Hojas de ruta', icon: <MapPin size={13} /> },
        ]}
      />
      {tab === 'summary' && <SummaryTab />}
      {tab === 'consumptions' && <ConsumptionsTab canCreate={canCreate} />}
      {tab === 'equipment' && <EquipmentTab canManage={canManage} />}
      {tab === 'vehicles' && <VehiclesTab canManage={canManage} masters={masters} />}
      {tab === 'trips' && <TripsTab canCreate={canCreate} masters={masters} />}
    </div>
  );
}
