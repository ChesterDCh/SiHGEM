import { createApp } from './app';
import { env } from './config/env';
import { prisma } from './lib/prisma';
import { startBackupScheduler } from './services/backup.service';

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log('');
  console.log('  ███████╗██╗  ██╗ ██████╗ ███████╗███╗   ███╗');
  console.log('  ██╔════╝██║  ██║██╔════╝ ██╔════╝████╗ ████║');
  console.log('  ███████╗███████║██║  ███╗█████╗  ██╔████╔██║');
  console.log('  ╚════██║██╔══██║██║   ██║██╔══╝  ██║╚██╔╝██║');
  console.log('  ███████║██║  ██║╚██████╔╝███████╗██║ ╚═╝ ██║');
  console.log('  ╚══════╝╚═╝  ╚═╝ ╚═════╝ ╚══════╝╚═╝     ╚═╝');
  console.log('');
  console.log(`  SiHGEM API escuchando en http://localhost:${env.PORT}`);
  console.log(`  Documentación Swagger: http://localhost:${env.PORT}/api/docs`);
  console.log('');
  startBackupScheduler();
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
