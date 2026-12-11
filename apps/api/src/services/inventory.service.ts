import { InventoryMovement, Prisma } from '@prisma/client';
import { ApiError } from '../lib/errors';
import { money, num, qty } from '../lib/money';

/** Redondea costos unitarios a 4 decimales (precisión de la columna averageCost). */
const cost4 = (value: number): number => Math.round((value + Number.EPSILON) * 10000) / 10000;
import { nextNumber } from '../lib/sequence';

interface StockInParams {
  warehouseId: string;
  productId: string;
  quantity: number;
  unitCost?: number;
  date: Date;
  reference?: string;
  description?: string;
  createdById?: string | null;
  movementType?: 'IN' | 'ADJUSTMENT';
}

interface StockOutParams {
  warehouseId?: string;
  productId: string;
  quantity: number;
  date: Date;
  reference?: string;
  description?: string;
  createdById?: string | null;
  movementType?: 'OUT' | 'ADJUSTMENT';
}

/** Registra una entrada de inventario y actualiza el costo promedio. */
export async function stockIn(
  tx: Prisma.TransactionClient,
  params: StockInParams,
): Promise<InventoryMovement> {
  const product = await tx.product.findUnique({ where: { id: params.productId } });
  if (!product) throw ApiError.notFound('Producto no encontrado.');
  const quantity = qty(params.quantity);
  if (quantity <= 0) throw ApiError.badRequest('La cantidad de entrada debe ser mayor que cero.');
  const unitCost = money(params.unitCost ?? num(product.cost));
  if (unitCost < 0) throw ApiError.badRequest('El costo unitario no puede ser negativo.');

  const existing = await tx.inventoryStock.findUnique({
    where: { warehouseId_productId: { warehouseId: params.warehouseId, productId: params.productId } },
  });
  const oldQty = num(existing?.quantity);
  const oldAvg = num(existing?.averageCost);
  const newAvg = oldQty + quantity > 0 ? (oldQty * oldAvg + quantity * unitCost) / (oldQty + quantity) : unitCost;

  await tx.inventoryStock.upsert({
    where: { warehouseId_productId: { warehouseId: params.warehouseId, productId: params.productId } },
    create: {
      warehouseId: params.warehouseId,
      productId: params.productId,
      quantity,
      averageCost: cost4(newAvg),
    },
    update: {
      quantity: { increment: quantity },
      averageCost: cost4(newAvg),
    },
  });

  await tx.inventoryLot.create({
    data: {
      warehouseId: params.warehouseId,
      productId: params.productId,
      receivedAt: params.date,
      unitCost,
      quantity,
      remaining: quantity,
    },
  });

  const number = await nextNumber(tx, 'MOV', params.date);
  return tx.inventoryMovement.create({
    data: {
      number,
      date: params.date,
      type: params.movementType ?? 'IN',
      warehouseId: params.warehouseId,
      productId: params.productId,
      quantity,
      unitCost,
      totalCost: money(quantity * unitCost),
      reference: params.reference,
      description: params.description,
      createdById: params.createdById,
    },
  });
}

/** Registra una salida de inventario valorada por PEPS o promedio ponderado. */
export async function stockOut(
  tx: Prisma.TransactionClient,
  params: StockOutParams,
): Promise<{ movement: InventoryMovement; warehouseId: string }> {
  const product = await tx.product.findUnique({ where: { id: params.productId } });
  if (!product) throw ApiError.notFound('Producto no encontrado.');
  const quantity = qty(params.quantity);
  if (quantity <= 0) throw ApiError.badRequest('La cantidad de salida debe ser mayor que cero.');

  let warehouseId = params.warehouseId;
  if (!warehouseId) {
    const candidates = await tx.inventoryStock.findMany({
      where: { productId: params.productId, quantity: { gt: 0 } },
      orderBy: { quantity: 'desc' },
    });
    if (!candidates.length) {
      throw ApiError.badRequest(`No hay existencias disponibles del producto ${product.name}.`);
    }
    warehouseId = candidates[0].warehouseId;
  }

  const stock = await tx.inventoryStock.findUnique({
    where: { warehouseId_productId: { warehouseId, productId: params.productId } },
  });
  const available = num(stock?.quantity);
  if (!stock || available < quantity) {
    throw ApiError.badRequest(
      `Existencias insuficientes de ${product.name}. Disponible: ${available}, solicitado: ${quantity}.`,
    );
  }

  const averageCost = num(stock.averageCost);
  let totalCost = 0;
  let pending = quantity;

  const lots = await tx.inventoryLot.findMany({
    where: { warehouseId, productId: params.productId, remaining: { gt: 0 } },
    orderBy: { receivedAt: 'asc' },
  });

  for (const lot of lots) {
    if (pending <= 0) break;
    const lotRemaining = num(lot.remaining);
    const take = Math.min(lotRemaining, pending);
    if (take <= 0) continue;
    await tx.inventoryLot.update({
      where: { id: lot.id },
      data: { remaining: { decrement: take } },
    });
    if (product.valuation === 'FIFO') {
      totalCost += take * num(lot.unitCost);
      pending -= take;
    } else {
      pending -= take;
    }
  }

  if (product.valuation === 'FIFO') {
    // Si no hay lotes suficientes, se completa con el costo promedio.
    if (pending > 0) totalCost += pending * averageCost;
    totalCost = money(totalCost);
  } else {
    totalCost = money(quantity * averageCost);
  }

  const unitCost = quantity > 0 ? totalCost / quantity : 0;

  await tx.inventoryStock.update({
    where: { id: stock.id },
    data: { quantity: { decrement: quantity } },
  });

  const number = await nextNumber(tx, 'MOV', params.date);
  const movement = await tx.inventoryMovement.create({
    data: {
      number,
      date: params.date,
      type: params.movementType ?? 'OUT',
      warehouseId,
      productId: params.productId,
      quantity,
      unitCost,
      totalCost,
      reference: params.reference,
      description: params.description,
      createdById: params.createdById,
    },
  });

  return { movement, warehouseId };
}

export async function stockAvailability(
  tx: Prisma.TransactionClient,
  productId: string,
): Promise<number> {
  const rows = await tx.inventoryStock.aggregate({
    where: { productId },
    _sum: { quantity: true },
  });
  return num(rows._sum.quantity);
}
