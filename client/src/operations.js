import { day, find, sum, active, docs } from './model.js';
export const course = (d, r) =>
  find(d.Courses, r.course || find(d.Learners, r.learner).course);
export const minutes = (t) => Number(t?.slice(0, 2)) * 60 + Number(t?.slice(3));
export const clock = (n) =>
  String(Math.floor(n / 60)).padStart(2, '0') +
  ':' +
  String(n % 60).padStart(2, '0');
export function credits(d, name) {
  const l = find(d.Learners, name),
    rows = d.Lessons.filter((r) => r.learner === name),
    purchased = +course(d, l).lessons,
    extra = +l.extra || 0,
    completed = rows.filter((r) => r.status === 'Completed').length,
    late = rows.filter((r) => r.status === 'Late Cancelled').length,
    reserved = rows.filter(active).length,
    remaining = purchased + extra - completed - late;
  return {
    purchased,
    extra,
    completed,
    late,
    reserved,
    remaining,
    available: remaining - reserved,
  };
}
export function conflict(d, r, trial = false) {
  const c = course(d, r),
    i = find(d.Instructors, r.instructor),
    v = find(d.Vehicles, r.vehicle),
    s = d.Settings[0],
    start = minutes(r.time),
    end = start + Number(c.minutes);
  if (!c.name || (!trial && find(d.Learners, r.learner).status !== 'Active'))
    return 'Select an active learner and course';
  if (
    !trial &&
    credits(
      { ...d, Lessons: d.Lessons.filter((x) => x.id !== r.id) },
      r.learner,
    ).available < 1
  )
    return 'No unreserved lessons left';
  if (
    !Number.isFinite(end) ||
    start < minutes(s.opens) ||
    end > minutes(s.closes)
  )
    return 'Outside school hours';
  if (i.status !== 'Available' || i.leave === r.date)
    return 'Instructor absent';
  if (i.shift === 'Morning' ? end > 780 : start < 780)
    return 'Outside instructor shift';
  if (r.woman === 'Yes' && i.gender !== 'Woman')
    return 'Select a woman instructor';
  if (!['Both', c.type].includes(i.qualification))
    return 'Instructor qualification mismatch';
  if (v.type !== c.type) return 'Select a ' + c.type;
  if (!['Available', 'Assigned'].includes(v.status))
    return 'Vehicle unavailable';
  for (const x of [...d.Lessons, ...d.Trials]) {
    if (
      x.id === r.id ||
      x.date !== r.date ||
      !active(x) ||
      minutes(x.time) >= end ||
      minutes(x.time) + Number(course(d, x).minutes) <= start
    )
      continue;
    for (const k of ['learner', 'instructor', 'vehicle'])
      if (x[k] === r[k]) return k + ' already booked';
  }
}
export const reportedVehicleStatuses = ['Under Maintenance', 'Breakdown'];
export function latestInstructorReport(d, vehicleName) {
  const instructors = new Set(d.Instructors.map((x) => x.name));
  return (
    d.Maintenance.find(
      (m) =>
        m.vehicle === vehicleName &&
        m.status !== 'Completed' &&
        instructors.has(m.reporter),
    ) || null
  );
}
export function instructorReportedVehicles(d) {
  return d.Vehicles.filter(
    (v) =>
      reportedVehicleStatuses.includes(v.status) &&
      Boolean(latestInstructorReport(d, v.name)),
  );
}
export function missedLearnerSlots(d) {
  return d.Lessons.filter(
    (x) =>
      !['Cancelled', 'Late Cancelled'].includes(x.status) &&
      (x.status === 'No Show' || (x.attendance === 'Absent' && !active(x))),
  ).sort(
    (a, b) =>
      String(b.date || '').localeCompare(String(a.date || '')) ||
      String(b.time || '').localeCompare(String(a.time || '')),
  );
}
export function instructorBreakdownRecords(d) {
  const instructors = new Set(d.Instructors.map((x) => x.name));
  return d.Maintenance.filter((m) => instructors.has(m.reporter))
    .map((m) => {
      const vehicle = find(d.Vehicles, m.vehicle);
      return {
        ...m,
        registration: vehicle.registration || '—',
        vehicleDisplay: vehicle.registration
          ? `${m.vehicle} (${vehicle.registration})`
          : m.vehicle,
        repairStatus:
          m.status === 'Completed'
            ? 'Completed'
            : reportedVehicleStatuses.includes(vehicle.status)
              ? vehicle.status
              : m.status,
      };
    })
    .sort(
      (a, b) =>
        String(b.date || '').localeCompare(String(a.date || '')) ||
        String(b.time || '').localeCompare(String(a.time || '')),
    );
}
export function currentMinutesIST(now = new Date()) {
  const hhmm = now.toLocaleTimeString('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return minutes(hhmm);
}
export function vehicleUsage(d, vehicle, now = new Date()) {
  const today = now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' });
  const nowMins = currentMinutesIST(now);
  const currentLesson = d.Lessons.find((x) => {
    if ((x.vehicleId ? x.vehicleId !== vehicle.id : x.vehicle !== vehicle.name) || x.date !== today || !active(x))
      return false;
    if (x.status === 'In Progress') return true;
    const start = minutes(x.time);
    const duration = x.end ? minutes(x.end) - start : Number(course(d, x).minutes) || 45;
    return start <= nowMins && nowMins < start + duration;
  });
  if (currentLesson) {
    const start = minutes(currentLesson.time);
    const duration = currentLesson.end ? minutes(currentLesson.end) - start : Number(course(d, currentLesson).minutes) || 45;
    return {
      currentStatus: 'In Use',
      assignedInstructor: currentLesson.instructor || '—',
      assignedLearner: currentLesson.learner || '—',
      slotTiming: `${currentLesson.time}–${clock(start + duration)}`,
      lessonStatus: currentLesson.status,
    };
  }
  return {
    currentStatus: ['Under Maintenance', 'Breakdown', 'Inactive'].includes(
      vehicle.status,
    )
      ? vehicle.status
      : 'Available',
    assignedInstructor: '—',
    assignedLearner: '—',
    slotTiming: '—',
    lessonStatus: 'Not in use',
  };
}
export function availableStaff(d, date, timing, excludeEnquiryId = '') {
  const isSlot = Boolean(timing && /^\d{2}:\d{2}$/.test(timing));
  const start = isSlot ? minutes(timing) : null;
  const occupiedByEnquiry = new Set(
    d.Enquiries.filter(
      (e) =>
        e.id !== excludeEnquiryId &&
        e.date === date &&
        isSlot &&
        e.timing === timing &&
        !['Enrolled', 'Not Interested'].includes(e.status),
    ).map((e) => e.staff),
  );
  const staffList = [];
  for (const u of d.Users || []) {
    if (u.role === 'Learner' || u.status !== 'Active') continue;
    if (!occupiedByEnquiry.has(u.name)) staffList.push(u.name);
  }
  for (const i of d.Instructors || []) {
    if (i.status !== 'Available' || i.leave === date) continue;
    if (isSlot) {
      if (i.shift === 'Morning' ? start >= 780 : start < 780) continue;
      const busy = [...d.Lessons, ...d.Trials].some((x) => {
        if (x.date !== date || !active(x) || x.instructor !== i.name)
          return false;
        const xStart = minutes(x.time);
        const xEnd = xStart + (Number(course(d, x).minutes) || 45);
        return xStart <= start && start < xEnd;
      });
      if (busy) continue;
    }
    if (!occupiedByEnquiry.has(i.name) && !staffList.includes(i.name))
      staffList.push(i.name);
  }
  return staffList;
}
export function buildBreadcrumbs({
  module,
  modal,
  titles = {},
  permit = () => true,
  go,
  show,
  closeModal,
}) {
  const hasModal = Boolean(modal && (modal.profile || permit(modal.k)));
  const items = [
    {
      label: 'Dashboard',
      onClick:
        module !== 'Dashboard' || hasModal ? () => go?.('Dashboard') : undefined,
    },
  ];
  if (module !== 'Dashboard' && permit(module)) {
    items.push({
      label: titles[module] || module,
      onClick: hasModal ? () => closeModal?.() : undefined,
    });
  }
  if (!hasModal) return items;
  if (modal.profile) return [...items, { label: 'Profile' }];

  if (modal.k !== module) {
    items.push({
      label: titles[modal.k] || modal.k,
      onClick: () => go?.(modal.k),
    });
  }

  const singular =
    {
      Lessons: 'Lesson',
      Enquiries: 'Enquiry',
      Vehicles: 'Vehicle',
      Invoices: 'Invoice',
      Progress: 'Progress',
      Maintenance: 'Repair',
      RTO: 'RTO Test',
      Practice: 'Test',
      Feedback: 'Feedback',
    }[modal.k] || modal.k.replace(/ies$/, 'y').replace(/s$/, '');

  const recordName = modal.row?.name || modal.row?.learner || modal.row?.id;

  if (modal.edit) {
    if (modal.row?.id) {
      items.push({
        label: recordName || `${singular} Details`,
        onClick: () => show?.(modal.k, modal.row),
      });
      items.push({ label: modal.k === 'Progress' ? 'Review' : 'Edit' });
    } else {
      items.push({
        label:
          modal.k === 'Lessons'
            ? 'Book Lesson'
            : modal.k === 'Progress'
              ? 'Review'
              : `New ${singular}`,
      });
    }
  } else if (modal.quiz) {
    items.push({
      label: modal.row?.name || 'Practice Test',
      onClick: () => show?.(modal.k, modal.row),
    });
    items.push({ label: 'Quiz' });
  } else {
    const detailLabel = recordName || `${singular} Details`;
    if (modal.tab && modal.tab !== 'Overview') {
      items.push({
        label: detailLabel,
        onClick: () => show?.(modal.k, modal.row, 'Overview'),
      });
      items.push({ label: modal.tab });
    } else {
      items.push({ label: detailLabel });
    }
  }

  return items;
}
export function validity(r) {
  if (!r.issued) return {};
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(r.issued) ||
    !Number.isFinite(Date.parse(r.issued)) ||
    day(0, r.issued) !== r.issued
  )
    return { warning: 'Invalid issue date' };
  const dt = new Date(r.issued),
    n = dt.getUTCDate();
  dt.setUTCDate(1);
  dt.setUTCMonth(dt.getUTCMonth() + 6);
  dt.setUTCDate(
    Math.min(
      n,
      new Date(
        Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0),
      ).getUTCDate(),
    ),
  );
  return { eligible: day(30, r.issued), expiry: dt.toISOString().slice(0, 10) };
}
export function bill(d, r) {
  const service = r.quantity * r.price,
    total =
      Math.round(
        (service * (1 + Number(r.gst || 0) / 100) + Number(r.government || 0)) *
          100,
      ) / 100,
    paid = sum(
      d.Payments.filter((x) => x.invoice === r.id),
      (x) => x.amount,
    ),
    balance = Number((total - paid).toFixed(2));
  return {
    service,
    total,
    paid,
    balance,
    status: ['Draft', 'Cancelled'].includes(r.status)
      ? r.status
      : !balance
        ? 'Paid'
        : r.due < day()
          ? 'Overdue'
          : paid
            ? 'Partially Paid'
            : 'Unpaid',
  };
}
export const late = (r, h, now = Date.now()) =>
  Date.parse(r.date + 'T' + r.time + ':00+05:30') - now < h * 3600000;
export const hours = (d, i, month = '') =>
  sum(
    d.Lessons.filter(
      (x) =>
        x.instructor === i &&
        x.status === 'Completed' &&
        x.date.startsWith(month),
    ),
    (x) => course(d, x).minutes,
  ) / 60;
export function save(data, key, input) {
  const d = structuredClone(data),
    s = d.Settings[0],
    r = { ...input },
    old = d[key].find((x) => x.id === r.id),
    invalid = (msg) => {
      throw Error(msg);
    };
  function put(k, x) {
    const a = d[k],
      index = a.findIndex((y) => y.id === x.id);
    if (index < 0) {
      x.id = k.slice(0, 3).toUpperCase() + '-' + (1001 + a.length);
      a.unshift(x);
    } else a[index] = x;
    x.history = [
      new Date().toLocaleString('en-IN') +
        ' · ' +
        (x.status || 'Saved') +
        ' ' +
        (x.notes || x.remarks || ''),
      ...(x.history || []),
    ];
    return x;
  }
  const notify = (message, learner = '', related = key) =>
    put('Notifications', {
      message,
      learner,
      related,
      date: day(),
      status: 'Unread',
    });
  const invoice = (learner, description, price) =>
    put('Invoices', {
      learner,
      description,
      price,
      date: day(),
      quantity: 1,
      due: day(14),
      government: 0,
      gst: s.gst,
      status: 'Unpaid',
    });
  if (Object.values(r).some((v) => typeof v === 'string' && v && !v.trim()))
    invalid('Remove blank spaces from empty fields');
  if (key === 'Lessons' && r.status === 'Late Cancelled')
    invalid('Use Cancel lesson to apply the correct deduction');
  if (key === 'Lessons' && !old && r.status === 'Cancelled')
    invalid('Select a scheduled booking to cancel');
  if (key === 'Lessons' && r.status === 'Completed') r.attendance = 'Present';
  if (
    key === 'Progress' &&
    !d.Lessons.some(
      (x) =>
        x.learner === r.learner &&
        x.date === r.date &&
        x.instructor === r.instructor &&
        x.status === 'Completed',
    )
  )
    invalid('Choose the learner, date and instructor of a completed lesson');
  if (key === 'Invoices' && r.status === 'Cancelled' && bill(d, r).paid)
    invalid('An invoice with payments cannot be cancelled');
  if (r.name && d[key].some((x) => x.name === r.name && x.id !== r.id))
    invalid('Name already exists');
  if (
    r.birth &&
    day(0, r.birth) >
      day(
        0,
        day().replace(/^\d{4}/, (y) => +y - 18),
      )
  )
    invalid('Use an adult demo learner');
  if (
    r.verified === 'Yes' &&
    ['Learners', 'Enrollments'].includes(key) &&
    !docs.every((k) => r.files?.[k])
  )
    invalid('Attach all six fictional documents before verification');
  if (
    key === 'Enquiries' &&
    r.timing &&
    /^\d{2}:\d{2}$/.test(r.timing) &&
    !['Enrolled', 'Not Interested'].includes(r.status)
  ) {
    const allowedStaff = availableStaff(d, r.date, r.timing, r.id);
    if (!allowedStaff.includes(r.staff))
      invalid('Selected staff member is unavailable for this date and slot');
  }
  if (key === 'Enrollments') {
    const c = course(d, r);
    if (find(d.Learners, r.learner).name || c.status !== 'Active')
      invalid('Use a new learner and active course');
    const enquiry = d.Enquiries.find(
      (e) => (e.name || e.learner) === r.learner,
    );
    const mergedFiles = {
      ...(enquiry?.files || {}),
      ...(r.files || {}),
    };
    const mergedFileNames = {
      ...(enquiry?.fileNames || {}),
      ...(r.fileNames || {}),
    };
    const l = put('Learners', {
      ...r,
      ...(Object.keys(mergedFiles).length ? { files: mergedFiles } : {}),
      ...(Object.keys(mergedFileNames).length
        ? { fileNames: mergedFileNames }
        : {}),
      name: r.learner,
      status: 'Active',
      extra: 0,
    });
    const b = invoice(r.learner, c.name, c.price);
    if (+r.initial > bill(d, b).total) invalid('Payment exceeds invoice');
    if (+r.initial)
      put('Payments', {
        invoice: b.id,
        amount: r.initial,
        method: r.method,
        date: r.date,
        reference: b.id + '-initial',
      });
    for (const k of ['Enquiries', 'Trials'])
      for (const x of d[k])
        if ((x.name || x.learner) === r.learner)
          put(k, {
            ...x,
            status: k === 'Trials' ? 'Converted to Enrollment' : 'Enrolled',
          });
    r.files = undefined;
    r.profile = l.id;
  }
  if (key === 'Learners' && +r.extra > +(old?.extra || 0))
    invoice(r.name, 'Extra lesson', s.extraPrice);
  if (['Lessons', 'Trials'].includes(key)) {
    if (
      old &&
      r.status === 'Cancelled' &&
      key === 'Lessons' &&
      r.school !== 'Yes' &&
      late(old, s.hours)
    )
      r.status = 'Late Cancelled';
    if (
      active(r) ||
      (r.status === 'Completed' && old?.status !== 'Completed')
    ) {
      const message = conflict(d, r, key === 'Trials');
      if (message) invalid(message);
    }
    notify(
      r.status + ' · ' + r.date + ' ' + r.time + ' · ' + r.vehicle,
      r.learner,
    );
    if (key === 'Trials') {
      const e = find(d.Enquiries, r.learner);
      if (e.id)
        put('Enquiries', {
          ...e,
          status:
            r.status === 'Completed'
              ? 'Trial Completed'
              : r.status === 'Cancelled'
                ? 'Contacted'
                : 'Trial Scheduled',
        });
    }
  }
  if (key === 'Maintenance') {
    const v = find(d.Vehicles, r.vehicle);
    v.status =
      r.status === 'Completed'
        ? 'Available'
        : r.status === 'Breakdown'
          ? 'Breakdown'
          : 'Under Maintenance';
    if (r.status !== 'Completed') {
      notify(r.vehicle + ' · ' + r.issue);
      r.recovery = [];
      for (const x of d.Lessons.filter(
        (x) =>
          x.vehicle === v.name &&
          active(x) &&
          (x.date > r.date || (x.date === r.date && x.time >= r.time)),
      )) {
        const alt = d.Vehicles.find(
          (a) => !conflict(d, { ...x, vehicle: a.name }),
        );
        if (alt) x.vehicle = alt.name;
        x.status = alt ? 'Rescheduled' : 'Needs rescheduling';
        const msg =
          x.date +
          ' ' +
          x.time +
          ' · ' +
          (alt ? 'Replacement ' + alt.name : x.status);
        r.recovery.push(x.learner + ' · ' + msg);
        notify(msg, x.learner, 'Lessons');
      }
    }
  }
  if (key === 'Licences' || key === 'RTO') {
    const l =
        key === 'Licences'
          ? r
          : d.Licences.find((x) => x.learner === r.learner),
      { eligible, expiry } = validity(l || {});
    if (!l || !find(d.Learners, r.learner).birth)
      invalid('Register learner and licence first');
    if (key === 'Licences' && l.issued && l.issued > day())
      invalid('Issue date cannot be in the future');
    if (key === 'Licences' && /Issued|Waiting/.test(l.status) && !l.issued)
      invalid('Enter the learner licence issue date');
    if (
      key === 'Licences' &&
      l.status === 'Licence Completed' &&
      !d.RTO.some((x) => x.learner === l.learner && x.status === 'Passed')
    )
      invalid('Record a passing test first');
    if (
      key === 'Licences' &&
      d.Licences.some((x) => x.learner === r.learner && x.id !== r.id)
    )
      invalid('Edit the existing application');
    if (
      (key === 'RTO' ||
        !['Documents Pending', 'Documents Collected'].includes(l.status)) &&
      (l.verified !== 'Yes' || find(d.Learners, r.learner).verified !== 'Yes')
    )
      invalid('Verify learner documents first');
    if (
      key === 'RTO' ||
      /Eligible|Scheduled|Passed|Failed|Retest|Completed/.test(l.status)
    ) {
      for (const date of [r.date || day(), r.retest].filter(Boolean))
        if (!eligible || date < eligible || date > expiry || expiry < day())
          invalid('Test must fall within licence eligibility and validity');
    }
    if (key === 'RTO') {
      if (
        r.status === 'Scheduled' &&
        (!['Available', 'Assigned'].includes(
          find(d.Vehicles, r.vehicle).status,
        ) ||
          find(d.Instructors, r.instructor).status !== 'Available')
      )
        invalid('Select an available vehicle and instructor');
      if (r.retest && r.retest <= r.date)
        invalid('Retest must follow the test');
      put('Licences', {
        ...l,
        status:
          r.status === 'Passed'
            ? 'Test Passed'
            : r.status === 'Failed'
              ? r.retest
                ? 'Retest Pending'
                : 'Test Failed'
              : 'RTO Test Scheduled',
      });
      notify(
        r.status === 'Passed'
          ? 'Please leave feedback · Explore Refresher lessons'
          : r.status + ' · ' + (r.retest || r.date),
        r.learner,
      );
    }
  }
  if (key === 'Invoices' && (r.due < r.date || bill(d, r).balance < 0))
    invalid('Check due date and invoice total');
  if (key === 'Payments') {
    const b = d.Invoices.find((x) => x.id === r.invoice);
    if (
      !b ||
      ['Draft', 'Cancelled'].includes(b.status) ||
      +r.amount <= 0 ||
      +r.amount > bill(d, b).balance
    )
      invalid('Payment must be positive and within the outstanding balance');
    if (d.Payments.some((x) => x.reference === r.reference))
      invalid('Duplicate payment reference');
  }
  if (
    key === 'Payroll' &&
    d.Payroll.some(
      (x) =>
        x.instructor === r.instructor && x.month === r.month && x.id !== r.id,
    )
  )
    invalid('Payroll already exists for this month');
  if (key === 'Settings' && r.opens >= r.closes)
    invalid('Closing time must follow opening');
  if (key === 'Vehicles') {
    const hasRepairCost = r.repairCost !== undefined && r.repairCost !== '';
    if (hasRepairCost) {
      const costValue = Number(r.repairCost);
      if (!Number.isFinite(costValue) || costValue < 0)
        invalid('Repair cost must be a non-negative number');
      r.repairCost = costValue;
    }
    const report = latestInstructorReport(d, r.name);
    if (report && (hasRepairCost || (old && r.status !== old.status))) {
      const nextMaintenanceStatus =
        r.status === 'Available'
          ? 'Completed'
          : r.status === 'Breakdown'
            ? 'Breakdown'
            : r.status === 'Under Maintenance'
              ? 'Under Maintenance'
              : report.status;
      put('Maintenance', {
        ...report,
        ...(hasRepairCost ? { cost: r.repairCost } : {}),
        status: nextMaintenanceStatus,
      });
    }
  }
  put(key, r);
  return [d, r];
}
