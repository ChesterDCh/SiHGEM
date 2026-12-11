import { Router } from 'express';
import { InvoiceStatus, InvoiceType, NoteType, Prisma } from '@prisma/client';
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
import { issueInvoice, invoicePaymentStatus } from '../../services/billing.service';
import { stockIn } from '../../services/inventory.service';

const router = Router();
router.use(authenticate);

const invoiceInclude = {
  customer: true,
  lines: { include: { product: true } },
  receipts: true,
  creditNotes: true,
} satisfies Prisma.InvoiceInclude;

// ── Clientes ─────────────────────────────────────────────────
router.get(
  '/customers',
  requirePermission('billing.view'),
  ah(async (_req, res) => {
    const customers = await prisma.customer.findMany({
      include: { _count: { select: { invoices: true } } },
      orderBy: { name: 'asc' },
    });
    res.json(customers);
  }),
);

const customerSchema = z.object({
  code: z.string().trim().optional(),
  name: z.string().trim().min(2, 'El nombre del cliente es obligatorio'),
  taxId: z.string().trim().optional(),
  email: z.string().email('Correo inválido').optional().or(z.literal('')),
  phone: z.string().trim().optional(),
  address: z.string().trim().optional(),
  creditLimit: z.coerce.number().min(0).default(0),
  active: z.boolean().optional(),
});

router.post(
  '/customers',
  requirePermission('billing.create'),
  ah(async (req, res) => {
    const body = customerSchema.parse(req.body);
    const customer = await prisma.$transaction(async (tx) => {
      const code = body.code || (await nextNumber(tx, 'CLI', new Date()));
      return tx.customer.create({
        data: {
          code,
          name: body.name,
          taxId: body.taxId || null,
          email: body.email || null,
          phone: body.phone || null,
          address: body.address || null,
          creditLimit: body.creditLimit,
        },
      });
    });
    await audit(req, {
      module: 'billing',
      action: 'CREATE',
      entity: 'Customer',
      entityId: customer.id,
      detail: { name: customer.name },
    });
    res.status(201).json(customer);
  }),
);

router.put(
  '/customers/:id',
  requirePermission('billing.update'),
  ah(async (req, res) => {
    const body = customerSchema.partial().parse(req.body);
    const customer = await prisma.customer.update({
      where: { id: req.params.id },
      data: {
        ...body,
        email: body.email === '' ? null : body.email,
        code: body.code || undefined,
      },
    });
    await audit(req, { module: 'billing', action: 'UPDATE', entity: 'Customer', entityId: customer.id });
    res.json(customer);
  }),
);

router.delete(
  '/customers/:id',
  requirePermission('billing.update'),
  ah(async (req, res) => {
    const customer = await prisma.customer.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { invoices: true, receipts: true } } },
    });
    if (!customer) throw ApiError.notFound('Cliente no encontrado.');
    if (customer._count.invoices + customer._count.receipts > 0) {
      await prisma.customer.update({ where: { id: customer.id }, data: { active: false } });
      return res.json({ message: 'El cliente tiene documentos asociados; fue desactivado.' });
    }
    await prisma.customer.delete({ where: { id: customer.id } });
    await audit(req, { module: 'billing', action: 'DELETE', entity: 'Customer', entityId: customer.id });
    res.json({ message: 'Cliente eliminado.' });
  }),
);

// ── Facturas ─────────────────────────────────────────────────
router.get(
  '/invoices',
  requirePermission('billing.view'),
  ah(async (req, res) => {
    const where: Prisma.InvoiceWhereInput = {};
    if (req.query.status) where.status = String(req.query.status) as InvoiceStatus;
    if (req.query.type) where.type = String(req.query.type) as InvoiceType;
    if (req.query.from) where.date = { ...(where.date as object), gte: startOfDay(String(req.query.from)) };
    if (req.query.to) where.date = { ...(where.date as object), lte: endOfDay(String(req.query.to)) };
    if (req.query.customerId) where.customerId = String(req.query.customerId);
    if (req.query.search) {
      const search = String(req.query.search);
      where.OR = [
        { number: { contains: search, mode: 'insensitive' } },
        { customer: { name: { contains: search, mode: 'insensitive' } } },
      ];
    }
    const invoices = await prisma.invoice.findMany({
      where,
      include: invoiceInclude,
      orderBy: [{ date: 'desc' }, { number: 'desc' }],
      take: Math.min(Number(req.query.limit) || 300, 500),
    });
    res.json(invoices);
  }),
);

router.get(
  '/invoices/:id',
  requirePermission('billing.view'),
  ah(async (req, res) => {
    const invoice = await prisma.invoice.findUnique({
      where: { id: req.params.id },
      include: invoiceInclude,
    });
    if (!invoice) throw ApiError.notFound('Factura no encontrada.');
    res.json(invoice);
  }),
);

const invoiceLineSchema = z.object({
  productId: z.string().optional().nullable(),
  warehouseId: z.string().optional().nullable(),
  description: z.string().trim().optional(),
  quantity: z.coerce.number().positive('La cantidad debe ser mayor que cero'),
  unitPrice: z.coerce.number().min(0),
  taxRate: z.coerce.number().min(0).max(100),
});

const invoiceSchema = z.object({
  type: z.nativeEnum(InvoiceType).default('SALE'),
  customerId: z.string().min(1, 'Seleccione un cliente'),
  date: z.coerce.date(),
  dueDate: z.coerce.date().optional(),
  notes: z.string().trim().optional(),
  draft: z.boolean().optional().default(false),
  lines: z.array(invoiceLineSchema).min(1, 'Agregue al menos una línea'),
});

router.post(
  '/invoices',
  requirePermission('billing.create'),
  ah(async (req, res) => {
    const body = invoiceSchema.parse(req.body);
    const customer = await prisma.customer.findUnique({ where: { id: body.customerId } });
    if (!customer) throw ApiError.badRequest('El cliente seleccionado no existe.');
    const products = await prisma.product.findMany({
      where: { id: { in: body.lines.map((l) => l.productId).filter(Boolean) as string[] } },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    const computedLines = body.lines.map((line) => {
      const product = line.productId ? productMap.get(line.productId) : null;
      const quantity = qty(line.quantity);
      const unitPrice = money(line.unitPrice);
      const taxRate = Number(line.taxRate ?? product?.taxRate ?? 0);
      const subtotal = money(quantity * unitPrice);
      const taxAmount = money((subtotal * taxRate) / 100);
      return {
        productId: line.productId || null,
        warehouseId: line.warehouseId || null,
        description: line.description || product?.name || 'Concepto',
        quantity,
        unitPrice,
        taxRate,
        subtotal,
        taxAmount,
        total: money(subtotal + taxAmount),
      };
    });
    const subtotal = money(computedLines.reduce((a, l) => a + l.subtotal, 0));
    const taxAmount = money(computedLines.reduce((a, l) => a + l.taxAmount, 0));
    const total = money(subtotal + taxAmount);
    if (total <= 0) throw ApiError.badRequest('El total de la factura debe ser mayor que cero.');

    const result = await prisma.$transaction(async (tx) => {
      const number = await nextNumber(tx, 'FAC', body.date);
      const invoice = await tx.invoice.create({
        data: {
          number,
          type: body.type,
          customerId: body.customerId,
          date: body.date,
          dueDate: body.dueDate ?? body.date,
          status: InvoiceStatus.DRAFT,
          subtotal,
          taxAmount,
          total,
          notes: body.notes,
          createdById: req.authUser!.id,
          lines: { create: computedLines },
        },
        include: invoiceInclude,
      });
      if (body.draft) return invoice;
      await issueInvoice(tx, invoice.id, req.authUser!.id);
      return tx.invoice.findUniqueOrThrow({ where: { id: invoice.id }, include: invoiceInclude });
    });

    await audit(req, {
      module: 'billing',
      action: body.draft ? 'CREATE' : 'ISSUE',
      entity: 'Invoice',
      entityId: result.id,
      detail: { number: result.number, total: result.total },
    });
    res.status(201).json(result);
  }),
);

router.post(
  '/invoices/:id/issue',
  requirePermission('billing.create'),
  ah(async (req, res) => {
    const result = await prisma.$transaction(async (tx) => {
      await issueInvoice(tx, req.params.id, req.authUser!.id);
      return tx.invoice.findUniqueOrThrow({ where: { id: req.params.id }, include: invoiceInclude });
    });
    await audit(req, {
      module: 'billing',
      action: 'ISSUE',
      entity: 'Invoice',
      entityId: result.id,
      detail: { number: result.number, total: result.total },
    });
    res.json(result);
  }),
);

router.post(
  '/invoices/:id/void',
  requirePermission('billing.update'),
  ah(async (req, res) => {
    const invoice = await prisma.invoice.findUnique({
      where: { id: req.params.id },
      include: { lines: true, receipts: true, creditNotes: true },
    });
    if (!invoice) throw ApiError.notFound('Factura no encontrada.');
    if (invoice.status === 'VOID') throw ApiError.badRequest('La factura ya está anulada.');
    if (num(invoice.paidAmount) > 0 || invoice.receipts.length > 0) {
      throw ApiError.badRequest('No puede anular una factura con cobros registrados.');
    }
    if (invoice.creditNotes.filter((n) => n.status === 'ISSUED').length > 0) {
      throw ApiError.badRequest('No puede anular una factura con notas de crédito emitidas.');
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (invoice.journalEntryId) {
        await tx.journalEntry.update({
          where: { id: invoice.journalEntryId },
          data: { status: 'VOID', voidedAt: new Date() },
        });
        // Restituye el inventario descargado, sin duplicar el asiento (el original queda anulado).
        for (const line of invoice.lines) {
          if (line.productId && num(line.costAmount) > 0) {
            const movement = await tx.inventoryMovement.findFirst({
              where: { reference: { contains: invoice.number }, productId: line.productId, type: 'OUT' },
              orderBy: { createdAt: 'desc' },
            });
            if (movement) {
              await stockIn(tx, {
                warehouseId: movement.warehouseId,
                productId: line.productId,
                quantity: num(line.quantity),
                unitCost: num(movement.unitCost),
                date: new Date(),
                reference: `Reversa ${invoice.number}`,
                description: `Restitución por anulación de factura ${invoice.number}`,
                createdById: req.authUser!.id,
                movementType: 'IN',
              });
            }
          }
        }
      }
      return tx.invoice.update({
        where: { id: invoice.id },
        data: { status: 'VOID' },
        include: invoiceInclude,
      });
    });

    await audit(req, {
      module: 'billing',
      action: 'VOID',
      entity: 'Invoice',
      entityId: invoice.id,
      detail: { number: invoice.number },
    });
    res.json(updated);
  }),
);

// ── Notas de crédito y débito ────────────────────────────────
router.get(
  '/notes',
  requirePermission('billing.view'),
  ah(async (_req, res) => {
    const notes = await prisma.creditNote.findMany({
      include: { invoice: { include: { customer: true } } },
      orderBy: { date: 'desc' },
      take: 300,
    });
    res.json(notes);
  }),
);

const noteSchema = z.object({
  type: z.nativeEnum(NoteType).default('CREDIT'),
  invoiceId: z.string().min(1, 'Seleccione una factura'),
  date: z.coerce.date(),
  amount: z.coerce.number().positive('El importe debe ser mayor que cero'),
  reason: z.string().trim().min(3, 'Indique el motivo de la nota'),
});

router.post(
  '/notes',
  requirePermission('billing.create'),
  ah(async (req, res) => {
    const body = noteSchema.parse(req.body);
    const invoice = await prisma.invoice.findUnique({
      where: { id: body.invoiceId },
      include: { customer: true },
    });
    if (!invoice) throw ApiError.badRequest('La factura seleccionada no existe.');
    if (invoice.status === 'VOID') throw ApiError.badRequest('No se pueden emitir notas sobre una factura anulada.');
    if (invoice.status === 'DRAFT') throw ApiError.badRequest('La factura debe estar emitida.');
    if (body.amount > num(invoice.total) - num(invoice.creditAmount) + 0.009) {
      throw ApiError.badRequest('El importe supera el saldo disponible de la factura.');
    }

    const note = await prisma.$transaction(async (tx) => {
      const number = await nextNumber(tx, body.type === 'CREDIT' ? 'NCR' : 'NDB', body.date);
      const created = await tx.creditNote.create({
        data: {
          number,
          type: body.type,
          invoiceId: invoice.id,
          date: body.date,
          amount: body.amount,
          reason: body.reason,
          status: 'ISSUED',
          createdById: req.authUser!.id,
        },
      });
      const revenueCode =
        invoice.type === 'SERVICE' ? ACCOUNT_CODES.SERVICE_REVENUE : ACCOUNT_CODES.SALES_REVENUE;
      const entryLines =
        body.type === 'CREDIT'
          ? [
              { code: revenueCode, description: `Nota de crédito ${number}`, debit: body.amount },
              { code: ACCOUNT_CODES.ACCOUNTS_RECEIVABLE, description: `Nota de crédito ${number}`, credit: body.amount },
            ]
          : [
              { code: ACCOUNT_CODES.ACCOUNTS_RECEIVABLE, description: `Nota de débito ${number}`, debit: body.amount },
              { code: ACCOUNT_CODES.OTHER_INCOME, description: `Nota de débito ${number}`, credit: body.amount },
            ];
      const entry = await createCodeEntry(tx, {
        date: body.date,
        description: `${body.type === 'CREDIT' ? 'Nota de crédito' : 'Nota de débito'} ${number} · ${invoice.customer.name}`,
        type: 'NOTE',
        sourceModule: 'billing',
        sourceId: created.id,
        reference: number,
        createdById: req.authUser!.id,
        lines: entryLines,
      });
      await tx.creditNote.update({ where: { id: created.id }, data: { journalEntryId: entry.id } });

      if (body.type === 'CREDIT') {
        const credited = money(num(invoice.creditAmount) + body.amount);
        const paid = num(invoice.paidAmount);
        await tx.invoice.update({
          where: { id: invoice.id },
          data: {
            creditAmount: credited,
            status: invoicePaymentStatus(num(invoice.total), paid, credited),
          },
        });
      }
      return tx.creditNote.findUniqueOrThrow({
        where: { id: created.id },
        include: { invoice: { include: { customer: true } } },
      });
    });

    await audit(req, {
      module: 'billing',
      action: 'CREATE',
      entity: 'CreditNote',
      entityId: note.id,
      detail: { number: note.number, amount: note.amount },
    });
    res.status(201).json(note);
  }),
);

router.post(
  '/notes/:id/void',
  requirePermission('billing.update'),
  ah(async (req, res) => {
    const note = await prisma.creditNote.findUnique({
      where: { id: req.params.id },
      include: { invoice: true },
    });
    if (!note) throw ApiError.notFound('Nota no encontrada.');
    if (note.status === 'VOID') throw ApiError.badRequest('La nota ya está anulada.');
    const updated = await prisma.$transaction(async (tx) => {
      if (note.journalEntryId) {
        await tx.journalEntry.update({
          where: { id: note.journalEntryId },
          data: { status: 'VOID', voidedAt: new Date() },
        });
      }
      if (note.type === 'CREDIT') {
        const credited = money(Math.max(0, num(note.invoice.creditAmount) - num(note.amount)));
        await tx.invoice.update({
          where: { id: note.invoiceId },
          data: {
            creditAmount: credited,
            status: invoicePaymentStatus(num(note.invoice.total), num(note.invoice.paidAmount), credited),
          },
        });
      }
      return tx.creditNote.update({
        where: { id: note.id },
        data: { status: 'VOID' },
        include: { invoice: { include: { customer: true } } },
      });
    });
    await audit(req, {
      module: 'billing',
      action: 'VOID',
      entity: 'CreditNote',
      entityId: note.id,
      detail: { number: note.number },
    });
    res.json(updated);
  }),
);

export default router;
