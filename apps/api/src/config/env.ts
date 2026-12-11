import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, 'DATABASE_URL es obligatoria'),
  PORT: z.coerce.number().default(4000),
  // 0.0.0.0 permite recibir conexiones desde cualquier interfaz/IP.
  HOST: z.string().default('0.0.0.0'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  // Mantenimiento automático de datos.
  MAINTENANCE_ENABLED: z
    .string()
    .default('true')
    .transform((value) => value !== 'false' && value !== '0'),
  MAINTENANCE_RESET_MONTHS: z.coerce.number().min(1).default(2),
  MAINTENANCE_FORMAT_DAYS: z.coerce.number().min(30).default(366),
  JWT_SECRET: z.string().min(16, 'JWT_SECRET debe tener al menos 16 caracteres'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  BCRYPT_ROUNDS: z.coerce.number().min(4).max(15).default(10),
});

export const env = envSchema.parse(process.env);
