import { insert, one, requireRow, sql, update } from '../../db/repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { audit, lockTenant } from '../../shared/school/school.model.js';
import { localClock } from '../scheduling/scheduling.service.js';
import { listNotificationCandidates } from './administration.model.js';

async function assignRoles(db, actor, userId, codes) {
  for (const code of codes) {
    const role = await one(db, sql`SELECT id FROM roles WHERE tenant_id = ${actor.tenantId} AND code = ${code}`);
    if (!role) throw ApiError.conflict(`Role ${code} is unavailable in this school`);
    await insert(db, 'user_roles', { tenant_id: actor.tenantId, user_id: userId, role_id: role.id });
  }
}

export async function membershipCreate(db, actor, body) {
  await lockTenant(db, actor.tenantId);
  const { roles, ...profile } = body;
  const userId = await insert(db, 'users', { tenant_id: actor.tenantId, ...profile });
  await assignRoles(db, actor, userId, roles);
  await audit(db, actor, 'users', userId, 'create');
  return { id: userId };
}

export async function membershipUpdate(db, actor, body, userId) {
  await lockTenant(db, actor.tenantId);
  const tenantId = actor.tenantId;
  await requireRow(db, 'users', tenantId, userId, true);
  if (!body.is_active || !body.roles.includes('owner')) {
    const owner = await one(db, sql`SELECT u.id FROM users u JOIN user_roles ur ON ur.tenant_id = u.tenant_id AND ur.user_id = u.id
      JOIN roles r ON r.tenant_id = ur.tenant_id AND r.id = ur.role_id WHERE u.tenant_id = ${tenantId}
      AND u.id <> ${userId} AND u.is_active = TRUE AND r.code = 'owner' LIMIT 1`);
    if (!owner) throw ApiError.conflict('A school must retain an active owner');
  }
  await db.$executeRaw(sql`DELETE FROM user_roles WHERE tenant_id = ${tenantId} AND user_id = ${userId}`);
  await assignRoles(db, actor, userId, body.roles);
  await update(db, 'users', tenantId, userId, { is_active: body.is_active });
  if (!body.is_active) {
    await db.$executeRaw(sql`UPDATE refresh_sessions SET revoked_at = UTC_TIMESTAMP(3)
      WHERE tenant_id = ${tenantId} AND user_id = ${userId} AND revoked_at IS NULL`);
  }
  await audit(db, actor, 'users', userId, 'update');
  return { id: userId, is_active: body.is_active };
}

export async function learnerAccount(db, actor, body, learnerId) {
  await lockTenant(db, actor.tenantId);
  await requireRow(db, 'learners', actor.tenantId, learnerId, true);
  const membership = await one(db, sql`SELECT u.id FROM users u JOIN user_roles ur
    ON ur.tenant_id = u.tenant_id AND ur.user_id = u.id JOIN roles r ON r.tenant_id = ur.tenant_id AND r.id = ur.role_id
    WHERE u.tenant_id = ${actor.tenantId} AND u.id = ${BigInt(body.user_id)} AND u.is_active = TRUE AND r.code = 'learner'`);
  if (!membership) throw ApiError.conflict('An active learner account is required');
  await update(db, 'learners', actor.tenantId, learnerId, { user_id: membership.id });
  await audit(db, actor, 'learners', learnerId, 'update');
  return { id: learnerId };
}

export async function learnerParentGrant(db, actor, body, learnerId) {
  await lockTenant(db, actor.tenantId);
  await requireRow(db, 'learners', actor.tenantId, learnerId);
  const parent = await one(db, sql`SELECT u.id FROM users u JOIN user_roles ur ON ur.tenant_id = u.tenant_id AND ur.user_id = u.id
    JOIN roles r ON r.tenant_id = ur.tenant_id AND r.id = ur.role_id WHERE u.tenant_id = ${actor.tenantId}
    AND u.id = ${BigInt(body.parent_user_id)} AND u.is_active = TRUE AND r.code = 'parent'`);
  if (!parent) throw ApiError.conflict('An active parent account is required');
  const current = await one(db, sql`SELECT id FROM learner_parent_access WHERE tenant_id = ${actor.tenantId}
    AND learner_id = ${learnerId} AND parent_user_id = ${parent.id} FOR UPDATE`);
  if (body.revoked && !current) throw ApiError.notFound('Parent grant not found');
  const data = {
    can_view_progress: !body.revoked && body.can_view_progress, can_view_fees: !body.revoked && body.can_view_fees,
    granted_by: actor.userId, revoked_at: body.revoked ? new Date() : null,
  };
  let grantId = current?.id;
  if (grantId) await update(db, 'learner_parent_access', actor.tenantId, grantId, data);
  else grantId = await insert(db, 'learner_parent_access', {
    tenant_id: actor.tenantId, learner_id: learnerId, parent_user_id: parent.id, ...data,
  });
  await audit(db, actor, 'learner_parent_access', grantId, current ? 'update' : 'create');
  return { id: grantId, revoked: body.revoked };
}

export async function notificationRead(db, actor, _body, notificationId) {
  const item = await requireRow(db, 'notifications', actor.tenantId, notificationId, true);
  if (item.user_id !== actor.userId) throw ApiError.notFound('Notification not found');
  if (!item.read_at) await update(db, 'notifications', actor.tenantId, notificationId, { read_at: new Date() });
  return { id: notificationId, read: true };
}

export async function notificationPreference(db, actor, body) {
  await lockTenant(db, actor.tenantId);
  await db.$executeRaw(sql`INSERT INTO notification_preferences (tenant_id, user_id, category, channel, enabled)
    VALUES (${actor.tenantId}, ${actor.userId}, ${body.category}, ${body.channel}, ${body.enabled})
    ON DUPLICATE KEY UPDATE enabled = VALUES(enabled)`);
  return body;
}

export async function notificationPreview(db, actor) {
  await lockTenant(db, actor.tenantId);
  const t = actor.tenantId;
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 86400000);
  const due = localClock(now, actor.timezone).date;
  const expiry = localClock(new Date(now.getTime() + 7 * 86400000), actor.timezone).date;
  const candidates = await listNotificationCandidates(db, t, actor.userId, now, tomorrow, due, expiry);
  let created = 0;
  for (const candidate of candidates) {
    if (!candidate.user_id) continue;
    const preferences = await db.$queryRaw(sql`SELECT channel, enabled FROM notification_preferences
      WHERE tenant_id = ${t} AND user_id = ${candidate.user_id} AND category = ${candidate.category}`);
    const requested = new Set(['in_app', ...preferences.filter((preference) => preference.enabled).map((preference) => preference.channel)]);
    for (const { channel, enabled } of preferences) if (!enabled) requested.delete(channel);
    for (const channel of requested) {
      const duplicate = await one(db, sql`SELECT id FROM notifications WHERE tenant_id = ${t} AND user_id = ${candidate.user_id}
        AND category = ${candidate.category} AND entity_id = ${candidate.entity_id} AND channel = ${channel}`);
      if (duplicate) continue;
      await insert(db, 'notifications', {
        tenant_id: t, ...candidate, channel, message: candidate.title, status: 'simulated',
      });
      created += 1;
    }
  }
  return { created };
}
