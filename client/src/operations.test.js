import test from 'node:test';
import assert from 'node:assert/strict';
import { seed, day, docs, find } from './model.js';
import { save, conflict, credits, late, bill, validity } from './operations.js';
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
