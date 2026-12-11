import {
  DEMO_EVENT_RESET,
  TRIAL_DAYS,
  audit,
  dayEnd,
  dayStart,
  inRange,
  loadState,
  MODULE_LABELS,
  money,
  nextNumber,
  num,
  saveState,
  sortByCreatedDesc,
  sortByDateDesc,
  todayISO,
  trialStatus,
  uid,
  type DemoState,
  type Row,
} from './store';

/**
 * Emulación en el navegador de la API de SiHGEM para la demostración pública.
 *
 * Cubre todos los endpoints que consume la web, con persistencia en
 * localStorage y datos iniciales vacíos (solo configuración y catálogos).
 */

const json = (data: unknown, status = 200): Response =>
  new Response(JSON.stringify(data ?? null), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const failure = (status: number, message: string): Response => json({ message }, status);

const blobResponse = (content: string | Uint8Array, type: string, filename?: string): Response => {
  const body = typeof content === 'string' ? new Blob([content], { type }) : new Blob([content], { type });
  const headers: Record<string, string> = { 'content-type': type };
  if (filename) headers['content-disposition'] = `attachment; filename="${filename}"`;
  return new Response(body, { status: 200, headers });
};

const accountRef = (state: DemoState, id?: string | null): Row | null => {
  if (!id) return null;
  const account = state.accounts.find((item) => item.id === id);
  return account
    ? { id: account.id, code: account.code, name: account.name, type: account.type, isPostable: account.isPostable }
    : null;
};

const costCenterRef = (state: DemoState, id?: string | null): Row | null => {
  if (!id) return null;
  const center = state.costCenters.find((item) => item.id === id);
  return center ? { id: center.id, code: center.code, name: center.name } : null;
};

const warehouseRef = (state: DemoState, id?: string | null): Row | null => {
  if (!id) return null;
  const warehouse = state.warehouses.find((item) => item.id === id);
  return warehouse ? { id: warehouse.id, code: warehouse.code, name: warehouse.name } : null;
};

const productRef = (state: DemoState, id?: string | null): Row | null => {
  if (!id) return null;
  const product = state.products.find((item) => item.id === id);
  return product
    ? { id: product.id, code: product.code, name: product.name, unit: product.unit, price: product.price, cost: product.cost, taxRate: product.taxRate }
    : null;
};

const customerRef = (state: DemoState, id?: string | null): Row | null => {
  if (!id) return null;
  const customer = state.customers.find((item) => item.id === id);
  return customer ? { id: customer.id, code: customer.code, name: customer.name } : null;
};

const bankRef = (state: DemoState, id?: string | null): Row | null => {
  if (!id) return null;
  const bank = state.bankAccounts.find((item) => item.id === id);
  if (!bank) return null;
  return { ...bank, account: accountRef(state, bank.accountId) };
};

const employeeRef = (state: DemoState, id?: string | null): Row | null => {
  if (!id) return null;
  const employee = state.employees.find((item) => item.id === id);
  return employee ? { ...employee, costCenter: costCenterRef(state, employee.costCenterId) } : null;
};

const roleOf = (state: DemoState, user: Row): Row =>
  state.roles.find((item) => item.id === user.roleId) ?? {
    id: user.roleId ?? 'unknown',
    code: 'USER',
    name: 'Usuario',
    department: null,
    permissions: [],
  };

const bearerToken = (init?: RequestInit): string | null => {
  try {
    const headers = new Headers((init?.headers ?? {}) as HeadersInit);
    const value = headers.get('Authorization') ?? headers.get('authorization');
    if (!value?.startsWith('Bearer ')) return null;
    return value.slice(7);
  } catch {
    return null;
  }
};

const currentUser = (state: DemoState, init?: RequestInit): Row | null => {
  const token = bearerToken(init);
  if (!token?.startsWith('demo.')) return null;
  const id = token.slice(5);
  const user = state.users.find((item) => item.id === id);
  if (!user || !user.active) return null;
  const role = roleOf(state, user);
  const rolePermissions: string[] = Array.isArray(role.permissions) ? role.permissions : [];
  const employee = user.employeeId ? state.employees.find((item) => item.id === user.employeeId) ?? null : null;
  const explicit = employee && Array.isArray(employee.accessPermissions) ? employee.accessPermissions : null;
  return {
    ...user,
    roleCode: role.code,
    permissions: explicit && explicit.length ? explicit : rolePermissions,
  };
};

const authUserOf = (state: DemoState, user: Row): Row => {
  const role = roleOf(state, user);
  const rolePermissions: string[] = Array.isArray(role.permissions) ? role.permissions : [];
  const employee = user.employeeId ? state.employees.find((item) => item.id === user.employeeId) ?? null : null;
  let permissions = rolePermissions;
  if (employee) {
    if (!employee.accessRole) permissions = [];
    else if (Array.isArray(employee.accessPermissions)) {
      permissions = rolePermissions.filter((code) => employee.accessPermissions.includes(code));
    }
  }
  const fullyActive = employee
    ? Boolean(employee.active && employee.contractType === 'PERMANENT' && user.credentialsSet && !employee.pendingDeletion)
    : true;
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email ?? null,
    department: user.department ?? null,
    idNumber: user.idNumber ?? null,
    employeeId: user.employeeId ?? null,
    credentialsSet: Boolean(user.credentialsSet),
    readOnly: !fullyActive,
    onboarding: employee
      ? {
          employeeId: employee.id,
          employeeActive: Boolean(employee.active),
          contractType: employee.contractType,
          roleName: employee.accessRole ?? null,
          credentialsSet: Boolean(user.credentialsSet),
          pendingDeletion: Boolean(employee.pendingDeletion),
          fullyActive,
        }
      : null,
    role: { id: role.id, code: role.code, name: role.name, department: role.department ?? null },
    permissions,
    mustChangePassword: Boolean(user.mustChangePassword),
    tourPending: Boolean(user.tourPending),
  };
};

const publicUser = (state: DemoState, user: Row): Row => {
  const role = roleOf(state, user);
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email ?? null,
    department: user.department ?? null,
    phone: user.phone ?? null,
    idNumber: user.idNumber ?? null,
    active: Boolean(user.active),
    lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt ?? new Date().toISOString(),
    roleId: user.roleId,
    role: { id: role.id, code: role.code, name: role.name, department: role.department ?? null },
  };
};

const employeeUserView = (user: Row | null): Row | null =>
  user
    ? {
        id: user.id,
        username: user.username,
        active: Boolean(user.active),
        credentialsSet: Boolean(user.credentialsSet),
        lastLoginAt: user.lastLoginAt ?? null,
      }
    : null;

const employeeView = (state: DemoState, employee: Row, showSalary: boolean): Row => {
  const linked = state.users.find((item) => item.employeeId === employee.id) ?? null;
  const base: Row = {
    ...employee,
    costCenter: costCenterRef(state, employee.costCenterId),
    user: employeeUserView(linked),
  };
  if (showSalary) return base;
  const { baseSalary, ...rest } = base;
  return rest;
};

const MODULE_VERBS: Record<string, string> = {
  CREATE: 'registró',
  UPDATE: 'modificó',
  DELETE: 'eliminó',
  POST: 'contabilizó',
  VOID: 'anuló',
  ISSUE: 'emitió',
  PAY: 'pagó',
  RECONCILE: 'concilió',
  CALCULATE: 'calculó',
  CLOSE: 'cerró',
  APPROVE: 'aprobó',
  REJECT: 'rechazó',
  DEPRECIATE: 'depreció',
  DISPOSE: 'dio de baja',
  RESTORE: 'restauró una copia de',
};

const ENTITY_LABELS: Record<string, string> = {
  User: 'un usuario',
  Role: 'un rol',
  Backup: 'una copia de seguridad',
  Invoice: 'una factura',
  CreditNote: 'una nota',
  Product: 'un producto',
  Warehouse: 'un almacén',
  InventoryMovement: 'un movimiento de inventario',
  JournalEntry: 'un asiento contable',
  Customer: 'un cliente',
  Payment: 'un pago',
  Receipt: 'un cobro',
  BankAccount: 'una cuenta bancaria',
  Loan: 'un crédito',
  FixedAsset: 'un activo fijo',
  Employee: 'un empleado',
  PayrollPeriod: 'una nómina',
  PayrollSettings: 'los parámetros de nómina',
  Budget: 'un presupuesto',
  CostDistribution: 'una distribución de costos',
  ProductionCost: 'un costo de producción',
  EnergyConsumption: 'un consumo energético',
  EnergyEquipment: 'un equipo energético',
  Vehicle: 'un vehículo',
  TripSheet: 'una hoja de ruta',
  Account: 'una cuenta contable',
  CostCenter: 'un centro de costo',
  ExpenseElement: 'un elemento de gasto',
  FiscalYear: 'un ejercicio fiscal',
  EntityConfig: 'la configuración de la entidad',
};

const notificationMessage = (log: Row): string => {
  const actor = log.userName ?? 'Sistema';
  const module = MODULE_LABELS[log.module] ?? log.module;
  if (log.action === 'LOGIN') return `${actor} inició sesión en el sistema`;
  if (log.action === 'FIRST_ACCESS') return `${actor} verificó su carnet en el primer acceso`;
  if (log.action === 'SET_CREDENTIALS') return `${actor} creó su usuario y contraseña`;
  if (log.action === 'CHANGE_PASSWORD') return `${actor} cambió su contraseña`;
  if (log.action === 'RESTORE') return `${actor} restauró una copia de seguridad en ${module}`;
  if (log.action === 'REQUEST_DELETE') return `${actor} solicitó la baja de un empleado en ${module}`;
  if (log.action === 'CONFIRM_DELETE') return `${actor} confirmó la baja de un empleado en ${module}`;
  if (log.action === 'CANCEL_DELETE') return `${actor} canceló una solicitud de baja en ${module}`;
  if (log.action === 'DEACTIVATE') {
    return `${actor} desactivó ${log.entity ? ENTITY_LABELS[log.entity] ?? 'un registro' : 'un registro'}`;
  }
  const verb = MODULE_VERBS[log.action] ?? 'actualizó información en';
  const entity = log.entity ? ENTITY_LABELS[log.entity] ?? 'un registro' : '';
  if (verb.endsWith('en')) return `${actor} ${verb} ${module}`;
  return `${actor} ${verb}${entity ? ` ${entity}` : ''} en ${module}`;
};

interface Ctx {
  state: DemoState;
  user: Row | null;
  params: string[];
  query: URLSearchParams;
  body: any;
  raw: any;
  init?: RequestInit;
}

type Handler = (ctx: Ctx) => Response | Promise<Response>;

const routes: Array<{ method: string; pattern: RegExp; handler: Handler }> = [];

const register = (method: string, path: string, handler: Handler): void => {
  const pattern = new RegExp(
    '^' +
      path
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        .replace(/:([A-Za-z0-9_]+)/g, '([^/]+)') +
      '$',
  );
  routes.push({ method, pattern, handler });
};

const get = (path: string, handler: Handler) => register('GET', path, handler);
const post = (path: string, handler: Handler) => register('POST', path, handler);
const put = (path: string, handler: Handler) => register('PUT', path, handler);
const del = (path: string, handler: Handler) => register('DELETE', path, handler);

const save = (state: DemoState) => saveState(state);

const userModuleLabels = (state: DemoState, user: Row): string[] => {
  const auth = authUserOf(state, user);
  return Object.keys(MODULE_LABELS);
};

// ── Autenticación ─────────────────────────────────────────────
get('/demo/trial', (ctx) => {
  const status = trialStatus(ctx.state);
  return json({ demo: true, trialDays: TRIAL_DAYS, ...status });
});

get('/auth/identity', (ctx) =>
  json({
    name: ctx.state.entity.name ?? 'SiHGEM',
    legalName: ctx.state.entity.legalName ?? '',
    logoUrl: ctx.state.entity.logoUrl ?? null,
  }),
);

get('/auth/demo-users', (ctx) => {
  const rows = ctx.state.users
    .filter((user) => user.active && !user.employeeId && user.credentialsSet)
    .map((user) => {
      const role = roleOf(ctx.state, user);
      return {
        username: user.username,
        fullName: user.fullName,
        role: { code: role.code, name: role.name, department: role.department ?? null },
        permissions: Array.isArray(role.permissions) ? [...role.permissions].sort() : [],
      };
    })
    .sort((a, b) =>
      a.role.code === 'ADMIN' ? -1 : b.role.code === 'ADMIN' ? 1 : a.role.name.localeCompare(b.role.name, 'es'),
    );
  return json(rows);
});

const demoPasswordOf = (user: Row): string => user.demoPassword ?? 'Sihgem27*';

post('/auth/login', (ctx) => {
  const username = String(ctx.body?.username ?? '').trim().toLowerCase();
  const password = String(ctx.body?.password ?? '');
  if (!username || !password) return failure(400, 'Usuario y contraseña son obligatorios.');
  const user = ctx.state.users.find((item) => String(item.username).toLowerCase() === username);
  if (!user) return failure(401, 'Usuario o contraseña incorrectos.');
  if (!user.active) return failure(403, 'El usuario está inactivo. Contacte al administrador.');
  if (user.employeeId && !user.credentialsSet) {
    return failure(403, 'Su cuenta aún no tiene usuario y contraseña propios. Use «Primer acceso» con su carnet de identidad.');
  }
  if (demoPasswordOf(user) !== password) return failure(401, 'Usuario o contraseña incorrectos.');
  user.lastLoginAt = new Date().toISOString();
  audit(ctx.state, user, { module: 'security', action: 'LOGIN', entity: 'User', entityId: user.id, detail: { username: user.username } });
  save(ctx.state);
  return json({ token: `demo.${user.id}`, user: authUserOf(ctx.state, user) });
});

post('/auth/first-access', (ctx) => {
  const idNumber = String(ctx.body?.idNumber ?? '').trim();
  const confirmIdNumber = String(ctx.body?.confirmIdNumber ?? '').trim();
  if (!idNumber || !confirmIdNumber) return failure(400, 'El carnet de identidad es obligatorio.');
  if (idNumber !== confirmIdNumber) return failure(400, 'Los dos carnets ingresados no coinciden. Verifique e intente nuevamente.');
  const employee = ctx.state.employees.find((item) => item.idNumber === idNumber);
  if (!employee) return failure(404, 'No se encontró un trabajador con ese carnet en el módulo de Nómina.');
  if (employee.pendingDeletion) return failure(403, 'Existe una solicitud de baja pendiente de confirmación para este trabajador.');
  const linked = ctx.state.users.find((item) => item.employeeId === employee.id);
  if (!linked) {
    return failure(403, employee.pendingApproval
      ? 'Su solicitud de acceso está pendiente de confirmación por el administrador.'
      : 'Su trabajador aún no tiene un acceso configurado. Contacte a Recursos Humanos.');
  }
  if (linked.credentialsSet) return failure(400, 'Ya configuró su usuario y contraseña. Inicie sesión con sus credenciales.');
  employee.carnetVerifiedAt = new Date().toISOString();
  linked.lastLoginAt = new Date().toISOString();
  audit(ctx.state, linked, { module: 'security', action: 'FIRST_ACCESS', entity: 'Employee', entityId: employee.id, detail: { carnet: idNumber } });
  save(ctx.state);
  return json({ token: `demo.${linked.id}`, user: authUserOf(ctx.state, linked) });
});

get('/auth/me', (ctx) => (ctx.user ? json(authUserOf(ctx.state, ctx.user)) : failure(401, 'Sesión expirada o token inválido')));

post('/auth/setup-credentials', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  if (!ctx.user.employeeId) return failure(400, 'Este usuario no está vinculado a un trabajador de Nómina.');
  if (ctx.user.credentialsSet) return failure(400, 'Ya configuró su usuario y contraseña. Use «Cambiar contraseña» para actualizarlos.');
  const employee = ctx.state.employees.find((item) => item.id === ctx.user!.employeeId);
  if (!employee) return failure(400, 'No se encontró el trabajador vinculado.');
  if (!employee.active) return failure(403, 'El administrador debe marcar al trabajador como Activo antes de crear sus credenciales.');
  if (employee.contractType !== 'PERMANENT') return failure(403, 'Recursos Humanos debe establecer el contrato como Permanente antes de crear sus credenciales.');
  if (!employee.accessRole) return failure(403, 'El administrador debe confirmar el rol y los permisos del trabajador.');
  if (employee.pendingDeletion) return failure(403, 'Existe una solicitud de baja pendiente para su trabajador.');
  const username = String(ctx.body?.username ?? '').trim();
  const password = String(ctx.body?.password ?? '');
  const confirmPassword = String(ctx.body?.confirmPassword ?? '');
  if (username.length < 3) return failure(400, 'El usuario debe tener al menos 3 caracteres');
  if (password.length < 8) return failure(400, 'La contraseña debe tener al menos 8 caracteres');
  if (password !== confirmPassword) return failure(400, 'La confirmación no coincide con la contraseña.');
  if (ctx.state.users.some((item) => item.id !== ctx.user!.id && String(item.username).toLowerCase() === username.toLowerCase())) {
    return failure(409, 'El nombre de usuario ya está en uso. Elija otro.');
  }
  const target = ctx.state.users.find((item) => item.id === ctx.user!.id) ?? ctx.user;
  target.username = username;
  target.demoPassword = password;
  target.credentialsSet = true;
  target.mustChangePassword = false;
  target.tourPending = true;
  audit(ctx.state, target, { module: 'security', action: 'SET_CREDENTIALS', entity: 'User', entityId: target.id, detail: { username } });
  save(ctx.state);
  return json({ message: 'Usuario y contraseña creados correctamente.', user: authUserOf(ctx.state, target) });
});

post('/auth/change-password', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const currentPassword = String(ctx.body?.currentPassword ?? '');
  const newPassword = String(ctx.body?.newPassword ?? '');
  if (demoPasswordOf(ctx.user) !== currentPassword) return failure(400, 'La contraseña actual no es correcta.');
  if (newPassword.length < 8) return failure(400, 'La nueva contraseña debe tener al menos 8 caracteres');
  const target = ctx.state.users.find((item) => item.id === ctx.user!.id) ?? ctx.user;
  target.demoPassword = newPassword;
  target.mustChangePassword = false;
  audit(ctx.state, target, { module: 'security', action: 'CHANGE_PASSWORD', entity: 'User', entityId: target.id });
  save(ctx.state);
  return json({ message: 'Contraseña actualizada correctamente.' });
});

post('/auth/complete-tour', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const target = ctx.state.users.find((item) => item.id === ctx.user!.id) ?? ctx.user;
  target.tourPending = false;
  save(ctx.state);
  return json({ message: 'Tour completado.' });
});

// ── Catálogos maestros ────────────────────────────────────────
get('/masters', (ctx) => {
  const s = ctx.state;
  return json({
    entity: s.entity,
    fiscalYears: [...s.fiscalYears].sort((a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime()),
    accounts: s.accounts.filter((item) => item.active).sort((a, b) => String(a.code).localeCompare(String(b.code))),
    costCenters: s.costCenters.filter((item) => item.active).sort((a, b) => String(a.code).localeCompare(String(b.code))),
    expenseElements: s.expenseElements.filter((item) => item.active).map((item) => ({ ...item, account: accountRef(s, item.accountId) })),
    warehouses: s.warehouses.filter((item) => item.active),
    products: s.products.filter((item) => item.active),
    customers: s.customers.filter((item) => item.active),
    bankAccounts: s.bankAccounts.filter((item) => item.active).map((item) => ({ ...item, account: accountRef(s, item.accountId) })),
    payrollSettings: s.payrollSettings,
  });
});

// ── Notificaciones ────────────────────────────────────────────
get('/notifications', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const limit = Math.min(Math.max(Number(ctx.query.get('limit')) || 15, 1), 50);
  const auth = authUserOf(ctx.state, ctx.user);
  const isAdmin = auth.role.code === 'ADMIN' || auth.permissions.includes('*');
  const canSeeModule = (module: string) =>
    isAdmin ||
    auth.permissions.includes(`${module}.view`) ||
    (module === 'security' && auth.permissions.includes('security.view')) ||
    (module === 'audit' && auth.permissions.includes('audit.view'));
  const rows = ctx.state.auditLogs
    .filter((log) => log.action !== 'LOGIN_FAILED')
    .slice(0, 200)
    .filter((log) => canSeeModule(log.module) || log.userName === auth.fullName)
    .slice(0, limit)
    .map((log) => ({
      id: log.id,
      user: log.userName,
      module: log.module,
      moduleLabel: MODULE_LABELS[log.module] ?? log.module,
      action: log.action,
      entity: log.entity ?? null,
      message: notificationMessage(log),
      createdAt: log.createdAt,
    }));
  return json(rows);
});

// ── Seguridad ─────────────────────────────────────────────────
get('/users', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const rows = ctx.state.users
    .map((user) => publicUser(ctx.state, user))
    .sort((a, b) => (Number(b.active) - Number(a.active)) || String(a.fullName).localeCompare(String(b.fullName), 'es'));
  return json(rows);
});

post('/users', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const body = ctx.body ?? {};
  const username = String(body.username ?? '').trim();
  const password = String(body.password ?? '');
  const role = ctx.state.roles.find((item) => item.id === body.roleId);
  if (!role) return failure(400, 'El rol seleccionado no existe.');
  if (username.length < 3) return failure(400, 'El usuario debe tener al menos 3 caracteres');
  if (password.length < 8) return failure(400, 'La contraseña debe tener al menos 8 caracteres');
  if (ctx.state.users.some((item) => String(item.username).toLowerCase() === username.toLowerCase())) {
    return failure(409, 'El nombre de usuario ya está en uso. Elija otro.');
  }
  const user: Row = {
    id: uid('usr'),
    username,
    fullName: body.fullName,
    email: body.email || null,
    department: body.department || role.department || null,
    phone: body.phone || null,
    idNumber: body.idNumber || null,
    roleId: role.id,
    active: true,
    employeeId: null,
    credentialsSet: true,
    lastLoginAt: null,
    createdAt: new Date().toISOString(),
    demoPassword: password,
  };
  ctx.state.users.push(user);
  audit(ctx.state, ctx.user, { module: 'security', action: 'CREATE', entity: 'User', entityId: user.id, detail: { username, role: role.name } });
  save(ctx.state);
  return json(publicUser(ctx.state, user), 201);
});

put('/users/:id', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const user = ctx.state.users.find((item) => item.id === ctx.params[0]);
  if (!user) return failure(404, 'Usuario no encontrado.');
  const body = ctx.body ?? {};
  if (body.active === false && user.id === ctx.user.id) return failure(400, 'No puede desactivar su propio usuario.');
  if (body.roleId) {
    const role = ctx.state.roles.find((item) => item.id === body.roleId);
    if (!role) return failure(400, 'El rol seleccionado no existe.');
    user.roleId = role.id;
  }
  if (body.fullName !== undefined) user.fullName = body.fullName;
  if (body.email !== undefined) user.email = body.email || null;
  if (body.department !== undefined) user.department = body.department || null;
  if (body.phone !== undefined) user.phone = body.phone || null;
  if (body.idNumber !== undefined) user.idNumber = body.idNumber || null;
  if (body.active !== undefined) user.active = Boolean(body.active);
  if (body.password) user.demoPassword = String(body.password);
  audit(ctx.state, ctx.user, { module: 'security', action: 'UPDATE', entity: 'User', entityId: user.id });
  save(ctx.state);
  return json(publicUser(ctx.state, user));
});

del('/users/:id', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const user = ctx.state.users.find((item) => item.id === ctx.params[0]);
  if (!user) return failure(404, 'Usuario no encontrado.');
  if (user.id === ctx.user.id) return failure(400, 'No puede eliminar su propio usuario.');
  user.active = false;
  audit(ctx.state, ctx.user, { module: 'security', action: 'DEACTIVATE', entity: 'User', entityId: user.id });
  save(ctx.state);
  return json({ message: 'Usuario desactivado correctamente.' });
});

get('/roles', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const rows = ctx.state.roles
    .map((role) => ({
      id: role.id,
      code: role.code,
      name: role.name,
      description: role.description ?? null,
      department: role.department ?? null,
      isSystem: Boolean(role.isSystem),
      userCount: ctx.state.users.filter((user) => user.roleId === role.id).length,
      permissions: Array.isArray(role.permissions) ? role.permissions : [],
    }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'));
  return json(rows);
});

post('/roles', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const body = ctx.body ?? {};
  if (!body.code) return failure(400, 'El código del rol es obligatorio.');
  const role: Row = {
    id: uid('rol'),
    code: String(body.code).toUpperCase(),
    name: body.name,
    description: body.description ?? null,
    department: body.department ?? null,
    isSystem: false,
    permissions: Array.isArray(body.permissionCodes) ? body.permissionCodes : [],
    createdAt: new Date().toISOString(),
  };
  ctx.state.roles.push(role);
  audit(ctx.state, ctx.user, { module: 'security', action: 'CREATE', entity: 'Role', entityId: role.id, detail: { name: role.name } });
  save(ctx.state);
  return json(role, 201);
});

put('/roles/:id', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const role = ctx.state.roles.find((item) => item.id === ctx.params[0]);
  if (!role) return failure(404, 'Rol no encontrado.');
  const body = ctx.body ?? {};
  if (body.name !== undefined) role.name = body.name;
  if (body.description !== undefined) role.description = body.description;
  if (body.department !== undefined) role.department = body.department;
  if (Array.isArray(body.permissionCodes)) role.permissions = body.permissionCodes;
  audit(ctx.state, ctx.user, { module: 'security', action: 'UPDATE', entity: 'Role', entityId: role.id });
  save(ctx.state);
  return json(role);
});

del('/roles/:id', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const index = ctx.state.roles.findIndex((item) => item.id === ctx.params[0]);
  if (index < 0) return failure(404, 'Rol no encontrado.');
  const role = ctx.state.roles[index];
  if (role.isSystem) return failure(400, 'No se puede eliminar un rol del sistema.');
  if (ctx.state.users.some((user) => user.roleId === role.id)) {
    return failure(409, 'No se puede eliminar un rol que tiene usuarios asignados.');
  }
  ctx.state.roles.splice(index, 1);
  audit(ctx.state, ctx.user, { module: 'security', action: 'DELETE', entity: 'Role', entityId: role.id });
  save(ctx.state);
  return json({ message: 'Rol eliminado.' });
});

get('/permissions', (ctx) => json([...ctx.state.permissions].sort((a, b) => `${a.module}.${a.action}`.localeCompare(`${b.module}.${b.action}`))));

get('/audit-logs', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const take = Math.min(Number(ctx.query.get('limit')) || 150, 500);
  const module = ctx.query.get('module');
  const rows = ctx.state.auditLogs
    .filter((log) => !module || log.module === module)
    .slice(0, take);
  return json(rows);
});

// ── Configuración ─────────────────────────────────────────────
get('/config/entity', (ctx) => json(ctx.state.entity));

put('/config/entity', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const body = ctx.body ?? {};
  ctx.state.entity = {
    ...ctx.state.entity,
    ...body,
    id: 'main',
    email: body.email || null,
    logoUrl: body.logoUrl || null,
    updatedAt: new Date().toISOString(),
  };
  audit(ctx.state, ctx.user, { module: 'config', action: 'UPDATE', entity: 'EntityConfig', entityId: 'main' });
  save(ctx.state);
  return json(ctx.state.entity);
});

get('/config/fiscal-years', (ctx) =>
  json([...ctx.state.fiscalYears].sort((a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime())),
);

post('/config/fiscal-years', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const body = ctx.body ?? {};
  if (new Date(body.endDate) <= new Date(body.startDate)) return failure(400, 'La fecha de cierre debe ser posterior a la fecha de inicio.');
  if (body.isCurrent) ctx.state.fiscalYears.forEach((year) => { year.isCurrent = false; });
  const year: Row = {
    id: uid('fy'),
    name: body.name,
    startDate: body.startDate,
    endDate: body.endDate,
    status: 'OPEN',
    isCurrent: Boolean(body.isCurrent),
    createdAt: new Date().toISOString(),
  };
  ctx.state.fiscalYears.push(year);
  audit(ctx.state, ctx.user, { module: 'config', action: 'CREATE', entity: 'FiscalYear', entityId: year.id, detail: { name: year.name } });
  save(ctx.state);
  return json(year, 201);
});

put('/config/fiscal-years/:id', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const year = ctx.state.fiscalYears.find((item) => item.id === ctx.params[0]);
  if (!year) return failure(404, 'Ejercicio fiscal no encontrado.');
  if (year.status === 'CLOSED') return failure(400, 'El ejercicio fiscal está cerrado.');
  const body = ctx.body ?? {};
  if (body.isCurrent) ctx.state.fiscalYears.forEach((item) => { item.isCurrent = false; });
  Object.assign(year, {
    name: body.name ?? year.name,
    startDate: body.startDate ?? year.startDate,
    endDate: body.endDate ?? year.endDate,
    isCurrent: body.isCurrent ?? year.isCurrent,
  });
  audit(ctx.state, ctx.user, { module: 'config', action: 'UPDATE', entity: 'FiscalYear', entityId: year.id });
  save(ctx.state);
  return json(year);
});

post('/config/fiscal-years/:id/close', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const year = ctx.state.fiscalYears.find((item) => item.id === ctx.params[0]);
  if (!year) return failure(404, 'Ejercicio fiscal no encontrado.');
  if (year.status === 'CLOSED') return failure(400, 'El ejercicio ya está cerrado.');
  year.status = 'CLOSED';
  year.isCurrent = false;
  audit(ctx.state, ctx.user, { module: 'config', action: 'CLOSE', entity: 'FiscalYear', entityId: year.id });
  save(ctx.state);
  return json(year);
});

get('/config/accounts', (ctx) => json([...ctx.state.accounts].sort((a, b) => String(a.code).localeCompare(String(b.code)))));

post('/config/accounts', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const body = ctx.body ?? {};
  const account: Row = {
    id: uid('acc'),
    code: body.code,
    name: body.name,
    type: body.type,
    parentId: body.parentId || null,
    isPostable: body.isPostable ?? true,
    active: body.active ?? true,
    description: body.description || null,
    createdAt: new Date().toISOString(),
  };
  ctx.state.accounts.push(account);
  audit(ctx.state, ctx.user, { module: 'config', action: 'CREATE', entity: 'Account', entityId: account.id, detail: { code: account.code } });
  save(ctx.state);
  return json(account, 201);
});

put('/config/accounts/:id', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const account = ctx.state.accounts.find((item) => item.id === ctx.params[0]);
  if (!account) return failure(404, 'Cuenta contable no encontrada.');
  const body = ctx.body ?? {};
  if (body.parentId === account.id) return failure(400, 'Una cuenta no puede ser su propia padre.');
  Object.assign(account, { ...body, parentId: body.parentId || null });
  audit(ctx.state, ctx.user, { module: 'config', action: 'UPDATE', entity: 'Account', entityId: account.id });
  save(ctx.state);
  return json(account);
});

del('/config/accounts/:id', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const index = ctx.state.accounts.findIndex((item) => item.id === ctx.params[0]);
  if (index < 0) return failure(404, 'Cuenta contable no encontrada.');
  const id = ctx.state.accounts[index].id;
  const used = ctx.state.journalEntries.some((entry) => entry.lines?.some((line: Row) => line.accountId === id)) ||
    ctx.state.budgets.some((budget) => budget.lines?.some((line: Row) => line.accountId === id)) ||
    ctx.state.accounts.some((item) => item.parentId === id);
  if (used) return failure(409, 'La cuenta tiene movimientos o registros asociados. Desactívela en lugar de eliminarla.');
  ctx.state.accounts.splice(index, 1);
  audit(ctx.state, ctx.user, { module: 'config', action: 'DELETE', entity: 'Account', entityId: id });
  save(ctx.state);
  return json({ message: 'Cuenta eliminada.' });
});

get('/config/cost-centers', (ctx) => json([...ctx.state.costCenters].sort((a, b) => String(a.code).localeCompare(String(b.code)))));

post('/config/cost-centers', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const body = ctx.body ?? {};
  const center: Row = {
    id: uid('cc'),
    code: body.code,
    name: body.name,
    manager: body.manager || null,
    active: body.active ?? true,
    createdAt: new Date().toISOString(),
  };
  ctx.state.costCenters.push(center);
  audit(ctx.state, ctx.user, { module: 'config', action: 'CREATE', entity: 'CostCenter', entityId: center.id });
  save(ctx.state);
  return json(center, 201);
});

put('/config/cost-centers/:id', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const center = ctx.state.costCenters.find((item) => item.id === ctx.params[0]);
  if (!center) return failure(404, 'Centro de costo no encontrado.');
  Object.assign(center, ctx.body ?? {});
  audit(ctx.state, ctx.user, { module: 'config', action: 'UPDATE', entity: 'CostCenter', entityId: center.id });
  save(ctx.state);
  return json(center);
});

del('/config/cost-centers/:id', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const index = ctx.state.costCenters.findIndex((item) => item.id === ctx.params[0]);
  if (index < 0) return failure(404, 'Centro de costo no encontrado.');
  const id = ctx.state.costCenters[index].id;
  const used = ctx.state.journalEntries.some((entry) => entry.lines?.some((line: Row) => line.costCenterId === id)) ||
    ctx.state.employees.some((employee) => employee.costCenterId === id) ||
    ctx.state.vehicles.some((vehicle) => vehicle.costCenterId === id);
  if (used) return failure(409, 'El centro de costo tiene registros asociados. Desactívelo.');
  ctx.state.costCenters.splice(index, 1);
  audit(ctx.state, ctx.user, { module: 'config', action: 'DELETE', entity: 'CostCenter', entityId: id });
  save(ctx.state);
  return json({ message: 'Centro de costo eliminado.' });
});

get('/config/expense-elements', (ctx) =>
  json(
    [...ctx.state.expenseElements]
      .map((item): Row => ({ ...item, account: accountRef(ctx.state, item.accountId) }))
      .sort((a, b) => String(a.code).localeCompare(String(b.code))),
  ),
);

post('/config/expense-elements', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const body = ctx.body ?? {};
  const element: Row = {
    id: uid('ele'),
    code: body.code,
    name: body.name,
    accountId: body.accountId || null,
    description: body.description || null,
    active: body.active ?? true,
    createdAt: new Date().toISOString(),
  };
  ctx.state.expenseElements.push(element);
  audit(ctx.state, ctx.user, { module: 'config', action: 'CREATE', entity: 'ExpenseElement', entityId: element.id });
  save(ctx.state);
  return json({ ...element, account: accountRef(ctx.state, element.accountId) }, 201);
});

put('/config/expense-elements/:id', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const element = ctx.state.expenseElements.find((item) => item.id === ctx.params[0]);
  if (!element) return failure(404, 'Elemento de gasto no encontrado.');
  const body = ctx.body ?? {};
  Object.assign(element, { ...body, accountId: body.accountId || null });
  audit(ctx.state, ctx.user, { module: 'config', action: 'UPDATE', entity: 'ExpenseElement', entityId: element.id });
  save(ctx.state);
  return json({ ...element, account: accountRef(ctx.state, element.accountId) });
});

del('/config/expense-elements/:id', (ctx) => {
  if (!ctx.user) return failure(401, 'Sesión requerida.');
  const index = ctx.state.expenseElements.findIndex((item) => item.id === ctx.params[0]);
  if (index < 0) return failure(404, 'Elemento de gasto no encontrado.');
  const id = ctx.state.expenseElements[index].id;
  ctx.state.expenseElements.splice(index, 1);
  audit(ctx.state, ctx.user, { module: 'config', action: 'DELETE', entity: 'ExpenseElement', entityId: id });
  save(ctx.state);
  return json({ message: 'Elemento de gasto eliminado.' });
});

// ── Utilidades contables compartidas ─────────────────────────
const dateOnly = (value: unknown): string => (value ? String(value).slice(0, 10) : todayISO());

const accByCode = (state: DemoState, code: string): Row | null =>
  state.accounts.find((item) => String(item.code).trim() === code) ?? null;

const docNumber = (state: DemoState, prefix: string, date: unknown): string => {
  const year = new Date(dateOnly(date)).getFullYear();
  return nextNumber(state, `${prefix}-${year}`, `${prefix}-${year}`);
};

interface EntryLineInput {
  accountId?: string | null;
  accountCode?: string;
  costCenterId?: string | null;
  description?: string | null;
  debit?: number;
  credit?: number;
}

interface EntryInput {
  date?: unknown;
  description: string;
  reference?: string | null;
  type?: string;
  status?: string;
  sourceModule?: string;
  sourceId?: string | null;
  lines: EntryLineInput[];
}

const createEntry = (state: DemoState, user: Row | null, input: EntryInput): Row | null => {
  const date = dateOnly(input.date);
  const lines = input.lines
    .map((line) => ({
      id: uid('ln'),
      accountId: line.accountId ?? (line.accountCode ? accByCode(state, line.accountCode)?.id ?? null : null),
      costCenterId: line.costCenterId ?? null,
      description: line.description ?? null,
      debit: money(num(line.debit)),
      credit: money(num(line.credit)),
    }))
    .filter((line) => line.accountId);
  if (!lines.length) return null;
  const status = input.status ?? 'POSTED';
  const entry: Row = {
    id: uid('je'),
    number: docNumber(state, 'AS', date),
    date,
    description: input.description,
    reference: input.reference || null,
    type: input.type ?? 'GENERAL',
    status,
    sourceModule: input.sourceModule ?? 'accounting',
    sourceId: input.sourceId ?? null,
    lines,
    createdAt: new Date().toISOString(),
    postedAt: status === 'POSTED' ? new Date().toISOString() : null,
    voidedAt: null,
    createdById: user?.id ?? null,
    createdByName: user ? `${user.fullName} (${user.username})` : 'Sistema',
  };
  state.journalEntries.push(entry);
  return entry;
};

const lineView = (state: DemoState, line: Row): Row => ({
  ...line,
  account: accountRef(state, line.accountId),
  costCenter: costCenterRef(state, line.costCenterId),
});

const entryView = (state: DemoState, entry: Row): Row => {
  const lines = (entry.lines ?? []).map((line: Row) => lineView(state, line));
  return {
    ...entry,
    lines,
    totalDebit: money(lines.reduce((acc: number, line: Row) => acc + num(line.debit), 0)),
    totalCredit: money(lines.reduce((acc: number, line: Row) => acc + num(line.credit), 0)),
    createdBy: entry.createdById
      ? { id: entry.createdById, fullName: entry.createdByName ?? '', username: entry.createdByName?.match(/\((.*)\)/)?.[1] ?? '' }
      : null,
  };
};

const voidEntry = (state: DemoState, entryId?: string | null): void => {
  if (!entryId) return;
  const entry = state.journalEntries.find((item) => item.id === entryId);
  if (!entry) return;
  entry.status = 'VOID';
  entry.voidedAt = new Date().toISOString();
};

const postedEntries = (state: DemoState, from?: string | null, to?: string | null): Row[] =>
  state.journalEntries.filter((entry) => entry.status === 'POSTED' && inRange(entry.date, from, to));

const balanceOf = (state: DemoState, accountId: string, from?: string | null, to?: string | null): number => {
  let balance = 0;
  for (const entry of state.journalEntries) {
    if (entry.status !== 'POSTED') continue;
    for (const line of entry.lines ?? []) {
      if (line.accountId !== accountId) continue;
      if (!inRange(entry.date, from, to)) continue;
      balance += num(line.debit) - num(line.credit);
    }
  }
  return money(balance);
};

const balanceBefore = (state: DemoState, accountId: string, from?: string | null): number => {
  if (!from) return 0;
  let balance = 0;
  for (const entry of state.journalEntries) {
    if (entry.status !== 'POSTED') continue;
    if (new Date(dateOnly(entry.date)) >= dayStart(from)) continue;
    for (const line of entry.lines ?? []) {
      if (line.accountId === accountId) balance += num(line.debit) - num(line.credit);
    }
  }
  return money(balance);
};

const periodRange = (query: URLSearchParams): { from: string | null; to: string | null } => ({
  from: query.get('from') || null,
  to: query.get('to') || null,
});

const requireAuth = (ctx: Ctx): Response | null => (ctx.user ? null : failure(401, 'Sesión requerida.'));

// ── Contabilidad ──────────────────────────────────────────────
get('/accounting/entries', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const search = (ctx.query.get('search') ?? '').trim().toLowerCase();
  const status = ctx.query.get('status');
  const type = ctx.query.get('type');
  const from = ctx.query.get('from');
  const to = ctx.query.get('to');
  const limit = Math.min(Number(ctx.query.get('limit')) || 200, 500);
  const rows = sortByDateDesc(
    ctx.state.journalEntries.filter((entry) => {
      if (status && entry.status !== status) return false;
      if (type && entry.type !== type) return false;
      if (!inRange(entry.date, from, to)) return false;
      if (search && !`${entry.number} ${entry.description} ${entry.reference ?? ''}`.toLowerCase().includes(search)) return false;
      return true;
    }),
  )
    .slice(0, limit)
    .map((entry) => entryView(ctx.state, entry));
  return json(rows);
});

post('/accounting/entries', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  if (!String(body.description ?? '').trim()) return failure(400, 'La descripción del asiento es obligatoria.');
  const rawLines: Row[] = Array.isArray(body.lines) ? body.lines : [];
  const valid = rawLines.filter((line) => line.accountId && (num(line.debit) > 0 || num(line.credit) > 0));
  if (valid.length < 2) return failure(400, 'El asiento debe tener al menos dos líneas con cuenta y movimiento.');
  const debit = money(valid.reduce((acc, line) => acc + num(line.debit), 0));
  const credit = money(valid.reduce((acc, line) => acc + num(line.credit), 0));
  if (debit !== credit) return failure(400, 'El asiento no está cuadrado: el débito y el crédito deben coincidir.');
  const entry = createEntry(ctx.state, ctx.user, {
    date: body.date,
    description: body.description,
    reference: body.reference || null,
    type: body.type || 'GENERAL',
    status: body.status === 'DRAFT' ? 'DRAFT' : 'POSTED',
    sourceModule: 'accounting',
    lines: valid.map((line) => ({
      accountId: line.accountId,
      costCenterId: line.costCenterId || null,
      description: line.description || null,
      debit: num(line.debit),
      credit: num(line.credit),
    })),
  });
  if (!entry) return failure(400, 'No fue posible registrar el asiento.');
  audit(ctx.state, ctx.user, { module: 'accounting', action: 'CREATE', entity: 'JournalEntry', entityId: entry.id, detail: { number: entry.number } });
  save(ctx.state);
  return json(entryView(ctx.state, entry), 201);
});

get('/accounting/entries/:id', (ctx) => {
  const entry = ctx.state.journalEntries.find((item) => item.id === ctx.params[0]);
  if (!entry) return failure(404, 'Asiento no encontrado.');
  return json(entryView(ctx.state, entry));
});

post('/accounting/entries/:id/post', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const entry = ctx.state.journalEntries.find((item) => item.id === ctx.params[0]);
  if (!entry) return failure(404, 'Asiento no encontrado.');
  if (entry.status === 'POSTED') return failure(400, 'El asiento ya está contabilizado.');
  if (entry.status === 'VOID') return failure(400, 'No se puede contabilizar un asiento anulado.');
  entry.status = 'POSTED';
  entry.postedAt = new Date().toISOString();
  audit(ctx.state, ctx.user, { module: 'accounting', action: 'POST', entity: 'JournalEntry', entityId: entry.id });
  save(ctx.state);
  return json(entryView(ctx.state, entry));
});

post('/accounting/entries/:id/void', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const entry = ctx.state.journalEntries.find((item) => item.id === ctx.params[0]);
  if (!entry) return failure(404, 'Asiento no encontrado.');
  if (entry.status === 'VOID') return failure(400, 'El asiento ya está anulado.');
  entry.status = 'VOID';
  entry.voidedAt = new Date().toISOString();
  audit(ctx.state, ctx.user, { module: 'accounting', action: 'VOID', entity: 'JournalEntry', entityId: entry.id });
  save(ctx.state);
  return json(entryView(ctx.state, entry));
});

get('/accounting/journal', (ctx) => {
  const { from, to } = periodRange(ctx.query);
  const entries = postedEntries(ctx.state, from, to)
    .sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.number).localeCompare(String(b.number)))
    .map((entry) => entryView(ctx.state, entry));
  return json({ from, to, entries });
});

get('/accounting/ledger', (ctx) => {
  const accountId = ctx.query.get('accountId');
  if (!accountId) return failure(400, 'Seleccione una cuenta contable.');
  const account = ctx.state.accounts.find((item) => item.id === accountId);
  if (!account) return failure(404, 'Cuenta contable no encontrada.');
  const { from, to } = periodRange(ctx.query);
  const opening = balanceBefore(ctx.state, accountId, from);
  const movements: Row[] = [];
  for (const entry of ctx.state.journalEntries) {
    if (entry.status !== 'POSTED') continue;
    if (!inRange(entry.date, from, to)) continue;
    for (const line of entry.lines ?? []) {
      if (line.accountId !== accountId) continue;
      movements.push({
        id: line.id,
        date: entry.date,
        entryNumber: entry.number,
        description: line.description ?? entry.description,
        reference: entry.reference ?? null,
        costCenter: costCenterRef(ctx.state, line.costCenterId)?.name ?? null,
        debit: money(num(line.debit)),
        credit: money(num(line.credit)),
      });
    }
  }
  movements.sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.entryNumber).localeCompare(String(b.entryNumber)));
  let running = opening;
  const rows = movements.map((row) => {
    running = money(running + num(row.debit) - num(row.credit));
    return { ...row, balance: running };
  });
  return json({
    account: { id: account.id, code: account.code, name: account.name },
    from,
    to,
    opening,
    debit: money(movements.reduce((acc, row) => acc + num(row.debit), 0)),
    credit: money(movements.reduce((acc, row) => acc + num(row.credit), 0)),
    closing: money(running),
    rows,
  });
});

get('/accounting/trial-balance', (ctx) => {
  const { from, to } = periodRange(ctx.query);
  const rows: Row[] = [];
  let totalOpening = 0;
  let totalDebit = 0;
  let totalCredit = 0;
  let closingDebit = 0;
  let closingCredit = 0;
  for (const account of ctx.state.accounts) {
    if (!account.isPostable) continue;
    const opening = balanceBefore(ctx.state, account.id, from);
    let debit = 0;
    let credit = 0;
    for (const entry of postedEntries(ctx.state, from, to)) {
      for (const line of entry.lines ?? []) {
        if (line.accountId !== account.id) continue;
        debit += num(line.debit);
        credit += num(line.credit);
      }
    }
    const closing = money(opening + debit - credit);
    if (!opening && !debit && !credit) continue;
    totalOpening += opening;
    totalDebit += debit;
    totalCredit += credit;
    if (closing >= 0) closingDebit += closing;
    else closingCredit += Math.abs(closing);
    rows.push({
      accountId: account.id,
      code: account.code,
      name: account.name,
      type: account.type,
      opening,
      debit: money(debit),
      credit: money(credit),
      closing,
    });
  }
  return json({
    from,
    to,
    rows,
    totals: {
      opening: money(totalOpening),
      debit: money(totalDebit),
      credit: money(totalCredit),
      closingDebit: money(closingDebit),
      closingCredit: money(closingCredit),
    },
  });
});

get('/accounting/financial-statements', (ctx) => {
  const { from, to } = periodRange(ctx.query);
  const bundle = (types: string[], start: string | null, end: string | null) => {
    const rows: Row[] = [];
    let total = 0;
    for (const account of ctx.state.accounts) {
      if (!account.isPostable || !types.includes(account.type)) continue;
      const amount = balanceOf(ctx.state, account.id, start, end);
      if (!amount) continue;
      rows.push({ accountId: account.id, code: account.code, name: account.name, amount });
      total += amount;
    }
    return { rows, total: money(total) };
  };
  const assets = bundle(['ASSET'], null, to);
  const liabilities = bundle(['LIABILITY'], null, to);
  const equity = bundle(['EQUITY'], null, to);
  const income = bundle(['INCOME'], from, to);
  const costs = bundle(['COST'], from, to);
  const expenses = bundle(['EXPENSE'], from, to);
  const totalIncome = Math.abs(income.total);
  const totalCosts = Math.abs(costs.total);
  const totalExpenses = Math.abs(expenses.total);
  const netIncome = money(totalIncome - totalCosts - totalExpenses);
  return json({
    from,
    to,
    balanceSheet: {
      assets: assets.rows,
      liabilities: liabilities.rows,
      equity: equity.rows,
      retainedEarnings: netIncome,
      totalAssets: Math.abs(assets.total),
      totalLiabilities: Math.abs(liabilities.total),
      totalEquity: money(Math.abs(equity.total) + netIncome),
      balanced:
        money(Math.abs(assets.total)) ===
        money(Math.abs(liabilities.total) + Math.abs(equity.total) + netIncome),
    },
    incomeStatement: {
      income: income.rows,
      costs: costs.rows,
      expenses: expenses.rows,
      totalIncome,
      totalCosts,
      totalExpenses,
      grossProfit: money(totalIncome - totalCosts),
      netIncome,
      margin: totalIncome ? money((netIncome / totalIncome) * 100) : 0,
    },
  });
});

// ── Facturación ───────────────────────────────────────────────
const invoiceBalance = (invoice: Row): number =>
  money(num(invoice.total) - num(invoice.paidAmount) - num(invoice.creditAmount));

const invoiceView = (state: DemoState, invoice: Row): Row => ({
  ...invoice,
  customer: (() => {
    const customer = state.customers.find((item) => item.id === invoice.customerId);
    return customer ? { id: customer.id, code: customer.code, name: customer.name, taxId: customer.taxId ?? null } : null;
  })(),
  lines: (invoice.lines ?? []).map((line: Row) => ({
    ...line,
    product: productRef(state, line.productId),
    warehouse: warehouseRef(state, line.warehouseId),
  })),
  receipts: state.receipts
    .filter((receipt) => receipt.invoiceId === invoice.id && receipt.status !== 'VOID')
    .map((receipt) => ({ id: receipt.id, number: receipt.number, date: receipt.date, amount: receipt.amount, method: receipt.method, status: receipt.status })),
  notes: state.creditNotes
    .filter((note) => note.invoiceId === invoice.id && note.status !== 'VOID')
    .map((note) => ({ id: note.id, number: note.number, date: note.date, amount: note.amount, status: note.status, type: note.type })),
  balance: invoiceBalance(invoice),
});

const syncInvoiceStatus = (invoice: Row): void => {
  if (invoice.status === 'VOID' || invoice.status === 'DRAFT') return;
  const settled = money(num(invoice.paidAmount) + num(invoice.creditAmount));
  if (settled >= num(invoice.total) - 0.01) invoice.status = 'PAID';
  else if (settled > 0) invoice.status = 'PARTIAL';
  else invoice.status = 'ISSUED';
};

get('/billing/invoices', (ctx) => {
  const search = (ctx.query.get('search') ?? '').trim().toLowerCase();
  const status = ctx.query.get('status');
  const from = ctx.query.get('from');
  const to = ctx.query.get('to');
  const limit = Math.min(Number(ctx.query.get('limit')) || 300, 500);
  const rows = sortByDateDesc(
    ctx.state.invoices.filter((invoice) => {
      if (status && invoice.status !== status) return false;
      if (!inRange(invoice.date, from, to)) return false;
      const customer = ctx.state.customers.find((item) => item.id === invoice.customerId);
      if (search && !`${invoice.number} ${customer?.name ?? ''} ${customer?.taxId ?? ''}`.toLowerCase().includes(search)) return false;
      return true;
    }),
  )
    .slice(0, limit)
    .map((invoice) => invoiceView(ctx.state, invoice));
  return json(rows);
});

get('/billing/invoices/:id', (ctx) => {
  const invoice = ctx.state.invoices.find((item) => item.id === ctx.params[0]);
  if (!invoice) return failure(404, 'Factura no encontrada.');
  return json(invoiceView(ctx.state, invoice));
});

post('/billing/invoices', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  const customer = ctx.state.customers.find((item) => item.id === body.customerId);
  if (!customer) return failure(400, 'El cliente seleccionado no existe.');
  const rawLines: Row[] = Array.isArray(body.lines) ? body.lines : [];
  if (!rawLines.length) return failure(400, 'Agregue al menos una línea a la factura.');
  const lines = rawLines.map((line) => {
    const quantity = num(line.quantity);
    const unitPrice = num(line.unitPrice);
    const taxRate = num(line.taxRate);
    const subtotal = money(quantity * unitPrice);
    const taxAmount = money((subtotal * taxRate) / 100);
    return {
      id: uid('il'),
      productId: line.productId || null,
      warehouseId: line.warehouseId || null,
      description: line.description || productRef(ctx.state, line.productId)?.name || '',
      quantity,
      unitPrice,
      taxRate,
      subtotal,
      taxAmount,
      total: money(subtotal + taxAmount),
    };
  });
  const subtotal = money(lines.reduce((acc, line) => acc + line.subtotal, 0));
  const taxAmount = money(lines.reduce((acc, line) => acc + line.taxAmount, 0));
  for (const line of lines) {
    if (!line.productId || !line.warehouseId) continue;
    const product = ctx.state.products.find((item) => item.id === line.productId);
    if (!product || product.type === 'SERVICE') continue;
    const available = stockInWarehouse(ctx.state, line.productId, line.warehouseId);
    if (available < line.quantity) {
      return failure(400, `Existencias insuficientes de ${product.name}. Disponible: ${available}, solicitado: ${line.quantity}.`);
    }
  }
  const draft = Boolean(body.draft);
  const date = dateOnly(body.date);
  const invoice: Row = {
    id: uid('inv'),
    number: docNumber(ctx.state, 'FAC', date),
    type: body.type || 'SALE',
    customerId: customer.id,
    date,
    dueDate: dateOnly(body.dueDate || date),
    status: draft ? 'DRAFT' : 'ISSUED',
    subtotal,
    taxAmount,
    total: money(subtotal + taxAmount),
    paidAmount: 0,
    creditAmount: 0,
    notes: body.notes || null,
    lines,
    journalEntryId: null,
    createdAt: new Date().toISOString(),
  };
  ctx.state.invoices.push(invoice);
  if (!draft) {
    const entry = createEntry(ctx.state, ctx.user, {
      date,
      description: `Factura ${invoice.number} · ${customer.name}`,
      reference: invoice.number,
      type: 'INCOME',
      sourceModule: 'billing',
      sourceId: invoice.id,
      lines: [
        { accountCode: '1200', debit: invoice.total },
        { accountCode: invoice.type === 'SERVICE' ? '4110' : '4100', credit: subtotal },
        { accountCode: '2410', credit: taxAmount },
      ],
    });
    invoice.journalEntryId = entry?.id ?? null;
    for (const line of lines) {
      if (!line.productId || !line.warehouseId) continue;
      const product = ctx.state.products.find((item) => item.id === line.productId);
      if (!product || product.type === 'SERVICE') continue;
      const cost = num(product.cost);
      addStock(ctx.state, line.productId, line.warehouseId, -line.quantity, cost);
      const movement: Row = {
        id: uid('mov'),
        number: docNumber(ctx.state, 'MOV', date),
        date,
        type: 'OUT',
        productId: line.productId,
        warehouseId: line.warehouseId,
        quantity: line.quantity,
        unitCost: cost,
        reference: invoice.number,
        description: `Venta según factura ${invoice.number}`,
        createdAt: new Date().toISOString(),
      };
      ctx.state.inventoryMovements.push(movement);
    }
  }
  audit(ctx.state, ctx.user, { module: 'billing', action: 'CREATE', entity: 'Invoice', entityId: invoice.id, detail: { number: invoice.number } });
  save(ctx.state);
  return json(invoiceView(ctx.state, invoice), 201);
});

post('/billing/invoices/:id/issue', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const invoice = ctx.state.invoices.find((item) => item.id === ctx.params[0]);
  if (!invoice) return failure(404, 'Factura no encontrada.');
  if (invoice.status !== 'DRAFT') return failure(400, 'Solo se pueden emitir facturas en borrador.');
  invoice.status = 'ISSUED';
  const entry = createEntry(ctx.state, ctx.user, {
    date: invoice.date,
    description: `Factura ${invoice.number}`,
    reference: invoice.number,
    type: 'INCOME',
    sourceModule: 'billing',
    sourceId: invoice.id,
    lines: [
      { accountCode: '1200', debit: invoice.total },
      { accountCode: invoice.type === 'SERVICE' ? '4110' : '4100', credit: invoice.subtotal },
      { accountCode: '2410', credit: invoice.taxAmount },
    ],
  });
  invoice.journalEntryId = entry?.id ?? null;
  audit(ctx.state, ctx.user, { module: 'billing', action: 'ISSUE', entity: 'Invoice', entityId: invoice.id });
  save(ctx.state);
  return json(invoiceView(ctx.state, invoice));
});

post('/billing/invoices/:id/void', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const invoice = ctx.state.invoices.find((item) => item.id === ctx.params[0]);
  if (!invoice) return failure(404, 'Factura no encontrada.');
  if (invoice.status === 'VOID') return failure(400, 'La factura ya está anulada.');
  if (num(invoice.paidAmount) > 0) return failure(400, 'No se puede anular una factura con cobros registrados.');
  invoice.status = 'VOID';
  voidEntry(ctx.state, invoice.journalEntryId);
  for (const line of invoice.lines ?? []) {
    if (line.productId && line.warehouseId) addStock(ctx.state, line.productId, line.warehouseId, line.quantity, 0);
  }
  audit(ctx.state, ctx.user, { module: 'billing', action: 'VOID', entity: 'Invoice', entityId: invoice.id });
  save(ctx.state);
  return json(invoiceView(ctx.state, invoice));
});

get('/billing/customers', (ctx) => {
  const search = (ctx.query.get('search') ?? '').trim().toLowerCase();
  const rows = ctx.state.customers
    .filter((customer) => !search || `${customer.code} ${customer.name} ${customer.taxId ?? ''}`.toLowerCase().includes(search))
    .map((customer): Row => ({
      ...customer,
      _count: { invoices: ctx.state.invoices.filter((invoice) => invoice.customerId === customer.id).length },
    }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'));
  return json(rows);
});

post('/billing/customers', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  if (!String(body.name ?? '').trim()) return failure(400, 'El nombre del cliente es obligatorio.');
  const customer: Row = {
    id: uid('cli'),
    code: body.code || docNumber(ctx.state, 'CLI', todayISO()),
    name: body.name,
    taxId: body.taxId || null,
    email: body.email || null,
    phone: body.phone || null,
    address: body.address || null,
    creditLimit: num(body.creditLimit),
    active: body.active ?? true,
    createdAt: new Date().toISOString(),
  };
  ctx.state.customers.push(customer);
  audit(ctx.state, ctx.user, { module: 'billing', action: 'CREATE', entity: 'Customer', entityId: customer.id });
  save(ctx.state);
  return json({ ...customer, _count: { invoices: 0 } }, 201);
});

put('/billing/customers/:id', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const customer = ctx.state.customers.find((item) => item.id === ctx.params[0]);
  if (!customer) return failure(404, 'Cliente no encontrado.');
  const body = ctx.body ?? {};
  Object.assign(customer, {
    code: body.code ?? customer.code,
    name: body.name ?? customer.name,
    taxId: body.taxId ?? customer.taxId,
    email: body.email ?? customer.email,
    phone: body.phone ?? customer.phone,
    address: body.address ?? customer.address,
    creditLimit: body.creditLimit === undefined ? customer.creditLimit : num(body.creditLimit),
    active: body.active ?? customer.active,
  });
  audit(ctx.state, ctx.user, { module: 'billing', action: 'UPDATE', entity: 'Customer', entityId: customer.id });
  save(ctx.state);
  return json({ ...customer, _count: { invoices: ctx.state.invoices.filter((invoice) => invoice.customerId === customer.id).length } });
});

del('/billing/customers/:id', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const index = ctx.state.customers.findIndex((item) => item.id === ctx.params[0]);
  if (index < 0) return failure(404, 'Cliente no encontrado.');
  const customer = ctx.state.customers[index];
  const hasDocuments = ctx.state.invoices.some((invoice) => invoice.customerId === customer.id);
  if (hasDocuments) {
    customer.active = false;
  } else {
    ctx.state.customers.splice(index, 1);
  }
  audit(ctx.state, ctx.user, { module: 'billing', action: hasDocuments ? 'DEACTIVATE' : 'DELETE', entity: 'Customer', entityId: customer.id });
  save(ctx.state);
  return json({ message: hasDocuments ? 'El cliente fue desactivado porque tiene documentos.' : 'Cliente eliminado.' });
});

get('/billing/notes', (ctx) => {
  const rows = [...ctx.state.creditNotes]
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .map((note) => {
      const invoice = ctx.state.invoices.find((item) => item.id === note.invoiceId);
      return {
        ...note,
        invoice: invoice
          ? {
              number: invoice.number,
              customer: (() => {
                const customer = ctx.state.customers.find((item) => item.id === invoice.customerId);
                return customer ? { name: customer.name } : null;
              })(),
            }
          : null,
      };
    });
  return json(rows);
});

post('/billing/notes', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  const invoice = ctx.state.invoices.find((item) => item.id === body.invoiceId);
  if (!invoice) return failure(400, 'Seleccione una factura válida.');
  const amount = money(num(body.amount));
  if (amount <= 0) return failure(400, 'El importe de la nota debe ser mayor que cero.');
  if (String(body.reason ?? '').trim().length < 3) return failure(400, 'Indique el motivo de la nota.');
  const type = body.type === 'DEBIT' ? 'DEBIT' : 'CREDIT';
  const date = dateOnly(body.date);
  const note: Row = {
    id: uid('not'),
    number: docNumber(ctx.state, type === 'CREDIT' ? 'NCR' : 'NDB', date),
    type,
    invoiceId: invoice.id,
    date,
    amount,
    reason: body.reason,
    status: 'ISSUED',
    journalEntryId: null,
    createdAt: new Date().toISOString(),
  };
  if (type === 'CREDIT') {
    if (amount > invoiceBalance(invoice) + 0.01) return failure(400, 'El importe supera el saldo pendiente de la factura.');
    invoice.creditAmount = money(num(invoice.creditAmount) + amount);
  } else {
    invoice.total = money(num(invoice.total) + amount);
  }
  syncInvoiceStatus(invoice);
  const entry = createEntry(ctx.state, ctx.user, {
    date,
    description: `${type === 'CREDIT' ? 'Nota de crédito' : 'Nota de débito'} ${note.number} · ${invoice.number}`,
    reference: note.number,
    type: 'INCOME',
    sourceModule: 'billing',
    sourceId: note.id,
    lines:
      type === 'CREDIT'
        ? [
            { accountCode: invoice.type === 'SERVICE' ? '4110' : '4100', debit: amount },
            { accountCode: '1200', credit: amount },
          ]
        : [
            { accountCode: '1200', debit: amount },
            { accountCode: invoice.type === 'SERVICE' ? '4110' : '4100', credit: amount },
          ],
  });
  note.journalEntryId = entry?.id ?? null;
  ctx.state.creditNotes.push(note);
  audit(ctx.state, ctx.user, { module: 'billing', action: 'CREATE', entity: 'CreditNote', entityId: note.id, detail: { number: note.number } });
  save(ctx.state);
  return json(note, 201);
});

post('/billing/notes/:id/void', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const note = ctx.state.creditNotes.find((item) => item.id === ctx.params[0]);
  if (!note) return failure(404, 'Nota no encontrada.');
  if (note.status === 'VOID') return failure(400, 'La nota ya está anulada.');
  const invoice = ctx.state.invoices.find((item) => item.id === note.invoiceId);
  if (invoice) {
    if (note.type === 'CREDIT') invoice.creditAmount = money(Math.max(0, num(invoice.creditAmount) - num(note.amount)));
    else invoice.total = money(Math.max(0, num(invoice.total) - num(note.amount)));
    syncInvoiceStatus(invoice);
  }
  note.status = 'VOID';
  voidEntry(ctx.state, note.journalEntryId);
  audit(ctx.state, ctx.user, { module: 'billing', action: 'VOID', entity: 'CreditNote', entityId: note.id });
  save(ctx.state);
  return json(note);
});

// ── Finanzas ──────────────────────────────────────────────────
const receiptView = (state: DemoState, receipt: Row): Row => {
  const invoice = state.invoices.find((item) => item.id === receipt.invoiceId) ?? null;
  return {
    ...receipt,
    customer: customerRef(state, receipt.customerId),
    invoice: invoice
      ? {
          id: invoice.id,
          number: invoice.number,
          total: invoice.total,
          paidAmount: invoice.paidAmount,
          creditAmount: invoice.creditAmount,
          status: invoice.status,
        }
      : null,
    bankAccount: bankRef(state, receipt.bankAccountId),
  };
};

const paymentView = (state: DemoState, payment: Row): Row => ({
  ...payment,
  bankAccount: bankRef(state, payment.bankAccountId),
  debitAccount: accountRef(state, payment.debitAccountId),
});

get('/finance/bank-accounts', (ctx) =>
  json(
    [...ctx.state.bankAccounts]
      .map((bank): Row => ({
        ...bank,
        account: accountRef(ctx.state, bank.accountId),
        _count: {
          receipts: ctx.state.receipts.filter((item) => item.bankAccountId === bank.id).length,
          payments: ctx.state.payments.filter((item) => item.bankAccountId === bank.id).length,
          loans: ctx.state.loans.filter((item) => item.bankAccountId === bank.id).length,
        },
      }))
      .sort((a, b) => String(a.code).localeCompare(String(b.code))),
  ),
);

post('/finance/bank-accounts', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  if (!String(body.name ?? '').trim()) return failure(400, 'El nombre de la cuenta es obligatorio.');
  const bank: Row = {
    id: uid('bnk'),
    code: body.code || docNumber(ctx.state, 'CTA', todayISO()),
    name: body.name,
    type: body.type === 'CASH' ? 'CASH' : 'BANK',
    bankName: body.bankName || null,
    accountNumber: body.accountNumber || null,
    currency: body.currency || 'CUP',
    openingBalance: money(num(body.openingBalance)),
    currentBalance: money(num(body.openingBalance)),
    accountId: body.accountId || null,
    active: true,
    createdAt: new Date().toISOString(),
  };
  ctx.state.bankAccounts.push(bank);
  audit(ctx.state, ctx.user, { module: 'finance', action: 'CREATE', entity: 'BankAccount', entityId: bank.id });
  save(ctx.state);
  return json({ ...bank, account: accountRef(ctx.state, bank.accountId) }, 201);
});

put('/finance/bank-accounts/:id', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const bank = ctx.state.bankAccounts.find((item) => item.id === ctx.params[0]);
  if (!bank) return failure(404, 'Cuenta bancaria no encontrada.');
  const body = ctx.body ?? {};
  Object.assign(bank, {
    name: body.name ?? bank.name,
    type: body.type ?? bank.type,
    bankName: body.bankName ?? bank.bankName,
    accountNumber: body.accountNumber ?? bank.accountNumber,
    currency: body.currency ?? bank.currency,
    accountId: body.accountId ?? bank.accountId,
    active: body.active ?? bank.active,
  });
  audit(ctx.state, ctx.user, { module: 'finance', action: 'UPDATE', entity: 'BankAccount', entityId: bank.id });
  save(ctx.state);
  return json({ ...bank, account: accountRef(ctx.state, bank.accountId) });
});

del('/finance/bank-accounts/:id', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const index = ctx.state.bankAccounts.findIndex((item) => item.id === ctx.params[0]);
  if (index < 0) return failure(404, 'Cuenta bancaria no encontrada.');
  const bank = ctx.state.bankAccounts[index];
  const used =
    ctx.state.receipts.some((item) => item.bankAccountId === bank.id) ||
    ctx.state.payments.some((item) => item.bankAccountId === bank.id) ||
    ctx.state.loans.some((item) => item.bankAccountId === bank.id);
  if (used) return failure(409, 'La cuenta tiene movimientos asociados. Desactívela en lugar de eliminarla.');
  ctx.state.bankAccounts.splice(index, 1);
  audit(ctx.state, ctx.user, { module: 'finance', action: 'DELETE', entity: 'BankAccount', entityId: bank.id });
  save(ctx.state);
  return json({ message: 'Cuenta bancaria eliminada.' });
});

get('/finance/receipts', (ctx) => {
  const search = (ctx.query.get('search') ?? '').trim().toLowerCase();
  const bankAccountId = ctx.query.get('bankAccountId');
  const from = ctx.query.get('from');
  const to = ctx.query.get('to');
  const rows = sortByDateDesc(
    ctx.state.receipts.filter((receipt) => {
      if (bankAccountId && receipt.bankAccountId !== bankAccountId) return false;
      if (!inRange(receipt.date, from, to)) return false;
      const customer = ctx.state.customers.find((item) => item.id === receipt.customerId);
      if (search && !`${receipt.number} ${customer?.name ?? ''} ${receipt.reference ?? ''}`.toLowerCase().includes(search)) return false;
      return true;
    }),
  ).map((receipt) => receiptView(ctx.state, receipt));
  return json(rows);
});

post('/finance/receipts', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  const invoice = body.invoiceId ? ctx.state.invoices.find((item) => item.id === body.invoiceId) : null;
  const bank = ctx.state.bankAccounts.find((item) => item.id === body.bankAccountId);
  if (!bank) return failure(400, 'Seleccione la cuenta donde se deposita el cobro.');
  const amount = money(num(body.amount));
  if (amount <= 0) return failure(400, 'El importe del cobro debe ser mayor que cero.');
  const customerId = invoice?.customerId ?? body.customerId;
  const customer = ctx.state.customers.find((item) => item.id === customerId);
  if (!customer) return failure(400, 'Seleccione el cliente del cobro.');
  if (invoice) {
    if (invoice.status === 'VOID') return failure(400, 'La factura está anulada.');
    if (amount > invoiceBalance(invoice) + 0.01) return failure(400, 'El importe supera el saldo pendiente de la factura.');
  }
  const date = dateOnly(body.date);
  const receipt: Row = {
    id: uid('rec'),
    number: docNumber(ctx.state, 'REC', date),
    date,
    customerId: customer.id,
    invoiceId: invoice?.id ?? null,
    amount,
    method: body.method || 'TRANSFER',
    bankAccountId: bank.id,
    reference: body.reference || null,
    status: 'ISSUED',
    reconciled: false,
    journalEntryId: null,
    createdAt: new Date().toISOString(),
  };
  bank.currentBalance = money(num(bank.currentBalance) + amount);
  if (invoice) {
    invoice.paidAmount = money(num(invoice.paidAmount) + amount);
    syncInvoiceStatus(invoice);
  }
  const debitCode = bank.account ? String(bank.account.code) : bank.type === 'CASH' ? '1100' : '1110';
  const entry = createEntry(ctx.state, ctx.user, {
    date,
    description: `Cobro ${receipt.number} · ${customer.name}`,
    reference: receipt.number,
    type: 'RECEIPT',
    sourceModule: 'finance',
    sourceId: receipt.id,
    lines: [
      { accountCode: debitCode, debit: amount },
      { accountCode: '1200', credit: amount },
    ],
  });
  receipt.journalEntryId = entry?.id ?? null;
  ctx.state.receipts.push(receipt);
  audit(ctx.state, ctx.user, { module: 'finance', action: 'CREATE', entity: 'Receipt', entityId: receipt.id, detail: { number: receipt.number } });
  save(ctx.state);
  return json(receiptView(ctx.state, receipt), 201);
});

post('/finance/receipts/:id/reconcile', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const receipt = ctx.state.receipts.find((item) => item.id === ctx.params[0]);
  if (!receipt) return failure(404, 'Cobro no encontrado.');
  if (receipt.status === 'VOID') return failure(400, 'El cobro está anulado.');
  receipt.reconciled = !receipt.reconciled;
  audit(ctx.state, ctx.user, { module: 'finance', action: 'RECONCILE', entity: 'Receipt', entityId: receipt.id });
  save(ctx.state);
  return json(receiptView(ctx.state, receipt));
});

post('/finance/receipts/:id/void', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const receipt = ctx.state.receipts.find((item) => item.id === ctx.params[0]);
  if (!receipt) return failure(404, 'Cobro no encontrado.');
  if (receipt.status === 'VOID') return failure(400, 'El cobro ya está anulado.');
  if (receipt.reconciled) return failure(400, 'Desconcilie el cobro antes de anularlo.');
  const bank = ctx.state.bankAccounts.find((item) => item.id === receipt.bankAccountId);
  if (bank) bank.currentBalance = money(num(bank.currentBalance) - num(receipt.amount));
  const invoice = ctx.state.invoices.find((item) => item.id === receipt.invoiceId);
  if (invoice) {
    invoice.paidAmount = money(Math.max(0, num(invoice.paidAmount) - num(receipt.amount)));
    syncInvoiceStatus(invoice);
  }
  receipt.status = 'VOID';
  voidEntry(ctx.state, receipt.journalEntryId);
  audit(ctx.state, ctx.user, { module: 'finance', action: 'VOID', entity: 'Receipt', entityId: receipt.id });
  save(ctx.state);
  return json(receiptView(ctx.state, receipt));
});

get('/finance/payments', (ctx) => {
  const search = (ctx.query.get('search') ?? '').trim().toLowerCase();
  const from = ctx.query.get('from');
  const to = ctx.query.get('to');
  const rows = sortByDateDesc(
    ctx.state.payments.filter((payment) => {
      if (!inRange(payment.date, from, to)) return false;
      if (search && !`${payment.number} ${payment.beneficiary} ${payment.concept} ${payment.reference ?? ''}`.toLowerCase().includes(search)) return false;
      return true;
    }),
  ).map((payment) => paymentView(ctx.state, payment));
  return json(rows);
});

post('/finance/payments', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  const bank = ctx.state.bankAccounts.find((item) => item.id === body.bankAccountId);
  if (!bank) return failure(400, 'Seleccione la cuenta de origen del pago.');
  const debitAccount = body.debitAccountId ? ctx.state.accounts.find((item) => item.id === body.debitAccountId) : null;
  if (!debitAccount) return failure(400, 'Seleccione la cuenta de gasto o pasivo a debitar.');
  const amount = money(num(body.amount));
  if (amount <= 0) return failure(400, 'El importe del pago debe ser mayor que cero.');
  if (!String(body.beneficiary ?? '').trim()) return failure(400, 'Indique el beneficiario del pago.');
  const date = dateOnly(body.date);
  const payment: Row = {
    id: uid('pay'),
    number: docNumber(ctx.state, 'PAG', date),
    date,
    beneficiary: body.beneficiary,
    concept: body.concept || null,
    amount,
    method: body.method || 'TRANSFER',
    bankAccountId: bank.id,
    debitAccountId: debitAccount.id,
    reference: body.reference || null,
    status: 'ISSUED',
    reconciled: false,
    journalEntryId: null,
    createdAt: new Date().toISOString(),
  };
  bank.currentBalance = money(num(bank.currentBalance) - amount);
  const creditCode = bank.account ? String(bank.account.code) : bank.type === 'CASH' ? '1100' : '1110';
  const entry = createEntry(ctx.state, ctx.user, {
    date,
    description: `Pago ${payment.number} · ${payment.beneficiary}`,
    reference: payment.number,
    type: 'PAYMENT',
    sourceModule: 'finance',
    sourceId: payment.id,
    lines: [
      { accountId: debitAccount.id, debit: amount },
      { accountCode: creditCode, credit: amount },
    ],
  });
  payment.journalEntryId = entry?.id ?? null;
  ctx.state.payments.push(payment);
  audit(ctx.state, ctx.user, { module: 'finance', action: 'CREATE', entity: 'Payment', entityId: payment.id, detail: { number: payment.number } });
  save(ctx.state);
  return json(paymentView(ctx.state, payment), 201);
});

post('/finance/payments/:id/reconcile', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const payment = ctx.state.payments.find((item) => item.id === ctx.params[0]);
  if (!payment) return failure(404, 'Pago no encontrado.');
  if (payment.status === 'VOID') return failure(400, 'El pago está anulado.');
  payment.reconciled = !payment.reconciled;
  audit(ctx.state, ctx.user, { module: 'finance', action: 'RECONCILE', entity: 'Payment', entityId: payment.id });
  save(ctx.state);
  return json(paymentView(ctx.state, payment));
});

post('/finance/payments/:id/void', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const payment = ctx.state.payments.find((item) => item.id === ctx.params[0]);
  if (!payment) return failure(404, 'Pago no encontrado.');
  if (payment.status === 'VOID') return failure(400, 'El pago ya está anulado.');
  if (payment.reconciled) return failure(400, 'Desconcilie el pago antes de anularlo.');
  const bank = ctx.state.bankAccounts.find((item) => item.id === payment.bankAccountId);
  if (bank) bank.currentBalance = money(num(bank.currentBalance) + num(payment.amount));
  payment.status = 'VOID';
  voidEntry(ctx.state, payment.journalEntryId);
  audit(ctx.state, ctx.user, { module: 'finance', action: 'VOID', entity: 'Payment', entityId: payment.id });
  save(ctx.state);
  return json(paymentView(ctx.state, payment));
});

get('/finance/reconciliation', (ctx) => {
  const bank = ctx.state.bankAccounts.find((item) => item.id === ctx.query.get('bankAccountId'));
  if (!bank) return failure(400, 'Seleccione una cuenta bancaria.');
  const from = ctx.query.get('from') || null;
  const to = ctx.query.get('to') || null;
  const statementRaw = ctx.query.get('statementBalance');
  const statementBalance = statementRaw === null || statementRaw === '' ? null : money(num(statementRaw));
  const receipts = ctx.state.receipts.filter((item) => item.bankAccountId === bank.id && item.status !== 'VOID' && inRange(item.date, from, to));
  const payments = ctx.state.payments.filter((item) => item.bankAccountId === bank.id && item.status !== 'VOID' && inRange(item.date, from, to));
  const transactions: Row[] = [
    ...receipts.map((item) => ({
      id: item.id,
      kind: 'RECEIPT',
      date: item.date,
      number: item.number,
      description: customerRef(ctx.state, item.customerId)?.name ?? 'Cobro',
      amount: money(num(item.amount)),
      reconciled: Boolean(item.reconciled),
    })),
    ...payments.map((item) => ({
      id: item.id,
      kind: 'PAYMENT',
      date: item.date,
      number: item.number,
      description: item.beneficiary,
      amount: money(-num(item.amount)),
      reconciled: Boolean(item.reconciled),
    })),
  ].sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.number).localeCompare(String(b.number)));
  const bookBalance = money(num(bank.currentBalance));
  return json({
    bankAccount: { id: bank.id, name: bank.name, code: bank.code },
    from,
    to,
    bookBalance,
    statementBalance,
    difference: statementBalance === null ? null : money(statementBalance - bookBalance),
    unreconciledReceipts: money(receipts.filter((item) => !item.reconciled).reduce((acc, item) => acc + num(item.amount), 0)),
    unreconciledPayments: money(payments.filter((item) => !item.reconciled).reduce((acc, item) => acc + num(item.amount), 0)),
    transactions,
  });
});

const loanView = (state: DemoState, loan: Row): Row => ({
  ...loan,
  bankAccount: bankRef(state, loan.bankAccountId),
});

get('/finance/loans', (ctx) => json([...ctx.state.loans].map((loan) => loanView(ctx.state, loan))));

post('/finance/loans', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  const principal = money(num(body.principal));
  const termMonths = Math.max(1, Math.round(num(body.termMonths)));
  const annualRate = num(body.annualRate);
  if (principal <= 0) return failure(400, 'El monto del préstamo debe ser mayor que cero.');
  const bank = ctx.state.bankAccounts.find((item) => item.id === body.bankAccountId);
  if (!bank) return failure(400, 'Seleccione la cuenta bancaria del préstamo.');
  const monthlyRate = annualRate / 100 / 12;
  const quota =
    monthlyRate > 0
      ? money((principal * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -termMonths)))
      : money(principal / termMonths);
  const start = new Date(dateOnly(body.startDate));
  let balance = principal;
  const installments: Row[] = [];
  for (let index = 1; index <= termMonths; index += 1) {
    const interest = money(balance * monthlyRate);
    const principalPart = index === termMonths ? money(balance) : money(quota - interest);
    balance = money(balance - principalPart);
    const due = new Date(start);
    due.setMonth(due.getMonth() + index);
    installments.push({
      id: uid('cuo'),
      number: index,
      dueDate: due.toISOString().slice(0, 10),
      principal: principalPart,
      interest,
      total: money(principalPart + interest),
      balance: Math.max(0, balance),
      paid: false,
      paidAt: null,
    });
  }
  const loan: Row = {
    id: uid('pre'),
    code: docNumber(ctx.state, 'PRE', body.startDate),
    lender: body.lender,
    principal,
    annualRate,
    termMonths,
    startDate: dateOnly(body.startDate),
    bankAccountId: bank.id,
    notes: body.notes || null,
    status: 'ACTIVE',
    installments,
    createdAt: new Date().toISOString(),
  };
  ctx.state.loans.push(loan);
  audit(ctx.state, ctx.user, { module: 'finance', action: 'CREATE', entity: 'Loan', entityId: loan.id, detail: { code: loan.code } });
  save(ctx.state);
  return json(loanView(ctx.state, loan), 201);
});

post('/finance/loans/:loanId/installments/:installmentId/pay', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const loan = ctx.state.loans.find((item) => item.id === ctx.params[0]);
  if (!loan) return failure(404, 'Préstamo no encontrado.');
  const installment = (loan.installments ?? []).find((item: Row) => item.id === ctx.params[1]);
  if (!installment) return failure(404, 'Cuota no encontrada.');
  if (installment.paid) return failure(400, 'La cuota ya está pagada.');
  const bank = ctx.state.bankAccounts.find((item) => item.id === loan.bankAccountId);
  if (bank) bank.currentBalance = money(num(bank.currentBalance) - num(installment.total));
  installment.paid = true;
  installment.paidAt = new Date().toISOString();
  if ((loan.installments ?? []).every((item: Row) => item.paid)) loan.status = 'PAID';
  createEntry(ctx.state, ctx.user, {
    date: installment.paidAt,
    description: `Pago cuota ${installment.number} · ${loan.code}`,
    reference: loan.code,
    type: 'PAYMENT',
    sourceModule: 'finance',
    sourceId: loan.id,
    lines: [
      { accountCode: '2200', debit: installment.principal },
      { accountCode: '6140', debit: installment.interest },
      { accountCode: bank?.account ? String(bank.account.code) : '1110', credit: installment.total },
    ],
  });
  audit(ctx.state, ctx.user, { module: 'finance', action: 'PAY', entity: 'Loan', entityId: loan.id, detail: { installment: installment.number } });
  save(ctx.state);
  return json(loanView(ctx.state, loan));
});

// ── Inventarios ──────────────────────────────────────────────
const addStock = (
  state: DemoState,
  productId: string,
  warehouseId: string,
  delta: number,
  unitCost: number,
): void => {
  let row = state.inventoryStock.find((item) => item.productId === productId && item.warehouseId === warehouseId);
  if (!row) {
    if (delta <= 0) return;
    row = { id: uid('stk'), productId, warehouseId, quantity: 0, averageCost: money(unitCost) };
    state.inventoryStock.push(row);
  }
  const current = num(row.quantity);
  if (delta > 0) {
    const next = money(current + delta);
    row.averageCost = next > 0 ? money((current * num(row.averageCost) + delta * unitCost) / next) : money(unitCost);
    row.quantity = next;
  } else {
    row.quantity = Math.max(0, money(current + delta));
  }
  if (num(row.quantity) <= 0.0001) {
    state.inventoryStock = state.inventoryStock.filter((item) => item !== row);
  }
};

const stockOf = (state: DemoState, productId: string): number =>
  money(
    state.inventoryStock
      .filter((item) => item.productId === productId)
      .reduce((acc, item) => acc + num(item.quantity), 0),
  );

const stockInWarehouse = (state: DemoState, productId: string, warehouseId: string): number =>
  num(
    state.inventoryStock.find((item) => item.productId === productId && item.warehouseId === warehouseId)
      ?.quantity,
  );

const movementView = (state: DemoState, movement: Row): Row => ({
  ...movement,
  product: productRef(state, movement.productId),
  warehouse: warehouseRef(state, movement.warehouseId),
});

get('/inventory/warehouses', (ctx) =>
  json(
    [...ctx.state.warehouses]
      .map((warehouse): Row => ({
        ...warehouse,
        _count: {
          stocks: ctx.state.inventoryStock.filter((item) => item.warehouseId === warehouse.id).length,
          movements: ctx.state.inventoryMovements.filter((item) => item.warehouseId === warehouse.id).length,
        },
      }))
      .sort((a, b) => String(a.code).localeCompare(String(b.code))),
  ),
);

post('/inventory/warehouses', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  if (String(body.name ?? '').trim().length < 2) return failure(400, 'El nombre del almacén es obligatorio.');
  const warehouse: Row = {
    id: uid('alm'),
    code: body.code || docNumber(ctx.state, 'ALM', todayISO()),
    name: body.name,
    location: body.location || null,
    active: true,
    createdAt: new Date().toISOString(),
  };
  ctx.state.warehouses.push(warehouse);
  audit(ctx.state, ctx.user, { module: 'inventory', action: 'CREATE', entity: 'Warehouse', entityId: warehouse.id });
  save(ctx.state);
  return json({ ...warehouse, _count: { stocks: 0, movements: 0 } }, 201);
});

put('/inventory/warehouses/:id', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const warehouse = ctx.state.warehouses.find((item) => item.id === ctx.params[0]);
  if (!warehouse) return failure(404, 'Almacén no encontrado.');
  const body = ctx.body ?? {};
  Object.assign(warehouse, {
    code: body.code || warehouse.code,
    name: body.name ?? warehouse.name,
    location: body.location ?? warehouse.location,
    active: body.active ?? warehouse.active,
  });
  audit(ctx.state, ctx.user, { module: 'inventory', action: 'UPDATE', entity: 'Warehouse', entityId: warehouse.id });
  save(ctx.state);
  return json(warehouse);
});

del('/inventory/warehouses/:id', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const index = ctx.state.warehouses.findIndex((item) => item.id === ctx.params[0]);
  if (index < 0) return failure(404, 'Almacén no encontrado.');
  const warehouse = ctx.state.warehouses[index];
  const used =
    ctx.state.inventoryStock.some((item) => item.warehouseId === warehouse.id) ||
    ctx.state.inventoryMovements.some((item) => item.warehouseId === warehouse.id);
  if (used) return failure(409, 'El almacén tiene existencias o movimientos. Desactívelo en lugar de eliminarlo.');
  ctx.state.warehouses.splice(index, 1);
  audit(ctx.state, ctx.user, { module: 'inventory', action: 'DELETE', entity: 'Warehouse', entityId: warehouse.id });
  save(ctx.state);
  return json({ message: 'Almacén eliminado.' });
});

get('/inventory/products', (ctx) => {
  const search = (ctx.query.get('search') ?? '').trim().toLowerCase();
  const rows = [...ctx.state.products]
    .filter((product) => !search || `${product.code} ${product.name}`.toLowerCase().includes(search))
    .map((product): Row => ({
      ...product,
      totalStock: stockOf(ctx.state, product.id),
      stockValue: money(
        ctx.state.inventoryStock
          .filter((item) => item.productId === product.id)
          .reduce((acc, item) => acc + num(item.quantity) * num(item.averageCost), 0),
      ),
    }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'));
  return json(rows);
});

post('/inventory/products', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  if (String(body.name ?? '').trim().length < 2) return failure(400, 'El nombre del producto es obligatorio.');
  const product: Row = {
    id: uid('prd'),
    code: body.code || docNumber(ctx.state, 'PRD', todayISO()),
    name: body.name,
    type: body.type === 'SERVICE' ? 'SERVICE' : 'PRODUCT',
    category: body.category || null,
    techSpecs: body.techSpecs || null,
    unit: body.unit || 'UND',
    price: money(num(body.price)),
    cost: money(num(body.cost)),
    taxRate: num(body.taxRate) || 16,
    minStock: num(body.minStock),
    valuation: body.valuation || 'AVERAGE',
    active: true,
    createdAt: new Date().toISOString(),
  };
  ctx.state.products.push(product);
  audit(ctx.state, ctx.user, { module: 'inventory', action: 'CREATE', entity: 'Product', entityId: product.id });
  save(ctx.state);
  return json({ ...product, totalStock: 0, stockValue: 0 }, 201);
});

put('/inventory/products/:id', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const product = ctx.state.products.find((item) => item.id === ctx.params[0]);
  if (!product) return failure(404, 'Producto no encontrado.');
  const body = ctx.body ?? {};
  Object.assign(product, {
    code: body.code || product.code,
    name: body.name ?? product.name,
    type: body.type ?? product.type,
    category: body.category ?? product.category,
    techSpecs: body.techSpecs ?? product.techSpecs,
    unit: body.unit ?? product.unit,
    price: body.price === undefined ? product.price : money(num(body.price)),
    cost: body.cost === undefined ? product.cost : money(num(body.cost)),
    taxRate: body.taxRate === undefined ? product.taxRate : num(body.taxRate),
    minStock: body.minStock === undefined ? product.minStock : num(body.minStock),
    valuation: body.valuation ?? product.valuation,
    active: body.active ?? product.active,
  });
  audit(ctx.state, ctx.user, { module: 'inventory', action: 'UPDATE', entity: 'Product', entityId: product.id });
  save(ctx.state);
  return json({ ...product, totalStock: stockOf(ctx.state, product.id) });
});

del('/inventory/products/:id', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const index = ctx.state.products.findIndex((item) => item.id === ctx.params[0]);
  if (index < 0) return failure(404, 'Producto no encontrado.');
  const product = ctx.state.products[index];
  const used =
    ctx.state.inventoryStock.some((item) => item.productId === product.id) ||
    ctx.state.inventoryMovements.some((item) => item.productId === product.id) ||
    ctx.state.invoices.some((invoice) => (invoice.lines ?? []).some((line: Row) => line.productId === product.id)) ||
    ctx.state.productionCosts.some((cost) => cost.productId === product.id);
  if (used) {
    product.active = false;
  } else {
    ctx.state.products.splice(index, 1);
  }
  audit(ctx.state, ctx.user, { module: 'inventory', action: used ? 'DEACTIVATE' : 'DELETE', entity: 'Product', entityId: product.id });
  save(ctx.state);
  return json({ message: used ? 'El producto tiene movimientos; fue desactivado.' : 'Producto eliminado.' });
});

get('/inventory/movements', (ctx) => {
  const type = ctx.query.get('type');
  const warehouseId = ctx.query.get('warehouseId');
  const productId = ctx.query.get('productId');
  const from = ctx.query.get('from');
  const to = ctx.query.get('to');
  const rows = sortByDateDesc(
    ctx.state.inventoryMovements.filter((movement) => {
      if (type && movement.type !== type) return false;
      if (warehouseId && movement.warehouseId !== warehouseId) return false;
      if (productId && movement.productId !== productId) return false;
      return inRange(movement.date, from, to);
    }),
  )
    .slice(0, 300)
    .map((movement) => movementView(ctx.state, movement));
  return json(rows);
});

post('/inventory/movements', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  const product = ctx.state.products.find((item) => item.id === body.productId);
  if (!product) return failure(400, 'El producto no existe.');
  const warehouse = ctx.state.warehouses.find((item) => item.id === body.warehouseId);
  if (!warehouse) return failure(400, 'El almacén no existe.');
  const quantity = num(body.quantity);
  if (quantity <= 0) return failure(400, 'La cantidad debe ser mayor que cero.');
  const date = dateOnly(body.date);
  const isAdjustment = body.type === 'ADJUSTMENT';
  const direction = isAdjustment ? body.direction ?? 'IN' : body.type === 'IN' ? 'IN' : 'OUT';
  const unitCost = money(body.unitCost ?? product.cost);
  if (direction === 'OUT' && stockOf(ctx.state, product.id) < quantity) {
    return failure(400, `No hay existencias suficientes de ${product.name}.`);
  }
  addStock(ctx.state, product.id, warehouse.id, direction === 'IN' ? quantity : -quantity, unitCost);
  const totalCost = money(quantity * unitCost);
  const movement: Row = {
    id: uid('mov'),
    number: docNumber(ctx.state, 'MOV', date),
    date,
    type: isAdjustment ? 'ADJUSTMENT' : direction,
    productId: product.id,
    warehouseId: warehouse.id,
    quantity,
    unitCost,
    totalCost,
    reference: body.reference || null,
    description: body.description || null,
    journalEntryId: null,
    createdAt: new Date().toISOString(),
  };
  const counterpart = body.counterpartAccountId
    ? ctx.state.accounts.find((item) => item.id === body.counterpartAccountId)
    : null;
  if (body.postEntry !== false && totalCost > 0) {
    const entry = createEntry(ctx.state, ctx.user, {
      date,
      description: `${isAdjustment ? 'Ajuste' : direction === 'IN' ? 'Entrada' : 'Salida'} de inventario ${movement.number} · ${product.name}`,
      reference: movement.number,
      type: 'INVENTORY',
      sourceModule: 'inventory',
      sourceId: movement.id,
      lines:
        direction === 'IN'
          ? [
              { accountCode: '1300', debit: totalCost },
              { accountId: counterpart?.id, accountCode: counterpart ? undefined : '2100', credit: totalCost },
            ]
          : [
              { accountId: counterpart?.id, accountCode: counterpart ? undefined : '5100', debit: totalCost },
              { accountCode: '1300', credit: totalCost },
            ],
    });
    movement.journalEntryId = entry?.id ?? null;
  }
  ctx.state.inventoryMovements.push(movement);
  audit(ctx.state, ctx.user, {
    module: 'inventory',
    action: 'CREATE',
    entity: 'InventoryMovement',
    entityId: movement.id,
    detail: { number: movement.number, type: movement.type, quantity },
  });
  save(ctx.state);
  return json(movementView(ctx.state, movement), 201);
});

get('/inventory/stock', (ctx) => {
  const warehouseId = ctx.query.get('warehouseId');
  const search = (ctx.query.get('search') ?? '').trim().toLowerCase();
  const rows = ctx.state.inventoryStock
    .filter((row) => !warehouseId || row.warehouseId === warehouseId)
    .map((row) => {
      const product = ctx.state.products.find((item) => item.id === row.productId);
      const warehouse = ctx.state.warehouses.find((item) => item.id === row.warehouseId);
      return {
        ...row,
        product: product ?? null,
        warehouse: warehouse ?? null,
        value: money(num(row.quantity) * num(row.averageCost)),
        low: product ? num(row.quantity) <= num(product.minStock) : false,
      };
    })
    .filter((row) => row.product && (!search || `${row.product.code} ${row.product.name}`.toLowerCase().includes(search)))
    .sort((a, b) =>
      `${a.warehouse?.code} ${a.product?.name}`.localeCompare(`${b.warehouse?.code} ${b.product?.name}`, 'es'),
    );
  return json(rows);
});

get('/inventory/valuation', (ctx) => {
  const stocks = ctx.state.inventoryStock.map((row) => {
    const product = ctx.state.products.find((item) => item.id === row.productId);
    const warehouse = ctx.state.warehouses.find((item) => item.id === row.warehouseId);
    return { row, product, warehouse };
  });
  const byWarehouse = [...ctx.state.warehouses]
    .sort((a, b) => String(a.code).localeCompare(String(b.code)))
    .map((warehouse) => {
      const rows = stocks.filter((item) => item.warehouse?.id === warehouse.id);
      return {
        warehouseId: warehouse.id,
        code: warehouse.code,
        name: warehouse.name,
        items: rows.length,
        quantity: money(rows.reduce((acc, item) => acc + num(item.row.quantity), 0)),
        value: money(rows.reduce((acc, item) => acc + num(item.row.quantity) * num(item.row.averageCost), 0)),
      };
    });
  const products = stocks
    .filter((item) => item.product)
    .map((item) => ({
      productId: item.product!.id,
      code: item.product!.code,
      name: item.product!.name,
      valuation: item.product!.valuation,
      warehouse: item.warehouse?.name ?? '',
      quantity: num(item.row.quantity),
      averageCost: num(item.row.averageCost),
      value: money(num(item.row.quantity) * num(item.row.averageCost)),
    }));
  return json({
    total: money(products.reduce((acc, item) => acc + item.value, 0)),
    byWarehouse,
    products,
  });
});

get('/inventory/low-stock', (ctx) => {
  const rows = ctx.state.products
    .filter((product) => product.active && product.type === 'PRODUCT')
    .map((product) => {
      const stock = stockOf(ctx.state, product.id);
      return {
        id: product.id,
        code: product.code,
        name: product.name,
        unit: product.unit,
        minStock: num(product.minStock),
        stock,
        deficit: money(Math.max(0, num(product.minStock) - stock)),
      };
    })
    .filter((product) => product.stock <= product.minStock);
  return json(rows);
});

// ── Activos fijos ────────────────────────────────────────────
const assetView = (state: DemoState, asset: Row): Row => ({
  ...asset,
  costCenter: costCenterRef(state, asset.costCenterId),
  bookValue: money(num(asset.cost) - num(asset.accumulatedDepreciation)),
  monthlyDepreciation: money(
    asset.usefulLifeMonths > 0
      ? (num(asset.cost) - num(asset.residualValue)) / asset.usefulLifeMonths
      : 0,
  ),
});

get('/assets/assets', (ctx) => {
  const status = ctx.query.get('status');
  const category = ctx.query.get('category');
  const search = (ctx.query.get('search') ?? '').trim().toLowerCase();
  const rows = ctx.state.fixedAssets
    .filter((asset) => {
      if (status && asset.status !== status) return false;
      if (category && asset.category !== category) return false;
      if (search && !`${asset.code} ${asset.name}`.toLowerCase().includes(search)) return false;
      return true;
    })
    .map((asset): Row => ({
      ...assetView(ctx.state, asset),
      depreciations: [...(asset.depreciations ?? [])].sort((a: Row, b: Row) => String(b.period).localeCompare(String(a.period))).slice(0, 12),
    }))
    .sort((a, b) => String(a.code).localeCompare(String(b.code)));  return json(rows);
});

get('/assets/assets/depreciations', (ctx) => {
  const period = ctx.query.get('period');
  const from = ctx.query.get('from');
  const to = ctx.query.get('to');
  const rows = ctx.state.fixedAssets
    .flatMap((asset) =>
      (asset.depreciations ?? []).map((depreciation: Row) => ({
        ...depreciation,
        asset: { code: asset.code, name: asset.name, category: asset.category },
      })),
    )
    .filter((row) => (!period || row.period === period) && inRange(row.date, from, to))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(a.asset.code).localeCompare(String(b.asset.code)));
  return json(rows);
});

post('/assets/assets', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  if (String(body.name ?? '').trim().length < 2) return failure(400, 'El nombre del activo es obligatorio.');
  if (!String(body.category ?? '').trim()) return failure(400, 'La categoría es obligatoria.');
  const cost = money(num(body.cost));
  if (cost <= 0) return failure(400, 'El costo debe ser mayor que cero.');
  const residualValue = money(num(body.residualValue));
  if (residualValue >= cost) return failure(400, 'El valor residual debe ser menor que el costo del activo.');
  const acquisitionDate = dateOnly(body.acquisitionDate);
  const asset: Row = {
    id: uid('act'),
    code: body.code || docNumber(ctx.state, 'ACT', acquisitionDate),
    name: body.name,
    category: body.category,
    acquisitionDate,
    cost,
    residualValue,
    usefulLifeMonths: Math.max(1, Math.round(num(body.usefulLifeMonths))),
    accumulatedDepreciation: 0,
    costCenterId: body.costCenterId || null,
    status: 'ACTIVE',
    disposalDate: null,
    disposalProceeds: null,
    depreciations: [],
    createdAt: new Date().toISOString(),
  };
  ctx.state.fixedAssets.push(asset);
  createEntry(ctx.state, ctx.user, {
    date: acquisitionDate,
    description: `Alta de activo fijo ${asset.code} · ${asset.name}`,
    reference: asset.code,
    type: 'OTHER',
    sourceModule: 'assets',
    sourceId: asset.id,
    lines: [
      { accountCode: '1400', debit: cost },
      { accountCode: '1100', credit: cost },
    ],
  });
  audit(ctx.state, ctx.user, { module: 'assets', action: 'CREATE', entity: 'FixedAsset', entityId: asset.id, detail: { code: asset.code, cost } });
  save(ctx.state);
  return json(assetView(ctx.state, asset), 201);
});

put('/assets/assets/:id', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const asset = ctx.state.fixedAssets.find((item) => item.id === ctx.params[0]);
  if (!asset) return failure(404, 'Activo fijo no encontrado.');
  const body = ctx.body ?? {};
  Object.assign(asset, {
    code: body.code || asset.code,
    name: body.name ?? asset.name,
    category: body.category ?? asset.category,
    acquisitionDate: body.acquisitionDate ? dateOnly(body.acquisitionDate) : asset.acquisitionDate,
    cost: body.cost === undefined ? asset.cost : money(num(body.cost)),
    residualValue: body.residualValue === undefined ? asset.residualValue : money(num(body.residualValue)),
    usefulLifeMonths: body.usefulLifeMonths === undefined ? asset.usefulLifeMonths : Math.max(1, Math.round(num(body.usefulLifeMonths))),
    costCenterId: body.costCenterId ?? asset.costCenterId,
    status: body.status ?? asset.status,
  });
  audit(ctx.state, ctx.user, { module: 'assets', action: 'UPDATE', entity: 'FixedAsset', entityId: asset.id });
  save(ctx.state);
  return json(assetView(ctx.state, asset));
});

get('/assets/assets/:id', (ctx) => {
  const asset = ctx.state.fixedAssets.find((item) => item.id === ctx.params[0]);
  if (!asset) return failure(404, 'Activo fijo no encontrado.');
  return json({
    ...assetView(ctx.state, asset),
    depreciations: [...(asset.depreciations ?? [])].sort((a: Row, b: Row) => String(b.period).localeCompare(String(a.period))),
  });
});

post('/assets/assets/depreciate', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const period = String(ctx.body?.period ?? '');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return failure(400, 'Use el formato AAAA-MM.');
  const [year, month] = period.split('-').map(Number);
  const monthEnd = new Date(year, month, 0);
  const monthEndISO = `${period}-${String(monthEnd.getDate()).padStart(2, '0')}`;
  const pending = ctx.state.fixedAssets
    .filter((asset) => asset.status === 'ACTIVE' && new Date(dateOnly(asset.acquisitionDate)) <= monthEnd)
    .filter((asset) => !(asset.depreciations ?? []).some((item: Row) => item.period === period))
    .map((asset) => {
      const depreciable = money(num(asset.cost) - num(asset.residualValue));
      const monthly = money(depreciable / Math.max(1, num(asset.usefulLifeMonths)));
      const remaining = money(depreciable - num(asset.accumulatedDepreciation));
      return { asset, amount: money(Math.min(monthly, Math.max(0, remaining))) };
    })
    .filter((row) => row.amount > 0.009);
  if (!pending.length) {
    return json({ period, assets: 0, total: 0, message: 'No hay activos pendientes de depreciación en el período.' });
  }
  const total = money(pending.reduce((acc, row) => acc + row.amount, 0));
  const entry = createEntry(ctx.state, ctx.user, {
    date: monthEndISO,
    description: `Depreciación del período ${period}`,
    reference: period,
    type: 'DEPRECIATION',
    sourceModule: 'assets',
    sourceId: period,
    lines: [
      { accountCode: '6200', debit: total },
      { accountCode: '1420', credit: total },
    ],
  });
  for (const row of pending) {
    row.asset.depreciations = row.asset.depreciations ?? [];
    row.asset.depreciations.push({
      id: uid('dep'),
      period,
      date: monthEndISO,
      amount: row.amount,
      journalEntryId: entry?.id ?? null,
    });
    row.asset.accumulatedDepreciation = money(num(row.asset.accumulatedDepreciation) + row.amount);
  }
  audit(ctx.state, ctx.user, {
    module: 'assets',
    action: 'DEPRECIATE',
    entity: 'AssetDepreciation',
    entityId: entry?.id ?? period,
    detail: { period, assets: pending.length, total },
  });
  save(ctx.state);
  return json({
    period,
    assets: pending.length,
    total,
    message: `Se depreciaron ${pending.length} activos por ${total.toFixed(2)}.`,
  });
});

post('/assets/assets/:id/dispose', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const asset = ctx.state.fixedAssets.find((item) => item.id === ctx.params[0]);
  if (!asset) return failure(404, 'Activo fijo no encontrado.');
  if (asset.status === 'DISPOSED') return failure(400, 'El activo ya fue dado de baja.');
  const body = ctx.body ?? {};
  const date = dateOnly(body.date);
  const proceeds = money(num(body.proceeds));
  const bookValue = money(num(asset.cost) - num(asset.accumulatedDepreciation));
  const bank = ctx.state.bankAccounts.find((item) => item.id === body.bankAccountId);
  if (bank && proceeds > 0) bank.currentBalance = money(num(bank.currentBalance) + proceeds);
  createEntry(ctx.state, ctx.user, {
    date,
    description: `Baja de activo fijo ${asset.code} · ${asset.name}`,
    reference: asset.code,
    type: 'DISPOSAL',
    sourceModule: 'assets',
    sourceId: asset.id,
    lines: [
      { accountCode: '1420', debit: num(asset.accumulatedDepreciation) },
      ...(proceeds > 0 ? [{ accountCode: bank?.account ? String(bank.account.code) : '1100', debit: proceeds }] : []),
      ...(bookValue > proceeds ? [{ accountCode: '6900', debit: money(bookValue - proceeds) }] : []),
      { accountCode: '1400', credit: num(asset.cost) },
      ...(proceeds > bookValue ? [{ accountCode: '4900', credit: money(proceeds - bookValue) }] : []),
    ],
  });
  asset.status = 'DISPOSED';
  asset.disposalDate = date;
  asset.disposalProceeds = proceeds;
  audit(ctx.state, ctx.user, {
    module: 'assets',
    action: 'DISPOSE',
    entity: 'FixedAsset',
    entityId: asset.id,
    detail: { proceeds, bookValue },
  });
  save(ctx.state);
  return json(assetView(ctx.state, asset));
});

// ── Nómina ───────────────────────────────────────────────────
const isAdminOrHr = (user: Row | null): boolean => {
  if (!user) return false;
  const role = user.roleCode ?? '';
  return role === 'ADMIN' || role === 'RRHH';
};

const canApproveAccess = (user: Row | null): boolean =>
  Boolean(user && (user.roleCode === 'ADMIN' || (user.permissions ?? []).includes('payroll.approve')));

const canSeeSalary = (user: Row | null): boolean =>
  Boolean(user && (user.roleCode === 'ADMIN' || (user.permissions ?? []).includes('payroll.salary')));

const resolveRoleByName = (state: DemoState, name: string): Row | null =>
  state.roles.find((role) => role.name === name || role.code === name) ?? null;

const rolePermissionCodes = (state: DemoState, role: Row): string[] => {
  const list = Array.isArray(role.permissions) ? role.permissions : [];
  return list.map((item: any) => (typeof item === 'string' ? item : item?.permission?.code ?? item?.code)).filter(Boolean);
};

const ensureEmployeeUser = (state: DemoState, employee: Row): void => {
  if (!employee.accessRole) {
    const linked = state.users.find((user) => user.employeeId === employee.id);
    if (linked) linked.active = false;
    return;
  }
  const role = resolveRoleByName(state, employee.accessRole);
  if (!role) return;
  let user = state.users.find((item) => item.employeeId === employee.id);
  if (user) {
    Object.assign(user, {
      fullName: `${employee.firstName} ${employee.lastName}`.trim(),
      department: employee.department,
      idNumber: employee.idNumber,
      roleId: role.id,
      active: true,
    });
    return;
  }
  const base = `emp-${employee.code}`.toLowerCase().replace(/[^a-z0-9._-]/g, '-').slice(0, 32) || 'emp';
  let username = base;
  let suffix = 1;
  while (state.users.some((item) => item.username === username)) username = `${base.slice(0, 28)}-${suffix++}`;
  user = {
    id: uid('usr'),
    username,
    fullName: `${employee.firstName} ${employee.lastName}`.trim(),
    email: employee.email ?? null,
    department: employee.department,
    phone: employee.phone ?? null,
    idNumber: employee.idNumber ?? null,
    active: true,
    employeeId: employee.id,
    roleId: role.id,
    credentialsSet: false,
    lastLoginAt: null,
    demoPassword: 'Sihgem27*',
    createdAt: new Date().toISOString(),
  };
  state.users.push(user);
};

const employeeList = (ctx: Ctx): Row[] => {
  const active = ctx.query.get('active');
  const department = ctx.query.get('department');
  const search = (ctx.query.get('search') ?? '').trim().toLowerCase();
  const showSalary = canSeeSalary(ctx.user);
  return [...ctx.state.employees]
    .filter((employee) => {
      if (active !== null && active !== undefined && String(employee.active) !== active) return false;
      if (department && employee.department !== department) return false;
      if (
        search &&
        !`${employee.code} ${employee.firstName} ${employee.lastName} ${employee.position}`.toLowerCase().includes(search)
      )
        return false;
      return true;
    })
    .sort((a, b) => Number(b.active) - Number(a.active) || String(a.firstName).localeCompare(String(b.firstName), 'es'))
    .map((employee) => employeeView(ctx.state, employee, showSalary));
};

get('/payroll/employees', (ctx) => json(employeeList(ctx)));

post('/payroll/employees', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  if (!isAdminOrHr(ctx.user)) return failure(403, 'Solo Administración y Recursos Humanos pueden editar trabajadores.');
  const body = ctx.body ?? {};
  if (String(body.firstName ?? '').trim().length < 2) return failure(400, 'El nombre es obligatorio.');
  if (String(body.lastName ?? '').trim().length < 2) return failure(400, 'Los apellidos son obligatorios.');
  if (String(body.position ?? '').trim().length < 2) return failure(400, 'El cargo es obligatorio.');
  if (String(body.department ?? '').trim().length < 2) return failure(400, 'El departamento es obligatorio.');
  const idNumber = String(body.idNumber ?? '').trim();
  if (idNumber && ctx.state.employees.some((employee) => employee.idNumber === idNumber)) {
    return failure(409, 'El carnet ya está registrado para otro trabajador.');
  }
  const roleName = body.roleName ? String(body.roleName) : null;
  if (roleName && !idNumber) return failure(400, 'Indique el carnet de identidad del trabajador.');
  const role = roleName ? resolveRoleByName(ctx.state, roleName) : null;
  if (roleName && !role) return failure(400, 'El rol seleccionado no existe.');
  const approver = canApproveAccess(ctx.user);
  const hireDate = dateOnly(body.hireDate);
  const employee: Row = {
    id: uid('emp'),
    code: body.code || docNumber(ctx.state, 'EMP', hireDate),
    firstName: body.firstName,
    lastName: body.lastName,
    idNumber: idNumber || null,
    position: body.position,
    department: body.department,
    contractType: body.contractType || 'PERMANENT',
    hireDate,
    terminationDate: null,
    baseSalary: canSeeSalary(ctx.user) ? money(num(body.baseSalary)) : 0,
    email: body.email || null,
    phone: body.phone || null,
    bankName: body.bankName || null,
    bankAccount: body.bankAccount || null,
    costCenterId: body.costCenterId || null,
    active: ctx.user?.roleCode === 'ADMIN' ? body.active ?? true : false,
    accessRole: approver && role ? role.name : null,
    accessPermissions: approver && role ? rolePermissionCodes(ctx.state, role) : null,
    pendingRole: !approver && role ? role.name : null,
    pendingPermissions: !approver && role ? rolePermissionCodes(ctx.state, role) : null,
    pendingApproval: !approver && Boolean(role),
    pendingDeletion: false,
    pendingDeletionAt: null,
    pendingDeletionById: null,
    carnetVerifiedAt: null,
    createdAt: new Date().toISOString(),
  };
  ctx.state.employees.push(employee);
  if (approver && role) ensureEmployeeUser(ctx.state, employee);
  audit(ctx.state, ctx.user, {
    module: 'payroll',
    action: 'CREATE',
    entity: 'Employee',
    entityId: employee.id,
    detail: { code: employee.code, name: `${employee.firstName} ${employee.lastName}` },
  });
  save(ctx.state);
  return json(employeeView(ctx.state, employee, canSeeSalary(ctx.user)), 201);
});

put('/payroll/employees/:id', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  if (!isAdminOrHr(ctx.user)) return failure(403, 'Solo Administración y Recursos Humanos pueden editar trabajadores.');
  const employee = ctx.state.employees.find((item) => item.id === ctx.params[0]);
  if (!employee) return failure(404, 'Empleado no encontrado.');
  const body = ctx.body ?? {};
  const idNumber = body.idNumber === undefined ? employee.idNumber : String(body.idNumber ?? '').trim();
  if (idNumber && ctx.state.employees.some((item) => item.idNumber === idNumber && item.id !== employee.id)) {
    return failure(409, 'El carnet ya está registrado para otro trabajador.');
  }
  const approver = canApproveAccess(ctx.user);
  const roleName = body.roleName === undefined ? undefined : body.roleName ? String(body.roleName) : null;
  const role = roleName ? resolveRoleByName(ctx.state, roleName) : null;
  if (roleName && !role) return failure(400, 'El rol seleccionado no existe.');
  const deactivationRequested = body.active === false && employee.active && ctx.user?.roleCode === 'ADMIN';
  Object.assign(employee, {
    code: body.code || employee.code,
    firstName: body.firstName ?? employee.firstName,
    lastName: body.lastName ?? employee.lastName,
    idNumber,
    position: body.position ?? employee.position,
    department: body.department ?? employee.department,
    contractType: body.contractType ?? employee.contractType,
    hireDate: body.hireDate ? dateOnly(body.hireDate) : employee.hireDate,
    baseSalary: canSeeSalary(ctx.user) && body.baseSalary !== undefined ? money(num(body.baseSalary)) : employee.baseSalary,
    email: body.email === '' ? null : body.email ?? employee.email,
    phone: body.phone ?? employee.phone,
    bankName: body.bankName ?? employee.bankName,
    bankAccount: body.bankAccount ?? employee.bankAccount,
    costCenterId: body.costCenterId === undefined ? employee.costCenterId : body.costCenterId || null,
  });
  if (roleName !== undefined) {
    if (approver && role) {
      employee.accessRole = role.name;
      employee.accessPermissions = rolePermissionCodes(ctx.state, role);
      employee.pendingRole = null;
      employee.pendingPermissions = null;
      employee.pendingApproval = false;
    } else if (role) {
      employee.pendingRole = role.name;
      employee.pendingPermissions = rolePermissionCodes(ctx.state, role);
      employee.pendingApproval = true;
    } else {
      employee.accessRole = null;
      employee.accessPermissions = null;
      employee.pendingRole = null;
      employee.pendingPermissions = null;
      employee.pendingApproval = false;
    }
  }
  if (deactivationRequested) {
    employee.pendingDeletion = true;
    employee.pendingDeletionAt = new Date().toISOString();
    employee.pendingDeletionById = ctx.user?.id ?? null;
  } else if (body.active !== undefined && ctx.user?.roleCode === 'ADMIN') {
    employee.active = Boolean(body.active);
  }
  if (body.active !== undefined && !deactivationRequested && ctx.user?.roleCode === 'ADMIN') {
    const linked = ctx.state.users.find((item) => item.employeeId === employee.id);
    if (linked) linked.active = Boolean(body.active);
  }
  if (approver && employee.accessRole) ensureEmployeeUser(ctx.state, employee);
  audit(ctx.state, ctx.user, {
    module: 'payroll',
    action: deactivationRequested ? 'REQUEST_DELETE' : 'UPDATE',
    entity: 'Employee',
    entityId: employee.id,
  });
  save(ctx.state);
  const view = employeeView(ctx.state, employee, canSeeSalary(ctx.user));
  if (deactivationRequested) {
    return json({
      ...view,
      message: 'Solicitud de baja registrada. Recursos Humanos debe confirmarla con doble clic en Nómina.',
    });
  }
  return json(view);
});

del('/payroll/employees/:id', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  if (!isAdminOrHr(ctx.user)) return failure(403, 'Solo Administración y Recursos Humanos pueden editar trabajadores.');
  const index = ctx.state.employees.findIndex((item) => item.id === ctx.params[0]);
  if (index < 0) return failure(404, 'Empleado no encontrado.');
  const employee = ctx.state.employees[index];
  if (employee.pendingDeletion) {
    if (ctx.user?.roleCode === 'RRHH') {
      const linked = ctx.state.users.find((item) => item.employeeId === employee.id);
      if (linked) linked.active = false;
      const used = ctx.state.payrollPeriods.some((period) =>
        (period.items ?? []).some((item: Row) => item.employeeId === employee.id),
      );
      if (used) employee.active = false;
      else ctx.state.employees.splice(index, 1);
      audit(ctx.state, ctx.user, { module: 'payroll', action: 'CONFIRM_DELETE', entity: 'Employee', entityId: employee.id });
      save(ctx.state);
      return json({
        message: used
          ? 'Trabajador desactivado tras la confirmación de Recursos Humanos.'
          : 'Trabajador eliminado tras la confirmación de Recursos Humanos.',
      });
    }
    return json({ message: 'La solicitud de baja ya está registrada y espera la confirmación de Recursos Humanos.' });
  }
  if (ctx.user?.roleCode === 'ADMIN') {
    employee.pendingDeletion = true;
    employee.pendingDeletionAt = new Date().toISOString();
    employee.pendingDeletionById = ctx.user?.id ?? null;
    audit(ctx.state, ctx.user, { module: 'payroll', action: 'REQUEST_DELETE', entity: 'Employee', entityId: employee.id });
    save(ctx.state);
    return json({ message: 'Solicitud de baja registrada. Recursos Humanos debe confirmarla con doble clic en Nómina.' });
  }
  const linked = ctx.state.users.find((item) => item.employeeId === employee.id);
  if (linked) linked.active = false;
  ctx.state.employees.splice(index, 1);
  audit(ctx.state, ctx.user, { module: 'payroll', action: 'DELETE', entity: 'Employee', entityId: employee.id });
  save(ctx.state);
  return json({ message: 'Empleado eliminado.' });
});

get('/payroll/access-options', (ctx) => {
  const roles = [...ctx.state.roles]
    .filter((role) => ctx.user?.roleCode === 'ADMIN' || role.code !== 'ADMIN')
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'))
    .map((role) => ({
      id: role.id,
      code: role.code,
      name: role.name,
      department: role.department,
      permissions: rolePermissionCodes(ctx.state, role),
    }));
  const permissions = [...ctx.state.permissions]
    .map((permission) => ({
      code: permission.code,
      module: permission.module,
      name: permission.name ?? permission.label ?? permission.code,
      label: permission.label ?? permission.name ?? permission.code,
    }))
    .sort((a, b) => `${a.module}.${a.code}`.localeCompare(`${b.module}.${b.code}`));
  return json({ roles, permissions });
});

get('/payroll/pending-access', (ctx) => {
  const count = ctx.state.employees.filter((employee) => employee.pendingApproval).length;
  const deletions = ctx.state.employees.filter((employee) => employee.pendingDeletion).length;
  return json({ count, deletions, total: count + deletions });
});

post('/payroll/employees/:id/approve-access', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const employee = ctx.state.employees.find((item) => item.id === ctx.params[0]);
  if (!employee) return failure(404, 'Empleado no encontrado.');
  if (!employee.pendingApproval) return failure(400, 'El trabajador no tiene accesos pendientes de confirmación.');
  employee.accessRole = employee.pendingRole;
  employee.accessPermissions = employee.pendingPermissions;
  employee.pendingRole = null;
  employee.pendingPermissions = null;
  employee.pendingApproval = false;
  ensureEmployeeUser(ctx.state, employee);
  audit(ctx.state, ctx.user, { module: 'payroll', action: 'APPROVE', entity: 'Employee', entityId: employee.id });
  save(ctx.state);
  return json(employeeView(ctx.state, employee, canSeeSalary(ctx.user)));
});

post('/payroll/employees/:id/reject-access', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const employee = ctx.state.employees.find((item) => item.id === ctx.params[0]);
  if (!employee) return failure(404, 'Empleado no encontrado.');
  if (!employee.pendingApproval) return failure(400, 'El trabajador no tiene accesos pendientes de confirmación.');
  employee.pendingRole = null;
  employee.pendingPermissions = null;
  employee.pendingApproval = false;
  audit(ctx.state, ctx.user, { module: 'payroll', action: 'REJECT', entity: 'Employee', entityId: employee.id });
  save(ctx.state);
  return json(employeeView(ctx.state, employee, canSeeSalary(ctx.user)));
});

post('/payroll/employees/:id/confirm-deletion', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  if (ctx.user?.roleCode !== 'RRHH') return failure(403, 'La baja debe ser confirmada por un usuario de Recursos Humanos.');
  const index = ctx.state.employees.findIndex((item) => item.id === ctx.params[0]);
  if (index < 0) return failure(404, 'Empleado no encontrado.');
  const employee = ctx.state.employees[index];
  if (!employee.pendingDeletion) return failure(400, 'El trabajador no tiene una solicitud de baja pendiente.');
  const linked = ctx.state.users.find((item) => item.employeeId === employee.id);
  if (linked) linked.active = false;
  const used = ctx.state.payrollPeriods.some((period) =>
    (period.items ?? []).some((item: Row) => item.employeeId === employee.id),
  );
  if (used) {
    employee.active = false;
    employee.pendingDeletion = false;
    employee.pendingDeletionAt = null;
    employee.pendingDeletionById = null;
  } else {
    ctx.state.employees.splice(index, 1);
  }
  audit(ctx.state, ctx.user, { module: 'payroll', action: 'CONFIRM_DELETE', entity: 'Employee', entityId: employee.id });
  save(ctx.state);
  return json({
    message: used
      ? 'Trabajador desactivado tras la confirmación de Recursos Humanos.'
      : 'Trabajador eliminado tras la confirmación de Recursos Humanos.',
  });
});

post('/payroll/employees/:id/cancel-deletion', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  if (!isAdminOrHr(ctx.user)) return failure(403, 'Solo Administración y Recursos Humanos pueden editar trabajadores.');
  const employee = ctx.state.employees.find((item) => item.id === ctx.params[0]);
  if (!employee) return failure(404, 'Empleado no encontrado.');
  if (!employee.pendingDeletion) return failure(400, 'El trabajador no tiene una solicitud de baja pendiente.');
  employee.pendingDeletion = false;
  employee.pendingDeletionAt = null;
  employee.pendingDeletionById = null;
  audit(ctx.state, ctx.user, { module: 'payroll', action: 'CANCEL_DELETE', entity: 'Employee', entityId: employee.id });
  save(ctx.state);
  return json(employeeView(ctx.state, employee, canSeeSalary(ctx.user)));
});

get('/payroll/settings', (ctx) => json(ctx.state.payrollSettings));

put('/payroll/settings', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  ctx.state.payrollSettings = {
    ...(ctx.state.payrollSettings ?? { id: 'main' }),
    taxRate: num(body.taxRate),
    socialSecurityRate: num(body.socialSecurityRate),
    overtimeHourRate: num(body.overtimeHourRate),
  };
  audit(ctx.state, ctx.user, { module: 'payroll', action: 'UPDATE', entity: 'PayrollSettings', entityId: 'main' });
  save(ctx.state);
  return json(ctx.state.payrollSettings);
});

const periodView = (state: DemoState, period: Row): Row => ({
  ...period,
  _count: { items: (period.items ?? []).length },
  items: (period.items ?? []).map((item: Row) => ({
    ...item,
    employee: (() => {
      const employee = state.employees.find((row) => row.id === item.employeeId);
      return employee
        ? {
            id: employee.id,
            code: employee.code,
            firstName: employee.firstName,
            lastName: employee.lastName,
            position: employee.position,
            department: employee.department,
          }
        : null;
    })(),
  })),
});

get('/payroll/periods', (ctx) =>
  json(
    [...ctx.state.payrollPeriods]
      .sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)))
      .map((period) => periodView(ctx.state, period)),
  ),
);

post('/payroll/periods', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(body.name ?? ''))) return failure(400, 'Use el formato AAAA-MM (ej. 2026-01).');
  if (!body.startDate || !body.endDate) return failure(400, 'Indique las fechas del período.');
  if (new Date(body.endDate) <= new Date(body.startDate)) return failure(400, 'La fecha final debe ser posterior a la inicial.');
  if (ctx.state.payrollPeriods.some((period) => period.name === body.name)) {
    return failure(409, 'Ya existe un período de nómina con ese nombre.');
  }
  const period: Row = {
    id: uid('per'),
    name: body.name,
    startDate: dateOnly(body.startDate),
    endDate: dateOnly(body.endDate),
    status: 'DRAFT',
    totalGross: 0,
    totalDeductions: 0,
    totalNet: 0,
    journalEntryId: null,
    paymentJournalEntryId: null,
    items: [],
    createdAt: new Date().toISOString(),
  };
  ctx.state.payrollPeriods.push(period);
  audit(ctx.state, ctx.user, { module: 'payroll', action: 'CREATE', entity: 'PayrollPeriod', entityId: period.id });
  save(ctx.state);
  return json(periodView(ctx.state, period), 201);
});

get('/payroll/periods/:id', (ctx) => {
  const period = ctx.state.payrollPeriods.find((item) => item.id === ctx.params[0]);
  if (!period) return failure(404, 'Período de nómina no encontrado.');
  return json(periodView(ctx.state, period));
});

post('/payroll/periods/:id/calculate', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const period = ctx.state.payrollPeriods.find((item) => item.id === ctx.params[0]);
  if (!period) return failure(404, 'Período de nómina no encontrado.');
  if (period.status === 'POSTED' || period.status === 'PAID') {
    return failure(400, 'No puede recalcular una nómina contabilizada o pagada.');
  }
  const settings = ctx.state.payrollSettings;
  if (!settings) return failure(400, 'Configure los parámetros de nómina antes de calcular.');
  const employees = ctx.state.employees.filter(
    (employee) => employee.active && new Date(employee.hireDate) <= dayEnd(period.endDate),
  );
  if (!employees.length) return failure(400, 'No hay empleados activos para procesar.');
  const overrides = new Map<string, Row>(
    (Array.isArray(ctx.body?.items) ? ctx.body.items : []).map((item: Row) => [item.employeeId, item]),
  );
  const items = employees.map((employee) => {
    const override = overrides.get(employee.id);
    const daysWorked = override?.daysWorked ?? 30;
    const overtimeHours = override?.overtimeHours ?? 0;
    const bonuses = num(override?.bonuses);
    const otherDeductions = num(override?.otherDeductions);
    const baseSalary = num(employee.baseSalary);
    const earnedBase = money(baseSalary * (daysWorked / 30));
    const overtimeHourly = money(baseSalary / 30 / 8);
    const overtimeAmount = money(overtimeHourly * num(settings.overtimeHourRate) * overtimeHours);
    const grossPay = money(earnedBase + overtimeAmount + bonuses);
    const taxDeduction = money((grossPay * num(settings.taxRate)) / 100);
    const socialSecurity = money((grossPay * num(settings.socialSecurityRate)) / 100);
    const netPay = money(grossPay - taxDeduction - socialSecurity - otherDeductions);
    return {
      id: uid('pit'),
      employeeId: employee.id,
      daysWorked,
      baseSalary: earnedBase,
      overtimeHours,
      overtimeAmount,
      bonuses,
      grossPay,
      taxDeduction,
      socialSecurity,
      otherDeductions,
      netPay,
    };
  });
  period.items = items;
  period.totalGross = money(items.reduce((acc, item) => acc + item.grossPay, 0));
  period.totalDeductions = money(
    items.reduce((acc, item) => acc + item.taxDeduction + item.socialSecurity + item.otherDeductions, 0),
  );
  period.totalNet = money(items.reduce((acc, item) => acc + item.netPay, 0));
  period.status = 'CALCULATED';
  audit(ctx.state, ctx.user, {
    module: 'payroll',
    action: 'CALCULATE',
    entity: 'PayrollPeriod',
    entityId: period.id,
    detail: { name: period.name, employees: items.length, totalNet: period.totalNet },
  });
  save(ctx.state);
  return json(periodView(ctx.state, period));
});

post('/payroll/periods/:id/post', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const period = ctx.state.payrollPeriods.find((item) => item.id === ctx.params[0]);
  if (!period) return failure(404, 'Período de nómina no encontrado.');
  if (period.status !== 'CALCULATED') return failure(400, 'La nómina debe estar calculada para contabilizarse.');
  const tax = money(
    (period.items ?? []).reduce((acc: number, item: Row) => acc + num(item.taxDeduction) + num(item.otherDeductions), 0),
  );
  const social = money((period.items ?? []).reduce((acc: number, item: Row) => acc + num(item.socialSecurity), 0));
  const entry = createEntry(ctx.state, ctx.user, {
    date: period.endDate,
    description: `Nómina de salarios ${period.name}`,
    reference: period.name,
    type: 'PAYROLL',
    sourceModule: 'payroll',
    sourceId: period.id,
    lines: [
      { accountCode: '6100', debit: num(period.totalGross) },
      { accountCode: '2300', credit: num(period.totalNet) },
      ...(tax > 0 ? [{ accountCode: '2420', credit: tax }] : []),
      ...(social > 0 ? [{ accountCode: '2430', credit: social }] : []),
    ],
  });
  period.status = 'POSTED';
  period.journalEntryId = entry?.id ?? null;
  audit(ctx.state, ctx.user, { module: 'payroll', action: 'POST', entity: 'PayrollPeriod', entityId: period.id });
  save(ctx.state);
  return json(periodView(ctx.state, period));
});

post('/payroll/periods/:id/pay', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const period = ctx.state.payrollPeriods.find((item) => item.id === ctx.params[0]);
  if (!period) return failure(404, 'Período de nómina no encontrado.');
  if (period.status !== 'POSTED') return failure(400, 'La nómina debe estar contabilizada para registrar el pago.');
  const bank = ctx.state.bankAccounts.find((item) => item.id === ctx.body?.bankAccountId);
  if (!bank) return failure(400, 'La cuenta de pago no existe.');
  if (num(bank.currentBalance) < num(period.totalNet)) {
    return failure(400, `Saldo insuficiente en ${bank.name} para pagar la nómina.`);
  }
  const bankCode = bank.account ? String(bank.account.code) : bank.type === 'CASH' ? '1100' : '1110';
  const entry = createEntry(ctx.state, ctx.user, {
    date: todayISO(),
    description: `Pago de nómina ${period.name}`,
    reference: period.name,
    type: 'PAYROLL',
    sourceModule: 'payroll',
    sourceId: period.id,
    lines: [
      { accountCode: '2300', debit: num(period.totalNet) },
      { accountCode: bankCode, credit: num(period.totalNet) },
    ],
  });
  bank.currentBalance = money(num(bank.currentBalance) - num(period.totalNet));
  period.status = 'PAID';
  period.paymentJournalEntryId = entry?.id ?? null;
  audit(ctx.state, ctx.user, { module: 'payroll', action: 'PAY', entity: 'PayrollPeriod', entityId: period.id });
  save(ctx.state);
  return json(periodView(ctx.state, period));
});

// ── Presupuestos ────────────────────────────────────────────
const budgetView = (state: DemoState, budget: Row): Row => ({
  ...budget,
  fiscalYear: state.fiscalYears.find((year) => year.id === budget.fiscalYearId) ?? null,
  lines: (budget.lines ?? []).map((line: Row) => ({
    ...line,
    account: accountRef(state, line.accountId),
    costCenter: costCenterRef(state, line.costCenterId),
  })),
});

get('/budgets/budgets', (ctx) =>
  json(
    [...ctx.state.budgets]
      .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')))
      .map((budget) => budgetView(ctx.state, budget)),
  ),
);

post('/budgets/budgets', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  if (String(body.name ?? '').trim().length < 3) return failure(400, 'El nombre del presupuesto es obligatorio.');
  if (!ctx.state.fiscalYears.some((year) => year.id === body.fiscalYearId)) return failure(400, 'Seleccione un ejercicio fiscal.');
  const lines = (Array.isArray(body.lines) ? body.lines : []).filter((line: Row) => line.accountId);
  if (!lines.length) return failure(400, 'Agregue al menos una línea presupuestaria.');
  const budget: Row = {
    id: uid('bud'),
    name: body.name,
    fiscalYearId: body.fiscalYearId,
    totalAmount: money(lines.reduce((acc: number, line: Row) => acc + num(line.annualAmount), 0)),
    status: 'DRAFT',
    lines: lines.map((line: Row) => ({
      id: uid('bln'),
      accountId: line.accountId,
      costCenterId: line.costCenterId || null,
      annualAmount: money(num(line.annualAmount)),
    })),
    createdAt: new Date().toISOString(),
  };
  ctx.state.budgets.push(budget);
  audit(ctx.state, ctx.user, { module: 'budgets', action: 'CREATE', entity: 'Budget', entityId: budget.id });
  save(ctx.state);
  return json(budgetView(ctx.state, budget), 201);
});

put('/budgets/budgets/:id', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const budget = ctx.state.budgets.find((item) => item.id === ctx.params[0]);
  if (!budget) return failure(404, 'Presupuesto no encontrado.');
  if (budget.status !== 'DRAFT') return failure(400, 'Solo puede editar presupuestos en borrador.');
  const body = ctx.body ?? {};
  budget.name = body.name ?? budget.name;
  budget.fiscalYearId = body.fiscalYearId ?? budget.fiscalYearId;
  if (Array.isArray(body.lines)) {
    budget.lines = body.lines.map((line: Row) => ({
      id: uid('bln'),
      accountId: line.accountId,
      costCenterId: line.costCenterId || null,
      annualAmount: money(num(line.annualAmount)),
    }));
    budget.totalAmount = money(budget.lines.reduce((acc: number, line: Row) => acc + num(line.annualAmount), 0));
  }
  audit(ctx.state, ctx.user, { module: 'budgets', action: 'UPDATE', entity: 'Budget', entityId: budget.id });
  save(ctx.state);
  return json(budgetView(ctx.state, budget));
});

post('/budgets/budgets/:id/status', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const budget = ctx.state.budgets.find((item) => item.id === ctx.params[0]);
  if (!budget) return failure(404, 'Presupuesto no encontrado.');
  const status = String(ctx.body?.status ?? '');
  if (!['APPROVED', 'CLOSED', 'DRAFT'].includes(status)) return failure(400, 'Estado no válido.');
  budget.status = status;
  audit(ctx.state, ctx.user, { module: 'budgets', action: status, entity: 'Budget', entityId: budget.id });
  save(ctx.state);
  return json(budgetView(ctx.state, budget));
});

del('/budgets/budgets/:id', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const index = ctx.state.budgets.findIndex((item) => item.id === ctx.params[0]);
  if (index < 0) return failure(404, 'Presupuesto no encontrado.');
  if (ctx.state.budgets[index].status !== 'DRAFT') return failure(400, 'Solo puede eliminar presupuestos en borrador.');
  ctx.state.budgets.splice(index, 1);
  audit(ctx.state, ctx.user, { module: 'budgets', action: 'DELETE', entity: 'Budget', entityId: ctx.params[0] });
  save(ctx.state);
  return json({ message: 'Presupuesto eliminado.' });
});

get('/budgets/budgets/:id/execution', (ctx) => {
  const budget = ctx.state.budgets.find((item) => item.id === ctx.params[0]);
  if (!budget) return failure(404, 'Presupuesto no encontrado.');
  const fiscalYear = ctx.state.fiscalYears.find((year) => year.id === budget.fiscalYearId);
  const from = ctx.query.get('from') || (fiscalYear ? dateOnly(fiscalYear.startDate) : null);
  const to = ctx.query.get('to') || (fiscalYear ? dateOnly(fiscalYear.endDate) : null);
  const rows: Row[] = (budget.lines ?? []).map((line: Row) => {
    const account = ctx.state.accounts.find((item) => item.id === line.accountId);
    const costCenter = ctx.state.accounts ? costCenterRef(ctx.state, line.costCenterId) : null;
    let actual = 0;
    for (const entry of ctx.state.journalEntries) {
      if (entry.status !== 'POSTED' || !inRange(entry.date, from, to)) continue;
      for (const journalLine of entry.lines ?? []) {
        if (journalLine.accountId !== line.accountId) continue;
        if (line.costCenterId && journalLine.costCenterId !== line.costCenterId) continue;
        actual += num(journalLine.debit) - num(journalLine.credit);
      }
    }
    actual = money(actual);
    const budgeted = num(line.annualAmount);
    return {
      lineId: line.id,
      accountId: line.accountId,
      code: account?.code ?? '',
      name: account?.name ?? '',
      accountType: account?.type ?? '',
      costCenter: costCenter ? `${costCenter.code} · ${costCenter.name}` : 'General',
      budgeted,
      actual,
      available: money(budgeted - actual),
      execution: budgeted > 0 ? money((actual / budgeted) * 100) : actual > 0 ? 100 : 0,
    };
  });
  const totalBudgeted = money(rows.reduce((acc, row) => acc + row.budgeted, 0));
  const totalActual = money(rows.reduce((acc, row) => acc + row.actual, 0));
  return json({
    budget: { id: budget.id, name: budget.name, status: budget.status, fiscalYear },
    from,
    to,
    rows,
    totals: {
      budgeted: totalBudgeted,
      actual: totalActual,
      available: money(totalBudgeted - totalActual),
      execution: totalBudgeted > 0 ? money((totalActual / totalBudgeted) * 100) : 0,
    },
  });
});

// ── Costos ───────────────────────────────────────────────────
const distributionView = (state: DemoState, distribution: Row): Row => ({
  ...distribution,
  sourceAccount: accountRef(state, distribution.sourceAccountId),
  lines: (distribution.lines ?? []).map((line: Row) => ({
    ...line,
    costCenter: costCenterRef(state, line.costCenterId),
    account: accountRef(state, line.accountId),
  })),
});

get('/costs/distributions', (ctx) =>
  json(sortByDateDesc(ctx.state.costDistributions).map((row) => distributionView(ctx.state, row))),
);

post('/costs/distributions', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  const totalAmount = money(num(body.totalAmount));
  if (totalAmount <= 0) return failure(400, 'El importe debe ser mayor que cero.');
  if (String(body.description ?? '').trim().length < 3) return failure(400, 'La descripción es obligatoria.');
  if (!ctx.state.accounts.some((item) => item.id === body.sourceAccountId)) return failure(400, 'Seleccione la cuenta de origen.');
  const rawLines = (Array.isArray(body.lines) ? body.lines : []).filter((line: Row) => line.costCenterId && line.accountId);
  if (!rawLines.length) return failure(400, 'Agregue al menos una línea.');
  const totalPct = money(rawLines.reduce((acc: number, line: Row) => acc + num(line.percentage), 0));
  if (Math.abs(totalPct - 100) > 0.01) return failure(400, `Los porcentajes deben sumar 100%. Actual: ${totalPct}%.`);
  let accumulated = 0;
  const lines = rawLines.map((line: Row, index: number) => {
    const isLast = index === rawLines.length - 1;
    const amount = isLast ? money(totalAmount - accumulated) : money((totalAmount * num(line.percentage)) / 100);
    accumulated = money(accumulated + amount);
    return {
      id: uid('dl'),
      costCenterId: line.costCenterId,
      accountId: line.accountId,
      percentage: num(line.percentage),
      amount,
    };
  });
  const date = dateOnly(body.date);
  const distribution: Row = {
    id: uid('dis'),
    number: docNumber(ctx.state, 'DIS', date),
    period: body.period || date.slice(0, 7),
    date,
    description: body.description,
    totalAmount,
    sourceAccountId: body.sourceAccountId,
    status: 'DRAFT',
    journalEntryId: null,
    lines,
    createdAt: new Date().toISOString(),
  };
  ctx.state.costDistributions.push(distribution);
  audit(ctx.state, ctx.user, { module: 'costs', action: 'CREATE', entity: 'CostDistribution', entityId: distribution.id });
  save(ctx.state);
  return json(distributionView(ctx.state, distribution), 201);
});

post('/costs/distributions/:id/post', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const distribution = ctx.state.costDistributions.find((item) => item.id === ctx.params[0]);
  if (!distribution) return failure(404, 'Distribución no encontrada.');
  if (distribution.status === 'POSTED') return failure(400, 'La distribución ya fue contabilizada.');
  const source = ctx.state.accounts.find((item) => item.id === distribution.sourceAccountId);
  const entry = createEntry(ctx.state, ctx.user, {
    date: distribution.date,
    description: `Distribución de costos ${distribution.number} · ${distribution.description}`,
    reference: distribution.number,
    type: 'COST',
    sourceModule: 'costs',
    sourceId: distribution.id,
    lines: [
      ...(distribution.lines ?? []).map((line: Row) => ({
        accountId: line.accountId,
        costCenterId: line.costCenterId,
        description: distribution.description,
        debit: num(line.amount),
      })),
      { accountId: source?.id, description: `Distribución ${distribution.number}`, credit: num(distribution.totalAmount) },
    ],
  });
  distribution.status = 'POSTED';
  distribution.journalEntryId = entry?.id ?? null;
  audit(ctx.state, ctx.user, { module: 'costs', action: 'POST', entity: 'CostDistribution', entityId: distribution.id });
  save(ctx.state);
  return json(distributionView(ctx.state, distribution));
});

del('/costs/distributions/:id', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const index = ctx.state.costDistributions.findIndex((item) => item.id === ctx.params[0]);
  if (index < 0) return failure(404, 'Distribución no encontrada.');
  if (ctx.state.costDistributions[index].status === 'POSTED') {
    return failure(400, 'No puede eliminar una distribución contabilizada.');
  }
  ctx.state.costDistributions.splice(index, 1);
  audit(ctx.state, ctx.user, { module: 'costs', action: 'DELETE', entity: 'CostDistribution', entityId: ctx.params[0] });
  save(ctx.state);
  return json({ message: 'Distribución eliminada.' });
});

const productionView = (state: DemoState, cost: Row): Row => ({
  ...cost,
  product: productRef(state, cost.productId),
});

get('/costs/production', (ctx) =>
  json(sortByDateDesc(ctx.state.productionCosts).map((cost) => productionView(ctx.state, cost))),
);

post('/costs/production', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  if (!body.productId && !String(body.serviceName ?? '').trim()) {
    return failure(400, 'Seleccione un producto o indique el nombre del servicio.');
  }
  const units = num(body.units);
  if (units <= 0) return failure(400, 'Las unidades deben ser mayores que cero.');
  const totalCost = money(num(body.directMaterials) + num(body.directLabor) + num(body.indirectCosts));
  if (totalCost <= 0) return failure(400, 'El costo total debe ser mayor que cero.');
  const date = dateOnly(body.date);
  const cost: Row = {
    id: uid('pro'),
    number: docNumber(ctx.state, 'PRO', date),
    date,
    period: body.period || date.slice(0, 7),
    productId: body.productId || null,
    serviceName: body.serviceName || null,
    units,
    directMaterials: money(num(body.directMaterials)),
    directLabor: money(num(body.directLabor)),
    indirectCosts: money(num(body.indirectCosts)),
    totalCost,
    unitCost: money(totalCost / units),
    status: 'DRAFT',
    journalEntryId: null,
    createdAt: new Date().toISOString(),
  };
  ctx.state.productionCosts.push(cost);
  audit(ctx.state, ctx.user, { module: 'costs', action: 'CREATE', entity: 'ProductionCost', entityId: cost.id });
  save(ctx.state);
  return json(productionView(ctx.state, cost), 201);
});

post('/costs/production/:id/post', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const cost = ctx.state.productionCosts.find((item) => item.id === ctx.params[0]);
  if (!cost) return failure(404, 'Cálculo de costo no encontrado.');
  if (cost.status === 'POSTED') return failure(400, 'El costo ya fue contabilizado.');
  const entry = createEntry(ctx.state, ctx.user, {
    date: cost.date,
    description: `Costo de ${cost.serviceName ?? 'producción'} ${cost.number}`,
    reference: cost.number,
    type: 'PRODUCTION',
    sourceModule: 'costs',
    sourceId: cost.id,
    lines: [
      { accountCode: cost.productId ? '1300' : '5100', debit: num(cost.totalCost) },
      { accountCode: '7110', credit: num(cost.totalCost) },
    ],
  });
  cost.status = 'POSTED';
  cost.journalEntryId = entry?.id ?? null;
  audit(ctx.state, ctx.user, { module: 'costs', action: 'POST', entity: 'ProductionCost', entityId: cost.id });
  save(ctx.state);
  return json(productionView(ctx.state, cost));
});

// ── Gestión energética ─────────────────────────────────────
const equipmentView = (state: DemoState, equipment: Row): Row => ({
  ...equipment,
  _count: { consumptions: state.energyConsumptions.filter((item) => item.equipmentId === equipment.id).length },
});

const consumptionView = (state: DemoState, consumption: Row): Row => ({
  ...consumption,
  equipment: state.energyEquipment.find((item) => item.id === consumption.equipmentId) ?? null,
});

const vehicleView = (state: DemoState, vehicle: Row): Row => ({
  ...vehicle,
  costCenter: costCenterRef(state, vehicle.costCenterId),
  _count: { trips: state.trips.filter((item) => item.vehicleId === vehicle.id).length },
});

const tripView = (state: DemoState, trip: Row): Row => ({
  ...trip,
  vehicle: (() => {
    const vehicle = state.vehicles.find((item) => item.id === trip.vehicleId);
    return vehicle ? { id: vehicle.id, plate: vehicle.plate, brand: vehicle.brand, model: vehicle.model } : null;
  })(),
});

get('/energy/equipment', (ctx) =>
  json([...ctx.state.energyEquipment].sort((a, b) => String(a.code).localeCompare(String(b.code))).map((equipment) => equipmentView(ctx.state, equipment))),
);

post('/energy/equipment', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  if (String(body.name ?? '').trim().length < 2) return failure(400, 'El nombre del equipo es obligatorio.');
  if (String(body.area ?? '').trim().length < 2) return failure(400, 'El área es obligatoria.');
  const equipment: Row = {
    id: uid('eqp'),
    code: body.code || docNumber(ctx.state, 'EQP', todayISO()),
    name: body.name,
    type: body.type || 'ELECTRICITY',
    area: body.area,
    unit: body.unit || 'kWh',
    ratedConsumption: body.ratedConsumption === undefined || body.ratedConsumption === null ? null : num(body.ratedConsumption),
    active: true,
    createdAt: new Date().toISOString(),
  };
  ctx.state.energyEquipment.push(equipment);
  audit(ctx.state, ctx.user, { module: 'energy', action: 'CREATE', entity: 'EnergyEquipment', entityId: equipment.id });
  save(ctx.state);
  return json(equipmentView(ctx.state, equipment), 201);
});

put('/energy/equipment/:id', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const equipment = ctx.state.energyEquipment.find((item) => item.id === ctx.params[0]);
  if (!equipment) return failure(404, 'Equipo no encontrado.');
  const body = ctx.body ?? {};
  Object.assign(equipment, {
    code: body.code || equipment.code,
    name: body.name ?? equipment.name,
    type: body.type ?? equipment.type,
    area: body.area ?? equipment.area,
    unit: body.unit ?? equipment.unit,
    ratedConsumption: body.ratedConsumption === undefined ? equipment.ratedConsumption : body.ratedConsumption === null ? null : num(body.ratedConsumption),
    active: body.active ?? equipment.active,
  });
  audit(ctx.state, ctx.user, { module: 'energy', action: 'UPDATE', entity: 'EnergyEquipment', entityId: equipment.id });
  save(ctx.state);
  return json(equipmentView(ctx.state, equipment));
});

get('/energy/consumptions', (ctx) => {
  const type = ctx.query.get('type');
  const area = ctx.query.get('area');
  const from = ctx.query.get('from');
  const to = ctx.query.get('to');
  const rows = sortByDateDesc(
    ctx.state.energyConsumptions.filter((item) => {
      if (type && item.type !== type) return false;
      if (area && item.area !== area) return false;
      return inRange(item.date, from, to);
    }),
  )
    .slice(0, 500)
    .map((consumption) => consumptionView(ctx.state, consumption));
  return json(rows);
});

post('/energy/consumptions', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  const quantity = num(body.quantity);
  if (quantity <= 0) return failure(400, 'La cantidad debe ser mayor que cero.');
  if (String(body.area ?? '').trim().length < 2) return failure(400, 'El área es obligatoria.');
  const date = dateOnly(body.date);
  const cost = money(num(body.cost));
  const consumption: Row = {
    id: uid('ene'),
    number: docNumber(ctx.state, 'ENE', date),
    date,
    type: body.type || 'ELECTRICITY',
    area: body.area,
    equipmentId: body.equipmentId || null,
    quantity,
    unit: body.unit || 'kWh',
    cost,
    reference: body.reference || null,
    notes: body.notes || null,
    journalEntryId: null,
    createdAt: new Date().toISOString(),
  };
  if (body.postEntry !== false && cost > 0) {
    const entry = createEntry(ctx.state, ctx.user, {
      date,
      description: `Consumo energético ${consumption.number} · ${consumption.area}`,
      reference: consumption.number,
      type: 'ENERGY',
      sourceModule: 'energy',
      sourceId: consumption.id,
      lines: [
        { accountCode: '6300', debit: cost },
        { accountCode: '2100', credit: cost },
      ],
    });
    consumption.journalEntryId = entry?.id ?? null;
  }
  ctx.state.energyConsumptions.push(consumption);
  audit(ctx.state, ctx.user, { module: 'energy', action: 'CREATE', entity: 'EnergyConsumption', entityId: consumption.id });
  save(ctx.state);
  return json(consumptionView(ctx.state, consumption), 201);
});

get('/energy/vehicles', (ctx) =>
  json([...ctx.state.vehicles].sort((a, b) => String(a.plate).localeCompare(String(b.plate))).map((vehicle) => vehicleView(ctx.state, vehicle))),
);

post('/energy/vehicles', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  if (String(body.plate ?? '').trim().length < 2) return failure(400, 'La matrícula es obligatoria.');
  const vehicle: Row = {
    id: uid('veh'),
    code: body.code || docNumber(ctx.state, 'VEH', todayISO()),
    plate: body.plate,
    brand: body.brand || '',
    model: body.model || '',
    fuelType: body.fuelType || 'DIESEL',
    tankCapacity: money(num(body.tankCapacity)),
    referenceConsumption: money(num(body.referenceConsumption)),
    costCenterId: body.costCenterId || null,
    active: true,
    createdAt: new Date().toISOString(),
  };
  ctx.state.vehicles.push(vehicle);
  audit(ctx.state, ctx.user, { module: 'energy', action: 'CREATE', entity: 'Vehicle', entityId: vehicle.id });
  save(ctx.state);
  return json(vehicleView(ctx.state, vehicle), 201);
});

put('/energy/vehicles/:id', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const vehicle = ctx.state.vehicles.find((item) => item.id === ctx.params[0]);
  if (!vehicle) return failure(404, 'Vehículo no encontrado.');
  const body = ctx.body ?? {};
  Object.assign(vehicle, {
    code: body.code || vehicle.code,
    plate: body.plate ?? vehicle.plate,
    brand: body.brand ?? vehicle.brand,
    model: body.model ?? vehicle.model,
    fuelType: body.fuelType ?? vehicle.fuelType,
    tankCapacity: body.tankCapacity === undefined ? vehicle.tankCapacity : money(num(body.tankCapacity)),
    referenceConsumption: body.referenceConsumption === undefined ? vehicle.referenceConsumption : money(num(body.referenceConsumption)),
    costCenterId: body.costCenterId === undefined ? vehicle.costCenterId : body.costCenterId || null,
    active: body.active ?? vehicle.active,
  });
  audit(ctx.state, ctx.user, { module: 'energy', action: 'UPDATE', entity: 'Vehicle', entityId: vehicle.id });
  save(ctx.state);
  return json(vehicleView(ctx.state, vehicle));
});

get('/energy/trips', (ctx) => {
  const vehicleId = ctx.query.get('vehicleId');
  const from = ctx.query.get('from');
  const to = ctx.query.get('to');
  const rows = sortByDateDesc(
    ctx.state.trips.filter((trip) => {
      if (vehicleId && trip.vehicleId !== vehicleId) return false;
      return inRange(trip.date, from, to);
    }),
  )
    .slice(0, 300)
    .map((trip) => tripView(ctx.state, trip));
  return json(rows);
});

post('/energy/trips', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const body = ctx.body ?? {};
  const vehicle = ctx.state.vehicles.find((item) => item.id === body.vehicleId);
  if (!vehicle) return failure(400, 'El vehículo no existe.');
  const startOdometer = num(body.startOdometer);
  const endOdometer = num(body.endOdometer);
  if (endOdometer <= startOdometer) return failure(400, 'El odómetro final debe ser mayor que el inicial.');
  const fuelLiters = num(body.fuelLiters);
  if (fuelLiters <= 0) return failure(400, 'El combustible debe ser mayor que cero.');
  if (String(body.driver ?? '').trim().length < 2) return failure(400, 'El conductor es obligatorio.');
  const distance = money(endOdometer - startOdometer);
  const fuelCost = money(num(body.fuelCost));
  const date = dateOnly(body.date);
  const trip: Row = {
    id: uid('hoj'),
    number: docNumber(ctx.state, 'HOJ', date),
    date,
    vehicleId: vehicle.id,
    driver: body.driver,
    origin: body.origin || null,
    destination: body.destination || null,
    startOdometer,
    endOdometer,
    distance,
    fuelLiters,
    fuelCost,
    consumptionIndex: money((fuelLiters / distance) * 100),
    notes: body.notes || null,
    journalEntryId: null,
    createdAt: new Date().toISOString(),
  };
  const bank = ctx.state.bankAccounts.find((item) => item.id === body.bankAccountId);
  if (bank && fuelCost > 0) bank.currentBalance = money(num(bank.currentBalance) - fuelCost);
  if (body.postEntry !== false && fuelCost > 0) {
    const entry = createEntry(ctx.state, ctx.user, {
      date,
      description: `Combustible hoja de ruta ${trip.number} · ${vehicle.plate}`,
      reference: trip.number,
      type: 'ENERGY',
      sourceModule: 'energy',
      sourceId: trip.id,
      lines: [
        { accountCode: '6300', debit: fuelCost },
        { accountCode: bank?.account ? String(bank.account.code) : '2100', credit: fuelCost },
      ],
    });
    trip.journalEntryId = entry?.id ?? null;
  }
  ctx.state.trips.push(trip);
  audit(ctx.state, ctx.user, { module: 'energy', action: 'CREATE', entity: 'TripSheet', entityId: trip.id });
  save(ctx.state);
  return json(tripView(ctx.state, trip), 201);
});

const monthKey = (value: unknown): string => String(value).slice(0, 7);

get('/energy/summary', (ctx) => {
  const now = new Date();
  const currentKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const current = ctx.state.energyConsumptions.filter((item) => monthKey(item.date) === currentKey);
  const types = [...new Set(current.map((item) => item.type))];
  const byType = types.map((type) => ({
    type,
    quantity: money(current.filter((item) => item.type === type).reduce((acc, item) => acc + num(item.quantity), 0)),
    cost: money(current.filter((item) => item.type === type).reduce((acc, item) => acc + num(item.cost), 0)),
  }));
  const labels = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const series = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    const rows = ctx.state.energyConsumptions.filter((item) => monthKey(item.date) === key);
    return {
      label: labels[date.getMonth()],
      cost: money(rows.reduce((acc, item) => acc + num(item.cost), 0)),
      electricity: money(rows.filter((item) => item.type === 'ELECTRICITY').reduce((acc, item) => acc + num(item.quantity), 0)),
      water: money(rows.filter((item) => item.type === 'WATER').reduce((acc, item) => acc + num(item.quantity), 0)),
      fuel: money(rows.filter((item) => item.type === 'FUEL').reduce((acc, item) => acc + num(item.quantity), 0)),
    };
  });
  const trips = ctx.state.trips.filter((trip) => monthKey(trip.date) === currentKey);
  const fleet = ctx.state.vehicles
    .filter((vehicle) => vehicle.active)
    .map((vehicle) => {
      const vehicleTrips = trips.filter((trip) => trip.vehicleId === vehicle.id);
      const distance = vehicleTrips.reduce((acc, trip) => acc + num(trip.distance), 0);
      const liters = vehicleTrips.reduce((acc, trip) => acc + num(trip.fuelLiters), 0);
      return {
        id: vehicle.id,
        plate: vehicle.plate,
        brand: `${vehicle.brand} ${vehicle.model}`.trim(),
        trips: vehicleTrips.length,
        distance: money(distance),
        liters: money(liters),
        index: distance > 0 ? money((liters / distance) * 100) : 0,
        reference: num(vehicle.referenceConsumption),
      };
    });
  return json({
    month: `${currentKey}-01`,
    byType,
    totalCost: money(byType.reduce((acc, item) => acc + item.cost, 0)),
    series,
    fleet,
    fleetTrips: trips.length,
  });
});

get('/energy/alerts', (ctx) => {
  const alerts: Row[] = [];
  const types = [...new Set(ctx.state.energyConsumptions.map((item) => item.type))];
  const now = new Date();
  const currentKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  for (const type of types) {
    const currentQty = ctx.state.energyConsumptions
      .filter((item) => item.type === type && monthKey(item.date) === currentKey)
      .reduce((acc, item) => acc + num(item.quantity), 0);
    const prev = ctx.state.energyConsumptions.filter((item) => {
      if (item.type !== type) return false;
      const date = new Date(item.date);
      return date >= new Date(now.getFullYear(), now.getMonth() - 3, 1) && date < new Date(now.getFullYear(), now.getMonth(), 1);
    });
    const average = prev.reduce((acc, item) => acc + num(item.quantity), 0) / 3;
    if (average > 0) {
      const deviation = money(((currentQty - average) / average) * 100);
      if (deviation > 20) {
        alerts.push({
          id: `energy-${type}`,
          severity: deviation > 40 ? 'ALTA' : 'MEDIA',
          category: 'Consumo energético',
          title: `Desviación de ${type}`,
          detail: `El consumo del mes (${currentQty.toFixed(1)}) supera en ${deviation.toFixed(1)}% el promedio de los últimos 3 meses (${average.toFixed(1)}).`,
          deviation,
        });
      }
    }
  }
  for (const vehicle of ctx.state.vehicles) {
    const trips = ctx.state.trips.filter((trip) => trip.vehicleId === vehicle.id && monthKey(trip.date) === currentKey);
    const distance = trips.reduce((acc, trip) => acc + num(trip.distance), 0);
    const liters = trips.reduce((acc, trip) => acc + num(trip.fuelLiters), 0);
    if (distance <= 0) continue;
    const index = money((liters / distance) * 100);
    const reference = num(vehicle.referenceConsumption);
    if (reference > 0) {
      const deviation = money(((index - reference) / reference) * 100);
      if (deviation > 15) {
        alerts.push({
          id: `vehicle-${vehicle.id}`,
          severity: deviation > 30 ? 'ALTA' : 'MEDIA',
          category: 'Combustible',
          title: `Índice elevado · ${vehicle.plate}`,
          detail: `El índice de consumo es ${index.toFixed(2)} L/100 km, ${deviation.toFixed(1)}% por encima de la referencia (${reference.toFixed(2)}).`,
          deviation,
        });
      }
    }
  }
  return json({ thresholds: { energy: 20, fuel: 15 }, alerts });
});

// ── Reportes ─────────────────────────────────────────────────
interface ReportDef {
  slug: string;
  title: string;
  description: string;
  category: string;
  params?: string[];
  permission?: string;
}

const REPORT_CATALOG: ReportDef[] = [
  { slug: 'journal', title: 'Libro Diario', description: 'Todos los asientos publicados en el período, con sus cuentas y movimientos.', category: 'Contabilidad', params: ['from', 'to'], permission: 'accounting.view' },
  { slug: 'ledger', title: 'Libro Mayor', description: 'Movimientos y saldo acumulado por cuenta contable.', category: 'Contabilidad', params: ['accountId', 'from', 'to'], permission: 'accounting.view' },
  { slug: 'trial-balance', title: 'Balanza de Comprobación', description: 'Saldos iniciales, débitos, créditos y saldos finales por cuenta.', category: 'Contabilidad', params: ['from', 'to'], permission: 'accounting.view' },
  { slug: 'balance-sheet', title: 'Balance de Situación', description: 'Activos, pasivos y patrimonio con los resultados acumulados.', category: 'Estados financieros', params: ['to'], permission: 'accounting.view' },
  { slug: 'income-statement', title: 'Estado de Resultados', description: 'Ingresos, costos y gastos del período, con utilidad y margen.', category: 'Estados financieros', params: ['from', 'to'], permission: 'accounting.view' },
  { slug: 'invoices', title: 'Registro de Facturas', description: 'Listado cronológico de facturas con estado de cobro y saldo.', category: 'Facturación', params: ['from', 'to'], permission: 'billing.view' },
  { slug: 'receivables', title: 'Cuentas por Cobrar', description: 'Saldos pendientes por cliente con antigüedad de la deuda.', category: 'Finanzas', params: ['to'], permission: 'billing.view' },
  { slug: 'stock', title: 'Valoración de Inventarios', description: 'Existencias y valores por almacén y producto.', category: 'Inventarios', permission: 'inventory.view' },
  { slug: 'fixed-assets', title: 'Registro de Activos Fijos', description: 'Activos, depreciación acumulada y valor neto contable.', category: 'Activos fijos', permission: 'assets.view' },
  { slug: 'depreciation', title: 'Depreciaciones', description: 'Detalle de las depreciaciones registradas por período.', category: 'Activos fijos', params: ['from', 'to'], permission: 'assets.view' },
  { slug: 'employees', title: 'Plantilla de Empleados', description: 'Trabajadores registrados con su cargo, departamento y estado.', category: 'Nómina', permission: 'payroll.view' },
  { slug: 'payroll', title: 'Resumen de Nómina', description: 'Detalle de salarios, deducciones y neto por empleado.', category: 'Nómina', params: ['payrollPeriodId'], permission: 'payroll.salary' },
  { slug: 'budget-execution', title: 'Ejecución Presupuestaria', description: 'Comparativa entre presupuesto aprobado y ejecución real.', category: 'Presupuestos', params: ['from', 'to', 'budgetId'], permission: 'budgets.view' },
  { slug: 'energy', title: 'Consumos Energéticos', description: 'Consumos de electricidad, agua, combustible y gas por área.', category: 'Energía', params: ['from', 'to'], permission: 'energy.view' },
  { slug: 'cashbook', title: 'Libro de Caja y Bancos', description: 'Cobros y pagos del período por cuenta bancaria.', category: 'Finanzas', params: ['bankAccountId', 'from', 'to'], permission: 'finance.view' },
  { slug: 'system-users', title: 'Usuarios del Sistema', description: 'Usuarios registrados, rol, departamento y último acceso.', category: 'Sistema', permission: 'security.view' },
  { slug: 'audit-log', title: 'Bitácora de Auditoría', description: 'Acciones registradas en el sistema con usuario y fecha.', category: 'Sistema', params: ['from', 'to'], permission: 'security.view' },
];

const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Borrador',
  ISSUED: 'Emitida',
  PARTIAL: 'Parcial',
  PAID: 'Pagada',
  VOID: 'Anulada',
  POSTED: 'Contabilizada',
  CALCULATED: 'Calculada',
  APPROVED: 'Aprobado',
  CLOSED: 'Cerrado',
  ACTIVE: 'Activo',
  DISPOSED: 'Dado de baja',
};

const reportUserHas = (user: Row | null, permission?: string): boolean => {
  if (!user) return false;
  if (!permission) return true;
  if (user.roleCode === 'ADMIN') return true;
  const permissions: string[] = user.permissions ?? [];
  return permissions.includes(permission) || permissions.includes('*');
};

const reportCatalogFor = (user: Row | null): ReportDef[] =>
  REPORT_CATALOG.filter((item) => reportUserHas(user, item.permission));

const reportRange = (ctx: Ctx): { from: string; to: string } => {
  const now = new Date();
  return {
    from: ctx.query.get('from') || `${now.getFullYear()}-01-01`,
    to: ctx.query.get('to') || todayISO(),
  };
};

const baseDataset = (
  slug: string,
  title: string,
  subtitle: string,
  columns: Row[],
  rows: Row[],
): Row => ({ slug, title, subtitle, columns, rows, generatedAt: new Date().toISOString() });

const totalRow = (label: string, values: Row): Row => ({ label, _total: true, ...values });

const pseudoQr = (text: string): boolean[][] => {
  const size = 21;
  let seed = 2166136261;
  for (const char of text) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0;
  return Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, col) => {
      const inFinder = (row < 7 && col < 7) || (row < 7 && col >= size - 7) || (row >= size - 7 && col < 7);
      if (inFinder) {
        const r = row >= size - 7 ? row - (size - 7) : row;
        const c = col >= size - 7 ? col - (size - 7) : col;
        return r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4);
      }
      if (row === 6 || col === 6) return (row + col) % 2 === 0;
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      return ((seed >>> 16) & 1) === 1;
    }),
  );
};

const naturalBalance = (type: string, debit: number, credit: number): number =>
  money(type === 'ASSET' || type === 'EXPENSE' || type === 'COST' ? debit - credit : credit - debit);

const buildReport = (ctx: Ctx, slug: string): Row | null => {
  const state = ctx.state;
  const { from, to } = reportRange(ctx);
  const entriesInRange = postedEntries(state, from, to);

  switch (slug) {
    case 'journal': {
      const rows: Row[] = [];
      for (const entry of [...entriesInRange].sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.number).localeCompare(String(b.number)))) {
        for (const line of entry.lines ?? []) {
          const account = accountRef(state, line.accountId);
          rows.push({
            entry: entry.number,
            date: entry.date,
            account: account ? `${account.code} · ${account.name}` : '',
            description: line.description || entry.description,
            costCenter: costCenterRef(state, line.costCenterId)?.name ?? '',
            debit: num(line.debit),
            credit: num(line.credit),
          });
        }
      }
      rows.push(totalRow('Totales del período', {
        debit: money(rows.reduce((acc, row) => acc + num(row.debit), 0)),
        credit: money(rows.reduce((acc, row) => acc + num(row.credit), 0)),
      }));
      return baseDataset('journal', 'Libro Diario', `Del ${from} al ${to} · ${entriesInRange.length} asientos publicados`, [
        { key: 'entry', label: 'Asiento' },
        { key: 'date', label: 'Fecha', type: 'date' },
        { key: 'account', label: 'Cuenta' },
        { key: 'description', label: 'Descripción' },
        { key: 'costCenter', label: 'Centro de costo' },
        { key: 'debit', label: 'Débito', type: 'currency', align: 'right' },
        { key: 'credit', label: 'Crédito', type: 'currency', align: 'right' },
      ], rows);
    }
    case 'ledger': {
      const accountId = ctx.query.get('accountId');
      const account = accountId
        ? state.accounts.find((item) => item.id === accountId)
        : state.accounts.find((item) => item.isPostable);
      if (!account) return null;
      let running = naturalBalance(
        account.type,
        ...(() => {
          let debit = 0;
          let credit = 0;
          for (const entry of state.journalEntries) {
            if (entry.status !== 'POSTED' || dateOnly(entry.date) >= from) continue;
            for (const line of entry.lines ?? []) {
              if (line.accountId !== account.id) continue;
              debit += num(line.debit);
              credit += num(line.credit);
            }
          }
          return [debit, credit] as const;
        })(),
      );
      const rows: Row[] = [
        { label: `Saldo inicial al ${from}`, _header: true },
        { date: from, entry: '', description: 'Saldo inicial', debit: null, credit: null, balance: running },
      ];
      for (const entry of [...entriesInRange].sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.number).localeCompare(String(b.number)))) {
        for (const line of entry.lines ?? []) {
          if (line.accountId !== account.id) continue;
          running = money(running + naturalBalance(account.type, num(line.debit), num(line.credit)));
          rows.push({
            date: entry.date,
            entry: entry.number,
            description: line.description || entry.description,
            debit: num(line.debit),
            credit: num(line.credit),
            balance: running,
          });
        }
      }
      rows.push(totalRow('Totales del período', {
        debit: money(rows.reduce((acc, row) => acc + num(row.debit), 0)),
        credit: money(rows.reduce((acc, row) => acc + num(row.credit), 0)),
        balance: running,
      }));
      return baseDataset('ledger', 'Libro Mayor', `${account.code} · ${account.name} · Del ${from} al ${to}`, [
        { key: 'date', label: 'Fecha', type: 'date' },
        { key: 'entry', label: 'Asiento' },
        { key: 'description', label: 'Descripción' },
        { key: 'debit', label: 'Débito', type: 'currency', align: 'right' },
        { key: 'credit', label: 'Crédito', type: 'currency', align: 'right' },
        { key: 'balance', label: 'Saldo', type: 'currency', align: 'right' },
      ], rows);
    }
    case 'trial-balance': {
      const rows: Row[] = [];
      for (const account of [...state.accounts].sort((a, b) => String(a.code).localeCompare(String(b.code)))) {
        let openingDebit = 0;
        let openingCredit = 0;
        let debit = 0;
        let credit = 0;
        for (const entry of state.journalEntries) {
          if (entry.status !== 'POSTED') continue;
          for (const line of entry.lines ?? []) {
            if (line.accountId !== account.id) continue;
            if (dateOnly(entry.date) < from) {
              openingDebit += num(line.debit);
              openingCredit += num(line.credit);
            } else if (dateOnly(entry.date) <= to) {
              debit += num(line.debit);
              credit += num(line.credit);
            }
          }
        }
        const opening = naturalBalance(account.type, openingDebit, openingCredit);
        const closing = money(opening + naturalBalance(account.type, debit, credit));
        if (opening || debit || credit || closing) {
          rows.push({ code: account.code, name: account.name, opening, debit: money(debit), credit: money(credit), closing });
        }
      }
      rows.push(totalRow('Totales', {
        opening: money(rows.reduce((acc, row) => acc + num(row.opening), 0)),
        debit: money(rows.reduce((acc, row) => acc + num(row.debit), 0)),
        credit: money(rows.reduce((acc, row) => acc + num(row.credit), 0)),
        closing: money(rows.reduce((acc, row) => acc + num(row.closing), 0)),
      }));
      return baseDataset('trial-balance', 'Balanza de Comprobación', `Del ${from} al ${to}`, [
        { key: 'code', label: 'Código' },
        { key: 'name', label: 'Cuenta' },
        { key: 'opening', label: 'Saldo inicial', type: 'currency', align: 'right' },
        { key: 'debit', label: 'Débitos', type: 'currency', align: 'right' },
        { key: 'credit', label: 'Créditos', type: 'currency', align: 'right' },
        { key: 'closing', label: 'Saldo final', type: 'currency', align: 'right' },
      ], rows);
    }
    case 'balance-sheet': {
      const section = (label: string, type: string) => {
        const rows: Row[] = [{ label, _header: true }];
        for (const account of state.accounts.filter((item) => item.isPostable && item.type === type)) {
          const amount = naturalBalance(type, 0, -balanceOf(state, account.id, null, to));
          if (!amount) continue;
          rows.push({ code: account.code, name: account.name, amount });
        }
        return rows;
      };
      const assets = section('Activos', 'ASSET');
      const liabilities = section('Pasivos', 'LIABILITY');
      const equity = section('Patrimonio', 'EQUITY');
      const income = state.accounts.filter((a) => a.isPostable && a.type === 'INCOME').reduce((acc, a) => acc + Math.abs(balanceOf(state, a.id, null, to)), 0);
      const costs = state.accounts.filter((a) => a.isPostable && a.type === 'COST').reduce((acc, a) => acc + Math.abs(balanceOf(state, a.id, null, to)), 0);
      const expenses = state.accounts.filter((a) => a.isPostable && a.type === 'EXPENSE').reduce((acc, a) => acc + Math.abs(balanceOf(state, a.id, null, to)), 0);
      const result = money(income - costs - expenses);
      equity.push({ code: '', name: 'Resultado del ejercicio', amount: result });
      const total = (rows: Row[]) => money(rows.filter((r) => !r._header).reduce((acc, r) => acc + num(r.amount), 0));
      const rows = [
        ...assets,
        totalRow('Total activos', { amount: total(assets) }),
        ...liabilities,
        totalRow('Total pasivos', { amount: total(liabilities) }),
        ...equity,
        totalRow('Total patrimonio', { amount: total(equity) }),
      ];
      return baseDataset('balance-sheet', 'Balance de Situación', `Al ${to}`, [
        { key: 'code', label: 'Código' },
        { key: 'name', label: 'Cuenta' },
        { key: 'amount', label: 'Importe', type: 'currency', align: 'right' },
      ], rows);
    }
    case 'income-statement': {
      const rows: Row[] = [];
      for (const type of ['INCOME', 'COST', 'EXPENSE']) {
        rows.push({ label: type === 'INCOME' ? 'Ingresos' : type === 'COST' ? 'Costos' : 'Gastos', _header: true });
        for (const account of state.accounts.filter((item) => item.isPostable && item.type === type)) {
          const amount = Math.abs(balanceOf(state, account.id, from, to));
          if (!amount) continue;
          rows.push({ code: account.code, name: account.name, amount });
        }
      }
      const income = state.accounts.filter((a) => a.type === 'INCOME').reduce((acc, a) => acc + Math.abs(balanceOf(state, a.id, from, to)), 0);
      const costs = state.accounts.filter((a) => a.type === 'COST').reduce((acc, a) => acc + Math.abs(balanceOf(state, a.id, from, to)), 0);
      const expenses = state.accounts.filter((a) => a.type === 'EXPENSE').reduce((acc, a) => acc + Math.abs(balanceOf(state, a.id, from, to)), 0);
      const net = money(income - costs - expenses);
      rows.push(totalRow('Utilidad neta', { amount: net }));
      return baseDataset('income-statement', 'Estado de Resultados', `Del ${from} al ${to} · Margen ${income ? money((net / income) * 100) : 0}%`, [
        { key: 'code', label: 'Código' },
        { key: 'name', label: 'Cuenta' },
        { key: 'amount', label: 'Importe', type: 'currency', align: 'right' },
      ], rows);
    }
    case 'invoices': {
      const rows: Row[] = state.invoices
        .filter((invoice) => inRange(invoice.date, from, to))
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))
        .map((invoice) => {
          const customer = state.customers.find((item) => item.id === invoice.customerId);
          return {
            number: invoice.number,
            date: invoice.date,
            customer: customer?.name ?? '',
            status: STATUS_LABEL[invoice.status] ?? invoice.status,
            total: num(invoice.total),
            paid: num(invoice.paidAmount),
            balance: invoiceBalance(invoice),
          };
        });
      rows.push(totalRow('Totales', {
        total: money(rows.reduce((acc, row) => acc + num(row.total), 0)),
        paid: money(rows.reduce((acc, row) => acc + num(row.paid), 0)),
        balance: money(rows.reduce((acc, row) => acc + num(row.balance), 0)),
      }));
      return baseDataset('invoices', 'Registro de Facturas', `Del ${from} al ${to}`, [
        { key: 'number', label: 'Factura' },
        { key: 'date', label: 'Fecha', type: 'date' },
        { key: 'customer', label: 'Cliente' },
        { key: 'status', label: 'Estado' },
        { key: 'total', label: 'Total', type: 'currency', align: 'right' },
        { key: 'paid', label: 'Cobrado', type: 'currency', align: 'right' },
        { key: 'balance', label: 'Saldo', type: 'currency', align: 'right' },
      ], rows);
    }
    case 'receivables': {
      const limit = to;
      const rows: Row[] = state.customers
        .map((customer) => {
          const pending = state.invoices.filter(
            (invoice) =>
              invoice.customerId === customer.id &&
              !['VOID', 'DRAFT'].includes(invoice.status) &&
              invoiceBalance(invoice) > 0.009 &&
              dateOnly(invoice.date) <= limit,
          );
          const overdue = pending.filter((invoice) => dateOnly(invoice.dueDate) < todayISO());
          return {
            customer: customer.name,
            taxId: customer.taxId ?? '',
            invoices: pending.length,
            overdue: overdue.length,
            balance: money(pending.reduce((acc, invoice) => acc + invoiceBalance(invoice), 0)),
            overdueBalance: money(overdue.reduce((acc, invoice) => acc + invoiceBalance(invoice), 0)),
          };
        })
        .filter((row) => row.invoices > 0);
      rows.push(totalRow('Totales', {
        balance: money(rows.reduce((acc, row) => acc + row.balance, 0)),
        overdueBalance: money(rows.reduce((acc, row) => acc + row.overdueBalance, 0)),
      }));
      return baseDataset('receivables', 'Cuentas por Cobrar', `Al ${to}`, [
        { key: 'customer', label: 'Cliente' },
        { key: 'taxId', label: 'Identificación' },
        { key: 'invoices', label: 'Facturas', type: 'number', align: 'right' },
        { key: 'overdue', label: 'Vencidas', type: 'number', align: 'right' },
        { key: 'balance', label: 'Saldo', type: 'currency', align: 'right' },
        { key: 'overdueBalance', label: 'Vencido', type: 'currency', align: 'right' },
      ], rows);
    }
    case 'stock': {
      const rows: Row[] = state.inventoryStock.map((row) => {
        const product = state.products.find((item) => item.id === row.productId);
        const warehouse = state.warehouses.find((item) => item.id === row.warehouseId);
        return {
          warehouse: warehouse?.name ?? '',
          code: product?.code ?? '',
          name: product?.name ?? '',
          quantity: num(row.quantity),
          averageCost: num(row.averageCost),
          value: money(num(row.quantity) * num(row.averageCost)),
        };
      });
      rows.push(totalRow('Totales', { value: money(rows.reduce((acc, row) => acc + row.value, 0)) }));
      return baseDataset('stock', 'Valoración de Inventarios', 'Existencias al día de hoy', [
        { key: 'warehouse', label: 'Almacén' },
        { key: 'code', label: 'Código' },
        { key: 'name', label: 'Producto' },
        { key: 'quantity', label: 'Cantidad', type: 'number', align: 'right' },
        { key: 'averageCost', label: 'Costo promedio', type: 'currency', align: 'right' },
        { key: 'value', label: 'Valor', type: 'currency', align: 'right' },
      ], rows);
    }
    case 'fixed-assets': {
      const rows: Row[] = state.fixedAssets.map((asset) => ({
        code: asset.code,
        name: asset.name,
        category: asset.category,
        acquisitionDate: asset.acquisitionDate,
        cost: num(asset.cost),
        accumulatedDepreciation: num(asset.accumulatedDepreciation),
        bookValue: money(num(asset.cost) - num(asset.accumulatedDepreciation)),
        status: STATUS_LABEL[asset.status] ?? asset.status,
      }));
      rows.push(totalRow('Totales', {
        cost: money(rows.reduce((acc, row) => acc + row.cost, 0)),
        accumulatedDepreciation: money(rows.reduce((acc, row) => acc + row.accumulatedDepreciation, 0)),
        bookValue: money(rows.reduce((acc, row) => acc + row.bookValue, 0)),
      }));
      return baseDataset('fixed-assets', 'Registro de Activos Fijos', 'Activos registrados', [
        { key: 'code', label: 'Código' },
        { key: 'name', label: 'Activo' },
        { key: 'category', label: 'Categoría' },
        { key: 'acquisitionDate', label: 'Adquisición', type: 'date' },
        { key: 'cost', label: 'Costo', type: 'currency', align: 'right' },
        { key: 'accumulatedDepreciation', label: 'Depreciación', type: 'currency', align: 'right' },
        { key: 'bookValue', label: 'Valor neto', type: 'currency', align: 'right' },
        { key: 'status', label: 'Estado' },
      ], rows);
    }
    case 'depreciation': {
      const rows: Row[] = state.fixedAssets.flatMap((asset) =>
        (asset.depreciations ?? [])
          .filter((depreciation: Row) => inRange(depreciation.date, from, to))
          .map((depreciation: Row) => ({
            period: depreciation.period,
            date: depreciation.date,
            asset: `${asset.code} · ${asset.name}`,
            category: asset.category,
            amount: num(depreciation.amount),
          })),
      );
      rows.push(totalRow('Totales', { amount: money(rows.reduce((acc, row) => acc + row.amount, 0)) }));
      return baseDataset('depreciation', 'Depreciaciones', `Del ${from} al ${to}`, [
        { key: 'period', label: 'Período' },
        { key: 'date', label: 'Fecha', type: 'date' },
        { key: 'asset', label: 'Activo' },
        { key: 'category', label: 'Categoría' },
        { key: 'amount', label: 'Importe', type: 'currency', align: 'right' },
      ], rows);
    }
    case 'employees': {
      const rows = state.employees.map((employee) => ({
        code: employee.code,
        name: `${employee.firstName} ${employee.lastName}`,
        position: employee.position,
        department: employee.department,
        contractType: employee.contractType,
        hireDate: employee.hireDate,
        active: employee.active ? 'Activo' : 'Inactivo',
      }));
      return baseDataset('employees', 'Plantilla de Empleados', `${rows.length} trabajadores registrados`, [
        { key: 'code', label: 'Código' },
        { key: 'name', label: 'Trabajador' },
        { key: 'position', label: 'Cargo' },
        { key: 'department', label: 'Departamento' },
        { key: 'contractType', label: 'Contrato' },
        { key: 'hireDate', label: 'Alta', type: 'date' },
        { key: 'active', label: 'Estado' },
      ], rows);
    }
    case 'payroll': {
      const periodId = ctx.query.get('payrollPeriodId');
      const periods = periodId
        ? state.payrollPeriods.filter((period) => period.id === periodId)
        : state.payrollPeriods.filter((period) => (period.items ?? []).length);
      const rows: Row[] = [];
      for (const period of periods) {
        for (const item of period.items ?? []) {
          const employee = state.employees.find((row) => row.id === item.employeeId);
          rows.push({
            period: period.name,
            employee: employee ? `${employee.firstName} ${employee.lastName}` : '',
            position: employee?.position ?? '',
            daysWorked: num(item.daysWorked),
            grossPay: num(item.grossPay),
            taxDeduction: num(item.taxDeduction),
            socialSecurity: num(item.socialSecurity),
            netPay: num(item.netPay),
          });
        }
      }
      rows.push(totalRow('Totales', {
        grossPay: money(rows.reduce((acc, row) => acc + row.grossPay, 0)),
        taxDeduction: money(rows.reduce((acc, row) => acc + row.taxDeduction, 0)),
        socialSecurity: money(rows.reduce((acc, row) => acc + row.socialSecurity, 0)),
        netPay: money(rows.reduce((acc, row) => acc + row.netPay, 0)),
      }));
      return baseDataset('payroll', 'Resumen de Nómina', periods.map((period) => period.name).join(', ') || 'Sin períodos calculados', [
        { key: 'period', label: 'Período' },
        { key: 'employee', label: 'Trabajador' },
        { key: 'position', label: 'Cargo' },
        { key: 'daysWorked', label: 'Días', type: 'number', align: 'right' },
        { key: 'grossPay', label: 'Bruto', type: 'currency', align: 'right' },
        { key: 'taxDeduction', label: 'Impuesto', type: 'currency', align: 'right' },
        { key: 'socialSecurity', label: 'Seg. social', type: 'currency', align: 'right' },
        { key: 'netPay', label: 'Neto', type: 'currency', align: 'right' },
      ], rows);
    }
    case 'budget-execution': {
      const budgetId = ctx.query.get('budgetId');
      const budgets = budgetId ? state.budgets.filter((budget) => budget.id === budgetId) : state.budgets;
      const rows: Row[] = [];
      for (const budget of budgets) {
        for (const line of budget.lines ?? []) {
          const account = state.accounts.find((item) => item.id === line.accountId);
          let actual = 0;
          for (const entry of entriesInRange) {
            for (const journalLine of entry.lines ?? []) {
              if (journalLine.accountId !== line.accountId) continue;
              if (line.costCenterId && journalLine.costCenterId !== line.costCenterId) continue;
              actual += num(journalLine.debit) - num(journalLine.credit);
            }
          }
          const budgeted = num(line.annualAmount);
          rows.push({
            budget: budget.name,
            code: account?.code ?? '',
            name: account?.name ?? '',
            budgeted,
            actual: money(actual),
            available: money(budgeted - actual),
            execution: budgeted > 0 ? money((actual / budgeted) * 100) : 0,
          });
        }
      }
      rows.push(totalRow('Totales', {
        budgeted: money(rows.reduce((acc, row) => acc + row.budgeted, 0)),
        actual: money(rows.reduce((acc, row) => acc + row.actual, 0)),
        available: money(rows.reduce((acc, row) => acc + row.available, 0)),
      }));
      return baseDataset('budget-execution', 'Ejecución Presupuestaria', `Del ${from} al ${to}`, [
        { key: 'budget', label: 'Presupuesto' },
        { key: 'code', label: 'Código' },
        { key: 'name', label: 'Cuenta' },
        { key: 'budgeted', label: 'Presupuestado', type: 'currency', align: 'right' },
        { key: 'actual', label: 'Ejecutado', type: 'currency', align: 'right' },
        { key: 'available', label: 'Disponible', type: 'currency', align: 'right' },
        { key: 'execution', label: 'Ejecución', type: 'percent', align: 'right' },
      ], rows);
    }
    case 'energy': {
      const rows: Row[] = state.energyConsumptions
        .filter((item) => inRange(item.date, from, to))
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))
        .map((item) => {
          const equipment = state.energyEquipment.find((eq) => eq.id === item.equipmentId);
          return {
            number: item.number,
            date: item.date,
            type: item.type,
            area: item.area,
            equipment: equipment?.name ?? '',
            quantity: num(item.quantity),
            unit: item.unit,
            cost: num(item.cost),
          };
        });
      rows.push(totalRow('Totales', { cost: money(rows.reduce((acc, row) => acc + row.cost, 0)) }));
      return baseDataset('energy', 'Consumos Energéticos', `Del ${from} al ${to}`, [
        { key: 'number', label: 'No.' },
        { key: 'date', label: 'Fecha', type: 'date' },
        { key: 'type', label: 'Tipo' },
        { key: 'area', label: 'Área' },
        { key: 'equipment', label: 'Equipo' },
        { key: 'quantity', label: 'Cantidad', type: 'number', align: 'right' },
        { key: 'unit', label: 'Unidad' },
        { key: 'cost', label: 'Costo', type: 'currency', align: 'right' },
      ], rows);
    }
    case 'cashbook': {
      const bankId = ctx.query.get('bankAccountId');
      const rows: Row[] = [
        ...state.receipts
          .filter((item) => inRange(item.date, from, to) && (!bankId || item.bankAccountId === bankId))
          .map((item) => ({
            date: item.date,
            number: item.number,
            kind: 'Cobro',
            description: state.customers.find((c) => c.id === item.customerId)?.name ?? '',
            amount: num(item.amount),
            reconciled: item.reconciled ? 'Sí' : 'No',
          })),
        ...state.payments
          .filter((item) => inRange(item.date, from, to) && (!bankId || item.bankAccountId === bankId))
          .map((item) => ({
            date: item.date,
            number: item.number,
            kind: 'Pago',
            description: item.beneficiary,
            amount: -num(item.amount),
            reconciled: item.reconciled ? 'Sí' : 'No',
          })),
      ].sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.number).localeCompare(String(b.number)));
      rows.push(totalRow('Totales', { amount: money(rows.reduce((acc, row) => acc + num(row.amount), 0)) }));
      return baseDataset('cashbook', 'Libro de Caja y Bancos', `Del ${from} al ${to}`, [
        { key: 'date', label: 'Fecha', type: 'date' },
        { key: 'number', label: 'Documento' },
        { key: 'kind', label: 'Tipo' },
        { key: 'description', label: 'Descripción' },
        { key: 'amount', label: 'Importe', type: 'currency', align: 'right' },
        { key: 'reconciled', label: 'Conciliado' },
      ], rows);
    }
    case 'system-users': {
      const rows = state.users.map((user) => {
        const role = roleOf(state, user);
        return {
          username: user.username,
          fullName: user.fullName,
          role: role.name,
          department: user.department ?? '',
          active: user.active ? 'Activo' : 'Inactivo',
          lastLoginAt: user.lastLoginAt ?? '',
        };
      });
      return baseDataset('system-users', 'Usuarios del Sistema', `${rows.length} usuarios registrados`, [
        { key: 'username', label: 'Usuario' },
        { key: 'fullName', label: 'Nombre' },
        { key: 'role', label: 'Rol' },
        { key: 'department', label: 'Departamento' },
        { key: 'active', label: 'Estado' },
        { key: 'lastLoginAt', label: 'Último acceso', type: 'date' },
      ], rows);
    }
    case 'audit-log': {
      const rows = state.auditLogs
        .filter((log) => inRange(log.createdAt, from, to))
        .slice(0, 300)
        .map((log) => ({
          createdAt: log.createdAt,
          userName: log.userName,
          module: MODULE_LABELS[log.module] ?? log.module,
          action: log.action,
          entity: log.entity ?? '',
        }));
      return baseDataset('audit-log', 'Bitácora de Auditoría', `Del ${from} al ${to}`, [
        { key: 'createdAt', label: 'Fecha', type: 'date' },
        { key: 'userName', label: 'Usuario' },
        { key: 'module', label: 'Módulo' },
        { key: 'action', label: 'Acción' },
        { key: 'entity', label: 'Entidad' },
      ], rows);
    }
    default:
      return null;
  }
};

get('/reports', (ctx) =>
  json(reportCatalogFor(ctx.user).map(({ slug, title, description, category, params }) => ({ slug, title, description, category, params }))),
);

get('/reports/:slug', (ctx) => {
  const definition = REPORT_CATALOG.find((item) => item.slug === ctx.params[0]);
  if (!definition) return failure(404, 'Reporte no encontrado.');
  if (!reportUserHas(ctx.user, definition.permission)) return failure(403, 'No tiene permiso para consultar este reporte.');
  const dataset = buildReport(ctx, definition.slug);
  if (!dataset) return failure(400, 'No fue posible generar el reporte con los parámetros indicados.');
  const role = ctx.user ? roleOf(ctx.state, ctx.user) : null;
  const worker = {
    department: ctx.user?.department ?? role?.department ?? 'General',
    role: role?.name ?? '',
    fullName: ctx.user?.fullName ?? '',
    idNumber: ctx.user?.idNumber ?? '',
  };
  const identifier = `SiHGEM-${worker.idNumber || worker.fullName || 'demo'}`.slice(0, 80);
  return json({ ...dataset, print: { worker, identifier, qr: pseudoQr(identifier) } });
});

get('/reports/:slug/export', (ctx) => {
  const definition = REPORT_CATALOG.find((item) => item.slug === ctx.params[0]);
  if (!definition) return failure(404, 'Reporte no encontrado.');
  if (!reportUserHas(ctx.user, definition.permission)) return failure(403, 'No tiene permiso para consultar este reporte.');
  const format = String(ctx.query.get('format') ?? 'pdf').toLowerCase();
  if (format !== 'pdf' && format !== 'xls' && format !== 'xlsx') {
    return failure(400, 'Formato de exportación no válido. Use pdf o xls.');
  }
  if (ctx.user?.roleCode === 'AUDITOR' && format !== 'pdf') return failure(403, 'El rol Auditor solo puede exportar reportes en PDF.');
  const dataset = buildReport(ctx, definition.slug);
  if (!dataset) return failure(400, 'No fue posible generar el reporte.');
  const stamp = todayISO();
  const filename = `SiHGEM-${dataset.slug}-${stamp}`;
  if (format === 'xls' || format === 'xlsx') {
    const head = (dataset.columns as Row[]).map((column) => `<th>${escapeHtml(column.label)}</th>`).join('');
    const body = (dataset.rows as Row[])
      .map(
        (row) =>
          `<tr>${(dataset.columns as Row[])
            .map((column, index) => {
              const value = index === 0 && row[column.key] === undefined ? row.label ?? '' : row[column.key] ?? '';
              return `<td>${escapeHtml(String(value))}</td>`;
            })
            .join('')}</tr>`,
      )
      .join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"></head><body><h2>${escapeHtml(String(dataset.title))}</h2><p>${escapeHtml(String(dataset.subtitle))}</p><table border="1"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`;
    return blobResponse(html, 'application/vnd.ms-excel', `${filename}.xls`);
  }
  const lines = (dataset.rows as Row[]).slice(0, 80).map((row) =>
    (dataset.columns as Row[])
      .map((column, index) => {
        const value = index === 0 && row[column.key] === undefined ? row.label ?? '' : row[column.key] ?? '';
        return String(value);
      })
      .join(' · '),
  );
  return blobResponse(buildSimplePdf(String(dataset.title), [String(dataset.subtitle), '', ...lines]), 'application/pdf', `${filename}.pdf`);
});

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const buildSimplePdf = (title: string, lines: string[]): string => {
  const ascii = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\x20-\x7e]/g, '-');
  const escape = (value: string) => ascii(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const contentLines = [title, '', ...lines]
    .slice(0, 70)
    .map((line, index) => `BT /F1 8 Tf 36 ${806 - index * 11} Td (${escape(line.slice(0, 150))}) Tj ET`);
  const content = contentLines.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return pdf;
};

// ── Copias de seguridad ──────────────────────────────────────
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let value = n;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[n] = value >>> 0;
  }
  return table;
})();

const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

const zipStore = (name: string, data: Uint8Array): Uint8Array => {
  const encoder = new TextEncoder();
  const nameBytes = encoder.encode(name);
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const crc = crc32(data);
  const local = new Uint8Array(30 + nameBytes.length + data.length);
  const localView = new DataView(local.buffer);
  localView.setUint32(0, 0x04034b50, true);
  localView.setUint16(4, 20, true);
  localView.setUint16(6, 0, true);
  localView.setUint16(8, 0, true);
  localView.setUint16(10, dosTime, true);
  localView.setUint16(12, dosDate, true);
  localView.setUint32(14, crc, true);
  localView.setUint32(18, data.length, true);
  localView.setUint32(22, data.length, true);
  localView.setUint16(26, nameBytes.length, true);
  localView.setUint16(28, 0, true);
  local.set(nameBytes, 30);
  local.set(data, 30 + nameBytes.length);

  const central = new Uint8Array(46 + nameBytes.length);
  const centralView = new DataView(central.buffer);
  centralView.setUint32(0, 0x02014b50, true);
  centralView.setUint16(4, 20, true);
  centralView.setUint16(6, 20, true);
  centralView.setUint16(8, 0, true);
  centralView.setUint16(10, 0, true);
  centralView.setUint16(12, dosTime, true);
  centralView.setUint16(14, dosDate, true);
  centralView.setUint32(16, crc, true);
  centralView.setUint32(20, data.length, true);
  centralView.setUint32(24, data.length, true);
  centralView.setUint16(28, nameBytes.length, true);
  centralView.setUint32(42, 0, true);
  central.set(nameBytes, 46);

  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(8, 1, true);
  endView.setUint16(10, 1, true);
  endView.setUint32(12, central.length, true);
  endView.setUint32(16, local.length, true);

  const output = new Uint8Array(local.length + central.length + end.length);
  output.set(local, 0);
  output.set(central, local.length);
  output.set(end, local.length + central.length);
  return output;
};

const unzipFirst = async (bytes: Uint8Array): Promise<{ name: string; data: Uint8Array } | null> => {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let index = bytes.length - 22; index >= Math.max(0, bytes.length - 65558); index -= 1) {
    if (view.getUint32(index, true) === 0x06054b50) {
      eocd = index;
      break;
    }
  }
  if (eocd < 0) return null;
  const entries = view.getUint16(eocd + 10, true);
  if (!entries) return null;
  const centralOffset = view.getUint32(eocd + 16, true);
  const method = view.getUint16(centralOffset + 10, true);
  const compressedSize = view.getUint32(centralOffset + 20, true);
  const nameLength = view.getUint16(centralOffset + 28, true);
  const extraLength = view.getUint16(centralOffset + 30, true);
  const commentLength = view.getUint16(centralOffset + 32, true);
  const localOffset = view.getUint32(centralOffset + 42, true);
  const decoder = new TextDecoder();
  const name = decoder.decode(bytes.subarray(centralOffset + 46, centralOffset + 46 + nameLength));
  const localNameLength = view.getUint16(localOffset + 26, true);
  const localExtraLength = view.getUint16(localOffset + 28, true);
  const dataStart = localOffset + 30 + localNameLength + localExtraLength;
  let data = bytes.slice(dataStart, dataStart + compressedSize);
  if (method === 8) {
    try {
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      data = new Uint8Array(await new Response(stream).arrayBuffer());
    } catch {
      return null;
    }
  } else if (method !== 0) {
    return null;
  }
  void extraLength;
  void commentLength;
  return { name, data };
};

const BACKUP_MODULES: Array<{ key: string; label: string; file: string; tables: Array<{ table: string; collection: keyof DemoState }> }> = [
  { key: 'security', label: 'Seguridad y Auditoría', file: 'Seguridad', tables: [{ table: 'roles', collection: 'roles' }, { table: 'permissions', collection: 'permissions' }, { table: 'users', collection: 'users' }, { table: 'audit_logs', collection: 'auditLogs' }] },
  { key: 'config', label: 'Configuración', file: 'Configuracion', tables: [{ table: 'entity_config', collection: 'entity' }, { table: 'fiscal_years', collection: 'fiscalYears' }, { table: 'accounts', collection: 'accounts' }, { table: 'cost_centers', collection: 'costCenters' }, { table: 'expense_elements', collection: 'expenseElements' }] },
  { key: 'accounting', label: 'Contabilidad', file: 'Contabilidad', tables: [{ table: 'journal_entries', collection: 'journalEntries' }] },
  { key: 'billing', label: 'Facturación', file: 'Facturacion', tables: [{ table: 'customers', collection: 'customers' }, { table: 'invoices', collection: 'invoices' }, { table: 'credit_notes', collection: 'creditNotes' }] },
  { key: 'finance', label: 'Finanzas', file: 'Finanzas', tables: [{ table: 'bank_accounts', collection: 'bankAccounts' }, { table: 'receipts', collection: 'receipts' }, { table: 'payments', collection: 'payments' }, { table: 'loans', collection: 'loans' }] },
  { key: 'inventory', label: 'Inventarios', file: 'Inventarios', tables: [{ table: 'products', collection: 'products' }, { table: 'warehouses', collection: 'warehouses' }, { table: 'inventory_stock', collection: 'inventoryStock' }, { table: 'inventory_movements', collection: 'inventoryMovements' }] },
  { key: 'assets', label: 'Activos Fijos', file: 'Activos', tables: [{ table: 'fixed_assets', collection: 'fixedAssets' }] },
  { key: 'payroll', label: 'Nómina', file: 'Nomina', tables: [{ table: 'employees', collection: 'employees' }, { table: 'payroll_settings', collection: 'payrollSettings' }, { table: 'payroll_periods', collection: 'payrollPeriods' }] },
  { key: 'budgets', label: 'Presupuestos', file: 'Presupuestos', tables: [{ table: 'budgets', collection: 'budgets' }] },
  { key: 'costs', label: 'Costos', file: 'Costos', tables: [{ table: 'cost_distributions', collection: 'costDistributions' }, { table: 'production_costs', collection: 'productionCosts' }] },
  { key: 'energy', label: 'Gestión Energética', file: 'Energia', tables: [{ table: 'energy_equipment', collection: 'energyEquipment' }, { table: 'energy_consumptions', collection: 'energyConsumptions' }, { table: 'vehicles', collection: 'vehicles' }, { table: 'trip_sheets', collection: 'trips' }] },
];

const TABLE_COLLECTION = new Map<string, keyof DemoState>();
for (const module of BACKUP_MODULES) for (const table of module.tables) TABLE_COLLECTION.set(table.table, table.collection);

const storedBackups: Array<{ name: string; data: Uint8Array; createdAt: string }> = [];

const xmlEscape = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const xmlUnescape = (value: string): string =>
  value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

const serializeValue = (value: unknown): { text?: string; type?: string; isNull?: boolean } => {
  if (value === null || value === undefined) return { isNull: true };
  if (typeof value === 'number') return { text: String(value), type: 'number' };
  if (typeof value === 'boolean') return { text: value ? 'true' : 'false', type: 'boolean' };
  if (typeof value === 'object') return { text: JSON.stringify(value), type: 'json' };
  return { text: String(value) };
};

const backupXml = (scope: string, user: string): string => {
  const state = loadState();
  const modules = scope === 'general' ? BACKUP_MODULES : BACKUP_MODULES.filter((module) => module.key === scope);
  if (!modules.length) throw new Error('Módulo de respaldo no válido.');
  const lines: string[] = [
    '<?xml version="1.0" encoding="utf-8"?>',
    `<SiHGEM scope="${xmlEscape(scope)}" module="${xmlEscape(scope === 'general' ? '' : modules[0].file)}" user="${xmlEscape(user)}" createdAt="${new Date().toISOString()}">`,
  ];
  for (const module of modules) {
    for (const { table, collection } of module.tables) {
      const value = state[collection];
      const rows: Row[] = Array.isArray(value) ? value : value ? [value] : [];
      lines.push(`  <table name="${table}">`);
      for (const row of rows) {
        lines.push('    <row>');
        for (const [field, fieldValue] of Object.entries(row)) {
          if (field === 'demoPassword' || field === 'passwordHash') continue;
          const serialized = serializeValue(fieldValue);
          if (serialized.isNull) {
            lines.push(`      <field name="${xmlEscape(field)}" null="true" />`);
          } else {
            const type = serialized.type ? ` type="${serialized.type}"` : '';
            lines.push(`      <field name="${xmlEscape(field)}"${type}>${xmlEscape(serialized.text ?? '')}</field>`);
          }
        }
        lines.push('    </row>');
      }
      lines.push('  </table>');
    }
  }
  lines.push('</SiHGEM>');
  return lines.join('\n');
};

const parseBackupXml = (xml: string): { scope: string; module: string; user: string; createdAt: string; tables: Array<{ name: string; rows: Row[] }> } => {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const root = doc.documentElement;
  if (!root || !['SiHGEM', 'SHGEM'].includes(root.tagName)) throw new Error('El XML del respaldo no tiene la estructura de SiHGEM.');
  const tables = [...root.querySelectorAll('table')].map((table) => ({
    name: table.getAttribute('name') ?? '',
    rows: [...table.querySelectorAll('row')].map((row) => {
      const record: Row = {};
      for (const field of [...row.querySelectorAll('field')]) {
        const name = field.getAttribute('name') ?? '';
        if (!name) continue;
        if (field.getAttribute('null') === 'true') {
          record[name] = null;
          continue;
        }
        const text = xmlUnescape(field.textContent ?? '');
        const type = field.getAttribute('type');
        if (type === 'number') record[name] = Number(text);
        else if (type === 'boolean') record[name] = text === 'true';
        else if (type === 'json') {
          try {
            record[name] = JSON.parse(text);
          } catch {
            record[name] = text;
          }
        } else record[name] = text;
      }
      return record;
    }),
  }));
  return {
    scope: root.getAttribute('scope') ?? '',
    module: root.getAttribute('module') ?? '',
    user: root.getAttribute('user') ?? '',
    createdAt: root.getAttribute('createdAt') ?? '',
    tables,
  };
};

get('/backups/modules', (ctx) => json(BACKUP_MODULES.map(({ key, label, file }) => ({ key, label, file }))));

get('/backups/files', () =>
  json(
    [...storedBackups]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((file) => ({ name: file.name, size: file.data.length, createdAt: file.createdAt })),
  ),
);

get('/backups/files/:name', (ctx) => {
  const file = storedBackups.find((item) => item.name === ctx.params[0]);
  if (!file) return failure(404, 'Copia no encontrada.');
  return blobResponse(file.data, 'application/zip', file.name);
});

get('/backups/export', (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const scope = String(ctx.query.get('scope') ?? 'general');
  const user = ctx.user?.username ?? 'Usuario';
  const xml = backupXml(scope, user);
  const stamp = todayISO();
  const module = scope === 'general' ? null : BACKUP_MODULES.find((item) => item.key === scope);
  const name = `SiHGEM_Backup_${user.replace(/[^A-Za-z0-9_-]/g, '') || 'Usuario'}_${stamp}${module ? `_${module.file}` : ''}.zip`;
  const data = zipStore('SiHGEM_Backup.xml', new TextEncoder().encode(xml));
  storedBackups.unshift({ name, data, createdAt: new Date().toISOString() });
  audit(ctx.state, ctx.user, { module: 'backups', action: 'EXPORT', entity: 'Backup', detail: { scope } });
  save(ctx.state);
  return blobResponse(data, 'application/zip', name);
});

post('/backups/restore', async (ctx) => {
  const den = requireAuth(ctx);
  if (den) return den;
  const bytes: Uint8Array | null =
    ctx.raw instanceof Uint8Array
      ? ctx.raw
      : ctx.raw instanceof ArrayBuffer
        ? new Uint8Array(ctx.raw)
        : null;
  if (!bytes || !bytes.length) return failure(400, 'Envíe el archivo ZIP de respaldo en el cuerpo de la petición.');
  const entry = await unzipFirst(bytes);
  if (!entry) return failure(400, 'No fue posible leer el ZIP. Use una copia generada por SiHGEM.');
  let parsed: ReturnType<typeof parseBackupXml>;
  try {
    parsed = parseBackupXml(new TextDecoder().decode(entry.data));
  } catch (error) {
    return failure(400, error instanceof Error ? error.message : 'El XML del respaldo no es válido.');
  }
  const reports = new Map<string, { table: string; inserted: number; skipped: number; failed: number; error?: string }>();
  for (const table of parsed.tables) {
    const collection = TABLE_COLLECTION.get(table.name);
    const report = { table: table.name, inserted: 0, skipped: 0, failed: 0 } as { table: string; inserted: number; skipped: number; failed: number; error?: string };
    if (!collection) {
      report.failed = table.rows.length;
      report.error = 'Tabla no soportada por la demostración.';
      if (table.rows.length) reports.set(table.name, report);
      continue;
    }
    const target = ctx.state[collection];
    for (const row of table.rows) {
      try {
        if (Array.isArray(target)) {
          if (row.id && target.some((item: Row) => item.id === row.id)) {
            report.skipped += 1;
          } else {
            target.push(row);
            report.inserted += 1;
          }
        } else if (row.id && target && (target as Row).id === row.id) {
          report.skipped += 1;
        } else {
          (ctx.state as unknown as Row)[collection] = row;
          report.inserted += 1;
        }
      } catch (error) {
        report.failed += 1;
        report.error = report.error ?? (error instanceof Error ? error.message : 'Error al insertar.');
      }
    }
    if (report.inserted + report.skipped + report.failed > 0) reports.set(table.name, report);
  }
  const tables = [...reports.values()];
  const totals = tables.reduce(
    (acc, report) => ({
      inserted: acc.inserted + report.inserted,
      skipped: acc.skipped + report.skipped,
      failed: acc.failed + report.failed,
    }),
    { inserted: 0, skipped: 0, failed: 0 },
  );
  audit(ctx.state, ctx.user, { module: 'config', action: 'RESTORE', entity: 'Backup', detail: { source: parsed.scope, totals } });
  save(ctx.state);
  return json({ source: { user: parsed.user, scope: parsed.scope, module: parsed.module, createdAt: parsed.createdAt }, tables, totals });
});

// ── Panel de control ────────────────────────────────────────
const MONTH_LABELS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

get('/dashboard', (ctx) => {
  const state = ctx.state;
  const now = new Date();
  const yearStart = new Date(now.getFullYear(), 0, 1);
  const seriesStart = new Date(now.getFullYear(), now.getMonth() - 11, 1);
  const posted = state.journalEntries.filter((entry) => entry.status === 'POSTED');
  const yearEntries = posted.filter((entry) => new Date(entry.date) >= yearStart);
  const sumByType = (type: string, entries: Row[], side: 'debit' | 'credit') =>
    money(
      entries.reduce(
        (acc, entry) =>
          acc +
          (entry.lines ?? []).reduce((lineAcc: number, line: Row) => {
            const account = state.accounts.find((item) => item.id === line.accountId);
            return account?.type === type ? lineAcc + num(line[side]) : lineAcc;
          }, 0),
        0,
      ),
    );
  const income = money(sumByType('INCOME', yearEntries, 'credit') - sumByType('INCOME', yearEntries, 'debit'));
  const costs = money(sumByType('COST', yearEntries, 'debit') - sumByType('COST', yearEntries, 'credit'));
  const expenses = money(sumByType('EXPENSE', yearEntries, 'debit') - sumByType('EXPENSE', yearEntries, 'credit'));
  const netIncome = money(income - costs - expenses);
  const activeInvoices = state.invoices.filter((invoice) => !['VOID', 'DRAFT'].includes(invoice.status));
  const receivable = money(activeInvoices.reduce((acc, invoice) => acc + Math.max(0, invoiceBalance(invoice)), 0));
  const overdue = activeInvoices
    .filter((invoice) => dateOnly(invoice.dueDate) < todayISO() && invoiceBalance(invoice) > 0.009)
    .map((invoice) => ({
      id: invoice.id,
      number: invoice.number,
      customer: state.customers.find((customer) => customer.id === invoice.customerId)?.name ?? '',
      dueDate: invoice.dueDate,
      total: num(invoice.total),
      balance: invoiceBalance(invoice),
      daysOverdue: Math.floor((now.getTime() - new Date(invoice.dueDate).getTime()) / 86400000),
    }))
    .sort((a, b) => b.daysOverdue - a.daysOverdue);
  const lowStock = state.inventoryStock
    .reduce<Row[]>((acc, row) => {
      const product = state.products.find((item) => item.id === row.productId);
      if (!product) return acc;
      const existing = acc.find((item) => item.id === product.id);
      if (existing) existing.stock = money(num(existing.stock) + num(row.quantity));
      else
        acc.push({
          id: product.id,
          code: product.code,
          name: product.name,
          unit: product.unit,
          stock: num(row.quantity),
          minStock: num(product.minStock),
        });
      return acc;
    }, [])
    .filter((product) => num(product.stock) <= num(product.minStock));
  const latestPayroll = [...state.payrollPeriods]
    .filter((period) => ['POSTED', 'PAID'].includes(period.status))
    .sort((a, b) => String(b.startDate).localeCompare(String(a.startDate)))[0];
  const currentKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const energyCost = money(
    state.energyConsumptions.filter((item) => monthKey(item.date) === currentKey).reduce((acc, item) => acc + num(item.cost), 0),
  );
  const monthly = Array.from({ length: 12 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 11 + index, 1);
    const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    const entries = posted.filter((entry) => new Date(entry.date) >= date && new Date(entry.date) <= end);
    const monthIncome = money(sumByType('INCOME', entries, 'credit') - sumByType('INCOME', entries, 'debit'));
    const monthExpenses = money(
      sumByType('COST', entries, 'debit') -
        sumByType('COST', entries, 'credit') +
        sumByType('EXPENSE', entries, 'debit') -
        sumByType('EXPENSE', entries, 'credit'),
    );
    return {
      key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`,
      label: `${MONTH_LABELS[date.getMonth()]} ${String(date.getFullYear()).slice(2)}`,
      income: monthIncome,
      expenses: monthExpenses,
      profit: money(monthIncome - monthExpenses),
    };
  });
  const expenseMap = new Map<string, Row>();
  for (const entry of yearEntries) {
    for (const line of entry.lines ?? []) {
      const account = state.accounts.find((item) => item.id === line.accountId);
      if (!account || !['EXPENSE', 'COST'].includes(account.type)) continue;
      const value = num(line.debit) - num(line.credit);
      if (value <= 0) continue;
      const current = expenseMap.get(account.code) ?? { name: account.name, code: account.code, value: 0 };
      current.value += value;
      expenseMap.set(account.code, current);
    }
  }
  const expenseBreakdown = [...expenseMap.values()]
    .sort((a, b) => b.value - a.value)
    .slice(0, 7)
    .map((row) => ({ ...row, value: money(row.value) }));
  const currentBudgets = state.budgets.filter((budget) => {
    const fiscalYear = state.fiscalYears.find((year) => year.id === budget.fiscalYearId);
    return budget.status === 'APPROVED' && fiscalYear && new Date(fiscalYear.startDate) <= now && new Date(fiscalYear.endDate) >= now;
  });
  const budgetLines = currentBudgets.flatMap((budget) => budget.lines ?? []);
  const totalBudget = money(budgetLines.reduce((acc, line) => acc + num(line.annualAmount), 0));
  const totalActual = money(
    budgetLines.reduce((acc: number, line: Row) => {
      const account = state.accounts.find((item) => item.id === line.accountId);
      if (!account) return acc;
      return (
        acc +
        yearEntries.reduce(
          (entryAcc: number, entry) =>
            entryAcc +
            (entry.lines ?? []).reduce((lineAcc: number, journalLine: Row) => {
              if (journalLine.accountId !== line.accountId) return lineAcc;
              if (line.costCenterId && journalLine.costCenterId !== line.costCenterId) return lineAcc;
              return lineAcc + num(journalLine.debit) - num(journalLine.credit);
            }, 0),
          0,
        )
      );
    }, 0),
  );
  const recentEntries = [...state.journalEntries]
    .filter((entry) => entry.status !== 'VOID')
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.number).localeCompare(String(a.number)))
    .slice(0, 8)
    .map((entry) => ({
      id: entry.id,
      number: entry.number,
      date: entry.date,
      description: entry.description,
      type: entry.type,
      status: entry.status,
      amount: money((entry.lines ?? []).reduce((acc: number, line: Row) => acc + num(line.debit), 0)),
      accounts: (entry.lines ?? []).slice(0, 2).map((line: Row) => {
        const account = state.accounts.find((item) => item.id === line.accountId);
        return account ? `${account.code} ${account.name}` : '';
      }),
    }));
  return json({
    kpis: {
      income,
      costs,
      expenses,
      netIncome,
      margin: income > 0 ? money((netIncome / income) * 100) : 0,
      cash: money(state.bankAccounts.reduce((acc, bank) => acc + num(bank.currentBalance), 0)),
      receivable,
      overdueReceivable: money(overdue.reduce((acc, invoice) => acc + invoice.balance, 0)),
      inventoryValue: money(state.inventoryStock.reduce((acc, row) => acc + num(row.quantity) * num(row.averageCost), 0)),
      netAssets: money(state.fixedAssets.reduce((acc, asset) => acc + num(asset.cost) - num(asset.accumulatedDepreciation), 0)),
      lowStockCount: lowStock.length,
      payrollCost: latestPayroll ? num(latestPayroll.totalGross) : 0,
      payrollPeriod: latestPayroll?.name ?? null,
      energyCost,
      budgetExecution: totalBudget > 0 ? money((totalActual / totalBudget) * 100) : 0,
      cashFlow: money(
        state.receipts
          .filter((receipt) => receipt.status === 'ISSUED' && new Date(receipt.date) >= yearStart)
          .reduce((acc, receipt) => acc + num(receipt.amount), 0),
      ),
      invoiceCount: activeInvoices.length,
      pendingInvoices: activeInvoices.filter((invoice) => ['ISSUED', 'PARTIAL'].includes(invoice.status)).length,
    },
    monthly,
    expenseBreakdown,
    budget: { totalBudget, actual: totalActual, execution: totalBudget > 0 ? money((totalActual / totalBudget) * 100) : 0 },
    recentEntries,
    lowStock: lowStock.slice(0, 6),
    overdueInvoices: overdue.slice(0, 6),
  });
});

// ── Despachador ─────────────────────────────────────────────
export const handle = async (method: string, url: string, init?: RequestInit): Promise<Response> => {
  const state = loadState();
  const [rawPath, rawQuery] = url.split('?');
  const path = rawPath.replace(/\/+$/, '') || '/';
  const query = new URLSearchParams(rawQuery ?? '');
  let body: any = null;
  let raw: any = null;
  const requestBody = init?.body;
  if (requestBody !== undefined && requestBody !== null) {
    if (typeof requestBody === 'string') {
      try {
        body = JSON.parse(requestBody);
      } catch {
        body = requestBody;
      }
    } else if (requestBody instanceof Blob) {
      raw = new Uint8Array(await requestBody.arrayBuffer());
    } else if (requestBody instanceof ArrayBuffer) {
      raw = new Uint8Array(requestBody);
    } else if (ArrayBuffer.isView(requestBody)) {
      raw = new Uint8Array(requestBody.buffer, requestBody.byteOffset, requestBody.byteLength);
    } else {
      body = requestBody;
    }
  }
  const user = currentUser(state, init);
  const verb = method.toUpperCase();
  for (const route of routes) {
    if (route.method !== verb) continue;
    const match = route.pattern.exec(path);
    if (!match) continue;
    return route.handler({
      state,
      user,
      params: match.slice(1).map((value) => decodeURIComponent(value)),
      query,
      body,
      raw,
      init,
    });
  }
  return failure(404, `No existe el recurso ${verb} ${path}.`);
};

export { DEMO_EVENT_RESET };
