import { day, fields, find, money, active } from './model';
import { label } from './Editor';
import { bill, clock, minutes, course, validity, hours } from './operations';
export function expand(d, k, x) {
  if (d.raw && d.raw.school) return x;
  if (k === 'Invoices' && x.dbId) return x;
  if (k === 'Invoices') return { ...x, ...bill(d, x) };
  if (k === 'Payments')
    return {
      ...x,
      learner: d.Invoices.find((y) => y.id === x.invoice)?.learner,
    };
  if (k === 'Licences') {
    const dates = validity(x);
    const warning =
      dates.warning ||
      (dates.expiry < day()
        ? 'Expired'
        : dates.expiry <= day(30)
          ? 'Expires soon'
          : '');
    return {
      ...x,
      ...dates,
      warning,
      verified: find(d.Learners, x.learner).verified || '',
    };
  }
  if (k === 'Courses')
    return {
      ...x,
      active: d.Learners.filter(
        (y) => y.course === x.name && y.status === 'Active',
      ).length,
    };
  if (k === 'Lessons' && d.profile && x.end) return x;
  if (k === 'Lessons')
    return {
      ...x,
      course: course(d, x).name,
      learningType:
        x.learningType || (course(d, x).type === 'Scooter' ? 'Bike' : 'Car'),
      end: clock(minutes(x.time) + Number(course(d, x).minutes)),
    };
  if (k === 'Instructors')
    return {
      ...x,
      hours: hours(d, x.name),
      workload: d.Lessons.filter((y) => y.instructor === x.name && active(y))
        .length,
    };
  if (k === 'Payroll') {
    const h = hours(d, x.instructor, x.month),
      rate = find(d.Instructors, x.instructor).rate;
    return { ...x, hours: h, rate, wages: h * rate + Number(x.bonus) };
  }
  return x;
}
export function Badge({ value }) {
  const color = /Failed|Cancelled|Overdue|Breakdown|Expired|Absent|Rejected|No Show/.test(value)
    ? 'error'
    : /Paid|Completed|Active|Available|Passed|Verified|Enrolled|Confirmed/.test(value) &&
        value !== 'Partially Paid'
      ? 'success'
      : /Pending|Scheduled|Unpaid|Maintenance|Partial|rescheduling/.test(value)
        ? 'warning'
        : /Inactive|Draft|Not Interested|^Read$/.test(value)
          ? 'muted-foreground'
          : 'teal';
  return (
    <span className="badge" style={{ '--tone': 'var(--color-' + color + ')' }}>
      {value}
    </span>
  );
}
export const display = (f, v) =>
  v == null || v === ''
    ? '—'
    : ['score', 'passing'].includes(f)
      ? v + '%'
      : [
            'amount',
            'price',
            'balance',
            'paid',
            'total',
            'government',
            'tax',
            'initial',
            'wages',
            'cost',
            'repairCost',
            'rate',
            'bonus',
          ].includes(f)
        ? money(v)
        : /^\d{4}-\d\d-\d\d$/.test(v)
          ? new Date(v).toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })
          : String(v ?? '') || '—';
export const numeric = new Set(
  'price amount lessons minutes active hours workload score passing initial extra extraPrice government rate bonus wages odometer cost repairCost quantity paid total balance rating gst'.split(
    ' ',
  ),
);
const layouts = {
  Enquiries: 'name phone course status source date staff timing',
  Trials: 'learner date time instructor vehicle status course phone',
  Learners: 'name course instructor status phone verified',
  Courses: 'name price lessons minutes active status services',
  Lessons: 'learner date time end instructor vehicle status course',
  Progress: 'learner date instructor readiness feedback focus',
  Instructors: 'name shift status workload hours qualification phone',
  Invoices: 'learner due total paid balance status date description',
  Payments: 'learner invoice date method amount reference',
  Licences: 'learner reference issued eligible expiry status warning',
  Maintenance: 'vehicle issue severity date mechanic status cost',
  Vehicles: 'name registration type status service insurance instructor',
  Payroll: 'instructor month hours rate bonus wages status',
  Questions: 'test question correct explanation',
  Enrollments: 'learner course date plan initial',
  Settings: 'name address opens closes hours extraPrice gst',
  Feedback: 'learner instructor rating feedback date status',
  Attempts: 'learner test date score status',
};
export const columnsFor = (k) => [
  'id',
  ...(layouts[k] || fields[k]).split(' '),
];
export const summaryColumns = (k, title) =>
  (
    ({
      Lessons: 'time learner vehicle',
      Enrollments: 'date learner course',
      Invoices: 'learner due balance',
      Licences: 'learner expiry status',
      RTO: 'date learner vehicle',
      Vehicles:
        title === 'Fleet alerts'
          ? 'name registration status'
          : 'name service odometer',
      Instructors: 'name shift status',
      Maintenance: 'vehicle issue status',
      Progress: 'date learner readiness',
      Enquiries: 'name course status',
    })[k] || 'id name status'
  ).split(' ');
export const heading = (k, f) =>
  ({
    id: 'ID',
    hours: k === 'Settings' ? 'Cutoff (h)' : 'Teaching hours',
    time: 'Start',
    verified: 'Verified',
    active: 'Learners',
    minutes: 'Duration (min)',
    odometer: 'Distance (km)',
    workload: 'Reserved',
    gst: 'GST',
    extraPrice: 'Extra lesson',
    initial: 'Initial payment',
    eligible: 'Eligible from',
    due: 'Due date',
    service: k === 'Invoices' ? 'Service charges' : 'Service due',
    insurance: 'Insurance expiry',
    end: 'End',
    rate: 'Hourly rate',
    passing: 'Pass mark',
    learningType: 'Learning Type',
    reference: 'Licence reference',
    issued: 'Issue date',
    expiry: 'Expiry date',
    repairCost: 'Repair Cost (₹)',
    currentStatus: 'Current status',
    assignedInstructor: 'Assigned instructor',
    assignedLearner: 'Assigned learner',
    slotTiming: 'Lesson slot',
    lessonStatus: 'Lesson status',
    vehicleDisplay: 'Vehicle',
    repairStatus: 'Repair status',
    attendance: 'Attendance',
  })[f] || label(f);
export function RecordTable({ title, columns, rows, onOpen, sort, order, placeholders = false }) {
  return (
    <div
      className="scroll"
      role="region"
      aria-label={title + ' records'}
      tabIndex={0}
    >
      <table aria-label={title}>
        <thead>
          <tr>
            {columns.map((f) => {
              const direction =
                sort === f
                  ? 'ascending'
                  : sort === '-' + f
                    ? 'descending'
                    : undefined;
              return (
                <th
                  scope="col"
                  key={f}
                  className={numeric.has(f) ? 'number' : ''}
                  aria-sort={direction}
                >
                  {order ? (
                    <button onClick={() => order(sort === f ? '-' + f : f)}>
                      {heading(title, f)}
                      <span aria-hidden="true">
                        {direction ? (sort === f ? '↑' : '↓') : '↕'}
                      </span>
                    </button>
                  ) : (
                    heading(title, f)
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {placeholders && !rows.length && (
            <tr>{columns.map((field) => <td key={field}>—</td>)}</tr>
          )}
          {rows.map((x) => (
            <tr key={x.id} onClick={() => onOpen(x)}>
              {columns.map((f, i) => {
                const text = display(f, x[f]);
                return (
                  <td
                    key={f}
                    className={
                      numeric.has(f) ? 'number' : f === 'id' ? 'identifier' : ''
                    }
                    title={text}
                  >
                    {i === 0 ? (
                      <button
                        aria-label={'Open ' + x.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpen(x);
                        }}
                      >
                        {text}
                      </button>
                    ) : ['status', 'warning', 'currentStatus', 'repairStatus'].includes(
                        f,
                      ) && x[f] ? (
                      <Badge value={x[f]} />
                    ) : (
                      text
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
