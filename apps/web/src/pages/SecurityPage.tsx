import { useMemo, useState } from 'react';
import {
  Activity,
  KeyRound,
  Pencil,
  Plus,
  ShieldCheck,
  ShieldEllipsis,
  Trash2,
  UserCheck,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useConfirm } from '../components/Confirm';
import { Card, CardHeader, EmptyState, ErrorBox, Field, LoadingBlock, Modal, PageHeader, SearchInput, Tabs } from '../components/ui';
import { useToast } from '../components/Toast';
import { api, qs } from '../lib/api';
import { fmtDateTime } from '../lib/format';
import { useFetch } from '../lib/hooks';
import type { Row } from '../types';

const MODULE_LABELS: Record<string, string> = {
  dashboard: 'Panel', security: 'Seguridad', audit: 'Auditoría', config: 'Configuración',
  accounting: 'Contabilidad', billing: 'Facturación', finance: 'Finanzas', inventory: 'Inventarios',
  assets: 'Activos fijos', payroll: 'Nómina', budgets: 'Presupuestos', costs: 'Costos',
  energy: 'Energía', reports: 'Reportes',
};

function UsersTab() {
  const { can, user: currentUser } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload } = useFetch<Row[]>('/users');
  const { data: roles } = useFetch<Row[]>('/roles');
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<{ open: boolean; user: Row | null }>({ open: false, user: null });
  const [form, setForm] = useState({ username: '', fullName: '', email: '', department: '', phone: '', idNumber: '', roleId: '', password: '', active: true });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const filtered = (data ?? []).filter((row) =>
    !search || `${row.username} ${row.fullName} ${row.email ?? ''} ${row.department ?? ''} ${row.role?.name ?? ''}`.toLowerCase().includes(search.toLowerCase()),
  );

  const startNew = () => {
    setForm({ username: '', fullName: '', email: '', department: '', phone: '', idNumber: '', roleId: roles?.[0]?.id ?? '', password: '', active: true });
    setFormError('');
    setModal({ open: true, user: null });
  };

  const startEdit = (row: Row) => {
    setForm({ username: row.username, fullName: row.fullName, email: row.email ?? '', department: row.department ?? '', phone: row.phone ?? '', idNumber: row.idNumber ?? '', roleId: row.roleId ?? '', password: '', active: row.active });
    setFormError('');
    setModal({ open: true, user: row });
  };

  const save = async () => {
    setFormError('');
    if (!form.fullName.trim() || !form.roleId) {
      setFormError('Complete el nombre y el rol del usuario.');
      return;
    }
    if (!modal.user && (!form.username.trim() || form.password.length < 8)) {
      setFormError('En un usuario nuevo, indique el usuario y una contraseña de al menos 8 caracteres.');
      return;
    }
    setBusy(true);
    try {
      if (modal.user) {
        await api.put(`/users/${modal.user.id}`, {
          fullName: form.fullName,
          email: form.email || '',
          department: form.department,
          phone: form.phone,
          idNumber: form.idNumber,
          roleId: form.roleId,
          active: form.active,
          ...(form.password ? { password: form.password } : {}),
        });
        toast.success('Usuario actualizado.');
      } else {
        await api.post('/users', {
          username: form.username,
          fullName: form.fullName,
          email: form.email || '',
          department: form.department,
          phone: form.phone,
          idNumber: form.idNumber,
          roleId: form.roleId,
          password: form.password,
        });
        toast.success('Usuario creado correctamente.');
      }
      setModal({ open: false, user: null });
      reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No fue posible guardar el usuario.');
    } finally {
      setBusy(false);
    }
  };

  const deactivate = async (row: Row) => {
    const ok = await confirm({ title: 'Desactivar usuario', message: `El usuario ${row.username} perderá el acceso al sistema.`, confirmLabel: 'Desactivar', tone: 'danger' });
    if (!ok) return;
    try { await api.delete(`/users/${row.id}`); toast.success('Usuario desactivado.'); reload(); }
    catch (err) { toast.error(err instanceof Error ? err.message : 'No fue posible desactivar.'); }
  };

  const activeCount = (data ?? []).filter((row) => row.active).length;
  const departments = new Set((data ?? []).map((row) => row.department).filter(Boolean));

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Usuarios registrados', value: data?.length ?? 0, icon: UsersRound, tone: 'bg-blue-50 text-blue-700' },
          { label: 'Usuarios activos', value: activeCount, icon: UserCheck, tone: 'bg-emerald-50 text-emerald-700' },
          { label: 'Roles definidos', value: roles?.length ?? 0, icon: ShieldCheck, tone: 'bg-violet-50 text-violet-700' },
          { label: 'Departamentos', value: departments.size, icon: Activity, tone: 'bg-amber-50 text-amber-700' },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.label} className="flex items-center gap-3 p-3.5">
              <div className={`stat-icon ${item.tone}`}><Icon size={18} /></div>
              <div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{item.label}</p><p className="text-[17px] font-bold text-slate-900">{item.value}</p></div>
            </Card>
          );
        })}
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <SearchInput value={search} onChange={setSearch} placeholder="Buscar usuario, nombre o departamento…" className="min-w-[240px] flex-1" />
          {can('security.create') && <button type="button" className="btn btn-primary btn-sm" onClick={startNew}><Plus size={13} /> Nuevo usuario</button>}
        </div>
        {loading ? <LoadingBlock rows={7} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !filtered.length ? <EmptyState message="No se encontraron usuarios." /> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Usuario</th><th>Nombre completo</th><th>Departamento</th><th>Rol</th><th>Último acceso</th><th>Estado</th><th className="text-right">Acciones</th></tr></thead>
              <tbody>
                {filtered.map((row) => (
                  <tr key={row.id}>
                    <td><span className="font-mono text-[11px] font-semibold text-slate-600">@{row.username}</span>{row.id === currentUser?.id && <span className="ml-1.5 badge badge-blue">Tú</span>}</td>
                    <td><p className="font-medium text-slate-700">{row.fullName}</p><p className="text-[10px] text-slate-400">{row.email ?? 'Sin correo'}</p></td>
                    <td>{row.department ?? '—'}</td>
                    <td><span className="badge badge-slate">{row.role?.name ?? '—'}</span></td>
                    <td className="whitespace-nowrap text-[11px] text-slate-500">{row.lastLoginAt ? fmtDateTime(row.lastLoginAt) : 'Nunca'}</td>
                    <td>{row.active ? <span className="badge badge-green">Activo</span> : <span className="badge badge-red">Inactivo</span>}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        {can('security.update') && <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEdit(row)} title="Editar"><Pencil size={12} /></button>}
                        {can('security.delete') && row.active && row.id !== currentUser?.id && <button type="button" className="btn btn-ghost btn-sm text-rose-600" onClick={() => deactivate(row)} title="Desactivar"><Trash2 size={12} /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={modal.open}
        title={modal.user ? `Editar usuario · ${modal.user.username}` : 'Nuevo usuario'}
        subtitle="Los accesos se derivan del rol asignado y su departamento."
        onClose={() => setModal({ open: false, user: null })}
        footer={<><button type="button" className="btn btn-secondary" onClick={() => setModal({ open: false, user: null })}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar usuario'}</button></>}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {!modal.user && <Field label="Nombre de usuario" required hint="Solo letras, números, punto, guion o guion bajo."><input className="input" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} autoComplete="off" /></Field>}
          <Field label="Nombre completo" required className={modal.user ? 'sm:col-span-2' : ''}><input className="input" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
          <Field label="Correo electrónico"><input type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label="Teléfono"><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          <Field label="Carnet de identidad" hint="Se usa en el pie de los reportes impresos y PDF."><input className="input" value={form.idNumber} onChange={(e) => setForm({ ...form, idNumber: e.target.value })} /></Field>
          <Field label="Departamento"><input className="input" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} placeholder="Se toma del rol si se deja vacío" /></Field>
          <Field label="Rol" required><select className="select" value={form.roleId} onChange={(e) => setForm({ ...form, roleId: e.target.value })}><option value="">Seleccione…</option>{(roles ?? []).map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}</select></Field>
          <Field label={modal.user ? 'Nueva contraseña' : 'Contraseña'} required={!modal.user} hint={modal.user ? 'Déjela vacía para conservar la actual. Mínimo 8 caracteres.' : 'Mínimo 8 caracteres.'}><input type="password" className="input" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="new-password" /></Field>
          {modal.user && <label className="flex items-center gap-2 text-[12px] text-slate-600"><input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Usuario activo</label>}
        </div>
        {formError && <div className="notice notice-danger mt-3 text-[11.5px]">{formError}</div>}
      </Modal>
    </div>
  );
}

function RolesTab() {
  const { can } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const { data: roles, loading, error, reload } = useFetch<Row[]>('/roles');
  const { data: permissions } = useFetch<Row[]>('/permissions');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [form, setForm] = useState({ name: '', code: '', description: '', department: '', permissionCodes: [] as string[] });
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  const grouped = useMemo(() => {
    const map = new Map<string, Row[]>();
    for (const permission of permissions ?? []) {
      const list = map.get(permission.module) ?? [];
      list.push(permission);
      map.set(permission.module, list);
    }
    return [...map.entries()];
  }, [permissions]);

  const startNew = () => {
    setEditing(null);
    setForm({ name: '', code: '', description: '', department: '', permissionCodes: [] });
    setFormError('');
    setOpen(true);
  };

  const startEdit = (role: Row) => {
    setEditing(role);
    setForm({ name: role.name, code: role.code, description: role.description ?? '', department: role.department ?? '', permissionCodes: [...(role.permissions ?? [])] });
    setFormError('');
    setOpen(true);
  };

  const togglePermission = (code: string) => {
    setForm((current) => ({
      ...current,
      permissionCodes: current.permissionCodes.includes(code)
        ? current.permissionCodes.filter((item) => item !== code)
        : [...current.permissionCodes, code],
    }));
  };

  const toggleModule = (module: string) => {
    const codes = (permissions ?? []).filter((permission) => permission.module === module).map((permission) => permission.code);
    const allSelected = codes.every((code) => form.permissionCodes.includes(code));
    setForm((current) => ({
      ...current,
      permissionCodes: allSelected
        ? current.permissionCodes.filter((code) => !codes.includes(code))
        : [...new Set([...current.permissionCodes, ...codes])],
    }));
  };

  const save = async () => {
    setFormError('');
    if (!form.name.trim()) { setFormError('El nombre del rol es obligatorio.'); return; }
    if (!editing && !/^[A-Z0-9_]{2,30}$/.test(form.code)) { setFormError('El código debe usar mayúsculas, números o guion bajo (2 a 30 caracteres).'); return; }
    setBusy(true);
    try {
      const payload = { name: form.name, description: form.description, department: form.department, permissionCodes: form.permissionCodes, ...(!editing ? { code: form.code } : {}) };
      if (editing) await api.put(`/roles/${editing.id}`, payload);
      else await api.post('/roles', payload);
      toast.success(editing ? 'Rol actualizado.' : 'Rol creado.');
      setOpen(false); reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No fue posible guardar el rol.');
    } finally { setBusy(false); }
  };

  const remove = async (role: Row) => {
    const ok = await confirm({ title: 'Eliminar rol', message: `¿Desea eliminar el rol ${role.name}? Solo es posible si no tiene usuarios asignados.`, confirmLabel: 'Eliminar rol', tone: 'danger' });
    if (!ok) return;
    try { await api.delete(`/roles/${role.id}`); toast.success('Rol eliminado.'); reload(); }
    catch (err) { toast.error(err instanceof Error ? err.message : 'No fue posible eliminar el rol.'); }
  };

  return (
    <div className="space-y-4">
      <div className="notice notice-info text-[11.5px]">
        <ShieldEllipsis size={16} className="mt-0.5 shrink-0" />
        <div>Cada rol agrupa permisos por módulo y acción. Los usuarios heredan los accesos del rol asignado; el rol Administrador siempre tiene acceso total.</div>
      </div>
      <Card>
        <CardHeader title="Roles y permisos" subtitle="Perfiles de acceso por departamento." actions={can('security.roles') ? <button type="button" className="btn btn-primary btn-sm" onClick={startNew}><Plus size={13} /> Nuevo rol</button> : undefined} />
        {loading ? <LoadingBlock /> : error ? <ErrorBox message={error} onRetry={reload} /> : !roles?.length ? <EmptyState message="No hay roles." /> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Rol</th><th>Código</th><th>Departamento</th><th>Usuarios</th><th>Permisos</th><th>Descripción</th><th className="text-right">Acciones</th></tr></thead>
              <tbody>
                {roles.map((role) => (
                  <tr key={role.id}>
                    <td className="font-semibold text-slate-700">{role.name}{role.isSystem && <span className="ml-1.5 badge badge-blue">Sistema</span>}</td>
                    <td className="code">{role.code}</td>
                    <td>{role.department ?? '—'}</td>
                    <td><span className="badge badge-slate">{role.userCount}</span></td>
                    <td>
                      {role.code === 'ADMIN' ? <span className="badge badge-violet">Acceso total</span> : <span className="badge badge-slate">{role.permissions?.length ?? 0} permisos</span>}
                    </td>
                    <td className="max-w-[280px] truncate text-[11px] text-slate-500">{role.description ?? '—'}</td>
                    <td>
                      <div className="flex justify-end gap-1">
                        {can('security.roles') && <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEdit(role)}><Pencil size={12} /></button>}
                        {can('security.roles') && !role.isSystem && role.userCount === 0 && <button type="button" className="btn btn-ghost btn-sm text-rose-600" onClick={() => remove(role)}><Trash2 size={12} /></button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={open} title={editing ? `Editar rol · ${editing.name}` : 'Nuevo rol'} onClose={() => setOpen(false)} size="lg" footer={<><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar rol'}</button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nombre del rol" required><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Código" required hint="Mayúsculas, números y guion bajo."><input className="input font-mono uppercase" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} disabled={Boolean(editing)} /></Field>
          <Field label="Departamento"><input className="input" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} /></Field>
          <Field label="Descripción"><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        </div>
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Permisos por módulo</p>
            <span className="text-[10.5px] text-slate-400">{form.permissionCodes.length} seleccionados</span>
          </div>
          <div className="grid max-h-[320px] gap-2 overflow-y-auto rounded-xl border border-slate-200 p-3 sm:grid-cols-2">
            {grouped.map(([module, list]) => {
              const allSelected = list.every((permission) => form.permissionCodes.includes(permission.code));
              return (
                <div key={module} className="rounded-lg border border-slate-100 bg-slate-50/50 p-2.5">
                  <button type="button" className="flex w-full items-center justify-between text-left" onClick={() => toggleModule(module)}>
                    <span className="text-[11px] font-bold text-slate-600">{MODULE_LABELS[module] ?? module}</span>
                    <span className={`badge ${allSelected ? 'badge-blue' : 'badge-slate'}`}>{allSelected ? 'Todo' : `${list.filter((p) => form.permissionCodes.includes(p.code)).length}/${list.length}`}</span>
                  </button>
                  <div className="mt-1.5 space-y-1">
                    {list.map((permission) => (
                      <label key={permission.code} className="flex items-start gap-1.5 text-[10.5px] leading-4 text-slate-600">
                        <input type="checkbox" className="mt-0.5" checked={form.permissionCodes.includes(permission.code)} onChange={() => togglePermission(permission.code)} />
                        <span>{permission.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        {formError && <div className="notice notice-danger mt-3 text-[11.5px]">{formError}</div>}
      </Modal>
    </div>
  );
}

function AuditTab() {
  const [module, setModule] = useState('');
  const { data, loading, error, reload } = useFetch<Row[]>(`/audit-logs${qs({ module, limit: 300 })}`);
  const [selected, setSelected] = useState<Row | null>(null);

  return (
    <Card>
      <CardHeader
        title="Bitácora de auditoría"
        subtitle="Registro cronológico de accesos y operaciones sobre los módulos."
        actions={<select className="select w-auto" value={module} onChange={(e) => setModule(e.target.value)}><option value="">Todos los módulos</option>{Object.entries(MODULE_LABELS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}</select>}
      />
      {loading ? <LoadingBlock rows={10} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay registros de auditoría." /> : (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>Fecha y hora</th><th>Usuario</th><th>Módulo</th><th>Acción</th><th>Entidad</th><th>Detalle</th><th>IP</th></tr></thead>
            <tbody>
              {data.map((row) => (
                <tr key={row.id} className="cursor-pointer" onClick={() => setSelected(row)}>
                  <td className="whitespace-nowrap text-[11px] text-slate-500">{fmtDateTime(row.createdAt)}</td>
                  <td className="font-medium">{row.userName ?? 'Sistema'}</td>
                  <td><span className="badge badge-slate">{MODULE_LABELS[row.module] ?? row.module}</span></td>
                  <td><span className={`badge ${row.action?.includes('FAILED') || row.action === 'VOID' || row.action === 'DELETE' || row.action === 'DEACTIVATE' ? 'badge-red' : row.action?.includes('LOGIN') ? 'badge-blue' : 'badge-green'}`}>{row.action}</span></td>
                  <td>{row.entity ?? '—'}</td>
                  <td className="max-w-[240px] truncate text-[10.5px] text-slate-400">{row.detail ? JSON.stringify(row.detail) : '—'}</td>
                  <td className="text-[10.5px] text-slate-400">{row.ip ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={Boolean(selected)} title="Detalle del evento" subtitle={selected ? fmtDateTime(selected.createdAt) : ''} onClose={() => setSelected(null)} footer={<button type="button" className="btn btn-secondary" onClick={() => setSelected(null)}>Cerrar</button>}>
        {selected && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11.5px]">
              <div><p className="section-title">Usuario</p><p className="mt-1 font-semibold">{selected.userName ?? 'Sistema'}</p></div>
              <div><p className="section-title">Módulo</p><p className="mt-1 font-semibold">{MODULE_LABELS[selected.module] ?? selected.module}</p></div>
              <div><p className="section-title">Acción</p><p className="mt-1 font-semibold">{selected.action}</p></div>
              <div><p className="section-title">Entidad / ID</p><p className="mt-1 break-all font-semibold">{selected.entity ?? '—'} {selected.entityId ? `· ${selected.entityId}` : ''}</p></div>
            </div>
            <div>
              <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">Detalle</p>
              <pre className="max-h-72 overflow-auto rounded-xl bg-slate-900 p-3 text-[10.5px] leading-5 text-slate-200">{selected.detail ? JSON.stringify(selected.detail, null, 2) : 'Sin detalle adicional'}</pre>
            </div>
          </div>
        )}
      </Modal>
    </Card>
  );
}

export default function SecurityPage() {
  const { can } = useAuth();
  const canSecurity = can('security.view');
  const [tab, setTab] = useState(canSecurity ? 'users' : 'audit');
  return (
    <div>
      <PageHeader
        eyebrow="Módulo de seguridad"
        title="Seguridad y Auditoría"
        subtitle="Usuarios, roles, permisos por departamento y trazabilidad completa de las operaciones."
        icon={<ShieldCheck size={19} />}
      />
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          ...(canSecurity ? [{ id: 'users', label: 'Usuarios', icon: <UsersRound size={13} /> }, { id: 'roles', label: 'Roles y permisos', icon: <KeyRound size={13} /> }] : []),
          { id: 'audit', label: 'Auditoría', icon: <Activity size={13} /> },
        ]}
      />
      {tab === 'users' && canSecurity && <UsersTab />}
      {tab === 'roles' && canSecurity && <RolesTab />}
      {tab === 'audit' && <AuditTab />}
    </div>
  );
}
