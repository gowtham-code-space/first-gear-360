import { randomUUID } from 'node:crypto';
import { requireRow } from '../../db/repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { listRecords } from '../../shared/school/school.service.js';
import { lockSchool } from '../../shared/school/school.model.js';
import { invoiceCreate, invoiceStatus } from '../finance/finance.service.js';
import { findOwnedEnrollment } from '../scheduling/scheduling.model.js';
import { localClock } from '../scheduling/scheduling.service.js';
import { getLearnerPolicy, searchResources } from './learner.model.js';

export async function searchLearnerRecords(actor, q, db) {
  const matches = await Promise.all(searchResources.map(async (resource) => {
    const { items } = await listRecords(resource, actor, { q, limit: 3 }, db);
    return items.map((item) => ({ ...item, module: resource.module }));
  }));
  return matches.flat();
}

export async function readLearnerPolicy(db) {
  const settings = await getLearnerPolicy(db);
  if (!settings) throw new ApiError(503, 'School settings are unavailable');
  return settings;
}

export async function requestExtraLesson(db, actor, _body, enrollmentId) {
  await lockSchool(db);
  if (!await findOwnedEnrollment(db, actor, enrollmentId)) throw ApiError.notFound('Enrolment not found');
  const enrollment = await requireRow(db, 'enrollments', enrollmentId, true);
  const course = await requireRow(db, 'courses', enrollment.course_id);
  if (enrollment.status !== 'active' || course.pricing_model !== 'package') {
    throw ApiError.conflict('Extra lessons require an active package enrolment');
  }
  const settings = await readLearnerPolicy(db);
  if (!Number(settings.default_extra_lesson_price)) {
    throw ApiError.conflict('Ask the school to arrange an extra lesson');
  }
  const invoice = await invoiceCreate(db, actor, {
    learner_id: String(enrollment.learner_id),
    enrollment_id: String(enrollmentId),
    invoice_number: `EXTRA-${randomUUID()}`,
    invoice_type: 'extra_lesson',
    issued_on: localClock(new Date(), actor.timezone).date,
    lines: [{ description: 'Extra driving lesson', charge_type: 'extra_lesson',
      unit_price: String(settings.default_extra_lesson_price), quantity: 1 }],
    installments: [],
  });
  await invoiceStatus(db, actor, { status: 'issued' }, invoice.id);
  return { ...invoice, status: 'issued' };
}
