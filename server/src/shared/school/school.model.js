import { prisma } from '../../config/prisma.js';
import { empty, identifier, join, one, sql } from '../../db/repository.js';

export async function listRows({ table, projection = sql`*`, search = [], scope = empty }, tenantId, query) {
  const term = query.q?.replace(/[!%_]/g, '!$&');
  const filters = term && search.length
    ? sql`AND (${join(search.map((column) => sql`${identifier(column)} LIKE ${'%' + term + '%'} ESCAPE '!'`), ' OR ')})`
    : empty;
  const rows = await prisma.$queryRaw(sql`SELECT ${projection} FROM ${identifier(table)}
    WHERE tenant_id = ${tenantId} ${scope} ${filters}
    ${query.after ? sql`AND id > ${BigInt(query.after)}` : empty}
    ORDER BY id LIMIT ${query.limit + 1}`);
  const items = rows.slice(0, query.limit);
  return { items, nextAfter: rows.length > query.limit ? String(items.at(-1).id) : null };
}

export function audit(db, actor, table, id, operation) {
  return db.$executeRaw(sql`INSERT INTO audit_logs (tenant_id, user_id, entity_type, entity_id, operation)
    VALUES (${actor.tenantId}, ${actor.userId}, ${table}, ${id}, ${operation})`);
}

export async function lockTenant(db, tenantId) {
  await one(db, sql`SELECT id FROM tenants WHERE id = ${tenantId} AND is_active = TRUE FOR UPDATE`);
}

export function ownedLearnerScope(actor, staffPermission, learnerColumn = 'learner_id') {
  if (actor.permissions.has(staffPermission)) return empty;
  return sql`AND ${identifier(learnerColumn)} IN (
    SELECT l.id FROM learners l WHERE l.tenant_id = ${actor.tenantId}
      AND l.user_id = ${actor.userId} AND l.status = 'active'
  )`;
}

export function learnerScope(actor, permission, grantColumn) {
  if (actor.permissions.has(permission)) return sql``;
  const progress = grantColumn === 'can_view_progress';
  const granted = progress ? sql`a.can_view_progress` : sql`a.can_view_fees`;
  return sql`AND learner_id IN (
    SELECT l.id FROM learners l WHERE l.tenant_id = ${actor.tenantId}
      AND (l.user_id = ${actor.userId} OR EXISTS (
        SELECT 1 FROM learner_parent_access a WHERE a.tenant_id = l.tenant_id AND a.learner_id = l.id
          AND a.parent_user_id = ${actor.userId} AND a.revoked_at IS NULL AND ${granted} = TRUE
      ))
  )`;
}
