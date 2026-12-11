import { InvoiceStatus, Prisma } from '@prisma/client';
import { ApiError } from '../lib/errors';
import { money, num } from '../lib/money';
import { ACCOUNT_CODES, CodeEntryLine, createCodeEntry } from './accounting.service';
import { stockOut } from './inventory.service';

interface IssueInvoiceResult {
  entryId: string;
  status: InvoiceStatus;
  costTotal: number;
}

/**
 * Emite una factura: descarga inventario de los productos, calcula el costo real
 * y genera el asiento contable integrado (CxC, ingresos, impuesto y costo de ventas).
 */
export async function issueInvoice(
  tx: Prisma.TransactionClient,
  invoiceId: string,
  userId?: string | null,
): Promise<IssueInvoiceResult> {
  const invoice = await tx.invoice.findUnique({
    where: { id: invoiceId },
    include: { lines: { include: { product: true } }, customer: true },
  });
  if (!invoice) throw ApiError.notFound('Factura no encontrada.');
  if (invoice.status !== 'DRAFT') {
    throw ApiError.badRequest('Solo puede emitirse una factura en borrador.');
  }
  if (!invoice.lines.length) throw ApiError.badRequest('La factura no tiene líneas.');
  if (num(invoice.total) <= 0) throw ApiError.badRequest('El total de la factura debe ser mayor que cero.');

  let costTotal = 0;
  const movementIds: string[] = [];

  for (const line of invoice.lines) {
    if (line.product?.type === 'PRODUCT') {
      const result = await stockOut(tx, {
        warehouseId: line.warehouseId ?? undefined,
        productId: line.productId!,
        quantity: num(line.quantity),
        date: invoice.date,
        reference: `${invoice.number} · ${invoice.customer.name}`,
        description: `Salida por factura ${invoice.number}`,
        createdById: userId,
      });
      const lineCost = num(result.movement.totalCost);
      costTotal += lineCost;
      movementIds.push(result.movement.id);
      await tx.invoiceLine.update({ where: { id: line.id }, data: { costAmount: lineCost } });
    }
  }
  costTotal = money(costTotal);

  const revenueCode =
    invoice.type === 'SERVICE' ? ACCOUNT_CODES.SERVICE_REVENUE : ACCOUNT_CODES.SALES_REVENUE;

  const lines: CodeEntryLine[] = [
    {
      code: ACCOUNT_CODES.ACCOUNTS_RECEIVABLE,
      description: `Factura ${invoice.number}`,
      debit: num(invoice.total),
    },
    {
      code: revenueCode,
      description: `Ingresos factura ${invoice.number}`,
      credit: num(invoice.subtotal),
    },
  ];
  if (num(invoice.taxAmount) > 0) {
    lines.push({
      code: ACCOUNT_CODES.TAX_PAYABLE,
      description: `Impuesto factura ${invoice.number}`,
      credit: num(invoice.taxAmount),
    });
  }
  if (costTotal > 0) {
    lines.push(
      {
        code: ACCOUNT_CODES.COST_OF_SALES,
        description: `Costo de ventas factura ${invoice.number}`,
        debit: costTotal,
      },
      {
        code: ACCOUNT_CODES.INVENTORY,
        description: `Salida de inventario factura ${invoice.number}`,
        credit: costTotal,
      },
    );
  }

  const entry = await createCodeEntry(tx, {
    date: invoice.date,
    description: `Factura ${invoice.number} · ${invoice.customer.name}`,
    type: 'INVOICE',
    sourceModule: 'billing',
    sourceId: invoice.id,
    reference: invoice.number,
    createdById: userId,
    lines,
  });

  await tx.invoice.update({
    where: { id: invoice.id },
    data: { status: InvoiceStatus.ISSUED, journalEntryId: entry.id },
  });

  if (movementIds.length) {
    await tx.inventoryMovement.updateMany({
      where: { id: { in: movementIds } },
      data: { journalEntryId: entry.id },
    });
  }

  return { entryId: entry.id, status: InvoiceStatus.ISSUED, costTotal };
}

/** Recalcula el estado de cobro de una factura. */
export const invoicePaymentStatus = (
  total: number,
  paid: number,
  credited: number,
): InvoiceStatus => {
  if (paid + credited >= money(total) - 0.009) return InvoiceStatus.PAID;
  if (paid > 0 || credited > 0) return InvoiceStatus.PARTIAL;
  return InvoiceStatus.ISSUED;
};
