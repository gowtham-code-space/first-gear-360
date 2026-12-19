import test from 'node:test';
import assert from 'node:assert/strict';
import { seed, day, docs, find, roles } from './model.js';
import {
  save,
  conflict,
  credits,
  late,
  bill,
  validity,
  instructorReportedVehicles,
  latestInstructorReport,
} from './operations.js';
const d = seed(),
  slot = {
    learner: 'Kavya Patil',
    date: day(),
    time: '07:15',
    vehicle: 'Car 7',
    instructor: 'Meera Joshi',
    course: 'Car Learner',
    status: 'Scheduled',
  };
for (const [reason, changes] of Object.entries({
  vehicle: { instructor: 'Isha More', learner: 'Tara Patil' },
  instructor: { vehicle: 'Car 6', learner: 'Tara Patil' },
  learner: {
    vehicle: 'Car 6',
    instructor: 'Isha More',
    learner: 'Anaya Patil',
  },
  absent: { instructor: 'Karan Patil' },
  unavailable: { vehicle: 'Car 12' },
  shift: { time: '14:00' },
  hours: { time: '05:45' },
}))
  test(reason, () =>
    assert.match(conflict(d, { ...slot, ...changes }), new RegExp(reason, 'i')),
  );
test('credit reservation, completion and exhaustion', () => {
  const r = {
    ...slot,
    learner: 'Ishaan Patil',
    time: '11:00',
    course: 'Refresher',
  };
  const [a, l] = save(d, 'Lessons', r);
  assert.equal(credits(a, r.learner).available, 0);
  assert.match(conflict(a, r), /unreserved/);
  const [b] = save(a, 'Lessons', { ...l, status: 'Completed' });
  assert.equal(credits(b, r.learner).remaining, 0);
});
test('three hour cutoff', () => {
  const now = Date.parse(slot.date + 'T04:15:00+05:30');
  assert.equal(late(slot, 3, now), false);
  assert.equal(late(slot, 3, now + 1), true);
});
for (const blocked of [false, true])
  test('breakdown recovery ' + blocked, () => {
    const a = seed();
    if (blocked) a.Vehicles.forEach((v) => (v.status = 'Inactive'));
    const [b, m] = save(a, 'Maintenance', {
      vehicle: 'Car 7',
      status: 'Breakdown',
      date: day(),
      time: '06:15',
    });
    assert.ok(m.recovery.length);
    assert.equal(
      b.Lessons[0].status,
      blocked ? 'Needs rescheduling' : 'Rescheduled',
    );
    assert.equal(
      credits(a, 'Anaya Patil').remaining,
      credits(b, 'Anaya Patil').remaining,
    );
  });
test('expired and early test', () => {
  const a = seed();
  for (const n of [-200, -10]) {
    a.Licences[0].issued = day(n);
    assert.throws(
      () =>
        save(a, 'RTO', {
          learner: 'Anaya Patil',
          date: day(),
          status: 'Scheduled',
        }),
      /validity/,
    );
  }
  assert.equal(validity({ issued: '2026-08-31' }).expiry, '2027-02-28');
});
test('partial, duplicate, excess', () => {
  const x = d.Invoices[0],
    p = { invoice: x.id, amount: 100, reference: 'sample' };
  const [a] = save(d, 'Payments', p);
  assert.equal(bill(a, x).balance, 5150);
  assert.throws(() => save(a, 'Payments', p), /Duplicate/);
  assert.throws(() => save(a, 'Payments', { ...p, amount: 6000 }), /balance/);
});
test('admission and verification', () => {
  const r = {
    learner: 'Sample Adult',
    birth: '1990-02-01',
    verified: 'Yes',
    course: 'Car + Licence',
    initial: 5250,
    date: day(),
  };
  assert.throws(() => save(d, 'Enrollments', r), /six/);
  const [a] = save(d, 'Enrollments', {
    ...r,
    files: Object.fromEntries(docs.map((k) => [k, k])),
  });
  assert.equal(bill(a, a.Invoices[0]).balance, 5250);
  assert.equal(find(a.Learners, r.learner).status, 'Active');
});
test('admission follows trial and updates lead', () => {
  const x = d.Enquiries.at(-1);
  const [a, t] = save(d, 'Trials', {
    learner: x.name,
    course: x.course,
    date: day(2),
    time: '10:00',
    instructor: 'Meera Joshi',
    vehicle: 'Car 1',
    status: 'Scheduled',
  });
  const [b] = save(a, 'Trials', { ...t, status: 'Completed' });
  assert.equal(find(b.Enquiries, x.name).status, 'Trial Completed');
  const [c] = save(b, 'Enrollments', {
    learner: x.name,
    course: x.course,
    birth: '1990-03-21',
    initial: 0,
    verified: 'No',
  });
  assert.equal(find(c.Enquiries, x.name).status, 'Enrolled');
});
test('assessment and licence result update shared records', () => {
  const [a, x] = save(d, 'Lessons', { ...d.Lessons[0], status: 'Completed' });
  const [b] = save(a, 'Progress', {
    learner: x.learner,
    instructor: x.instructor,
    date: x.date,
    feedback: 'Good',
  });
  assert.equal(b.Progress.length, d.Progress.length + 1);
  const [c] = save(b, 'RTO', {
    learner: x.learner,
    date: day(),
    status: 'Passed',
  });
  assert.equal(c.Licences[0].status, 'Test Passed');
});
test('leave, vehicle type and instructor preference', () => {
  const a = seed();
  a.Instructors[0].leave = day();
  assert.match(conflict(a, slot), /absent/);
  assert.match(conflict(d, { ...slot, vehicle: 'Scooter 1' }), /Car/);
  assert.match(
    conflict(d, { ...slot, instructor: 'Arjun Rao', woman: 'Yes' }),
    /woman/,
  );
});
test('incomplete or malformed licence dates do not break the list', () => {
  assert.deepEqual(validity({ issued: '' }), {});
  for (const issued of ['invalid', '2026-02-30']) {
    const result = validity({ issued });
    assert.equal(result.warning, 'Invalid issue date');
    assert.equal(result.eligible, undefined);
  }
});
test('mechanic sees only instructor-reported vehicles and syncs repair cost and status', () => {
  assert.equal(roles.Mechanic, 'Vehicles');
  const a = seed();
  // Seeded Car 12 is reported by instructor Dev Shah as Under Maintenance
  assert.deepEqual(
    instructorReportedVehicles(a).map((v) => v.name),
    ['Car 12'],
  );
  // Non-instructor report must not appear
  const [b] = save(a, 'Maintenance', {
    vehicle: 'Car 2',
    date: day(),
    time: '09:00',
    issue: 'Tyre check',
    reporter: 'Office Staff',
    status: 'Under Maintenance',
    cost: 0,
  });
  assert.equal(
    instructorReportedVehicles(b).some((v) => v.name === 'Car 2'),
    false,
  );
  // Instructor-reported Breakdown vehicle appears
  const [c] = save(b, 'Maintenance', {
    vehicle: 'Car 3',
    date: day(),
    time: '10:00',
    issue: 'Clutch fault',
    reporter: 'Meera Joshi',
    status: 'Breakdown',
    cost: 0,
  });
  assert.equal(
    instructorReportedVehicles(c).some((v) => v.name === 'Car 3'),
    true,
  );
  // Negative repair cost is rejected
  const car3 = find(c.Vehicles, 'Car 3');
  assert.throws(
    () => save(c, 'Vehicles', { ...car3, repairCost: -10 }),
    /non-negative/,
  );
  // Valid decimal repair cost persists on both vehicle and maintenance record
  const [e] = save(c, 'Vehicles', {
    ...car3,
    repairCost: '1250.50',
    status: 'Under Maintenance',
  });
  assert.equal(find(e.Vehicles, 'Car 3').repairCost, 1250.5);
  assert.equal(latestInstructorReport(e, 'Car 3').cost, 1250.5);
  // Marking vehicle Available marks maintenance Completed and removes it from Mechanic list
  const [f] = save(e, 'Vehicles', {
    ...find(e.Vehicles, 'Car 3'),
    status: 'Available',
  });
  assert.equal(find(f.Vehicles, 'Car 3').status, 'Available');
  assert.equal(
    f.Maintenance.find((m) => m.vehicle === 'Car 3').status,
    'Completed',
  );
  assert.equal(
    instructorReportedVehicles(f).some((v) => v.name === 'Car 3'),
    false,
  );
});
test('accountant role excludes Payroll and Reports while keeping finance modules', () => {
  assert.equal(roles.Accountant, 'Invoices Payments Expenses');
  assert.equal(roles.Owner.includes('Reports'), true);
  assert.equal(roles.Owner.includes('Payroll'), true);
});
test('instructor role excludes Instructors module and syncs slot-based maintenance to Mechanic', () => {
  const instructorModules = roles.Instructor.split(' ');
  assert.equal(instructorModules.includes('Instructors'), false);
  assert.equal(roles.Owner.includes('Instructors'), true);

  const d = seed();
  const lesson = d.Lessons.find(
    (x) => x.instructor === 'Meera Joshi' && x.date === day(0),
  );
  assert.ok(lesson?.vehicle);

  const beforeMaintCount = d.Maintenance.length;
  const beforeVehicleCount = d.Vehicles.length;

  const [afterReport, report] = save(d, 'Maintenance', {
    vehicle: lesson.vehicle,
    date: lesson.date,
    time: lesson.time,
    issue: 'Brake noise',
    severity: 'High',
    reporter: 'Meera Joshi',
    status: 'Under Maintenance',
    notes: 'Reported from lesson slot',
  });

  assert.equal(afterReport.Maintenance.length, beforeMaintCount + 1);
  assert.equal(afterReport.Vehicles.length, beforeVehicleCount);
  assert.equal(find(afterReport.Vehicles, lesson.vehicle).status, 'Under Maintenance');
  assert.equal(
    instructorReportedVehicles(afterReport).some((v) => v.name === lesson.vehicle),
    true,
  );

  // Mechanic records repair cost; instructor later updates notes without mechanic/cost fields
  const [afterMechanic] = save(afterReport, 'Vehicles', {
    ...find(afterReport.Vehicles, lesson.vehicle),
    repairCost: 1400,
    status: 'Under Maintenance',
  });
  const savedReport = afterMechanic.Maintenance.find((m) => m.id === report.id);
  const [afterInstructorEdit] = save(afterMechanic, 'Maintenance', {
    ...savedReport,
    mechanic: savedReport.mechanic || 'Raj',
    notes: 'Updated note',
  });
  const updated = afterInstructorEdit.Maintenance.find((m) => m.id === report.id);
  assert.equal(updated.cost, 1400);
  assert.equal(updated.mechanic, savedReport.mechanic || 'Raj');
  assert.equal(afterInstructorEdit.Maintenance.length, beforeMaintCount + 1);
});
