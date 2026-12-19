import { readFileSync } from 'node:fs';
import { env } from './env.js';

export function databaseOptions() {
  const url = new URL(env.DATABASE_URL);
  const ssl = env.DATABASE_TLS || env.DATABASE_CA_PATH || url.searchParams.get('sslaccept') === 'strict';
  return {
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
    timezone: '+00:00',
    connectionLimit: 5,
    connectTimeout: 10000,
    ...(ssl && {
      ssl: {
        rejectUnauthorized: true,
        servername: url.hostname,
        ...(env.DATABASE_CA_PATH && { ca: readFileSync(env.DATABASE_CA_PATH) }),
      },
    }),
  };
}
