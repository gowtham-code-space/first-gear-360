import { one, sql } from '../../db/repository.js';

export function findProfile(db, userId) {
  return one(db, sql`SELECT i.id, i.tenant_id, i.full_name, s.school_name, s.timezone
    FROM instructors i
    JOIN users u ON u.id=i.user_id AND u.tenant_id=i.tenant_id
    JOIN school_settings s ON s.tenant_id=i.tenant_id
    WHERE i.user_id=${userId} AND i.status='active' AND u.is_active=TRUE
      AND EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id AND r.tenant_id=i.tenant_id
        WHERE ur.user_id=u.id AND ur.tenant_id=i.tenant_id AND r.code='instructor')`);
}

export async function workspace(db, actor) {
  const { tenantId: t, instructorId: i, userId: u } = actor;
  const [lessons, learners, skills, assessments, ratings, feedback, reports, notifications, shifts, leaves] =
    await Promise.all([
      db.$queryRaw(sql`SELECT l.id, l.learner_id, COALESCE(p.full_name,q.full_name) learner_name,
        l.lesson_type, l.starts_at, l.ends_at, l.actual_start_at, l.actual_end_at, l.status,
        l.attendance_status, l.pickup_location, l.notes, l.created_at, l.updated_at, c.name course, l.vehicle_id,
        v.name vehicle, v.vehicle_type, v.status vehicle_status, v.service_due_date
        FROM lessons l
        LEFT JOIN learners p ON p.id=l.learner_id AND p.tenant_id=l.tenant_id
        LEFT JOIN enquiries q ON q.id=l.enquiry_id AND q.tenant_id=l.tenant_id
        LEFT JOIN enrollments e ON e.id=l.enrollment_id AND e.tenant_id=l.tenant_id
        LEFT JOIN courses c ON c.id=e.course_id AND c.tenant_id=l.tenant_id
        LEFT JOIN vehicles v ON v.id=l.vehicle_id AND v.tenant_id=l.tenant_id
        WHERE l.tenant_id=${t} AND l.instructor_id=${i} ORDER BY l.starts_at DESC,l.id DESC`),
      db.$queryRaw(sql`SELECT p.id,p.learner_code,p.full_name,p.phone,p.status,p.created_at FROM learners p
        WHERE p.tenant_id=${t} AND EXISTS (SELECT 1 FROM lessons l
          WHERE l.tenant_id=p.tenant_id AND l.instructor_id=${i} AND l.learner_id=p.id)
        ORDER BY p.full_name,p.id`),
      db.$queryRaw(sql`SELECT id,code,name,is_active FROM skills WHERE tenant_id=${t} ORDER BY id`),
      db.$queryRaw(sql`SELECT a.id,a.lesson_id,a.feedback,a.improvement_areas,a.next_lesson_focus,a.readiness,a.assessed_at,a.updated_at
        FROM lesson_assessments a JOIN lessons l ON l.id=a.lesson_id AND l.tenant_id=a.tenant_id
        WHERE a.tenant_id=${t} AND a.instructor_id=${i} AND l.instructor_id=${i}
        ORDER BY a.assessed_at DESC,a.id DESC`),
      db.$queryRaw(sql`SELECT r.assessment_id,r.skill_id,r.rating FROM skill_ratings r
        JOIN lesson_assessments a ON a.id=r.assessment_id AND a.tenant_id=r.tenant_id
        JOIN lessons l ON l.id=a.lesson_id AND l.tenant_id=a.tenant_id
        WHERE r.tenant_id=${t} AND a.instructor_id=${i} AND l.instructor_id=${i}`),
      db.$queryRaw(sql`SELECT f.id,f.learner_id,p.full_name,f.rating,f.comment,f.status,f.created_at,f.updated_at
        FROM feedback f JOIN learners p ON p.id=f.learner_id AND p.tenant_id=f.tenant_id
        WHERE f.tenant_id=${t} AND f.instructor_id=${i} ORDER BY f.created_at DESC`),
      db.$queryRaw(sql`SELECT b.id,b.issue_description,b.severity,b.status,b.reported_at,b.resolution,b.updated_at,
        EXISTS (SELECT 1 FROM vehicle_documents d JOIN document_files f
          ON f.vehicle_document_id=d.id AND f.tenant_id=d.tenant_id
          WHERE d.tenant_id=b.tenant_id AND d.vehicle_id=b.vehicle_id
            AND d.storage_key=b.image_storage_key AND d.document_type='other') AS has_file,
        v.name vehicle,m.full_name mechanic,
        (SELECT SUM(e.amount) FROM expenses e JOIN maintenance_jobs j ON j.id=e.maintenance_job_id
          AND j.tenant_id=e.tenant_id WHERE j.breakdown_id=b.id AND j.tenant_id=b.tenant_id
          AND e.category='repair' AND e.status='recorded') cost
        FROM breakdowns b JOIN vehicles v ON v.id=b.vehicle_id AND v.tenant_id=b.tenant_id
        LEFT JOIN users m ON m.id=b.assigned_mechanic_id AND m.tenant_id=b.tenant_id
        WHERE b.tenant_id=${t} AND b.reported_by=${u} ORDER BY b.reported_at DESC`),
      db.$queryRaw(sql`SELECT id,message,entity_type,entity_id,created_at,read_at FROM notifications
        WHERE tenant_id=${t} AND user_id=${u} ORDER BY created_at DESC`),
      db.$queryRaw(sql`SELECT weekday,shift_name, TIME_FORMAT(starts_at,'%H:%i') AS start_time,
        TIME_FORMAT(ends_at,'%H:%i') AS end_time, effective_from, effective_until
        FROM instructor_shifts WHERE tenant_id=${t} AND instructor_id=${i} ORDER BY weekday,starts_at`),
      db.$queryRaw(sql`SELECT starts_at,ends_at,status FROM instructor_leaves
        WHERE tenant_id=${t} AND instructor_id=${i} ORDER BY starts_at DESC`),
    ]);
  return { profile: actor.profile, lessons, learners, skills, assessments, ratings,
    feedback, reports, notifications, shifts, leaves };
}

export function assignedLesson(db, actor, id) {
  return one(db, sql`SELECT id,vehicle_id,status,learner_id FROM lessons
    WHERE tenant_id=${actor.tenantId} AND instructor_id=${actor.instructorId} AND id=${id} FOR UPDATE`);
}

export function ownReport(db, actor, id) {
  return one(db, sql`SELECT id,vehicle_id,status FROM breakdowns
    WHERE tenant_id=${actor.tenantId} AND reported_by=${actor.userId} AND id=${id} FOR UPDATE`);
}

export function reportFile(db, actor, id) {
  return one(db, sql`SELECT f.content,f.media_type,f.file_name FROM breakdowns b
    JOIN vehicle_documents d ON d.vehicle_id=b.vehicle_id AND d.tenant_id=b.tenant_id
      AND d.storage_key=b.image_storage_key AND d.document_type='other'
    JOIN document_files f ON f.vehicle_document_id=d.id AND f.tenant_id=b.tenant_id
    WHERE b.id=${id} AND b.tenant_id=${actor.tenantId} AND b.reported_by=${actor.userId}`);
}
