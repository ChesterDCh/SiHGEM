import { useEffect, useState } from 'react';
import {
  CalendarDays,
  ChevronRight,
  CircleDollarSign,
  Landmark,
  Pencil,
  Plus,
  Save,
  Settings2,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useConfirm } from '../components/Confirm';
import { Card, CardHeader, EmptyState, ErrorBox, Field, LoadingBlock, Modal, PageHeader, SearchInput, StatusBadge, Tabs } from '../components/ui';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import { fmtDate, fmtPercent, num, todayInput } from '../lib/format';
import { useFetch } from '../lib/hooks';
import type { Account, CostCenter, EntityConfig, Row } from '../types';

const ACCOUNT_TYPES = [
  { value: 'ASSET', label: 'Activo' },
  { value: 'LIABILITY', label: 'Pasivo' },
  { value: 'EQUITY', label: 'Patrimonio' },
  { value: 'INCOME', label: 'Ingreso' },
  { value: 'EXPENSE', label: 'Gasto' },
  { value: 'COST', label: 'Costo' },
];

const typeTone: Record<string, string> = {
  ASSET: 'badge-blue',
  LIABILITY: 'badge-amber',
  EQUITY: 'badge-violet',
  INCOME: 'badge-green',
  EXPENSE: 'badge-red',
  COST: 'badge-slate',
};

function EntityTab({ entity, canManage, onSaved }: { entity: EntityConfig | null; canManage: boolean; onSaved: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (entity) {
      setForm({
        name: entity.name ?? '',
        legalName: entity.legalName ?? '',
        taxId: entity.taxId ?? '',
        address: entity.address ?? '',
        phone: entity.phone ?? '',
        email: entity.email ?? '',
        currency: entity.currency ?? 'CUP',
        currencySymbol: entity.currencySymbol ?? '$',
        taxRate: String(entity.taxRate ?? ''),
        fiscalYearStartMonth: String(entity.fiscalYearStartMonth ?? 1),
        logoUrl: entity.logoUrl ?? '',
        footerNote: entity.footerNote ?? '',
      });
    }
  }, [entity]);

  const onLogoFile = (file?: File | null) => {
    setError('');
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('El archivo debe ser una imagen (PNG, JPG, WEBP…).');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const max = 256;
        const scale = Math.min(1, max / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
        setForm((current) => ({ ...current, logoUrl: canvas.toDataURL('image/jpeg', 0.9) }));
      };
      image.onerror = () => setError('No fue posible leer la imagen.');
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const save = async () => {
    setError('');
    setBusy(true);
    try {
      await api.put('/config/entity', {
        ...form,
        taxRate: num(form.taxRate),
        fiscalYearStartMonth: num(form.fiscalYearStartMonth),
        email: form.email || '',
      });
      toast.success('Configuración de la entidad actualizada.');
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible guardar la configuración.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeader title="Datos de la entidad" subtitle="Información que aparecerá en comprobantes, reportes y exportaciones." />
        <div className="grid gap-3 p-4 sm:grid-cols-2">
          <Field label="Nombre comercial" required><input className="input" value={form.name ?? ''} onChange={(e) => setForm({ ...form, name: e.target.value })} disabled={!canManage} /></Field>
          <Field label="Razón social" required><input className="input" value={form.legalName ?? ''} onChange={(e) => setForm({ ...form, legalName: e.target.value })} disabled={!canManage} /></Field>
          <Field label="Identificación fiscal" required><input className="input" value={form.taxId ?? ''} onChange={(e) => setForm({ ...form, taxId: e.target.value })} disabled={!canManage} /></Field>
          <Field label="Teléfono"><input className="input" value={form.phone ?? ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} disabled={!canManage} /></Field>
          <Field label="Correo electrónico"><input type="email" className="input" value={form.email ?? ''} onChange={(e) => setForm({ ...form, email: e.target.value })} disabled={!canManage} /></Field>
          <Field label="Dirección"><input className="input" value={form.address ?? ''} onChange={(e) => setForm({ ...form, address: e.target.value })} disabled={!canManage} /></Field>
          <Field label="Moneda base" required hint="Código ISO, por ejemplo CUP o USD."><input className="input uppercase" maxLength={5} value={form.currency ?? ''} onChange={(e) => setForm({ ...form, currency: e.target.value.toUpperCase() })} disabled={!canManage} /></Field>
          <Field label="Símbolo monetario" required><input className="input" maxLength={5} value={form.currencySymbol ?? ''} onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })} disabled={!canManage} /></Field>
          <Field label="Tasa de impuesto" required hint="Porcentaje aplicado por defecto en facturación."><input type="number" step="0.01" className="input" value={form.taxRate ?? ''} onChange={(e) => setForm({ ...form, taxRate: e.target.value })} disabled={!canManage} /></Field>
          <Field label="Mes de inicio fiscal" required><select className="select" value={form.fiscalYearStartMonth ?? '1'} onChange={(e) => setForm({ ...form, fiscalYearStartMonth: e.target.value })} disabled={!canManage}>{Array.from({ length: 12 }, (_, i) => i + 1).map((month) => <option key={month} value={month}>{month}</option>)}</select></Field>
          <Field label="Nota al pie de reportes" className="sm:col-span-2"><textarea className="textarea" value={form.footerNote ?? ''} onChange={(e) => setForm({ ...form, footerNote: e.target.value })} disabled={!canManage} /></Field>
        </div>
        {error && <div className="mx-4 mb-3 notice notice-danger text-[11.5px]">{error}</div>}
        {canManage && (
          <div className="flex justify-end border-t border-slate-100 px-4 py-3">
            <button type="button" className="btn btn-primary" onClick={save} disabled={busy}><Save size={14} /> {busy ? 'Guardando…' : 'Guardar configuración'}</button>
          </div>
        )}
      </Card>

      <div className="space-y-4">
        <Card className="overflow-hidden">
          <div className="bg-gradient-to-br from-blue-800 to-blue-600 p-5 text-white">
            <div className="flex items-center gap-3">
              {form.logoUrl ? (
                <img src={String(form.logoUrl)} alt="Logo de la entidad" className="h-14 w-14 shrink-0 rounded-xl bg-white object-contain p-1 shadow" />
              ) : (
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-white/15 text-lg font-black">S</div>
              )}
              <div className="min-w-0"><p className="text-[16px] font-bold leading-5">{entity?.name ?? 'SiHGEM'}</p><p className="text-[10.5px] text-blue-100">{entity?.legalName}</p></div>
            </div>
            {canManage && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-[10.5px] font-semibold transition hover:bg-white/20">
                  <Upload size={12} /> Subir imagen
                  <input type="file" accept="image/*" className="hidden" onChange={(event) => { onLogoFile(event.target.files?.[0]); event.target.value = ''; }} />
                </label>
                {form.logoUrl && (
                  <button type="button" className="flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-[10.5px] font-semibold transition hover:bg-white/20" onClick={() => setForm({ ...form, logoUrl: '' })}>
                    <Trash2 size={12} /> Quitar
                  </button>
                )}
                <span className="text-[9.5px] text-blue-100/80">Se muestra en el login y en los PDF.</span>
              </div>
            )}
            <div className="mt-4 space-y-1 border-t border-white/15 pt-3 text-[10.5px] text-blue-100">
              <p>{entity?.taxId ?? '—'}</p>
              <p>{entity?.address ?? 'Dirección no configurada'}</p>
              <p>{entity?.phone ?? '—'} · {entity?.email ?? '—'}</p>
            </div>
          </div>
          <div className="space-y-2 p-4 text-[11.5px]">
            <div className="flex justify-between"><span className="text-slate-400">Moneda</span><span className="font-semibold">{entity?.currency} ({entity?.currencySymbol})</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Impuesto por defecto</span><span className="font-semibold">{fmtPercent(entity?.taxRate)}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Inicio del ejercicio</span><span className="font-semibold">Mes {entity?.fiscalYearStartMonth}</span></div>
          </div>
        </Card>
        <div className="notice notice-info text-[11.5px]">
          <CircleDollarSign size={16} className="mt-0.5 shrink-0" />
          <div>Los cambios en la moneda e impuesto se aplican a nuevos documentos; los registros históricos conservan sus valores originales.</div>
        </div>
      </div>
    </div>
  );
}

function FiscalYearsTab({ canManage }: { canManage: boolean }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload } = useFetch<Row[]>('/config/fiscal-years');
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ name: String(new Date().getFullYear()), startDate: `${new Date().getFullYear()}-01-01`, endDate: `${new Date().getFullYear()}-12-31`, isCurrent: true });

  const save = async () => {
    setFormError('');
    setBusy(true);
    try {
      await api.post('/config/fiscal-years', form);
      toast.success('Ejercicio fiscal creado.');
      setOpen(false);
      reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No fue posible crear el ejercicio.');
    } finally {
      setBusy(false);
    }
  };

  const closeYear = async (row: Row) => {
    const ok = await confirm({ title: 'Cerrar ejercicio fiscal', message: `El ejercicio ${row.name} quedará cerrado y no podrá reabrirse.`, confirmLabel: 'Cerrar ejercicio', tone: 'danger' });
    if (!ok) return;
    try {
      await api.post(`/config/fiscal-years/${row.id}/close`);
      toast.success('Ejercicio fiscal cerrado.');
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible cerrar el ejercicio.');
    }
  };

  const setCurrent = async (row: Row) => {
    try {
      await api.put(`/config/fiscal-years/${row.id}`, { isCurrent: true });
      toast.success('Ejercicio marcado como actual.');
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible actualizar el ejercicio.');
    }
  };

  return (
    <Card>
      <CardHeader
        title="Ejercicios fiscales"
        subtitle="Períodos anuales que enmarcan la contabilidad y los presupuestos."
        actions={canManage ? <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen(true)}><Plus size={13} /> Nuevo ejercicio</button> : undefined}
      />
      {loading ? <LoadingBlock /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay ejercicios fiscales registrados." /> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Ejercicio</th><th>Inicio</th><th>Cierre</th><th>Estado</th><th>Actual</th><th className="text-right">Acciones</th></tr></thead>
            <tbody>
              {data.map((year) => (
                <tr key={year.id}>
                  <td className="font-semibold">{year.name}</td>
                  <td>{fmtDate(year.startDate)}</td>
                  <td>{fmtDate(year.endDate)}</td>
                  <td><StatusBadge status={year.status} /></td>
                  <td>{year.isCurrent ? <span className="badge badge-blue">Vigente</span> : <span className="text-slate-400">—</span>}</td>
                  <td>
                    <div className="flex justify-end gap-1">
                      {canManage && !year.isCurrent && year.status === 'OPEN' && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCurrent(year)}>Marcar actual</button>}
                      {canManage && year.status === 'OPEN' && <button type="button" className="btn btn-danger btn-sm" onClick={() => closeYear(year)}>Cerrar</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={open} title="Nuevo ejercicio fiscal" onClose={() => setOpen(false)} size="sm" footer={<><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Crear ejercicio'}</button></>}>
        <div className="space-y-3">
          <Field label="Nombre" required hint="Por ejemplo: 2026."><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Fecha de inicio" required><input type="date" className="input" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></Field>
            <Field label="Fecha de cierre" required><input type="date" className="input" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></Field>
          </div>
          <label className="flex items-center gap-2 text-[12px] text-slate-600"><input type="checkbox" checked={form.isCurrent} onChange={(e) => setForm({ ...form, isCurrent: e.target.checked })} /> Marcar como ejercicio actual</label>
          {formError && <div className="notice notice-danger text-[11.5px]">{formError}</div>}
        </div>
      </Modal>
    </Card>
  );
}

function AccountModal({ account, accounts, onClose, onSaved }: { account: Account | null; accounts: Account[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    code: account?.code ?? '',
    name: account?.name ?? '',
    type: account?.type ?? 'ASSET',
    parentId: account?.parentId ?? '',
    isPostable: account?.isPostable ?? true,
    active: account?.active ?? true,
    description: account?.description ?? '',
  });

  const save = async () => {
    setError('');
    setBusy(true);
    try {
      const payload = { ...form, parentId: form.parentId || null, description: form.description || undefined };
      if (account) await api.put(`/config/accounts/${account.id}`, payload);
      else await api.post('/config/accounts', payload);
      toast.success(account ? 'Cuenta actualizada.' : 'Cuenta creada.');
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No fue posible guardar la cuenta.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open title={account ? `Editar cuenta ${account.code}` : 'Nueva cuenta contable'} onClose={onClose} footer={<><button type="button" className="btn btn-secondary" onClick={onClose}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar cuenta'}</button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Código" required><input className="input font-mono" maxLength={20} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
        <Field label="Tipo" required><select className="select" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as Account['type'] })}>{ACCOUNT_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}</select></Field>
        <Field label="Nombre" required className="sm:col-span-2"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Cuenta padre" className="sm:col-span-2"><select className="select" value={form.parentId} onChange={(e) => setForm({ ...form, parentId: e.target.value })}><option value="">Sin cuenta padre (raíz)</option>{accounts.filter((item) => item.id !== account?.id).map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}</select></Field>
        <Field label="Descripción" className="sm:col-span-2"><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-[12px] text-slate-600"><input type="checkbox" checked={form.isPostable} onChange={(e) => setForm({ ...form, isPostable: e.target.checked })} /> Admite movimientos</label>
        <label className="flex items-center gap-2 text-[12px] text-slate-600"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Cuenta activa</label>
      </div>
      {error && <div className="notice notice-danger mt-3 text-[11.5px]">{error}</div>}
    </Modal>
  );
}

function AccountsTab({ canManage }: { canManage: boolean }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload } = useFetch<Account[]>('/config/accounts');
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [modal, setModal] = useState<{ open: boolean; account: Account | null }>({ open: false, account: null });

  const filtered = (data ?? []).filter((account) =>
    (!type || account.type === type) &&
    (!search || `${account.code} ${account.name}`.toLowerCase().includes(search.toLowerCase())),
  );

  const remove = async (account: Account) => {
    const ok = await confirm({ title: 'Eliminar cuenta', message: `¿Desea eliminar la cuenta ${account.code} · ${account.name}? Solo es posible si no tiene movimientos.`, confirmLabel: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    try {
      await api.delete(`/config/accounts/${account.id}`);
      toast.success('Cuenta eliminada.');
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible eliminar la cuenta.');
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Buscar por código o nombre…" className="min-w-[220px] flex-1" />
        <select className="select w-auto" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Todos los tipos</option>
          {ACCOUNT_TYPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
        <span className="text-[11px] text-slate-400">{filtered.length} cuentas</span>
        {canManage && <button type="button" className="btn btn-primary btn-sm" onClick={() => setModal({ open: true, account: null })}><Plus size={13} /> Nueva cuenta</button>}
      </div>
      {loading ? <LoadingBlock rows={9} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !filtered.length ? <EmptyState message="No se encontraron cuentas." /> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Cuenta</th><th>Tipo</th><th>Movimientos</th><th>Estado</th><th>Descripción</th><th className="text-right">Acciones</th></tr></thead>
            <tbody>
              {filtered.map((account) => (
                <tr key={account.id}>
                  <td><span className="font-mono text-[11px] font-bold text-slate-500">{account.code}</span><span className="ml-2 font-medium text-slate-700">{account.name}</span></td>
                  <td><span className={`badge ${typeTone[account.type] ?? 'badge-slate'}`}>{ACCOUNT_TYPES.find((item) => item.value === account.type)?.label ?? account.type}</span></td>
                  <td>{account.isPostable ? <span className="badge badge-green">Postable</span> : <span className="text-[11px] text-slate-400">Agrupadora</span>}</td>
                  <td>{account.active ? <span className="badge badge-green">Activa</span> : <span className="badge badge-slate">Inactiva</span>}</td>
                  <td className="max-w-[260px] truncate text-[11px] text-slate-500">{account.description ?? '—'}</td>
                  <td>
                    {canManage && (
                      <div className="flex justify-end gap-1">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setModal({ open: true, account })}><Pencil size={12} /></button>
                        <button type="button" className="btn btn-ghost btn-sm text-rose-600" onClick={() => remove(account)}><Trash2 size={12} /></button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {modal.open && <AccountModal account={modal.account} accounts={data ?? []} onClose={() => setModal({ open: false, account: null })} onSaved={reload} />}
    </Card>
  );
}

function CostCentersTab({ canManage }: { canManage: boolean }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload } = useFetch<CostCenter[]>('/config/cost-centers');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<CostCenter | null>(null);
  const [form, setForm] = useState({ code: '', name: '', manager: '', active: true });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const startNew = () => { setEditing(null); setForm({ code: '', name: '', manager: '', active: true }); setFormError(''); setOpen(true); };
  const startEdit = (row: CostCenter) => { setEditing(row); setForm({ code: row.code, name: row.name, manager: row.manager ?? '', active: row.active }); setFormError(''); setOpen(true); };

  const save = async () => {
    setBusy(true); setFormError('');
    try {
      if (editing) await api.put(`/config/cost-centers/${editing.id}`, form);
      else await api.post('/config/cost-centers', form);
      toast.success(editing ? 'Centro de costo actualizado.' : 'Centro de costo creado.');
      setOpen(false); reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No fue posible guardar el centro de costo.');
    } finally { setBusy(false); }
  };

  const remove = async (row: CostCenter) => {
    const ok = await confirm({ title: 'Eliminar centro de costo', message: `¿Desea eliminar ${row.name}? Solo es posible si no tiene registros asociados.`, confirmLabel: 'Eliminar', tone: 'danger' });
    if (!ok) return;
    try { await api.delete(`/config/cost-centers/${row.id}`); toast.success('Centro de costo eliminado.'); reload(); }
    catch (err) { toast.error(err instanceof Error ? err.message : 'No fue posible eliminar.'); }
  };

  return (
    <Card>
      <CardHeader title="Centros de costo" subtitle="Unidades analíticas para imputar gastos, activos, nómina y presupuestos." actions={canManage ? <button type="button" className="btn btn-primary btn-sm" onClick={startNew}><Plus size={13} /> Nuevo centro</button> : undefined} />
      {loading ? <LoadingBlock /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay centros de costo." /> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Código</th><th>Nombre</th><th>Responsable</th><th>Estado</th><th className="text-right">Acciones</th></tr></thead>
            <tbody>
              {data.map((row) => (
                <tr key={row.id}>
                  <td className="code">{row.code}</td>
                  <td className="font-medium">{row.name}</td>
                  <td>{row.manager ?? '—'}</td>
                  <td>{row.active ? <span className="badge badge-green">Activo</span> : <span className="badge badge-slate">Inactivo</span>}</td>
                  <td>{canManage && <div className="flex justify-end gap-1"><button type="button" className="btn btn-ghost btn-sm" onClick={() => startEdit(row)}><Pencil size={12} /></button><button type="button" className="btn btn-ghost btn-sm text-rose-600" onClick={() => remove(row)}><Trash2 size={12} /></button></div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={open} title={editing ? 'Editar centro de costo' : 'Nuevo centro de costo'} onClose={() => setOpen(false)} size="sm" footer={<><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button></>}>
        <div className="space-y-3">
          <Field label="Código" required><input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
          <Field label="Nombre" required><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Responsable"><input className="input" value={form.manager} onChange={(e) => setForm({ ...form, manager: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-[12px] text-slate-600"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Activo</label>
          {formError && <div className="notice notice-danger text-[11.5px]">{formError}</div>}
        </div>
      </Modal>
    </Card>
  );
}

function ExpenseElementsTab({ canManage, accounts }: { canManage: boolean; accounts: Account[] }) {
  const toast = useToast();
  const { data, loading, error, reload } = useFetch<Row[]>('/config/expense-elements');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState({ code: '', name: '', accountId: '', description: '', active: true });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const startNew = () => { setEditing(null); setForm({ code: '', name: '', accountId: '', description: '', active: true }); setFormError(''); setOpen(true); };
  const startEdit = (row: Row) => { setEditing(row); setForm({ code: row.code, name: row.name, accountId: row.accountId ?? '', description: row.description ?? '', active: row.active }); setFormError(''); setOpen(true); };

  const save = async () => {
    setBusy(true); setFormError('');
    try {
      const payload = { ...form, accountId: form.accountId || null };
      if (editing) await api.put(`/config/expense-elements/${editing.id}`, payload);
      else await api.post('/config/expense-elements', payload);
      toast.success(editing ? 'Elemento actualizado.' : 'Elemento de gasto creado.');
      setOpen(false); reload();
    } catch (err) { setFormError(err instanceof Error ? err.message : 'No fue posible guardar el elemento.'); }
    finally { setBusy(false); }
  };

  return (
    <Card>
      <CardHeader title="Elementos de gasto" subtitle="Clasificación analítica de gastos vinculada al catálogo contable." actions={canManage ? <button type="button" className="btn btn-primary btn-sm" onClick={startNew}><Plus size={13} /> Nuevo elemento</button> : undefined} />
      {loading ? <LoadingBlock /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay elementos de gasto." /> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Código</th><th>Nombre</th><th>Cuenta contable</th><th>Descripción</th><th>Estado</th><th className="text-right">Acciones</th></tr></thead>
            <tbody>
              {data.map((row) => (
                <tr key={row.id}>
                  <td className="code">{row.code}</td>
                  <td className="font-medium">{row.name}</td>
                  <td>{row.account ? `${row.account.code} · ${row.account.name}` : '—'}</td>
                  <td className="max-w-[280px] truncate text-[11px] text-slate-500">{row.description ?? '—'}</td>
                  <td>{row.active ? <span className="badge badge-green">Activo</span> : <span className="badge badge-slate">Inactivo</span>}</td>
                  <td>{canManage && <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEdit(row)}><Pencil size={12} /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={open} title={editing ? 'Editar elemento de gasto' : 'Nuevo elemento de gasto'} onClose={() => setOpen(false)} size="sm" footer={<><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button></>}>
        <div className="space-y-3">
          <Field label="Código" required><input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
          <Field label="Nombre" required><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Cuenta contable"><select className="select" value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })}><option value="">Sin cuenta</option>{accounts.filter((a) => a.isPostable).map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}</select></Field>
          <Field label="Descripción"><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-[12px] text-slate-600"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Activo</label>
          {formError && <div className="notice notice-danger text-[11.5px]">{formError}</div>}
        </div>
      </Modal>
    </Card>
  );
}

export default function ConfigPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState('entity');
  const canManage = can('config.manage');
  const { data: entity, loading: entityLoading, error: entityError, reload: reloadEntity } = useFetch<EntityConfig>('/config/entity');
  const { data: accounts } = useFetch<Account[]>('/config/accounts');

  return (
    <div>
      <PageHeader
        eyebrow="Módulo de configuración"
        title="Configuración y Seguridad"
        subtitle="Datos de la entidad, ejercicios fiscales, catálogo de cuentas y centros de costo."
        icon={<Settings2 size={19} />}
      />
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'entity', label: 'Entidad', icon: <Landmark size={13} /> },
          { id: 'years', label: 'Ejercicios fiscales', icon: <CalendarDays size={13} /> },
          { id: 'accounts', label: 'Catálogo de cuentas', icon: <Tag size={13} />, count: accounts?.length },
          { id: 'centers', label: 'Centros de costo', icon: <ChevronRight size={13} /> },
          { id: 'expenses', label: 'Elementos de gasto', icon: <CircleDollarSign size={13} /> },
        ]}
      />
      {tab === 'entity' && (entityLoading ? <Card><LoadingBlock /></Card> : entityError ? <Card><ErrorBox message={entityError} onRetry={reloadEntity} /></Card> : <EntityTab entity={entity} canManage={canManage} onSaved={reloadEntity} />)}
      {tab === 'years' && <FiscalYearsTab canManage={canManage} />}
      {tab === 'accounts' && <AccountsTab canManage={canManage} />}
      {tab === 'centers' && <CostCentersTab canManage={canManage} />}
      {tab === 'expenses' && <ExpenseElementsTab canManage={canManage} accounts={accounts ?? []} />}
    </div>
  );
}
