import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { prisma, disconnectDatabase } from '../src/config/prisma.js';
import { signAccessToken } from '../src/utils/jwt.js';
import {
  mechanicCostBody,
  mechanicRepairBody,
  mechanicVehiclesQuery,
} from '../src/feature/mechanic/mechanic.validation.js';

function startServer(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => new Promise((done) => server.close(done)),
      });
    });
  });
}

async function apiRequest(baseUrl, path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

test('mechanic validation schemas accept valid decimals and reject negative/malformed costs', () => {
  const valid = mechanicRepairBody.safeParse({
    status: 'Under Maintenance',
    repairCost: '1250.50',
  });
  assert.equal(valid.success, true);
  assert.equal(valid.data.status, 'under_maintenance');
  assert.equal(valid.data.repairCost, '1250.50');

  const neg = mechanicCostBody.safeParse({ repairCost: -10 });
  assert.equal(neg.success, false);

  const malformed = mechanicCostBody.safeParse({ repairCost: '12.345' });
  assert.equal(malformed.success, false);

  const alpha = mechanicCostBody.safeParse({ repairCost: 'abc' });
  assert.equal(alpha.success, false);

  const q = mechanicVehiclesQuery.safeParse({ status: 'Breakdown', page: '1', limit: '5' });
  assert.equal(q.success, true);
  assert.equal(q.data.status, 'breakdown');

  const badStatus = mechanicVehiclesQuery.safeParse({ status: 'available' });
  assert.equal(badStatus.success, false);
});

test('mechanic backend enforces auth, role restrictions, restricted vehicle listing, repair cost, completion, and logs', async () => {
  const app = createApp();
  const srv = await startServer(app);

  // Create isolated test users & roles in cloud MySQL and clean them up in finally
  const suffix = String(Date.now());
  let mechanicUser;
  let instructorUser;
  let learnerUser;
  let instructorRow;
  let testVehicle;
  let ineligibleVehicle;
  let breakdownId;
  let nonInstructorBreakdownId;
  let jobId;

  try {
    const mechanicRole = await prisma.roles.findUnique({ where: { code: 'fleet_manager' } });
    const instructorRole = await prisma.roles.findUnique({ where: { code: 'instructor' } });
    const learnerRole = await prisma.roles.findUnique({ where: { code: 'learner' } });
    assert.ok(mechanicRole && instructorRole && learnerRole);

    mechanicUser = await prisma.users.create({
      data: {
        full_name: `Test Mechanic ${suffix}`,
        email: `mech-${suffix}@example.com`,
        is_active: true,
      },
    });
    await prisma.user_roles.create({
      data: { user_id: mechanicUser.id, role_id: mechanicRole.id },
    });

    instructorUser = await prisma.users.create({
      data: {
        full_name: `Test Instructor ${suffix}`,
        email: `inst-${suffix}@example.com`,
        is_active: true,
      },
    });
    await prisma.user_roles.create({
      data: { user_id: instructorUser.id, role_id: instructorRole.id },
    });
    instructorRow = await prisma.instructors.create({
      data: {
        user_id: instructorUser.id,
        employee_code: `INST-${suffix.slice(-6)}`,
        full_name: instructorUser.full_name,
        phone: `999${suffix.slice(-7)}`,
        gender: 'woman',
        can_teach_car: true,
        hourly_rate: '300.00',
        status: 'active',
      },
    });

    learnerUser = await prisma.users.create({
      data: {
        full_name: `Test Learner ${suffix}`,
        email: `lrn-${suffix}@example.com`,
        is_active: true,
      },
    });
    await prisma.user_roles.create({
      data: { user_id: learnerUser.id, role_id: learnerRole.id },
    });

    testVehicle = await prisma.vehicles.create({
      data: {
        vehicle_code: `TEST-V-${suffix.slice(-6)}`,
        name: `Test Car ${suffix.slice(-4)}`,
        registration_number: `MH12TST${suffix.slice(-4)}`,
        vehicle_type: 'car',
        status: 'breakdown',
      },
    });

    ineligibleVehicle = await prisma.vehicles.create({
      data: {
        vehicle_code: `TEST-INEL-${suffix.slice(-5)}`,
        name: `Ineligible Car ${suffix.slice(-4)}`,
        registration_number: `MH12INE${suffix.slice(-4)}`,
        vehicle_type: 'car',
        status: 'available',
      },
    });

    // Instructor-reported breakdown on testVehicle
    const breakdown = await prisma.breakdowns.create({
      data: {
        vehicle_id: testVehicle.id,
        reported_by: instructorUser.id,
        reported_at: new Date(),
        issue_description: 'Clutch plate slipping',
        severity: 'high',
        status: 'reported',
      },
    });
    breakdownId = breakdown.id;

    // Non-instructor breakdown on ineligibleVehicle (even if status is set to under_maintenance, not reported by instructor)
    const nonInstBreakdown = await prisma.breakdowns.create({
      data: {
        vehicle_id: ineligibleVehicle.id,
        reported_by: learnerUser.id,
        reported_at: new Date(),
        issue_description: 'Minor scratch',
        severity: 'low',
        status: 'reported',
      },
    });
    nonInstructorBreakdownId = nonInstBreakdown.id;

    const mechToken = signAccessToken({
      id: String(mechanicUser.id),
      email: mechanicUser.email,
      role: 'ADMIN',
    });
    const instToken = signAccessToken({
      id: String(instructorUser.id),
      email: instructorUser.email,
      role: 'USER',
    });

    // 1. Unauthenticated rejected
    const unauth = await apiRequest(srv.baseUrl, '/api/v1/mechanic/vehicles');
    assert.equal(unauth.status, 401);

    // 2. Non-mechanic role rejected
    const wrongRole = await apiRequest(srv.baseUrl, '/api/v1/mechanic/vehicles', {
      token: instToken,
    });
    assert.equal(wrongRole.status, 403);

    // 3. Reject vehicle creation & deletion
    const createDenied = await apiRequest(srv.baseUrl, '/api/v1/mechanic/vehicles', {
      method: 'POST',
      token: mechToken,
      body: { name: 'New Car' },
    });
    assert.equal(createDenied.status, 403);

    const deleteDenied = await apiRequest(
      srv.baseUrl,
      `/api/v1/mechanic/vehicles/${testVehicle.id}`,
      { method: 'DELETE', token: mechToken },
    );
    assert.equal(deleteDenied.status, 403);

    // 4. Dashboard returns metrics & eligible vehicle
    const dash = await apiRequest(srv.baseUrl, '/api/v1/mechanic/dashboard', {
      token: mechToken,
    });
    assert.equal(dash.status, 200);
    assert.equal(dash.json.success, true);
    assert.ok(dash.json.data.summary.reported_breakdowns >= 1);

    // 5. Restricted vehicles list includes testVehicle and excludes ineligibleVehicle
    const list = await apiRequest(
      srv.baseUrl,
      `/api/v1/mechanic/vehicles?q=${encodeURIComponent(testVehicle.vehicle_code)}`,
      { token: mechToken },
    );
    assert.equal(list.status, 200);
    assert.equal(list.json.data.items.length, 1);
    assert.equal(list.json.data.items[0].id, String(testVehicle.id));
    assert.equal(typeof list.json.data.items[0].id, 'string'); // BIGINT serialized as string

    // Ineligible vehicle detail returns 403
    const inelDetail = await apiRequest(
      srv.baseUrl,
      `/api/v1/mechanic/vehicles/${ineligibleVehicle.id}`,
      { token: mechToken },
    );
    assert.equal(inelDetail.status, 403);

    // 6. Vehicle detail & maintenance detail
    const detail = await apiRequest(
      srv.baseUrl,
      `/api/v1/mechanic/vehicles/${testVehicle.id}`,
      { token: mechToken },
    );
    assert.equal(detail.status, 200);
    assert.equal(detail.json.data.latest_report.issue_description, 'Clutch plate slipping');

    // 7. Reject negative / malformed repair costs
    const negCost = await apiRequest(
      srv.baseUrl,
      `/api/v1/mechanic/vehicles/${testVehicle.id}/repair`,
      { method: 'PATCH', token: mechToken, body: { repairCost: -50 } },
    );
    assert.equal(negCost.status, 422);

    // 8. Update repair status to under_maintenance & record repair cost
    const repairRes = await apiRequest(
      srv.baseUrl,
      `/api/v1/mechanic/vehicles/${testVehicle.id}/repair`,
      {
        method: 'PATCH',
        token: mechToken,
        body: { status: 'Under Maintenance', repairCost: '1450.75' },
      },
    );
    assert.equal(repairRes.status, 200);
    assert.equal(repairRes.json.data.status, 'under_maintenance');
    assert.equal(repairRes.json.data.repair_cost, '1450.75');
    jobId = repairRes.json.data.maintenance_job.id;

    // 9. Update repair cost via maintenance endpoint without creating duplicate expense
    const costRes = await apiRequest(
      srv.baseUrl,
      `/api/v1/mechanic/maintenance/${jobId}/cost`,
      {
        method: 'PATCH',
        token: mechToken,
        body: { repairCost: '1600.25' },
      },
    );
    assert.equal(costRes.status, 200);
    assert.equal(costRes.json.data.repair_cost, '1600.25');

    const expensesCount = await prisma.expenses.count({
      where: { maintenance_job_id: BigInt(jobId), status: 'recorded' },
    });
    assert.equal(expensesCount, 1);

    // 10. Complete maintenance job -> vehicle becomes available and disappears from restricted list
    const completeRes = await apiRequest(
      srv.baseUrl,
      `/api/v1/mechanic/maintenance/${jobId}/complete`,
      {
        method: 'POST',
        token: mechToken,
        body: { repairCost: '1600.25', resolution: 'Replaced clutch assembly' },
      },
    );
    assert.equal(completeRes.status, 200);
    assert.equal(completeRes.json.data.status, 'available');

    const afterCompleteList = await apiRequest(
      srv.baseUrl,
      `/api/v1/mechanic/vehicles?q=${encodeURIComponent(testVehicle.vehicle_code)}`,
      { token: mechToken },
    );
    assert.equal(afterCompleteList.status, 200);
    assert.equal(afterCompleteList.json.data.items.length, 0);

    // 11. Verify activity_logs & audit_logs written
    const auditCount = await prisma.audit_logs.count({
      where: { user_id: mechanicUser.id },
    });
    const activityCount = await prisma.activity_logs.count({
      where: { user_id: mechanicUser.id },
    });
    assert.ok(auditCount >= 2);
    assert.ok(activityCount >= 2);
  } finally {
    // Clean up only the isolated test rows created above
    if (mechanicUser) {
      await prisma.activity_logs.deleteMany({ where: { user_id: mechanicUser.id } });
      await prisma.audit_logs.deleteMany({ where: { user_id: mechanicUser.id } });
      await prisma.system_logs.deleteMany({ where: { user_id: mechanicUser.id } });
    }
    if (instructorUser) {
      await prisma.notifications.deleteMany({ where: { user_id: instructorUser.id } });
    }
    if (jobId) {
      await prisma.expenses.deleteMany({ where: { maintenance_job_id: BigInt(jobId) } });
      await prisma.maintenance_jobs.deleteMany({ where: { id: BigInt(jobId) } });
    }
    if (breakdownId) {
      await prisma.breakdowns.deleteMany({ where: { id: breakdownId } });
    }
    if (nonInstructorBreakdownId) {
      await prisma.breakdowns.deleteMany({ where: { id: nonInstructorBreakdownId } });
    }
    if (testVehicle) {
      await prisma.vehicles.deleteMany({ where: { id: testVehicle.id } });
    }
    if (ineligibleVehicle) {
      await prisma.vehicles.deleteMany({ where: { id: ineligibleVehicle.id } });
    }
    if (instructorRow) {
      await prisma.instructors.deleteMany({ where: { id: instructorRow.id } });
    }
    for (const u of [mechanicUser, instructorUser, learnerUser]) {
      if (u) {
        await prisma.user_roles.deleteMany({ where: { user_id: u.id } });
        await prisma.users.deleteMany({ where: { id: u.id } });
      }
    }
    await srv.close();
    await disconnectDatabase();
  }
});
