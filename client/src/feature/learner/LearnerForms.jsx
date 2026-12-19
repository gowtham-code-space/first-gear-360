import { useEffect, useRef, useState } from 'react';
import { command, errorText, read, uploadDocument } from './learner.api.js';
import { SearchableSelect } from '../../components/ui/SearchableSelect.jsx';
import { groupQuestions, humanize, schoolDate } from './learner.format.js';

function LearnerForm({ children, submit, button, done }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const data = await submit(new FormData(event.currentTarget));
      done(data);
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="grid gap-3" onSubmit={handleSubmit} aria-busy={busy}>
      {children}
      {error && <p role="alert">{error}</p>}
      <button className="primary" type="submit" disabled={busy}>{busy ? 'Saving…' : button}</button>
    </form>
  );
}

function EnrollmentSelect({ enrollments, courses, value, onChange, locked = false }) {
  return (
    <label className="grid gap-1">
      Enrolment
      <select name="enrollment" required disabled={locked} value={value} onChange={(event) => onChange(event.target.value)}>
        {enrollments.map((enrollment) => (
          <option key={enrollment.id} value={enrollment.id}>
            {courses.find((course) => course.id === enrollment.course_id)?.name || enrollment.enrollment_code}
          </option>
        ))}
      </select>
    </label>
  );
}

export function BookingForm({ enrollments, courses, profile, timezone, lesson, enrollmentId, initialDate, done }) {
  const [selected, setSelected] = useState(lesson?.enrollment_id || enrollmentId || enrollments[0]?.id || '');
  const [date, setDate] = useState(initialDate || schoolDate(lesson?.starts_at || new Date(), timezone));
  const [instructorId, setInstructorId] = useState(lesson?.instructor_id || '');
  const [womanPreference, setWoman] = useState(null);
  const [options, setOptions] = useState(null);
  const [credits, setCredits] = useState(null);
  const [availability, setAvailability] = useState(null);
  const [slotId, setSlotId] = useState('');
  const [revision, setRevision] = useState(0);
  const attempt = useRef(null);
  const enrollment = enrollments.find((item) => item.id === selected);
  const course = courses.find((item) => item.id === enrollment?.course_id);
  const driven = !['theory', 'simulator'].includes(lesson?.lesson_type);
  const woman = womanPreference ?? Boolean(lesson?.prefers_woman_instructor ?? enrollment?.prefers_woman_instructor);
  const today = schoolDate(new Date(), timezone);

  useEffect(() => {
    if (!enrollments.length) return;
    const controller = new AbortController();
    read('/lesson-resources', controller.signal).then(({ instructors }) => {
      if (!controller.signal.aborted) setOptions({ instructors });
    }).catch((error) => {
      if (!controller.signal.aborted) setOptions({ error: errorText(error) });
    });
    return () => controller.abort();
  }, [enrollments.length]);

  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    read(`/enrollments/${selected}/lesson-credits`, controller.signal).then((balance) => {
      if (!controller.signal.aborted) setCredits({ enrollmentId: selected, available: balance.available_credits });
    }).catch(() => {
      if (!controller.signal.aborted) setCredits(null);
    });
    return () => controller.abort();
  }, [selected, revision]);

  const instructors = (options?.instructors || []).filter((person) => (!woman || person.gender === 'woman') &&
    (!driven || (course?.vehicle_type === 'scooter' ? person.can_teach_scooter : person.can_teach_car)));
  const instructor = instructors.find((person) => person.id === instructorId) ||
    instructors.find((person) => person.id === enrollment?.preferred_instructor_id) || instructors[0];
  const queryKey = enrollment && instructor && date ? [selected, instructor.id, date, lesson?.id].join(':') : '';

  useEffect(() => {
    if (!queryKey) return;
    const [enrollment_id, instructor_id, date, lesson_id] = queryKey.split(':');
    const controller = new AbortController();
    read('/lesson-slots', controller.signal, { enrollment_id, instructor_id, date, lesson_id: lesson_id || undefined })
      .then((slots) => {
        if (!controller.signal.aborted) setAvailability({ key: queryKey, slots });
      }).catch((error) => {
        if (!controller.signal.aborted) setAvailability({ key: queryKey, error: errorText(error) });
      });
    return () => controller.abort();
  }, [queryKey, revision]);

  const current = availability?.key === queryKey ? availability : null;
  const slots = current?.slots || [];
  const slot = slots.find((item) => item.starts_at === slotId);
  const [bookingError, setBookingError] = useState('');
  const [saving, setSaving] = useState(false);

  async function confirm(event) {
    event.preventDefault();
    if (!slot || !instructor || !enrollment || attempt.current?.pending) return;
    const values = new FormData(event.currentTarget);
    const path = lesson ? '/lessons/' + lesson.id + '/reschedule' : '/lessons';
    const body = {
      instructor_id: instructor.id, vehicle_id: slot.vehicle_id, starts_at: slot.starts_at,
      pickup_location: String(values.get('pickup') || '').trim() || null, prefers_woman_instructor: woman,
      ...(!lesson && { enrollment_id: selected,
        lesson_type: course?.pricing_model === 'per_lesson' ? 'refresher' : 'practical' }),
    };
    const signature = JSON.stringify(body);
    const key = attempt.current?.signature === signature ? attempt.current.key : crypto.randomUUID();
    attempt.current = { signature, key, pending: true };
    setBookingError('');
    setSaving(true);
    try {
      const result = await command(path, body, { headers: { 'Idempotency-Key': key } });
      done(result);
    } catch (error) {
      setBookingError(errorText(error));
      if (error.response?.status === 409) {
        setSlotId('');
        setAvailability(null);
        setRevision((value) => value + 1);
      }
    } finally {
      attempt.current.pending = false;
      setSaving(false);
    }
  }

  return (
    <form onSubmit={confirm} aria-busy={saving}>
      <div className="form">
        <label>Learner<input value={profile?.full_name || '—'} disabled /></label>
        <label>Learning Type *
          <SearchableSelect ariaLabel="Learning Type" value={selected} disabled={Boolean(lesson) || !enrollments.length}
            options={enrollments.length ? enrollments.map((item) => {
              const choice = courses.find((entry) => entry.id === item.course_id);
              return { value: item.id, label: choice ? (choice.vehicle_type === 'scooter' ? 'Bike' : 'Car') +
                (enrollments.length > 1 ? ' · ' + choice.name : '') : item.enrollment_code };
            }) : [{ value: '', label: '—' }]}
            onChange={(value) => { setSelected(value); setInstructorId(''); setSlotId(''); }} />
        </label>
        <label>Date *<input type="date" required min={today} value={date}
          onChange={(event) => { setDate(event.target.value); setSlotId(''); }} /></label>
        <label>Instructor *
          <SearchableSelect ariaLabel="Instructor" value={instructor?.id || ''} disabled={!instructors.length}
            options={instructors.length ? instructors.map((item) => ({ value: item.id, label: item.full_name }))
              : [{ value: '', label: '—' }]}
            onChange={(value) => { setInstructorId(value); setSlotId(''); }} />
        </label>
        <label>Pickup address<input key={selected} name="pickup" maxLength={500}
          defaultValue={lesson?.pickup_location || enrollment?.pickup_location || profile?.pickup_location || ''} /></label>
        <label>Woman instructor
          <select value={woman ? 'yes' : 'no'} onChange={(event) => {
            setWoman(event.target.value === 'yes'); setInstructorId(''); setSlotId('');
          }}><option value="no">No</option><option value="yes">Yes</option></select>
        </label>
        <label>Status<input value={lesson ? humanize(lesson.status) : 'Scheduled'} disabled /></label>
      </div>
      <p>{course?.name || '—'} · Ends {slot?.end_time || '—'} · {credits?.enrollmentId === selected ? credits.available ?? '—' : '—'} unreserved</p>
      <div className="form">
        <label>Available Time Slots *
          <SearchableSelect ariaLabel="Available Time Slots" value={slot?.starts_at || ''} disabled={!slots.length}
            options={[{ value: '', label: '—', disabled: Boolean(slots.length) },
              ...slots.map((item) => ({ value: item.starts_at, label: item.start_time }))]} onChange={setSlotId} />
        </label>
      </div>
      {!enrollment && <p>An active enrolment is required to confirm a booking.</p>}
      {queryKey && !current && <p role="status">Checking availability…</p>}
      {current?.slots?.length === 0 && <p>No slots available for this selection.</p>}
      {(bookingError || current?.error || options?.error) && <p role="alert">{bookingError || current?.error || options?.error}</p>}
      {current?.error && <button type="button" onClick={() => {
        setAvailability(null);
        setRevision((value) => value + 1);
      }}>Retry availability</button>}
      <footer><button className="primary" type="submit" disabled={!slot || saving}>
        {saving ? 'Saving…' : lesson ? 'Confirm reschedule' : 'Confirm booking'}
      </button></footer>
    </form>
  );
}
export function DocumentForm({ enrollments, courses, done }) {
  const [selected, setSelected] = useState(enrollments[0]?.id || '');
  if (!selected) return <p>An enrolment is required to upload a document.</p>;
  return (
    <LearnerForm button="Upload document" done={done}
      submit={(values) => uploadDocument(selected, values.get('type'), values.get('file'))}>
      <EnrollmentSelect enrollments={enrollments} courses={courses} value={selected} onChange={setSelected} />
      <label className="grid gap-1">
        Document type
        <select name="type" required>
          <option value="identity">Identity proof</option>
          <option value="address">Address proof</option>
          <option value="photo">Photograph</option>
          <option value="learner_licence">Learner’s licence</option>
          <option value="enrollment_form">Enrolment form</option>
          <option value="signature">Signature</option>
          <option value="other">Other</option>
        </select>
      </label>
      <label className="grid gap-1">
        File (PDF, PNG or JPEG, up to 2 MiB)
        <input name="file" type="file" accept="application/pdf,image/png,image/jpeg" required />
      </label>
    </LearnerForm>
  );
}

export function FeedbackForm({ enrollments, instructorsByEnrollment, courses, done }) {
  const [selected, setSelected] = useState(enrollments[0]?.id || '');
  const instructors = instructorsByEnrollment.get(selected) || [];
  if (!instructors.length) return null;
  return (
    <LearnerForm button="Submit feedback" done={done}
      submit={(values) => command(`/enrollments/${selected}/feedback`, {
        instructor_id: values.get('instructor'),
        rating: Number(values.get('rating')), comment: values.get('comment').trim() || undefined,
      })}>
      <EnrollmentSelect enrollments={enrollments} courses={courses} value={selected} onChange={setSelected} />
      <label className="grid gap-1">
        Instructor
        <select key={selected} name="instructor" required defaultValue={instructors[0].id}>
          {instructors.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <label className="grid gap-1">
        Rating
        <select name="rating" required defaultValue="">
          <option value="">Select a rating</option>
          {[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} / 5</option>)}
        </select>
      </label>
      <label className="grid gap-1">Comment (optional)<textarea name="comment" maxLength={3500} /></label>
    </LearnerForm>
  );
}

export function PracticeForm({ attemptId, rows, done }) {
  const questions = groupQuestions(rows);
  if (!questions.length) return <p>This practice test has no questions.</p>;
  return (
    <LearnerForm button="Submit answers" done={done}
      submit={(values) => command(`/practice-attempts/${attemptId}/submit`, {
        answers: [...values.entries()].map(([question_id, option_id]) => ({ question_id, option_id })),
      })}>
      {questions.map((question) => (
        <fieldset key={question.id}>
          <legend>{question.text}</legend>
          {question.options.map((option) => (
            <label className="flex gap-2" key={option.id}>
              <input name={question.id} type="radio" value={option.id} /> {option.text}
            </label>
          ))}
        </fieldset>
      ))}
    </LearnerForm>
  );
}
