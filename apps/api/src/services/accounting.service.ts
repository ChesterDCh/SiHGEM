import {
  Account,
  JournalEntry,
  JournalEntryStatus,
  JournalEntryType,
  Prisma,
} from '@prisma/client';
import { ApiError } from '../lib/errors';
import { money } from '../lib/money';
import { nextNumber } from '../lib/sequence';

/** Códigos contables estándar usados por la integración automática de módulos. */
export const ACCOUNT_CODES = {
  CASH: '1100',
  BANK: '1110',
  ACCOUNTS_RECEIVABLE: '1200',
  INVENTORY: '1300',
  FIXED_ASSETS: '1400',
  ACCUMULATED_DEPRECIATION: '1410',
  ACCOUNTS_PAYABLE: '2100',
  LOANS_PAYABLE: '2200',
  WAGES_PAYABLE: '2300',
  TAX_PAYABLE: '2410',
  WITHHOLDING_PAYABLE: '2420',
  SOCIAL_SECURITY_PAYABLE: '2430',
  CAPITAL: '3100',
  SALES_REVENUE: '4100',
  SERVICE_REVENUE: '4110',
  OTHER_INCOME: '4900',
  GAIN_ON_DISPOSAL: '4910',
  COST_OF_SALES: '5100',
  PRODUCTION_APPLIED: '5150',
  SALARY_EXPENSE: '6100',
  ENERGY_EXPENSE: '6140',
  DEPRECIATION_EXPENSE: '6150',
  GENERAL_EXPENSE: '6200',
  INTEREST_EXPENSE: '6300',
  LOSS_ON_DISPOSAL: '6900',
} as const;

export type AccountCodeMap = Record<string, Account>;

/** Busca las cuentas por código y falla con un mensaje claro si falta alguna. */
export async function resolveAccounts(
  tx: Prisma.TransactionClient,
  codes: string[],
): Promise<AccountCodeMap> {
  const unique = [...new Set(codes)];
  const accounts = await tx.account.findMany({ where: { code: { in: unique } } });
  const map: AccountCodeMap = {};
  for (const account of accounts) map[account.code] = account;
  const missing = unique.filter((code) => !map[code]);
  if (missing.length) {
    throw new ApiError(
      500,
      `Configuración contable incompleta: no existen las cuentas ${missing.join(', ')}. Ejecute la carga inicial (seed).`,
    );
  }
  return map;
}

export interface JournalLineInput {
  accountId: string;
  description?: string | null;
  costCenterId?: string | null;
  debit?: number;
  credit?: number;
}

export interface CreateEntryInput {
  date: Date;
  description: string;
  type?: JournalEntryType;
  status?: JournalEntryStatus;
  sourceModule?: string;
  sourceId?: string;
  reference?: string;
  currency?: string;
  createdById?: string | null;
  lines: JournalLineInput[];
}

export interface CodeEntryLine {
  code: string;
  description?: string;
  costCenterId?: string;
  debit?: number;
  credit?: number;
}

export interface CreateCodeEntryInput extends Omit<CreateEntryInput, 'lines'> {
  lines: CodeEntryLine[];
}

/**
 * Crea un asiento contable validando el equilibrio de partida doble.
 * Se ejecuta dentro de una transacción del módulo que lo origina.
 */
export async function createJournalEntry(
  tx: Prisma.TransactionClient,
  input: CreateEntryInput,
): Promise<JournalEntry & { lines: Prisma.JournalLineGetPayload<{ include: { account: true } }>[] }> {
  if (!input.lines.length || input.lines.length < 2) {
    throw ApiError.badRequest('Un asiento contable requiere al menos dos líneas.');
  }

  const normalized = input.lines.map((line) => {
    const debit = money(line.debit);
    const credit = money(line.credit);
    if (debit < 0 || credit < 0) throw ApiError.badRequest('Los importes no pueden ser negativos.');
    if (debit > 0 && credit > 0) {
      throw ApiError.badRequest('Una línea no puede tener débito y crédito al mismo tiempo.');
    }
    if (debit === 0 && credit === 0) {
      throw ApiError.badRequest('Cada línea debe tener un importe de débito o crédito.');
    }
    return { ...line, debit, credit };
  });

  const totalDebit = money(normalized.reduce((acc, line) => acc + line.debit, 0));
  const totalCredit = money(normalized.reduce((acc, line) => acc + line.credit, 0));
  if (Math.abs(totalDebit - totalCredit) > 0.009) {
    throw ApiError.badRequest(
      `El asiento no está balanceado. Débitos: ${totalDebit.toFixed(2)}, Créditos: ${totalCredit.toFixed(2)}.`,
    );
  }
  if (totalDebit === 0) throw ApiError.badRequest('El asiento no puede tener importe cero.');

  const accountIds = [...new Set(normalized.map((l) => l.accountId))];
  const accounts = await tx.account.findMany({ where: { id: { in: accountIds } } });
  const accountIndex = new Map(accounts.map((a) => [a.id, a]));
  for (const line of normalized) {
    const account = accountIndex.get(line.accountId);
    if (!account) throw ApiError.badRequest('Una de las cuentas contables no existe.');
    if (!account.active) throw ApiError.badRequest(`La cuenta ${account.code} está inactiva.`);
    if (!account.isPostable) {
      throw ApiError.badRequest(`La cuenta ${account.code} es acumulativa y no admite movimientos.`);
    }
  }

  const status = input.status ?? JournalEntryStatus.POSTED;
  const number = await nextNumber(tx, 'AS', input.date);

  return tx.journalEntry.create({
    data: {
      number,
      date: input.date,
      description: input.description,
      type: input.type ?? JournalEntryType.MANUAL,
      status,
      sourceModule: input.sourceModule,
      sourceId: input.sourceId,
      reference: input.reference,
      currency: input.currency ?? 'CUP',
      totalDebit,
      totalCredit,
      createdById: input.createdById,
      postedAt: status === JournalEntryStatus.POSTED ? new Date() : null,
      lines: {
        create: normalized.map((line) => ({
          accountId: line.accountId,
          costCenterId: line.costCenterId || null,
          description: line.description || null,
          debit: line.debit,
          credit: line.credit,
        })),
      },
    },
    include: { lines: { include: { account: true } } },
  });
}

/** Variante que recibe códigos de cuenta en lugar de IDs. */
export async function createCodeEntry(
  tx: Prisma.TransactionClient,
  input: CreateCodeEntryInput,
) {
  const accounts = await resolveAccounts(
    tx,
    input.lines.map((line) => line.code),
  );
  return createJournalEntry(tx, {
    ...input,
    lines: input.lines.map((line) => ({
      accountId: accounts[line.code].id,
      costCenterId: line.costCenterId,
      description: line.description,
      debit: line.debit,
      credit: line.credit,
    })),
  });
}

/** Crea el asiento de reversa de un asiento publicado. */
export async function reverseJournalEntry(
  tx: Prisma.TransactionClient,
  entryId: string,
  createdById?: string | null,
  description?: string,
) {
  const original = await tx.journalEntry.findUnique({
    where: { id: entryId },
    include: { lines: true },
  });
  if (!original) throw ApiError.notFound('Asiento contable no encontrado.');
  if (original.status !== JournalEntryStatus.POSTED) {
    throw ApiError.badRequest('Solo pueden reversarse asientos publicados.');
  }
  return createJournalEntry(tx, {
    date: new Date(),
    description: description ?? `Reversa del asiento ${original.number}: ${original.description}`,
    type: original.type,
    status: JournalEntryStatus.POSTED,
    sourceModule: original.sourceModule ? `${original.sourceModule}-reversal` : undefined,
    sourceId: original.sourceId ?? original.id,
    reference: original.number,
    currency: original.currency,
    createdById,
    lines: original.lines.map((line) => ({
      accountId: line.accountId,
      costCenterId: line.costCenterId,
      description: line.description,
      debit: Number(line.credit),
      credit: Number(line.debit),
    })),
  });
}

/** Devuelve el monto natural de una cuenta según su naturaleza. */
export const naturalBalance = (
  type: Account['type'],
  debit: number,
  credit: number,
): number => {
  if (type === 'ASSET' || type === 'EXPENSE' || type === 'COST') return money(debit - credit);
  return money(credit - debit);
};
