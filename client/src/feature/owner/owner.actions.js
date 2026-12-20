const field = (name, label, options = {}) => ({ name, label, ...options });
const optional = (name, label, options = {}) => field(name, label, { ...options, optional: true });
const choice = (name, label, choices, options = {}) => field(name, label, { choices, ...options });
const ref = (name, label, resource, options = {}) => field(name, label, { resource, ...options });
const date = (name, label, options = {}) => field(name, label, { type: 'date', ...options });
const text = (name, label, options = {}) => field(name, label, { type: 'textarea', ...options });
const number = (name, label, options = {}) => field(name, label, { type: 'number', min: 0, ...options });
const money = (name, label, options = {}) => number(name, label, { step: '0.01', ...options });
const check = (name, label) => field(name, label, { type: 'checkbox' });
const roles = (choices) => field('roles', 'Roles', { choices, type: 'multiple', resource: 'Roles' });
const active = (row) => row.is_active;
const staffRoles = ['instructor', 'receptionist', 'fleet_manager', 'accountant'];
const learnerDocuments = ['identity', 'address', 'photo', 'learner_licence', 'enrollment_form', 'signature', 'other'];
const vehicleDocuments = ['registration', 'insurance', 'pollution', 'permit', 'fitness', 'other'];

const learnerFields = [
  field('learner_code', 'Learner code'), field('full_name', 'Full name'), date('dob', 'Date of birth', { optional: true }),
  optional('phone', 'Phone', { nullable: true }), optional('email', 'Email', { type: 'email', nullable: true }),
  text('address', 'Address', { optional: true, nullable: true }),
  optional('emergency_contact_name', 'Emergency contact', { nullable: true }),
  optional('emergency_contact_phone', 'Emergency contact phone', { nullable: true }),
  optional('pickup_location', 'Pickup address', { nullable: true }),
  optional('preferred_time', 'Preferred time', { type: 'time', nullable: true }),
  ref('preferred_instructor_id', 'Preferred instructor', 'InstructorProfiles', { optional: true, nullable: true }),
  check('prefers_woman_instructor', 'Prefers a woman instructor'),
];
const courseFields = [
  field('code', 'Course code'), field('name', 'Name'), choice('vehicle_type', 'Vehicle type', ['car', 'scooter']),
  text('description', 'Description', { optional: true, nullable: true }), money('base_price', 'Base price'),
  number('included_lessons', 'Included lessons', { optional: true }), number('lesson_duration_minutes', 'Minutes per lesson', { min: 1 }),
  choice('pricing_model', 'Pricing model', ['package', 'per_lesson']), check('includes_licence_service', 'Includes licence service'),
  check('includes_home_pickup', 'Includes home pickup'),
];
const instructorFields = [
  field('employee_code', 'Employee code'),
  choice('gender', 'Gender', ['woman', 'man', 'other', 'prefer_not_to_say'], { optional: true }),
  check('can_teach_car', 'Can teach car'), check('can_teach_scooter', 'Can teach scooter'),
  number('experience_years', 'Years of experience', { optional: true }), money('hourly_rate', 'Hourly rate', { optional: true }),
];
const vehicleFields = [
  field('vehicle_code', 'Vehicle code'), field('name', 'Name'), field('registration_number', 'Registration number'),
  choice('vehicle_type', 'Vehicle type', ['car', 'scooter']), optional('manufacturer', 'Manufacturer'), optional('model', 'Model'),
  check('dual_control', 'Dual control'), ref('assigned_instructor_id', 'Instructor', 'InstructorProfiles', { optional: true }),
  money('odometer_km', 'Odometer (km)', { optional: true }), date('service_due_date', 'Service due', { optional: true }),
  money('service_due_odometer_km', 'Service due at (km)', { optional: true }),
];
const rtoFields = [
  ref('instructor_id', 'Instructor', 'InstructorProfiles'), ref('vehicle_id', 'Vehicle', 'Vehicles'),
  field('starts_at', 'Starts (your local time)', { type: 'datetime-local' }),
  field('ends_at', 'Ends (your local time)', { type: 'datetime-local' }),
];
const rtoBooking = (path, fields = rtoFields) => ({
  title: 'Schedule RTO test', path, fields,
  body: ({ licence_id: _licenceId, ...body }) => body,
});
const invoiceLines = [
  field('description', 'Description'), choice('charge_type', 'Charge type',
    ['course', 'extra_lesson', 'refresher', 'school_licence_service', 'government_fee', 'other']),
  money('unit_price', 'Unit price'), number('quantity', 'Quantity', { min: 1, initial: 1 }),
  money('tax_rate', 'GST rate (%)', { optional: true, max: 100 }),
];

export const ownerCreate = {
  Learners: { title: 'New learner', path: '/learners', fields: learnerFields },
  Courses: { title: 'New course', path: '/courses', fields: courseFields },
  Enrollments: { title: 'New enrolment', path: '/enrollments', fields: [
    field('enrollment_code', 'Enrolment code'), ref('learner_id', 'Learner', 'Learners', { filter: (row) => row.status === 'active' }),
    ref('course_id', 'Course', 'Courses', { filter: active }), choice('payment_plan', 'Payment plan', ['full', 'installment', 'per_lesson'], { initial: 'installment' }),
  ] },
  Licences: { title: 'New licence record', path: (values) => `/enrollments/${values.enrollment_id}/licence`, fields: [
    ref('enrollment_id', 'Enrolment', 'Enrollments', { filter: (row, data) => ['active', 'completed'].includes(row.status)
      && data.Courses?.find((course) => course.id === row.course_id)?.includes_licence_service }),
    optional('application_reference', 'Application reference'),
  ], body: ({ enrollment_id: _enrollmentId, ...body }) => body },
  RTO: rtoBooking((values) => `/licences/${values.licence_id}/tests`,
    [ref('licence_id', 'Licence', 'Licences', { filter: (row) => row.issued_on && !['test_passed', 'licence_completed'].includes(row.status) }), ...rtoFields]),
  Vehicles: { title: 'New vehicle', path: '/vehicles', fields: vehicleFields },
  Invoices: { title: 'New invoice', path: '/invoices', fields: [
    field('invoice_number', 'Invoice number'), ref('learner_id', 'Learner', 'Learners'),
    ref('enrollment_id', 'Enrolment', 'Enrollments', { optional: true, filter: (row, _data, values) => row.learner_id === values.learner_id }),
    choice('invoice_type', 'Invoice type', ['enrollment', 'extra_lesson', 'refresher', 'licence', 'other']),
    date('issued_on', 'Issue date'), date('due_on', 'Due date', { optional: true }),
  ], groups: [
    { name: 'lines', label: 'Invoice line', fields: invoiceLines, minimum: 1, maximum: 50 },
    { name: 'installments', label: 'Instalment', fields: [date('due_on', 'Due date'), money('amount', 'Amount', { min: '0.01' })], minimum: 0, maximum: 24 },
  ] },
  Expenses: { title: 'Record expense', path: '/expenses', fields: [
    choice('category', 'Category', ['fuel', 'service', 'repair', 'insurance', 'office', 'other']),
    field('description', 'Description'), money('amount', 'Amount', { min: '0.01' }), date('expense_date', 'Expense date'),
    ref('vehicle_id', 'Vehicle', 'Vehicles', { optional: true }), money('litres', 'Litres', { optional: true, min: '0.01' }),
    money('odometer_km', 'Odometer (km)', { optional: true }),
  ] },
  Payroll: { title: 'Generate payroll', path: '/payroll', fields: [
    ref('instructor_id', 'Instructor', 'InstructorProfiles'), date('period_start', 'Period start'), date('period_end', 'Period end'),
    money('additional_payment', 'Additional payment', { optional: true }),
  ] },
  Users: { title: 'Add staff account', path: '/users', fields: [
    field('full_name', 'Full name'), field('email', 'Email', { type: 'email' }), optional('phone', 'Phone'), roles(staffRoles),
  ] },
};

const edit = (title, path, fields) => ({ title, path, fields, method: 'patch' });
const simple = (title, path, body = {}) => ({ title, path, fields: [], body: () => body });
const upload = (title, path, kinds, fields) => ({
  title, path, upload: true,
  fields: [choice('document_type', 'Document type', kinds), ...fields, field('file', 'PDF, PNG or JPEG (max 2 MiB)', { type: 'file' })],
});

export const ownerDocumentActions = {
  LearnerDocuments: (row) => row.status === 'pending' ? [
    simple('Verify document', `/learner-documents/${row.id}/review`, { status: 'verified' }),
    simple('Reject document', `/learner-documents/${row.id}/review`, { status: 'rejected' }),
  ] : [],
};

export function ownerRowActions(module, row, data) {
  const path = `/${module.toLowerCase()}/${row.id}`;
  switch (module) {
    case 'Learners': return [
      edit('Edit learner', path, [...learnerFields.filter((item) => item.name !== 'dob'), choice('status', 'Status', ['active', 'inactive', 'archived'])]),
      ...(row.eligibility_status !== 'verified' && row.dob && row.status === 'active' ? [simple('Verify adult eligibility', `${path}/verify-eligibility`)] : []),
      { title: 'Link learner account', path: `${path}/account`, fields: [ref('user_id', 'Learner account', 'Users', { role: 'learner' })] },
    ];
    case 'Courses': return [
      edit('Edit course', path, [...courseFields, check('is_active', 'Active')]),
      { title: 'Add course component', path: '/course-components', fields: [
        choice('component_type', 'Component', ['practical', 'theory', 'road_signs', 'simulator', 'home_pickup', 'licence_assistance', 'test_vehicle']),
        field('name', 'Name'), number('quantity', 'Quantity', { optional: true, min: 1 }),
        number('duration_minutes', 'Minutes', { optional: true, min: 1 }),
      ], body: (values) => ({ ...values, course_id: row.id }) },
    ];
    case 'Enrollments': return [
      ...(row.status === 'draft' ? [simple('Activate enrolment', `${path}/activate`)] : []),
      upload('Upload learner document', `${path}/documents/upload`, learnerDocuments, [date('expiry_date', 'Expiry date', { optional: true })]),
    ];
    case 'Instructors': return row.profile_id ? [
      edit('Edit instructor', `/instructors/${row.profile_id}`, [...instructorFields, choice('status', 'Status', ['active', 'inactive', 'on_leave'])]),
      { title: 'Add shift', path: '/instructor-shifts', fields: [number('weekday', 'Weekday (Monday = 1)', { min: 1, max: 7 }),
        field('shift_name', 'Shift name'), field('starts_at', 'Starts', { type: 'time' }), field('ends_at', 'Ends', { type: 'time' }),
        date('effective_from', 'Effective from'), date('effective_until', 'Effective until', { optional: true })],
      body: (values) => ({ ...values, instructor_id: row.profile_id }) },
      { title: 'Approve leave', path: '/instructor-leaves', fields: [
        field('starts_at', 'Starts (your local time)', { type: 'datetime-local' }),
        field('ends_at', 'Ends (your local time)', { type: 'datetime-local' }), optional('reason', 'Reason')],
      body: (values) => ({ ...values, instructor_id: row.profile_id }) },
      { title: 'Record attendance', path: '/instructor-attendance', fields: [
        date('attendance_date', 'Attendance date'), choice('status', 'Status', ['present', 'absent', 'leave', 'holiday']),
        optional('check_in_at', 'Check-in (your local time)', { type: 'datetime-local' }),
        optional('check_out_at', 'Check-out (your local time)', { type: 'datetime-local' })],
      body: (values) => ({ ...values, instructor_id: row.profile_id }) },
    ] : row.is_active ? [{
      title: 'Set up instructor profile', path: '/instructors', fields: instructorFields,
      body: (values) => ({ ...values, user_id: row.id, full_name: row.full_name,
        ...(row.phone && { phone: row.phone }), ...(row.email && { email: row.email }) }),
    }] : [];
    case 'Licences': return [
      ...(!row.issued_on ? [
        { title: 'Review licence documents', path: `${path}/documents`, fields: [
          choice('status', 'Document status', ['collected', 'verified', 'rejected']),
        ] },
        ...(row.document_status === 'verified' ? [{ title: 'Issue demo learner licence', path: `${path}/issue-learner-licence`,
          fields: [field('learner_licence_reference', 'Licence reference'), date('issued_on', 'Issue date'), date('expires_on', 'Expiry date')],
        }] : []),
      ] : []),
      ...(row.issued_on && !['test_passed', 'licence_completed'].includes(row.status) ? [rtoBooking(`${path}/tests`)] : []),
      ...(row.status === 'test_passed' ? [simple('Complete licence', `${path}/complete`)] : []),
    ];
    case 'RTO': return row.result === 'scheduled' ? [
      rtoBooking(`/licences/${row.licence_record_id}/tests`),
      { title: 'Record RTO result', path: `/rto-tests/${row.id}/result`, fields: [
        choice('result', 'Result', ['passed', 'failed', 'cancelled', 'no_show']), text('remarks', 'Remarks', { optional: true }),
      ] },
    ] : [];
    case 'Vehicles': return [
      edit('Edit vehicle', path, vehicleFields),
      upload('Upload vehicle document', `${path}/documents/upload`, vehicleDocuments, [
        optional('reference_number', 'Reference'), date('issued_on', 'Issue date', { optional: true }),
        date('expires_on', 'Expiry date', { optional: true }),
      ]),
    ];
    case 'Invoices': return [
      ...(row.status === 'draft' ? [simple('Issue invoice', `${path}/status`, { status: 'issued' })] : []),
      ...(row.status !== 'cancelled' && Number(row.paid_amount) === 0 ? [simple('Cancel invoice', `${path}/status`, { status: 'cancelled' })] : []),
      ...(row.status === 'issued' && Number(row.outstanding_amount) > 0 ? [ownerPaymentAction(row.id)] : []),
    ];
    case 'Payroll': return ['draft', 'approved'].includes(row.status) && Number(row.amount) > 0
      ? [simple('Settle payroll', `${path}/settle`)] : [];
    case 'Notifications': return row.read_at ? [] : [simple('Mark as read', `${path}/read`)];
    case 'Feedback': return row.status === 'submitted' ? [simple('Mark reviewed', `${path}/review`, { status: 'reviewed' })]
      : row.status === 'reviewed' ? [simple('Archive feedback', `${path}/review`, { status: 'archived' })] : [];
    case 'Settings': return [edit('Edit school settings', path, [
      field('school_name', 'School name'), optional('school_address', 'Address'), optional('contact_phone', 'Phone'),
      number('cancellation_notice_minutes', 'Cancellation notice (minutes)'), money('default_extra_lesson_price', 'Extra lesson price'),
      number('licence_wait_days', 'Licence wait (days)', { min: 30 }), number('licence_validity_months', 'Licence validity (months)', { min: 1, max: 6 }),
      money('gst_rate', 'GST rate (%)', { optional: true, max: 100 }), check('prices_include_gst', 'Prices include GST'),
    ])];
    case 'Users': return [{
      title: 'Edit membership', path: `${path}/membership`,
      fields: [roles([...staffRoles, 'learner', ...(data.Memberships?.some((item) => item.user_id === row.id
        && data.Roles?.find((entry) => entry.id === item.role_id)?.code === 'owner') ? ['owner'] : [])]), check('is_active', 'Active')],
    }];
    default: return [];
  }
}

export function ownerPaymentAction(invoiceId) {
  return {
    title: 'Record payment',
    path: (values) => `/invoices/${invoiceId || values.invoice_id}/payments`,
    fields: [
      ...(!invoiceId ? [ref('invoice_id', 'Invoice', 'Invoices', { filter: (row) => row.status === 'issued' && Number(row.outstanding_amount) > 0 })] : []),
      ref('installment_id', 'Instalment', 'Installments', { optional: true, filter: (row, _data, selected) => row.invoice_id === (invoiceId || selected.invoice_id) }),
      money('amount', 'Amount', { min: '0.01' }), choice('payment_method', 'Method', ['cash', 'upi', 'card']),
      optional('payment_reference', 'Payment reference'), optional('paid_at', 'Paid at (your local time)', { type: 'datetime-local' }),
      optional('notes', 'Notes'),
    ],
    body: ({ invoice_id: _invoiceId, ...body }) => body,
  };
}

export const ownerHours = {
  title: 'Edit operating hours', path: '/operating-hours', fields: [
    number('weekday', 'Weekday (Monday = 1)', { min: 1, max: 7 }), field('opens_at', 'Opens', { type: 'time' }),
    field('closes_at', 'Closes', { type: 'time' }), check('is_closed', 'Closed'),
  ],
};
export const ownerPreview = simple('Generate simulated reminders', '/notifications/preview');
export const ownerPreference = {
  title: 'Save reminder preference', path: '/notification-preferences', fields: [
    choice('category', 'Category', ['lesson_reminder', 'fee_reminder', 'licence_expiry', 'vehicle_expiry']),
    choice('channel', 'Channel', ['in_app', 'sms', 'whatsapp', 'email']), check('enabled', 'Enabled'),
  ],
};
