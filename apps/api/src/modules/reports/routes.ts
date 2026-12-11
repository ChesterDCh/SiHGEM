import { Router, type Request } from 'express';
import { ah } from '../../lib/async-handler';
import { prisma } from '../../lib/prisma';
import { authenticate, requirePermission } from '../../middleware/auth';
import { buildReport, canAccessReport, reportCatalog } from '../../services/reports.service';
import { exportReportExcel, exportReportPdf, workerIdentifier, type ReportWorker } from '../../services/export.service';
import { generateQr } from '../../lib/qr';
import type { AuthUser } from '../../types/express';

const router = Router();
router.use(authenticate);

const workerOf = (auth: AuthUser): ReportWorker => ({
  department: auth.department ?? auth.role.department ?? 'General',
  role: auth.role.name,
  fullName: auth.fullName,
  idNumber: auth.idNumber,
});

const reportParams = (req: Request) => {
  const auth = req.authUser!;
  return {
    from: req.query.from ? String(req.query.from) : undefined,
    to: req.query.to ? String(req.query.to) : undefined,
    accountId: req.query.accountId ? String(req.query.accountId) : undefined,
    budgetId: req.query.budgetId ? String(req.query.budgetId) : undefined,
    payrollPeriodId: req.query.payrollPeriodId ? String(req.query.payrollPeriodId) : undefined,
    bankAccountId: req.query.bankAccountId ? String(req.query.bankAccountId) : undefined,
    salary: auth.role.code === 'ADMIN' || auth.permissions.includes('payroll.salary'),
  };
};

router.get(
  '/',
  requirePermission('reports.view'),
  ah(async (req, res) => {
    res.json(reportCatalog(req.authUser));
  }),
);

router.get(
  '/:slug/export',
  requirePermission('reports.export'),
  ah(async (req, res) => {
    const format = String(req.query.format ?? 'pdf').toLowerCase();
    if (format !== 'pdf' && format !== 'xls' && format !== 'xlsx') {
      res.status(400).json({ message: 'Formato de exportación no válido. Use pdf o xls.' });
      return;
    }
    // El Auditor es un perfil de consulta: solo puede descargar en PDF.
    if (req.authUser!.role.code === 'AUDITOR' && format !== 'pdf') {
      res.status(403).json({ message: 'El rol Auditor solo puede exportar reportes en PDF.' });
      return;
    }
    if (!canAccessReport(req.authUser, req.params.slug)) {
      res.status(403).json({ message: 'No tiene permiso para consultar este reporte.' });
      return;
    }
    const dataset = await buildReport(req.params.slug, reportParams(req));
    const entity = await prisma.entityConfig.findUnique({ where: { id: 'main' } });
    const filename = `SiHGEM-${dataset.slug}-${new Date().toISOString().slice(0, 10)}`;

    if (format === 'xls' || format === 'xlsx') {
      const buffer = await exportReportExcel(dataset, entity);
      res.setHeader('Content-Type', 'application/vnd.ms-excel; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.xls"`);
      res.send(buffer);
      return;
    }

    const buffer = await exportReportPdf(dataset, entity, workerOf(req.authUser!));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}.pdf"`);
    res.send(buffer);
  }),
);

router.get(
  '/:slug',
  requirePermission('reports.view'),
  ah(async (req, res) => {
    if (!canAccessReport(req.authUser, req.params.slug)) {
      res.status(403).json({ message: 'No tiene permiso para consultar este reporte.' });
      return;
    }
    const dataset = await buildReport(req.params.slug, reportParams(req));
    const worker = workerOf(req.authUser!);
    const identifier = workerIdentifier(worker);
    res.json({ ...dataset, print: { worker, identifier, qr: generateQr(identifier).modules } });
  }),
);

export default router;
