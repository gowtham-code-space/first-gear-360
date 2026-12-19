import { insert, one, requireRow, sql, update } from '../../db/repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { audit, lockSchool } from '../../shared/school/school.model.js';
import { localClock } from '../scheduling/scheduling.service.js';
import { findGoogleAccountByEmail, findUserRoles } from '../auth/auth.model.js';
import { listNotificationCandidates } from './administration.model.js';

async function assignRoles(db, userId, codes) {
  for (const code of codes) {
    const role = await one(db, sql`SELECT id FROM roles WHERE code = ${code}`);
    if (!role) throw ApiError.conflict(`Role ${code} is unavailable in this school`);
    await insert(db, 'user_roles', { user_id: userId, role_id: role.id });
  }
}

export async function membershipCreate(db, actor, body) {
  await lockSchool(db);
  const { roles, ...profile } = body;
  if (await findGoogleAccountByEmail(db, profile.email)) throw ApiError.conflict('Email is already registered');
  const userId = await insert(db, 'users', profile);
  await assignRoles(db, userId, roles);
  await audit(db, actor, 'users', userId, 'create');
  return { id: userId };
}

export async function membershipUpdate(db, actor, body, userId) {
  await lockSchool(db);

  await requireRow(db, 'users', userId, true);
  if (body.roles.includes('owner') && !(await findUserRoles(db, userId)).includes('owner')) {
    throw ApiError.forbidden('Owner access requires owner signup');
  }
  if (!body.is_active || !body.roles.includes('owner')) {
    const owner = await one(db, sql`SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id = u.id
      JOIN roles r ON r.id = ur.role_id WHERE u.id <> ${userId} AND u.is_active = TRUE AND r.code = 'owner' LIMIT 1`);
    if (!owner) throw ApiError.conflict('A school must retain an active owner');
  }
  await db.$executeRaw(sql`DELETE FROM user_roles WHERE user_id = ${userId}`);
  await assignRoles(db, userId, body.roles);
  await update(db, 'users', userId, { is_active: body.is_active });
  if (!body.is_active) {
    await db.$executeRaw(sql`UPDATE refresh_sessions SET revoked_at = UTC_TIMESTAMP(3)
      WHERE user_id = ${userId} AND revoked_at IS NULL`);
  }
  await audit(db, actor, 'users', userId, 'update');
  return { id: userId, is_active: body.is_active };
}

export async function learnerAccount(db, actor, body, learnerId) {
  await lockSchool(db);
  await requireRow(db, 'learners', learnerId, true);
  const membership = await one(db, sql`SELECT u.id FROM users u JOIN user_roles ur
    ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
    WHERE u.id = ${BigInt(body.user_id)} AND u.is_active = TRUE AND r.code = 'learner'`);
  if (!membership) throw ApiError.conflict('An active learner account is required');
  await update(db, 'learners', learnerId, { user_id: membership.id });
  await audit(db, actor, 'learners', learnerId, 'update');
  return { id: learnerId };
}

export async function notificationRead(db, actor, _body, notificationId) {
  const item = await requireRow(db, 'notifications', notificationId, true);
  if (item.user_id !== actor.userId) throw ApiError.notFound('Notification not found');
  if (!item.read_at) await update(db, 'notifications', notificationId, { read_at: new Date() });
  return { id: notificationId, read: true };
}

export async function notificationPreference(db, actor, body) {
  await lockSchool(db);
  await db.$executeRaw(sql`INSERT INTO notification_preferences (user_id, category, channel, enabled)
    VALUES (${actor.userId}, ${body.category}, ${body.channel}, ${body.enabled})
    ON DUPLICATE KEY UPDATE enabled = VALUES(enabled)`);
  return body;
}

export async function notificationPreview(db, actor) {
  await lockSchool(db);

  const now = new Date();
  const tomorrow = new Date(now.getTime() + 86400000);
  const due = localClock(now, actor.timezone).date;
  const expiry = localClock(new Date(now.getTime() + 7 * 86400000), actor.timezone).date;
  const candidates = await listNotificationCandidates(db, actor.userId, now, tomorrow, due, expiry);
  let created = 0;
  for (const candidate of candidates) {
    if (!candidate.user_id) continue;
    const preferences = await db.$queryRaw(sql`SELECT channel, enabled FROM notification_preferences
      WHERE user_id = ${candidate.user_id} AND category = ${candidate.category}`);
    const requested = new Set(['in_app', ...preferences.filter((preference) => preference.enabled).map((preference) => preference.channel)]);
    for (const { channel, enabled } of preferences) if (!enabled) requested.delete(channel);
    for (const channel of requested) {
      const duplicate = await one(db, sql`SELECT id FROM notifications WHERE user_id = ${candidate.user_id}
        AND category = ${candidate.category} AND entity_id = ${candidate.entity_id} AND channel = ${channel}`);
      if (duplicate) continue;
      await insert(db, 'notifications', {
        ...candidate, channel, message: candidate.title, status: 'simulated',
      });
      created += 1;
    }
  }
  return { created };
}
