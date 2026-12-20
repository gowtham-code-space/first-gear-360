import { randomUUID } from 'node:crypto';
import { prisma } from '../../config/prisma.js';
import { insert, join, one, sql, update } from '../../db/repository.js';
import { audit } from '../../shared/school/school.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { validateDocumentType } from '../documents/documents.service.js';
import { vehicleBreakdown } from '../fleet/fleet.service.js';
import { lessonStatus } from '../scheduling/scheduling.service.js';
import * as model from './instructor.model.js';

export async function instructorContext(membership, db = prisma) {
  if (!membership.roles.has('instructor') || !membership.permissions.has('learning.record')) {
    throw ApiError.forbidden('Instructor access required');
  }
  const profile = await model.findProfile(db, membership.userId);
  if (!profile) throw ApiError.forbidden('Ask the school to link your account to an active instructor profile.');
  return { ...membership, instructorId: profile.id, tenantId: profile.tenant_id, profile };
}

async function lessonFor(db, actor, id) {
  const lesson = await model.assignedLesson(db, actor, id);
  if (!lesson) throw ApiError.notFound('Assigned lesson not found');
  return lesson;
}

export async function recordLesson(db, actor, body, lessonId) {
  await lessonFor(db, actor, lessonId);
  const result = body.action
    ? await lessonStatus(db, actor, { action: body.action }, lessonId)
    : { id: lessonId };
  if (body.notes !== undefined) {
    await update(db, 'lessons', lessonId, { notes: body.notes });
    if (!body.action) await audit(db, actor, 'lessons', lessonId, 'update');
  }
  return result;
}

export async function assess(db, actor, body, lessonId) {
  const lesson = await lessonFor(db, actor, lessonId);
  if (lesson.status !== 'completed' || !lesson.learner_id) {
    throw ApiError.conflict('Select a completed lesson with a learner.');
  }
  const { tenantId, instructorId } = actor;
  const { ratings, readiness, feedback = null, improvement_areas = null, next_lesson_focus = null } = body;
  const details = { readiness, feedback, improvement_areas, next_lesson_focus };
  const skills = await db.$queryRaw(sql`SELECT id FROM skills WHERE tenant_id=${tenantId} AND is_active=TRUE`);
  const ids = new Set(ratings.map((r) => r.skill_id));
  if (ids.size !== ratings.length || skills.length !== ids.size || skills.some((s) => !ids.has(String(s.id)))) {
    throw ApiError.conflict('Rate each active skill once.');
  }
  const existing = await one(db, sql`SELECT id,instructor_id FROM lesson_assessments
    WHERE tenant_id=${tenantId} AND lesson_id=${lessonId} FOR UPDATE`);
  if (existing && existing.instructor_id !== instructorId) throw ApiError.forbidden();
  const id = existing?.id ?? await insert(db, 'lesson_assessments', {
    tenant_id: tenantId, lesson_id: lessonId, instructor_id: instructorId, ...details,
  });
  if (existing) await update(db, 'lesson_assessments', id, details);
  const values = ratings.map((r) => sql`(${tenantId},${id},${BigInt(r.skill_id)},${r.rating})`);
  await db.$executeRaw(sql`INSERT INTO skill_ratings (tenant_id,assessment_id,skill_id,rating)
    VALUES ${join(values)} ON DUPLICATE KEY UPDATE rating=VALUES(rating)`);
  await audit(db, actor, 'lesson_assessments', id, existing ? 'update' : 'create');
  return { id };
}

export async function reportBreakdown(db, actor, body, lessonId) {
  const lesson = await lessonFor(db, actor, lessonId);
  if (!lesson.vehicle_id || ['cancelled', 'rescheduled', 'late_cancelled', 'no_show'].includes(lesson.status)) {
    throw ApiError.conflict('Choose an assigned lesson with a vehicle.');
  }
  const { id } = await vehicleBreakdown(db, actor, body, lesson.vehicle_id);
  // A breakdown can affect other instructors. Only return the reporter's own record.
  return { id };
}

async function editableReport(db, actor, id) {
  const report = await model.ownReport(db, actor, id);
  if (!report) throw ApiError.notFound('Report not found');
  if (['resolved', 'cancelled'].includes(report.status)) throw ApiError.conflict('Report is closed.');
  return report;
}

export async function editReport(db, actor, body, id) {
  await editableReport(db, actor, id);
  await update(db, 'breakdowns', id, body);
  await audit(db, actor, 'breakdowns', id, 'update');
  return { id };
}

export async function attachReportFile(db, actor, id, fileName, mediaType, bytes) {
  const report = await editableReport(db, actor, id);
  validateDocumentType(mediaType, fileName, bytes);
  const key = 'private/' + randomUUID();
  const documentId = await insert(db, 'vehicle_documents', {
    tenant_id: actor.tenantId, vehicle_id: report.vehicle_id, document_type: 'other', storage_key: key,
  });
  await insert(db, 'document_files', {
    tenant_id: actor.tenantId, vehicle_document_id: documentId,
    file_name: fileName, media_type: mediaType, content: bytes,
  });
  await update(db, 'breakdowns', id, { image_storage_key: key });
  await audit(db, actor, 'vehicle_documents', documentId, 'create');
  return { id };
}
