import dotenv from 'dotenv';

dotenv.config();
dotenv.config({ path: '.env.local' });

const splitOrigins = (value?: string) =>
  (value ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

export const env = {
  PORT: Number(process.env.PORT ?? 4000),
  JWT_SECRET: process.env.JWT_SECRET ?? 'dev-secret-key',
  DATABASE_URL: process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/resqnet?schema=public',
  CLIENT_URL: process.env.CLIENT_URL ?? 'http://localhost:3000',
  CORS_ORIGINS: splitOrigins(process.env.CORS_ORIGINS),
  UPLOAD_DIR: process.env.UPLOAD_DIR ?? './uploads',
  RATE_LIMIT_WINDOW_MS: Number(process.env.RATE_LIMIT_WINDOW_MS ?? 60000),
  RATE_LIMIT_MAX_REQUESTS: Number(process.env.RATE_LIMIT_MAX_REQUESTS ?? 120),
  AI_PROVIDER: process.env.AI_PROVIDER ?? 'demo',
  AI_API_KEY: process.env.AI_API_KEY ?? '',
  AI_SERVICE_URL: process.env.AI_SERVICE_URL ?? 'http://localhost:8000',
  EXPO_ACCESS_TOKEN: process.env.EXPO_ACCESS_TOKEN ?? '',
};

export const allowedOrigins = Array.from(
  new Set([env.CLIENT_URL, 'http://localhost:3000', 'http://localhost:8081', 'http://localhost:19006', ...env.CORS_ORIGINS]),
);
