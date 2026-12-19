import { LessonCredits } from '../../Insights.jsx';
import { RecordTable, summaryColumns } from '../../RecordTable.jsx';
import { Records } from '../../Records.jsx';
import { amountLabel, dateLabel, dateTimeLabel, humanize, schoolDate, schoolTime } from './learner.format.js';

export const titles = {
  Dashboard: 'Dashboard', Profile: 'My profile', Courses: 'Courses', Enrollments: 'Enrolments',
  Documents: 'Documents', Lessons: 'Lesson Calendar', Progress: 'Learner Progress', Practice: 'Practice Tests',
  Attempts: 'Test Results', Licences: 'Licence Management', RTO: 'RTO Tests', Invoices: 'Invoices',
  Payments: 'Payments', Feedback: 'Feedback', Notifications: 'Notifications',
};

export const learnerGroups = {
  Admissions: ['Profile', 'Courses', 'Enrollments', 'Documents'],
  Training: ['Lessons', 'Progress', 'Practice', 'Attempts'],
  Licensing: ['Licences', 'RTO'],
  Finance: ['Invoices', 'Payments'],
  Communication: ['Feedback', 'Notifications'],
};

const value = (field) => (row) => row[field] ?? '—';
const status = (field) => (row) => humanize(row[field]);
const date = (field) => (row) => dateLabel(row[field]);
const dateTime = (field) => (row, ctx) => dateTimeLabel(row[field], ctx.timezone);
const total = (field) => (row) => amountLabel(row[field], row.currency);
const courseName = (row, ctx) => row.course_name ?? ctx.courses.find((course) => course.id === row.course_id)?.name ?? '—';
const bookedTerms = (course, context) => context.enrollments.findLast((item) =>
  item.course_id === course.id && item.status === 'active') ?? context.enrollments.findLast((item) =>
  item.course_id === course.id && item.status === 'completed');
const score = (row) => row.score_percent == null ? '—' : `${row.score_percent}%`;

const columns = {
  Courses: [['Course', value('name')], ['Vehicle', status('vehicle_type')],
    ['Price', (row, ctx) => amountLabel(bookedTerms(row, ctx)?.agreed_price)],
    ['Included lessons', (row, ctx) => bookedTerms(row, ctx)?.included_lessons ?? '—'],
    ['Minutes per lesson', (row, ctx) => bookedTerms(row, ctx)?.lesson_duration_minutes ?? '—']],
  Enrollments: [['Enrolment', value('enrollment_code')], ['Course', courseName], ['Status', status('status')],
    ['Documents', status('documents_status')], ['Enrolled', date('enrolled_at')]],
  Documents: [['File', value('file_name')], ['Document', status('document_type')], ['Status', status('status')],
    ['Expiry date', date('expiry_date')]],
  Lessons: [['Lesson', status('lesson_type')], ['Starts', dateTime('starts_at')], ['Instructor', value('instructor_name')],
    ['Status', status('status')], ['Attendance', status('attendance_status')]],
  Progress: [['Assessed', dateTime('assessed_at')], ['Instructor', value('instructor_name')],
    ['Readiness', status('readiness')], ['Feedback', value('feedback')]],
  Practice: [['Practice test', value('title')], ['Category', status('category')], ['Time limit (min)', value('duration_minutes')]],
  Attempts: [['Attempt', (row) => row.test_title || `#${row.id}`],
    ['Started', dateTime('started_at')], ['Score', score], ['Status', status('status')]],
  Licences: [['Reference', (row) => row.learner_licence_reference || row.application_reference || `#${row.id}`],
    ['Status', status('status')], ['Issued', date('issued_on')], ['Eligible', date('eligible_on')], ['Expires', date('expires_on')]],
  RTO: [['Attempt', value('attempt_number')], ['Scheduled', dateTime('scheduled_at')], ['Result', status('result')]],
  Invoices: [['Invoice', value('invoice_number')], ['Due date', date('due_on')], ['Total', total('total_amount')],
    ['Outstanding', total('outstanding_amount')], ['Status', status('payment_status')]],
  Payments: [['Paid on', dateTime('paid_at')], ['Amount', total('amount')], ['Method', status('payment_method')],
    ['Reference', value('payment_reference')], ['Status', status('status')]],
  Feedback: [['Rating', (row) => `${row.rating}/5`], ['Comment', value('comment')], ['Status', status('status')]],
  Notifications: [['Notification', value('title')], ['Message', value('message')],
    ['Status', (row) => row.read_at ? 'Read' : 'Unread']],
};

const dateOnly = (value) => value?.slice(0, 10);
const titleCase = (value) => value?.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
const learningType = (value) => ({ car: 'Car', scooter: 'Bike' })[value];

function recordFields(module, row, context) {
  const learner = context.profile?.full_name;
  const { timezone } = context;
  const base = { id: row.id, learner, status: titleCase(row.status) };
  const enrollment = context.enrollments.find((item) => item.id === row.enrollment_id);
  const course = context.courses.find((item) => item.id === (row.course_id || enrollment?.course_id));
  switch (module) {
    case 'Courses': {
      const terms = bookedTerms(row, context);
      return { ...base, name: row.name, price: terms?.agreed_price, lessons: terms?.included_lessons,
        minutes: terms?.lesson_duration_minutes, type: learningType(row.vehicle_type), services: row.description,
        status: titleCase(terms?.status) };
    }
    case 'Enrollments': return { ...base, id: row.enrollment_code || row.id, course: courseName(row, context),
      date: dateOnly(row.enrolled_at), plan: titleCase(row.payment_plan), initial: row.initial_payment };
    case 'Lessons': return { ...base, course: course?.name, date: schoolDate(row.starts_at, timezone),
      time: schoolTime(row.starts_at, timezone), end: schoolTime(row.ends_at, timezone),
      learningType: learningType(course?.vehicle_type), instructor: row.instructor_name,
      status: row.status === 'needs_reschedule' ? 'Needs rescheduling' : base.status };
    case 'Documents': return { ...base, file: row.file_name, documentType: titleCase(row.document_type), expiry: dateOnly(row.expiry_date) };
    case 'Progress': return { ...base, date: schoolDate(row.assessed_at, timezone), instructor: row.instructor_name,
      readiness: titleCase(row.readiness), feedback: row.feedback, focus: row.next_lesson_focus };
    case 'Practice': return { ...base, name: row.title, category: titleCase(row.category),
      minutes: row.duration_minutes, passing: row.passing_score };
    case 'Attempts': return { ...base, test: row.test_title,
      date: schoolDate(row.started_at, timezone), score: row.score_percent };
    case 'Licences': return { ...base, reference: row.learner_licence_reference || row.application_reference,
      issued: dateOnly(row.issued_on), eligible: dateOnly(row.eligible_on), expiry: dateOnly(row.expires_on),
      verified: titleCase(row.document_status), remarks: row.remarks };
    case 'RTO': return { ...base, date: schoolDate(row.scheduled_at, timezone), status: titleCase(row.result), remarks: row.remarks };
    case 'Invoices': return { ...base, id: row.invoice_number || row.id, due: dateOnly(row.due_on),
      date: dateOnly(row.issued_on), total: row.total_amount, paid: row.paid_amount, balance: row.outstanding_amount,
      status: titleCase(row.payment_status) || base.status };
    case 'Payments': return { ...base, invoice: row.invoice_number ?? row.invoice_id,
      date: schoolDate(row.paid_at, timezone), method: titleCase(row.payment_method), amount: row.amount,
      reference: row.payment_reference };
    case 'Feedback': return { ...base, instructor: row.instructor_name, rating: row.rating, feedback: row.comment,
      date: schoolDate(row.created_at, timezone) };
    case 'Notifications': return { ...base, message: row.message, date: schoolDate(row.created_at, timezone),
      related: row.related_entity_type, status: row.read_at ? 'Read' : 'Unread' };
    default: return base;
  }
}

const extraColumns = {
  Documents: ['id', 'file', 'documentType', 'status', 'expiry'],
  RTO: ['id', 'date', 'learner', 'status', 'remarks'],
};

export function LearnerRecords({ module, rows, context, open, book, unavailable }) {
  const projected = rows.map((row) => ({ ...recordFields(module, row, context), recordId: row.id }));
  return <Records key={module} k={module} role="Learner" preparedRows={projected}
    tableColumns={extraColumns[module]} calendarToday={schoolDate(new Date(), context.timezone)} unavailable={unavailable}
    can={(name) => name === 'Lessons'} edit={(_name, item) => book(item.date)}
    show={(_name, item) => open(rows.find((row) => row.id === item.recordId))} />;
}

function Details({ entries }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2">
      {entries.map(([label, item]) => (
        <div className="contents" key={label}><dt className="font-semibold">{label}</dt><dd>{item}</dd></div>
      ))}
    </dl>
  );
}

export function LearnerProfile({ profile, user }) {
  return (
    <article>
      <Details entries={[
        ['Name', profile?.full_name ?? user.name], ['Google or sign-in email', profile?.email ?? user.email],
        ['Learner code', profile?.learner_code ?? '—'], ['Phone', profile?.phone ?? '—'],
        ['Date of birth', dateLabel(profile?.dob)], ['Eligibility', humanize(profile?.eligibility_status)],
        ['Address', profile?.address ?? '—'], ['Pickup address', profile?.pickup_location ?? '—'],
      ]} />
    </article>
  );
}

export function Credits({ balance }) {
  return <Details entries={[
    ['Granted', balance?.granted_credits ?? '—'], ['Extra purchased', balance?.additional_purchased_credits ?? '—'],
    ['Consumed', balance?.consumed_credits ?? '—'], ['Reserved', balance?.reserved_credits ?? '—'],
    ['Available', balance?.available_credits ?? '—'],
  ]} />;
}

export function LearnerDashboard({ lessons, licences, balances, context, show }) {
  const creditValues = balances ? Object.values(balances) : [];
  const creditSum = (field) => creditValues.length && creditValues.every((row) => row?.[field] != null)
    ? creditValues.reduce((sum, row) => sum + Number(row[field]), 0) : '—';
  const enrollmentIds = new Set(Object.keys(balances || {}));
  const creditLessons = lessons?.filter((row) => row.counts_toward_credits && enrollmentIds.has(row.enrollment_id));
  const queues = [
    ['Today’s lessons', 'Lessons', lessons?.filter((row) =>
      schoolDate(row.starts_at, context.timezone) === schoolDate(new Date(), context.timezone) &&
      ['scheduled', 'confirmed', 'in_progress'].includes(row.status))],
    ['Licence status', 'Licences', licences],
  ];
  return (
    <>
      <LessonCredits values={{
        purchased: creditSum('granted_credits'), extra: creditSum('additional_purchased_credits'),
        completed: creditLessons && enrollmentIds.size ? creditLessons.filter((row) => row.status === 'completed').length : '—',
        late: creditLessons && enrollmentIds.size ? creditLessons.filter((row) => row.status === 'late_cancelled').length : '—',
        remaining: creditSum('remaining_credits'), reserved: creditSum('reserved_credits'), available: creditSum('available_credits'),
      }} />
      <div className="pair">
        {queues.map(([heading, module, rows]) => (
          <article key={module}>
            <div className="row"><h2>{heading}</h2><button onClick={() => show(module)}>View all →</button></div>
            <RecordTable title={heading} placeholders
              columns={module === 'Lessons' ? ['time', 'learningType', 'status'] : summaryColumns(module, heading)}
              rows={(rows || []).slice(0, 5).map((row) => recordFields(module, row, context))}
              onOpen={(row) => show(module, row.id)} />
          </article>
        ))}
      </div>
    </>
  );
}

export function LearnerRecordDetail({ module, row, context, extra }) {
  const entries = columns[module].map(([label, format]) => [label, format(row, context)]);
  if (module === 'Courses' && row.description) entries.push(['Description', row.description]);
  if (module === 'Progress') {
    if (row.improvement_areas) entries.push(['Improvements', row.improvement_areas]);
    if (row.next_lesson_focus) entries.push(['Next lesson focus', row.next_lesson_focus]);
  }
  if (module === 'Invoices' && row.paid_amount != null) entries.push(['Paid', amountLabel(row.paid_amount, row.currency)]);
  if (module === 'Enrollments') entries.push(['Agreed price', amountLabel(row.agreed_price)]);
  if (module === 'Lessons' && row.pickup_location) entries.push(['Pickup address', row.pickup_location]);
  if (module === 'RTO' && row.remarks) entries.push(['Remarks', row.remarks]);
  return (
    <>
      <Details entries={entries} />
      {extra}
    </>
  );
}

export function PracticeReview({ review }) {
  return (
    <>
      <p><strong>{score(review)}</strong> · {review.passed ? 'Passed' : 'Needs practice'}</p>
      {review.answers.map((answer) => (
        <article key={answer.question_id}>
          <strong>{answer.question_text}</strong>
          <p>Your answer: {answer.selected_option || 'Unanswered'}</p>
          <p>Correct answer: {answer.correct_option || '—'}</p>
          {answer.explanation && <p>{answer.explanation}</p>}
        </article>
      ))}
    </>
  );
}
