import { NextFunction, Request, RequestHandler, Response } from 'express';
import { ZodError, ZodTypeAny } from 'zod';
import { ApiError } from '../lib/errors';

type Source = 'body' | 'query' | 'params';

export const validate =
  (schema: ZodTypeAny, source: Source = 'body'): RequestHandler =>
  (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      return next(ApiError.badRequest('Datos inválidos. Revise los campos del formulario.', details));
    }
    (req as unknown as Record<Source, unknown>)[source] = result.data;
    next();
  };

export const parseQuery = <T>(schema: ZodTypeAny, req: Request): T => {
  const result = schema.safeParse(req.query);
  if (!result.success) {
    const details = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    throw ApiError.badRequest('Parámetros de consulta inválidos', details);
  }
  return result.data as T;
};

export const handleZod = (error: unknown): never => {
  if (error instanceof ZodError) {
    throw ApiError.badRequest(
      'Datos inválidos',
      error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  throw error;
};
