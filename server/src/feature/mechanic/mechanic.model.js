import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { empty, one, sql } from '../../db/repository.js';

const INSTRUCTOR_REPORTER_SQL = sql`
  (
    EXISTS (
      SELECT 1
      FROM user_roles ur
      JOIN roles r ON r.id = ur.role_id
      WHERE ur.user_id = b.reported_by AND r.code = 'instructor'
    )
    OR EXISTS (
      SELECT 1
      FROM instructors inst
      WHERE inst.user_id = b.reported_by
    )
  )
`;

const ELIGIBLE_BREAKDOWN_EXISTS_SQL = sql`
  EXISTS (
    SELECT 1
    FROM breakdowns b
    WHERE b.vehicle_id = v.id
      AND b.status IN ('reported', 'assigned', 'in_repair')
      AND ${INSTRUCTOR_REPORTER_SQL}
  )
`;

const SORT_COLUMNS = Object.freeze({
  name: Prisma.raw('v.name'),
  status: Prisma.raw('v.status'),
  service_due_date: Prisma.raw('v.service_due_date'),
  reported_at: Prisma.raw('latest_b.reported_at'),
});

export async function getDashboardMetrics(db = prisma) {
  const [counts] = await db.$queryRaw(sql`
    SELECT
      COUNT(DISTINCT CASE WHEN v.status = 'breakdown' AND ${ELIGIBLE_BREAKDOWN_EXISTS_SQL} THEN v.id END) AS reported_breakdowns,
      COUNT(DISTINCT CASE WHEN v.status = 'under_maintenance' AND ${ELIGIBLE_BREAKDOWN_EXISTS_SQL} THEN v.id END) AS under_maintenance
    FROM vehicles v
  `);

  const [jobCounts] = await db.$queryRaw(sql`
    SELECT
      COUNT(CASE WHEN mj.status IN ('pending', 'scheduled') THEN 1 END) AS pending_repairs,
      COUNT(CASE WHEN mj.status = 'in_progress' THEN 1 END) AS ongoing_repairs,
      COUNT(CASE WHEN mj.status = 'completed' THEN 1 END) AS completed_repairs
    FROM maintenance_jobs mj
    JOIN breakdowns b ON b.id = mj.breakdown_id AND b.vehicle_id = mj.vehicle_id
    WHERE ${INSTRUCTOR_REPORTER_SQL}
  `);

  const [costRow] = await db.$queryRaw(sql`
    SELECT COALESCE(SUM(e.amount), 0) AS total_repair_cost
    FROM expenses e
    JOIN maintenance_jobs mj ON mj.id = e.maintenance_job_id AND mj.vehicle_id = e.vehicle_id
    JOIN breakdowns b ON b.id = mj.breakdown_id AND b.vehicle_id = mj.vehicle_id
    WHERE e.status = 'recorded'
      AND e.category = 'repair'
      AND ${INSTRUCTOR_REPORTER_SQL}
  `);

  const reportedVehicles = await findEligibleVehicles(db, {
    sort: 'reported_at',
    order: 'desc',
    page: 1,
    limit: 5,
  });

  const recentReports = await db.$queryRaw(sql`
    SELECT
      b.id,
      b.vehicle_id,
      v.name AS vehicle_name,
      v.registration_number,
      b.issue_description,
      b.severity,
      b.status,
      b.reported_at,
      b.resolved_at,
      u.full_name AS reporter_name,
      mj.id AS maintenance_job_id,
      mj.status AS maintenance_status,
      COALESCE(exp.amount, 0) AS repair_cost
    FROM breakdowns b
    JOIN vehicles v ON v.id = b.vehicle_id
    LEFT JOIN users u ON u.id = b.reported_by
    LEFT JOIN maintenance_jobs mj
      ON mj.breakdown_id = b.id
      AND mj.vehicle_id = b.vehicle_id
    LEFT JOIN expenses exp
      ON exp.maintenance_job_id = mj.id
      AND exp.vehicle_id = mj.vehicle_id
      AND exp.status = 'recorded'
    WHERE ${INSTRUCTOR_REPORTER_SQL}
    ORDER BY b.reported_at DESC, b.id DESC
    LIMIT 10
  `);

  return {
    summary: {
      reported_breakdowns: Number(counts?.reported_breakdowns || 0),
      under_maintenance: Number(counts?.under_maintenance || 0),
      pending_repairs: Number(jobCounts?.pending_repairs || 0),
      ongoing_repairs: Number(jobCounts?.ongoing_repairs || 0),
      completed_repairs: Number(jobCounts?.completed_repairs || 0),
      total_repair_cost: Number(costRow?.total_repair_cost || 0).toFixed(2),
    },
    reported_vehicles: reportedVehicles.items,
    recent_reports: recentReports,
  };
}

export async function findEligibleVehicles(
  db = prisma,
  { q, status, sort = 'reported_at', order = 'desc', page = 1, limit = 12 } = {},
) {
  const statusFilter = status
    ? sql`AND v.status = ${status}`
    : sql`AND v.status IN ('breakdown', 'under_maintenance')`;

  const term = q ? q.replace(/[!%_]/g, '!$&') : '';
  const searchFilter = term
    ? sql`AND (
        v.name LIKE ${'%' + term + '%'} ESCAPE '!'
        OR v.registration_number LIKE ${'%' + term + '%'} ESCAPE '!'
        OR v.vehicle_code LIKE ${'%' + term + '%'} ESCAPE '!'
        OR latest_b.issue_description LIKE ${'%' + term + '%'} ESCAPE '!'
      )`
    : empty;

  const sortCol = SORT_COLUMNS[sort] || SORT_COLUMNS.reported_at;
  const sortDir = order === 'asc' ? Prisma.raw('ASC') : Prisma.raw('DESC');
  const offset = (page - 1) * limit;

  const [countRow] = await db.$queryRaw(sql`
    SELECT COUNT(*) AS total
    FROM vehicles v
    JOIN (
      SELECT b1.*
      FROM breakdowns b1
      WHERE b1.status IN ('reported', 'assigned', 'in_repair')
        AND b1.id = (
          SELECT b2.id
          FROM breakdowns b2
          WHERE b2.vehicle_id = b1.vehicle_id
            AND b2.status IN ('reported', 'assigned', 'in_repair')
            AND (
              EXISTS (
                SELECT 1
                FROM user_roles ur
                JOIN roles r ON r.id = ur.role_id
                WHERE ur.user_id = b2.reported_by AND r.code = 'instructor'
              )
              OR EXISTS (
                SELECT 1
                FROM instructors inst
                WHERE inst.user_id = b2.reported_by
              )
            )
          ORDER BY b2.reported_at DESC, b2.id DESC
          LIMIT 1
        )
    ) latest_b ON latest_b.vehicle_id = v.id
    WHERE 1 = 1
      ${statusFilter}
      ${searchFilter}
  `);

  const rows = await db.$queryRaw(sql`
    SELECT
      v.id,
      v.vehicle_code,
      v.name,
      v.registration_number,
      v.vehicle_type,
      v.manufacturer,
      v.model,
      v.dual_control,
      v.odometer_km,
      v.service_due_date,
      v.service_due_odometer_km,
      v.status,
      latest_b.id AS breakdown_id,
      latest_b.issue_description,
      latest_b.severity,
      latest_b.status AS breakdown_status,
      latest_b.reported_at,
      latest_b.reported_by,
      reporter.full_name AS reporter_name,
      mj.id AS maintenance_job_id,
      mj.job_type,
      mj.description AS maintenance_description,
      mj.status AS maintenance_status,
      mj.started_at,
      mj.completed_at,
      COALESCE(exp.amount, 0) AS repair_cost
    FROM vehicles v
    JOIN (
      SELECT b1.*
      FROM breakdowns b1
      WHERE b1.status IN ('reported', 'assigned', 'in_repair')
        AND b1.id = (
          SELECT b2.id
          FROM breakdowns b2
          WHERE b2.vehicle_id = b1.vehicle_id
            AND b2.status IN ('reported', 'assigned', 'in_repair')
            AND (
              EXISTS (
                SELECT 1
                FROM user_roles ur
                JOIN roles r ON r.id = ur.role_id
                WHERE ur.user_id = b2.reported_by AND r.code = 'instructor'
              )
              OR EXISTS (
                SELECT 1
                FROM instructors inst
                WHERE inst.user_id = b2.reported_by
              )
            )
          ORDER BY b2.reported_at DESC, b2.id DESC
          LIMIT 1
        )
    ) latest_b ON latest_b.vehicle_id = v.id
    LEFT JOIN users reporter ON reporter.id = latest_b.reported_by
    LEFT JOIN maintenance_jobs mj
      ON mj.breakdown_id = latest_b.id
      AND mj.vehicle_id = v.id
      AND mj.status <> 'cancelled'
    LEFT JOIN expenses exp
      ON exp.maintenance_job_id = mj.id
      AND exp.vehicle_id = v.id
      AND exp.status = 'recorded'
    WHERE 1 = 1
      ${statusFilter}
      ${searchFilter}
    ORDER BY ${sortCol} ${sortDir}, v.id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);

  const total = Number(countRow?.total || 0);
  return {
    items: rows,
    pagination: {
      page,
      limit,
      total,
      total_pages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function findEligibleVehicleById(db = prisma, vehicleId, lock = false) {
  return one(
    db,
    sql`
      SELECT
        v.id,
        v.vehicle_code,
        v.name,
        v.registration_number,
        v.vehicle_type,
        v.manufacturer,
        v.model,
        v.dual_control,
        v.odometer_km,
        v.service_due_date,
        v.service_due_odometer_km,
        v.status,
        v.updated_at,
        b.id AS breakdown_id,
        b.issue_description,
        b.severity,
        b.status AS breakdown_status,
        b.reported_at,
        b.reported_by,
        reporter.full_name AS reporter_name
      FROM vehicles v
      JOIN breakdowns b ON b.vehicle_id = v.id
      LEFT JOIN users reporter ON reporter.id = b.reported_by
      WHERE v.id = ${vehicleId}
        AND v.status IN ('breakdown', 'under_maintenance')
        AND b.id = (
          SELECT b2.id
          FROM breakdowns b2
          WHERE b2.vehicle_id = v.id
            AND b2.status IN ('reported', 'assigned', 'in_repair')
            AND (
              EXISTS (
                SELECT 1
                FROM user_roles ur
                JOIN roles r ON r.id = ur.role_id
                WHERE ur.user_id = b2.reported_by AND r.code = 'instructor'
              )
              OR EXISTS (
                SELECT 1
                FROM instructors inst
                WHERE inst.user_id = b2.reported_by
              )
            )
          ORDER BY b2.reported_at DESC, b2.id DESC
          LIMIT 1
        )
      ${lock ? sql`FOR UPDATE` : empty}
    `,
  );
}

export async function findVehicleMaintenanceDetail(db = prisma, vehicleId) {
  const job = await one(
    db,
    sql`
      SELECT
        mj.*,
        exp.id AS expense_id,
        COALESCE(exp.amount, 0) AS repair_cost,
        exp.expense_date,
        exp.description AS expense_description
      FROM maintenance_jobs mj
      LEFT JOIN expenses exp
        ON exp.maintenance_job_id = mj.id
        AND exp.vehicle_id = mj.vehicle_id
        AND exp.status = 'recorded'
      WHERE mj.vehicle_id = ${vehicleId}
        AND mj.status <> 'cancelled'
      ORDER BY mj.created_at DESC, mj.id DESC
      LIMIT 1
    `,
  );

  const lessonSlot = await one(
    db,
    sql`
      SELECT
        l.id AS lesson_id,
        l.starts_at,
        l.ends_at,
        l.status AS lesson_status,
        inst.full_name AS instructor_name,
        lrn.full_name AS learner_name
      FROM lessons l
      LEFT JOIN instructors inst ON inst.id = l.instructor_id
      LEFT JOIN learners lrn ON lrn.id = l.learner_id
      WHERE l.vehicle_id = ${vehicleId}
        AND l.status IN ('scheduled', 'confirmed', 'in_progress', 'needs_reschedule', 'rescheduled', 'completed')
      ORDER BY l.starts_at DESC, l.id DESC
      LIMIT 1
    `,
  );

  return { job: job || null, lessonSlot: lessonSlot || null };
}

export async function findActiveJobForBreakdown(db, vehicleId, breakdownId, lock = false) {
  return one(
    db,
    sql`
      SELECT *
      FROM maintenance_jobs
      WHERE vehicle_id = ${vehicleId}
        AND (breakdown_id = ${breakdownId} OR breakdown_id IS NULL)
        AND status IN ('pending', 'scheduled', 'in_progress')
      ORDER BY (breakdown_id = ${breakdownId}) DESC, created_at DESC, id DESC
      LIMIT 1
      ${lock ? sql`FOR UPDATE` : empty}
    `,
  );
}

export async function findMaintenanceJobById(db = prisma, jobId, lock = false) {
  return one(
    db,
    sql`
      SELECT *
      FROM maintenance_jobs
      WHERE id = ${jobId}
      ${lock ? sql`FOR UPDATE` : empty}
    `,
  );
}

export async function findLinkedRepairExpense(db, jobId, vehicleId, lock = false) {
  return one(
    db,
    sql`
      SELECT *
      FROM expenses
      WHERE maintenance_job_id = ${jobId}
        AND vehicle_id = ${vehicleId}
        AND status = 'recorded'
      ORDER BY id DESC
      LIMIT 1
      ${lock ? sql`FOR UPDATE` : empty}
    `,
  );
}

export async function writeActivityLog(db, { userId, action, entityType, entityId, description, metadata = null, ipAddress = null }) {
  return db.$executeRaw(sql`
    INSERT INTO activity_logs (user_id, action, module, entity_type, entity_id, description, metadata, ip_address)
    VALUES (${userId}, ${action}, 'Vehicles', ${entityType}, ${entityId}, ${description}, ${metadata ? JSON.stringify(metadata) : null}, ${ipAddress})
  `);
}

export async function writeAuditLog(db, { userId, entityType, entityId, operation, oldValues = null, newValues = null, reason = null }) {
  return db.$executeRaw(sql`
    INSERT INTO audit_logs (user_id, entity_type, entity_id, operation, old_values, new_values, reason)
    VALUES (
      ${userId},
      ${entityType},
      ${entityId},
      ${operation},
      ${oldValues ? JSON.stringify(oldValues) : null},
      ${newValues ? JSON.stringify(newValues) : null},
      ${reason}
    )
  `);
}

export async function writeSystemLog({ userId = null, level = 'error', source = 'mechanic', message, stackTrace = null, requestId = null, metadata = null }) {
  try {
    await prisma.$executeRaw(sql`
      INSERT INTO system_logs (user_id, level, source, message, stack_trace, request_id, metadata)
      VALUES (
        ${userId},
        ${level},
        ${source},
        ${String(message).slice(0, 2000)},
        ${stackTrace ? String(stackTrace).slice(0, 4000) : null},
        ${requestId},
        ${metadata ? JSON.stringify(metadata) : null}
      )
    `);
  } catch {
    // Never let logging failures mask application errors
  }
}

export async function createNotificationIfAbsent(db, { userId, category, title, message, entityType, entityId }) {
  if (!userId) return;
  const existing = await one(
    db,
    sql`
      SELECT id
      FROM notifications
      WHERE user_id = ${userId}
        AND category = ${category}
        AND entity_type = ${entityType}
        AND entity_id = ${entityId}
        AND title = ${title}
        AND read_at IS NULL
      LIMIT 1
    `,
  );
  if (existing) return;
  await db.$executeRaw(sql`
    INSERT INTO notifications (user_id, category, channel, title, message, entity_type, entity_id, status, sent_at)
    VALUES (${userId}, ${category}, 'in_app', ${title}, ${message}, ${entityType}, ${entityId}, 'sent', UTC_TIMESTAMP(3))
  `);
}
