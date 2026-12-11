import { prisma } from '../lib/prisma';
import { env } from '../config/env';

const DAY_MS = 24 * 60 * 60 * 1000;

const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);

const addMonths = (date: Date, months: number) => {
  const next = new Date(date);
  next.setMonth(next.getMonth() + months);
  return next;
};

export interface MaintenanceStateView {
  id: string;
  cycleStartedAt: Date;
  lastResetAt: Date | null;
  lastFormatAt: Date | null;
  nextResetAt: Date;
  nextFormatAt: Date;
  resetMonths: number;
  formatDays: number;
}

export const getMaintenanceState = async () =>
  prisma.maintenanceState.upsert({
    where: { id: 'main' },
    create: { id: 'main' },
    update: {},
  });

export const getMaintenanceStatus = async (): Promise<MaintenanceStateView> => {
  const state = await getMaintenanceState();
  return {
    id: state.id,
    cycleStartedAt: state.cycleStartedAt,
    lastResetAt: state.lastResetAt,
    lastFormatAt: state.lastFormatAt,
    nextResetAt: addMonths(state.lastResetAt ?? state.cycleStartedAt, env.MAINTENANCE_RESET_MONTHS),
    nextFormatAt: addDays(state.cycleStartedAt, env.MAINTENANCE_FORMAT_DAYS),
    resetMonths: env.MAINTENANCE_RESET_MONTHS,
    formatDays: env.MAINTENANCE_FORMAT_DAYS,
  };
};

/**
 * Restablecimiento periódico: borra toda la actividad (documentos, asientos,
 * movimientos, nóminas, notificaciones y auditoría) y deja intactos usuarios,
 * catálogos y configuración.
 */
export async function softResetData(): Promise<void> {
  await prisma.$transaction([
    prisma.tripSheet.deleteMany(),
    prisma.energyConsumption.deleteMany(),
    prisma.productionCost.deleteMany(),
    prisma.costDistributionLine.deleteMany(),
    prisma.costDistribution.deleteMany(),
    prisma.budgetLine.deleteMany(),
    prisma.budget.deleteMany(),
    prisma.payrollItem.deleteMany(),
    prisma.payrollPeriod.deleteMany(),
    prisma.assetDepreciation.deleteMany(),
    prisma.fixedAsset.deleteMany(),
    prisma.loanInstallment.deleteMany(),
    prisma.loan.deleteMany(),
    prisma.payment.deleteMany(),
    prisma.receipt.deleteMany(),
    prisma.creditNote.deleteMany(),
    prisma.invoiceLine.deleteMany(),
    prisma.invoice.deleteMany(),
    prisma.inventoryMovement.deleteMany(),
    prisma.inventoryLot.deleteMany(),
    prisma.inventoryStock.deleteMany(),
    prisma.journalLine.deleteMany(),
    prisma.journalEntry.deleteMany(),
    prisma.auditLog.deleteMany(),
    prisma.sequence.updateMany({ data: { value: 0 } }),
    prisma.bankAccount.updateMany({ data: { currentBalance: 0 } }),
    prisma.user.updateMany({ data: { lastLoginAt: null } }),
    prisma.employee.updateMany({
      data: {
        pendingApproval: false,
        pendingDeletion: false,
        pendingDeletionAt: null,
        pendingDeletionById: null,
        pendingRole: null,
      },
    }),
  ]);
  await prisma.$executeRawUnsafe(
    'UPDATE "bank_accounts" SET "currentBalance" = "openingBalance"',
  );
}

/**
 * Formateo anual (año y un día): además de la actividad, elimina los datos
 * maestros operativos. Conserva usuarios/credenciales, roles, permisos,
 * entidad, ejercicio fiscal, catálogo de cuentas y configuración base.
 */
export async function hardFormatData(): Promise<void> {
  await softResetData();
  await prisma.$transaction([
    prisma.customer.deleteMany(),
    prisma.product.deleteMany(),
    prisma.warehouse.deleteMany(),
    prisma.bankAccount.deleteMany(),
    prisma.employee.deleteMany(),
    prisma.energyEquipment.deleteMany(),
    prisma.vehicle.deleteMany(),
  ]);
}

const applyDueMaintenance = async (): Promise<string | null> => {
  if (!env.MAINTENANCE_ENABLED) return null;

  const state = await getMaintenanceState();
  const now = new Date();
  const formatAt = addDays(state.cycleStartedAt, env.MAINTENANCE_FORMAT_DAYS);

  if (now >= formatAt) {
    await hardFormatData();
    await prisma.maintenanceState.update({
      where: { id: 'main' },
      data: { cycleStartedAt: now, lastResetAt: now, lastFormatAt: now },
    });
    return 'format';
  }

  const resetAt = addMonths(
    state.lastResetAt ?? state.cycleStartedAt,
    env.MAINTENANCE_RESET_MONTHS,
  );
  if (now >= resetAt) {
    await softResetData();
    await prisma.maintenanceState.update({
      where: { id: 'main' },
      data: { lastResetAt: now },
    });
    return 'reset';
  }

  return null;
};

export function startMaintenanceScheduler(): void {
  if (!env.MAINTENANCE_ENABLED) {
    console.log('  Mantenimiento automático: desactivado.');
    return;
  }

  const tick = () => {
    applyDueMaintenance()
      .then((action) => {
        if (action === 'reset') console.log('[mantenimiento] Datos restablecidos automáticamente.');
        if (action === 'format') console.log('[mantenimiento] Sitio formateado automáticamente.');
      })
      .catch((error) => {
        console.error('[mantenimiento] Error:', error instanceof Error ? error.message : error);
      });
  };

  tick();
  const timer = setInterval(tick, 6 * 60 * 60 * 1000);
  timer.unref();
  console.log(
    `  Mantenimiento automático: cada ${env.MAINTENANCE_RESET_MONTHS} meses; formateo a los ${env.MAINTENANCE_FORMAT_DAYS} días.`,
  );
}
