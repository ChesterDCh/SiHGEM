import { NextFunction, Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { ApiError } from '../lib/errors';

export const notFoundHandler = (req: Request, res: Response) => {
  res.status(404).json({ message: `Ruta no encontrada: ${req.method} ${req.originalUrl}` });
};

export const errorHandler = (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ApiError) {
    return res.status(err.statusCode).json({
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      message: 'Datos inválidos',
      details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const target = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : 'campo único';
      return res.status(409).json({ message: `Ya existe un registro con el mismo valor en: ${target}.` });
    }
    if (err.code === 'P2025') {
      return res.status(404).json({ message: 'El registro solicitado no existe o fue eliminado.' });
    }
    if (err.code === 'P2003') {
      return res.status(409).json({
        message: 'No se puede completar la operación porque el registro tiene información relacionada.',
      });
    }
  }

  console.error('[SiHGEM API] Error no controlado:', err);
  return res.status(500).json({
    message: 'Error interno del servidor. Intente nuevamente o contacte al administrador.',
  });
};
