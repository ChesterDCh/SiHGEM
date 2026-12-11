import { Router } from 'express';
import { InventoryMovementType, InventoryValuation, ProductType, Prisma } from '@prisma/client';
import { z } from 'zod';
import { ah } from '../../lib/async-handler';
import { ApiError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requirePermission } from '../../middleware/auth';
import { endOfDay, startOfDay } from '../../lib/dates';
import { money, num, qty } from '../../lib/money';
import { nextNumber } from '../../lib/sequence';
import { ACCOUNT_CODES, createCodeEntry } from '../../services/accounting.service';
import { stockIn, stockOut } from '../../services/inventory.service';

const router = Router();
router.use(authenticate);

// ── Almacenes ────────────────────────────────────────────────
router.get(
  '/warehouses',
  requirePermission('inventory.view'),
  ah(async (_req, res) => {
    const rows = await prisma.warehouse.findMany({
      include: { _count: { select: { stocks: true, movements: true } } },
      orderBy: { code: 'asc' },
    });
    res.json(rows);
  }),
);

const warehouseSchema = z.object({
  code: z.string().trim().optional(),
  name: z.string().trim().min(2, 'El nombre del almacén es obligatorio'),
  location: z.string().trim().optional(),
  active: z.boolean().optional(),
});

router.post(
  '/warehouses',
  requirePermission('inventory.create'),
  ah(async (req, res) => {
    const body = warehouseSchema.parse(req.body);
    const row = await prisma.$transaction(async (tx) => {
      const code = body.code || (await nextNumber(tx, 'ALM', new Date()));
      return tx.warehouse.create({ data: { code, name: body.name, location: body.location || null } });
    });
    await audit(req, { module: 'inventory', action: 'CREATE', entity: 'Warehouse', entityId: row.id });
    res.status(201).json(row);
  }),
);

router.put(
  '/warehouses/:id',
  requirePermission('inventory.update'),
  ah(async (req, res) => {
    const body = warehouseSchema.partial().parse(req.body);
    const row = await prisma.warehouse.update({
      where: { id: req.params.id },
      data: { ...body, code: body.code || undefined },
    });
    await audit(req, { module: 'inventory', action: 'UPDATE', entity: 'Warehouse', entityId: row.id });
    res.json(row);
  }),
);

router.delete(
  '/warehouses/:id',
  requirePermission('inventory.update'),
  ah(async (req, res) => {
    const row = await prisma.warehouse.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { stocks: true, movements: true } } },
    });
    if (!row) throw ApiError.notFound('Almacén no encontrado.');
    if (row._count.stocks + row._count.movements > 0) {
      throw ApiError.conflict('El almacén tiene existencias o movimientos. Desactívelo en lugar de eliminarlo.');
    }
    await prisma.warehouse.delete({ where: { id: row.id } });
    await audit(req, { module: 'inventory', action: 'DELETE', entity: 'Warehouse', entityId: row.id });
    res.json({ message: 'Almacén eliminado.' });
  }),
);

// ── Productos ────────────────────────────────────────────────
router.get(
  '/products',
  requirePermission('inventory.view', 'billing.view'),
  ah(async (_req, res) => {
    const products = await prisma.product.findMany({
      include: { stocks: { include: { warehouse: true } } },
      orderBy: { name: 'asc' },
    });
    res.json(
      products.map((product) => {
        const stock = product.stocks.reduce((acc, s) => acc + num(s.quantity), 0);
        const value = product.stocks.reduce((acc, s) => acc + num(s.quantity) * num(s.averageCost), 0);
        return { ...product, totalStock: stock, stockValue: money(value) };
      }),
    );
  }),
);

const techSpecsSchema = z.object({
  model: z.string().trim().max(140).optional(),
  brand: z.string().trim().max(140).optional(),
  inventoryNumber: z.string().trim().max(140).optional(),
  seal: z.string().trim().max(140).optional(),
  printer: z.string().trim().max(240).optional(),
  monitor: z.string().trim().max(240).optional(),
  backup: z.string().trim().max(240).optional(),
  mouseKeyboard: z.string().trim().max(240).optional(),
  accessories: z.string().trim().max(240).optional(),
  department: z.string().trim().max(140).optional(),
  responsible: z.string().trim().max(140).optional(),
});

/** Convierte las especificaciones técnicas a JSON de Prisma (o NULL si están vacías). */
const jsonValue = (value: Record<string, string | undefined> | null | undefined) => {
  if (value === undefined) return undefined;
  if (value === null) return Prisma.DbNull;
  const entries = Object.entries(value).filter(([, item]) => typeof item === 'string' && item.trim() !== '');
  return entries.length ? (Object.fromEntries(entries) as Prisma.InputJsonValue) : Prisma.DbNull;
};

const productSchema = z.object({
  code: z.string().trim().optional(),
  name: z.string().trim().min(2, 'El nombre del producto es obligatorio'),
  type: z.nativeEnum(ProductType).default('PRODUCT'),
  category: z.string().trim().max(60).optional().nullable(),
  techSpecs: techSpecsSchema.nullable().optional(),
  unit: z.string().trim().default('UND'),
  price: z.coerce.number().min(0).default(0),
  cost: z.coerce.number().min(0).default(0),
  taxRate: z.coerce.number().min(0).max(100).default(16),
  minStock: z.coerce.number().min(0).default(0),
  valuation: z.nativeEnum(InventoryValuation).default('AVERAGE'),
  active: z.boolean().optional(),
});

router.post(
  '/products',
  requirePermission('inventory.create'),
  ah(async (req, res) => {
    const body = productSchema.parse(req.body);
    const { techSpecs, ...rest } = body;
    const row = await prisma.$transaction(async (tx) => {
      const code = body.code || (await nextNumber(tx, 'PRD', new Date()));
      return tx.product.create({ data: { ...rest, code, techSpecs: jsonValue(techSpecs) } });
    });
    await audit(req, { module: 'inventory', action: 'CREATE', entity: 'Product', entityId: row.id });
    res.status(201).json(row);
  }),
);

router.put(
  '/products/:id',
  requirePermission('inventory.update'),
  ah(async (req, res) => {
    const body = productSchema.partial().parse(req.body);
    const { techSpecs, ...rest } = body;
    const row = await prisma.product.update({
      where: { id: req.params.id },
      data: { ...rest, code: body.code || undefined, techSpecs: jsonValue(techSpecs) },
    });
    await audit(req, { module: 'inventory', action: 'UPDATE', entity: 'Product', entityId: row.id });
    res.json(row);
  }),
);

router.delete(
  '/products/:id',
  requirePermission('inventory.update'),
  ah(async (req, res) => {
    const row = await prisma.product.findUnique({
      where: { id: req.params.id },
      include: {
        _count: { select: { stocks: true, movements: true, invoiceLines: true, productionCosts: true } },
      },
    });
    if (!row) throw ApiError.notFound('Producto no encontrado.');
    if (Object.values(row._count).reduce((a, b) => a + b, 0) > 0) {
      await prisma.product.update({ where: { id: row.id }, data: { active: false } });
      return res.json({ message: 'El producto tiene movimientos; fue desactivado.' });
    }
    await prisma.product.delete({ where: { id: row.id } });
    await audit(req, { module: 'inventory', action: 'DELETE', entity: 'Product', entityId: row.id });
    res.json({ message: 'Producto eliminado.' });
  }),
);

// ── Movimientos ──────────────────────────────────────────────
const movementInclude = {
  product: true,
  warehouse: true,
} satisfies Prisma.InventoryMovementInclude;

router.get(
  '/movements',
  requirePermission('inventory.view'),
  ah(async (req, res) => {
    const where: Prisma.InventoryMovementWhereInput = {};
    if (req.query.from) where.date = { ...(where.date as object), gte: startOfDay(String(req.query.from)) };
    if (req.query.to) where.date = { ...(where.date as object), lte: endOfDay(String(req.query.to)) };
    if (req.query.type) where.type = String(req.query.type) as InventoryMovementType;
    if (req.query.warehouseId) where.warehouseId = String(req.query.warehouseId);
    if (req.query.productId) where.productId = String(req.query.productId);
    const rows = await prisma.inventoryMovement.findMany({
      where,
      include: movementInclude,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
      take: 300,
    });
    res.json(rows);
  }),
);

const movementSchema = z.object({
  type: z.nativeEnum(InventoryMovementType),
  warehouseId: z.string().min(1, 'Seleccione un almacén'),
  productId: z.string().min(1, 'Seleccione un producto'),
  quantity: z.coerce.number().positive('La cantidad debe ser mayor que cero'),
  unitCost: z.coerce.number().min(0).optional(),
  date: z.coerce.date(),
  reference: z.string().trim().optional(),
  description: z.string().trim().optional(),
  direction: z.enum(['IN', 'OUT']).optional(),
  counterpartAccountId: z.string().optional().nullable(),
  postEntry: z.boolean().optional().default(true),
});

router.post(
  '/movements',
  requirePermission('inventory.create'),
  ah(async (req, res) => {
    const body = movementSchema.parse(req.body);

    const row = await prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { id: body.productId } });
      if (!product) throw ApiError.badRequest('El producto no existe.');
      const warehouse = await tx.warehouse.findUnique({ where: { id: body.warehouseId } });
      if (!warehouse) throw ApiError.badRequest('El almacén no existe.');

      const isAdjustment = body.type === 'ADJUSTMENT';
      const direction = isAdjustment ? body.direction ?? 'IN' : body.type === 'IN' ? 'IN' : 'OUT';
      const quantity = qty(body.quantity);

      let movement;
      let counterpartCode: string;
      let ledgerLines;

      if (direction === 'IN') {
        movement = await stockIn(tx, {
          warehouseId: warehouse.id,
          productId: product.id,
          quantity,
          unitCost: body.unitCost ?? num(product.cost),
          date: body.date,
          reference: body.reference,
          description: body.description,
          createdById: req.authUser!.id,
          movementType: isAdjustment ? 'ADJUSTMENT' : 'IN',
        });
        counterpartCode = ACCOUNT_CODES.ACCOUNTS_PAYABLE;
        if (body.counterpartAccountId) {
          const account = await tx.account.findUnique({ where: { id: body.counterpartAccountId } });
          if (!account) throw ApiError.badRequest('La cuenta contrapartida no existe.');
          counterpartCode = account.code;
        }
        ledgerLines = [
          { code: ACCOUNT_CODES.INVENTORY, description: `Entrada ${movement.number}`, debit: num(movement.totalCost) },
          { code: counterpartCode, description: `Entrada ${movement.number}`, credit: num(movement.totalCost) },
        ];
      } else {
        const result = await stockOut(tx, {
          warehouseId: warehouse.id,
          productId: product.id,
          quantity,
          date: body.date,
          reference: body.reference,
          description: body.description,
          createdById: req.authUser!.id,
          movementType: isAdjustment ? 'ADJUSTMENT' : 'OUT',
        });
        movement = result.movement;
        counterpartCode = ACCOUNT_CODES.COST_OF_SALES;
        if (body.counterpartAccountId) {
          const account = await tx.account.findUnique({ where: { id: body.counterpartAccountId } });
          if (!account) throw ApiError.badRequest('La cuenta contrapartida no existe.');
          counterpartCode = account.code;
        }
        ledgerLines = [
          { code: counterpartCode, description: `Salida ${movement.number}`, debit: num(movement.totalCost) },
          { code: ACCOUNT_CODES.INVENTORY, description: `Salida ${movement.number}`, credit: num(movement.totalCost) },
        ];
      }

      let journalEntryId: string | undefined;
      if (body.postEntry && num(movement.totalCost) > 0) {
        const entry = await createCodeEntry(tx, {
          date: body.date,
          description: `${isAdjustment ? 'Ajuste' : direction === 'IN' ? 'Entrada' : 'Salida'} de inventario ${movement.number} · ${product.name}`,
          type: 'INVENTORY',
          sourceModule: 'inventory',
          sourceId: movement.id,
          reference: movement.number,
          createdById: req.authUser!.id,
          lines: ledgerLines,
        });
        journalEntryId = entry.id;
        await tx.inventoryMovement.update({
          where: { id: movement.id },
          data: { journalEntryId: entry.id },
        });
      }

      return tx.inventoryMovement.findUniqueOrThrow({
        where: { id: movement.id },
        include: movementInclude,
      });
    });

    await audit(req, {
      module: 'inventory',
      action: 'CREATE',
      entity: 'InventoryMovement',
      entityId: row.id,
      detail: { number: row.number, type: row.type, quantity: row.quantity },
    });
    res.status(201).json(row);
  }),
);

// ── Existencias y valoración ─────────────────────────────────
router.get(
  '/stock',
  requirePermission('inventory.view'),
  ah(async (req, res) => {
    const where: Prisma.InventoryStockWhereInput = {};
    if (req.query.warehouseId) where.warehouseId = String(req.query.warehouseId);
    if (req.query.search) {
      const search = String(req.query.search);
      where.product = { OR: [{ name: { contains: search, mode: 'insensitive' } }, { code: { contains: search, mode: 'insensitive' } }] };
    }
    const rows = await prisma.inventoryStock.findMany({
      where,
      include: { product: true, warehouse: true },
      orderBy: [{ warehouse: { code: 'asc' } }, { product: { name: 'asc' } }],
    });
    res.json(
      rows.map((row) => ({
        ...row,
        value: money(num(row.quantity) * num(row.averageCost)),
        low: num(row.quantity) <= num(row.product.minStock),
      })),
    );
  }),
);

router.get(
  '/valuation',
  requirePermission('inventory.view'),
  ah(async (_req, res) => {
    const [stocks, warehouses] = await Promise.all([
      prisma.inventoryStock.findMany({ include: { product: true, warehouse: true } }),
      prisma.warehouse.findMany({ orderBy: { code: 'asc' } }),
    ]);
    const byWarehouse = warehouses.map((warehouse) => {
      const rows = stocks.filter((s) => s.warehouseId === warehouse.id);
      return {
        warehouseId: warehouse.id,
        code: warehouse.code,
        name: warehouse.name,
        items: rows.length,
        quantity: rows.reduce((acc, s) => acc + num(s.quantity), 0),
        value: money(rows.reduce((acc, s) => acc + num(s.quantity) * num(s.averageCost), 0)),
      };
    });
    const total = money(stocks.reduce((acc, s) => acc + num(s.quantity) * num(s.averageCost), 0));
    const products = stocks.map((s) => ({
      productId: s.productId,
      code: s.product.code,
      name: s.product.name,
      valuation: s.product.valuation,
      warehouse: s.warehouse.name,
      quantity: num(s.quantity),
      averageCost: num(s.averageCost),
      value: money(num(s.quantity) * num(s.averageCost)),
    }));
    res.json({ total, byWarehouse, products });
  }),
);

router.get(
  '/low-stock',
  requirePermission('inventory.view', 'dashboard.view'),
  ah(async (_req, res) => {
    const products = await prisma.product.findMany({
      where: { active: true, type: 'PRODUCT' },
      include: { stocks: true },
    });
    const low = products
      .map((product) => {
        const total = product.stocks.reduce((acc, s) => acc + num(s.quantity), 0);
        return {
          id: product.id,
          code: product.code,
          name: product.name,
          unit: product.unit,
          minStock: num(product.minStock),
          stock: total,
          deficit: money(Math.max(0, num(product.minStock) - total)),
        };
      })
      .filter((p) => p.stock <= p.minStock);
    res.json(low);
  }),
);

export default router;
