import { createApp } from './app';
import { env } from './config/env';
import { prisma } from './lib/prisma';
import { startBackupScheduler } from './services/backup.service';
import { startMaintenanceScheduler } from './services/maintenance.service';
import os from 'os';

const app = createApp();

const server = app.listen(env.PORT, env.HOST, () => {
  console.log('');
  console.log('  ███████╗██╗  ██╗ ██████╗ ███████╗███╗   ███╗');
  console.log('  ██╔════╝██║  ██║██╔════╝ ██╔════╝████╗ ████║');
  console.log('  ███████╗███████║██║  ███╗█████╗  ██╔████╔██║');
  console.log('  ╚════██║██╔══██║██║   ██║██╔══╝  ██║╚██╔╝██║');
  console.log('  ███████║██║  ██║╚██████╔╝███████╗██║ ╚═╝ ██║');
  console.log('  ╚══════╝╚═╝  ╚═╝ ╚═════╝ ╚══════╝╚═╝     ╚═╝');
  console.log('');
  console.log(`  SiHGEM API escuchando en http://localhost:${env.PORT} (host ${env.HOST})`);
  console.log(`  Documentación Swagger: http://localhost:${env.PORT}/api/docs`);
  if (env.HOST === '0.0.0.0') {
    const addresses = Object.values(os.networkInterfaces())
      .flat()
      .filter((item) => item && item.family === 'IPv4' && !item.internal)
      .map((item) => item!.address);
    for (const address of addresses) {
      console.log(`  Acceso desde la red local: http://${address}:${env.PORT}`);
    }
  }
  console.log('');
  startBackupScheduler();
  startMaintenanceScheduler();
});

const shutdown = async (signal: string) => {
  console.log(`\nRecibida señal ${signal}. Cerrando SiHGEM API...`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

process.on('unhandledRejection', (reason) => {
  console.error('Promesa rechazada no controlada:', reason);
});
