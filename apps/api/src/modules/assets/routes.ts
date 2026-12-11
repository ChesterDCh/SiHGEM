import { Router } from 'express';
import { AssetStatus, Prisma } from '@prisma/client';
import { z } from 'zod';
import { ah } from '../../lib/async-handler';
import { ApiError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requirePermission } from '../../middleware/auth';
import { endOfDay, periodKey, startOfDay } from '../../lib/dates';
import { money, num } from '../../lib/money';
import { nextNumber } from '../../lib/sequence';
import { ACCOUNT_CODES, createCodeEntry } from '../../services/accounting.service';

const router = Router();
router.use(authenticate);

const assetInclude = {
  costCenter: true,
  depreciations: { orderBy: { period: 'desc' as const }, take: 12 },
} satisfies Prisma.FixedAssetInclude;

router.get(
  '/assets',
  requirePermission('assets.view'),
  ah(async (req, res) => {
    const where: Prisma.FixedAssetWhereInput = {};
    if (req.query.status) where.status = String(req.query.status) as AssetStatus;
    if (req.query.category) where.category = String(req.query.category);
    if (req.query.search) {
      const search = String(req.query.search);
      where.OR = [
        { code: { contains: search, mode: 'insensitive' } },
        { name: { contains: search, mode: 'insensitive' } },
      ];
    }
    const rows = await prisma.fixedAsset.findMany({
      where,
      include: assetInclude,
      orderBy: { code: 'asc' },
    });
    res.json(
      rows.map((asset) => ({
        ...asset,
        bookValue: money(num(asset.cost) - num(asset.accumulatedDepreciation)),
        monthlyDepreciation: money(
          asset.usefulLifeMonths > 0
            ? (num(asset.cost) - num(asset.residualValue)) / asset.usefulLifeMonths
            : 0,
        ),
      })),
    );
  }),
);

router.get(
  '/assets/depreciations',
  requirePermission('assets.view'),
  ah(async (req, res) => {
    const where: Prisma.AssetDepreciationWhereInput = {};
    if (req.query.period) where.period = String(req.query.period);
    if (req.query.from) where.date = { gte: startOfDay(String(req.query.from)) };
    if (req.query.to) where.date = { lte: endOfDay(String(req.query.to)) };
    const rows = await prisma.assetDepreciation.findMany({
      where,
      include: { asset: { select: { code: true, name: true, category: true } } },
      orderBy: [{ date: 'desc' }, { asset: { code: 'asc' } }],
      take: 500,
    });
    res.json(rows);
  }),
);

const assetSchema = z.object({
  code: z.string().trim().optional(),
  name: z.string().trim().min(2, 'El nombre del activo es obligatorio'),
  category: z.string().trim().min(2, 'La categoría es obligatoria'),
  acquisitionDate: z.coerce.date(),
  cost: z.coerce.number().positive('El costo debe ser mayor que cero'),
  residualValue: z.coerce.number().min(0).default(0),
  usefulLifeMonths: z.coerce.number().int().positive('La vida útil debe ser mayor que cero'),
  costCenterId: z.string().optional().nullable(),
  status: z.nativeEnum(AssetStatus).optional(),
});

router.post(
  '/assets',
  requirePermission('assets.create'),
  ah(async (req, res) => {
    const body = assetSchema.parse(req.body);
    if (body.residualValue >= body.cost) {
      throw ApiError.badRequest('El valor residual debe ser menor que el costo del activo.');
    }
    const row = await prisma.$transaction(async (tx) => {
      const code = body.code || (await nextNumber(tx, 'ACT', body.acquisitionDate));
      const asset = await tx.fixedAsset.create({
        data: {
          code,
          name: body.name,
          category: body.category,
          acquisitionDate: body.acquisitionDate,
          cost: body.cost,
          residualValue: body.residualValue,
          usefulLifeMonths: body.usefulLifeMonths,
          costCenterId: body.costCenterId || null,
        },
        include: assetInclude,
      });
      await createCodeEntry(tx, {
        date: body.acquisitionDate,
        description: `Alta de activo fijo ${code} · ${body.name}`,
        type: 'OTHER',
        sourceModule: 'assets',
        sourceId: asset.id,
        reference: code,
        createdById: req.authUser!.id,
        lines: [
          { code: ACCOUNT_CODES.FIXED_ASSETS, description: `Activo ${code}`, debit: body.cost },
          { code: ACCOUNT_CODES.CASH, description: `Compra activo ${code}`, credit: body.cost },
        ],
      });
      return asset;
    });
    await audit(req, {
      module: 'assets',
      action: 'CREATE',
      entity: 'FixedAsset',
      entityId: row.id,
      detail: { code: row.code, cost: row.cost },
    });
    res.status(201).json(row);
  }),
);

router.put(
  '/assets/:id',
  requirePermission('assets.manage'),
  ah(async (req, res) => {
    const body = assetSchema.partial().parse(req.body);
    const row = await prisma.fixedAsset.update({
      where: { id: req.params.id },
      data: { ...body, costCenterId: body.costCenterId || null, code: body.code || undefined },
      include: assetInclude,
    });
    await audit(req, { module: 'assets', action: 'UPDATE', entity: 'FixedAsset', entityId: row.id });
    res.json(row);
  }),
);

const depreciateSchema = z.object({
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use el formato AAAA-MM'),
});

router.post(
  '/assets/depreciate',
  requirePermission('assets.manage'),
  ah(async (req, res) => {
    const body = depreciateSchema.parse(req.body);
    const [year, month] = body.period.split('-').map(Number);
    const monthEnd = new Date(year, month, 0, 23, 59, 59, 999);

    const result = await prisma.$transaction(async (tx) => {
      const assets = await tx.fixedAsset.findMany({
        where: { status: 'ACTIVE', acquisitionDate: { lte: monthEnd } },
      });
      const existing = await tx.assetDepreciation.findMany({
        where: { period: body.period },
        select: { assetId: true },
      });
      const already = new Set(existing.map((d) => d.assetId));

      const pending = assets
        .filter((asset) => !already.has(asset.id))
        .map((asset) => {
          const depreciable = money(num(asset.cost) - num(asset.residualValue));
          const monthly = money(depreciable / asset.usefulLifeMonths);
          const remaining = money(depreciable - num(asset.accumulatedDepreciation));
          const amount = money(Math.min(monthly, Math.max(0, remaining)));
          return { asset, amount };
        })
        .filter((row) => row.amount > 0.009);

      if (!pending.length) {
        return { count: 0, total: 0, entryId: null as string | null };
      }
      const total = money(pending.reduce((acc, row) => acc + row.amount, 0));

      const entry = await createCodeEntry(tx, {
        date: monthEnd,
        description: `Depreciación del período ${body.period}`,
        type: 'DEPRECIATION',
        sourceModule: 'assets',
        sourceId: body.period,
        reference: body.period,
        createdById: req.authUser!.id,
        lines: [
          { code: ACCOUNT_CODES.DEPRECIATION_EXPENSE, description: `Depreciación ${body.period}`, debit: total },
          { code: ACCOUNT_CODES.ACCUMULATED_DEPRECIATION, description: `Depreciación ${body.period}`, credit: total },
        ],
      });

      for (const row of pending) {
        await tx.assetDepreciation.create({
          data: {
            assetId: row.asset.id,
            period: body.period,
            date: monthEnd,
            amount: row.amount,
            journalEntryId: entry.id,
          },
        });
        await tx.fixedAsset.update({
          where: { id: row.asset.id },
          data: { accumulatedDepreciation: { increment: row.amount } },
        });
      }

      return { count: pending.length, total, entryId: entry.id };
    });

    await audit(req, {
      module: 'assets',
      action: 'DEPRECIATE',
      entity: 'AssetDepreciation',
      entityId: result.entryId ?? body.period,
      detail: { period: body.period, assets: result.count, total: result.total },
    });
    res.json({
      period: body.period,
      assets: result.count,
      total: result.total,
      message:
        result.count === 0
          ? 'No hay activos pendientes de depreciación en el período.'
          : `Se depreciaron ${result.count} activos por ${result.total.toFixed(2)}.`,
    });
  }),
);

router.get(
  '/assets/:id',
  requirePermission('assets.view'),
  ah(async (req, res) => {
    const asset = await prisma.fixedAsset.findUnique({
      where: { id: req.params.id },
      include: { costCenter: true, depreciations: { orderBy: { period: 'desc' } } },
    });
    if (!asset) throw ApiError.notFound('Activo fijo no encontrado.');
    res.json({
      ...asset,
      bookValue: money(num(asset.cost) - num(asset.accumulatedDepreciation)),
      monthlyDepreciation: money(
        (num(asset.cost) - num(asset.residualValue)) / Math.max(1, asset.usefulLifeMonths),
      ),
    });
  }),
);

const disposeSchema = z.object({
  date: z.coerce.date(),
  proceeds: z.coerce.number().min(0).default(0),
  bankAccountId: z.string().optional().nullable(),
});

router.post(
  '/assets/:id/dispose',
  requirePermission('assets.manage'),
  ah(async (req, res) => {
    const body = disposeSchema.parse(req.body);
    const asset = await prisma.fixedAsset.findUnique({ where: { id: req.params.id } });
    if (!asset) throw ApiError.notFound('Activo fijo no encontrado.');
    if (asset.status === 'DISPOSED') throw ApiError.badRequest('El activo ya fue dado de baja.');

    const bookValue = money(num(asset.cost) - num(asset.accumulatedDepreciation));
    const proceeds = money(body.proceeds);
    const result = await prisma.$transaction(async (tx) => {
      let bankCode: string = ACCOUNT_CODES.CASH;
      let bankAccountId: string | null = null;
      if (body.bankAccountId) {
        const bank = await tx.bankAccount.findUnique({
          where: { id: body.bankAccountId },
          include: { account: true },
        });
        if (!bank) throw ApiError.badRequest('La cuenta de depósito no existe.');
        bankCode = bank.account?.code ?? (bank.type === 'CASH' ? ACCOUNT_CODES.CASH : ACCOUNT_CODES.BANK);
        bankAccountId = bank.id;
      }

      const lines = [
        {
          code: ACCOUNT_CODES.ACCUMULATED_DEPRECIATION,
          description: `Baja ${asset.code}`,
          debit: num(asset.accumulatedDepreciation),
        },
        ...(proceeds > 0
          ? [{ code: bankCode, description: `Ingreso por baja ${asset.code}`, debit: proceeds }]
          : []),
        ...(bookValue > proceeds
          ? [{ code: ACCOUNT_CODES.LOSS_ON_DISPOSAL, description: `Pérdida baja ${asset.code}`, debit: money(bookValue - proceeds) }]
          : []),
        { code: ACCOUNT_CODES.FIXED_ASSETS, description: `Costo activo ${asset.code}`, credit: num(asset.cost) },
        ...(proceeds > bookValue
          ? [{ code: ACCOUNT_CODES.GAIN_ON_DISPOSAL, description: `Ganancia baja ${asset.code}`, credit: money(proceeds - bookValue) }]
          : []),
      ];

      await createCodeEntry(tx, {
        date: body.date,
        description: `Baja de activo fijo ${asset.code} · ${asset.name}`,
        type: 'DISPOSAL',
        sourceModule: 'assets',
        sourceId: asset.id,
        reference: asset.code,
        createdById: req.authUser!.id,
        lines,
      });

      if (bankAccountId && proceeds > 0) {
        await tx.bankAccount.update({
          where: { id: bankAccountId },
          data: { currentBalance: { increment: proceeds } },
        });
      }

      return tx.fixedAsset.update({
        where: { id: asset.id },
        data: {
          status: 'DISPOSED',
          disposalDate: body.date,
          disposalProceeds: proceeds,
        },
        include: assetInclude,
      });
    });

    await audit(req, {
      module: 'assets',
      action: 'DISPOSE',
      entity: 'FixedAsset',
      entityId: asset.id,
      detail: { proceeds, bookValue },
    });
    res.json(result);
  }),
);

export default router;
