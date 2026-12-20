import { join, sql } from '../../db/repository.js';
import { notificationsResource } from '../administration/administration.model.js';

export const instructorMembership = (userId) => sql`EXISTS (
  SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id
  WHERE ur.user_id = ${userId} AND r.code = 'instructor'
)`;

export const ownerInstructorAccounts = {
  table: 'users', search: ['full_name', 'email'],
  projection: sql`id, full_name, email, phone, is_active`,
  scope: () => sql`AND ${instructorMembership(sql`users.id`)}`,
};

export function listOwnerInstructorProfiles(db, ids) {
  return db.$queryRaw(sql`SELECT id AS profile_id, user_id, employee_code, gender,
    can_teach_car, can_teach_scooter, experience_years, hourly_rate, status
    FROM instructors WHERE user_id IN (${join(ids)})`);
}

export const openVehicleBreakdown = (vehicleId) => sql`EXISTS (
  SELECT 1 FROM breakdowns b WHERE b.vehicle_id = ${vehicleId} AND b.status NOT IN ('resolved', 'cancelled')
)`;

export const openVehicleMaintenance = (vehicleId) => sql`EXISTS (
  SELECT 1 FROM maintenance_jobs m WHERE m.vehicle_id = ${vehicleId} AND m.status = 'in_progress'
)`;

export const ownerVehicles = {
  table: 'vehicles',
  search: ['name', 'registration_number', 'vehicle_code'],
  projection: sql`vehicles.*, CASE
    WHEN ${openVehicleBreakdown(sql`vehicles.id`)} THEN 'breakdown'
    WHEN ${openVehicleMaintenance(sql`vehicles.id`)} THEN 'under_maintenance'
    WHEN status IN ('breakdown', 'under_maintenance') THEN 'unavailable'
    ELSE status END AS recorded_status`,
};

export const ownerSearchResources = {
  Learners: { table: 'learners', search: ['full_name', 'learner_code', 'email'], projection: sql`id, full_name AS label` },
  Courses: { table: 'courses', search: ['name', 'code'], projection: sql`id, name AS label` },
  Enrollments: { table: 'enrollments', search: ['enrollment_code'], projection: sql`id, enrollment_code AS label` },
  Instructors: { ...ownerInstructorAccounts, projection: sql`id, full_name AS label` },
  Licences: { table: 'licence_records', search: ['application_reference', 'learner_licence_reference'],
    projection: sql`id, COALESCE(learner_licence_reference, application_reference, status) AS label` },
  RTO: { table: 'rto_tests', search: ['result', 'scheduled_at'], projection: sql`id, CONCAT('Attempt ', attempt_number, ' · ', result) AS label` },
  Vehicles: { table: 'vehicles', search: ['name', 'vehicle_code', 'registration_number'], projection: sql`id, name AS label` },
  Invoices: { table: 'invoices', search: ['invoice_number'], projection: sql`id, invoice_number AS label` },
  Payments: { table: 'payments', search: ['payment_reference', 'payment_method'],
    projection: sql`id, COALESCE(payment_reference, payment_method) AS label` },
  Expenses: { table: 'expenses', search: ['description', 'category'], projection: sql`id, description AS label` },
  Payroll: { table: 'payroll_items', search: ['period_start', 'status'], projection: sql`id, CAST(period_start AS CHAR) AS label` },
  Feedback: { table: 'feedback', search: ['comment', 'status'],
    projection: sql`id, COALESCE(LEFT(comment, 100), CONCAT(rating, '/5')) AS label` },
  Notifications: { ...notificationsResource, search: ['title', 'message'], projection: sql`id, title AS label` },
  Settings: { table: 'school_settings', search: ['school_name', 'school_address'], projection: sql`id, school_name AS label` },
  Users: { table: 'users', search: ['email', 'full_name'], projection: sql`id, full_name AS label` },
};
