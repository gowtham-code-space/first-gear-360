import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '@prisma/client';
import { env } from './env.js';
import { logger } from './logger.js';
import { databaseOptions } from './database.js';

const globalForPrisma = globalThis;

const adapter =
  globalForPrisma.__prismaMariaDbAdapter ||
  new PrismaMariaDb(databaseOptions());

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
  await verifyDatabaseSchema();
  logger.info('MySQL connection verified');
}

export async function verifyDatabaseSchema() {
  await prisma.$queryRaw`SELECT t.id FROM tenants t
    LEFT JOIN command_receipts c ON c.tenant_id = t.id
    LEFT JOIN refresh_sessions s ON s.tenant_id = t.id
    LEFT JOIN oauth_identities o ON o.tenant_id = t.id
    LIMIT 1`;
}

export async function disconnectDatabase() {
  await prisma.$disconnect();
}
