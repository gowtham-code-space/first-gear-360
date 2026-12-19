import { useEffect, useState } from 'react';
import { dashboard, financeError, invoiceDetails } from './api/accountant';
import { Bars, Overview, Range, Stats } from './Insights';
import { day, money } from './model';

export function AccountantDashboard({ initial }) {
  const [range, set] = useState('This month');
  const [custom, change] = useState([day(-7), day()]);
  const [data, update] = useState(initial);
  const [error, fail] = useState('');
  useEffect(() => {
    fail('');
    if (range === 'This month') {
      update(initial);
      return;
    }
    update(null);
    if (range === 'Custom' && (!custom.every(Boolean) || custom[0] > custom[1])) {
      fail('Select a valid date range.');
      return;
    }
    const request = new AbortController();
    dashboard(range, custom, request.signal).then(update).catch((e) => {
      if (!request.signal.aborted) fail(financeError(e));
    });
    return () => request.abort();
  }, [initial, range, custom]);

  const overview = data?.overview;
  const stats = data?.summary;
  const chart = (list, key = 'amount', label = 'name') =>
    Object.fromEntries(list.map((row) => [row[label], Number(row[key])]));
  const max = Math.max(1, ...(data?.collections_trend || []).map((x) => Number(x.amount)));
  return (
    <>
      <div className="tools">
        <Range {...{ value: range, set, custom, change }} />
        {data && <small>From {data.range.from || 'first record'} to {data.range.to}</small>}
      </div>
      {error ? <p role="alert">{error}</p> : !data ? <p role="status">Loading dashboard...</p> : (
        <>
          <Overview groups={{
            Finance: { Revenue: money(overview.finance.revenue), Outstanding: money(overview.finance.outstanding) },
            Admissions: { 'Active learners': overview.admissions.active_learners, 'New enquiries': overview.admissions.new_enquiries },
            Lessons: { 'Scheduled today': overview.lessons.scheduled_today, Completed: overview.lessons.completed },
            Availability: { Vehicles: overview.availability.vehicles, Instructors: overview.availability.instructors },
          }} />
          <div className="pair">
            <article>
              <h2>Collections</h2>
              <div className="trend">
                {data.collections_trend.map(({ date, amount }) => (
                  <div key={date} tabIndex={0} aria-label={date + ' ' + money(amount)} data-value={money(amount)}>
                    <div style={{ height: Math.max(1, Number(amount) / max * 145) }} />
                    <small>{date.slice(8, 10)}/{date.slice(5, 7)}</small>
                  </div>
                ))}
              </div>
            </article>
            <Bars title="Revenue by course" currency values={chart(data.revenue_by_course)} />
          </div>
          <Stats values={{
            Conversion: stats.conversion_rate == null ? '-' : stats.conversion_rate + '%',
            'First attempt pass': stats.first_attempt_pass_rate == null ? '-' : stats.first_attempt_pass_rate + '%',
            'Licence completions': stats.licence_completions, Expenses: money(stats.total_expenses),
          }} />
          <div className="pair">
            <Bars title="Monthly revenue" currency values={chart(data.monthly_revenue, 'amount', 'month')} limit={5} />
            <Bars title="Monthly expenses" currency values={chart(data.monthly_expenses, 'amount', 'month')} limit={5} />
            <Bars title="Enrollments" values={chart(data.enrollments_by_course, 'count')} limit={5} />
            <Bars title="Vehicle usage" values={chart(data.vehicle_usage, 'completed_lessons')} limit={5} />
            <Bars title="Running costs" currency values={chart(data.vehicle_costs)} limit={5} />
          </div>
        </>
      )}
    </>
  );
}

export function InvoiceLines({ id }) {
  const [detail, set] = useState(null);
  const [error, fail] = useState('');
  useEffect(() => {
    const request = new AbortController();
    invoiceDetails(id, request.signal).then(set).catch((e) => {
      if (!request.signal.aborted) fail(financeError(e));
    });
    return () => request.abort();
  }, [id]);
  if (error) return <p role="alert">{error}</p>;
  if (!detail) return <p role="status">Loading invoice...</p>;
  return (
    <dl>
      {detail.lines.map((line) => (
        <div key={line.id}><dt>{line.description}</dt>
          <dd>{line.quantity} x {money(line.unit_price)} = {money(line.line_total)}</dd>
        </div>
      ))}
      {detail.installments.map((item) => (
        <div key={'due-' + item.id}><dt>Due {item.due_on.slice(0, 10)}</dt>
          <dd>{money(item.amount)} ({item.status})</dd>
        </div>
      ))}
    </dl>
  );
}
