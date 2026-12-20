import { ApiError } from '../../utils/ApiError.js';
import { prisma } from '../../config/prisma.js';
import { empty, identifier, join, one, sql } from '../../db/repository.js';

export async function listRows({ table, projection = sql`*`, search = [], scope = empty }, query, db = prisma) {
  const term = query.q?.replace(/[!%_]/g, '!$&');
  const filters = term && search.length
    ? sql`AND (${join(search.map((column) => sql`${identifier(column)} LIKE ${'%' + term + '%'} ESCAPE '!'`), ' OR ')})`
    : empty;
  const rows = await db.$queryRaw(sql`SELECT ${projection} FROM ${identifier(table)}
    WHERE TRUE ${scope} ${filters}
    ${query.after ? sql`AND id > ${BigInt(query.after)}` : empty}
    ORDER BY id LIMIT ${query.limit + 1}`);
  const items = rows.slice(0, query.limit);
  return { items, nextAfter: rows.length > query.limit ? String(items.at(-1).id) : null };
}

export function audit(db, actor, table, id, operation) {
  if (actor.tenantId) {
    return db.$executeRaw(sql`INSERT INTO audit_logs (tenant_id,user_id,entity_type,entity_id,operation)
      VALUES (${actor.tenantId},${actor.userId},${table},${id},${operation})`);
  }
  return db.$executeRaw(sql`INSERT INTO audit_logs (user_id, entity_type, entity_id, operation)
    VALUES (${actor.userId}, ${table}, ${id}, ${operation})`);
}

export async function lockSchool(db, tenantId) {
  const scope = tenantId ? sql`tenant_id = ${tenantId}` : sql`id = 1`;
  const school = await one(db, sql`SELECT id FROM school_settings WHERE ${scope} FOR UPDATE`);
  if (!school) throw new ApiError(503, 'School settings are unavailable');
}

export function ownedLearnerScope(actor, staffPermission, learnerColumn = 'learner_id') {
  if (staffPermission && actor.permissions.has(staffPermission)) return empty;
  return sql`AND ${identifier(learnerColumn)} IN (
    SELECT l.id FROM learners l WHERE l.user_id = ${actor.userId} AND l.status = 'active'
  )`;
}
