import 'dotenv/config';
import { prisma, disconnectDatabase } from '../src/config/prisma.js';
import { insert, one, sql, transaction, update } from '../src/db/repository.js';
import { lockSchool } from '../src/shared/school/school.model.js';

async function seedMechanicData() {
  const mechanicRow = await one(
    prisma,
    sql`
      SELECT u.id, u.full_name, u.email
      FROM users u
      JOIN user_roles ur ON ur.user_id = u.id
      JOIN roles r ON r.id = ur.role_id
      WHERE r.code = 'fleet_manager' AND u.is_active = TRUE
      ORDER BY u.id ASC
      LIMIT 1
    `,
  );
  if (!mechanicRow) {
    throw new Error('No active fleet_manager (Mechanic) user found in database');
  }

  const instructorRow = await one(
    prisma,
    sql`
      SELECT u.id, u.full_name
      FROM users u
      JOIN user_roles ur ON ur.user_id = u.id
      JOIN roles r ON r.id = ur.role_id
      WHERE r.code = 'instructor' AND u.is_active = TRUE
      ORDER BY u.id ASC
      LIMIT 1
    `,
  );
  if (!instructorRow) {
    throw new Error('No active instructor user found in database');
  }

  const seedSpecs = [
    {
      vehicleCode: 'CAR-12',
      vehicleStatus: 'under_maintenance',
      issue: 'Brake inspection and pad replacement',
      severity: 'high',
      breakdownStatus: 'in_repair',
      jobType: 'repair',
      jobStatus: 'in_progress',
      repairCost: '850.00',
    },
    {
      vehicleCode: 'CAR-07',
      vehicleStatus: 'breakdown',
      issue: 'Engine warning light and stalling during morning slot',
      severity: 'critical',
      breakdownStatus: 'reported',
      jobType: 'repair',
      jobStatus: 'pending',
      repairCost: null,
    },
  ];

  const seeded = [];

  await transaction(async (db) => {
    await lockSchool(db);
    const now = new Date();
    const today = now.toISOString().slice(0, 10);

    for (const spec of seedSpecs) {
      const vehicle = await one(
        db,
        sql`SELECT id, name, registration_number, status FROM vehicles WHERE vehicle_code = ${spec.vehicleCode} FOR UPDATE`,
      );
      if (!vehicle) continue;

      const existingBreakdown = await one(
        db,
        sql`
          SELECT id
          FROM breakdowns
          WHERE vehicle_id = ${vehicle.id}
            AND status IN ('reported', 'assigned', 'in_repair')
          LIMIT 1
        `,
      );
      if (existingBreakdown) {
        seeded.push({ vehicle: vehicle.name, status: 'already_present', breakdown_id: String(existingBreakdown.id) });
        continue;
      }

      const breakdownId = await insert(db, 'breakdowns', {
        vehicle_id: vehicle.id,
        reported_by: instructorRow.id,
        assigned_mechanic_id: spec.breakdownStatus === 'in_repair' ? mechanicRow.id : null,
        reported_at: now,
        issue_description: spec.issue,
        severity: spec.severity,
        status: spec.breakdownStatus,
      });

      const jobId = await insert(db, 'maintenance_jobs', {
        vehicle_id: vehicle.id,
        breakdown_id: breakdownId,
        assigned_mechanic_id: spec.jobStatus === 'in_progress' ? mechanicRow.id : null,
        job_type: spec.jobType,
        description: spec.issue,
        status: spec.jobStatus,
        ...(spec.jobStatus === 'in_progress' ? { started_at: now } : {}),
      });

      if (spec.repairCost && Number(spec.repairCost) > 0) {
        await insert(db, 'expenses', {
          vehicle_id: vehicle.id,
          maintenance_job_id: jobId,
          recorded_by: mechanicRow.id,
          category: 'repair',
          description: `Repair for ${vehicle.name} (${vehicle.registration_number})`,
          amount: spec.repairCost,
          expense_date: today,
          status: 'recorded',
        });
      }

      await update(db, 'vehicles', vehicle.id, { status: spec.vehicleStatus });
      seeded.push({
        vehicle: vehicle.name,
        status: 'seeded',
        breakdown_id: String(breakdownId),
        maintenance_job_id: String(jobId),
      });
    }
  });

  console.log(JSON.stringify({
    mechanic_user_id: String(mechanicRow.id),
    instructor_user_id: String(instructorRow.id),
    results: seeded,
  }, null, 2));
}

try {
  await seedMechanicData();
} finally {
  await disconnectDatabase();
}
