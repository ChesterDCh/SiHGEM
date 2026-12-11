import { NextFunction, Request, Response } from 'express';

interface RateLimitOptions {
  windowMs: number;
  limit: number;
  message?: string;
}

/**
 * Limitador de peticiones en memoria (sin dependencias externas).
 * Suficiente para una instancia única de SiHGEM; en despliegues con varios
 * procesos conviene sustituirlo por un almacén compartido (Redis).
 */
export function rateLimit({ windowMs, limit, message }: RateLimitOptions) {
  const buckets = new Map<string, number[]>();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, hits] of buckets) {
      const active = hits.filter((time) => now - time < windowMs);
      if (active.length === 0) buckets.delete(key);
      else buckets.set(key, active);
    }
  }, Math.max(60_000, windowMs));
  cleanup.unref?.();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip ?? 'unknown'}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const hits = (buckets.get(key) ?? []).filter((time) => now - time < windowMs);
    hits.push(now);
    buckets.set(key, hits);

    const remaining = Math.max(0, limit - hits.length);
    res.setHeader('RateLimit-Limit', String(limit));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(Math.ceil((windowMs - (now - hits[0])) / 1000)));

    if (hits.length > limit) {
      res
        .status(429)
        .json({ message: message ?? 'Demasiadas solicitudes. Intente nuevamente más tarde.' });
      return;
    }
    next();
  };
}
