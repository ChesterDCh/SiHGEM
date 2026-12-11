import { Router } from 'express';
import { BankAccountType, PaymentMethod, Prisma } from '@prisma/client';
import { z } from 'zod';
import { ah } from '../../lib/async-handler';
import { ApiError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requirePermission } from '../../middleware/auth';
import { endOfDay, startOfDay } from '../../lib/dates';
import { money, num } from '../../lib/money';
import { nextNumber } from '../../lib/sequence';
import { ACCOUNT_CODES, createCodeEntry } from '../../services/accounting.service';
import { invoicePaymentStatus } from '../../services/billing.service';

const router = Router();
router.use(authenticate);

async function bankLedgerCode(tx: Prisma.TransactionClient, bankAccountId: string) {
  const bank = await tx.bankAccount.findUnique({
    where: { id: bankAccountId },
    include: { account: true },
  });
  if (!bank) throw ApiError.badRequest('La cuenta bancaria no existe.');
  if (!bank.active) throw ApiError.badRequest('La cuenta bancaria está inactiva.');
  const code = bank.account?.code ?? (bank.type === 'CASH' ? ACCOUNT_CODES.CASH : ACCOUNT_CODES.BANK);
  return { bank, code };
}

// ── Cuentas bancarias y cajas ────────────────────────────────
router.get(
  '/bank-accounts',
  requirePermission('finance.view'),
  ah(async (_req, res) => {
    const rows = await prisma.bankAccount.findMany({
      include: { account: true, _count: { select: { receipts: true, payments: true } } },
      orderBy: { code: 'asc' },
    });
    res.json(rows);
  }),
);

const bankSchema = z.object({
  code: z.string().trim().optional(),
  name: z.string().trim().min(2, 'El nombre es obligatorio'),
  bankName: z.string().trim().optional(),
  accountNumber: z.string().trim().optional(),
  type: z.nativeEnum(BankAccountType).default('BANK'),
  currency: z.string().trim().default('CUP'),
  openingBalance: z.coerce.number().default(0),
  accountId: z.string().optional().nullable(),
  active: z.boolean().optional(),
});

router.post(
  '/bank-accounts',
  requirePermission('finance.create'),
  ah(async (req, res) => {
    const body = bankSchema.parse(req.body);
    const row = await prisma.$transaction(async (tx) => {
      const code = body.code || (await nextNumber(tx, 'CTA', new Date()));
      return tx.bankAccount.create({
        data: {
          code,
          name: body.name,
          bankName: body.bankName || null,
          accountNumber: body.accountNumber || null,
          type: body.type,
          currency: body.currency,
          openingBalance: body.openingBalance,
          currentBalance: body.openingBalance,
          accountId: body.accountId || null,
        },
        include: { account: true },
      });
    });
    await audit(req, {
      module: 'finance',
      action: 'CREATE',
      entity: 'BankAccount',
      entityId: row.id,
      detail: { name: row.name },
    });
    res.status(201).json(row);
  }),
);

router.put(
  '/bank-accounts/:id',
  requirePermission('finance.update'),
  ah(async (req, res) => {
    const body = bankSchema.partial().parse(req.body);
    const row = await prisma.bankAccount.update({
      where: { id: req.params.id },
      data: { ...body, accountId: body.accountId || null },
      include: { account: true },
    });
    await audit(req, { module: 'finance', action: 'UPDATE', entity: 'BankAccount', entityId: row.id });
    res.json(row);
  }),
);

router.delete(
  '/bank-accounts/:id',
  requirePermission('finance.update'),
  ah(async (req, res) => {
    const row = await prisma.bankAccount.findUnique({
      where: { id: req.params.id },
      include: { _count: { select: { receipts: true, payments: true, loans: true } } },
    });
    if (!row) throw ApiError.notFound('Cuenta no encontrada.');
    if (row._count.receipts + row._count.payments + row._count.loans > 0) {
      throw ApiError.conflict('La cuenta tiene movimientos. Desactívela en lugar de eliminarla.');
    }
    await prisma.bankAccount.delete({ where: { id: row.id } });
    await audit(req, { module: 'finance', action: 'DELETE', entity: 'BankAccount', entityId: row.id });
    res.json({ message: 'Cuenta eliminada.' });
  }),
);

// ── Cobros ───────────────────────────────────────────────────
const receiptInclude = {
  customer: true,
  invoice: { select: { id: true, number: true, total: true, paidAmount: true, creditAmount: true, status: true } },
  bankAccount: true,
} satisfies Prisma.ReceiptInclude;

router.get(
  '/receipts',
  requirePermission('finance.view'),
  ah(async (req, res) => {
    const where: Prisma.ReceiptWhereInput = {};
    if (req.query.from) where.date = { ...(where.date as object), gte: startOfDay(String(req.query.from)) };
    if (req.query.to) where.date = { ...(where.date as object), lte: endOfDay(String(req.query.to)) };
    if (req.query.bankAccountId) where.bankAccountId = String(req.query.bankAccountId);
    if (req.query.search) {
      const search = String(req.query.search);
      where.OR = [
        { number: { contains: search, mode: 'insensitive' } },
        { customer: { name: { contains: search, mode: 'insensitive' } } },
        { reference: { contains: search, mode: 'insensitive' } },
      ];
    }
    const rows = await prisma.receipt.findMany({
      where,
      include: receiptInclude,
      orderBy: [{ date: 'desc' }, { number: 'desc' }],
      take: 300,
    });
    res.json(rows);
  }),
);

const receiptSchema = z.object({
  customerId: z.string().min(1, 'Seleccione un cliente'),
  invoiceId: z.string().optional().nullable(),
  date: z.coerce.date(),
  amount: z.coerce.number().positive('El importe debe ser mayor que cero'),
  method: z.nativeEnum(PaymentMethod).default('TRANSFER'),
  bankAccountId: z.string().min(1, 'Seleccione una cuenta de banco o caja'),
  reference: z.string().trim().optional(),
});

router.post(
  '/receipts',
  requirePermission('finance.create'),
  ah(async (req, res) => {
    const body = receiptSchema.parse(req.body);
    const amount = money(body.amount);

    const row = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findUnique({ where: { id: body.customerId } });
      if (!customer) throw ApiError.badRequest('El cliente no existe.');
      const { bank, code } = await bankLedgerCode(tx, body.bankAccountId);

      let invoice = null;
      if (body.invoiceId) {
        invoice = await tx.invoice.findUnique({ where: { id: body.invoiceId } });
        if (!invoice) throw ApiError.badRequest('La factura no existe.');
        if (invoice.customerId !== customer.id) {
          throw ApiError.badRequest('La factura no pertenece al cliente seleccionado.');
        }
        if (invoice.status === 'VOID' || invoice.status === 'DRAFT') {
          throw ApiError.badRequest('La factura no está disponible para cobro.');
        }
        const balance = money(num(invoice.total) - num(invoice.paidAmount) - num(invoice.creditAmount));
        if (amount > balance + 0.009) {
          throw ApiError.badRequest(`El importe excede el saldo pendiente de la factura (${balance.toFixed(2)}).`);
        }
      }

      const number = await nextNumber(tx, 'REC', body.date);
      const entry = await createCodeEntry(tx, {
        date: body.date,
        description: `Cobro ${number} · ${customer.name}${invoice ? ` · Factura ${invoice.number}` : ''}`,
        type: 'RECEIPT',
        sourceModule: 'finance',
        sourceId: undefined,
        reference: number,
        createdById: req.authUser!.id,
        lines: [
          { code, description: `Cobro ${number}`, debit: amount },
          { code: ACCOUNT_CODES.ACCOUNTS_RECEIVABLE, description: `Cobro ${number}`, credit: amount },
        ],
      });

      if (invoice) {
        const paid = money(num(invoice.paidAmount) + amount);
        await tx.invoice.update({
          where: { id: invoice.id },
          data: {
            paidAmount: paid,
            status: invoicePaymentStatus(num(invoice.total), paid, num(invoice.creditAmount)),
          },
        });
      }

      await tx.bankAccount.update({
        where: { id: bank.id },
        data: { currentBalance: { increment: amount } },
      });

      return tx.receipt.create({
        data: {
          number,
          date: body.date,
          customerId: customer.id,
          invoiceId: invoice?.id,
          amount,
          method: body.method,
          bankAccountId: bank.id,
          reference: body.reference,
          journalEntryId: entry.id,
          createdById: req.authUser!.id,
        },
        include: receiptInclude,
      });
    });

    await audit(req, {
      module: 'finance',
      action: 'CREATE',
      entity: 'Receipt',
      entityId: row.id,
      detail: { number: row.number, amount: row.amount },
    });
    res.status(201).json(row);
  }),
);

router.post(
  '/receipts/:id/reconcile',
  requirePermission('finance.update'),
  ah(async (req, res) => {
    const receipt = await prisma.receipt.findUnique({ where: { id: req.params.id } });
    if (!receipt) throw ApiError.notFound('Cobro no encontrado.');
    if (receipt.status === 'VOID') throw ApiError.badRequest('No puede conciliar un cobro anulado.');
    const row = await prisma.receipt.update({
      where: { id: receipt.id },
      data: { reconciled: !receipt.reconciled, reconciledAt: new Date() },
      include: receiptInclude,
    });
    await audit(req, {
      module: 'finance',
      action: 'RECONCILE',
      entity: 'Receipt',
      entityId: row.id,
      detail: { reconciled: row.reconciled },
    });
    res.json(row);
  }),
);

router.post(
  '/receipts/:id/void',
  requirePermission('finance.update'),
  ah(async (req, res) => {
    const receipt = await prisma.receipt.findUnique({
      where: { id: req.params.id },
      include: { invoice: true },
    });
    if (!receipt) throw ApiError.notFound('Cobro no encontrado.');
    if (receipt.status === 'VOID') throw ApiError.badRequest('El cobro ya está anulado.');
    if (receipt.reconciled) throw ApiError.badRequest('No puede anular un cobro ya conciliado.');

    const row = await prisma.$transaction(async (tx) => {
      if (receipt.journalEntryId) {
        await tx.journalEntry.update({
          where: { id: receipt.journalEntryId },
          data: { status: 'VOID', voidedAt: new Date() },
        });
      }
      await tx.bankAccount.update({
        where: { id: receipt.bankAccountId },
        data: { currentBalance: { decrement: receipt.amount } },
      });
      if (receipt.invoice) {
        const paid = money(Math.max(0, num(receipt.invoice.paidAmount) - num(receipt.amount)));
        await tx.invoice.update({
          where: { id: receipt.invoice.id },
          data: {
            paidAmount: paid,
            status: invoicePaymentStatus(num(receipt.invoice.total), paid, num(receipt.invoice.creditAmount)),
          },
        });
      }
      return tx.receipt.update({
        where: { id: receipt.id },
        data: { status: 'VOID' },
        include: receiptInclude,
      });
    });
    await audit(req, { module: 'finance', action: 'VOID', entity: 'Receipt', entityId: row.id });
    res.json(row);
  }),
);

// ── Pagos ────────────────────────────────────────────────────
const paymentInclude = {
  bankAccount: true,
  debitAccount: true,
} satisfies Prisma.PaymentInclude;

router.get(
  '/payments',
  requirePermission('finance.view'),
  ah(async (req, res) => {
    const where: Prisma.PaymentWhereInput = {};
    if (req.query.from) where.date = { ...(where.date as object), gte: startOfDay(String(req.query.from)) };
    if (req.query.to) where.date = { ...(where.date as object), lte: endOfDay(String(req.query.to)) };
    if (req.query.bankAccountId) where.bankAccountId = String(req.query.bankAccountId);
    if (req.query.search) {
      const search = String(req.query.search);
      where.OR = [
        { number: { contains: search, mode: 'insensitive' } },
        { beneficiary: { contains: search, mode: 'insensitive' } },
        { concept: { contains: search, mode: 'insensitive' } },
      ];
    }
    const rows = await prisma.payment.findMany({
      where,
      include: paymentInclude,
      orderBy: [{ date: 'desc' }, { number: 'desc' }],
      take: 300,
    });
    res.json(rows);
  }),
);

const paymentSchema = z.object({
  beneficiary: z.string().trim().min(2, 'Indique el beneficiario'),
  concept: z.string().trim().min(3, 'Indique el concepto'),
  date: z.coerce.date(),
  amount: z.coerce.number().positive('El importe debe ser mayor que cero'),
  method: z.nativeEnum(PaymentMethod).default('TRANSFER'),
  bankAccountId: z.string().min(1, 'Seleccione una cuenta de banco o caja'),
  debitAccountId: z.string().min(1, 'Seleccione la cuenta de gasto o pasivo'),
  reference: z.string().trim().optional(),
});

router.post(
  '/payments',
  requirePermission('finance.create'),
  ah(async (req, res) => {
    const body = paymentSchema.parse(req.body);
    const amount = money(body.amount);

    const row = await prisma.$transaction(async (tx) => {
      const { bank, code } = await bankLedgerCode(tx, body.bankAccountId);
      if (num(bank.currentBalance) < amount) {
        throw ApiError.badRequest(
          `Saldo insuficiente en ${bank.name}. Disponible: ${num(bank.currentBalance).toFixed(2)}.`,
        );
      }
      const debitAccount = await tx.account.findUnique({ where: { id: body.debitAccountId } });
      if (!debitAccount) throw ApiError.badRequest('La cuenta de débito no existe.');
      if (!debitAccount.isPostable) throw ApiError.badRequest('La cuenta seleccionada no admite movimientos.');

      const number = await nextNumber(tx, 'PAG', body.date);
      const entry = await createCodeEntry(tx, {
        date: body.date,
        description: `Pago ${number} · ${body.beneficiary}`,
        type: 'PAYMENT',
        sourceModule: 'finance',
        sourceId: undefined,
        reference: number,
        createdById: req.authUser!.id,
        lines: [
          { code: debitAccount.code, description: body.concept, debit: amount },
          { code, description: `Pago ${number}`, credit: amount },
        ],
      });

      await tx.bankAccount.update({
        where: { id: bank.id },
        data: { currentBalance: { decrement: amount } },
      });

      return tx.payment.create({
        data: {
          number,
          date: body.date,
          beneficiary: body.beneficiary,
          concept: body.concept,
          amount,
          method: body.method,
          bankAccountId: bank.id,
          debitAccountId: debitAccount.id,
          reference: body.reference,
          journalEntryId: entry.id,
          createdById: req.authUser!.id,
        },
        include: paymentInclude,
      });
    });

    await audit(req, {
      module: 'finance',
      action: 'CREATE',
      entity: 'Payment',
      entityId: row.id,
      detail: { number: row.number, amount: row.amount },
    });
    res.status(201).json(row);
  }),
);

router.post(
  '/payments/:id/reconcile',
  requirePermission('finance.update'),
  ah(async (req, res) => {
    const payment = await prisma.payment.findUnique({ where: { id: req.params.id } });
    if (!payment) throw ApiError.notFound('Pago no encontrado.');
    if (payment.status === 'VOID') throw ApiError.badRequest('No puede conciliar un pago anulado.');
    const row = await prisma.payment.update({
      where: { id: payment.id },
      data: { reconciled: !payment.reconciled, reconciledAt: new Date() },
      include: paymentInclude,
    });
    await audit(req, { module: 'finance', action: 'RECONCILE', entity: 'Payment', entityId: row.id });
    res.json(row);
  }),
);

router.post(
  '/payments/:id/void',
  requirePermission('finance.update'),
  ah(async (req, res) => {
    const payment = await prisma.payment.findUnique({ where: { id: req.params.id } });
    if (!payment) throw ApiError.notFound('Pago no encontrado.');
    if (payment.status === 'VOID') throw ApiError.badRequest('El pago ya está anulado.');
    if (payment.reconciled) throw ApiError.badRequest('No puede anular un pago ya conciliado.');
    const row = await prisma.$transaction(async (tx) => {
      if (payment.journalEntryId) {
        await tx.journalEntry.update({
          where: { id: payment.journalEntryId },
          data: { status: 'VOID', voidedAt: new Date() },
        });
      }
      await tx.bankAccount.update({
        where: { id: payment.bankAccountId },
        data: { currentBalance: { increment: payment.amount } },
      });
      return tx.payment.update({
        where: { id: payment.id },
        data: { status: 'VOID' },
        include: paymentInclude,
      });
    });
    await audit(req, { module: 'finance', action: 'VOID', entity: 'Payment', entityId: row.id });
    res.json(row);
  }),
);

// ── Conciliación bancaria ────────────────────────────────────
router.get(
  '/reconciliation',
  requirePermission('finance.view'),
  ah(async (req, res) => {
    const bankAccountId = String(req.query.bankAccountId ?? '');
    if (!bankAccountId) throw ApiError.badRequest('Seleccione una cuenta bancaria.');
    const from = req.query.from ? startOfDay(String(req.query.from)) : new Date(new Date().getFullYear(), 0, 1);
    const to = req.query.to ? endOfDay(String(req.query.to)) : endOfDay(new Date());
    const bank = await prisma.bankAccount.findUnique({
      where: { id: bankAccountId },
      include: { account: true },
    });
    if (!bank) throw ApiError.notFound('Cuenta bancaria no encontrada.');

    const [receipts, payments] = await Promise.all([
      prisma.receipt.findMany({
        where: { bankAccountId, date: { gte: from, lte: to } },
        include: { customer: true },
      }),
      prisma.payment.findMany({
        where: { bankAccountId, date: { gte: from, lte: to } },
        include: { debitAccount: true },
      }),
    ]);

    const transactions = [
      ...receipts
        .filter((r) => r.status === 'ISSUED')
        .map((r) => ({
          id: r.id,
          kind: 'RECEIPT' as const,
          date: r.date,
          number: r.number,
          description: r.customer.name,
          amount: num(r.amount),
          reconciled: r.reconciled,
        })),
      ...payments
        .filter((p) => p.status === 'ISSUED')
        .map((p) => ({
          id: p.id,
          kind: 'PAYMENT' as const,
          date: p.date,
          number: p.number,
          description: `${p.beneficiary} · ${p.concept}`,
          amount: -num(p.amount),
          reconciled: p.reconciled,
        })),
    ].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    const statementBalance = req.query.statementBalance ? Number(req.query.statementBalance) : undefined;
    const unreconciledReceipts = money(
      transactions.filter((t) => t.kind === 'RECEIPT' && !t.reconciled).reduce((a, t) => a + t.amount, 0),
    );
    const unreconciledPayments = money(
      transactions.filter((t) => t.kind === 'PAYMENT' && !t.reconciled).reduce((a, t) => a + t.amount, 0),
    );

    res.json({
      bankAccount: bank,
      from,
      to,
      bookBalance: num(bank.currentBalance),
      statementBalance: statementBalance ?? null,
      difference: statementBalance === undefined ? null : money(statementBalance - num(bank.currentBalance)),
      unreconciledReceipts,
      unreconciledPayments,
      transactions,
    });
  }),
);

// ── Créditos bancarios ───────────────────────────────────────
const loanInclude = {
  bankAccount: true,
  installments: { orderBy: { number: 'asc' as const } },
} satisfies Prisma.LoanInclude;

router.get(
  '/loans',
  requirePermission('finance.view'),
  ah(async (_req, res) => {
    const rows = await prisma.loan.findMany({
      include: loanInclude,
      orderBy: { createdAt: 'desc' },
    });
    res.json(rows);
  }),
);

const loanSchema = z.object({
  lender: z.string().trim().min(2, 'Indique el banco o entidad financiera'),
  principal: z.coerce.number().positive('El principal debe ser mayor que cero'),
  annualRate: z.coerce.number().min(0).max(100),
  termMonths: z.coerce.number().int().min(1).max(360),
  startDate: z.coerce.date(),
  bankAccountId: z.string().min(1, 'Seleccione la cuenta de abono'),
  notes: z.string().trim().optional(),
});

/** Cuota fija (sistema francés). */
function amortizationSchedule(principal: number, annualRate: number, termMonths: number, startDate: Date) {
  const monthlyRate = annualRate / 100 / 12;
  const payment =
    monthlyRate > 0
      ? (principal * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -termMonths))
      : principal / termMonths;
  let balance = principal;
  const installments = [];
  for (let i = 1; i <= termMonths; i++) {
    const interest = money(balance * monthlyRate);
    let principalPart = money(payment - interest);
    if (i === termMonths) principalPart = money(balance);
    balance = money(balance - principalPart);
    const dueDate = new Date(startDate);
    dueDate.setMonth(dueDate.getMonth() + i);
    installments.push({
      number: i,
      dueDate,
      principal: principalPart,
      interest,
      total: money(principalPart + interest),
      balance: Math.max(0, balance),
    });
  }
  return installments;
}

router.post(
  '/loans',
  requirePermission('finance.create'),
  ah(async (req, res) => {
    const body = loanSchema.parse(req.body);
    const schedule = amortizationSchedule(body.principal, body.annualRate, body.termMonths, body.startDate);

    const row = await prisma.$transaction(async (tx) => {
      const { bank, code } = await bankLedgerCode(tx, body.bankAccountId);
      const loanCode = await nextNumber(tx, 'PRE', body.startDate);
      const loan = await tx.loan.create({
        data: {
          code: loanCode,
          lender: body.lender,
          principal: body.principal,
          annualRate: body.annualRate,
          termMonths: body.termMonths,
          startDate: body.startDate,
          bankAccountId: bank.id,
          notes: body.notes,
          installments: { create: schedule },
        },
      });
      await createCodeEntry(tx, {
        date: body.startDate,
        description: `Desembolso crédito ${loan.code} · ${body.lender}`,
        type: 'LOAN',
        sourceModule: 'finance',
        sourceId: loan.id,
        reference: loan.code,
        createdById: req.authUser!.id,
        lines: [
          { code, description: `Desembolso crédito ${loan.code}`, debit: body.principal },
          { code: ACCOUNT_CODES.LOANS_PAYABLE, description: `Crédito ${loan.code}`, credit: body.principal },
        ],
      });
      await tx.bankAccount.update({
        where: { id: bank.id },
        data: { currentBalance: { increment: body.principal } },
      });
      return tx.loan.findUniqueOrThrow({ where: { id: loan.id }, include: loanInclude });
    });

    await audit(req, {
      module: 'finance',
      action: 'CREATE',
      entity: 'Loan',
      entityId: row.id,
      detail: { code: row.code, principal: row.principal },
    });
    res.status(201).json(row);
  }),
);

router.post(
  '/loans/:id/installments/:installmentId/pay',
  requirePermission('finance.create'),
  ah(async (req, res) => {
    const loan = await prisma.loan.findUnique({
      where: { id: req.params.id },
      include: loanInclude,
    });
    if (!loan) throw ApiError.notFound('Crédito no encontrado.');
    const installment = loan.installments.find((i) => i.id === req.params.installmentId);
    if (!installment) throw ApiError.notFound('Cuota no encontrada.');
    if (installment.paid) throw ApiError.badRequest('La cuota ya fue pagada.');

    const updated = await prisma.$transaction(async (tx) => {
      const { bank, code } = await bankLedgerCode(tx, loan.bankAccountId);
      if (num(bank.currentBalance) < num(installment.total)) {
        throw ApiError.badRequest(`Saldo insuficiente en ${bank.name} para pagar la cuota.`);
      }
      const entry = await createCodeEntry(tx, {
        date: new Date(),
        description: `Pago cuota ${installment.number} crédito ${loan.code} · ${loan.lender}`,
        type: 'LOAN',
        sourceModule: 'finance',
        sourceId: loan.id,
        reference: loan.code,
        createdById: req.authUser!.id,
        lines: [
          { code: ACCOUNT_CODES.LOANS_PAYABLE, description: 'Abono a principal', debit: num(installment.principal) },
          ...(num(installment.interest) > 0
            ? [{ code: ACCOUNT_CODES.INTEREST_EXPENSE, description: 'Intereses', debit: num(installment.interest) }]
            : []),
          { code, description: `Cuota ${installment.number}`, credit: num(installment.total) },
        ],
      });
      await tx.bankAccount.update({
        where: { id: bank.id },
        data: { currentBalance: { decrement: installment.total } },
      });
      await tx.loanInstallment.update({
        where: { id: installment.id },
        data: { paid: true, paidDate: new Date(), journalEntryId: entry.id },
      });
      const pending = await tx.loanInstallment.count({ where: { loanId: loan.id, paid: false } });
      await tx.loan.update({
        where: { id: loan.id },
        data: { status: pending === 0 ? 'PAID' : 'ACTIVE' },
      });
      return tx.loan.findUniqueOrThrow({ where: { id: loan.id }, include: loanInclude });
    });

    await audit(req, {
      module: 'finance',
      action: 'PAY_INSTALLMENT',
      entity: 'Loan',
      entityId: loan.id,
      detail: { installment: installment.number, amount: installment.total },
    });
    res.json(updated);
  }),
);

export default router;
