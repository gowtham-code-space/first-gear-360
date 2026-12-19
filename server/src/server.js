import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDatabase, disconnectDatabase } from './config/prisma.js';

let server;

async function bootstrap() {
  if (env.DB_ENABLED) {
    try {
      await connectDatabase();
    } catch (error) {
      logger.warn(
        { err: error },
        'MySQL is not reachable at startup; continuing so health/ready reports degraded until DB is up'
      );
    }
  } else {
    logger.info('MySQL connection disabled (DB_ENABLED=false)');
  }

  const app = createApp();

  server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, `${env.APP_NAME} listening`);
  });
}

async function shutdown(signal) {
  logger.info({ signal }, 'Graceful shutdown initiated');

  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }

  if (env.DB_ENABLED) {
    await Promise.allSettled([disconnectDatabase()]);
  }
  logger.info('Shutdown complete');
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

bootstrap().catch((error) => {
  logger.fatal({ err: error }, 'Failed to start server');
  process.exit(1);
});
