import { Router } from 'express';
import { AccountType, JournalEntryStatus, JournalEntryType, Prisma } from '@prisma/client';
import { z } from 'zod';
import { ah } from '../../lib/async-handler';
import { ApiError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { audit } from '../../lib/audit';
import { authenticate, requirePermission } from '../../middleware/auth';
import { createJournalEntry, naturalBalance } from '../../services/accounting.service';
import { endOfDay, startOfDay } from '../../lib/dates';
import { money, num } from '../../lib/money';

const router = Router();
router.use(authenticate);

const entryInclude = {
  lines: { include: { account: true, costCenter: true } },
  createdBy: { select: { id: true, fullName: true, username: true } },
} satisfies Prisma.JournalEntryInclude;

// ── Asientos contables ───────────────────────────────────────
router.get(
  '/entries',
  requirePermission('accounting.view'),
  ah(async (req, res) => {
    const where: Prisma.JournalEntryWhereInput = {};
    if (req.query.from) where.date = { ...(where.date as object), gte: startOfDay(String(req.query.from)) };
    if (req.query.to) where.date = { ...(where.date as object), lte: endOfDay(String(req.query.to)) };
    if (req.query.status) where.status = String(req.query.status) as JournalEntryStatus;
    if (req.query.type) where.type = String(req.query.type) as JournalEntryType;
    if (req.query.sourceModule) where.sourceModule = String(req.query.sourceModule);
    if (req.query.search) {
      const search = String(req.query.search);
      where.OR = [
        { number: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { reference: { contains: search, mode: 'insensitive' } },
      ];
    }
    const entries = await prisma.journalEntry.findMany({
      where,
      include: entryInclude,
      orderBy: [{ date: 'desc' }, { number: 'desc' }],
      take: Math.min(Number(req.query.limit) || 200, 500),
    });
    res.json(entries);
  }),
);

router.get(
  '/entries/:id',
  requirePermission('accounting.view'),
  ah(async (req, res) => {
    const entry = await prisma.journalEntry.findUnique({
      where: { id: req.params.id },
      include: entryInclude,
    });
    if (!entry) throw ApiError.notFound('Asiento contable no encontrado.');
    res.json(entry);
  }),
);

const lineSchema = z.object({
  accountId: z.string().min(1, 'Seleccione una cuenta'),
  costCenterId: z.string().optional().nullable(),
  description: z.string().trim().optional(),
  debit: z.coerce.number().min(0).default(0),
  credit: z.coerce.number().min(0).default(0),
});

const entrySchema = z.object({
  date: z.coerce.date(),
  description: z.string().trim().min(3, 'La descripción es obligatoria'),
  reference: z.string().trim().optional(),
  type: z.nativeEnum(JournalEntryType).default(JournalEntryType.MANUAL),
  status: z.enum(['DRAFT', 'POSTED']).default('POSTED'),
  lines: z.array(lineSchema).min(2, 'El asiento debe tener al menos dos líneas'),
});

router.post(
  '/entries',
  requirePermission('accounting.create'),
  ah(async (req, res) => {
    const body = entrySchema.parse(req.body);
    const entry = await prisma.$transaction((tx) =>
      createJournalEntry(tx, {
        date: body.date,
        description: body.description,
        reference: body.reference,
        type: body.type,
        status: body.status as JournalEntryStatus,
        sourceModule: 'accounting',
        createdById: req.authUser!.id,
        lines: body.lines.map((line) => ({
          accountId: line.accountId,
          costCenterId: line.costCenterId,
          description: line.description,
          debit: line.debit,
          credit: line.credit,
        })),
      }),
    );
    await audit(req, {
      module: 'accounting',
      action: body.status === 'POSTED' ? 'POST' : 'CREATE',
      entity: 'JournalEntry',
      entityId: entry.id,
      detail: { number: entry.number, total: entry.totalDebit },
    });
    res.status(201).json(entry);
  }),
);

router.post(
  '/entries/:id/post',
  requirePermission('accounting.post'),
  ah(async (req, res) => {
    const entry = await prisma.journalEntry.findUnique({ where: { id: req.params.id } });
    if (!entry) throw ApiError.notFound('Asiento contable no encontrado.');
    if (entry.status !== 'DRAFT') throw ApiError.badRequest('Solo puede publicarse un asiento en borrador.');
    const updated = await prisma.journalEntry.update({
      where: { id: entry.id },
      data: { status: 'POSTED', postedAt: new Date() },
      include: entryInclude,
    });
    await audit(req, {
      module: 'accounting',
      action: 'POST',
      entity: 'JournalEntry',
      entityId: entry.id,
      detail: { number: entry.number },
    });
    res.json(updated);
  }),
);

router.post(
  '/entries/:id/void',
  requirePermission('accounting.post'),
  ah(async (req, res) => {
    const entry = await prisma.journalEntry.findUnique({ where: { id: req.params.id } });
    if (!entry) throw ApiError.notFound('Asiento contable no encontrado.');
    if (entry.status !== 'POSTED') throw ApiError.badRequest('Solo puede anularse un asiento publicado.');
    if (entry.sourceModule && entry.sourceModule !== 'accounting') {
      throw ApiError.badRequest(
        'Este asiento fue generado automáticamente por otro módulo. Anule el documento de origen.',
      );
    }
    const updated = await prisma.journalEntry.update({
      where: { id: entry.id },
      data: { status: 'VOID', voidedAt: new Date() },
      include: entryInclude,
    });
    await audit(req, {
      module: 'accounting',
      action: 'VOID',
      entity: 'JournalEntry',
      entityId: entry.id,
      detail: { number: entry.number },
    });
    res.json(updated);
  }),
);

// ── Libro Diario ─────────────────────────────────────────────
router.get(
  '/journal',
  requirePermission('accounting.view'),
  ah(async (req, res) => {
    const from = req.query.from ? startOfDay(String(req.query.from)) : new Date(new Date().getFullYear(), 0, 1);
    const to = req.query.to ? endOfDay(String(req.query.to)) : endOfDay(new Date());
    const entries = await prisma.journalEntry.findMany({
      where: { status: 'POSTED', date: { gte: from, lte: to } },
      include: { lines: { include: { account: true, costCenter: true } } },
      orderBy: [{ date: 'asc' }, { number: 'asc' }],
    });
    res.json({ from, to, entries });
  }),
);

// ── Libro Mayor ──────────────────────────────────────────────
router.get(
  '/ledger',
  requirePermission('accounting.view'),
  ah(async (req, res) => {
    const accountId = String(req.query.accountId ?? '');
    if (!accountId) throw ApiError.badRequest('Debe indicar la cuenta contable.');
    const account = await prisma.account.findUnique({ where: { id: accountId } });
    if (!account) throw ApiError.notFound('Cuenta contable no encontrada.');
    const from = req.query.from ? startOfDay(String(req.query.from)) : new Date(new Date().getFullYear(), 0, 1);
    const to = req.query.to ? endOfDay(String(req.query.to)) : endOfDay(new Date());

    const openingLines = await prisma.journalLine.findMany({
      where: { accountId, entry: { status: 'POSTED', date: { lt: from } } },
    });
    const openingDebit = openingLines.reduce((acc, line) => acc + num(line.debit), 0);
    const openingCredit = openingLines.reduce((acc, line) => acc + num(line.credit), 0);
    const opening = naturalBalance(account.type, openingDebit, openingCredit);

    const lines = await prisma.journalLine.findMany({
      where: { accountId, entry: { status: 'POSTED', date: { gte: from, lte: to } } },
      include: {
        entry: { select: { number: true, date: true, description: true, type: true, reference: true } },
        costCenter: { select: { name: true, code: true } },
      },
      orderBy: [{ entry: { date: 'asc' } }, { entry: { number: 'asc' } }],
    });

    let running = opening;
    const rows = lines.map((line) => {
      running = money(
        running +
          (account.type === 'ASSET' || account.type === 'EXPENSE' || account.type === 'COST'
            ? num(line.debit) - num(line.credit)
            : num(line.credit) - num(line.debit)),
      );
      return {
        id: line.id,
        date: line.entry.date,
        entryNumber: line.entry.number,
        description: line.description || line.entry.description,
        reference: line.entry.reference,
        costCenter: line.costCenter ? `${line.costCenter.code} · ${line.costCenter.name}` : null,
        debit: num(line.debit),
        credit: num(line.credit),
        balance: running,
      };
    });

    res.json({
      account: { id: account.id, code: account.code, name: account.name, type: account.type },
      from,
      to,
      opening,
      debit: money(rows.reduce((acc, row) => acc + row.debit, 0)),
      credit: money(rows.reduce((acc, row) => acc + row.credit, 0)),
      closing: running,
      rows,
    });
  }),
);

// ── Balanza de comprobación ──────────────────────────────────
router.get(
  '/trial-balance',
  requirePermission('accounting.view'),
  ah(async (req, res) => {
    const from = req.query.from ? startOfDay(String(req.query.from)) : new Date(new Date().getFullYear(), 0, 1);
    const to = req.query.to ? endOfDay(String(req.query.to)) : endOfDay(new Date());

    const accounts = await prisma.account.findMany({ orderBy: { code: 'asc' } });
    const lines = await prisma.journalLine.findMany({
      where: { entry: { status: 'POSTED', date: { lte: to } } },
      include: { entry: { select: { date: true } } },
    });

    const rows = accounts
      .map((account) => {
        const accountLines = lines.filter((line) => line.accountId === account.id);
        const openingLines = accountLines.filter((line) => line.entry.date < from);
        const periodLines = accountLines.filter((line) => line.entry.date >= from && line.entry.date <= to);
        const opening = naturalBalance(
          account.type,
          openingLines.reduce((acc, l) => acc + num(l.debit), 0),
          openingLines.reduce((acc, l) => acc + num(l.credit), 0),
        );
        const debit = money(periodLines.reduce((acc, l) => acc + num(l.debit), 0));
        const credit = money(periodLines.reduce((acc, l) => acc + num(l.credit), 0));
        const closing = money(
          opening +
            (account.type === 'ASSET' || account.type === 'EXPENSE' || account.type === 'COST'
              ? debit - credit
              : credit - debit),
        );
        return {
          accountId: account.id,
          code: account.code,
          name: account.name,
          type: account.type,
          opening,
          debit,
          credit,
          closing,
        };
      })
      .filter((row) => row.opening !== 0 || row.debit !== 0 || row.credit !== 0 || row.closing !== 0);

    const totals = {
      opening: money(rows.reduce((acc, row) => acc + Math.abs(row.opening), 0)),
      debit: money(rows.reduce((acc, row) => acc + row.debit, 0)),
      credit: money(rows.reduce((acc, row) => acc + row.credit, 0)),
      closingDebit: money(
        rows.filter((r) => ['ASSET', 'EXPENSE', 'COST'].includes(r.type)).reduce((acc, row) => acc + row.closing, 0),
      ),
      closingCredit: money(
        rows.filter((r) => ['LIABILITY', 'EQUITY', 'INCOME'].includes(r.type)).reduce((acc, row) => acc + row.closing, 0),
      ),
    };

    res.json({ from, to, rows, totals });
  }),
);

// ── Estados financieros ──────────────────────────────────────
router.get(
  '/financial-statements',
  requirePermission('accounting.view'),
  ah(async (req, res) => {
    const from = req.query.from ? startOfDay(String(req.query.from)) : new Date(new Date().getFullYear(), 0, 1);
    const to = req.query.to ? endOfDay(String(req.query.to)) : endOfDay(new Date());

    const accounts = await prisma.account.findMany({ orderBy: { code: 'asc' } });
    const lines = await prisma.journalLine.findMany({
      where: { entry: { status: 'POSTED', date: { lte: to } } },
      include: { entry: { select: { date: true } } },
    });

    const balanceFor = (accountId: string, dateFrom?: Date) => {
      const selected = lines.filter(
        (line) =>
          line.accountId === accountId && (!dateFrom || line.entry.date >= dateFrom),
      );
      const debit = selected.reduce((acc, l) => acc + num(l.debit), 0);
      const credit = selected.reduce((acc, l) => acc + num(l.credit), 0);
      return { debit, credit };
    };

    const section = (types: AccountType[], dateFrom?: Date) =>
      accounts
        .filter((account) => types.includes(account.type))
        .map((account) => {
          const { debit, credit } = balanceFor(account.id, dateFrom);
          return {
            accountId: account.id,
            code: account.code,
            name: account.name,
            amount: naturalBalance(account.type, debit, credit),
          };
        })
        .filter((row) => row.amount !== 0);

    const assets = section(['ASSET']);
    const liabilities = section(['LIABILITY']);
    const equity = section(['EQUITY']);
    const income = section(['INCOME'], from);
    const costs = section(['COST'], from);
    const expenses = section(['EXPENSE'], from);

    const totalAssets = money(assets.reduce((a, r) => a + r.amount, 0));
    const totalLiabilities = money(liabilities.reduce((a, r) => a + r.amount, 0));
    const totalEquity = money(equity.reduce((a, r) => a + r.amount, 0));
    const totalIncome = money(income.reduce((a, r) => a + r.amount, 0));
    const totalCosts = money(costs.reduce((a, r) => a + r.amount, 0));
    const totalExpenses = money(expenses.reduce((a, r) => a + r.amount, 0));
    const grossProfit = money(totalIncome - totalCosts);
    const netIncome = money(grossProfit - totalExpenses);

    const cumulativeIncome = money(
      section(['INCOME']).reduce((a, r) => a + r.amount, 0) -
        section(['COST']).reduce((a, r) => a + r.amount, 0) -
        section(['EXPENSE']).reduce((a, r) => a + r.amount, 0),
    );

    res.json({
      from,
      to,
      balanceSheet: {
        assets,
        liabilities,
        equity,
        retainedEarnings: cumulativeIncome,
        totalAssets,
        totalLiabilities,
        totalEquity: money(totalEquity + cumulativeIncome),
        balanced: Math.abs(totalAssets - (totalLiabilities + totalEquity + cumulativeIncome)) < 0.01,
      },
      incomeStatement: {
        income,
        costs,
        expenses,
        totalIncome,
        totalCosts,
        totalExpenses,
        grossProfit,
        netIncome,
        margin: totalIncome > 0 ? money((netIncome / totalIncome) * 100) : 0,
      },
    });
  }),
);

export default router;
