import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { env } from './config/env';
import { openApiSpec } from './openapi/spec';
import { docsPage } from './openapi/docs-page';
import { errorHandler, notFoundHandler } from './middleware/error';
import { prisma } from './lib/prisma';

import authRoutes from './modules/auth/routes';
import securityRoutes from './modules/security/routes';
import configRoutes, { mastersRouter } from './modules/config/routes';
import accountingRoutes from './modules/accounting/routes';
import billingRoutes from './modules/billing/routes';
import financeRoutes from './modules/finance/routes';
import inventoryRoutes from './modules/inventory/routes';
import assetsRoutes from './modules/assets/routes';
import payrollRoutes from './modules/payroll/routes';
import budgetsRoutes from './modules/budgets/routes';
import costsRoutes from './modules/costs/routes';
import energyRoutes from './modules/energy/routes';
import reportsRoutes from './modules/reports/routes';
import dashboardRoutes from './modules/dashboard/routes';
import backupsRoutes from './modules/backups/routes';

const securityHeaders = (_req: express.Request, res: express.Response, next: express.NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-XSS-Protection', '0');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
};

const requestLogger = (req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (env.NODE_ENV === 'test') return next();
  const started = Date.now();
  res.on('finish', () => {
    if (req.path === '/api/health') return;
    const elapsed = Date.now() - started;
    console.log(
      `[SiHGEM] ${req.method} ${req.originalUrl} → ${res.statusCode} (${elapsed} ms)`,
    );
  });
  next();
};

export const createApp = () => {
  const app = express();

  app.use(securityHeaders);
  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.use(
    cors({
      // Con "*" se acepta cualquier origen (necesario para GitHub Pages o
      // acceso por IP). Se refleja el origen para no romper `credentials`.
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
          callback(null, true);
        } else {
          callback(null, false);
        }
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(requestLogger);

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', app: 'SiHGEM API', time: new Date().toISOString() });
  });

  app.get('/api/health/db', async (_req, res, next) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ok', database: 'connected' });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/docs', (_req, res) => {
    res.type('html').send(docsPage);
  });
  app.get('/api/openapi.json', (_req, res) => res.json(openApiSpec));

  app.use('/api/auth', authRoutes);
  app.use('/api', securityRoutes);
  app.use('/api/config', configRoutes);
  app.use('/api/masters', mastersRouter);
  app.use('/api/accounting', accountingRoutes);
  app.use('/api/billing', billingRoutes);
  app.use('/api/finance', financeRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/assets', assetsRoutes);
  app.use('/api/payroll', payrollRoutes);
  app.use('/api/budgets', budgetsRoutes);
  app.use('/api/costs', costsRoutes);
  app.use('/api/energy', energyRoutes);
  app.use('/api/reports', reportsRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/backups', backupsRoutes);

  app.use('/api', notFoundHandler);

  // Sirve la aplicación web compilada en producción.
  const webDist = path.resolve(__dirname, '../../web/dist');
  if (fs.existsSync(webDist)) {
    app.use(express.static(webDist));
    app.get('*', (_req, res) => res.sendFile(path.join(webDist, 'index.html')));
  } else {
    app.use(notFoundHandler);
  }

  app.use(errorHandler);
  return app;
};
