import { ReceptionistRecord } from './Receptionist';
import { loadReceptionist } from './api/receptionist';
import { ownerError, saveOwner } from './feature/owner/owner.api';
import { InstructorEditor, InstructorProfile, ReportAttachment } from './Instructor';
import { instructorCommand, instructorError, loadInstructor } from './api/instructor';
import { AccountantDashboard, InvoiceLines } from './Accountant';
import { loadFinance, saveFinance, financeError, markRead } from './api/accountant';
import { reminders } from './reminders';
import { useState, useEffect, useRef } from 'react';
import { Navigate, useParams, useNavigate } from 'react-router-dom';
import { Icon } from '@iconify/react';
import gauge from '@iconify-icons/lucide/layout-dashboard';
import users from '@iconify-icons/lucide/users';
import car from '@iconify-icons/lucide/car';
import book from '@iconify-icons/lucide/book-open';
import calendar from '@iconify-icons/lucide/calendar-days';
import wallet from '@iconify-icons/lucide/wallet';
import file from '@iconify-icons/lucide/files';
import bell from '@iconify-icons/lucide/bell';
import menu from '@iconify-icons/lucide/menu';
import settings from '@iconify-icons/lucide/settings';
import search from '@iconify-icons/lucide/search';
import { getUserRoleConfig } from './constants/roles.js';
import { ROUTES } from './constants/routes.js';
import { useAuth } from './hooks/useAuth';
import {
  day,
  seed,
  fields,
  roles,
  titles,
  groups,
  find,
  money,
  sum,
  active,
} from './model';
import {
  save,
  credits,
  bill,
  minutes,
  course,
  instructorReportedVehicles,
  buildBreadcrumbs,
} from './operations';
import { SearchableSelect } from './components/ui/SearchableSelect';
import { Breadcrumbs } from './components/ui/Breadcrumbs';
import { Editor, Quiz, Modal, label } from './Editor';
import { Insights, Stats, Bars, LessonCredits } from './Insights';
import { Records } from './Records';
import {
  RecordTable,
  numeric,
  expand,
  display,
  Badge,
  columnsFor,
  heading,
} from './RecordTable';
const key = 'firstgear-demo-v1',
  learner = 'Anaya Patil';
const validModules = Object.keys(fields).concat('Reports');
const icons = {
  Dashboard: gauge,
  Lessons: calendar,
  Trials: calendar,
  Instructors: users,
  Learners: users,
  Enquiries: users,
  Progress: book,
  Courses: book,
  Vehicles: car,
  Maintenance: car,
  Fines: car,
  Invoices: wallet,
  Payments: wallet,
  Expenses: wallet,
  Payroll: wallet,
  Notifications: bell,
  Settings: settings,
  Reports: gauge,
};
function load() {
  try {
    return JSON.parse(localStorage.getItem(key)) || seed();
  } catch {
    return seed();
  }
}
function scope(data, role) {
  const d = { ...data };
  if (role === 'Learner') {
    for (const k of Object.keys(fields))
      if (fields[k].includes('learner'))
        d[k] = data[k].filter((x) => x.learner === learner);
    d.Learners = data.Learners.filter((x) => x.name === learner);
    d.Courses = data.Courses.filter((x) => x.name === d.Learners[0].course);
    d.Payments = data.Payments.filter((x) =>
      d.Invoices.some((y) => y.id === x.invoice),
    );
  }
  if (role === 'Mechanic') {
    d.Vehicles = instructorReportedVehicles(data);
    d.Notifications = data.Notifications.filter(
      (x) => x.related === 'Vehicles',
    );
  }
  if (role === 'Accountant')
    d.Notifications = data.Notifications.filter((x) =>
      ['Invoices', 'Payments'].includes(x.related),
    );
  return d;
}
export default function School() {
  const { user } = useAuth();
  const role = getUserRoleConfig(user)?.appRole || 'Learner';
  return <Workspace key={user?.id + ':' + role} role={role} />;
}

function Workspace({ role }) {
  const finance = role === 'Accountant';
  const instructor = role === 'Instructor';
  const reception = role === 'Receptionist';
  const remote = finance || instructor || reception;
  const menuButton = useRef(null);
  const sidebar = useRef(null);
  const { roleSlug, module: rawModule = 'Dashboard' } = useParams(),
    nav = useNavigate(),
    auth = useAuth();
  const roleConfig = getUserRoleConfig(auth.user);
  const module =
    validModules.find(
      (name) => name.toLowerCase() === String(rawModule).toLowerCase(),
    ) || 'Dashboard';
  const [data, set] = useState(() => remote ? null : load()),
    [loadError, fail] = useState(''),
    [reload, retry] = useState(0),
    [modal, open] = useState(null),
    [mobile, toggle] = useState(false),
    [query, q] = useState(''),
    [report, choose] = useState('Enrollments'),
    [toast, tell] = useState(''),
    [loggingOut, setLoggingOut] = useState(false);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => tell(''), 3500);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    if (!remote) return;
    const request = new AbortController();
    fail('');
    const fetchRecords = reception ? loadReceptionist : instructor ? loadInstructor : loadFinance;
    fetchRecords(request.signal).then(set).catch((e) => {
      if (!request.signal.aborted) fail(reception ? ownerError(e) : instructor ? instructorError(e) : financeError(e));
    });
    return () => request.abort();
  }, [instructor, reception, remote, reload]);

  useEffect(() => {
    if (mobile && sidebar.current) sidebar.current.querySelector('button')?.focus();
  }, [mobile]);
  useEffect(() => {
    open(null);
  }, [roleSlug, module]);

  if (!data || loadError) return (
    <main>
      {loadError ? <>
        <p role="alert">{loadError}</p>
        <button onClick={() => retry(reload + 1)}>Retry</button>
        <button onClick={() => auth.logout()}>Log out</button>
      </> : <p role="status">Loading {reception ? 'receptionist' : instructor ? 'instructor' : 'accounting'} records...</p>}
    </main>
  );
  const notices = remote ? [] : reminders(data),
    withAlerts = {
      ...data,
      Notifications: [...data.Notifications, ...notices],
    },
    d = instructor ? data : scope(withAlerts, role),
    allowed = [
      'Dashboard',
      'Notifications',
      ...(role === 'Owner' ? roles.Owner : roles[role].split(' ')),
    ];
  const permit = (k) => allowed.includes(k),
    can = (k) =>
      permit(k) &&
      !['Dashboard', 'Attempts', 'Reports'].includes(k) &&
      (role === 'Owner' ||
        (reception && !['Vehicles', 'Feedback'].includes(k)) ||
        role === 'Accountant' ||
        role === 'Mechanic' ||
        (role === 'Instructor' &&
          ['Lessons', 'Progress', 'Maintenance'].includes(k)) ||
        (role === 'Learner' && ['Lessons', 'Feedback'].includes(k)));
  if (!roleConfig) {
    return <Navigate to={ROUTES.UNAUTHORIZED} replace />;
  }

  const targetModule = role === 'Owner' && !permit(module) ? 'Dashboard' : module;
  if (roleSlug !== roleConfig.slug || rawModule !== targetModule) {
    return <Navigate to={`/${roleConfig.slug}/${targetModule}`} replace />;
  }

  function dismissMenu() {
    toggle(false);
    menuButton.current.focus();
  }

  const go = (k) => {
    open(null);
    toggle(false);
    q('');
    if (k === 'login') {
      nav(ROUTES.LOGIN, { replace: true });
    } else {
      nav(`/${roleConfig.slug}/${k}`);
    }
    window.scrollTo(0, 0);
  };
  const show = (k, row, tab = 'Overview') => open({ k, row, tab }),
    edit = (k, row = {}) =>
      open({
        k,
        row: {
          ...row,
          ...(role === 'Learner' ? { learner } : {}),
        },
        requestId: remote ? crypto.randomUUID() : undefined,
        edit: true,
      });
  function commit(next) {
    localStorage.setItem(key, JSON.stringify(next));
    set(next);
    tell('Saved on this device');
  }
  async function saveAccount(k, row) {
    try {
      const id = await saveFinance(k, row, data, modal.requestId);
      open(null);
      const next = await loadFinance().catch((error) => {
        fail('Saved, but the refresh failed. ' + financeError(error));
        return null;
      });
      if (!next) return;
      set(next);
      tell('Saved');
      const saved = next[k].find((x) => x.id === id);
      if (saved) show(k, saved);
    } catch (error) {
      if (error.draftSaved) {
        open(null);
        retry((n) => n + 1);
        tell(error.message);
        return;
      }
      throw Error(financeError(error));
    }
  }

  async function refreshReception(k, id) {
    open(null);
    try {
      const next = await loadReceptionist();
      set(next);
      tell('Saved');
      const updated = next[k]?.find(x => x.id === id);
      if (updated) show(k, updated);
    } catch (e) {
      fail('Saved, but the refresh failed. ' + ownerError(e));
    }
  }

  async function refreshInstructor(k, id) {
    open(null);
    try {
      const next = await loadInstructor();
      set(next);
      tell('Saved');
      const saved = next[k].find((x) => x.id === String(id));
      if (saved) show(k, saved);
    } catch (error) {
      fail('Saved, but the refresh failed. ' + instructorError(error));
    }
  }

  async function reviewFeedback(row) {
    try {
      await instructorCommand('/feedback/' + row.id + '/review', { status: 'reviewed' }, crypto.randomUUID());
      await refreshInstructor('Feedback', row.id);
    } catch (error) {
      alert(instructorError(error));
    }
  }

  async function readAlerts(rows) {
    try {
      for (const row of rows) {
        if (row.status === 'Read' || row.preview) continue;
        if (reception) await saveOwner({path:'/notifications/' + row.id + '/read'}, {}, crypto.randomUUID());
        else if (instructor) await instructorCommand('/notifications/' + row.id + '/read', {}, crypto.randomUUID());
        else await markRead(row.id);
      }
      const ids = new Set(rows.map((x) => x.id));
      set({ ...data, Notifications: data.Notifications.map((x) =>
        ids.has(x.id) ? { ...x, status: 'Read' } : x) });
      open(null);
    } catch (error) {
      alert(reception ? ownerError(error) : instructor ? instructorError(error) : financeError(error));
    }
  }

  function submit(k, row) {
    if (instructor) {
      throw Error('Use the instructor editor to update this record.');
    }
    if (finance && k === 'Notifications') {
      if (row.id) return readAlerts([row]);
      const preview = { ...row, preview: true, id: crypto.randomUUID() };
      set({ ...data, Notifications: [preview, ...data.Notifications] });
      tell('Reminder preview created');
      return;
    }
    if (
      role === 'Mechanic' &&
      k === 'Vehicles' &&
      (!row.id ||
        !instructorReportedVehicles(data).some((v) => v.id === row.id))
    )
      throw Error('Only instructor-reported vehicles can be edited');
    if (
      ['Cancelled', 'Inactive', 'Breakdown'].includes(row.status) &&
      !confirm('Confirm ' + row.status + '?')
    )
      return;
    if (finance) return saveAccount(k, row);
    const [next, r] = save(k === 'Notifications' ? withAlerts : data, k, row);
    commit(next);
    if (k === 'Enrollments') show('Learners', find(next.Learners, r.learner));
    else if (k === 'Lessons') {
      go('Lessons');
      show(k, r);
    } else if (role === 'Mechanic' && k === 'Vehicles' && r.status === 'Available')
      go('Vehicles');
    else show(k, r);
  }
  function action(k, row) {
    try {
      submit(k, row);
    } catch (e) {
      alert(e.message);
    }
  }
  const link = (k) => (
    <button
      key={k}
      aria-current={module === k ? 'page' : undefined}
      className={module === k ? 'selected' : ''}
      onClick={() => go(k)}
    >
      <Icon icon={icons[k] || file} />
      {titles[k] || k}
    </button>
  );
  const reportKeys = role === 'Accountant'
    ? ['Payments', 'Invoices', 'Expenses', 'Payroll']
    : 'Enrollments Enquiries Payments Invoices Expenses Vehicles Lessons Instructors Licences RTO Maintenance'
      .split(' ').filter((key) => role !== 'Owner' || permit(key));
  const listKey =
    module === 'Reports'
      ? reportKeys.includes(report)
        ? report
        : reportKeys[0]
      : module;
  function detail(k, r, tab) {
    const x = expand(d, k, r),
      name = r.name || r.learner;
    const related =
      {
        Enquiries: ['Documents'],
        Learners: [
          'Enrollments',
          'Documents',
          'Lessons',
          'Progress',
          'Attempts',
          'Licences',
          'Invoices',
          'Payments',
          'Feedback',
        ],
        Instructors: ['Lessons', 'Learners', 'Progress', 'Feedback'],
        Vehicles: ['Lessons', 'Maintenance', 'Expenses', 'Fines'],
        Invoices: ['Payments'],
        Licences: ['RTO'],
        Fines: ['Lessons'],
      }[k] || [];

    const instructorLearner = role === 'Instructor' && k === 'Learners';
    const tabs = instructorLearner
      ? ['Overview', 'Lessons', 'Review']
      : [
        'Overview',
        ...related.filter((t) =>
          t === 'Documents'
            ? ['Owner', 'Receptionist', 'Learner'].includes(role)
            : permit(t),
        ),
        ...(role === 'Learner' && k === 'Licences' ? [] : ['History']),
      ];
    const sourceTab = instructorLearner && tab === 'Review' ? 'Progress' : tab;
    const rows = d[sourceTab]?.filter((y) =>
      instructorLearner ? y.learnerId === r.id :
      k === 'Invoices'
        ? y.invoice === r.id
        : k === 'Fines'
          ? y.vehicle === r.vehicle &&
          y.date === r.date &&
          minutes(y.time) <= minutes(r.time) &&
          minutes(y.time) + Number(course(d, y).minutes) > minutes(r.time)
          : k === 'Vehicles'
            ? y.vehicle === name
            : k === 'Instructors'
              ? y.instructor === name
              : expand(d, sourceTab, y).learner === name,
    );
    const hidden = [
      'dbId', 'learnerId', 'preview', 'lessonId', 'scores', 'hasFile',
      'history',
      'files',
      'fileNames',
      'recovery',
      'profile',
      ...(!['Owner', 'Receptionist', 'Learner'].includes(role)
        ? ['signature', 'emergency', 'birth', 'address', 'email']
        : []),
      ...(instructorLearner ? ['verified', 'date', 'timing', 'pickup'] : []),
      ...(role === 'Learner' && k === 'Licences'
        ? ['id', 'learner', 'staff']
        : []),
      ...(role === 'Learner' && k === 'Lessons' ? ['vehicle'] : []),
    ];
    return (
      <>
        <div className="tools">
          {tabs.map((t) => (
            <button
              key={t}
              aria-pressed={tab === t}
              className={tab === t ? 'selected' : ''}
              onClick={() => show(k, r, t)}
            >
              {t}
            </button>
          ))}
        </div>
        {tab === 'Overview' ? (
          <>
            {k === 'Learners' && !instructorLearner && (
              <p>
                Adult learner ·{' '}
                {r.verified === 'Yes'
                  ? 'Documents verified'
                  : 'Verification pending'}{' '}
                ·{' '}
                {d.Licences.find((x) => x.learner === name)?.status ||
                  'No licence application'}
              </p>
            )}
            {k === 'Learners' && !instructorLearner && (
              <LessonCredits values={credits(data, name)} />
            )}
            {k === 'Progress' && (
              <Bars
                title="Instructor assessment · out of 5"
                values={instructor ? Object.fromEntries(
                  d.skills.filter((skill) => x.scores[skill.id] != null)
                    .map((skill) => [skill.name, x.scores[skill.id]]),
                ) : Object.fromEntries(
                  fields.Progress.split(' ')
                    .slice(3, 12)
                    .map((f) => [label(f), x[f]]),
                )}
              />
            )}
            {k === 'Maintenance' &&
              r.files?.Photo?.startsWith('data:image') && (
                <img alt="Reported damage" src={r.files.Photo} />
              )}
            {k === 'Maintenance' && r.recovery && (
              <article>
                <h2>Breakdown recovery</h2>
                {r.recovery.length
                  ? r.recovery.map((v) => <p key={v}>{v}</p>)
                  : 'No affected lessons'}
              </article>
            )}
            {['Invoices', 'Payments'].includes(k) && (
              <h2>
                {d.Settings[0].name} · Demo{' '}
                {k === 'Invoices' ? 'invoice' : 'receipt'}
              </h2>
            )}
            <dl>
              {Object.entries(x)
                .filter(([f]) => !hidden.includes(f))
                .map(([f, v]) => (
                  <div key={f}>
                    <dt>{heading(k, f)}</dt>
                    <dd className={numeric.has(f) ? 'number' : undefined}>
                      {f === 'status' ? <Badge value={v} /> :
                        k === 'Invoices' && f === 'service' ? money(v) : display(f, v)}
                    </dd>
                  </div>
                ))}
            </dl>
            {instructor && k === 'Maintenance' && r.hasFile && <ReportAttachment id={r.id} />}
            {finance && k === 'Invoices' && <InvoiceLines id={r.dbId} />}
            {!instructor && k === 'Notifications' && (
              <p>
                Preview only · {d.Settings[0].channels} · {x.message}
              </p>
            )}
            <footer>
              {instructor && k === 'Feedback' && r.status === 'Submitted' && (
                <button onClick={() => reviewFeedback(r)}>Mark reviewed</button>
              )}
              {can(k) &&
                !(instructor && k === 'Maintenance' && ['Completed', 'Cancelled'].includes(r.status)) &&
                !(finance && k === 'Invoices' && !['Unpaid', 'Draft', 'Overdue'].includes(r.status)) &&
                !(finance && k === 'Expenses' && r.category === 'Instructor wages') &&
                !['Payments', 'Enrollments', 'Notifications'].includes(k) &&
                !(k === 'Lessons' && !active(r) && !instructor) && (
                  <button onClick={() => edit(k, r)}>Edit</button>
                )}
              {k === 'Enquiries' && r.status !== 'Enrolled' && can('Trials') && (
                <button
                  onClick={() =>
                    edit('Trials', {
                      learner: name,
                      phone: r.phone,
                      course: r.course,
                    })
                  }
                >
                  Schedule trial
                </button>
              )}
              {['Enquiries', 'Trials'].includes(k) &&
                !find(data.Learners, name).id &&
                can('Enrollments') && (
                  <button
                    className="primary"
                    onClick={() =>
                      edit('Enrollments', {
                        learner: name,
                        phone: r.phone,
                        course: r.course,
                        timing: r.timing || 'Morning',
                        pickup: r.pickup || '',
                        ...(r.files ? { files: r.files } : {}),
                        ...(r.fileNames ? { fileNames: r.fileNames } : {}),
                      })
                    }
                  >
                    Enroll
                  </button>
                )}
              {instructorLearner && can('Progress') && (
                <button className="primary" onClick={() => edit('Progress', { learnerId: r.id, learner: name })}>
                  Assess skills
                </button>
              )}
              {k === 'Learners' && can('Lessons') && role !== 'Instructor' && (
                <>
                  <button
                    onClick={() =>
                      edit('Lessons', {
                        learner: name,
                        pickup: r.pickup,
                        instructor: r.instructor,
                        vehicle:
                          course(data, r).type === 'Car'
                            ? 'Car 1'
                            : 'Scooter 1',
                      })
                    }
                  >
                    Book lesson
                  </button>
                  <button
                    onClick={() =>
                      action(k, { ...r, extra: (+r.extra || 0) + 1 })
                    }
                  >
                    Add lesson · {money(data.Settings[0].extraPrice)}
                  </button>
                </>
              )}
              {!instructor && k === 'Lessons' && active(r) && can(k) && (
                <>
                  <button
                    onClick={() => edit(k, { ...r, status: 'Rescheduled' })}
                  >
                    Reschedule
                  </button>
                  <button
                    onClick={() =>
                      action(k, {
                        ...r,
                        status: 'Cancelled',
                        school:
                          role === 'Learner'
                            ? 'No'
                            : confirm(
                              'School initiated? OK waives the deduction.',
                            )
                              ? 'Yes'
                              : 'No',
                      })
                    }
                  >
                    Cancel lesson
                  </button>
                  {role !== 'Learner' && (
                    <button
                      className="primary"
                      onClick={() =>
                        action(k, {
                          ...r,
                          status: 'Completed',
                          attendance: 'Present',
                        })
                      }
                    >
                      Complete lesson
                    </button>
                  )}
                </>
              )}
              {k === 'Lessons' &&
                r.status === 'Completed' && (!instructor || r.learnerId) &&
                can('Progress') && (
                  <button
                    onClick={() =>
                      edit('Progress', {
                        ...(instructor ? { lessonId: r.id, learnerId: r.learnerId } : {}),
                        learner: name,
                        instructor: r.instructor,
                        date: r.date,
                      })
                    }
                  >
                    Assess skills
                  </button>
                )}
              {instructor && k === 'Lessons' && r.vehicle &&
                !['Cancelled', 'Late Cancelled', 'Rescheduled', 'No Show'].includes(r.status) && (
                <button onClick={() => edit('Maintenance', { lessonId: r.id })}>Report vehicle issue</button>
              )}
              {k === 'RTO' && (
                <p>
                  Application{' '}
                  {d.Licences.find((y) => y.learner === name)?.reference} ·
                  Previous attempts{' '}
                  {
                    d.RTO.filter((y) => y.learner === name && y.date < r.date)
                      .length
                  }
                </p>
              )}
              {k === 'RTO' && r.status === 'Failed' && can(k) && (
                <button
                  onClick={() =>
                    edit(k, {
                      learner: name,
                      date: r.retest || day(1),
                      vehicle: r.vehicle,
                      instructor: r.instructor,
                    })
                  }
                >
                  Book retest
                </button>
              )}
              {k === 'Licences' && can('RTO') && (
                <button
                  onClick={() =>
                    edit('RTO', {
                      learner: name,
                      vehicle:
                        data.Lessons.find(
                          (y) =>
                            y.learner === name &&
                            find(data.Vehicles, y.vehicle).status ===
                            'Available',
                        )?.vehicle || 'Car 1',
                    })
                  }
                >
                  Schedule test
                </button>
              )}
              {k === 'Invoices' && can('Payments') && x.balance > 0 && (!finance || !['Draft', 'Cancelled'].includes(x.status)) && (
                <>
                  <button
                    onClick={() =>
                      edit('Payments', { invoice: r.id, amount: x.balance })
                    }
                  >
                    Record payment
                  </button>
                  <button
                    onClick={() =>
                      action('Notifications', {
                        message: r.id + ' · ' + money(x.balance) + ' due',
                        date: day(),
                        learner: name,
                        status: 'Unread',
                        related: k,
                      })
                    }
                  >
                    Simulate reminder
                  </button>
                </>
              )}
              {k === 'Practice' && ['Learner', 'Owner'].includes(role) && (
                <button onClick={() => open({ k, row: r, quiz: true })}>
                  Start practice
                </button>
              )}
              {k === 'Notifications' && (
                <>
                  <button onClick={() => instructor ? readAlerts([r]) : action(k, { ...r, status: 'Read' })}>
                    Mark read
                  </button>
                  {permit(r.related) && (
                    <button
                      onClick={() => {
                        const record = d[r.related]?.find(
                          (y) => y.id === r.record,
                        );
                        record ? show(r.related, record) : go(r.related);
                      }}
                    >
                      Open {r.related}
                    </button>
                  )}
                </>
              )}
              {!instructorLearner && <button onClick={() => print()}>Print</button>}
            </footer>
          </>
        ) : tab === 'History' ? (
          (r.history || ['Created · ' + (r.date || r.id)]).map((v, i) => (
            <p key={i}>{v}</p>
          ))
        ) : tab === 'Documents' ? (
          Object.entries(r.files || {}).map(([f, v]) => (
            <article className="document" key={f}>
              <Icon icon={file} />
              {f}
              {v.startsWith('data:image') ? (
                <img alt={f} src={v} />
              ) : v.startsWith('data:application/pdf') ? (
                <iframe title={f} src={v} />
              ) : (
                <p>{v}</p>
              )}
            </article>
          ))
        ) : rows?.length ? (
          <RecordTable
            title={sourceTab}
            columns={columnsFor(sourceTab)}
            rows={rows.map((y) => expand(d, sourceTab, y))}
            onOpen={(x) =>
              show(
                sourceTab,
                rows.find((y) => y.id === x.id),
              )
            }
          />
        ) : (
          <p>No records yet</p>
        )}
      </>
    );
  }
  const trail = (
    <Breadcrumbs
      items={buildBreadcrumbs({
        module, modal, titles, permit, go, show, closeModal: () => open(null),
      })}
    />
  );
  return (
    <>
      {mobile && (
        <button className="scrim" aria-label="Dismiss menu" onClick={dismissMenu} />
      )}
      <aside
        ref={sidebar}
        id="modules"
        aria-label="Modules"
        className={mobile ? 'visible' : ''}
        onKeyDown={(e) => {
          if (mobile && e.key === 'Escape') dismissMenu();
        }}
      >
        <h2>
          <Icon icon={car} width={26} />
          FirstGear 360
        </h2>
        {link('Dashboard')}
        {Object.entries(groups).map(
          ([g, links]) =>
            links.some(permit) && (
              <details key={g} open>
                <summary>{g}</summary>
                {links.filter(permit).map(link)}
              </details>
            ),
        )}
      </aside>
      <div className="workspace" onKeyDown={(e) => {
        if (e.key === 'Escape') toggle(false);
      }}>
        <header>
          <button
            ref={menuButton}
            className="hamburger"
            aria-label="Menu"
            aria-expanded={mobile}
            aria-controls="modules"
            onClick={() => toggle(!mobile)}
          >
            <Icon icon={menu} />
          </button>
          <div className="search" onKeyDown={(e) => {
            if (e.key === 'Escape') q('');
          }}>
            <Icon icon={search} />
            <input
              placeholder="Search records…"
              aria-label="Global search"
              value={query}
              onChange={(e) => q(e.target.value)}
            />
            {query && (
              <article>
                {Object.keys(fields)
                  .filter(permit)
                  .flatMap((k) =>
                    d[k]
                      .filter((x) =>
                        [x.name, x.id, x.learner, x.vehicle, x.message]
                          .join(' ')
                          .toLowerCase()
                          .includes(query.toLowerCase()),
                      )
                      .slice(0, 3)
                      .map((x) => (
                        <button
                          key={x.id + k}
                          onClick={() => {
                            q('');
                            show(k, x);
                          }}
                        >
                          {k} · {x.name || x.learner || x.id}
                        </button>
                      )),
                  )}
                <p role="status">No matching records</p>
                <button onClick={() => q('')}>Close search</button>
              </article>
            )}
          </div>
          <button
            title="Notifications"
            aria-label="Notifications"
            onClick={() => go('Notifications')}
          >
            <Icon icon={bell} />
            {d.Notifications.filter((x) => x.status === 'Unread').length}
          </button>
          <span className="current-role" aria-label="Signed-in role">{role}</span>
          <button
            className="selected"
            title="Profile"
            aria-label="Profile"
            onClick={() => open({ profile: true })}
          >
            {(auth.user?.name || role).slice(0, 2).toUpperCase()}
          </button>
        </header>
        <main key={role + module}>
          {!modal && trail}
          <div className="row">
            <h1>{titles[module] || module}</h1>
            {module === 'Dashboard' &&
              can('Lessons') &&
              !['Instructor', 'Receptionist'].includes(role) ? (
              <button
                className="primary"
                onClick={() => edit('Lessons', { pickup: 'Baner' })}
              >
                + Book lesson
              </button>
            ) : (
              can(module) &&
              !(role === 'Instructor' && module === 'Lessons') &&
              !(role === 'Mechanic' && module === 'Vehicles') &&
              !['Notifications', 'Settings'].includes(module) && (
                <button
                  className="primary"
                  onClick={() =>
                    edit(module, {
                      ...(module === 'Invoices'
                        ? { gst: data.Settings[0].gst }
                        : {}),
                    })
                  }
                >
                  + New{' '}
                  {module === 'Lessons'
                    ? 'booking'
                    : {
                      RTO: 'RTO test',
                      Maintenance: instructor ? 'vehicle report' : 'repair',
                      Progress: 'assessment',
                      Practice: 'test',
                      Feedback: 'review',
                    }[module] ||
                    module.replace(/ies$/, 'y').replace(/s$/, '')}
                </button>
              )
            )}
          </div>
          {(!Object.hasOwn(fields, module) && module !== 'Reports') ||
            !permit(module) ? (
            <p role="alert">Access denied for this role</p>
          ) : (
            <>
              {finance && module === 'Dashboard' && <AccountantDashboard initial={data.overview} />}
              {!finance && ['Reports', 'Dashboard'].includes(module) && (
                <Insights
                  {...{ d, role, show, go, permit }}
                  reports={module === 'Reports'}
                />
              )}
              {module === 'Reports' && (
                <SearchableSelect
                  value={listKey}
                  ariaLabel="Report"
                  options={reportKeys}
                  onChange={choose}
                />
              )}
              {module === 'Maintenance' && (
                <>
                  <Stats
                    values={{
                      Breakdowns: d.Vehicles.filter(
                        (x) => x.status === 'Breakdown',
                      ).length,
                      'Open repairs': d.Maintenance.filter(active).length,
                      'Service due within 7 days': d.Vehicles.filter(
                        (x) => x.service && x.service <= day(7),
                      ).length,
                      'Maintenance costs': money(
                        sum(d.Maintenance, (x) => x.cost),
                      ),
                    }}
                  />
                  {!instructor && <button
                    onClick={() =>
                      edit('Maintenance', {
                        vehicle: 'Car 7',
                        time: '06:15',
                        issue: 'Engine fault',
                        reporter: 'Meera Joshi',
                        mechanic: 'Raj',
                        cost: 0,
                        status: 'Breakdown',
                      })
                    }
                  >
                    Simulate Car 7 breakdown · 06:15
                  </button>}
                </>
              )}
              {module === 'Progress' && (
                <div className="assessment-list">
                  {d.Progress.slice(0, 4).map((x) => (
                    <article key={x.id}>
                      <div className="assessment-title">
                        <h2>{x.learner}</h2>
                        <time dateTime={x.date}>{display('date', x.date)}</time>
                      </div>
                      <dl>
                        {Object.entries({
                          Instructor: x.instructor,
                          Feedback: x.feedback,
                          'Next focus': x.focus,
                          'Instructor review': x.readiness,
                        }).map(([name, value]) => (
                          <div key={name}>
                            <dt>{name}</dt>
                            <dd>{value || '—'}</dd>
                          </div>
                        ))}
                      </dl>
                      <button onClick={() => show('Progress', x)}>
                        View skills
                      </button>
                    </article>
                  ))}
                </div>
              )}
              {module === 'Feedback' && (
                <p>
                  Average rating ·{' '}
                  {d.Feedback.length
                    ? (
                      sum(d.Feedback, (x) => x.rating) / d.Feedback.length
                    ).toFixed(1)
                    : '—'}{' '}
                  / 5
                </p>
              )}
              {module === 'Expenses' && (
                <Bars
                  title="Expenses by category"
                  currency
                  values={Object.fromEntries(
                    d.Expenses.map((x) => [
                      x.category,
                      sum(
                        d.Expenses.filter((y) => y.category === x.category),
                        (y) => y.amount,
                      ),
                    ]),
                  )}
                />
              )}
              {module === 'Notifications' && (
                <button
                  onClick={() =>
                    remote ? readAlerts(d.Notifications) : commit({
                      ...data,
                      Notifications: withAlerts.Notifications.map((x) =>
                        d.Notifications.includes(x)
                          ? { ...x, status: 'Read' }
                          : x,
                      ),
                    })
                  }
                >
                  Mark all as read
                </button>
              )}
              {role === 'Learner' &&
                ['Lessons', 'Progress'].includes(module) && (
                  <LessonCredits values={credits(data, learner)} />
                )}
              {listKey !== 'Dashboard' && (
                <Records
                  key={listKey}
                  k={listKey}
                  tableColumns={reception ? {
                    Vehicles: ['id','name','registration','type','currentStatus','assignedInstructor','assignedLearner','slotTiming','lessonStatus'],
                    Invoices: ['reference','learner','due','total','paid','balance','status','date'],
                    Learners: ['code','name','course','instructor','status','phone','verified'],
                    Notifications: ['message','date','status'],
                  }[listKey] : undefined}
                  {...{ d, role, show, edit, can }}
                />
              )}
            </>
          )}
        </main>
      </div>
      {modal && (
        <Modal
          navigation={trail}
          key={modal.k + String(modal.edit) + modal.row?.id}
          title={
            modal.profile
              ? 'Profile'
              : (titles[modal.k] || modal.k) + ' · ' + (modal.row.id || 'New')
          }
          close={() => open(null)}
        >
          {modal.profile ? (
            <>
              <p className="profile-name">
                <strong>{auth.user.name}</strong> · {role}
              </p>
              {auth.user.email && <p>{auth.user.email}</p>}
              {instructor && <InstructorProfile data={d} />}
              <button
                disabled={loggingOut}
                onClick={async () => {
                  setLoggingOut(true);
                  try {
                    await auth.logout();
                  } finally {
                    setLoggingOut(false);
                    go('login');
                  }
                }}
              >
                {loggingOut ? 'Logging out...' : 'Log out'}
              </button>
            </>
          ) : reception ? (
            <ReceptionistRecord modal={modal} data={d} show={show} close={() => open(null)} onSaved={refreshReception} />
          ) : modal.edit && instructor ? (
            <InstructorEditor data={d} modal={modal} onSaved={refreshInstructor} />
          ) : modal.edit ? (
            <Editor
              d={data}
              visible={d}
              k={modal.k}
              row={modal.row}
              {...{ submit, role }}
            />
          ) : modal.quiz ? (
            <Quiz test={modal.row} d={data} submit={submit} />
          ) : (
            detail(modal.k, modal.row, modal.tab)
          )}
        </Modal>
      )}
      {toast && <output>{toast}</output>}
    </>
  );
}
