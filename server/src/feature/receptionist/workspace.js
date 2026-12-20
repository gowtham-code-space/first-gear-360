import { prisma } from '../../config/prisma.js';
import { identifier, one, sql } from '../../db/repository.js';
import { ApiError } from '../../utils/ApiError.js';
import { sendSuccess } from '../../utils/response.js';
import { invoicesResource, paymentsResource } from '../finance/finance.model.js';
import { learnerDocumentsResource } from '../admissions/admissions.model.js';

// Only records needed by the front desk. Do not expose payroll, file contents or login details.
const sources = {
  Enquiries: ['enquiries'], Notes: ['enquiry_notes'], Learners: ['learners'],
  Enrollments: ['enrollments'], LearnerDocuments: ['learner_documents', learnerDocumentsResource.projection],
  Courses: ['courses'], Instructors: ['instructors', sql`id,full_name,status,employee_code`],
  Lessons: ['lessons'], Vehicles: ['vehicles'], Licences: ['licence_records'], RTO: ['rto_tests'],
  Invoices: ['invoices', invoicesResource.projection], Payments: ['payments', paymentsResource.projection],
  Lines: ['invoice_lines'], Installments: ['invoice_installments'], Feedback: ['feedback'],
};

export async function frontDesk(db, actor) {
  if (!actor.roles.has('receptionist') ||
      !['calendar.manage','admissions.manage','finance.manage','licence.manage'].every((p) => actor.permissions.has(p))) {
    throw ApiError.forbidden();
  }
  const school = await one(db, sql`SELECT s.tenant_id,s.timezone,s.school_name FROM school_settings s
    JOIN users u ON u.tenant_id=s.tenant_id WHERE u.id=${actor.userId} AND u.is_active=TRUE`);
  if (!school) throw ApiError.forbidden();
  const t = school.tenant_id;
  const queries = {
    ...Object.fromEntries(Object.entries(sources).map(([key, [table, projection]]) =>
      [key, sql`SELECT ${projection || sql`*`} FROM ${identifier(table)} WHERE tenant_id=${t} ORDER BY id DESC`])),
    Notifications: sql`SELECT id,message,created_at,read_at FROM notifications
      WHERE tenant_id=${t} AND user_id=${actor.userId} ORDER BY created_at DESC`,
    Staff: sql`SELECT DISTINCT u.id,u.full_name FROM users u JOIN user_roles ur ON ur.user_id=u.id
      JOIN roles r ON r.id=ur.role_id WHERE u.tenant_id=${t} AND r.tenant_id=${t}
      AND u.is_active=TRUE AND r.code='receptionist'`,
    Reports: sql`SELECT b.id,b.vehicle_id,b.issue_description,b.reported_at,b.status,i.full_name
      FROM breakdowns b JOIN instructors i ON i.user_id=b.reported_by AND i.tenant_id=b.tenant_id
      WHERE b.tenant_id=${t} ORDER BY b.reported_at DESC`,
    Credits: sql`SELECT enrollment_id,remaining_credits,available_credits FROM v_enrollment_credits WHERE tenant_id=${t}`,
  };
  const results = await Promise.all(Object.entries(queries).map(async ([key, query]) => [key, await db.$queryRaw(query)]));
  return { school, ...Object.fromEntries(results) };
}

export async function getFrontDesk(req, res) {
  res.set('Cache-Control', 'private, no-store');
  sendSuccess(res, { data: await frontDesk(prisma, req.membership) });
}
