import { day } from './model.js';
import { bill, validity } from './operations.js';

export function reminders(d) {
  const notices = [];
  function add(k, x, message, learner = x.learner || '') {
    const id = 'REM-' + k + '-' + x.id + '-' + day();
    if (!d.Notifications.some((y) => y.id === id))
      notices.push({
        id,
        learner,
        message,
        related: k,
        date: day(),
        status: 'Unread',
        record: x.id,
      });
  }
  for (const k of ['Trials', 'Lessons', 'RTO'])
    for (const x of d[k]) {
      if (
        x.date === day(1) &&
        ['Scheduled', 'Confirmed', 'Rescheduled'].includes(x.status)
      )
        add(k, x, k + ' tomorrow · ' + (x.time || '') + ' · ' + x.vehicle);
    }
  for (const x of d.Enquiries)
    if (x.status === 'New') add('Enquiries', x, 'Follow up · ' + x.name);
  for (const x of d.Instructors)
    if (x.status === 'Absent' || x.leave === day())
      add('Instructors', x, 'Instructor absent · ' + x.name);
  for (const x of d.Vehicles) {
    if (x.service <= day(7))
      add('Vehicles', x, 'Service due · ' + x.name + ' · ' + x.service);
    else if (x.insurance <= day(30))
      add('Vehicles', x, 'Insurance expiry · ' + x.name + ' · ' + x.insurance);
  }
  for (const x of d.Licences)
    if (validity(x).expiry <= day(30) && x.status !== 'Licence Completed')
      add('Licences', x, 'Licence expiry · ' + validity(x).expiry);
  for (const x of d.Invoices)
    if (bill(d, x).status === 'Overdue')
      add('Invoices', x, 'Overdue · ' + x.id);
  return notices;
}
