import { verifyDatabaseSchema } from '../../config/prisma.js';
import { logger } from '../../config/logger.js';

export async function checkDatabaseHealth() {
  try {
    await verifyDatabaseSchema();
    return { status: 'up' };
  } catch (error) {
    logger.warn({ err: error }, 'Database health check failed');
    return { status: 'down', error: 'Database connection failed' };
  }
}
