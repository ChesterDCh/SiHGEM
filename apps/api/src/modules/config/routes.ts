import { Router } from 'express';
import { AccountType, FiscalYearStatus } from '@prisma/client';
import { z } from 'zod';
import { ah } from '../../lib/async-handler';
import { ApiError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requirePermission } from '../../middleware/auth';

const router = Router();
router.use(authenticate);

// ── Entidad ──────────────────────────────────────────────────
router.get(
  '/entity',
  requirePermission('config.view'),
  ah(async (_req, res) => {
    const entity = await prisma.entityConfig.findUnique({ where: { id: 'main' } });
    res.json(entity);
  }),
);

const entitySchema = z.object({
  name: z.string().trim().min(2, 'El nombre comercial es obligatorio'),
  legalName: z.string().trim().min(2, 'La razón social es obligatoria'),
  taxId: z.string().trim().min(1, 'El identificativo fiscal es obligatorio'),
  address: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  email: z.string().email('Correo inválido').optional().or(z.literal('')),
  currency: z.string().trim().min(3, 'Indique la moneda base').max(5),
  currencySymbol: z.string().trim().min(1).max(5),
  taxRate: z.coerce.number().min(0).max(100),
  fiscalYearStartMonth: z.coerce.number().min(1).max(12),
  logoUrl: z
    .string()
    .max(2_000_000, 'La imagen del logo es demasiado grande (máx. 2 MB)')
    .refine(
      (value) => value === '' || /^data:image\/(png|jpe?g|webp|gif);base64,/.test(value),
      'Formato de imagen no válido',
    )
    .optional(),
  footerNote: z.string().optional(),
});

router.put(
  '/entity',
  requirePermission('config.manage'),
  ah(async (req, res) => {
    const body = entitySchema.parse(req.body);
    const data = { ...body, email: body.email || null, logoUrl: body.logoUrl || null };
    const entity = await prisma.entityConfig.upsert({
      where: { id: 'main' },
      create: { id: 'main', ...data },
      update: data,
    });
    await audit(req, { module: 'config', action: 'UPDATE', entity: 'EntityConfig', entityId: entity.id });
    res.json(entity);
  }),
);

// ── Ejercicios fiscales ──────────────────────────────────────
router.get(
  '/fiscal-years',
  requirePermission('config.view'),
  ah(async (_req, res) => {
    const years = await prisma.fiscalYear.findMany({ orderBy: { startDate: 'desc' } });
    res.json(years);
  }),
);

const fiscalYearSchema = z.object({
  name: z.string().trim().min(4, 'El nombre del ejercicio es obligatorio'),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  isCurrent: z.boolean().optional(),
});

router.post(
  '/fiscal-years',
  requirePermission('config.manage'),
  ah(async (req, res) => {
    const body = fiscalYearSchema.parse(req.body);
    if (body.endDate <= body.startDate) {
      throw ApiError.badRequest('La fecha de cierre debe ser posterior a la fecha de inicio.');
    }
    const year = await prisma.$transaction(async (tx) => {
      if (body.isCurrent) {
        await tx.fiscalYear.updateMany({ data: { isCurrent: false } });
      }
      return tx.fiscalYear.create({
        data: {
          name: body.name,
          startDate: body.startDate,
          endDate: body.endDate,
          isCurrent: body.isCurrent ?? false,
        },
      });
    });
    await audit(req, {
      module: 'config',
      action: 'CREATE',
      entity: 'FiscalYear',
      entityId: year.id,
      detail: { name: year.name },
    });
    res.status(201).json(year);
  }),
);

router.put(
  '/fiscal-years/:id',
  requirePermission('config.manage'),
  ah(async (req, res) => {
    const body = fiscalYearSchema.partial().parse(req.body);
    const existing = await prisma.fiscalYear.findUnique({ where: { id: req.params.id } });
    if (!existing) throw ApiError.notFound('Ejercicio fiscal no encontrado.');
    if (existing.status === 'CLOSED') throw ApiError.badRequest('El ejercicio fiscal está cerrado.');
    const year = await prisma.$transaction(async (tx) => {
      if (body.isCurrent) await tx.fiscalYear.updateMany({ data: { isCurrent: false } });
      return tx.fiscalYear.update({
        where: { id: existing.id },
        data: {
          name: body.name,
          startDate: body.startDate,
          endDate: body.endDate,
          isCurrent: body.isCurrent,
        },
      });
    });
    await audit(req, { module: 'config', action: 'UPDATE', entity: 'FiscalYear', entityId: year.id });
    res.json(year);
  }),
);

router.post(
  '/fiscal-years/:id/close',
  requirePermission('config.manage'),
  ah(async (req, res) => {
    const year = await prisma.fiscalYear.findUnique({ where: { id: req.params.id } });
    if (!year) throw ApiError.notFound('Ejercicio fiscal no encontrado.');
    if (year.status === 'CLOSED') throw ApiError.badRequest('El ejercicio ya está cerrado.');
    const updated = await prisma.fiscalYear.update({
      where: { id: year.id },
      data: { status: FiscalYearStatus.CLOSED, isCurrent: false },
    });
    await audit(req, {
      module: 'config',
      action: 'CLOSE',
      entity: 'FiscalYear',
      entityId: year.id,
      detail: { name: year.name },
    });
    res.json(updated);
  }),
);

// ── Catálogo de cuentas ──────────────────────────────────────
router.get(
  '/accounts',
  requirePermission('config.view'),
  ah(async (_req, res) => {
    const accounts = await prisma.account.findMany({ orderBy: { code: 'asc' } });
    res.json(accounts);
  }),
);

const accountSchema = z.object({
  code: z.string().trim().min(1, 'El código es obligatorio').max(20),
  name: z.string().trim().min(2, 'El nombre es obligatorio'),
  type: z.nativeEnum(AccountType),
  parentId: z.string().optional().nullable(),
  isPostable: z.boolean().optional(),
  active: z.boolean().optional(),
  description: z.string().trim().optional(),
});

router.post(
  '/accounts',
  requirePermission('config.manage'),
  ah(async (req, res) => {
    const body = accountSchema.parse(req.body);
    if (body.parentId) {
      const parent = await prisma.account.findUnique({ where: { id: body.parentId } });
      if (!parent) throw ApiError.badRequest('La cuenta padre no existe.');
    }
    const account = await prisma.account.create({
      data: { ...body, parentId: body.parentId || null, description: body.description || null },
    });
    await audit(req, {
      module: 'config',
      action: 'CREATE',
      entity: 'Account',
      entityId: account.id,
      detail: { code: account.code, name: account.name },
    });
    res.status(201).json(account);
  }),
);

router.put(
  '/accounts/:id',
  requirePermission('config.manage'),
  ah(async (req, res) => {
    const body = accountSchema.partial().parse(req.body);
    const existing = await prisma.account.findUnique({ where: { id: req.params.id } });
    if (!existing) throw ApiError.notFound('Cuenta contable no encontrada.');
    if (body.parentId === existing.id) throw ApiError.badRequest('Una cuenta no puede ser su propia padre.');
    const account = await prisma.account.update({
      where: { id: existing.id },
      data: { ...body, parentId: body.parentId || null },
    });
    await audit(req, {
      module: 'config',
      action: 'UPDATE',
      entity: 'Account',
      entityId: account.id,
      detail: { code: account.code },
    });
    res.json(account);
  }),
);

router.delete(
  '/accounts/:id',
  requirePermission('config.manage'),
  ah(async (req, res) => {
    const account = await prisma.account.findUnique({
      where: { id: req.params.id },
      include: {
        _count: {
          select: {
            journalLines: true,
            budgetLines: true,
            children: true,
            distributions: true,
            paymentDebits: true,
            expenses: true,
          },
        },
      },
    });
    if (!account) throw ApiError.notFound('Cuenta contable no encontrada.');
    const used =
      account._count.journalLines +
      account._count.budgetLines +
      account._count.children +
      account._count.distributions +
      account._count.paymentDebits +
      account._count.expenses;
    if (used > 0) {
      throw ApiError.conflict('La cuenta tiene movimientos o registros asociados. Desactívela en lugar de eliminarla.');
    }
    await prisma.account.delete({ where: { id: account.id } });
    await audit(req, { module: 'config', action: 'DELETE', entity: 'Account', entityId: account.id });
    res.json({ message: 'Cuenta eliminada.' });
  }),
);

// ── Centros de costo ─────────────────────────────────────────
router.get(
  '/cost-centers',
  requirePermission('config.view'),
  ah(async (_req, res) => {
    const rows = await prisma.costCenter.findMany({ orderBy: { code: 'asc' } });
    res.json(rows);
  }),
);

const costCenterSchema = z.object({
  code: z.string().trim().min(1, 'El código es obligatorio').max(20),
  name: z.string().trim().min(2, 'El nombre es obligatorio'),
  manager: z.string().trim().optional(),
  active: z.boolean().optional(),
});

router.post(
  '/cost-centers',
  requirePermission('config.manage'),
  ah(async (req, res) => {
    const body = costCenterSchema.parse(req.body);
    const row = await prisma.costCenter.create({ data: { ...body, manager: body.manager || null } });
    await audit(req, { module: 'config', action: 'CREATE', entity: 'CostCenter', entityId: row.id });
    res.status(201).json(row);
  }),
);

router.put(
  '/cost-centers/:id',
  requirePermission('config.manage'),
  ah(async (req, res) => {
    const body = costCenterSchema.partial().parse(req.body);
    const row = await prisma.costCenter.update({ where: { id: req.params.id }, data: body });
    await audit(req, { module: 'config', action: 'UPDATE', entity: 'CostCenter', entityId: row.id });
    res.json(row);
  }),
);

router.delete(
  '/cost-centers/:id',
  requirePermission('config.manage'),
  ah(async (req, res) => {
    const used = await prisma.costCenter.findUnique({
      where: { id: req.params.id },
      include: {
        _count: {
          select: { journalLines: true, budgetLines: true, distribution: true, fixedAssets: true, employees: true, vehicles: true },
        },
      },
    });
    if (!used) throw ApiError.notFound('Centro de costo no encontrado.');
    const total = Object.values(used._count).reduce((a, b) => a + b, 0);
    if (total > 0) throw ApiError.conflict('El centro de costo tiene registros asociados. Desactívelo.');
    await prisma.costCenter.delete({ where: { id: used.id } });
    await audit(req, { module: 'config', action: 'DELETE', entity: 'CostCenter', entityId: used.id });
    res.json({ message: 'Centro de costo eliminado.' });
  }),
);

// ── Elementos de gasto ───────────────────────────────────────
router.get(
  '/expense-elements',
  requirePermission('config.view'),
  ah(async (_req, res) => {
    const rows = await prisma.expenseElement.findMany({
      include: { account: true },
      orderBy: { code: 'asc' },
    });
    res.json(rows);
  }),
);

const expenseElementSchema = z.object({
  code: z.string().trim().min(1, 'El código es obligatorio').max(20),
  name: z.string().trim().min(2, 'El nombre es obligatorio'),
  accountId: z.string().optional().nullable(),
  description: z.string().trim().optional(),
  active: z.boolean().optional(),
});

router.post(
  '/expense-elements',
  requirePermission('config.manage'),
  ah(async (req, res) => {
    const body = expenseElementSchema.parse(req.body);
    const row = await prisma.expenseElement.create({
      data: { ...body, accountId: body.accountId || null, description: body.description || null },
      include: { account: true },
    });
    await audit(req, { module: 'config', action: 'CREATE', entity: 'ExpenseElement', entityId: row.id });
    res.status(201).json(row);
  }),
);

router.put(
  '/expense-elements/:id',
  requirePermission('config.manage'),
  ah(async (req, res) => {
    const body = expenseElementSchema.partial().parse(req.body);
    const row = await prisma.expenseElement.update({
      where: { id: req.params.id },
      data: { ...body, accountId: body.accountId || null },
      include: { account: true },
    });
    await audit(req, { module: 'config', action: 'UPDATE', entity: 'ExpenseElement', entityId: row.id });
    res.json(row);
  }),
);

router.delete(
  '/expense-elements/:id',
  requirePermission('config.manage'),
  ah(async (req, res) => {
    await prisma.expenseElement.delete({ where: { id: req.params.id } });
    await audit(req, { module: 'config', action: 'DELETE', entity: 'ExpenseElement', entityId: req.params.id });
    res.json({ message: 'Elemento de gasto eliminado.' });
  }),
);

export default router;

// ── Catálogos maestros para formularios ──────────────────────
export const mastersRouter = Router();
mastersRouter.use(authenticate);
mastersRouter.get(
  '/',
  ah(async (_req, res) => {
    const [entity, fiscalYears, accounts, costCenters, expenseElements, warehouses, products, customers, bankAccounts, payrollSettings] =
      await Promise.all([
        prisma.entityConfig.findUnique({ where: { id: 'main' } }),
        prisma.fiscalYear.findMany({ orderBy: { startDate: 'desc' } }),
        prisma.account.findMany({ where: { active: true }, orderBy: { code: 'asc' } }),
        prisma.costCenter.findMany({ where: { active: true }, orderBy: { code: 'asc' } }),
        prisma.expenseElement.findMany({ where: { active: true }, include: { account: true }, orderBy: { code: 'asc' } }),
        prisma.warehouse.findMany({ where: { active: true }, orderBy: { code: 'asc' } }),
        prisma.product.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
        prisma.customer.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
        prisma.bankAccount.findMany({ where: { active: true }, orderBy: { code: 'asc' } }),
        prisma.payrollSettings.findUnique({ where: { id: 'main' } }),
      ]);
    res.json({ entity, fiscalYears, accounts, costCenters, expenseElements, warehouses, products, customers, bankAccounts, payrollSettings });
  }),
);
