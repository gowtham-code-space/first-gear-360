import { useState, useEffect, useRef } from 'react';
import { fields, docs, list, find, day, statuses, roles, money } from './model';
import { SearchableSelect } from './components/ui/SearchableSelect';
import {
  course,
  credits,
  conflict,
  clock,
  minutes,
  bill,
  validity,
  latestInstructorReport,
  availableStaff,
} from './operations';
export const label = (f) =>
  ({
    birth: 'Date of birth',
    woman: 'Woman instructor required',
    hours: 'Late cancellation window (hours)',
    verified: 'Documents verified',
    gst: 'GST % (optional)',
    extraPrice: 'Extra lesson price',
    government: 'Government fees',
    initial: 'Initial payment',
    school: 'School cancellation',
    methods: 'Methods separated by |',
    time: 'Start time',
    learningType: 'Learning Type',
    repairCost: 'Repair Cost (₹)',
  })[f] || f.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase());
export function Modal({ title, close, children }) {
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog aria-label={title} ref={ref} onCancel={close}>
      <div className="row">
        <h2>{title}</h2>
        <button aria-label="Close" onClick={close}>
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}
const steps = [
  'learner phone birth email address emergency',
  'course',
  'instructor timing pickup date',
  'verified',
  'plan initial method',
  'signature',
];
const skills =
  'steering clutch braking gears observation traffic reversing hill confidence rating'.split(
    ' ',
  );
export function Editor({ d, visible, k, row, submit, role }) {
  const [saving, setSaving] = useState(false);
  const finance = role === 'Accountant';
  const wizard = k === 'Enrollments',
    lesson = k === 'Lessons',
    s = d.Settings[0],
    booking = lesson || k === 'Trials';
  const [step, setStep] = useState(0),
    [error, err] = useState('');
  const learnerBooking = role === 'Learner' && lesson;
  const instructorProgress = role === 'Instructor' && k === 'Progress';
  const instructorMaintenance = role === 'Instructor' && k === 'Maintenance';
  const receptionistEnquiry = role === 'Receptionist' && k === 'Enquiries';
  const [previewDoc, setPreviewDoc] = useState(null);
  const currentInstructor =
    row.reporter || row.instructor || visible.Instructors[0]?.name || '';
  const assignedLessonsForDate = (dateValue) =>
    visible.Lessons.filter(
      (x) =>
        x.date === dateValue &&
        (!currentInstructor || x.instructor === currentInstructor) &&
        !['Cancelled', 'Late Cancelled', 'No Show'].includes(x.status),
    ).sort(
      (a, b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id),
    );
  const operatingSlots = list(
    Math.max(0, Math.floor((minutes(s.closes) - minutes(s.opens)) / 15)),
    (i) => clock(minutes(s.opens) + 15 * i),
  );
  const slots = booking ? operatingSlots : [];
  const options = {
    status: finance && k === 'Invoices' && row.dbId && row.status !== 'Draft' ? [row.status, 'Cancelled'] : statuses[k] || 'Active|Inactive',
    verified: 'No|Yes',
    school: 'No|Yes',
    woman: 'No|Yes',
    source: 'Phone call|WhatsApp|Walk-in|Online enquiry',
    gender: 'Woman|Man',
    qualification: 'Both|Car|Scooter',
    shift: 'Morning|Evening',
    type: 'Car|Scooter',
    method: s.methods,
    plan: 'Installments|Full payment',
    kind: 'Practical|Theory|Simulator',
    learningType: 'Car + Bike|Car|Bike',
    attendance: 'Pending|Present|Absent',
    severity: 'High|Medium|Low',
    role: Object.keys(roles),
    category:
      finance ? 'Fuel|Vehicle service|Vehicle repair|Insurance|Office expenses|Other expenses' : k === 'Expenses'
        ? 'Fuel|Vehicle service|Vehicle repair|Insurance|Instructor wages|Office expenses|Other expenses'
        : null,
    readiness: 'Developing|Needs practice|Ready for review',
    test: d.Practice.map((x) => x.name),
    invoice: d.Invoices.filter(
      (x) =>
        (finance ? Number(x.balance) : bill(d, x).balance) > 0 && !['Cancelled', 'Draft'].includes(x.status),
    ).map((x) => x.id),
    learner:
      wizard || k === 'Trials' ? null : visible.Learners.map((x) => x.name),
    vehicle: d.Vehicles.map((x) => x.name),
    course: d.Courses.filter((x) => x.status === 'Active').map((x) => x.name),
    instructor: d.Instructors.map((x) => x.name),
  };
  const mechanicVehicle = role === 'Mechanic' && k === 'Vehicles';
  const keys = finance && row.dbId ? (row.status === 'Draft' ? ['due', 'status'] : ['status']) : wizard
    ? steps.join(' ').split(' ')
    : fields[k]
        .split(' ')
        .map((f) => (learnerBooking && f === 'vehicle' ? 'learningType' : f))
        .filter((f) => !(instructorMaintenance && ['cost', 'mechanic'].includes(f)))
        .concat(lesson && role !== 'Learner' ? ['school'] : [])
        .concat(mechanicVehicle ? ['repairCost'] : []);
  const optional =
    'notes remarks leave retest gst issued files extra bonus government repairCost'
      .split(' ')
      .concat(k === 'Trials' ? ['feedback'] : [])
      .concat(k === 'Expenses' ? ['vehicle'] : []);
  const choices = (f) =>
    typeof options[f] === 'string' ? options[f].split('|') : options[f];
  function type(f) {
    return 'birth date service insurance leave issued retest due'
      .split(' ')
      .includes(f)
      ? 'date'
      : ['opens', 'closes', 'time'].includes(f)
        ? 'time'
        : ['email', 'month'].includes(f)
          ? f
          : skills.includes(f) ||
            'price lessons minutes passing initial quantity amount cost repairCost rate odometer experience government gst extra bonus hours extraPrice'
              .split(' ')
              .includes(f)
            ? 'number'
            : 'text';
  }
  const [r, set] = useState(() => {
    const base = {
      ...Object.fromEntries(
        keys.map((f) => [
          f,
          optional.includes(f)
            ? ''
            : (choices(f)?.[0] ??
              {
                date: day(),
                month: day().slice(0, 7),
                time: '07:00',
                quantity: 1,
                due: day(14),
                initial: 0,
              }[f] ??
              ''),
        ]),
      ),
      ...row,
    };
    if (finance && k === 'Invoices' && !row.id) base.learner = '';
    if (lesson && !row.id && !row.vehicle && base.learner) {
      const learnerRecord = find(d.Learners, base.learner);
      const courseType = course(d, learnerRecord).type;
      const matchingVehicle =
        d.Vehicles.find(
          (x) =>
            x.type === courseType &&
            ['Available', 'Assigned'].includes(x.status),
        ) || d.Vehicles.find((x) => x.type === courseType);
      if (matchingVehicle) base.vehicle = matchingVehicle.name;
      if (!row.instructor && learnerRecord.instructor)
        base.instructor = learnerRecord.instructor;
      if (!row.pickup && learnerRecord.pickup)
        base.pickup = learnerRecord.pickup;
    }
    if (learnerBooking && !base.learningType && base.learner) {
      const learnerRecord = find(d.Learners, base.learner);
      base.learningType =
        course(d, learnerRecord).type === 'Scooter' ? 'Bike' : 'Car';
    }
    if (learnerBooking && slots.length && conflict(d, base, false)) {
      const firstOpen = slots.find(
        (t) => !conflict(d, { ...base, time: t }, false),
      );
      if (firstOpen) base.time = firstOpen;
    }
    if (mechanicVehicle && base.name) {
      const report = latestInstructorReport(d, base.name);
      if (base.repairCost == null || base.repairCost === '')
        base.repairCost = report?.cost ?? '';
    }
    if (instructorMaintenance) {
      if (!base.reporter) base.reporter = currentInstructor;
      const dateLessons = assignedLessonsForDate(base.date);
      if (!row.id) {
        base.time = dateLessons[0]?.time || '';
        base.vehicle = dateLessons[0]?.vehicle || '';
      }
    }
    if (receptionistEnquiry) {
      if (!row.id && !row.timing) base.timing = operatingSlots[0] || '';
      const validStaff = availableStaff(d, base.date, base.timing, row.id);
      if (!row.id || (base.staff && !validStaff.includes(base.staff))) {
        base.staff = validStaff[0] || '';
      }
    }
    return base;
  });
  const [selectedLessonId, setSelectedLessonId] = useState(() => {
    if (!instructorMaintenance) return '';
    const dateLessons = assignedLessonsForDate(r.date);
    const matched =
      dateLessons.find(
        (x) => x.time === r.time && (!r.vehicle || x.vehicle === r.vehicle),
      ) || dateLessons.find((x) => x.time === r.time);
    return matched?.id || (row.id && r.time ? '__existing__' : '');
  });
  const financeExpense = finance && k === 'Expenses';
  const needsVehicle = financeExpense &&
    ['Fuel', 'Vehicle service', 'Vehicle repair', 'Insurance'].includes(r.category);
  const update = (f, v) => {
    const next = { ...r, [f]: v };
    if (instructorMaintenance && f === 'date') {
      const dateLessons = assignedLessonsForDate(v);
      const firstLesson = dateLessons[0];
      setSelectedLessonId(firstLesson?.id || '');
      next.time = firstLesson?.time || '';
      next.vehicle = firstLesson?.vehicle || '';
    }
    if (receptionistEnquiry && ['date', 'timing'].includes(f)) {
      const validStaff = availableStaff(d, next.date, next.timing, r.id);
      if (next.staff && !validStaff.includes(next.staff)) {
        next.staff = '';
      }
    }
    if (f === 'course' && wizard && r.plan === 'Full payment')
      next.initial = bill(d, {
        price: find(d.Courses, v).price,
        quantity: 1,
        gst: s.gst,
      }).total;
    if (f === 'learner' && booking) {
      const l = find(d.Learners, v);
      if (l.name)
        Object.assign(next, {
          instructor: l.instructor,
          pickup: l.pickup,
          vehicle: d.Vehicles.find((x) => x.type === course(d, l).type)?.name,
        });
    }
    if (f === 'learner' && k === 'RTO')
      next.vehicle =
        d.Lessons.find(
          (x) =>
            x.learner === v &&
            find(d.Vehicles, x.vehicle).status === 'Available',
        )?.vehicle || r.vehicle;
    if (f === 'plan' && v === 'Full payment')
      next.initial = bill(d, {
        price: course(d, r).price,
        quantity: 1,
        gst: s.gst,
      }).total;
    if (
      learnerBooking &&
      ['date', 'learningType', 'instructor', 'woman'].includes(f) &&
      conflict(d, next, false)
    ) {
      const firstOpen = slots.find(
        (t) => !conflict(d, { ...next, time: t }, false),
      );
      if (firstOpen) next.time = firstOpen;
    }
    set(next);
    err('');
  };
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (wizard && step < 5) {
          setStep(step + 1);
          return;
        }
        if (instructorMaintenance) {
          if (!r.time) {
            err('Select an assigned lesson slot');
            return;
          }
          if (!r.vehicle) {
            err('No vehicle is assigned to the selected slot');
            return;
          }
        }
        if (receptionistEnquiry) {
          if (!r.timing) {
            err('Select an available time slot');
            return;
          }
          const validStaff = availableStaff(d, r.date, r.timing, r.id);
          if (!validStaff.length) {
            err('No staff members are available for the selected date and time slot');
            return;
          }
          if (!r.staff || !validStaff.includes(r.staff)) {
            err('Selected staff member is unavailable for this date and slot');
            return;
          }
        }
        try {
          if (finance) setSaving(true);
          if (finance) await submit(k, r);
          else submit(k, r);
        } catch (e) {
          err(e.message);
        } finally {
          if (finance) setSaving(false);
        }
      }}
    >
      {wizard && (
        <h3>
          {step + 1} / 6 ·{' '}
          {
            [
              'Learner information',
              'Select course',
              'Preferences',
              'Document verification',
              'Payment plan',
              'Confirm enrollment',
            ][step]
          }
        </h3>
      )}
      <div className="form">
        {(wizard ? steps[step].split(' ') : keys).map((f) => {
          if (
            learnerBooking &&
            ['attendance', 'vehicle', 'time'].includes(f)
          )
            return null;
          const props = {
            value: r[f] ?? '',
            required: !optional.includes(f) || (needsVehicle && f === 'vehicle'),
            disabled: !!(
              (f === 'initial' && r.plan === 'Full payment') ||
              (row.id && ['name', 'learner'].includes(f)) ||
              (role === 'Learner' && f === 'learner') ||
              (role === 'Instructor' && f === 'instructor') ||
              (instructorMaintenance && f === 'reporter')
            ),
            onChange: (e) => update(f, e.target.value),
          };
          if (instructorMaintenance && f === 'time') {
            const dateLessons = assignedLessonsForDate(r.date);
            const timeCounts = dateLessons.reduce((acc, item) => {
              acc[item.time] = (acc[item.time] || 0) + 1;
              return acc;
            }, {});
            const slotOpts = dateLessons.map((item) => ({
              value: item.id,
              label:
                timeCounts[item.time] > 1
                  ? `${item.time} · ${item.id}`
                  : item.time,
            }));
            if (selectedLessonId === '__existing__' && r.time) {
              slotOpts.unshift({ value: '__existing__', label: r.time });
            }
            return (
              <label key={f}>
                Slot Timing
                <span aria-hidden="true"> *</span>
                <SearchableSelect
                  value={selectedLessonId}
                  required
                  ariaLabel="Slot Timing"
                  placeholder={
                    slotOpts.length
                      ? 'Select a slot'
                      : 'No assigned lesson slots'
                  }
                  disabled={!slotOpts.length}
                  onChange={(lessonId) => {
                    setSelectedLessonId(lessonId);
                    if (lessonId === '__existing__') return;
                    const chosen = dateLessons.find((x) => x.id === lessonId);
                    set({
                      ...r,
                      time: chosen?.time || '',
                      vehicle: chosen?.vehicle || '',
                    });
                    err('');
                  }}
                  options={slotOpts}
                />
              </label>
            );
          }
          if (receptionistEnquiry && f === 'timing') {
            return (
              <label key={f}>
                Available Time Slots
                <span aria-hidden="true"> *</span>
                <SearchableSelect
                  value={r.timing ?? ''}
                  required
                  ariaLabel="Available Time Slots"
                  placeholder="Select a time slot"
                  onChange={(nextTime) => update('timing', nextTime)}
                  options={[
                    ...(r.timing && !operatingSlots.includes(r.timing)
                      ? [{ value: r.timing, label: r.timing }]
                      : []),
                    ...operatingSlots.map((slot) => ({
                      value: slot,
                      label: slot,
                    })),
                  ]}
                />
              </label>
            );
          }
          if (receptionistEnquiry && f === 'staff') {
            const staffOpts = availableStaff(d, r.date, r.timing, r.id);
            return (
              <label key={f}>
                Available Staff
                <span aria-hidden="true"> *</span>
                <SearchableSelect
                  value={r.staff ?? ''}
                  required
                  disabled={!staffOpts.length}
                  ariaLabel="Available Staff"
                  placeholder={
                    staffOpts.length
                      ? 'Select staff member'
                      : 'No staff members available'
                  }
                  onChange={(nextStaff) => update('staff', nextStaff)}
                  options={staffOpts.map((name) => ({
                    value: name,
                    label: name,
                  }))}
                />
                {!staffOpts.length && (
                  <small role="status">
                    No staff members available for this date and slot
                  </small>
                )}
              </label>
            );
          }
          if (instructorMaintenance && f === 'vehicle') {
            return (
              <label key={f}>
                {label(f)}
                <input
                  type="text"
                  value={r.vehicle || 'No vehicle assigned'}
                  readOnly
                  disabled
                  aria-label="Assigned vehicle"
                />
              </label>
            );
          }
          let opts = choices(f);
          if (f === 'status' && lesson && !row.id)
            opts = ['Scheduled', 'Confirmed'];
          if (f === 'status' && lesson)
            opts = opts.filter(
              (x) => !['Late Cancelled', 'Needs rescheduling'].includes(x),
            );
          if (f === 'status' && lesson && role === 'Learner')
            opts = row.id
              ? [row.status, 'Rescheduled', 'Cancelled']
              : ['Scheduled'];
          if (f === 'status' && lesson && role === 'Instructor')
            opts = ['Confirmed', 'In Progress', 'Completed', 'No Show'];
          if (f === 'status' && mechanicVehicle)
            opts = ['Under Maintenance', 'Breakdown', 'Available'];
          return (
            <label key={f}>
              {label(f)}
              {props.required && !props.disabled && <span aria-hidden="true"> *</span>}
              {finance && f === 'learner' ? (
                <>
                  <input {...props} list="finance-learners" placeholder="Learner name or ID" />
                  <datalist id="finance-learners">
                    {opts.map((name) => <option key={name} value={name} />)}
                  </datalist>
                </>
              ) : opts ? (
                role === 'Learner' || instructorProgress ? (
                  <SearchableSelect
                    value={props.value}
                    disabled={props.disabled}
                    required={props.required}
                    searchableThreshold={instructorProgress ? 0 : 10}
                    ariaLabel={label(f)}
                    onChange={(nextValue) => update(f, nextValue)}
                    options={[
                      ...(optional.includes(f)
                        ? [{ value: '', label: 'None' }]
                        : []),
                      ...[
                        ...new Set([
                          ...opts,
                          ...(props.value ? [props.value] : []),
                        ]),
                      ].map((v) => ({
                        value: v,
                        label:
                          v +
                          (f === 'invoice'
                            ? ' · ' +
                              d.Invoices.find((x) => x.id === v)?.learner
                            : ''),
                      })),
                    ]}
                  />
                ) : (
                  <select {...props}>
                    {optional.includes(f) && <option value="">None</option>}
                    {[
                      ...new Set([
                        ...opts,
                        ...(props.value ? [props.value] : []),
                      ]),
                    ].map((v) => (
                      <option key={v} value={v}>
                        {v}
                        {f === 'invoice'
                          ? ' · ' + d.Invoices.find((x) => x.id === v)?.learner
                          : ''}
                      </option>
                    ))}
                  </select>
                )
              ) : (
                <input
                  {...props}
                  type={type(f)}
                  pattern={
                    ['phone', 'emergency'].includes(f) ? '[0-9]{10}' : undefined
                  }
                  min={
                    type(f) === 'date'
                      ? undefined
                      : skills.includes(f) ||
                        ['quantity', 'minutes', 'lessons'].includes(f)
                        ? 1
                        : 0
                  }
                  max={
                    skills.includes(f) ? 5 : f === 'passing' ? 100 : undefined
                  }
                  step={
                    [
                      'amount',
                      'price',
                      'gst',
                      'initial',
                      'government',
                      'rate',
                      'repairCost',
                    ].includes(f)
                      ? '0.01'
                      : undefined
                  }
                />
              )}
            </label>
          );
        })}
        {financeExpense && r.category === 'Fuel' && (
          <label>
            Litres <span aria-hidden="true">*</span>
            <input
              type="number"
              required
              min="0.01"
              step="0.01"
              inputMode="decimal"
              value={r.litres ?? ''}
              onChange={(event) => update('litres', event.target.value)}
            />
          </label>
        )}
      </div>
      {((wizard && step === 3) ||
        k === 'Learners' ||
        k === 'Maintenance' ||
        receptionistEnquiry) && (
        <>
          <h3>
            {receptionistEnquiry
              ? 'Documents (optional)'
              : 'Fictional files only · stored on this device'}
          </h3>
          {(k === 'Maintenance'
            ? ['Photo']
            : receptionistEnquiry
              ? docs.slice(0, 4)
              : docs
          ).map((f) => {
            const value = r.files?.[f];
            const fileName = r.fileNames?.[f];
            return (
              <div key={f} style={{ marginBottom: '10px' }}>
                <label>
                  {f}{' '}
                  {value
                    ? `✓ Uploaded${fileName ? ' · ' + fileName : ''}`
                    : ''}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,application/pdf"
                    onChange={(e) => {
                      const file = e.target.files[0];
                      if (!file) return;
                      if (
                        file.size > 300000 ||
                        !['image/png', 'image/jpeg', 'application/pdf'].includes(
                          file.type,
                        )
                      )
                        return err('Choose a PNG, JPEG or PDF below 300 KB');
                      const reader = new FileReader();
                      reader.onload = () =>
                        set((prev) => ({
                          ...prev,
                          files: { ...prev.files, [f]: reader.result },
                          fileNames: { ...prev.fileNames, [f]: file.name },
                        }));
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
                {receptionistEnquiry && value && (
                  <div className="tools" style={{ marginTop: '4px' }}>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewDoc((curr) => (curr === f ? null : f))
                      }
                    >
                      {previewDoc === f ? 'Hide preview' : 'Preview'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewDoc((curr) => (curr === f ? null : curr));
                        set((prev) => {
                          const nextFiles = { ...(prev.files || {}) };
                          const nextNames = { ...(prev.fileNames || {}) };
                          delete nextFiles[f];
                          delete nextNames[f];
                          return {
                            ...prev,
                            files: nextFiles,
                            fileNames: nextNames,
                          };
                        });
                      }}
                    >
                      Remove
                    </button>
                  </div>
                )}
                {receptionistEnquiry && previewDoc === f && value && (
                  <article className="document" style={{ marginTop: '6px' }}>
                    {value.startsWith('data:image') ? (
                      <img alt={f} src={value} />
                    ) : value.startsWith('data:application/pdf') ? (
                      <iframe title={f} src={value} />
                    ) : (
                      <p>{value}</p>
                    )}
                  </article>
                )}
              </div>
            );
          })}
          {!receptionistEnquiry && (
            <button
              type="button"
              onClick={() =>
                update(
                  'files',
                  Object.fromEntries(
                    (k === 'Maintenance' ? ['Photo'] : docs).map((f) => [
                      f,
                      'Sample ' + f,
                    ]),
                  ),
                )
              }
            >
              Use sample files
            </button>
          )}
        </>
      )}
      {wizard && step >= 4 && (
        <p>
          {r.learner} · {r.course} · {money(course(d, r).price)} · {r.pickup} ·{' '}
          {r.verified === 'Yes' ? 'Verified' : 'Documents pending'} · Initial{' '}
          {money(r.initial)}
        </p>
      )}
      {booking && (
        <>
          <p>
            {course(d, r).name} · Ends{' '}
            {clock(minutes(r.time) + Number(course(d, r).minutes))}{' '}
            {lesson && ' · ' + credits(d, r.learner).available + ' unreserved'}
          </p>
          {learnerBooking ? (
            <div className="form">
              <label>
                Available Time Slots *
                <SearchableSelect
                  value={r.time ?? ''}
                  required
                  ariaLabel="Available Time Slots"
                  placeholder="No available time slots"
                  onChange={(nextTime) => update('time', nextTime)}
                  options={slots.map((time) => {
                    const reason = conflict(d, { ...r, time }, false);
                    return {
                      value: time,
                      label: time + (reason ? ' · ' + reason : ''),
                      disabled: Boolean(reason),
                    };
                  })}
                />
              </label>
            </div>
          ) : (
            <details open>
              <summary>Time slots · unavailable times disabled</summary>
              <div className="slots">
                {slots.map((time) => {
                  const reason = conflict(d, { ...r, time }, !lesson);
                  return (
                    <button
                      key={time}
                      type="button"
                      title={reason}
                      disabled={!!reason}
                      className={r.time === time ? 'selected' : ''}
                      onClick={() => update('time', time)}
                    >
                      {time}
                    </button>
                  );
                })}
              </div>
            </details>
          )}
          {conflict(d, r, !lesson) && <p>{conflict(d, r, !lesson)}</p>}
        </>
      )}
      {k === 'Licences' && r.issued && (
        <p>
          Eligible {validity(r).eligible} · Expires {validity(r).expiry}
        </p>
      )}
      {k === 'Invoices' && !row.dbId && (
        <p>Total {money(bill(d, r).total)} · Blank GST applies no demo tax</p>
      )}
      {error && <p role="alert">{error}</p>}
      <footer>
        {wizard && step > 0 && (
          <button type="button" onClick={() => setStep(step - 1)}>
            Back
          </button>
        )}
        <button className="primary" disabled={saving} aria-busy={saving}>
          {wizard && step < 5
            ? 'Continue'
            : lesson
              ? 'Confirm booking'
              : 'Save'}
        </button>
      </footer>
    </form>
  );
}
export function Quiz({ test, d, submit }) {
  const qs = d.Questions.filter((x) => x.test === test.name),
    [index, go] = useState(0),
    [answers, set] = useState({}),
    [seconds, tick] = useState(test.minutes * 60);
  useEffect(() => {
    if (seconds > 0) {
      const id = setTimeout(() => tick(seconds - 1), 1000);
      return () => clearTimeout(id);
    }
  }, [seconds]);
  const q = qs[index];
  if (!q) return <p>Add questions to this practice test first.</p>;
  return (
    <>
      <p>
        Practice only · {seconds}s left · {index + 1} / {qs.length}
      </p>
      <h2>{q.question}</h2>
      {[q.correct, q.alternative, q.distractor].sort().map((a) => (
        <button
          key={a}
          disabled={!seconds}
          className={answers[index] === a ? 'selected' : ''}
          onClick={() => set({ ...answers, [index]: a })}
        >
          {a}
        </button>
      ))}
      <footer>
        <button disabled={!index} onClick={() => go(index - 1)}>
          Previous
        </button>
        {index < qs.length - 1 && seconds ? (
          <button onClick={() => go(index + 1)}>Next</button>
        ) : (
          <button
            className="primary"
            onClick={() => {
              const score = Math.round(
                (100 * qs.filter((x, i) => answers[i] === x.correct).length) /
                qs.length,
              );
              submit('Attempts', {
                learner: 'Anaya Patil',
                test: test.name,
                score,
                date: day(),
                status: score >= test.passing ? 'Passed' : 'Failed',
                review: qs
                  .map(
                    (x, i) =>
                      x.question +
                      ' · ' +
                      (answers[i] || 'Skipped') +
                      ' → ' +
                      x.correct +
                      ' · ' +
                      x.explanation,
                  )
                  .join('\n'),
              });
            }}
          >
            Submit practice
          </button>
        )}
      </footer>
    </>
  );
}
