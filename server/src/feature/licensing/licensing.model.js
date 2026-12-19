import { one, sql } from '../../db/repository.js';
import { ownedLearnerScope } from '../../shared/school/school.model.js';

export const licencesResource = {
  table: 'licence_records',
  search: ['application_reference', 'learner_licence_reference'],
  scope: (actor) => ownedLearnerScope(actor, 'licence.manage'),
};

export const rtoTestsResource = {
  table: 'rto_tests',
  scope: (actor) => sql`AND licence_record_id IN (
    SELECT id FROM licence_records WHERE tenant_id = ${actor.tenantId}
      ${ownedLearnerScope(actor, 'licence.manage')}
  )`,
};

export function findTestEligibility(db, tenantId, licenceId, day) {
  return one(db, sql`SELECT (${day} BETWEEN GREATEST(l.eligible_on,
    DATE_ADD(l.issued_on, INTERVAL s.licence_wait_days DAY)) AND l.expires_on) AS allowed
    FROM licence_records l JOIN school_settings s ON s.tenant_id = l.tenant_id
    WHERE l.tenant_id = ${tenantId} AND l.id = ${licenceId}`);
}
