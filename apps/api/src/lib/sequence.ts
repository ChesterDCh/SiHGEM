import { Prisma } from '@prisma/client';

/**
 * Genera un consecutivo por prefijo y año de forma atómica.
 * Ejemplo: AS-2026-00001
 */
export async function nextNumber(
  tx: Prisma.TransactionClient,
  prefix: string,
  date: Date = new Date(),
): Promise<string> {
  const year = date.getFullYear();
  const key = `${prefix}-${year}`;
  const seq = await tx.sequence.upsert({
    where: { key },
    create: { key, value: 1 },
    update: { value: { increment: 1 } },
  });
  return `${prefix}-${year}-${String(seq.value).padStart(5, '0')}`;
}
