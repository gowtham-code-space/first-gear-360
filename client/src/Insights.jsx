import { RecordTable, expand, summaryColumns } from './RecordTable';
import { useState } from 'react';
import { money, day, list, sum, active, find } from './model';
import {
  bill,
  course,
  hours,
  validity,
  credits,
  missedLearnerSlots,
  instructorBreakdownRecords,
} from './operations';
export function Bars({ title, values, currency = false, limit = 0 }) {
  const [expanded, setExpanded] = useState(false);
  const entries = Object.entries(values);
  const max = Math.max(1, ...entries.map(([, n]) => n));
  const remaining = limit > 0 ? Math.max(0, entries.length - limit) : 0;
  const visible = remaining > 0 && !expanded ? entries.slice(0, limit) : entries;
  return (
    <article>
      <h2>{title}</h2>
      {visible.map(([k, n]) => (
        <div className="bar" key={k}>
          <div className="row">
            {k}
            <strong>{currency ? money(n) : n}</strong>
          </div>
          <div className="track">
            <div style={{ width: (n / max) * 100 + '%' }} />
          </div>
        </div>
      ))}
      {remaining > 0 && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          style={{
            width: '100%',
            marginTop: '10px',
            color: 'var(--accent)',
            borderColor: 'transparent',
            background: 'transparent',
          }}
        >
          {expanded ? 'Show less' : 'Show ' + remaining + ' more'}
        </button>
      )}
    </article>
  );
}
export function period(value, custom) {
  const t = day();
  return value === 'Custom'
    ? custom
    : value === 'All dates'
      ? ['', '9999']
      : [
          value === 'Today'
            ? t
            : value === 'This week'
              ? day(-((new Date(t).getUTCDay() + 6) % 7))
              : t.slice(0, 8) + '01',
          t,
        ];
}
export function Range({ value, set, custom, change }) {
  return (
    <>
      <select
        aria-label="Date range"
        className={value === 'All dates' ? '' : 'selected'}
        value={value}
        onChange={(e) => set(e.target.value)}
      >
        {['Today', 'This week', 'This month', 'All dates', 'Custom'].map(
          (x) => (
            <option key={x}>{x}</option>
          ),
        )}
      </select>
      {value === 'Custom' &&
        custom.map((x, i) => (
          <input
            aria-label={i ? 'To' : 'From'}
            key={i}
            type="date"
            value={x}
            onChange={(e) =>
              change(custom.map((v, j) => (i === j ? e.target.value : v)))
            }
          />
        ))}
    </>
  );
}
export function Monthly({ rows, title, limit = 0 }) {
  const values = {};
  for (const x of [...rows].sort((a, b) => a.date.localeCompare(b.date))) {
    const month = x.date.slice(0, 7);
    values[month] = (values[month] || 0) + Number(x.amount);
  }
  return <Bars title={title} values={values} currency limit={limit} />;
}
export function LessonCredits({ values }) {
  const { purchased, extra, completed, late, reserved, remaining, available } =
    values;
  return (
    <Overview
      title="Lesson credits"
      groups={{
        'Lesson package': {
          'Purchased lessons': purchased,
          'Extra lessons': extra,
        },
        'Credits used': {
          'Completed lessons': completed,
          'Late cancellations': late,
        },
        'Lesson balance': {
          'Remaining lessons': remaining,
          'Reserved lessons': reserved,
        },
        'Booking availability': {
          'Available to book': available,
          'Total purchased': typeof purchased === 'number' && typeof extra === 'number' ? purchased + extra : '—',
        },
      }}
    />
  );
}
export function Stats({ values }) {
  return (
    <div className="metric-strip">
      {Object.entries(values).map(([name, value]) => (
        <div key={name}>
          <strong>{name}</strong>
          <span>{value}</span>
        </div>
      ))}
    </div>
  );
}
function Overview({ groups, title = 'School overview' }) {
  return (
    <section className="school-overview" aria-label={title}>
      {Object.entries(groups).map(([title, metrics]) => (
        <div key={title}>
          <h2>{title}</h2>
          <dl>
            {Object.entries(metrics).map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </section>
  );
}
export function Insights({ d, role, show, go, permit, reports }) {
  const [range, set] = useState('This month'),
    [custom, change] = useState([day(-7), day()]);
  const [from, to] = period(range, custom),
    filter = (a) => a.filter((x) => x.date >= from && x.date <= to);
  const lessons = filter(d.Lessons),
    payments = filter(d.Payments),
    leads = filter(d.Enquiries),
    tests = filter(d.RTO).filter(
      (x) =>
        x.status !== 'Scheduled' &&
        !d.RTO.some((y) => y.learner === x.learner && y.date < x.date),
    ),
    invoices = filter(d.Invoices).filter(
      (x) => !['Draft', 'Cancelled'].includes(x.status),
    ),
    balance = (x) => bill(d, x).balance,
    expenses = filter(d.Expenses);
  const by = (a, f) => Object.fromEntries(a.map((x) => [x.name, f(x.name)])),
    pct = (a, status) =>
      a.length
        ? Math.round(
            (a.filter((x) => x.status === status).length / a.length) * 100,
          ) + '%'
        : '—';
  const today = d.Lessons.filter((x) => x.date === day() && active(x)).sort(
    (a, b) => a.time.localeCompare(b.time),
  );
  const [missedExpanded, setMissedExpanded] = useState(false);
  const [breakdownExpanded, setBreakdownExpanded] = useState(false);
  const missedLessons =
    role === 'Receptionist'
      ? missedLearnerSlots(d).map((x) => ({
          ...expand(d, 'Lessons', x),
          attendance:
            x.status === 'No Show' && (!x.attendance || x.attendance === 'Pending')
              ? 'No Show'
              : x.attendance || '—',
        }))
      : [];
  const breakdownRecords =
    role === 'Receptionist' ? instructorBreakdownRecords(d) : [];
  const queue = (
    title,
    k,
    rows,
    {
      columns,
      emptyText = 'Nothing scheduled',
      expanded,
      onToggleExpand,
      onRowOpen,
    } = {},
  ) => {
    const remaining = onToggleExpand ? Math.max(0, rows.length - 5) : 0;
    const visibleRows =
      remaining > 0 && !expanded ? rows.slice(0, 5) : rows;
    return (
      <article>
        <div className="row">
          <h2>{title}</h2>
          <button onClick={() => go(k)}>View all →</button>
        </div>
        {!rows.length && <p>{emptyText}</p>}
        {rows.length > 0 && (
          <>
            <RecordTable
              title={title}
              columns={
                columns ||
                (role === 'Learner' && k === 'Lessons'
                  ? ['time', 'learningType', 'status']
                  : summaryColumns(k, title))
              }
              rows={
                columns
                  ? visibleRows
                  : visibleRows.map((x) => expand(d, k, x))
              }
              onOpen={(x) =>
                onRowOpen
                  ? onRowOpen(x)
                  : show(
                      k,
                      rows.find((y) => y.id === x.id),
                    )
              }
            />
            {remaining > 0 && (
              <button
                type="button"
                aria-expanded={expanded}
                onClick={onToggleExpand}
                style={{
                  width: '100%',
                  marginTop: '10px',
                  color: 'var(--accent)',
                  borderColor: 'transparent',
                  background: 'transparent',
                }}
              >
                {expanded ? 'Show less' : 'Show ' + remaining + ' more'}
              </button>
            )}
          </>
        )}
      </article>
    );
  };
  if (!['Owner', 'Accountant'].includes(role))
    return (
      <>
        {role === 'Learner' ? (
          <LessonCredits values={credits(d, 'Anaya Patil')} />
        ) : role === 'Instructor' ? (
          <Stats
            values={{
              'Teaching hours': hours(d, 'Meera Joshi'),
              'Lessons today': today.length,
            }}
          />
        ) : null}
        <div className="pair">
          {role === 'Mechanic' ? (
            queue('Reported vehicles', 'Vehicles', d.Vehicles)
          ) : role === 'Receptionist' ? (
            <>
              {queue('Missed Learner Slots', 'Lessons', missedLessons, {
                columns: [
                  'learner',
                  'date',
                  'time',
                  'instructor',
                  'learningType',
                  'attendance',
                ],
                emptyText: 'No missed learner slots',
                expanded: missedExpanded,
                onToggleExpand: () => setMissedExpanded((v) => !v),
                onRowOpen: (x) =>
                  show(
                    'Lessons',
                    d.Lessons.find((y) => y.id === x.id),
                  ),
              })}
              {queue('Vehicle Breakdown Status', 'Vehicles', breakdownRecords, {
                columns: [
                  'vehicleDisplay',
                  'issue',
                  'reporter',
                  'date',
                  'repairStatus',
                ],
                emptyText: 'No reported vehicle breakdowns',
                expanded: breakdownExpanded,
                onToggleExpand: () => setBreakdownExpanded((v) => !v),
                onRowOpen: (x) => {
                  const vehicle = find(d.Vehicles, x.vehicle);
                  if (vehicle.id) show('Vehicles', vehicle);
                },
              })}
            </>
          ) : (
            <>
              {queue('Today’s lessons', 'Lessons', today)}
              {role === 'Learner'
                ? queue('Licence status', 'Licences', d.Licences)
                : queue('Assessments', 'Progress', d.Progress)}
            </>
          )}
        </div>
      </>
    );
  const trend = list(8, (i) => {
      const date = day(-7 + i, to || day());
      return [
        date.slice(5),
        sum(
          payments.filter((x) => x.date === date),
          (x) => x.amount,
        ),
      ];
    }),
    max = Math.max(1, ...trend.map((x) => x[1]));
  return (
    <>
      <div className="tools">
        <Range {...{ value: range, set, custom, change }} />
        <small>
          From {from || 'first record'} to {to === '9999' ? 'latest' : to}
        </small>
      </div>
      <Overview
        groups={{
          Admissions: {
            'Active learners': d.Learners.filter((x) => x.status === 'Active')
              .length,
            'New enquiries': leads.length,
          },
          Lessons: {
            'Scheduled today': today.length,
            Completed: lessons.filter((x) => x.status === 'Completed').length,
          },
          Availability: {
            Vehicles: d.Vehicles.filter((x) => x.status === 'Available').length,
            Instructors: d.Instructors.filter(
              (x) => x.status === 'Available' && x.leave !== day(),
            ).length,
          },
          Finance: {
            Revenue: money(sum(payments, (x) => x.amount)),
            Outstanding: money(sum(invoices, balance)),
          },
        }}
      />
      <div className="pair">
        <article>
          <h2>Collections · last 8 days of range</h2>
          <div className="trend">
            {trend.map(([date, n]) => (
              <div key={date} tabIndex={0} aria-label={date + ' ' + money(n)} data-value={money(n)}>
                <div style={{ height: Math.max(1, (n / max) * 145) }} />
                <small>
                  {date.slice(3)}/{date.slice(0, 2)}
                </small>
              </div>
            ))}
          </div>
        </article>
        <Bars
          title="Revenue by course"
          currency
          values={by(d.Courses, (n) =>
            sum(
              payments.filter(
                (p) =>
                  find(
                    d.Learners,
                    d.Invoices.find((x) => x.id === p.invoice)?.learner,
                  ).course === n,
              ),
              (x) => x.amount,
            ),
          )}
        />
        {role === 'Owner' && !reports && (
          <>
            {permit('Lessons') && queue('Today’s schedule', 'Lessons', today)}
            {queue(
              'Recent enrollments',
              'Enrollments',
              filter(d.Enrollments).sort((a, b) =>
                b.date.localeCompare(a.date),
              ),
            )}
            {queue(
              'Upcoming RTO tests',
              'RTO',
              d.RTO.filter((x) => x.status === 'Scheduled'),
            )}
            {queue('Pending payments', 'Invoices', invoices.filter(balance))}
            {queue(
              'Licence expiry · 30 days',
              'Licences',
              d.Licences.filter((x) => validity(x).expiry <= day(30)),
            )}
            {queue(
              'Upcoming service',
              'Vehicles',
              [...d.Vehicles].sort((a, b) =>
                a.service.localeCompare(b.service),
              ),
            )}
            {queue(
              'Fleet alerts',
              'Vehicles',
              d.Vehicles.filter((x) => x.status === 'Breakdown'),
            )}
            {queue(
              'Instructor absences',
              'Instructors',
              d.Instructors.filter(
                (x) => x.status === 'Absent' || x.leave === day(),
              ),
            )}
          </>
        )}
      </div>
      <Stats
        values={{
          Conversion: pct(leads, 'Enrolled'),
          'First attempt pass': pct(tests, 'Passed'),
          'Licence completions': d.Licences.filter(
            (x) => x.status === 'Licence Completed',
          ).length,
          Expenses: money(sum(expenses, (x) => x.amount)),
        }}
      />
      <div className="pair">
        <Monthly
          title="Monthly revenue · all records"
          rows={d.Payments}
          limit={role === 'Accountant' ? 5 : 0}
        />
        <Monthly
          title="Monthly expenses · all records"
          rows={d.Expenses}
          limit={role === 'Accountant' ? 5 : 0}
        />
        <Bars
          title="Enrollments"
          limit={role === 'Accountant' ? 5 : 0}
          values={by(
            d.Courses,
            (n) => filter(d.Enrollments).filter((x) => x.course === n).length,
          )}
        />
        {role !== 'Accountant' && (
          <Bars
            title="Teaching hours"
            values={by(d.Instructors, (n) =>
              hours({ ...d, Lessons: lessons }, n),
            )}
          />
        )}
        <Bars
          title="Vehicle usage · lessons"
          limit={role === 'Accountant' ? 5 : 0}
          values={by(
            d.Vehicles,
            (n) =>
              lessons.filter((x) => x.vehicle === n && x.status === 'Completed')
                .length,
          )}
        />
        <Bars
          title="Running costs"
          currency
          limit={role === 'Accountant' ? 5 : 0}
          values={by(
            d.Vehicles,
            (n) =>
              sum(
                expenses.filter((x) => x.vehicle === n),
                (x) => x.amount,
              ) +
              sum(
                filter(d.Maintenance).filter((x) => x.vehicle === n),
                (x) => x.cost,
              ),
          )}
        />
      </div>
    </>
  );
}
