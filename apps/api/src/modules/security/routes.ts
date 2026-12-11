import { Router } from 'express';
import { z } from 'zod';
import { ah } from '../../lib/async-handler';
import { ApiError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { hashPassword } from '../../lib/password';
import { audit } from '../../lib/audit';
import { authenticate, requirePermission } from '../../middleware/auth';
import type { AuthUser } from '../../types/express';

const router = Router();
router.use(authenticate);

const requireUserManager = (user: AuthUser | undefined) => {
  if (!user) throw ApiError.unauthorized();
  if (user.role.code !== 'ADMIN' && user.role.code !== 'RRHH') {
    throw ApiError.forbidden(
      'Solo Administración y Recursos Humanos pueden crear, editar o desactivar usuarios.',
    );
  }
};

const assertAssignableRole = (actorRole: string, role: { code: string; name: string }) => {
  if (actorRole !== 'ADMIN' && role.code === 'ADMIN') {
    throw ApiError.forbidden('Recursos Humanos no puede asignar el rol Administrador del Sistema.');
  }
};

const publicUserSelect = {
  id: true,
  username: true,
  fullName: true,
  email: true,
  department: true,
  phone: true,
  idNumber: true,
  active: true,
  lastLoginAt: true,
  createdAt: true,
  roleId: true,
  role: { select: { id: true, code: true, name: true, department: true } },
} as const;

// ── Usuarios ──────────────────────────────────────────────────
router.get(
  '/users',
  requirePermission('security.view'),
  ah(async (_req, res) => {
    const users = await prisma.user.findMany({
      select: publicUserSelect,
      orderBy: [{ active: 'desc' }, { fullName: 'asc' }],
    });
    res.json(users);
  }),
);

const userCreateSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'El usuario debe tener al menos 3 caracteres')
    .max(40)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Use solo letras, números, punto, guion o guion bajo'),
  fullName: z.string().trim().min(3, 'El nombre completo es obligatorio'),
  email: z.string().email('Correo inválido').optional().or(z.literal('')),
  department: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  idNumber: z.string().trim().max(30).optional(),
  roleId: z.string().min(1, 'Seleccione un rol'),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres').max(72),
});

router.post(
  '/users',
  requirePermission('security.create'),
  ah(async (req, res) => {
    requireUserManager(req.authUser);
    const body = userCreateSchema.parse(req.body);
    const role = await prisma.role.findUnique({ where: { id: body.roleId } });
    if (!role) throw ApiError.badRequest('El rol seleccionado no existe.');
    assertAssignableRole(req.authUser!.role.code, role);
    const user = await prisma.user.create({
      data: {
        username: body.username,
        fullName: body.fullName,
        email: body.email || null,
        department: body.department || role.department,
        phone: body.phone || null,
        idNumber: body.idNumber || null,
        roleId: body.roleId,
        passwordHash: await hashPassword(body.password),
      },
      select: publicUserSelect,
    });
    await audit(req, {
      module: 'security',
      action: 'CREATE',
      entity: 'User',
      entityId: user.id,
      detail: { username: user.username, role: user.role.name },
    });
    res.status(201).json(user);
  }),
);

const userUpdateSchema = z.object({
  fullName: z.string().trim().min(3).optional(),
  email: z.string().email().optional().or(z.literal('')),
  department: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  idNumber: z.string().trim().max(30).optional(),
  roleId: z.string().optional(),
  active: z.boolean().optional(),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres').max(72).optional(),
});

router.put(
  '/users/:id',
  requirePermission('security.update'),
  ah(async (req, res) => {
    requireUserManager(req.authUser);
    const body = userUpdateSchema.parse(req.body);
    const target = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!target) throw ApiError.notFound('Usuario no encontrado.');
    if (target.id === req.authUser!.id && body.active === false) {
      throw ApiError.badRequest('No puede desactivar su propio usuario.');
    }
    if (body.roleId) {
      const role = await prisma.role.findUnique({ where: { id: body.roleId } });
      if (!role) throw ApiError.badRequest('El rol seleccionado no existe.');
      assertAssignableRole(req.authUser!.role.code, role);
    }
    const user = await prisma.user.update({
      where: { id: target.id },
      data: {
        fullName: body.fullName,
        email: body.email === '' ? null : body.email,
        department: body.department,
        phone: body.phone,
        idNumber: body.idNumber,
        roleId: body.roleId,
        active: body.active,
        ...(body.password ? { passwordHash: await hashPassword(body.password) } : {}),
      },
      select: publicUserSelect,
    });
    await audit(req, {
      module: 'security',
      action: 'UPDATE',
      entity: 'User',
      entityId: user.id,
      detail: { active: user.active, role: user.role.name },
    });
    res.json(user);
  }),
);

router.delete(
  '/users/:id',
  requirePermission('security.delete'),
  ah(async (req, res) => {
    requireUserManager(req.authUser);
    if (req.params.id === req.authUser!.id) {
      throw ApiError.badRequest('No puede eliminar su propio usuario.');
    }
    const target = await prisma.user.findUnique({ where: { id: req.params.id } });
    if (!target) throw ApiError.notFound('Usuario no encontrado.');
    await prisma.user.update({ where: { id: target.id }, data: { active: false } });
    await audit(req, {
      module: 'security',
      action: 'DEACTIVATE',
      entity: 'User',
      entityId: target.id,
    });
    res.json({ message: 'Usuario desactivado correctamente.' });
  }),
);

// ── Roles y permisos ─────────────────────────────────────────
router.get(
  '/roles',
  requirePermission('security.view'),
  ah(async (_req, res) => {
    const roles = await prisma.role.findMany({
      include: {
        permissions: { include: { permission: true } },
        _count: { select: { users: true } },
      },
      orderBy: { name: 'asc' },
    });
    res.json(
      roles.map((role) => ({
        id: role.id,
        code: role.code,
        name: role.name,
        description: role.description,
        department: role.department,
        isSystem: role.isSystem,
        userCount: role._count.users,
        permissions: role.permissions.map((rp) => rp.permission.code),
      })),
    );
  }),
);

router.get(
  '/permissions',
  requirePermission('security.view'),
  ah(async (_req, res) => {
    const permissions = await prisma.permission.findMany({ orderBy: [{ module: 'asc' }, { action: 'asc' }] });
    res.json(permissions);
  }),
);

const roleSchema = z.object({
  name: z.string().trim().min(3, 'El nombre del rol es obligatorio'),
  code: z
    .string()
    .trim()
    .min(2)
    .max(30)
    .regex(/^[A-Z0-9_]+$/, 'Use mayúsculas, números y guion bajo')
    .optional(),
  description: z.string().trim().optional(),
  department: z.string().trim().optional(),
  permissionCodes: z.array(z.string()).optional(),
});

router.post(
  '/roles',
  requirePermission('security.roles'),
  ah(async (req, res) => {
    const body = roleSchema.parse(req.body);
    if (!body.code) throw ApiError.badRequest('El código del rol es obligatorio.');
    const permissions = body.permissionCodes?.length
      ? await prisma.permission.findMany({ where: { code: { in: body.permissionCodes } } })
      : [];
    const role = await prisma.role.create({
      data: {
        code: body.code,
        name: body.name,
        description: body.description,
        department: body.department,
        permissions: { create: permissions.map((p) => ({ permissionId: p.id })) },
      },
    });
    await audit(req, {
      module: 'security',
      action: 'CREATE',
      entity: 'Role',
      entityId: role.id,
      detail: { name: role.name, permissions: permissions.length },
    });
    res.status(201).json(role);
  }),
);

router.put(
  '/roles/:id',
  requirePermission('security.roles'),
  ah(async (req, res) => {
    const body = roleSchema.partial().parse(req.body);
    const existing = await prisma.role.findUnique({ where: { id: req.params.id } });
    if (!existing) throw ApiError.notFound('Rol no encontrado.');
    const permissions = body.permissionCodes
      ? await prisma.permission.findMany({ where: { code: { in: body.permissionCodes } } })
      : null;

    const role = await prisma.$transaction(async (tx) => {
      if (permissions) {
        await tx.rolePermission.deleteMany({ where: { roleId: existing.id } });
        if (permissions.length) {
          await tx.rolePermission.createMany({
            data: permissions.map((p) => ({ roleId: existing.id, permissionId: p.id })),
          });
        }
      }
      return tx.role.update({
        where: { id: existing.id },
        data: {
          name: body.name,
          description: body.description,
          department: body.department,
        },
      });
    });
    await audit(req, {
      module: 'security',
      action: 'UPDATE',
      entity: 'Role',
      entityId: role.id,
      detail: { permissions: permissions?.length },
    });
    res.json(role);
  }),
);

router.delete(
  '/roles/:id',
  requirePermission('security.roles'),
  ah(async (req, res) => {
    const role = await prisma.role.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { users: true } } },
    });
    if (!role) throw ApiError.notFound('Rol no encontrado.');
    if (role.isSystem) throw ApiError.badRequest('No se puede eliminar un rol del sistema.');
    if (role._count.users > 0) {
      throw ApiError.conflict('No se puede eliminar un rol que tiene usuarios asignados.');
    }
    await prisma.role.delete({ where: { id: role.id } });
    await audit(req, { module: 'security', action: 'DELETE', entity: 'Role', entityId: role.id });
    res.json({ message: 'Rol eliminado.' });
  }),
);

// ── Auditoría ────────────────────────────────────────────────
router.get(
  '/audit-logs',
  requirePermission('audit.view', 'security.view'),
  ah(async (req, res) => {
    const take = Math.min(Number(req.query.limit) || 150, 500);
    const logs = await prisma.auditLog.findMany({
      take,
      orderBy: { createdAt: 'desc' },
      where: req.query.module ? { module: String(req.query.module) } : undefined,
    });
    res.json(logs);
  }),
);

// ── Notificaciones de actividad ────────────────────────────
const MODULE_LABELS: Record<string, string> = {
  dashboard: 'Panel',
  security: 'Seguridad',
  audit: 'Auditoría',
  config: 'Configuración',
  accounting: 'Contabilidad',
  billing: 'Facturación',
  finance: 'Finanzas',
  inventory: 'Inventarios',
  assets: 'Activos Fijos',
  payroll: 'Nómina',
  budgets: 'Presupuestos',
  costs: 'Costos',
  energy: 'Gestión Energética',
  reports: 'Reportes',
};

const ACTION_VERBS: Record<string, string> = {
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

const notificationMessage = (log: { userName: string | null; module: string; action: string; entity: string | null }) => {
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
  if (log.action === 'DEACTIVATE') return `${actor} desactivó ${log.entity ? ENTITY_LABELS[log.entity] ?? 'un registro' : 'un registro'}`;
  const verb = ACTION_VERBS[log.action] ?? 'actualizó información en';
  const entity = log.entity ? ENTITY_LABELS[log.entity] ?? 'un registro' : '';
  if (verb.endsWith('en')) return `${actor} ${verb} ${module}`;
  return `${actor} ${verb}${entity ? ` ${entity}` : ''} en ${module}`;
};

router.get(
  '/notifications',
  ah(async (req, res) => {
    const user = req.authUser!;
    const limit = Math.min(Math.max(Number(req.query.limit) || 15, 1), 50);
    const logs = await prisma.auditLog.findMany({
      where: { action: { not: 'LOGIN_FAILED' } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const isAdmin = user.role.code === 'ADMIN' || user.permissions.includes('*');
    const canSeeModule = (module: string) =>
      isAdmin ||
      user.permissions.includes(`${module}.view`) ||
      (module === 'security' && user.permissions.includes('security.view')) ||
      (module === 'audit' && user.permissions.includes('audit.view'));
    const rows = logs
      .filter((log) => canSeeModule(log.module) || log.userName === user.fullName)
      .slice(0, limit)
      .map((log) => ({
        id: log.id,
        user: log.userName,
        module: log.module,
        moduleLabel: MODULE_LABELS[log.module] ?? log.module,
        action: log.action,
        entity: log.entity,
        message: notificationMessage(log),
        createdAt: log.createdAt,
      }));
    res.json(rows);
  }),
);

export default router;
