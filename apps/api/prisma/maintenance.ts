import { prisma } from '../src/lib/prisma';
import {
  getMaintenanceStatus,
  hardFormatData,
  softResetData,
} from '../src/services/maintenance.service';

const MODELS = [
  'user',
  'role',
  'permission',
  'customer',
  'product',
  'warehouse',
  'invoice',
  'journalEntry',
  'auditLog',
] as const;

async function showStatus() {
  const status = await getMaintenanceStatus();
  console.log('Estado de mantenimiento:');
  console.log(`  Inicio del ciclo:  ${status.cycleStartedAt.toISOString()}`);
  console.log(`  Último reset:      ${status.lastResetAt?.toISOString() ?? 'nunca'}`);
  console.log(`  Último formateo:   ${status.lastFormatAt?.toISOString() ?? 'nunca'}`);
  console.log(`  Próximo reset:     ${status.nextResetAt.toISOString()}`);
  console.log(`  Próximo formateo:  ${status.nextFormatAt.toISOString()}`);
  console.log('');
  for (const model of MODELS) {
    const count = await (prisma[model] as { count: () => Promise<number> }).count();
    console.log(`  ${model.padEnd(16)} ${count}`);
  }
}

const main = async () => {
  const mode = (process.argv[2] ?? 'status').toLowerCase();
  const now = new Date();

  if (mode === 'status') {
    await showStatus();
  } else if (mode === 'reset' || mode === 'clean') {
    await softResetData();
    await prisma.maintenanceState.upsert({
      where: { id: 'main' },
      create: { id: 'main', lastResetAt: now },
      update: { lastResetAt: now },
    });
    console.log('Datos de actividad restablecidos. Usuarios, catálogos y configuración intactos.');
  } else if (mode === 'format') {
    await hardFormatData();
    await prisma.maintenanceState.upsert({
      where: { id: 'main' },
      create: { id: 'main', cycleStartedAt: now, lastResetAt: now, lastFormatAt: now },
      update: { cycleStartedAt: now, lastResetAt: now, lastFormatAt: now },
    });
    console.log('Sitio formateado. Se conservaron usuarios, credenciales y configuración base.');
  } else {
    console.error('Uso: tsx prisma/maintenance.ts [status|reset|format]');
    process.exitCode = 1;
  }

  await prisma.$disconnect();
};

main().catch(async (error) => {
  console.error(error);
  await prisma.$disconnect();
  process.exit(1);
});
