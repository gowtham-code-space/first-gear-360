import { env } from '../../config/env.js';
import { checkDatabaseHealth } from '../../config/prisma.js';

export const healthService = {
  getLiveness() {
    return {
      status: 'ok',
      service: env.APP_NAME,
      environment: env.NODE_ENV,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  },

  async getReadiness() {
    if (!env.DB_ENABLED) {
      return {
        ready: true,
        service: env.APP_NAME,
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
        checks: {
          database: { status: 'disabled' },
        },
      };
    }

    const database = await checkDatabaseHealth();
    const ready = database.status === 'up';

    return {
      ready,
      service: env.APP_NAME,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      checks: {
        database,
      },
    };
  },
};
