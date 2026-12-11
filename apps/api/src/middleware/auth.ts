import { NextFunction, Request, Response } from 'express';
import { AuthUser } from '../types/express';
import { prisma } from '../lib/prisma';
import { verifyToken } from '../lib/jwt';
import { ApiError } from '../lib/errors';

const READ_ONLY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const employeePermissions = (permissions: string[], accessPermissions: unknown): string[] => {
  if (!Array.isArray(accessPermissions)) return permissions;
  const allowed = accessPermissions.filter((code): code is string => typeof code === 'string');
  return permissions.filter((code) => allowed.includes(code));
};

export const loadAuthUser = async (userId: string): Promise<AuthUser | null> => {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      role: { include: { permissions: { include: { permission: true } } } },
      employee: true,
    },
  });
  if (!user || !user.active) return null;

  const employee = user.employee;
  const rolePermissions = user.role.permissions.map((rp) => rp.permission.code);
  const permissions = employee
    ? employee.accessRole
      ? employeePermissions(rolePermissions, employee.accessPermissions)
      : []
    : rolePermissions;

  const fullyActive = employee
    ? employee.active &&
      employee.contractType === 'PERMANENT' &&
      user.credentialsSet &&
      !employee.pendingDeletion
    : true;

  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    department: user.department,
    idNumber: user.idNumber,
    employeeId: user.employeeId,
    credentialsSet: user.credentialsSet,
    mustChangePassword: user.mustChangePassword,
    tourPending: user.tourPending,
    readOnly: !fullyActive,
    onboarding: employee
      ? {
          employeeId: employee.id,
          employeeActive: employee.active,
          contractType: employee.contractType,
          roleName: employee.accessRole,
          credentialsSet: user.credentialsSet,
          pendingDeletion: employee.pendingDeletion,
          fullyActive,
        }
      : null,
    role: {
      id: user.role.id,
      code: user.role.code,
      name: user.role.name,
      department: user.role.department,
    },
    permissions,
  };
};

export const authenticate = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw ApiError.unauthorized('Token de acceso requerido');
    const token = header.slice(7);
    let payload;
    try {
      payload = verifyToken(token);
    } catch {
      throw ApiError.unauthorized('Sesi��n expirada o token invǭlido');
    }
    const authUser = await loadAuthUser(payload.sub);
    if (!authUser) throw ApiError.unauthorized('El usuario no existe o estǭ inactivo');
    req.authUser = authUser;
    next();
  } catch (error) {
    next(error);
  }
};

export const requirePermission =
  (...required: string[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    const user = req.authUser;
    if (!user) return next(ApiError.unauthorized());
    if (user.readOnly && !READ_ONLY_METHODS.has(req.method)) {
      return next(
        ApiError.forbidden(
          'Su cuenta está en modo de solo lectura. Complete la activación, el contrato permanente y sus credenciales para poder modificar información.',
        ),
      );
    }
    if (user.role.code === 'ADMIN' || user.permissions.includes('*')) return next();
    const allowed = required.some((code) => user.permissions.includes(code));
    if (!allowed) {
      return next(ApiError.forbidden(`Permiso requerido: ${required.join(' o ')}`));
    }
    next();
  };
