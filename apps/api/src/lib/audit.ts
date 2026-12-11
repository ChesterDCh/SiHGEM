import { Request } from 'express';
import { prisma } from './prisma';

interface AuditInput {
  module: string;
  action: string;
  entity?: string;
  entityId?: string;
  detail?: unknown;
}

/** Registra una acción relevante en la bitácora de auditoría. */
export async function audit(req: Request, input: AuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: req.authUser?.id,
        userName: req.authUser?.fullName ?? req.authUser?.username ?? 'Sistema',
        module: input.module,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId,
        detail: input.detail === undefined ? undefined : JSON.parse(JSON.stringify(input.detail)),
        ip: req.ip,
      },
    });
  } catch (error) {
    console.error('No se pudo registrar la auditoría:', error);
  }
}
