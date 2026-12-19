import { useState } from 'react';
import { fields, day, list, find, money, statuses, active } from './model';
import { period, Range } from './Insights';
import { label } from './Editor';
import { bill, clock, minutes, course, validity, hours } from './operations';
export function expand(d, k, x) {
  if (k === 'Invoices') return { ...x, ...bill(d, x) };
  if (k === 'Payments')
    return {
      ...x,
      learner: d.Invoices.find((y) => y.id === x.invoice)?.learner,
    };
  if (k === 'Licences')
    return {
      ...x,
      ...validity(x),
      warning:
        validity(x).expiry < day()
          ? 'Expired'
          : validity(x).expiry <= day(30)
            ? 'Expires soon'
            : '',
    };
  if (k === 'Courses')
    return {
      ...x,
      active: d.Learners.filter(
        (y) => y.course === x.name && y.status === 'Active',
      ).length,
    };
  if (k === 'Lessons')
    return {
      ...x,
      course: course(d, x).name,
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
  const color = /Failed|Cancelled|Overdue|Breakdown|Expired|Absent/.test(value)
    ? 'error'
    : /Paid|Completed|Active|Available|Passed/.test(value) &&
        value !== 'Partially Paid'
      ? 'success'
      : /Pending|Scheduled|Unpaid|Maintenance|Partial/.test(value)
        ? 'warning'
        : 'primary';
  return (
    <span className="badge" style={{ color: 'var(--color-' + color + ')' }}>
      {color === 'error' ? '!' : '●'} {value}
    </span>
  );
}
export const display = (f, v) =>
  [
    'amount',
    'price',
    'balance',
    'paid',
    'total',
    'government',
    'initial',
    'wages',
    'cost',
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
export function Records({ d, k, show, edit, can, role }) {
  const [query, q] = useState(''),
    [filters, set] = useState({}),
    [sort, order] = useState(''),
    [page, p] = useState(0),
    [view, switchTo] = useState(k === 'Lessons' ? 'Week' : 'Table'),
    [date, move] = useState(day()),
    [range, choose] = useState('All dates'),
    [custom, change] = useState([day(), day()]);
  const all = d[k].map((x) => expand(d, k, x)),
    [from, to] = period(range, custom);
  const rows = all
    .filter(
      (x) =>
        Object.entries(filters).every(([f, v]) => !v || x[f] === v) &&
        (!x.date || (x.date >= from && x.date <= to)) &&
        Object.values(x).some((v) =>
          String(v).toLowerCase().includes(query.toLowerCase()),
        ),
    )
    .sort((a, b) =>
      sort
        ? String(a[sort.replace('-', '')]).localeCompare(
            String(b[sort.replace('-', '')]),
            'en',
            { numeric: true },
          ) * (sort.startsWith('-') ? -1 : 1)
        : 0,
    );
  const views = ['Lessons', 'Trials'].includes(k)
    ? ['Day', 'Week', 'Month', 'Instructor', 'Vehicle', 'Learner', 'Table']
    : ['Enquiries', 'Licences'].includes(k)
      ? ['Table', 'Pipeline']
      : ['Table'];
  const cols = [
    ...new Set([
      'id',
      ...fields[k].split(' ').slice(0, 5),
      ...({
        Invoices: ['total', 'paid', 'balance'],
        Licences: ['expiry', 'warning'],
        Payroll: ['hours', 'wages'],
        Instructors: ['hours', 'workload'],
        Courses: ['active'],
        Enquiries: ['date', 'staff', 'timing'],
      }[k] || []),
      'status',
    ]),
  ].filter((f) => all.some((x) => x[f] !== undefined));
  function csv() {
    const url = URL.createObjectURL(
      new Blob(
        [
          [cols, ...rows.map((x) => cols.map((f) => x[f]))]
            .map((line) =>
              line
                .map(
                  (v) =>
                    '"' +
                    String(v ?? '')
                      .replace(/^([=+@-])/, "'$1")
                      .replaceAll('"', '""') +
                    '"',
                )
                .join(','),
            )
            .join('\n'),
        ],
        { type: 'text/csv' },
      ),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = k + '.csv';
    a.click();
    URL.revokeObjectURL(url);
  }
  const size =
      view === 'Month'
        ? new Date(+date.slice(0, 4), +date.slice(5, 7), 0).getDate()
        : view === 'Week'
          ? 7
          : 1,
    start = view === 'Month' ? date.slice(0, 8) + '01' : date;
  const group =
    view === 'Pipeline'
      ? 'status'
      : size === 1 && view !== 'Day'
        ? view.toLowerCase()
        : 'date';
  const buckets =
    group === 'date'
      ? list(size, (i) => day(i, start))
      : group === 'status'
        ? statuses[k]?.split('|') || []
        : [
            ...new Set(
              rows.filter((x) => x.date === date).map((x) => x[group]),
            ),
          ];
  const offset = page * 12 >= rows.length ? 0 : page * 12;
  return (
    <>
      <div className="tools">
        {views.length > 1 &&
          views.map((v) => (
            <button
              key={v}
              className={v === view ? 'selected' : ''}
              onClick={() => switchTo(v)}
            >
              {v}
            </button>
          ))}
      </div>
      <div className="tools">
        <input
          placeholder={'Search ' + k.toLowerCase()}
          aria-label="Search records"
          value={query}
          onChange={(e) => {
            q(e.target.value);
            p(0);
          }}
        />
        {['status', 'course', 'vehicle', 'instructor']
          .filter((f) => all.some((x) => x[f]))
          .map((f) => (
            <select
              aria-label={label(f)}
              key={f}
              onChange={(e) => {
                set({ ...filters, [f]: e.target.value });
                p(0);
              }}
            >
              <option value="">All · {label(f)}</option>
              {[...new Set(all.map((x) => x[f]).filter(Boolean))].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          ))}
        {view === 'Table' ? (
          <>
            {fields[k].includes('date') && (
              <Range {...{ value: range, set: choose, custom, change }} />
            )}
            <button onClick={csv}>Export CSV</button>
            <button onClick={() => print()}>Print</button>
          </>
        ) : (
          view !== 'Pipeline' && (
            <>
              <button
                onClick={() => move(day(view === 'Month' ? -1 : -size, start))}
              >
                ←
              </button>
              <input
                type="date"
                aria-label="Calendar date"
                value={date}
                onChange={(e) => e.target.value && move(e.target.value)}
              />
              <button onClick={() => move(day(size, start))}>→</button>
              <button onClick={() => move(day())}>Today</button>
            </>
          )
        )}
      </div>
      {view === 'Table' ? (
        <>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Open</th>
                  {cols.map((f) => (
                    <th key={f}>
                      <button onClick={() => order(sort === f ? '-' + f : f)}>
                        {label(f)}{' '}
                        {sort === f ? '↑' : sort === '-' + f ? '↓' : ''}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(offset, offset + 12).map((x) => (
                  <tr
                    key={x.id}
                    onClick={() =>
                      show(
                        k,
                        d[k].find((y) => y.id === x.id),
                      )
                    }
                  >
                    <td>
                      <button aria-label={'Open ' + x.id}>•••</button>
                    </td>
                    {cols.map((f) => (
                      <td key={f}>
                        {f === 'status' || (f === 'warning' && x[f]) ? (
                          <Badge value={x[f]} />
                        ) : (
                          display(f, x[f])
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <footer>
            {rows.length} records
            <button disabled={!offset} onClick={() => p(offset / 12 - 1)}>
              Previous
            </button>
            {offset / 12 + 1}
            <button
              disabled={offset + 12 >= rows.length}
              onClick={() => p(offset / 12 + 1)}
            >
              Next
            </button>
          </footer>
        </>
      ) : (
        <div className={'board ' + (view === 'Month' ? 'month' : '')}>
          {buckets.map((b) => (
            <section key={b}>
              <h3>
                {group === 'date'
                  ? new Date(b).toLocaleDateString('en-IN', {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                    })
                  : b}
              </h3>
              {rows
                .filter(
                  (x) =>
                    x[group] === b &&
                    (group === 'date' || group === 'status' || x.date === date),
                )
                .sort((a, b) => a.time?.localeCompare(b.time))
                .map((x) => (
                  <button
                    key={x.id}
                    onClick={() =>
                      show(
                        k,
                        d[k].find((y) => y.id === x.id),
                      )
                    }
                  >
                    <strong>
                      {x.time} {x.name || x.learner}
                    </strong>
                    <small>
                      {x.instructor || x.course} · {x.vehicle || x.phone}
                    </small>
                    <Badge value={x.status} />
                  </button>
                ))}
              {group === 'date' && can(k) && role !== 'Instructor' && (
                <button onClick={() => edit(k, { date: b })}>+ Book</button>
              )}
            </section>
          ))}
        </div>
      )}
      {(!rows.length || (!buckets.length && view !== 'Table')) && (
        <article>No matching records. Try a different date or filter.</article>
      )}
    </>
  );
}
