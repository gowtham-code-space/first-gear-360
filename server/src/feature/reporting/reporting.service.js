import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { ApiError } from '../../utils/ApiError.js';
import { localClock } from '../scheduling/scheduling.service.js';
import {
  listDashboardLessons,
  listEnrollmentActivity,
  listExpiringLicences,
  listFinancialActivity,
  listFleetAttention,
  listInstructorAbsences,
  listPendingInvoices,
  listRecentEnrollments,
  listTeachingActivity,
  listUpcomingRtoTests,
  listVehicleActivity,
} from './reporting.model.js';

const dayMs = 86400000;

function advanceDays(date, days) {
  return new Date(Date.parse(date) + days * dayMs).toISOString().slice(0, 10);
}

export function startOfSchoolDay(date, timezone) {
  const approximate = Date.parse(date);
  let low = approximate - 2 * dayMs;
  let high = approximate + 2 * dayMs;
  const formatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
  });
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (formatter.format(middle) < date) low = middle;
    else high = middle;
  }
  return new Date(high);
}

function defaultFrom(date) {
  const first = new Date(`${date.slice(0, 7)}-01`);
  first.setUTCMonth(first.getUTCMonth() - 11);
  return first.toISOString().slice(0, 10);
}

export async function getReportActivity(actor, query, db = prisma) {
  const today = localClock(new Date(), actor.timezone).date;
  const to = query.to ?? today;
  const from = query.from ?? defaultFrom(to);
  const days = (Date.parse(to) - Date.parse(from)) / dayMs;
  if (days < 0 || days > 365) throw ApiError.badRequest('Choose a reporting period of 366 days or less');
  const range = {
    from, to, start: startOfSchoolDay(from, actor.timezone), end: startOfSchoolDay(advanceDays(to, 1), actor.timezone),
  };
  const [financialRows, enrollments, instructors, vehicles] = await Promise.all([
    listFinancialActivity(db, actor.tenantId, range),
    listEnrollmentActivity(db, actor.tenantId, range),
    listTeachingActivity(db, actor.tenantId, range),
    listVehicleActivity(db, actor.tenantId, range),
  ]);
  const months = new Map();
  for (const month = new Date(`${from.slice(0, 7)}-01`); month <= new Date(to); month.setUTCMonth(month.getUTCMonth() + 1)) {
    months.set(month.toISOString().slice(0, 7), {
      revenue: new Prisma.Decimal(0), expense: new Prisma.Decimal(0),
    });
  }
  for (const row of financialRows) {
    const date = row.local_day ?? localClock(row.event_time, actor.timezone).date;
    const month = months.get(date.slice(0, 7));
    if (month) month[row.kind] = month[row.kind].plus(row.amount);
  }
  const monthly = Array.from(months, ([month, values]) => ({
    month, revenue: values.revenue.toFixed(2), expenses: values.expense.toFixed(2),
  }));
  return { from, to, monthly, enrollments, instructors, vehicles };
}

export async function getDashboardOverview(actor, db = prisma) {
  const now = new Date();
  const today = localClock(now, actor.timezone).date;
  const start = startOfSchoolDay(today, actor.timezone);
  const end = startOfSchoolDay(advanceDays(today, 1), actor.timezone);
  const dueBy = advanceDays(today, 30);
  const has = (...permissions) => permissions.some((permission) => actor.permissions.has(permission));
  const work = {};
  if (has('calendar.manage', 'learning.record', 'learning.read_own', 'learning.read_authorized')) {
    work.lessons = listDashboardLessons(db, actor, start, end);
  }
  if (has('admissions.manage')) work.recent_enrollments = listRecentEnrollments(db, actor.tenantId);
  if (has('finance.manage', 'finance.read_own', 'learning.read_authorized')) {
    work.pending_invoices = listPendingInvoices(db, actor);
  }
  if (has('licence.manage', 'learning.read_own')) {
    work.upcoming_tests = listUpcomingRtoTests(db, actor, now);
    work.expiring_licences = listExpiringLicences(db, actor, today, dueBy);
  }
  if (has('fleet.manage', 'calendar.manage')) work.fleet_attention = listFleetAttention(db, actor.tenantId, dueBy);
  if (has('calendar.manage')) work.instructor_absences = listInstructorAbsences(db, actor.tenantId, today, start, end);
  const queues = await Promise.all(Object.entries(work).map(async ([name, promise]) => [name, await promise]));
  return { date: today, timezone: actor.timezone, ...Object.fromEntries(queues) };
}
