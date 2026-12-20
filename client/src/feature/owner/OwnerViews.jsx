import { useEffect, useState } from 'react';
import { Bars, Stats } from '../../Insights.jsx';
import { day, money } from '../../model.js';
import { Records } from '../../Records.jsx';
import { RecordTable, display, heading } from '../../RecordTable.jsx';
import { dateTimeLabel, schoolDate } from '../learner/learner.format.js';
import { downloadOwnerFile, loadOwnerLists, ownerError, readOwner } from './owner.api.js';
import { ownerDocumentActions, ownerHours, ownerPreference } from './owner.actions.js';
import { readable } from './OwnerForm.jsx';

const date = (value) => value?.slice(0, 10);
const name = (rows, id) => rows?.find((row) => row.id === id);
const booleanStatus = (value) => value ? 'Active' : 'Inactive';
const licenceStages = { ll_issued: 'Learner’s Licence Issued', rto_scheduled: 'RTO Test Scheduled' };
const map = {
  Learners: (r, d) => ({ name: r.full_name, instructor: name(d.InstructorProfiles, r.preferred_instructor_id)?.full_name,
    phone: r.phone, email: r.email, verified: readable(r.eligibility_status), status: readable(r.status), birth: date(r.dob),
    address: r.address, pickup: r.pickup_location, emergency: r.emergency_contact_phone,
    course: d.Enrollments?.filter((e) => e.learner_id === r.id && e.status === 'active').map((e) => e.course_name).filter(Boolean).join(', ') }),
  Courses: (r, d) => ({ name: r.name, price: r.base_price, lessons: r.included_lessons,
    minutes: r.lesson_duration_minutes, type: readable(r.vehicle_type), services: r.description, status: booleanStatus(r.is_active),
    active: d.Enrollments?.filter((e) => e.course_id === r.id && e.status === 'active').length }),
  Enrollments: (r, d) => ({ learner: name(d.Learners, r.learner_id)?.full_name, course: r.course_name,
    date: date(r.enrolled_at), plan: readable(r.payment_plan), price: r.agreed_price,
    status: readable(r.status), verified: readable(r.documents_status), lessons: r.included_lessons }),
  Instructors: (r) => ({ name: r.full_name, status: !r.is_active ? 'Inactive' :
    !r.profile_id ? 'Profile setup pending' : r.status === 'active' ? 'Available' : readable(r.status),
    phone: r.phone, rate: r.hourly_rate, email: r.email,
    qualification: [r.can_teach_car && 'Car', r.can_teach_scooter && 'Scooter'].filter(Boolean).join(', ') }),
  Licences: (r, d) => ({ learner: name(d.Learners, r.learner_id)?.full_name, reference: r.learner_licence_reference ?? r.application_reference,
    issued: date(r.issued_on), eligible: date(r.eligible_on), expiry: date(r.expires_on),
    status: licenceStages[r.status] || readable(r.status), verified: readable(r.document_status) }),
  RTO: (r, d, tz) => ({ learner: name(d.Learners, name(d.Licences, r.licence_record_id)?.learner_id)?.full_name,
    date: schoolDate(r.scheduled_at, tz), instructor: r.instructor_name, vehicle: r.vehicle_name,
    status: readable(r.result), remarks: r.remarks, attempt: r.attempt_number }),
  Vehicles: (r, d) => ({ name: r.name, registration: r.registration_number, type: readable(r.vehicle_type), model: r.model,
    instructor: name(d.InstructorProfiles, r.assigned_instructor_id)?.full_name, odometer: r.odometer_km,
    status: readable(r.recorded_status || r.status), service: date(r.service_due_date),
    insurance: date(d.VehicleDocuments?.filter((doc) => doc.vehicle_id === r.id && doc.document_type === 'insurance')
      .sort((a, b) => (b.expires_on || '').localeCompare(a.expires_on || ''))[0]?.expires_on) }),
  Invoices: (r, d) => ({ learner: name(d.Learners, r.learner_id)?.full_name, reference: r.invoice_number, date: date(r.issued_on),
    due: date(r.due_on), total: r.total_amount, paid: r.paid_amount, balance: r.outstanding_amount,
    status: readable(r.payment_status || r.status), type: readable(r.invoice_type) }),
  Payments: (r, d, tz) => ({ learner: name(d.Learners, name(d.Invoices, r.invoice_id)?.learner_id)?.full_name,
    invoice: r.invoice_number, amount: r.amount, reference: r.payment_reference, method: readable(r.payment_method),
    date: schoolDate(r.paid_at, tz), status: readable(r.status) }),
  Expenses: (r, d) => ({ category: readable(r.category), vehicle: name(d.Vehicles, r.vehicle_id)?.name,
    date: date(r.expense_date), description: r.description, amount: r.amount, status: readable(r.status) }),
  Payroll: (r, d) => ({ instructor: name(d.InstructorProfiles, r.instructor_id)?.full_name, month: date(r.period_start)?.slice(0, 7),
    from: date(r.period_start), to: date(r.period_end), hours: r.teaching_minutes == null ? null : Number((Number(r.teaching_minutes) / 60).toFixed(2)),
    rate: r.hourly_rate, bonus: r.additional_payment, wages: r.amount, status: readable(r.status) }),
  Feedback: (r, d, tz) => ({ learner: name(d.Learners, r.learner_id)?.full_name,
    instructor: r.instructor_name, rating: r.rating, feedback: r.comment, date: schoolDate(r.created_at, tz), status: readable(r.status) }),
  Notifications: (r, _d, tz) => ({ message: r.message, date: schoolDate(r.created_at, tz),
    related: readable(r.entity_type), status: r.read_at ? 'Read' : 'Unread', channel: readable(r.channel) }),
  Settings: (r) => ({ name: r.school_name, address: r.school_address, phone: r.contact_phone,
    hours: Number(r.cancellation_notice_minutes) / 60, extraPrice: r.default_extra_lesson_price,
    gst: r.gst_rate == null ? null : r.gst_rate + '%', timezone: r.timezone, currency: r.currency }),
  Users: (r, d) => ({ name: r.full_name, email: r.email, phone: r.phone, status: booleanStatus(r.is_active),
    role: d.Memberships?.filter((item) => item.user_id === r.id).map((item) => name(d.Roles, item.role_id)?.name).filter(Boolean).join(', ') }),
};

export const ownerDependencies = {
  Learners: ['InstructorProfiles', 'Enrollments'], Courses: ['Enrollments'], Enrollments: ['Learners'],
  Licences: ['Learners'], RTO: ['Licences', 'Learners'], Vehicles: ['InstructorProfiles', 'VehicleDocuments'],
  Invoices: ['Learners'], Payments: ['Learners', 'Invoices'], Expenses: ['Vehicles'], Payroll: ['InstructorProfiles'],
  Feedback: ['Learners'], Users: ['Memberships', 'Roles'], Settings: ['Hours'],
};

const columns = {
  Enrollments: ['id', 'learner', 'course', 'date', 'plan', 'price', 'status'],
  Invoices: ['id', 'reference', 'learner', 'date', 'due', 'total', 'paid', 'balance', 'status'],
  RTO: ['id', 'learner', 'attempt', 'date', 'instructor', 'vehicle', 'status', 'remarks'],
  Settings: ['name', 'address', 'phone', 'hours', 'extraPrice', 'gst', 'timezone', 'currency'],
  Instructors: ['id', 'name', 'status', 'qualification', 'phone', 'email', 'rate'],
};

function project(module, row, data, timezone) {
  return { id: row.id, ...map[module](row, data, timezone) };
}

export function OwnerTable({ module, data, timezone, open, unavailable }) {
  const rows = data[module] || [];
  return <Records k={module} role="Owner"
    preparedRows={rows.map((row) => project(module, row, data, timezone))} unavailable={unavailable}
    tableColumns={columns[module]} show={(_module, selected) => open(module, rows.find((row) => row.id === selected.id))} />;
}

const sections = {
  Learners: [
    ['Enrollments', 'learner_id', 'Enrolments', ['enrollment_code', 'course_name', 'status']],
    ['LearnerDocuments', 'learner_id', 'Learner documents', ['file_name', 'document_type', 'status', 'expiry_date']],
    ['Licences', 'learner_id', 'Licences', ['application_reference', 'learner_licence_reference', 'status']],
    ['Invoices', 'learner_id', 'Invoices', ['invoice_number', 'total_amount', 'status']],
    ['Feedback', 'learner_id', 'Feedback', ['instructor_name', 'rating', 'comment', 'status']],
  ],
  Courses: [['Components', 'course_id', 'Course components', ['name', 'component_type', 'quantity', 'duration_minutes']]],
  Enrollments: [['LearnerDocuments', 'enrollment_id', 'Learner documents', ['file_name', 'document_type', 'status', 'expiry_date']]],
  Licences: [['RTO', 'licence_record_id', 'RTO tests', ['attempt_number', 'scheduled_at', 'result']]],
  Vehicles: [
    ['VehicleDocuments', 'vehicle_id', 'Vehicle documents', ['file_name', 'document_type', 'reference_number', 'expires_on']],
    ['Expenses', 'vehicle_id', 'Vehicle expenses', ['description', 'expense_date', 'amount']],
  ],
  Invoices: [
    ['Lines', 'invoice_id', 'Invoice lines', ['description', 'charge_type', 'quantity', 'unit_price', 'tax_amount']],
    ['Installments', 'invoice_id', 'Instalments', ['installment_number', 'due_on', 'amount']],
    ['Payments', 'invoice_id', 'Payments', ['payment_method', 'payment_reference', 'amount', 'paid_at']],
  ],
  Instructors: [
    ['Shifts', 'instructor_id', 'Shifts', ['weekday', 'shift_name', 'starts_at', 'ends_at', 'effective_from']],
    ['Leaves', 'instructor_id', 'Leave', ['starts_at', 'ends_at', 'reason', 'status']],
    ['Attendance', 'instructor_id', 'Attendance', ['attendance_date', 'check_in_at', 'check_out_at', 'status']],
    ['Learners', 'preferred_instructor_id', 'Assigned learners', ['full_name', 'learner_code', 'status']],
    ['Feedback', 'instructor_id', 'Feedback', ['rating', 'comment', 'status']],
  ],
};

const historyTables = {
  Learners: 'learners', Courses: 'courses', Enrollments: 'enrollments', Licences: 'licence_records',
  RTO: 'rto_tests', Vehicles: 'vehicles', Instructors: 'instructors', Invoices: 'invoices', Payments: 'payments',
  Expenses: 'expenses', Payroll: 'payroll_items', Settings: 'school_settings', Users: 'users', Feedback: 'feedback',
};

const openableChildren = ['Learners', 'Enrollments', 'Licences', 'Invoices', 'Payments', 'Expenses', 'RTO', 'Feedback'];

function rawValue(key, value, timezone) {
  if (value == null || value === '') return '—';
  if (key.endsWith('_at') && typeof value === 'string' && value.includes('T')) {
    if (value.startsWith('1970-01-01')) return value.slice(11, 16);
    return dateTimeLabel(value, timezone);
  }
  if (key.endsWith('_on') || key.endsWith('_date') || key === 'effective_from') return date(value);
  if (['amount', 'unit_price', 'tax_amount'].includes(key)) return money(value);
  return String(value);
}

function OwnerChildRows({ section, records, timezone, onAction, open }) {
  const [error, setError] = useState('');
  const [resource, , title, fields] = section;
  const fileRoot = { LearnerDocuments: '/learner-documents', VehicleDocuments: '/vehicle-documents' }[resource];
  const canOpen = openableChildren.includes(resource);
  return <section className="my-3">
    <h3>{title}</h3>
    {error && <p role="alert">{error}</p>}
    <div className="scroll"><table aria-label={title}>
      <thead><tr>{fields.map((key) => <th scope="col" key={key}>{readable(key)}</th>)}
        {(fileRoot || canOpen) && <th scope="col">Actions</th>}</tr></thead>
      <tbody>
        {!records.length && <tr><td colSpan={fields.length + Number(Boolean(fileRoot || canOpen))}>—</td></tr>}
        {records.map((row) => <tr key={row.id}>
          {fields.map((key) => <td key={key}>{rawValue(key, row[key], timezone)}</td>)}
          {fileRoot && <td>
            {row.file_name && <button onClick={() => {
              setError('');
              downloadOwnerFile(`${fileRoot}/${row.id}/file`, row.file_name).catch((failure) => setError(ownerError(failure)));
            }}>Download</button>}
            {ownerDocumentActions[resource]?.(row).map((action) =>
              <button key={action.title} onClick={() => onAction(action)}>{action.title}</button>)}
          </td>}
          {canOpen && <td><button onClick={() => open(resource, row)}>Open record</button></td>}
        </tr>)}
      </tbody>
    </table></div>
  </section>;
}

export function OwnerDetail({ module, row, data, timezone, revision, actions, onAction, open }) {
  const [detail, setDetail] = useState(null);
  const [tab, setTab] = useState('Overview');
  const detailId = module === 'Instructors' ? row.profile_id : row.id;
  const resources = detailId ? sections[module] : undefined;
  const historyTable = detailId ? historyTables[module] : undefined;
  const section = resources?.find(([resource]) => resource === tab);
  const isHistory = tab === 'History';
  const showCredits = module === 'Enrollments' && tab === 'Overview';
  const fields = project(module, row, data, timezone);
  useEffect(() => {
    const controller = new AbortController();
    if (section || showCredits || isHistory) {
      const task = showCredits ? readOwner(`/enrollments/${row.id}/lesson-credits`, controller.signal)
        : loadOwnerLists([section?.[0] || 'Audits'], controller.signal);
      task.then((result) => {
        if (!controller.signal.aborted) setDetail({ tab, result });
      }).catch((error) => {
        if (!controller.signal.aborted) setDetail({ tab, error: ownerError(error) });
      });
    }
    return () => controller.abort();
  }, [section, showCredits, isHistory, tab, row.id, revision]);

  const current = detail?.tab === tab ? detail : null;
  return <>
    {(resources || historyTable) && <div className="tools" aria-label="Record views">
      {[['Overview', 'Overview'], ...(resources || []).map(([key, , title]) => [key, title]),
        ...(historyTable ? [['History', 'History']] : [])].map(([key, title]) =>
        <button key={key} className={key === tab ? 'selected' : ''} aria-pressed={key === tab} onClick={() => setTab(key)}>{title}</button>)}
    </div>}
    {tab === 'Overview' && <dl>{Object.entries(fields).map(([key, value]) => (
      <div key={key}><dt>{heading(module, key)}</dt><dd>{display(key, value)}</dd></div>
    ))}</dl>}
    {(section || showCredits || isHistory) && !current && <p role="status">Loading related records…</p>}
    {current?.error && <p role="alert">{current.error}</p>}
    {current?.result && showCredits && <Stats values={{ Granted: current.result.granted_credits, Consumed: current.result.consumed_credits,
      Reserved: current.result.reserved_credits, Available: current.result.available_credits }} />}
    {section && current?.result && <OwnerChildRows key={section[0]} section={section} timezone={timezone}
      records={current.result[section[0]].filter((item) => item[section[1]] === detailId)} onAction={onAction} open={open} />}
    {isHistory && current?.result && <OwnerChildRows section={['Audits', 'entity_id', 'History', ['operation', 'created_at']]}
      timezone={timezone} records={current.result.Audits.filter((item) =>
        item.entity_type === historyTable && item.entity_id === detailId)} />}
    {module === 'Settings' && tab === 'Overview' && <section>
      <h3>Operating hours</h3>
      {(data.Hours || []).map((item) => <p key={item.id}>
        <button onClick={() => onAction(ownerHours, item)}>
          {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][item.weekday - 1]}
        </button>{' '}{item.is_closed ? 'Closed' : `${rawValue('opens_at', item.opens_at, timezone)} – ${rawValue('closes_at', item.closes_at, timezone)}`}
      </p>)}
    </section>}
    <footer>{actions.map((action) => <button key={action.title} onClick={() => onAction(action)}>{action.title}</button>)}
      <button onClick={() => window.print()}>Print</button>
    </footer>
  </>;
}

export function OwnerNotificationPreferences({ preferences, onAction }) {
  return <div className="tools">
    <button onClick={() => onAction(ownerPreference, { enabled: true })}>Reminder preferences</button>
    {preferences.map((item) => <button key={item.id} onClick={() => onAction(ownerPreference, item)}>
      {readable(item.category)} · {readable(item.channel)} · {item.enabled ? 'Enabled' : 'Disabled'}
    </button>)}
  </div>;
}

const queues = [
  ['Recent enrolments', 'Enrollments', 'recent_enrollments', (r) => ({ learner: r.learner_name, course: r.course_name, status: readable(r.status) })],
  ['Upcoming RTO tests', 'RTO', 'upcoming_tests', (r, tz) => ({ date: schoolDate(r.scheduled_at, tz), attempt: r.attempt_number })],
  ['Pending payments', 'Invoices', 'pending_invoices', (r) => ({ invoice: r.invoice_number, balance: r.outstanding_amount, status: readable(r.payment_status) })],
  ['Licence expiry', 'Licences', 'expiring_licences', (r) => ({ expiry: date(r.expires_on), status: readable(r.status) })],
  ['Fleet alerts', 'Vehicles', 'fleet_attention', (r) => ({ name: r.name, service: date(r.service_due_date), status: readable(r.status) })],
  ['Instructor absences', 'Instructors', 'instructor_absences', (r) => ({ name: r.full_name, status: readable(r.status) })],
];

export function OwnerDashboard({ overview, data, go }) {
  return <>
    <Stats values={{
      'Active learners': data.Learners ? data.Learners.filter((row) => row.status === 'active').length : '—',
      'Available vehicles': data.Vehicles ? data.Vehicles.filter((row) => row.recorded_status === 'available').length : '—',
      'Outstanding invoices': data.Invoices ? money(data.Invoices.filter((row) => row.status === 'issued')
        .reduce((total, row) => total + Number(row.outstanding_amount), 0)) : '—',
    }} />
    <div className="pair">
      {queues.map(([title, module, key, transform]) => {
        const rows = (overview?.[key] || []).map((row) => ({ id: row.id, ...transform(row, overview?.timezone) }));
        const headings = Object.keys(transform({ scheduled_at: null }, overview?.timezone));
        return <article key={key}>
          <div className="row"><h2>{title}</h2><button onClick={() => go(module)}>View all →</button></div>
          <RecordTable title={title} columns={headings} rows={rows} placeholders onOpen={(row) => go(module, row.id)} />
        </article>;
      })}
    </div>
  </>;
}

export const reportModules = ['Enrollments', 'Payments', 'Invoices', 'Expenses', 'Vehicles', 'Instructors', 'Licences', 'RTO'];

export function OwnerReports({ timezone, revision, report, setReport, showReportPicker = true }) {
  const today = schoolDate(new Date(), timezone) || day();
  const [from, setFrom] = useState(today.slice(0, 8) + '01');
  const [to, setTo] = useState(today);
  const [range, apply] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    readOwner('/reports/activity', controller.signal, range).then((data) => {
      if (!controller.signal.aborted) setResult({ range, revision, data });
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(ownerError(failure));
    });
    return () => controller.abort();
  }, [range, revision]);
  const activity = result?.range === range && result?.revision === revision ? result.data : null;
  return <>
    <form className="tools" onSubmit={(event) => {
      event.preventDefault();
      setError('');
      apply({ from, to });
    }}>
      <label>From <input type="date" required value={from} onChange={(event) => setFrom(event.target.value)} /></label>
      <label>To <input type="date" required min={from} value={to} onChange={(event) => setTo(event.target.value)} /></label>
      <button type="submit">Apply dates</button>
      {showReportPicker && <label>Report <select aria-label="Report" value={report} onChange={(event) => setReport(event.target.value)}>
        {reportModules.map((module) => <option key={module}>{module}</option>)}
      </select></label>}
    </form>
    {error && <p role="alert">{error}</p>}
    {!error && !activity && <p role="status">Loading report activity…</p>}
    {activity && <p>{activity.from} – {activity.to}</p>}
    <div className="pair">
      <Bars title="Monthly revenue" currency values={Object.fromEntries((activity?.monthly || []).map((row) => [row.month, Number(row.revenue)]))} />
      <Bars title="Monthly expenses" currency values={Object.fromEntries((activity?.monthly || []).map((row) => [row.month, Number(row.expenses)]))} />
      <Bars title="Enrolments by course" values={Object.fromEntries((activity?.enrollments || []).map((row) => [row.name, Number(row.enrollment_count)]))} />
      <Bars title="Teaching hours" values={Object.fromEntries((activity?.instructors || []).map((row) =>
        [row.full_name, Number((Number(row.teaching_minutes) / 60).toFixed(2))]))} />
      <Bars title="Vehicle usage · completed lessons" values={Object.fromEntries((activity?.vehicles || []).map((row) => [row.name, Number(row.completed_lessons)]))} />
      <Bars title="Vehicle running costs" currency values={Object.fromEntries((activity?.vehicles || []).map((row) => [row.name, Number(row.running_cost)]))} />
    </div>
  </>;
}
