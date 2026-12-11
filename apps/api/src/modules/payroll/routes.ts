import { Router } from 'express';
import { randomUUID } from 'crypto';
import { ContractType, Prisma } from '@prisma/client';
import { z } from 'zod';
import { ah } from '../../lib/async-handler';
import { ApiError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requirePermission } from '../../middleware/auth';
import { hashPassword } from '../../lib/password';
import { money, num } from '../../lib/money';
import { nextNumber } from '../../lib/sequence';
import { ACCOUNT_CODES, createCodeEntry } from '../../services/accounting.service';
import type { AuthUser } from '../../types/express';

const router = Router();
router.use(authenticate);

// ── Empleados ────────────────────────────────────────────────
const employeeInclude = {
  costCenter: true,
  user: {
    select: { id: true, username: true, active: true, credentialsSet: true, lastLoginAt: true },
  },
} satisfies Prisma.EmployeeInclude;

const employeeUserSelect = {
  id: true,
  username: true,
  active: true,
  credentialsSet: true,
  lastLoginAt: true,
} as const;

const isEmployeeEditor = (user: AuthUser) => user.role.code === 'ADMIN' || user.role.code === 'RRHH';

const requireEmployeeEditor = (user: AuthUser) => {
  if (!isEmployeeEditor(user)) {
    throw ApiError.forbidden('Solo Administración y Recursos Humanos pueden editar o eliminar trabajadores.');
  }
};

const canSeeSalary = (user: AuthUser) =>
  user.role.code === 'ADMIN' || user.permissions.includes('payroll.salary');

const canApproveAccess = (user: AuthUser) =>
  user.role.code === 'ADMIN' || user.permissions.includes('payroll.approve');

const resolveRole = (roleName: string) =>
  prisma.role.findFirst({
    where: { OR: [{ name: roleName }, { code: roleName }] },
    include: { permissions: { include: { permission: true } } },
  });

interface AccessAssignment {
  roleName: string | null;
  permissionCodes: string[];
}

const validateAccessAssignment = async (
  input: { roleName?: string | null; permissionCodes?: string[] | null },
  actor: AuthUser,
): Promise<AccessAssignment | null> => {
  if (input.roleName === undefined && input.permissionCodes === undefined) return null;
  const roleName = input.roleName?.trim() || null;
  if (!roleName) {
    if (input.permissionCodes?.length) {
      throw ApiError.badRequest('Seleccione un rol antes de asignar permisos.');
    }
    return { roleName: null, permissionCodes: [] };
  }

  const role = await resolveRole(roleName);
  if (!role) throw ApiError.badRequest('El rol seleccionado no existe.');
  if (actor.role.code !== 'ADMIN' && role.code === 'ADMIN') {
    throw ApiError.forbidden('Recursos Humanos no puede asignar el rol Administrador del Sistema.');
  }

  const allowed = role.permissions.map((rp) => rp.permission.code);
  const requested =
    input.permissionCodes === undefined || input.permissionCodes === null
      ? allowed
      : input.permissionCodes;
  if (requested.some((code) => !allowed.includes(code))) {
    throw ApiError.badRequest('Solo puede asignar permisos que pertenecen al rol seleccionado.');
  }
  return { roleName: role.name, permissionCodes: requested };
};

const accessData = (access: AccessAssignment | null, canApprove: boolean) => {
  if (!access) return {};
  const permissions = access.permissionCodes.length
    ? (access.permissionCodes as Prisma.InputJsonValue)
    : Prisma.DbNull;
  if (canApprove) {
    return {
      accessRole: access.roleName,
      accessPermissions: permissions,
      pendingRole: null,
      pendingPermissions: Prisma.DbNull,
      pendingApproval: false,
    };
  }
  return {
    pendingRole: access.roleName,
    pendingPermissions: permissions,
    pendingApproval: true,
  };
};

const ensureEmployeeUser = async (employeeId: string) => {
  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    include: { user: true },
  });
  if (!employee) return;

  if (!employee.accessRole) {
    if (employee.user?.active) {
      await prisma.user.update({ where: { id: employee.user.id }, data: { active: false } });
    }
    return;
  }

  const role = await resolveRole(employee.accessRole);
  if (!role) return;

  const profile = {
    fullName: `${employee.firstName} ${employee.lastName}`.trim(),
    department: employee.department,
    idNumber: employee.idNumber,
    roleId: role.id,
  };

  if (employee.user) {
    await prisma.user.update({
      where: { id: employee.user.id },
      data: { ...profile, active: true },
    });
    return;
  }

  const base =
    `emp-${employee.code}`
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, '-')
      .slice(0, 32) || 'emp';
  let username = base;
  let suffix = 1;
  while (await prisma.user.findUnique({ where: { username } })) {
    username = `${base.slice(0, 28)}-${suffix++}`;
  }

  await prisma.user.create({
    data: {
      ...profile,
      username,
      employeeId: employee.id,
      passwordHash: await hashPassword(randomUUID()),
      active: true,
      credentialsSet: false,
    },
  });
};

const deactivateLinkedUser = async (employeeId: string) => {
  const user = await prisma.user.findUnique({ where: { employeeId }, select: { id: true } });
  if (user) await prisma.user.update({ where: { id: user.id }, data: { active: false } });
};

const removeEmployeeRecord = async (employeeId: string) => {
  const employee = await prisma.employee.findUnique({
    where: { id: employeeId },
    include: { _count: { select: { payrollItems: true } } },
  });
  if (!employee) throw ApiError.notFound('Empleado no encontrado.');

  await deactivateLinkedUser(employee.id);

  if (employee._count.payrollItems > 0) {
    await prisma.employee.update({
      where: { id: employee.id },
      data: {
        active: false,
        terminationDate: new Date(),
        pendingDeletion: false,
        pendingDeletionAt: null,
        pendingDeletionById: null,
      },
    });
    return 'DEACTIVATE' as const;
  }

  await prisma.employee.delete({ where: { id: employee.id } });
  return 'DELETE' as const;
};

router.get(
  '/employees',
  requirePermission('payroll.view'),
  ah(async (req, res) => {
    const where: Prisma.EmployeeWhereInput = {};
    if (req.query.active !== undefined) where.active = String(req.query.active) === 'true';
    if (req.query.department) where.department = String(req.query.department);
    if (req.query.search) {
      const search = String(req.query.search);
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { position: { contains: search, mode: 'insensitive' } },
      ];
    }
    const showSalary = canSeeSalary(req.authUser!);
    const orderBy = [{ active: 'desc' as const }, { firstName: 'asc' as const }];
    if (!showSalary) {
      // Sin permiso de salarios se omite la remuneración, pero se conservan los
      // datos necesarios para el flujo de acceso y activación del trabajador.
      const rows = await prisma.employee.findMany({
        where,
        select: {
          id: true,
          code: true,
          firstName: true,
          lastName: true,
          idNumber: true,
          position: true,
          department: true,
          contractType: true,
          hireDate: true,
          email: true,
          phone: true,
          bankName: true,
          bankAccount: true,
          costCenterId: true,
          active: true,
          accessRole: true,
          accessPermissions: true,
          pendingRole: true,
          pendingPermissions: true,
          pendingApproval: true,
          pendingDeletion: true,
          pendingDeletionAt: true,
          carnetVerifiedAt: true,
          user: { select: employeeUserSelect },
        },
        orderBy,
      });
      return res.json(rows);
    }
    const rows = await prisma.employee.findMany({
      where,
      include: employeeInclude,
      orderBy,
    });
    res.json(rows);
  }),
);

const employeeSchema = z.object({
  code: z.string().trim().optional(),
  firstName: z.string().trim().min(2, 'El nombre es obligatorio'),
  lastName: z.string().trim().min(2, 'Los apellidos son obligatorios'),
  idNumber: z.string().trim().optional(),
  position: z.string().trim().min(2, 'El cargo es obligatorio'),
  department: z.string().trim().min(2, 'El departamento es obligatorio'),
  contractType: z.nativeEnum(ContractType).default('PERMANENT'),
  hireDate: z.coerce.date(),
  baseSalary: z.coerce.number().min(0, 'El salario base no puede ser negativo').default(0),
  email: z.string().email('Correo inválido').optional().or(z.literal('')),
  phone: z.string().trim().optional(),
  bankName: z.string().trim().optional(),
  bankAccount: z.string().trim().optional(),
  costCenterId: z.string().optional().nullable(),
  active: z.boolean().optional(),
  roleName: z.string().trim().max(80).optional().nullable(),
  permissionCodes: z.array(z.string()).optional().nullable(),
});

router.post(
  '/employees',
  requirePermission('payroll.create'),
  ah(async (req, res) => {
    const actor = req.authUser!;
    requireEmployeeEditor(actor);
    const body = employeeSchema.parse(req.body);
    const access = await validateAccessAssignment(
      { roleName: body.roleName, permissionCodes: body.permissionCodes },
      actor,
    );
    if (access?.roleName && !body.idNumber?.trim()) {
      throw ApiError.badRequest(
        'Indique el carnet de identidad del trabajador: se usa para verificar el primer acceso.',
      );
    }
    if (body.idNumber?.trim()) {
      const duplicate = await prisma.employee.findFirst({
        where: { idNumber: body.idNumber.trim() },
        select: { id: true, firstName: true, lastName: true },
      });
      if (duplicate) {
        throw ApiError.conflict(
          `El carnet ya está registrado para ${duplicate.firstName} ${duplicate.lastName}.`,
        );
      }
    }

    const row = await prisma.$transaction(async (tx) => {
      const code = body.code || (await nextNumber(tx, 'EMP', body.hireDate));
      return tx.employee.create({
        data: {
          code,
          firstName: body.firstName,
          lastName: body.lastName,
          idNumber: body.idNumber || null,
          position: body.position,
          department: body.department,
          contractType: body.contractType,
          hireDate: body.hireDate,
          baseSalary: canSeeSalary(actor) ? body.baseSalary : 0,
          email: body.email || null,
          phone: body.phone || null,
          bankName: body.bankName || null,
          bankAccount: body.bankAccount || null,
          costCenterId: body.costCenterId || null,
          active: actor.role.code === 'ADMIN' ? (body.active ?? true) : false,
          ...accessData(access, canApproveAccess(actor)),
        },
        include: employeeInclude,
      });
    });
    if (canApproveAccess(actor) && access?.roleName) {
      await ensureEmployeeUser(row.id);
    }
    const fresh = await prisma.employee.findUnique({ where: { id: row.id }, include: employeeInclude });
    await audit(req, {
      module: 'payroll',
      action: 'CREATE',
      entity: 'Employee',
      entityId: row.id,
      detail: { code: row.code, name: `${row.firstName} ${row.lastName}` },
    });
    res.status(201).json(fresh ?? row);
  }),
);

router.put(
  '/employees/:id',
  requirePermission('payroll.create'),
  ah(async (req, res) => {
    const actor = req.authUser!;
    requireEmployeeEditor(actor);
    const existing = await prisma.employee.findUnique({
      where: { id: req.params.id },
      include: { user: true },
    });
    if (!existing) throw ApiError.notFound('Empleado no encontrado.');

    const body = employeeSchema.partial().parse(req.body);
    const { roleName, permissionCodes, baseSalary, active, ...fields } = body;
    if (active !== undefined && actor.role.code !== 'ADMIN') {
      throw ApiError.forbidden('Solo Administración puede activar o desactivar trabajadores.');
    }
    const access = await validateAccessAssignment({ roleName, permissionCodes }, actor);
    const carnet = body.idNumber?.trim() || existing.idNumber;
    if (access?.roleName && !carnet) {
      throw ApiError.badRequest(
        'Indique el carnet de identidad del trabajador: se usa para verificar el primer acceso.',
      );
    }
    if (body.idNumber?.trim() && body.idNumber.trim() !== existing.idNumber) {
      const duplicate = await prisma.employee.findFirst({
        where: { idNumber: body.idNumber.trim(), NOT: { id: existing.id } },
        select: { firstName: true, lastName: true },
      });
      if (duplicate) {
        throw ApiError.conflict(
          `El carnet ya está registrado para ${duplicate.firstName} ${duplicate.lastName}.`,
        );
      }
    }

    const deactivationRequested = active === false && existing.active && actor.role.code === 'ADMIN';
    const data: Prisma.EmployeeUncheckedUpdateInput = {
      ...fields,
      email: body.email === '' ? null : body.email,
      ...(body.costCenterId !== undefined ? { costCenterId: body.costCenterId || null } : {}),
      code: body.code || undefined,
      ...(canSeeSalary(actor) && baseSalary !== undefined ? { baseSalary } : {}),
      ...(deactivationRequested
        ? {
            pendingDeletion: true,
            pendingDeletionAt: new Date(),
            pendingDeletionById: actor.id,
          }
        : active !== undefined
          ? { active }
          : {}),
      ...accessData(access, canApproveAccess(actor)),
    };

    const row = await prisma.employee.update({
      where: { id: existing.id },
      data,
      include: employeeInclude,
    });

    if (deactivationRequested) {
      await audit(req, {
        module: 'payroll',
        action: 'REQUEST_DELETE',
        entity: 'Employee',
        entityId: row.id,
        detail: { name: `${row.firstName} ${row.lastName}` },
      });
      return res.json({
        ...row,
        message:
          'Solicitud de baja registrada. Recursos Humanos debe confirmarla con doble clic en Nómina.',
      });
    }

    if (active === false) await deactivateLinkedUser(row.id);
    if (canApproveAccess(actor) && row.accessRole) await ensureEmployeeUser(row.id);
    if (active === true && row.accessRole) await ensureEmployeeUser(row.id);

    const fresh = await prisma.employee.findUnique({ where: { id: row.id }, include: employeeInclude });
    await audit(req, { module: 'payroll', action: 'UPDATE', entity: 'Employee', entityId: row.id });
    res.json(fresh ?? row);
  }),
);

router.delete(
  '/employees/:id',
  requirePermission('payroll.create'),
  ah(async (req, res) => {
    const actor = req.authUser!;
    requireEmployeeEditor(actor);
    const employee = await prisma.employee.findUnique({ where: { id: req.params.id } });
    if (!employee) throw ApiError.notFound('Empleado no encontrado.');

    if (employee.pendingDeletion) {
      if (actor.role.code === 'RRHH') {
        const mode = await removeEmployeeRecord(employee.id);
        await audit(req, {
          module: 'payroll',
          action: 'CONFIRM_DELETE',
          entity: 'Employee',
          entityId: employee.id,
          detail: { name: `${employee.firstName} ${employee.lastName}`, mode },
        });
        return res.json({
          message:
            mode === 'DELETE'
              ? 'Trabajador eliminado tras la confirmación de Recursos Humanos.'
              : 'Trabajador desactivado tras la confirmación de Recursos Humanos.',
        });
      }
      return res.json({
        message:
          'La solicitud de baja ya está registrada y espera la confirmación de Recursos Humanos.',
      });
    }

    if (actor.role.code === 'ADMIN') {
      await prisma.employee.update({
        where: { id: employee.id },
        data: {
          pendingDeletion: true,
          pendingDeletionAt: new Date(),
          pendingDeletionById: actor.id,
        },
      });
      await audit(req, {
        module: 'payroll',
        action: 'REQUEST_DELETE',
        entity: 'Employee',
        entityId: employee.id,
        detail: { name: `${employee.firstName} ${employee.lastName}` },
      });
      return res.json({
        message:
          'Solicitud de baja registrada. Recursos Humanos debe confirmarla con doble clic en Nómina.',
      });
    }

    const mode = await removeEmployeeRecord(employee.id);
    await audit(req, {
      module: 'payroll',
      action: mode,
      entity: 'Employee',
      entityId: employee.id,
      detail: { name: `${employee.firstName} ${employee.lastName}` },
    });
    res.json({
      message:
        mode === 'DELETE'
          ? 'Empleado eliminado.'
          : 'El empleado tiene nóminas asociadas; fue desactivado.',
    });
  }),
);

// ── Roles y permisos del trabajador ─────────────────────────
router.get(
  '/access-options',
  requirePermission('payroll.create'),
  ah(async (req, res) => {
    const actor = req.authUser!;
    const [roles, permissions] = await Promise.all([
      prisma.role.findMany({
        select: {
          id: true,
          code: true,
          name: true,
          department: true,
          permissions: { select: { permission: { select: { code: true } } } },
        },
        orderBy: { name: 'asc' },
      }),
      prisma.permission.findMany({
        select: { code: true, module: true, name: true },
        orderBy: [{ module: 'asc' }, { code: 'asc' }],
      }),
    ]);
    res.json({
      roles: roles
        .filter((role) => actor.role.code === 'ADMIN' || role.code !== 'ADMIN')
        .map((role) => ({
          id: role.id,
          code: role.code,
          name: role.name,
          department: role.department,
          permissions: role.permissions.map((rp) => rp.permission.code),
        })),
      permissions,
    });
  }),
);

router.get(
  '/pending-access',
  requirePermission('payroll.view'),
  ah(async (_req, res) => {
    const [count, deletions] = await Promise.all([
      prisma.employee.count({ where: { pendingApproval: true } }),
      prisma.employee.count({ where: { pendingDeletion: true } }),
    ]);
    res.json({ count, deletions, total: count + deletions });
  }),
);

router.post(
  '/employees/:id/approve-access',
  requirePermission('payroll.approve'),
  ah(async (req, res) => {
    const employee = await prisma.employee.findUnique({ where: { id: req.params.id } });
    if (!employee) throw ApiError.notFound('Empleado no encontrado.');
    if (!employee.pendingApproval) throw ApiError.badRequest('El trabajador no tiene accesos pendientes de confirmación.');
    const row = await prisma.employee.update({
      where: { id: employee.id },
      data: {
        accessRole: employee.pendingRole,
        accessPermissions: employee.pendingPermissions ?? Prisma.DbNull,
        pendingRole: null,
        pendingPermissions: Prisma.DbNull,
        pendingApproval: false,
      },
    });
    await ensureEmployeeUser(row.id);
    const fresh = await prisma.employee.findUnique({ where: { id: row.id }, include: employeeInclude });
    await audit(req, {
      module: 'payroll',
      action: 'APPROVE',
      entity: 'Employee',
      entityId: row.id,
      detail: { role: row.accessRole },
    });
    res.json(fresh ?? row);
  }),
);

router.post(
  '/employees/:id/reject-access',
  requirePermission('payroll.approve'),
  ah(async (req, res) => {
    const employee = await prisma.employee.findUnique({ where: { id: req.params.id } });
    if (!employee) throw ApiError.notFound('Empleado no encontrado.');
    if (!employee.pendingApproval) throw ApiError.badRequest('El trabajador no tiene accesos pendientes de confirmación.');
    const row = await prisma.employee.update({
      where: { id: employee.id },
      data: { pendingRole: null, pendingPermissions: Prisma.DbNull, pendingApproval: false },
    });
    await audit(req, { module: 'payroll', action: 'REJECT', entity: 'Employee', entityId: row.id });
    res.json(row);
  }),
);

// ── Confirmación de bajas por Recursos Humanos ──────────────
router.post(
  '/employees/:id/confirm-deletion',
  requirePermission('payroll.create'),
  ah(async (req, res) => {
    const actor = req.authUser!;
    if (actor.role.code !== 'RRHH') {
      throw ApiError.forbidden('La baja debe ser confirmada por un usuario de Recursos Humanos.');
    }
    const employee = await prisma.employee.findUnique({ where: { id: req.params.id } });
    if (!employee) throw ApiError.notFound('Empleado no encontrado.');
    if (!employee.pendingDeletion) {
      throw ApiError.badRequest('El trabajador no tiene una solicitud de baja pendiente.');
    }

    const mode = await removeEmployeeRecord(employee.id);
    await audit(req, {
      module: 'payroll',
      action: 'CONFIRM_DELETE',
      entity: 'Employee',
      entityId: employee.id,
      detail: { name: `${employee.firstName} ${employee.lastName}`, mode },
    });
    res.json({
      message:
        mode === 'DELETE'
          ? 'Trabajador eliminado tras la confirmación de Recursos Humanos.'
          : 'Trabajador desactivado tras la confirmación de Recursos Humanos.',
    });
  }),
);

router.post(
  '/employees/:id/cancel-deletion',
  requirePermission('payroll.create'),
  ah(async (req, res) => {
    const actor = req.authUser!;
    requireEmployeeEditor(actor);
    const employee = await prisma.employee.findUnique({ where: { id: req.params.id } });
    if (!employee) throw ApiError.notFound('Empleado no encontrado.');
    if (!employee.pendingDeletion) {
      throw ApiError.badRequest('El trabajador no tiene una solicitud de baja pendiente.');
    }
    const row = await prisma.employee.update({
      where: { id: employee.id },
      data: { pendingDeletion: false, pendingDeletionAt: null, pendingDeletionById: null },
      include: employeeInclude,
    });
    await audit(req, {
      module: 'payroll',
      action: 'CANCEL_DELETE',
      entity: 'Employee',
      entityId: row.id,
    });
    res.json(row);
  }),
);

// ── Configuración de nómina ─────────────────────────────────
router.get(
  '/settings',
  requirePermission('payroll.process'),
  ah(async (_req, res) => {
    const settings = await prisma.payrollSettings.findUnique({ where: { id: 'main' } });
    res.json(settings);
  }),
);

const settingsSchema = z.object({
  taxRate: z.coerce.number().min(0).max(100),
  socialSecurityRate: z.coerce.number().min(0).max(100),
  overtimeHourRate: z.coerce.number().min(1).max(5),
});

router.put(
  '/settings',
  requirePermission('payroll.process'),
  ah(async (req, res) => {
    const body = settingsSchema.parse(req.body);
    const settings = await prisma.payrollSettings.upsert({
      where: { id: 'main' },
      create: { id: 'main', ...body },
      update: body,
    });
    await audit(req, { module: 'payroll', action: 'UPDATE', entity: 'PayrollSettings', entityId: 'main' });
    res.json(settings);
  }),
);

// ── Períodos de nómina ───────────────────────────────────────
// Los períodos contienen montos salariales: solo se exponen con permiso de salarios.
router.use('/periods', requirePermission('payroll.salary'));

const periodInclude = {
  items: {
    include: { employee: true },
    orderBy: { employee: { firstName: 'asc' as const } },
  },
} satisfies Prisma.PayrollPeriodInclude;

router.get(
  '/periods',
  requirePermission('payroll.salary'),
  ah(async (_req, res) => {
    const rows = await prisma.payrollPeriod.findMany({
      include: { _count: { select: { items: true } } },
      orderBy: { startDate: 'desc' },
    });
    res.json(rows);
  }),
);

const periodSchema = z.object({
  name: z.string().trim().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use el formato AAAA-MM (ej. 2026-01)'),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
});

router.post(
  '/periods',
  requirePermission('payroll.create'),
  ah(async (req, res) => {
    const body = periodSchema.parse(req.body);
    if (body.endDate <= body.startDate) {
      throw ApiError.badRequest('La fecha final debe ser posterior a la inicial.');
    }
    const row = await prisma.payrollPeriod.create({
      data: { name: body.name, startDate: body.startDate, endDate: body.endDate },
    });
    await audit(req, { module: 'payroll', action: 'CREATE', entity: 'PayrollPeriod', entityId: row.id });
    res.status(201).json(row);
  }),
);

router.get(
  '/periods/:id',
  requirePermission('payroll.salary'),
  ah(async (req, res) => {
    const row = await prisma.payrollPeriod.findUnique({
      where: { id: req.params.id },
      include: periodInclude,
    });
    if (!row) throw ApiError.notFound('Período de nómina no encontrado.');
    res.json(row);
  }),
);

const calculateSchema = z.object({
  items: z
    .array(
      z.object({
        employeeId: z.string(),
        daysWorked: z.coerce.number().min(0).max(31).optional(),
        overtimeHours: z.coerce.number().min(0).max(200).optional(),
        bonuses: z.coerce.number().min(0).optional(),
        otherDeductions: z.coerce.number().min(0).optional(),
      }),
    )
    .optional(),
});

router.post(
  '/periods/:id/calculate',
  requirePermission('payroll.process'),
  ah(async (req, res) => {
    const body = calculateSchema.parse(req.body ?? {});
    const period = await prisma.payrollPeriod.findUnique({ where: { id: req.params.id } });
    if (!period) throw ApiError.notFound('Período de nómina no encontrado.');
    if (period.status === 'POSTED' || period.status === 'PAID') {
      throw ApiError.badRequest('No puede recalcular una nómina contabilizada o pagada.');
    }
    const settings = await prisma.payrollSettings.findUnique({ where: { id: 'main' } });
    if (!settings) throw ApiError.badRequest('Configure los parámetros de nómina antes de calcular.');

    const employees = await prisma.employee.findMany({
      where: { active: true, hireDate: { lte: period.endDate } },
      orderBy: { firstName: 'asc' },
    });
    if (!employees.length) throw ApiError.badRequest('No hay empleados activos para procesar.');

    const overrides = new Map((body.items ?? []).map((item) => [item.employeeId, item]));
    const rows = employees.map((employee) => {
      const override = overrides.get(employee.id);
      const daysWorked = override?.daysWorked ?? 30;
      const overtimeHours = override?.overtimeHours ?? 0;
      const bonuses = override?.bonuses ?? 0;
      const otherDeductions = override?.otherDeductions ?? 0;
      const baseSalary = num(employee.baseSalary);
      const earnedBase = money(baseSalary * (daysWorked / 30));
      const overtimeHourly = money(baseSalary / 30 / 8);
      const overtimeAmount = money(overtimeHourly * num(settings.overtimeHourRate) * overtimeHours);
      const grossPay = money(earnedBase + overtimeAmount + bonuses);
      const taxDeduction = money((grossPay * num(settings.taxRate)) / 100);
      const socialSecurity = money((grossPay * num(settings.socialSecurityRate)) / 100);
      const netPay = money(grossPay - taxDeduction - socialSecurity - otherDeductions);
      return {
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

    const totalGross = money(rows.reduce((a, r) => a + r.grossPay, 0));
    const totalDeductions = money(
      rows.reduce((a, r) => a + r.taxDeduction + r.socialSecurity + r.otherDeductions, 0),
    );
    const totalNet = money(rows.reduce((a, r) => a + r.netPay, 0));

    const result = await prisma.$transaction(async (tx) => {
      await tx.payrollItem.deleteMany({ where: { periodId: period.id } });
      await tx.payrollItem.createMany({ data: rows.map((row) => ({ ...row, periodId: period.id })) });
      return tx.payrollPeriod.update({
        where: { id: period.id },
        data: { status: 'CALCULATED', totalGross, totalDeductions, totalNet },
        include: periodInclude,
      });
    });

    await audit(req, {
      module: 'payroll',
      action: 'CALCULATE',
      entity: 'PayrollPeriod',
      entityId: period.id,
      detail: { name: period.name, employees: rows.length, totalNet },
    });
    res.json(result);
  }),
);

router.post(
  '/periods/:id/post',
  requirePermission('payroll.process'),
  ah(async (req, res) => {
    const period = await prisma.payrollPeriod.findUnique({
      where: { id: req.params.id },
      include: { items: true },
    });
    if (!period) throw ApiError.notFound('Período de nómina no encontrado.');
    if (period.status !== 'CALCULATED') {
      throw ApiError.badRequest('La nómina debe estar calculada para contabilizarse.');
    }
    const tax = money(period.items.reduce((a, i) => a + num(i.taxDeduction) + num(i.otherDeductions), 0));
    const social = money(period.items.reduce((a, i) => a + num(i.socialSecurity), 0));

    const updated = await prisma.$transaction(async (tx) => {
      const lines = [
        { code: ACCOUNT_CODES.SALARY_EXPENSE, description: `Nómina ${period.name}`, debit: num(period.totalGross) },
        { code: ACCOUNT_CODES.WAGES_PAYABLE, description: `Nómina ${period.name}`, credit: num(period.totalNet) },
        ...(tax > 0 ? [{ code: ACCOUNT_CODES.WITHHOLDING_PAYABLE, description: 'Retenciones e impuestos', credit: tax }] : []),
        ...(social > 0 ? [{ code: ACCOUNT_CODES.SOCIAL_SECURITY_PAYABLE, description: 'Seguridad social', credit: social }] : []),
      ];
      const entry = await createCodeEntry(tx, {
        date: period.endDate,
        description: `Nómina de salarios ${period.name}`,
        type: 'PAYROLL',
        sourceModule: 'payroll',
        sourceId: period.id,
        reference: period.name,
        createdById: req.authUser!.id,
        lines,
      });
      return tx.payrollPeriod.update({
        where: { id: period.id },
        data: { status: 'POSTED', journalEntryId: entry.id },
        include: periodInclude,
      });
    });

    await audit(req, {
      module: 'payroll',
      action: 'POST',
      entity: 'PayrollPeriod',
      entityId: period.id,
      detail: { name: period.name, totalGross: period.totalGross },
    });
    res.json(updated);
  }),
);

const paySchema = z.object({ bankAccountId: z.string().min(1, 'Seleccione la cuenta de pago') });

router.post(
  '/periods/:id/pay',
  requirePermission('payroll.process'),
  ah(async (req, res) => {
    const body = paySchema.parse(req.body);
    const period = await prisma.payrollPeriod.findUnique({ where: { id: req.params.id } });
    if (!period) throw ApiError.notFound('Período de nómina no encontrado.');
    if (period.status !== 'POSTED') {
      throw ApiError.badRequest('La nómina debe estar contabilizada para registrar el pago.');
    }

    const updated = await prisma.$transaction(async (tx) => {
      const bank = await tx.bankAccount.findUnique({
        where: { id: body.bankAccountId },
        include: { account: true },
      });
      if (!bank) throw ApiError.badRequest('La cuenta de pago no existe.');
      if (num(bank.currentBalance) < num(period.totalNet)) {
        throw ApiError.badRequest(`Saldo insuficiente en ${bank.name} para pagar la nómina.`);
      }
      const bankCode = bank.account?.code ?? (bank.type === 'CASH' ? ACCOUNT_CODES.CASH : ACCOUNT_CODES.BANK);
      const entry = await createCodeEntry(tx, {
        date: new Date(),
        description: `Pago de nómina ${period.name}`,
        type: 'PAYROLL',
        sourceModule: 'payroll',
        sourceId: period.id,
        reference: period.name,
        createdById: req.authUser!.id,
        lines: [
          { code: ACCOUNT_CODES.WAGES_PAYABLE, description: `Pago nómina ${period.name}`, debit: num(period.totalNet) },
          { code: bankCode, description: `Pago nómina ${period.name}`, credit: num(period.totalNet) },
        ],
      });
      await tx.bankAccount.update({
        where: { id: bank.id },
        data: { currentBalance: { decrement: period.totalNet } },
      });
      return tx.payrollPeriod.update({
        where: { id: period.id },
        data: { status: 'PAID', paymentJournalEntryId: entry.id },
        include: periodInclude,
      });
    });

    await audit(req, {
      module: 'payroll',
      action: 'PAY',
      entity: 'PayrollPeriod',
      entityId: period.id,
      detail: { name: period.name, totalNet: period.totalNet },
    });
    res.json(updated);
  }),
);

export default router;
