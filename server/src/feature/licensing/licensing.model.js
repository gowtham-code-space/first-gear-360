import { one, sql } from '../../db/repository.js';
import { ownedLearnerScope } from '../../shared/school/school.model.js';

export const licencesResource = {
  table: 'licence_records',
  search: ['application_reference', 'learner_licence_reference'],
  scope: (actor) => ownedLearnerScope(actor, 'licence.manage'),
};

export const rtoTestsResource = {
  table: 'rto_tests',
  projection: sql`rto_tests.*,
    (SELECT i.full_name FROM lessons l JOIN instructors i ON l.instructor_id = i.id WHERE l.id = rto_tests.lesson_id) AS instructor_name,
    (SELECT v.name FROM lessons l JOIN vehicles v ON l.vehicle_id = v.id WHERE l.id = rto_tests.lesson_id) AS vehicle_name`,
  scope: (actor) => sql`AND licence_record_id IN (
    SELECT id FROM licence_records WHERE TRUE
      ${ownedLearnerScope(actor, 'licence.manage')}
  )`,
};

export function findTestEligibility(db, licenceId, day) {
  return one(db, sql`SELECT (${day} BETWEEN GREATEST(l.eligible_on,
    DATE_ADD(l.issued_on, INTERVAL s.licence_wait_days DAY)) AND l.expires_on) AS allowed
    FROM licence_records l JOIN school_settings s ON s.id = 1
    WHERE l.id = ${licenceId}`);
}
