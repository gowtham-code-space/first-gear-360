import { sql } from '../../db/repository.js';
import { notificationsResource } from '../administration/administration.model.js';

export const ownerSearchResources = {
  Learners: { table: 'learners', search: ['full_name', 'learner_code', 'email'], projection: sql`id, full_name AS label` },
  Courses: { table: 'courses', search: ['name', 'code'], projection: sql`id, name AS label` },
  Enrollments: { table: 'enrollments', search: ['enrollment_code'], projection: sql`id, enrollment_code AS label` },
  Instructors: { table: 'instructors', search: ['full_name', 'employee_code'], projection: sql`id, full_name AS label` },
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
