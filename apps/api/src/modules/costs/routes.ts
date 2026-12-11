import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { ah } from '../../lib/async-handler';
import { ApiError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requirePermission } from '../../middleware/auth';
import { money, num } from '../../lib/money';
import { nextNumber } from '../../lib/sequence';
import { ACCOUNT_CODES, createCodeEntry } from '../../services/accounting.service';

const router = Router();
router.use(authenticate);

// ── Distribución de costos indirectos ────────────────────────
const distributionInclude = {
  sourceAccount: true,
  lines: { include: { costCenter: true, account: true } },
} satisfies Prisma.CostDistributionInclude;

router.get(
  '/distributions',
  requirePermission('costs.view'),
  ah(async (_req, res) => {
    const rows = await prisma.costDistribution.findMany({
      include: distributionInclude,
      orderBy: { date: 'desc' },
    });
    res.json(rows);
  }),
);

const distributionSchema = z.object({
  period: z.string().trim().min(4, 'Indique el período'),
  date: z.coerce.date(),
  description: z.string().trim().min(3, 'La descripción es obligatoria'),
  totalAmount: z.coerce.number().positive('El importe debe ser mayor que cero'),
  sourceAccountId: z.string().min(1, 'Seleccione la cuenta de origen'),
  lines: z
    .array(
      z.object({
        costCenterId: z.string().min(1, 'Seleccione un centro de costo'),
        accountId: z.string().min(1, 'Seleccione una cuenta de gasto'),
        percentage: z.coerce.number().positive().max(100),
      }),
    )
    .min(1, 'Agregue al menos una línea'),
});

router.post(
  '/distributions',
  requirePermission('costs.create'),
  ah(async (req, res) => {
    const body = distributionSchema.parse(req.body);
    const totalPct = money(body.lines.reduce((acc, line) => acc + line.percentage, 0));
    if (Math.abs(totalPct - 100) > 0.01) {
      throw ApiError.badRequest(`Los porcentajes deben sumar 100%. Actual: ${totalPct}%.`);
    }
    let accumulated = 0;
    const lines = body.lines.map((line, index) => {
      const isLast = index === body.lines.length - 1;
      const amount = isLast ? money(body.totalAmount - accumulated) : money((body.totalAmount * line.percentage) / 100);
      accumulated = money(accumulated + amount);
      return { ...line, amount };
    });

    const row = await prisma.$transaction(async (tx) => {
      const number = await nextNumber(tx, 'DIS', body.date);
      return tx.costDistribution.create({
        data: {
          number,
          period: body.period,
          date: body.date,
          description: body.description,
          totalAmount: body.totalAmount,
          sourceAccountId: body.sourceAccountId,
          lines: { create: lines },
        },
        include: distributionInclude,
      });
    });
    await audit(req, {
      module: 'costs',
      action: 'CREATE',
      entity: 'CostDistribution',
      entityId: row.id,
      detail: { number: row.number, total: row.totalAmount },
    });
    res.status(201).json(row);
  }),
);

router.post(
  '/distributions/:id/post',
  requirePermission('costs.post'),
  ah(async (req, res) => {
    const distribution = await prisma.costDistribution.findUnique({
      where: { id: req.params.id },
      include: distributionInclude,
    });
    if (!distribution) throw ApiError.notFound('Distribución no encontrada.');
    if (distribution.status === 'POSTED') throw ApiError.badRequest('La distribución ya fue contabilizada.');

    const updated = await prisma.$transaction(async (tx) => {
      const entry = await createCodeEntry(tx, {
        date: distribution.date,
        description: `Distribución de costos ${distribution.number} · ${distribution.description}`,
        type: 'COST',
        sourceModule: 'costs',
        sourceId: distribution.id,
        reference: distribution.number,
        createdById: req.authUser!.id,
        lines: [
          ...distribution.lines.map((line) => ({
            code: line.account.code,
            description: `${distribution.description} · ${line.costCenter.name}`,
            costCenterId: line.costCenterId,
            debit: num(line.amount),
          })),
          {
            code: distribution.sourceAccount.code,
            description: `Distribución ${distribution.number}`,
            credit: num(distribution.totalAmount),
          },
        ],
      });
      return tx.costDistribution.update({
        where: { id: distribution.id },
        data: { status: 'POSTED', journalEntryId: entry.id },
        include: distributionInclude,
      });
    });

    await audit(req, {
      module: 'costs',
      action: 'POST',
      entity: 'CostDistribution',
      entityId: distribution.id,
      detail: { number: distribution.number },
    });
    res.json(updated);
  }),
);

router.delete(
  '/distributions/:id',
  requirePermission('costs.create'),
  ah(async (req, res) => {
    const row = await prisma.costDistribution.findUnique({ where: { id: req.params.id } });
    if (!row) throw ApiError.notFound('Distribución no encontrada.');
    if (row.status === 'POSTED') throw ApiError.badRequest('No puede eliminar una distribución contabilizada.');
    await prisma.costDistribution.delete({ where: { id: row.id } });
    await audit(req, { module: 'costs', action: 'DELETE', entity: 'CostDistribution', entityId: row.id });
    res.json({ message: 'Distribución eliminada.' });
  }),
);

// ── Costos de producción / servicios ─────────────────────────
router.get(
  '/production',
  requirePermission('costs.view'),
  ah(async (_req, res) => {
    const rows = await prisma.productionCost.findMany({
      include: { product: true },
      orderBy: { date: 'desc' },
    });
    res.json(rows);
  }),
);

const productionSchema = z.object({
  date: z.coerce.date(),
  period: z.string().trim().min(4, 'Indique el período'),
  productId: z.string().optional().nullable(),
  serviceName: z.string().trim().optional(),
  units: z.coerce.number().positive('Las unidades deben ser mayores que cero'),
  directMaterials: z.coerce.number().min(0).default(0),
  directLabor: z.coerce.number().min(0).default(0),
  indirectCosts: z.coerce.number().min(0).default(0),
});

router.post(
  '/production',
  requirePermission('costs.create'),
  ah(async (req, res) => {
    const body = productionSchema.parse(req.body);
    if (!body.productId && !body.serviceName) {
      throw ApiError.badRequest('Seleccione un producto o indique el nombre del servicio.');
    }
    const totalCost = money(body.directMaterials + body.directLabor + body.indirectCosts);
    if (totalCost <= 0) throw ApiError.badRequest('El costo total debe ser mayor que cero.');
    const unitCost = money(totalCost / body.units);

    const row = await prisma.$transaction(async (tx) => {
      const number = await nextNumber(tx, 'PRO', body.date);
      return tx.productionCost.create({
        data: {
          number,
          date: body.date,
          period: body.period,
          productId: body.productId || null,
          serviceName: body.serviceName || null,
          units: body.units,
          directMaterials: body.directMaterials,
          directLabor: body.directLabor,
          indirectCosts: body.indirectCosts,
          totalCost,
          unitCost,
        },
        include: { product: true },
      });
    });
    await audit(req, {
      module: 'costs',
      action: 'CREATE',
      entity: 'ProductionCost',
      entityId: row.id,
      detail: { number: row.number, totalCost },
    });
    res.status(201).json(row);
  }),
);

router.post(
  '/production/:id/post',
  requirePermission('costs.post'),
  ah(async (req, res) => {
    const cost = await prisma.productionCost.findUnique({ where: { id: req.params.id } });
    if (!cost) throw ApiError.notFound('Cálculo de costo no encontrado.');
    if (cost.status === 'POSTED') throw ApiError.badRequest('El costo ya fue contabilizado.');

    const updated = await prisma.$transaction(async (tx) => {
      const entry = await createCodeEntry(tx, {
        date: cost.date,
        description: `Costo de ${cost.serviceName ?? 'producción'} ${cost.number}`,
        type: 'PRODUCTION',
        sourceModule: 'costs',
        sourceId: cost.id,
        reference: cost.number,
        createdById: req.authUser!.id,
        lines: [
          {
            code: cost.productId ? ACCOUNT_CODES.INVENTORY : ACCOUNT_CODES.COST_OF_SALES,
            description: `Costo ${cost.number}`,
            debit: num(cost.totalCost),
          },
          {
            code: ACCOUNT_CODES.PRODUCTION_APPLIED,
            description: `Costos aplicados ${cost.number}`,
            credit: num(cost.totalCost),
          },
        ],
      });
      return tx.productionCost.update({
        where: { id: cost.id },
        data: { status: 'POSTED', journalEntryId: entry.id },
        include: { product: true },
      });
    });

    await audit(req, {
      module: 'costs',
      action: 'POST',
      entity: 'ProductionCost',
      entityId: cost.id,
      detail: { number: cost.number },
    });
    res.json(updated);
  }),
);

export default router;
