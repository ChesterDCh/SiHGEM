import { Router } from 'express';
import { ah } from '../../lib/async-handler';
import { prisma } from '../../lib/prisma';
import { authenticate, requirePermission } from '../../middleware/auth';
import { endOfDay, monthLabel, startOfDay } from '../../lib/dates';
import { money, num } from '../../lib/money';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  requirePermission('dashboard.view'),
  ah(async (_req, res) => {
    const now = new Date();
    const yearStart = new Date(now.getFullYear(), 0, 1);
    const seriesStart = new Date(now.getFullYear(), now.getMonth() - 11, 1);

    const [journalLines, invoices, receipts, stocks, assets, bankAccounts, latestPayroll, energyMonth, recentEntries, budgets] =
      await Promise.all([
        prisma.journalLine.findMany({
          where: { entry: { status: 'POSTED', date: { gte: seriesStart, lte: endOfDay(now) } } },
          include: { account: { select: { type: true, code: true, name: true } }, entry: { select: { date: true } } },
        }),
        prisma.invoice.findMany({
          where: { status: { not: 'VOID' } },
          include: { customer: true },
          orderBy: { date: 'desc' },
        }),
        prisma.receipt.findMany({
          where: { status: 'ISSUED', date: { gte: yearStart } },
        }),
        prisma.inventoryStock.findMany({ include: { product: true } }),
        prisma.fixedAsset.findMany({ where: { status: 'ACTIVE' } }),
        prisma.bankAccount.findMany({ where: { active: true } }),
        prisma.payrollPeriod.findFirst({
          where: { status: { in: ['POSTED', 'PAID'] } },
          orderBy: { startDate: 'desc' },
        }),
        prisma.energyConsumption.aggregate({
          where: {
            date: {
              gte: new Date(now.getFullYear(), now.getMonth(), 1),
              lte: new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999),
            },
          },
          _sum: { cost: true },
        }),
        prisma.journalEntry.findMany({
          take: 8,
          where: { status: { not: 'VOID' } },
          orderBy: [{ date: 'desc' }, { number: 'desc' }],
          include: { lines: { include: { account: { select: { code: true, name: true } } } } },
        }),
        prisma.budget.findMany({
          where: { status: 'APPROVED' },
          include: {
            fiscalYear: true,
            lines: { include: { account: true, costCenter: true } },
          },
        }),
      ]);

    const yearLines = journalLines.filter((line) => line.entry.date >= yearStart);
    const income = money(
      yearLines
        .filter((line) => line.account.type === 'INCOME')
        .reduce((acc, line) => acc + num(line.credit) - num(line.debit), 0),
    );
    const costs = money(
      yearLines
        .filter((line) => line.account.type === 'COST')
        .reduce((acc, line) => acc + num(line.debit) - num(line.credit), 0),
    );
    const expenses = money(
      yearLines
        .filter((line) => line.account.type === 'EXPENSE')
        .reduce((acc, line) => acc + num(line.debit) - num(line.credit), 0),
    );
    const netIncome = money(income - costs - expenses);

    const cash = money(bankAccounts.reduce((acc, bank) => acc + num(bank.currentBalance), 0));
    const activeInvoices = invoices.filter((invoice) => invoice.status !== 'DRAFT');
    const receivable = money(
      activeInvoices
        .filter((i) => i.status !== 'VOID')
        .reduce((acc, i) => acc + Math.max(0, num(i.total) - num(i.paidAmount) - num(i.creditAmount)), 0),
    );
    const overdue = activeInvoices
      .filter(
        (i) =>
          i.status !== 'VOID' &&
          i.dueDate < startOfDay(now) &&
          num(i.total) - num(i.paidAmount) - num(i.creditAmount) > 0.009,
      )
      .map((i) => ({
        id: i.id,
        number: i.number,
        customer: i.customer.name,
        dueDate: i.dueDate,
        total: num(i.total),
        balance: money(num(i.total) - num(i.paidAmount) - num(i.creditAmount)),
        daysOverdue: Math.floor((now.getTime() - new Date(i.dueDate).getTime()) / 86400000),
      }))
      .sort((a, b) => b.daysOverdue - a.daysOverdue);
    const overdueReceivable = money(overdue.reduce((acc, i) => acc + i.balance, 0));

    const inventoryValue = money(
      stocks.reduce((acc, stock) => acc + num(stock.quantity) * num(stock.averageCost), 0),
    );
    const lowStock = stocks
      .reduce<Array<{ id: string; code: string; name: string; unit: string; stock: number; minStock: number }>>((acc, stock) => {
        const existing = acc.find((p) => p.id === stock.productId);
        if (existing) existing.stock += num(stock.quantity);
        else
          acc.push({
            id: stock.productId,
            code: stock.product.code,
            name: stock.product.name,
            unit: stock.product.unit,
            stock: num(stock.quantity),
            minStock: num(stock.product.minStock),
          });
        return acc;
      }, [])
      .filter((p) => p.stock <= p.minStock);

    const netAssets = money(assets.reduce((acc, a) => acc + num(a.cost) - num(a.accumulatedDepreciation), 0));

    const monthly = Array.from({ length: 12 }, (_, i) => {
      const monthDate = new Date(now.getFullYear(), now.getMonth() - 11 + i, 1);
      const monthEnd = new Date(monthDate.getFullYear(), monthDate.getMonth() + 1, 0, 23, 59, 59, 999);
      const rows = journalLines.filter((l) => l.entry.date >= monthDate && l.entry.date <= monthEnd);
      const monthIncome = money(
        rows.filter((l) => l.account.type === 'INCOME').reduce((a, l) => a + num(l.credit) - num(l.debit), 0),
      );
      const monthExpenses = money(
        rows
          .filter((l) => l.account.type === 'COST' || l.account.type === 'EXPENSE')
          .reduce((a, l) => a + num(l.debit) - num(l.credit), 0),
      );
      return {
        key: `${monthDate.getFullYear()}-${String(monthDate.getMonth() + 1).padStart(2, '0')}`,
        label: `${monthLabel(monthDate.getMonth())} ${String(monthDate.getFullYear()).slice(2)}`,
        income: monthIncome,
        expenses: monthExpenses,
        profit: money(monthIncome - monthExpenses),
      };
    });

    const expenseMap = new Map<string, { name: string; code: string; value: number }>();
    for (const line of yearLines) {
      if (line.account.type !== 'EXPENSE' && line.account.type !== 'COST') continue;
      const value = num(line.debit) - num(line.credit);
      if (value <= 0) continue;
      const key = line.account.code;
      const current = expenseMap.get(key) ?? { name: line.account.name, code: key, value: 0 };
      current.value += value;
      expenseMap.set(key, current);
    }
    const expenseBreakdown = [...expenseMap.values()]
      .sort((a, b) => b.value - a.value)
      .slice(0, 7)
      .map((row) => ({ ...row, value: money(row.value) }));

    // Ejecución presupuestaria consolidada
    const currentBudgets = budgets.filter(
      (b) => b.fiscalYear.startDate <= now && b.fiscalYear.endDate >= now,
    );
    const budgetRows = currentBudgets.flatMap((b) => b.lines);
    const totalBudget = money(budgetRows.reduce((acc, line) => acc + num(line.annualAmount), 0));
    let totalActual = 0;
    for (const line of budgetRows) {
      const actual = yearLines
        .filter(
          (l) =>
            l.account.code === line.account.code &&
            (!line.costCenterId || l.accountId === line.accountId) &&
            (line.account.type === 'EXPENSE' || line.account.type === 'COST'),
        )
        .reduce((acc, l) => acc + num(l.debit) - num(l.credit), 0);
      totalActual += actual;
    }
    const budgetExecution = {
      totalBudget,
      actual: money(totalActual),
      execution: totalBudget > 0 ? money((totalActual / totalBudget) * 100) : 0,
    };

    const cashFlow = money(receipts.reduce((acc, r) => acc + num(r.amount), 0));

    res.json({
      kpis: {
        income,
        costs,
        expenses,
        netIncome,
        margin: income > 0 ? money((netIncome / income) * 100) : 0,
        cash,
        receivable,
        overdueReceivable,
        inventoryValue,
        netAssets,
        lowStockCount: lowStock.length,
        payrollCost: latestPayroll ? num(latestPayroll.totalGross) : 0,
        payrollPeriod: latestPayroll?.name ?? null,
        energyCost: num(energyMonth._sum.cost),
        budgetExecution: budgetExecution.execution,
        cashFlow,
        invoiceCount: activeInvoices.length,
        pendingInvoices: activeInvoices.filter((i) => ['ISSUED', 'PARTIAL'].includes(i.status)).length,
      },
      monthly,
      expenseBreakdown,
      budget: budgetExecution,
      recentEntries: recentEntries.map((entry) => ({
        id: entry.id,
        number: entry.number,
        date: entry.date,
        description: entry.description,
        type: entry.type,
        status: entry.status,
        amount: num(entry.totalDebit),
        accounts: entry.lines.slice(0, 2).map((l) => `${l.account.code} ${l.account.name}`),
      })),
      lowStock: lowStock.slice(0, 6),
      overdueInvoices: overdue.slice(0, 6),
    });
  }),
);

export default router;
