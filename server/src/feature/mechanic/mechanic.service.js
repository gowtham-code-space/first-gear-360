import { prisma } from '../../config/prisma.js';
import { insert, one, sql, transaction, update } from '../../db/repository.js';
import { lockSchool } from '../../shared/school/school.model.js';
import { ApiError } from '../../utils/ApiError.js';
import {
  createNotificationIfAbsent,
  findActiveJobForBreakdown,
  findEligibleVehicleById,
  findEligibleVehicles,
  findLinkedRepairExpense,
  findMaintenanceJobById,
  findVehicleMaintenanceDetail,
  getDashboardMetrics,
  writeActivityLog,
  writeAuditLog,
} from './mechanic.model.js';

const FRONTEND_STATUS = Object.freeze({
  available: 'Available',
  assigned: 'Assigned',
  under_maintenance: 'Under Maintenance',
  breakdown: 'Breakdown',
  inactive: 'Inactive',
});

function toDecimalString(value) {
  if (value === null || value === undefined) return '0.00';
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(2) : '0.00';
}

function serializeVehicleRow(row) {
  if (!row) return null;
  return {
    id: String(row.id),
    vehicle_code: row.vehicle_code,
    name: row.name,
    registration_number: row.registration_number,
    vehicle_type: row.vehicle_type,
    manufacturer: row.manufacturer,
    model: row.model,
    dual_control: Boolean(row.dual_control),
    odometer_km: row.odometer_km != null ? String(row.odometer_km) : '0.0',
    service_due_date: row.service_due_date
      ? new Date(row.service_due_date).toISOString().slice(0, 10)
      : null,
    service_due_odometer_km:
      row.service_due_odometer_km != null
        ? String(row.service_due_odometer_km)
        : null,
    status: row.status,
    status_label: FRONTEND_STATUS[row.status] || row.status,
    repair_cost: toDecimalString(row.repair_cost),
    repairCost: Number(toDecimalString(row.repair_cost)),
    latest_report: row.breakdown_id
      ? {
          id: String(row.breakdown_id),
          issue_description: row.issue_description,
          severity: row.severity,
          status: row.breakdown_status,
          reported_at: row.reported_at,
          reported_by: row.reported_by ? String(row.reported_by) : null,
          reporter_name: row.reporter_name || null,
        }
      : null,
    maintenance_job: row.maintenance_job_id
      ? {
          id: String(row.maintenance_job_id),
          job_type: row.job_type,
          description: row.maintenance_description,
          status: row.maintenance_status,
          started_at: row.started_at || null,
          completed_at: row.completed_at || null,
          repair_cost: toDecimalString(row.repair_cost),
        }
      : null,
  };
}

async function upsertLinkedRepairExpense(db, { jobId, vehicleId, amountStr, description, userId }) {
  const numericAmount = Number(amountStr);
  const existing = await findLinkedRepairExpense(db, jobId, vehicleId, true);
  const today = new Date().toISOString().slice(0, 10);

  if (numericAmount <= 0) {
    if (existing) {
      await update(db, 'expenses', existing.id, { status: 'voided' });
    }
    return null;
  }

  if (existing) {
    await update(db, 'expenses', existing.id, {
      amount: amountStr,
      ...(description ? { description: description.slice(0, 255) } : {}),
    });
    return existing.id;
  }

  return insert(db, 'expenses', {
    vehicle_id: vehicleId,
    maintenance_job_id: jobId,
    recorded_by: userId,
    category: 'repair',
    description: (description || 'Vehicle repair cost').slice(0, 255),
    amount: amountStr,
    expense_date: today,
    status: 'recorded',
  });
}

async function ensureActiveJob(db, actor, vehicle) {
  let job = await findActiveJobForBreakdown(db, vehicle.id, vehicle.breakdown_id, true);
  if (!job) {
    const jobId = await insert(db, 'maintenance_jobs', {
      vehicle_id: vehicle.id,
      breakdown_id: vehicle.breakdown_id,
      assigned_mechanic_id: actor.userId,
      job_type: 'repair',
      description: vehicle.issue_description || 'Instructor-reported repair',
      status: vehicle.status === 'under_maintenance' ? 'in_progress' : 'pending',
      ...(vehicle.status === 'under_maintenance' ? { started_at: new Date() } : {}),
    });
    job = await findMaintenanceJobById(db, jobId, true);
  }
  return job;
}

export async function getDashboard() {
  const data = await getDashboardMetrics(prisma);
  return {
    summary: data.summary,
    reported_vehicles: data.reported_vehicles.map(serializeVehicleRow),
    recent_reports: data.recent_reports.map((r) => ({
      id: String(r.id),
      vehicle_id: String(r.vehicle_id),
      vehicle_name: r.vehicle_name,
      registration_number: r.registration_number,
      issue_description: r.issue_description,
      severity: r.severity,
      status: r.status,
      reported_at: r.reported_at,
      resolved_at: r.resolved_at,
      reporter_name: r.reporter_name || null,
      maintenance_job_id: r.maintenance_job_id ? String(r.maintenance_job_id) : null,
      maintenance_status: r.maintenance_status || null,
      repair_cost: toDecimalString(r.repair_cost),
    })),
  };
}

export async function listVehicles(query) {
  const result = await findEligibleVehicles(prisma, query);
  return {
    items: result.items.map(serializeVehicleRow),
    pagination: result.pagination,
  };
}

export async function getVehicleDetail(vehicleId) {
  const vehicle = await findEligibleVehicleById(prisma, vehicleId);
  if (!vehicle) {
    const exists = await one(prisma, sql`SELECT id FROM vehicles WHERE id = ${vehicleId}`);
    if (!exists) throw ApiError.notFound('Vehicle not found');
    throw ApiError.forbidden('Vehicle is not an eligible instructor-reported repair vehicle');
  }
  const { job, lessonSlot } = await findVehicleMaintenanceDetail(prisma, vehicleId);
  const base = serializeVehicleRow({
    ...vehicle,
    maintenance_job_id: job?.id || null,
    job_type: job?.job_type || null,
    maintenance_description: job?.description || null,
    maintenance_status: job?.status || null,
    started_at: job?.started_at || null,
    completed_at: job?.completed_at || null,
    repair_cost: job?.repair_cost ?? 0,
  });
  return {
    ...base,
    lesson_slot: lessonSlot
      ? {
          lesson_id: String(lessonSlot.lesson_id),
          starts_at: lessonSlot.starts_at,
          ends_at: lessonSlot.ends_at,
          status: lessonSlot.lesson_status,
          instructor_name: lessonSlot.instructor_name || null,
          learner_name: lessonSlot.learner_name || null,
        }
      : null,
  };
}

export async function getVehicleMaintenance(vehicleId) {
  const detail = await getVehicleDetail(vehicleId);
  return {
    vehicle_id: detail.id,
    vehicle_name: detail.name,
    registration_number: detail.registration_number,
    vehicle_status: detail.status,
    instructor_report: detail.latest_report,
    maintenance_job: detail.maintenance_job,
    repair_cost: detail.repair_cost,
    lesson_slot: detail.lesson_slot,
  };
}

export async function updateVehicleRepair(actor, vehicleId, body, meta = {}) {
  const costInput = body.repairCost ?? body.repair_cost;
  const targetStatus = body.status;

  await transaction(async (db) => {
    await lockSchool(db);
    const vehicle = await findEligibleVehicleById(db, vehicleId, true);
    if (!vehicle) {
      const exists = await one(db, sql`SELECT id FROM vehicles WHERE id = ${vehicleId}`);
      if (!exists) throw ApiError.notFound('Vehicle not found');
      throw ApiError.forbidden('Only eligible instructor-reported vehicles can be repaired');
    }

    const job = await ensureActiveJob(db, actor, vehicle);
    const existingExpense = await findLinkedRepairExpense(db, job.id, vehicle.id, true);
    const oldValues = {
      vehicle_status: vehicle.status,
      maintenance_status: job.status,
      breakdown_status: vehicle.breakdown_status,
      repair_cost: existingExpense ? toDecimalString(existingExpense.amount) : '0.00',
    };

    const now = new Date();
    let expenseId = existingExpense?.id || null;
    if (costInput !== undefined) {
      expenseId = await upsertLinkedRepairExpense(db, {
        jobId: job.id,
        vehicleId: vehicle.id,
        amountStr: costInput,
        description: body.description || `Repair for ${vehicle.name} (${vehicle.registration_number})`,
        userId: actor.userId,
      });
    }

    const nextVehicleStatus = targetStatus || vehicle.status;
    if (nextVehicleStatus === 'available') {
      await update(db, 'maintenance_jobs', job.id, {
        status: 'completed',
        assigned_mechanic_id: actor.userId,
        started_at: job.started_at || now,
        completed_at: now,
        ...(body.description ? { description: body.description } : {}),
        ...(body.next_service_date !== undefined ? { next_service_date: body.next_service_date } : {}),
        ...(body.next_service_odometer_km !== undefined
          ? { next_service_odometer_km: body.next_service_odometer_km }
          : {}),
      });
      await update(db, 'breakdowns', vehicle.breakdown_id, {
        status: 'resolved',
        assigned_mechanic_id: actor.userId,
        resolved_at: now,
        ...(body.resolution ? { resolution: body.resolution } : {}),
      });
    } else if (nextVehicleStatus === 'under_maintenance') {
      await update(db, 'maintenance_jobs', job.id, {
        status: 'in_progress',
        assigned_mechanic_id: actor.userId,
        started_at: job.started_at || now,
        ...(body.description ? { description: body.description } : {}),
      });
      await update(db, 'breakdowns', vehicle.breakdown_id, {
        status: 'in_repair',
        assigned_mechanic_id: actor.userId,
      });
    } else if (nextVehicleStatus === 'breakdown') {
      await update(db, 'maintenance_jobs', job.id, {
        status: 'pending',
        assigned_mechanic_id: actor.userId,
        ...(body.description ? { description: body.description } : {}),
      });
      await update(db, 'breakdowns', vehicle.breakdown_id, {
        status: 'assigned',
        assigned_mechanic_id: actor.userId,
      });
    }

    const vehiclePatch = {
      status: nextVehicleStatus,
      ...(body.next_service_date !== undefined ? { service_due_date: body.next_service_date } : {}),
      ...(body.next_service_odometer_km !== undefined
        ? { service_due_odometer_km: body.next_service_odometer_km }
        : {}),
    };
    await update(db, 'vehicles', vehicle.id, vehiclePatch);

    const newValues = {
      vehicle_status: nextVehicleStatus,
      maintenance_status:
        nextVehicleStatus === 'available'
          ? 'completed'
          : nextVehicleStatus === 'under_maintenance'
            ? 'in_progress'
            : 'pending',
      breakdown_status:
        nextVehicleStatus === 'available'
          ? 'resolved'
          : nextVehicleStatus === 'under_maintenance'
            ? 'in_repair'
            : 'assigned',
      repair_cost: costInput !== undefined ? costInput : oldValues.repair_cost,
      expense_id: expenseId ? String(expenseId) : null,
    };

    await writeAuditLog(db, {
      userId: actor.userId,
      entityType: 'vehicles',
      entityId: vehicle.id,
      operation: 'update',
      oldValues,
      newValues,
      reason: body.reason || 'Mechanic repair update',
    });

    await writeActivityLog(db, {
      userId: actor.userId,
      action:
        nextVehicleStatus === 'available'
          ? 'repair_completed'
          : costInput !== undefined
            ? 'repair_cost_recorded'
            : 'repair_status_updated',
      entityType: 'vehicles',
      entityId: vehicle.id,
      description: `${vehicle.name}: status ${nextVehicleStatus}, repair cost ₹${newValues.repair_cost}`,
      metadata: { job_id: String(job.id), breakdown_id: String(vehicle.breakdown_id) },
      ipAddress: meta.ipAddress || null,
    });

    if (vehicle.reported_by) {
      await createNotificationIfAbsent(db, {
        userId: vehicle.reported_by,
        category: 'fleet',
        title:
          nextVehicleStatus === 'available'
            ? `${vehicle.name} repair completed`
            : `${vehicle.name} repair updated`,
        message: `${vehicle.name} (${vehicle.registration_number}) is now ${FRONTEND_STATUS[nextVehicleStatus] || nextVehicleStatus}`,
        entityType: 'vehicles',
        entityId: vehicle.id,
      });
    }
  });

  if (targetStatus === 'available') {
    const updatedVehicle = await one(prisma, sql`SELECT * FROM vehicles WHERE id = ${vehicleId}`);
    return serializeVehicleRow(updatedVehicle);
  }
  return getVehicleDetail(vehicleId);
}

export async function updateMaintenanceCost(actor, jobId, body, meta = {}) {
  const costInput = body.repairCost ?? body.repair_cost;
  const result = await transaction(async (db) => {
    await lockSchool(db);
    const job = await findMaintenanceJobById(db, jobId, true);
    if (!job) throw ApiError.notFound('Maintenance job not found');

    const vehicle = await findEligibleVehicleById(db, job.vehicle_id, true);
    if (!vehicle) {
      throw ApiError.forbidden('Maintenance job does not belong to an eligible instructor-reported vehicle');
    }

    const existingExpense = await findLinkedRepairExpense(db, job.id, vehicle.id, true);
    const oldCost = existingExpense ? toDecimalString(existingExpense.amount) : '0.00';

    const expenseId = await upsertLinkedRepairExpense(db, {
      jobId: job.id,
      vehicleId: vehicle.id,
      amountStr: costInput,
      description: body.description || `Repair for ${vehicle.name} (${vehicle.registration_number})`,
      userId: actor.userId,
    });

    await writeAuditLog(db, {
      userId: actor.userId,
      entityType: 'maintenance_jobs',
      entityId: job.id,
      operation: 'update',
      oldValues: { repair_cost: oldCost },
      newValues: { repair_cost: costInput, expense_id: expenseId ? String(expenseId) : null },
      reason: body.reason || 'Mechanic repair cost updated',
    });

    await writeActivityLog(db, {
      userId: actor.userId,
      action: 'repair_cost_recorded',
      entityType: 'maintenance_jobs',
      entityId: job.id,
      description: `Recorded repair cost ₹${costInput} for ${vehicle.name}`,
      metadata: { vehicle_id: String(vehicle.id), expense_id: expenseId ? String(expenseId) : null },
      ipAddress: meta.ipAddress || null,
    });

    return {
      maintenance_job_id: String(job.id),
      vehicle_id: String(vehicle.id),
      repair_cost: costInput,
      expense_id: expenseId ? String(expenseId) : null,
    };
  });

  return result;
}

export async function completeMaintenance(actor, jobId, body = {}, meta = {}) {
  const job = await findMaintenanceJobById(prisma, jobId);
  if (!job) throw ApiError.notFound('Maintenance job not found');
  if (job.status === 'completed') throw ApiError.conflict('Maintenance job is already completed');

  return updateVehicleRepair(
    actor,
    job.vehicle_id,
    {
      ...body,
      status: 'available',
      reason: body.reason || 'Mechanic completed repair',
    },
    meta,
  );
}
