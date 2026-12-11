import { useMemo, useState } from 'react';
import {
  Banknote,
  CalendarDays,
  Check,
  CircleDollarSign,
  Pencil,
  Plus,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { useConfirm } from '../components/Confirm';
import { Card, CardHeader, EmptyState, ErrorBox, Field, LoadingBlock, Modal, PageHeader, SearchInput, StatusBadge, Tabs, TotalsBar } from '../components/ui';
import { useToast } from '../components/Toast';
import { api, qs } from '../lib/api';
import { fmtDate, fmtMoney, fmtNumber, num, todayInput } from '../lib/format';
import { useDebounced, useFetch } from '../lib/hooks';
import type { Masters, Row } from '../types';

const BANK_OPTIONS = ['BANDEC', 'BFI', 'BPA', 'Metropolitano'];

function EmployeesTab({ masters, canCreate, canSalary, canApprove }: { masters: Masters | null; canCreate: boolean; canSalary: boolean; canApprove: boolean }) {
  const { user: currentUser } = useAuth();
  const isAdmin = currentUser?.role.code === 'ADMIN';
  const isHr = currentUser?.role.code === 'RRHH';
  const toast = useToast();
  const confirm = useConfirm();
  const [search, setSearch] = useState('');
  const debounced = useDebounced(search, 300);
  const [department, setDepartment] = useState('');
  const { data, loading, error, reload } = useFetch<Row[]>(`/payroll/employees${qs({ search: debounced, department })}`);
  const { data: accessOptions } = useFetch<{
    roles: Array<Row & { permissions: string[] }>;
    permissions: Row[];
  }>(canCreate ? '/payroll/access-options' : null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const emptyForm = {
    code: '',
    firstName: '',
    lastName: '',
    idNumber: '',
    position: '',
    department: '',
    contractType: 'TEMPORARY',
    hireDate: todayInput(),
    baseSalary: '',
    email: '',
    phone: '',
    bankName: '',
    bankOther: '',
    bankAccount: '',
    costCenterId: '',
    active: true,
    accessRole: '',
    permissionCodes: [] as string[],
  };
  const [form, setForm] = useState(emptyForm);

  const departments = useMemo(() => [...new Set((data ?? []).map((row) => row.department).filter(Boolean))], [data]);
  const totals = useMemo(() => ({
    payroll: (data ?? []).filter((row) => row.active).reduce((acc, row) => acc + num(row.baseSalary), 0),
    active: (data ?? []).filter((row) => row.active).length,
  }), [data]);
  const selectedRole = useMemo(
    () => (accessOptions?.roles ?? []).find((role) => role.name === form.accessRole),
    [accessOptions, form.accessRole],
  );
  const permissionGroups = useMemo(() => {
    const groups = new Map<string, Row[]>();
    const allowed = selectedRole?.permissions ?? [];
    for (const permission of accessOptions?.permissions ?? []) {
      if (!allowed.includes(permission.code)) continue;
      const list = groups.get(permission.module) ?? [];
      list.push(permission);
      groups.set(permission.module, list);
    }
    return [...groups.entries()];
  }, [accessOptions, selectedRole]);
  const roleOptions = (accessOptions?.roles ?? []).filter(
    (role) => currentUser?.role.code === 'ADMIN' || role.code !== 'ADMIN',
  );
  const isOtherBank = form.bankName === 'OTROS';

  const chooseRole = (roleName: string) => {
    const role = (accessOptions?.roles ?? []).find((item) => item.name === roleName);
    setForm({
      ...form,
      accessRole: roleName,
      permissionCodes: roleName ? [...(role?.permissions ?? [])] : [],
    });
  };

  const accessStatus = (row: Row) => {
    if (row.pendingDeletion) return { label: 'Baja pendiente', className: 'badge-amber' };
    if (!row.active) return { label: 'Inactivo', className: 'badge-slate' };
    if (row.pendingApproval) return { label: 'Acceso por confirmar', className: 'badge-amber' };
    if (!row.accessRole && !row.user) return { label: 'Sin acceso', className: 'badge-slate' };
    if (row.user?.credentialsSet && row.contractType === 'PERMANENT') {
      return { label: 'Activo', className: 'badge-green' };
    }
    return { label: 'Pendiente', className: 'badge-amber' };
  };

  const startNew = () => {
    setEditing(null);
    setForm({ ...emptyForm, hireDate: todayInput(), permissionCodes: [] });
    setFormError('');
    setOpen(true);
  };

  const startEdit = (row: Row) => {
    const bank = String(row.bankName ?? '');
    const knownBank = BANK_OPTIONS.includes(bank);
    const effectiveRole = row.pendingApproval ? row.pendingRole ?? '' : row.accessRole ?? '';
    const effectivePermissions = row.pendingApproval ? row.pendingPermissions : row.accessPermissions;
    setEditing(row);
    setForm({
      code: row.code ?? '',
      firstName: row.firstName,
      lastName: row.lastName,
      idNumber: row.idNumber ?? '',
      position: row.position,
      department: row.department,
      contractType: row.contractType,
      hireDate: String(row.hireDate).slice(0, 10),
      baseSalary: row.baseSalary === undefined || row.baseSalary === null ? '' : String(row.baseSalary),
      email: row.email ?? '',
      phone: row.phone ?? '',
      bankName: knownBank ? bank : bank ? 'OTROS' : '',
      bankOther: knownBank ? '' : bank,
      bankAccount: row.bankAccount ?? '',
      costCenterId: row.costCenterId ?? '',
      active: row.active,
      accessRole: effectiveRole,
      permissionCodes: Array.isArray(effectivePermissions) ? effectivePermissions : [],
    });
    setFormError('');
    setOpen(true);
  };

  const save = async () => {
    setFormError('');
    if (!form.firstName.trim() || !form.lastName.trim() || !form.position.trim() || !form.department.trim()) {
      setFormError('Complete nombre, apellidos, cargo y departamento.');
      return;
    }
    if (form.accessRole && !form.idNumber.trim()) {
      setFormError('Indique el carnet de identidad: se usa para verificar el primer acceso del trabajador.');
      return;
    }
    if (canSalary && num(form.baseSalary) <= 0) {
      setFormError('Indique el salario base del empleado.');
      return;
    }
    setBusy(true);
    try {
      const currentRole = editing ? (editing.pendingApproval ? editing.pendingRole ?? '' : editing.accessRole ?? '') : '';
      const currentPermissions = editing
        ? (editing.pendingApproval ? editing.pendingPermissions : editing.accessPermissions)
        : [];
      const approvedPermissions = Array.isArray(currentPermissions) ? currentPermissions : [];
      const accessChanged = editing
        ? form.accessRole !== currentRole ||
          JSON.stringify([...form.permissionCodes].sort()) !== JSON.stringify([...approvedPermissions].sort())
        : Boolean(form.accessRole || form.permissionCodes.length);
      const payload = {
        code: form.code || undefined,
        firstName: form.firstName,
        lastName: form.lastName,
        idNumber: form.idNumber,
        position: form.position,
        department: form.department,
        contractType: form.contractType,
        hireDate: form.hireDate,
        email: form.email,
        phone: form.phone,
        bankName: isOtherBank ? form.bankOther.trim() : form.bankName,
        bankAccount: form.bankAccount,
        costCenterId: form.costCenterId || null,
        ...(canSalary ? { baseSalary: num(form.baseSalary) } : {}),
        ...(isAdmin ? { active: form.active } : {}),
        ...(accessChanged
          ? { roleName: form.accessRole || null, permissionCodes: form.permissionCodes }
          : {}),
      };
      if (editing) await api.put(`/payroll/employees/${editing.id}`, payload);
      else await api.post('/payroll/employees', payload);
      toast.success(
        accessChanged && !canApprove
          ? 'Cambios guardados. Los roles y permisos quedan pendientes de confirmación del administrador.'
          : accessChanged
            ? 'Empleado y accesos actualizados.'
            : editing
              ? 'Empleado actualizado.'
              : 'Empleado registrado.',
      );
      setOpen(false);
      reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No fue posible guardar el empleado.');
    } finally {
      setBusy(false);
    }
  };

  const approveAccess = async (row: Row) => {
    try {
      await api.post(`/payroll/employees/${row.id}/approve-access`);
      toast.success('Roles y permisos del trabajador confirmados.');
      setOpen(false);
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible confirmar los accesos.');
    }
  };

  const rejectAccess = async (row: Row) => {
    try {
      await api.post(`/payroll/employees/${row.id}/reject-access`);
      toast.success('Solicitud de acceso rechazada.');
      setOpen(false);
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible rechazar los accesos.');
    }
  };

  const remove = async (row: Row) => {
    const adminRequest = isAdmin;
    const ok = await confirm({
      title: adminRequest ? 'Solicitar baja del trabajador' : 'Dar de baja al trabajador',
      message: adminRequest
        ? `${row.firstName} ${row.lastName}: la solicitud quedará pendiente hasta que Recursos Humanos la confirme con dos clics en Nómina.`
        : `${row.firstName} ${row.lastName} será desactivado si tiene nóminas; de lo contrario se eliminará. Esta acción requiere su confirmación.`,
      confirmLabel: adminRequest ? 'Enviar solicitud' : 'Dar de baja',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      const result = await api.delete<{ message?: string }>(`/payroll/employees/${row.id}`);
      toast.success(result?.message ?? 'Solicitud de baja procesada.');
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible actualizar al empleado.');
    }
  };

  const confirmDeletion = async (row: Row) => {
    const first = await confirm({
      title: 'Confirmar baja · paso 1 de 2',
      message: `${row.firstName} ${row.lastName} tiene una solicitud de baja registrada por Administración. Revise que corresponda antes de continuar.`,
      confirmLabel: 'Continuar',
      tone: 'danger',
    });
    if (!first) return;
    const second = await confirm({
      title: 'Confirmar baja · paso 2 de 2',
      message:
        'Esta es la confirmación definitiva de Recursos Humanos. El trabajador será desactivado o eliminado y perderá el acceso al sistema.',
      confirmLabel: 'Confirmar baja definitiva',
      tone: 'danger',
    });
    if (!second) return;
    try {
      const result = await api.post<{ message?: string }>(`/payroll/employees/${row.id}/confirm-deletion`);
      toast.success(result?.message ?? 'Baja confirmada.');
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible confirmar la baja.');
    }
  };

  const cancelDeletion = async (row: Row) => {
    const ok = await confirm({
      title: 'Cancelar solicitud de baja',
      message: `Se cancelará la solicitud de baja de ${row.firstName} ${row.lastName}.`,
      confirmLabel: 'Cancelar solicitud',
    });
    if (!ok) return;
    try {
      await api.post(`/payroll/employees/${row.id}/cancel-deletion`);
      toast.success('Solicitud de baja cancelada.');
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible cancelar la solicitud.');
    }
  };

  return (
    <div className="space-y-3">
      <div className={`grid gap-3 ${canSalary ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-blue-50 text-blue-700"><UsersRound size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Plantilla activa</p><p className="text-[18px] font-bold text-slate-900">{totals.active}</p></div></Card>
        {canSalary && (
          <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-emerald-50 text-emerald-700"><CircleDollarSign size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Salario base mensual</p><p className="text-[18px] font-bold text-slate-900">{fmtMoney(totals.payroll)}</p></div></Card>
        )}
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-violet-50 text-violet-700"><CalendarDays size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Departamentos</p><p className="text-[18px] font-bold text-slate-900">{departments.length}</p></div></Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <SearchInput value={search} onChange={setSearch} placeholder="Buscar por nombre, código o cargo…" className="min-w-[240px] flex-1" />
          <select className="select w-auto" value={department} onChange={(event) => setDepartment(event.target.value)}>
            <option value="">Todos los departamentos</option>
            {departments.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
          {canCreate && <button type="button" className="btn btn-primary btn-sm" onClick={startNew}><UserRound size={13} /> Nuevo empleado</button>}
        </div>
        {loading ? <LoadingBlock rows={8} /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay empleados registrados." /> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  {canSalary ? (
                    <>
                      <th>Código</th><th>Empleado</th><th>Cargo</th><th>Departamento</th><th>Contrato</th><th>Ingreso</th><th>Centro de costo</th><th className="text-right">Salario base</th><th>Acceso</th><th className="text-right">Acciones</th>
                    </>
                  ) : (
                    <>
                      <th>Empleado</th><th>Cargo</th><th>Departamento</th><th className="text-right">Acciones</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {data.map((row) => {
                  const status = accessStatus(row);
                  return (
                    <tr key={row.id} className={row.pendingDeletion ? 'bg-amber-50/40' : undefined}>
                      {canSalary ? (
                        <>
                          <td className="code">{row.code}</td>
                          <td>
                            <p className="font-medium text-slate-700">{row.firstName} {row.lastName}</p>
                            <p className="text-[10px] text-slate-400">
                              {row.idNumber ?? row.email ?? ''}
                              {row.carnetVerifiedAt ? ' · Carnet verificado' : ''}
                            </p>
                          </td>
                          <td>{row.position}</td>
                          <td>{row.department}</td>
                          <td><span className="badge badge-slate">{row.contractType === 'PERMANENT' ? 'Permanente' : row.contractType === 'TEMPORARY' ? 'Temporal' : 'Contrato'}</span></td>
                          <td className="whitespace-nowrap">{fmtDate(row.hireDate)}</td>
                          <td className="text-[11px]">{row.costCenter?.name ?? '—'}</td>
                          <td className="num font-semibold">{fmtMoney(row.baseSalary)}</td>
                          <td>
                            <span className={`badge ${status.className}`}>{status.label}</span>
                            {row.user && !row.user.credentialsSet && (
                              <p className="mt-0.5 text-[9px] text-slate-400">Credenciales pendientes</p>
                            )}
                          </td>
                          <td>
                            <div className="flex flex-wrap justify-end gap-1">
                              {canCreate && <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEdit(row)} title="Editar"><Pencil size={12} /></button>}
                              {row.pendingDeletion ? (
                                <>
                                  {isHr && <button type="button" className="btn btn-danger btn-sm" onClick={() => confirmDeletion(row)}><Check size={12} /> Confirmar baja</button>}
                                  {isAdmin && <span className="self-center text-[9.5px] font-semibold text-amber-700">Esperando RRHH</span>}
                                  <button type="button" className="btn btn-ghost btn-sm text-slate-500" onClick={() => cancelDeletion(row)} title="Cancelar solicitud"><X size={12} /></button>
                                </>
                              ) : canCreate ? (
                                <button type="button" className="btn btn-ghost btn-sm text-rose-600" onClick={() => remove(row)} title={isAdmin ? 'Solicitar baja' : 'Dar de baja'}><Trash2 size={12} /></button>
                              ) : null}
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          <td>
                            <p className="font-medium text-slate-700">{row.firstName} {row.lastName}</p>
                            <p className="text-[10px] text-slate-400">{row.idNumber ?? ''}</p>
                            {row.pendingDeletion && (
                              <span className="badge badge-amber mt-1">Baja pendiente</span>
                            )}
                            {!row.pendingDeletion && row.pendingApproval && (
                              <span className="badge badge-amber mt-1">Acceso por confirmar</span>
                            )}
                          </td>
                          <td>{row.position}</td>
                          <td>{row.department}</td>
                          <td>
                            <div className="flex flex-wrap justify-end gap-1">
                              {canCreate && <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEdit(row)} title="Editar"><Pencil size={12} /></button>}
                              {row.pendingDeletion ? (
                                <>
                                  {isHr && <button type="button" className="btn btn-danger btn-sm" onClick={() => confirmDeletion(row)}><Check size={12} /> Confirmar baja</button>}
                                  {isAdmin && <span className="self-center text-[9.5px] font-semibold text-amber-700">Esperando RRHH</span>}
                                  <button type="button" className="btn btn-ghost btn-sm text-slate-500" onClick={() => cancelDeletion(row)} title="Cancelar solicitud"><X size={12} /></button>
                                </>
                              ) : canCreate ? (
                                <button type="button" className="btn btn-ghost btn-sm text-rose-600" onClick={() => remove(row)} title={isAdmin ? 'Solicitar baja' : 'Dar de baja'}><Trash2 size={12} /></button>
                              ) : null}
                            </div>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={open} title={editing ? `Editar empleado · ${editing.code}` : 'Nuevo empleado'} onClose={() => setOpen(false)} size="lg" footer={<><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar empleado'}</button></>}>
        <div className="grid gap-3 sm:grid-cols-2">
          {canSalary && (
            <>
              <Field label="Código" hint="Automático si se deja vacío."><input className="input" value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} /></Field>
              <Field label="Identificación personal"><input className="input" value={form.idNumber} onChange={(event) => setForm({ ...form, idNumber: event.target.value })} /></Field>
            </>
          )}
          <Field label="Nombres" required><input className="input" value={form.firstName} onChange={(event) => setForm({ ...form, firstName: event.target.value })} /></Field>
          <Field label="Apellidos" required><input className="input" value={form.lastName} onChange={(event) => setForm({ ...form, lastName: event.target.value })} /></Field>
          <Field label="Cargo" required><input className="input" value={form.position} onChange={(event) => setForm({ ...form, position: event.target.value })} /></Field>
          <Field label="Departamento" required><input className="input" value={form.department} onChange={(event) => setForm({ ...form, department: event.target.value })} /></Field>
          <Field label="Tipo de contrato" required><select className="select" value={form.contractType} onChange={(event) => setForm({ ...form, contractType: event.target.value })}><option value="PERMANENT">Permanente</option><option value="TEMPORARY">Temporal</option><option value="CONTRACT">Por contrato</option></select></Field>
          {canSalary && (
            <>
              <Field label="Fecha de ingreso" required><input type="date" className="input" value={form.hireDate} onChange={(event) => setForm({ ...form, hireDate: event.target.value })} /></Field>
              <Field label="Salario base mensual" required><input type="number" step="0.01" className="input" value={form.baseSalary} onChange={(event) => setForm({ ...form, baseSalary: event.target.value })} /></Field>
              <Field label="Centro de costo"><select className="select" value={form.costCenterId} onChange={(event) => setForm({ ...form, costCenterId: event.target.value })}><option value="">Sin asignar</option>{(masters?.costCenters ?? []).filter((center) => center.active).map((center) => <option key={center.id} value={center.id}>{center.code} · {center.name}</option>)}</select></Field>
              <Field label="Correo electrónico"><input type="email" className="input" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></Field>
              <Field label="Teléfono"><input className="input" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></Field>
            </>
          )}
          <Field label="Banco">
            <select className="select" value={form.bankName} onChange={(event) => setForm({ ...form, bankName: event.target.value })}>
              <option value="">Sin banco</option>
              {BANK_OPTIONS.map((bank) => <option key={bank} value={bank}>{bank}</option>)}
              <option value="OTROS">Otro u otros</option>
            </select>
          </Field>
          {isOtherBank && (
            <Field label="Otros bancos" hint="Escriba uno o varios bancos separados por comas.">
              <input className="input" value={form.bankOther} onChange={(event) => setForm({ ...form, bankOther: event.target.value })} placeholder="Ej.: Banco Popular, Banco de Crédito" />
            </Field>
          )}
          {canSalary && <Field label="Cuenta bancaria"><input className="input" value={form.bankAccount} onChange={(event) => setForm({ ...form, bankAccount: event.target.value })} /></Field>}
          {isAdmin && (
            <label className="flex items-center gap-2 text-[12px] text-slate-600">
              <input type="checkbox" checked={form.active} onChange={(event) => setForm({ ...form, active: event.target.checked })} />
              Empleado activo
              <span className="text-[9.5px] text-slate-400">(solo Administración)</span>
            </label>
          )}
          {form.active && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:col-span-2">
              <p className="mb-2.5 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-slate-500"><ShieldCheck size={13} /> Roles y permisos del trabajador</p>
              {editing?.pendingApproval && (
                <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[10.5px] text-amber-800">
                  <p className="font-semibold">Solicitud pendiente de confirmación del administrador</p>
                  <p className="mt-0.5">
                    Rol solicitado: {editing.pendingRole ?? '—'} · Permisos: {Array.isArray(editing.pendingPermissions) ? editing.pendingPermissions.length : 0}
                  </p>
                  {canApprove && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" className="btn btn-success btn-sm" onClick={() => approveAccess(editing)}><Check size={12} /> Confirmar accesos</button>
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => rejectAccess(editing)}>Rechazar</button>
                    </div>
                  )}
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Rol" required hint="Seleccione primero el rol; después podrá ajustar sus permisos.">
                  <select className="select" value={form.accessRole} onChange={(event) => chooseRole(event.target.value)}>
                    <option value="">Sin rol</option>
                    {roleOptions.map((role) => <option key={role.id} value={role.name}>{role.name}</option>)}
                  </select>
                </Field>
                <div>
                  <span className="label">Permisos</span>
                  {form.accessRole ? (
                    <>
                      <div className="max-h-[190px] overflow-y-auto rounded-lg border border-slate-200 bg-white p-2">
                        {permissionGroups.map(([module, list]) => (
                          <div key={module} className="mb-1.5 last:mb-0">
                            <p className="text-[9px] font-bold uppercase tracking-wide text-slate-400">{module}</p>
                            {list.map((permission) => (
                              <label key={permission.code} className="flex items-center gap-1.5 py-0.5 text-[10.5px] text-slate-600">
                                <input
                                  type="checkbox"
                                  checked={form.permissionCodes.includes(permission.code)}
                                  onChange={() =>
                                    setForm({
                                      ...form,
                                      permissionCodes: form.permissionCodes.includes(permission.code)
                                        ? form.permissionCodes.filter((code) => code !== permission.code)
                                        : [...form.permissionCodes, permission.code],
                                    })
                                  }
                                />
                                {permission.name}
                              </label>
                            ))}
                          </div>
                        ))}
                        {!permissionGroups.length && <p className="text-[10.5px] text-slate-400">El rol no tiene permisos configurados.</p>}
                      </div>
                      <p className="mt-1 text-[9.5px] text-slate-400">
                        {form.permissionCodes.length} de {selectedRole?.permissions.length ?? 0} permisos del rol seleccionados
                      </p>
                    </>
                  ) : (
                    <div className="flex h-[190px] items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white px-4 text-center text-[10.5px] leading-4 text-slate-400">
                      Seleccione un rol para ver los permisos que puede asignar.
                    </div>
                  )}
                </div>
              </div>
              {isHr && (
                <p className="mt-2 text-[9.5px] leading-4 text-slate-500">
                  Recursos Humanos no puede asignar el rol Administrador del Sistema ni permisos ajenos al rol
                  seleccionado. El administrador debe marcar al trabajador como Activo y confirmar sus accesos.
                </p>
              )}
              {!canApprove && (
                <p className="mt-2 text-[9.5px] leading-4 text-slate-400">
                  Los cambios que guarde Recursos Humanos quedan pendientes hasta que el administrador los confirme.
                </p>
              )}
            </div>
          )}
        </div>
        {formError && <div className="notice notice-danger mt-3 text-[11.5px]">{formError}</div>}
      </Modal>
    </div>
  );
}

function PeriodDetail({ period, onClose }: { period: Row; onClose: () => void }) {
  const totalEarnings = (period.items ?? []).reduce((acc: number, item: Row) => acc + num(item.grossPay), 0);
  const totalDeductions = (period.items ?? []).reduce((acc: number, item: Row) => acc + num(item.taxDeduction) + num(item.socialSecurity) + num(item.otherDeductions), 0);
  return (
    <Modal
      open
      title={`Nómina ${period.name}`}
      subtitle={`${fmtDate(period.startDate)} al ${fmtDate(period.endDate)}`}
      onClose={onClose}
      size="xl"
      footer={<button type="button" className="btn btn-secondary" onClick={onClose}>Cerrar</button>}
    >
      <div className="mb-4 grid gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 sm:grid-cols-4">
        <div><p className="section-title">Estado</p><p className="mt-1"><StatusBadge status={period.status} /></p></div>
        <div><p className="section-title">Devengado</p><p className="mt-1 text-[13px] font-bold">{fmtMoney(period.totalGross)}</p></div>
        <div><p className="section-title">Deducciones</p><p className="mt-1 text-[13px] font-bold">{fmtMoney(period.totalDeductions)}</p></div>
        <div><p className="section-title">Neto a pagar</p><p className="mt-1 text-[13px] font-bold text-emerald-700">{fmtMoney(period.totalNet)}</p></div>
      </div>
      {!period.items?.length ? <EmptyState message="La nómina aún no ha sido calculada." /> : (
        <div className="table-wrap rounded-xl border border-slate-200">
          <table className="data-table">
            <thead><tr><th>Empleado</th><th>Cargo</th><th className="text-right">Días</th><th className="text-right">Salario</th><th className="text-right">Horas extra</th><th className="text-right">Bonos</th><th className="text-right">Devengado</th><th className="text-right">Impuesto</th><th className="text-right">Seg. social</th><th className="text-right">Otras</th><th className="text-right">Neto</th></tr></thead>
            <tbody>
              {period.items.map((item: Row) => (
                <tr key={item.id}>
                  <td><p className="font-medium">{item.employee?.firstName} {item.employee?.lastName}</p><p className="font-mono text-[10px] text-slate-400">{item.employee?.code}</p></td>
                  <td className="text-[11px]">{item.employee?.position}</td>
                  <td className="num">{fmtNumber(item.daysWorked)}</td>
                  <td className="num">{fmtMoney(item.baseSalary)}</td>
                  <td className="num">{fmtMoney(item.overtimeAmount)}</td>
                  <td className="num">{fmtMoney(item.bonuses)}</td>
                  <td className="num font-semibold">{fmtMoney(item.grossPay)}</td>
                  <td className="num">{fmtMoney(item.taxDeduction)}</td>
                  <td className="num">{fmtMoney(item.socialSecurity)}</td>
                  <td className="num">{fmtMoney(item.otherDeductions)}</td>
                  <td className="num font-bold text-emerald-700">{fmtMoney(item.netPay)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-6 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-[12px]">
        <span>Devengado total: <strong className="tabular-nums">{fmtMoney(totalEarnings)}</strong></span>
        <span>Deducciones: <strong className="tabular-nums">{fmtMoney(totalDeductions)}</strong></span>
        <span>Neto: <strong className="tabular-nums text-emerald-700">{fmtMoney(period.totalNet)}</strong></span>
      </div>
    </Modal>
  );
}

function PeriodsTab({ masters, canCreate, canProcess }: { masters: Masters | null; canCreate: boolean; canProcess: boolean }) {
  const toast = useToast();
  const confirm = useConfirm();
  const { data, loading, error, reload } = useFetch<Row[]>('/payroll/periods');
  const [createOpen, setCreateOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState({ name: '', startDate: '', endDate: '' });
  const [detail, setDetail] = useState<Row | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [payPeriod, setPayPeriod] = useState<Row | null>(null);
  const [payBank, setPayBank] = useState('');
  const [payError, setPayError] = useState('');

  const openDetail = async (period: Row) => {
    setDetailLoading(true);
    setDetail(period);
    try {
      setDetail(await api.get<Row>(`/payroll/periods/${period.id}`));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible cargar el detalle.');
    } finally {
      setDetailLoading(false);
    }
  };

  const openCreate = () => {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const name = `${year}-${String(month).padStart(2, '0')}`;
    const start = `${name}-01`;
    const end = new Date(year, month, 0).getDate();
    setForm({ name, startDate: start, endDate: `${name}-${String(end).padStart(2, '0')}` });
    setFormError('');
    setCreateOpen(true);
  };

  const create = async () => {
    setFormError('');
    if (!/^\d{4}-\d{2}$/.test(form.name)) {
      setFormError('El período debe tener el formato AAAA-MM.');
      return;
    }
    setBusy(true);
    try {
      await api.post('/payroll/periods', form);
      toast.success('Período de nómina creado.');
      setCreateOpen(false);
      reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No fue posible crear el período.');
    } finally {
      setBusy(false);
    }
  };

  const act = async (period: Row, action: 'calculate' | 'post') => {
    const ok = await confirm({
      title: action === 'calculate' ? 'Calcular nómina' : 'Contabilizar nómina',
      message:
        action === 'calculate'
          ? `Se calculará la nómina ${period.name} con todos los empleados activos.`
          : `La nómina ${period.name} se registrará en contabilidad por un neto de ${fmtMoney(period.totalNet)}.`,
      confirmLabel: action === 'calculate' ? 'Calcular' : 'Contabilizar',
    });
    if (!ok) return;
    try {
      await api.post(`/payroll/periods/${period.id}/${action}`);
      toast.success(action === 'calculate' ? 'Nómina calculada.' : 'Nómina contabilizada.');
      reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No fue posible completar la operación.');
    }
  };

  const pay = async () => {
    setPayError('');
    if (!payBank) {
      setPayError('Seleccione la cuenta de pago.');
      return;
    }
    if (!payPeriod) return;
    setBusy(true);
    try {
      await api.post(`/payroll/periods/${payPeriod.id}/pay`, { bankAccountId: payBank });
      toast.success('Nómina pagada y contabilizada.');
      setPayPeriod(null);
      reload();
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'No fue posible registrar el pago.');
    } finally {
      setBusy(false);
    }
  };

  const totals = useMemo(() => ({
    net: (data ?? []).filter((row) => row.status === 'POSTED').reduce((acc, row) => acc + num(row.totalNet), 0),
    pending: (data ?? []).filter((row) => ['DRAFT', 'CALCULATED'].includes(row.status)).length,
  }), [data]);

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-blue-50 text-blue-700"><CalendarDays size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Períodos</p><p className="text-[18px] font-bold text-slate-900">{data?.length ?? 0}</p></div></Card>
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-amber-50 text-amber-700"><Banknote size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Neto por pagar</p><p className="text-[18px] font-bold text-slate-900">{fmtMoney(totals.net)}</p></div></Card>
        <Card className="flex items-center gap-3 p-4"><div className="stat-icon bg-violet-50 text-violet-700"><Settings2 size={19} /></div><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Pendientes de proceso</p><p className="text-[18px] font-bold text-slate-900">{totals.pending}</p></div></Card>
      </div>

      <Card>
        <CardHeader
          title="Períodos de nómina"
          subtitle="Calcule, contabilice y pague la nómina mensual del personal."
          actions={canCreate ? <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}><Plus size={13} /> Nuevo período</button> : undefined}
        />
        {loading ? <LoadingBlock /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState message="No hay períodos de nómina." /> : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Período</th><th>Inicio</th><th>Cierre</th><th className="text-right">Empleados</th><th className="text-right">Devengado</th><th className="text-right">Deducciones</th><th className="text-right">Neto</th><th>Estado</th><th className="text-right">Acciones</th></tr></thead>
              <tbody>
                {data.map((row) => (
                  <tr key={row.id}>
                    <td><button type="button" className="code font-semibold text-blue-700 hover:underline" onClick={() => openDetail(row)}>{row.name}</button></td>
                    <td className="whitespace-nowrap">{fmtDate(row.startDate)}</td>
                    <td className="whitespace-nowrap">{fmtDate(row.endDate)}</td>
                    <td className="num">{row._count?.items ?? 0}</td>
                    <td className="num">{fmtMoney(row.totalGross)}</td>
                    <td className="num">{fmtMoney(row.totalDeductions)}</td>
                    <td className="num font-semibold">{fmtMoney(row.totalNet)}</td>
                    <td><StatusBadge status={row.status} /></td>
                    <td>
                      <div className="flex justify-end gap-1">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => openDetail(row)}>Ver</button>
                        {canProcess && ['DRAFT', 'CALCULATED'].includes(row.status) && <button type="button" className="btn btn-secondary btn-sm" onClick={() => act(row, 'calculate')}>{row.status === 'DRAFT' ? 'Calcular' : 'Recalcular'}</button>}
                        {canProcess && row.status === 'CALCULATED' && <button type="button" className="btn btn-success btn-sm" onClick={() => act(row, 'post')}><Check size={12} /> Contabilizar</button>}
                        {canProcess && row.status === 'POSTED' && <button type="button" className="btn btn-primary btn-sm" onClick={() => { setPayBank(''); setPayError(''); setPayPeriod(row); }}><Banknote size={12} /> Pagar</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={createOpen} title="Nuevo período de nómina" onClose={() => setCreateOpen(false)} size="sm" footer={<><button type="button" className="btn btn-secondary" onClick={() => setCreateOpen(false)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={create} disabled={busy}>{busy ? 'Creando…' : 'Crear período'}</button></>}>
        <div className="space-y-3">
          <Field label="Período" required hint="Formato AAAA-MM, por ejemplo 2026-01."><input className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Fecha inicial" required><input type="date" className="input" value={form.startDate} onChange={(event) => setForm({ ...form, startDate: event.target.value })} /></Field>
            <Field label="Fecha final" required><input type="date" className="input" value={form.endDate} onChange={(event) => setForm({ ...form, endDate: event.target.value })} /></Field>
          </div>
          {formError && <div className="notice notice-danger text-[11.5px]">{formError}</div>}
        </div>
      </Modal>

      <Modal open={Boolean(payPeriod)} title={payPeriod ? `Pagar nómina ${payPeriod.name}` : ''} subtitle={payPeriod ? `Neto a pagar: ${fmtMoney(payPeriod.totalNet)}` : ''} onClose={() => setPayPeriod(null)} size="sm" footer={<><button type="button" className="btn btn-secondary" onClick={() => setPayPeriod(null)}>Cancelar</button><button type="button" className="btn btn-primary" onClick={pay} disabled={busy}>{busy ? 'Pagando…' : 'Registrar pago'}</button></>}>
        {payPeriod && (
          <div className="space-y-3">
            <Field label="Cuenta de pago" required><select className="select" value={payBank} onChange={(event) => setPayBank(event.target.value)}><option value="">Seleccione…</option>{(masters?.bankAccounts ?? []).filter((bank) => bank.active).map((bank) => <option key={bank.id} value={bank.id}>{bank.name} · {fmtMoney(bank.currentBalance)}</option>)}</select></Field>
            <div className="notice notice-info text-[11px]">El pago debita salarios por pagar y acredita la cuenta de banco o caja seleccionada. El monto se descuenta del saldo disponible.</div>
            {payError && <div className="notice notice-danger text-[11.5px]">{payError}</div>}
          </div>
        )}
      </Modal>

      {detail && !detailLoading && <PeriodDetail period={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

function SettingsTab({ canProcess }: { canProcess: boolean }) {
  const toast = useToast();
  const { data, loading, error, reload } = useFetch<Row>('/payroll/settings');
  const [form, setForm] = useState<{ taxRate: string; socialSecurityRate: string; overtimeHourRate: string }>({ taxRate: '', socialSecurityRate: '', overtimeHourRate: '' });
  const [initialized, setInitialized] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');

  if (data && !initialized) {
    setForm({
      taxRate: String(data.taxRate ?? 10),
      socialSecurityRate: String(data.socialSecurityRate ?? 5),
      overtimeHourRate: String(data.overtimeHourRate ?? 1.5),
    });
    setInitialized(true);
  }

  const save = async () => {
    setFormError('');
    setBusy(true);
    try {
      await api.put('/payroll/settings', {
        taxRate: num(form.taxRate),
        socialSecurityRate: num(form.socialSecurityRate),
        overtimeHourRate: num(form.overtimeHourRate),
      });
      toast.success('Parámetros de nómina actualizados.');
      reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No fue posible guardar los parámetros.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <Card><LoadingBlock /></Card>;
  if (error) return <Card><ErrorBox message={error} onRetry={reload} /></Card>;

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeader title="Parámetros de cálculo" subtitle="Porcentajes aplicados sobre el salario devengado al calcular la nómina." />
        <div className="grid gap-3 p-4 sm:grid-cols-2">
          <Field label="Retención de impuesto (%)" required hint="Descuento aplicado sobre el devengado.">
            <input type="number" step="0.01" className="input" value={form.taxRate} onChange={(event) => setForm({ ...form, taxRate: event.target.value })} disabled={!canProcess} />
          </Field>
          <Field label="Seguridad social (%)" required hint="Aporte del trabajador.">
            <input type="number" step="0.01" className="input" value={form.socialSecurityRate} onChange={(event) => setForm({ ...form, socialSecurityRate: event.target.value })} disabled={!canProcess} />
          </Field>
          <Field label="Factor de hora extra" required hint="Multiplicador del valor hora ordinaria.">
            <input type="number" step="0.01" className="input" value={form.overtimeHourRate} onChange={(event) => setForm({ ...form, overtimeHourRate: event.target.value })} disabled={!canProcess} />
          </Field>
        </div>
        {formError && <div className="mx-4 mb-3 notice notice-danger text-[11.5px]">{formError}</div>}
        {canProcess && (
          <div className="flex justify-end border-t border-slate-100 px-4 py-3">
            <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar parámetros'}</button>
          </div>
        )}
      </Card>
      <div className="notice notice-info h-fit text-[11.5px]">
        <Settings2 size={16} className="mt-0.5 shrink-0" />
        <div>
          <p className="font-semibold">Fórmula de cálculo</p>
          <p className="mt-1 leading-5">Devengado = salario proporcional a días trabajados + horas extra + bonos. Neto = devengado − impuesto − seguridad social − otras deducciones.</p>
        </div>
      </div>
    </div>
  );
}

export default function PayrollPage() {
  const { can } = useAuth();
  const [tab, setTab] = useState('employees');
  const { data: masters } = useFetch<Masters>('/masters');
  const canProcess = can('payroll.process');
  const canSalary = can('payroll.salary');

  return (
    <div>
      <PageHeader
        eyebrow="Módulo de nómina"
        title="Nómina"
        subtitle="Plantilla de empleados, cálculo mensual, contabilización y pago de salarios."
        icon={<UsersRound size={19} />}
      />
      <Tabs
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'employees', label: 'Empleados', icon: <UsersRound size={13} /> },
          ...(canSalary ? [{ id: 'periods', label: 'Períodos de nómina', icon: <CalendarDays size={13} /> }] : []),
          ...(canProcess ? [{ id: 'settings', label: 'Parámetros', icon: <Settings2 size={13} /> }] : []),
        ]}
      />
      {tab === 'employees' && <EmployeesTab masters={masters} canCreate={can('payroll.create')} canSalary={canSalary} canApprove={can('payroll.approve')} />}
      {tab === 'periods' && canSalary && <PeriodsTab masters={masters} canCreate={can('payroll.create')} canProcess={canProcess} />}
      {tab === 'settings' && canProcess && <SettingsTab canProcess={canProcess} />}
    </div>
  );
}
