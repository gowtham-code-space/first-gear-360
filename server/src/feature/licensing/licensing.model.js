import { one, sql } from '../../db/repository.js';

export const licencesResource = {
  table: 'licence_records',
  search: ['application_reference', 'learner_licence_reference'],
};

export const rtoTestsResource = { table: 'rto_tests' };

export function findTestEligibility(db, tenantId, licenceId, day) {
  return one(db, sql`SELECT (${day} BETWEEN GREATEST(l.eligible_on,
    DATE_ADD(l.issued_on, INTERVAL s.licence_wait_days DAY)) AND l.expires_on) AS allowed
    FROM licence_records l JOIN school_settings s ON s.tenant_id = l.tenant_id
    WHERE l.tenant_id = ${tenantId} AND l.id = ${licenceId}`);
}
