import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { ApiError } from '../utils/ApiError.js';

export const { sql, join, empty } = Prisma;

// Identifiers originate in repository and route declarations, never request parameters.
export function identifier(name) {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error('Invalid database identifier');
  return Prisma.raw('`' + name + '`');
}

export async function one(db, statement) {
  const [row] = await db.$queryRaw(statement);
  return row;
}

export async function requireRow(db, table, tenantId, id, lock = false) {
  const row = await one(db, sql`SELECT * FROM ${identifier(table)}
    WHERE tenant_id = ${tenantId} AND id = ${id} ${lock ? sql`FOR UPDATE` : empty}`);
  if (!row) throw ApiError.notFound('Record not found');
  return row;
}

export async function insert(db, table, data) {
  const keys = Object.keys(data);
  await db.$executeRaw(sql`INSERT INTO ${identifier(table)} (${join(keys.map(identifier))})
    VALUES (${join(keys.map((key) => data[key]))})`);
  const { id } = await one(db, sql`SELECT LAST_INSERT_ID() AS id`);
  return id;
}

export function update(db, table, tenantId, id, data) {
  const assignments = Object.entries(data).map(([key, value]) => sql`${identifier(key)} = ${value}`);
  return db.$executeRaw(sql`UPDATE ${identifier(table)} SET ${join(assignments)}
    WHERE tenant_id = ${tenantId} AND id = ${id}`);
}

export async function transaction(task) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await prisma.$transaction(task, {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
        maxWait: 5000,
        timeout: 15000,
      });
    } catch (error) {
      const driverCode = Number(error.meta?.code ?? error.meta?.driverAdapterError?.cause?.originalCode);
      if (attempt >= 2 || (error.code !== 'P2034' && ![1205, 1213, 9007].includes(driverCode))) throw error;
    }
  }
}
