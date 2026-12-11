/** Redondea a 2 decimales evitando errores de coma flotante. */
export const money = (value: number | string | null | undefined): number => {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
};

export const qty = (value: number | string | null | undefined): number => {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
};

export const pct = (value: number | string | null | undefined): number => {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
};

export const num = (value: unknown): number => Number(value ?? 0) || 0;
