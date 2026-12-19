import { useState } from 'react';
import { fields, day, list, statuses } from './model';
import { period, Range } from './Insights';
import { Badge, RecordTable, expand, columnsFor, numeric } from './RecordTable';
import { label } from './Editor';
import { SearchableSelect } from './components/ui/SearchableSelect';
import { vehicleUsage } from './operations';
export function Records({ d, k, show, edit, can, role }) {
  const [query, q] = useState(''),
    [filters, set] = useState({}),
    [sort, order] = useState(''),
    [page, p] = useState(0),
    [view, switchTo] = useState(k === 'Lessons' ? 'Week' : 'Table'),
    [date, move] = useState(day()),
    [range, choose] = useState('All dates'),
    [custom, change] = useState([day(), day()]);
  const receptionistVehicles = role === 'Receptionist' && k === 'Vehicles';
  const all = d[k].map((x) =>
      receptionistVehicles
        ? { ...expand(d, k, x), ...vehicleUsage(d, x) }
        : expand(d, k, x),
    ),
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
    .sort((a, b) => {
      if (!sort) return 0;
      const f = sort.replace('-', '');
      const delta = numeric.has(f)
        ? Number(a[f] || 0) - Number(b[f] || 0)
        : String(a[f] ?? '').localeCompare(String(b[f] ?? ''), 'en', {
            numeric: true,
          });
      return sort.startsWith('-') ? -delta : delta;
    });
  const learnerLessons = role === 'Learner' && k === 'Lessons';
  const learnerLicences = role === 'Learner' && k === 'Licences';
  const instructorLearners = role === 'Instructor' && k === 'Learners';
  const instructorProgress = role === 'Instructor' && k === 'Progress';
  const views = ['Lessons', 'Trials'].includes(k)
    ? learnerLessons
      ? ['Day', 'Week', 'Month', 'Instructor', 'Learning Type', 'Table']
      : ['Day', 'Week', 'Month', 'Instructor', 'Vehicle', 'Learner', 'Table']
    : k === 'Enquiries' || (k === 'Licences' && !learnerLicences)
      ? ['Table', 'Pipeline']
      : ['Table'];
  const cols = learnerLessons
    ? columnsFor(k).map((c) => (c === 'vehicle' ? 'learningType' : c))
    : learnerLicences
      ? [
          'reference',
          'issued',
          'eligible',
          'expiry',
          'verified',
          'status',
          'remarks',
          'warning',
        ]
      : instructorLearners
        ? columnsFor(k).filter((c) => c !== 'verified')
        : receptionistVehicles
          ? [
              'id',
              'name',
              'registration',
              'type',
              'currentStatus',
              'assignedInstructor',
              'assignedLearner',
              'slotTiming',
              'lessonStatus',
            ]
          : columnsFor(k);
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
      : view === 'Learning Type'
        ? 'learningType'
        : size === 1 && view !== 'Day'
          ? view.toLowerCase()
          : 'date';
  const buckets =
    group === 'date'
      ? list(size, (i) => day(i, start))
      : group === 'status'
        ? statuses[k]?.split('|') || []
        : group === 'learningType'
          ? ['Car + Bike', 'Car', 'Bike']
          : [
              ...new Set(
                rows.filter((x) => x.date === date).map((x) => x[group]),
              ),
            ];
  const today = day();
  const offset = page * 12 >= rows.length ? 0 : page * 12;
  return (
    <>
      <div className="tools views" role="group" aria-label="Record view">
        {views.length > 1 &&
          views.map((v) => (
            <button
              key={v}
              aria-pressed={v === view}
              className={v === view ? 'selected' : ''}
              onClick={() => switchTo(v)}
            >
              {v}
            </button>
          ))}
      </div>
      {!learnerLicences && (
        <div className="tools record-tools">
          {view === 'Table' && <small className="record-count">{rows.length} records</small>}
          <input
            placeholder={'Search ' + k.toLowerCase()}
            aria-label="Search records"
            value={query}
            onChange={(e) => {
              q(e.target.value);
              p(0);
            }}
          />
          {(learnerLessons
            ? ['status', 'learningType', 'instructor']
            : ['status', 'course', 'vehicle', 'instructor']
          )
            .filter((f) => all.some((x) => x[f]))
            .map((f) => {
              const opts =
                f === 'learningType'
                  ? ['Car + Bike', 'Car', 'Bike']
                  : [...new Set(all.map((x) => x[f]).filter(Boolean))];
              const fieldLabel =
                f === 'learningType' ? 'Learning Type' : label(f);
              const allLabel =
                f === 'learningType'
                  ? 'All Learning Types'
                  : 'All · ' + label(f);
              if (role === 'Learner' || instructorProgress) {
                return (
                  <SearchableSelect
                    key={f}
                    ariaLabel={fieldLabel}
                    value={filters[f] || ''}
                    searchableThreshold={instructorProgress ? 0 : 10}
                    className={filters[f] ? 'selected' : ''}
                    onChange={(nextValue) => {
                      set({ ...filters, [f]: nextValue });
                      p(0);
                    }}
                    options={[
                      { value: '', label: allLabel },
                      ...opts.map((v) => ({ value: v, label: v })),
                    ]}
                  />
                );
              }
              return (
                <select
                  aria-label={fieldLabel}
                  value={filters[f] || ''}
                  className={filters[f] ? 'selected' : ''}
                  key={f}
                  onChange={(e) => {
                    set({ ...filters, [f]: e.target.value });
                    p(0);
                  }}
                >
                  <option value="">{allLabel}</option>
                  {opts.map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              );
            })}
          {(query ||
            Object.values(filters).some(Boolean) ||
            range !== 'All dates') && (
            <button
              onClick={() => {
                q('');
                set({});
                choose('All dates');
                p(0);
              }}
            >
              Clear filters
            </button>
          )}
          {view === 'Table' ? (
            <>
              {fields[k].includes('date') && (
                <Range {...{ value: range, set: choose, custom, change }} />
              )}
              {!instructorLearners && (
                <div className="record-actions">
                  <button onClick={csv}>Export CSV</button>
                  <button onClick={() => print()}>Print</button>
                </div>
              )}
            </>
          ) : (
            view !== 'Pipeline' && (
              <div className="calendar-controls" role="group" aria-label="Calendar navigation">
                <button
                  aria-label="Previous period"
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
                <button
                  aria-label="Next period"
                  onClick={() => move(day(size, start))}
                >
                  →
                </button>
                <button onClick={() => move(day())}>Today</button>
              </div>
            )
          )}
        </div>
      )}
      {view === 'Table' ? (
        <>
          <RecordTable
            title={k}
            columns={cols}
            rows={rows.slice(offset, offset + 12)}
            sort={sort}
            order={(f) => {
              order(f);
              p(0);
            }}
            onOpen={(x) =>
              show(
                k,
                d[k].find((y) => y.id === x.id),
              )
            }
          />
          <footer className="record-pages">
            <span aria-live="polite">
              {rows.length
                ? offset +
                  1 +
                  '–' +
                  Math.min(offset + 12, rows.length) +
                  ' of ' +
                  rows.length
                : '0'}{' '}
              records
            </span>
            <button disabled={!offset} onClick={() => p(offset / 12 - 1)}>
              Previous
            </button>
            Page {offset / 12 + 1} of {Math.max(1, Math.ceil(rows.length / 12))}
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
          {buckets.map((b) => {
            const items = rows.filter(
              (x) => x[group] === b &&
                (group === 'date' || group === 'status' || x.date === date),
            );
            return (
              <section
                key={b}
                aria-current={group === 'date' && b === today ? 'date' : undefined}
              >
                <h3>
                  {group === 'date'
                    ? new Date(b).toLocaleDateString('en-IN', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })
                    : b}
                  <small>{items.length}</small>
                </h3>
                {!items.length && <small>No records</small>}
                <BookingList
                  key={view + date}
                  compact={k === 'Lessons'}
                  learnerView={learnerLessons}
                  items={items.sort((a, b) => a.time?.localeCompare(b.time))}
                  onOpen={(x) => show(k, d[k].find((y) => y.id === x.id))}
                />
                {group === 'date' && can(k) && role !== 'Instructor' && (
                  <button onClick={() => edit(k, { date: b })}>+ Book</button>
                )}
              </section>
            );
          })}
        </div>
      )}
      {(!rows.length || (!buckets.length && view !== 'Table')) && (
        <article role="status">No matching records. Try a different date or filter.</article>
      )}
    </>
  );
}

const previewSize = 3;

function BookingList({ items, compact, learnerView, onOpen }) {
  const [expanded, setExpanded] = useState(false);
  const remaining = compact ? items.length - previewSize : 0;
  const visible =
    remaining > 0 && !expanded ? items.slice(0, previewSize) : items;
  return (
    <>
      {visible.map((x) => (
        <button key={x.id} onClick={() => onOpen(x)}>
          <strong>
            {x.time && <time>{x.time}{x.end && ' – ' + x.end}</time>}
            {x.name || x.learner}
          </strong>
          <small>
            {x.instructor || x.course} ·{' '}
            {learnerView ? x.learningType : x.vehicle || x.phone}
          </small>
          <Badge value={x.status} />
        </button>
      ))}

      {remaining > 0 && (
        <button
          className="more-lessons"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? 'Show less' : 'Show ' + remaining + ' more'}
        </button>
      )}
    </>
  );
}
