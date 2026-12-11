import { Router } from 'express';
import { z } from 'zod';
import { rateLimit } from '../../lib/rate-limit';
import { prisma } from '../../lib/prisma';
import { verifyPassword, hashPassword } from '../../lib/password';
import { signToken } from '../../lib/jwt';
import { ah } from '../../lib/async-handler';
import { ApiError } from '../../lib/errors';
import { authenticate, loadAuthUser } from '../../middleware/auth';
import { audit } from '../../lib/audit';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  message: 'Demasiados intentos de acceso. Espere unos minutos e intente nuevamente.',
});

const firstAccessLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: 'Demasiados intentos de primer acceso. Espere unos minutos e intente nuevamente.',
});

const loginSchema = z.object({
  username: z.string().trim().min(1, 'El usuario es obligatorio'),
  password: z.string().min(1, 'La contraseña es obligatoria'),
});

router.post(
  '/login',
  loginLimiter,
  ah(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      throw ApiError.badRequest('Usuario y contraseña son obligatorios.');
    }
    const { username, password } = parsed.data;

    const user = await prisma.user.findFirst({
      where: { username: { equals: username, mode: 'insensitive' } },
      include: {
        role: { include: { permissions: { include: { permission: true } } } },
      },
    });

    if (!user) throw ApiError.unauthorized('Usuario o contraseña incorrectos.');
    if (!user.active) throw ApiError.forbidden('El usuario está inactivo. Contacte al administrador.');
    if (user.employeeId && !user.credentialsSet) {
      throw ApiError.forbidden(
        'Su cuenta aún no tiene usuario y contraseña propios. Use «Primer acceso» con su carnet de identidad.',
      );
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      await prisma.auditLog.create({
        data: {
          userName: user.fullName,
          module: 'security',
          action: 'LOGIN_FAILED',
          entity: 'User',
          entityId: user.id,
          ip: req.ip,
          detail: { username },
        },
      });
      throw ApiError.unauthorized('Usuario o contraseña incorrectos.');
    }

    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    const authUser = await loadAuthUser(user.id);
    if (!authUser) throw ApiError.unauthorized('No fue posible iniciar sesión.');
    req.authUser = authUser;

    const token = signToken({ sub: user.id, username: user.username });
    await audit(req, {
      module: 'security',
      action: 'LOGIN',
      entity: 'User',
      entityId: user.id,
      detail: { username: user.username },
    });

    res.json({ token, user: authUser });
  }),
);

router.get(
  '/identity',
  ah(async (_req, res) => {
    const entity = await prisma.entityConfig.findUnique({ where: { id: 'main' } });
    res.json({
      name: entity?.name ?? 'SiHGEM',
      legalName: entity?.legalName ?? '',
      logoUrl: entity?.logoUrl ?? null,
    });
  }),
);

router.post(
  '/first-access',
  firstAccessLimiter,
  ah(async (req, res) => {
    const schema = z.object({
      idNumber: z.string().trim().min(3, 'El carnet de identidad es obligatorio'),
      confirmIdNumber: z.string().trim().min(3, 'Debe confirmar el carnet de identidad'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw ApiError.badRequest(parsed.error.issues[0]?.message ?? 'Datos inválidos.');
    }
    const { idNumber, confirmIdNumber } = parsed.data;
    if (idNumber !== confirmIdNumber) {
      throw ApiError.badRequest('Los dos carnets ingresados no coinciden. Verifique e intente nuevamente.');
    }

    const employee = await prisma.employee.findFirst({
      where: { idNumber },
      include: { user: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!employee) {
      throw ApiError.notFound('No se encontró un trabajador con ese carnet en el módulo de Nómina.');
    }
    if (employee.pendingDeletion) {
      throw ApiError.forbidden('Existe una solicitud de baja pendiente de confirmación para este trabajador.');
    }
    if (!employee.user) {
      throw ApiError.forbidden(
        employee.pendingApproval
          ? 'Su solicitud de acceso está pendiente de confirmación por el administrador.'
          : 'Su trabajador aún no tiene un acceso configurado. Contacte a Recursos Humanos.',
      );
    }
    if (employee.user.credentialsSet) {
      throw ApiError.badRequest(
        'Ya configuró su usuario y contraseña. Inicie sesión con sus credenciales.',
      );
    }

    await prisma.employee.update({
      where: { id: employee.id },
      data: { carnetVerifiedAt: new Date() },
    });
    await prisma.user.update({
      where: { id: employee.user.id },
      data: { lastLoginAt: new Date() },
    });

    const authUser = await loadAuthUser(employee.user.id);
    if (!authUser) throw ApiError.unauthorized('El acceso del trabajador está inactivo.');
    req.authUser = authUser;

    const token = signToken({ sub: employee.user.id, username: employee.user.username });
    await audit(req, {
      module: 'security',
      action: 'FIRST_ACCESS',
      entity: 'Employee',
      entityId: employee.id,
      detail: { carnet: idNumber },
    });

    res.json({ token, user: authUser });
  }),
);

router.get(
  '/demo-users',
  ah(async (_req, res) => {
    const users = await prisma.user.findMany({
      where: { active: true, employeeId: null, credentialsSet: true },
      include: { role: { include: { permissions: { include: { permission: true } } } } },
      orderBy: { role: { name: 'asc' } },
    });
    const rows = users
      .map((user) => ({
        username: user.username,
        fullName: user.fullName,
        role: {
          code: user.role.code,
          name: user.role.name,
          department: user.role.department,
        },
        permissions: user.role.permissions.map((rp) => rp.permission.code).sort(),
      }))
      .sort((a, b) =>
        a.role.code === 'ADMIN' ? -1 : b.role.code === 'ADMIN' ? 1 : a.role.name.localeCompare(b.role.name, 'es'),
      );
    res.json(rows);
  }),
);

router.get(
  '/me',
  authenticate,
  ah(async (req, res) => {
    const user = await loadAuthUser(req.authUser!.id);
    if (!user) throw ApiError.unauthorized();
    res.json(user);
  }),
);

const setupCredentialsSchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(3, 'El usuario debe tener al menos 3 caracteres')
      .max(40, 'El usuario es demasiado largo')
      .regex(/^[a-zA-Z0-9._-]+$/, 'Use solo letras, números, punto, guion o guion bajo'),
    password: z
      .string()
      .min(8, 'La contraseña debe tener al menos 8 caracteres')
      .max(72, 'La contraseña es demasiado larga'),
    confirmPassword: z.string().min(1, 'Confirme la contraseña'),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: 'La confirmación no coincide con la contraseña.',
    path: ['confirmPassword'],
  });

router.post(
  '/setup-credentials',
  authenticate,
  ah(async (req, res) => {
    const parsed = setupCredentialsSchema.safeParse(req.body);
    if (!parsed.success) {
      throw ApiError.badRequest(parsed.error.issues[0]?.message ?? 'Datos inválidos.');
    }
    const user = await prisma.user.findUnique({
      where: { id: req.authUser!.id },
      include: { employee: true },
    });
    if (!user) throw ApiError.unauthorized();
    if (!user.employee) {
      throw ApiError.badRequest('Este usuario no está vinculado a un trabajador de Nómina.');
    }
    if (user.credentialsSet) {
      throw ApiError.badRequest('Ya configuró su usuario y contraseña. Use «Cambiar contraseña» para actualizarlos.');
    }
    if (!user.employee.active) {
      throw ApiError.forbidden(
        'El administrador debe marcar al trabajador como Activo antes de crear sus credenciales.',
      );
    }
    if (user.employee.contractType !== 'PERMANENT') {
      throw ApiError.forbidden(
        'Recursos Humanos debe establecer el contrato como Permanente antes de crear sus credenciales.',
      );
    }
    if (!user.employee.accessRole) {
      throw ApiError.forbidden('El administrador debe confirmar el rol y los permisos del trabajador.');
    }
    if (user.employee.pendingDeletion) {
      throw ApiError.forbidden('Existe una solicitud de baja pendiente para su trabajador.');
    }

    const duplicate = await prisma.user.findFirst({
      where: {
        username: { equals: parsed.data.username, mode: 'insensitive' },
        NOT: { id: user.id },
      },
      select: { id: true },
    });
    if (duplicate) throw ApiError.conflict('El nombre de usuario ya está en uso. Elija otro.');

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        username: parsed.data.username,
        passwordHash: await hashPassword(parsed.data.password),
        credentialsSet: true,
        tourPending: true,
      },
    });
    await audit(req, {
      module: 'security',
      action: 'SET_CREDENTIALS',
      entity: 'User',
      entityId: updated.id,
      detail: { username: updated.username },
    });
    const authUser = await loadAuthUser(updated.id);
    res.json({
      message: 'Usuario y contraseña creados correctamente.',
      user: authUser,
    });
  }),
);

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Debe indicar la contraseña actual'),
  newPassword: z
    .string()
    .min(8, 'La nueva contraseña debe tener al menos 8 caracteres')
    .max(72, 'La contraseña es demasiado larga'),
});

router.post(
  '/change-password',
  authenticate,
  ah(async (req, res) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      throw ApiError.badRequest(parsed.error.issues[0]?.message ?? 'Datos inválidos');
    }
    const user = await prisma.user.findUnique({ where: { id: req.authUser!.id } });
    if (!user) throw ApiError.unauthorized();
    const valid = await verifyPassword(parsed.data.currentPassword, user.passwordHash);
    if (!valid) throw ApiError.badRequest('La contraseña actual no es correcta.');

    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await hashPassword(parsed.data.newPassword),
        mustChangePassword: false,
      },
    });
    await audit(req, {
      module: 'security',
      action: 'CHANGE_PASSWORD',
      entity: 'User',
      entityId: user.id,
    });
    res.json({ message: 'Contraseña actualizada correctamente.' });
  }),
);

router.post(
  '/complete-tour',
  authenticate,
  ah(async (req, res) => {
    await prisma.user.update({
      where: { id: req.authUser!.id },
      data: { tourPending: false },
    });
    res.json({ message: 'Tour completado.' });
  }),
);

export default router;
