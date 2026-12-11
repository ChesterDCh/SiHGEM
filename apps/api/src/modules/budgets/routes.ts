import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { ah } from '../../lib/async-handler';
import { ApiError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requirePermission } from '../../middleware/auth';
import { endOfDay, startOfDay } from '../../lib/dates';
import { money, num } from '../../lib/money';

const router = Router();
router.use(authenticate);

const budgetInclude = {
  fiscalYear: true,
  lines: { include: { account: true, costCenter: true } },
} satisfies Prisma.BudgetInclude;

router.get(
  '/budgets',
  requirePermission('budgets.view'),
  ah(async (_req, res) => {
    const rows = await prisma.budget.findMany({
      include: budgetInclude,
      orderBy: { createdAt: 'desc' },
    });
    res.json(rows);
  }),
);

const budgetSchema = z.object({
  name: z.string().trim().min(3, 'El nombre del presupuesto es obligatorio'),
  fiscalYearId: z.string().min(1, 'Seleccione un ejercicio fiscal'),
  lines: z
    .array(
      z.object({
        accountId: z.string().min(1),
        costCenterId: z.string().optional().nullable(),
        annualAmount: z.coerce.number().min(0),
      }),
    )
    .min(1, 'Agregue al menos una línea presupuestaria'),
});

router.post(
  '/budgets',
  requirePermission('budgets.create'),
  ah(async (req, res) => {
    const body = budgetSchema.parse(req.body);
    const totalAmount = money(body.lines.reduce((acc, line) => acc + line.annualAmount, 0));
    const row = await prisma.budget.create({
      data: {
        name: body.name,
        fiscalYearId: body.fiscalYearId,
        totalAmount,
        lines: {
          create: body.lines.map((line) => ({
            accountId: line.accountId,
            costCenterId: line.costCenterId || null,
            annualAmount: line.annualAmount,
          })),
        },
      },
      include: budgetInclude,
    });
    await audit(req, {
      module: 'budgets',
      action: 'CREATE',
      entity: 'Budget',
      entityId: row.id,
      detail: { name: row.name, totalAmount },
    });
    res.status(201).json(row);
  }),
);

router.put(
  '/budgets/:id',
  requirePermission('budgets.create'),
  ah(async (req, res) => {
    const body = budgetSchema.partial().parse(req.body);
    const existing = await prisma.budget.findUnique({ where: { id: req.params.id } });
    if (!existing) throw ApiError.notFound('Presupuesto no encontrado.');
    if (existing.status !== 'DRAFT') throw ApiError.badRequest('Solo puede editar presupuestos en borrador.');

    const totalAmount = body.lines
      ? money(body.lines.reduce((acc, line) => acc + line.annualAmount, 0))
      : undefined;

    const row = await prisma.$transaction(async (tx) => {
      if (body.lines) {
        await tx.budgetLine.deleteMany({ where: { budgetId: existing.id } });
        await tx.budgetLine.createMany({
          data: body.lines.map((line) => ({
            budgetId: existing.id,
            accountId: line.accountId,
            costCenterId: line.costCenterId || null,
            annualAmount: line.annualAmount,
          })),
        });
      }
      return tx.budget.update({
        where: { id: existing.id },
        data: {
          name: body.name,
          fiscalYearId: body.fiscalYearId,
          totalAmount,
        },
        include: budgetInclude,
      });
    });
    await audit(req, { module: 'budgets', action: 'UPDATE', entity: 'Budget', entityId: row.id });
    res.json(row);
  }),
);

router.post(
  '/budgets/:id/status',
  requirePermission('budgets.approve'),
  ah(async (req, res) => {
    const body = z.object({ status: z.enum(['APPROVED', 'CLOSED', 'DRAFT']) }).parse(req.body);
    const row = await prisma.budget.update({
      where: { id: req.params.id },
      data: { status: body.status },
      include: budgetInclude,
    });
    await audit(req, {
      module: 'budgets',
      action: body.status,
      entity: 'Budget',
      entityId: row.id,
    });
    res.json(row);
  }),
);

router.delete(
  '/budgets/:id',
  requirePermission('budgets.create'),
  ah(async (req, res) => {
    const budget = await prisma.budget.findUnique({ where: { id: req.params.id } });
    if (!budget) throw ApiError.notFound('Presupuesto no encontrado.');
    if (budget.status !== 'DRAFT') throw ApiError.badRequest('Solo puede eliminar presupuestos en borrador.');
    await prisma.budget.delete({ where: { id: budget.id } });
    await audit(req, { module: 'budgets', action: 'DELETE', entity: 'Budget', entityId: budget.id });
    res.json({ message: 'Presupuesto eliminado.' });
  }),
);

router.get(
  '/budgets/:id/execution',
  requirePermission('budgets.view'),
  ah(async (req, res) => {
    const budget = await prisma.budget.findUnique({
      where: { id: req.params.id },
      include: { fiscalYear: true, lines: { include: { account: true, costCenter: true } } },
    });
    if (!budget) throw ApiError.notFound('Presupuesto no encontrado.');
    const from = req.query.from
      ? startOfDay(String(req.query.from))
      : startOfDay(budget.fiscalYear.startDate);
    const to = req.query.to ? endOfDay(String(req.query.to)) : endOfDay(budget.fiscalYear.endDate);

    const rows = await Promise.all(
      budget.lines.map(async (line) => {
        const aggregate = await prisma.journalLine.aggregate({
          where: {
            accountId: line.accountId,
            ...(line.costCenterId ? { costCenterId: line.costCenterId } : {}),
            entry: { status: 'POSTED', date: { gte: from, lte: to } },
          },
          _sum: { debit: true, credit: true },
        });
        const actual = money(num(aggregate._sum.debit) - num(aggregate._sum.credit));
        const budgeted = num(line.annualAmount);
        return {
          lineId: line.id,
          accountId: line.accountId,
          code: line.account.code,
          name: line.account.name,
          accountType: line.account.type,
          costCenter: line.costCenter ? `${line.costCenter.code} · ${line.costCenter.name}` : 'General',
          budgeted,
          actual,
          available: money(budgeted - actual),
          execution: budgeted > 0 ? money((actual / budgeted) * 100) : actual > 0 ? 100 : 0,
        };
      }),
    );

    const totalBudgeted = money(rows.reduce((a, r) => a + r.budgeted, 0));
    const totalActual = money(rows.reduce((a, r) => a + r.actual, 0));
    res.json({
      budget: { id: budget.id, name: budget.name, status: budget.status, fiscalYear: budget.fiscalYear },
      from,
      to,
      rows,
      totals: {
        budgeted: totalBudgeted,
        actual: totalActual,
        available: money(totalBudgeted - totalActual),
        execution: totalBudgeted > 0 ? money((totalActual / totalBudgeted) * 100) : 0,
      },
    });
  }),
);

export default router;
