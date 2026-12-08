import { registerAs } from '@nestjs/config';

export interface AppConfig {
  nodeEnv: string;
  port: number;
  apiPrefix: string;
  corsOrigins: string[];
  throttleTtlMs: number;
  throttleLimit: number;
  uploadDir: string;
  maxFileSizeBytes: number;
}

export default registerAs('app', (): AppConfig => {
  const rawCors = process.env.CORS_ORIGIN ?? 'http://localhost:3000';
  const corsOrigins = rawCors
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  return {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    port: parseInt(process.env.PORT ?? '5000', 10),
    apiPrefix: process.env.API_PREFIX ?? 'api/v1',
    corsOrigins,
    throttleTtlMs: parseInt(process.env.THROTTLE_TTL_MS ?? '60000', 10),
    throttleLimit: parseInt(process.env.THROTTLE_LIMIT ?? '100', 10),
    uploadDir: process.env.UPLOAD_DIR ?? './uploads',
    maxFileSizeBytes: parseInt(process.env.MAX_FILE_SIZE_BYTES ?? '5242880', 10),
  };
});
