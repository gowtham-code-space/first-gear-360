import { insert, one, requireRow, sql, update } from '../../db/repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { audit, lockSchool } from '../../shared/school/school.model.js';
import { bookLesson } from '../scheduling/scheduling.service.js';
import { findUsageOverlap } from './fleet.model.js';

export async function vehicleDocument(db, actor, body, vehicleId) {
  const documentId = await insert(db, 'vehicle_documents', { vehicle_id: vehicleId, ...body });
  await audit(db, actor, 'vehicle_documents', documentId, 'create');
  return { id: documentId };
}

export async function vehicleBreakdown(db, actor, body, vehicleId) {
  await lockSchool(db, actor.tenantId);
  const vehicle = await requireRow(db, 'vehicles', vehicleId, Boolean(actor.tenantId));
  if (actor.tenantId && vehicle.tenant_id !== actor.tenantId) throw ApiError.notFound('Vehicle not found');
  const tenant = actor.tenantId ? { tenant_id: actor.tenantId } : {};
  if (['breakdown', 'inactive'].includes(vehicle.status)) throw ApiError.conflict('Vehicle is already unavailable');
  const now = new Date();
  const breakdownId = await insert(db, 'breakdowns', {
    ...tenant, vehicle_id: vehicleId, reported_by: actor.userId, reported_at: now, ...body,
  });
  const lessons = await db.$queryRaw(sql`SELECT id FROM lessons WHERE vehicle_id = ${vehicleId}
    ${actor.tenantId ? sql`AND tenant_id=${actor.tenantId}` : sql``}
    AND ends_at > ${now} AND status IN ('scheduled','confirmed')`);
  for (const lesson of lessons) {
    await update(db, 'lessons', lesson.id, { status: 'needs_reschedule' });
    await insert(db, 'breakdown_affected_lessons', {
      ...tenant, breakdown_id: breakdownId, lesson_id: lesson.id, resolution_status: 'needs_reschedule',
    });
  }
  await update(db, 'vehicles', vehicleId, { status: 'breakdown' });
  await audit(db, actor, 'breakdowns', breakdownId, 'create');
  return { id: breakdownId, affected_lessons: lessons.map(({ id }) => id) };
}

export async function breakdownLessonReassign(db, actor, body, affectedId) {
  await lockSchool(db);
  const affected = await requireRow(db, 'breakdown_affected_lessons', affectedId);
  const lesson = await requireRow(db, 'lessons', affected.lesson_id, true);
  if (lesson.status !== 'needs_reschedule' || lesson.lesson_type === 'rto') throw ApiError.conflict('Use the applicable lesson rescheduling workflow');
  const replacement = await bookLesson(db, actor, {
    ...body, lesson_type: lesson.lesson_type, enrollment_id: lesson.enrollment_id, enquiry_id: lesson.enquiry_id,
    instructor_id: body.instructor_id ?? lesson.instructor_id, starts_at: body.starts_at ?? lesson.starts_at,
    ends_at: body.ends_at ?? (body.starts_at ? undefined : lesson.ends_at),
  }, lesson.id);
  await update(db, 'lessons', lesson.id, { status: 'rescheduled' });
  await update(db, 'breakdown_affected_lessons', affectedId, {
    replacement_vehicle_id: body.vehicle_id, replacement_lesson_id: replacement.id,
    resolution_status: 'reassigned', resolved_at: new Date(),
  });
  return replacement;
}

export async function breakdownResolve(db, actor, body, breakdownId) {
  await lockSchool(db);
  const breakdown = await requireRow(db, 'breakdowns', breakdownId);
  if (['resolved', 'cancelled'].includes(breakdown.status)) throw ApiError.conflict('Breakdown is already closed');
  const repair = await one(db, sql`SELECT id FROM maintenance_jobs WHERE vehicle_id = ${breakdown.vehicle_id} AND status = 'in_progress'`);
  if (repair) throw ApiError.conflict('Complete vehicle maintenance before resolving the breakdown');
  await update(db, 'breakdowns', breakdownId, { ...body, status: 'resolved', resolved_at: new Date() });
  await update(db, 'vehicles', breakdown.vehicle_id, { status: 'available' });
  await audit(db, actor, 'breakdowns', breakdownId, 'update');
  return { id: breakdownId, status: 'resolved' };
}

export async function maintenanceCreate(db, actor, body, vehicleId) {
  await lockSchool(db);
  await requireRow(db, 'vehicles', vehicleId);
  if (body.breakdown_id) {
    const breakdown = await requireRow(db, 'breakdowns', BigInt(body.breakdown_id));
    if (breakdown.vehicle_id !== vehicleId) throw ApiError.conflict('Breakdown belongs to another vehicle');
  }
  if (body.scheduled_at) {
    const clash = await one(db, sql`SELECT id FROM lessons WHERE vehicle_id = ${vehicleId}
      AND starts_at <= ${body.scheduled_at} AND ends_at > ${body.scheduled_at}
      AND status IN ('scheduled','confirmed','in_progress')`);
    if (clash) throw ApiError.conflict('Vehicle is booked at the maintenance time');
  }
  const jobId = await insert(db, 'maintenance_jobs', {
    vehicle_id: vehicleId, ...body, status: body.scheduled_at ? 'scheduled' : 'pending',
  });
  await audit(db, actor, 'maintenance_jobs', jobId, 'create');
  return { id: jobId };
}

export async function maintenanceStatus(db, actor, body, jobId) {
  await lockSchool(db);
  const job = await requireRow(db, 'maintenance_jobs', jobId);
  const vehicle = await requireRow(db, 'vehicles', job.vehicle_id);
  const now = new Date();
  let data = { status: body.status };
  if (body.status === 'in_progress' && ['pending', 'scheduled'].includes(job.status)) {
    const conflicts = await one(db, sql`SELECT id FROM lessons WHERE vehicle_id = ${vehicle.id}
      AND ends_at > ${now} AND status IN ('scheduled','confirmed','in_progress')`);
    if (conflicts || vehicle.status === 'under_maintenance') throw ApiError.conflict('Resolve assigned lessons and current maintenance first');
    data.started_at = now;
    if (vehicle.status !== 'breakdown') await update(db, 'vehicles', vehicle.id, { status: 'under_maintenance' });
  } else if (body.status === 'completed' && job.status === 'in_progress') {
    data = { ...body, completed_at: now };
    await update(db, 'vehicles', vehicle.id, {
      status: vehicle.status === 'breakdown' ? 'breakdown' : 'available',
      service_due_date: body.next_service_date ?? vehicle.service_due_date,
      service_due_odometer_km: body.next_service_odometer_km ?? vehicle.service_due_odometer_km?.toString() ?? null,
    });
  } else if (!(body.status === 'cancelled' && ['pending', 'scheduled'].includes(job.status))) {
    throw ApiError.conflict('Invalid maintenance transition');
  }
  await update(db, 'maintenance_jobs', jobId, data);
  await audit(db, actor, 'maintenance_jobs', jobId, 'update');
  return { id: jobId, status: body.status };
}

export async function vehicleUsage(db, actor, body, vehicleId) {
  await lockSchool(db);
  const vehicle = await requireRow(db, 'vehicles', vehicleId);
  const lesson = body.lesson_id && await requireRow(db, 'lessons', BigInt(body.lesson_id));
  if (lesson && lesson.vehicle_id !== vehicleId) throw ApiError.conflict('Lesson is linked to another vehicle');
  if (body.ends_at > new Date()) throw ApiError.conflict('Usage history must describe a completed trip');
  const overlap = await findUsageOverlap(db, vehicleId, body.starts_at, body.ends_at);
  if (overlap) throw ApiError.conflict('Usage overlaps an existing trip');
  const usageId = await insert(db, 'vehicle_usage', {
    vehicle_id: vehicleId, instructor_id: lesson?.instructor_id ?? null,
    learner_id: lesson?.learner_id ?? null, ...body,
  });
  if (body.end_odometer_km && Number(body.end_odometer_km) > Number(vehicle.odometer_km)) {
    await update(db, 'vehicles', vehicleId, { odometer_km: body.end_odometer_km });
  }
  return { id: usageId };
}

export async function trafficFineReview(db, actor, body, fineId) {
  const record = await requireRow(db, 'traffic_fines', fineId, true);
  const usage = body.vehicle_usage_id && await requireRow(db, 'vehicle_usage', BigInt(body.vehicle_usage_id));
  if (usage && (usage.vehicle_id !== record.vehicle_id || record.violation_at < usage.starts_at ||
      (usage.ends_at && record.violation_at >= usage.ends_at))) throw ApiError.conflict('Usage does not match the violation');
  if (body.responsibility_status === 'confirmed' && !usage?.driver_confirmed) {
    throw ApiError.conflict('Confirmed responsibility requires a usage record with a verified driver');
  }
  await update(db, 'traffic_fines', fineId, { ...body, reviewed_by: actor.userId });
  await audit(db, actor, 'traffic_fines', fineId, 'update');
  return { id: fineId };
}
