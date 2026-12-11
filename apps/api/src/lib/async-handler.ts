import { NextFunction, Request, RequestHandler, Response } from 'express';

/** Envuelve handlers async para que Express capture los rechazos. */
export const ah =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
