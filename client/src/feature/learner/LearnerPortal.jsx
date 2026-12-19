import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Icon } from '@iconify/react';
import car from '@iconify-icons/lucide/car';
import bell from '@iconify-icons/lucide/bell';
import menu from '@iconify-icons/lucide/menu';
import search from '@iconify-icons/lucide/search';
import { Modal } from '../../Editor.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { command, downloadDocument, errorText, learnerLists, list, read } from './learner.api.js';
import { amountLabel, dateLabel, humanize } from './learner.format.js';
import { BookingForm, DocumentForm, FeedbackForm, PracticeForm } from './LearnerForms.jsx';
import {
  Credits, LearnerDashboard, LearnerProfile, LearnerRecordDetail, LearnerRecords,
  PracticeReview, learnerGroups, titles,
} from './LearnerViews.jsx';

const canMove = (row) => ['scheduled', 'confirmed', 'needs_reschedule'].includes(row.status) && row.lesson_type !== 'rto';
const nameFor = (module) => Object.keys(titles).find((key) => key.toLowerCase() === module?.toLowerCase()) || 'Dashboard';

async function loadBalances(enrollments, signal) {
  const balances = await Promise.all(enrollments.map(async ({ id }) => [
    id, await read(`/enrollments/${id}/lesson-credits`, signal).catch(() => null),
  ]));
  return Object.fromEntries(balances);
}

async function loadSections(requests) {
  const results = await Promise.allSettled(Object.values(requests));
  return {
    ...Object.fromEntries(Object.keys(requests).map((key, index) => [key, results[index].value])),
    error: results.some((result) => result.status === 'rejected'),
  };
}

function feedbackInstructors(lessons) {
  const byEnrollment = new Map();
  for (const lesson of lessons) {
    if (lesson.status !== 'completed' || !lesson.instructor_id || !lesson.enrollment_id) continue;
    const instructors = byEnrollment.get(lesson.enrollment_id) || [];
    if (!instructors.some((item) => item.id === lesson.instructor_id)) {
      instructors.push({ id: lesson.instructor_id, name: lesson.instructor_name || 'Instructor' });
    }
    byEnrollment.set(lesson.enrollment_id, instructors);
  }
  return byEnrollment;
}

function GlobalSearch({ go }) {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);
  const term = query.trim();
  const debounced = useDebounce(term, 300);

  useEffect(() => {
    if (term.length < 2 || term !== debounced) return;
    const controller = new AbortController();
    read('/learner/search', controller.signal, { q: debounced }).then((items) => {
      if (!controller.signal.aborted) setResult({ term: debounced, items });
    }).catch((error) => {
      if (!controller.signal.aborted) setResult({ term: debounced, error: errorText(error) });
    });
    return () => controller.abort();
  }, [term, debounced]);

  const current = result?.term === term ? result : null;
  return (
    <div className="search" onKeyDown={(event) => { if (event.key === 'Escape') { setQuery(''); setResult(null); } }}>
      <Icon icon={search} />
      <input type="search" maxLength={100} aria-label="Search learner records" placeholder="Search records…"
        value={query} onChange={(event) => {
          setQuery(event.target.value);
          if (event.target.value.trim() !== term) setResult(null);
        }} />
      {term.length >= 2 && (
        <article aria-label="Search results">
          {!current && <p role="status">Searching…</p>}
          {current?.error && <p role="alert">{current.error}</p>}
          {current?.items?.length === 0 && <p role="status">No matching records</p>}
          {current?.items?.map((item) => (
            <button key={item.module + item.id} type="button" onClick={() => {
              setQuery('');
              setResult(null);
              go(item.module, item.id);
            }}>
              {titles[item.module]} · {item.label}
            </button>
          ))}
        </article>
      )}
    </div>
  );
}

function AsyncDetail({ module, row, context }) {
  const [state, setState] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    let task;
    if (module === 'Enrollments') task = read(`/enrollments/${row.id}/lesson-credits`, controller.signal);
    if (module === 'Attempts' && row.status === 'submitted') task = read(`/practice-attempts/${row.id}/review`, controller.signal);
    if (module === 'Invoices') {
      task = Promise.all(['/invoice-lines', '/invoice-installments'].map((path) => list(path, controller.signal)))
        .then(([lines, installments]) => ({
          lines: lines.filter((item) => item.invoice_id === row.id),
          installments: installments.filter((item) => item.invoice_id === row.id),
        }));
    }
    if (module === 'Progress') {
      task = Promise.all(['/skill-ratings', '/skills'].map((path) => list(path, controller.signal)))
        .then(([ratings, skills]) => ratings.filter((item) => item.assessment_id === row.id).map((item) => ({
          ...item, name: skills.find((skill) => skill.id === item.skill_id)?.name ?? 'Skill',
        })));
    }
    task?.then((data) => {
      if (!controller.signal.aborted) setState({ data });
    }).catch((error) => {
      if (!controller.signal.aborted) setState({ error: errorText(error) });
    });
    return () => controller.abort();
  }, [module, row.id, row.status]);

  const hasExtra = ['Enrollments', 'Progress', 'Invoices'].includes(module) ||
    module === 'Attempts' && row.status === 'submitted';
  let content;
  if (hasExtra && !state) content = <p role="status">Loading details…</p>;
  if (state?.error) content = <p role="alert">{state.error}</p>;
  if (state?.data && module === 'Enrollments') content = <section className="my-3"><h3>Lesson credits</h3><Credits balance={state.data} /></section>;
  if (state?.data && module === 'Attempts') content = <PracticeReview review={state.data} />;
  if (state?.data && module === 'Invoices') content = (
    <>
      {state.data.lines.length > 0 && <h3>Invoice lines</h3>}
      {state.data.lines.map((line) => (
        <p key={line.id}>{line.description} · {line.quantity} × {amountLabel(line.unit_price, row.currency)}
          {Number(line.tax_amount) > 0 && ` · Tax ${amountLabel(line.tax_amount, row.currency)}`}</p>
      ))}
      {state.data.installments.length > 0 && <h3>Instalments</h3>}
      {state.data.installments.map((item) => (
        <p key={item.id}>{dateLabel(item.due_on)} · {amountLabel(item.amount, row.currency)}</p>
      ))}
    </>
  );
  if (state?.data && module === 'Progress') content = (
    <>
      {state.data.length > 0 && <h3>Skill ratings</h3>}
      {state.data.map((item) => <p key={item.id}>{item.name} · {item.rating}% {item.remarks || ''}</p>)}
    </>
  );
  return <LearnerRecordDetail module={module} row={row} context={context} extra={content} />;
}

export default function LearnerPortal() {
  const { roleSlug, module: rawModule } = useParams();
  const module = nameFor(rawModule);
  const auth = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const requestedId = params.get('record');
  const [base, setBase] = useState(null);
  const [page, setPage] = useState(null);
  const [modal, setModal] = useState(null);
  const [version, setVersion] = useState(0);
  const [baseVersion, setBaseVersion] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState(null);
  const menuButton = useRef(null);
  const sidebar = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    loadSections({ profiles: list('/learners', signal), courses: list(learnerLists.Courses, signal),
      enrollments: list('/enrollments', signal), membership: read('/auth/membership', signal),
      policy: read('/learner/policy', signal) })
      .then(({ profiles, courses, enrollments, membership, policy, error }) => {
        if (!signal.aborted) setBase({ profile: profiles?.[0], courses: courses || [], enrollments: enrollments || [],
          timezone: membership?.timezone, policy, error });
      });
    return () => controller.abort();
  }, [auth.user.id, baseVersion]);

  useEffect(() => {
    if (!base) return;
    const controller = new AbortController();
    const { signal } = controller;
    const request = module === 'Dashboard'
      ? loadSections({ lessons: list('/lessons', signal), licences: list('/licences', signal),
          balances: loadBalances(base.enrollments, signal) })
      : loadSections({
          rows: module === 'Profile' ? [] : module === 'Courses' ? base.courses : list(learnerLists[module], signal),
          lessons: module === 'Feedback' ? list('/lessons', signal) : [],
        });
    request.then((data) => {
      if (!signal.aborted) setPage({ module, version, ...data });
    });
    return () => controller.abort();
  }, [base, module, version]);

  useEffect(() => {
    if (!requestedId || page?.module !== module || page?.version !== version) return;
    const row = page.rows?.find((item) => item.id === requestedId);
    if (row) setModal({ type: 'record', row });
    setParams({}, { replace: true });
  }, [module, page, requestedId, setParams, version]);

  useEffect(() => {
    if (drawer) sidebar.current?.querySelector('button')?.focus();
  }, [drawer]);

  if (roleSlug !== 'learner' || rawModule !== module) return <Navigate to={`/learner/${module}`} replace />;

  const current = page?.module === module && page.version === version ? page : null;
  const context = { ...base, courses: base?.courses || [], enrollments: base?.enrollments || [] };
  const activeEnrollments = base?.enrollments?.filter((item) => item.status === 'active') || [];
  const instructorsByEnrollment = feedbackInstructors(current?.lessons || []);
  const feedbackEnrollments = context.enrollments.filter((item) => instructorsByEnrollment.has(item.id) &&
    ['active', 'completed'].includes(item.status));
  const close = () => setModal(null);
  const refresh = () => setVersion((value) => value + 1);

  function go(target, id) {
    close();
    setDrawer(false);
    setNotice(null);
    navigate(`/learner/${target}${id ? `?record=${encodeURIComponent(id)}` : ''}`);
  }

  function dismissDrawer() {
    setDrawer(false);
    menuButton.current?.focus();
  }

  function saved(message) {
    close();
    refresh();
    setNotice({ message });
  }

  async function perform(task) {
    if (working) return;
    setWorking(true);
    setNotice(null);
    try {
      await task();
    } catch (error) {
      setNotice({ error: true, message: errorText(error) });
    } finally {
      setWorking(false);
    }
  }

  async function startPractice(testId) {
    const { id } = await command(`/practice-tests/${testId}/attempts`);
    const rows = await read(`/practice-attempts/${id}/questions`);
    setModal({ type: 'practice', id, rows });
  }

  function showAttempt(result) {
    go('Attempts', result.id);
    refresh();
  }

  function recordActions(row) {
    const lessonCanMove = module === 'Lessons' && canMove(row);
    const enrollmentCanBook = module === 'Enrollments' && row.status === 'active';
    const packageCourse = context.courses?.find((item) => item.id === row.course_id)?.pricing_model === 'package';
    const price = context.policy?.default_extra_lesson_price;
    const fee = amountLabel(price, context.policy?.currency);
    const plusTax = Number(context.policy?.gst_rate) > 0 && !context.policy?.prices_include_gst ? ' plus GST' : '';
    return (
      <footer>
        {lessonCanMove && (
          <>
            <button onClick={() => setModal({ type: 'booking', lesson: row })}>Reschedule</button>
            <button disabled={working} onClick={() => {
              const minutes = context.policy?.cancellation_notice_minutes;
              const warning = minutes ? `Cancelling less than ${minutes} minutes before the lesson may use one credit.`
                : 'Late cancellations may use a lesson credit.';
              if (!window.confirm(`Cancel this lesson? ${warning}`)) return;
              perform(async () => {
                await command(`/lessons/${row.id}/status`, { action: 'cancel' });
                saved('Lesson cancelled.');
              });
            }}>Cancel lesson</button>
          </>
        )}
        {enrollmentCanBook && <button onClick={() => setModal({ type: 'booking', enrollmentId: row.id })}>Book lesson</button>}
        {enrollmentCanBook && packageCourse && Number(price) > 0 && (
          <button disabled={working} onClick={() => {
            if (!window.confirm(`Request an extra lesson for ${fee}${plusTax}? The credit becomes available after payment.`)) return;
            perform(async () => {
              const invoice = await command(`/enrollments/${row.id}/extra-lessons`);
              go('Invoices', invoice.id);
              refresh();
            });
          }}>Add extra lesson · {fee}{plusTax}</button>
        )}
        {module === 'Documents' && <button disabled={working} onClick={() => perform(() => downloadDocument(row))}>Download</button>}
        {module === 'Practice' && <button disabled={working} onClick={() => perform(() => startPractice(row.id))}>Start practice</button>}
        {module === 'Attempts' && row.status === 'in_progress' && (
          <button disabled={working} onClick={() => perform(() => startPractice(row.practice_test_id))}>Resume practice</button>
        )}
        {module === 'Notifications' && !row.read_at && (
          <button disabled={working} onClick={() => perform(async () => {
            await command(`/notifications/${row.id}/read`);
            saved('Notification marked as read.');
          })}>Mark as read</button>
        )}
      </footer>
    );
  }

  return (
    <>
      {drawer && <button className="scrim" aria-label="Dismiss menu" onClick={dismissDrawer} />}
      <aside id="learner-modules" aria-label="Learner modules" ref={sidebar} className={drawer ? 'visible' : ''}
        onKeyDown={(event) => { if (drawer && event.key === 'Escape') dismissDrawer(); }}>
        <h2><Icon icon={car} width={26} /> FirstGear 360</h2>
        <button className={module === 'Dashboard' ? 'selected' : ''} onClick={() => go('Dashboard')}>Dashboard</button>
        {Object.entries(learnerGroups).map(([group, links]) => (
          <details key={group} open>
            <summary>{group}</summary>
            {links.map((link) => (
              <button key={link} type="button" className={module === link ? 'selected' : ''}
                aria-current={module === link ? 'page' : undefined} onClick={() => go(link)}>{titles[link]}</button>
            ))}
          </details>
        ))}
      </aside>
      <div className="workspace">
        <header>
          <button ref={menuButton} className="hamburger" aria-label="Menu" aria-controls="learner-modules"
            aria-expanded={drawer} onClick={() => setDrawer(!drawer)}><Icon icon={menu} /></button>
          <GlobalSearch key={module} go={go} />
          <button aria-label="Notifications" onClick={() => go('Notifications')}><Icon icon={bell} /></button>
          <button aria-label="My profile" onClick={() => go('Profile')}>{auth.user.name?.slice(0, 2).toUpperCase() || 'ME'}</button>
          <button disabled={working} onClick={() => perform(async () => {
            await auth.logout();
            navigate('/login', { replace: true });
          })}>Sign out</button>
        </header>
        <main>
          <small>FirstGear 360 / Learner</small>
          <div className="row">
            <h1>{titles[module]}</h1>
            {['Dashboard', 'Lessons'].includes(module) && (
              <button className="primary" onClick={() => setModal({ type: 'booking' })}>
                {module === 'Dashboard' ? '+ Book lesson' : '+ New booking'}
              </button>
            )}
            {module === 'Documents' && base?.enrollments?.length > 0 && (
              <button className="primary" onClick={() => setModal({ type: 'document' })}>Upload document</button>
            )}
            {module === 'Feedback' && feedbackEnrollments.length > 0 && (
              <button className="primary" onClick={() => setModal({ type: 'feedback' })}>+ New review</button>
            )}
          </div>
          {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.message}</p>}
          {(base?.error || current?.error || Object.values(current?.balances || {}).includes(null)) && (
            <div className="tools">
              <small role="alert">Some records could not be loaded.</small>
              <button onClick={() => {
                if (base?.error) setBaseVersion((value) => value + 1);
                else refresh();
              }}>Try again</button>
            </div>
          )}
          {module === 'Feedback' && <p>Average rating · {current?.rows?.length
            ? (current.rows.reduce((sum, row) => sum + Number(row.rating), 0) / current.rows.length).toFixed(1) : '—'} / 5</p>}
          <div aria-busy={!base || !current}>
            {module === 'Dashboard' ? (
              <LearnerDashboard lessons={current?.lessons} licences={current?.licences} balances={current?.balances}
                context={context} show={go} />
            ) : module === 'Profile' ? <LearnerProfile profile={base?.profile} user={auth.user} />
              : <LearnerRecords module={module} rows={current?.rows || []} context={context} unavailable={!current?.rows}
                  book={(date) => setModal({ type: 'booking', date })}
                  open={(row) => setModal({ type: 'record', row })} />}
          </div>
        </main>
      </div>
      {modal && (
        <Modal close={close} title={({
          record: titles[module], booking: modal.lesson ? 'Reschedule lesson' : 'Book lesson',
          document: 'Upload document', feedback: 'Add feedback', practice: 'Practice test',
        })[modal.type]}>
          {notice?.error && <p role="alert">{notice.message}</p>}
          {modal.type === 'record' && (
            <>
              <AsyncDetail key={module + modal.row.id} module={module} row={modal.row} context={context} />
              {recordActions(modal.row)}
            </>
          )}
          {modal.type === 'booking' && (base ? <BookingForm enrollments={activeEnrollments} courses={context.courses}
            profile={context.profile || { full_name: auth.user.name }} timezone={context.timezone}
            lesson={modal.lesson} enrollmentId={modal.enrollmentId} initialDate={modal.date}
            done={(result) => {
              go('Lessons', result.id);
              refresh();
              setNotice({ message: modal.lesson ? 'Lesson rescheduled.' : 'Lesson booked.' });
            }} /> : <p role="status">Loading booking details…</p>)}
          {modal.type === 'document' && <DocumentForm enrollments={context.enrollments} courses={context.courses}
            done={() => saved('Document uploaded for school review.')} />}
          {modal.type === 'feedback' && <FeedbackForm enrollments={feedbackEnrollments} courses={context.courses}
            instructorsByEnrollment={instructorsByEnrollment}
            done={() => saved('Feedback submitted.')} />}
          {modal.type === 'practice' && <PracticeForm attemptId={modal.id} rows={modal.rows} done={showAttempt} />}
        </Modal>
      )}
    </>
  );
}
