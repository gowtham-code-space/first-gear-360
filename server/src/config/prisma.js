import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '@prisma/client';
import { env } from './env.js';
import { logger } from './logger.js';

const globalForPrisma = globalThis;

function buildMySqlAdapterConfig(databaseUrl) {
  const parsed = new URL(databaseUrl);
  return {
    host: parsed.hostname || 'localhost',
    port: parsed.port ? Number(parsed.port) : 3306,
    user: decodeURIComponent(parsed.username || ''),
    password: decodeURIComponent(parsed.password || ''),
    database: parsed.pathname ? parsed.pathname.replace(/^\//, '') : '',
    connectionLimit: 5,
    connectTimeout: 2000,
  };
}

const adapter =
  globalForPrisma.__prismaMariaDbAdapter ||
  new PrismaMariaDb(buildMySqlAdapterConfig(env.DATABASE_URL));

export const prisma =
  globalForPrisma.__prismaClient ||
  new PrismaClient({
    adapter,
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (env.NODE_ENV !== 'production') {
  globalForPrisma.__prismaMariaDbAdapter = adapter;
  globalForPrisma.__prismaClient = prisma;
}

export async function connectDatabase() {
  await prisma.$queryRaw`SELECT 1`;
  logger.info('MySQL connection verified');
}

export async function checkDatabaseHealth() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return { status: 'up' };
  } catch (error) {
    logger.warn({ err: error }, 'Database health check failed');
    return {
      status: 'down',
      error: error?.meta?.driverAdapterError?.cause?.originalMessage || 'Database connection failed',
    };
  }
}

export async function disconnectDatabase() {
  await prisma.$disconnect();
}
