/**
 * Versión visible de SiHGEM.
 *
 * Regla acordada:
 * - Mientras la cantidad de cambios sea 99 o menos: `0.0.XX`.
 * - Al pasar de 99 cambios: `0.XX.####`, donde `####` es el año.
 *
 * Cada cambio funcional a la web debe incrementar `CHANGE_COUNT` y
 * registrarse en `docs/CHANGELOG.md`.
 */
export const APP_YEAR = 2026;
export const CHANGE_COUNT = 22;

export function formatAppVersion(changes: number, year: number = APP_YEAR): string {
  if (changes <= 99) {
    return `0.0.${String(changes).padStart(2, '0')}`;
  }

  const minor = Math.floor(changes / 100);
  return `0.${String(minor).padStart(2, '0')}.${year}`;
}

export const APP_VERSION = formatAppVersion(CHANGE_COUNT);
