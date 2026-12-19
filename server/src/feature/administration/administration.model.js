import { sql } from '../../db/repository.js';

export const usersResource = {
  table: 'users',
  search: ['full_name', 'email'],
  projection: sql`id, full_name, email, phone, is_active, last_login_at, created_at`,
};

export const rolesResource = { table: 'roles' };

export const userRolesResource = { table: 'user_roles' };

export const permissionsResource = { table: 'permissions' };

export const auditsResource = {
  table: 'audit_logs',
  projection: sql`id, user_id, entity_type, entity_id, operation, created_at`,
};

export const parentAccessResource = { table: 'learner_parent_access' };

const own = (actor) => sql`AND user_id = ${actor.userId}`;

export const notificationsResource = { table: 'notifications', scope: own };

export const notificationPreferencesResource = { table: 'notification_preferences', scope: own };

export function listNotificationCandidates(db, tenantId, userId, now, tomorrow, due, expiry) {
  return db.$queryRaw(sql`
    SELECT l.id AS entity_id, p.user_id, 'lesson' AS entity_type, 'lesson_reminder' AS category,
      'Driving lesson reminder' AS title, l.starts_at AS scheduled_at
    FROM lessons l JOIN learners p ON p.tenant_id = l.tenant_id AND p.id = l.learner_id
    WHERE l.tenant_id = ${tenantId} AND l.status IN ('scheduled','confirmed') AND l.starts_at > ${now} AND l.starts_at <= ${tomorrow}
    UNION ALL
    SELECT i.invoice_id, p.user_id, 'invoice', 'fee_reminder', 'Invoice payment reminder', NULL
    FROM v_invoice_balances i JOIN learners p ON p.tenant_id = i.tenant_id AND p.id = i.learner_id
    WHERE i.tenant_id = ${tenantId} AND i.status = 'issued' AND i.outstanding_amount > 0 AND i.payment_status = 'overdue'
    UNION ALL
    SELECT r.id, p.user_id, 'licence', 'licence_expiry', 'Learner licence expiry reminder', NULL
    FROM licence_records r JOIN learners p ON p.tenant_id = r.tenant_id AND p.id = r.learner_id
    WHERE r.tenant_id = ${tenantId} AND r.expires_on BETWEEN ${due} AND ${expiry} AND r.status <> 'licence_completed'
    UNION ALL
    SELECT d.id, ${userId}, 'vehicle_document', 'vehicle_expiry', 'Vehicle document expiry reminder', NULL
    FROM vehicle_documents d WHERE d.tenant_id = ${tenantId} AND d.expires_on BETWEEN ${due} AND ${expiry}
  `);
}
