import { useRef, useState } from 'react';
import { SearchableSelect } from './components/ui/SearchableSelect';
import {
  attachReport, downloadReport, instructorError, readiness, saveInstructor,
} from './api/instructor';
import { display } from './RecordTable';

export function InstructorProfile({ data }) {
  const format = (value) => new Date(value).toLocaleString('en-IN', {
    timeZone: data.profile.timezone, dateStyle: 'medium', timeStyle: 'short',
  });
  return (
    <>
      <p>{data.profile.school_name} / {data.profile.timezone}</p>
      <h3>Shifts</h3>
      {data.shifts.length === 0 && <p>No shifts assigned.</p>}
      {data.shifts.map((x, index) => (
        <p key={index}>
          {['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][x.weekday]} {x.shift_name}
          {' '}{x.start_time} - {x.end_time} from {display('date', x.effective_from.slice(0, 10))}
          {x.effective_until && ' to ' + display('date', x.effective_until.slice(0, 10))}
        </p>
      ))}
      <h3>Leave</h3>
      {data.leaves.length === 0 && <p>No leave recorded.</p>}
      {data.leaves.map((x, index) => (
        <p key={index}>{format(x.starts_at)} - {format(x.ends_at)} ({x.status})</p>
      ))}
    </>
  );
}

export function ReportAttachment({ id }) {
  const [error, fail] = useState('');
  return (
    <>
      <button type="button" onClick={() => downloadReport(id).catch((e) => fail(instructorError(e)))}>
        Download report attachment
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

export function InstructorEditor({ data, modal, onSaved }) {
  const { k, row, requestId } = modal;
  const assessment = k === 'Progress';
  const report = k === 'Maintenance';
  const eligible = data.Lessons.filter((x) => {
    if (assessment) return x.status === 'Completed' && x.learnerId &&
      (!row.learnerId || row.learnerId === x.learnerId);
    if (report) return x.vehicle && !['Cancelled', 'Rescheduled', 'Late Cancelled', 'No Show'].includes(x.status);
    return x.id === row.id;
  });
  const [lessonId, select] = useState(row.lessonId || (report && row.id ? '' : eligible[0]?.id || ''));
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedReport, remember] = useState(null);
  const attempt = useRef(null);
  const lesson = eligible.find((x) => x.id === lessonId);
  const previous = assessment && data.Progress.find((x) => x.lessonId === lessonId);
  const skills = data.skills.filter((x) => Number(x.is_active));
  const fixed = row.id || row.lessonId;
  const noLesson = !lesson && !(report && row.id);
  const canStart = lesson && lesson.kind !== 'Rto' &&
    ['Scheduled', 'Confirmed'].includes(lesson.status);

  async function save(event) {
    event.preventDefault();
    if (busy || noLesson) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    fail('');
    try {
      let body;
      if (assessment) {
        body = {
          readiness: values.readiness, feedback: values.feedback.trim() || undefined,
          improvement_areas: values.improvement.trim() || undefined,
          next_lesson_focus: values.focus.trim() || undefined,
          ratings: skills.map(({ id }) => ({
            skill_id: id, rating: Math.round(Number(values['skill-' + id]) * 20),
          })),
        };
      } else if (report) {
        body = { issue_description: values.issue.trim(), severity: values.severity };
      } else {
        body = { action: values.action || undefined, notes: values.notes.trim() };
      }
      const signature = JSON.stringify([lessonId, body]);
      if (attempt.current?.signature !== signature) {
        attempt.current = { signature, key: attempt.current ? crypto.randomUUID() : requestId };
      }
      const result = savedReport || await saveInstructor(k, row, lessonId, body, attempt.current.key);
      if (report && values.file?.size) {
        remember(result);
        try {
          await attachReport(result.id, values.file, requestId + '-file');
        } catch (e) {
          fail('Report saved. Attachment failed. Choose a file to retry or finish without it. ' + instructorError(e));
          return;
        }
      }
      await onSaved(k, result.id);
    } catch (e) {
      fail(instructorError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save}>
      {noLesson ? (
        <p role="status">{assessment
          ? 'A completed lesson with a learner is required for an assessment.'
          : 'No assigned lessons with a vehicle are available.'}</p>
      ) : (
        <>
          {!fixed && (
            <label>Assigned lesson *
              <SearchableSelect
                required ariaLabel="Assigned lesson" value={lessonId}
                disabled={busy || Boolean(savedReport)}
                onChange={(id) => { select(id); fail(''); }}
                options={eligible.map((x) => ({
                  value: x.id,
                  label: [display('date', x.date), x.time, x.learner, x.vehicle, '#' + x.id].filter(Boolean).join(' / '),
                }))}
              />
            </label>
          )}
          {lesson && <p>{lesson.learner} / {display('date', lesson.date)} / {lesson.time} - {lesson.end} / {lesson.vehicle || lesson.kind}</p>}
          {assessment && (
            <div key={lessonId}>
              <h3>{previous ? 'Update assessment' : 'Assess skills'} (out of 5)</h3>
              {!skills.length && <p role="alert">No active skills are configured.</p>}
              <div className="form">
                {skills.map((skill) => (
                  <label key={skill.id}>{skill.name} *
                    <input type="number" required name={'skill-' + skill.id} min="0" max="5" step="0.05"
                      defaultValue={previous?.scores[skill.id] ?? ''} />
                  </label>
                ))}
                <label>Readiness *
                  <select name="readiness" required defaultValue={Object.keys(readiness).find((v) => readiness[v] === previous?.readiness) || ''}>
                    <option value="">Select readiness</option>
                    {Object.entries(readiness).map(([v, name]) => <option key={v} value={v}>{name}</option>)}
                  </select>
                </label>
                <label>Feedback<input name="feedback" maxLength={3000} defaultValue={previous?.feedback || ''} /></label>
                <label>Improvement areas<input name="improvement" maxLength={3000} defaultValue={previous?.improvement || ''} /></label>
                <label>Next lesson focus<input name="focus" maxLength={3000} defaultValue={previous?.focus || ''} /></label>
              </div>
            </div>
          )}
          {report && (
            <>
              <div className="form">
                <label>Issue *
                  <input name="issue" readOnly={Boolean(savedReport)} required maxLength={3500} defaultValue={row.issue || ''} />
                </label>
                <label>Severity *
                  <select name="severity" disabled={Boolean(savedReport)} defaultValue={row.severity?.toLowerCase() || 'medium'}>
                    <option value="low">Low</option><option value="medium">Medium</option>
                    <option value="high">High</option><option value="critical">Critical</option>
                  </select>
                </label>
                <label>Vehicle<input readOnly value={row.vehicle || lesson?.vehicle || ''} /></label>
                <label>Reporter<input readOnly value={data.profile.full_name} /></label>
              </div>
              {!row.id && <p>Reporting a breakdown marks this vehicle unavailable and flags affected bookings for rescheduling.</p>}
              <label>Attachment (PNG, JPEG or PDF, up to 2 MiB)
                <input type="file" name="file" accept="image/png,image/jpeg,application/pdf" />
              </label>
            </>
          )}
          {k === 'Lessons' && (
            <div className="form">
              <label>Lesson status
                <select name="action" defaultValue="">
                  <option value="">{lesson.status}</option>
                  {canStart && <option value="start">Start lesson</option>}
                  {canStart && <option value="no_show">No show (absent)</option>}
                  {lesson.status === 'In Progress' && <option value="complete">Complete (present)</option>}
                </select>
              </label>
              <label>Notes<input name="notes" maxLength={3000} defaultValue={row.notes} /></label>
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          <footer>
            {savedReport && <button type="button" disabled={busy} onClick={() => onSaved(k, savedReport.id)}>Finish without attachment</button>}
            <button className="primary" disabled={busy || (assessment && !skills.length)}>
              {busy ? 'Saving...' : savedReport ? 'Retry upload' : report && !row.id ? 'Report breakdown' : 'Save'}
            </button>
          </footer>
        </>
      )}
    </form>
  );
}
